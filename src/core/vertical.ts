import type { Params } from '../state/params';
import type { Core } from './massing';
import type { Pt } from './poly';
import { clamp } from './rng';

/**
 * Building-wide vertical circulation. Lift shafts and stairwells keep one fixed plan position from the ground floor to
 * the last floor they serve; as the core shrinks towards the top the outer banks drop off, exactly like in real towers.
 * All coordinates are local to the core centre.
 */
export const CORE_MIN_X = 3.3, CORE_MIN_Z = 3.8;
export const PITCH = 2.3, TW = 0.25, DOOR_W = 1.1, DOOR_H = 2.2;
const SX = 3.05;

export interface Shaft {
  id: number; x: number; hw: number; z0: number; z1: number;
  /** lobby side face and the direction from the shaft towards the lobby */
  face: number; out: 1 | -1;
  top: number; service: boolean;
}
export interface Well { id: number; x0: number; x1: number; z0: number; z1: number; face: number; doorX: number; top: number; main: boolean }
export interface CoreSys { w: number; zc: number; a1: number; a2: number; a3: number; b1: number; b2: number; b3: number; s0: number; shafts: Shaft[]; wells: Well[]; x: number; z: number }

export type CoreRoomKind = 'lobby' | 'wc' | 'stair' | 'vestibule' | 'server' | 'janitor' | 'electric' | 'passage';
export interface CoreRoom { kind: CoreRoomKind; x0: number; x1: number; z0: number; z1: number; v: number }
export interface CoreDoor { x: number; z: number; w: number; h: number; type: 'fire' | 'wood' | 'service'; inward: 1 | -1; label: string }
export interface WallBox { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number; outer: boolean }
export interface CorePlan { hx: number; hz: number; rooms: CoreRoom[]; doors: CoreDoor[]; walls: WallBox[]; lifts: Shaft[]; wells: Well[]; lobbyH: number }

export function coreSystem(p: Params, cores: Core[], towerStart: number, roofAccess: boolean): CoreSys {
  const N = cores.length, zMin = Math.min(...cores.map((c) => c.hz));
  const w = clamp(zMin - 2.75, 1, 1.5), zc = 0.2;
  const a1 = zc + w, a2 = a1 + 0.25 + 2.05, a3 = a2 + 0.2, b1 = zc - w, b2 = b1 - 0.25 - 2.5, b3 = b2 - 0.2, s0 = b3 - 2.65;
  const topOf = (ok: (c: Core) => boolean) => { let t = -1; for (let i = 0; i < N; i++) { if (!ok(cores[i])) break; t = i; } return t; };
  const shafts: Shaft[] = [];
  const want = Math.round(clamp(p.elevators, 1, 16));
  const add = (x: number, plus: boolean) => {
    if (shafts.filter((s) => !s.service).length >= want) return;
    const top = topOf((c) => Math.abs(x) + PITCH / 2 + 0.1 <= c.hx);
    if (top < Math.min(2, N - 1)) return;
    shafts.push({ id: shafts.length, x, hw: 1.05, z0: plus ? a1 + 0.25 : b2, z1: plus ? a2 : b1 - 0.25, face: plus ? a1 : b1, out: plus ? -1 : 1, top, service: false });
  };
  for (let k = 0; k < 6; k++) { add(-(k + 0.5) * PITCH, true); add((k + 0.5) * PITCH, true); if (k < 4) { add(-(SX + 0.2 + (k + 0.5) * PITCH), false); add(SX + 0.2 + (k + 0.5) * PITCH, false); } }
  if (p.serviceLift) {
    const top = topOf((c) => c.hz >= -s0 + 1.35 + TW && c.hx >= 1.45 + TW);
    if (top >= Math.min(2, N - 1)) shafts.push({ id: shafts.length, x: 0, hw: 1.25, z0: s0 + 0.25, z1: b3, face: s0, out: -1, top, service: true });
  }
  const wells: Well[] = [{ id: 0, x0: -SX, x1: SX, z0: b2, z1: b1 - 0.25, face: b1, doorX: -SX + 0.68, top: N - 1 + (roofAccess ? 1 : 0), main: true }];
  const t2 = topOf((c) => c.hz >= a3 + 2.5 + 0.25 && c.hx >= SX + 0.2 + TW);
  if (t2 >= 1) wells.push({ id: 1, x0: -SX, x1: SX, z0: a3, z1: a3 + 2.5, face: a3 + 2.7, doorX: -SX + 0.68, top: t2, main: false });
  void towerStart;
  return { w, zc, a1, a2, a3, b1, b2, b3, s0, shafts, wells, x: cores[0].x, z: cores[0].z };
}

