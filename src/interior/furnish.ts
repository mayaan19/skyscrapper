import type { FloorType } from '../state/options';
import type { Rng } from '../core/rng';
import { edgeOf, sdf, type Pt } from '../core/poly';
import { ensureAccess } from './access';
import { dims, obb, type Cell, type Group, type Planner } from './planner';

type G = Parameters<Group['fn']>[0];
const PI = Math.PI;
const TASK = (r: Rng) => (r.next() - 0.5) * 0.7;

// ---- furniture groups for open areas: local +z looks at the window -------------------------------------------------
const pod = (n: number, wood: number): Group => ({ w: n * 1.62 + 0.06, d: 3.55, fn: (g, r) => {
  const ch = r.chance(0.35) ? 1 : 0;
  for (let i = 0; i < n; i++) for (const s of [1, -1]) {
    const x = (i - (n - 1) / 2) * 1.62, q = s > 0 ? 0 : PI;
    g('workstation', x, s * 0.415, q, wood); if (r.chance(0.94)) g('deskKit', x, s * 0.45, q, r.int(0, 5), 0.741);
    g('chairTask', x + r.range(-0.12, 0.12), s * (1.14 + r.range(0, 0.14)), q + PI + TASK(r), ch, 0, r.next() < 0.75 ? 0.02 : 0.2);
    if (r.chance(0.7)) g('pedestal', x + s * 0.52, s * 0.42, q, 0, 0, 0.05); if (r.chance(0.5)) g('pc', x - s * 0.62, s * 0.36, q);
    if (s > 0) g('divider', x, 0, 0, 0, 0.77, 0.4); if (r.chance(0.18)) g('plantSmall', x + s * 0.62, s * 0.2, 0, r.int(0, 2), 0.741); if (r.chance(0.3)) g('bin', x - s * 0.78, s * 0.95, 0, 1);
  }
} });
const deskRow = (n: number, wood: number): Group => ({ w: n * 1.66, d: 2.0, fn: (g, r) => { for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 1.66; g('workstation', x, -0.55, 0, wood); g('deskKit', x, -0.52, 0, r.int(0, 5), 0.741); g('divider', x, -0.93, 0, 0, 0.77, 0.4); g('chairTask', x, 0.24 + r.range(0, 0.12), PI + TASK(r), 0, 0, 0.02); g('pedestal', x + 0.52, -0.52, 0, 0, 0, 0.05); } } });
const lounge: Group = { w: 4.2, d: 3.3, fn: (g, r) => { const v = r.int(0, 2); g('rug', 0, 0, 0, 1, 0, r.next()); g('sofa3', 0, -1.15, 0, v, 0, 0.02); for (const s of [-1, 1]) g('armchair', s * 0.85, 1.1, PI - s * 0.22, r.chance(0.5) ? 1 : 2, 0, 0.2); g('coffeeTable', 0, 0.05, 0, r.int(0, 3)); g('sideTable', -1.42, -1.2, 0, r.int(0, 1)); g('tableLamp', -1.42, -1.2, 0, r.int(0, 1), 0.52); g(r.chance(0.5) ? 'floorLamp' : 'plantSnake', 1.55, -1.2, 0, r.int(0, 1)); } };
const loungeS: Group = { w: 3.0, d: 2.5, fn: (g, r) => { g('rug', 0, 0, 0, 0, 0, r.next()); g('sofa2', 0, -0.75, 0, r.int(0, 1), 0, 0.02); g('coffeeTable', 0, 0.2, 0, r.int(0, 3)); g('armchair', 1.0, 0.72, PI + 0.55, 1, 0, 0.35); g('ottoman', -0.85, 0.78, 0, 0, 0, 0.5); } };
const pair: Group = { w: 2.3, d: 1.15, fn: (g, r) => { const v = r.int(1, 2); for (const s of [-1, 1]) g('armchair', s * 0.72, 0, -s * 0.18, v, 0, 0.2); g('sideTable', 0, 0.12, 0, r.int(0, 1)); if (r.chance(0.6)) g('plantSmall', 0, 0.12, 0, 0, 0.52); } };
const highT: Group = { w: 2.7, d: 2.0, fn: (g, r) => { g('highTable', 0, 0, 0, r.int(0, 1)); const v = r.int(0, 2); for (const x of [-0.7, 0, 0.7]) for (const s of [-1, 1]) g('barStool', x, s * 0.62, s > 0 ? PI : 0, v, 0, 0.2); if (r.chance(0.7)) g('plantSmall', 0.3, 0, 0, 1, 1.05); } };
const meetRound: Group = { w: 2.4, d: 2.4, fn: (g, r) => { g('tableRound', 0, 0, 0, r.int(0, 1)); const o = r.next(); for (let i = 0; i < 4; i++) { const a = o + (i * PI) / 2; g('chairMeet', Math.sin(a) * 0.82, Math.cos(a) * 0.82, a + PI, 0, 0, 0.2); } } };
const booths = (n: number): Group => ({ w: n * 1.22, d: 1.2, fn: (g) => { for (let i = 0; i < n; i++) g('phoneBooth', (i - (n - 1) / 2) * 1.2, 0, PI); } });
const planters = (n: number): Group => ({ w: n * 1.45, d: 0.42, fn: (g, r) => { const v = r.int(0, 1); for (let i = 0; i < n; i++) g('planterLong', (i - (n - 1) / 2) * 1.45, 0, 0, v); } });
const creative: Group = { w: 3.4, d: 2.9, fn: (g, r) => { g('whiteboardMob', 0, -1.05, 0.08); for (let i = 0; i < 5; i++) { const a = (i / 4 - 0.5) * 2; g('ottoman', Math.sin(a) * 1.35, 0.95 - (1 - Math.cos(a)) * 0.9 - 0.25, 0, r.int(0, 1), 0, r.next()); } g('coffeeTable', 0, 0.05, 0, 1); } };
const project: Group = { w: 3.9, d: 2.9, fn: (g, r) => table(g, r, 0) };
const dine4 = (v: number, c: number): Group => ({ w: 2.0, d: 1.95, fn: (g, r) => { g('diningTable', 0, 0, 0, v); for (let i = 0; i < 4; i++) { const a = (i * PI) / 2; g('diningChair', Math.sin(a) * 0.62, Math.cos(a) * 0.62, a + PI + r.range(-0.12, 0.12), c, 0, 0.35); } } });
const dine6 = (c: number): Group => ({ w: 2.3, d: 2.1, fn: (g, r) => { g('diningTable', 0, 0, 0, 2); for (const x of [-0.6, 0, 0.6]) for (const s of [-1, 1]) g('diningChair', x, s * 0.68, (s > 0 ? PI : 0) + r.range(-0.1, 0.1), c, 0, 0.35); } });
const banq: Group = { w: 1.9, d: 2.0, fn: (g, r) => { g('banquette', 0, -0.62, 0, 0, 0, 0.2); g('diningTable', 0, 0.05, 0, 0); for (const s of [-1, 1]) g('diningChair', s * 0.4, 0.68, PI + r.range(-0.15, 0.15), 1, 0, 0.35); } };
const solo = (a: string, v = 0, px = 0.3, pz = 0.3, t = 0.3, turn = 0): Group => { const [w, d] = dims(a, v); return { w: w + px, d: d + pz, fn: (g) => g(a, 0, 0, turn, v, 0, t) }; };
const plant = (r: Rng): Group => solo(r.pick(['plantTree', 'plantPalm', 'plantMonstera', 'plantTree']), r.int(0, 2), 0.1, 0.1);
const rails: Group = { w: 1.8, d: 1.5, fn: (g, r) => { for (const s of [-1, 1]) g('clothesRail', 0, s * 0.45, 0, s > 0 ? 0 : 1, 0, r.next()); } };
const dolls: Group = { w: 2.1, d: 0.8, fn: (g, r) => { for (let i = 0; i < 3; i++) g('mannequin', -0.7 + i * 0.7, r.range(-0.08, 0.08), r.range(-0.4, 0.4), i % 2, 0, r.next()); } };
const plinths: Group = { w: 2.4, d: 0.7, fn: (g, r) => { for (let i = 0; i < 3; i++) g('plinthDisplay', -0.85 + i * 0.85, 0, 0, i, 0, r.next()); } };
const mats: Group = { w: 2.8, d: 2.1, fn: (g, r) => { for (let i = 0; i < 3; i++) g('yogaMat', -0.85 + i * 0.85, 0, 0, 0, 0, r.next()); } };
const barSet = (v: number): Group => ({ w: 5.0, d: 3.1, fn: (g) => { g('backBar', 0, -1.28, 0); g('barCounter', 0, 0.35, 0, v); for (let i = 0; i < 7; i++) g('barStool', -1.95 + i * 0.65, 1.08, PI, 1, 0, 0.2); } });

