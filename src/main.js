import * as T from 'three';
import { HALF, LENGTH, START, TUNNEL, at, point, wrapS, deltaS, wrapAngle, outline } from './track.js';
import { buildCity, uniforms } from './city.js';
import { makeCar, plainCar, useModel } from './cars.js';
import { View } from './view.js';
import { Audio } from './audio.js';

const $ = id => document.getElementById(id), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t, ease = (r, dt) => 1 - Math.exp(-r * dt);
const LAPS = 3, VMAX = 58.5, VBOOST = 73, LIM = HALF - 1.05, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const view = new View($('c')), { scene, plain, cam } = view, city = buildCity(scene, plain), sfx = new Audio();

// ---- cars: position is s (along the lap), d (across the road), psi (nose angle), phi (travel angle) ----
const RIVALS = [['muscle', 'Blue', 60], ['wedge', 'Red', 62], ['suv', 'Teal', 57], ['police', 'Police', 58.6], ['coupe', 'Violet', 61]];
function spawn(kind, name, base) { const m = makeCar(kind, city.soft), p = plainCar(kind); scene.add(m); plain.add(p); return { kind, name, base, m, p, s: 0, d: 0, psi: 0, phi: 0, v: 0, lap: 0, steer: 0, slide: 0, want: 0, think: 0, roll: 0, pitch: 0 }; }
const me = spawn('gt', 'You', 0), foes = RIVALS.map(r => spawn(...r)), cars = [me, ...foes];
const MODEL_TURN = 0; // set to Math.PI if your own car model drives backwards
if (PLAYER_GLB) useModel(me.m, PLAYER_GLB, MODEL_TURN).catch(e => console.warn('Could not use assets/player.glb, keeping the built-in car:', e.message));
let state = 'menu', clock = 0, count = 0, boost = .5, shake = 0, lapStart = 0, best = 0, wipeTo = 0, toastT = 0, flash = 0, place = 6, near = new Set();
try { best = +localStorage.getItem('nrr-best') || 0; } catch {}

function grid() { // two by two behind the line, player last
  [...foes, me].forEach((c, i) => { Object.assign(c, { s: wrapS(START - 8 - i * 8), d: i % 2 ? 2.6 : -2.6, psi: 0, phi: 0, v: 0, lap: 0, steer: 0, slide: 0 }); c.want = c.d; });
  boost = .5; clock = 0; lapStart = 0; near.clear();
}
const total = c => c.lap * LENGTH + deltaS(c.s, START) + (deltaS(c.s, START) < 0 && c.passedHalf ? LENGTH : 0);
function advance(c, ds) { // count a lap each time the nose crosses the line
  const a = deltaS(c.s, START); c.s = wrapS(c.s + ds); const b = deltaS(c.s, START);
  if (a < 0 && b >= 0 && a > -100) { c.lap++; c.passedHalf = false; return true; } if (b < 0 && a > 0) c.passedHalf = true; return false;
}

// ---- input ----
const keys = {}, touch = {}; let touchOn = false;
const KEY = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'b', KeyS: 'b', ShiftLeft: 'n', ShiftRight: 'n', KeyN: 'n', Space: 'h' };
addEventListener('keydown', e => {
  if (KEY[e.code]) { keys[KEY[e.code]] = true; e.preventDefault(); } if (e.repeat) return;
  if (e.code === 'Enter' && (state === 'menu' || state === 'done')) { e.preventDefault(); go(); } if (e.code === 'KeyG') wipe(); if (e.code === 'KeyM') mute(); if (e.code === 'KeyP' || e.code === 'Escape') pause(); if (e.code === 'KeyR' && state !== 'menu') go();
});
addEventListener('keyup', e => { if (KEY[e.code]) keys[KEY[e.code]] = false; }); addEventListener('blur', () => { for (const k in keys) keys[k] = false; for (const k in touch) touch[k] = 0; });
for (const b of document.querySelectorAll('[data-k]')) { const k = b.dataset.k, set = v => e => { e.preventDefault(); touch[k] = v; b.classList.toggle('on', !!v); }; b.addEventListener('pointerdown', e => { try { b.setPointerCapture(e.pointerId); } catch {} set(1)(e); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, set(0)); }
addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !touchOn) { touchOn = true; document.body.classList.add('touch'); } }); if (matchMedia('(pointer: coarse)').matches) { touchOn = true; document.body.classList.add('touch'); }
addEventListener('contextmenu', e => e.preventDefault());

