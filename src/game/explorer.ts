import * as THREE from 'three';
import type { Tower } from '../build/tower';
import { sdf } from '../core/poly';
import { clamp, lerp } from '../core/rng';
import type { Interiors } from '../interior/manager';
import type { Obb } from '../interior/planner';
import { insideShot } from '../render/camera';
import type { MaterialLibrary } from '../render/materials';
import { typeName } from '../state/options';
import type { Params } from '../state/params';
import { store, type Explore } from '../state/store';
import { doorway, EntranceDoors, InteriorDoors, leafBox } from './doors';
import { floorLabel, LiftSystem, type Car, type Rider } from './lifts';
import { STEP, World, type Zone } from './world';

/** Body and motion of an average adult. The jump stays below the 2.2 m door heads. */
const TALL = 1.75, TALL_LOW = 1.2, EYE = 1.64, EYE_LOW = 1.06, GRAVITY = 9.81, JUMP = 2.85;
export type Place = 'street' | 'lobby' | 'roof' | number;

/**
 * First-person visitor. In `game` mode the pointer is locked and the full controls apply; without it the same body
 * serves the interior viewpoints, where the view turns by dragging. Where the browser refuses pointer lock
 * (embedded pages), game mode falls back to dragging as well.
 */
export class Explorer implements Rider {
  enabled = false;
  game = false;
  /** the picture needs a redraw */
  changed = false;
  x = 0; y = 0; z = 0;
  yaw = 0; pitch = 0;
  zone: Zone = 'floor';
  level = 0;
  car: Car | null = null;
  /** walking speed actually reached, metres per second */
  pace = 0;
  world: World | null = null;
  lifts: LiftSystem | null = null;
  entry: EntranceDoors | null = null;
  readonly doors = new InteriorDoors();
  readonly group = new THREE.Group();

  private cam: THREE.PerspectiveCamera;
  private el: HTMLElement;
  private interiors: Interiors;
  private lib: MaterialLibrary;
  private t: Tower | null = null;
  private keys = new Set<string>();
  private drag: { x: number; y: number; id: number } | null = null;
  private locked = false;
  private dragLook = false;
  private noLock = false;
  private unlockedAt = -1e9;
  private retry = 0;
  private vx = 0; private vz = 0; private vy = 0;
  private air = false;
  private jump = false;
  private lag = 0;
  private duck = 0;
  private phase = 0; private sway = 0; private kick = 0;
  private lean = 0;
  private act: (() => void) | null = null;
  private room = { x: 1e9, z: 1e9, level: -1, name: '' };
  private liftInfo: Explore['lift'] = null;

  constructor(cam: THREE.PerspectiveCamera, el: HTMLElement, interiors: Interiors, lib: MaterialLibrary) {
    this.cam = cam; this.el = el; this.interiors = interiors; this.lib = lib;
    el.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    el.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('pointerlockchange', this.onLock);
    document.addEventListener('pointerlockerror', this.onLockError);
  }

  // ---- life cycle ----------------------------------------------------------------------------------------------
  /** New tower: moving parts and obstacles are rebuilt, a walking visitor keeps the place when it still exists. */
  attach(t: Tower, p: Params) {
    this.release();
    this.t = t;
    this.lifts = new LiftSystem(t, p, this.lib); t.inner.add(this.lifts.group);
    this.entry = new EntranceDoors(t, p, this.lib); this.group.add(this.entry.group);
    this.car = null;
    this.refurnish(p);
  }
  /** Same shell, new rooms. */
  refurnish(p: Params) {
    if (!this.t || !this.lifts) return;
    this.doors.clear(); this.room.level = -1;
    this.world = new World(this.t, p, (i) => this.interiors.plan(i)); this.world.cars = this.lifts.cars;
    if (!this.enabled || this.car) return;
    const i = Math.min(this.level, this.world.N), at = this.world.settle(this.x, this.z, i === this.world.N && !this.t.massing.roofAccess ? i - 1 : i);
    if (at) this.set(at.x, at.y, at.z); else this.goto(0);
  }
  /** Lift speed and similar settings that need no new geometry. */
  tune(p: Params) { if (this.lifts) this.lifts.p = p; }
  private release() { this.lifts?.dispose(); this.entry?.dispose(); this.lifts = null; this.entry = null; this.world = null; this.doors.clear(); }

