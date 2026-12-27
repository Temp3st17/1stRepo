// Cars are modelled in code: a body skin lofted along the car, a glasshouse on top, then details.
// Forward is -z. To use your own model instead, see README ("Using a real car model").
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { livery, decal } from './textures.js';

const lerpP = (P, z) => { if (z <= P[0][0]) return P[0][1]; for (let i = 1; i < P.length; i++) if (z <= P[i][0]) { const t = (z - P[i - 1][0]) / (P[i][0] - P[i - 1][0]), s = t * t * (3 - 2 * t); return P[i - 1][1] + (P[i][1] - P[i - 1][1]) * (t * .5 + s * .5); } return P[P.length - 1][1]; };

// deck: height of the bonnet/boot line, wide: half width, glass: [z, roof height] profile, all along z
const SPEC = {
  gt: { L: 4.45, r: .345, sill: .2, axle: [-1.32, 1.36], deck: [[-2.22, .46], [-1.7, .66], [-1.2, .8], [-.8, .8], [.2, .84], [1.2, .93], [2.22, .92]], wide: [[-2.22, .82], [-1.5, .95], [-.2, .93], [1.2, 1.01], [2.22, .97]], glass: [[-1.05, .78], [-.25, 1.17], [.45, 1.17], [1.75, .93]], gw: [.8, .56], rnd: .13 },
  muscle: { L: 4.75, r: .36, sill: .24, axle: [-1.45, 1.42], deck: [[-2.37, .74], [-1.9, .92], [-.8, .98], [1.2, 1.02], [1.9, 1.08], [2.37, 1.04]], wide: [[-2.37, .86], [-1.4, .97], [0, .94], [1.4, 1.0], [2.37, .9]], glass: [[-.85, .97], [-.1, 1.38], [.75, 1.38], [1.85, 1.05]], gw: [.8, .58], rnd: .12 },
  wedge: { L: 4.6, r: .355, sill: .19, axle: [-1.35, 1.38], deck: [[-2.3, .4], [-1.5, .68], [-.9, .78], [.8, .9], [1.7, .98], [2.3, .92]], wide: [[-2.3, .8], [-1.4, .98], [0, .92], [1.3, 1.02], [2.3, .94]], glass: [[-1.35, .7], [-.2, 1.15], [.35, 1.16], [1.6, .97]], gw: [.8, .52], rnd: .1 },
  suv: { L: 4.55, r: .41, sill: .42, axle: [-1.4, 1.35], deck: [[-2.27, 1.02], [-2.1, 1.1], [-.95, 1.13], [2.27, 1.13]], wide: [[-2.27, .88], [-1.9, .93], [2.27, .93]], glass: [[-.98, 1.12], [-.68, 1.88], [2.1, 1.9], [2.24, 1.13]], gw: [.86, .78], rnd: .06, box: 1 },
  police: { L: 4.85, r: .39, sill: .32, axle: [-1.45, 1.42], deck: [[-2.42, .82], [-1.9, .98], [-.9, 1.05], [2.42, 1.04]], wide: [[-2.42, .85], [-1.5, .96], [2.42, .93]], glass: [[-1.15, 1.03], [-.4, 1.6], [1.6, 1.62], [2.36, 1.05]], gw: [.84, .68], rnd: .09, box: 1 },
  coupe: { L: 4.5, r: .35, sill: .22, axle: [-1.35, 1.35], deck: [[-2.25, .6], [-1.6, .82], [-.8, .9], [1.2, .98], [2.25, 1.0]], wide: [[-2.25, .84], [-1.4, .96], [0, .92], [1.4, .99], [2.25, .92]], glass: [[-.95, .88], [-.15, 1.26], [.5, 1.26], [2.0, .99]], gw: [.8, .57], rnd: .13 },
};

