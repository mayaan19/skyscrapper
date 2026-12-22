import type { Params } from '../state/params';
import { clamp } from '../core/rng';
import { edgesOf, offsetClean, offsetSame, sdf, spliceRect, turnAt } from '../core/poly';
import { PLINTH_H, PLINTH_OUT, type Massing } from '../core/massing';
import { Frame, type Ctx } from './sink';
import type { FacadeSpec } from './spec';
import { cornerSection, EdgeFrame } from './facade';
import { buildCore } from './structure';
import { buildCanopy, buildDoors } from './entrance';

export interface Spot { f: Frame; w: number; h: number; k: number }

export interface GroundInfo {
  soffitY: number;
  /** blocked areas in world space for prop placement */
  blocked: (x: number, z: number, r: number) => boolean;
  spots: Spot[];
  downlights: number;
}

/** Depth of the band between lobby soffit and first floor. */
export const fasciaDepth = (p: Params, s: FacadeSpec) => (s.masonry ? 1.15 : Math.max(0.95, p.spandrel * 0.7));

/** Base plate, road, curb, sidewalk, drain channel and plaza. Every top surface owns its own strip, nothing overlaps. */
export function buildSite(ctx: Ctx, m: Massing, p: Params) {
  ctx.floor = -1; ctx.lit = -1;
  const { half: H, curbZ, swZ0, swZ1, roadW } = m.site;
  const w = new Frame(ctx, 0, 0, 0);
  const E = m.entrance;
  const B = 0.35;
  w.box('plate', -H, H, -1.5, -0.3, -H, H);
  // granite border, plaza and sidewalk slabs
  for (const s of [-1, 1]) {
    for (let z = -H; z < swZ1 - 0.01; z += 1.2) w.box('curb', s > 0 ? H - B : -H, s > 0 ? H : -H + B, -0.3, 0, z, Math.min(z + 1.2, swZ1));
  }
  for (let x = -H + B; x < H - B - 0.01; x += 1.2) w.box('curb', x, Math.min(x + 1.2, H - B), -0.3, 0, -H, -H + B);
  const gap = 0.3;
  w.box('plaza', -H + B, H - B, -0.28, 0, -H + B, swZ0 - gap);
  w.box('sidewalk', -H + B, H - B, -0.28, 0, swZ0, swZ1);
  // curb stones and gutter
  for (let x = -H; x < H - 0.01; x += 1) w.box('curb', x, Math.min(x + 1, H), -0.32, 0.004, swZ1, curbZ);
  const gut = 0.42;
  w.box('gutter', -H, H, -0.3, -0.152, curbZ, curbZ + gut);
  w.box('asphalt', -H, H, -0.3, -0.15, curbZ + gut, H);

  if (p.drains) {
    // open slot drain: dark channel, steel angles and real bars
    w.box('channel', -H + B, H - B, -0.29, -0.2, swZ0 - gap, swZ0);
    w.box('steel', -H + B, H - B, -0.07, 0.002, swZ0 - gap, swZ0 - gap + 0.022);
    w.box('steel', -H + B, H - B, -0.07, 0.002, swZ0 - 0.022, swZ0);
    w.box('steel', -H + B, H - B, -0.045, -0.012, swZ0 - gap / 2 - 0.006, swZ0 - gap / 2 + 0.006);
    const L = 2 * (H - B), n = Math.round(L / 0.058);
    for (let i = 0; i < n; i++) {
      const x = -H + B + ((i + 0.5) * L) / n;
      w.box('steel', x - 0.013, x + 0.013, -0.04, -0.003, swZ0 - gap + 0.022, swZ0 - 0.022);
    }
    // gully grates in the gutter
    for (let x = -H + 13; x < H - 6; x += 24) {
      const y = -0.152, z0 = curbZ + 0.03, z1 = curbZ + gut - 0.03;
      w.box('channel', x, x + 0.62, y - 0.02, y + 0.003, z0, z1);
      w.box('steel', x - 0.03, x, y - 0.02, y + 0.012, z0, z1);
      w.box('steel', x + 0.62, x + 0.65, y - 0.02, y + 0.012, z0, z1);
      w.box('steel', x - 0.03, x + 0.65, y - 0.02, y + 0.012, z0 - 0.02, z0);
      w.box('steel', x - 0.03, x + 0.65, y - 0.02, y + 0.012, z1, z1 + 0.02);
      for (let i = 0; i < 11; i++) w.box('steel', x + 0.02 + i * 0.055, x + 0.045 + i * 0.055, y - 0.015, y + 0.01, z0, z1);
    }
    // square plaza gullies
    for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
      const x = sx * (H - 9), z = sz > 0 ? swZ0 - 7.5 : -H + 9;
      if (sdf(m.base, x, z) > -3) continue;
      w.box('channel', x - 0.2, x + 0.2, -0.01, 0.003, z - 0.2, z + 0.2);
      for (const s of [-1, 1]) {
        w.box('steel', x - 0.24, x + 0.24, -0.02, 0.01, z + s * 0.22 - 0.02, z + s * 0.22 + 0.02);
        w.box('steel', x + s * 0.22 - 0.02, x + s * 0.22 + 0.02, -0.02, 0.01, z - 0.2, z + 0.2);
      }
      for (let i = 0; i < 7; i++) w.box('steel', x - 0.18 + i * 0.055, x - 0.155 + i * 0.055, -0.01, 0.008, z - 0.2, z + 0.2);
    }
  } else {
    for (let x = -H + B; x < H - B - 0.01; x += 1.2) w.box('curb', x, Math.min(x + 1.2, H - B), -0.28, 0, swZ0 - gap, swZ0);
  }

  // road markings, crossing in line with the entrance
  const y = -0.15, front = E.nz > 0.7;
  const cx = front ? clamp(E.x, -H + 6, H - 6) : H * 0.55;
  const zm = curbZ + gut + (roadW - gut) * 0.52;
  for (let x = -H + 1; x < H - 3; x += 6) if (Math.abs(x + 1.4 - cx) > 4.6) w.box('paint', x, x + 2.8, y, y + 0.005, zm - 0.06, zm + 0.06);
  w.box('paint', -H, cx - 3.1, y, y + 0.005, H - 0.55, H - 0.43);
  w.box('paint', cx + 3.1, H, y, y + 0.005, H - 0.55, H - 0.43);
  for (let i = -3; i <= 2; i++) w.box('paint', cx + i + 0.25, cx + i + 0.75, y, y + 0.005, curbZ + gut + 0.5, H - 0.7);
  // blister paving at the crossing
  w.box('tactile', cx - 2.8, cx + 2.8, -0.01, 0.006, swZ1 - 0.95, swZ1 - 0.1);
  for (let i = 0; i < 74; i++) for (let j = 0; j < 11; j++) w.post('tactile', cx - 2.76 + i * 0.0757, swZ1 - 0.9 + j * 0.075, -0.004, 0.014, 0.036, 'dome');
  // manhole covers
  for (const [x, z] of [[-H * 0.42, curbZ + 2.4], [H * 0.31, H - 2.2]]) {
    w.post('steel', x, z, y - 0.02, y + 0.004, 0.78, 'cyl');
    w.post('plantDark', x, z, y - 0.02, y + 0.008, 0.66, 'cyl');
    for (let i = -3; i <= 3; i++) {
      const hw = Math.sqrt(Math.max(0, 0.3 * 0.3 - (i * 0.085) ** 2));
      w.box('steel', x - hw, x + hw, y, y + 0.012, z + i * 0.085 - 0.014, z + i * 0.085 + 0.014);
    }
  }
}