/** Conference table with its chairs; long axis along local x. */
function table(g: G, r: Rng, v: number) {
  const L = [2.4, 3.6, 5.4][v], D = [1.1, 1.3, 1.5][v], n = [3, 4, 7][v], c = r.chance(0.5) ? 1 : 0;
  g('tableConf', 0, 0, 0, v);
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) g('chairMeet', ((i + 0.5) / n - 0.5) * L * 0.96, s * (D / 2 + 0.24), (s > 0 ? PI : 0) + r.range(-0.12, 0.12), c, 0, 0.02);
  if (v) for (const s of [-1, 1]) g('chairMeet', s * (L / 2 + 0.36), 0, -s * PI * 0.5, c, 0, 0.02);
}

// ---- rooms --------------------------------------------------------------------------------------------------------------
class Rm {
  P: Planner; c: Cell; r: Rng;
  constructor(P: Planner, c: Cell) { this.P = P; this.c = c; this.r = P.rng; }
  get w() { return this.c.t1 - this.c.t0; }
  get d() { return this.c.d; }
  get mid() { return (this.c.t0 + this.c.t1) / 2; }
  at(t: number, n: number): Pt { const f = this.c.f; return [f.x + f.tx * t + f.nx * n, f.z + f.tz * t + f.nz * n]; }
  /** 0 looks at the window, 1 along +t, 2 at the corridor, 3 along -t */
  rot(q: number) { const f = this.c.f; return Math.atan2(f.nx, f.nz) + (q * PI) / 2; }
  add(a: string, t: number, n: number, q: number, v = 0, o: { ang?: number; pad?: number; col?: number } = {}) { const [x, z] = this.at(t, n); return this.P.one(a, x, z, this.rot(q) + (o.ang ?? 0), v, { wall: 0.05, core: 0, pad: o.pad, t: o.col }); }
  grp(t: number, n: number, q: number, g: Group) { const [x, z] = this.at(t, n); return this.P.group(x, z, this.rot(q), g.w, g.d, (f) => g.fn(f, this.r), { wall: 0.06, core: 0 }); }
  ghost(a: string, t: number, n: number, q: number, v = 0, y = 0, col?: number) { const [x, z] = this.at(t, n); this.P.put(a, x, z, this.rot(q), v, y, col); }
  /** Point on a side partition with its inward normal. side -1 is the start wall, +1 the end wall. */
  side(s: number, k: number): { x: number; z: number; nx: number; nz: number; r: number; len: number } {
    const c = this.c, A = s < 0 ? c.ip[0] : c.ip[c.ip.length - 1], B = s < 0 ? c.op[0] : c.op[c.op.length - 1], e = edgeOf(A, B), m = this.at(this.mid, this.d * 0.5);
    let nx = e.nx, nz = e.nz; if ((m[0] - A[0]) * nx + (m[1] - A[1]) * nz < 0) { nx = -nx; nz = -nz; }
    return { x: A[0] + (B[0] - A[0]) * k, z: A[1] + (B[1] - A[1]) * k, nx, nz, r: Math.atan2(nx, nz), len: e.len };
  }
  /** Stands an object against a side partition. */
  against(s: number, k: number, a: string, v = 0, col?: number): boolean { const q = this.side(s, k), o = dims(a, v)[1] / 2 + 0.075; return this.P.one(a, q.x + q.nx * o, q.z + q.nz * o, q.r, v, { wall: 0.05, core: 0, t: col }); }
  /** Hangs an object on a side partition. */
  hang(s: number, k: number, a: string, y: number, v = 0, col?: number) { const q = this.side(s, k); this.P.put(a, q.x + q.nx * 0.058, q.z + q.nz * 0.058, q.r, v, y, col); }
  corner(a: string, v = 0) { const m = 0.46; for (const [t, n] of [[this.c.t0 + m, this.d - m], [this.c.t1 - m, this.d - m], [this.c.t0 + m, m], [this.c.t1 - m, m]] as const) if (this.add(a, t, n, this.r.int(0, 3), v)) return true; return false; }
}

type Tpl = (R: Rm) => void;
const art = (R: Rm, s: number, k = 0.5) => { const l = R.side(s, 0).len; R.hang(s, k, l > 4 && R.r.chance(0.6) ? 'artL' : 'artP', 1.1, R.r.int(0, 1), R.r.next()); };
const greens = (R: Rm) => { if (R.r.chance(R.P.p.decor)) R.corner(R.r.pick(['plantTree', 'plantSnake', 'plantMonstera']), R.r.int(0, 2)); };
const deskSet = (exec: boolean, guests: boolean, glass = false): Group => ({ w: 2.3, d: guests ? 3.5 : 2.4, fn: (g, r) => { const o = guests ? 0 : -0.55; g(exec ? (glass ? 'deskGlass' : 'deskExec') : 'workstation', 0, 0.02 + o, 0, exec ? 0 : r.int(0, 1)); g('deskKit', 0, 0.12 + o, 0, exec ? r.pick([2, 5, 3]) : r.int(0, 5), exec ? (glass ? 0.75 : 0.763) : 0.741); g(exec ? 'chairExec' : 'chairTask', 0.05, 1.05 + o, PI + r.range(-0.25, 0.25), r.int(0, 1), 0, 0.02); if (guests) for (const s of [-1, 1]) g(exec ? 'armchair' : 'chairMeet', s * 0.55, -1.22, -s * 0.12, exec ? 1 : 0, 0, 0.2); if (exec) g('tableLamp', 0.78, -0.25 + o, 0, 1, glass ? 0.75 : 0.763); } });

