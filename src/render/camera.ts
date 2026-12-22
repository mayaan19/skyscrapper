import * as THREE from 'three';
import type { CameraId } from '../state/store';
import type { Tower } from '../build/tower';
import { edgeOf, offsetSame, sdf, xform, type Pt } from '../core/poly';
import { PLINTH_H, SLAB_T } from '../core/massing';

export interface Shot { pos: THREE.Vector3; target: THREE.Vector3; fov: number; walk: boolean }

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Walkable outline of a floor (glass line of the lobby, inner wall face everywhere else). */
export function floorOutline(t: Tower, i: number): Pt[] {
  const L = t.massing.levels[i];
  return offsetSame(L.bot, i === 0 ? -(t.spec.lobbyRecess + 0.1) : t.spec.wIn - 0.1);
}

function hitDistance(poly: Pt[], x: number, z: number, dx: number, dz: number): number {
  let best = 1e9;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], ex = b[0] - a[0], ez = b[1] - a[1];
    const det = ex * dz - ez * dx;
    if (Math.abs(det) < 1e-9) continue;
    const t = (ex * (a[1] - z) - ez * (a[0] - x)) / det, k = (dx * (a[1] - z) - dz * (a[0] - x)) / det;
    if (t > 0 && k >= 0 && k <= 1) best = Math.min(best, t);
  }
  return best;
}

function insideShot(t: Tower, floor: number): Shot {
  const m = t.massing, i = Math.max(0, Math.min(m.N - 1, floor - 1)), L = m.levels[i], C = L.core;
  const ring = floorOutline(t, i);
  const core: Pt[] = [[C.x - C.hx, C.z + C.hz], [C.x + C.hx, C.z + C.hz], [C.x + C.hx, C.z - C.hz], [C.x - C.hx, C.z - C.hz]];
  const cols = xform(L.tier.cols, L.sB, L.rB, m.pivot);
  let bx = C.x, bz = C.z + C.hz + 3, bs = -1e9;
  for (let x = -60; x <= 60; x += 1.1) for (let z = -60; z <= 60; z += 1.1) {
    const px = C.x + x, pz = C.z + z;
    const f = sdf(ring, px, pz), c = -sdf(core, px, pz);
    if (f < 1.6 || c < 1.4) continue;
    if (cols.some((q) => Math.hypot(q[0] - px, q[1] - pz) < 1.5)) continue;
    const s = Math.min(f, 4.6) + Math.min(c, 4.6) - Math.max(0, f - 5) * 0.3 + (px - C.x) * 0.055 + (pz - C.z) * 0.075;
    if (s > bs) { bs = s; bx = px; bz = pz; }
  }
  // look down the longest open run of the floor
  let ang = 0, len = 0;
  for (let k = 0; k < 72; k++) {
    const a = (k / 72) * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a);
    const l = Math.min(hitDistance(ring, bx, bz, dx, dz), hitDistance(core, bx, bz, dx, dz) < 1e8 ? 0.7 * hitDistance(core, bx, bz, dx, dz) : 1e9);
    if (l > len) { len = l; ang = a; }
  }
  // turn a little towards the glass
  const l1 = hitDistance(ring, bx, bz, Math.sin(ang + 0.6), Math.cos(ang + 0.6)), l2 = hitDistance(ring, bx, bz, Math.sin(ang - 0.6), Math.cos(ang - 0.6));
  const c1 = hitDistance(core, bx, bz, Math.sin(ang + 0.6), Math.cos(ang + 0.6)) < l1;
  ang += c1 || l1 > l2 ? -0.24 : 0.24;
  const y = L.y0 + 1.66;
  return { pos: V(bx, y, bz), target: V(bx + Math.sin(ang) * 8, y - 0.12, bz + Math.cos(ang) * 8), fov: 68, walk: true };
}