/** Plinth, steps, ramp, lobby envelope and entrance. */
export function buildGround(ctx: Ctx, m: Massing, p: Params, s: FacadeSpec): GroundInfo {
  const E = m.entrance, L0 = m.levels[0], base = m.base, tier = m.tiers[0];
  const spots: Spot[] = [];
  const soffitY = L0.y1 - fasciaDepth(p, s) + 0.03;
  const hs = soffitY - PLINTH_H;
  ctx.floor = 0; ctx.lit = 0;

  // ---- plinth with landing ------------------------------------------------
  const ring0 = offsetSame(base, PLINTH_OUT);
  const bump = spliceRect(ring0, E, E.lw / 2, E.ld);
  const plinth = bump ? bump.pts : ring0;
  const PR = (w: number) => offsetSame(plinth, w);
  ctx.sweep('plinth', PR, [[-0.035, -0.12], [-0.035, PLINTH_H - 0.075], [0, PLINTH_H - 0.075], [0, PLINTH_H]]);

  // ---- lobby glass line, recessed again at the doors ----------------------
  const rg = s.lobbyRecess, dr = s.masonry ? 1.45 : 1.7;
  const g0 = offsetClean(base, -rg);
  const notch = spliceRect(g0, E, E.ew / 2, -(rg + dr));
  const G = notch ? notch.pts : g0;
  const tags = notch ? notch.tags : g0.map(() => 0);
  ctx.poly('plinth', plinth, [G], PLINTH_H, true);
  ctx.poly('lobbyFloor', G, [], PLINTH_H, true);
  ctx.poly('soffit', offsetSame(base, s.wIn + 0.05), [], soffitY, false);

  buildCore(ctx, L0.core, PLINTH_H, soffitY + 0.02, 'coreLobby');

  // ---- columns or masonry piers, always standing on the plinth -------------
  const F = new EdgeFrame();
  const n = base.length;
  const dia = 2 * m.r0 + 0.16;
  const e0 = edgesOf(base);
  const pierW = clamp(2 * m.r0 + 0.5, 1.1, 1.9), pierIn = -(m.colInset + m.r0 + 0.12);
  const column = (x: number, z: number) => {
    const f = new Frame(ctx, x, PLINTH_H, z);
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
      const l = Math.hypot(q[0] - mid[0], q[2] - mid[2]);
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
  if (notch) buildDoors(ctx, EF.sub(0, 0, -(rg + dr)), E.ew, hs, p, dr);
  buildCanopy(ctx, EF, m, s, hs, rg);

  // ---- soffit downlights on the colonnade and at the doors ---------------------
  let downlights = 0;
  const lamp = (x: number, z: number) => {
    const f = new Frame(ctx, x, soffitY, z);
    f.post('trim', 0, 0, -0.018, 0.02, 0.2);
    f.post('downlight', 0, 0, -0.024, 0.01, 0.15);
    downlights++;
  };
  const line = offsetSame(base, -(s.masonry ? 0.45 : rg * 0.5 + 0.12));
  if (!s.masonry) {
    const le = edgesOf(line);
    for (let i = 0; i < line.length; i++) {
      const k = tier.smooth ? (i % 2 === 0 ? 1 : 0) : Math.max(1, Math.round(le[i].len / 2.8));
      for (let j = 0; j < k; j++) {
        const u = ((j + 0.5) / k) * le[i].len;
        lamp(line[i][0] + le[i].tx * u, line[i][1] + le[i].tz * u);
      }
    }
  }
  for (const t of [-0.3, 0, 0.3]) { const [x, , z] = EF.p(t * E.ew, 0, -(rg + dr * 0.45)); lamp(x, z); }
  // lobby ceiling lights
  for (let x = -60; x <= 60; x += 2.6) for (let z = -60; z <= 60; z += 2.6) {
    const px = m.pivot[0] + x, pz = m.pivot[1] + z;
    if (sdf(G, px, pz) < 1.1 || (Math.abs(px - L0.core.x) < L0.core.hx + 0.6 && Math.abs(pz - L0.core.z) < L0.core.hz + 0.6)) continue;
    lamp(px, pz);
  }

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
  rf.box('tactile', R.len + 0.35, R.len + 0.95, -0.01, 0.006, -w + 0.1, w - 0.1);
  if (R.mode === 'side') spots.push({ f: rf.sub(R.len * 0.3, 0.16, w + 0.002, 0), w: 1.5, h: 0.3, k: 2 });

  // ---- blocked zones for props --------------------------------------------------------
  const blocked = (x: number, z: number, r: number) => {
    if (sdf(plinth, x, z) > -(r + 0.9)) return true;
    const dx = x - E.x, dz = z - E.z;
    const t = dx * E.tx + dz * E.tz, nn = dx * E.nx + dz * E.nz;
    if (nn > 0 && nn < E.ld + 3.2 && Math.abs(t) < hw + r + 0.4) return true;
    if (nn > 0 && Math.abs(t) < Math.min(hw, 3.6) + r) return true;
    const q = rf, qx = x - q.x, qz = z - q.z;
    const rt = qx * q.tx + qz * q.tz, rn = qx * q.nx + qz * q.nz;
    if (rt > -r - 0.3 && rt < R.len + 2.6 + r && Math.abs(rn) < w + r + 0.5) return true;
    return false;
  };
  return { soffitY, blocked, spots, downlights };
}
