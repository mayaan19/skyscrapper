import type { Params } from '../state/params';
import { clamp, lerp } from '../core/rng';
import { bounds, edgesOf, offsetSame, sdf, type Pt } from '../core/poly';
import { SLAB_T, type Level, type Massing } from '../core/massing';
import { Frame, type Ctx, type V3 } from './sink';
import type { FacadeSpec } from './spec';
import { bayCount, buildParapet, cornerSection, cornerSizes, EdgeFrame } from './facade';
import { buildCrown } from './crowns';
import { landingEdge } from '../core/vertical';
import { obb, type Obb } from '../interior/planner';

export interface RoofInfo { tip: number; deckY: number; solids: Obb[]; ring: Pt[]; inset: number }

const DECK = 0.045;

/** Tilted louvre blade between t0 and t1. */
function blade(f: Frame, mat: string, t0: number, t1: number, y: number, n: number, depth: number, thick: number, tilt: number) {
  const c = f.ctx, [x, yy, z] = f.p((t0 + t1) / 2, y, n);
  const cs = Math.cos(tilt), sn = Math.sin(tilt), L = t1 - t0;
  c.b(mat).push(c.floor, x, yy, z, f.tx * L, 0, f.tz * L, f.nx * sn * thick, cs * thick, f.nz * sn * thick, f.nx * cs * depth, -sn * depth, f.nz * cs * depth, c.lit, c.rng.next(), 0, 0);
}

/** Framed louvre panel mounted on a wall face (n = 0 is the wall). */
function louvre(f: Frame, t0: number, t1: number, y0: number, y1: number) {
  f.box('plantDark', t0 + 0.03, t1 - 0.03, y0 + 0.03, y1 - 0.03, -0.01, 0.012);
  f.box('trim', t0, t0 + 0.06, y0, y1, -0.01, 0.13);
  f.box('trim', t1 - 0.06, t1, y0, y1, -0.01, 0.13);
  f.box('trim', t0 + 0.06, t1 - 0.06, y0, y0 + 0.06, -0.01, 0.129);
  f.box('trim', t0 + 0.06, t1 - 0.06, y1 - 0.06, y1, -0.01, 0.129);
  const k = Math.max(3, Math.round((y1 - y0 - 0.12) / 0.13));
  for (let i = 0; i < k; i++) blade(f, 'plant', t0 + 0.06, t1 - 0.06, y0 + 0.06 + ((i + 0.5) * (y1 - y0 - 0.12)) / k, 0.068, 0.13, 0.012, 0.72);
}

/** Vent pipe with flashing cone and rain cap. */
function vent(f: Frame, t: number, n: number, h: number, d: number) {
  f.post('flash', t, n, 0, 0.16, d * 2.1, 'cone');
  f.post('plant', t, n, 0, h, d);
  f.post('plant', t, n, h + 0.08, h + 0.2, d * 1.9, 'cone');
  for (const a of [0, 2.09, 4.19]) f.rod('plant', [t + Math.cos(a) * d * 0.42, h - 0.02, n + Math.sin(a) * d * 0.42], [t + Math.cos(a) * d * 0.5, h + 0.1, n + Math.sin(a) * d * 0.5], 0.014);
}

function ahu(f: Frame, L: number, W: number, H: number) {
  // packaged air handler on an insulated kerb
  f.box('flash', -L / 2 + 0.06, L / 2 - 0.06, 0, 0.28, -W / 2 + 0.06, W / 2 - 0.06);
  f.box('plant', -L / 2, L / 2, 0.28, H, -W / 2, W / 2, 4);
  f.box('trim', -L / 2 - 0.03, L / 2 + 0.03, H, H + 0.05, -W / 2 - 0.03, W / 2 + 0.03);
  for (const s of [1, -1]) {
    const q = f.sub(0, 0, (s * W) / 2, s > 0 ? 0 : Math.PI);
    louvre(q, -L * 0.44, -L * 0.06, 0.45, H - 0.18);
    q.box('trim', L * 0.05, L * 0.05 + 0.02, 0.4, H - 0.1, 0, 0.014);
    q.box('plant', L * 0.09, L * 0.42, 0.42, H - 0.14, 0, 0.02);
    q.rod('steel', [L * 0.13, H * 0.52, 0.05], [L * 0.13, H * 0.66, 0.05], 0.022);
  }
  const fans = Math.max(1, Math.round(L / 1.5));
  for (let i = 0; i < fans; i++) fan(f, -L / 2 + ((i + 0.5) * L) / fans, 0, H + 0.05, Math.min(W * 0.72, (L / fans) * 0.8));
}

function fan(f: Frame, t: number, n: number, y: number, d: number) {
  f.post('plant', t, n, y - 0.01, y + 0.22, d);
  f.post('plantDark', t, n, y + 0.215, y + 0.225, d * 0.9);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 4, c = Math.cos(a) * d * 0.46, s = Math.sin(a) * d * 0.46;
    f.rod('steel', [t - c, y + 0.235, n - s], [t + c, y + 0.235, n + s], 0.02);
  }
  f.post('trim', t, n, y + 0.2, y + 0.26, d * 0.24);
}

function ladder(f: Frame, y0: number, y1: number, off = 0.2) {
  for (const s of [-0.22, 0.22]) f.rod('steel', [s, y0, off], [s, y1 + 0.9, off], 0.04);
  for (let y = y0 + 0.3; y < y1; y += 0.3) f.rod('steel', [-0.22, y, off], [0.22, y, off], 0.024);
  for (let y = y0 + 1; y < y1; y += 1.8) for (const s of [-0.22, 0.22]) f.rod('steel', [s, y, 0], [s, y, off], 0.03);
}

/** Guard rail with posts, two rails and a toe board, following any outline. */
function railing(ctx: Ctx, ring: Pt[], y: number, h: number, mat = 'steel') {
  const e = edgesOf(ring);
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], k = Math.max(1, Math.round(e[i].len / 1.55));
    for (let j = 0; j < k; j++) {
      const u = j / k, x = lerp(a[0], b[0], u), z = lerp(a[1], b[1], u);
      ctx.strut(mat, [x, y - 0.01, z], [x, y + h, z], 0.045);
      ctx.strut(mat, [x, y - 0.01, z], [x, y + 0.014, z], 0.13);
    }
    for (const [hh, d] of [[h, 0.048], [h * 0.55, 0.034]]) ctx.strut(mat, [a[0], y + hh, a[1]], [b[0], y + hh, b[1]], d);
    ctx.strut(mat, [a[0], y + 0.075, a[1]], [b[0], y + 0.075, b[1]], 0.11, 0.012, 'box');
  }
}

