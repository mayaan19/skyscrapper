import type { Params } from '../state/params';
import { clamp, lerp } from '../core/rng';
import { edgeOf, edgesOf, offsetSame, perimeter, turnAt, type Pt } from '../core/poly';
import { SLAB_T, type Level, type Massing } from '../core/massing';
import type { Ctx, GeoKind, V3 } from './sink';
import { storey, type FacadeSpec } from './spec';

/** One facade edge on one storey: bilinear between the outline below and the outline above. */
export class EdgeFrame {
  ax = 0; az = 0; bx = 0; bz = 0; cx = 0; cz = 0; dx = 0; dz = 0;
  y0 = 0; h = 1; len = 1;

  set(a: Pt, b: Pt, c: Pt, d: Pt, y0: number, h: number): this {
    this.ax = a[0]; this.az = a[1]; this.bx = b[0]; this.bz = b[1];
    this.cx = c[0]; this.cz = c[1]; this.dx = d[0]; this.dz = d[1];
    this.y0 = y0; this.h = h;
    this.len = Math.hypot((this.bx + this.dx - this.ax - this.cx) / 2, (this.bz + this.dz - this.az - this.cz) / 2) || 1e-6;
    return this;
  }
  edge(bot: Pt[], top: Pt[], e: number, y0: number, h: number): this {
    const j = (e + 1) % bot.length;
    return this.set(bot[e], bot[j], top[e], top[j], y0, h);
  }
  /** Frame straddling a vertex of a curved wall; u = 0.5 is the vertex itself. */
  vertex(bot: Pt[], top: Pt[], i: number, y0: number, h: number): this {
    const n = bot.length;
    const span = (r: Pt[]): [Pt, Pt] => {
      const a = edgeOf(r[(i + n - 1) % n], r[i]), b = edgeOf(r[i], r[(i + 1) % n]);
      const tx = a.tx + b.tx, tz = a.tz + b.tz, L = Math.hypot(tx, tz) || 1;
      const v = r[i];
      return [[v[0] - tx / L / 2, v[1] - tz / L / 2], [v[0] + tx / L / 2, v[1] + tz / L / 2]];
    };
    const [a, b] = span(bot), [c, d] = span(top);
    return this.set(a, b, c, d, y0, h);
  }
  pt(u: number, y: number, w: number): V3 {
    const v = y / this.h, k = u / this.len;
    const px = lerp(this.ax, this.cx, v), pz = lerp(this.az, this.cz, v);
    const qx = lerp(this.bx, this.dx, v), qz = lerp(this.bz, this.dz, v);
    const e = edgeOf([px, pz], [qx, qz]);
    return [px + (qx - px) * k + e.nx * w, this.y0 + y, pz + (qz - pz) * k + e.nz * w];
  }
  /** Affine box following the wall: u along the edge, y above the floor, w outwards. */
  box(ctx: Ctx, mat: string, u0: number, u1: number, y0: number, y1: number, w0: number, w1: number, corner = 0, flag = 0, geo: GeoKind = 'box') {
    if (u1 - u0 < 1e-4 || y1 - y0 < 1e-4) return;
    const k = (u0 + u1) / 2 / this.len, v = (y0 + y1) / 2 / this.h;
    const px = this.ax + (this.cx - this.ax) * v, pz = this.az + (this.cz - this.az) * v;
    const rx = this.bx + (this.dx - this.bx) * v - px, rz = this.bz + (this.dz - this.bz) * v - pz;
    const L = Math.hypot(rx, rz) || 1e-6, tx = rx / L, tz = rz / L;
    const width = ((u1 - u0) * L) / this.len;
    const f = (y1 - y0) / this.h;
    const yx = ((this.cx - this.ax) * (1 - k) + (this.dx - this.bx) * k) * f;
    const yz = ((this.cz - this.az) * (1 - k) + (this.dz - this.bz) * k) * f;
    const yy = y1 - y0;
    let nx = -tz * yy, ny = tz * yx - tx * yz, nz = tx * yy;
    const q = Math.hypot(nx, ny, nz); nx /= q; ny /= q; nz /= q;
    const wc = (w0 + w1) / 2, d = w1 - w0;
    ctx.b(mat, geo).push(
      ctx.floor, px + rx * k + nx * wc, this.y0 + (y0 + y1) / 2 + ny * wc, pz + rz * k + nz * wc,
      tx * width, 0, tz * width, yx, yy, yz, nx * d, ny * d, nz * d, ctx.lit, ctx.rng.next(), corner, flag,
    );
  }
}

