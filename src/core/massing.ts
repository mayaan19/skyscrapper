import type { Params } from '../state/params';
import { clamp, lerp, smooth } from './rng';
import { area, bounds, edgesOf, offsetSame, sdf, xform, type Frame2, type Pt } from './poly';
import { makeFootprint, makePodiumFootprint, type Footprint } from './footprints';

export const PLINTH_H = 0.45;
export const PLINTH_OUT = 0.36;
export const SLAB_T = 0.34;

export interface Bay { u0: number; u1: number; n: number }
export interface Core { x: number; z: number; hx: number; hz: number }

export interface Tier extends Footprint {
  id: number;
  podium: boolean;
  inset: number;
  from: number;
  to: number;
  /** column centres at scale 1 */
  cols: Pt[];
  /** structural bays along each straight edge */
  bays: (Bay | null)[];
}

export interface Level {
  i: number;
  kind: 'ground' | 'podium' | 'tower';
  y0: number;
  y1: number;
  h: number;
  tier: Tier;
  first: boolean;
  last: boolean;
  bot: Pt[];
  top: Pt[];
  sB: number;
  rB: number;
  sT: number;
  rT: number;
  /** plan scale that decides how many facade bays an edge gets */
  cellScale: number;
  core: Core;
  rCol: number;
}

export interface Ramp { mode: 'side' | 'front'; sgn: 1 | -1; w: number; len: number }
export interface Entrance extends Frame2 {
  bayW: number;
  /** door recess width, canopy width/depth, landing width/depth */
  ew: number;
  cw: number;
  cd: number;
  lw: number;
  ld: number;
  ramp: Ramp;
}

export interface Site {
  plate: number;
  half: number;
  roadW: number;
  curbZ: number;
  /** sidewalk from swZ0 to swZ1, plaza behind it */
  swZ0: number;
  swZ1: number;
}

export interface Massing {
  N: number;
  levels: Level[];
  tiers: Tier[];
  pivot: Pt;
  base: Pt[];
  towerBase: Pt[];
  podiumBase: Pt[] | null;
  nPodium: number;
  roof: Pt[];
  topY: number;
  entrance: Entrance;
  site: Site;
  gfa: number;
  r0: number;
  colInset: number;
  inradius: number;
}

function layoutColumns(f: Footprint, cIn: number): { cols: Pt[]; bays: (Bay | null)[] } {
  const pts = f.pts, n = pts.length;
  const inner = offsetSame(pts, -cIn);
  const bays: (Bay | null)[] = pts.map(() => null);
  const cols: Pt[] = [];
  if (f.smooth) {
    const o = (f.stride + 1) / 2;
    for (let k = 0; k < n / f.stride; k++) cols.push(inner[(o + k * f.stride) % n]);
    return { cols, bays };
  }
  const e = edgesOf(pts);
  const long = e.map((q) => q.len >= 5.6);
  for (let i = 0; i < n; i++) {
    const p = (i + n - 1) % n, q = (i + 1) % n;
    if (long[p] && long[i]) cols.push(inner[i]);
    if (!long[i]) continue;
    const a = pts[i], t = e[i];
    const along = (v: Pt) => (v[0] - a[0]) * t.tx + (v[1] - a[1]) * t.tz;
    const u0 = long[p] ? along(inner[i]) : 1;
    const u1 = long[q] ? along(inner[q]) : t.len - 1;
    const span = u1 - u0;
    let nb = Math.max(1, Math.round(span / 8.4));
    // odd bay counts leave the middle of the facade free for the entrance
    if (nb % 2 === 0) nb += span / nb > 8.4 ? 1 : -1;
    bays[i] = { u0, u1, n: nb };
    for (let j = 0; j <= nb; j++) {
      if ((j === 0 && long[p]) || (j === nb && long[q])) continue;
      const u = u0 + (span * j) / nb;
      cols.push([a[0] + t.tx * u - t.nx * cIn, a[1] + t.tz * u - t.nz * cIn]);
    }
  }
  return { cols, bays };
}

function rayTo(pts: Pt[], o: Pt, dx: number, dz: number): number {
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const ex = b[0] - a[0], ez = b[1] - a[1];
    const det = ex * dz - ez * dx;
    if (Math.abs(det) < 1e-9) continue;
    const ax = a[0] - o[0], az = a[1] - o[1];
    const t = (ex * az - ez * ax) / det;
    const k = (dx * az - dz * ax) / det;
    if (t > 0 && k >= -1e-6 && k <= 1 + 1e-6) best = Math.min(best, t);
  }
  return best;
}