/** Kerb flashing on the inside of a parapet: vertical upstand and cant strip, sealed into the wall. */
function kerb(ctx: Ctx, ring: Pt[], y: number, wIn: number) {
  ctx.sweep('flash', (w) => offsetSame(ring, w), [[wIn + 0.02, y + 0.34], [wIn - 0.042, y + 0.34], [wIn - 0.042, y + 0.17], [wIn - 0.17, y + DECK - 0.004]]);
}

/** Every setback and the podium top becomes a real terrace: deck, parapet, kerbs, and flashing at the tower wall. */
export function buildTerraces(ctx: Ctx, m: Massing, p: Params, s: FacadeSpec) {
  for (const L of m.levels) {
    if (!L.first || L.i === 0) continue;
    const prev = m.levels[L.i - 1];
    const gap = Math.min(...L.bot.map((q) => sdf(prev.top, q[0], q[1])));
    if (gap < 0.3) continue;
    ctx.floor = L.i; ctx.lit = -1;
    ctx.poly(prev.tier.podium ? 'terrace' : 'roofing', offsetSame(prev.top, s.wIn + 0.05), [offsetSame(L.bot, s.wIn + 0.06)], L.y0 + DECK, true);
    const h = prev.tier.podium ? 1.25 : gap > 1.5 ? 1.15 : 0.45;
    buildParapet(ctx, p, s, prev, h);
    ctx.floor = L.i; ctx.lit = -1;
    kerb(ctx, prev.top, L.y0, s.wIn);
    const o = s.spOut + 0.028;
    ctx.sweep('flash', (w) => offsetSame(L.bot, w), [[o + 0.14, L.y0 + DECK - 0.004], [o, L.y0 + 0.17], [o, L.y0 + 0.3], [o - 0.06, L.y0 + 0.3]]);
    if (prev.tier.podium && gap > 4) {
      // roof plant and rooflights on the podium, set clear of the tower wall
      const b = bounds(prev.top);
      const f = new Frame(ctx, 0, L.y0 + DECK, 0);
      for (const [x, z, r] of [[b.x0 + 3.4, b.z0 + 3.4, 0], [b.x1 - 3.4, b.z0 + 3.4, 0]] as const) {
        if (sdf(prev.top, x, z) < 1.8 || sdf(L.bot, x, z) > -1.9) continue;
        ahu(f.sub(x, 0, z, r), 2.6, 1.5, 1.35);
      }
      for (const x of [b.x0 + 2.4, b.x1 - 2.4]) {
        const z = (b.z0 + b.z1) / 2;
        if (sdf(prev.top, x, z) > 1 && sdf(L.bot, x, z) < -1) vent(f, x, z, 0.8, 0.2);
      }
    }
  }
}