/** L-shaped plan of a mitred corner piece covering `s` metres of both walls. */
export function cornerSection(a: Pt, v: Pt, b: Pt, s: number, wIn: number, wOut: number): Pt[] {
  const p = edgeOf(a, v), q = edgeOf(v, b);
  const k = Math.max(0.2, 1 + p.nx * q.nx + p.nz * q.nz);
  const mx = (p.nx + q.nx) / k, mz = (p.nz + q.nz) / k;
  return [
    [v[0] - p.tx * s + p.nx * wOut, v[1] - p.tz * s + p.nz * wOut],
    [v[0] + mx * wOut, v[1] + mz * wOut],
    [v[0] + q.tx * s + q.nx * wOut, v[1] + q.tz * s + q.nz * wOut],
    [v[0] + q.tx * s + q.nx * wIn, v[1] + q.tz * s + q.nz * wIn],
    [v[0] + mx * wIn, v[1] + mz * wIn],
    [v[0] - p.tx * s + p.nx * wIn, v[1] - p.tz * s + p.nz * wIn],
  ];
}

const mixRing = (a: Pt[], b: Pt[], t: number): Pt[] =>
  t === 0 ? a : t === 1 ? b : a.map((p, i) => [lerp(p[0], b[i][0], t), lerp(p[1], b[i][1], t)] as Pt);

interface Storey {
  bot: Pt[];
  top: Pt[];
  y0: number;
  h: number;
  /** how far the upstand panel reaches below the floor line */
  down: number;
  parapet: boolean;
  /** draw the downstand of the top floor of a tier */
  closeTop: boolean;
  smooth: boolean;
  /** edge lengths that decide bay counts, constant over a morphing tier */
  refLen: number[];
  floor: number;
  arc0: number[];
}

const F = new EdgeFrame();

/** Half-width of the corner piece at every vertex, large enough for a clean mitre. */
export function cornerSizes(ring: Pt[], s: FacadeSpec, lens: number[]): number[] {
  const n = ring.length;
  return ring.map((_, i) => {
    const turn = turnAt(ring, i), k = Math.tan(Math.abs(turn) / 2);
    const need = turn < 0 ? Math.abs(s.wIn) * k + 0.03 : s.maxOut * k + 0.14;
    const want = turn < 0 ? s.cornerS * (Math.abs(turn) > 1.2 ? 1 : 0.42) : s.cornerS * 0.4;
    return Math.min(Math.max(need, want), Math.min(lens[i], lens[(i + n - 1) % n]) * 0.4);
  });
}

export function bayCount(usable: number, spacing: number, group: number): number {
  const n = Math.max(1, Math.round(usable / spacing));
  if (group > 1 && usable > group * spacing * 0.8) return Math.max(group, Math.round(n / group) * group);
  return n;
}

const waveDepth = (fin: number, a: number, y: number, seed: number) => {
  const w = 0.5 + 0.5 * Math.sin(a * 0.13 + y * 0.045 + seed) * Math.cos(a * 0.045 - y * 0.028 + seed * 1.7);
  return fin * (0.14 + 0.86 * Math.pow(w, 1.25));
};

