import * as THREE from 'three';
import { Ctx, Frame } from '../build/sink';
import { LANDING_MAT } from '../build/core';
import { finalize, release, unit, type Tower } from '../build/tower';
import { clamp } from '../core/rng';
import { DOOR_H, DOOR_W, type Shaft } from '../core/vertical';
import { obb, type Obb } from '../interior/planner';
import type { MaterialLibrary } from '../render/materials';
import type { Params } from '../state/params';
import { RADIUS, type Platform } from './world';

/** Distances from the landing face into the shaft: landing leaves, cabin leaves and the inner front of the cabin. */
const LEAF = 0.13, INNER = 0.31, FRONT = 0.42, WALL = 0.25;
const CABIN_H = 2.42, DWELL = 5;
const CABIN_DOOR: Record<Params['liftMat'], string> = { steel: 'cabSteel', bronze: 'cabBronze', black: 'cabBlack', white: 'cabWhite' };

export interface Rider { x: number; y: number; z: number; level: number; car: Car | null }

export class Car implements Platform {
  readonly s: Shaft;
  /** centre of the doorway on the landing face */
  readonly cx: number; readonly cz: number;
  readonly half: number; readonly back: number; readonly gap: number;
  readonly group = new THREE.Group();
  y: number; v = 0;
  at = 0; to = 0;
  moving = false;
  /** 0 closed, 1 open */
  door = 0;
  opening = false;
  hold = 0;
  queue: number[] = [];
  leaves: THREE.Object3D[] = [];
  constructor(s: Shaft, x: number, z: number, y: number) {
    this.s = s; this.cx = x + s.x; this.cz = z + s.face; this.y = y;
    this.half = s.hw - 0.16; this.gap = DOOR_W + (s.service ? 0.4 : 0); this.back = WALL + (s.service ? s.z1 - s.z0 : 2.05) - 0.14;
  }
  /** t runs along the doors, n towards the lobby, both zero in the middle of the landing face */
  local(x: number, z: number) { return { t: (x - this.cx) * this.s.out, n: (z - this.cz) * this.s.out }; }
  holds(x: number, z: number) { const q = this.local(x, z); return q.n < -0.3 && q.n > -this.back - 0.05 && Math.abs(q.t) < this.half + 0.05; }
  get open() { return !this.moving && this.door > 0.75; }
  /** Keeps a passenger between the cabin walls; the doorway only counts while it is open. */
  confine(b: { x: number; z: number }, r = RADIUS) {
    const q = this.local(b.x, b.z), way = this.gap / 2 - r;
    q.t = clamp(q.t, -this.half + r, this.half - r); q.n = Math.max(q.n, -this.back + r);
    if (q.n > -FRONT - r) { if (this.open && Math.abs(q.t) < way + 0.12) q.t = clamp(q.t, -way, way); else q.n = -FRONT - r; }
    b.x = this.cx + q.t * this.s.out; b.z = this.cz + q.n * this.s.out;
  }
}

export const floorLabel = (i: number) => (i === 0 ? 'L' : String(i + 1));

/** Lift cars, their doors on every landing and the group control. Built once per tower and moved as rigid parts. */
export class LiftSystem {
  readonly group = new THREE.Group();
  readonly cars: Car[];
  p: Params;
  private t: Tower; private lib: MaterialLibrary;
  private drops: (() => void)[] = [];
  private landing: THREE.InstancedMesh;
  private index = new Map<number, number>();
  private starts: number[] = [];
  private signs: { cv: HTMLCanvasElement; tex: THREE.CanvasTexture; face: THREE.Mesh; text: string }[] = [];
  private signLevel = -1;
  /** draw every car up to the cut, for sections and cutaways */
  showAll = false;
  private cutAt = 1e9;

  constructor(t: Tower, p: Params, lib: MaterialLibrary) {
    this.t = t; this.p = p; this.lib = lib;
    const m = t.massing, sys = m.sys;
    this.group.name = 'Lifts';
    this.cars = sys.shafts.map((s) => new Car(s, sys.x, sys.z, m.levels[0].y0));
    for (const c of this.cars) this.buildCar(c);
    this.landing = this.buildLandings();
    this.group.add(this.landing);
    if (typeof document !== 'undefined') this.buildSigns();
  }

