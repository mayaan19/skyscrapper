import * as THREE from 'three';
import { Rng } from '../core/rng';
import type { Pt } from '../core/poly';

export type GeoKind = 'box' | 'pane' | 'cyl' | 'tube' | 'cone' | 'leaf' | 'dome';
export type V3 = [number, number, number];

/** Per-instance stream: affine matrix + (lighting floor, random, corner weight, flag). Sorted by floor on finish. */
export class Batch {
  m = new Float32Array(16 * 128);
  d = new Float32Array(4 * 128);
  f = new Int16Array(128);
  n = 0;
  readonly geo: GeoKind;
  readonly mat: string;
  constructor(geo: GeoKind, mat: string) { this.geo = geo; this.mat = mat; }

  push(
    floor: number, cx: number, cy: number, cz: number, xx: number, xy: number, xz: number,
    yx: number, yy: number, yz: number, zx: number, zy: number, zz: number,
    a: number, b: number, c: number, e: number,
  ) {
    if (this.n * 16 >= this.m.length) this.grow();
    const o = this.n * 16, m = this.m;
    m[o] = xx; m[o + 1] = xy; m[o + 2] = xz;
    m[o + 4] = yx; m[o + 5] = yy; m[o + 6] = yz;
    m[o + 8] = zx; m[o + 9] = zy; m[o + 10] = zz;
    m[o + 12] = cx; m[o + 13] = cy; m[o + 14] = cz; m[o + 15] = 1;
    const q = this.n * 4;
    this.d[q] = a; this.d[q + 1] = b; this.d[q + 2] = c; this.d[q + 3] = e;
    this.f[this.n++] = floor;
  }
  private grow() {
    const k = this.f.length * 2;
    const m = new Float32Array(k * 16); m.set(this.m); this.m = m;
    const d = new Float32Array(k * 4); d.set(this.d); this.d = d;
    const f = new Int16Array(k); f.set(this.f); this.f = f;
  }
  /** Counting sort by floor so hiding upper floors is just a smaller instance count. */
  finish(maxFloor: number) {
    const starts = new Int32Array(maxFloor + 3);
    for (let i = 0; i < this.n; i++) starts[this.f[i] + 2]++;
    for (let i = 1; i < starts.length; i++) starts[i] += starts[i - 1];
    const cur = starts.slice();
    const m = new Float32Array(this.n * 16), d = new Float32Array(this.n * 4);
    for (let i = 0; i < this.n; i++) {
      const k = cur[this.f[i] + 1]++;
      m.set(this.m.subarray(i * 16, i * 16 + 16), k * 16);
      d.set(this.d.subarray(i * 4, i * 4 + 4), k * 4);
    }
    return { m, d, starts, n: this.n };
  }
}

/** Merged geometry for everything that is unique: slabs, corners, sweeps, paving. */
export class Sink {
  v = 0;
  t = 0;
  pos = new Float32Array(3 * 256);
  nrm = new Float32Array(3 * 256);
  uv = new Float32Array(2 * 256);
  face = new Float32Array(4 * 256);
  meta = new Float32Array(4 * 256);
  idx = new Uint32Array(3 * 256);
  tf = new Int16Array(256);
  readonly mat: string;
  constructor(mat: string) { this.mat = mat; }

