import { bounds, sdf } from '../core/poly';
import type { Planner } from './planner';

/** Grid step and the clearance a visitor needs on every side, in metres. */
const Q = 0.2, BODY = 0.29;
/** Free areas smaller than this may stay enclosed, such as the gap between a table and its chairs. */
const POCKET = 4;

/**
 * Makes sure a visitor gets from the lifts into every room and every larger open area. The cheapest way to each goal is
 * searched on a plan grid; where furniture closes the only way, the groups standing on it are taken out.
 */
export function ensureAccess(P: Planner) {
  const pl = P.plan, b = bounds(pl.outline), nx = Math.ceil((b.x1 - b.x0) / Q) + 2, nz = Math.ceil((b.z1 - b.z0) / Q) + 2, n = nx * nz, x0 = b.x0 - Q, z0 = b.z0 - Q;
  const X = (i: number) => x0 + (i + 0.5) * Q, Z = (j: number) => z0 + (j + 0.5) * Q, I = (x: number) => Math.floor((x - x0) / Q), J = (z: number) => Math.floor((z - z0) / Q);
  const hard = new Uint8Array(n);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (P.inside(X(i), Z(j)) < BODY) hard[j * nx + i] = 1;
  const raster = (fn: (o: number, group: number) => void) => {
    for (const s of pl.solids) {
      if (s.y0 > 1.7 || s.y1 < 0.36) continue;
      const ex = Math.abs(s.hx * s.c) + Math.abs(s.hz * s.s) + BODY, ez = Math.abs(s.hx * s.s) + Math.abs(s.hz * s.c) + BODY, g = P.owner.get(s) ?? 0;
      for (let j = Math.max(0, J(s.z - ez)); j <= Math.min(nz - 1, J(s.z + ez)); j++) for (let i = Math.max(0, I(s.x - ex)); i <= Math.min(nx - 1, I(s.x + ex)); i++) {
        const dx = X(i) - s.x, dz = Z(j) - s.z, u = Math.max(0, Math.abs(dx * s.c - dz * s.s) - s.hx), v = Math.max(0, Math.abs(dx * s.s + dz * s.c) - s.hz);
        if (u * u + v * v < BODY * BODY) fn(j * nx + i, g);
      }
    }
  };
  raster((o, g) => { if (!g) hard[o] = 1; });

  // cells that count for each room, worked out once
  const goals: number[][] = [];
  pl.rooms.forEach((r, k) => {
    if (!k || r.poly.length < 3 || r.kind === 'core:stair') return;
    const q = bounds(r.poly); if (Math.min(q.x1 - q.x0, q.z1 - q.z0) < 0.9) return;
    const l: number[] = []; for (let j = Math.max(0, J(q.z0)); j <= Math.min(nz - 1, J(q.z1)); j++) for (let i = Math.max(0, I(q.x0)); i <= Math.min(nx - 1, I(q.x1)); i++) if (!hard[j * nx + i] && sdf(r.poly, X(i), Z(j)) > 0.3) l.push(j * nx + i);
    if (l.length) goals.push(l);
  });
  const start = J(P.cz + P.m.sys.zc) * nx + I(P.cx);
  if (P.L.i === 0) { const E = P.m.entrance; let d = 0; while (d < 12 && P.inside(E.x - E.nx * d, E.z - E.nz * d) < 0.8) d += 0.2; const c = J(E.z - E.nz * d) * nx + I(E.x - E.nx * d); if (c >= 0 && c < n && !hard[c]) goals.push([c]); }

  const cost = new Int32Array(n), from = new Int32Array(n), soft = new Int32Array(n), FAR = 1e9;
  for (let round = 0; round < 6; round++) {
    soft.fill(0); raster((o, g) => { if (g && !soft[o]) soft[o] = g; });
    cost.fill(FAR); let cur = [start], next: number[] = []; cost[start] = 0; from[start] = -1;
    // every step onto furniture costs one, free floor is for nothing
    for (let c = 0; cur.length; c++, cur = next, next = []) while (cur.length) {
      const o = cur.pop()!; if (cost[o] !== c) continue;
      const i = o % nx, j = (o - i) / nx;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, d = j + dj, q = d * nx + a; if (a < 0 || d < 0 || a >= nx || d >= nz || hard[q]) continue; const k = c + (soft[q] ? 1 : 0); if (k < cost[q]) { cost[q] = k; from[q] = o; if (k === c) cur.push(q); else next.push(q); } }
    }
    const drop = new Set<number>(), open = (cells: number[]) => {
      let best = cells[0]; for (const q of cells) if (cost[q] < cost[best]) best = q;
      if (cost[best] === 0 || cost[best] === FAR) return;
      for (let q = best; q >= 0; q = from[q]) if (soft[q]) drop.add(soft[q]);
    };
    goals.forEach(open);
    // open floor that got cut off
    const seen = new Uint8Array(n);
    for (let s = 0; s < n; s++) {
      if (seen[s] || hard[s] || soft[s] || cost[s] === 0 || cost[s] === FAR) continue;
      const part = [s]; seen[s] = 1;
      for (let h = 0; h < part.length; h++) { const o = part[h], i = o % nx; for (const q of [i + 1 < nx ? o + 1 : -1, i ? o - 1 : -1, o + nx < n ? o + nx : -1, o - nx]) if (q >= 0 && !seen[q] && !hard[q] && !soft[q]) { seen[q] = 1; part.push(q); } }
      if (part.length * Q * Q > POCKET) open(part);
    }
    if (!drop.size) return;
    P.remove(drop);
  }
}