const T: Record<string, Tpl> = {
  exec: (R) => {
    const big = R.w > 5.2, s = R.r.chance(0.5) ? 1 : -1, t = big ? R.mid + s * R.w * 0.2 : R.mid + s * Math.max(0, R.w / 2 - 1.75) * 0.5, glass = R.r.chance(0.25);
    const n = R.d - 1.95;
    if (R.grp(t, n, 0, deskSet(true, true, glass)) || R.grp(t, R.d - 1.35, 0, deskSet(true, false, glass)) || R.grp(R.mid, R.d - 1.35, 0, deskSet(false, false))) R.ghost('rug', t, n, 0, 1, 0, 0.3);
    if (big) { R.grp(R.mid - s * (R.w / 2 - 1.62), R.d * 0.52, s > 0 ? 1 : 3, { w: 2.6, d: 2.7, fn: (g, r) => { g('rug', 0, 0.1, 0, 0); g('sofa2', 0, -0.82, 0, 1, 0, 0.02); g('coffeeTable', 0, 0.1, 0, r.int(0, 3)); g('armchair', 0.2, 0.92, PI + 0.2, 1, 0, 0.35); } }); }
    for (const q of [s, -s]) if (R.against(q, 0.42, R.r.chance(0.5) ? 'bookshelf' : 'credenza', R.r.int(0, 1))) break;
    if (!R.against(s, 0.75, 'credenza', 1)) R.against(-s, 0.2, 'cabinetTall', 0);
    art(R, -s, 0.55); art(R, s, 0.6); greens(R); R.corner('floorLamp', R.r.int(0, 1));
  },
  private: (R) => {
    const s = R.r.chance(0.5) ? 1 : -1;
    if (!R.grp(R.mid + s * Math.max(0, R.w / 2 - 1.7) * 0.4, R.d - 1.9, 0, deskSet(false, true))) R.grp(R.mid, R.d - 1.3, 0, deskSet(false, false));
    if (!R.against(-s, 0.35, 'cabinetTall', R.r.int(0, 1))) R.against(s, 0.35, 'filing'); R.against(s, 0.6, R.r.chance(0.5) ? 'bookshelf' : 'filing', R.r.int(0, 2)); art(R, -s, 0.65); greens(R); R.corner('bin', 1);
  },
  duo: (R) => {
    for (const s of [-1, 1]) { const q = R.side(s, 0.58), o = 0.49; if (R.P.group(q.x + q.nx * (o + 0.45), q.z + q.nz * (o + 0.45), q.r, 1.65, 1.8, (g) => { g('workstation', 0, -0.48, 0, 0); g('deskKit', 0, -0.44, 0, R.r.int(0, 5), 0.741); g('chairTask', 0, 0.32, PI + TASK(R.r), 0, 0, 0.02); g('pedestal', 0.5, -0.45, 0); }, { wall: 0.05, core: 0 })) R.hang(s, 0.58, R.r.chance(0.5) ? 'whiteboard' : 'artL', 1.15, 0); }
    R.corner('cabinetTall', 1); R.corner('filing'); greens(R); R.corner('bin', 1);
  },
  meeting: (R) => {
    const along = R.w >= R.d, L = Math.max(R.w, R.d), W = Math.min(R.w, R.d), v = L > 7.6 && W > 3.7 ? 2 : L > 5.5 && W > 3.3 ? 1 : L > 4 && W > 2.9 ? 0 : -1;
    const n = R.d / 2 + (along ? 0.18 : 0.3);
    if (v < 0 || !R.grp(R.mid, n, along ? 0 : 1, { w: [2.4, 3.6, 5.4][v] + (v ? 1.45 : 0.3), d: [1.1, 1.3, 1.5][v] + 1.15, fn: (g, r) => table(g, r, v) })) if (!R.grp(R.mid, n, 0, meetRound)) R.grp(R.mid, n, 0, { w: 1.9, d: 1.9, fn: meetRound.fn });
    const s = R.r.chance(0.5) ? 1 : -1; R.hang(s, 0.5, 'wallTv', 1.25, L > 6 ? 1 : 0); R.against(s, 0.5, 'credenza', R.r.int(0, 2)); if (R.r.chance(0.7)) R.hang(-s, 0.45, 'whiteboard', 1.0); else art(R, -s); greens(R);
  },
  huddle: (R) => { if (!R.grp(R.mid, R.d * 0.55, 0, meetRound)) R.grp(R.mid, R.d * 0.55, 0, { w: 1.9, d: 1.9, fn: meetRound.fn }); const s = R.r.chance(0.5) ? 1 : -1; R.hang(s, 0.55, 'wallTv', 1.25, 0); R.hang(-s, 0.5, 'whiteboard', 1); greens(R); R.corner('credenza'); },
  lounge: (R) => { const g = R.w > 4.4 && R.d > 3.6 ? lounge : loungeS; if (!R.grp(R.mid, R.d * 0.53, R.r.chance(0.5) ? 0 : 2, g)) R.grp(R.mid, R.d * 0.5, 0, pair); art(R, 1); art(R, -1); R.against(1, 0.3, 'bookshelf', R.r.int(0, 2)); greens(R); R.corner('floorLamp', 1); },
  print: (R) => { R.against(-1, 0.4, 'copier'); R.against(-1, 0.68, 'copier'); R.against(1, 0.35, 'cabinetTall', 1); R.against(1, 0.62, 'cabinetTall', 1); R.add('highTable', R.mid, R.d * 0.55, R.w > 3.4 ? 0 : 1, 0); R.corner('binTrio'); R.corner('storageRack', 1); R.hang(1, 0.85, 'clock', 1.9); },
  archive: (R) => { for (const s of [-1, 1]) for (const k of [0.16, 0.42, 0.68, 0.9]) R.against(s, k, s > 0 ? 'filing' : 'storageRack', R.r.int(0, 1)); R.add('storageRack', R.mid, R.d * 0.62, 1, 1); R.corner('cabinetTall', 1); },
  pantry: (R) => { const s = R.r.chance(0.5) ? 1 : -1; if (!R.against(s, 0.52, 'kitchenette', R.r.int(0, 1))) { R.against(s, 0.4, 'fridge'); R.against(s, 0.68, 'credenza', 2); const q = R.side(s, 0.68); R.P.put('coffeeMachine', q.x + q.nx * 0.33, q.z + q.nz * 0.33, q.r, 0, 0.722); } R.against(-s, 0.3, 'fridge'); R.against(-s, 0.55, 'vending', R.r.int(0, 1)); R.corner('waterCooler'); R.corner('binTrio'); if (!R.grp(R.mid - s * 0.5, R.d * 0.6, 0, dine4(3, 0))) R.grp(R.mid, R.d * 0.6, 0, { w: 1.7, d: 1.7, fn: dine4(3, 0).fn }); art(R, -s, 0.8); },
  waiting: (R) => { for (const s of [-1, 1]) R.against(s, 0.5, 'sofa2', R.r.int(0, 1)); R.add('coffeeTable', R.mid, R.d * 0.55, 1, R.r.int(0, 3)); art(R, 1); art(R, -1); greens(R); R.corner('sideTable'); },
  reception: (R) => { if (R.w > 4.6) R.add('reception', R.mid, R.d - 1.35, 0, R.r.int(1, 2)); else R.add('credenza', R.mid, R.d - 1, 2, 1); R.against(1, 0.25, 'sofa2', 1); R.against(-1, 0.25, 'sofa2', 1); art(R, 1, 0.3); greens(R); },
  studio: (R) => { let k = 0; for (let t = R.c.t0 + 0.8; t < R.c.t1 - 0.5; t += 0.95) for (const n of [R.d * 0.32, R.d * 0.72]) if (R.add('yogaMat', t, n, 0, 0, { col: R.r.next() })) k++; for (const q of [0.25, 0.55, 0.82]) R.hang(-1, q, 'mirrorPanel', 0.25); R.corner('gymBall'); R.corner('gymBall'); R.against(1, 0.3, 'lockers'); greens(R); void k; },
  treatment: (R) => { R.add('benchSeat', R.mid, R.d * 0.55, 1, 1); R.against(1, 0.4, 'cabinetTall', 0); R.against(-1, 0.6, 'credenza', 0); R.corner('plantPalm', 1); R.corner('floorLamp', 1); R.add('chairGuest', R.mid + 1.2, R.d * 0.75, 3); art(R, -1); },
  lockers: (R) => { for (const s of [-1, 1]) for (const k of [0.17, 0.44, 0.71, 0.93]) R.against(s, k, 'lockers'); R.add('benchSeat', R.mid, R.d * 0.5, 1, 0); R.corner('bin', 0); },
  spa: (R) => { R.add('tub', R.mid, R.d - 1.2, 1); R.against(1, 0.3, 'shower'); R.against(-1, 0.4, 'basinRun'); R.corner('plantPalm', 0); R.corner('ottoman', 1); },
  bed: (R) => { const s = R.r.chance(0.5) ? 1 : -1, q = R.side(s, 0.55), o = 1.19; if (R.P.group(q.x + q.nx * o, q.z + q.nz * o, q.r, 3.2, 2.25, (g) => { g('rug', 0, 0.55, 0, 1); g('bed', 0, 0, 0, 0, 0, 0.35); for (const e of [-1, 1]) { g('nightstand', e * 1.32, -0.86, 0); g('tableLamp', e * 1.32, -0.86, 0, 1, 0.5); } }, { wall: 0.06, core: 0 })) R.hang(s, 0.55, 'artL', 1.45, 1); else R.add('bed', R.mid, R.d - 1.3, 2); if (!R.against(-s, 0.32, 'wardrobe')) R.corner('cabinetTall'); R.against(-s, 0.75, 'credenza', 1); R.corner('armchair', 1); greens(R); R.corner('floorLamp', 1); },
  bath: (R) => { R.against(1, 0.55, 'basinRun'); R.add('tub', R.mid - 0.4, R.d - 1.15, 1); R.against(-1, 0.25, 'shower'); R.against(-1, 0.6, 'wcStall'); R.corner('plantSnake'); R.corner('ottoman', 0); },
  study: (R) => { for (const k of [0.25, 0.55, 0.85]) R.against(1, k, 'bookshelf', 1); R.grp(R.mid - 0.4, R.d - 1.4, 0, deskSet(true, false)); R.corner('armchair', 2); art(R, -1); greens(R); R.corner('floorLamp', 1); },
  dining: (R) => { R.grp(R.mid, R.d * 0.55, R.w > R.d ? 0 : 1, { w: 3.0, d: 2.2, fn: (g, r) => { g('rug', 0, 0, 0, 1); g('tableConf', 0, 0, 0, 0); for (const x of [-0.75, 0, 0.75]) for (const s of [-1, 1]) g('diningChair', x, s * 0.78, s > 0 ? PI : 0, 1, 0, 0.35); g('vase', 0, 0, 0, r.int(0, 1), 0.741); } }); R.against(1, 0.5, 'credenza', 1); art(R, 1); art(R, -1); greens(R); },
  shop: (R) => { for (const s of [-1, 1]) for (const k of [0.22, 0.56, 0.88]) R.against(s, k, 'shelfRetail', R.r.int(0, 1)); R.add('displayTable', R.mid, R.d * 0.55, 1, R.r.int(0, 1)); R.corner('mannequin', 0); R.corner('mannequin', 1); R.corner('plinthDisplay', 1); },
  jewel: (R) => { for (const s of [-1, 1]) for (const k of [0.3, 0.7]) R.against(s, k, 'vitrine', R.r.int(0, 1)); R.add('vitrine', R.mid, R.d * 0.6, 0, 1); art(R, 1, 0.5); art(R, -1, 0.5); R.corner('sculpture', 1); R.corner('plantPalm', 0); },
  workshop: (R) => { R.against(1, 0.45, 'workbench'); R.against(-1, 0.25, 'storageRack'); R.against(-1, 0.7, 'storageRack', 1); R.corner('cleaningCart'); R.corner('lockers'); R.add('highTable', R.mid, R.d * 0.6, 0, 0); },
  itroom: (R) => { for (let t = R.c.t0 + 0.7; t < R.c.t1 - 0.4; t += 0.64) R.add('serverRack', t, R.d * 0.42, 0); for (let t = R.c.t0 + 0.7; t < R.c.t1 - 0.4; t += 0.64) R.add('serverRack', t, R.d - 0.85, 0); R.corner('extinguisher'); },
  plantRoom: (R) => { if (R.w > 5) R.add('ahuUnit', R.mid, R.d * 0.62, 0); else { R.add('tankV', R.mid - 0.85, R.d * 0.62, 0, 0); R.add('tankV', R.mid + 0.85, R.d * 0.62, 0, 1); } R.against(1, 0.3, 'switchgear'); R.corner('pump'); },
  kitchen: (R) => { R.against(1, 0.52, 'kitchenette', 1); R.against(-1, 0.3, 'fridge'); R.against(-1, 0.55, 'fridge'); R.against(-1, 0.8, 'storageRack'); R.add('island', R.mid, R.d * 0.55, 1, 0); R.corner('trays'); },
};
const NAME: Record<string, string> = {
  exec: 'Executive office', private: 'Private office', duo: 'Shared office', meeting: 'Meeting room', huddle: 'Huddle room', lounge: 'Lounge', print: 'Copy room', archive: 'Archive', pantry: 'Pantry', waiting: 'Waiting room',
  reception: 'Suite reception', studio: 'Yoga studio', treatment: 'Treatment room', lockers: 'Changing room', spa: 'Spa', bed: 'Bedroom', bath: 'Bathroom', study: 'Library', dining: 'Dining room', shop: 'Boutique', jewel: 'Private viewing',
  workshop: 'Workshop', itroom: 'Server room', plantRoom: 'Plant room', kitchen: 'Kitchen',
};