/** Open voids through the slab that forms the floor of level `i`. */
export function slabVoids(s: CoreSys, i: number): Pt[][] {
  if (i <= 0) return [];
  const rect = (x0: number, x1: number, z0: number, z1: number): Pt[] => [[s.x + x0, s.z + z1], [s.x + x1, s.z + z1], [s.x + x1, s.z + z0], [s.x + x0, s.z + z0]];
  return [
    ...s.shafts.filter((q) => i <= q.top).map((q) => rect(q.x - q.hw, q.x + q.hw, q.z0, q.z1)),
    ...s.wells.filter((q) => i <= q.top).map((q) => rect(q.x0, q.x1, q.z0, q.z1)),
  ];
}

/** Walls, doors and rooms of the core on one level. `h` is the clear height up to the slab. */
export function corePlan(s: CoreSys, c: Core, i: number, h: number): CorePlan {
  const { hx, hz } = c, walls: WallBox[] = [], doors: CoreDoor[] = [], rooms: CoreRoom[] = [];
  const lobbyH = Math.min(2.9, h - 0.3), dh = Math.min(DOOR_H, h - 0.35);
  const X0 = -hx + TW, X1 = hx - TW;
  type Op = [number, number, number];
  const run = (along: 'x' | 'z', a0: number, a1: number, t0: number, t1: number, ops: Op[] = [], outer = false) => {
    if (a1 - a0 < 0.01) return;
    const put = (p0: number, p1: number, y0: number, y1: number) => { if (p1 - p0 > 0.004 && y1 - y0 > 0.004) walls.push(along === 'x' ? { x0: p0, x1: p1, z0: t0, z1: t1, y0, y1, outer } : { x0: t0, x1: t1, z0: p0, z1: p1, y0, y1, outer }); };
    let t = a0;
    for (const [o0, o1, oh] of ops.slice().sort((q, r) => q[0] - r[0])) { put(t, o0, 0, h); put(o0, o1, oh, h); t = o1; }
    put(t, a1, 0, h);
  };
  const lifts = s.shafts.filter((q) => i <= q.top), wells = s.wells.filter((q) => i <= q.top);
  const op = (x: number, w: number, hh = dh): Op => [x - w / 2, x + w / 2, hh];
  const plus = lifts.filter((q) => q.out < 0 && !q.service), minus = lifts.filter((q) => q.out > 0), svc = lifts.find((q) => q.service);
  const A = wells.find((q) => q.main), B = wells.find((q) => !q.main);
  // the lobby runs through the core and opens to the floor at both ends
  rooms.push({ kind: 'lobby', x0: -hx, x1: hx, z0: s.b1, z1: s.a1, v: 0 });
  for (const q of [-1, 1]) run('z', -hz, hz, q > 0 ? hx - TW : -hx, q > 0 ? hx : -hx + TW, [[s.b1, s.a1, lobbyH]], true);
  run('x', X0, X1, s.a1, s.a1 + 0.25, plus.map((q) => op(q.x, DOOR_W)));
  run('x', X0, X1, s.a2, s.a3);
  const cuts = new Set<number>(); for (const q of plus) { cuts.add(q.x - PITCH / 2); cuts.add(q.x + PITCH / 2); }
  for (const x of cuts) run('z', s.a1 + 0.25, s.a2, x - 0.1, x + 0.1);
  run('x', X0, X1, s.b1 - 0.25, s.b1, [...minus.map((q) => op(q.x, DOOR_W)), ...(A ? [op(A.doorX, 1.0)] : [])]);
  run('x', X0, X1, s.b3, s.b2);
  if (A) { doors.push({ x: A.doorX, z: s.b1 - 0.125, w: 1, h: dh, type: 'fire', inward: -1, label: 'STAIR A' }); rooms.push({ kind: 'stair', x0: A.x0, x1: A.x1, z0: A.z0, z1: A.z1, v: 0 }); }
  const mc = new Set<number>([-SX - 0.1, SX + 0.1]); for (const q of minus) mc.add(q.x + Math.sign(q.x) * (PITCH / 2));
  for (const x of mc) run('z', s.b2, s.b1 - 0.25, x - 0.1, x + 0.1);

  // ---- front zone: second stair, washrooms, electrical riser ---------------------------------
  const fz = hz - TW, dA = fz - s.a3, front: Op[] = [], door = (x: number, side: 1 | -1, w: number, type: CoreDoor['type'], label: string) => {
    (side > 0 ? front : back).push(op(x, w));
    doors.push({ x, z: side * (hz - TW / 2), w, h: dh, type, inward: -side as 1 | -1, label });
  };
  const back: Op[] = [];
  if (dA >= 1.6) {
    let sx = 0;
    if (B) {
      rooms.push({ kind: 'stair', x0: B.x0, x1: B.x1, z0: B.z0, z1: B.z1, v: 1 });
      for (const q of [-1, 1]) run('z', s.a3, fz, q > 0 ? SX : -SX - 0.2, q > 0 ? SX + 0.2 : -SX);
      run('x', -SX, SX, B.z1, B.z1 + 0.2, [op(B.doorX, 1)]);
      doors.push({ x: B.doorX, z: B.z1 + 0.1, w: 1, h: dh, type: 'fire', inward: -1, label: 'STAIR B' });
      const e = fz - B.z1 - 0.2;
      front.push([-SX + 0.05, -SX + 1.35, dh]);
      if (e > 0.02) {
        run('z', B.z1 + 0.2, fz, -SX + 1.4, -SX + 1.55);
        rooms.push({ kind: 'passage', x0: -SX, x1: -SX + 1.4, z0: B.z1 + 0.2, z1: fz, v: 0 });
        if (e > 1.1) { rooms.push({ kind: 'electric', x0: -SX + 1.55, x1: SX, z0: B.z1 + 0.2, z1: fz, v: 0 }); door(0.6, 1, 0.95, 'service', 'ELECTRICAL'); }
      }
      sx = SX + 0.2;
    } else run('z', s.a3, fz, -0.1, 0.1);
    const x0 = sx || 0.1, ww = X1 - x0;
    if (ww >= 2.1) for (const q of [-1, 1]) {
      const r = { x0: q > 0 ? x0 : X0, x1: q > 0 ? X1 : -x0 };
      rooms.push({ kind: 'wc', ...r, z0: s.a3, z1: fz, v: q > 0 ? 1 : 0 });
      door(q > 0 ? r.x0 + 0.75 : r.x1 - 0.75, 1, 0.95, 'wood', q > 0 ? 'WOMEN' : 'MEN');
    }
  }
  run('x', X0, X1, hz - TW, hz, front, true);

  // ---- rear zone: service lift, IT room, cleaners store ----------------------------------------
  const bz = -hz + TW, dB = s.b3 - bz;
  if (dB >= 1.6) {
    let sx = 0.1;
    if (svc) {
      for (const q of [-1, 1]) run('z', bz, s.b3, q > 0 ? 1.25 : -1.45, q > 0 ? 1.45 : -1.25);
      run('x', -1.25, 1.25, s.s0, s.s0 + 0.25, [op(0, 1.5)]);
      rooms.push({ kind: 'vestibule', x0: -1.25, x1: 1.25, z0: bz, z1: s.s0, v: 0 });
      door(0, -1, 1.3, 'service', 'SERVICE');
      sx = 1.45;
    } else run('z', bz, s.b3, -0.1, 0.1);
    if (X1 - sx >= 1.7) for (const q of [-1, 1]) {
      const r = { x0: q > 0 ? sx : X0, x1: q > 0 ? X1 : -sx };
      rooms.push({ kind: q > 0 ? 'server' : 'janitor', ...r, z0: bz, z1: s.b3, v: 0 });
      door(q > 0 ? r.x0 + 0.8 : r.x1 - 0.8, -1, 0.95, 'service', q > 0 ? 'IT ROOM' : 'STORE');
    }
  }
  run('x', X0, X1, -hz, -hz + TW, back, true);
  return { hx, hz, rooms, doors, walls, lifts, wells, lobbyH };
}