export function buildRoof(ctx: Ctx, inn: Ctx, m: Massing, p: Params, s: FacadeSpec): RoofInfo {
  const L = m.levels[m.N - 1], ring = L.top, yR = L.y1, N = m.N;
  const C = L.core;
  let tip = yR + p.parapet;
  ctx.floor = N; ctx.lit = N - 1;
  const inner = offsetSame(ring, s.wIn + 0.012);
  // the main stair comes up through the slab when the deck is accessible
  const w0 = m.sys.wells[0], up = m.roofAccess, bx = m.sys.x, bz = m.sys.z;
  const hole: Pt[][] = up ? [[[bx + w0.x0, bz + w0.z1], [bx + w0.x1, bz + w0.z1], [bx + w0.x1, bz + w0.z0], [bx + w0.x0, bz + w0.z0]]] : [];
  const solids: Obb[] = [], info = (t: number): RoofInfo => ({ tip: t, deckY: yR + DECK, solids, ring, inset: Math.abs(s.wIn) });
  ctx.poly('ceiling', inner, hole, yR - SLAB_T, false);
  ctx.prism('slab', inner, yR - SLAB_T, inner, yR);
  for (const h of hole) ctx.prism('slab', h.slice().reverse(), yR - SLAB_T, h.slice().reverse(), yR + DECK);
  ctx.lit = -1;

  if (p.crown === 'sloped') return info(Math.max(tip, slopedCrown(ctx, m, p, s, L)));

  const deck = offsetSame(ring, s.wIn + 0.05);
  ctx.poly('roofing', deck, hole, yR + DECK, true);
  buildParapet(ctx, p, s, L, p.parapet);
  ctx.floor = N; ctx.lit = -1;
  kerb(ctx, ring, yR, s.wIn);

  const y = yR + DECK;
  const W = new Frame(ctx, C.x, y, C.z, 1, 0);
  const inside = (x: number, z: number, q: number) => sdf(ring, x, z) > Math.abs(s.wIn) + q;
  const taken: { x: number; z: number; hx: number; hz: number; open?: boolean }[] = [];
  const free = (x: number, z: number, hx: number, hz: number, q = 0.9) => {
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (!inside(x + a * hx, z + b * hz, q)) return false;
    return taken.every((t) => Math.abs(t.x - x) > t.hx + hx + 0.5 || Math.abs(t.z - z) > t.hz + hz + 0.5);
  };
  const railIn = p.railing ? 1.25 : 0.9;
  if (p.railing) railing(ctx, offsetSame(ring, s.wIn - 0.62), y, 1.12);

  // ---- mechanical penthouse, built over the core ----------------------------------------
  let hx = 0, hz = 0;
  const ph = 4.7;
  if (p.penthouse) {
    for (let k = 1; k > 0.3; k -= 0.05) {
      hx = (C.hx + 1.3) * k; hz = (C.hz + 1.1) * k;
      let ok = true;
      for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) if (!inside(C.x + a * hx, C.z + b * hz, 2.4)) ok = false;
      if (ok) break;
    }
    const wt = 0.2;
    hx = Math.max(hx, 3.6); hz = Math.max(hz, m.sys.b1 + 1.4, -m.sys.b3 + 0.5);
    const nb = Math.max(1, Math.floor((2 * hx - 1) / 2.6)), dc = -hx + 0.5 + ((2 * hx - 1) / nb) * (Math.floor(nb / 2) + 0.5);
    const wallAt = (x0: number, x1: number, z0: number, z1: number) => solids.push(obb(C.x + (x0 + x1) / 2, C.z + (z0 + z1) / 2, 0, (x1 - x0) / 2, (z1 - z0) / 2, 0, ph));
    wallAt(-hx, dc - 0.5, hz - wt, hz); wallAt(dc + 0.5, hx, hz - wt, hz); wallAt(-hx, hx, -hz, -hz + wt); wallAt(-hx, -hx + wt, -hz, hz); wallAt(hx - wt, hx, -hz, hz);
    // machine room: hoists over the shafts, control cabinets, floor and lights
    ctx.poly('floor', [[C.x - hx + wt, C.z + hz - wt], [C.x + hx - wt, C.z + hz - wt], [C.x + hx - wt, C.z - hz + wt], [C.x - hx + wt, C.z - hz + wt]], hole, y + 0.01, true);
    for (const l of m.sys.shafts) { if (l.top < m.N - 1 || l.service || Math.abs(l.x) + 1.2 > hx) continue; const g = W.sub(l.x, 0, (l.z0 + l.z1) / 2); for (const e of [-0.55, 0.55]) g.box('steel', e - 0.07, e + 0.07, 0.05, 0.3, -1.05, 1.05); g.box('plant', -0.75, 0.75, 0.3, 0.38, -0.7, 0.7); g.rod('metalG', [-0.7, 0.85, 0], [0.15, 0.85, 0], 0.62); g.rod('steel', [0.18, 0.85, 0], [0.42, 0.85, 0], 0.86); g.box('pipeB', -0.72, 0.1, 0.38, 0.62, -0.32, 0.32); solids.push(obb(C.x + l.x, C.z + (l.z0 + l.z1) / 2, 0, 0.8, 0.95, 0, 1.4)); }
    for (let x = -hx + 0.9; x < hx - 0.8; x += 0.95) { const g = W.sub(x, 0, -hz + wt + 0.28); g.box('metalG', -0.44, 0.44, 0.02, 2.0, -0.25, 0.25); g.box('trim', -0.4, 0.4, 0.12, 1.94, 0.25, 0.262); g.box('steel', 0.28, 0.31, 0.95, 1.12, 0.262, 0.285); } wallAt(-hx + 0.4, hx - 0.3, -hz + wt, -hz + wt + 0.55);
    for (const x of [-hx * 0.5, hx * 0.5]) W.box('stairGlow', x - 0.6, x + 0.6, ph - 0.32, ph - 0.28, -0.06, 0.06);
    for (const q of [1, -1]) {
      if (q > 0) { W.box('panel', -hx, dc - 0.5, 0.3, ph, hz - wt, hz, 4); W.box('panel', dc + 0.5, hx, 0.3, ph, hz - wt, hz, 4); W.box('panel', dc - 0.5, dc + 0.5, 2.36, ph, hz - wt, hz, 4); } else W.box('panel', -hx, hx, 0.3, ph, -hz, -hz + wt, 4);
      W.box('panel', q > 0 ? hx - wt : -hx, q > 0 ? hx : -hx + wt, 0.3, ph, -hz + wt, hz - wt, 4);
    }
    if (up) {
      // guard rail around the stair opening in the machine room, open towards the landing
      const e = landingEdge(w0, L.h, p.stairType === 'curved'), pts: Pt[] = [[bx + w0.x0, bz + w0.z0 - 0.06], [bx + w0.x1 + 0.06, bz + w0.z0 - 0.06], [bx + w0.x1 + 0.06, bz + w0.z1 + 0.06], [bx + e, bz + w0.z1 + 0.06]];
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i], b = pts[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(len / 1.4));
        for (const [h, d] of [[1.05, 0.045], [0.55, 0.032], [0.1, 0.05]]) ctx.strut('steel', [a[0], y + h, a[1]], [b[0], y + h, b[1]], d);
        for (let k = i ? 1 : 0; k <= n; k++) { const q: Pt = [lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]; ctx.strut('steel', [q[0], y, q[1]], [q[0], y + 1.05, q[1]], 0.042); }
        solids.push(obb((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.atan2(-(b[1] - a[1]), b[0] - a[0]), len / 2, 0.05, 0, 1.1));
      }
    }
    taken.push({ x: C.x, z: C.z, hx, hz });
    for (const [a, b2, c2, d2] of [[-hx - 0.05, dc - 0.55, hz - wt - 0.02, hz + 0.05], [dc + 0.55, hx + 0.05, hz - wt - 0.02, hz + 0.05], [-hx - 0.05, hx + 0.05, -hz - 0.05, -hz + wt], [-hx - 0.05, -hx + wt, -hz, hz], [hx - wt, hx + 0.05, -hz, hz]]) W.box('flash', a, b2, -0.02, 0.3, c2, d2);
    const rect: Pt[] = [[C.x - hx, C.z + hz], [C.x + hx, C.z + hz], [C.x + hx, C.z - hz], [C.x - hx, C.z - hz]];
    const R = (w: number) => offsetSame(rect, w);
    ctx.poly('roofing', R(-0.05), [], y + ph - 0.18, true);
    ctx.sweep('coping', R, [[-0.24, y + ph], [0.05, y + ph], [0.05, y + ph + 0.075], [-0.24, y + ph + 0.075], [-0.24, y + ph - 0.18]]);
    // louvre bays on three sides, access door on the fourth
    for (let sd = 0; sd < 4; sd++) {
      const len = sd % 2 === 0 ? hx : hz, off = sd % 2 === 0 ? hz : hx;
      const f = W.sub(0, 0, 0, -(sd * Math.PI) / 2).sub(0, 0, off);
      const bays = Math.max(1, Math.floor((2 * len - 1) / 2.6));
      const bw = (2 * len - 1) / bays;
      for (let i = 0; i < bays; i++) {
        const t0 = -len + 0.5 + bw * i + 0.18, t1 = t0 + bw - 0.36;
        if (sd === 0 && i === Math.floor(bays / 2)) {
          const c = (t0 + t1) / 2;
          // access door with frame, step, handle and bulkhead light
          for (const e of [-1, 1]) f.box('trim', c + e * 0.54 - 0.045, c + e * 0.54 + 0.045, 0, 2.42, -0.22, 0.05);
          f.box('trim', c - 0.585, c + 0.585, 2.34, 2.42, -0.22, 0.05);
          const lf = f.sub(c + 0.5, 0, 0.06, 1.15); lf.box('steel', 0, 0.98, 0.02, 2.32, -0.024, 0.024); for (const e of [-1, 1]) lf.rod('trim', [0.86, 1.05, e * 0.05], [0.72, 1.05, e * 0.05], 0.022);
          f.box('steel', c - 0.5, c + 0.5, -0.01, 0.02, -0.2, 0.08);
          f.box('trim', c - 0.17, c + 0.17, 2.62, 2.74, 0, 0.11);
          f.box('lampGlow', c - 0.14, c + 0.14, 2.606, 2.622, 0.01, 0.1);
          // paver walkway from the door towards the parapet
          for (let q = 0; q < 14; q++) {
            const [px, , pz] = f.p(c, 0, 1.35 + q * 0.66);
            if (!inside(px, pz, railIn + 0.5)) break;
            f.box('terrace', c - 0.45, c + 0.45, -0.01, 0.035, 1.05 + q * 0.66, 1.05 + q * 0.66 + 0.63);
          }
          continue;
        }
        if (sd === 3 && i === 0) { ladder(f.sub(t0 + 0.4, 0, 0), 0.1, ph); continue; }
        louvre(f, t0, t1, 1.15, ph - 0.7);
      }
    }
    tip = Math.max(tip, y + ph);
    if (!p.helipad && p.roof !== 'antenna') {
      const T = W.sub(0, ph - 0.18, 0);
      const cw = Math.min(2.9, hx * 0.62), cd = Math.min(2.9, hz * 0.8);
      for (const q of [-1, 1]) {
        const f = T.sub(q * hx * 0.52, 0, -hz * 0.1);
        for (const a of [-1, 1]) for (const b of [-1, 1]) f.box('steel', a * cw * 0.42 - 0.07, a * cw * 0.42 + 0.07, 0, 0.42, b * cd * 0.42 - 0.07, b * cd * 0.42 + 0.07);
        f.box('plant', -cw / 2, cw / 2, 0.42, 2.35, -cd / 2, cd / 2, 4);
        for (const [i, w, d] of [[0, cw, cd], [1, cd, cw], [2, cw, cd], [3, cd, cw]] as const) louvre(f.sub(0, 0, 0, -(i * Math.PI) / 2).sub(0, 0, d / 2), -w * 0.42, w * 0.42, 0.62, 1.7);
        fan(f, 0, 0, 2.35, Math.min(cw, cd) * 0.82);
      }
      const o = Math.min(1.5, hz * 0.3);
      T.box('panel', -1.3, 1.3, 0, 1.75, hz * 0.42 - o, hz * 0.42 + o * 0.6, 4);
      T.box('coping', -1.36, 1.36, 1.75, 1.82, hz * 0.42 - o - 0.06, hz * 0.42 + o * 0.6 + 0.06);
      for (const q of [-0.25, 0.25]) vent(T, q * 2.2, -hz * 0.66, 1.5, 0.26);
      tip = Math.max(tip, y + ph + 2.5);
    }
  }

  // ---- stair bulkhead on open decks ----------------------------------------------------------
  if (!p.penthouse && up) {
    const f = new Frame(ctx, bx, yR, bz), x0 = w0.x0 - 0.22, x1 = w0.x1 + 0.22, z0 = w0.z0 - 0.22, z1 = w0.z1 + 0.22, bh = 3.05, mt = s.masonry ? s.pierMat : 'panel', d = w0.doorX;
    const bw = (a: number, b: number, c: number, e: number) => { f.box(mt, a, b, 0, bh, c, e); solids.push(obb(bx + (a + b) / 2, bz + (c + e) / 2, 0, (b - a) / 2, (e - c) / 2, 0, bh)); };
    bw(x0, x1, z0, w0.z0); bw(x0, w0.x0, w0.z0, w0.z1); bw(w0.x1, x1, w0.z0, w0.z1); bw(x0, d - 0.52, w0.z1, z1); bw(d + 0.52, x1, w0.z1, z1); f.box(mt, d - 0.52, d + 0.52, 2.25, bh, w0.z1, z1);
    f.box('coping', x0 - 0.12, x1 + 0.12, bh, bh + 0.16, z0 - 0.12, z1 + 0.12); f.box('trim', d - 0.58, d - 0.52, 0, 2.31, w0.z1 - 0.02, z1 + 0.03); f.box('trim', d + 0.52, d + 0.58, 0, 2.31, w0.z1 - 0.02, z1 + 0.03); f.box('trim', d - 0.58, d + 0.58, 2.25, 2.31, w0.z1 - 0.02, z1 + 0.03);
    const lf = f.sub(d + 0.5, 0, z1 + 0.02, 1.35); lf.box('steel', 0, 0.98, 0.05, 2.23, -0.022, 0.022); f.box('trim', d - 0.17, d + 0.17, 2.5, 2.62, z1, z1 + 0.11); f.box('lampGlow', d - 0.14, d + 0.14, 2.486, 2.502, z1 + 0.01, z1 + 0.1);
    // reserved, but not solid: the walls above already are, and the inside is the way out
    taken.push({ x: bx, z: bz + (z0 + z1) / 2 + 0.6, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2 + 0.7, open: true });
    tip = Math.max(tip, yR + bh);
  }
  const take = (x: number, z: number, a: number, b: number) => { taken.push({ x, z, hx: a, hz: b }); };
  tip = Math.max(tip, buildCrown({ ctx, m, p, s, L, ring, y, C, take, free, solids, spire: (at, H) => spire(ctx, at, m, p, s, H) }));
  void inn;

  // ---- helipad on steel legs over the penthouse or the roof slab ---------------------------
  const roofYAt = (x: number, z: number) => (p.penthouse && Math.abs(x - C.x) < hx - 0.1 && Math.abs(z - C.z) < hz - 0.1 ? y + ph - 0.18 : y);
  let padR = 0;
  if (p.helipad) {
    const room = sdf(ring, C.x, C.z) - Math.abs(s.wIn) - 0.5;
    padR = Math.min(9.5, room - 1.1);
    if (padR >= 4.6) {
      const top = Math.max(y + (p.penthouse ? ph + 1.9 : 3), yR + p.parapet + 1.1);
      const K = 32;
      const ringAt = (r: number): Pt[] => Array.from({ length: K }, (_, i) => { const a = -(i / K) * Math.PI * 2 + Math.PI / K; return [C.x + Math.sin(-a) * r, C.z + Math.cos(-a) * r] as Pt; });
      ctx.prism('plant', ringAt(padR), top - 0.32, ringAt(padR), top - 0.004, 'both');
      ctx.poly('helipad', ringAt(padR - 0.02), [], top, true);
      // legs, ring beam, diagonals
      const legs = 8, lr = padR * 0.76;
      const pts: V3[] = [];
      for (let i = 0; i < legs; i++) {
        const a = ((i + 0.5) / legs) * Math.PI * 2, x = C.x + Math.cos(a) * lr, z = C.z + Math.sin(a) * lr;
        const b = roofYAt(x, z);
        pts.push([x, b, z]);
        ctx.strut('steel', [x, b, z], [x, top - 0.3, z], 0.26);
        ctx.strut('steel', [x, b - 0.01, z], [x, b + 0.03, z], 0.55);
        ctx.strut('steel', [C.x, top - 0.45, C.z], [x, top - 0.45, z], 0.26, 0.16, 'box');
      }
      for (let i = 0; i < legs; i++) {
        const a = pts[i], b = pts[(i + 1) % legs];
        ctx.strut('steel', [a[0], top - 0.45, a[2]], [b[0], top - 0.45, b[2]], 0.26, 0.16, 'box');
        if (Math.abs(a[1] - b[1]) < 0.01 && top - a[1] > 2) {
          ctx.strut('steel', [a[0], a[1] + 0.3, a[2]], [b[0], top - 0.55, b[2]], 0.09);
          ctx.strut('steel', [b[0], b[1] + 0.3, b[2]], [a[0], top - 0.55, a[2]], 0.09);
        }
      }
      // perimeter safety net and lights
      const r1 = ringAt(padR + 0.05), r2 = ringAt(padR + 1.05);
      for (let i = 0; i < K; i++) {
        const j = (i + 1) % K, u: V3 = [r1[i][0], top - 0.2, r1[i][1]], v: V3 = [r2[i][0], top - 0.04, r2[i][1]];
        const u2: V3 = [r1[j][0], top - 0.2, r1[j][1]], v2: V3 = [r2[j][0], top - 0.04, r2[j][1]];
        ctx.strut('steel', u, v, 0.05);
        for (const k of [0.25, 0.5, 0.75, 1]) {
          ctx.strut('steel', [lerp(u[0], v[0], k), lerp(u[1], v[1], k), lerp(u[2], v[2], k)], [lerp(u2[0], v2[0], k), lerp(u2[1], v2[1], k), lerp(u2[2], v2[2], k)], k === 1 ? 0.045 : 0.014);
        }
        for (const k of [0.25, 0.5, 0.75]) ctx.strut('steel', [lerp(u[0], u2[0], k), top - 0.2, lerp(u[2], u2[2], k)], [lerp(v[0], v2[0], k), top - 0.04, lerp(v[2], v2[2], k)], 0.014);
        if (i % 2 === 0) {
          const f = new Frame(ctx, lerp(C.x, r1[i][0], 0.965), top, lerp(C.z, r1[i][1], 0.965));
          f.post('trim', 0, 0, -0.01, 0.05, 0.2); f.post('padLight', 0, 0, 0.02, 0.12, 0.13, 'dome');
        }
      }
      const lf = new Frame(ctx, C.x, 0, C.z).sub(0, 0, 0, Math.PI * 0.5 - Math.PI / legs);
      const lx = lf.p(0, 0, padR + 0.05);
      const lb = roofYAt(lx[0], lx[2]);
      ladder(lf.sub(0, lb, padR + 0.06), 0, top - lb, 0.16);
      taken.push({ x: C.x, z: C.z, hx: padR * 0.8, hz: padR * 0.8 });
      tip = Math.max(tip, top);
    } else padR = 0;
  }

  // ---- roof field: plant, ducts, pipes, vents --------------------------------------------------
  const spot = (h1: number, h2: number, prefer: (x: number, z: number) => number): Pt | null => {
    let best: Pt | null = null, bs = Infinity;
    const b = bounds(ring);
    for (let x = b.x0; x <= b.x1; x += 0.8) for (let z = b.z0; z <= b.z1; z += 0.8) {
      const v = prefer(x, z);
      if (v < bs && free(x, z, h1, h2, railIn)) { bs = v; best = [x, z]; }
    }
    return best;
  };
  const F0 = new Frame(ctx, 0, y, 0);
  let spireAt: V3 | null = null;
  if (p.spire && p.roof !== 'tiered') {
    if (padR === 0) spireAt = p.penthouse ? [C.x, y + ph - 0.18, C.z] : [C.x, y, C.z];
    else {
      const q = spot(1.2, 1.2, (x, z) => -Math.hypot(x - C.x, z - C.z) + (z - C.z) * 0.4);
      if (q) spireAt = [q[0], y, q[1]];
    }
    if (spireAt && !p.penthouse) taken.push({ x: spireAt[0], z: spireAt[2], hx: 1.7, hz: 1.7, open: true });
    if (spireAt && padR) taken.push({ x: spireAt[0], z: spireAt[2], hx: 1.4, hz: 1.4, open: true });
  }
  // next to the stair head the mast foot stays slim enough to leave the way out free
  if (spireAt) { const most = up && !p.penthouse ? 1.25 : 1.9, half = spireFoot(m, p, 0, most); tip = Math.max(tip, spire(ctx, spireAt, m, p, s, 0, most)); solids.push(obb(spireAt[0], spireAt[2], 0, half, half)); }
  if (p.waterTank) {
    const q = spot(2.1, 2.1, (x, z) => -(x - C.x) * 0.8 - (z - C.z));
    if (q) { taken.push({ x: q[0], z: q[1], hx: 2.1, hz: 2.1 }); tip = Math.max(tip, waterTank(F0.sub(q[0], 0, q[1]))); }
  }
  if (p.antenna) {
    const q = p.penthouse && !p.helipad && !spireAt ? null : spot(0.9, 0.9, (x, z) => (x - C.x) - Math.hypot(x - C.x, z - C.z) * 0.5);
    if (q) { taken.push({ x: q[0], z: q[1], hx: 0.9, hz: 0.9 }); tip = Math.max(tip, antennas(F0.sub(q[0], 0, q[1]))); }
    else if (p.penthouse && !p.helipad) tip = Math.max(tip, antennas(W.sub(-hx * 0.02, ph - 0.18, -hz * 0.3)));
  }
  for (let i = 0; i < Math.round(4 * p.roofMech); i++) {
    const sx = i % 2 ? 1 : -1, sz = i < 2 ? 1 : -1;
    const q = spot(1.55, 0.95, (x, z) => Math.hypot(x - (C.x + sx * (hx + 3)), z - (C.z + sz * (hz * 0.4))));
    if (!q) continue;
    taken.push({ x: q[0], z: q[1], hx: 1.55, hz: 0.95 });
    ahu(F0.sub(q[0], 0, q[1]), 2.9, 1.7, 1.6);
    // duct back to the penthouse, only when the straight run is clear
    if (p.penthouse && Math.abs(q[1] - C.z) < hz - 0.5) {
      const d = Math.sign(q[0] - C.x), a = q[0] - d * 1.45, b = C.x + d * (hx - 0.02);
      if ((a - b) * d > 0.3) {
        F0.box('plant', Math.min(a, b), Math.max(a, b), 0.55, 1.1, q[1] - 0.35, q[1] + 0.35);
        for (let k = 0; k < 2; k++) { const x = lerp(a, b, 0.25 + k * 0.5); F0.box('steel', x - 0.04, x + 0.04, 0, 0.55, q[1] - 0.4, q[1] - 0.34); F0.box('steel', x - 0.04, x + 0.04, 0, 0.55, q[1] + 0.34, q[1] + 0.4); F0.box('trim', x - 0.03, x + 0.03, 0.53, 1.12, q[1] - 0.37, q[1] + 0.37); }
      }
    }
  }
  if (p.penthouse) {
    // pipe run on sleepers along the back of the penthouse
    const z = C.z - hz - 1.15;
    if (free(C.x, z, hx * 0.8, 0.45, railIn)) {
      taken.push({ x: C.x, z, hx: hx * 0.8, hz: 0.45 });
      for (let k = 0; k < 3; k++) {
        const zz = z - 0.26 + k * 0.26, d = 0.11 + (k % 2) * 0.05;
        F0.rod('plant', [C.x - hx * 0.78, 0.3, zz], [C.x + hx * 0.78, 0.3, zz], d);
        for (const q of [-1, 1]) F0.rod('plant', [C.x + q * hx * 0.78, 0.3, zz], [C.x + q * hx * 0.78, 0.3, C.z - hz + 0.05], d);
      }
      for (let x = -hx * 0.7; x <= hx * 0.7; x += 1.7) F0.box('concrete', C.x + x - 0.07, C.x + x + 0.07, 0, 0.23, z - 0.42, z + 0.42);
    }
  }
  const r = ctx.rng;
  const b = bounds(ring);
  for (let i = 0, k = 0; i < 90 && k < Math.round(9 * p.roofMech); i++) {
    const x = r.range(b.x0, b.x1), z = r.range(b.z0, b.z1);
    if (!free(x, z, 0.35, 0.35, railIn + 0.2)) continue;
    taken.push({ x, z, hx: 0.35, hz: 0.35 });
    if (k < 6) vent(F0, x, z, r.range(0.5, 1.05), r.range(0.12, 0.24));
    else { F0.post('flash', x, z, -0.01, 0.02, 0.42); F0.post('plantDark', x, z, 0, 0.09, 0.22, 'dome'); }
    k++;
  }
  // roof hatch
  const hq = spot(0.7, 0.6, (x, z) => Math.abs(x - C.x - hx * 0.5) + Math.abs(z - C.z - hz - 2.4));
  if (hq) { F0.box('flash', hq[0] - 0.55, hq[0] + 0.55, 0, 0.34, hq[1] - 0.45, hq[1] + 0.45); F0.box('plant', hq[0] - 0.62, hq[0] + 0.62, 0.34, 0.43, hq[1] - 0.52, hq[1] + 0.52); }
  // lightning rods on the coping
  const cop = offsetSame(ring, s.wIn / 2);
  for (let i = 0; i < cop.length; i += L.tier.smooth ? Math.max(4, Math.round(cop.length / 10)) : 1) {
    const f = new Frame(ctx, cop[i][0], yR + p.parapet + 0.05, cop[i][1]);
    f.post('steel', 0, 0, -0.01, 0.03, 0.14); f.rod('steel', [0, 0, 0], [0, 0.85, 0], 0.018);
  }
  // roof drains with leaf guards in the low points along the parapet
  const gut = offsetSame(ring, s.wIn - 0.42), ge = edgesOf(gut);
  for (let i = 0; i < gut.length; i += L.tier.smooth ? Math.max(1, Math.round(gut.length / 8)) : 1) { const u = ge[i].len * 0.5, x = gut[i][0] + ge[i].tx * u, z = gut[i][1] + ge[i].tz * u; if (L.tier.smooth || ge[i].len > 5) { F0.post('steel', x, z, -0.01, 0.015, 0.34); F0.post('plantDark', x, z, 0, 0.1, 0.2, 'dome'); } }
  for (const t of taken) if (!t.open && t.hx < 4 && !(p.penthouse && t.x === C.x && t.z === C.z)) solids.push(obb(t.x, t.z, 0, Math.max(0.1, t.hx - 0.05), Math.max(0.1, t.hz - 0.05), 0, 2));
  return info(tip);
}

