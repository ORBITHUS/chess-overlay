// Engine host: one worker per engine, kept running. A new request replaces one still waiting; a running search
// is stopped when a newer position arrives, so the arrows always follow the board on screen.
'use strict';

class Stockfish {
  constructor() {
    this.w = new Worker('engines/stockfish/stockfish-19-lite-single.js');
    this.waiters = [];
    this.info = null;
    this.w.onmessage = e => this.line(String(e.data));
    this.ready = this.cmd('uci', 'uciok').then(() => this.cmd('isready', 'readyok'));
    this.busy = Promise.resolve();
  }
  line(s) {
    if (this.info && s.startsWith('info ') && s.includes(' pv ')) {
      const t = s.split(' ');
      const at = k => t.indexOf(k);
      const k = at('multipv') >= 0 ? +t[at('multipv') + 1] : 1;
      const sc = at('score');
      const kind = t[sc + 1], val = +t[sc + 2];
      if (t[sc + 3] === 'lowerbound' || t[sc + 3] === 'upperbound') return;
      this.info[k - 1] = {cp: kind === 'cp' ? val : null, mate: kind === 'mate' ? val : null, pv: t.slice(at('pv') + 1),
                          depth: +t[at('depth') + 1]};
    }
    for (const w of [...this.waiters]) if (s.startsWith(w.prefix)) { this.waiters.splice(this.waiters.indexOf(w), 1); w.resolve(s); }
  }
  cmd(c, prefix) {
    return new Promise(resolve => { if (prefix) this.waiters.push({prefix, resolve}); this.w.postMessage(c); if (!prefix) resolve(); });
  }
  stop() { if (this.info) this.w.postMessage('stop'); }
  async analyse(fen, movetime, lines) {
    await this.ready;
    this.info = [];
    this.w.postMessage(`setoption name MultiPV value ${lines}`);
    this.w.postMessage(`position fen ${fen}`);
    await this.cmd(`go movetime ${movetime}`, 'bestmove');
    const out = this.info.filter(Boolean);
    this.info = null;
    return out;
  }
}

class PawnHost {
  constructor() {
    this.w = new Worker('engines/pawn/pawn-worker.js');
    this.n = 0;
    this.waiting = new Map();
    this.w.onmessage = e => { const r = this.waiting.get(e.data.id); if (r) { this.waiting.delete(e.data.id); r(e.data); } };
  }
  stop() {}
  analyse(fen, movetime, lines) {
    const id = ++this.n;
    return new Promise(resolve => { this.waiting.set(id, d => resolve(d.lines || [])); this.w.postMessage({id, fen, lines}); });
  }
}

const engines = {};
const engine = name => engines[name] || (engines[name] = name === 'pawn' ? new PawnHost() : new Stockfish());

let running = null;      // {engine, done}
let next = null;         // the newest request waiting: {msg, resolve}

async function pump() {
  if (running || !next) return;
  const {msg, resolve} = next;
  next = null;
  const e = engine(msg.engine);
  running = {e};
  const t0 = performance.now();
  try {
    const lines = await e.analyse(msg.fen, Math.max(20, +msg.movetime || 1000), Math.max(1, Math.min(8, +msg.lines || 3)));
    resolve({fen: msg.fen, engine: msg.engine, lines, ms: Math.round(performance.now() - t0)});
  } catch (err) {
    resolve({fen: msg.fen, error: String(err)});
  }
  running = null;
  pump();
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.to !== 'host' || msg.type !== 'analyse') return false;
  if (next) next.resolve({fen: next.msg.fen, superseded: true});
  next = {msg, resolve: sendResponse};
  if (running) running.e.stop();       // a newer position: finish the old search now
  pump();
  return true;
});