/** Rooms along the facade. `list` yields room kinds with target widths, `use` decides which facade edges get rooms. */
function rooms(P: Planner, D: number, list: (i: number) => [string, number], o: { use?: (e: number, n: number) => boolean; glass?: number; keepOpen?: number } = {}) {
  const r = P.rng, q: [string, number][] = []; let i = 0;
  const cells = P.bandCells(D, () => { const e = list(i++); q.push(e); return e[1] * (0.9 + r.next() * 0.2); }, o.use ?? (() => true));
  cells.sort((a, b) => a.edge - b.edge);
  const kinds = q.map((e) => e[0]);
  cells.forEach((c, k) => {
    let kind = kinds[k % Math.max(1, kinds.length)] ?? 'private';
    const w = c.t1 - c.t0;
    if (c.corner && kind === 'private') kind = 'exec';
    if (w < 2.7 && ['exec', 'meeting', 'duo', 'bed', 'dining', 'studio', 'kitchen', 'lounge'].includes(kind)) kind = kind === 'meeting' ? 'huddle' : kind === 'bed' ? 'bath' : 'private';
    if (w > 5.4 && kind === 'private') kind = r.chance(0.5) ? 'exec' : 'duo'; if (w > 5.2 && kind === 'huddle') kind = 'meeting';
    const wet = kind === 'bath' || kind === 'spa', plantish = ['workshop', 'itroom', 'plantRoom', 'archive'].includes(kind), solid = wet || plantish || ['bed', 'study', 'treatment', 'lockers', 'print'].includes(kind);
    const id = P.enclose(c, { kind, name: NAME[kind], glass: !solid && r.chance(o.glass ?? P.theme.glassFronts), door: solid ? (plantish ? 'doorSteel' : P.theme.door === 'doorGlass' ? 'doorWood' : P.theme.door) : P.theme.glassFronts > 0.5 ? 'doorGlass' : P.theme.door, floor: wet ? 'fTile' : plantish ? 'fEpoxy' : ['shop', 'jewel'].includes(kind) ? P.theme.floor : ['pantry', 'kitchen'].includes(kind) ? 'fTile' : P.theme.roomFloor, mat: wet ? 'wTile' : undefined, tone: r.chance(0.3) ? P.theme.accentTone : P.theme.tone, open: ['shop', 'jewel'].includes(kind), wide: ['shop', 'jewel', 'studio'].includes(kind) && w > 3.4 });
    P.room = id; T[kind](new Rm(P, c)); lightCell(P, c, kind, id); P.room = 0;
  });
  return cells;
}

/** Fills every remaining open area with groups, ring by ring from the facade towards the core. */
function fill(P: Planner, pick: (d: number) => Group[], o: { from?: number; step?: number; gap?: number; core?: number; first?: Group[] } = {}) {
  const max = Math.max(3, Math.min(26, P.depth + 14)), skip = Math.max(0, (1 - P.p.furnitureDensity) * 0.45);
  for (let d = o.from ?? 2.05; d < max; d += o.step ?? 0.9) { const R = P.ring(d); if (R.length < 3 || sdf(R, P.cx, P.cz) < 0.5) { if (!P.smooth) break; } P.pack(d, o.gap ?? 0.95, () => pick(d), { core: o.core ?? 1.5, skip }); }
  // leftovers: greenery and seats instead of dead corners
  const r = P.rng, R = P.ring(0.6), xs = R.map((q) => q[0]), zs = R.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const plantish = P.plan.type === 'mechanical' || P.plan.type === 'service', n = Math.round((plantish ? 60 : 130) * (0.35 + P.p.decor));
  for (let i = 0; i < n; i++) { const x = r.range(x0, x1), z = r.range(z0, z1), g = plantish ? solo(r.pick(['cleaningCart', 'storageRack', 'extinguisher']), 0, 0.2, 0.5) : i % 4 ? plant(r) : i % 8 ? pair : solo('sculpture', r.int(0, 3), 0.3, 0.3); if (g.w > 2 && !r.chance(0.6)) continue; P.group(x, z, plantish ? 0 : r.range(-PI, PI), g.w + 1.1, g.d + 1.1, (f) => g.fn(f, r), { core: 1.3, wall: 0.1 }); }
}