const spireSize = (m: Massing, p: Params, height: number, most: number) => { const H = height || clamp(m.topY * 0.2, 14, 72) * p.crownH; return { H, w: clamp(H * 0.032, 0.7, most) }; };
const spireFoot = (m: Massing, p: Params, height: number, most: number) => spireSize(m, p, height, most).w * 0.95 + 0.02;
function spire(ctx: Ctx, at: V3, m: Massing, p: Params, s: FacadeSpec, height: number, most = 1.9): number {
  const { H, w } = spireSize(m, p, height, most), f = new Frame(ctx, at[0], at[1], at[2]);
  const deco = s.style === 'artdeco' || s.style === 'postmodern';
  const mat = 'spire';
  f.box('concrete', -w * 0.95, w * 0.95, -0.01, 0.55, -w * 0.95, w * 0.95);
  let y = 0.55;
  if (deco) {
    for (const [k, h] of [[0.8, 0.09], [0.6, 0.08], [0.42, 0.07]]) {
      const q = w * k; f.box(s.pierMat, -q, q, y, y + H * h, -q, q, 0, 0.6);
      f.box('coping', -q - 0.05, q + 0.05, y + H * h, y + H * h + 0.08, -q - 0.05, q + 0.05);
      for (const a of [-1, 1]) for (const b of [-0.5, 0, 0.5]) {
        f.box('deco', a * q - 0.05, a * q + 0.05, y + 0.1, y + H * h - 0.1, b * q - 0.08, b * q + 0.08);
        f.box('deco', b * q - 0.08, b * q + 0.08, y + 0.1, y + H * h - 0.1, a * q - 0.05, a * q + 0.05);
      }
      y += H * h + 0.08;
    }
  } else {
    // eight gusset plates brace the mast foot
    f.post('steel', 0, 0, 0.55, 0.62, w * 1.7);
    for (let i = 0; i < 8; i++) { const g = f.sub(0, 0, 0, (i * Math.PI) / 4); ctxGusset(g, w * 0.42, w * 0.78, 0.6, 0.6 + H * 0.05); }
  }
  const N = 9, y0 = y;
  for (let i = 0; i < N; i++) {
    const a = y0 + ((H - y0) * i) / N, b = y0 + ((H - y0) * (i + 1)) / N;
    const d = lerp((deco ? 0.62 : 1) * w * 0.86, 0.07, Math.pow(i / N, 0.8));
    f.post(mat, 0, 0, a, b, d);
    f.post('steel', 0, 0, b - 0.05, b + 0.05, d + 0.07);
  }
  f.post('redLight', 0, 0, H, H + 0.34, 0.24, 'dome');
  const mid = y0 + (H - y0) * 0.5;
  for (const a of [0, Math.PI]) f.post('redLight', Math.cos(a) * w * 0.32, Math.sin(a) * w * 0.32, mid - 0.12, mid + 0.12, 0.2, 'dome');
  return at[1] + H;
}

