// Collects many boxes and quads into one geometry, so a whole block costs a handful of draw calls.
import { BufferGeometry, Float32BufferAttribute, Color } from 'three';
import { at } from './track.js';
const tmp = new Color();
export class Geo {
  p = []; n = []; u = []; c = []; i = [];
  quad(a, b, c, d, nrm, uv, col) { // corners anticlockwise from bottom left
    const k = this.p.length / 3; this.p.push(...a, ...b, ...c, ...d);
    for (let j = 0; j < 4; j++) { this.n.push(...nrm); this.c.push(col[0], col[1], col[2]); }
    this.u.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]); this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  // Box in a street frame f: x along the wall, y up, z out towards the road. faces: any of f b l r t d.
  box(f, cx, cy, cz, sx, sy, sz, { col = '#fff', faces = 'fblrt', uv = [1, 1], rect = null, gain = 1, off = [0, 0] } = {}) {
    const C = Array.isArray(col) ? col : (tmp.set(col), [tmp.r * gain, tmp.g * gain, tmp.b * gain]);
    const x = sx / 2, y = sy / 2, z = sz / 2, P = (a, b, c) => [f.x + f.ux * (cx + a) + f.nx * (cz + c), cy + b, f.z + f.uz * (cx + a) + f.nz * (cz + c)];
    const N = (a, b, c) => [f.ux * a + f.nx * c, b, f.uz * a + f.nz * c];
    const R = (w, h, o = 0) => rect || [(cx - x + o) / uv[0] + off[0], (cy - y) / uv[1] + off[1], (cx - x + o + w) / uv[0] + off[0], (cy - y + h) / uv[1] + off[1]];
    for (const s of faces) {
      if (s === 'f') this.quad(P(-x, -y, z), P(x, -y, z), P(x, y, z), P(-x, y, z), N(0, 0, 1), R(sx, sy), C);
      if (s === 'b') this.quad(P(x, -y, -z), P(-x, -y, -z), P(-x, y, -z), P(x, y, -z), N(0, 0, -1), R(sx, sy), C);
      if (s === 'r') this.quad(P(x, -y, z), P(x, -y, -z), P(x, y, -z), P(x, y, z), N(1, 0, 0), R(sz, sy), C);
      if (s === 'l') this.quad(P(-x, -y, -z), P(-x, -y, z), P(-x, y, z), P(-x, y, -z), N(-1, 0, 0), R(sz, sy), C);
      if (s === 't') this.quad(P(-x, y, z), P(x, y, z), P(x, y, -z), P(-x, y, -z), N(0, 1, 0), rect ? [0, 0, 0, 0] : [0, 0, .01, .01], C);
      if (s === 'd') this.quad(P(-x, -y, -z), P(x, -y, -z), P(x, -y, z), P(-x, -y, z), N(0, -1, 0), rect || [0, 0, .01, .01], C);
    }
  }
  build() {
    const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); g.computeBoundingSphere(); return g;
  }
}
// Frame standing at (s, d) with z facing the road centre (or facing oncoming cars when across is true).
export function frame(s, d, across = false) {
  const p = at(s), k = across ? null : -Math.sign(d) || 1, nx = across ? -p.tx : p.rx * k, nz = across ? -p.tz : p.rz * k;
  return { x: p.x + p.rx * d, z: p.z + p.rz * d, nx, nz, ux: nz, uz: -nx };
}
// Strip following the road. row(i, s) gives [d, y] pairs left to right plus a colour.
export function ribbon(from, to, step, row) {
  const g = new Geo(); let prev = null; const n = Math.round((to - from) / step);
  for (let i = 0; i <= n; i++) {
    const s = from + (to - from) * i / n, p = at(s), { pts, col = [1, 1, 1] } = row(i, s);
    const cur = pts.map(([d, y]) => [p.x + p.rx * d, y, p.z + p.rz * d]);
    if (prev) for (let j = 0; j < cur.length - 1; j++) {
      const a = prev.cur[j], b = prev.cur[j + 1], c = cur[j + 1], e = cur[j], dd = pts[j + 1][0] - pts[j][0], dy = pts[j + 1][1] - pts[j][1], l = Math.hypot(dd, dy) || 1;
      const k = g.p.length / 3; g.p.push(...a, ...b, ...c, ...e); for (let q = 0; q < 4; q++) { g.n.push(-dy / l * p.rx, dd / l, -dy / l * p.rz); g.c.push(...prev.col); }
      g.u.push(prev.pts[j][0], prev.s, prev.pts[j + 1][0], prev.s, pts[j + 1][0], s, pts[j][0], s); g.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    prev = { cur, pts, col, s };
  }
  return g.build();
}
