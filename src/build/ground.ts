import type { Params } from '../state/params';
import { clamp } from '../core/rng';
import { edgesOf, offsetClean, offsetSame, sdf, spliceRect, turnAt, type Pt } from '../core/poly';
import { PLINTH_H, PLINTH_OUT, type Massing } from '../core/massing';
import type { LobbyLine } from '../core/lobby';
import { obb, type Obb } from '../interior/planner';
import { Frame, type Ctx } from './sink';
import type { FacadeSpec } from './spec';
import { cornerSection, EdgeFrame } from './facade';
import { buildEntrance, type EntDoor } from './entrance';

export interface Spot { f: Frame; w: number; h: number; k: number }
export const APRON_Y = -0.14;

export interface GroundInfo {
  spots: Spot[];
  doors: EntDoor[];
  /** exterior obstacles: columns, glass line, handrails */
  solids: Obb[];
  plinth: Pt[];
  apron: Pt[];
  /** walking height outside the building */
  height: (x: number, z: number) => number;
}

/** Plinth, steps, ramp, lobby envelope and entrance. */
export function buildGround(ctx: Ctx, m: Massing, p: Params, s: FacadeSpec, line: LobbyLine): GroundInfo {
  const E = m.entrance, base = m.base, tier = m.tiers[0];
  const spots: Spot[] = [];
  const { soffitY, hs, G, tags, rg } = line;
  const solids: Obb[] = [];
  ctx.floor = 0; ctx.lit = 0;

  // ---- plinth with landing ------------------------------------------------
  const ring0 = offsetSame(base, PLINTH_OUT);
  const bump = spliceRect(ring0, E, E.lw / 2, E.ld);
  const plinth = bump ? bump.pts : ring0;
  const PR = (w: number) => offsetSame(plinth, w);
  // ---- foundation slab: the only thing the tower stands on ----------------
  const apron = offsetClean(plinth, 2.6);
  ctx.floor = -1; ctx.lit = -1;
  ctx.sweep('apron', (w) => offsetSame(apron, w), [[0.02, APRON_Y - 0.3], [0.02, -0.03], [-0.01, 0]]);
  ctx.poly('apron', offsetSame(apron, -0.01), [offsetSame(plinth, -0.02)], 0, true);
  ctx.floor = 0; ctx.lit = 0;
  ctx.sweep('plinth', PR, [[-0.035, -0.12], [-0.035, PLINTH_H - 0.075], [0, PLINTH_H - 0.075], [0, PLINTH_H]]);

  // ---- lobby floor and soffit ---------------------------------------------
  ctx.poly('plinth', plinth, [G], PLINTH_H, true);
  ctx.poly('lobbyFloor', G, [], PLINTH_H, true);
  const outerSoffit = offsetSame(base, s.wIn + 0.05);
  if (G.every((q) => sdf(outerSoffit, q[0], q[1]) > 0.02)) ctx.poly('soffit', outerSoffit, [G], soffitY, false);
  else { ctx.poly('soffit', outerSoffit, [], soffitY + 0.004, false); }
  ctx.poly('lobbyCeil', G, [], soffitY, false);
  if (line.dn > 0) { const Q = new Frame(ctx, E.x, PLINTH_H, E.z, E.tx, E.tz); Q.box('canopy', -E.ew / 2 - 0.2, E.ew / 2 + 0.2, hs - 0.03, hs + 0.2, -0.1, line.dn + 0.18); }

  // ---- columns or masonry piers, always standing on the plinth -------------
  const F = new EdgeFrame();
  const n = base.length;
  const dia = 2 * m.r0 + 0.16;
  const e0 = edgesOf(base);
  const pierW = clamp(2 * m.r0 + 0.5, 1.1, 1.9), pierIn = -(m.colInset + m.r0 + 0.12);
  const column = (x: number, z: number) => {
    const f = new Frame(ctx, x, PLINTH_H, z);
    solids.push(obb(x, z, 0, dia / 2, dia / 2, 0, 3));
    const round = s.roundCols || tier.smooth || p.shape === 'triangle' || p.shape === 'hexagon';
    if (round) {
      f.post('colClad', 0, 0, 0, hs + 0.02, dia);
      f.post('skirt', 0, 0, -0.01, 0.2, dia + 0.09);
      f.post('trim', 0, 0, hs - 0.09, hs + 0.01, dia + 0.03);
    } else {
      f.box('colClad', -dia / 2, dia / 2, 0, hs + 0.02, -dia / 2, dia / 2);
      f.box('skirt', -dia / 2 - 0.045, dia / 2 + 0.045, -0.01, 0.2, -dia / 2 - 0.045, dia / 2 + 0.045);
      f.box('trim', -dia / 2 - 0.015, dia / 2 + 0.015, hs - 0.09, hs + 0.01, -dia / 2 - 0.015, dia / 2 + 0.015);
    }
  };
  if (!s.masonry) for (const c of tier.cols) column(c[0], c[1]);
  else {
    const pier = (u0: number, u1: number) => {
      F.box(ctx, s.pierMat, u0, u1, 0, hs + 0.02, pierIn, 0.12, 0.4, 4);
      F.box(ctx, 'skirt', u0 - 0.06, u1 + 0.06, -0.01, 0.72, pierIn - 0.05, 0.19, 0.4, 0);
      F.box(ctx, s.pierMat, u0 - 0.035, u1 + 0.035, 0.72, 0.84, pierIn - 0.02, 0.155, 0.4, 2);
      F.box(ctx, s.pierMat, u0 - 0.05, u1 + 0.05, hs - 0.5, hs - 0.16, pierIn - 0.02, 0.175, 0.4, 2);
      const mid = F.pt((u0 + u1) / 2, 0, 0.12), q = F.pt((u0 + u1) / 2 + 0.1, 0, 0.12);
      const l = Math.hypot(q[0] - mid[0], q[2] - mid[2]), body = F.pt((u0 + u1) / 2, 0, (pierIn + 0.14) / 2);
      solids.push(obb(body[0], body[2], Math.atan2(-(q[2] - mid[2]) / l, (q[0] - mid[0]) / l), (u1 - u0) / 2 + 0.05, (0.19 - pierIn) / 2, 0, 3));
      spots.push({ f: new Frame(ctx, mid[0], PLINTH_H + 1.7, mid[2], (q[0] - mid[0]) / l, (q[2] - mid[2]) / l), w: u1 - u0, h: 1.4, k: 0 });
    };
    if (tier.smooth) {
      const o = (tier.stride + 1) / 2;
      for (let k = 0; k < n / tier.stride; k++) {
        F.vertex(base, base, (o + k * tier.stride) % n, PLINTH_H, hs);
        pier(0.5 - pierW / 2, 0.5 + pierW / 2);
      }
    } else {
      for (let i = 0; i < n; i++) {
        const a = base[(i + n - 1) % n], b = base[(i + 1) % n];
        const lp = e0[(i + n - 1) % n].len, ln = e0[i].len;
        const k = Math.tan(Math.abs(turnAt(base, i)) / 2);
        const cs = Math.min(Math.max(1.25, Math.abs(pierIn) * k + 0.05), Math.min(lp, ln) * 0.42);
        const c = (wi: number, wo: number, sz: number) => cornerSection(a, base[i], b, sz, wi, wo);
        ctx.prism(s.pierMat, c(pierIn, 0.12, cs), PLINTH_H, c(pierIn, 0.12, cs), soffitY + 0.02, 'none', 4, 1);
        ctx.prism('skirt', c(pierIn - 0.05, 0.19, cs + 0.06), PLINTH_H - 0.01, c(pierIn - 0.05, 0.19, cs + 0.06), PLINTH_H + 0.72, 'top', 0, 1);
        ctx.prism(s.pierMat, c(pierIn - 0.02, 0.175, cs + 0.05), soffitY - 0.5, c(pierIn - 0.02, 0.175, cs + 0.05), soffitY - 0.16, 'both', 2, 1);
        for (const [e, s2] of [[e0[(i + n - 1) % n], -1], [e0[i], 1]] as const) solids.push(obb(base[i][0] + (e.tx * s2 * cs) / 2 + (e.nx * (pierIn + 0.14)) / 2, base[i][1] + (e.tz * s2 * cs) / 2 + (e.nz * (pierIn + 0.14)) / 2, Math.atan2(-e.tz, e.tx), cs / 2 + 0.05, (0.19 - pierIn) / 2, 0, 3));
        const bay = tier.bays[i];
        if (!bay) continue;
        F.edge(base, base, i, PLINTH_H, hs);
        for (let j = 0; j <= bay.n; j++) {
          const u = bay.u0 + ((bay.u1 - bay.u0) * j) / bay.n;
          if (u < cs + 0.6 || u > F.len - cs - 0.6) continue;
          pier(u - pierW / 2, u + pierW / 2);
        }
      }
    }
  }
  if (tier.podium) for (const c of m.tiers[1].cols) if (sdf(G, c[0], c[1]) > 0.9) column(c[0], c[1]);

  // ---- glazing --------------------------------------------------------------
  const doorHead = 2.62;
  const top = hs + 0.0;
  const gN = G.length, gE = edgesOf(G);
  const isCorner = G.map((_, i) => !tier.smooth || tags[i] !== 0 || tags[(i + gN - 1) % gN] !== 0);
  const CS = 0.15;
  for (let i = 0; i < gN; i++) {
    if (!isCorner[i]) {
      F.vertex(G, G, i, PLINTH_H, hs);
      F.box(ctx, 'frame', 0.5 - 0.035, 0.5 + 0.035, 0.2, top, -0.15, 0.085);
      continue;
    }
    const sec = cornerSection(G[(i + gN - 1) % gN], G[i], G[(i + 1) % gN], CS, -0.12, 0.07);
    ctx.prism('frame', sec, PLINTH_H + 0.02, sec, soffitY, 'none');
    const sk = cornerSection(G[(i + gN - 1) % gN], G[i], G[(i + 1) % gN], CS + 0.012, -0.13, 0.082);
    ctx.prism('skirt', sk, PLINTH_H - 0.01, sk, PLINTH_H + 0.28, 'top');
  }
  // y levels of the glazing grid
  const tr: number[] = [doorHead];
  if (top - doorHead > 3.1) tr.push(doorHead + (top - doorHead) * 0.52);
  const glaze = (u0: number, u1: number, cells: number, endMull: boolean) => {
    const cw = (u1 - u0) / cells;
    F.box(ctx, 'skirt', u0, u1, -0.01, 0.28, -0.12, 0.07);
    F.box(ctx, 'frame', u0, u1, 0.28, 0.345, -0.09, 0.055);
    F.box(ctx, 'frame', u0, u1, top - 0.09, top, -0.09, 0.055);
    for (const t of tr) F.box(ctx, 'frame', u0, u1, t - 0.035, t + 0.035, -0.085, 0.05);
    for (let j = 0; j <= cells; j++) {
      if ((j === 0 || j === cells) && !endMull) continue;
      F.box(ctx, 'frame', u0 + cw * j - 0.035, u0 + cw * j + 0.035, 0.28, top, -0.15, 0.085);
    }
    const ys = [0.33, ...tr, top - 0.075];
    for (let j = 0; j < cells; j++) {
      for (let r = 0; r + 1 < ys.length; r++) {
        F.box(ctx, 'lobbyGlass', u0 + cw * j + 0.02, u0 + cw * (j + 1) - 0.02, ys[r] + (r ? 0.025 : 0), ys[r + 1] - 0.025, -0.035, 0, 0, 1, 'pane');
      }
    }
  };
  const solidWall = (u0: number, u1: number, door: boolean) => {
    // back of house: clad wall with a steel service door and louvre
    const mat = s.wall === 'spandrel' ? 'panel' : s.wall;
    const mid = (u0 + u1) / 2;
    F.box(ctx, mat, u0, u1, 0.28, top, -0.16, 0.05, 0, 4);
    F.box(ctx, 'skirt', u0, u1, -0.01, 0.28, -0.17, 0.09);
    const c = F.pt(mid, 0, 0.05), q = F.pt(mid + 0.1, 0, 0.05), l = Math.hypot(q[0] - c[0], q[2] - c[2]);
    const f = new Frame(ctx, c[0], PLINTH_H, c[2], (q[0] - c[0]) / l, (q[2] - c[2]) / l);
    if (door && u1 - u0 > 2.3) {
      f.box('trim', -1.02, 1.02, -0.005, 2.34, -0.02, 0.052);
      f.box('steel', -0.95, -0.006, 0.012, 2.27, 0.02, 0.07);
      f.box('steel', 0.006, 0.95, 0.012, 2.27, 0.02, 0.07);
      f.rod('trim', [-0.12, 0.95, 0.12], [-0.12, 1.25, 0.12], 0.025);
      for (const y of [0.97, 1.23]) f.rod('trim', [-0.12, y, 0.06], [-0.12, y, 0.12], 0.02);
      f.box('trim', -0.95, 0.95, 2.6, 2.6 + Math.min(1, top - 3), 0, 0.03);
      const lh = Math.min(1, top - 3), k = Math.max(3, Math.round(lh / 0.11));
      for (let i = 0; i < k; i++) f.box('steel', -0.9, 0.9, 2.62 + (i * lh) / k, 2.62 + (i * lh) / k + 0.05, 0.02, 0.075);
    } else spots.push({ f: f.sub(0, 1.55, 0), w: u1 - u0, h: 1.9, k: 1 });
  };
  for (let i = 0; i < gN; i++) {
    if (tags[i] === 2) continue;
    F.edge(G, G, i, PLINTH_H, hs);
    const len = F.len, q = gE[i];
    const a = isCorner[i] ? CS : 0, b = isCorner[(i + 1) % gN] ? CS : 0;
    if (len - a - b < 0.12) continue;
    if (tier.smooth && tags[i] === 0) { glaze(a, len - b, 1, false); continue; }
    if (tags[i] !== 0) { glaze(a, len - b, 1, false); continue; }
    // structural bay lines of the matching facade edge
    const stops: number[] = [];
    for (let k = 0; k < n; k++) {
      const bay = tier.bays[k], t = e0[k];
      if (!bay || t.tx * q.tx + t.tz * q.tz < 0.999) continue;
      const off = (base[k][0] - G[i][0]) * q.nx + (base[k][1] - G[i][1]) * q.nz;
      if (Math.abs(off - rg) > 0.2) continue;
      for (let j = 0; j <= bay.n; j++) {
        const u = bay.u0 + ((bay.u1 - bay.u0) * j) / bay.n;
        const g = (base[k][0] + t.tx * u - G[i][0]) * q.tx + (base[k][1] + t.tz * u - G[i][1]) * q.tz;
        stops.push(g);
      }
    }
    stops.sort((x, y) => x - y);
    const half = s.masonry ? pierW / 2 - 0.05 : 0;
    const cuts = [a, ...stops.filter((u) => u > a + 0.9 && u < len - b - 0.9), len - b];
    const back = q.nx * E.nx + q.nz * E.nz < -0.6;
    for (let c = 0; c + 1 < cuts.length; c++) {
      const u0 = cuts[c] + (c ? half : 0), u1 = cuts[c + 1] - (c + 2 < cuts.length ? half : 0);
      if (u1 - u0 < 0.15) continue;
      const mid = (c + 0.5) / (cuts.length - 1);
      if (back && mid > 0.3 && mid < 0.7) {
        const parts = Math.max(1, Math.round((u1 - u0) / 2.9)), pw = (u1 - u0) / parts;
        for (let k = 0; k < parts; k++) solidWall(u0 + pw * k, u0 + pw * (k + 1), k === 0);
        if (c) F.box(ctx, 'frame', u0 - 0.035, u0 + 0.035, 0.28, top, -0.15, 0.085);
        continue;
      }
      const cells = Math.max(1, Math.round((u1 - u0) / 2.15));
      glaze(u0, u1, cells, false);
      const cw = (u1 - u0) / cells;
      for (let k = s.masonry ? 0 : c ? 0 : 1; k < cells + (s.masonry ? 1 : 0); k++) {
        if ((k === 0 && c === 0) || (k === cells && c + 2 === cuts.length)) continue;
        F.box(ctx, 'frame', u0 + cw * k - 0.035, u0 + cw * k + 0.035, 0.28, top, -0.15, 0.085);
      }
      const g = F.pt((u0 + u1) / 2, 0, 0.01), h = F.pt((u0 + u1) / 2 + 0.1, 0, 0.01), l = Math.hypot(h[0] - g[0], h[2] - g[2]);
      if (cells > 1) spots.push({ f: new Frame(ctx, g[0], PLINTH_H + 1.25, g[2], (h[0] - g[0]) / l, (h[2] - g[2]) / l), w: Math.min(2, cw), h: 1.2, k: 3 });
    }
  }

  const EF = new Frame(ctx, E.x, PLINTH_H, E.z, E.tx, E.tz);
  const ent = buildEntrance(ctx, EF, m, p, s, line);
  solids.push(...ent.solids);
  // glass line as a barrier; the door bay is handled by the entrance itself
  for (let i = 0; i < gN; i++) {
    if (tags[i] === 2) continue;
    const a = G[i], q = gE[i];
    solids.push(obb(a[0] + (q.tx * q.len) / 2, a[1] + (q.tz * q.len) / 2, Math.atan2(-q.tz, q.tx), q.len / 2, 0.08, 0, 3));
  }

  // ---- soffit downlights on the colonnade and at the doors ---------------------
  const lamp = (x: number, z: number) => {
    const f = new Frame(ctx, x, soffitY, z);
    f.post('trim', 0, 0, -0.018, 0.02, 0.2);
    f.post('downlight', 0, 0, -0.024, 0.01, 0.15);
  };
  const row = offsetSame(base, -(s.masonry ? 0.45 : rg * 0.5 + 0.12));
  if (!s.masonry) {
    const le = edgesOf(row);
    for (let i = 0; i < row.length; i++) {
      const k = tier.smooth ? (i % 2 === 0 ? 1 : 0) : Math.max(1, Math.round(le[i].len / 2.8));
      for (let j = 0; j < k; j++) {
        const u = ((j + 0.5) / k) * le[i].len;
        lamp(row[i][0] + le[i].tx * u, row[i][1] + le[i].tz * u);
      }
    }
  }
  if (line.dn < -rg - 0.8 && p.entLight !== 'off') for (const t of [-0.3, 0, 0.3]) { const [x, , z] = EF.p(t * E.ew, 0, (line.dn - rg) / 2); lamp(x, z); }

  // ---- steps, cheek walls, handrails ---------------------------------------------
  ctx.floor = -1; ctx.lit = -1;
  const S = new Frame(ctx, E.x, 0, E.z, E.tx, E.tz);
  const R = E.ramp, hw = E.lw / 2;
  let ts0 = -hw, ts1 = hw;
  if (R.mode === 'front') { if (R.sgn > 0) ts1 = hw - R.w - 0.25; else ts0 = -hw + R.w + 0.25; }
  const tread = 0.36, rise = PLINTH_H / 3, ck = 0.34;
  S.box('plinth', ts0 + ck, ts1 - ck, -0.1, rise * 2, E.ld - 0.05, E.ld + tread);
  S.box('plinth', ts0 + ck, ts1 - ck, -0.1, rise, E.ld + tread, E.ld + tread * 2);
  for (let k = 0; k < 3; k++) {
    const nn = E.ld + tread * k, y = PLINTH_H - rise * k;
    S.box('nosing', ts0 + ck + 0.03, ts1 - ck - 0.03, y - 0.01, y + 0.004, nn - 0.075, nn - 0.025);
  }
  for (const [t0, t1] of [[ts0, ts0 + ck], [ts1 - ck, ts1]]) {
    S.box('plinth', t0, t1, -0.1, PLINTH_H + 0.1, E.ld - 0.02, E.ld + tread * 2 + 0.16);
    S.box('plinth', t0 - 0.025, t1 + 0.025, PLINTH_H + 0.1, PLINTH_H + 0.17, E.ld - 0.045, E.ld + tread * 2 + 0.185);
    const t = (t0 + t1) / 2, y = PLINTH_H + 0.17, n0 = E.ld + 0.1, n1 = E.ld + tread * 2 + 0.04;
    for (const nn of [n0, n1]) { S.post('steel', t, nn, y, y + 0.012, 0.12); S.rod('steel', [t, y, nn], [t, y + 0.78, nn], 0.042); }
    S.rod('steel', [t, y + 0.78, n0 - 0.16], [t, y + 0.78, n1 + 0.16], 0.044);
    S.rod('steel', [t, y + 0.42, n0], [t, y + 0.42, n1], 0.026);
  }
  const bar = (f: Frame, t0: number, t1: number, n0: number, n1: number) => { const [x, z] = f.xz((t0 + t1) / 2, (n0 + n1) / 2); solids.push(obb(x, z, Math.atan2(f.nx, f.nz), Math.abs(t1 - t0) / 2, Math.abs(n1 - n0) / 2, 0, 1)); };
  for (const [t0, t1] of [[ts0, ts0 + ck], [ts1 - ck, ts1]]) bar(S, t0, t1, E.ld - 0.02, E.ld + tread * 2 + 0.16);
  if (ts1 - ts0 > 6.4) {
    const c = (ts0 + ts1) / 2, a = E.ld - 0.3, b = E.ld + tread * 2 + 0.28;
    S.post('steel', c, a, PLINTH_H, PLINTH_H + 0.012, 0.12); S.post('steel', c, b, 0, 0.012, 0.12);
    S.rod('steel', [c, PLINTH_H, a], [c, PLINTH_H + 0.92, a], 0.042);
    S.rod('steel', [c, 0, b], [c, 0.92, b], 0.042);
    S.rod('steel', [c, PLINTH_H + 0.92, a], [c, 0.92, b], 0.044);
    S.rod('steel', [c, PLINTH_H + 0.92, a - 0.28], [c, PLINTH_H + 0.92, a], 0.044);
    S.rod('steel', [c, 0.92, b], [c, 0.92, b + 0.28], 0.044);
    S.rod('steel', [c, PLINTH_H + 0.5, a], [c, 0.5, b], 0.026);
  }

  // ---- wheelchair ramp 1:12 with kerbs and double handrails -------------------------
  const rf = R.mode === 'side'
    ? S.sub(R.sgn * hw, 0, E.ld - 0.05 - R.w / 2, R.sgn > 0 ? 0 : Math.PI)
    : S.sub(R.sgn * (hw - R.w / 2 - 0.02), 0, E.ld, Math.PI / 2);
  const w = R.w / 2, yAt = (t: number) => PLINTH_H * (1 - t / R.len);
  rf.quad('ramp', [-0.04, PLINTH_H - 0.002, w - 0.1], [R.len, 0.002, w - 0.1], [R.len, 0.002, -w + 0.1], [-0.04, PLINTH_H - 0.002, -w + 0.1]);
  for (const sd of [1, -1]) {
    const o = sd * w, i = sd * (w - 0.13);
    const up = 0.09;
    const A = (t: number, nn: number, y: number): [number, number, number] => [t, y, nn];
    const P0 = 0, P1 = R.len;
    if (sd > 0) {
      rf.quad('ramp', A(P0, o, -0.1), A(P1, o, -0.1), A(P1, o, yAt(P1) + up), A(P0, o, yAt(P0) + up), 4);
      rf.quad('ramp', A(P0, o, yAt(P0) + up), A(P1, o, yAt(P1) + up), A(P1, i, yAt(P1) + up), A(P0, i, yAt(P0) + up));
      rf.quad('ramp', A(P1, i, -0.05), A(P0, i, PLINTH_H - 0.1), A(P0, i, yAt(P0) + up), A(P1, i, yAt(P1) + up));
      rf.quad('ramp', A(P1, o, -0.1), A(P1, i, -0.1), A(P1, i, yAt(P1) + up), A(P1, o, yAt(P1) + up));
      rf.quad('ramp', A(P0, i, PLINTH_H - 0.1), A(P0, o, PLINTH_H - 0.1), A(P0, o, yAt(P0) + up), A(P0, i, yAt(P0) + up));
    } else {
      rf.quad('ramp', A(P1, o, -0.1), A(P0, o, -0.1), A(P0, o, yAt(P0) + up), A(P1, o, yAt(P1) + up), 4);
      rf.quad('ramp', A(P0, i, yAt(P0) + up), A(P1, i, yAt(P1) + up), A(P1, o, yAt(P1) + up), A(P0, o, yAt(P0) + up));
      rf.quad('ramp', A(P0, i, PLINTH_H - 0.1), A(P1, i, -0.05), A(P1, i, yAt(P1) + up), A(P0, i, yAt(P0) + up));
      rf.quad('ramp', A(P1, i, -0.1), A(P1, o, -0.1), A(P1, o, yAt(P1) + up), A(P1, i, yAt(P1) + up));
      rf.quad('ramp', A(P0, o, PLINTH_H - 0.1), A(P0, i, PLINTH_H - 0.1), A(P0, i, yAt(P0) + up), A(P0, o, yAt(P0) + up));
    }
    const c = sd * (w - 0.065);
    for (let k = 0; k <= 4; k++) {
      const t = 0.12 + (k * (R.len - 0.24)) / 4, y = yAt(t) + up;
      rf.post('steel', t, c, y - 0.01, y + 0.012, 0.11);
      rf.rod('steel', [t, y, c], [t, y + 0.84, c], 0.04);
    }
    for (const [h, d] of [[0.93, 0.044], [0.62, 0.034]]) {
      rf.rod('steel', [0.12, yAt(0.12) + h, c], [R.len - 0.12, yAt(R.len - 0.12) + h, c], d);
      rf.rod('steel', [R.len - 0.12, yAt(R.len - 0.12) + h, c], [R.len + 0.22, yAt(R.len - 0.12) + h, c], d);
      rf.rod('steel', [-0.2, yAt(0.12) + h, c], [0.12, yAt(0.12) + h, c], d);
    }
    for (const t of [R.len + 0.22, -0.2]) {
      const y = yAt(t > 0 ? R.len - 0.12 : 0.12);
      rf.rod('steel', [t, y + 0.62, c], [t, y + 0.93, c], 0.034);
    }
  }
  for (const sd of [1, -1]) bar(rf, 0, R.len, sd * w - 0.08, sd * w + 0.08);
  if (R.mode === 'side') spots.push({ f: rf.sub(R.len * 0.3, 0.16, w + 0.002, 0), w: 1.5, h: 0.3, k: 2 });

  // ---- walking surface outside: plinth, steps, ramp, slab -------------------------------
  const height = (x: number, z: number) => {
    if (sdf(plinth, x, z) > 0) return PLINTH_H;
    const dx = x - E.x, dz = z - E.z, t = dx * E.tx + dz * E.tz, n = dx * E.nx + dz * E.nz;
    if (t > ts0 && t < ts1 && n >= E.ld - 0.1 && n < E.ld + tread * 2.6) return clamp(PLINTH_H * (1 - (n - E.ld) / (tread * 2.5)), 0, PLINTH_H);
    const qx = x - rf.x, qz = z - rf.z, rt = qx * rf.tx + qz * rf.tz, rn = qx * rf.nx + qz * rf.nz;
    if (rt > -0.1 && rt < R.len && Math.abs(rn) < w) return clamp(PLINTH_H * (1 - rt / R.len), 0, PLINTH_H);
    return sdf(apron, x, z) > 0 ? 0 : APRON_Y;
  };
  return { spots, doors: ent.doors, solids, plinth, apron, height };
}

