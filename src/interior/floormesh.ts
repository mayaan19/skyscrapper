import * as THREE from 'three';
import { asset } from '../assets/library';
import { Ctx, Frame, type V3 } from '../build/sink';
import { finalize, release, unit, type Built, type MaterialSource } from '../build/tower';
import { edgeOf, offsetSame, type Pt } from '../core/poly';
import type { MaterialLibrary } from '../render/materials';
import type { DoorP, FloorPlan, Place, WallP } from './planner';

/** Movable door leaf: which instances to touch and where its hinge is. */
export interface DoorRef { d: DoorP; meshes: THREE.InstancedMesh[]; k: number; sx: number }
export interface FloorMesh { plan: FloorPlan; y: number; group: THREE.Group; ceil: THREE.Group; furn: THREE.Group; doors: DoorRef[]; tris: number; setDoor(k: number, a: number): void; dispose(): void }

const rect = (x0: number, x1: number, z0: number, z1: number): Pt[] => [[x0, z1], [x1, z1], [x1, z0], [x0, z0]];

function buildWall(c: Ctx, w: WallP, y: number, wood: number, floorTone: number) {
  const e = edgeOf(w.a, w.b), f = new Frame(c, w.a[0], y, w.a[1], e.tx, e.tz), t = w.th / 2, L = e.len;
  void floorTone;
  const spans: [number, number][] = []; let u = 0; for (const o of w.ops) { spans.push([u, o.u0]); u = o.u1; } spans.push([u, L]);
  if (w.glass) {
    const m = 'metalB';
    for (const [a, b] of spans) {
      if (b - a < 0.02) continue;
      f.box(m, a, b, 0, 0.045, -0.024, 0.024); f.box(m, a, b, w.h - 0.05, w.h, -0.024, 0.024);
      const n = Math.max(1, Math.round((b - a) / 1.25)); for (let i = 0; i <= n; i++) f.box(m, a + ((b - a) * i) / n - 0.016, a + ((b - a) * i) / n + 0.016, 0.045, w.h - 0.05, -0.024, 0.024);
      f.box('glassI', a, b, 0.045, w.h - 0.05, -0.005, 0.005); f.box('paper', a, b, 1.04, 1.05, 0.0055, 0.0062); f.box('paper', a, b, 1.5, 1.506, 0.0055, 0.0062);
    }
    for (const o of w.ops) { f.box(m, o.u0, o.u1, o.h, o.h + 0.045, -0.026, 0.026); if (w.h - o.h > 0.15) f.box('glassI', o.u0, o.u1, o.h + 0.045, w.h - 0.05, -0.005, 0.005); f.box(m, o.u0, o.u1, w.h - 0.05, w.h, -0.024, 0.024); f.box('steelI', o.u0, o.u1, 0, 0.008, -0.05, 0.05); }
    return;
  }
  const lean = Math.hypot(w.bt[0] - w.b[0], w.bt[1] - w.b[1]) > 0.012;
  if (lean && !w.ops.length) {
    const q = (p: Pt, s: number): Pt => [p[0] + e.nx * s, p[1] + e.nz * s];
    c.prism(w.mat, [q(w.a, t), q(w.b, t), q(w.b, -t), q(w.a, -t)], y, [q(w.a, t), q(w.bt, t), q(w.bt, -t), q(w.a, -t)], y + w.h, 'none', w.tone, wood);
  } else {
    for (const [a, b] of spans) if (b - a > 0.004) f.box(w.mat, a, b, 0, w.h, -t, t, w.tone, wood);
    for (const o of w.ops) f.box(w.mat, o.u0, o.u1, o.h, w.h, -t, t, w.tone, wood);
  }
  const sk = w.mat === 'wPaint' && w.tone !== 3 ? 'skirtI' : 'skirtD';
  for (const [a, b] of spans) if (b - a > 0.05) for (const s of [1, -1]) f.box(sk, a, b, 0, 0.085, s > 0 ? t : -t - 0.013, s > 0 ? t + 0.013 : -t);
  for (const o of w.ops) { const m = wood > 0.6 ? 'woodB' : 'metalB'; for (const x of [o.u0, o.u1]) f.box(m, x - 0.022, x + 0.022, 0, o.h + 0.03, -t - 0.02, t + 0.02); f.box(m, o.u0 + 0.022, o.u1 - 0.022, o.h - 0.015, o.h + 0.03, -t - 0.02, t + 0.02); f.box('steelI', o.u0, o.u1, 0, 0.007, -t - 0.01, t + 0.01); }
}