export function shotFor(id: CameraId, t: Tower, floor: number, aspect: number): Shot {
  const m = t.massing, E = m.entrance, H = m.topY, tip = t.tip, S = m.site;
  const at = (n: number, tt: number, y: number) => V(E.x + E.nx * n + E.tx * tt, y, E.z + E.nz * n + E.tz * tt);
  // hero and aerial views orbit the entrance side
  const face = Math.atan2(E.nx, E.nz);
  const orbit = (a: number, d: number, y: number) => V(Math.sin(face + a) * d, y, Math.cos(face + a) * d);
  const wide = aspect < 1 ? 1 / Math.max(0.5, aspect) : 1;
  switch (id) {
    case 'hero': {
      const fov = 30, d = ((tip * 0.6 + 16) / Math.tan((fov * Math.PI) / 360)) * Math.max(1, wide * 0.6);
      return { pos: orbit(0.6, d, tip * 0.2 + 6), target: V(0, tip * 0.475, 0), fov, walk: false };
    }
    case 'street': {
      const z = Math.min(S.half - 1.6, 200);
      const n = E.nz > 0.7 ? z - E.z : Math.min(42, S.half - 16);
      return { pos: at(n, 15, 1.7), target: at(-6, -2, Math.min(H * 0.34, 74)), fov: 64, walk: false };
    }
    case 'plaza':
      return { pos: at(E.ld + 19, 11.5, 1.7), target: at(0, -0.5, 6.4), fov: 54, walk: false };
    case 'entrance':
      return { pos: at(E.ld + 5.4, -3.1, 1.68), target: at(-2, 0.7, 2.35), fov: 56, walk: false };
    case 'base': {
      const s = E.ramp.mode === 'side' ? E.ramp.sgn : 1;
      return { pos: at(E.ld + 5.6, s * (E.lw / 2 + 8.2), 1.55), target: at(0.6, s * (E.lw / 2 + 0.2), 0.95), fov: 44, walk: false };
    }
    case 'aerial': {
      const d = tip * 0.72 + 62;
      return { pos: orbit(0.66, d, tip * 1.16 + 22), target: V(0, tip * 0.45, 0), fov: 40, walk: false };
    }
    case 'facade': {
      const i = Math.max(1, Math.min(m.N - 2, Math.round(m.N * 0.42))), L = m.levels[i];
      let best = 0, bs = -1e9;
      for (let e = 0; e < L.bot.length; e++) {
        const q = edgeOf(L.bot[e], L.bot[(e + 1) % L.bot.length]);
        const mx = (L.bot[e][0] + L.bot[(e + 1) % L.bot.length][0]) / 2, mz = (L.bot[e][1] + L.bot[(e + 1) % L.bot.length][1]) / 2;
        const s = (q.nx * E.nx + q.nz * E.nz) * 30 + Math.min(q.len, 20) + (mx * E.nx + mz * E.nz) * 0.2;
        if (s > bs) { bs = s; best = e; }
      }
      const a = L.bot[best], b = L.bot[(best + 1) % L.bot.length], q = edgeOf(a, b);
      const cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2, off = t.spec.maxOut;
      return {
        pos: V(cx + q.nx * (8 + off) + q.tx * 6, L.y0 + 0.4, cz + q.nz * (8 + off) + q.tz * 6),
        target: V(cx - q.tx * 0.6, L.y0 + 2.9, cz - q.tz * 0.6), fov: 46, walk: false,
      };
    }
    case 'roof': {
      const r = Math.max(9, Math.max(...m.roof.map((q) => Math.hypot(q[0] - m.pivot[0], q[1] - m.pivot[1]))));
      const y = H + 2 + r * 0.72 + (tip - H > 20 ? 4 : (tip - H) * 0.4);
      return { pos: V(m.pivot[0] + Math.sin(face + 0.62) * (r * 1.35 + 5), y, m.pivot[1] + Math.cos(face + 0.62) * (r * 1.35 + 5)), target: V(m.pivot[0], H + 1.6, m.pivot[1]), fov: 50, walk: false };
    }
    case 'inside':
      return insideShot(t, floor);
  }
}

/** Drag to look, wheel or WASD to walk. Keeps the visitor inside the facade and outside the core. */
export class WalkControls {
  enabled = false;
  yaw = 0;
  pitch = 0;
  private keys = new Set<string>();
  private drag: { x: number; y: number; id: number } | null = null;
  private tower: Tower | null = null;
  private floor = 0;
  changed = false;
  private cam: THREE.PerspectiveCamera;
  private el: HTMLElement;