function buildStorey(ctx: Ctx, p: Params, s: FacadeSpec, st: Storey) {
  const n = st.bot.length;
  ctx.floor = st.floor;
  const { sill, head } = storey(s, p, st.h);
  const yLo = -st.down, yHi = st.h;
  const oy0 = sill, oy1 = st.h - head;
  const R = s.recess, flushGlass = R < 0.01;
  const hasBand = s.band && (st.parapet ? s.band.every === 1 : (st.floor - 1) % s.band.every === 0);
  const seed = (p.seed % 97) * 0.31;
  const lens = st.bot.map((a, i) => {
    const j = (i + 1) % n;
    return Math.hypot(st.bot[j][0] + st.top[j][0] - a[0] - st.top[i][0], st.bot[j][1] + st.top[j][1] - a[1] - st.top[i][1]) / 2;
  });
  const cs = st.smooth ? null : cornerSizes(st.bot, s, lens);

  // vertical member on a bay boundary at position u of the current frame F
  const upright = (u: number, jw: number, end: -1 | 0 | 1, major: boolean, corner: number, arc: number) => {
    if (s.solid > 0) {
      const u0 = end === -1 ? u : u - jw, u1 = end === 1 ? u : u + jw;
      if (s.pierProud) {
        F.box(ctx, s.pierMat, u0, u1, yLo, yHi + (st.parapet ? s.parapetExt : 0), s.wIn + 0.012, major ? s.majorOut : s.pierOut, corner, 0);
        if (st.parapet && s.parapetExt > 0) {
          F.box(ctx, s.pierMat, u0 - 0.05, u1 + 0.05, yHi + s.parapetExt, yHi + s.parapetExt + 0.16, s.wIn - 0.03, (major ? s.majorOut : s.pierOut) + 0.05, corner, 2);
        }
      } else if (!st.parapet) {
        F.box(ctx, s.pierMat, u0, u1, oy0, oy1, s.wIn, 0, corner, 0);
      }
      if (!s.pierProud && major) F.box(ctx, s.pierMat, u - jw * 0.72, u + jw * 0.72, yLo, yHi, -0.06, s.majorOut, corner, 0);
      return;
    }
    const hw = s.mullW / 2;
    if (flushGlass) F.box(ctx, 'frame', u - hw, u + hw, yLo, yHi, -0.15, s.mullOut, corner, 0);
    else if (!st.parapet) F.box(ctx, 'frame', u - hw, u + hw, oy0 - 0.03, oy1 + 0.03, -R - 0.13, -R + 0.07, corner, 0);
    if (s.waveFins) {
      const fw = 0.045;
      const d0 = waveDepth(p.finDepth, arc, st.y0 + yLo, seed), d1 = waveDepth(p.finDepth, arc, st.y0 + yHi, seed);
      const ring = (y: number, d: number): Pt[] => {
        const w0 = s.mullOut - 0.02;
        const a = F.pt(u - fw, y, w0), b = F.pt(u - fw * 0.7, y, d), c = F.pt(u + fw * 0.7, y, d), e = F.pt(u + fw, y, w0);
        return [[a[0], a[2]], [b[0], b[2]], [c[0], c[2]], [e[0], e[2]]];
      };
      ctx.prism('fin', ring(yLo, d0), st.y0 + yLo, ring(yHi, d1), st.y0 + yHi, st.parapet ? 'top' : 'none', 0, 0, (i) => i === 3);
    }
    if (s.brise && !st.parapet) {
      F.box(ctx, 'frame', u - 0.025, u + 0.025, oy1 + 0.02, oy1 + 0.12, 0, p.finDepth + 0.05, corner, 0);
    }
  };

  /** Frame, sashes and panes for one opening. */
  const windowUnit = (x0: number, x1: number, corner: number) => {
    const fw = 0.055, jamb = s.solid > 0;
    F.box(ctx, 'frame', x0, x1, oy0 - 0.035, oy0 + fw, -R - 0.115, -R + 0.05, corner, 0);
    F.box(ctx, 'frame', x0, x1, oy1 - fw, oy1 + 0.035, -R - 0.115, -R + 0.05, corner, 0);
    if (jamb) {
      F.box(ctx, 'frame', x0, x0 + fw, oy0 + fw, oy1 - fw, -R - 0.11, -R + 0.046, corner, 0);
      F.box(ctx, 'frame', x1 - fw, x1, oy0 + fw, oy1 - fw, -R - 0.11, -R + 0.046, corner, 0);
    }
    const g0 = jamb ? x0 + fw : x0 + s.mullW / 2, g1 = jamb ? x1 - fw : x1 - s.mullW / 2;
    const lights = Math.max(1, Math.round((g1 - g0) / s.lightW));
    const lw = (g1 - g0) / lights;
    for (let k = 1; k < lights; k++) {
      const x = g0 + lw * k;
      F.box(ctx, 'frame', x - 0.027, x + 0.027, oy0 + fw, oy1 - fw, -R - 0.1, -R + 0.036, corner, 0);
      if (s.ibeam && k === Math.round(lights / 2)) {
        F.box(ctx, 'frame', x - 0.012, x + 0.012, oy0, oy1, -R + 0.03, -R + 0.15, corner, 0);
        F.box(ctx, 'frame', x - 0.065, x + 0.065, oy0 - 0.02, oy1 + 0.02, -R + 0.15, -R + 0.172, corner, 0);
      }
    }
    const ys = [oy0 + fw, ...s.rows.map((r) => lerp(oy0, oy1, r)), oy1 - fw];
    for (let r = 1; r < ys.length - 1; r++) F.box(ctx, 'frame', g0, g1, ys[r] - 0.026, ys[r] + 0.026, -R - 0.09, -R + 0.028, corner, 0);
    for (let k = 0; k < lights; k++) {
      for (let r = 0; r + 1 < ys.length; r++) {
        const y0 = ys[r] + (r ? 0.02 : -0.012), y1 = ys[r + 1] - (r + 2 < ys.length ? 0.02 : -0.012);
        F.box(ctx, 'glass', g0 + lw * k + (k ? 0.02 : -0.01), g0 + lw * (k + 1) - (k + 1 < lights ? 0.02 : -0.01), y0, y1, -R - 0.03, -R, corner, 0, 'pane');
      }
    }
    F.box(ctx, 'blind', x0 + 0.05, x1 - 0.05, oy0 + 0.03, oy1 - 0.03, -R - 0.165, -R - 0.155, corner, 0);
    // projecting outer sill and inner window board
    if (R > 0.1) F.box(ctx, s.sillMat, x0 - (s.pierProud ? 0 : 0.05), x1 + (s.pierProud ? 0 : 0.05), oy0 - 0.07, oy0 + 0.014, -R + 0.03, s.spOut + 0.065, corner, 2);
    if (sill > 0.35) F.box(ctx, 'trim', x0, x1, oy0 - 0.03, oy0 + 0.016, s.wIn - 0.2, -R - 0.1, corner, 0);
    if (s.surround && x0 > 0.2) {
      const b = 0.16;
      F.box(ctx, s.pierMat, x0 - b, x0 - 0.012, oy0 - 0.1, oy1 + b, -0.05, 0.05, corner, 0);
      F.box(ctx, s.pierMat, x1 + 0.012, x1 + b, oy0 - 0.1, oy1 + b, -0.05, 0.05, corner, 0);
      F.box(ctx, s.pierMat, x0 - 0.012, x1 + 0.012, oy1 + 0.012, oy1 + b, -0.05, 0.05, corner, 0);
      F.box(ctx, s.pierMat, (x0 + x1) / 2 - 0.13, (x0 + x1) / 2 + 0.13, oy1 + 0.012, oy1 + b + 0.07, 0, 0.095, corner, 0);
    }
  };

  const bay = (u0: number, u1: number, corner: number) => {
    const cw = u1 - u0, jw = (s.solid * cw) / 2;
    if (st.parapet) {
      F.box(ctx, s.spandrel === 'deco' ? s.wall : s.spandrel, u0, u1, yLo, yHi, s.wIn, s.spOut, corner, 3);
    } else {
      F.box(ctx, s.spandrel, u0, u1, yLo, sill, s.wIn, s.spOut, corner, 1);
      if (st.closeTop) F.box(ctx, s.spandrel, u0, u1, oy1, yHi, s.wIn, s.spOut, corner, 3);
      if (s.relief) {
        const x0 = u0 + jw, x1 = u1 - jw, m = (x0 + x1) / 2, q = Math.min(0.24, (x1 - x0) * 0.2);
        const top = sill - 0.16;
        for (const [o, d, hh] of [[0, 0.075, 0], [-q, 0.05, 0.12], [q, 0.05, 0.12], [-2 * q, 0.03, 0.26], [2 * q, 0.03, 0.26]]) {
          F.box(ctx, 'deco', m + o - q * 0.32, m + o + q * 0.32, yLo + 0.1 + hh * 0.5, top - hh, s.spOut - 0.02, s.spOut + d, corner, 0);
        }
      }
      windowUnit(u0 + jw, u1 - jw, corner);
      if (s.brise) {
        const y = oy1 + 0.045, k = Math.max(2, Math.round((p.finDepth - 0.1) / 0.16));
        for (let i = 0; i < k; i++) {
          const w = 0.14 + ((p.finDepth - 0.14) * i) / k;
          F.box(ctx, 'frame', u0 + 0.02, u1 - 0.02, y, y + 0.024, w, w + 0.1, corner, 0);
        }
        F.box(ctx, 'frame', u0, u1, y - 0.03, y + 0.055, p.finDepth + 0.03, p.finDepth + 0.075, corner, 0);
      }
    }
    if (hasBand) {
      const b = s.band!;
      const c = st.parapet ? yHi - b.h * 0.55 : 0;
      F.box(ctx, b.mat, u0, u1, c - b.h * 0.55, c + b.h * 0.45, -0.05, b.out, corner, 2);
    }
  };

  if (st.smooth) {
    for (let i = 0; i < n; i++) {
      F.edge(st.bot, st.top, i, st.y0, st.h);
      bay(0, F.len, 0);
      const jw = (s.solid * F.len) / 2;
      F.vertex(st.bot, st.top, i, st.y0, st.h);
      upright(0.5, jw, 0, s.majorEvery > 0 && i % s.majorEvery === 0, 0, st.arc0[i]);
    }
    return;
  }
  for (let i = 0; i < n; i++) {
    // mitred corner piece, then the bays between this corner and the next
    const a = (i + n - 1) % n, b = (i + 1) % n;
    const sec = (ring: Pt[], wi: number, wo: number) => cornerSection(ring[a], ring[i], ring[b], cs![i], wi, wo);
    const mat = s.wall === 'spandrel' ? 'panel' : s.wall;
    const v0 = yLo / st.h;
    const lo = st.down ? mixRing(st.bot, st.top, v0) : st.bot;
    const ext = st.parapet ? s.parapetExt * 0.6 : 0;
    ctx.prism(mat, sec(lo, s.wIn + 0.006, s.cornerOut), st.y0 + yLo, sec(st.top, s.wIn + 0.006, s.cornerOut), st.y0 + yHi + ext, 'both', 0, 1);
    if (hasBand) {
      const q = s.band!, c = st.parapet ? yHi - q.h * 0.55 : 0;
      if (q.out > s.cornerOut) {
        const r = mixRing(st.bot, st.top, clamp(c / st.h, 0, 1));
        ctx.prism(q.mat, sec(r, -0.05, q.out), st.y0 + c - q.h * 0.55, sec(r, -0.05, q.out), st.y0 + c + q.h * 0.45, 'both', 0, 1);
      }
    }
    F.edge(st.bot, st.top, i, st.y0, st.h);
    const sA = cs![i], sB = cs![b], usable = F.len - sA - sB;
    if (usable < 0.3) { F.box(ctx, mat, sA, F.len - sB, yLo, yHi, s.wIn, 0, 1, 0); continue; }
    const m = bayCount(st.refLen[i] - sA - sB, p.mullionSpacing, s.majorEvery);
    const cw = usable / m, jw = (s.solid * cw) / 2;
    for (let j = 0; j <= m; j++) {
      const u = sA + cw * j;
      const corner = Math.max(Math.exp(-u / 2.2), Math.exp(-(F.len - u) / 2.2));
      if (j < m) bay(u, u + cw, corner);
      const end = j === 0 ? -1 : j === m ? 1 : 0;
      upright(u, jw, end, s.majorEvery > 0 && end === 0 && j % s.majorEvery === 0, corner, st.arc0[i] + u);
    }
  }
}

