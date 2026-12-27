// Builds the street: road, kerbs, rails, buildings, signs, lamps, tunnel. Also the plain "before" city.
import * as T from 'three';
import { HALF, WALK, LENGTH, START, CROSSWALKS, TUNNEL, BOARDS, GANTRIES, at, distToRoad, wrapS } from './track.js';
import { Geo, frame, ribbon } from './geo.js';
import { rng, facade, signAtlas, ledBoard, plainFacade, blob, ATLAS, BAY, FLOOR } from './textures.js';

const CHUNK = 80, WALL = HALF + WALK;
export const uniforms = { uTime: { value: 0 }, uRefl: { value: null }, uReflM: { value: new T.Matrix4() }, uNoise: { value: null }, uWet: { value: 1 } };
const inTunnel = (s, pad = 0) => s > TUNNEL[0] - pad && s < TUNNEL[1] + pad;

// ---- road surface -------------------------------------------------------------------------
const MARKS = `
  float d = vRd.x, s = vRd.y, aw = fwidth(d) + .012, as_ = fwidth(s) + .012;
  #define BAND(x,a,w) (smoothstep(-(w),(w),(x)+(a)) * smoothstep(-(w),(w),(a)-(x)))
  float mark = BAND(abs(d) - ${(HALF - .55).toFixed(2)}, .09, aw);
  float dash = fract(s / 9.0) * 9.0;
  mark = max(mark, BAND(abs(d) - 2.55, .085, aw) * BAND(dash - 1.8, 1.7, as_));
  float cw[4] = float[4](${CROSSWALKS.map(c => c.toFixed(1)).join(',')});
  for (int i = 0; i < 4; i++) {
    float q = s - cw[i];
    float z = BAND(q, 2.0, as_);
    mark = mix(mark, BAND(abs(fract(d / 1.3) - .5) - .0, .26, aw / 1.3), z);
    mark = max(mark, BAND(q + 3.6, .2, as_) * step(abs(d), ${(HALF - .5).toFixed(1)}));
  }
  float fl = BAND(s - ${START.toFixed(1)}, 1.2, as_);
  mark = mix(mark, mod(floor(d / .8) + floor((s - ${START.toFixed(1)}) / .8), 2.0), fl);
`;
function roadMaterial(wet) {
  const m = wet ? new T.MeshStandardMaterial({ color: 0x0b0c10, roughness: .42, envMapIntensity: .12 }) : new T.MeshLambertMaterial({ color: 0x74849a });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vRd; varying vec4 vRefl; uniform mat4 uReflM;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRd = uv; vRefl = uReflM * modelMatrix * vec4(position, 1.0);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vRd; varying vec4 vRefl; uniform sampler2D uRefl, uNoise; uniform float uTime, uWet;')
      .replace('#include <map_fragment>', MARKS + (wet ? `
        vec4 n1 = texture2D(uNoise, vRd * vec2(.55, .55)), n2 = texture2D(uNoise, vRd * vec2(.045, .021)), n3 = texture2D(uNoise, vRd * vec2(.3, .07) + .37);
        mark *= smoothstep(.12, .5, n1.r + n3.g * .55) * .8;
        float tracks = exp(-pow((abs(mod(d + 7.65, 5.1) - 2.55) - .8) / .34, 2.0));
        diffuseColor.rgb *= .62 + .75 * n1.r; diffuseColor.rgb *= 1.0 - .25 * tracks;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.3, .29, .28), mark);
        float puddle = smoothstep(.40, .62, n2.g + .22 * tracks - .05);` : `diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.93), mark);`));
    if (wet) sh.fragmentShader = sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.62, .2, puddle);')
      .replace('#include <normal_fragment_maps>', `
        vec2 rip = (texture2D(uNoise, vRd * vec2(.21, .13)).ba - .5) * .5 + (n1.ba - .5) * mix(.55, .1, puddle);
        rip += (texture2D(uNoise, vRd * .45 + vec2(uTime * .9, uTime * .7)).ba - .5) * .16;
        normal = normalize((viewMatrix * vec4(rip.x * .35, 1.0, rip.y * .35, 0.0)).xyz);`)
      .replace('#include <opaque_fragment>', `
        vec2 ru = vRefl.xy / vRefl.w + rip * vec2(.045, .03);
        float dist = length(vViewPosition), spread = mix(.06, .014, puddle) * (1.0 + 4.0 / (dist + 4.0)), lod = mix(2.2, .5, puddle);
        vec3 refl = vec3(0.0); float tw = 0.0; // smear upwards and downwards like light on wet tarmac
        for (int i = 0; i < 9; i++) { float t = (float(i) - 4.0) / 4.0, w = 1.0 - .7 * abs(t); refl += w * min(textureLod(uRefl, clamp(ru + vec2(0.0, t * spread), .002, .998), lod).rgb, vec3(6.0)); tw += w; }
        float cosv = clamp(dot(normalize(vViewPosition), normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz)), 0.0, 1.0);
        float fr = .34 + .9 * pow(1.0 - cosv, 2.0);
        outgoingLight += refl / tw * fr * mix(.6, 1.4, puddle) * (1.0 - .55 * mark) * uWet;
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'road' + wet;
  return m;
}
// Lamplight pooling on the lower floors of the walls.
function streetLit(m) {
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * (vec3(1.0, .46, .15) * .13 * exp(-abs(vWp.y - 5.0) / 6.0) + vec3(.06, .11, .2) * .22 * smoothstep(8.0, 45.0, vWp.y));`);
  };
  m.customProgramCacheKey = () => 'street'; return m;
}

