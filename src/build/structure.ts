import type { Params } from '../state/params';
import { offsetSame, sdf, xform, type Pt } from '../core/poly';
import { SLAB_T, type Core, type Level, type Massing } from '../core/massing';
import { Frame, type Ctx } from './sink';
import type { FacadeSpec } from './spec';

export interface CorePlan { bank: boolean; lifts: number; pitch: number; bankD: number; x0: number }

const TW = 0.35;

export function corePlan(c: Core): CorePlan {
  const bankD = 2.3;
  const bank = c.hz - TW - bankD > 0.7;
  const end = c.hx > 6.2 ? 2.7 : 0.6;
  const usable = 2 * (c.hx - TW - end);
  const lifts = Math.max(1, Math.min(6, Math.floor(usable / 2.5)));
  return { bank, lifts, pitch: Math.min(2.9, usable / lifts), bankD, x0: 0 };
}

/** Lift shafts and risers are open voids through every slab. */
export function coreVoids(c: Core): Pt[][] {
  const q = corePlan(c);
  if (!q.bank) return [];
  const hw = (q.lifts * q.pitch) / 2;
  const z1 = c.hz - TW, z0 = z1 - q.bankD;
  const rect = (x0: number, x1: number, a: number, b: number): Pt[] => [
    [c.x + x0, c.z + b], [c.x + x1, c.z + b], [c.x + x1, c.z + a], [c.x + x0, c.z + a],
  ];
  return [rect(-hw, hw, z0, z1), rect(-hw, hw, -z1, -z0)];
}

/** Concrete core with real wall thickness, shaft partitions, recessed lift doors and a service door. */
export function buildCore(ctx: Ctx, c: Core, y0: number, y1: number, mat: string) {
  const f = new Frame(ctx, c.x, y0, c.z, 1, 0);
  const h = y1 - y0, q = corePlan(c);
  const { hx, hz } = c;
  const dw = 1.15, dh = Math.min(2.35, h - 0.4);
  const hw = (q.lifts * q.pitch) / 2;
  for (const s of [1, -1]) {
    const w = (t0: number, t1: number, a: number, b: number, n0: number, n1: number, m = mat) =>
      f.box(m, t0, t1, a, b, Math.min(s * n0, s * n1), Math.max(s * n0, s * n1));
    let t = -hx;
    for (let i = 0; i < q.lifts; i++) {
      const cx = -hw + q.pitch * (i + 0.5);
      w(t, cx - dw / 2, 0, h, hz - TW, hz);
      w(cx - dw / 2, cx + dw / 2, dh, h, hz - TW, hz);
      // leaves sit back in the reveal behind a steel architrave
      w(cx - dw / 2, cx - 0.004, 0.01, dh, hz - 0.2, hz - 0.15, 'steel');
      w(cx + 0.004, cx + dw / 2, 0.01, dh, hz - 0.2, hz - 0.15, 'steel');
      w(cx - dw / 2 - 0.07, cx - dw / 2 + 0.03, 0, dh + 0.06, hz - 0.15, hz + 0.022, 'steel');
      w(cx + dw / 2 - 0.03, cx + dw / 2 + 0.07, 0, dh + 0.06, hz - 0.15, hz + 0.022, 'steel');
      w(cx - dw / 2 + 0.03, cx + dw / 2 - 0.03, dh - 0.03, dh + 0.06, hz - 0.15, hz + 0.022, 'steel');
      t = cx + dw / 2;
    }
    w(t, hx, 0, h, hz - TW, hz);
    // end walls with a flush fire door
    f.box(mat, s > 0 ? hx - TW : -hx, s > 0 ? hx : -hx + TW, 0, h, -hz + TW, hz - TW);
    f.box('steel', s > 0 ? hx - 0.02 : -hx - 0.025, s > 0 ? hx + 0.025 : -hx + 0.02, 0, 2.16, -0.55, 0.55);
    f.box('trim', s > 0 ? hx + 0.02 : -hx - 0.035, s > 0 ? hx + 0.035 : -hx - 0.02, 0.012, 2.1, -0.49, 0.49);
    if (q.bank) {
      const z = hz - TW - q.bankD;
      w(-hx + TW, hx - TW, 0, h, z - 0.2, z);
      for (let i = 0; i <= q.lifts; i++) {
        const x = -hw + q.pitch * i;
        w(x - 0.1, x + 0.1, 0, h, z, hz - TW);
      }
    }
  }
}

