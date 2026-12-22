import * as THREE from 'three';
import type { Tower } from '../build/tower';
import { PLINTH_H } from '../core/massing';
import type { Pt } from '../core/poly';
import type { MaterialLibrary } from '../render/materials';
import type { FloorType } from '../state/options';
import type { Params } from '../state/params';
import { buildFloorMesh, FarFloors, type FloorMesh } from './floormesh';
import { furnish } from './furnish';
import { bakeLight, GI_N } from './light';
import { Planner, type FloorPlan } from './planner';
import { assignTypes, themeFor } from './program';

const SLOTS = 4;

/** Plans one floor. Pure function of the parameters, so every visit finds the same rooms again. */
export function planFloor(t: Pick<Tower, 'massing' | 'spec' | 'line'>, p: Params, i: number, type: FloorType): { plan: FloorPlan; rings: Pt[][] } {
  const seed = p.seed * 31 + p.furnSeed * 7919 + i * 613 + 17;
  const P = new Planner(p, t.massing, t.spec, i, type, themeFor(p, type, i), seed, i === 0 ? { line: t.line.G, h: t.line.hs } : undefined);
  if (p.interiors) furnish(P);
  return { plan: P.plan, rings: P.theme.ceil === 'cOpen' && P.depth > 3 ? [P.ring(2.9), P.ring(3.7), P.ring(4.5)] : [] };
}

/** Streams interiors: full detail for the floors around the visitor, light stand-ins for all others. */
export class Interiors {
  readonly group = new THREE.Group();
  readonly tex: THREE.DataArrayTexture;
  types: FloorType[] = [];
  furnished = 0;
  private lib: MaterialLibrary;
  private plans = new Map<number, { plan: FloorPlan; rings: Pt[][] }>();
  private slot: ({ i: number; mesh: FloorMesh; used: number; art: number; day: number } | null)[] = [null, null, null, null];
  private far: FarFloors | null = null;
  private tower: Tower | null = null;
  private p: Params | null = null;
  private clock = 0;
  private cutAt: number | null = null;
  private ceilings = true;
  private furniture = true;

  constructor(lib: MaterialLibrary) {
    this.lib = lib;
    this.tex = new THREE.DataArrayTexture(new Uint16Array(GI_N * GI_N * 4 * 3 * SLOTS), GI_N, GI_N, 3 * SLOTS);
    this.tex.format = THREE.RGBAFormat; this.tex.type = THREE.HalfFloatType; this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; this.tex.needsUpdate = true;
    lib.shared.tGI.value = this.tex;
  }

  reset(t: Tower, p: Params) {
    this.clear();
    this.tower = t; this.p = p;
    this.types = assignTypes(p, t.massing.N, t.massing.nPodium);
    this.furnished = 0;
    if (p.interiors) { this.far = new FarFloors(this.lib); this.group.add(this.far.group); this.far.cut(this.cutAt); }
  }
  private clear() {
    this.slot.forEach((s, k) => { s?.mesh.dispose(); this.slot[k] = null; this.lib.shared.uGiF.value.setComponent(k, -9); });
    this.far?.dispose(); this.far = null; this.plans.clear();
  }

  plan(i: number): FloorPlan { return this.entry(i).plan; }
  private entry(i: number) {
    let e = this.plans.get(i);
    if (!e) { e = planFloor(this.tower!, this.p!, i, this.types[i]); this.plans.set(i, e); }
    return e;
  }
  mesh(i: number): FloorMesh | null { return this.slot.find((s) => s?.i === i)?.mesh ?? null; }
  /** Mean lamp light and sky share of a detailed floor. */
  mood(i: number): { art: number; day: number } | null { return this.slot.find((s) => s?.i === i) ?? null; }
  baseY(i: number) { return i === 0 ? PLINTH_H : this.tower!.massing.levels[i].y0; }

  /** Makes sure these floors exist in full detail. Returns true when something new appeared. */
  want(floors: number[], maxNew = 9): boolean {
    if (!this.tower || !this.p?.interiors) return false;
    const N = this.tower.massing.N, list = [...new Set(floors)].filter((f) => f >= 0 && f < N).slice(0, SLOTS);
    let fresh = 0; this.clock++;
    for (const f of list) { const s = this.slot.find((q) => q?.i === f); if (s) s.used = this.clock; }
    for (const f of list) {
      if (this.slot.some((q) => q?.i === f)) continue;
      if (fresh >= maxNew) break;
      let k = this.slot.findIndex((q) => !q);
      if (k < 0) { let old = Infinity; this.slot.forEach((q, j) => { if (q!.used < old && !list.includes(q!.i)) { old = q!.used; k = j; } }); }
      if (k < 0) break;
      this.slot[k]?.mesh.dispose();
      const e = this.entry(f), y = this.baseY(f), grid = bakeLight(e.plan, this.p, this.tower.spec), mesh = buildFloorMesh(e.plan, this.lib, y, this.p.seed + f, e.rings);
      this.slot[k] = { i: f, mesh, used: this.clock, art: grid.art, day: grid.day };
      (this.tex.image.data as unknown as Uint16Array).set(grid.data, k * grid.data.length);
      for (let l = 0; l < 3; l++) this.tex.addLayerUpdate(k * 3 + l);
      this.tex.needsUpdate = true;
      const sh = this.lib.shared; sh.uGiF.value.setComponent(k, f); sh.uGiXf.value[k].set(grid.x0, grid.z0, 1 / grid.size, y);
      this.group.add(mesh.group); this.show(mesh, f); fresh++;
    }
    return fresh > 0;
  }
  private show(m: FloorMesh, i: number) {
    m.group.visible = this.cutAt === null || i <= this.cutAt;
    m.ceil.visible = this.ceilings && !(this.cutAt !== null && i === this.cutAt);
    m.furn.visible = this.furniture;
  }
  /** Follows the tower when upper floors are hidden. */
  cut(i: number | null, ceilings: boolean, furniture: boolean) { this.cutAt = i; this.ceilings = ceilings; this.furniture = furniture; this.far?.cut(i); if (this.far) this.far.group.visible = furniture; for (const s of this.slot) if (s) this.show(s.mesh, s.i); }
  setFar(v: boolean) { if (this.far) this.far.group.visible = v && this.furniture; }

  /** Furnishes the remaining floors for the outside view within a time budget. Returns true while work remains. */
  step(ms: number): boolean {
    if (!this.far || !this.tower) return false;
    const N = this.tower.massing.N, t0 = performance.now();
    while (this.furnished < N) {
      const i = this.furnished++, had = this.plans.has(i), e = this.entry(i);
      this.far.add(e.plan, this.baseY(i));
      if (!had && N > 12) this.plans.delete(i);
      if (i % 9 === 8 || i === N - 1) this.far.flush(i);
      if (performance.now() - t0 > ms) return true;
    }
    return false;
  }
  get tris() { return this.slot.reduce((s, q) => s + (q?.mesh.tris ?? 0), 0); }
  dispose() { this.clear(); this.tex.dispose(); }
}
