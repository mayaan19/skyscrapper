import { ASSETS } from '../assets/library';
import type { FacadeSpec } from '../build/spec';
import { SLAB_T, type Level, type Massing } from '../core/massing';
import { bounds, edgeOf, offsetClean, offsetSame, sdf, xform, type Pt } from '../core/poly';
import { clamp, Rng } from '../core/rng';
import { corePlan, type CorePlan } from '../core/vertical';
import type { FloorType } from '../state/options';
import type { Params } from '../state/params';
import type { Theme } from './program';

/** Oriented box in plan. Local x = (c, -s), local z = (s, c), the same convention as a rotation about +y. */
export interface Obb { x: number; z: number; hx: number; hz: number; c: number; s: number; y0: number; y1: number }
export interface Place { a: string; v: number; x: number; y: number; z: number; r: number; t: number; room: number; on?: number }
export interface Op { u0: number; u1: number; h: number }
export interface WallP { a: Pt; b: Pt; bt: Pt; th: number; h: number; mat: string; glass: boolean; ops: Op[]; tone: number }
export interface DoorP { x: number; z: number; r: number; type: string; open: number; swing: number; w: number; h: number; lock?: boolean }
export interface LightP { x: number; y: number; z: number; c: [number, number, number]; p: number; r: number }
export interface RoomP { kind: string; name: string; poly: Pt[]; floor: string; tone: number }
export interface FloorPlan {
  i: number; type: FloorType; y: number; h: number; ceilH: number; outline: Pt[]; outlineTop: Pt[];
  rooms: RoomP[]; walls: WallP[]; doors: DoorP[]; places: Place[]; lights: LightP[]; solids: Obb[]; core: CorePlan; theme: Theme;
  cx: number; cz: number; inside: (x: number, z: number) => number; area: number;
}

export const obb = (x: number, z: number, r: number, hx: number, hz: number, y0 = 0, y1 = 2): Obb => ({ x, z, hx, hz, c: Math.cos(r), s: Math.sin(r), y0, y1 });
export function hit(a: Obb, b: Obb, e = 0.012): boolean {
  const dx = b.x - a.x, dz = b.z - a.z, R = Math.abs(a.hx) + a.hz + b.hx + b.hz;
  if (Math.abs(dx) > R || Math.abs(dz) > R) return false;
  const c = a.c * b.c + a.s * b.s, s = a.c * b.s - a.s * b.c, C = Math.abs(c), S = Math.abs(s);
  if (Math.abs(dx * a.c - dz * a.s) > a.hx + b.hx * C + b.hz * S - e) return false;
  if (Math.abs(dx * a.s + dz * a.c) > a.hz + b.hx * S + b.hz * C - e) return false;
  if (Math.abs(dx * b.c - dz * b.s) > b.hx + a.hx * C + a.hz * S - e) return false;
  return Math.abs(dx * b.s + dz * b.c) <= b.hz + a.hx * S + a.hz * C - e;
}
export const inObb = (o: Obb, x: number, z: number, m = 0) => { const dx = x - o.x, dz = z - o.z; return Math.abs(dx * o.c - dz * o.s) < o.hx + m && Math.abs(dx * o.s + dz * o.c) < o.hz + m; };

/** Real footprints of variants that differ from the nominal asset size. */
export function dims(a: string, v: number): [number, number, number] {
  const d = ASSETS[a];
  if (a === 'tableConf') return [[2.4, 3.6, 5.4][v % 3], [1.1, 1.3, 1.5][v % 3], d.h];
  if (a === 'diningTable' && v % 4 === 2) return [1.9, 0.85, d.h];
  return [d.w, d.d, d.h];
}