/** Elevators do not twist with the facade, so the core must fit every plate it passes through. */
function fitCore(polys: Pt[][], c: Pt, prev: Core | null): Core {
  let rx = Infinity, rz = Infinity, inr = Infinity;
  for (const q of polys) {
    rx = Math.min(rx, rayTo(q, c, 1, 0), rayTo(q, c, -1, 0));
    rz = Math.min(rz, rayTo(q, c, 0, 1), rayTo(q, c, 0, -1));
    inr = Math.min(inr, sdf(q, c[0], c[1]));
  }
  const margin = clamp(inr * 0.42, 2.6, 9.5);
  const hx = Math.min(rx * 0.5, 11.5), hz = Math.min(rz * 0.47, 10);
  let k = 1;
  for (; k > 0.28; k -= 0.04) {
    const a = hx * k, b = hz * k;
    let ok = true;
    for (const q of polys) {
      for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (sdf(q, c[0] + sx * a, c[1] + sz * b) < margin) { ok = false; break; }
      }
      if (!ok) break;
    }
    if (ok) break;
  }
  const out = { x: c[0], z: c[1], hx: Math.max(1.9, hx * k), hz: Math.max(1.9, hz * k) };
  if (prev) { out.hx = Math.min(out.hx, prev.hx); out.hz = Math.min(out.hz, prev.hz); }
  return out;
}

const SIDES: Record<string, Pt> = { front: [0, 1], right: [1, 0], back: [0, -1], left: [-1, 0] };

function placeEntrance(p: Params, tier: Tier, r0: number, clearDepth: number): Entrance {
  const dir = SIDES[p.entranceSide];
  const td: Pt = [dir[1], -dir[0]];
  const pts = tier.pts, e = edgesOf(pts), n = pts.length;
  let lo = Infinity, hi = -Infinity;
  for (const q of pts) { const x = q[0] * td[0] + q[1] * td[1]; lo = Math.min(lo, x); hi = Math.max(hi, x); }
  const target = (lo + hi) / 2 + p.entrancePos * (hi - lo) * 0.5;

  type Cand = { f: Frame2; bayW: number; x: number; front: number; len: number; u: number };
  const cands: Cand[] = [];
  if (tier.smooth) {
    for (let k = 0; k < n / tier.stride; k++) {
      const i = k * tier.stride, a = pts[i], b = pts[(i + 1) % n], q = e[i];
      if (q.nx * dir[0] + q.nz * dir[1] < 0.35) continue;
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      cands.push({
        f: { x: mx, z: mz, tx: q.tx, tz: q.tz, nx: q.nx, nz: q.nz }, bayW: q.len * tier.stride,
        x: mx * td[0] + mz * td[1], front: mx * dir[0] + mz * dir[1], len: Infinity, u: 0,
      });
    }
  } else {
    for (let i = 0; i < n; i++) {
      const bay = tier.bays[i], q = e[i];
      if (!bay || q.nx * dir[0] + q.nz * dir[1] < 0.45) continue;
      const bw = (bay.u1 - bay.u0) / bay.n;
      for (let j = 0; j < bay.n; j++) {
        const u = bay.u0 + bw * (j + 0.5);
        const x = pts[i][0] + q.tx * u, z = pts[i][1] + q.tz * u;
        cands.push({
          f: { x, z, tx: q.tx, tz: q.tz, nx: q.nx, nz: q.nz }, bayW: bw,
          x: x * td[0] + z * td[1], front: x * dir[0] + z * dir[1], len: q.len, u,
        });
      }
    }
  }
  const plinth = offsetSame(pts, PLINTH_OUT + 0.25);
  const hits = (f: Frame2, t: number, nn: number) => sdf(plinth, f.x + f.tx * t + f.nx * nn, f.z + f.tz * t + f.nz * nn) > 0;
  const rampLen = PLINTH_H * 12, rampW = 1.7;

  for (const k of [1, 0.85, 0.72, 0.6, 0.48]) {
    const scored = cands
      .map((c) => {
        const ew = clamp(c.bayW - 2 * r0 - 0.9, 3.4, 7);
        const cw = clamp((ew + 2) * p.canopySize * k, 3.4, 18);
        const cd = clamp(4.4 * p.canopySize, 2.4, Math.max(2.4, Math.min(9.5, clearDepth)));
        const lw = Math.max(cw + 0.8, ew + 0.8), ld = cd + 0.7;
        if (c.len !== Infinity && (c.u - lw / 2 < 0.35 || c.u + lw / 2 > c.len - 0.35)) return null;
        for (const t of [-lw / 2 - 0.35, -lw / 4, 0, lw / 4, lw / 2 + 0.35]) {
          for (const nn of [1.4, ld * 0.55, ld + 1.4]) if (hits(c.f, t, nn)) return null;
        }
        return { c, ew: Math.min(ew, lw - 0.8), cw, cd, lw, ld, score: Math.abs(c.x - target) - c.front * 0.02 };
      })
      .filter((x): x is NonNullable<typeof x> => !!x)
      .sort((a, b) => a.score - b.score);
    if (!scored.length) continue;
    const s = scored[0];
    let ramp: Ramp = { mode: 'front', sgn: 1, w: rampW, len: rampLen };
    for (const sgn of [1, -1] as const) {
      let free = true;
      for (const t of [0.3, 2.5, 4.5, rampLen + 1.4]) {
        for (const nn of [s.ld - rampW - 0.5, s.ld]) if (hits(s.c.f, sgn * (s.lw / 2 + t), nn)) free = false;
      }
      if (free) { ramp = { mode: 'side', sgn, w: rampW, len: rampLen }; break; }
    }
    return { ...s.c.f, bayW: s.c.bayW, ew: s.ew, cw: s.cw, cd: s.cd, lw: s.lw, ld: s.ld, ramp };
  }
  // extremely small plans: compact doorway on the best available bay
  const c = cands.sort((a, b) => Math.abs(a.x - target) - Math.abs(b.x - target))[0]
    ?? { f: { x: 0, z: pts[0][1], tx: 1, tz: 0, nx: 0, nz: 1 }, bayW: 6 };
  return { ...c.f, bayW: c.bayW, ew: 3, cw: 3.4, cd: 2.4, lw: 4.2, ld: 3.1, ramp: { mode: 'front', sgn: 1, w: 1.4, len: rampLen } };
}