const refLens = (L: Level) => edgesOf(L.tier.pts).map((e) => e.len * L.cellScale);
const arcs = (pts: Pt[]) => {
  const out: number[] = [];
  let a = 0;
  for (const e of edgesOf(pts)) { out.push(a); a += e.len; }
  return out;
};

export function buildFacade(ctx: Ctx, m: Massing, p: Params, s: FacadeSpec, fascia: number) {
  const arcCache = new Map<number, number[]>();
  for (const L of m.levels) {
    if (L.kind === 'ground') continue;
    let arc = arcCache.get(L.tier.id);
    if (!arc) arcCache.set(L.tier.id, (arc = arcs(L.tier.pts)));
    ctx.lit = L.i;
    const { sill, head } = storey(s, p, L.h);
    const down = L.i === 1 && !L.first ? fascia : L.first ? 0 : head;
    buildStorey(ctx, p, s, {
      bot: L.bot, top: L.top, y0: L.y0, h: L.h, down, parapet: false, closeTop: L.last, smooth: L.tier.smooth,
      refLen: refLens(L), floor: L.i, arc0: arc,
    });
    // interior lining closes the gap between slab edge, upstand and downstand
    const w = s.wIn - 0.014, y0 = L.y0, k0 = sill / L.h, k1 = 1 - head / L.h, k2 = 1 - SLAB_T / L.h;
    const r = (t: number) => offsetSame(mixRing(L.bot, L.top, t), w);
    const lining = (a: Pt[], ya: number, b: Pt[], yb: number) => {
      for (let i = 0; i < a.length; i++) {
        const j = (i + 1) % a.length;
        ctx.quad('liner', [a[j][0], ya, a[j][1]], [a[i][0], ya, a[i][1]], [b[i][0], yb, b[i][1]], [b[j][0], yb, b[j][1]]);
      }
    };
    if (sill > 0.05) lining(r(0), y0, r(k0), y0 + sill);
    if (k2 > k1) lining(r(k1), L.y1 - head, r(k2), L.y1 - SLAB_T);
  }
}