  vert(
    x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number,
    fx: number, fy: number, fw: number, fh: number, a: number, b: number, c: number, e: number,
  ): number {
    const i = this.v;
    if (i * 3 + 3 > this.pos.length) this.growV();
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.nrm[i * 3] = nx; this.nrm[i * 3 + 1] = ny; this.nrm[i * 3 + 2] = nz;
    this.uv[i * 2] = u; this.uv[i * 2 + 1] = v;
    this.face[i * 4] = fx; this.face[i * 4 + 1] = fy; this.face[i * 4 + 2] = fw; this.face[i * 4 + 3] = fh;
    this.meta[i * 4] = a; this.meta[i * 4 + 1] = b; this.meta[i * 4 + 2] = c; this.meta[i * 4 + 3] = e;
    return this.v++;
  }
  tri(a: number, b: number, c: number, floor: number) {
    if (this.t * 3 + 3 > this.idx.length) {
      const k = this.tf.length * 2;
      const q = new Uint32Array(k * 3); q.set(this.idx); this.idx = q;
      const f = new Int16Array(k); f.set(this.tf); this.tf = f;
    }
    this.idx[this.t * 3] = a; this.idx[this.t * 3 + 1] = b; this.idx[this.t * 3 + 2] = c;
    this.tf[this.t++] = floor;
  }
  private growV() {
    const k = (this.pos.length / 3) * 2;
    const g = (a: Float32Array, s: number) => { const n = new Float32Array(k * s); n.set(a); return n; };
    this.pos = g(this.pos, 3); this.nrm = g(this.nrm, 3); this.uv = g(this.uv, 2);
    this.face = g(this.face, 4); this.meta = g(this.meta, 4);
  }
  finish(maxFloor: number) {
    const starts = new Int32Array(maxFloor + 3);
    for (let i = 0; i < this.t; i++) starts[this.tf[i] + 2]++;
    for (let i = 1; i < starts.length; i++) starts[i] += starts[i - 1];
    const cur = starts.slice();
    const idx = new Uint32Array(this.t * 3);
    for (let i = 0; i < this.t; i++) {
      const k = cur[this.tf[i] + 1]++;
      idx[k * 3] = this.idx[i * 3]; idx[k * 3 + 1] = this.idx[i * 3 + 1]; idx[k * 3 + 2] = this.idx[i * 3 + 2];
    }
    return { idx, starts };
  }
}

/** Build context: collects instance batches and merged sinks, keyed by material. */
export class Ctx {
  batches = new Map<string, Batch>();
  sinks = new Map<string, Sink>();
  rng: Rng;
  /** floor used for hide-above sorting, -1 is always visible */
  floor = -1;
  /** floor whose interior light applies */
  lit = 0;
  constructor(seed: number) { this.rng = new Rng(seed); }

  b(mat: string, geo: GeoKind = 'box'): Batch {
    const k = geo + '|' + mat;
    let q = this.batches.get(k);
    if (!q) this.batches.set(k, (q = new Batch(geo, mat)));
    return q;
  }
  s(mat: string): Sink {
    let q = this.sinks.get(mat);
    if (!q) this.sinks.set(mat, (q = new Sink(mat)));
    return q;
  }

  /** Round (tube) or square strut between two points. */
  strut(mat: string, a: V3, b: V3, w: number, d = w, geo: GeoKind = 'tube') {
    const yx = b[0] - a[0], yy = b[1] - a[1], yz = b[2] - a[2];
    const L = Math.hypot(yx, yy, yz);
    if (L < 1e-4) return;
    let zx: number, zy: number, zz: number;
    // z axis: horizontal and perpendicular when possible
    if (Math.abs(yy) > L * 0.9999) { zx = 0; zy = 0; zz = 1; } else {
      const h = Math.hypot(yx, yz); zx = -yz / h; zy = 0; zz = yx / h;
    }
    const ux = yx / L, uy = yy / L, uz = yz / L;
    const xx = uy * zz - uz * zy, xy = uz * zx - ux * zz, xz = ux * zy - uy * zx;
    this.b(mat, geo).push(
      this.floor, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2,
      xx * w, xy * w, xz * w, yx, yy, yz, zx * d, zy * d, zz * d, this.lit, this.rng.next(), 0, 0,
    );
  }

