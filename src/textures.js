// Every texture is drawn here with canvas or maths, so the game ships no image files.
import * as T from 'three';

export function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, srgb = true, repeat = false) {
  const t = new T.CanvasTexture(c); if (srgb) t.colorSpace = T.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; return t;
}

// Tileable noise. R = fine grain, G = broad patches, B/A = slope of a rippled surface.
export function noiseTexture(n = 256) {
  const r = rng(7), grid = {};
  const val = (x, y, p, o) => { const g = grid[o] ||= Float32Array.from({ length: p * p }, r); return g[((y % p + p) % p) * p + ((x % p + p) % p)]; };
  const sm = t => t * t * (3 - 2 * t);
  const noise = (u, v, p, o) => { const x = u * p, y = v * p, i = Math.floor(x), j = Math.floor(y), f = sm(x - i), g = sm(y - j);
    return (val(i, j, p, o) * (1 - f) + val(i + 1, j, p, o) * f) * (1 - g) + (val(i, j + 1, p, o) * (1 - f) + val(i + 1, j + 1, p, o) * f) * g; };
  const fbm = (u, v, p, k, o) => { let s = 0, a = .5, t = 0; for (let i = 0; i < k; i++) { s += a * noise(u, v, p << i, o + i); t += a; a *= .55; } return s / t; };
  const H = new Float32Array(n * n), D = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) H[y * n + x] = fbm(x / n, y / n, 24, 3, 10);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, dx = H[y * n + (x + 1) % n] - H[i], dy = H[((y + 1) % n) * n + x] - H[i];
    D[i * 4] = 255 * (r() * .55 + .45 * fbm(x / n, y / n, 64, 2, 20)); D[i * 4 + 1] = 255 * fbm(x / n, y / n, 4, 5, 30);
    D[i * 4 + 2] = 128 + 700 * dx; D[i * 4 + 3] = 128 + 700 * dy;
  }
  const t = new T.DataTexture(D, n, n); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

// Soft round blob, used for halos, light pools, spray and contact shadows.
export function blob() {
  const [c, g] = canvas(128, 128), q = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 10; i++) { const t = i / 10; q.addColorStop(t, `rgba(255,255,255,${Math.pow(1 - t, 2.2)})`); }
  g.fillStyle = q; g.fillRect(0, 0, 128, 128); return tex(c, false);
}

// One facade tile is 8 bays by 8 floors.
export const BAY = 3.1, FLOOR = 3.5;
export function facade(style, seed) {
  const S = 1024, U = S / 8, r = rng(seed);
  const [c, g] = canvas(S, S), [e, h] = canvas(S, S), [q, m] = canvas(S, S);
  g.fillStyle = ['#8d8177', '#6d7178', '#9a8f86'][style]; g.fillRect(0, 0, S, S);
  h.fillStyle = '#000'; h.fillRect(0, 0, S, S); m.fillStyle = 'rgb(0,215,0)'; m.fillRect(0, 0, S, S);
  if (style === 0) for (let y = 0; y < S; y += 8) for (let x = (y / 8 % 2) * 9; x < S; x += 18) { g.fillStyle = `rgba(${r() < .5 ? '0,0,0' : '255,235,215'},${r() * .16})`; g.fillRect(x, y, 17, 7); }
  for (let i = 0; i < 260; i++) { const x = r() * S, w = 2 + r() * 14, y = r() * S; const s = g.createLinearGradient(0, y, 0, y + 190); s.addColorStop(0, `rgba(15,12,10,${r() * .28})`); s.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = s; g.fillRect(x, y, w, 190); }
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
    const [px, py] = [[24, 22], [5, 28], [14, 14]][style], x = i * U + px, y = j * U + py, w = U - 2 * px, H = U - py * 1.5;
    g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(x - 5, y - 5, w + 10, H + 10);
    const s = g.createLinearGradient(x, y, x + w, y + H); s.addColorStop(0, '#1b2632'); s.addColorStop(.5, '#0c1219'); s.addColorStop(1, '#182029');
    g.fillStyle = s; g.fillRect(x, y, w, H); m.fillStyle = 'rgb(0,38,0)'; m.fillRect(x, y, w, H);
    const lit = r();
    if (lit < .3) {
      const col = r() < .74 ? [255, 176 + r() * 34, 88 + r() * 50] : [196, 222, 255], a = .35 + r() * .65;
      const l = h.createLinearGradient(0, y, 0, y + H); l.addColorStop(0, `rgba(${col},${a})`); l.addColorStop(1, `rgba(${col},${a * .42})`); h.fillStyle = l; h.fillRect(x, y, w, H);
      h.fillStyle = 'rgba(12,6,2,.72)'; const k = r();
      if (k < .35) h.fillRect(x, y, w, H * (.2 + r() * .5)); // blind part way down
      else if (k < .6) { h.fillRect(x, y, w * .22, H); h.fillRect(x + w * .78, y, w * .22, H); }
      else { h.fillRect(x + r() * w * .6, y + H * .55, w * .3, H * .45); h.fillRect(x + r() * w * .8, y + H * .7, w * .2, H * .3); }
    }
    const bars = style === 1 ? 2 : 3; // window frames
    for (const [k, col] of [[g, ['#3a3430', '#23272c', '#4b443e'][style]], [h, '#060403'], [m, 'rgb(0,150,0)']]) {
      k.fillStyle = col; for (let b = 0; b <= bars; b++) k.fillRect(x + w * b / bars - 2.5, y, 5, H); k.fillRect(x, y + H * .34, w, 5);
    }
    g.fillStyle = 'rgba(235,225,212,.55)'; g.fillRect(x - 7, y + H + 2, w + 14, 6); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x - 7, y + H + 8, w + 14, 5);
  }
  return { map: tex(c, true, true), emissive: tex(e, true, true), rough: tex(q, false, true) };
}