  private part(fn: (f: Frame) => void): THREE.Group {
    const ctx = new Ctx(11); ctx.floor = 0; ctx.lit = 0;
    fn(new Frame(ctx, 0, 0, 0, 1, 0));
    const b = finalize(ctx, this.lib, 1);
    b.group.traverse((o) => { o.castShadow = false; });
    this.drops.push(b.dispose);
    return b.group;
  }
  private buildCar(c: Car) {
    c.group.add(this.part((f) => cabin(f, this.p, c)));
    for (const e of [-1, 1]) {
      const w = c.gap / 2, g = this.part((f) => { const a = e < 0 ? -w : 0.002, m = CABIN_DOOR[this.p.liftMat]; f.box(m, a, a + w - 0.002, 0.006, DOOR_H + 0.02, -INNER - 0.016, -INNER + 0.016); f.box('cabBlack', e < 0 ? -0.006 : 0.002, e < 0 ? -0.002 : 0.006, 0.02, DOOR_H, -INNER - 0.018, -INNER - 0.016); });
      c.group.add(g); c.leaves.push(g);
    }
    c.group.position.set(c.cx, c.y, c.cz);
    c.group.rotation.y = c.s.out > 0 ? 0 : Math.PI;
    this.group.add(c.group);
  }

  private buildLandings(): THREE.InstancedMesh {
    const m = this.t.massing, list: { k: number; i: number; e: number }[] = [];
    for (let i = 0; i < m.N; i++) { this.starts.push(list.length); this.cars.forEach((c, k) => { if (i <= c.s.top) { this.index.set(k * 1024 + i, list.length); list.push({ k, i, e: -1 }, { k, i, e: 1 }); } }); }
    this.starts.push(list.length);
    const src = unit('box'), g = new THREE.BufferGeometry(), meta = new Float32Array(list.length * 4);
    g.setIndex(src.getIndex()); for (const a of ['position', 'normal', 'uv']) g.setAttribute(a, src.getAttribute(a));
    list.forEach((q, n) => meta.set([q.i, ((q.k * 7 + q.i * 3 + q.e) % 11) / 11, 0, 0], n * 4));
    g.setAttribute('aMeta', new THREE.InstancedBufferAttribute(meta, 4));
    const mesh = new THREE.InstancedMesh(g, this.lib.get(LANDING_MAT[this.p.liftMat], false), 0);
    mesh.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 16), 16);
    mesh.count = list.length; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.name = 'landingDoors';
    list.forEach((q, n) => this.leaf(mesh, n, q.k, q.i, q.e, 0));
    this.drops.push(() => { release(g); mesh.dispose(); });
    return mesh;
  }
  private leaf(mesh: THREE.InstancedMesh, n: number, k: number, i: number, e: number, open: number) {
    const c = this.cars[k], o = n * 16, a = mesh.instanceMatrix.array as Float32Array, w = c.gap / 2, y = this.t.massing.levels[i].y0;
    a.fill(0, o, o + 16); a[o] = w - 0.002; a[o + 5] = DOOR_H + 0.02; a[o + 10] = 0.034; a[o + 15] = 1;
    a[o + 12] = c.cx + e * (w / 2 + open * (w - 0.03)); a[o + 13] = y + 0.006 + (DOOR_H + 0.02) / 2; a[o + 14] = c.cz - c.s.out * LEAF;
  }

  private buildSigns() {
    const geo = new THREE.PlaneGeometry(0.3, 0.125), small = new THREE.PlaneGeometry(0.19, 0.08);
    for (const c of this.cars) {
      const cv = document.createElement('canvas'); cv.width = 144; cv.height = 60;
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshBasicMaterial({ map: tex }); mat.color.setScalar(1.5);
      const face = new THREE.Mesh(geo, mat), inner = new THREE.Mesh(small, mat);
      inner.position.set(-(c.half + c.gap / 2) / 2, 1.97, -FRONT - 0.0165); inner.rotation.y = Math.PI;
      face.visible = false; face.rotation.y = c.s.out > 0 ? 0 : Math.PI;
      c.group.add(inner); this.group.add(face);
      this.signs.push({ cv, tex, face, text: '' });
      this.drops.push(() => { tex.dispose(); mat.dispose(); });
    }
    this.drops.push(() => { geo.dispose(); small.dispose(); });
  }
  private paint(k: number) {
    const s = this.signs[k], c = this.cars[k]; if (!s) return;
    const dir = c.moving ? Math.sign(c.to - c.at) || Math.sign(this.t.massing.levels[c.to].y0 - c.y) : 0, text = `${dir}|${floorLabel(c.at)}`;
    if (text === s.text) return;
    s.text = text;
    const g = s.cv.getContext('2d')!; g.fillStyle = '#0b0c0d'; g.fillRect(0, 0, 144, 60); g.fillStyle = '#ffb469'; g.font = '600 46px "Barlow Semi Condensed", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(floorLabel(c.at), dir ? 92 : 72, 33);
    if (dir) { g.beginPath(); g.moveTo(34, dir > 0 ? 16 : 44); g.lineTo(50, dir > 0 ? 42 : 18); g.lineTo(18, dir > 0 ? 42 : 18); g.fill(); }
    s.tex.needsUpdate = true;
  }

  // ---- control ---------------------------------------------------------------------------------------------
  /** Sends the car behind this landing door to `level`. An empty car far away is brought closer unseen, so nobody waits for minutes. */
  call(c: Car, level: number, ridden: boolean) {
    if (level > c.s.top) return;
    if (!c.moving && c.at === level) { c.opening = true; c.hold = DWELL; return; }
    if (!c.queue.includes(level)) c.queue.push(level);
    if (!ridden && !c.moving && c.door === 0 && Math.abs(c.at - level) > 7) { c.at = clamp(level + Math.sign(c.at - level) * 7, 0, c.s.top); c.y = this.t.massing.levels[c.at].y0; }
  }
  /** Passenger picked a floor. */
  send(c: Car, level: number) { if (level < 0 || level > c.s.top) return; if (level === c.at && !c.moving) { c.opening = true; c.hold = DWELL; return; } if (!c.queue.includes(level)) c.queue.push(level); c.hold = Math.min(c.hold, 0.35); }
  waiting(c: Car, level: number) { return c.queue.includes(level) || (c.moving && c.to === level); }

  /** Closed landing doors of one storey. */
  doors(level: number): Obb[] {
    const o: Obb[] = [];
    for (const c of this.cars) if (level <= c.s.top && !(c.at === level && c.open)) o.push(obb(c.cx, c.cz - c.s.out * LEAF, 0, c.gap / 2, 0.06, 0, DOOR_H + 0.1));
    return o;
  }

  /** Advances all cars. Returns true when something near the visitor changed. */
  update(dt: number, who: Rider | null): boolean {
    const L = this.t.massing.levels; let seen = false;
    const speed = Math.max(0.2, this.p.liftSpeed), quick = Math.max(0.2, this.p.liftDoor);
    this.cars.forEach((c, k) => {
      const y0 = c.y, d0 = c.door, q = who && Math.abs(who.y - c.y) < 0.6 ? c.local(who.x, who.z) : null;
      const inWay = !!q && Math.abs(q.t) < c.gap / 2 + 0.15 && q.n > -FRONT - RADIUS - 0.1 && q.n < 0.32;
      if (c.moving) {
        const goal = L[c.to].y0, d = goal - c.y, dist = Math.abs(d), acc = 3 * speed, top = clamp(3 + dist * 0.12, 3, 18) * speed;
        c.v = Math.min(c.v + acc * dt, top, Math.sqrt(2 * acc * dist) + 0.03);
        if (c.v * dt >= dist || dist < 0.004) { c.y = goal; c.v = 0; c.moving = false; c.at = c.to; c.opening = true; c.hold = DWELL; } else {
          c.y += Math.sign(d) * c.v * dt;
          while (c.at < c.s.top && L[c.at + 1].y0 <= c.y + 0.6) c.at++;
          while (c.at > 0 && L[c.at].y0 > c.y + 0.6) c.at--;
        }
      } else if (c.opening) {
        c.door = Math.min(1, c.door + dt * 1.1 * quick);
        if (c.door >= 1) { if (inWay) c.hold = Math.max(c.hold, 1.2); c.hold -= dt; if (c.hold <= 0) c.opening = false; }
      } else if (c.door > 0) { if (inWay) { c.opening = true; c.hold = 1.5; } else c.door = Math.max(0, c.door - dt * 0.95 * quick); } else if (c.queue.length) {
        const to = c.queue.shift()!;
        if (to === c.at) { c.opening = true; c.hold = DWELL; } else { c.to = to; c.moving = true; c.v = 0; }
      }
      const near = (this.showAll && c.at <= this.cutAt) || (!!who && (who.car === c || (c.at === who.level && (c.door > 0 || !c.moving) && Math.abs(L[c.at].y0 - c.y) < 0.1)));
      c.group.visible = near;
      if (c.y !== y0) c.group.position.y = c.y;
      if (c.door !== d0) {
        c.leaves.forEach((g, e) => { g.position.x = (e ? 1 : -1) * c.door * (c.gap / 2 - 0.03); });
        const n = this.index.get(k * 1024 + c.at);
        if (n !== undefined) { const ease = c.door * c.door * (3 - 2 * c.door); this.leaf(this.landing, n, k, c.at, -1, ease); this.leaf(this.landing, n + 1, k, c.at, 1, ease); this.landing.instanceMatrix.needsUpdate = true; }
      }
      const mark = this.signs[k]?.text; this.paint(k);
      if ((near && (c.y !== y0 || c.door !== d0)) || (who && this.signs[k] && mark !== this.signs[k].text)) seen = true;
    });
    // position displays above the doors of the visitor's floor
    const lv = who && who.level < L.length ? who.level : -1;
    if (lv !== this.signLevel) { this.signLevel = lv; this.signs.forEach((s, k) => { const c = this.cars[k]; s.face.visible = lv >= 0 && lv <= c.s.top; if (s.face.visible) s.face.position.set(c.cx, L[lv].y0 + DOOR_H + 0.25, c.cz + c.s.out * 0.0235); }); seen = true; }
    return seen;
  }

  /** Same convention as the tower: storeys up to i stay visible. */
  cut(i: number | null) { this.cutAt = i ?? 1e9; this.landing.count = this.starts[i === null ? this.starts.length - 1 : Math.min(this.starts.length - 1, i + 1)]; }
  /** Everyone back to the lobby with closed doors. */
  reset() { for (const c of this.cars) { c.queue = []; c.hold = 0; c.opening = false; } }
  dispose() { this.drops.forEach((f) => f()); this.group.clear(); this.group.removeFromParent(); }
}