  /** Interior viewpoint: stand at `pos` on a storey and look at `target`. */
  begin(pos: THREE.Vector3, target: THREE.Vector3, level: number) {
    if (!this.world) return;
    this.enabled = true;
    this.set(pos.x, this.world.floorY(level), pos.z);
    this.aim(target.x - pos.x, target.y - pos.y, target.z - pos.z);
    this.track(); this.show();
  }
  private aim(dx: number, dy: number, dz: number) { this.yaw = Math.atan2(dx, dz); this.pitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -1.5, 1.5); }
  private set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; this.vx = this.vy = this.vz = 0; this.air = false; this.lag = 0; this.car = null; this.room.level = -1; this.changed = true; }
  end() { this.enabled = false; this.keys.clear(); this.drag = null; this.act = null; this.lifts?.reset(); this.entry?.close(); store.setExplore({ prompt: '', keypad: null, lift: null, room: '' }); }

  /** Starts the walk. Has to run inside a click handler, otherwise browsers deny the pointer lock. */
  play(place: Place | 'here') {
    if (!this.world) return;
    this.game = true;
    if (place !== 'here' || !this.enabled) this.goto(place === 'here' ? 'street' : place);
    this.enabled = true;
    (document.activeElement as HTMLElement | null)?.blur?.();
    this.lock();
  }
  stop() { this.game = false; this.dragLook = false; window.clearTimeout(this.retry); this.retry = 0; if (document.pointerLockElement === this.el) document.exitPointerLock(); this.end(); store.setExplore({ locked: false, drag: false }); }

  /** Puts the visitor somewhere else, always on a spot with room to stand. */
  goto(place: Place) {
    const W = this.world, t = this.t; if (!W || !t) return;
    const m = t.massing, E = m.entrance;
    if (place === 'street') {
      const n = E.ld + 6.5, q = W.settle(E.x + E.nx * n + E.tx * 1.2, E.z + E.nz * n + E.tz * 1.2, 0) ?? { x: E.x + E.nx * n, y: 0, z: E.z + E.nz * n };
      this.set(q.x, q.y, q.z); this.aim(E.x - q.x, 1.9, E.z - q.z);
    } else if (place === 'roof' && m.roofAccess) {
      const w = m.sys.wells[0], q = W.settle(m.sys.x + w.doorX, m.sys.z + w.z1 + 1.3, m.N);
      if (q) { this.set(q.x, q.y, q.z); this.aim(0.35, 0, 1); }
    } else {
      const i = place === 'lobby' || place === 'roof' ? (place === 'roof' ? m.N - 1 : 0) : clamp(place, 0, m.N - 1), y = W.floorY(i);
      const s = insideShot(t, i + 1, (x, z, r) => W.free(x, z, y, TALL, [], r)), q = W.settle(s.pos.x, s.pos.z, i) ?? { x: s.pos.x, z: s.pos.z, y };
      this.set(q.x, q.y, q.z); this.aim(s.target.x - s.pos.x, -0.4, s.target.z - s.pos.z);
    }
    this.track(); this.show();
  }

  // ---- pointer lock ---------------------------------------------------------------------------------------------
  get active() { return this.locked || this.dragLook; }
  private lock() {
    const el = this.el as HTMLElement & { requestPointerLock?: (o?: { unadjustedMovement?: boolean }) => Promise<void> | undefined };
    el.focus({ preventScroll: true });
    if (this.noLock || !el.requestPointerLock) { this.withoutLock(); return; }
    const fail = () => {
      if (!this.game || this.locked) return;
      // browsers refuse for about a second after Esc; one retry falls inside the same user gesture
      if (performance.now() - this.unlockedAt < 1900) { if (!this.retry) this.retry = window.setTimeout(() => { this.retry = 0; if (this.game && !this.active) this.lock(); }, 1250); return; }
      this.noLock = true; this.withoutLock();
    };
    try {
      // raw mouse input feels steadier, not every platform has it
      const r = el.requestPointerLock({ unadjustedMovement: true });
      r?.catch?.((e: DOMException) => { if (e?.name !== 'NotSupportedError') { fail(); return; } const q = el.requestPointerLock!(); q?.catch?.(fail); });
    } catch { fail(); }
  }
  private withoutLock() { this.dragLook = true; store.setExplore({ locked: true, drag: true }); this.changed = true; }
  private onLock = () => {
    if (document.pointerLockElement === this.el) { this.locked = true; this.dragLook = false; store.setExplore({ locked: true, drag: false }); } else if (this.locked) {
      this.locked = false; this.unlockedAt = performance.now(); this.keys.clear(); store.setExplore({ locked: false });
    }
    this.changed = true;
  };
  private onLockError = () => { if (this.game && !this.active && performance.now() - this.unlockedAt > 1900 && !document.hasFocus()) this.withoutLock(); };
  private pause() { if (this.locked) document.exitPointerLock(); else { this.dragLook = false; this.keys.clear(); store.setExplore({ locked: false }); } }

  // ---- input --------------------------------------------------------------------------------------------------------
  private typing() { const a = document.activeElement; return a instanceof HTMLInputElement && a.type !== 'range' && a.type !== 'checkbox'; }
  private onDown = (e: PointerEvent) => {
    if (!this.enabled || e.button !== 0) return;
    if (store.explore.keypad) { this.closePad(); return; }
    if (this.game && !this.active) { this.lock(); return; }
    if (!this.locked) this.drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  private onMove = (e: PointerEvent) => {
    if (!this.enabled) return;
    if (this.locked) {
      // some drivers report a single huge jump when the lock starts
      const dx = clamp(e.movementX, -260, 260), dy = clamp(e.movementY, -260, 260); this.turn(-dx, -dy, 0.0021 * store.view.sens);
    } else if (this.drag && e.pointerId === this.drag.id) { this.turn(e.clientX - this.drag.x, e.clientY - this.drag.y, 0.0034 * store.view.sens); this.drag.x = e.clientX; this.drag.y = e.clientY; }
  };
  /** Positive x turns left, positive y looks up. */
  private turn(x: number, y: number, k: number) { this.yaw += x * k; this.pitch = clamp(this.pitch + y * k * (store.view.invertY ? -1 : 1), -1.5, 1.5); this.changed = true; }
  private onUp = () => { this.drag = null; };
  private onWheel = (e: WheelEvent) => { if (this.enabled && !this.game) { const d = -Math.sign(e.deltaY) * 0.1; for (let i = 0; i < 6; i++) this.shift(Math.sin(this.yaw) * d, Math.cos(this.yaw) * d); this.changed = true; } };
  private onBlur = () => { this.keys.clear(); this.drag = null; };
  private onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.code); };
  private onKey = (e: KeyboardEvent) => {
    if (!this.enabled || this.typing() || e.ctrlKey || e.metaKey || e.altKey) return;
    const c = e.code;
    if (store.explore.keypad) { if (c === 'Escape' || c === 'KeyE') { e.preventDefault(); this.closePad(); } return; }
    if (this.game && !this.active) { if (c === 'Enter' && !e.repeat) this.lock(); return; }
    if (c === 'Escape' && this.game) { this.pause(); return; }
    if (c === 'Space' || c.startsWith('Arrow')) e.preventDefault();
    if (e.repeat) return;
    this.keys.add(c);
    if (c === 'Space') this.jump = true;
    if (c === 'KeyE') this.press();
  };
  /** Uses whatever the visitor is looking at. */
  press() { this.act?.(); this.changed = true; }

  // ---- lift keypad ------------------------------------------------------------------------------------------------------
  private openPad(c: Car) {
    this.keys.clear();
    store.setExplore({ keypad: { lift: this.lifts!.cars.indexOf(c), top: c.s.top, at: c.at }, prompt: '' });
    if (this.locked) document.exitPointerLock();
  }
  closePad() { if (!store.explore.keypad) return; store.setExplore({ keypad: null }); if (this.game && !this.active) this.lock(); }
  /** Passenger's choice; also callable for the car on call. */
  choose(level: number) { const k = store.explore.keypad?.lift, c = k !== undefined ? this.lifts?.cars[k] : this.car; if (c) this.lifts!.send(c, level); this.closePad(); }

  // ---- motion --------------------------------------------------------------------------------------------------------------
  /** Doors and other moving obstacles close to the visitor. */
  private movers(): Obb[] {
    if (this.level >= this.world!.N) return [];
    const o = this.lifts!.doors(this.level);
    for (const d of this.interiors.plan(this.level).doors) if (Math.abs(d.x - this.x) < 2.5 && Math.abs(d.z - this.z) < 2.5) o.push(leafBox(d));
    if (this.level === 0) o.push(...this.entry!.solids());
    return o;
  }
  private shift(dx: number, dz: number, extra = this.movers()) {
    const b = { x: this.x, y: this.y, z: this.z, tall: lerp(TALL, TALL_LOW, this.duck) };
    if (this.car) { b.x += dx; b.z += dz; this.car.confine(b); } else if (store.view.collide || !this.game) this.world!.slide(b, dx, dz, extra); else { b.x += dx; b.z += dz; }
    this.x = b.x; this.z = b.z;
  }

  update(dt: number) {
    const W = this.world, L = this.lifts; if (!W || !L || !this.t) return;
    const who = this.enabled ? this : null, y0 = this.car?.y;
    if (L.update(dt, who)) this.changed = true;
    if (this.entry!.update(dt, who)) this.changed = true;
    if (this.doors.update(dt, (i) => this.interiors.mesh(i))) this.changed = true;
    if (!this.enabled) return;
    if (this.car && this.car.y !== y0) { this.y = this.car.y; this.changed = true; }

    const v = store.view, live = !this.game || (this.active && !store.explore.keypad), on = (...c: string[]) => (live && c.some((k) => this.keys.has(k)) ? 1 : 0);
    const f = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'), s = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'), run = on('ShiftLeft', 'ShiftRight'), low = v.crouch ? on('KeyC') : 0;
    const x0 = this.x, z0 = this.z, sn = Math.sin(this.yaw), cs = Math.cos(this.yaw), q = 1 / Math.max(1, Math.hypot(f, s)), sp = (low ? v.walk * 0.5 : run ? v.sprint : v.walk) * q;
    const k = 1 - Math.exp(-(this.air ? 2.2 : 12) * dt);
    this.vx += ((sn * f - cs * s) * sp - this.vx) * k; this.vz += ((cs * f + sn * s) * sp - this.vz) * k;
    if (!f && !s && Math.hypot(this.vx, this.vz) < 0.02) this.vx = this.vz = 0;
    if (Math.abs(this.duck - low) > 0.002) { this.duck += (low - this.duck) * (1 - Math.exp(-11 * dt)); this.changed = true; } else this.duck = low;

    // horizontal motion in small steps so that thin partitions never get skipped
    const d = Math.hypot(this.vx, this.vz) * dt, extra = this.movers();
    if (d > 1e-5 || extra.length) { const n = Math.max(1, Math.ceil(d / 0.08)); for (let i = 0; i < n; i++) this.shift((this.vx * dt) / n, (this.vz * dt) / n, extra); }

    // vertical motion: stick to stairs and ramps, fall and jump otherwise
    const g = W.support(this.x, this.z, this.y), was = this.y;
    this.zone = g.zone; this.car = g.zone === 'cabin' ? L.cars.find((c) => c.holds(this.x, this.z) && Math.abs(c.y - this.y) < 0.9) ?? null : null;
    if (this.jump) { this.jump = false; if (live && v.jump && !this.air && !this.car) { this.vy = JUMP; this.air = true; } }
    if (this.car) { this.y = this.car.y; this.vy = 0; this.air = false; } else if (this.air) {
      this.vy -= GRAVITY * dt; this.y += this.vy * dt;
      if (this.vy <= 0 && this.y <= g.y) { this.y = g.y; this.vy = 0; this.air = false; }
    } else if (g.y === -Infinity || this.y - g.y > STEP + 0.1) { this.air = true; this.vy = 0; } else { this.y = g.y; this.lag = clamp(this.lag - (this.y - was), -0.6, 0.6); }
    if (this.y < -6) this.goto('street');
    this.lag *= Math.exp(-13 * dt);

    const moved = Math.hypot(this.x - x0, this.z - z0); this.pace = moved / Math.max(dt, 1e-4);
    const amp = this.game && v.bob && !this.air ? clamp(this.pace / 5, 0, 1) : 0;
    this.phase += moved * 4.4; this.sway += (amp - this.sway) * (1 - Math.exp(-8 * dt)); this.kick += ((run && f > 0 && this.pace > v.walk ? 1 : 0) - this.kick) * (1 - Math.exp(-7 * dt));
    if (moved > 1e-5 || this.y !== was || this.air || Math.abs(this.lag) > 0.001) this.changed = true;
    this.track();
    this.focus(f > 0 && live, dt);
    if (this.changed) this.show();
  }

  private track() {
    const W = this.world!; this.level = this.car ? this.car.at : W.levelAt(this.y + 0.02);
    const i = Math.min(this.level, W.N - 1) + 1; if (store.view.floor !== i) store.setView({ floor: i });
  }
  /** Copies the body to the camera. */
  private show() {
    const c = this.cam, h = lerp(EYE, EYE_LOW, this.duck), cp = Math.cos(this.pitch), b = this.sway, up = Math.sin(this.phase * 2) * 0.021 * b, side = Math.sin(this.phase) * 0.014 * b, fov = this.game ? store.view.fov + this.kick * 5 : 68;
    c.position.set(this.x - Math.cos(this.yaw) * side, this.y + this.lag + h + up, this.z + Math.sin(this.yaw) * side);
    c.up.set(0, 1, 0);
    c.lookAt(c.position.x + Math.sin(this.yaw) * cp, c.position.y + Math.sin(this.pitch), c.position.z + Math.cos(this.yaw) * cp);
    if (Math.abs(c.fov - fov) > 0.02) { c.fov = fov; c.updateProjectionMatrix(); }
    this.changed = true;
  }
  /** Redraws after a change of the view settings. */
  refresh() { if (this.enabled) this.show(); }

  // ---- interaction --------------------------------------------------------------------------------------------------------------
  private focus(pushing: boolean, dt: number) {
    const W = this.world!, L = this.lifts!, fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), i = this.level;
    let prompt = '', best = 0.55; this.act = null;
    const test = (x: number, z: number, reach: number, label: string, fn: (() => void) | null) => { const dx = x - this.x, dz = z - this.z, r = Math.hypot(dx, dz); if (r > reach) return; const c = r < 0.4 ? 1 : (dx * fx + dz * fz) / r; if (c > best) { best = c; prompt = label; this.act = fn; } };
    if (this.car) { const c = this.car; prompt = 'Choose a floor'; this.act = () => this.openPad(c); } else if (i < W.N) {
      for (const c of L.cars) {
        if (i > c.s.top || c.local(this.x, this.z).n < -0.1) continue;
        const here = c.at === i && !c.moving && c.door > 0.3;
        test(c.cx, c.cz, 2.4, here ? 'Step into the lift' : L.waiting(c, i) || (c.at === i && c.opening) ? `Lift is coming, now at ${floorLabel(c.at)}` : 'Call the lift', here || L.waiting(c, i) ? null : () => L.call(c, i, false));
      }
      const plan = this.interiors.plan(i); let lean = false;
      for (const d of plan.doors) {
        if (Math.abs(d.x - this.x) > 3 || Math.abs(d.z - this.z) > 3) continue;
        const m = doorway(d), shut = this.doors.heading(d) < 0.5;
        test(m.x, m.z, 1.75, shut ? 'Open the door' : 'Close the door', () => this.doors.toggle(plan, d));
        // walking against a closed door pushes it open
        const dx = m.x - this.x, dz = m.z - this.z, r = Math.hypot(dx, dz);
        if (pushing && shut && r < 0.62 && (dx * fx + dz * fz) / Math.max(r, 0.01) > 0.72) { lean = true; this.lean += dt; if (this.lean > 0.22) { this.lean = 0; this.doors.toggle(plan, d); } }
      }
      if (!lean) this.lean = 0;
    }
    const c = this.car; let lift: Explore['lift'] = null;
    if (c) { const id = L.cars.indexOf(c), o = this.liftInfo; lift = o && o.id === id && o.at === c.at && o.to === c.to && o.moving === c.moving ? o : { id, at: c.at, to: c.to, moving: c.moving }; }
    this.liftInfo = lift;
    const types = store.status.types, type: Explore['type'] = this.zone === 'stairs' ? 'stairs' : this.zone === 'outside' ? 'outside' : c ? 'cabin' : i >= W.N ? 'roof' : types[i] ?? 'office';
    store.setExplore({ level: i, type, prompt, lift, room: this.where(type) });
  }
  /** Name of the room around the visitor. */
  private where(type: Explore['type']): string {
    const R = this.room;
    if (type === 'outside') return 'Street'; if (type === 'roof') return 'Roof deck'; if (type === 'cabin') return 'Lift'; if (type === 'stairs') return 'Stairwell';
    if (R.level === this.level && Math.hypot(R.x - this.x, R.z - this.z) < 0.3) return R.name;
    const rooms = this.interiors.plan(this.level).rooms; let name = '';
    for (let k = rooms.length - 1; k > 0 && !name; k--) if (rooms[k].name && rooms[k].poly.length > 2 && sdf(rooms[k].poly, this.x, this.z) > 0) name = rooms[k].name;
    this.room = { x: this.x, z: this.z, level: this.level, name: name || typeName(type) };
    return this.room.name;
  }

  dispose() {
    this.stop(); this.release();
    this.el.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    this.el.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('pointerlockchange', this.onLock);
    document.removeEventListener('pointerlockerror', this.onLockError);
  }
}