function skin(rings, W, L, capEnds) {
  const n = rings[0].length, m = rings.length, P = [], U = [], I = [];
  const push = p => { P.push(...p); U.push(p[0] / (2 * W) + .5, .5 - p[2] / L); };
  for (const r of rings) for (const p of r) push(p);
  for (let i = 0; i < m - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + 1, c = a + n, d = c + 1; I.push(a, b, c, b, d, c); }
  if (capEnds) for (const [k, flip] of [[0, 1], [m - 1, 0]]) { const o = P.length / 3; for (const p of rings[k]) push(p); for (let j = 0; j < n / 2 - 1; j++) { const a = o + j, b = a + 1, c = o + n - 1 - j, d = c - 1; flip ? I.push(a, c, b, b, c, d) : I.push(a, b, c, b, d, c); } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
// Rings run from the right sill over the top to the left sill.
function body(S) {
  const W = Math.max(...S.wide.map(p => p[1])), Ra = S.r + .055, zs = []; for (let i = 0; i <= 100; i++) zs.push(-S.L / 2 + S.L * i / 100);
  for (const a of S.axle) for (const q of [-1, 1]) for (const e of [.985, 1, 1.004]) { const h = Math.sqrt(Math.max(0, Ra * Ra - (S.sill - S.r) ** 2)); zs.push(a + q * h * e); } zs.sort((a, b) => a - b);
  return skin(zs.map(z => {
    const w = lerpP(S.wide, z), h = lerpP(S.deck, z), r = S.rnd; let yb = S.sill; for (const a of S.axle) { const d = Math.abs(z - a); if (d < Ra) yb = Math.max(yb, S.r + Math.sqrt(Ra * Ra - d * d)); }
    const ys = h - r, half = []; for (let j = 0; j <= 7; j++) { const y = yb + (ys - yb) * j / 7, t = (y - S.sill) / (ys - S.sill); half.push([w * (1 - .07 * (1 - t) ** 2 - .03 * t * t + .012 * Math.exp(-(((t - .62) / .1) ** 2))), y]); }
    const w2 = half[7][0]; for (let j = 1; j <= 5; j++) { const a = j / 5 * Math.PI / 2; half.push([w2 - r + r * Math.cos(a), ys + r * Math.sin(a)]); } for (let j = 1; j <= 5; j++) { const x = (w2 - r) * (1 - j / 5); half.push([x, h + .035 * (1 - (x / w2) ** 2)]); }
    return [...half.map(([x, y]) => [x, y, z]), ...half.slice(0, -1).reverse().map(([x, y]) => [-x, y, z])];
  }), W, S.L, true);
}
function cabin(S, grow = 0, zr = null, roofOnly = false) {
  const G = S.glass, W = 1, a = zr ? zr[0] : G[0][0], b = zr ? zr[1] : G[3][0], rings = [];
  for (let i = 0; i <= 30; i++) {
    const z = a + (b - a) * i / 30, y0 = lerpP(S.deck, z) - .03, y1 = Math.max(lerpP(G, z), y0) + grow, t = Math.min(1, (y1 - y0) / .3), wb = S.gw[0], wt = wb + (S.gw[1] - wb) * t + grow, half = [];
    if (!roofOnly) for (let j = 0; j <= 4; j++) half.push([wb + (wt - wb) * j / 4, y0 + (y1 - .05 - y0) * j / 4]); else half.push([wt + .01, y1 - .07]);
    half.push([wt - .03, y1 - .012]); for (let j = 0; j <= 3; j++) { const x = (wt - .08) * (1 - j / 3); half.push([x, y1 + .025 * (1 - (x / wt) ** 2)]); }
    rings.push([...half.map(([x, y]) => [x, y, z]), ...half.slice(0, -1).reverse().map(([x, y]) => [-x, y, z])]);
  }
  return skin(rings, W, S.L, false);
}
const bx = (w, h, d, x, y, z, rx = 0) => { const g = new T.BoxGeometry(w, h, d); g.rotateX(rx); g.translate(x, y, z); return g; };
const cy = (r, r2, d, x, y, z, n = 20, open = false) => { const g = new T.CylinderGeometry(r2, r, d, n, 1, open); g.rotateX(Math.PI / 2); g.translate(x, y, z); return g; };
const both = f => [f(-1), f(1)];

const dark = new T.MeshStandardMaterial({ color: 0x0b0b0d, roughness: .45, metalness: .3 });
const glassM = new T.MeshPhysicalMaterial({ color: 0x05070a, roughness: .06, metalness: .2, clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: 1.3 });
const chrome = new T.MeshStandardMaterial({ color: 0xb8bcc4, roughness: .22, metalness: 1, side: T.DoubleSide });
const redTrim = new T.MeshStandardMaterial({ color: 0xc01a10, roughness: .4, emissive: 0x500400 });
const amberL = new T.MeshBasicMaterial({ color: new T.Color(3.2, .9, .35) });
const lampW = new T.MeshBasicMaterial({ color: new T.Color(5, 5, 5.4) });
const tyre = new T.MeshStandardMaterial({ color: 0x0c0c0d, roughness: .85 }), rim = new T.MeshStandardMaterial({ color: 0x73767d, roughness: .3, metalness: .9 });

// Cap mirror-bright highlights so lamps glint on the paint and don't flare across the screen.
function capped(m, max) { m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `outgoingLight = min(outgoingLight, vec3(${max.toFixed(2)}));\n#include <opaque_fragment>`); }; m.customProgramCacheKey = () => 'cap' + max; return m; }
capped(dark, .7); capped(glassM, 1.1); capped(chrome, 1.2);