/** Bilinear distance field of one tier outline: constant cost however many facade bays a curved plan has. */
class Field {
  private d: Float32Array; private n: number; private x0: number; private z0: number; private q = 0.45;
  constructor(pts: Pt[]) {
    const b = bounds(pts), S = Math.max(b.x1 - b.x0, b.z1 - b.z0) + 4;
    this.x0 = b.x0 - 2; this.z0 = b.z0 - 2; this.n = Math.ceil(S / this.q) + 1; this.d = new Float32Array(this.n * this.n);
    for (let j = 0; j < this.n; j++) for (let i = 0; i < this.n; i++) this.d[j * this.n + i] = sdf(pts, this.x0 + i * this.q, this.z0 + j * this.q);
  }
  at(x: number, z: number) {
    const u = clamp((x - this.x0) / this.q, 0, this.n - 1.001), v = clamp((z - this.z0) / this.q, 0, this.n - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * this.n + i, d = this.d;
    return (d[o] * (1 - a) + d[o + 1] * a) * (1 - b) + (d[o + this.n] * (1 - a) + d[o + this.n + 1] * a) * b;
  }
}
const fields = new WeakMap<Pt[], Field>();
const fieldOf = (p: Pt[]) => { let f = fields.get(p); if (!f) fields.set(p, (f = new Field(p))); return f; };

/** Metres inside the inner facade face, valid at floor and ceiling even for leaning or twisting walls. */
export function insideOf(m: Massing, L: Level, wIn: number): (x: number, z: number) => number {
  const f = fieldOf(L.tier.pts), [px, pz] = m.pivot;
  const at = (x: number, z: number, s: number, r: number) => { const c = Math.cos(r), k = Math.sin(r), dx = x - px, dz = z - pz; return f.at(px + (dx * c - dz * k) / s, pz + (dx * k + dz * c) / s) * s; };
  const same = Math.abs(L.sB - L.sT) < 1e-5 && Math.abs(L.rB - L.rT) < 1e-5;
  return (x, z) => (same ? at(x, z, L.sB, L.rB) : Math.min(at(x, z, L.sB, L.rB), at(x, z, L.sT, L.rT))) + wIn - 0.03;
}

export interface Fr { x: number; z: number; tx: number; tz: number; nx: number; nz: number }
/** A room slice between the corridor line and the facade. `f` sits on the corridor side looking at the window. */
export interface Cell { ip: Pt[]; op: Pt[]; top: [Pt, Pt]; poly: Pt[]; f: Fr; w: number; t0: number; t1: number; d: number; corner: boolean; edge: number }

const CELL = 3;

export class Planner {
  readonly rng: Rng;
  readonly L: Level; readonly p: Params; readonly m: Massing; readonly spec: FacadeSpec; readonly theme: Theme;
  readonly plan: FloorPlan;
  readonly smooth: boolean;
  readonly cx: number; readonly cz: number;
  outline: Pt[]; outlineTop: Pt[];
  inside: (x: number, z: number) => number;
  /** clear depth between core and facade along the shortest side */
  depth: number;
  /** deepest band of rooms along the facade that still leaves a corridor */
  band: number;
  room = 0;
  /** furniture group behind an obstacle and behind every placed object, so that groups can be taken out as a whole */
  readonly owner = new Map<Obb, number>();
  private groupOf: number[] = [];
  private groups = 0;
  private current = 0;
  private hash = new Map<number, { o: Obb; keep: boolean }[]>();
  private parts = new Set<string>();