/** Finishes on core walls: thin panels with the same openings as the structure behind them. */
function buildCoreFinish(c: Ctx, cl: Ctx, plan: FloorPlan, y: number, H: number) {
  const C = plan.core, th = plan.theme, X = plan.cx, Z = plan.cz, wood = th.wood, D = 0.02;
  const put = (mat: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, tone: number) => new Frame(c, X, y, Z).box(mat, x0, x1, y0, Math.min(y1, H), z0, z1, tone, wood);
  const outMat = plan.type === 'lobby' ? th.lobbyWall : plan.type === 'mechanical' || plan.type === 'service' ? 'wBlock' : plan.i % 3 === 1 ? th.feature : th.wall;
  for (const w of C.walls) {
    if (!w.outer) continue;
    const zf = Math.abs(w.x1 - w.x0) > Math.abs(w.z1 - w.z0) && Math.abs(Math.abs(w.z0 + w.z1) / 2 - C.hz) < 0.3 && w.x1 - w.x0 > 0.26 ? Math.sign(w.z0 + w.z1) : 0, xf = !zf && Math.abs(Math.abs(w.x0 + w.x1) / 2 - C.hx) < 0.3 ? Math.sign(w.x0 + w.x1) : 0;
    if (zf) { const a = zf > 0 ? C.hz : -C.hz - D, x0 = w.x0 < -C.hx + 0.26 ? -C.hx - D : w.x0, x1 = w.x1 > C.hx - 0.26 ? C.hx + D : w.x1; put(outMat, x0, x1, w.y0, w.y1, a, a + D, th.accentTone); if (w.y0 < 0.1) put('skirtD', x0, x1, 0, 0.1, zf > 0 ? a + D : a - 0.012, zf > 0 ? a + D + 0.012 : a, 0); }
    if (xf) { const a = xf > 0 ? C.hx : -C.hx - D; put(outMat, a, a + D, w.y0, w.y1, w.z0, w.z1, th.accentTone); if (w.y0 < 0.1) put('skirtD', xf > 0 ? a + D : a - 0.012, xf > 0 ? a + D + 0.012 : a, 0, 0.1, w.z0, w.z1, 0); }
  }
  const cy = Math.min(2.7, plan.h - 0.3);
  for (const r of C.rooms) {
    if (r.kind === 'stair') continue;
    const mat = r.kind === 'lobby' ? th.lobbyWall : r.kind === 'wc' ? 'wTile' : 'wPaint', tone = r.kind === 'lobby' ? th.tone : 1, top = r.kind === 'lobby' ? C.lobbyH : cy, d = 0.012;
    for (const w of C.walls) {
      const ox0 = Math.max(w.x0, r.x0), ox1 = Math.min(w.x1, r.x1), oz0 = Math.max(w.z0, r.z0), oz1 = Math.min(w.z1, r.z1); if (w.y0 >= top) continue;
      const P = (x0: number, x1: number, z0: number, z1: number) => { put(mat, x0, x1, w.y0, Math.min(w.y1, top), z0, z1, tone); };
      if (Math.abs(w.z1 - r.z0) < 0.02 && ox1 - ox0 > 0.01) P(ox0, ox1, r.z0, r.z0 + d);
      if (Math.abs(w.z0 - r.z1) < 0.02 && ox1 - ox0 > 0.01) P(ox0, ox1, r.z1 - d, r.z1);
      if (Math.abs(w.x1 - r.x0) < 0.02 && oz1 - oz0 > 0.01) P(r.x0, r.x0 + d, oz0, oz1);
      if (Math.abs(w.x0 - r.x1) < 0.02 && oz1 - oz0 > 0.01) P(r.x1 - d, r.x1, oz0, oz1);
    }
    cl.poly('cPlaster', rect(X + r.x0, X + r.x1, Z + r.z0, Z + r.z1), [], y + top, false);
    if (r.kind === 'lobby') { const f = new Frame(cl, X, y, Z); for (const s of [r.z0, r.z1]) { const k = s === r.z0 ? 1 : -1; f.box('metalW', r.x0 + 0.3, r.x1 - 0.3, top - 0.1, top - 0.085, Math.min(s, s + k * 0.13), Math.max(s, s + k * 0.13)); f.box('coveGlow', r.x0 + 0.3, r.x1 - 0.3, top - 0.084, top - 0.074, Math.min(s + k * 0.02, s + k * 0.09), Math.max(s + k * 0.02, s + k * 0.09)); } }
  }
  // frames around the core doors
  const f = new Frame(c, X, y, Z);
  for (const d of C.doors) for (const s of [-1, 1]) { const n0 = d.z - 0.16, n1 = d.z + 0.16, x = d.x + s * d.w / 2; f.box('metalG', x - 0.035, x + 0.035, 0, d.h + 0.04, n0, n1); if (s > 0) f.box('metalG', d.x - d.w / 2, d.x + d.w / 2, d.h - 0.02, d.h + 0.04, n0, n1); }
}