export function makeCar(kind, soft) {
  const S = SPEC[kind], car = new T.Group(), shell = new T.Group(); car.add(shell);
  const parts = new Map(), put = (m, ...g) => { if (!parts.has(m)) parts.set(m, []); parts.get(m).push(...g.flat()); };
  const paint = new T.MeshPhysicalMaterial({ map: livery(kind), metalness: .12, roughness: .38, clearcoat: 1, clearcoatRoughness: .035, envMapIntensity: 1.15 }); capped(paint, 1.25);
  const tail = new T.MeshBasicMaterial({ color: new T.Color(3, .16, .07) }), R = S.L / 2, hw = lerpP(S.wide, R), hd = lerpP(S.deck, R);
  put(paint, body(S)); put(glassM, cabin(S));
  const g = S.glass; put(paint, cabin(S, .012, S.box ? [g[1][0] - .02, g[2][0] + .06] : [g[1][0] - .06, g[2][0] + .12], true));
  put(dark, bx(hw * 1.75, .12, S.L * .8, 0, S.sill - .02, 0)); // floor
  put(paint, both(q => bx(.19, .1, .13, q * (S.gw[0] + .2), g[0][1] + .17, g[0][0] + .42))); put(dark, both(q => bx(.2, .03, .04, q * (S.gw[0] + .06), g[0][1] + .12, g[0][0] + .42)));
  const plate = new T.Mesh(new T.PlaneGeometry(.42, .13), new T.MeshStandardMaterial({ map: decal(kind === 'police' ? 'PD 07' : 'NR 88', '#1a1a1a', '#d9d6cc'), roughness: .5, emissive: 0x222222 }));

  if (kind === 'gt') {
    put(dark, bx(1.62, .21, .04, 0, .69, R + .005), bx(1.8, .1, .1, 0, .33, R - .01)); put(tail, bx(.78, .028, .02, 0, .69, R + .03)); put(redTrim, bx(1.66, .014, .03, 0, .8, R + .015));
    for (const q of [-1, 1]) for (const x of [.5, .69]) { put(dark, cy(.092, .092, .03, q * x, .69, R + .03)); put(tail, cy(.08, .08, .03, q * x, .69, R + .035)); put(amberL, cy(.036, .036, .04, q * x, .69, R + .04)); }
    // diffuser
    put(dark, bx(2.06, .05, .52, 0, .25, R + .08), bx(1.5, .16, .1, 0, .45, R + .0)); put(redTrim, bx(2.08, .016, .02, 0, .282, R + .345)); for (let i = -5; i <= 5; i++) put(dark, bx(.022, .15, .42, i * .185, .2, R + .14)); put(dark, both(q => bx(.03, .2, .56, q * 1.04, .31, R + .08)));
    for (const x of [-.17, 0, .17]) { put(chrome, cy(.082, .076, .22, x, .43, R + .15, 20, true)); put(dark, cy(.074, .074, .02, x, .43, R + .19)); put(redTrim, cy(.03, .03, .03, x, .43, R + .19)); }
    // wing
    put(dark, bx(2.18, .028, .36, 0, 1.27, R - .14, .1), bx(2.18, .05, .02, 0, 1.268, R + .035)); put(redTrim, bx(2.18, .014, .024, 0, 1.3, R + .04)); put(dark, both(q => bx(.03, .19, .44, q * 1.09, 1.25, R - .13)), both(q => bx(.035, .36, .16, q * .62, 1.09, R - .2, -.2)));
    // engine louvres and side intakes
    for (let i = 0; i < 6; i++) { const z = .68 + i * .165; put(dark, bx(1.0 - i * .02, .02, .13, 0, lerpP(S.glass, z) + .045, z, .1)); } put(dark, both(q => bx(.03, .2, .46, q * .955, .62, .55)), both(q => bx(.2, .012, .34, q * .7, .945, 1.72, .02))); for (let i = 0; i < 4; i++) put(dark, bx(.62, .012, .035, 0, .972, 1.72 + i * .1));
    plate.position.set(0, .56, R + .06);
  } else if (kind === 'muscle' || kind === 'coupe') {
    put(dark, bx(hw * 1.72, .19, .04, 0, hd - .23, R + .005), bx(hw * 1.8, .2, .1, 0, .33, R - .01)); for (const q of [-1, 1]) for (let i = 0; i < 3; i++) put(tail, bx(.13, .13, .03, q * (.36 + i * .165), hd - .23, R + .02)); put(paint, bx(1.5, .035, .24, 0, hd + .1, R - .1, .12)); put(dark, both(q => bx(.05, .1, .1, q * .6, hd + .05, R - .1)));
    put(chrome, both(q => cy(.055, .055, .14, q * .6, .32, R + .05, 14, true))); plate.position.set(0, .54, R + .02);
  } else if (kind === 'wedge') {
    put(dark, bx(hw * 1.8, .22, .04, 0, hd - .22, R + .005), bx(1.86, .16, .24, 0, .28, R - .02)); put(tail, both(q => bx(.5, .04, .03, q * .56, hd - .17, R + .02)), both(q => bx(.05, .14, .03, q * .8, hd - .22, R + .02))); for (let i = -3; i <= 3; i++) put(dark, bx(.02, .15, .25, i * .24, .24, R + .06)); put(chrome, both(q => cy(.07, .07, .14, q * .2, .46, R + .06, 16, true))); put(paint, bx(1.75, .03, .2, 0, hd + .05, R - .06, .22)); plate.position.set(0, .6, R + .04);
    put(dark, both(q => bx(.04, .2, .5, q * .95, .6, .7)));
  } else if (kind === 'suv') {
    put(dark, bx(hw * 2, .17, .14, 0, .52, R + .03), bx(1.5, .55, .03, 0, 1.52, R + .0, -.12)); put(tail, both(q => bx(.15, .3, .04, q * .8, .95, R + .01)));
    put(tyre, cy(.37, .37, .2, 0, 1.02, R + .12, 28)); put(paint, cy(.27, .27, .22, 0, 1.02, R + .13, 28)); put(dark, both(q => bx(.05, .05, 2.5, q * .68, 1.96, .7))); plate.position.set(-.55, .7, R + .03); put(dark, both(q => bx(.04, .1, 2.4, q * .95, .5, 0)));
  } else {
    put(dark, bx(hw * 1.96, .17, .12, 0, .5, R + .01), bx(1.35, .42, .03, 0, 1.34, R - .11, -.92)); put(tail, both(q => bx(.12, .32, .05, q * .83, 1.0, R + .0)), both(q => bx(.26, .09, .04, q * .7, .87, R + .01)));
    put(dark, bx(1.2, .06, .3, 0, 1.68, .2)); const pl = new T.Mesh(new T.PlaneGeometry(1.0, .24), new T.MeshStandardMaterial({ map: decal('POLICE', '#12213c', '#e9edf2'), roughness: .4 })); pl.position.set(0, .93, R + .015); shell.add(pl); plate.position.set(0, .68, R + .02);
    car.siren = [-1, 1].map(q => { const m = new T.Mesh(bx(.52, .12, .24, q * .3, 1.76, .2), new T.MeshBasicMaterial()); shell.add(m); return m.material; });
  }
  shell.add(plate);
  put(lampW, both(q => bx(.32, .07, .1, q * .56, lerpP(S.deck, -R + .16) - .1, -R + .06)));
  for (const [m, list] of parts) { const geo = mergeGeometries(list.map(x => { const y = x.index ? x.toNonIndexed() : x; return y; })); shell.add(new T.Mesh(geo, m)); }

  // Wheels
  const wt = new T.CylinderGeometry(S.r, S.r, .29, 30); wt.rotateZ(Math.PI / 2);
  const rims = []; for (const q of [-1, 1]) { const c = new T.CylinderGeometry(S.r * .68, S.r * .68, .02, 24, 1, false); c.rotateZ(Math.PI / 2); c.translate(q * .13, 0, 0); rims.push(['d', c]); for (let i = 0; i < 6; i++) { const b = new T.BoxGeometry(.03, S.r * 1.36, .055); b.rotateX(i * Math.PI / 6); b.translate(q * .148, 0, 0); rims.push(['r', b]); } }
  const rg = k => mergeGeometries(rims.filter(x => x[0] === k).map(x => x[1])); const rd = rg('d'), rr = rg('r');
  car.wheels = S.axle.flatMap((z, i) => [-1, 1].map(q => { const h = new T.Group(), w = new T.Group(); w.add(new T.Mesh(wt, tyre), new T.Mesh(rd, dark), new T.Mesh(rr, rim)); h.position.set(q * (lerpP(S.wide, z) - .165), S.r, z); h.add(w); car.add(h); return { hub: h, spin: w, front: i === 0, r: S.r }; }));

  // Light the car throws on the wet road, and its contact shadow
  const flat = (w, l, z, col, add) => { const m = new T.Mesh(new T.PlaneGeometry(w, l), new T.MeshBasicMaterial({ map: soft, color: col, transparent: true, depthWrite: false, blending: add ? T.AdditiveBlending : T.NormalBlending, opacity: add ? 1 : .95 })); m.rotation.x = -Math.PI / 2; m.position.set(0, add ? .045 : .035, z); m.layers.set(1); m.renderOrder = add ? 2 : 1; car.add(m); return m; };
  flat(3.1, 6.6, 0, 0x000000, false); flat(7, 24, -14, new T.Color(.06, .06, .057), true); car.redGlow = flat(3.4, 5, R + 1.5, new T.Color(.5, .035, .02), true).material;
  if (kind === 'gt') flat(4.6, 4.6, 1, new T.Color(.02, .2, .3), true);

  // Exhaust flame
  car.flames = kind === 'gt' ? [-.17, 0, .17].map(x => { const f = new T.Mesh(new T.ConeGeometry(.062, 1, 12, 1, true).rotateX(Math.PI / 2).translate(0, 0, .5), new T.MeshBasicMaterial({ color: new T.Color(1.1, 1.0, 2.2), transparent: true, blending: T.AdditiveBlending, depthWrite: false })); f.position.set(x, .43, R + .24); f.visible = false; car.add(f); return f; }) : [];
  car.shell = shell; car.tail = tail; car.len = S.L; return car;
}