function ctxGusset(f: Frame, r0: number, r1: number, y0: number, y1: number) {
  for (const s of [1, -1]) {
    const n = s * 0.02, a: V3 = [r0 - 0.06, y0, n], b: V3 = [r1, y0, n], c: V3 = [r0 + 0.02, y1, n], d: V3 = [r0 - 0.06, y1, n];
    if (s > 0) f.quad('steel', a, b, c, d); else f.quad('steel', b, a, d, c);
  }
  f.quad('steel', [r1, y0, 0.02], [r1, y0, -0.02], [r0 + 0.02, y1, -0.02], [r0 + 0.02, y1, 0.02]);
}

function waterTank(f: Frame): number {
  const R = 1.75, H = 3.6, leg = 2.5;
  for (const a of [-1, 1]) {
    f.box('steel', -1.9, 1.9, 0, 0.2, a * 1.15 - 0.1, a * 1.15 + 0.1);
    for (const b of [-1, 1]) f.rod('steel', [a * 1.15, 0.18, b * 1.15], [a * 1.15, leg, b * 1.15], 0.16);
  }
  for (const [a, b, c, d] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) {
    f.rod('steel', [a * 1.15, 0.3, b * 1.15], [c * 1.15, leg - 0.1, d * 1.15], 0.05);
    f.rod('steel', [c * 1.15, 0.3, d * 1.15], [a * 1.15, leg - 0.1, b * 1.15], 0.05);
    f.beam('steel', [a * 1.2, leg, b * 1.2], [c * 1.2, leg, d * 1.2], 0.12, 0.22);
  }
  for (let i = -3; i <= 3; i++) f.box('wood', i * 0.5 - 0.08, i * 0.5 + 0.08, leg + 0.1, leg + 0.24, -1.6, 1.6);
  const n = 40, w = (2 * Math.PI * R) / n;
  for (let i = 0; i < n; i++) f.sub(0, 0, 0, (i / n) * Math.PI * 2).box('tankWood', -w / 2 + 0.003, w / 2 - 0.003, leg + 0.24, leg + 0.24 + H, R - 0.06, R);
  f.post('tankWood', 0, 0, leg + 0.24, leg + 0.3, R * 2 - 0.08);
  for (let i = 0; i < 9; i++) { const y = leg + 0.5 + Math.pow(i / 8, 1.25) * (H - 0.5); f.post('steel', 0, 0, y, y + 0.03, R * 2 + 0.03); }
  f.post('flash', 0, 0, leg + 0.24 + H, leg + 0.24 + H + 1.15, R * 2 + 0.35, 'cone');
  f.post('steel', 0, 0, leg + H + 1.25, leg + H + 1.6, 0.1);
  f.rod('plant', [0, 0, 0], [0, leg + 0.24, 0], 0.18);
  ladder(f.sub(0, 0, R), 0.1, leg + H + 0.2, 0.16);
  return f.y + leg + H + 1.7;
}