// ---- lighting -------------------------------------------------------------------------------------------------------------------
const FIX: Record<string, [number, number]> = { panelLight: [1, 0], troffer: [1, 0], linearLight: [1.05, -0.68], linearFlush: [0.9, 0], downlight: [0.42, 0] };
function addLight(P: Planner, fx: string, x: number, z: number, r: number, k = 1, drop = 0) {
  const t = P.theme, [pw, dy] = FIX[fx] ?? [0.8, -1], y = P.plan.ceilH;
  P.put(fx, x, z, r, 0, y - drop, 0.5); P.plan.places[P.plan.places.length - 1].on = k > 0 ? 1 : 0; P.plan.lights.push({ x, y: y + dy - drop - 0.03, z, c: t.light, p: pw * k * t.bright, r: fx === 'downlight' ? 4.2 : 6 });
}
function lightCell(P: Planner, c: Cell, kind: string, id: number) {
  P.room = id;
  const fx = P.theme.fixture === 'linearLight' && !['print', 'duo', 'workshop'].includes(kind) ? 'linearLight' : P.theme.fixture, f = c.f, w = c.t1 - c.t0, sp = fx === 'downlight' ? 1.5 : 2.3, nt = Math.max(1, Math.round(w / sp)), nn = Math.max(1, Math.round(c.d / (fx === 'downlight' ? 1.6 : 2.5)));
  const on = P.rng.chance(0.86) ? 1 : 0.0, rr = Math.atan2(f.nx, f.nz);
  for (let i = 0; i < nt; i++) for (let j = 0; j < nn; j++) { const t = c.t0 + (w * (i + 0.5)) / nt, n = (c.d * (j + 0.5)) / nn, x = f.x + f.tx * t + f.nx * n, z = f.z + f.tz * t + f.nz * n; if (sdf(c.poly, x, z) < 0.35 || P.inside(x, z) < 0.4) continue; addLight(P, fx, x, z, rr, on); }
  const cx = f.x + f.tx * (c.t0 + w * 0.27) + f.nx * c.d * 0.35, cz = f.z + f.tz * (c.t0 + w * 0.27) + f.nz * c.d * 0.35, y = P.plan.ceilH;
  if (P.theme.ceil !== 'cOpen') { P.put('diffuser', cx + f.tx * w * 0.02, cz + f.tz * w * 0.02, rr, 0, y); }
  for (const [a, u, v] of [['sprinkler', 0.5, 0.5], ['smokeDet', 0.62, 0.36], ['speaker', 0.2, 0.7]] as const) P.put(a, f.x + f.tx * (c.t0 + w * u) + f.nx * c.d * v, f.z + f.tz * (c.t0 + w * u) + f.nz * c.d * v, rr, 0, y);
  P.room = 0;
}
function lightOpen(P: Planner, o: { from?: number; step?: number; sp?: number; pendant?: number } = {}) {
  const cells = P.plan.rooms.slice(1).map((r) => r.poly), y = P.plan.ceilH, fx = P.theme.fixture, step = o.step ?? (fx === 'downlight' ? 2 : 2.35), sp = o.sp ?? (fx === 'downlight' ? 2 : 2.5);
  let k = 0;
  for (let d = o.from ?? 1.5; d < P.depth + 13; d += step) {
    const R = P.ring(d), n = R.length; if (n < 3) break; if (!P.smooth && sdf(R, R[0][0], R[0][1]) < -0.4) break;
    const segs = P.smooth ? Math.max(1, Math.round(sp / edgeOf(R[0], R[1]).len)) : 0;
    const spot = (x: number, z: number, r: number, j: number) => {
      if (P.inside(x, z) < 0.5) return; const g = P.coreGap(obb(x, z, 0, 0.3, 0.3)); if (g < 0.35) return; for (const q of cells) if (sdf(q, x, z) > -0.45) return;
      if (P.smooth && Math.hypot(x - P.cx, z - P.cz) < 1) return;
      k++; if ((j * 5 + k) % 9 === 4 && P.theme.ceil !== 'cOpen') P.put('diffuser', x, z, r, 0, y); else addLight(P, fx, x, z, r);
      const c = Math.cos(r), s = Math.sin(r), e = (a: string, lx: number, lz: number) => { const px = x + lx * c + lz * s, pz = z - lx * s + lz * c; if (P.inside(px, pz) > 0.3 && P.coreGap(obb(px, pz, 0, 0.1, 0.1)) > 0.2) P.put(a, px, pz, r, 0, y); };
      if (k % 2) e('sprinkler', 1.1, 0.4); if (k % 5 === 0) e('smokeDet', 0.9, -0.7); if (k % 7 === 0) e('speaker', -1, 0.6);
    };
    if (P.smooth) { for (let i = 0; i < n; i += segs) { const e = edgeOf(R[i], R[(i + 1) % n]); spot(R[i][0], R[i][1], Math.atan2(e.nx, e.nz), i / segs); } } else for (let i = 0; i < n; i++) { const e = edgeOf(R[i], R[(i + 1) % n]), m = Math.max(1, Math.round(e.len / sp)); for (let j = 0; j < m; j++) { const u = (e.len * (j + 0.5)) / m; spot(R[i][0] + e.tx * u, R[i][1] + e.tz * u, Math.atan2(e.nx, e.nz), j); } }
  }
}
/** Pendants over the centre of selected furniture. */
function pendants(P: Planner, over: string[], v: number, k = 0.55) { for (const q of P.plan.places.slice()) if (over.includes(q.a)) { const y = P.plan.ceilH; P.put('pendant', q.x, q.z, 0, v, Math.min(y, 3.25)); if (y > 3.25) void 0; P.plan.lights.push({ x: q.x, y: Math.min(y, 3.25) - 1.15, z: q.z, c: P.theme.light, p: k * P.theme.bright, r: 4 }); } }

const wallItems = (P: Planner, kind: 'office' | 'public' | 'plant') => { const r = P.rng; let k = 0; return () => { k++; if (kind === 'plant') return r.chance(0.3) ? null : r.pick([{ a: 'switchgear' }, { a: 'storageRack', v: 1 }, { a: 'lockers' }, { a: 'cabinetTall', v: 1 }]); if (r.chance(0.25)) return null; const list: { a: string; v?: number; over?: [string, number, number] }[] = kind === 'office' ? [{ a: 'credenza', v: r.int(0, 2), over: ['artL', r.int(0, 1), 1.15] }, { a: 'copier' }, { a: 'waterCooler' }, { a: 'binTrio' }, { a: 'plantTree', v: r.int(0, 2) }, { a: 'lockers' }, { a: 'benchSeat', v: r.int(0, 1), over: ['artL', 0, 1.25] }, { a: 'bookshelf', v: r.int(0, 2) }] : [{ a: 'benchSeat', v: 1, over: ['artL', 1, 1.25] }, { a: 'plantPalm', v: r.int(0, 1) }, { a: 'credenza', v: 1, over: ['artL', 0, 1.15] }, { a: 'sculpture', v: r.int(0, 3) }, { a: 'plantTree', v: r.int(0, 2) }]; return list[(k * 3 + r.int(0, 2)) % list.length]; }; };

