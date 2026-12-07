// Check the JavaScript Pawn against Pawn's own MLX outputs (tools/pawn_ref.py): best legal move and value.
//   node tools/test_pawn.js ref.json
const fs = require('fs'), path = require('path');
require(path.join(__dirname, '../extension/lib/chess.js'));
const Pawn = require(path.join(__dirname, '../extension/engines/pawn/pawn.js'));
const dir = path.join(__dirname, '../extension/engines/pawn/');
const buf = fs.readFileSync(dir + 'pawn-1m.safetensors');
const model = Pawn.Model.fromBuffer(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length), JSON.parse(fs.readFileSync(dir + 'pawn-1m.json')));
const ref = JSON.parse(fs.readFileSync(process.argv[2]));
let same = 0, top3 = 0, dv = [], dl = [], ms = 0;
for (const r of ref) {
  const enc = Pawn.encodeFen(r.fen);
  const t0 = Date.now();
  const {policy, value} = model.forward(enc.board, enc.castle, enc.ep);
  ms += Date.now() - t0;
  const c = new globalThis.ChessLib.Chess(r.fen);
  const moves = c.moves({verbose: true}).filter(m => !m.promotion || m.promotion === 'q')
    .map(m => ({uci: m.from + m.to + (m.promotion || ''), s: policy[Pawn.moveIndex(m.from + m.to, enc.flip)]}))
    .sort((a, b) => b.s - a.s);
  const uci = m => m.slice(0, 4);
  if (uci(moves[0].uci) === uci(r.top[0])) same++;
  if (r.top.map(uci).includes(uci(moves[0].uci))) top3++;
  dv.push(Math.abs(value - r.value));
  dl.push(Math.abs(moves.find(m => uci(m.uci) === uci(r.top[0])).s - r.logits[0]));
}
const med = a => a.sort((x, y) => x - y)[a.length >> 1], max = a => Math.max(...a);
console.log(`best move same as MLX: ${same}/${ref.length}, in MLX's top 3: ${top3}/${ref.length}`);
console.log(`value diff median ${med(dv).toFixed(4)} max ${max(dv).toFixed(4)}; logit diff median ${med(dl).toFixed(3)} max ${max(dl).toFixed(3)}`);
console.log(`${(ms / ref.length).toFixed(1)} ms a position`);