export function buildStructure(ctx: Ctx, m: Massing, p: Params, s: FacadeSpec) {
  const inset = s.wIn + 0.012;
  const concave = p.shape === 'L' || p.shape === 'U' || p.shape === 'T';
  const orthogonal = !['cylinder', 'oval', 'triangle', 'hexagon'].includes(p.shape);
  const round = s.roundCols || !orthogonal;
  const tower = m.tiers.find((t) => !t.podium)!;

  // luminaire grid per tier, in untransformed plan coordinates
  const lightGrid = new Map<number, Pt[]>();
  for (const t of m.tiers) {
    const pts: Pt[] = [];
    for (let x = -70; x <= 70; x += 3.3) {
      for (let z = -70; z <= 70; z += 3.1) {
        const q: Pt = [m.pivot[0] + x + 1.2, m.pivot[1] + z + 0.8];
        if (sdf(t.pts, q[0], q[1]) > m.colInset + 0.95) pts.push(q);
      }
    }
    lightGrid.set(t.id, pts);
  }

  const columnsOf = (L: Level): { pts: Pt[]; own: number } => {
    const own = L.tier.cols;
    if (!L.tier.podium) return { pts: own, own: own.length };
    return { pts: [...own, ...tower.cols], own: own.length };
  };

  for (const L of m.levels) {
    const prev = m.levels[L.i - 1];
    const voids = coreVoids(L.core);
    // ---- floor plate -------------------------------------------------------
    if (L.i > 0) {
      ctx.floor = L.i;
      const plate = offsetSame(L.first ? prev.top : L.bot, inset);
      ctx.lit = L.i;
      ctx.poly('floor', offsetSame(L.bot, inset), voids, L.y0, true);
      ctx.prism('slab', plate, L.y0 - SLAB_T, plate, L.y0);
      for (const v of voids) ctx.prism('slab', v.slice().reverse(), L.y0 - SLAB_T, v.slice().reverse(), L.y0);
      ctx.lit = L.i - 1;
      ctx.poly('ceiling', plate, voids, L.y0 - SLAB_T, false);
    }
    if (L.kind === 'ground') continue;

    const yTop = L.y1 - SLAB_T;
    ctx.floor = L.i;
    ctx.lit = L.i;
    // ---- core ---------------------------------------------------------------
    buildCore(ctx, L.core, L.y0, yTop, 'core');

    // ---- columns, landing slab to slab, inclined with the facade -------------
    const { pts } = columnsOf(L);
    const b = xform(pts, L.sB, L.rB, m.pivot), t = xform(pts, L.sT, L.rT, m.pivot);
    const k = 1 - SLAB_T / L.h, d = L.rCol * 2;
    const heads: Pt[] = [];
    for (let i = 0; i < b.length; i++) {
      const hx = b[i][0] + (t[i][0] - b[i][0]) * k, hz = b[i][1] + (t[i][1] - b[i][1]) * k;
      heads.push([hx, hz]);
      const c = Math.cos(L.rB) * d, q = Math.sin(L.rB) * d;
      ctx.b('column', round ? 'cyl' : 'box').push(
        L.i, (b[i][0] + hx) / 2, (L.y0 + yTop) / 2, (b[i][1] + hz) / 2,
        c, 0, -q, hx - b[i][0], yTop - L.y0, hz - b[i][1], q, 0, c, L.i, ctx.rng.next(), 0, 0,
      );
    }

    // ---- downstand beams: ring beam on the column line, ribs back to the core ---
    ctx.floor = L.i + 1;
    const ring = (w: number) => offsetSame(L.top, -m.colInset + w);
    ctx.sweep('ceiling', ring, [[-0.2, yTop], [-0.2, yTop - 0.36], [0.2, yTop - 0.36], [0.2, yTop]]);
    const beams: [Pt, Pt][] = [];
    const C = L.core;
    for (const [x, z] of heads) {
      const dx = x - C.x, dz = z - C.z;
      let e: Pt;
      if (Math.abs(dx) <= C.hx - 0.2) e = [x, C.z + Math.sign(dz) * C.hz];
      else if (Math.abs(dz) <= C.hz - 0.2) e = [C.x + Math.sign(dx) * C.hx, z];
      else e = [C.x + Math.sign(dx) * (C.hx - 0.15), C.z + Math.sign(dz) * (C.hz - 0.15)];
      const len = Math.hypot(e[0] - x, e[1] - z);
      if (len < 1.2 || len > 19) continue;
      if (sdf([[C.x - C.hx, C.z + C.hz], [C.x + C.hx, C.z + C.hz], [C.x + C.hx, C.z - C.hz], [C.x - C.hx, C.z - C.hz]], x, z) > -0.5) continue;
      if (concave) {
        let ok = true;
        for (let q = 1; q < 8; q++) if (sdf(L.top, x + ((e[0] - x) * q) / 8, z + ((e[1] - z) * q) / 8) < 0.5) { ok = false; break; }
        if (!ok) continue;
      }
      beams.push([[x, z], e]);
      ctx.strut('beam', [x, yTop - 0.16, z], [e[0], yTop - 0.16, e[1]], 0.34, 0.32, 'box');
    }

    // ---- flush linear luminaires, skipped where a beam runs --------------------
    const rot = (L.rB + L.rT) / 2, sc = L.sT;
    const cs = Math.cos(rot), sn = Math.sin(rot);
    for (const q of xform(lightGrid.get(L.tier.id)!, sc, rot, m.pivot)) {
      if (Math.abs(q[0] - C.x) < C.hx + 0.9 && Math.abs(q[1] - C.z) < C.hz + 0.9) continue;
      let clear = true;
      for (const [a, e] of beams) {
        const ex = e[0] - a[0], ez = e[1] - a[1];
        const u = Math.max(0, Math.min(1, ((q[0] - a[0]) * ex + (q[1] - a[1]) * ez) / (ex * ex + ez * ez)));
        if (Math.hypot(q[0] - a[0] - ex * u, q[1] - a[1] - ez * u) < 0.95) { clear = false; break; }
      }
      if (!clear) continue;
      ctx.b('luminaire').push(
        L.i + 1, q[0], yTop - 0.028, q[1], cs * 1.35, 0, -sn * 1.35, 0, 0.056, 0, sn * 0.13, 0, cs * 0.13, L.i, ctx.rng.next(), 0, 0,
      );
    }
  }
}
