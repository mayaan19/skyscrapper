import * as THREE from 'three';
import type { FacadeSpec } from '../build/spec';
import { bounds, sdf } from '../core/poly';
import type { Params } from '../state/params';
import type { FloorPlan } from './planner';

export const GI_N = 160;
export interface LightGrid { data: Uint16Array; x0: number; z0: number; size: number; /** mean lamp light and sky share over the open floor */ art: number; day: number }

/**
 * Bakes the light of one floor into a plan grid: lamps with line of sight through walls and doorways, sky light entering
 * through the facade, room-wise bounce, and contact occlusion under furniture. Runs in a few dozen milliseconds.
 */
export function bakeLight(plan: FloorPlan, p: Params, s: FacadeSpec): LightGrid {
  const N = GI_N, b = bounds(plan.outline), size = Math.max(b.x1 - b.x0, b.z1 - b.z0) + 1.2, x0 = (b.x0 + b.x1 - size) / 2, z0 = (b.z0 + b.z1 - size) / 2, q = size / N;
  const mask = new Uint8Array(N * N), room = new Int16Array(N * N).fill(-1), occ = new Float32Array(N * N);
  const X = (i: number) => x0 + (i + 0.5) * q, Z = (j: number) => z0 + (j + 0.5) * q, I = (x: number) => Math.floor((x - x0) / q), J = (z: number) => Math.floor((z - z0) / q);
  const set = (i: number, j: number, v: number) => { if (i >= 0 && j >= 0 && i < N && j < N && mask[j * N + i] !== 1) mask[j * N + i] = v; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (plan.inside(X(i), Z(j)) < -0.12) mask[j * N + i] = 2;
  for (const w of plan.walls) {
    const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), tx = (w.b[0] - w.a[0]) / L, tz = (w.b[1] - w.a[1]) / L;
    for (let u = 0; u <= L; u += q * 0.35) { if (w.ops.some((o) => u > o.u0 && u < o.u1)) continue; for (const k of [-0.22, 0.22]) set(I(w.a[0] + tx * u - tz * q * k), J(w.a[1] + tz * u + tx * q * k), w.glass ? 3 : 1); }
  }
  const nw = plan.core.walls.length;
  for (const w of plan.core.walls) { if (w.y0 > 0.1) continue; const a = Math.max(0, I(plan.cx + w.x0)), c = Math.min(N - 1, I(plan.cx + w.x1)), d = Math.max(0, J(plan.cz + w.z0)), e = Math.min(N - 1, J(plan.cz + w.z1)); for (let j = d; j <= e; j++) for (let i = a; i <= c; i++) mask[j * N + i] = 1; }
  // furniture softens the light that reaches the floor
  plan.solids.forEach((o, k) => {
    if (k < nw || o.y1 - o.y0 > 2.6 || o.y0 > 0.8) return;
    const ex = Math.abs(o.hx * o.c) + Math.abs(o.hz * o.s), ez = Math.abs(o.hx * o.s) + Math.abs(o.hz * o.c), v = o.hx * o.hz > 0.25 ? 0.62 : 0.42;
    for (let j = Math.max(0, J(o.z - ez)); j <= Math.min(N - 1, J(o.z + ez)); j++) for (let i = Math.max(0, I(o.x - ex)); i <= Math.min(N - 1, I(o.x + ex)); i++) { const dx = X(i) - o.x, dz = Z(j) - o.z; if (Math.abs(dx * o.c - dz * o.s) < o.hx + q * 0.3 && Math.abs(dx * o.s + dz * o.c) < o.hz + q * 0.3) occ[j * N + i] = Math.max(occ[j * N + i], v); }
  });
  plan.rooms.forEach((r, k) => {
    if (r.poly.length < 3 || k === 0) return; const c = bounds(r.poly);
    for (let j = Math.max(0, J(c.z0)); j <= Math.min(N - 1, J(c.z1)); j++) for (let i = Math.max(0, I(c.x0)); i <= Math.min(N - 1, I(c.x1)); i++) if (sdf(r.poly, X(i), Z(j)) > 0) room[j * N + i] = k;
  });

  // ---- lamps -----------------------------------------------------------------------------------------------
  const E = new Float32Array(N * N * 3), D = new Float32Array(N * N * 2), W = new Float32Array(N * N);
  for (const l of plan.lights) {
    if (l.p <= 0) continue;
    const li = I(l.x), lj = J(l.z), h = Math.max(0.5, l.y - 0.72), R = Math.ceil(l.r / q), r2 = l.r * l.r, c = l.p * 2.5 * h * h;
    if (li < 0 || lj < 0 || li >= N || lj >= N) continue;
    for (let j = Math.max(0, lj - R); j <= Math.min(N - 1, lj + R); j++) for (let i = Math.max(0, li - R); i <= Math.min(N - 1, li + R); i++) {
      const o = j * N + i; if (mask[o] === 1 || mask[o] === 2) continue;
      const dx = X(i) - l.x, dz = Z(j) - l.z, d2 = dx * dx + dz * dz; if (d2 > r2) continue;
      let t = 1; const n = Math.max(Math.abs(i - li), Math.abs(j - lj));
      for (let k = 1; k < n; k++) { const m = mask[Math.round(lj + ((j - lj) * k) / n) * N + Math.round(li + ((i - li) * k) / n)]; if (m === 1) { t = 0; break; } if (m === 3) t *= 0.86; }
      if (!t) continue;
      const f = 1 - d2 / r2, e = (c * t * f * f) / ((h * h + d2) * (h * h + d2)), d = Math.sqrt(d2 + 0.3);
      E[o * 3] += e * l.c[0]; E[o * 3 + 1] += e * l.c[1]; E[o * 3 + 2] += e * l.c[2]; W[o] += e; D[o * 2] -= (e * dx) / d; D[o * 2 + 1] -= (e * dz) / d;
    }
  }

  // ---- sky light, marched towards the glass on a coarser grid -----------------------------------------------------
  const M = N / 2, sky = new Float32Array(M * M * 3), rays = 22, open = (1 - s.solid * 0.85) * (plan.i === 0 ? 1.15 : Math.min(1.1, p.windowHeight + 0.1)), step = q * 2;
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const cx = x0 + (i + 0.5) * step, cz = z0 + (j + 0.5) * step, o = J(cz) * N + I(cx); if (mask[o] === 1 || mask[o] === 2) continue;
    let sum = 0, dx = 0, dz = 0;
    for (let k = 0; k < rays; k++) {
      const a = ((k + 0.37) / rays) * Math.PI * 2, ux = Math.cos(a), uz = Math.sin(a); let t = 1, d = 0, glass = false;
      for (let n = 0; n < 90; n++) { d += step * 0.8; const ii = I(cx + ux * d), jj = J(cz + uz * d); if (ii < 0 || jj < 0 || ii >= N || jj >= N) break; const m = mask[jj * N + ii]; if (m === 1) { t = 0; break; } if (m === 3) { if (!glass) t *= 0.84; glass = true; } else glass = false; if (m === 2) break; }
      if (t > 0) { const w = t * 0.5 * (1 - d / Math.sqrt(d * d + 5.2)); sum += w; dx += w * ux; dz += w * uz; }
    }
    const g = j * M + i; sky[g * 3] = (sum / rays) * 2.5 * open; if (sum > 0) { sky[g * 3 + 1] = dx / sum; sky[g * 3 + 2] = dz / sum; }
  }

  // ---- bounce: every room gets its own average -----------------------------------------------------------------------
  const nr = plan.rooms.length + 1, avg = new Float32Array(nr * 5);
  for (let o = 0; o < N * N; o++) { if (mask[o] === 1 || mask[o] === 2) continue; const r = room[o] + 1, g = (o / N >> 1) * M + ((o % N) >> 1); avg[r * 5] += E[o * 3]; avg[r * 5 + 1] += E[o * 3 + 1]; avg[r * 5 + 2] += E[o * 3 + 2]; avg[r * 5 + 3] += sky[g * 3]; avg[r * 5 + 4]++; }
  const data = new Uint16Array(N * N * 12), H = THREE.DataUtils.toHalfFloat, out = new Float32Array(N * N * 12), ok = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const o = j * N + i; if (mask[o] === 1 || mask[o] === 2) continue; ok[o] = 1;
    const r = room[o] + 1, n = Math.max(1, avg[r * 5 + 4]);
    // bilinear sky, ignoring blocked coarse cells
    const u = (i + 0.5) / 2 - 0.5, v = (j + 0.5) / 2 - 0.5, iu = Math.floor(u), iv = Math.floor(v); let a = 0, dx = 0, dz = 0, w = 0;
    for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const ii = iu + di, jj = iv + dj; if (ii < 0 || jj < 0 || ii >= M || jj >= M) continue; const g = jj * M + ii, k = (di ? u - iu : 1 - u + iu) * (dj ? v - iv : 1 - v + iv); if (sky[g * 3] <= 0 || (room[(jj * 2 + 1) * N + ii * 2 + 1] !== room[o])) continue; a += sky[g * 3] * k; dx += sky[g * 3 + 1] * k; dz += sky[g * 3 + 2] * k; w += k; }
    if (w > 0) { a /= w; dx /= w; dz /= w; }
    for (let k = 0; k < 3; k++) out[o * 12 + k] = E[o * 3 + k] + (0.46 * avg[r * 5 + k]) / n;
    out[o * 12 + 3] = a + (0.42 * avg[r * 5 + 3]) / n;
    const e = W[o] + 0.12; out[o * 12 + 4] = D[o * 2] / e; out[o * 12 + 5] = D[o * 2 + 1] / e; out[o * 12 + 6] = dx; out[o * 12 + 7] = dz;
    let oc = 0, c = 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue; const k = di || dj ? 1 : 3; oc += occ[jj * N + ii] * k; c += k; }
    out[o * 12 + 8] = 1 - oc / c;
  }
  let art = 0, day = 0, cells = 0; for (let o = 0; o < N * N; o++) if (ok[o]) { art += out[o * 12] * 0.3 + out[o * 12 + 1] * 0.59 + out[o * 12 + 2] * 0.11; day += out[o * 12 + 3]; cells++; }
  // grow values into walls so that filtering never pulls in black
  for (let pass = 0; pass < 2; pass++) { const add: number[] = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const o = j * N + i; if (ok[o]) continue; let n = 0; const v = new Float32Array(12); for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= N || jj >= N || ok[jj * N + ii] !== 1) continue; n++; for (let k = 0; k < 12; k++) v[k] += out[(jj * N + ii) * 12 + k]; } if (n) { for (let k = 0; k < 12; k++) out[o * 12 + k] = v[k] / n; add.push(o); } } for (const o of add) ok[o] = 1; }
  for (let o = 0; o < N * N; o++) for (let l = 0; l < 3; l++) for (let k = 0; k < 4; k++) data[(l * N * N + o) * 4 + k] = H(out[o * 12 + l * 4 + k]);
  return { data, x0, z0, size, art: art / Math.max(1, cells), day: day / Math.max(1, cells) };
}