/** Parapet wall that continues the facade grid above a roof or terrace, with a mitred metal coping. */
export function buildParapet(ctx: Ctx, p: Params, s: FacadeSpec, L: Level, height: number) {
  const ring = L.top, y = L.y1;
  ctx.lit = L.i;
  buildStorey(ctx, p, s, {
    bot: ring, top: ring, y0: y, h: height, down: 0, parapet: true, closeTop: false, smooth: L.tier.smooth,
    refLen: refLens(L), floor: L.i + 1, arc0: arcs(L.tier.pts),
  });
  const out = s.parapetExt > 0 ? Math.max(0.05, s.spOut + 0.06) : Math.max(s.pierProud ? s.pierOut : 0, s.cornerOut, s.solid > 0 ? 0 : s.mullOut, s.majorEvery ? s.majorOut : 0, s.band ? s.band.out : 0, 0) + 0.045;
  const wi = s.wIn - 0.09;
  const R = (w: number) => offsetSame(ring, w);
  ctx.sweep('coping', R, [[wi, y + height - 0.055], [out, y + height - 0.055], [out, y + height + 0.055], [wi, y + height + 0.05], [wi, y + height - 0.055]]);
  // metal back pan so the inside of a glass parapet is not glass
  if (s.spandrel === 'spandrel') {
    ctx.sweep('panel', R, [[s.wIn - 0.03, y + height], [s.wIn - 0.03, y]]);
  }
}