function buildServices(c: Ctx, plan: FloorPlan, y: number, rings: Pt[][]) {
  // exposed ceilings show ducts, trays and sprinkler mains
  const spec: [string, number, number, number, 'tube' | 'box'][] = [['ductI', 0.42, 0.42, plan.h - 0.62, 'tube'], ['pipeR', 0.06, 0.06, plan.h - 0.44, 'tube'], ['metalG', 0.3, 0.07, plan.h - 0.5, 'box']];
  const C = plan.core;
  rings.forEach((r, k) => {
    const [mat, w, d, yy, g] = spec[k % 3];
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], e = edgeOf(a, b), n = Math.max(1, Math.round(e.len / 2.6));
      for (let q = 0; q < n; q++) {
        const A: V3 = [a[0] + (e.tx * e.len * q) / n, y + yy, a[1] + (e.tz * e.len * q) / n], B: V3 = [a[0] + (e.tx * e.len * (q + 1)) / n, y + yy, a[1] + (e.tz * e.len * (q + 1)) / n], mx = (A[0] + B[0]) / 2, mz = (A[2] + B[2]) / 2;
        if (Math.abs(mx - plan.cx) < C.hx + 0.5 && Math.abs(mz - plan.cz) < C.hz + 0.5) continue; if (plan.inside(A[0], A[2]) < 0.4 || plan.inside(B[0], B[2]) < 0.4) continue;
        c.strut(mat, A, B, w, d, g); c.strut('steelI', [A[0], A[1], A[2]], [A[0], y + plan.h, A[2]], 0.012); if (k % 3 === 0) c.strut('metalG', [A[0] - e.tx * 0.03, A[1], A[2] - e.tz * 0.03], [A[0] + e.tx * 0.03, A[1], A[2] + e.tz * 0.03], 0.46);
      }
    }
  });
}