// The boxy "before" car.
export function plainCar(kind) {
  const col = { gt: 0xf5b81f, muscle: 0x2a45e8, wedge: 0xf0521c, suv: 0x2fc9c2, police: 0xf2f4f7, coupe: 0x8a45e8 }[kind], c = new T.Group(), L = c2 => new T.MeshLambertMaterial({ color: c2, side: T.DoubleSide });
  const taper = (w, h, d, y, z, kx, kz) => { const g = new T.BoxGeometry(w, h, d), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * kx); p.setZ(i, p.getZ(i) * kz); } g.translate(0, y, z); g.computeVertexNormals(); return g; };
  c.add(new T.Mesh(taper(1.95, .55, 4.4, .55, 0, .95, .97), L(col)), new T.Mesh(taper(1.7, .42, 2.3, 1.03, .2, .8, .72), L(0x7fc9dd)), new T.Mesh(bx(1.42, .1, 1.6, 0, 1.27, .2), L(col)));
  for (const q of [-1, 1]) { c.add(new T.Mesh(bx(.4, .13, .05, q * .62, .55, 2.21), new T.MeshBasicMaterial({ color: 0xff4a2a }))); for (const z of [-1.35, 1.35]) { const w = new T.Mesh(new T.CylinderGeometry(.36, .36, .3, 8).rotateZ(Math.PI / 2), L(0x23262c)); w.position.set(q * .98, .36, z); c.add(w); } }
  const sh = new T.Mesh(new T.PlaneGeometry(2.6, 5), new T.MeshBasicMaterial({ color: 0x566479 })); sh.rotation.x = -Math.PI / 2; sh.position.set(.5, .02, .3); c.add(sh); return c;
}

// Swap the built-in player car for assets/player.glb: scaled to length, centred, wheels on the ground.
export async function useModel(car, base64, turn = 0) {
  const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0)), { scene } = await new GLTFLoader().parseAsync(bytes.buffer, '');
  scene.rotation.y = turn; const hold = new T.Group(); hold.add(scene); hold.updateMatrixWorld(true); const b = new T.Box3().setFromObject(hold), size = b.getSize(new T.Vector3()), mid = b.getCenter(new T.Vector3()), k = car.len / size.z;
  scene.position.sub(new T.Vector3(mid.x, b.min.y, mid.z)); hold.scale.setScalar(k); car.shell.clear(); car.shell.add(hold); for (const w of car.wheels) w.hub.visible = false;
}
