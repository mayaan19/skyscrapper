import type { Params } from '../state/params';
import type { Core, Massing } from '../core/massing';
import { corePlan, DOOR_H, DOOR_W, stairSegs, type CoreSys, type Seg, type Well } from '../core/vertical';
import { Frame, type Ctx, type V3 } from './sink';

/** Structural core of one storey. Outer walls go to `out` (visible from the street), everything else to `inn`. */
export function buildCore(out: Ctx, inn: Ctx, s: CoreSys, c: Core, i: number, y0: number, y1: number, mat: string, p: Params) {
  const h = y1 - y0, q = corePlan(s, c, i, h);
  const fo = new Frame(out, s.x, y0, s.z, 1, 0), f = new Frame(inn, s.x, y0, s.z, 1, 0);
  for (const w of q.walls) (w.outer ? fo : f).box(w.outer ? mat : 'coreIn', w.x0, w.x1, w.y0, w.y1, w.z0, w.z1);
  // lined reveals of the lift lobby mouths
  for (const sd of [-1, 1]) {
    const a = sd > 0 ? c.hx - 0.26 : -c.hx - 0.012, b = sd > 0 ? c.hx + 0.012 : -c.hx + 0.26;
    f.box('trim', a, b, 0, q.lobbyH, s.b1 - 0.004, s.b1 + 0.03); f.box('trim', a, b, 0, q.lobbyH, s.a1 - 0.03, s.a1 + 0.004); f.box('trim', a, b, q.lobbyH - 0.03, q.lobbyH + 0.004, s.b1 + 0.03, s.a1 - 0.03);
  }
  // guide rails, brackets and light strips inside the shafts
  for (const l of q.lifts) {
    const zc = (l.z0 + l.z1) / 2;
    for (const e of [-1, 1]) { f.box('steel', l.x + e * (l.hw - 0.09) - 0.008, l.x + e * (l.hw - 0.09) + 0.008, 0, h + 0.34, zc - 0.045, zc + 0.045); f.box('steel', l.x + e * (l.hw - 0.02) - 0.02, l.x + e * (l.hw - 0.02) + 0.02, h * 0.5, h * 0.5 + 0.1, zc - 0.12, zc + 0.12); }
    f.box('trim', l.x - l.hw, l.x + l.hw, h * 0.98, h * 0.98 + 0.07, l.out < 0 ? l.z1 - 0.08 : l.z0, l.out < 0 ? l.z1 : l.z0 + 0.08);
    f.box('shaftGlow', l.x - 0.02, l.x + 0.02, h * 0.3, h * 0.6, l.out < 0 ? l.z1 - 0.03 : l.z0 + 0.005, l.out < 0 ? l.z1 - 0.005 : l.z0 + 0.03);
  }
  void p;
  return q;
}

type StairLook = { tread: string; riser: string | null; stringer: string; rail: string; bal: 'bars' | 'glass' | 'rods' | 'solid'; soffit: string };
export function stairLook(p: Params, main: boolean): StairLook {
  const rail = { steel: 'steelI', black: 'metalB', brass: 'brass', oak: 'woodA' }[p.railMat], tread = { terrazzo: 'terrazzoI', concrete: 'concreteI', oak: 'woodA', marble: 'marbleW', steel: 'grateI' }[p.stairMat];
  if (!main) return { tread: 'concreteI', riser: 'concreteI', stringer: 'concreteI', rail: 'metalB', bal: 'bars', soffit: 'concreteI' };
  switch (p.stairType) {
    case 'concrete': return { tread, riser: 'concreteI', stringer: 'concreteI', rail, bal: 'bars', soffit: 'concreteI' };
    case 'glass': return { tread, riser: null, stringer: 'steelI', rail, bal: 'glass', soffit: 'metalW' };
    case 'curved': return { tread, riser: 'marbleW', stringer: 'plasterI', rail, bal: 'rods', soffit: 'plasterI' };
    case 'industrial': return { tread: 'grateI', riser: null, stringer: 'metalB', rail, bal: 'bars', soffit: 'metalB' };
    default: return { tread, riser: tread, stringer: 'metalW', rail, bal: 'bars', soffit: 'plasterI' };
  }
}