/** Everything a visitor sees on one floor: finishes, partitions, ceilings, doors and instanced furniture grouped by quadrant. */
export function buildFloorMesh(plan: FloorPlan, lib: MaterialLibrary, y: number, seed: number, rings: Pt[][]): FloorMesh {
  const mats: MaterialSource = lib, a = new Ctx(seed), cl = new Ctx(seed + 1), th = plan.theme, C = plan.core;
  a.floor = cl.floor = 0; a.lit = cl.lit = plan.i;
  const hole = rect(plan.cx - C.hx, plan.cx + C.hx, plan.cz - C.hz, plan.cz + C.hz), out = offsetSame(plan.outline, 0.02);
  const floorFlag = th.floor === 'fOak' ? 1 : 0;
  a.poly(th.floor, out, [hole], y + 0.006, true, floorFlag);
  for (const r of plan.rooms.slice(1)) { if (!r.floor || r.poly.length < 3 || (r.floor === th.floor && !r.kind.startsWith('core:'))) continue; a.poly(r.floor, r.poly, [], y + (r.kind.startsWith('core:') ? 0.006 : 0.011), true); }
  for (const w of plan.walls) buildWall(a, w, y, th.wood, th.tone);
  buildCoreFinish(a, cl, plan, y, plan.type === 'lobby' ? plan.h : plan.ceilH + 0.02);
  // skirting along the facade upstand
  if (plan.type !== 'lobby') { const r = offsetSame(plan.outline, -0.012); for (let i = 0; i < r.length; i++) { const e = edgeOf(r[i], r[(i + 1) % r.length]); if (e.len > 0.1) new Frame(a, r[i][0], y, r[i][1], e.tx, e.tz).box('skirtD', 0, e.len, 0, 0.08, -0.004, 0.012); } }
  if (th.ceil !== 'cOpen' && plan.type !== 'lobby') {
    cl.poly(th.ceil, plan.outlineTop, [hole], y + plan.ceilH, false); cl.s(th.ceil);
    const r = offsetSame(plan.outlineTop, -0.004); cl.prism('cPlaster', r, y + plan.ceilH - 0.002, r, y + plan.h, 'none');
    const sh = offsetSame(plan.outlineTop, -0.02); for (let i = 0; i < sh.length; i++) { const e = edgeOf(sh[i], sh[(i + 1) % sh.length]); if (e.len > 0.1) new Frame(cl, sh[i][0], y, sh[i][1], e.tx, e.tz).box('metalW', 0, e.len, plan.ceilH - 0.03, plan.ceilH, -0.05, 0.0); }
  } else if (th.ceil === 'cOpen') buildServices(cl, plan, y, rings);
  const A = finalize(a, mats, 1), B = finalize(cl, mats, 1);

  // ---- furniture ------------------------------------------------------------------------------------------------------
  const furn = new THREE.Group(), sets = new Map<string, Place[]>(), drop: (() => void)[] = [];
  let tris = A.tris + B.tris;
  const inCore = (q: Place) => Math.abs(q.x - plan.cx) < C.hx + 0.05 && Math.abs(q.z - plan.cz) < C.hz + 0.05;
  for (const q of plan.places) { const s = inCore(q) ? 4 : (q.x > plan.cx ? 1 : 0) + (q.z > plan.cz ? 2 : 0), k = `${q.a}#${q.v % (asset(q.a, q.v).def.n ?? 1)}#${s}`; const l = sets.get(k); if (l) l.push(q); else sets.set(k, [q]); }
  const ceilSet = new Set(['troffer', 'panelLight', 'linearLight', 'linearFlush', 'downlight', 'pendant', 'ringLight', 'trackLight', 'diffuser', 'slotGrille', 'sprinkler', 'smokeDet', 'speaker', 'exitSign']);
  const inst = (id: string, v: number, n: number, fill: (i: number, M: Float32Array, D: Float32Array, T: Float32Array) => void, parent: THREE.Group) => {
    const b = asset(id, v), M = new Float32Array(n * 16), D = new Float32Array(n * 4), T = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) fill(i, M, D, T);
    const im = new THREE.InstancedBufferAttribute(M, 16), dm = new THREE.InstancedBufferAttribute(D, 4), tm = new THREE.InstancedBufferAttribute(T, 3), meshes: THREE.InstancedMesh[] = [];
    const R = Math.hypot(b.def.w, b.def.d, b.def.h) * 1.1, box = new THREE.Box3(), p = new THREE.Vector3(); for (let i = 0; i < n; i++) box.expandByPoint(p.set(M[i * 16 + 12], M[i * 16 + 13], M[i * 16 + 14])); box.expandByScalar(R); const sp = box.getBoundingSphere(new THREE.Sphere());
    for (const [mat, src] of b.geo) {
      const g = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, src.getAttribute(k)); g.setIndex(src.getIndex()); g.setAttribute('aMeta', dm); g.setAttribute('aTint', tm);
      const mesh = new THREE.InstancedMesh(g, mats.get(mat, 'asset'), 0); mesh.instanceMatrix = im; mesh.count = n; mesh.boundingSphere = sp; mesh.matrixAutoUpdate = false;
      mesh.castShadow = b.def.cast !== false && mats.castsShadow(mat); mesh.receiveShadow = true; mesh.renderOrder = mats.order(mat); mesh.name = `${id}:${mat}`; mesh.userData.mat = mat; parent.add(mesh); meshes.push(mesh);
      drop.push(() => { release(g); mesh.dispose(); });
    }
    tris += b.tris * n;
    return meshes;
  };
  const rnd = (i: number) => { const s = Math.sin(i * 127.1 + plan.i * 31.7 + 3.1) * 43758.5453; return s - Math.floor(s); };
  const mat4 = (M: Float32Array, i: number, x: number, yy: number, z: number, r: number, sx = 1, sy = 1) => { const c = Math.cos(r), s = Math.sin(r), o = i * 16; M[o] = c * sx; M[o + 2] = -s * sx; M[o + 5] = sy; M[o + 8] = s; M[o + 10] = c; M[o + 12] = x; M[o + 13] = yy; M[o + 14] = z; M[o + 15] = 1; };
  let seq = 0;
  for (const [k, l] of sets) {
    const [id, v] = k.split('#');
    inst(id, Number(v), l.length, (i, M, D, T) => {
      const q = l[i], u = rnd(++seq), t = th.tints[Math.min(5, Math.floor(q.t * 6))] ?? th.tints[0];
      mat4(M, i, q.x, y + q.y, q.z, q.r); D.set([plan.i, u, q.on ?? 1, Math.min(1, Math.max(0, th.wood + (rnd(seq + 91) - 0.5) * 0.12))], i * 4); T.set(t, i * 3);
    }, ceilSet.has(id) ? B.group : furn);
  }
  // ---- doors --------------------------------------------------------------------------------------------------------------
  const doors: DoorRef[] = plan.doors.map((d) => ({ d, meshes: [], k: 0, sx: 1 })), byType = new Map<string, DoorRef[]>();
  for (const r of doors) { const l = byType.get(r.d.type); if (l) l.push(r); else byType.set(r.d.type, [r]); }
  const place = (M: Float32Array, i: number, r: DoorRef, ang: number) => mat4(M, i, r.d.x, y, r.d.z, r.d.r + r.d.swing * ang * 1.62, r.sx, (r.d.h - 0.02) / asset(r.d.type).def.h);
  for (const [t, l] of byType) { const w = asset(t).def.w, ms = inst(t, 0, l.length, (i, M, D, T) => { const r = l[i]; r.sx = (r.d.w - 0.045) / w; r.k = i; place(M, i, r, r.d.open); D.set([plan.i, rnd(i + 401), 1, th.wood], i * 4); T.set([1, 1, 1], i * 3); }, A.group); for (const r of l) r.meshes = ms; }

  const group = new THREE.Group(); group.add(A.group, B.group, furn); group.updateMatrixWorld(true);
  return {
    plan, y, group, ceil: B.group, furn, doors, tris,
    setDoor: (k, ang) => { const r = doors[k], im = r.meshes[0].instanceMatrix; place(im.array as Float32Array, r.k, r, ang); im.needsUpdate = true; },
    dispose: () => { drop.forEach((f) => f()); (A as Built).dispose(); B.dispose(); group.clear(); group.removeFromParent(); },
  };
}