  /** Planar quad a-b-c-d, counter-clockwise from the outside, a->b along the horizontal. */
  quad(mat: string, a: V3, b: V3, c: V3, d: V3, flag = 0, corner = 0, rand = this.rng.next()) {
    const s = this.s(mat);
    const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
    const e2x = d[0] - a[0], e2y = d[1] - a[1], e2z = d[2] - a[2];
    const f1x = c[0] - d[0], f1y = c[1] - d[1], f1z = c[2] - d[2];
    let ax = e1x + f1x, ay = e1y + f1y, az = e1z + f1z;
    if (Math.hypot(ax, ay, az) < 1e-9) { ax = 1; ay = 0; az = 0; }
    let nx = ay * e2z - az * e2y, ny = az * e2x - ax * e2z, nz = ax * e2y - ay * e2x;
    let L = Math.hypot(nx, ny, nz);
    if (L < 1e-9) {
      const g1x = c[0] - b[0], g1y = c[1] - b[1], g1z = c[2] - b[2];
      nx = ay * g1z - az * g1y; ny = az * g1x - ax * g1z; nz = ax * g1y - ay * g1x;
      L = Math.hypot(nx, ny, nz);
      if (L < 1e-9) return;
    }
    nx /= L; ny /= L; nz /= L;
    const w = Math.hypot(e1x, e1y, e1z) || Math.hypot(f1x, f1y, f1z);
    const h = Math.max(Math.hypot(e2x, e2y, e2z), Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]));
    const flat = Math.abs(ny) > 0.75;
    const tl = Math.hypot(ax, az) || 1, tx = ax / tl, tz = az / tl;
    // horizontal faces map along their own edge so grain and arrises follow kerbs and copings
    const sv = -e2x * tz + e2z * tx >= 0 ? 1 : -1;
    const uvOf = (p: V3): Pt => (flat ? [p[0] * tx + p[2] * tz, sv * (-p[0] * tz + p[2] * tx)] : [p[0] * tx + p[2] * tz, p[1]]);
    const P = [a, b, c, d], fu = [0, w, w, 0], fv = [0, 0, h, h];
    const id: number[] = [];
    for (let i = 0; i < 4; i++) {
      const u = uvOf(P[i]);
      id.push(s.vert(P[i][0], P[i][1], P[i][2], nx, ny, nz, u[0], u[1], fu[i], fv[i], w, h, this.lit, rand, corner, flag));
    }
    s.tri(id[0], id[1], id[2], this.floor);
    s.tri(id[0], id[2], id[3], this.floor);
  }

  /** Horizontal (or lifted) polygon with holes. `y` may be a function for sloped roofs. */
  poly(mat: string, outer: Pt[], holes: Pt[][], y: number | ((x: number, z: number) => number), up: boolean, flag = 0) {
    const s = this.s(mat);
    const fy = typeof y === 'number' ? () => y : y;
    const cont = outer.map((p) => new THREE.Vector2(p[0], -p[1]));
    const hs = holes.map((h) => h.map((p) => new THREE.Vector2(p[0], -p[1])).reverse());
    const tris = THREE.ShapeUtils.triangulateShape(cont, hs);
    const all: Pt[] = [...outer, ...holes.flatMap((h) => h.slice().reverse())];
    let nx = 0, ny = 1, nz = 0;
    if (typeof y !== 'number') {
      const e = 0.5, x0 = outer[0][0], z0 = outer[0][1];
      nx = -(fy(x0 + e, z0) - fy(x0 - e, z0)); nz = -(fy(x0, z0 + e) - fy(x0, z0 - e)); ny = 1;
      const L = Math.hypot(nx, ny, nz); nx /= L; ny /= L; nz /= L;
    }
    const k = up ? 1 : -1, r = this.rng.next();
    const base = all.map((p) => s.vert(p[0], fy(p[0], p[1]), p[1], nx * k, ny * k, nz * k, p[0], p[1], 50, 50, 100, 100, this.lit, r, 0, flag));
    for (const [a, b, c] of tris) {
      const ax = all[a][0], az = -all[a][1];
      const cr = (all[b][0] - ax) * (-all[c][1] - az) - (-all[b][1] - az) * (all[c][0] - ax);
      if (Math.abs(cr) < 1e-9) continue;
      if (cr > 0 === up) s.tri(base[a], base[b], base[c], this.floor);
      else s.tri(base[a], base[c], base[b], this.floor);
    }
  }

  /** Side walls (and optional caps) between two rings with equal vertex counts. */
  prism(mat: string, b: Pt[], yb: number | number[], t: Pt[], yt: number | number[], caps: 'none' | 'top' | 'both' = 'none', flag = 0, corner = 0, skip?: (i: number) => boolean) {
    const n = b.length, r = this.rng.next();
    const lo = (i: number) => (typeof yb === 'number' ? yb : yb[i]);
    const hi = (i: number) => (typeof yt === 'number' ? yt : yt[i]);
    for (let i = 0; i < n; i++) {
      if (skip?.(i)) continue;
      const j = (i + 1) % n;
      this.quad(mat, [b[i][0], lo(i), b[i][1]], [b[j][0], lo(j), b[j][1]], [t[j][0], hi(j), t[j][1]], [t[i][0], hi(i), t[i][1]], flag, corner, r);
    }
    if (caps !== 'none' && typeof yt === 'number') this.poly(mat, t, [], yt, true, flag);
    if (caps === 'both' && typeof yb === 'number') this.poly(mat, b, [], yb, false, flag);
  }

  /** Profile [w, y] swept around an outline with mitred corners. List the profile bottom -> out -> top -> in. */
  sweep(mat: string, ring: (w: number) => Pt[], profile: Pt[], flag = 0, skip?: (i: number) => boolean) {
    const rings = profile.map(([w]) => ring(w));
    const n = rings[0].length;
    for (let k = 0; k + 1 < profile.length; k++) {
      const a = rings[k], b = rings[k + 1], ya = profile[k][1], yb = profile[k + 1][1];
      for (let i = 0; i < n; i++) {
        if (skip?.(i)) continue;
        const j = (i + 1) % n;
        this.quad(mat, [a[i][0], ya, a[i][1]], [a[j][0], ya, a[j][1]], [b[j][0], yb, b[j][1]], [b[i][0], yb, b[i][1]], flag);
      }
    }
  }
}