  constructor(p: Params, m: Massing, spec: FacadeSpec, i: number, type: FloorType, theme: Theme, seed: number, lobby?: { line: Pt[]; h: number }) {
    const L = m.levels[i];
    this.p = p; this.m = m; this.L = L; this.spec = spec; this.theme = theme; this.rng = new Rng(seed);
    this.cx = L.core.x; this.cz = L.core.z;
    this.smooth = L.tier.smooth && !lobby;
    const S = Math.min(p.spandrel, L.h - 1.3), h = lobby ? lobby.h : L.h - SLAB_T;
    if (lobby) { this.outline = this.outlineTop = lobby.line; this.inside = (x, z) => sdf(lobby.line, x, z) - 0.16; } else {
      this.outline = offsetSame(L.bot, spec.wIn - 0.02); this.outlineTop = offsetSame(L.top, spec.wIn - 0.02); this.inside = insideOf(m, L, spec.wIn);
    }
    const head = spec.type === 'full' ? Math.max(0.44, S * 0.68) : 0.5;
    const ceilH = lobby ? h : theme.ceil === 'cOpen' ? h : Math.max(2.4, Math.min(h - 0.42, L.h - head - 0.03));
    const core = corePlan(m.sys, L.core, i, h);
    let dep = 1e9; for (let k = 0; k < 24; k++) { const a = (k / 24) * 6.2832, dx = Math.sin(a), dz = Math.cos(a); let t = 0; while (t < 80 && this.inside(this.cx + dx * t, this.cz + dz * t) > 0) t += 0.5; const c = Math.min(core.hx / Math.max(1e-4, Math.abs(dx)), core.hz / Math.max(1e-4, Math.abs(dz))); dep = Math.min(dep, t - c); }
    this.depth = dep; this.band = dep - 3.1;
    if (!lobby && ['L', 'U', 'T'].includes(p.shape)) {
      // wings are wide enough for rooms even where the core stands close to the facade
      const q = bounds(this.outline); let wing = 0; for (let x = q.x0; x < q.x1; x += 1.5) for (let z = q.z0; z < q.z1; z += 1.5) wing = Math.max(wing, this.inside(x, z));
      this.band = Math.max(this.band, Math.min(6, wing - 2));
    }
    this.plan = { i, type, y: L.y0, h, ceilH, outline: this.outline, outlineTop: this.outlineTop, rooms: [], walls: [], doors: [], places: [], lights: [], solids: [], core, theme, cx: this.cx, cz: this.cz, inside: this.inside, area: 0 };
    // structure first: everything else has to respect it
    const tower = m.tiers.find((t) => !t.podium)!;
    const cols = L.tier.podium ? [...L.tier.cols, ...tower.cols] : L.tier.cols;
    const b = xform(cols, L.sB, L.rB, m.pivot), t = xform(cols, L.sT, L.rT, m.pivot), r = (lobby ? m.r0 + 0.13 : L.rCol + 0.02);
    b.forEach((q, k) => { const w = Math.hypot(q[0] - t[k][0], q[1] - t[k][1]); this.solid(obb((q[0] + t[k][0]) / 2, (q[1] + t[k][1]) / 2, w > 0.02 ? Math.atan2(t[k][0] - q[0], t[k][1] - q[1]) : 0, r, r + w / 2, 0, 9)); });
    for (const w of core.walls) this.plan.solids.push({ x: this.cx + (w.x0 + w.x1) / 2, z: this.cz + (w.z0 + w.z1) / 2, hx: (w.x1 - w.x0) / 2, hz: (w.z1 - w.z0) / 2, c: 1, s: 0, y0: w.y0, y1: w.y1 });
    // doors and lift lobby mouths stay clear
    for (const d of core.doors) { const zz = Math.abs(d.z) > core.hz - 0.3 ? Math.sign(d.z) : 0; if (zz) this.keep(this.cx + d.x, this.cz + zz * (core.hz + 0.75), 0, d.w / 2 + 0.25, 0.75); }
    if (core.walls.some((w) => w.outer && w.x1 - w.x0 > 1)) for (const o of [-1, 1]) this.keep(this.cx + o * (core.hx + 0.9), this.cz + m.sys.zc, 0, 0.9, m.sys.w + 0.1);
    for (const w of m.sys.wells) if (!w.main && i <= w.top) this.keep(this.cx + w.doorX, this.cz + core.hz + 0.75, 0, 0.8, 0.75);
    this.plan.rooms.push({ kind: 'open', name: '', poly: this.outline, floor: theme.floor, tone: 0 });
  }