/** Cheap stand-in for floors seen from outside: ceiling sheet, solid partitions, lit fixtures and furniture volumes near the glass. */
export class FarFloors {
  readonly group = new THREE.Group();
  private box: number[] = []; private boxM: number[] = []; private boxT: number[] = []; private lum: number[] = []; private lumM: number[] = []; private wall: number[] = []; private wallM: number[] = [];
  private ceil = new Ctx(1);
  private chunks: { from: number; to: number; counts: { mesh: THREE.InstancedMesh; ends: number[] }[]; ceil: THREE.Mesh | null; ceilEnds: number[] }[] = [];
  private from = 0; private ends: { box: number[]; lum: number[]; wall: number[]; ceil: number[] } = { box: [], lum: [], wall: [], ceil: [] };
  private lib: MaterialLibrary;
  private cutAt: number | null = null;
  constructor(lib: MaterialLibrary) { this.lib = lib; }

  add(plan: FloorPlan, y: number) {
    const th = plan.theme, B = (arr: number[], meta: number[], x: number, yy: number, z: number, r: number, sx: number, sy: number, sz: number, m: number[]) => { const c = Math.cos(r), s = Math.sin(r); arr.push(c * sx, 0, -s * sx, 0, 0, sy, 0, 0, s * sz, 0, c * sz, 0, x, yy, z, 1); meta.push(...m); };
    for (const w of plan.walls) { if (w.glass) continue; const e = edgeOf(w.a, w.b); B(this.wall, this.wallM, (w.a[0] + w.b[0]) / 2, y + w.h / 2, (w.a[1] + w.b[1]) / 2, Math.atan2(-e.tz, e.tx), e.len, w.h, w.th, [plan.i, 0.5, 0, w.mat === 'wPaint' ? w.tone : th.wood > 0.6 ? 2 : 10]); }
    let n = 0;
    for (const q of plan.places) {
      const near = plan.inside(q.x, q.z); if (near > 9.5) continue;
      const b = asset(q.a, q.v), c = Math.cos(q.r), s = Math.sin(q.r), light = b.geo.has('lum');
      if (!light && (b.def.ghost || Math.max(b.def.w, b.def.h) < 0.5) && !['rug', 'artL', 'deskKit', 'whiteboard', 'wallTv'].includes(q.a)) continue;
      if (light && q.on === 0) continue; if (light && q.a === 'downlight' && near > 5) continue;
      for (const f of (b.far as { mat: string; c: number[]; s: number[] }[]).slice(0, light ? 4 : 3)) {
        const wx = q.x + f.c[0] * c + f.c[2] * s, wz = q.z - f.c[0] * s + f.c[2] * c;
        if (f.mat === 'lum') B(this.lum, this.lumM, wx, y + q.y + f.c[1], wz, q.r, f.s[0], Math.max(0.01, f.s[1]), f.s[2], [plan.i, 0.5, 1, 0]);
        else if (!light) { B(this.box, this.boxM, wx, y + q.y + f.c[1], wz, q.r, f.s[0], f.s[1], f.s[2], [plan.i, 0.5, 0, 0]); this.boxT.push(...this.lib.color(f.mat, th.tints[Math.min(5, Math.floor(q.t * 6))] ?? th.tints[0], th.wood)); }
      }
      if (++n > 420) break;
    }
    if (th.ceil !== 'cOpen' && plan.type !== 'lobby') { this.ceil.floor = plan.i; this.ceil.lit = plan.i; this.ceil.poly('farCeil', plan.outlineTop, [], y + plan.ceilH, false); }
    this.ends.box.push(this.boxM.length / 4); this.ends.lum.push(this.lumM.length / 4); this.ends.wall.push(this.wallM.length / 4); this.ends.ceil.push(this.ceil.s('farCeil').t);
  }
  /** Uploads the collected floors as one band. */
  flush(to: number) {
    const mk = (mat: string, arr: number[], meta: number[], ends: number[], tint?: number[]) => {
      const n = meta.length / 4; if (!n) return null; const src = unit('box'), g = new THREE.BufferGeometry(); g.setIndex(src.getIndex()); for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, src.getAttribute(k));
      g.setAttribute('aMeta', new THREE.InstancedBufferAttribute(new Float32Array(meta), 4)); g.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint ? new Float32Array(tint) : new Float32Array(n * 3).fill(1), 3));
      const mesh = new THREE.InstancedMesh(g, this.lib.get(mat, 'far'), 0), m = new Float32Array(arr); mesh.instanceMatrix = new THREE.InstancedBufferAttribute(m, 16); mesh.count = n; mesh.matrixAutoUpdate = false; mesh.castShadow = false; mesh.receiveShadow = false; mesh.name = mat;
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], m[i * 16 + 12 + k] - 3); hi[k] = Math.max(hi[k], m[i * 16 + 12 + k] + 3); } mesh.boundingSphere = new THREE.Box3(new THREE.Vector3(...lo), new THREE.Vector3(...hi)).getBoundingSphere(new THREE.Sphere());
      this.group.add(mesh); return { mesh, ends: ends.slice() };
    };
    const counts = [mk('farBox', this.box, this.boxM, this.ends.box, this.boxT), mk('farLum', this.lum, this.lumM, this.ends.lum), mk('farWall', this.wall, this.wallM, this.ends.wall)].filter((q): q is NonNullable<typeof q> => !!q);
    let ceil: THREE.Mesh | null = null; const s = this.ceil.s('farCeil');
    if (s.t) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(s.pos.slice(0, s.v * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(s.nrm.slice(0, s.v * 3), 3)); g.setAttribute('uv', new THREE.BufferAttribute(s.uv.slice(0, s.v * 2), 2)); g.setAttribute('aFace', new THREE.BufferAttribute(s.face.slice(0, s.v * 4), 4)); g.setAttribute('aMeta', new THREE.BufferAttribute(s.meta.slice(0, s.v * 4), 4)); g.setIndex(new THREE.BufferAttribute(s.idx.slice(0, s.t * 3), 1)); ceil = new THREE.Mesh(g, this.lib.get('farCeil', 'far')); ceil.matrixAutoUpdate = false; ceil.name = 'farCeil'; this.group.add(ceil); }
    this.chunks.push({ from: this.from, to, counts, ceil, ceilEnds: this.ends.ceil.slice() });
    this.box = []; this.boxM = []; this.boxT = []; this.lum = []; this.lumM = []; this.wall = []; this.wallM = []; this.ceil = new Ctx(1); this.ends = { box: [], lum: [], wall: [], ceil: [] }; this.from = to + 1;
    this.cut(this.cutAt);
  }
  /** Same convention as the tower: floors up to `i` stay, the ceiling of `i` goes. */
  cut(i: number | null) {
    this.cutAt = i;
    for (const c of this.chunks) { const k = i === null ? c.to - c.from : i - c.from; for (const q of c.counts) { q.mesh.count = k < 0 ? 0 : q.ends[Math.min(k, q.ends.length - 1)]; q.mesh.visible = q.mesh.count > 0; } if (c.ceil) { const kk = i === null ? k : k - 1; const n = kk < 0 ? 0 : c.ceilEnds[Math.min(kk, c.ceilEnds.length - 1)]; c.ceil.geometry.setDrawRange(0, n * 3); c.ceil.visible = n > 0; } }
  }
  dispose() { for (const c of this.chunks) { for (const q of c.counts) { release(q.mesh.geometry); q.mesh.dispose(); } c.ceil?.geometry.dispose(); } this.group.clear(); this.group.removeFromParent(); }
}