// ---- stairs ---------------------------------------------------------------------------------------
export interface Seg { k: 'run' | 'turn' | 'flat'; x0: number; x1: number; z0: number; z1: number; y0: number; y1: number; n: number; dir: 1 | -1 }

/**
 * Flights and landings of one storey, heights relative to its floor. Always ends above the door landing. `below` is the
 * height of the storey underneath: a lobby stair arrives further out than the next one starts, so its landing reaches out.
 */
export function stairSegs(q: Well, h: number, curved: boolean, below?: number): Seg[] {
  const out: Seg[] = [], nf = 2 * Math.max(1, Math.ceil(h / 4.5)), fr = h / nf, L = q.x1 - q.x0;
  const lw = (q.z1 - q.z0 - 0.1) / 2, lane = (k: number): [number, number] => (k % 2 === 0 ? [q.z0, q.z0 + lw] : [q.z1 - lw, q.z1]);
  const wind = curved && L > 4;
  for (let k = 0; k < nf; k++) {
    const tr = wind ? 3 : 0, n = Math.max(3, Math.round(fr / 0.17)) - tr;
    const y0 = k * fr, r = fr / (n + tr), going = Math.min(0.3, (L - 2.5) / Math.max(1, n - 1)), rl = going * (n - (wind ? 0 : 1));
    const up = k % 2 === 0, xa = q.x1 - 1.25 - (wind ? 0 : (L - 2.5 - rl) * 0.5), xs = xa - rl, [z0, z1] = lane(k);
    if (up) {
      out.push({ k: 'run', x0: xs, x1: xa, z0, z1, y0, y1: y0 + r * n, n, dir: 1 });
      if (wind) out.push({ k: 'turn', x0: xa, x1: q.x1, z0: q.z0, z1: q.z1, y0: y0 + r * n, y1: y0 + fr + r * 3, n: 6, dir: 1 });
      else out.push({ k: 'flat', x0: xa, x1: q.x1, z0: q.z0, z1: q.z1, y0: y0 + fr, y1: y0 + fr, n: 0, dir: 1 });
    } else {
      out.push({ k: 'run', x0: xs, x1: xa, z0, z1, y0: y0 + r * tr, y1: y0 + fr, n, dir: -1 });
      if (k + 1 < nf) out.push({ k: 'flat', x0: q.x0, x1: xs, z0: q.z0, z1: q.z1, y0: y0 + fr, y1: y0 + fr, n: 0, dir: -1 });
    }
  }
  const first = out[0], last = out[out.length - 1];
  out.unshift({ k: 'flat', x0: q.x0, x1: Math.min(first.x0, last.x0), z0: q.z0, z1: q.z1, y0: 0, y1: 0, n: 0, dir: 1 });
  if (below) { const a = out[0].x1, b = landingEdge(q, below, curved); if (b > a + 0.005) out.unshift({ k: 'flat', x0: a, x1: b, z0: q.z1 - lw, z1: q.z1, y0: 0, y1: 0, n: 0, dir: 1 }); }
  return out;
}

/** Where the storey landing of a stairwell ends: the flight coming up from below arrives exactly there. */
export const landingEdge = (w: Well, h: number, curved: boolean) => Math.min(...stairSegs(w, h, curved).filter((g) => g.k === 'run').map((g) => g.x0));

/** Walking height on one segment, or null when (x, z) is not on it. Smooth ramps keep the camera steady. */
export function segHeight(s: Seg, x: number, z: number): number | null {
  if (x < s.x0 - 0.02 || x > s.x1 + 0.02) return null;
  if (s.k === 'flat') return z < s.z0 - 0.06 || z > s.z1 + 0.06 ? null : s.y0;
  if (s.k === 'run') {
    if (z < s.z0 - 0.06 || z > s.z1 + 0.06) return null;
    const t = clamp((x - s.x0) / (s.x1 - s.x0), 0, 1), u = s.dir > 0 ? t : 1 - t;
    return s.y0 + (s.y1 - s.y0) * clamp(u + 0.5 / s.n, 0, 1);
  }
  const zc = (s.z0 + s.z1) / 2, a = Math.atan2(z - zc, Math.max(0.001, x - s.x0));
  return s.y0 + (s.y1 - s.y0) * clamp(a / Math.PI + 0.5 + 0.04, 0, 1);
}