// ---- recipes ---------------------------------------------------------------------------------------------------------------------
const band = (P: Planner, want: number) => Math.min(want, P.band);
const RECIPES: Record<FloorType, (P: Planner) => void> = {
  office: (P) => {
    const r = P.rng, D = band(P, r.range(4.4, 5)), dens = P.p.roomLayout === 'cellular' ? 1 : P.p.roomLayout === 'open' ? 0.25 : 0.45 + P.p.interiorDensity * 0.45, open = r.int(0, 3);
    if (D > 3.3) rooms(P, D, (i) => r.pick<[string, number]>([['private', 3.3], ['private', 3.5], ['duo', 4.2], ['meeting', 5.4], ['private', 3.2], ['exec', 5.6], ['huddle', 3.2], i % 5 ? ['private', 3.4] : ['print', 3.2]]), { use: (e, n) => (P.smooth ? (e + open) % 5 !== 0 : e % 4 !== open || n < 4) && r.chance(dens + 0.12) });
    fill(P, () => [pod(r.int(2, 3), 0), r.pick([lounge, project, meetRound]), pod(1, 0), deskRow(2, 0), highT, r.pick([booths(2), loungeS]), pair, planters(2), plant(r)]);
    P.hug(wallItems(P, 'office'), 0.8); lightOpen(P);
  },
  openplan: (P) => {
    const r = P.rng, D = band(P, 4.4), side = r.int(0, 7), wood = r.int(0, 1), cell = P.p.roomLayout === 'cellular' ? 0.7 : P.p.roomLayout === 'open' ? 0 : 0.1 + P.p.interiorDensity * 0.25;
    if (D > 3.3 && cell > 0) rooms(P, D, () => r.pick<[string, number]>([['meeting', 5.4], ['huddle', 3.2], ['print', 3.2], ['meeting', 4.6], ['pantry', 4.4]]), { use: (e, n) => (n > 1 ? (e + side) % n === 0 || r.chance(cell - 0.1) : r.chance(cell)), glass: 0.95 });
    const st = P.p.arrangement === 'staggered';
    fill(P, (d) => [st && Math.round(d) % 2 ? pod(2, wood) : pod(3, wood), pod(2, wood), ...(r.chance(0.22) ? [lounge, creative] : []), pod(1, wood), deskRow(2, wood), highT, booths(2), meetRound, planters(2), pair, plant(r)], { gap: 1.05 });
    P.hug(wallItems(P, 'office'), 0.85); lightOpen(P);
  },
  executive: (P) => { const r = P.rng, D = band(P, 6); if (D > 3.6) rooms(P, D, (i) => (i % 4 === 1 ? ['meeting', 7.6] : i % 6 === 5 ? ['study', 5.2] : ['exec', r.range(5.8, 7)]), { use: (e, n) => n < 4 || (e + 1) % 5 !== 0 || r.chance(0.5), glass: 0.35 }); fill(P, () => [lounge, solo('reception', 1, 0.4, 1.4), loungeS, project, pair, solo('sculpture', r.int(0, 3)), planters(2), plant(r)], { gap: 1.4 }); P.hug(wallItems(P, 'public'), 0.9); lightOpen(P); },
  conference: (P) => { const r = P.rng, D = band(P, 5.6); if (D > 3.4) rooms(P, D, (i) => [['meeting', 8.4], ['meeting', 6], ['huddle', 3.4], ['meeting', 6.4], ['pantry', 4.6]][i % 5] as [string, number], { glass: 0.85, use: (_e, n) => n < 3 || r.chance(0.86) }); fill(P, () => [loungeS, highT, lounge, meetRound, pair, planters(2), solo('kiosk', 0, 0.5, 0.7), plant(r)], { gap: 1.2 }); P.hug(wallItems(P, 'public'), 0.9); lightOpen(P); },
  suites: (P) => { const r = P.rng, D = band(P, 5.2); if (D > 3.4) rooms(P, D, (i) => [['reception', 5], ['exec', 5.4], ['private', 3.4], ['meeting', 5.6], ['duo', 4.2], ['private', 3.3], ['waiting', 3.6], ['archive', 3]][i % 8] as [string, number], { glass: 0.45 }); fill(P, () => [r.pick([lounge, loungeS]), loungeS, highT, pair, planters(2), plant(r)], { gap: 1.2 }); P.hug(wallItems(P, 'office'), 0.95); lightOpen(P); },
  collab: (P) => { const r = P.rng, D = band(P, 4.2); if (D > 3.3) rooms(P, D, () => r.pick<[string, number]>([['huddle', 3.2], ['meeting', 5], ['lounge', 5], ['pantry', 4.6]]), { use: () => r.chance(0.28), glass: 1 }); fill(P, () => { const l = [creative, project, lounge, highT, meetRound, booths(3)]; for (let i = l.length - 1; i > 0; i--) { const j = r.int(0, i); [l[i], l[j]] = [l[j], l[i]]; } return [...l, booths(2), loungeS, deskRow(2, 1), pair, planters(1), plant(r)]; }, { gap: 1 }); P.hug(wallItems(P, 'office'), 0.8); lightOpen(P); pendants(P, ['highTable'], 0); },
  lounge: (P) => { const r = P.rng, D = band(P, 4.4); if (D > 3.4) rooms(P, D, () => r.pick<[string, number]>([['pantry', 4.8], ['lounge', 5.2], ['huddle', 3.2], ['treatment', 3.6]]), { use: () => r.chance(0.3), glass: 0.8 }); fill(P, () => { const l = [lounge, dine6(1), loungeS, highT, { w: 3.0, d: 2.7, fn: (g: G) => { g('island', 0, 0.2, 0, 1); for (let i = 0; i < 4; i++) g('barStool', -0.9 + i * 0.6, 1.02, PI, 2, 0, 0.2); } }]; const k = r.int(0, 4); return [l[k], l[(k + 1) % 5], l[(k + 3) % 5], loungeS, dine4(0, 0), pair, plant(r)]; }, { gap: 1 }); P.hug(() => r.pick([{ a: 'vending', v: r.int(0, 1) }, { a: 'waterCooler' }, { a: 'kitchenette', v: r.int(0, 1) }, { a: 'binTrio' }, { a: 'bookshelf', v: r.int(0, 2) }, { a: 'plantTree' }, { a: 'benchSeat', over: ['artL', 0, 1.25] as [string, number, number] }]), 1); lightOpen(P); pendants(P, ['island', 'highTable'], 1); },
  cafeteria: (P) => { const r = P.rng, c = r.int(0, 1), D = band(P, 5); P.hug(() => r.pick([{ a: 'servery' }, { a: 'servery' }, { a: 'trays' }, { a: 'vending', v: r.int(0, 1) }, { a: 'binTrio' }, { a: 'waterCooler' }]), 1); if (D > 3.6) rooms(P, D, () => ['kitchen', 6], { use: (e, n) => e === (n > 1 ? 2 % n : 0), glass: 0 }); fill(P, (d) => (d < 2.6 ? [banq, dine4(3, c), dine6(c), highT, plant(r)] : [r.pick([dine6(c), dine4(0, c)]), dine4(3, c), highT, planters(2), pair, plant(r)]), { gap: 0.75, core: 2.4, from: 1.35 }); lightOpen(P); pendants(P, ['diningTable'], 0, 0.32); },
  fitness: (P) => { const r = P.rng, D = band(P, 5); if (D > 3.6) rooms(P, D, () => r.pick<[string, number]>([['studio', 7.4], ['treatment', 3.6], ['lockers', 4.2], ['spa', 5]]), { use: (e, n) => (n > 1 ? e % 3 === 1 : r.chance(0.3)), glass: 0.6 }); fill(P, (d) => (d < 2.4 ? [solo('treadmill', 0, 0.25, 0.3, 0, PI), solo('bike', 0, 0.35, 0.4, r.next(), PI), mats, plant(r)] : [solo('powerRack', 0, 0.9, 0.5), solo('rackDumbbell', 0, 0.3, 1.1), solo('gymBench', 0, 0.6, 0.4), mats, solo('bike', 0, 0.35, 0.4, r.next(), PI), solo('gymBall', 0, 0.3, 0.3, r.next()), plant(r)]), { gap: 0.55, from: 1.45, step: 0.8 }); P.hug(() => r.pick([{ a: 'rackDumbbell' }, { a: 'waterCooler' }, { a: 'lockers' }, { a: 'benchSeat', v: 1 }, { a: 'vending', v: 1 }]), 1); lightOpen(P); },
  luxury: (P) => { const r = P.rng, D = band(P, 5.4); if (D > 3.6) rooms(P, D, () => r.pick<[string, number]>([['jewel', 6], ['shop', 6.6], ['lounge', 5.2]]), { use: (e, n) => (n > 1 ? e % 2 === 0 : r.chance(0.35)), glass: 0.9 }); fill(P, () => { const l = [solo('vitrine', 1, 0.5, 0.7), plinths, lounge, solo('displayTable', 1, 0.6, 0.8), dolls, solo('vitrine', 0, 0.5, 0.7)]; const k = r.int(0, 5); return [l[k], l[(k + 2) % 6], l[(k + 3) % 6], loungeS, solo('sculpture', r.int(0, 3)), pair, plant(r)]; }, { gap: 1.4 }); P.hug(() => r.pick([{ a: 'shelfRetail', v: 1 }, { a: 'vitrine', v: 1 }, { a: 'cashDesk' }, { a: 'sculpture', v: 1 }, { a: 'benchSeat', v: 1, over: ['artL', 1, 1.25] as [string, number, number] }]), 1); lightOpen(P); },
  retail: (P) => { const r = P.rng, D = band(P, 5.4); if (D > 3.6) rooms(P, D, () => ['shop', r.range(6, 8)], { use: (e, n) => (n > 1 ? e % 2 === 1 : r.chance(0.3)), glass: 1 }); fill(P, () => { const l = [solo('displayTable', 0, 0.5, 0.7), rails, dolls, plinths, solo('displayTable', 1, 0.5, 0.7), rails]; const k = r.int(0, 5); return [l[k], l[(k + 1) % 6], l[(k + 4) % 6], solo('clothesRail', 1, 0.4, 0.6, r.next()), solo('plinthDisplay', r.int(0, 2)), loungeS, plant(r)]; }, { gap: 1.1 }); P.hug(() => r.pick([{ a: 'shelfRetail', v: 0 }, { a: 'shelfRetail', v: 1 }, { a: 'cashDesk' }, { a: 'mannequin', v: r.int(0, 1) }]), 1); lightOpen(P); },
  skylounge: (P) => { const r = P.rng; let bar = 0; for (const [x, z, q] of [[0, 1, 0], [0, -1, PI], [1, 0, PI / 2], [-1, 0, -PI / 2]] as const) { if (bar > 1) break; const C = P.plan.core, o = (x ? C.hx : C.hz) + 1.62, g = barSet(r.int(0, 1)); for (const sh of [0, 3, -3, 5, -5]) if (P.group(P.cx + x * o + z * sh, P.cz + z * o - x * sh, q, g.w, g.d, (f) => g.fn(f, r), { core: 0.0, wall: 0.4, pad: 0.7 })) { bar++; break; } } fill(P, (d) => (d < 2.8 ? [pair, loungeS, plant(r)] : [lounge, { w: 2.7, d: 3.3, fn: (g: G) => g('piano', 0, -0.4, 0.3) }, loungeS, highT, pair, planters(2), plant(r)]), { gap: 1.1, from: 1.05 }); P.hug(wallItems(P, 'public'), 0.8); lightOpen(P); pendants(P, ['coffeeTable'], 2, 0.4); },
  observation: (P) => { const r = P.rng; P.pack(0.62, 3.2, () => [solo('telescope', 0, 0.1, 0.05, 0, PI)], { wall: 0.1 }); fill(P, (d) => (d < 3.2 ? [solo('benchSeat', 1, 0.3, 0.5, 0.2), pair, solo('kiosk', 0, 0.4, 0.5, 0, PI), plant(r)] : [loungeS, solo('vitrine', 1, 0.6, 0.8), solo('sculpture', 3, 0.5, 0.5), planters(2), solo('benchSeat', 1, 0.4, 0.6), solo('kiosk', 0, 0.4, 0.5), pair, plant(r)]), { gap: 1.7, from: 2.5 }); P.hug(() => r.pick([{ a: 'shelfRetail', v: 0 }, { a: 'cashDesk' }, { a: 'benchSeat', v: 1, over: ['artL', 1, 1.25] as [string, number, number] }, { a: 'vending' }, { a: 'plantPalm' }]), 1); lightOpen(P); },
  mechanical: (P) => { const r = P.rng; fill(P, () => { const l = [solo('ahuUnit', 0, 0.5, 1), solo('chiller', 0, 0.7, 1), { w: 3.6, d: 1.5, fn: (g: G) => { g('pump', -0.9, 0); g('pump', 0.9, 0); } }, solo('switchgear', 0, 0.4, 1.3), solo('genset', 0, 0.6, 1.1)]; const k = r.int(0, 4); return [l[k], l[(k + 1) % 5], l[(k + 2) % 5], solo('tankV', 0, 0.5, 0.5), solo('pump', 0, 0.4, 0.7), solo('tankV', 1, 0.4, 0.4), solo('storageRack', 0, 0.3, 0.8)]; }, { gap: 1.05, from: 2.1 }); P.hug(wallItems(P, 'plant'), 1); lightOpen(P, { step: 3 }); },
  service: (P) => { const r = P.rng, D = band(P, 5); if (D > 3.4) rooms(P, D, () => r.pick<[string, number]>([['workshop', 5.4], ['itroom', 5.6], ['archive', 3.6], ['lockers', 4.4], ['plantRoom', 5.8]]), { use: () => r.chance(0.6), glass: 0 }); fill(P, () => [{ w: 4.3, d: 1.6, fn: (g: G) => { g('storageRack', -1.05, 0, 0, 0); g('storageRack', 1.05, 0, 0, 1); } }, solo('workbench', 0, 0.4, 1.1), solo('tankV', r.int(0, 1), 0.5, 0.5), solo('storageRack', 1, 0.2, 0.9), solo('cleaningCart', 0, 0.3, 0.3), solo('serverRack', 0, 0.2, 0.9)], { gap: 1.05 }); P.hug(wallItems(P, 'plant'), 1); lightOpen(P, { step: 2.8 }); },
  penthouse: (P) => {
    const r = P.rng, D = band(P, 5.8), seq: [string, number][] = [['bed', 6], ['bath', 4.2], ['study', 4.8], ['bed', 5.6], ['bath', 3.8], ['dining', 5.6], ['studio', 5.6], ['lounge', 6]], k = r.int(0, 3);
    if (D > 3.6) rooms(P, D, (i) => seq[(i + k) % 8], { use: (e, n) => (n > 1 ? (e + k) % 3 !== 0 : (e + k) % 6 > 1), glass: 0.05 });
    let isl = 0, tv = 0; fill(P, () => [...(isl ? [] : [{ w: 3.2, d: 2.9, fn: (g: G) => { isl++; g('island', 0, 0.1, 0, 1); for (let i = 0; i < 4; i++) g('barStool', -0.9 + i * 0.6, 0.95, PI, 1, 0, 0.2); } }]), ...(tv > 1 ? [] : [{ w: 4.4, d: 4.4, fn: (g: G) => { tv++; g('rug', 0, 0, 0, 1); g('tvUnit', 0, -1.9, 0); g('sofa3', 0, 1.45, PI, 0, 0, 0.02); g('coffeeTable', 0, 0.1, 0, 3); g('armchair', -1.75, 0.2, PI / 2, 2, 0, 0.35); g('floorLamp', 1.7, 1.4, 0, 1); } }]), lounge, dine6(1), { w: 2.7, d: 3.3, fn: (g: G) => g('piano', 0, -0.4, 0.3) }, loungeS, pair, solo('sculpture', r.int(0, 3)), plant(r)], { gap: 1.3 });
    P.hug(() => r.pick([{ a: 'kitchenette', v: 1 }, { a: 'fireplace' }, { a: 'bookshelf', v: 1 }, { a: 'credenza', v: 1, over: ['artL', 1, 1.15] as [string, number, number] }, { a: 'wardrobe' }, { a: 'plantPalm' }]), 0.95); lightOpen(P); pendants(P, ['island'], 2, 0.6);
  },
  lobby: (P) => {
    const r = P.rng, E = P.m.entrance, C = P.plan.core, dx = E.nx, dz = E.nz, ax = Math.abs(dx) > Math.abs(dz), off = (ax ? C.hx : C.hz) + 2.9;
    // a clear axis from the doors to the desk, gates at both lift lobby mouths
    P.keep(E.x - dx * 6, E.z - dz * 6, Math.atan2(dx, dz), 1.7, 3.8);
    P.keep(E.x - dx * 4.6, E.z - dz * 4.6, Math.atan2(dx, dz), E.ew / 2, 1.4);
    const w = P.m.sys.w;
    for (const s of [-1, 1]) { const x = P.cx + s * (C.hx + 1.25), n = Math.max(2, Math.round((2 * w + 0.9) / 1.3)); for (let i = 0; i <= n; i++) { const z = P.cz + P.m.sys.zc - w - 0.45 + (i * (2 * w + 0.9)) / n; if (P.inside(x, z) > 1.2) P.put('turnstile', x, z, PI / 2); } }
    let placed = false;
    for (const sh of ax ? [w + 3.4, -w - 3.4, 6, -6] : [0, 2.4, -2.4]) for (const v of [r.int(0, 2), 1]) { if (placed) break; const x = P.cx + (ax ? Math.sign(dx) * off : sh), z = P.cz + (ax ? sh : Math.sign(dz) * off), q = ax ? (dx > 0 ? -PI / 2 : PI / 2) : dz > 0 ? PI : 0; placed = P.group(x, z, q, 4.6, 2.9, (g) => { g('reception', 0, -0.35, 0, v); for (const s of [-0.85, 0.85]) g('chairTask', s, 0.95, PI, 0, 0, 0.02); }, { core: 0.6, keep: false, pad: 0.5 }); if (placed) { P.plan.rooms.push({ kind: 'desk', name: 'Reception', poly: [], floor: '', tone: 0 }); P.put('ringLight', x, z, 0, 1, P.plan.ceilH); for (let i = 0; i < 6; i++) P.plan.lights.push({ x: x + Math.cos(i) * 0.7, y: P.plan.ceilH - 1.1, z: z + Math.sin(i) * 0.7, c: P.theme.light, p: 0.55, r: 6 }); } }
    fill(P, (d) => (d < 3 ? [lounge, loungeS, solo('sculpture', r.int(0, 3), 0.4, 0.4), planters(2), pair, plant(r)] : [lounge, { w: 2.6, d: 1.6, fn: (g: G) => { g('benchSeat', 0, 0, 0, 1); g('plantPalm', 1.05, 0.45, 0, 0); } }, loungeS, solo('kiosk', 0, 0.6, 0.7), solo('sculpture', r.int(0, 3), 0.5, 0.5), dine4(3, 1), pair, plant(r)]), { gap: 1.9, core: 2.2, from: 2.2, step: 1.1 });
    P.hug(wallItems(P, 'public'), 0.75); lightOpen(P, { step: 2.4, sp: 2.4 });
    let n = 0; for (const q of P.plan.places.slice()) if (q.a === 'coffeeTable' && n++ < 6) { P.put('ringLight', q.x, q.z, 0, 0, P.plan.ceilH); P.plan.lights.push({ x: q.x, y: P.plan.ceilH - 1.1, z: q.z, c: P.theme.light, p: 1.3, r: 7 }); }
  },
};