/** Spray tags as thin decals on low solid surfaces; the shader reveals them with the intensity slider. */
export function buildGraffiti(ctx: Ctx, spots: Spot[]) {
  ctx.floor = 0; ctx.lit = 0;
  const r = ctx.rng;
  const order = spots.map((s) => ({ s, k: r.next() + (s.k === 3 ? 0.35 : s.k === 2 ? 0 : 0.12) })).sort((a, b) => a.k - b.k);
  const n = Math.min(order.length, 46);
  for (let i = 0; i < n; i++) {
    const { f, w, h } = order[i].s;
    const tall = h > 0.9;
    const W = Math.min(w * 0.94, tall ? r.range(1.1, 2.4) : r.range(0.9, 1.6)), Hh = Math.min(h, W * r.range(0.42, 0.62));
    const ox = r.range(-0.5, 0.5) * Math.max(0, w - W), oy = tall ? r.range(-0.35, 0.25) : 0;
    const [x, y, z] = f.p(ox, oy, 0.009);
    const a = r.range(-0.07, 0.07), c = Math.cos(a), s = Math.sin(a);
    ctx.b('graffiti', 'pane').push(
      0, x, y, z, f.tx * W * c, W * s, f.tz * W * c, -f.tx * Hh * s, Hh * c, -f.tz * Hh * s, f.nx * 0.004, 0, f.nz * 0.004,
      Math.floor(r.next() * 8), (i + 0.5) / n, 0, 0,
    );
  }
}
