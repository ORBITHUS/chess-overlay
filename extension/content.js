// Chess Overlay: reads every board on a lichess or chess.com page from the page itself, works out the side to move,
// asks the engine host for the best moves and draws them as arrows over the board.
(() => {
  'use strict';
  const {Chess, validateFen} = globalThis.ChessLib;
  const FILES = 'abcdefgh';
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
  const ROLE = {pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k'};
  const site = /lichess\.org$/.test(location.hostname) ? 'lichess' : 'chesscom';
  let S = {...globalThis.CHO_DEFAULTS};
  const states = new Map();       // board element -> what we know about it

  chrome.storage.sync.get(null).then(v => { S = {...globalThis.CHO_DEFAULTS, ...v}; schedule(0); });
  chrome.storage.onChanged.addListener(ch => {
    for (const [k, {newValue}] of Object.entries(ch)) S[k] = newValue === undefined ? globalThis.CHO_DEFAULTS[k] : newValue;
    for (const st of states.values()) { st.key = null; st.result = null; }
    schedule(0);
  });

  // ------------------------------------------------------------------ reading the page
  const xy = tr => { const m = /translate\(\s*(-?[\d.]+)px\s*,\s*(-?[\d.]+)px/.exec(tr || ''); return m ? [+m[1], +m[2]] : null; };

  function readLichess(el) {
    const wrap = el.closest('.cg-wrap');
    const black = !!(wrap && wrap.classList.contains('orientation-black'));
    const sq = el.offsetWidth / 8;
    if (!sq) return null;
    const at = node => {
      const p = xy(node.style.transform);
      if (!p) return undefined;
      const cx = p[0] / sq, cy = p[1] / sq;
      if (Math.abs(cx - Math.round(cx)) > 0.08 || Math.abs(cy - Math.round(cy)) > 0.08) return null;   // sliding
      const col = Math.round(cx), row = Math.round(cy);
      if (col < 0 || col > 7 || row < 0 || row > 7) return null;
      return black ? FILES[7 - col] + (row + 1) : FILES[col] + (8 - row);
    };
    const pieces = {};
    for (const p of el.querySelectorAll('piece')) {
      if (p.classList.contains('ghost')) continue;
      // a piece moving, being dragged or fading out after a capture: the board is between two positions
      if (p.classList.contains('dragging') || p.classList.contains('anim') || p.classList.contains('fading')) return null;
      const color = p.classList.contains('white') ? 'w' : p.classList.contains('black') ? 'b' : null;
      const role = Object.keys(ROLE).find(r => p.classList.contains(r));
      if (!color || !role) continue;
      const s = at(p);
      if (s === null) return null;
      if (s) pieces[s] = color + ROLE[role];
    }
    const last = [...el.querySelectorAll('square.last-move')].map(at).filter(Boolean);
    const chk = el.querySelector('square.check');
    return {pieces, black, last, check: chk ? at(chk) : null};
  }

  function readChessCom(el) {
    const black = el.classList.contains('flipped');
    const name = cls => { const c = [...cls].find(c => /^square-\d\d$/.test(c)); return c ? FILES[+c[7] - 1] + c[8] : null; };
    const pieces = {};
    for (const p of el.querySelectorAll('.piece')) {
      if (p.classList.contains('dragging')) return null;
      const code = [...p.classList].find(c => /^[wb][pnbrqk]$/.test(c));
      const s = name(p.classList);
      if (code && s) pieces[s] = code;
    }
    const last = [...el.querySelectorAll('.highlight')].map(h => name(h.classList)).filter(Boolean);
    return {pieces, black, last, check: null};
  }

  const boardsOnPage = () => [...document.querySelectorAll(site === 'lichess' ? 'cg-board' : 'wc-chess-board, chess-board')];
  const read = el => site === 'lichess' ? readLichess(el) : readChessCom(el);

  function placement(pieces) {
    let out = '';
    for (let r = 8; r >= 1; r--) {
      let gap = 0;
      for (let f = 0; f < 8; f++) {
        const p = pieces[FILES[f] + r];
        if (!p) { gap++; continue; }
        if (gap) { out += gap; gap = 0; }
        out += p[0] === 'w' ? p[1].toUpperCase() : p[1];
      }
      if (gap) out += gap;
      if (r > 1) out += '/';
    }
    return out;
  }

  // ------------------------------------------------------------------ the position
  const loose = fen => new Chess(fen, {skipValidation: true});
  const valid = fen => validateFen(fen).ok;

  function castling(pieces, moved) {
    let c = '';
    const has = (s, p) => pieces[s] === p && !moved.has(s);
    if (has('e1', 'wk') && has('h1', 'wr')) c += 'K';
    if (has('e1', 'wk') && has('a1', 'wr')) c += 'Q';
    if (has('e8', 'bk') && has('h8', 'br')) c += 'k';
    if (has('e8', 'bk') && has('a8', 'br')) c += 'q';
    return c || '-';
  }

  // Side to move, in order: the one legal move from the last position; the starting position; the last move's marked
  // squares; a king in check; else the side at the bottom. -> {turn, how, move, fen}
  function position(st, r) {
    const pl = placement(r.pieces);
    if (st.game && st.pl && st.pl !== pl) {
      const prev = st.game.fen().split(' ');
      for (const turn of [prev[1], prev[1] === 'w' ? 'b' : 'w']) {
        const f = [prev[0], turn, prev[2], turn === prev[1] ? prev[3] : '-', prev[4], prev[5]].join(' ');   // keep the counters
        if (!valid(f)) continue;
        const g = new Chess(f);
        for (const m of g.moves({verbose: true})) {
          g.move(m);
          if (g.fen().split(' ')[0] === pl) return {turn: turn === 'w' ? 'b' : 'w', how: 'move', fen: g.fen()};
          g.undo();
        }
      }
    }
    let turn = null, how = null, ep = '-';
    if (pl === START) { turn = 'w'; how = 'start'; }
    if (!turn && r.last.length === 2) {
      const [a, b] = r.last, to = r.pieces[b] && !r.pieces[a] ? b : r.pieces[a] && !r.pieces[b] ? a : null;
      if (to) {
        const p = r.pieces[to], from = to === a ? b : a;
        turn = p[0] === 'w' ? 'b' : 'w';
        how = 'marks';
        if (p[1] === 'p' && from[0] === to[0] && Math.abs(+from[1] - +to[1]) === 2) ep = to[0] + (+from[1] + +to[1]) / 2;
      }
    }
    if (!turn) {
      const g = loose(pl + ' w - - 0 1'), sqOf = p => Object.keys(r.pieces).find(s => r.pieces[s] === p);
      const wk = sqOf('wk'), bk = sqOf('bk');
      const wChk = wk && g.isAttacked(wk, 'b'), bChk = bk && g.isAttacked(bk, 'w');
      if (wChk !== bChk) { turn = wChk ? 'w' : 'b'; how = 'check'; }
    }
    if (!turn) { turn = r.black ? 'b' : 'w'; how = 'guess'; }
    let fen = [pl, turn, castling(r.pieces, st.moved), ep, '0', '1'].join(' ');
    if (!valid(fen) && ep !== '-') fen = [pl, turn, castling(r.pieces, st.moved), '-', '0', '1'].join(' ');
    if (!valid(fen) && how === 'guess') {
      const alt = [pl, turn === 'w' ? 'b' : 'w', castling(r.pieces, st.moved), '-', '0', '1'].join(' ');
      if (valid(alt)) return {turn: turn === 'w' ? 'b' : 'w', how, fen: alt};
    }
    return {turn, how, fen};
  }

  // ------------------------------------------------------------------ looking
  let timer = null;
  function schedule(ms = 60) { if (timer === null) timer = setTimeout(() => { timer = null; scan(); }, ms); }
  new MutationObserver(() => schedule()).observe(document.documentElement, {subtree: true, childList: true, attributes: true,
    attributeFilter: ['class', 'style']});

  function scan() {
    const all = boardsOnPage().filter(el => el.isConnected && el.offsetWidth >= S.minBoard)
      .sort((a, b) => b.offsetWidth - a.offsetWidth).slice(0, Math.max(0, S.maxBoards | 0));
    for (const [el, st] of states) if (!all.includes(el)) { st.ov.remove(); states.delete(el); }
    for (const el of all) {
      let st = states.get(el);
      if (!st) { st = {ov: overlay(), moved: new Set(), game: null, pl: null, key: null, result: null}; states.set(el, st); }
      if (!S.on) { st.ov.style.display = 'none'; continue; }
      const r = read(el);
      if (!r) { schedule(100); continue; }                    // a piece sliding or dragged: look again
      const pl = placement(r.pieces);
      const kings = Object.values(r.pieces);
      if (kings.filter(p => p === 'wk').length !== 1 || kings.filter(p => p === 'bk').length !== 1) {
        st.key = null; st.result = null; show(st, el); continue;      // not a game (an editor, a diagram without kings)
      }
      const key = pl + '|' + r.black + '|' + r.last.join(',');
      if (key === st.key) continue;
      // the same reading twice in a row, so a capture half drawn (one piece gone, the other not yet moved) never counts
      if (key !== st.cand) { st.cand = key; schedule(70); continue; }
      st.key = key;
      if (st.pl && st.pl !== pl) {                            // squares seen to change: castling ends there
        const a = placementMap(st.pl), b = placementMap(pl);
        for (const s of new Set([...Object.keys(a), ...Object.keys(b)])) if (a[s] !== b[s]) st.moved.add(s);
      }
      const pos = position(st, r);
      st.black = r.black;
      st.pl = pl;
      st.game = valid(pos.fen) ? new Chess(pos.fen) : null;
      st.pos = pos;
      if (!st.game) { st.result = {error: 'position not readable'}; show(st, el); continue; }
      if (st.game.isGameOver()) { st.result = {over: true}; show(st, el); continue; }
      st.result = {thinking: true};
      show(st, el);
      const fen = st.game.fen();           // chess.js drops an en passant square no pawn can use; send and match that form
      chrome.runtime.sendMessage({to: 'background', type: 'analyse', fen, engine: S.engine, movetime: S.movetime, lines: S.lines})
        .then(res => {
          if (!res || res.superseded || !st.game || st.game.fen() !== fen) return;
          st.result = res;
          show(st, el);
        }).catch(() => {});
    }
  }

  function placementMap(pl) {
    const out = {};
    pl.split('/').forEach((row, i) => { let f = 0; for (const ch of row) { if (/\d/.test(ch)) f += +ch; else { out[FILES[f] + (8 - i)] = ch; f++; } } });
    return out;
  }

  // ------------------------------------------------------------------ drawing
  function overlay() {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2147483000;display:none';
    const root = host.attachShadow({mode: 'closed'});
    root.innerHTML = `<style>
      svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
      .lab{position:absolute;right:0;bottom:100%;margin-bottom:4px;font:600 13px/1.2 system-ui,sans-serif;color:#e6e9ee;
           background:rgba(14,17,22,.88);border-left:3px solid var(--c);border-radius:5px;padding:4px 8px;white-space:nowrap}
    </style><svg viewBox="0 0 8 8" preserveAspectRatio="none"></svg><div class="lab"></div>`;
    host._svg = root.querySelector('svg');
    host._lab = root.querySelector('.lab');
    document.documentElement.appendChild(host);
    return host;
  }

  function centre(sq, black) {
    const f = FILES.indexOf(sq[0]), r = +sq[1];
    return black ? [7 - f + 0.5, r - 1 + 0.5] : [f + 0.5, 8 - r + 0.5];
  }

  function arrow(x0, y0, x1, y1, wid) {
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
    const head = Math.min(wid * 2.2, L * 0.6), hw = wid * 1.5, bx = x1 - ux * head, by = y1 - uy * head;
    const P = [[x0 + nx * wid / 2, y0 + ny * wid / 2], [bx + nx * wid / 2, by + ny * wid / 2], [bx + nx * hw, by + ny * hw], [x1, y1],
               [bx - nx * hw, by - ny * hw], [bx - nx * wid / 2, by - ny * wid / 2], [x0 - nx * wid / 2, y0 - ny * wid / 2]];
    return P.map(p => p[0].toFixed(3) + ',' + p[1].toFixed(3)).join(' ');
  }

  // win chance (0 to 100) for the side to move, lichess's curve; engine scores are from the side to move's view
  const winChance = l => l.mate != null ? (l.mate > 0 ? 100 : 0) : 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * l.cp)) - 1);

  const score = (l, turn) => {
    if (l.mate != null) { const m = turn === 'w' ? l.mate : -l.mate; return m > 0 ? '#' + m : '#-' + -m; }
    if (l.cp == null) return '';
    const v = (turn === 'w' ? l.cp : -l.cp) / 100;
    return (v >= 0 ? '+' : '') + v.toFixed(2);
  };

  function show(st, el) {
    const ov = st.ov, res = st.result;
    if (!S.on || !res) { ov.style.display = 'none'; return; }
    ov.style.display = 'block';
    const turn = st.pos.turn, mine = turn === (st.black ? 'b' : 'w');
    const col = res.error ? '255,77,79' : mine ? '76,195,138' : '90,169,255';
    let svg = '', text = '';
    if (res.thinking) text = '…';
    else if (res.over) text = 'Game over';
    else if (res.error) text = res.error;
    else if (res.lines && res.lines.length) {
      const g = new Chess(st.game.fen());
      const sans = [];
      res.lines.forEach(l => {
        try { sans.push(g.move({from: l.pv[0].slice(0, 2), to: l.pv[0].slice(2, 4), promotion: l.pv[0][4] || 'q'}).san); g.undo(); }
        catch (e) { sans.push(l.pv[0]); }
      });
      // a move that gives up more than S.blunder points of win chance against the best one is weak: hidden, red or shown
      const bestWin = winChance(res.lines[0]);
      const weak = res.lines.map((l, i) => i > 0 && bestWin - winChance(l) > S.blunder);
      const only = res.lines.length > 1 && weak.slice(1).every(Boolean);
      for (let i = res.lines.length - 1; i >= 0; i--) {
        if (weak[i] && S.weak === 'hide') continue;
        const u = res.lines[i].pv[0], [x0, y0] = centre(u.slice(0, 2), st.black), [x1, y1] = centre(u.slice(2, 4), st.black);
        const best = i === 0, dashed = best && st.pos.how === 'guess';
        const fill = weak[i] && S.weak === 'red' ? 'rgba(255,77,79,0.55)' : `rgba(${col},${best ? 0.85 : 0.5})`;
        svg += `<polygon points="${arrow(x0, y0, x1, y1, best ? 0.2 : 0.11)}" fill="${fill}"` +
               (dashed ? ` stroke="rgba(255,255,255,.9)" stroke-width="0.03" stroke-dasharray="0.08 0.06"` : '') + '/>';
      }
      text = `${turn === 'w' ? 'White' : 'Black'}: ${sans[0]} ${score(res.lines[0], turn)}${only ? ' · only move' : ''}`;
      ov._lab.title = res.lines.map((l, i) => `${score(l, turn)}  ${sans[i]}${weak[i] ? '  (weak)' : ''}`).join('\n') +
        `\n${res.engine}${st.pos.how === 'guess' ? ' · side to move guessed' : ''}`;
      ov.dataset.weak = weak.map(w => w ? 1 : 0).join('');
      ov.dataset.only = only ? '1' : '';
    }
    // what is drawn, on the overlay itself (tools/e2e.py reads it)
    Object.assign(ov.dataset, {fen: st.game ? st.game.fen() : '', how: st.pos ? st.pos.how : '',
      best: res.lines && res.lines.length ? res.lines[0].pv[0] : '', state: res.thinking ? 'thinking' : res.error ? 'error' : 'done'});
    ov._svg.innerHTML = svg;
    ov._lab.textContent = text;
    ov._lab.style.setProperty('--c', `rgb(${col})`);
    ov._lab.style.display = S.label && text ? 'block' : 'none';
    place(el, ov);
  }

  function place(el, ov) {
    const b = el.getBoundingClientRect();
    const k = `${b.left},${b.top},${b.width},${b.height}`;
    if (ov._k === k) return;
    ov._k = k;
    Object.assign(ov.style, {left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px'});
  }

  // keep each overlay on its board as the page scrolls or resizes
  (function follow() {
    for (const [el, st] of states) if (st.ov.style.display !== 'none') place(el, st.ov);
    requestAnimationFrame(follow);
  })();
  schedule(0);
})();