/** Washrooms, IT, stores and electrical closets inside the core. */
function coreRooms(P: Planner) {
  const C = P.plan.core, r = P.rng, X = P.cx, Z = P.cz, L = P.plan.lights, cy = Math.min(2.7, P.plan.h - 0.3);
  const light = (x: number, z: number, fx: string, y: number, p: number, c: [number, number, number] = P.theme.light) => { P.put(fx, x, z, 0, 0, y, 0.5); L.push({ x, y: y - 0.04, z, c, p, r: 5 }); };
  for (const q of C.rooms) {
    const w = q.x1 - q.x0, d = q.z1 - q.z0, mx = X + (q.x0 + q.x1) / 2, mz = Z + (q.z0 + q.z1) / 2, door = C.doors.find((e) => e.x > q.x0 && e.x < q.x1 && Math.min(Math.abs(e.z - q.z0), Math.abs(e.z - q.z1)) < 0.3), out = door ? (Math.abs(door.z - q.z1) < Math.abs(door.z - q.z0) ? 1 : -1) : 1;
    const back = Z + (out > 0 ? q.z0 : q.z1), front = Z + (out > 0 ? q.z1 : q.z0), rb = out > 0 ? 0 : PI, put = (a: string, x: number, off: number, v = 0, y = 0) => { const o = dims(a, v)[1] / 2 + 0.03 + off; P.put(a, x, back + out * o, rb, v, y); };
    P.room = P.plan.rooms.length; const name = { lobby: 'Lift lobby', wc: q.v ? "Women's washroom" : "Men's washroom", stair: q.v ? 'Stair B' : 'Stair A', vestibule: 'Service vestibule', server: 'IT room', janitor: 'Cleaners store', electric: 'Electrical riser', passage: 'Fire lobby' }[q.kind];
    P.plan.rooms.push({ kind: 'core:' + q.kind, name, poly: [[X + q.x0, Z + q.z1], [X + q.x1, Z + q.z1], [X + q.x1, Z + q.z0], [X + q.x0, Z + q.z0]], floor: q.kind === 'lobby' ? P.theme.lobbyFloor : q.kind === 'wc' ? 'fTile' : q.kind === 'stair' ? '' : 'fEpoxy', tone: 0 });
    if (q.kind === 'lobby') { const n = Math.max(3, Math.round(w / 2.1)); for (let i = 0; i < n; i++) { const x = X + q.x0 + (w * (i + 0.5)) / n; light(x, mz, 'downlight', C.lobbyH, 0.62); if (i % 2) P.put('sprinkler', x + 0.8, mz, 0, 0, C.lobbyH); } for (const s of [-1, 1]) P.put('exitSign', X + s * (C.hx + 0.35), Z + P.m.sys.zc + P.m.sys.w * 0.55, PI / 2, 0, P.plan.ceilH > 3.6 ? 3.4 : P.plan.ceilH); } else if (q.kind === 'wc') {
      const side = door!.x < (q.x0 + q.x1) / 2 ? 1 : -1, n = Math.max(1, Math.floor((w - 0.3) / 1.0)), depth = d;
      for (let i = 0; i < n; i++) { const x = X + q.x0 + 0.55 + i * 1.0; if (q.v === 0 && i < Math.min(3, n - 1)) put('urinalPan', x, 0, 0, 0); else put('wcStall', x, 0); }
      if (depth > 3.4) { const bx = X + (side > 0 ? q.x1 - 1.15 : q.x0 + 1.15); if (w > 3.4) P.put('basinRun', bx, front - out * 0.33, rb + PI); else P.put('basinRun', X + (side > 0 ? q.x1 - 0.33 : q.x0 + 0.33), mz + out * 0.6, side > 0 ? -PI / 2 : PI / 2); P.put('bin', X + (side > 0 ? q.x1 - 2.5 : q.x0 + 2.5), front - out * 0.2, 0, 0); P.put('handDryer', X + (side > 0 ? q.x1 - 2.7 : q.x0 + 2.7), front - out * 0.005, rb + PI, 0, 1.05); }
      for (let i = 0; i < Math.max(2, Math.round(w / 1.8)); i++) for (const k of [0.25, 0.75]) light(X + q.x0 + (w * (i + 0.5)) / Math.max(2, Math.round(w / 1.8)), Z + q.z0 + d * k, 'downlight', cy, 0.4, [1, 0.94, 0.86]);
    } else if (q.kind === 'server') { for (let x = q.x0 + 0.5; x < q.x1 - 0.32; x += 0.63) put('serverRack', X + x, 0.35); if (d > 3.6) { for (let x = q.x0 + 1.9; x < q.x1 - 0.32; x += 0.63) if (Math.abs(x - door!.x) > 1.1) P.put('serverRack', X + x, front - out * 0.62, rb); } light(mx, mz, 'troffer', cy, 0.8, [0.86, 0.94, 1]); } else if (q.kind === 'janitor') { put('storageRack', mx - Math.min(1.05, w / 2 - 1.05), 0, 0); if (w > 4.4) put('storageRack', mx + 1.1, 0, 1); P.put('cleaningCart', X + q.x0 + 0.5, mz + out * 0.2, 0); if (d > 3) P.put('lockers', X + q.x1 - 0.3, mz, -PI / 2); light(mx, mz, 'troffer', cy, 0.7, [1, 0.95, 0.88]); } else if (q.kind === 'electric') { if (w > 3.5) put('switchgear', mx, 0); else put('cabinetTall', mx, 0, 1); light(mx, mz, 'troffer', cy, 0.6, [0.9, 0.96, 1]); } else if (q.kind === 'vestibule') { light(mx, mz, 'panelLight', cy, 0.7, [1, 0.95, 0.88]); P.put('extinguisher', X + q.x0 + 0.02, mz, PI / 2, 0, 0.45); } else if (q.kind === 'passage') light(mx, mz, 'downlight', cy, 0.5); else if (q.kind === 'stair') { L.push({ x: X + q.x0 + 0.7, y: 2.6, z: mz, c: [0.95, 0.97, 1], p: 0.8 * P.p.stairLight, r: 5 }, { x: X + q.x1 - 0.7, y: 3.2, z: mz, c: [0.95, 0.97, 1], p: 0.8 * P.p.stairLight, r: 5 }); }
    P.room = 0;
  }
  // doors of the core, signs next to them
  for (const e of C.doors) {
    const x = X + e.x, z = Z + e.z, w = e.w, fire = e.type !== 'wood', out = Math.abs(e.z) > C.hz - 0.4 ? Math.sign(e.z) : e.label === 'STAIR A' || e.label === 'STAIR B' ? 1 : -1;
    const n = w > 1.2 ? 2 : 1;
    for (let k = 0; k < n; k++) { const h = n > 1 ? (k ? 1 : -1) : -1; P.plan.doors.push({ x: x + h * (w / 2 - 0.02), z: z + out * 0.06, r: h > 0 ? PI : 0, type: fire ? 'doorSteel' : 'doorWood', open: 0, swing: (h > 0 ? 1 : -1) * (out > 0 ? -1 : 1) * -1, w: w / n - 0.03, h: e.h }); }
    const sx = x + w / 2 + 0.28, sz = Z + (Math.abs(e.z) > C.hz - 0.4 ? out * C.hz : e.z + 0.125 * out) + out * 0.024;
    P.put(e.label === 'MEN' ? 'signWc' : e.label === 'WOMEN' ? 'signWc' : e.label.startsWith('STAIR') ? 'signStair' : 'roomSign', sx, sz, out > 0 ? 0 : PI, e.label === 'WOMEN' ? 1 : 0, 1.5);
  }
  // safety equipment next to the lift lobby
  for (const s of [-1, 1]) { const x = X + s * (C.hx + 0.024), z = Z + P.m.sys.zc + P.m.sys.w + 0.6; if (Math.abs(z - Z) < C.hz - 0.5) P.put(s > 0 ? 'hoseCabinet' : 'extinguisher', x, z, s > 0 ? PI / 2 : -PI / 2, 0, s > 0 ? 0.7 : 0.45); const z2 = Z + P.m.sys.zc - P.m.sys.w - 0.55; if (Math.abs(z2 - Z) < C.hz - 0.4) P.put('thermostat', x, z2, s > 0 ? PI / 2 : -PI / 2, 0, 1.45); }
  void r;
}