  // ---- occupancy -----------------------------------------------------------------------------------------
  private cells(o: Obb, fn: (k: number) => void) {
    const ex = Math.abs(o.hx * o.c) + Math.abs(o.hz * o.s), ez = Math.abs(o.hx * o.s) + Math.abs(o.hz * o.c);
    for (let i = Math.floor((o.x - ex) / CELL); i <= Math.floor((o.x + ex) / CELL); i++) for (let j = Math.floor((o.z - ez) / CELL); j <= Math.floor((o.z + ez) / CELL); j++) fn((i + 200) * 512 + j + 200);
  }
  private reg(o: Obb, keep: boolean) { const e = { o, keep }; this.cells(o, (k) => { const l = this.hash.get(k); if (l) l.push(e); else this.hash.set(k, [e]); }); }
  /** Physical obstacle: blocks planning and the player. */
  solid(o: Obb) { this.reg(o, false); this.plan.solids.push(o); }
  /** Zone that must stay walkable. */
  keep(x: number, z: number, r: number, hx: number, hz: number) { this.reg(obb(x, z, r, hx, hz), true); }
  coreGap(o: Obb): number {
    const C = this.plan.core; let g = 1e9;
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1], [0, 0]]) { const x = o.x + a * o.hx * o.c + b * o.hz * o.s - this.cx, z = o.z - a * o.hx * o.s + b * o.hz * o.c - this.cz; g = Math.min(g, Math.hypot(Math.max(0, Math.abs(x) - C.hx), Math.max(0, Math.abs(z) - C.hz)) - (Math.abs(x) < C.hx && Math.abs(z) < C.hz ? 1 : 0)); }
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) if (inObb(o, this.cx + a * C.hx, this.cz + b * C.hz)) return -1;
    return g;
  }
  free(o: Obb, wall = 0.2, core = 1.45, keep = true, inCore = false): boolean {
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (this.inside(o.x + a * o.hx * o.c + b * o.hz * o.s, o.z - a * o.hx * o.s + b * o.hz * o.c) < wall) return false;
    if (!inCore && this.coreGap(o) < core) return false;
    let ok = true;
    this.cells(o, (k) => { if (ok) for (const e of this.hash.get(k) ?? []) if ((keep || !e.keep) && hit(o, e.o)) { ok = false; break; } });
    return ok;
  }

  // ---- placement ---------------------------------------------------------------------------------------------
  put(a: string, x: number, z: number, r: number, v = 0, y = 0, t = this.rng.next(), collide = true) {
    const d = ASSETS[a], [w, dd, h] = dims(a, v);
    const g = this.current || ++this.groups;
    this.plan.places.push({ a, v, x, y, z, r, t, room: this.room }); this.groupOf.push(g);
    if (!d.ghost && collide && y < 1.6) { const o = obb(x, z, r, w / 2, dd / 2, y, y + h); this.plan.solids.push(o); this.owner.set(o, g); }
  }
  /** Takes furniture groups out again, together with lamps that hung over their tables. */
  remove(groups: Set<number>) {
    const pl = this.plan, gone = pl.places.filter((q, i) => groups.has(this.groupOf[i]) && q.y < 1), over = (q: { x: number; z: number }) => gone.some((e) => Math.abs(e.x - q.x) < 0.05 && Math.abs(e.z - q.z) < 0.05);
    const keep = pl.places.map((q, i) => !groups.has(this.groupOf[i]) && !((q.a === 'pendant' || q.a === 'ringLight') && over(q)));
    pl.lights = pl.lights.filter((l) => l.y > pl.ceilH - 0.4 || !over(l));
    pl.places = pl.places.filter((_, i) => keep[i]); this.groupOf = this.groupOf.filter((_, i) => keep[i]);
    pl.solids = pl.solids.filter((o) => !groups.has(this.owner.get(o) ?? -1));
  }
  /** Tests a furniture group as one footprint, then places its members in local coordinates. */
  group(x: number, z: number, r: number, w: number, d: number, fn: (g: (a: string, lx: number, lz: number, lr?: number, v?: number, y?: number, t?: number) => void) => void, o: { wall?: number; core?: number; keep?: boolean; inCore?: boolean; pad?: number } = {}): boolean {
    const b = obb(x, z, r, w / 2, d / 2);
    if (!this.free(b, o.wall, o.core, o.keep, o.inCore)) return false;
    this.reg(o.pad ? obb(x, z, r, w / 2 + o.pad, d / 2 + o.pad) : b, false);
    const c = b.c, s = b.s;
    this.current = ++this.groups;
    fn((a, lx, lz, lr = 0, v = 0, y = 0, t) => this.put(a, x + lx * c + lz * s, z - lx * s + lz * c, r + lr, v, y, t));
    this.current = 0;
    return true;
  }
  /** Single object with its own footprint. */
  one(a: string, x: number, z: number, r: number, v = 0, o: { wall?: number; core?: number; keep?: boolean; inCore?: boolean; pad?: number; t?: number } = {}): boolean {
    const [w, d] = dims(a, v);
    return this.group(x, z, r, w, d, (g) => g(a, 0, 0, 0, v, 0, o.t), { wall: 0.04, ...o });
  }

  // ---- walls ----------------------------------------------------------------------------------------------------
  wall(a: Pt, b: Pt, o: { mat?: string; glass?: boolean; h?: number; th?: number; ops?: Op[]; bt?: Pt; tone?: number } = {}) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.06) return;
    const w: WallP = { a, b, bt: o.bt ?? b, th: o.th ?? 0.11, h: o.h ?? this.plan.ceilH + 0.04, mat: o.mat ?? this.theme.wall, glass: !!o.glass, ops: (o.ops ?? []).slice().sort((p, q) => p.u0 - q.u0), tone: o.tone ?? this.theme.tone };
    this.plan.walls.push(w);
    const r = Math.atan2(-(b[1] - a[1]), b[0] - a[0]), tx = (b[0] - a[0]) / L, tz = (b[1] - a[1]) / L;
    let u = 0;
    const seg = (p: number, q: number) => { if (q - p > 0.02) this.solid(obb(a[0] + (tx * (p + q)) / 2, a[1] + (tz * (p + q)) / 2, r, (q - p) / 2, w.th / 2, 0, w.h)); };
    for (const q of w.ops) { seg(u, q.u0); u = q.u1; }
    seg(u, L);
  }
  /** Door leaf in a wall opening; hinge at u0 or u1, opening towards +n (left of a->b is +n). */
  door(a: Pt, b: Pt, u: number, w: number, side: 1 | -1, hinge: 1 | -1, type: string, open: number, h = 2.2) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / L, tz = (b[1] - a[1]) / L, uh = u - (hinge * w) / 2;
    const r = Math.atan2(-tz * hinge, tx * hinge);
    // positive swing turns the leaf towards the requested side of the wall
    const nx = -tz * side, nz = tx * side, lx = tx * hinge, lz = tz * hinge, sw = lx * nz - lz * nx > 0 ? -1 : 1;
    this.plan.doors.push({ x: a[0] + tx * uh, z: a[1] + tz * uh, r, type, open, swing: sw, w, h });
    for (const q of [1, -1]) this.keep(a[0] + tx * u + -tz * q * 0.62, a[1] + tz * u + tx * q * 0.62, Math.atan2(-tz, tx), w / 2 + 0.12, 0.62);
  }

  /** Offset line `d` metres inside the facade. */
  ring(d: number): Pt[] { return this.smooth ? offsetSame(this.outline, -d) : offsetClean(this.outline, -d); }

  /** A room and the corridor in front of it have to stay clear of the core. */
  private offCore(f: Fr, w: number, d: number): boolean {
    const C = this.plan.core;
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) { const t = (w * i) / 8, n = -1.5 + ((d + 1.5) * j) / 8; if (Math.abs(f.x + f.tx * t + f.nx * n - this.cx) < C.hx + 0.05 && Math.abs(f.z + f.tz * t + f.nz * n - this.cz) < C.hz + 0.05) return false; }
    return true;
  }

  /** Divides the perimeter band of depth `D` into rooms with partitions square to the facade. */
  bandCells(D: number, want: () => number, use: (edge: number, count: number) => boolean): Cell[] {
    const out: Cell[] = [], O = this.outline, T = this.outlineTop, no = O.length;
    const mk = (ip: Pt[], op: Pt[], top: [Pt, Pt], corner: boolean, edge: number): void => {
      const a = ip[0], b = ip[ip.length - 1], e = edgeOf(a, b);
      if (e.len < 1.9) return;
      const f: Fr = { x: a[0], z: a[1], tx: e.tx, tz: e.tz, nx: e.nx, nz: e.nz }, poly = [...ip, ...op.slice().reverse()];
      const ok = (t: number, n: number) => { const x = f.x + f.tx * t + f.nx * n, z = f.z + f.tz * t + f.nz * n; return sdf(poly, x, z) > 0.02 && this.inside(x, z) > 0.05; };
      // largest useful rectangle in the room frame
      let d = D; while (d > 2 && !(ok(e.len * 0.5, d - 0.06) && ok(e.len * 0.12 + 0.1, d - 0.06) && ok(e.len * 0.88 - 0.1, d - 0.06))) d -= 0.1;
      let t0 = 0.08, t1 = e.len - 0.08;
      while (t0 < e.len / 2 && !(ok(t0, 0.12) && ok(t0, d - 0.1))) t0 += 0.08;
      while (t1 > e.len / 2 && !(ok(t1, 0.12) && ok(t1, d - 0.1))) t1 -= 0.08;
      if (corner) while (t0 > -D * 1.4 && ok(t0 - 0.1, 0.12) && ok(t0 - 0.1, d - 0.1) && ok(t0 - 0.1, d * 0.5)) t0 -= 0.1;
      if (t1 - t0 < 1.7 || d < 2 || !this.offCore(f, e.len, d)) return;
      out.push({ ip, op, top, poly, f, w: e.len, t0: t0 + 0.02, t1: t1 - 0.02, d, corner, edge });
    };
    if (this.smooth) {
      const I = this.ring(D), n = I.length, sl = edgeOf(I[0], I[1]).len, st = Math.max(1, Math.ceil(1.28 / Math.max(0.3, sl)));
      const slots = Math.floor(n / st), avg = sl * st;
      let k = 0, idx = 0;
      while (k < slots) {
        const c = Math.max(2, Math.min(slots - k, Math.round(want() / avg)));
        const rest = slots - k - c, cc = rest > 0 && rest < 2 ? c + rest : c, i0 = k * st, i1 = k + cc >= slots ? n : (k + cc) * st;
        k += cc;
        if (!use(idx++, 1)) continue;
        const ip: Pt[] = [], op: Pt[] = []; for (let i = i0; i <= i1; i += st) { const q = Math.min(i, i1) % n; ip.push(I[q]); op.push(O[q]); }
        if (i1 % st) { ip.push(I[i1 % n]); op.push(O[i1 % n]); }
        // tight bends shrink the inner line: merge its short pieces so that a full door leaf fits
        for (let q = 1; q < ip.length - 1;) { if (Math.hypot(ip[q][0] - ip[q - 1][0], ip[q][1] - ip[q - 1][1]) < 1.2) ip.splice(q, 1); else q++; }
        if (ip.length > 2 && Math.hypot(ip[ip.length - 1][0] - ip[ip.length - 2][0], ip[ip.length - 1][1] - ip[ip.length - 2][1]) < 1.2) ip.splice(ip.length - 2, 1);
        mk(ip, op, [T[i0 % n], T[i1 % n]], false, idx);
      }
      return out;
    }
    const I = this.ring(D), n = I.length;
    const cast = (P: Pt, dx: number, dz: number, pts: Pt[]) => { let best = 1e9, e = -1; for (let i = 0; i < no; i++) { const a = pts[i], b = pts[(i + 1) % no], ex = b[0] - a[0], ez = b[1] - a[1], det = ex * dz - ez * dx; if (Math.abs(det) < 1e-9) continue; const t = (ex * (a[1] - P[1]) - ez * (a[0] - P[0])) / det, k = (dx * (a[1] - P[1]) - dz * (a[0] - P[0])) / det; if (t > 0.01 && t < best && k >= -1e-6 && k <= 1 + 1e-6) { best = t; e = i; } } return { t: best, e }; };
    for (let k = 0; k < n; k++) {
      const A = I[k], B = I[(k + 1) % n], q = edgeOf(A, B), pv = edgeOf(I[(k + n - 1) % n], A);
      if (q.len < 2.4) continue;
      const at = (u: number): Pt => [A[0] + q.tx * u, A[1] + q.tz * u], h = (u: number) => cast(at(u), q.nx, q.nz, O).t;
      let ua = 0, ub = q.len;
      while (ua < ub && h(Math.max(0.02, ua)) > D + 0.7) ua += 0.25;
      while (ub > ua && h(Math.min(q.len - 0.02, ub)) > D + 0.7) ub -= 0.25;
      if (ub - ua < 2.4 || !use(k, n)) continue;
      const ws: number[] = []; let s = 0; while (s < ub - ua - 1) { const w = want(); ws.push(w); s += w; }
      if (ws.length > 1 && s - (ub - ua) > ws[ws.length - 1] * 0.5) s -= ws.pop()!;
      const sc = (ub - ua) / s, st = [ua]; let u = ua; for (const w of ws) { u += w * sc; st.push(u); }
      // partitions meet columns instead of dying next to them
      for (let i = 1; i + 1 < st.length; i++) for (const c of this.m.levels[this.L.i].tier.cols) { const [cx, cz] = xform([c], this.L.sB, this.L.rB, this.m.pivot)[0], uu = (cx - A[0]) * q.tx + (cz - A[1]) * q.tz, nn = (cx - A[0]) * q.nx + (cz - A[1]) * q.nz; if (nn > D - 2.4 && nn < D + 0.5 && Math.abs(uu - st[i]) < 0.95 && uu > st[i - 1] + 2 && uu < st[i + 1] - 2) st[i] = uu; }
      const convex = pv.tx * q.tz - pv.tz * q.tx < -0.2;
      for (let i = 0; i + 1 < st.length; i++) {
        const P = at(st[i]), R = at(st[i + 1]), wedge = i === 0 && ua === 0 && convex;
        const c0 = wedge ? cast(P, pv.nx, pv.nz, O) : cast(P, q.nx, q.nz, O), c1 = cast(R, q.nx, q.nz, O);
        if (c0.e < 0 || c1.e < 0 || c0.t > D * 2.5 || c1.t > D * 2.5) continue;
        const d0 = wedge ? pv : q, op: Pt[] = [[P[0] + d0.nx * c0.t, P[1] + d0.nz * c0.t]];
        for (let e = c0.e, g = 0; e !== c1.e && g < no; g++) { e = (e + 1) % no; op.push(O[e]); }
        op.push([R[0] + q.nx * c1.t, R[1] + q.nz * c1.t]);
        const t0 = cast(P, d0.nx, d0.nz, T), t1 = cast(R, q.nx, q.nz, T);
        mk([P, R], op, [[P[0] + d0.nx * t0.t, P[1] + d0.nz * t0.t], [R[0] + q.nx * t1.t, R[1] + q.nz * t1.t]], wedge, k);
      }
    }
    return out;
  }

  /** Builds the enclosure of a cell: partitions, front with a door, floor finish and circulation zone. */
  enclose(c: Cell, o: { kind: string; name: string; glass: boolean; door: string; floor?: string; mat?: string; tone?: number; open?: boolean; wide?: boolean; side?: 1 | -1 }): number {
    const id = this.plan.rooms.length, r = this.rng;
    this.plan.rooms.push({ kind: o.kind, name: o.name, poly: c.poly, floor: o.floor ?? this.theme.roomFloor, tone: o.tone ?? 0 });
    const ends: [Pt, Pt, Pt][] = [[c.ip[0], c.op[0], c.top[0]], [c.ip[c.ip.length - 1], c.op[c.op.length - 1], c.top[1]]];
    for (const [a, b, bt] of ends) { const k = `${a[0].toFixed(1)},${a[1].toFixed(1)},${b[0].toFixed(1)},${b[1].toFixed(1)}`; if (this.parts.has(k)) continue; this.parts.add(k); this.wall(a, b, { bt, mat: o.mat, glass: false, tone: o.tone }); }
    const n = c.ip.length - 1, side = o.side ?? (r.chance(0.5) ? 1 : -1);
    const ds = n === 1 ? 0 : Math.floor(n / 2);
    for (let i = 0; i < n; i++) {
      const a = c.ip[i], b = c.ip[i + 1], e = edgeOf(a, b), ops: Op[] = [];
      if (i === ds) {
        const w = Math.min(o.wide ? 1.8 : 0.96, e.len - 0.18), u = n > 1 ? e.len / 2 : o.wide ? e.len / 2 : side < 0 ? 0.32 + w / 2 : e.len - 0.32 - w / 2;
        ops.push({ u0: u - w / 2, u1: u + w / 2, h: 2.2 });
        if (o.open) this.keep(a[0] + e.tx * u, a[1] + e.tz * u, Math.atan2(-e.tz, e.tx), w / 2 + 0.1, 1.2);
        else this.door(a, b, u, w, 1, side < 0 ? 1 : -1, o.door, r.chance(0.42) ? 1 : 0);
      }
      this.wall(a, b, { glass: o.glass, mat: o.mat, ops, tone: o.tone, th: o.glass ? 0.06 : 0.11 });
      // corridor in front of the room
      this.keep((a[0] + b[0]) / 2 - e.nx * 0.78, (a[1] + b[1]) / 2 - e.nz * 0.78, Math.atan2(-e.tz, e.tx), e.len / 2, 0.7);
    }
    return id;
  }

  /** Packs furniture groups along a line parallel to the facade, trying big groups first and falling back to small ones. */
  pack(d: number, gap: number, pick: () => Group[], o: { core?: number; wall?: number; skip?: number } = {}): number {
    const R = this.ring(d), n = R.length; let placed = 0;
    const run = (len: number, at: (s: number) => { x: number; z: number; r: number }) => {
      let s = this.rng.range(0, 0.6), miss = 0;
      while (s < len - 0.7) {
        const list = pick(); let ok = false;
        for (const g of list) {
          if (s + g.w > len + 0.05) continue;
          if (o.skip && this.rng.chance(o.skip)) { s += g.w * 0.6; break; }
          const q = at(s + g.w / 2), j = this.p.arrangement === 'loose' ? this.rng.range(-0.12, 0.12) : 0;
          if (this.group(q.x, q.z, q.r + j, g.w, g.d, (f) => g.fn(f, this.rng), { core: o.core, wall: o.wall })) { s += g.w + gap; ok = true; placed++; break; }
        }
        if (!ok) { s += 0.5; if (++miss > 400) break; }
      }
    };
    if (this.smooth) {
      const acc = [0]; for (let i = 0; i < n; i++) acc.push(acc[i] + edgeOf(R[i], R[(i + 1) % n]).len);
      run(acc[n], (s) => { let i = 0; while (i < n - 1 && acc[i + 1] < s) i++; const a = R[i], b = R[(i + 1) % n], e = edgeOf(a, b), k = s - acc[i]; return { x: a[0] + e.tx * k, z: a[1] + e.tz * k, r: Math.atan2(e.nx, e.nz) }; });
    } else for (let i = 0; i < n; i++) { const a = R[i], b = R[(i + 1) % n], e = edgeOf(a, b); if (e.len > 1) run(e.len, (s) => ({ x: a[0] + e.tx * s, z: a[1] + e.tz * s, r: Math.atan2(e.nx, e.nz) })); }
    return placed;
  }

  /** Objects standing against the outer core walls, facing the floor. */
  hug(pick: () => { a: string; v?: number; over?: [string, number, number] } | null, dens = 1) {
    const C = this.plan.core, r = this.rng;
    const sides = [[0, 1, C.hx, C.hz], [0, -1, C.hx, C.hz], [1, 0, C.hz, C.hx], [-1, 0, C.hz, C.hx]];
    for (const [nx, nz, half, off] of sides) {
      let s = -half + 0.3;
      while (s < half - 0.4) {
        const it = pick(); if (!it) { s += r.range(0.8, 2); continue; }
        const [w, d] = dims(it.a, it.v ?? 0);
        if (s + w > half - 0.2) break;
        const t = s + w / 2, tx = nz, tz = -nx, x = this.cx + nx * (off + d / 2 + 0.035) + tx * t, z = this.cz + nz * (off + d / 2 + 0.035) + tz * t, rr = Math.atan2(nx, nz);
        if (r.chance(dens) && this.free(obb(x + nx * 0.6, z + nz * 0.6, rr, w / 2, d / 2 + 0.6), 0.05, -9)) {
          if (this.group(x, z, rr, w, d, (g) => { g(it.a, 0, 0, 0, it.v ?? 0); if (it.over) g(it.over[0], 0, -d / 2 - 0.012, 0, it.over[1], it.over[2]); }, { core: 0, wall: 0.05 })) { s += w + r.range(0.3, 1.5); continue; }
        }
        s += 0.4;
      }
    }
  }
}
export interface Group { w: number; d: number; fn: (g: (a: string, lx: number, lz: number, lr?: number, v?: number, y?: number, t?: number) => void, r: Rng) => void }
