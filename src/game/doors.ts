import * as THREE from 'three';
import { buildLeaf, buildWings, type EntDoor } from '../build/entrance';
import { Ctx, Frame } from '../build/sink';
import { finalize, type Tower } from '../build/tower';
import type { FloorMesh } from '../interior/floormesh';
import { obb, type DoorP, type FloorPlan, type Obb } from '../interior/planner';
import type { MaterialLibrary } from '../render/materials';
import type { Params } from '../state/params';

/** Opening angle used by the floor mesh for a fully open leaf. */
const SWING = 1.62;
/** Middle of the doorway, independent of the leaf position. */
export const doorway = (d: DoorP) => ({ x: d.x + (Math.cos(d.r) * d.w) / 2, z: d.z - (Math.sin(d.r) * d.w) / 2 });
export const leafBox = (d: DoorP): Obb => { const a = d.r + d.swing * d.open * SWING; return obb(d.x + (Math.cos(a) * d.w) / 2, d.z - (Math.sin(a) * d.w) / 2, a, d.w / 2, 0.03, 0, d.h); };

/** Doors of offices, washrooms and stairwells. The open state lives in the floor plan, so it survives leaving the floor. */
export class InteriorDoors {
  private busy = new Map<DoorP, { plan: FloorPlan; k: number; to: number }>();
  /** Opens or closes a door; the second leaf of a pair follows. */
  toggle(plan: FloorPlan, d: DoorP) {
    const to = d.open > 0.5 ? 0 : 1, c = doorway(d);
    plan.doors.forEach((q, k) => { if (q !== d) { const m = doorway(q); if (q.type !== d.type || Math.cos(q.r - d.r) > -0.95 || Math.hypot(m.x - c.x, m.z - c.z) > 1) return; } this.busy.set(q, { plan, k, to }); });
  }
  heading(d: DoorP) { return this.busy.get(d)?.to ?? d.open; }
  update(dt: number, mesh: (i: number) => FloorMesh | null): boolean {
    if (!this.busy.size) return false;
    for (const [d, q] of this.busy) {
      const s = Math.sign(q.to - d.open), n = d.open + s * dt * 2.1;
      d.open = s > 0 ? Math.min(q.to, n) : Math.max(q.to, n);
      const m = mesh(q.plan.i); if (m && m.plan === q.plan) m.setDoor(q.k, d.open);
      if (d.open === q.to) this.busy.delete(d);
    }
    return true;
  }
  clear() { this.busy.clear(); }
}

/** Sliding, swinging and revolving doors of the main entrance. They react to the visitor and stand closed otherwise. */
export class EntranceDoors {
  readonly group = new THREE.Group();
  private items: { d: EntDoor; g: THREE.Group; a: number; side: number; rest: number }[] = [];
  private drops: (() => void)[] = [];

  constructor(t: Tower, p: Params, lib: MaterialLibrary) {
    this.group.name = 'EntranceDoors';
    for (const d of t.ground.doors) {
      const ctx = new Ctx(p.seed + this.items.length); ctx.floor = 0; ctx.lit = 0;
      const f = new Frame(ctx, 0, 0, 0, 1, 0);
      if (d.kind === 'revolve') buildWings(f, d.r, d.frame); else buildLeaf(f, d.w, d.mat, d.frame, d.kind === 'swing');
      const b = finalize(ctx, lib, 1); b.group.traverse((o) => { o.castShadow = false; }); this.drops.push(b.dispose);
      const it = { d, g: b.group, a: 0, side: 1, rest: Math.atan2(-d.tz * d.dir, d.tx * d.dir) };
      this.items.push(it); this.group.add(b.group); this.pose(it);
    }
  }
  /** Visitor in the frame of a door: t along the facade, n outwards. */
  private rel(d: EntDoor, x: number, z: number) { const dx = x - d.x, dz = z - d.z; return { t: dx * d.tx + dz * d.tz, n: -dx * d.tz + dz * d.tx }; }
  private pose(it: EntranceDoors['items'][number]) {
    const { d, g, a } = it, s = d.kind === 'slide' ? d.dir * a * (d.w - 0.07) : 0;
    g.position.set(d.x + d.tx * s, d.y, d.z + d.tz * s);
    g.rotation.y = d.kind === 'revolve' ? it.rest + a : d.kind === 'swing' ? it.rest + d.dir * it.side * 1.46 * a : it.rest;
  }
  /** Returns true when a leaf moved. `who` is null while nobody walks around. */
  update(dt: number, who: { x: number; z: number; y: number } | null): boolean {
    let moved = false;
    for (const it of this.items) {
      const d = it.d, a0 = it.a, q = who && Math.abs(who.y - d.y) < 1.5 ? this.rel(d, who.x, who.z) : null;
      if (d.kind === 'revolve') {
        if (!q) continue;
        const r = Math.hypot(q.t, q.n);
        if (r < d.r + 0.3 && r > 0.02) {
          // the wings run half a compartment ahead of and behind whoever walks through
          const want = Math.PI / 4 - Math.atan2(q.n, q.t), h = Math.PI / 2; let e = (want - it.a) % h; if (e > h / 2) e -= h; if (e < -h / 2) e += h;
          const m = dt * 6; it.a += Math.max(-m, Math.min(m, e));
        } else if (r < 7) it.a += dt * 0.5;
      } else {
        const mid = d.kind === 'swing' ? (d.dir * d.w) / 2 : 0, near = !!q && Math.abs(q.t - mid) < (d.kind === 'swing' ? 0.95 : d.w + 1.2) && Math.abs(q.n) < (d.kind === 'swing' ? 1.9 : 2.8);
        if (near && it.a === 0) it.side = q!.n >= 0 ? 1 : -1;
        it.a = near ? Math.min(1, it.a + dt * (d.kind === 'swing' ? 2.6 : 1.5)) : Math.max(0, it.a - dt * 0.9);
      }
      if (it.a !== a0) { this.pose(it); moved = true; }
    }
    return moved;
  }
  solids(): Obb[] {
    return this.items.map(({ d, a, side, rest }) => {
      if (d.kind === 'revolve') return obb(d.x, d.z, 0, 0.05, 0.05, 0, 2.3);
      const r = d.kind === 'swing' ? rest + d.dir * side * 1.46 * a : rest, s = d.kind === 'slide' ? d.dir * a * (d.w - 0.07) : 0;
      return obb(d.x + d.tx * s + (Math.cos(r) * d.w) / 2, d.z + d.tz * s - (Math.sin(r) * d.w) / 2, r, d.w / 2, 0.03, 0, 2.6);
    });
  }
  close() { for (const it of this.items) { it.a = 0; this.pose(it); } }
  dispose() { this.drops.forEach((f) => f()); this.group.clear(); this.group.removeFromParent(); }
}