const RED = '#ff3b28', TEAL = '#27e0d2', AMBER = '#ffb52e', CREAM = '#ffe9bd';
const VERT = [['食堂', RED], ['酒場', AMBER], ['写真館', TEAL], ['映画館', CREAM], ['書店', TEAL], ['夜市場', RED], ['珈琲', AMBER], ['喫茶店', CREAM], ['古着', TEAL], ['寿司', RED], ['電気', AMBER], ['STAY', CREAM], ['VINYL', RED], ['HOTEL', TEAL]];
const NAMES = [['NOODLES', RED], ['ARCADE', AMBER], ['GARAGE', RED], ['GALLERY', CREAM], ['MIDNIGHT', TEAL], ['TURBO', AMBER], ['STEREO', TEAL], ['RUSH HOUR', RED]];
// All signs and shopfronts share one 2048px atlas. Each entry is [x, y, w, h] in pixels.
export const ATLAS = { vert: [], names: [], shops: [], chevL: [0, 1740, 256, 256], chevR: [256, 1740, 256, 256], dirL: [520, 1740, 400, 230], dirR: [930, 1740, 400, 230], panel: [1340, 1740, 690, 130], flag: [1340, 1880, 256, 128] };
export function signAtlas() {
  const S = 2048, [c, g] = canvas(S, S), r = rng(99); g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.textAlign = 'center'; g.textBaseline = 'middle';
  const neon = (t, x, y, col) => { g.shadowColor = col; g.shadowBlur = 11; g.fillStyle = col; g.fillText(t, x, y); g.shadowBlur = 0; g.globalAlpha = .25; g.fillStyle = '#fff'; g.fillText(t, x, y); g.globalAlpha = 1; };
  VERT.forEach(([t, col], i) => {
    const x = i * 146, w = 144, H = 726, box = i % 3 === 2, n = t.length, step = 610 / n, fs = Math.min(118, step * .92);
    ATLAS.vert.push([x, 0, w, H]);
    g.save(); g.beginPath(); g.rect(x, 0, w, H); g.clip();
    if (box) { const q = g.createLinearGradient(0, 0, 0, H); q.addColorStop(0, col); q.addColorStop(1, col); g.fillStyle = q; g.globalAlpha = .62; g.fillRect(x + 6, 6, w - 12, H - 12); g.globalAlpha = 1; }
    else { g.fillStyle = '#0b0707'; g.fillRect(x, 0, w, H); }
    g.strokeStyle = box ? '#1a0f08' : col; g.lineWidth = 6; g.shadowColor = col; g.shadowBlur = box ? 0 : 18; g.strokeRect(x + 12, 12, w - 24, H - 24); g.shadowBlur = 0;
    const latin = t.charCodeAt(0) < 128, tallness = latin ? 1 : Math.min(1.6, step * .86 / 116); g.font = latin ? `${fs}px Sign` : '700 116px Kanji';
    [...t].forEach((ch, k) => { g.save(); g.translate(x + w / 2, 58 + step * (k + .5)); g.scale(1, tallness); if (box) { g.fillStyle = '#140904'; g.fillText(ch, 0, 0); } else neon(ch, 0, 0, col); g.restore(); });
    g.restore();
  });
  NAMES.forEach(([t, col], i) => {
    const x = (i % 4) * 512, y = 730 + (i >> 2) * 100; ATLAS.names.push([x, y, 510, 96]); g.save(); g.beginPath(); g.rect(x, y, 510, 96); g.clip();
    g.fillStyle = '#0e0807'; g.fillRect(x, y, 512, 98); g.fillStyle = col; g.globalAlpha = .9; g.fillRect(x, y + 88, 512, 5); g.globalAlpha = 1; g.font = '62px Sign'; neon(t, x + 256, y + 46, col); g.restore();
  });
  for (let i = 0; i < 8; i++) { // shopfronts
    const x = (i % 4) * 512, y = 932 + (i >> 2) * 402, W = 510, H = 400; ATLAS.shops.push([x, y, W, H]); g.save(); g.beginPath(); g.rect(x, y, W, H); g.clip();
    g.fillStyle = '#17120f'; g.fillRect(x, y, W, H);
    if (i % 4 === 3) { for (let k = 0; k < H; k += 9) { g.fillStyle = k % 18 ? '#2b2725' : '#1b1817'; g.fillRect(x + 20, y + 30 + k, W - 40, 8); } g.fillStyle = '#6b4a22'; g.fillRect(x + 20, y + 24, W - 40, 5); }
    else for (let k = 0; k < 3; k++) {
      const a = x + 16 + k * 162, q = g.createLinearGradient(0, y, 0, y + H), hue = [['#e8a24c', '#6b3511'], ['#f0b968', '#4a2409'], ['#c9793a', '#38190a']][(i + k) % 3];
      q.addColorStop(0, hue[0]); q.addColorStop(1, hue[1]); g.fillStyle = q; g.fillRect(a, y + 26, 154, H - 56);
      for (let s = 0; s < 4; s++) { g.fillStyle = 'rgba(22,8,2,.75)'; g.fillRect(a, y + 100 + s * 66, 154, 5); for (let b = 0; b < 9; b++) { const bh = 14 + r() * 38; g.fillStyle = ['#2a1005', '#ffd58a', '#8f3a1c', '#3b2a18', '#d9803a'][r() * 5 | 0]; g.globalAlpha = .75; g.fillRect(a + 6 + b * 16, y + 100 + s * 66 - bh, 12, bh); g.globalAlpha = 1; } }
      if (r() < .5) { g.fillStyle = 'rgba(10,4,2,.9)'; g.beginPath(); g.arc(a + 40 + r() * 80, y + 200, 19, 0, 7); g.fill(); g.fillRect(a + 25 + r() * 60, y + 220, 48, 200); }
      g.strokeStyle = '#0a0605'; g.lineWidth = 9; g.strokeRect(a, y + 26, 154, H - 56);
    }
    g.restore();
  }
  const chev = ([x, y], dir) => { g.fillStyle = '#e8a90c'; g.fillRect(x, y, 256, 256); g.strokeStyle = '#120c02'; g.lineWidth = 40; for (const o of [72, 152]) { g.beginPath(); g.moveTo(x + (dir > 0 ? o - 22 : 256 - o + 22), y + 40); g.lineTo(x + (dir > 0 ? o + 52 : 256 - o - 52), y + 128); g.lineTo(x + (dir > 0 ? o - 22 : 256 - o + 22), y + 216); g.stroke(); } };
  chev(ATLAS.chevL, -1); chev(ATLAS.chevR, 1);
  for (const [cell, dir] of [[ATLAS.dirL, -1], [ATLAS.dirR, 1]]) {
    const [x, y, w, H] = cell; g.fillStyle = '#0b6b46'; g.fillRect(x, y, w, H); g.strokeStyle = g.fillStyle = '#d9fff0'; g.lineWidth = 8; g.strokeRect(x + 10, y + 10, w - 20, H - 20); g.lineWidth = 18;
    const arrow = (ax, turn) => { g.beginPath(); g.moveTo(ax, y + 195); g.lineTo(ax, y + 125); g.lineTo(ax + turn * 45, y + 72); g.stroke(); g.save(); g.translate(ax + turn * 52, y + 62); g.rotate(turn * .72); g.beginPath(); g.moveTo(0, -30); g.lineTo(27, 14); g.lineTo(-27, 14); g.fill(); g.restore(); };
    arrow(x + w * .33, dir < 0 ? -1 : 0); arrow(x + w * .67, dir > 0 ? 1 : 0);
  }
  { const [x, y, w, H] = ATLAS.panel; for (let i = 0; i < 4; i++) { g.fillStyle = ['#ffe7a8', '#ffd05e', '#ffe7a8', '#ff7a3a'][i]; g.fillRect(x + i * w / 4 + 6, y + 8, w / 4 - 12, H - 16); } }
  { const [x, y] = ATLAS.flag; for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#f4efe4' : '#0a0a0a'; g.fillRect(x + i * 32, y + j * 32, 32, 32); } }
  return tex(c);
}

// Dot-matrix board that shows the player's speed.
export function ledBoard() {
  const [c, g] = canvas(256, 128), t = tex(c); let last = -1;
  const F = { 0: [7, 5, 5, 5, 7], 1: [2, 6, 2, 2, 7], 2: [7, 1, 7, 4, 7], 3: [7, 1, 7, 1, 7], 4: [5, 5, 7, 1, 1], 5: [7, 4, 7, 1, 7], 6: [7, 4, 7, 5, 7], 7: [7, 1, 1, 1, 1], 8: [7, 5, 7, 5, 7], 9: [7, 5, 7, 1, 7] };
  t.show = n => {
    if (n === last) return; last = n; g.fillStyle = '#0a0a06'; g.fillRect(0, 0, 256, 128); const s = String(n).padStart(3, '0');
    for (let k = 0; k < 3; k++) for (let y = 0; y < 10; y++) for (let x = 0; x < 6; x++) { const on = F[s[k]][y >> 1] >> (2 - (x >> 1)) & 1; g.fillStyle = on ? '#ffd21f' : '#1c1808'; g.fillRect(20 + k * 76 + x * 11, 10 + y * 11, 8, 8); }
    t.needsUpdate = true;
  }; t.show(0); return t;
}

// The daytime "before" look: flat cream tower with coloured grid lines.
export function plainFacade(col) {
  const [c, g] = canvas(256, 256); g.fillStyle = '#e6d08a'; g.fillRect(0, 0, 256, 256); g.fillStyle = col;
  for (let i = 0; i < 4; i++) { g.fillRect(0, i * 64, 256, 13); g.fillRect(i * 64, 0, 5, 256); } return tex(c, true, true);
}
export function livery(kind) {
  const [c, g] = canvas(512, 1024), r = rng(5), base = { gt: '#f4a90a', muscle: '#1c35e0', wedge: '#f0350c', suv: '#27c4bd', police: '#e9edf2', coupe: '#7a2be0' }[kind];
  g.fillStyle = base; g.fillRect(0, 0, 512, 1024); // top of canvas = nose
  if (kind === 'gt') {
    for (const s of [-1, 1]) {
      const X = (d, w) => s > 0 ? 256 + d : 256 - d - w; g.fillStyle = '#0c0f16'; g.fillRect(X(12, 44), 0, 44, 1024); g.fillStyle = '#d42312'; g.fillRect(X(62, 7), 0, 7, 1024); g.fillRect(X(3, 4), 0, 4, 1024);
      g.fillStyle = '#0c0f16'; for (let i = 0; i < 16; i++) { const y = 690 + r() * 300, w = 14 + r() * 60; g.beginPath(); g.moveTo(X(256 - w, 0) , y); g.lineTo(X(256, 0), y - 26); g.lineTo(X(256, 0), y + 8); g.fill(); }
      g.fillStyle = '#d42312'; g.fillRect(X(236, 6), 100, 6, 780);
    }
  } else if (kind === 'police') { g.fillStyle = '#2458b8'; for (let i = 0; i < 26; i++) for (const s of [0, 1]) if ((i + s) % 2) { g.fillRect(s * 14, 260 + i * 18, 14, 18); g.fillRect(498 - s * 14, 260 + i * 18, 14, 18); } g.fillStyle = '#10151d'; g.fillRect(90, 60, 332, 250); }
  else if (kind === 'muscle') { g.fillStyle = '#dfe6ff'; g.fillRect(190, 0, 44, 1024); g.fillRect(278, 0, 44, 1024); }
  return tex(c);
}
export function decal(text, fg, bg) { const [c, g] = canvas(256, 64); g.fillStyle = bg; g.fillRect(0, 0, 256, 64); g.fillStyle = fg; g.font = '44px Sign'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 34); return tex(c); }
