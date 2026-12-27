// The circuit: a closed curve sampled every metre. Everything in the game is placed
// by distance along it (s) and offset from its centre line (d, positive = right).
import { CatmullRomCurve3, Vector3 } from 'three';

export const HALF = 8;       // half the road width, metres
export const WALK = 4.6;     // pavement width

const P = [[0,100],[0,-200],[45,-370],[180,-460],[330,-425],[410,-300],[510,-205],[655,-185],
  [750,-80],[735,65],[610,150],[470,135],[355,190],[280,310],[145,335],[35,255]];
const curve = new CatmullRomCurve3(P.map(([x, z]) => new Vector3(x, 0, z)), true, 'centripetal');
curve.arcLengthDivisions = 4000;

export const LENGTH = Math.round(curve.getLength());
const N = LENGTH;
const X = new Float32Array(N), Z = new Float32Array(N), A = new Float32Array(N), K = new Float32Array(N);
{
  const pts = curve.getSpacedPoints(N);
  for (let i = 0; i < N; i++) { X[i] = pts[i].x; Z[i] = pts[i].z; }
  for (let pass = 0; pass < 60; pass++) for (let i = 0; i < N; i++) { // even out the bends
    const a = (i + N - 8) % N, b = (i + 8) % N;
    X[i] += ((X[a] + X[b]) / 2 - X[i]) * .15; Z[i] += ((Z[a] + Z[b]) / 2 - Z[i]) * .15;
  }
  for (let i = 0; i < N; i++) {
    const a = (i + N - 1) % N, b = (i + 1) % N;
    A[i] = Math.atan2(-(X[b] - X[a]), -(Z[b] - Z[a]));
  }
  const raw = A.map((_, i) => wrapAngle(A[(i + 4) % N] - A[(i + N - 4) % N]) / 8);
  for (let i = 0; i < N; i++) { let t = 0; for (let j = -10; j <= 10; j++) t += raw[(i + j + N) % N]; K[i] = t / 21; }
}
export function wrapAngle(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }
export const wrapS = s => ((s % N) + N) % N;
// Shortest signed distance along the loop from b to a.
export const deltaS = (a, b) => { const d = wrapS(a - b); return d > N / 2 ? d - N : d; };

// Pose of the road at s: position x,z, heading a (yaw, forward = -z), curvature k (positive = left).
export function at(s, out = {}) {
  s = wrapS(s); const i = Math.floor(s) % N, j = (i + 1) % N, f = s - Math.floor(s);
  out.x = X[i] + (X[j] - X[i]) * f; out.z = Z[i] + (Z[j] - Z[i]) * f;
  out.a = A[i] + wrapAngle(A[j] - A[i]) * f; out.k = K[i] + (K[j] - K[i]) * f;
  out.tx = -Math.sin(out.a); out.tz = -Math.cos(out.a);
  out.rx = -out.tz; out.rz = out.tx;
  return out;
}
export function point(s, d, y = 0, v = new Vector3()) {
  const p = at(s); return v.set(p.x + p.rx * d, y, p.z + p.rz * d);
}
export function distToRoad(x, z) {
  let m = 1e9; for (let i = 0; i < N; i += 3) { const dx = X[i] - x, dz = Z[i] - z, q = dx * dx + dz * dz; if (q < m) m = q; }
  return Math.sqrt(m);
}
export const outline = () => Array.from({ length: Math.floor(N / 10) }, (_, i) => [X[i * 10], Z[i * 10]]);

// Landmarks, by distance along the lap
export const START = 60;
export const CROSSWALKS = [210, 760, 1330, 1900];
export const TUNNEL = [900, 1090];
export const BOARDS = [420, 1240, 2050];
export const GANTRIES = [START, 640, 1560];