function antennas(f: Frame): number {
  const H = 9, q = 0.32;
  f.box('concrete', -0.6, 0.6, -0.01, 0.2, -0.6, 0.6);
  const c = [[-q, -q], [q, -q], [q, q], [-q, q]];
  const at = (i: number, y: number): V3 => { const k = lerp(1, 0.45, y / H); return [c[i % 4][0] * k, 0.18 + y, c[i % 4][1] * k]; };
  const K = 9;
  for (let k = 0; k < K; k++) for (let i = 0; i < 4; i++) {
    const a = (k * H) / K, b = ((k + 1) * H) / K;
    f.rod('mast', at(i, a), at(i, b), 0.05);
    f.rod('mast', at(i, b), at(i + 1, b), 0.026);
    f.rod('mast', at(i + (k % 2), a), at(i + 1 - (k % 2), b), 0.022);
  }
  f.rod('mast', [0, H, 0], [0, H + 4.2, 0], 0.06);
  f.post('redLight', 0, 0, H + 4.15, H + 4.4, 0.17, 'dome');
  for (const [a, y, r] of [[0.6, 4.2, 0.5], [2.7, 5.6, 0.36], [4.4, 3.1, 0.42]]) {
    const g = f.sub(0, 0, 0, a);
    g.rod('mast', [0, y, 0.12], [0, y, 0.55], 0.06);
    const o = g.p(0, y, 0.62), cx = f.ctx;
    cx.b('plant', 'dome').push(cx.floor, o[0], o[1], o[2], g.tx * r * 2, 0, g.tz * r * 2, 0, r * 2, 0, g.nx * 0.24, 0, g.nz * 0.24, -1, 0.4, 0, 0);
  }
  for (const [t, n, h] of [[-0.5, 0.45, 3.4], [0.52, 0.4, 2.6], [0.45, -0.5, 4]]) { f.rod('mast', [t, 0.18, n], [t, h, n], 0.035); f.post('mast', t, n, 0.18, 0.5, 0.09, 'tube'); }
  return f.y + H + 4.4;
}