// ---- screens ----
function show(id) { for (const s of ['menu', 'done', 'pause']) $(s).hidden = s !== id; document.body.classList.toggle('racing', !id); }
function go() { sfx.start(); grid(); for (const c of cars) c.passedHalf = false; state = 'count'; count = 3.8; show(null); if (document.activeElement) document.activeElement.blur(); placeCam(1, true); }
let was = null; function pause() { if (state === 'pause') { state = was; show(null); sfx.start(); } else if (state === 'race' || state === 'count') { was = state; state = 'pause'; show('pause'); sfx.ctx?.suspend(); } }
function wipe() { wipeTo = wipeTo ? 0 : 1; toast(wipeTo ? 'Before' : 'After'); } function mute() { const m = sfx.toggle(); $('mute').textContent = m ? 'Sound off' : 'Sound on'; $('mute').setAttribute('aria-pressed', m); }
function toast(t, big) { $('toast').textContent = t; $('toast').className = big ? 'big show' : 'show'; toastT = big ? .9 : 1.3; }
const time = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`, nth = n => n + (['th', 'st', 'nd', 'rd'][n] || 'th');
$('go').onclick = $('again').onclick = $('restart').onclick = go; $('resume').onclick = $('pbtn').onclick = pause; $('gbtn').onclick = wipe; $('mute').onclick = mute;
if (best) $('best').textContent = `Best lap ${time(best)}`; document.addEventListener('visibilitychange', () => { if (document.hidden && (state === 'race' || state === 'count')) pause(); });
function finish() { state = 'done'; const p = place; $('res').textContent = p === 1 ? 'You won' : `You finished ${nth(p)}`; $('resT').textContent = `Race time ${time(clock)}${best ? `, best lap ${time(best)}` : ''}`; show('done'); }

// ---- driving ----
function auto(c, dt, target) {
  c.think -= dt;
  if (c.think <= 0) { c.think = 1.2 + Math.random() * 2.6; const L = [-5, -.2, 5]; c.want = L[Math.random() * 3 | 0]; }
  for (const o of cars) if (o !== c) { const g = deltaS(o.s, c.s); if (g > 0 && g < 9 + Math.max(0, c.v - o.v) * 1.3 && Math.abs(o.d - c.want) < 2.5) { c.want = o.d > 0 ? o.d - 4.4 : o.d + 4.4; c.think = 1.4; if (g < 8 && Math.abs(o.d - c.d) < 2) target = Math.min(target, o.v - 1.5); } }
  const k = at(c.s + c.v * .5).k, w = clamp(c.want + Math.sign(k) * -0.6, -LIM + .4, LIM - .4); target *= 1 - Math.abs(k) * 7;
  c.v += clamp(target - c.v, -22 * dt, 13 * dt); const v = clamp((c.d - w) * .035, -.09, .09); c.psi += (v - c.psi) * ease(2.6, dt); c.phi = c.psi; c.steer = clamp((v - c.psi) * 6 + at(c.s).k * 40, -1, 1);
  c.d -= c.v * Math.sin(c.phi) * dt; return advance(c, c.v * dt / (1 + c.d * at(c.s).k));
}
function drive(dt) {
  const c = me, on = k => keys[k] || touch[k], inp = (on('l') ? 1 : 0) - (on('r') ? 1 : 0), brake = on('b'), gas = !brake && (touchOn || on('u') || on('n')), hand = on('h'), nos = on('n') && boost > 0 && !brake;
  c.steer += (inp - c.steer) * ease(inp ? 6.5 : 10, dt); const k = at(c.s).k, q = c.v / VMAX;
  const top = nos ? VBOOST : VMAX; if (nos) { boost = Math.max(0, boost - dt * .3); } else boost = Math.min(1, boost + dt * .025);
  c.v += (gas ? (nos ? 24 : 15) * (1 - Math.pow(Math.min(1.2, c.v / top), 2.2)) : -3.5 - q * 3) * dt; if (brake) c.v -= 34 * dt; if (hand) c.v -= 9 * dt; c.v = Math.max(0, c.v);
  const grip = hand ? 1.6 : brake ? 4 : 7.5, ds = c.v * Math.cos(c.phi) * dt / (1 + c.d * k), yaw = c.steer * mix(1.5, hand ? 1.05 : .62, Math.min(1, q)) * Math.min(1, c.v / 9);
  c.psi += yaw * dt - k * ds * .55; if (!inp) c.psi -= c.psi * 1.5 * dt; c.psi = clamp(c.psi, -.62, .62); c.phi += (c.psi - c.phi) * ease(grip, dt);
  c.slide += (clamp(Math.abs(c.psi - c.phi) * 5 + (hand && c.v > 15 ? .5 : 0), 0, 1) - c.slide) * ease(8, dt); if (hand && c.slide > .35 && Math.abs(inp)) boost = Math.min(1, boost + dt * .16);
  c.d -= c.v * Math.sin(c.phi) * dt; const lap = advance(c, ds);
  if (Math.abs(c.d) > LIM) { // scrape along the rail
    const side = Math.sign(c.d), hit = Math.abs(c.v * Math.sin(c.phi)); c.d = side * LIM; c.phi = side * .018; c.psi = Math.abs(c.psi) > .05 ? c.psi * -.12 : c.phi; c.v *= 1 - clamp(hit * .03, 0, .4); c.v = Math.max(Math.min(c.v, 14), c.v - 20 * dt); if (hit > 1.5) { shake = Math.min(1, hit * .09); sfx.crash(hit * .1); }
    sparks(c, side, Math.min(14, 2 + hit * 2));
  }
  c.nos = nos; c.gas = gas; c.brake = brake || hand; return lap;
}
const V = new T.Vector3();
function sparks(c, side, n) { point(c.s, c.d + side * .95, .4, V); const p = at(c.s); for (let i = 0; i < n; i++) view.puff(V.x + (Math.random() - .5), .3 + Math.random() * .5, V.z + (Math.random() - .5), p.tx * c.v * .6 - p.rx * side * Math.random() * 6, 1 + Math.random() * 4, p.tz * c.v * .6 - p.rz * side * Math.random() * 6, .25 + Math.random() * .4, .1, 9, 4.5, 1.2); }
function bumps() {
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
    const a = cars[i], b = cars[j], g = deltaS(b.s, a.s), e = b.d - a.d; if (Math.abs(g) > 4.5) { if (a === me) near.delete(b); continue; }
    if (Math.abs(e) < 2) {
      const oy = 2 - Math.abs(e), ox = 4.5 - Math.abs(g), dir = Math.sign(e) || 1;
      if (oy < ox * .8) { a.d = clamp(a.d - dir * oy / 2, -LIM, LIM); b.d = clamp(b.d + dir * oy / 2, -LIM, LIM); a.phi *= .5; b.want = clamp(b.d + dir * 2, -5, 5); if (a === me && oy > .04) { a.v *= .995; shake = Math.max(shake, .22); sparks(a, dir, 2); sfx.crash(.12); } }
      else { const f = g > 0 ? [b, a] : [a, b], dv = f[1].v - f[0].v; f[0].s = wrapS(f[0].s + ox / 2); f[1].s = wrapS(f[1].s - ox / 2); if (dv > 0) { f[0].v += dv * .75; f[1].v -= dv * .6; if (a === me) { shake = Math.min(1, dv * .07 + .1); sfx.crash(dv * .08); near.add(b); } } }
    } else if (a === me && state === 'race' && Math.abs(e) < 3.1 && a.v - b.v > 4 && !near.has(b)) { near.add(b); boost = Math.min(1, boost + .15); toast('Near miss, boost up'); }
  }
}

// ---- putting it on screen ----
const pose = {}, look = new T.Vector3(), camP = new T.Vector3(), vel = new T.Vector3(); let camA = 0, fov = 60, orbit = 0;
function draw(c, dt) {
  const p = at(c.s, pose), yaw = p.a + c.psi + (c === me ? (c.psi - c.phi) * .9 : 0), x = p.x + p.rx * c.d, z = p.z + p.rz * c.d;
  c.roll += (-c.steer * .03 * Math.min(1, c.v / 30) - c.roll) * ease(6, dt); c.pitch += ((c.brake ? -.018 : c.nos ? .02 : .004) - c.pitch) * ease(5, dt);
  for (const m of [c.m, c.p]) { m.position.set(x, 0, z); m.rotation.y = yaw; } c.m.shell.rotation.set(c.pitch, 0, c.roll); c.m.shell.position.y = Math.sin(uniforms.uTime.value * 31 + c.base) * .004 * Math.min(1, c.v / 40);
  for (const w of c.m.wheels) { w.spin.rotation.x -= c.v / w.r * dt; if (w.front) w.hub.rotation.y = c.steer * .3; }
  c.m.tail.color.setRGB(...(c.brake ? [7, .5, .2] : [2.7, .15, .07])); c.m.redGlow.color.setRGB(c.brake ? .6 : .2, .015, .008);
  if (c.m.siren) c.m.siren.forEach((m, i) => { const o = Math.sin(uniforms.uTime.value * 11 + i * Math.PI) > 0; m.color.setRGB(...(i ? (o ? [.3, .8, 8] : [.03, .06, .4]) : (o ? [8, .5, .2] : [.4, .04, .03]))); });
  for (const f of c.m.flames) { f.visible = !!c.nos; f.scale.set(1, 1, .5 + Math.random() * .8); }
  if (c.v > 8 && Math.abs(deltaS(c.s, me.s)) < 70) { // spray off the rear tyres
    c.emit = (c.emit || 0) + dt * c.v * (c === me ? 1.7 : .8); const s = Math.sin(yaw), q = Math.cos(yaw), k = Math.min(1, c.v / 50);
    while (c.emit > 1) { c.emit--; const o = Math.random() < .5 ? -1 : 1, lx = o * (.85 + Math.random() * .25), lz = 1.7 + Math.random() * .5; view.puff(x + lx * q + lz * s, .12 + Math.random() * .15, z - lx * s + lz * q, -s * c.v * .42 + o * q * (1 + Math.random() * 2.2), .9 + Math.random() * 2.2, -q * c.v * .42 - o * s * (1 + Math.random() * 2.2), .35 + Math.random() * .4, .55 + Math.random() * .5, .17 * k, .19 * k, .21 * k); }
  }
  return { x, z, yaw };
}
function placeCam(dt, snap) {
  const p = at(me.s), tall = clamp((1.1 - view.w / view.h) / .5, 0, 1), menu = state === 'menu' || state === 'done'; const target = p.a + me.psi * .55; camA = snap ? target : camA + wrapAngle(target - camA) * ease(7, dt);
  orbit += ((menu ? 1 : 0) - orbit) * (snap ? 1 : ease(1.6, dt)); const a = camA + orbit * .42 * Math.sin(uniforms.uTime.value * .17), dist = mix(6.1, 7.6, tall) + orbit * .5 + (me.nos ? .5 : 0), x = p.x + p.rx * me.d, z = p.z + p.rz * me.d;
  camP.set(x + Math.sin(a) * dist, mix(2.1, 2.75, tall) - orbit * .3, z + Math.cos(a) * dist); const s = calm ? 0 : shake * .16 + me.v / VMAX * .006; camP.x += (Math.random() - .5) * s; camP.y += (Math.random() - .5) * s;
  cam.position.copy(camP); look.set(x - Math.sin(a) * 9, mix(1.05, .85, tall), z - Math.cos(a) * 9); cam.lookAt(look); if (!calm) cam.rotateZ(me.steer * .018);
  fov += (mix(56, 68, tall) + me.v / VMAX * 6 + (me.nos ? 9 : 0) - fov) * (snap ? 1 : ease(4, dt)); cam.fov = fov;
}
const mapPts = outline(), mx = mapPts.map(p => p[0]), mz = mapPts.map(p => p[1]), bx = [Math.min(...mx), Math.max(...mx), Math.min(...mz), Math.max(...mz)], mapXY = (x, z) => [6 + (x - bx[0]) / (bx[1] - bx[0]) * 88, 6 + (z - bx[2]) / (bx[1] - bx[0]) * 88];
$('path').setAttribute('d', 'M' + mapPts.map(p => mapXY(...p).map(v => v.toFixed(1)).join(' ')).join('L') + 'Z'); $('map').setAttribute('viewBox', `0 0 100 ${(12 + (bx[3] - bx[2]) / (bx[1] - bx[0]) * 88).toFixed(0)}`);
const dots = cars.map(c => { const e = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); e.setAttribute('r', c === me ? 4.4 : 3); e.setAttribute('fill', { gt: '#ffd23f', muscle: '#5b78ff', wedge: '#ff5a36', suv: '#35e0d6', police: '#fff', coupe: '#b06bff' }[c.kind]); $('map').append(e); return e; }); $('map').append(dots[0]);
const txt = {}; const put = (id, v) => { if (txt[id] !== v) { txt[id] = v; $(id).textContent = v; } };
function hud() {
  const kmh = Math.round(me.v * 3.6); put('spd', kmh); city.led.show(kmh); place = 1 + foes.filter(f => total(f) > total(me)).length; if (state === 'race' || state === 'count') { put('pos', nth(place)); put('lap', `Lap ${clamp(me.lap, 1, LAPS)} of ${LAPS}`); put('time', time(clock)); }
  $('fill').style.transform = `scaleX(${boost.toFixed(3)})`; cars.forEach((c, i) => { const p = at(c.s), [x, y] = mapXY(p.x, p.z); dots[i].setAttribute('cx', x.toFixed(1)); dots[i].setAttribute('cy', y.toFixed(1)); });
}

function step(dt) {
  uniforms.uTime.value += dt; const demo = state === 'menu' || state === 'done';
  if (state === 'count') { const a = Math.ceil(count - .8); count -= dt; const b = Math.ceil(count - .8); if (b !== a && b > 0 || a === 3 && !(count + dt < 3.79)) { toast(String(Math.max(1, b)), true); sfx.beep(330); } if (count <= .8) { state = 'race'; toast('Go', true); sfx.beep(660, .4); } }
  if (state === 'race' || demo) {
    if (state === 'race') { clock += dt; if (drive(dt)) { if (me.lap > 1) { const t = clock - lapStart; if (!best || t < best) { best = t; try { localStorage.setItem('nrr-best', t); } catch {} toast(`Best lap ${time(t)}`); } else toast(`Lap ${time(t)}`); } lapStart = clock; if (me.lap > LAPS) { hud(); finish(); } else if (me.lap === LAPS) toast('Final lap'); } }
    else { me.brake = me.nos = false; auto(me, dt, 52); }
    const mine = total(me); for (const f of foes) { const gap = total(f) - mine; let v = f.base; if (demo) { const g = deltaS(f.s, me.s); v = 52 - clamp(g - 22 - foes.indexOf(f) * 14, -20, 20) * .3; } else v += gap > 0 ? -clamp(gap / 160, 0, 1) * 4.5 : clamp(-gap / 90, 0, 1) * 4; auto(f, dt, v); }
    bumps();
  }
  shake *= Math.exp(-5 * dt); if (toastT > 0 && (toastT -= dt) <= 0) $('toast').className = '';
  let e; for (const c of cars) { const q = draw(c, dt); if (c === me) e = q; } placeCam(dt); view.particles(dt); hud();
  // nearest lamps become real lights so highlights sweep over the paint
  const L = city.lamps.map(l => [Math.abs(deltaS(l.s, me.s + 9)), l]).sort((a, b) => a[0] - b[0]); view.lampL.forEach((p, i) => { const [d, l] = L[i]; p.position.set(l.x, 7, l.z); p.intensity = 85 * clamp((62 - d) / 22, 0, 1); });
  const p = at(me.s), fx = -Math.sin(e.yaw), fz = -Math.cos(e.yaw); view.beam.position.set(e.x + fx * 1.8, .9, e.z + fz * 1.8); view.beam.target.position.set(e.x + fx * 30, .3, e.z + fz * 30); vel.set(p.tx * me.v, 0, p.tz * me.v); view.rainM.uniforms.uVel.value.copy(vel);
  sfx.update(me.v, VMAX, me.gas ? 1 : 0, me.slide, me.nos ? 1 : 0, state === 'race' || state === 'count');
  const u = view.rainM.uniforms.uAmt; u.value += ((me.s > TUNNEL[0] && me.s < TUNNEL[1] - 12 ? 0 : 1) - u.value) * ease(6, dt);
  const w = wipeTo - view.wipe; if (w) { view.wipe = Math.abs(w) < dt * 1.3 ? wipeTo : view.wipe + Math.sign(w) * dt * 1.3; $('line').style.transform = `translateX(${view.wipe * view.w}px)`; $('line').style.opacity = view.wipe > 0 && view.wipe < 1 ? 1 : 0; }
}
const paint = () => view.render(calm ? 0 : clamp((me.v / VMAX - .45) * .1, 0, .06) + (me.nos ? .07 : 0));

addEventListener('resize', () => view.size()); grid(); foes.forEach((f, i) => { f.s = wrapS(START + 30 + i * 13); }); me.s = START - 5; for (const c of cars) c.v = 45; placeCam(1, true); show('menu');
let last = 0, acc = 0, n = 0, hold = !!window.__manual;
function loop(t) {
  requestAnimationFrame(loop); if (hold) return; const raw = (t - last) / 1000; last = t; if (state === 'pause' || raw <= 0) return; const dt = Math.min(raw, .05); if (dt > .025) { step(dt / 2); step(dt / 2); } else step(dt); paint();
  if (raw < .25 && t > 2500) { acc += raw; if (++n === 50) { if (acc / n > .0235 && view.tier < 4) { view.tier++; view.size(); } n = acc = 0; } } // drop resolution on slow devices
}
$('load').remove(); requestAnimationFrame(loop);
window.__game = { step, paint, me, foes, view, keys, go, wipe, get state() { return state; }, get place() { return place; }, set boost(v) { boost = v; }, hold(v) { hold = v; } };