export function computeMassing(p: Params, wIn: number): Massing {
  const N = Math.max(3, Math.round(p.floors));
  const spacing = p.mullionSpacing;
  const fp0 = makeFootprint(p, 0, spacing);
  const pivot = fp0.pivot;
  const inr = sdf(fp0.pts, pivot[0], pivot[1]);
  const r0 = clamp(0.3 + N * 0.0044, 0.34, 0.72);
  const colInset = Math.abs(wIn) + 0.16 + r0;

  const nPodium = p.podium ? clamp(Math.round((p.podiumHeight - p.groundHeight) / p.floorHeight), 1, Math.max(1, N - 4)) : -1;
  const towerStart = nPodium + 1;
  const every = Math.max(1, Math.round(p.setbackEvery));
  const maxInset = Math.max(0, inr - 6.8);
  const per = clamp(Math.round(N * 0.05), 2, 4);
  const crownFloors = p.crown === 'stepped' && N > 12 ? per * 3 : 0;

  const insetAt = (i: number): number => {
    const j = Math.max(0, p.podium ? i - towerStart : i - 1);
    let ins = 0;
    if (p.setback > 0.05) ins = Math.min(Math.floor(j / every), Math.floor(maxInset / p.setback)) * p.setback;
    if (crownFloors && i >= N - crownFloors) {
      const step = Math.min(2.6, Math.max(0, inr - ins - 5.6) / 3.4);
      if (step > 0.8) ins += (Math.floor((i - (N - crownFloors)) / per) + 1) * step;
    }
    return ins;
  };

  const ys: number[] = [PLINTH_H];
  for (let i = 0; i < N; i++) ys.push(ys[i] + (i === 0 ? p.groundHeight : p.floorHeight));
  const yA = ys[Math.max(1, towerStart)], yB = ys[N];
  const sMin = Math.min(1, 5.4 / Math.max(5.4, inr - insetAt(N - 1)));
  const scaleAt = (y: number) => {
    const t = clamp((y - yA) / Math.max(1, yB - yA), 0, 1);
    const c = smooth((t - 0.76) / 0.24);
    return Math.max(sMin, (1 - p.taper * Math.pow(t, 1.06)) * (1 - p.crownTaper * 0.62 * c * c));
  };
  const rotAt = (y: number) => ((p.twist * Math.PI) / 180) * clamp((y - yA) / Math.max(1, yB - yA), 0, 1);

  // --- tiers -------------------------------------------------------------
  const tiers: Tier[] = [];
  const addTier = (f: Footprint, inset: number, podium: boolean, from: number, to: number) => {
    tiers.push({ ...f, id: tiers.length, podium, inset, from, to, ...layoutColumns(f, colInset) });
  };
  let podiumBase: Pt[] | null = null;
  if (p.podium) {
    const grow = clamp(Math.min(p.width, p.depth) * 0.14 + 2.4, 6, 10);
    const f = makePodiumFootprint(p, grow, spacing);
    podiumBase = f.pts;
    addTier(f, -grow, true, 0, nPodium);
  }
  let from = towerStart;
  for (let i = towerStart; i < N; i++) {
    if (i + 1 < N && Math.abs(insetAt(i + 1) - insetAt(from)) < 1e-6) continue;
    const ins = insetAt(from);
    addTier(makeFootprint(p, ins, spacing), ins, false, from, i);
    from = i + 1;
  }

  // --- levels ------------------------------------------------------------
  const levels: Level[] = [];
  for (const tier of tiers) {
    let ref = 1;
    for (let i = tier.from; i <= tier.to; i++) {
      const fixed = tier.podium || i === 0;
      const sB = fixed ? 1 : scaleAt(ys[i]), sT = fixed ? 1 : scaleAt(ys[i + 1]);
      const rB = fixed ? 0 : rotAt(ys[i]), rT = fixed ? 0 : rotAt(ys[i + 1]);
      if (i === tier.from) ref = sB;
      else if (sT < ref * 0.7) ref = sB;
      levels.push({
        i, kind: i === 0 ? 'ground' : tier.podium ? 'podium' : 'tower',
        y0: ys[i], y1: ys[i + 1], h: ys[i + 1] - ys[i], tier, first: i === tier.from, last: i === tier.to,
        bot: xform(tier.pts, sB, rB, pivot), top: xform(tier.pts, sT, rT, pivot), sB, rB, sT, rT,
        cellScale: ref, core: null as unknown as Core, rCol: lerp(r0, Math.max(0.27, r0 * 0.6), i / N),
      });
    }
  }
  // cores shrink in banks towards the top, exactly like elevator banks dropping off
  let prev: Core | null = null;
  const morphs = p.taper > 0.02 || Math.abs(p.twist) > 1 || p.crownTaper > 0.02;
  for (const tier of tiers) {
    if (tier.podium) continue;
    const chunk = morphs ? 14 : 999;
    for (let a = tier.from; a <= tier.to; a += chunk) {
      const b = Math.min(tier.to, a + chunk - 1);
      const polys: Pt[][] = [levels[b].top];
      if (Math.abs(p.twist) > 1) for (let i = a; i <= b; i += 2) polys.push(levels[i].bot);
      const core = fitCore(polys, pivot, prev);
      for (let i = a; i <= b; i++) levels[i].core = core;
      prev = core;
    }
  }
  for (const l of levels) if (!l.core) l.core = levels[towerStart].core;

  // --- site ---------------------------------------------------------------
  const base = levels[0].bot;
  const b = bounds(base);
  const swW = 4;
  const need = (roadW: number, canopy: number) => Math.max(
    b.z1 + canopy + 0.7 + 6.5 + swW + 0.6 + roadW, Math.abs(b.z0) + 8, Math.abs(b.x0) + 9, b.x1 + 9,
  ) * 2;
  const road0 = clamp(p.plateSize * 0.07, 6.5, 9);
  const plate = Math.max(p.plateSize, need(road0, Math.min(9.5, 4.4 * p.canopySize)));
  const half = plate / 2;
  const curbZ = half - road0;
  const swZ1 = curbZ - 0.3, swZ0 = swZ1 - swW;
  const site: Site = { plate, half, roadW: road0, curbZ, swZ0, swZ1 };
  const entrance = placeEntrance(p, tiers[0], r0, p.entranceSide === 'front' ? swZ0 - b.z1 - 5 : half - 12);

  return {
    N, levels, tiers, pivot, base, towerBase: tiers[p.podium ? 1 : 0].pts, podiumBase, nPodium,
    roof: levels[N - 1].top, topY: ys[N], entrance, site,
    gfa: levels.reduce((s, l) => s + area(l.bot), 0), r0, colInset, inradius: inr,
  };
}