/** Sockets, switches and signs on the partitions. */
function wallFittings(P: Planner) {
  for (const w of P.plan.walls) {
    const e = edgeOf(w.a, w.b);
    if (!w.glass) for (let u = 1.1; u < e.len - 0.6; u += 2.6) { if (w.ops.some((o) => u > o.u0 - 0.3 && u < o.u1 + 0.3)) continue; for (const s of [1, -1]) P.put('socket', w.a[0] + e.tx * u + e.nx * s * (w.th / 2 + 0.001), w.a[1] + e.tz * u + e.nz * s * (w.th / 2 + 0.001), Math.atan2(e.nx * s, e.nz * s), 0, 0.3); }
    for (const o of w.ops) { const u = o.u1 + 0.24 < e.len - 0.1 ? o.u1 + 0.22 : o.u0 - 0.22; if (u < 0.12) continue; if (!w.glass) P.put('lightSwitch', w.a[0] + e.tx * u + e.nx * (w.th / 2 + 0.001), w.a[1] + e.tz * u + e.nz * (w.th / 2 + 0.001), Math.atan2(e.nx, e.nz), 0, 1.08); P.put('roomSign', w.a[0] + e.tx * u - e.nx * (w.th / 2 + 0.001), w.a[1] + e.tz * u - e.nz * (w.th / 2 + 0.001), Math.atan2(-e.nx, -e.nz), 0, 1.45); }
  }
}

export function furnish(P: Planner) {
  RECIPES[P.plan.type](P);
  coreRooms(P);
  ensureAccess(P);
  wallFittings(P);
}