export function buildCity(scene, plain) {
  const r = rng(2024), atlasTex = signAtlas(), led = ledBoard(), soft = blob();
  const cell = ([x, y, w, h]) => [(x + 2) / 2048, 1 - (y + h - 2) / 2048, (x + w - 2) / 2048, 1 - (y + 2) / 2048];
  const M = {
    wall: [0, 1, 2].map(i => { const f = facade(i, 40 + i); return streetLit(new T.MeshStandardMaterial({ map: f.map, emissiveMap: f.emissive, emissive: 0xffffff, emissiveIntensity: 1.0, roughnessMap: f.rough, roughness: 1, vertexColors: true, envMapIntensity: .55 })); }),
    trim: streetLit(new T.MeshStandardMaterial({ vertexColors: true, roughness: .6, metalness: .25, envMapIntensity: .4 })),
    sign: new T.MeshBasicMaterial({ map: atlasTex, vertexColors: true }),
    glow: new T.MeshBasicMaterial({ vertexColors: true }),
    wire: new T.LineBasicMaterial({ color: 0x050505 }),
    pave: streetLit(new T.MeshStandardMaterial({ color: 0x2c2a29, roughness: .5, envMapIntensity: .3 })),
  };
  const plainM = ['#1f6f86', '#a8472d', '#2c5b8f', '#c58a4a'].map(c => new T.MeshBasicMaterial({ map: plainFacade(c), vertexColors: true }));

  // Ribbons in lengths of one chunk so off-screen road is skipped
  const road = [], paveMat = new T.MeshLambertMaterial({ color: 0xb9bec6 }), kerbMat = new T.MeshLambertMaterial({ vertexColors: true });
  const wetM = roadMaterial(true), dryM = roadMaterial(false);
  const kerbN = streetLit(new T.MeshStandardMaterial({ vertexColors: true, roughness: .35 })), railM = streetLit(new T.MeshStandardMaterial({ color: 0x55585e, roughness: .35, metalness: .8, side: T.DoubleSide }));
  for (let a = 0; a < LENGTH; a += CHUNK) {
    const b = Math.min(LENGTH, a + CHUNK), add = (g, night, day) => { if (night) { const m = new T.Mesh(g, night); scene.add(m); if (night === wetM) { m.layers.set(1); road.push(m); } } if (day) plain.add(new T.Mesh(g, day)); };
    add(ribbon(a, b, 2, () => ({ pts: [-HALF, -4, 0, 4, HALF].map(d => [d, 0]) })), wetM, dryM);
    for (const q of [-1, 1]) {
      const flip = p => q > 0 ? p : p.map(([d, y]) => [-d, y]).reverse();
      add(ribbon(a, b, 4, () => ({ pts: flip([[HALF + .5, .16], [WALL + 9, .16]]) })), M.pave, paveMat);
      add(ribbon(a, b, 2, (i, s) => { const k = at(s).k * q; return { pts: flip([[HALF - .02, 0], [HALF + .12, .12], [HALF + .5, .16]]), col: -k > .0038 ? (i % 2 ? [.85, .07, .03] : [.85, .85, .82]) : [.42, .42, .42] }; }), kerbN, kerbMat);
      add(ribbon(a, b, 4, () => ({ pts: [[q * (HALF + .62), .42], [q * (HALF + .56), .56], [q * (HALF + .62), .72]] })), railM, null);
    }
  }

  // Buildings, grouped by chunk
  const chunks = {}, chunk = s => chunks[Math.floor(wrapS(s) / CHUNK)] ||= { wall: [new Geo(), new Geo(), new Geo()], trim: new Geo(), sign: new Geo(), glow: new Geo(), wire: [], plain: plainM.map(() => new Geo()) };
  const tints = [[.62, .5, .42], [.5, .52, .56], [.66, .56, .44], [.45, .4, .4], [.56, .4, .33]];
  const clear = (f, w, depth) => { for (const x of [-w / 2, 0, w / 2]) if (distToRoad(f.x + f.ux * x - f.nx * depth, f.z + f.uz * x - f.nz * depth) < WALL + 1) return false; return true; };
  for (const side of [-1, 1]) {
    let s = 0, idx = 0;
    while (s < LENGTH - 4) {
      let bays = 2 * (2 + (r() * 3 | 0)); const w = bays * BAY, k = at(s + w / 2).k, ds = (w + .15) / (1 + side * (WALL + 1) * k), mid = s + ds / 2;
      const f = frame(mid, side * (WALL + .5)), c = chunk(mid), depth = 14; s += ds; idx++;
      if (!clear(f, w, depth)) continue;
      const floors = 6 + (r() * r() * 14 | 0), h = floors * FLOOR, st = r() * 3 | 0, tint = tints[r() * tints.length | 0], off = [(r() * 8 | 0) / 8, (r() * 8 | 0) / 8], uv = [8 * BAY, 8 * FLOOR];
      c.wall[st].box(f, 0, FLOOR + h / 2, -depth / 2, w, h, depth, { uv, off, col: tint, faces: 'flr' });
      const dark = tint.map(v => v * .22), pale = tint.map(v => v * .45);
      c.trim.box(f, 0, FLOOR + h + .4, -depth / 2 + .3, w + .5, .8, depth + .6, { col: pale }); // cornice
      for (let y = 1; y < floors; y += st === 1 ? 1 : 2 + (r() * 2 | 0)) c.trim.box(f, 0, FLOOR + y * FLOOR, .12, w, .28, .3, { col: pale, faces: 'ftd' });
      for (let b = 0; b <= bays; b += st === 1 ? 1 : 2) c.trim.box(f, -w / 2 + b * BAY + (b ? (b === bays ? -.2 : 0) : .2), FLOOR + h / 2, .16, st === 1 ? .16 : .42, h, .34, { col: st === 1 ? dark : pale, faces: 'flr' });
      for (let a = 0; a < floors * .8; a++) c.trim.box(f, -w / 2 + (r() * bays | 0) * BAY + BAY / 2, FLOOR * (1.12 + (r() * (floors - 1) | 0)), .42, 1, .62, .6, { col: [.3, .3, .31], faces: 'flrtd' }); // air conditioners
      if (r() < .5) c.trim.box(f, (r() - .5) * w * .5, FLOOR + h + 2.6, -4, 3, 3.6, 3, { col: [.12, .1, .1] });
      if (r() < .3) c.trim.box(f, (r() - .5) * w * .6, FLOOR + h + 5, -3, .12, 9, .12, { col: [.05, .05, .05] });
      // shopfronts
      const shops = bays / 2; for (let q = 0; q < shops; q++) c.sign.box(f, -w / 2 + (q + .5) * 2 * BAY, 1.75, .02, 2 * BAY, 3.5, .1, { rect: cell(ATLAS.shops[r() * 8 | 0]), faces: 'f', col: Array(3).fill([.12, .3, .55, .8, 1.1][r() * 5 | 0]) });
      const nm = r() * 8 | 0; c.trim.box(f, 0, 3.75, .35, w, 1.15, .7, { col: [.05, .045, .045], faces: 'flrtd' });
      c.sign.box(f, 0, 3.75, .72, 5.6, 1.02, .02, { rect: cell(ATLAS.names[nm]), faces: 'f', col: [2.2, 2.2, 2.2] });
      const strip = [[2.8, 1.1, .3], [2.6, .32, .14], [.3, 1.9, 1.8]][r() * 3 | 0]; c.glow.box(f, 0, 3.1, .72, w * .94, .07, .05, { col: strip, faces: 'fd' });
      if (r() < .3) c.glow.box(f, 0, FLOOR * (2 + (r() * 3 | 0)), .3, w * .96, .06, .05, { col: strip, faces: 'f' });
      // hanging signs, facing the traffic
      if (!inTunnel(mid, 4)) for (let q = 0; q < 1 + (r() * 2.2 | 0); q++) {
        const g = frame(mid + (r() - .5) * ds * .8, side * (WALL - .75 - r() * .3), true), H = 4.6 + r() * 4.2, W = H * .21 + .1, y = 5.4 + r() * 5 + H / 2, b = 1.4 + r() * 1.1;
        c.trim.box(g, 0, y, 0, W + .14, H + .14, .24, { col: [.03, .03, .03], faces: 'fblrtd' });
        c.sign.box(g, 0, y, 0, W, H, .27, { rect: cell(ATLAS.vert[(idx * 5 + q * 3 + (r() * 3 | 0)) % 14]), faces: 'fb', col: [b, b, b] });
        c.trim.box(g, side * .7, y + H * .3, 0, 1.2, .08, .08, { col: [.03, .03, .03] }); c.trim.box(g, side * .7, y - H * .3, 0, 1.2, .08, .08, { col: [.03, .03, .03] });
      }
      const pc = r() * 4 | 0; c.plain[pc].box(f, 0, h / 2 + 2, -depth / 2, w, h + 4, depth, { uv: [14, 14], faces: 'f', col: [1, 1, 1] }); c.plain[pc].box(f, 0, h / 2 + 2, -depth / 2, w, h + 4, depth, { uv: [14, 14], faces: 'lr', col: [.78, .78, .8] });
    }
    for (s = 10; s < LENGTH; s += 34) { // towers behind the front row
      const f = frame(s, side * (WALL + 17)), w = BAY * 2 * (3 + (r() * 3 | 0)), fl = 16 + (r() * 20 | 0), h = fl * FLOOR; if (!clear(f, w, 18) || !clear(f, w, 0)) continue;
      const c = chunk(s), st = r() * 3 | 0, t = tints[r() * 5 | 0].map(v => v * .7);
      c.wall[st].box(f, 0, h / 2, -9, w, h, 18, { uv: [8 * BAY, 8 * FLOOR], off: [(r() * 8 | 0) / 8, 0], col: t, faces: 'flr' }); c.trim.box(f, 0, h + .5, -9, w + .6, 1, 18.6, { col: t });
      const pc = r() * 4 | 0; c.plain[pc].box(f, 0, h / 2, -9, w, h, 18, { uv: [14, 14], faces: 'flr', col: [.92, .92, .94] });
    }
  }

  // Overhead wires
  for (let s = 6; s < LENGTH; s += 13) if (!inTunnel(s, 6)) {
    const y = 8.5 + r() * 5, a = at(s), b = at(s + (r() - .5) * 22), c = chunk(s), q = 9;
    for (let i = 0; i < q; i++) for (const j of [i, i + 1]) { const t = j / q, sag = 1.6 * 4 * t * (1 - t), D = WALL; c.wire.push((a.x - a.rx * D) * (1 - t) + (b.x + b.rx * D) * t, y - sag, (a.z - a.rz * D) * (1 - t) + (b.z + b.rz * D) * t); }
  }
  // Chevrons on the outside of bends, direction signs, gantries, speed boards
  for (let s = 0; s < LENGTH; s += 13) { const k = at(s + 25).k; if (Math.abs(k) > .0055) { const o = k > 0 ? 1 : -1, g = frame(s, o * (HALF + 1.5), true), c = chunk(s); c.sign.box(g, 0, 1.75, .05, 1.15, 1.15, .06, { rect: cell(k > 0 ? ATLAS.chevL : ATLAS.chevR), faces: 'f', col: [1.25, 1.25, 1.25] }); c.trim.box(g, 0, .9, 0, .1, 1.8, .06, { col: [.1, .1, .1] }); } }
  for (const s of [330, 560, 1160, 1460, 1720, 2000, 2380]) { const g = frame(s, 1.5, true), c = chunk(s); c.sign.box(g, 0, 7.6, .1, 3.8, 2.2, .1, { rect: cell(at(s + 60).k > 0 ? ATLAS.dirL : ATLAS.dirR), faces: 'f', col: [1.1, 1.1, 1.1] }); c.trim.box(g, 3.5, 8.9, 0, 15, .22, .22, { col: [.1, .1, .11], faces: 'fbtd' }); c.trim.box(g, HALF + .2, 4.5, 0, .28, 9, .28, { col: [.1, .1, .11] }); }
  for (const s of GANTRIES) {
    const g = frame(s, 0, true), c = chunk(s), steel = [.55, .56, .58];
    for (const q of [-1, 1]) { c.trim.box(g, q * (HALF + 1.4), 4.6, 0, 1.1, 9.2, 1.1, { col: steel }); c.trim.box(g, q * (HALF + 1.4), .7, 0, 1.5, 1.4, 1.5, { col: [.12, .1, .06] }); c.glow.box(g, q * (HALF + 1.4), 5.2, .57, .12, 6.4, .03, { col: [2.4, 1.6, .5], faces: 'f' }); }
    for (const y of [7.4, 8.6]) for (const z of [-.45, .45]) c.trim.box(g, 0, y, z, 2 * HALF + 3, .16, .16, { col: steel, faces: 'fbtd' });
    for (let x = -HALF - 1; x < HALF + 1; x += 1.2) { c.trim.box(g, x, 8, .45, .09, 1.2, .09, { col: steel, faces: 'flr' }); c.trim.box(g, x + .6, 7.4, 0, .09, .09, .9, { col: steel, faces: 'lrtd' }); }
    c.trim.box(g, 0, 9.7, 0, 14.4, 2, .7, { col: [.4, .4, .42] }); c.sign.box(g, 0, 9.7, .4, 13.8, 1.6, .02, { rect: cell(ATLAS.panel), faces: 'f', col: [1.7, 1.7, 1.7] });
    if (s === START) c.sign.box(g, 0, 6.6, .5, 14, 1, .02, { rect: cell(ATLAS.flag), faces: 'f', col: [1.4, 1.4, 1.4] });
  }
  const boardM = new T.MeshBasicMaterial({ map: led, color: new T.Color(1.9, 1.9, 1.9) });
  for (const s of BOARDS) { const g = frame(s, 0, true), c = chunk(s), b = new Geo(); b.box(g, 0, 7.6, .3, 4.4, 2.2, .1, { rect: [0, 0, 1, 1], faces: 'f' }); scene.add(new T.Mesh(b.build(), boardM)); c.trim.box(g, 0, 7.6, 0, 4.8, 2.6, .5, { col: [.03, .03, .03] }); c.trim.box(g, 0, 8.7, -.1, 2 * HALF + 3, .2, .2, { col: [.08, .08, .08], faces: 'fbtd' }); for (const q of [-1, 1]) { c.trim.box(g, q * (HALF + 1.2), 4.5, 0, .28, 9, .28, { col: [.08, .08, .08] }); c.sign.box(g, q * (HALF + 1.2), 5.6, .2, 1.3, 1.3, .02, { rect: cell(ATLAS.flag), faces: 'f', col: [1, 1, 1] }); } }
  // The lit underpass
  for (let s = TUNNEL[0]; s <= TUNNEL[1]; s += 9) {
    const g = frame(s, 0, true), c = chunk(s), conc = [.24, .245, .27];
    for (const q of [-1, 1]) {
      const x = q * (HALF + 1.9); c.trim.box(g, x, 3.7, 0, 1.3, 7.4, 1.3, { col: conc }); c.trim.box(g, x, .6, 0, 1.8, 1.2, 1.8, { col: [.06, .05, .05] }); c.trim.box(g, x - q * .3, 7, 0, 2.3, .8, 1.9, { col: conc, faces: 'fblrtd' });
      for (const o of [-.45, .45]) c.glow.box(g, x + o, 4, .67, .07, 5.6, .03, { col: [2.6, 1.9, .75], faces: 'f' }); c.glow.box(g, x - q * .67, 4, 0, .03, 5.6, .08, { col: [2.6, 1.9, .75], faces: 'lr' });
    }
    c.trim.box(g, 0, 8, 0, 2 * HALF + 7, 1.2, 1, { col: [.13, .135, .155], faces: 'fbtd' }); c.glow.box(g, 0, 7.36, .2, 5.4, .06, .5, { col: [3, 3.1, 3.3], faces: 'fbd' });
    for (const q of [-1, 1]) for (let i = 0; i < 5; i++) c.glow.box(g, q * (4.6 + i * .55), 7.36, .2, .22, .06, .7, { col: [2.7, 1.8, .4], faces: 'fbd' });
  }
  for (let s = TUNNEL[0]; s < TUNNEL[1]; s += 9) chunk(s).trim.box(frame(s + 4.5, 0, true), 0, 8.75, 0, 2 * HALF + 7, .3, 10.5, { col: [.09, .09, .11], faces: 'td' });

  for (const key in chunks) {
    const c = chunks[key], add = (g, m, to = scene) => { if (g.i.length) to.add(new T.Mesh(g.build(), m)); };
    c.wall.forEach((g, i) => add(g, M.wall[i])); add(c.trim, M.trim); add(c.sign, M.sign); add(c.glow, M.glow); c.plain.forEach((g, i) => add(g, plainM[i], plain));
    if (c.wire.length) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(c.wire, 3)); const l = new T.LineSegments(g, M.wire); l.layers.set(1); scene.add(l); }
  }

  // Street lamps and traffic lights are instanced
  const lamps = []; for (let s = 14, i = 0; s < LENGTH - 6; s += 27, i++) if (!inTunnel(s, 8)) lamps.push({ s, side: i % 2 ? 1 : -1 });
  const pole = new Geo(), f0 = { x: 0, z: 0, ux: 1, uz: 0, nx: 0, nz: 1 }, head = new Geo();
  pole.box(f0, 0, 3.8, 0, .16, 7.6, .16, { faces: 'fblr' }); pole.box(f0, 0, 7.55, 1.4, .1, .1, 2.9, { faces: 'lrtd' }); pole.box(f0, 0, .5, 0, .34, 1, .34, { faces: 'fblrt' }); pole.box(f0, 0, 7.55, 2.9, .42, .14, 1, { faces: 'fblrt' });
  head.box(f0, 0, 7.46, 2.9, .36, .06, .9, { faces: 'fblrd' });
  const inst = (g, m, list, layer) => { const o = new T.InstancedMesh(g, m, list.length); list.forEach((x, i) => o.setMatrixAt(i, x)); o.frustumCulled = false; if (layer) o.layers.set(layer); scene.add(o); return o; };
  const basis = f => new T.Matrix4().makeBasis(new T.Vector3(f.ux, 0, f.uz), new T.Vector3(0, 1, 0), new T.Vector3(f.nx, 0, f.nz)).setPosition(f.x, 0, f.z);
  const lm = lamps.map(l => { const f = frame(l.s, l.side * (HALF + 1.1)); l.x = f.x + f.nx * 2.9; l.z = f.z + f.nz * 2.9; return basis(f); });
  inst(pole.build(), new T.MeshStandardMaterial({ color: 0x101113, roughness: .5, metalness: .6 }), lm); inst(head.build(), new T.MeshBasicMaterial({ color: new T.Color(7, 4.4, 1.9) }), lm);

  // Volumetric cones under the lamps
  const cone = new T.CylinderGeometry(.35, 4.6, 7.4, 20, 1, true); cone.translate(0, 3.7, 2.9);
  inst(cone, new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms,
    vertexShader: `varying vec3 vN, vV; varying float vY, vD; varying vec3 vW; void main(){ vec4 w = modelMatrix * instanceMatrix * vec4(position,1.); vec4 v = viewMatrix * w; vN = normalize(mat3(viewMatrix) * mat3(instanceMatrix) * normal); vV = normalize(-v.xyz); vY = position.y / 7.4; vD = -v.z; vW = w.xyz; gl_Position = projectionMatrix * v; }`,
    fragmentShader: `uniform sampler2D uNoise; uniform float uTime; varying vec3 vN, vV, vW; varying float vY, vD; void main(){ float e = pow(abs(dot(normalize(vN), normalize(vV))), 2.4), n = texture2D(uNoise, vec2(vW.x + vW.z, vW.y * .5 + uTime * 3.) * .05).g; float a = e * pow(clamp(vY,0.,1.), 1.5) * (.55 + .8 * n) * exp(-vD * .008) * smoothstep(2., 12., vD); gl_FragColor = vec4(vec3(1., .62, .25) * a * .24, 1.); }`,
  }), lm, 1);
  // Light pools on the ground
  const pool = new T.PlaneGeometry(13, 13); pool.rotateX(-Math.PI / 2); pool.translate(0, .03, 3.2);
  inst(pool, new T.MeshBasicMaterial({ map: soft, color: new T.Color(.1, .055, .018), transparent: true, blending: T.AdditiveBlending, depthWrite: false }), lm, 1);
  // Halos
  const halo = new T.BufferGeometry(); halo.setAttribute('position', new T.Float32BufferAttribute(lamps.flatMap(l => [l.x, 7.4, l.z]), 3));
  const hp = new T.Points(halo, new T.PointsMaterial({ map: soft, size: 8.5, color: new T.Color(.62, .33, .11), transparent: true, blending: T.AdditiveBlending, depthWrite: false })); hp.frustumCulled = false; scene.add(hp);

  const tl = [], tg = new Geo(), bulb = new Geo(); for (const s of CROSSWALKS) for (const q of [-1, 1]) tl.push(basis(frame(s + 4, q * (HALF + 1), true)));
  tg.box(f0, 0, 2.8, 0, .16, 5.6, .16); tg.box(f0, 0, 5.4, .1, .5, 1.5, .4, { faces: 'fblrtd' }); bulb.box(f0, 0, 4.95, .32, .3, .3, .04, { faces: 'f' });
  inst(tg.build(), M.trim.clone(), tl); inst(bulb.build(), new T.MeshBasicMaterial({ color: new T.Color(.3, 4, 1.8) }), tl);
  return { road, lamps, led, soft };
}
