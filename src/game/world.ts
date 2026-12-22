import type { Tower } from '../build/tower';
import { sdf } from '../core/poly';
import { clamp } from '../core/rng';
import { landingEdge, segHeight, stairSegs, type Seg, type Well } from '../core/vertical';
import { inObb, obb, type FloorPlan, type Obb } from '../interior/planner';
import type { Params } from '../state/params';

/** Shoulder radius of the visitor and the highest edge climbed without jumping, in metres. */
export const RADIUS = 0.26, STEP = 0.36;

export type Zone = 'outside' | 'floor' | 'stairs' | 'cabin' | 'roof';
export interface Support { y: number; zone: Zone }
export interface Body { x: number; y: number; z: number; tall: number }
/** What the world needs to know about a lift car. */
export interface Platform { y: number; holds(x: number, z: number): boolean }

interface Storey {
  y: number;
  solids: Obb[];
  cells: Map<number, Obb[]>;
  /** metres inside the outer boundary, null where the solids close the storey on their own */
  limit: ((x: number, z: number) => number) | null;
  flights: { w: Well; segs: Seg[] }[];
}

const CELL = 2, PAD = RADIUS + 0.1;
const key = (i: number, j: number) => (i + 500) * 2048 + j + 500;

/** Pushes a circle out of an oriented box, returns the depth it had. */
export function pushOut(o: Obb, b: { x: number; z: number }, r: number): number {
  const dx = b.x - o.x, dz = b.z - o.z, lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c;
  let ex = lx - clamp(lx, -o.hx, o.hx), ez = lz - clamp(lz, -o.hz, o.hz), depth: number;
  const d2 = ex * ex + ez * ez;
  if (d2 >= r * r) return 0;
  if (d2 > 1e-9) { const d = Math.sqrt(d2), k = (r - d) / d; ex *= k; ez *= k; depth = r - d; } else {
    const px = o.hx - Math.abs(lx), pz = o.hz - Math.abs(lz);
    if (px < pz) { ex = (lx < 0 ? -1 : 1) * (px + r); ez = 0; depth = px + r; } else { ex = 0; ez = (lz < 0 ? -1 : 1) * (pz + r); depth = pz + r; }
  }
  b.x += ex * o.c + ez * o.s; b.z += -ex * o.s + ez * o.c;
  return depth;
}

/**
 * Everything solid in and around the tower, one storey at a time. Uses the planner's own obstacles, so whatever is
 * drawn as a wall, column or piece of furniture is also what the visitor bumps into.
 */
export class World {
  readonly t: Tower;
  readonly N: number;
  cars: Platform[] = [];
  private p: Params;
  private planOf: (i: number) => FloorPlan;
  private cache = new Map<number, Storey>();
  private reach: number;

  constructor(t: Tower, p: Params, planOf: (i: number) => FloorPlan) {
    this.t = t; this.p = p; this.planOf = planOf; this.N = t.massing.N; this.reach = t.massing.site.half + 60;
  }

  /** Walking level of storey i; N is the roof deck. */
  floorY(i: number) { return i >= this.N ? this.t.roof.deckY : this.t.massing.levels[Math.max(0, i)].y0; }
  levelAt(y: number): number {
    const L = this.t.massing.levels; let i = 0;
    while (i < this.N && y >= L[i].y1 - 0.4) i++;
    return i;
  }