  constructor(cam: THREE.PerspectiveCamera, el: HTMLElement) {
    this.cam = cam;
    this.el = el;
    el.addEventListener('pointerdown', this.down);
    window.addEventListener('pointermove', this.move);
    window.addEventListener('pointerup', this.up);
    el.addEventListener('wheel', this.wheel, { passive: true });
    window.addEventListener('keydown', this.key);
    window.addEventListener('keyup', this.keyUp);
  }
  begin(t: Tower, floor: number, target: THREE.Vector3) {
    this.tower = t; this.floor = floor; this.enabled = true;
    const d = target.clone().sub(this.cam.position).normalize();
    this.yaw = Math.atan2(d.x, d.z); this.pitch = Math.asin(THREE.MathUtils.clamp(d.y, -1, 1));
    this.apply();
  }
  end() { this.enabled = false; this.keys.clear(); this.drag = null; }
  private apply() {
    const c = Math.cos(this.pitch);
    this.cam.up.set(0, 1, 0);
    this.cam.lookAt(this.cam.position.x + Math.sin(this.yaw) * c, this.cam.position.y + Math.sin(this.pitch), this.cam.position.z + Math.cos(this.yaw) * c);
    this.changed = true;
  }
  private down = (e: PointerEvent) => { if (this.enabled) this.drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; };
  private move = (e: PointerEvent) => {
    if (!this.enabled || !this.drag || e.pointerId !== this.drag.id) return;
    this.yaw += (e.clientX - this.drag.x) * 0.0034;
    this.pitch = THREE.MathUtils.clamp(this.pitch + (e.clientY - this.drag.y) * 0.0034, -1.35, 1.35);
    this.drag.x = e.clientX; this.drag.y = e.clientY;
    this.apply();
  };
  private up = () => { this.drag = null; };
  private wheel = (e: WheelEvent) => { if (this.enabled) this.step(-Math.sign(e.deltaY) * 0.6, 0); };
  private typing = () => { const a = document.activeElement; return a instanceof HTMLInputElement && a.type !== 'range' && a.type !== 'checkbox'; };
  private key = (e: KeyboardEvent) => { if (this.enabled && !this.typing()) this.keys.add(e.code); };
  private keyUp = (e: KeyboardEvent) => { this.keys.delete(e.code); };
  update(dt: number) {
    if (!this.enabled || !this.keys.size) return;
    const k = (a: string, b: string) => (this.keys.has(a) || this.keys.has(b) ? 1 : 0);
    const f = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'), s = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft');
    if (f || s) this.step(f * dt * 5, s * dt * 5);
  }
  private step(f: number, s: number) {
    const t = this.tower;
    if (!t) return;
    const L = t.massing.levels[this.floor], C = L.core, ring = floorOutline(t, this.floor);
    const p = this.cam.position, sn = Math.sin(this.yaw), cs = Math.cos(this.yaw);
    const ok = (x: number, z: number) => sdf(ring, x, z) > 0.45 && !(Math.abs(x - C.x) < C.hx + 0.4 && Math.abs(z - C.z) < C.hz + 0.4);
    const nx = p.x + sn * f - cs * s, nz = p.z + cs * f + sn * s;
    if (ok(nx, nz)) { p.x = nx; p.z = nz; } else if (ok(nx, p.z)) p.x = nx; else if (ok(p.x, nz)) p.z = nz;
    p.y = Math.min(L.y0 + 1.66, L.y1 - SLAB_T - 0.3);
    void PLINTH_H;
    this.changed = true;
  }
  dispose() {
    this.el.removeEventListener('pointerdown', this.down);
    window.removeEventListener('pointermove', this.move);
    window.removeEventListener('pointerup', this.up);
    this.el.removeEventListener('wheel', this.wheel);
    window.removeEventListener('keydown', this.key);
    window.removeEventListener('keyup', this.keyUp);
  }
}
