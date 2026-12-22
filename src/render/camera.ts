import * as THREE from 'three';
import type { CameraId } from '../state/store';
import type { Tower } from '../build/tower';
import { bounds, edgeOf, offsetSame, sdf, xform, type Pt } from '../core/poly';

export interface Shot { pos: THREE.Vector3; target: THREE.Vector3; fov: number; walk: boolean }
/** Tells whether a visitor of radius r fits at (x, z) on the floor in question. */
export type Fits = (x: number, z: number, r: number) => boolean;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Walkable outline of a floor (glass line of the lobby, inner wall face everywhere else). */
export function floorOutline(t: Tower, i: number): Pt[] {
  const L = t.massing.levels[i];
  return offsetSame(L.bot, i === 0 ? -(t.spec.lobbyRecess + 0.1) : t.spec.wIn - 0.1);
}

function hitDistance(poly: Pt[], x: number, z: number, dx: number, dz: number): number {
  let best = 1e9;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], ex = b[0] - a[0], ez = b[1] - a[1];
    const det = ex * dz - ez * dx;
    if (Math.abs(det) < 1e-9) continue;
    const t = (ex * (a[1] - z) - ez * (a[0] - x)) / det, k = (dx * (a[1] - z) - dz * (a[0] - x)) / det;
    if (t > 0 && k >= 0 && k <= 1) best = Math.min(best, t);
  }
  return best;
}

/** Best standing point of a floor with the longest view. `fits` keeps it clear of walls and furniture. */
export function insideShot(t: Tower, floor: number, fits?: Fits): Shot {
  const m = t.massing, i = Math.max(0, Math.min(m.N - 1, floor - 1)), L = m.levels[i], C = L.core;
  const ring = floorOutline(t, i);
  const core: Pt[] = [[C.x - C.hx, C.z + C.hz], [C.x + C.hx, C.z + C.hz], [C.x + C.hx, C.z - C.hz], [C.x - C.hx, C.z - C.hz]];
  const cols = xform(L.tier.cols, L.sB, L.rB, m.pivot);
  let bx = C.x, bz = C.z + C.hz + 3, bs = -1e9;
  for (let x = -60; x <= 60; x += 1.1) for (let z = -60; z <= 60; z += 1.1) {
    const px = C.x + x, pz = C.z + z;
    const f = sdf(ring, px, pz), c = -sdf(core, px, pz);
    if (f < 1.6 || c < 1.4) continue;
    if (cols.some((q) => Math.hypot(q[0] - px, q[1] - pz) < 1.5)) continue;
    const s = Math.min(f, 4.6) + Math.min(c, 4.6) - Math.max(0, f - 5) * 0.3 + (px - C.x) * 0.055 + (pz - C.z) * 0.075;
    if (s > bs && (!fits || fits(px, pz, 0.5))) { bs = s; bx = px; bz = pz; }
  }
  // look down the longest open run of the floor
  let ang = 0, len = 0;
  for (let k = 0; k < 72; k++) {
    const a = (k / 72) * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a);
    let l = Math.min(hitDistance(ring, bx, bz, dx, dz), hitDistance(core, bx, bz, dx, dz) < 1e8 ? 0.7 * hitDistance(core, bx, bz, dx, dz) : 1e9);
    if (fits) { let d = 0.5; while (d < l && fits(bx + dx * d, bz + dz * d, 0.12)) d += 0.4; l = Math.min(l, d + 1.5); }
    if (l > len) { len = l; ang = a; }
  }
  // turn a little towards the glass
  const l1 = hitDistance(ring, bx, bz, Math.sin(ang + 0.6), Math.cos(ang + 0.6)), l2 = hitDistance(ring, bx, bz, Math.sin(ang - 0.6), Math.cos(ang - 0.6));
  const c1 = hitDistance(core, bx, bz, Math.sin(ang + 0.6), Math.cos(ang + 0.6)) < l1;
  ang += c1 || l1 > l2 ? -0.24 : 0.24;
  const y = L.y0 + 1.66;
  return { pos: V(bx, y, bz), target: V(bx + Math.sin(ang) * 8, y - 0.12, bz + Math.cos(ang) * 8), fov: 68, walk: true };
}