  storey(i: number): Storey {
    const have = this.cache.get(i);
    if (have) return have;
    const { massing: m, ground, roof } = this.t, N = this.N, s = m.sys, solids: Obb[] = [], flights: Storey['flights'] = [];
    let limit: Storey['limit'] = null;
    if (i >= N) { solids.push(...roof.solids); limit = (x, z) => sdf(roof.ring, x, z) - roof.inset; } else {
      const plan = this.planOf(i), h = m.levels[i].h;
      // walls that reach the slab also close the slab zone above it
      for (const o of plan.solids) solids.push(o.y1 > plan.h - 0.06 ? { ...o, y1: h + 0.06 } : o);
      if (i === 0) solids.push(...ground.solids); else limit = plan.inside;
    }
    for (const w of s.wells) {
      const curved = w.main && this.p.stairType === 'curved', zm = (w.z0 + w.z1) / 2;
      if (i < w.top && i < N) {
        const h = m.levels[i].h, segs = stairSegs(w, h, curved, i ? m.levels[i - 1].h : undefined), run = segs.find((g) => g.k === 'run')!;
        flights.push({ w, segs });
        solids.push(obb(s.x + (run.x0 + run.x1) / 2, s.z + zm, 0, (run.x1 - run.x0) / 2, 0.045, 0, h + 0.06));
      }
      if (i === w.top && i > 0) { const e = landingEdge(w, m.levels[i - 1].h, curved); solids.push(obb(s.x + e, s.z + (w.z0 + zm) / 2, 0, 0.04, (zm - w.z0) / 2, 0, 1.1)); }
    }
    const cells: Storey['cells'] = new Map();
    for (const o of solids) {
      const ex = Math.abs(o.hx * o.c) + Math.abs(o.hz * o.s) + PAD, ez = Math.abs(o.hx * o.s) + Math.abs(o.hz * o.c) + PAD;
      for (let a = Math.floor((o.x - ex) / CELL); a <= Math.floor((o.x + ex) / CELL); a++) for (let b = Math.floor((o.z - ez) / CELL); b <= Math.floor((o.z + ez) / CELL); b++) { const k = key(a, b), l = cells.get(k); if (l) l.push(o); else cells.set(k, [o]); }
    }
    const out: Storey = { y: this.floorY(i), solids, cells, limit, flights };
    this.cache.set(i, out);
    return out;
  }
  private near(S: Storey, x: number, z: number): Obb[] { return S.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []; }

  /** Surface under the feet: the highest one that can be stepped on. y is -Infinity above a void or in front of a high edge. */
  support(x: number, z: number, feet: number): Support {
    const { massing: m, ground, line, roof } = this.t, s = m.sys, i = this.levelAt(feet), lx = x - s.x, lz = z - s.z, lim = feet + STEP;
    let y = -Infinity, zone: Zone = 'floor';
    const take = (h: number, q: Zone) => { if (h <= lim && h > y) { y = h; zone = q; } };
    for (const w of s.wells) {
      if (lx < w.x0 || lx > w.x1 || lz < w.z0 || lz > w.z1 || i > w.top) continue;
      for (const j of [i - 1, i]) {
        if (j < 0 || j >= this.N) continue;
        const base = this.floorY(j), f = this.storey(j).flights.find((q) => q.w === w);
        if (f) for (const g of f.segs) { const h = segHeight(g, lx, lz); if (h !== null) take(base + h, 'stairs'); }
      }
      if (i === w.top && i > 0 && lx < landingEdge(w, m.levels[i - 1].h, w.main && this.p.stairType === 'curved') + 0.03) take(this.floorY(i), 'stairs');
      if (i === 0) take(this.floorY(0), 'stairs');
      return { y, zone };
    }
    for (const c of this.cars) if (Math.abs(c.y - feet) < 0.9 && c.holds(x, z)) return { y: c.y, zone: 'cabin' };
    if (i >= this.N) take(roof.deckY, 'roof');
    else if (i === 0) take(ground.height(x, z), sdf(line.G, x, z) > 0 ? 'floor' : 'outside');
    else take(this.floorY(i), 'floor');
    // low furniture can be stood on after a jump
    const S = this.storey(i), q = zone;
    for (const o of this.near(S, x, z)) if (o.y1 < 1.2 && S.y + o.y1 > y && inObb(o, x, z, 0.04)) take(S.y + o.y1, q);
    return { y, zone };
  }