/** Cabin interior: panelled walls with shadow gaps, handrails, mirror, control panel and the chosen ceiling light. */
function cabin(f: Frame, p: Params, c: Car) {
  const w = c.half, n0 = -c.back, n1 = -FRONT, H = CABIN_H, svc = c.s.service, glass = !svc && p.cabin === 'panorama', g = c.gap / 2;
  const skin = svc ? 'cabSteel' : { steel: 'cabSteel', mirror: 'cabSteel', walnut: 'cabWood', bronze: 'cabBronze', panorama: 'cabSteel' }[p.cabin];
  const ends = CABIN_DOOR[p.liftMat] === 'cabSteel' ? 'cabSteel' : CABIN_DOOR[p.liftMat];
  // platform, sill, roof
  f.box(svc ? 'cabRubber' : 'cabFloor', -w, w, -0.06, 0, n0, -0.352); f.box('cabChrome', -g, g, -0.05, 0.003, -0.352, -0.262);
  f.box('cabWhite', -w, w, H, H + 0.04, n0, n1); f.box('cabBlack', -w - 0.04, w + 0.04, H + 0.04, H + 0.12, n0 - 0.04, n1 + 0.06);
  // walls: dark carcass with proud panels, so the joints read as shadow gaps
  const sides = (m: string, y0: number, y1: number, a: number, b: number, d: number) => { for (const e of [-1, 1]) f.box(m, e > 0 ? w - d : -w, e > 0 ? w : -w + d, y0, y1, a, b); };
  if (glass) {
    f.box('glassI', -w, w, 0.1, H - 0.06, n0 + 0.012, n0 + 0.022); for (const e of [-1, 1]) f.box('glassI', e * (w - 0.017) - 0.005, e * (w - 0.017) + 0.005, 0.1, H - 0.06, n0, n1);
    for (const t of [-w + 0.02, 0, w - 0.02]) f.box('cabChrome', t - 0.02, t + 0.02, 0, H, n0, n0 + 0.04);
    for (const e of [-1, 1]) for (const n of [n0 + 0.62, n1 - 0.02]) f.box('cabChrome', e > 0 ? w - 0.04 : -w, e > 0 ? w : -w + 0.04, 0, H, n - 0.02, n + 0.02);
    f.box('cabBlack', -w, w, 0, 0.1, n0, n0 + 0.045); sides('cabBlack', 0, 0.1, n0, n1, 0.045); f.box('cabBlack', -w, w, H - 0.07, H, n0, n0 + 0.045); sides('cabBlack', H - 0.07, H, n0, n1, 0.045);
  } else {
    f.box('cabBlack', -w - 0.03, w + 0.03, 0, H, n0 - 0.03, n0); for (const e of [-1, 1]) f.box('cabBlack', e > 0 ? w : -w - 0.03, e > 0 ? w + 0.03 : -w, 0, H, n0, n1);
    const d = 0.014, r = 0.004;
    for (let i = 0; i < 3; i++) { const a = -w + d + ((2 * w - 2 * d) * i) / 3 + r, b = -w + d + ((2 * w - 2 * d) * (i + 1)) / 3 - r, mir = !svc && (p.cabin === 'mirror' || i === 1); f.box(skin, a, b, 0.12, mir ? 1.0 : H - 0.03, n0, n0 + d); if (mir) f.box('cabMirror', a, b, 1.008, H - 0.03, n0, n0 + d - 0.003); }
    for (let i = 0; i < 2; i++) sides(skin, 0.12, H - 0.03, n0 + d + ((n1 - n0 - d) * i) / 2 + r, n0 + d + ((n1 - n0 - d) * (i + 1)) / 2 - r, d);
    f.box('cabChrome', -w, w, 0.0, 0.112, n0, n0 + 0.008); sides('cabChrome', 0, 0.112, n0, n1, 0.008);
  }
  // front returns, lintel and control panel
  for (const e of [-1, 1]) f.box(ends, e > 0 ? g : -w, e > 0 ? w : -g, 0, H, n1, n1 + 0.05); f.box(ends, -g, g, DOOR_H, H, n1, n1 + 0.05);
  const tc = -(w + g) / 2;
  f.box('cabBlack', tc - 0.115, tc + 0.115, 0.82, 2.04, n1 - 0.014, n1);
  for (let r = 0; r < 9; r++) for (let q = 0; q < 3; q++) { const x = tc - 0.062 + q * 0.062, y = 1.06 + r * 0.082; f.box('cabChrome', x - 0.02, x + 0.02, y - 0.02, y + 0.02, n1 - 0.019, n1 - 0.014); f.box(r === 0 && q === 1 ? 'cabGlow' : 'cabWhite', x - 0.009, x + 0.009, y - 0.009, y + 0.009, n1 - 0.0205, n1 - 0.019); }
  f.box('cabRed', tc - 0.02, tc + 0.02, 0.89, 0.93, n1 - 0.022, n1 - 0.014);
  // handrails or bumpers
  if (svc) { for (const y of [0.32, 0.9]) { f.box('cabWood', -w + 0.014, w - 0.014, y, y + 0.14, n0 + 0.014, n0 + 0.05); for (const e of [-1, 1]) f.box('cabWood', e > 0 ? w - 0.05 : -w + 0.014, e > 0 ? w - 0.014 : -w + 0.05, y, y + 0.14, n0 + 0.05, n1 - 0.03); } for (const e of [-1, 1]) f.box('cabPad', e > 0 ? w - 0.03 : -w + 0.012, e > 0 ? w - 0.012 : -w + 0.03, 1.1, 2.2, n0 + 0.1, n1 - 0.1); } else {
    f.rod('cabChrome', [-w + 0.12, 0.93, n0 + 0.08], [w - 0.12, 0.93, n0 + 0.08], 0.036); for (const t of [-w * 0.6, w * 0.6]) f.rod('cabChrome', [t, 0.93, n0 + 0.01], [t, 0.93, n0 + 0.08], 0.018);
    for (const e of [-1, 1]) { const t = e * (w - 0.08); f.rod('cabChrome', [t, 0.93, n0 + 0.14], [t, 0.93, n1 - 0.16], 0.036); for (const n of [n0 + 0.35, n1 - 0.35]) f.rod('cabChrome', [e * (w - 0.01), 0.93, n], [t, 0.93, n], 0.018); }
  }
  // ceiling light
  const nm = (n0 + n1) / 2;
  if (!svc && p.liftLight === 'spots') { for (const t of [-w * 0.5, 0, w * 0.5]) for (const n of [n0 + (n1 - n0) * 0.27, n0 + (n1 - n0) * 0.73]) { f.post('cabChrome', t, n, H - 0.012, H, 0.13); f.post('cabLum', t, n, H - 0.016, H - 0.01, 0.095); } } else if (!svc && p.liftLight === 'cove') {
    f.box(skin === 'cabWood' ? 'cabWood' : 'cabSteel', -w + 0.16, w - 0.16, H - 0.07, H - 0.045, n0 + 0.16, n1 - 0.16);
    for (const e of [-1, 1]) f.box('cabLum', e > 0 ? w - 0.15 : -w + 0.07, e > 0 ? w - 0.07 : -w + 0.15, H - 0.012, H - 0.002, n0 + 0.08, n1 - 0.08); f.box('cabLum', -w + 0.15, w - 0.15, H - 0.012, H - 0.002, n0 + 0.07, n0 + 0.15); f.box('cabLum', -w + 0.15, w - 0.15, H - 0.012, H - 0.002, n1 - 0.15, n1 - 0.07);
  } else { f.box('cabChrome', -w + 0.24, w - 0.24, H - 0.02, H, nm - (n1 - n0) * 0.33, nm + (n1 - n0) * 0.33); f.box('cabLum', -w + 0.27, w - 0.27, H - 0.024, H - 0.016, nm - (n1 - n0) * 0.31, nm + (n1 - n0) * 0.31); }
}
