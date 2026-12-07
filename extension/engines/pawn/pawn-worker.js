// Pawn's worker: loads the network once, then answers {id, fen, lines} with the moves it likes most. Each move's
// score is Pawn's value head on the position after it (pawn_uci in the Python version does the same).
importScripts('../../lib/chess.js', 'pawn.js');

const ready = Promise.all([fetch('pawn-1m.safetensors').then(r => r.arrayBuffer()), fetch('pawn-1m.json').then(r => r.json())])
  .then(([buf, cfg]) => Pawn.Model.fromBuffer(buf, cfg));

const cp = wp => { wp = Math.min(Math.max(wp, 1e-4), 1 - 1e-4); return Math.round(Math.log(wp / (1 - wp)) / 0.00368208); };

onmessage = async e => {
  const {id, fen, lines} = e.data;
  try {
    const model = await ready;
    const c = new ChessLib.Chess(fen);
    const enc = Pawn.encodeFen(fen);
    const {policy} = model.forward(enc.board, enc.castle, enc.ep);
    // under-promotions share the queen's from/to slot, so they are left out (as in pawn/engine.py)
    const moves = c.moves({verbose: true}).filter(m => !m.promotion || m.promotion === 'q')
      .map(m => ({m, s: policy[Pawn.moveIndex(m.from + m.to, enc.flip)]})).sort((a, b) => b.s - a.s).slice(0, lines);
    const out = [];
    for (const {m} of moves) {
      c.move(m);
      let line;
      if (c.isCheckmate()) line = {cp: null, mate: 1};
      else {
        const k = Pawn.encodeFen(c.fen());
        line = {cp: cp(1 - model.forward(k.board, k.castle, k.ep).value), mate: null};
      }
      c.undo();
      out.push({...line, pv: [m.from + m.to + (m.promotion || '')], depth: 1});
    }
    postMessage({id, lines: out});
  } catch (err) {
    postMessage({id, error: String(err), lines: []});
  }
};