export function shotFor(id: CameraId, t: Tower, floor: number, aspect: number, fits?: Fits): Shot {
  const m = t.massing, E = m.entrance, H = m.topY, tip = t.tip, S = m.site;
  const at = (n: number, tt: number, y: number) => V(E.x + E.nx * n + E.tx * tt, y, E.z + E.nz * n + E.tz * tt);
  // hero and aerial views orbit the entrance side
  const face = Math.atan2(E.nx, E.nz);
  const orbit = (a: number, d: number, y: number) => V(Math.sin(face + a) * d, y, Math.cos(face + a) * d);
  const wide = aspect < 1 ? 1 / Math.max(0.5, aspect) : 1;
  switch (id) {
    case 'hero': {
      const fov = 30, d = ((tip * 0.6 + 16) / Math.tan((fov * Math.PI) / 360)) * Math.max(1, wide * 0.6);
      return { pos: orbit(0.6, d, tip * 0.2 + 6), target: V(0, tip * 0.475, 0), fov, walk: false };
    }
    case 'street': {
      return { pos: at(Math.min(46, S.half + 14), 17, 1.7), target: at(-6, -2, Math.min(H * 0.34, 74)), fov: 64, walk: false };
    }
    case 'approach':
      return { pos: at(E.ld + 17, 10.5, 1.75), target: at(0, -0.4, 5.6), fov: 56, walk: false };
    case 'entrance':
      return { pos: at(E.ld + 5.4, -3.1, 1.68), target: at(-2, 0.7, 2.35), fov: 56, walk: false };
    case 'aerial': {
      const d = tip * 0.72 + 62;
      return { pos: orbit(0.66, d, tip * 1.16 + 22), target: V(0, tip * 0.45, 0), fov: 40, walk: false };
    }
    case 'facade': {
      const i = Math.max(1, Math.min(m.N - 2, Math.round(m.N * 0.42))), L = m.levels[i];
      let best = 0, bs = -1e9;
      for (let e = 0; e < L.bot.length; e++) {
        const q = edgeOf(L.bot[e], L.bot[(e + 1) % L.bot.length]);
        const mx = (L.bot[e][0] + L.bot[(e + 1) % L.bot.length][0]) / 2, mz = (L.bot[e][1] + L.bot[(e + 1) % L.bot.length][1]) / 2;
        const s = (q.nx * E.nx + q.nz * E.nz) * 30 + Math.min(q.len, 20) + (mx * E.nx + mz * E.nz) * 0.2;
        if (s > bs) { bs = s; best = e; }
      }
      const a = L.bot[best], b = L.bot[(best + 1) % L.bot.length], q = edgeOf(a, b);
      const cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2, off = t.spec.maxOut;
      return {
        pos: V(cx + q.nx * (8 + off) + q.tx * 6, L.y0 + 0.4, cz + q.nz * (8 + off) + q.tz * 6),
        target: V(cx - q.tx * 0.6, L.y0 + 2.9, cz - q.tz * 0.6), fov: 46, walk: false,
      };
    }
    case 'roof': {
      const r = Math.max(9, Math.max(...m.roof.map((q) => Math.hypot(q[0] - m.pivot[0], q[1] - m.pivot[1]))));
      const y = H + 2 + r * 0.72 + (tip - H > 20 ? 4 : (tip - H) * 0.4);
      return { pos: V(m.pivot[0] + Math.sin(face + 0.62) * (r * 1.35 + 5), y, m.pivot[1] + Math.cos(face + 0.62) * (r * 1.35 + 5)), target: V(m.pivot[0], H + 1.6, m.pivot[1]), fov: 50, walk: false };
    }
    case 'plan': {
      // straight down on the opened floor, entrance side at the bottom of the picture
      const L = m.levels[Math.max(0, Math.min(m.N - 1, floor - 1))], b = bounds(L.bot), fov = 24, half = Math.max((b.z1 - b.z0) / 2, (b.x1 - b.x0) / 2 / aspect) + 2.5, d = half / Math.tan((fov * Math.PI) / 360) + L.h;
      const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
      return { pos: V(cx, L.y0 + d, cz + d * 0.002), target: V(cx, L.y0, cz), fov, walk: false };
    }
    case 'liftLobby': {
      const i = Math.max(0, Math.min(m.N - 1, floor - 1)), L = m.levels[i], C = L.core, s = m.sys;
      return { pos: V(C.x + C.hx - 0.5, L.y0 + 1.64, C.z + s.zc + s.w * 0.25), target: V(C.x - C.hx, L.y0 + 1.35, C.z + s.zc - 0.1), fov: 68, walk: true };
    }
    case 'stairs': {
      const i = Math.max(0, Math.min(m.N - 1, floor - 1)), L = m.levels[i], s = m.sys, w = s.wells[0], up = i < w.top;
      return { pos: V(s.x + w.x0 + 0.42, L.y0 + 1.64, s.z + (up ? w.z1 - 0.5 : w.z0 + 0.45)), target: V(s.x + w.x1, L.y0 + (up ? 2.0 : 0.2), s.z + (up ? w.z0 + 0.7 : w.z1 - 0.5)), fov: 68, walk: true };
    }
    default:
      return insideShot(t, floor, fits);
  }
}