/** Wedge crown: facade grid runs up into a sloping standing-seam roof, closed on every side. */
function slopedCrown(ctx: Ctx, m: Massing, p: Params, s: FacadeSpec, L: Level): number {
  const ring = L.top, yR = L.y1, N = m.N, b = bounds(ring);
  const Hc = clamp((b.z1 - b.z0) * 0.42, 5, 19), low = Math.max(1.1, p.parapet);
  const plane = (_x: number, z: number) => yR + low + (Hc * (b.z1 - z)) / (b.z1 - b.z0);
  ctx.floor = N; ctx.lit = -1;
  const lens = edgesOf(ring).map((e) => e.len);
  const wall = s.wall === 'spandrel' ? 'spandrel' : s.wall;
  const F = new EdgeFrame();
  const n = ring.length;
  const cs = L.tier.smooth ? null : cornerSizes(ring, s, lens);
  const cap = 0.02;
  for (let i = 0; i < n; i++) {
    const a = ring[i], c = ring[(i + 1) % n];
    if (cs) {
      const sec = (wi: number, wo: number) => cornerSection(ring[(i + n - 1) % n], a, c, cs[i], wi, wo);
      const q = sec(s.wIn, s.cornerOut);
      ctx.prism(s.wall === 'spandrel' ? 'panel' : s.wall, q, yR, q, q.map((v) => plane(v[0], v[1]) - cap), 'none', 0, 1);
    }
    F.set(a, c, a, c, yR, 1);
    const sA = cs ? cs[i] : 0, sB = cs ? cs[(i + 1) % n] : 0, use = F.len - sA - sB;
    const k = L.tier.smooth ? 1 : bayCount(L.cellScale * edgesOf(L.tier.pts)[i].len - sA - sB, p.mullionSpacing, s.majorEvery);
    const cw = use / k;
    for (let j = 0; j < k; j++) {
      const P = F.pt(sA + cw * j, 0, s.spOut), Q = F.pt(sA + cw * (j + 1), 0, s.spOut);
      const p1 = plane(P[0], P[2]) - cap, q1 = plane(Q[0], Q[2]) - cap;
      // storey-high cladding panels, the top one cut to the slope
      const rows = Math.max(1, Math.ceil((Math.max(p1, q1) - yR) / 2.1));
      for (let r = 0; r < rows; r++) {
        const y0 = yR + r * 2.1, y1 = y0 + 2.1;
        if (y0 >= Math.max(p1, q1) - 0.01) break;
        ctx.quad(wall, [P[0], Math.min(y0, p1), P[2]], [Q[0], Math.min(y0, q1), Q[2]], [Q[0], Math.min(y1, q1), Q[2]], [P[0], Math.min(y1, p1), P[2]], 0, 0);
      }
    }
    for (let j = 0; j <= k; j++) {
      if (L.tier.smooth && j === k) continue;
      const u = sA + cw * j;
      if (L.tier.smooth) F.vertex(ring, ring, i, yR, 1);
      const uu = L.tier.smooth ? 0.5 : u;
      const major = s.majorEvery > 0 && j % s.majorEvery === 0 && j > 0 && j < k;
      const jw = (s.solid * cw) / 2;
      const o = F.pt(uu, 0, 0), h = plane(o[0], o[2]) - yR - 0.03;
      if (s.solid > 0 && (s.pierProud || major)) {
        const q = s.pierProud ? jw : jw * 0.72;
        F.box(ctx, s.pierMat, uu - (j === 0 && !L.tier.smooth ? 0 : q), uu + (j === k ? 0 : q), 0, h, -0.06, major ? s.majorOut : s.pierOut, 0, 0);
      } else if (s.solid === 0) F.box(ctx, 'frame', uu - s.mullW / 2, uu + s.mullW / 2, 0, h, -0.06, s.mullOut, 0, 0);
      if (L.tier.smooth) F.set(a, c, a, c, yR, 1);
    }
  }
  // roof plane with an eaves fascia all round
  const out = s.maxOut + 0.1;
  const eav = offsetSame(ring, out);
  ctx.poly('metalRoof', eav, [], (x, z) => plane(x, z) + 0.12, true);
  ctx.poly('coping', eav, [], (x, z) => plane(x, z) - 0.06, false);
  ctx.prism('coping', eav, eav.map((q) => plane(q[0], q[1]) - 0.06), eav, eav.map((q) => plane(q[0], q[1]) + 0.12));
  for (let i = 0; i < n; i++) {
    const a = eav[i], c = eav[(i + 1) % n];
    ctx.strut('coping', [a[0], plane(a[0], a[1]) + 0.13, a[1]], [c[0], plane(c[0], c[1]) + 0.13, c[1]], 0.11, 0.16, 'box');
  }
  // standing seams, clipped to the outline by scanline
  const eb = bounds(eav);
  for (let x = eb.x0 + 0.35; x < eb.x1 - 0.2; x += 0.55) {
    const hits: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = eav[i], c = eav[(i + 1) % n];
      if ((a[0] <= x) !== (c[0] <= x)) hits.push(a[1] + ((c[1] - a[1]) * (x - a[0])) / (c[0] - a[0]));
    }
    hits.sort((q, w) => q - w);
    for (let k = 0; k + 1 < hits.length; k += 2) {
      const z0 = hits[k] + 0.1, z1 = hits[k + 1] - 0.1;
      if (z1 - z0 > 0.4) ctx.strut('metalRoof', [x, plane(x, z0) + 0.145, z0], [x, plane(x, z1) + 0.145, z1], 0.05, 0.022, 'box');
    }
  }
  let tip = plane(0, b.z0) + 0.2;
  const ridge = offsetSame(ring, -2.2);
  let back: Pt = ridge[0];
  for (const q of ridge) if (q[1] < back[1]) back = q;
  const bx = L.tier.smooth || p.shape === 'triangle' ? back[0] : (b.x0 + b.x1) / 2;
  const mount = (x: number, z: number): V3 => {
    const f = new Frame(ctx, x, 0, z), y = plane(x, z);
    f.box('flash', -1.15, 1.15, plane(x, z + 1.15) - 0.1, plane(x, z - 1.15) + 0.4, -1.15, 1.15);
    return [x, plane(x, z - 1.15) + 0.4 + 0 * y, z];
  };
  if (p.spire) tip = Math.max(tip, spire(ctx, mount(bx, back[1] + 0.6), m, p, s, 0));
  if (p.antenna) tip = Math.max(tip, antennas(new Frame(ctx, ...mount(bx + (p.spire ? 4.5 : 0), back[1] + 0.6))));
  return tip;
}