/** Exposed exoskeleton: mega X-bracing or a diagrid, following tapered, twisted and curved walls. */
export function buildExo(ctx: Ctx, m: Massing, p: Params, s: FacadeSpec) {
  if (p.structure === 'none') return;
  const off = s.maxOut + 0.42;
  const dia = clamp(0.34 + m.N * 0.0042, 0.36, 0.72);
  for (const tier of m.tiers) {
    if (tier.podium) continue;
    const first = Math.max(1, tier.from), last = tier.to;
    const count = last - first + 1;
    if (count < 2) continue;
    const rings = [] as Pt[][];
    for (let i = first; i <= last; i++) rings.push(offsetSame(m.levels[i].bot, off));
    rings.push(offsetSame(m.levels[last].top, off));
    const ys = [...m.levels.slice(first, last + 1).map((l) => l.y0), m.levels[last].y1];
    const inner = [...m.levels.slice(first, last + 1).map((l) => l.bot), m.levels[last].top].map((r) => offsetSame(r, s.wIn - 0.1));

    // param along the outline: straight walls use edge-local bays, curved ones wrap around
    const pathPt = (ring: Pt[], e: number, k: number): Pt => {
      const n = ring.length;
      if (tier.smooth) {
        const f = (((e + k) % n) + n) % n, i = Math.floor(f), t = f - i, a = ring[i], b = ring[(i + 1) % n];
        return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
      }
      const a = ring[e], b = ring[(e + 1) % n];
      return [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
    };
    const node = (row: number, e: number, k: number) => {
      const q = pathPt(rings[row], e, k), w = pathPt(inner[row], e, k), y = ys[row] - 0.17;
      ctx.floor = Math.min(first + row, m.N); ctx.lit = ctx.floor;
      ctx.strut('brace', [q[0], y - dia * 0.95, q[1]], [q[0], y + dia * 0.95, q[1]], dia * 1.42);
      ctx.strut('brace', [q[0], y, q[1]], [w[0], y, w[1]], dia * 0.5);
    };
    const diag = (row0: number, row1: number, e: number, k0: number, k1: number, d = dia) => {
      for (let r = row0; r < row1; r++) {
        const a = pathPt(rings[r], e, lerp(k0, k1, (r - row0) / (row1 - row0)));
        const b = pathPt(rings[r + 1], e, lerp(k0, k1, (r + 1 - row0) / (row1 - row0)));
        ctx.floor = first + r; ctx.lit = ctx.floor;
        const ox = (b[0] - a[0]) * 0.02, oz = (b[1] - a[1]) * 0.02;
        ctx.strut('brace', [a[0] - ox, ys[r] - 0.17 - 0.06, a[1] - oz], [b[0] + ox, ys[r + 1] - 0.17 + 0.06, b[1] + oz], d);
      }
    };
    const ringTie = (row: number, e: number, k0: number, k1: number) => {
      const steps = tier.smooth ? Math.max(1, Math.round(Math.abs(k1 - k0))) : 1;
      ctx.floor = Math.min(first + row, m.N); ctx.lit = ctx.floor;
      for (let i = 0; i < steps; i++) {
        const a = pathPt(rings[row], e, lerp(k0, k1, i / steps)), b = pathPt(rings[row], e, lerp(k0, k1, (i + 1) / steps));
        ctx.strut('brace', [a[0], ys[row] - 0.17, a[1]], [b[0], ys[row] - 0.17, b[1]], dia * 0.62);
      }
    };

    const diagrid = p.structure === 'diagrid' || tier.smooth;
    const mod = Math.max(2, diagrid ? Math.round(count / Math.max(1, Math.round((count * p.floorHeight) / 15))) : Math.round(count / Math.max(1, Math.round(count / 13))));
    const rows: number[] = [];
    for (let r = 0; r < count; r += mod) rows.push(r);
    if (count - rows[rows.length - 1] < mod * 0.5 && rows.length > 1) rows.pop();
    rows.push(count);

    if (tier.smooth) {
      const n = tier.pts.length;
      const bays = Math.max(6, 2 * Math.round(perimeter(tier.pts) / 11 / 2));
      const w = n / bays;
      for (let k = 0; k < rows.length; k++) {
        const o = (k % 2) * 0.5;
        for (let j = 0; j < bays; j++) {
          const c = (j + o) * w;
          node(rows[k], 0, c);
          ringTie(rows[k], 0, c, c + w);
          if (k + 1 < rows.length) {
            diag(rows[k], rows[k + 1], 0, c, c + w / 2);
            diag(rows[k], rows[k + 1], 0, c, c - w / 2);
          }
        }
      }
      continue;
    }
    const e = edgesOf(tier.pts);
    for (let i = 0; i < e.length; i++) {
      const long = e[i].len > 9;
      if (diagrid) {
        const bays = Math.max(1, Math.round(e[i].len / 10.5));
        for (let k = 0; k < rows.length; k++) {
          const odd = k % 2 === 1;
          for (let j = 0; j < bays; j++) {
            const c = odd ? j / bays : (j + 0.5) / bays, hb = 0.5 / bays;
            if (!odd || j > 0) node(rows[k], i, c);
            ringTie(rows[k], i, j / bays, (j + 1) / bays);
            if (k + 1 < rows.length) {
              if (!odd) { diag(rows[k], rows[k + 1], i, c, c + hb); diag(rows[k], rows[k + 1], i, c, c - hb); }
              else { diag(rows[k], rows[k + 1], i, c, c + hb); diag(rows[k], rows[k + 1], i, c + 2 * hb, c + hb); }
            }
          }
          if (odd) node(rows[k], i, 0);
        }
      } else {
        // corner mega column plus one X per module on every long wall
        for (let r = 0; r < count; r++) {
          const a = rings[r][i], b = rings[r + 1][i];
          ctx.floor = first + r; ctx.lit = ctx.floor;
          ctx.strut('brace', [a[0], ys[r] - 0.17, a[1]], [b[0], ys[r + 1] - 0.17, b[1]], dia * 1.25);
        }
        for (let k = 0; k < rows.length; k++) {
          node(rows[k], i, 0);
          ringTie(rows[k], i, 0, 1);
          if (!long) continue;
          if (rows.length > 1 && k + 1 < rows.length) {
            diag(rows[k], rows[k + 1], i, 0, 1, dia * 0.9);
            diag(rows[k], rows[k + 1], i, 1, 0, dia * 0.86);
            const mid = Math.round((rows[k] + rows[k + 1]) / 2);
            if (rows[k + 1] - rows[k] > 3) {
              const t = (mid - rows[k]) / (rows[k + 1] - rows[k]);
              node(mid, i, t); if (Math.abs(t - 0.5) > 0.01) node(mid, i, 1 - t);
            }
          }
        }
      }
    }
    // ground anchorage: the lowest nodes are carried by the structural columns of the ground floor
  }
}
