// Pawn (github.com/d3xvn/pawn, MIT) in plain JavaScript: the same network as pawn/model.py, read from its own
// pawn-1m.safetensors, run in float32. No search: one pass scores every move.
// Works in a worker (importScripts, then self.Pawn) and in Node (require) for tests.
(function (root) {
  'use strict';

  const PIECES = 'PNBRQK';

  function bf16ToF32(u16) {
    const out = new Float32Array(u16.length);
    const u32 = new Uint32Array(out.buffer);
    for (let i = 0; i < u16.length; i++) u32[i] = u16[i] << 16;
    return out;
  }

  // safetensors: 8-byte header length, JSON header, raw little-endian tensors
  function readSafetensors(buf) {
    const dv = new DataView(buf);
    const n = Number(dv.getBigUint64(0, true));
    const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n)));
    const base = 8 + n, out = {};
    for (const [name, t] of Object.entries(header)) {
      if (name === '__metadata__') continue;
      const [a, b] = t.data_offsets;
      const bytes = buf.slice(base + a, base + b);
      if (t.dtype === 'F32') out[name] = new Float32Array(bytes);
      else if (t.dtype === 'BF16') out[name] = bf16ToF32(new Uint16Array(bytes));
      else throw new Error('unsupported dtype ' + t.dtype);
      out[name].shape = t.shape;
    }
    return out;
  }

  // y[n][o] = sum_i x[n][i] * W[o][i] + b[o]   (W stored [out, in], like nn.Linear)
  function linear(x, n, inD, W, outD, b) {
    const y = new Float32Array(n * outD);
    for (let r = 0; r < n; r++) {
      const xo = r * inD, yo = r * outD;
      for (let o = 0; o < outD; o++) {
        let s = b ? b[o] : 0;
        const wo = o * inD;
        for (let i = 0; i < inD; i++) s += x[xo + i] * W[wo + i];
        y[yo + o] = s;
      }
    }
    return y;
  }

  function rmsnorm(x, n, d, w, eps = 1e-5) {
    const y = new Float32Array(n * d);
    for (let r = 0; r < n; r++) {
      let ss = 0;
      for (let i = 0; i < d; i++) ss += x[r * d + i] * x[r * d + i];
      const k = 1 / Math.sqrt(ss / d + eps);
      for (let i = 0; i < d; i++) y[r * d + i] = x[r * d + i] * k * w[i];
    }
    return y;
  }

  function layernorm(x, n, d, w, b, eps = 1e-5) {
    const y = new Float32Array(n * d);
    for (let r = 0; r < n; r++) {
      let m = 0;
      for (let i = 0; i < d; i++) m += x[r * d + i];
      m /= d;
      let v = 0;
      for (let i = 0; i < d; i++) { const t = x[r * d + i] - m; v += t * t; }
      const k = 1 / Math.sqrt(v / d + eps);
      for (let i = 0; i < d; i++) y[r * d + i] = (x[r * d + i] - m) * k * w[i] + b[i];
    }
    return y;
  }

  // erf to about 1e-7 (Abramowitz and Stegun 7.1.26 is too coarse near 0; this is W. J. Cody's rational form)
  function erf(x) {
    const s = x < 0 ? -1 : 1;
    x = Math.abs(x);
    const t = 1 / (1 + 0.5 * x);
    const y = 1 - t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 +
      t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
    return s * y;
  }
  // MLX runs the blocks in bfloat16: round to it where MLX stores a result, so near ties break the same way
  const R16 = new Float32Array(1), U16 = new Uint32Array(R16.buffer);
  function r16(a) {
    for (let i = 0; i < a.length; i++) {
      R16[0] = a[i];
      const u = U16[0];
      U16[0] = ((u + 0x7FFF + ((u >>> 16) & 1)) >>> 16) << 16;
      a[i] = R16[0];
    }
    return a;
  }
  const gelu = v => 0.5 * v * (1 + erf(v / Math.SQRT2));
  const silu = v => v / (1 + Math.exp(-v));

  class Model {
    constructor(weights, cfg) {
      this.w = weights;
      this.cfg = Object.assign({dim: 96, layers: 8, heads: 4, mlp_mult: 2.0, gab: true, gab_pool: 4, gab_hidden: 32,
        gab_templates: 16, policy_dim: 32, value_dim: 8}, cfg || {});
    }

    static fromBuffer(buf, cfg) { return new Model(readSafetensors(buf), cfg); }

    // board: 64 ints 0..12 (a1 = 0, seen from the side to move), castle 0..15, ep 0..8
    // -> {policy: Float32Array(4096) logits, from*64+to; value: win chance for the side to move}
    forward(board, castle, ep) {
      const W = this.w, c = this.cfg, D = c.dim, T = 64, H = c.heads, HD = D / H;
      let x = new Float32Array(T * D);
      const pe = W['piece.weight'], sq = W['square'], ce = W['castle.weight'], ee = W['ep.weight'];
      for (let t = 0; t < T; t++)
        for (let d = 0; d < D; d++)
          x[t * D + d] = pe[board[t] * D + d] + sq[t * D + d] + ce[castle * D + d] + ee[ep * D + d];
      r16(x);
      const tw = W['templates.weight'], tb = W['templates.bias'];
      for (let L = 0; L < c.layers; L++) {
        const p = 'blocks.' + L + '.';
        const y = r16(rmsnorm(x, T, D, W[p + 'n1.weight']));
        const qkv = r16(linear(y, T, D, W[p + 'qkv.weight'], 3 * D));
        // q, k, v per head; q and k normalised per head
        const q = new Float32Array(H * T * HD), k = new Float32Array(H * T * HD), v = new Float32Array(H * T * HD);
        for (let t = 0; t < T; t++)
          for (let h = 0; h < H; h++)
            for (let d = 0; d < HD; d++) {
              const o = (h * T + t) * HD + d;
              q[o] = qkv[t * 3 * D + 0 * D + h * HD + d];
              k[o] = qkv[t * 3 * D + 1 * D + h * HD + d];
              v[o] = qkv[t * 3 * D + 2 * D + h * HD + d];
            }
        const qn = r16(rmsnorm(q, H * T, HD, W[p + 'qn.weight']));
        const kn = r16(rmsnorm(k, H * T, HD, W[p + 'kn.weight']));
        // geometric attention bias: pool the normed tokens, mix a bank of 64x64 templates per head
        let bias = null;
        if (c.gab) {
          const P = c.gab_pool, chunk = D / P, z0 = new Float32Array(T * P);
          for (let t = 0; t < T; t++)
            for (let g = 0; g < P; g++) {
              let s = 0;
              for (let i = 0; i < chunk; i++) s += y[t * D + g * chunk + i];
              z0[t * P + g] = s / chunk;
            }
          let z = linear(z0, 1, T * P, W[p + 'gab.compress.weight'], c.gab_hidden, W[p + 'gab.compress.bias']).map(gelu);
          z = layernorm(z, 1, c.gab_hidden, W[p + 'gab.norm1.weight'], W[p + 'gab.norm1.bias']);
          z = linear(z, 1, c.gab_hidden, W[p + 'gab.mix.weight'], H * c.gab_templates, W[p + 'gab.mix.bias']).map(gelu);
          z = layernorm(z, H, c.gab_templates, W[p + 'gab.norm2.weight'], W[p + 'gab.norm2.bias']);
          bias = r16(linear(z, H, c.gab_templates, tw, T * T, tb));   // (H, 64*64), cast to the blocks' type
        }
        const scale = 1 / Math.sqrt(HD), att = new Float32Array(T * D), sc = new Float32Array(T);
        for (let h = 0; h < H; h++)
          for (let i = 0; i < T; i++) {
            let mx = -Infinity;
            const qo = (h * T + i) * HD;
            for (let j = 0; j < T; j++) {
              const ko = (h * T + j) * HD;
              let s = 0;
              for (let d = 0; d < HD; d++) s += qn[qo + d] * kn[ko + d];
              s = s * scale + (bias ? bias[h * T * T + i * T + j] : 0);
              sc[j] = s;
              if (s > mx) mx = s;
            }
            let sum = 0;
            for (let j = 0; j < T; j++) { sc[j] = Math.exp(sc[j] - mx); sum += sc[j]; }
            for (let d = 0; d < HD; d++) {
              let a = 0;
              for (let j = 0; j < T; j++) a += sc[j] * v[(h * T + j) * HD + d];
              att[i * D + h * HD + d] = a / sum;
            }
          }
        r16(att);
        const pr = r16(linear(att, T, D, W[p + 'proj.weight'], D));
        for (let i = 0; i < x.length; i++) x[i] += pr[i];
        r16(x);
        const z2 = r16(rmsnorm(x, T, D, W[p + 'n2.weight']));
        const hid = Math.round(c.mlp_mult * D);
        const up = r16(linear(z2, T, D, W[p + 'up.weight'], 2 * hid));
        const act = new Float32Array(T * hid);
        for (let t = 0; t < T; t++)
          for (let i = 0; i < hid; i++) act[t * hid + i] = silu(up[t * 2 * hid + i]) * up[t * 2 * hid + hid + i];
        r16(act);
        const dn = r16(linear(act, T, hid, W[p + 'down.weight'], D));
        for (let i = 0; i < x.length; i++) x[i] += dn[i];
        r16(x);
      }
      const xn = rmsnorm(x, T, D, W['norm.weight']);
      const PD = c.policy_dim;
      const pq = linear(xn, T, D, W['pq.weight'], PD, W['pq.bias']);
      const pk = linear(xn, T, D, W['pk.weight'], PD, W['pk.bias']);
      const policy = new Float32Array(T * T), ps = 1 / Math.sqrt(PD);
      for (let i = 0; i < T; i++)
        for (let j = 0; j < T; j++) {
          let s = 0;
          for (let d = 0; d < PD; d++) s += pq[i * PD + d] * pk[j * PD + d];
          policy[i * T + j] = s * ps;
        }
      const v1 = linear(xn, T, D, W['v1.weight'], c.value_dim, W['v1.bias']).map(gelu);
      const v2 = linear(v1, 1, T * c.value_dim, W['v2.weight'], 64, W['v2.bias']).map(gelu);
      const v3 = linear(v2, 1, 64, W['v3.weight'], 1, W['v3.bias'])[0];
      return {policy, value: 1 / (1 + Math.exp(-v3))};
    }
  }

  // FEN -> network input, seen from the side to move (pawn/board.py encode_fen)
  function encodeFen(fen) {
    const [placement, stm, castling, ep] = fen.split(' ');
    const flip = stm === 'b';
    const board = new Int32Array(64);
    let rank = 7, file = 0;
    for (const ch of placement) {
      if (ch === '/') { rank--; file = 0; continue; }
      if (ch >= '1' && ch <= '8') { file += +ch; continue; }
      const white = ch === ch.toUpperCase();
      const mine = white !== flip;
      let s = rank * 8 + file;
      if (flip) s ^= 56;
      board[s] = (mine ? 1 : 7) + PIECES.indexOf(ch.toUpperCase());
      file++;
    }
    let c = 0;
    if (castling !== '-') {
      const [ok, oq, pk, pq] = flip ? ['k', 'q', 'K', 'Q'] : ['K', 'Q', 'k', 'q'];
      c = (castling.includes(ok) ? 1 : 0) | (castling.includes(oq) ? 2 : 0) | (castling.includes(pk) ? 4 : 0) | (castling.includes(pq) ? 8 : 0);
    }
    const e = ep === '-' ? 0 : ep.charCodeAt(0) - 96;
    return {board, castle: c, ep: e, flip};
  }

  function moveIndex(uci, flip) {
    let f = (uci.charCodeAt(0) - 97) + 8 * (uci.charCodeAt(1) - 49);
    let t = (uci.charCodeAt(2) - 97) + 8 * (uci.charCodeAt(3) - 49);
    if (flip) { f ^= 56; t ^= 56; }
    return f * 64 + t;
  }

  const api = {Model, readSafetensors, encodeFen, moveIndex};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Pawn = api;
})(typeof self !== 'undefined' ? self : this);