/** One storey of a stairwell with real treads, risers, nosings, stringers, landings, balustrades and wall rails. */
export function buildStair(ctx: Ctx, s: CoreSys, w: Well, y0: number, h: number, p: Params, below?: number) {
  const f = new Frame(ctx, s.x, y0, s.z, 1, 0), L = stairLook(p, w.main), segs = stairSegs(w, h, w.main && p.stairType === 'curved', below), T = 0.045;
  const zm = (w.z0 + w.z1) / 2;
  const post = (x: number, z: number, y: number, H = 1.0) => f.rod(L.rail, [x, y, z], [x, y + H, z], 0.034);
  const nosing = (g: Seg, x: number, y: number) => f.box('nosingI', x - 0.004 + (g.dir > 0 ? 0 : -0.028), x + 0.028 + (g.dir > 0 ? 0 : -0.024), y - 0.012, y + 0.0035, g.z0 + 0.05, g.z1 - 0.05);
  for (const g of segs) {
    if (g.k === 'flat') {
      const yy = g.y0, door = g.y0 === 0;
      f.box(L.tread, g.x0, g.x1, yy - 0.05, yy + (door ? 0.012 : 0), g.z0, g.z1); f.box(L.soffit, g.x0, g.x1, yy - 0.2, yy - 0.05, g.z0, g.z1);
      if (!door && g.dir > 0) { f.rod(L.rail, [g.x0 + 0.05, yy + 0.95, w.z0 + 0.07], [g.x1 - 0.07, yy + 0.95, w.z0 + 0.07], 0.042); f.rod(L.rail, [g.x1 - 0.07, yy + 0.95, w.z0 + 0.07], [g.x1 - 0.07, yy + 0.95, w.z1 - 0.07], 0.042); f.rod(L.rail, [g.x1 - 0.07, yy + 0.95, w.z1 - 0.07], [g.x0 + 0.05, yy + 0.95, w.z1 - 0.07], 0.042); }
      if (w.main && p.stairType === 'industrial' && !door) f.box('metalB', g.x0, g.x0 + 0.06, yy - 0.24, yy, g.z0, g.z1);
      continue;
    }
    if (g.k === 'turn') {
      // winder treads fanning around the newel
      const R = w.z1 - zm, n = g.n, r = (g.y1 - g.y0) / n, dep = g.x1 - g.x0, prev: V3[] = [];
      const at = (a: number, k: number): [number, number] => { const cx = Math.cos(a), cz = Math.sin(a), q = Math.min(dep / Math.max(1e-4, cx), R / Math.max(1e-4, Math.abs(cz))); return [g.x0 + cx * q * k, zm + cz * q * k]; };
      for (let i = 0; i < n; i++) {
        const a0 = -Math.PI / 2 + (i / n) * Math.PI, a1 = a0 + Math.PI / n, y = g.y0 + r * (i + 1), am = (a0 + a1) / 2;
        const o0 = at(a0, 1), o1 = at(a1, 1), i0: [number, number] = [g.x0 + Math.cos(a0) * 0.06, zm + Math.sin(a0) * 0.06], i1: [number, number] = [g.x0 + Math.cos(a1) * 0.06, zm + Math.sin(a1) * 0.06];
        const corner = (Math.abs(o0[0] - g.x1) < 1e-3) !== (Math.abs(o1[0] - g.x1) < 1e-3) ? [[g.x1, a0 < -0.01 ? w.z0 : w.z1] as [number, number]] : [];
        const ring = [i0, o0, ...corner, o1, i1].map(([x, z]) => f.xz(x, z)).reverse();
        ctx.prism(L.tread, ring, y0 + y - T, ring, y0 + y, 'both'); const sr = ring; ctx.prism(L.soffit, sr, y0 + y - T - 0.17, sr, y0 + y - T, 'both');
        f.quad(L.riser ?? L.tread, [i0[0], y - r - T, i0[1]], [o0[0], y - r - T, o0[1]], [o0[0], y, o0[1]], [i0[0], y, i0[1]]); f.quad(L.riser ?? L.tread, [o0[0], y - r - T, o0[1]], [i0[0], y - r - T, i0[1]], [i0[0], y, i0[1]], [o0[0], y, o0[1]]);
        const hr = (a: number): V3 => { const q = at(a, 1), k = 1 - 0.07 / Math.hypot(q[0] - g.x0, q[1] - zm); return [g.x0 + (q[0] - g.x0) * k, y + 0.9, zm + (q[1] - zm) * k]; };
        prev.push(hr(am));
      }
      for (let i = 0; i + 1 < prev.length; i++) f.rod(L.rail, prev[i], prev[i + 1], 0.044);
      f.post(L.rail, g.x0 + 0.01, zm, g.y0 - 0.2, g.y1 + 1.05, 0.11, 'cyl');
      continue;
    }
    // straight flight
    const n = g.n, r = (g.y1 - g.y0) / n, go = (g.x1 - g.x0) / Math.max(1, n - (Math.abs(g.x1 - g.x0) / 0.3 > n - 0.5 ? 0 : 1)), X = (k: number) => (g.dir > 0 ? g.x0 + go * k : g.x1 - go * k);
    const inZ = g.z0 > zm - 0.2 ? g.z0 : g.z1, outZ = g.z0 > zm - 0.2 ? g.z1 : g.z0, sg = inZ < outZ ? 1 : -1;
    for (let k = 0; k < n; k++) {
      const y = g.y0 + r * (k + 1), xa = X(k), xb = X(k + 1), last = Math.abs(xb - xa) < 0.01 || (g.dir > 0 ? xa >= g.x1 - 0.01 : xa <= g.x0 + 0.01);
      if (L.riser) f.box(L.riser, Math.min(xa, xa + g.dir * 0.02), Math.max(xa, xa + g.dir * 0.02), y - r - 0.01, y - T, g.z0 + 0.02, g.z1 - 0.02);
      if (!last) { f.box(L.tread, Math.min(xa - g.dir * 0.022, xb), Math.max(xa - g.dir * 0.022, xb), y - T, y, g.z0 + 0.02, g.z1 - 0.02); nosing(g, xa - g.dir * 0.015, y); }
    }
    // sloped waist slab or steel stringers
    const xs = g.dir > 0 ? g.x0 : g.x1, xe = g.dir > 0 ? g.x1 : g.x0, a: V3 = [xs, g.y0, 0], b: V3 = [xe, g.y1 - r * (n * go > Math.abs(xe - xs) + 0.02 ? 1 : 0), 0];
    if (L.riser) { const z0 = g.z0 + 0.02, z1 = g.z1 - 0.02, d = 0.19, P = (q: V3, dy: number, z: number): V3 => [q[0], q[1] + dy, z]; const ord = g.dir > 0; const quad = (A: V3, B: V3, C: V3, D: V3) => (ord ? f.quad(L.soffit, A, B, C, D) : f.quad(L.soffit, B, A, D, C)); quad(P(a, -d, z1), P(b, -d, z1), P(b, 0.02, z1), P(a, 0.02, z1)); quad(P(b, -d, z0), P(a, -d, z0), P(a, 0.02, z0), P(b, 0.02, z0)); quad(P(a, -d, z0), P(b, -d, z0), P(b, -d, z1), P(a, -d, z1)); }
    for (const z of [g.z0 + 0.015, g.z1 - 0.015]) f.beam(L.stringer, [a[0], a[1] + 0.02, z], [b[0], b[1] + 0.02, z], 0.026, L.riser ? 0.2 : 0.28);
    // rails: wall side and well side
    const rr = (z: number, H: number, d: number) => f.rod(L.rail, [a[0], a[1] + H + r * 0.5, z], [b[0], b[1] + H + r * 0.5, z], d);
    rr(outZ - sg * 0.07, 0.92, 0.042); for (let k = 1; k < 4; k++) { const t = k / 4, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t + 0.92 + r * 0.5; f.rod(L.rail, [x, y, outZ - sg * 0.07], [x, y - 0.05, outZ - sg * 0.004], 0.014); }
    const zi = inZ + sg * 0.05; rr(zi, 1.0, 0.05); post(a[0] + g.dir * 0.03, zi, a[1] + 0.02, 1.08); post(b[0] - g.dir * 0.03, zi, b[1] + 0.02, 1.08);
    if (L.bal === 'glass') { const A = (q: V3, H: number, z: number): V3 => [q[0], q[1] + H, z]; for (const q of [0.006, -0.006]) { const z = zi + q; if (q > 0) f.quad('glassI', A(a, 0.1, z), A(b, 0.1, z), A(b, 0.98, z), A(a, 0.98, z)); else f.quad('glassI', A(b, 0.1, z), A(a, 0.1, z), A(a, 0.98, z), A(b, 0.98, z)); } } else if (L.bal === 'rods') { for (const H of [0.25, 0.45, 0.65, 0.84]) rr(zi, H, 0.014); } else { const m = Math.round(Math.abs(b[0] - a[0]) / 0.125); for (let k = 1; k < m; k++) { const t = k / m, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t + r * 0.5; f.box(L.rail, x - 0.006, x + 0.006, y + 0.06, y + 1.0, zi - 0.006, zi + 0.006); } rr(zi, 0.08, 0.02); }
  }
  // bulkhead lights, exit sign and storey number
  f.box('metalW', w.x0 + 0.5, w.x0 + 1.0, h - 0.62, h - 0.56, w.z0 + 0.005, w.z0 + 0.12); f.box('stairGlow', w.x0 + 0.52, w.x0 + 0.98, h - 0.632, h - 0.62, w.z0 + 0.015, w.z0 + 0.11);
  f.box('metalW', w.x1 - 0.1, w.x1 - 0.005, h * 0.5 + 1.95, h * 0.5 + 2.02, zm - 0.3, zm + 0.3); f.box('stairGlow', w.x1 - 0.09, w.x1 - 0.015, h * 0.5 + 1.938, h * 0.5 + 1.95, zm - 0.28, zm + 0.28);
}