  /** A flight or landing hangs too low for a standing visitor. */
  private low(x: number, z: number, feet: number, tall: number): boolean {
    const s = this.t.massing.sys, i = this.levelAt(feet), lx = x - s.x, lz = z - s.z;
    if (i >= this.N) return false;
    for (const f of this.storey(i).flights) {
      if (lx < f.w.x0 || lx > f.w.x1 || lz < f.w.z0 || lz > f.w.z1) continue;
      const base = this.floorY(i);
      for (const g of f.segs) { const h = segHeight(g, lx, lz); if (h !== null && base + h > feet + STEP && base + h - 0.24 < feet + tall) return true; }
    }
    return false;
  }

  private blocks(o: Obb, base: number, feet: number, tall: number) { return base + o.y1 > feet + STEP && base + o.y0 < feet + tall; }

  /** Moves a circle out of everything solid at its height. `extra` holds doors and other moving parts. */
  resolve(b: { x: number; z: number }, feet: number, tall: number, extra: Obb[]) {
    const i = this.levelAt(feet), S = this.storey(i), y = S.y;
    for (let k = 0; k < 6; k++) {
      let hit = 0;
      for (const o of this.near(S, b.x, b.z)) if (this.blocks(o, y, feet, tall)) hit += pushOut(o, b, RADIUS);
      for (const o of extra) if (this.blocks(o, y, feet, tall)) hit += pushOut(o, b, RADIUS);
      if (S.limit) {
        const d = S.limit(b.x, b.z), want = RADIUS + 0.03;
        if (d < want) {
          const e = 0.05, gx = S.limit(b.x + e, b.z) - S.limit(b.x - e, b.z), gz = S.limit(b.x, b.z + e) - S.limit(b.x, b.z - e), l = Math.hypot(gx, gz);
          if (l > 1e-6) { b.x += (gx / l) * (want - d); b.z += (gz / l) * (want - d); hit += want - d; }
        }
      }
      if (hit < 0.002) break;
    }
  }

  /** Room to stand here: used for sliding along walls, for teleports and by the reachability checks. */
  free(x: number, z: number, feet: number, tall: number, extra: Obb[] = [], r = RADIUS): boolean {
    const i = this.levelAt(feet), S = this.storey(i), q = { x, z };
    if (S.limit && S.limit(x, z) < r) return false;
    if (i === 0 && Math.hypot(x, z) > this.reach) return false;
    for (const o of this.near(S, x, z)) if (this.blocks(o, S.y, feet, tall)) { if (pushOut(o, q, r)) return false; }
    for (const o of extra) if (this.blocks(o, S.y, feet, tall)) { if (pushOut(o, q, r)) return false; }
    return !this.low(x, z, feet, tall);
  }

  /** One small horizontal step that slides along obstacles and never climbs more than STEP. */
  slide(b: Body, dx: number, dz: number, extra: Obb[]) {
    const stuck = !this.free(b.x, b.z, b.y, b.tall, extra, RADIUS * 0.7);
    for (const [ax, az] of [[dx, dz], [dx, 0], [0, dz]]) {
      if (!ax && !az && (dx || dz)) continue;
      const q = { x: b.x + ax, z: b.z + az };
      this.resolve(q, b.y, b.tall, extra);
      const s = this.support(q.x, q.z, b.y);
      if (s.y === -Infinity || (!stuck && !this.free(q.x, q.z, b.y, b.tall, extra, RADIUS * 0.8))) continue;
      b.x = q.x; b.z = q.z;
      return;
    }
  }

  /** Nearest spot around (x, z) on storey i where a visitor fits. */
  settle(x: number, z: number, i: number, tall = 1.75): { x: number; z: number; y: number } | null {
    const at = (px: number, pz: number) => { const y = i === 0 ? this.t.ground.height(px, pz) : this.floorY(i); return this.free(px, pz, y, tall) && Math.abs(this.support(px, pz, y).y - y) < STEP ? { x: px, z: pz, y } : null; };
    for (let r = 0; r < 14; r += 0.3) { const n = r ? Math.ceil((r * 6.283) / 0.45) : 1; for (let k = 0; k < n; k++) { const a = (k / n) * 6.283, q = at(x + Math.sin(a) * r, z + Math.cos(a) * r); if (q) return q; } }
    return null;
  }
}