/** Local coordinate frame (t along the wall, y up, n outwards) for entrances, props and roof plant. */
export class Frame {
  constructor(
    public ctx: Ctx, public x: number, public y: number, public z: number,
    public tx = 1, public tz = 0, public nx = -tz, public nz = tx,
  ) {}
  p(t: number, y: number, n: number): V3 {
    return [this.x + this.tx * t + this.nx * n, this.y + y, this.z + this.tz * t + this.nz * n];
  }
  xz(t: number, n: number): Pt { return [this.x + this.tx * t + this.nx * n, this.z + this.tz * t + this.nz * n]; }
  sub(t: number, y: number, n: number, rot = 0): Frame {
    const [x, yy, z] = this.p(t, y, n);
    const c = Math.cos(rot), s = Math.sin(rot);
    const tx = this.tx * c + this.nx * s, tz = this.tz * c + this.nz * s;
    return new Frame(this.ctx, x, yy, z, tx, tz);
  }
  /** Box given by its extents along t, y and n. */
  box(mat: string, t0: number, t1: number, y0: number, y1: number, n0: number, n1: number, flag = 0, corner = 0, geo: GeoKind = 'box') {
    const c = this.ctx, st = t1 - t0, sy = y1 - y0, sn = n1 - n0;
    if (st <= 1e-4 || sy <= 1e-4 || sn <= 1e-4) return;
    const [x, y, z] = this.p((t0 + t1) / 2, (y0 + y1) / 2, (n0 + n1) / 2);
    c.b(mat, geo).push(c.floor, x, y, z, this.tx * st, 0, this.tz * st, 0, sy, 0, this.nx * sn, 0, this.nz * sn, c.lit, c.rng.next(), corner, flag);
  }
  /** Vertical cylinder / cone / dome standing at (t, n). */
  post(mat: string, t: number, n: number, y0: number, y1: number, dia: number, geo: GeoKind = 'cyl', flag = 0) {
    const c = this.ctx, [x, y, z] = this.p(t, (y0 + y1) / 2, n);
    c.b(mat, geo).push(c.floor, x, y, z, dia, 0, 0, 0, y1 - y0, 0, 0, 0, dia, c.lit, c.rng.next(), 0, flag);
  }
  rod(mat: string, a: V3, b: V3, dia: number, geo: GeoKind = 'tube') {
    this.ctx.strut(mat, this.p(...a), this.p(...b), dia, dia, geo);
  }
  beam(mat: string, a: V3, b: V3, w: number, h: number) {
    this.ctx.strut(mat, this.p(...a), this.p(...b), h, w, 'box');
  }
  quad(mat: string, a: V3, b: V3, c: V3, d: V3, flag = 0) {
    this.ctx.quad(mat, this.p(...a), this.p(...b), this.p(...c), this.p(...d), flag);
  }
}