/** Landing surrounds and doors, as interior materials so that they take the light of their floor. */
export const LANDING_MAT: Record<Params['liftMat'], string> = { steel: 'steelI', bronze: 'bronzeI', black: 'metalB', white: 'metalW' };
/** Lift landing surround: jambs, sill, transom panel for the position display and call plate. Leaves are animated by the lift system. */
export function buildLanding(ctx: Ctx, s: CoreSys, l: CoreSys['shafts'][number], y0: number, h: number, mat: string) {
  const f = new Frame(ctx, s.x, y0, s.z, 1, 0), dh = Math.min(DOOR_H, h - 0.35), w = DOOR_W + (l.service ? 0.4 : 0), o = l.out, F = l.face;
  const box = (m: string, x0: number, x1: number, a: number, b: number, n0: number, n1: number) => f.box(m, x0, x1, a, b, F + Math.min(o * n0, o * n1), F + Math.max(o * n0, o * n1));
  for (const e of [-1, 1]) { const x = l.x + e * (w / 2); box(mat, Math.min(x, x + e * 0.11), Math.max(x, x + e * 0.11), 0, dh + 0.12, -0.2, 0.028); }
  box(mat, l.x - w / 2, l.x + w / 2, dh, dh + 0.12, -0.2, 0.028); box('steelI', l.x - w / 2, l.x + w / 2, -0.012, 0.008, -0.25, 0.0);
  box('plasB', l.x - 0.17, l.x + 0.17, dh + 0.17, dh + 0.33, 0, 0.022);
  if (!l.service) { const x = l.x + (w / 2 + 0.34); box(mat, x - 0.06, x + 0.06, 0.95, 1.35, 0, 0.012); for (const y of [1.1, 1.2]) { box('chrome', x - 0.022, x + 0.022, y - 0.022, y + 0.022, 0.012, 0.018); box('glowW', x - 0.014, x + 0.014, y - 0.014, y + 0.014, 0.018, 0.0195); } }
}

export function coreLevels(m: Massing) { return m.levels.map((l) => l.core); }
