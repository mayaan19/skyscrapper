import * as THREE from 'three';
import type { V3 } from '../build/sink';
import { offsetSame, type Pt } from '../core/poly';

/**
 * Modelling kit for interior assets. Every primitive is bevelled, carries metric UVs (metres) so textures never
 * stretch, and lands in one merged buffer per material. Assets are modelled once and instanced everywhere.
 */
export interface PartGeo { pos: number[]; nrm: number[]; uv: number[]; idx: number[] }
export interface FarBox { mat: string; c: V3; s: V3 }

const Q = Math.PI / 4;

export class Kit {
  parts = new Map<string, PartGeo>();
  far: FarBox[] = [];
  /** row-major 3x4 affine */
  private m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  private stack: number[][] = [];

  part(mat: string): PartGeo {
    let g = this.parts.get(mat);
    if (!g) this.parts.set(mat, (g = { pos: [], nrm: [], uv: [], idx: [] }));
    return g;
  }
  /** Runs `fn` in a child frame: translate, rotate about y then x then z. */
  sub(x: number, y: number, z: number, ry: number, fn: () => void, rx = 0, rz = 0) {
    this.stack.push(this.m);
    const a = Math.cos(ry), b = Math.sin(ry), c = Math.cos(rx), d = Math.sin(rx), e = Math.cos(rz), f = Math.sin(rz);
    const r = [a * e + b * d * f, -a * f + b * d * e, b * c, x, c * f, c * e, -d, y, -b * e + a * d * f, b * f + a * d * e, a * c, z];
    const m = this.m, o = new Array<number>(12);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) o[i * 4 + j] = m[i * 4] * r[j] + m[i * 4 + 1] * r[4 + j] + m[i * 4 + 2] * r[8 + j] + (j === 3 ? m[i * 4 + 3] : 0);
    this.m = o;
    fn();
    this.m = this.stack.pop()!;
  }
  private v(g: PartGeo, x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number): number {
    const m = this.m, i = g.pos.length / 3;
    g.pos.push(m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]);
    const a = m[0] * nx + m[1] * ny + m[2] * nz, b = m[4] * nx + m[5] * ny + m[6] * nz, c = m[8] * nx + m[9] * ny + m[10] * nz, l = 1 / (Math.hypot(a, b, c) || 1);
    g.nrm.push(a * l, b * l, c * l);
    g.uv.push(u, w);
    return i;
  }
  /** Remembers the volume of a primitive, the largest ones become the distant stand-in. */
  private mark(mat: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], m = this.m;
    for (let i = 0; i < 8; i++) {
      const x = i & 1 ? x1 : x0, y = i & 2 ? y1 : y0, z = i & 4 ? z1 : z0;
      for (let k = 0; k < 3; k++) { const q = m[k * 4] * x + m[k * 4 + 1] * y + m[k * 4 + 2] * z + m[k * 4 + 3]; lo[k] = Math.min(lo[k], q); hi[k] = Math.max(hi[k], q); }
    }
    this.far.push({ mat, c: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], s: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]] });
  }

  /** Rounded box standing on y. `puff` inflates the faces like upholstery, `grain` picks the texture direction. */
  box(mat: string, x: number, y: number, z: number, w: number, h: number, d: number, r = 0.003, s = 1, puff = 0, grain?: 0 | 1 | 2) {
    if (w < 1e-4 || h < 1e-4 || d < 1e-4) return;
    const H = [w / 2, h / 2, d / 2], C = [x, y + h / 2, z], g = this.part(mat), n = puff ? 5 : 1;
    r = Math.min(r, H[0] * 0.98, H[1] * 0.98, H[2] * 0.98);
    const gr = grain ?? (w >= h && w >= d ? 0 : h >= d ? 1 : 2);
    const lines = (f: number): [number, number][] => {
      const L: [number, number][] = [];
      for (let j = 0; j <= s; j++) L.push([-(f - r), -Math.tan((1 - j / s) * Q)]);
      for (let k = 1; k < n; k++) L.push([(f - r) * ((2 * k) / n - 1), 0]);
      for (let j = 0; j <= s; j++) L.push([f - r, Math.tan((j / s) * Q)]);
      return L;
    };
    const P = [0, 0, 0], N = [0, 0, 0];
    for (let a = 0; a < 3; a++) for (const sg of [1, -1]) {
      const b = (a + 1) % 3, c = (a + 2) % 3, LB = lines(H[b]), LC = lines(H[c]);
      const ua = gr === a ? b : gr, va = 3 - a - ua, base = g.pos.length / 3, nc = LC.length;
      for (const [pb, tb] of LB) for (const [pc, tc] of LC) {
        const l = 1 / Math.hypot(tb, tc, 1);
        N[a] = sg * l; N[b] = tb * l; N[c] = tc * l;
        P[a] = sg * (H[a] - r) + r * N[a]; P[b] = pb + r * N[b]; P[c] = pc + r * N[c];
        if (puff) {
          const u = P[b] / H[b], v = P[c] / H[c];
          P[a] += sg * puff * (1 - u * u) * (1 - v * v);
          N[b] += ((2 * puff * u) / H[b]) * (1 - v * v); N[c] += ((2 * puff * v) / H[c]) * (1 - u * u);
        }
        this.v(g, P[0] + C[0], P[1] + C[1], P[2] + C[2], N[0], N[1], N[2], P[ua] + C[ua], P[va] + C[va]);
      }
      for (let i = 0; i + 1 < LB.length; i++) for (let j = 0; j + 1 < nc; j++) {
        const q = base + i * nc + j;
        if (sg > 0) g.idx.push(q, q + nc, q + nc + 1, q, q + nc + 1, q + 1); else g.idx.push(q, q + nc + 1, q + nc, q, q + 1, q + nc + 1);
      }
    }
    this.mark(mat, x - H[0], x + H[0], y, y + h, z - H[2], z + H[2]);
  }

  /** Surface of revolution from a [radius, y] profile listed bottom to top; hard edges split automatically. */
  lathe(mat: string, prof: Pt[], x: number, y: number, z: number, seg = 24, sx = 1, sz = 1) {
    const g = this.part(mat), n = prof.length;
    const sn: Pt[] = [];
    for (let i = 0; i + 1 < n; i++) { const dr = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1], l = Math.hypot(dr, dy) || 1; sn.push([dy / l, -dr / l]); }
    let v = 0;
    const R = Math.max(...prof.map((q) => q[0]));
    for (let i = 0; i + 1 < n; i++) {
      const L = Math.hypot(prof[i + 1][0] - prof[i][0], prof[i + 1][1] - prof[i][1]);
      if (L < 1e-6) continue;
      const mix = (a: Pt, b: Pt | undefined): Pt => { if (!b || a[0] * b[0] + a[1] * b[1] < 0.55) return a; const q = a[0] + b[0], w = a[1] + b[1], l = Math.hypot(q, w) || 1; return [q / l, w / l]; };
      const n0 = mix(sn[i], sn[i - 1]), n1 = mix(sn[i], sn[i + 1]);
      const base = g.pos.length / 3;
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), u = (k / seg) * Math.PI * 2 * R;
        this.v(g, x + c * prof[i][0] * sx, y + prof[i][1], z + s * prof[i][0] * sz, (c * n0[0]) / sx, n0[1], (s * n0[0]) / sz, u, v);
        this.v(g, x + c * prof[i + 1][0] * sx, y + prof[i + 1][1], z + s * prof[i + 1][0] * sz, (c * n1[0]) / sx, n1[1], (s * n1[0]) / sz, u, v + L);
      }
      for (let k = 0; k < seg; k++) { const q = base + k * 2; g.idx.push(q, q + 1, q + 3, q, q + 3, q + 2); }
      v += L;
    }
    const ys = prof.map((q) => q[1]);
    this.mark(mat, x - R * sx, x + R * sx, y + Math.min(...ys), y + Math.max(...ys), z - R * sz, z + R * sz);
  }
  cyl(mat: string, x: number, y: number, z: number, r: number, h: number, seg = 20, b = 0.003, r2 = r) {
    b = Math.min(b, h * 0.45, r * 0.6, Math.max(r2, 0.001) * 0.6);
    this.lathe(mat, [[0, 0], [r - b, 0], [r, b], [r2, h - b], [r2 - b, h], [0, h]], x, y, z, seg);
  }
  ball(mat: string, x: number, y: number, z: number, r: number, seg = 14, sy = 1) {
    const p: Pt[] = [];
    const m = Math.max(5, Math.round(seg / 2));
    for (let i = 0; i <= m; i++) { const a = -Math.PI / 2 + (i / m) * Math.PI; p.push([Math.max(0, Math.cos(a) * r), Math.sin(a) * r * sy]); }
    this.lathe(mat, p, x, y, z, seg);
  }

  /** Round tube along a path; use `fillet` for bent steel. */
  tube(mat: string, path: V3[], r: number, seg = 8, closed = false) {
    const g = this.part(mat), n = path.length;
    if (n < 2) return;
    let nx = 0, ny = 1, nz = 0, len = 0;
    const base = g.pos.length / 3;
    const tan = (i: number): V3 => {
      const a = path[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1;
      return [d[0] / l, d[1] / l, d[2] / l];
    };
    const t0 = tan(0);
    if (Math.abs(t0[1]) > 0.9) { nx = 1; ny = 0; }
    const rows = closed ? n + 1 : n;
    for (let k = 0; k < rows; k++) {
      const i = k % n, t = tan(i), p = path[i];
      const d = nx * t[0] + ny * t[1] + nz * t[2];
      nx -= d * t[0]; ny -= d * t[1]; nz -= d * t[2];
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      const bx = t[1] * nz - t[2] * ny, by = t[2] * nx - t[0] * nz, bz = t[0] * ny - t[1] * nx;
      if (k) { const q = path[(k - 1) % n]; len += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); }
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), ox = nx * c + bx * s, oy = ny * c + by * s, oz = nz * c + bz * s;
        this.v(g, p[0] + ox * r, p[1] + oy * r, p[2] + oz * r, ox, oy, oz, len, (j / seg) * Math.PI * 2 * r);
      }
    }
    const w = seg + 1;
    for (let i = 0; i + 1 < rows; i++) for (let j = 0; j < seg; j++) { const q = base + i * w + j; g.idx.push(q, q + 1, q + w + 1, q, q + w + 1, q + w); }
    if (!closed) for (const [i, sg] of [[0, -1], [n - 1, 1]]) {
      const t = tan(i), o = base + i * w, c = this.v(g, path[i][0], path[i][1], path[i][2], t[0] * sg, t[1] * sg, t[2] * sg, 0, 0), b0 = g.pos.length / 3;
      for (let j = 0; j <= seg; j++) { for (let q = 0; q < 3; q++) g.pos.push(g.pos[(o + j) * 3 + q]); g.nrm.push(g.nrm[c * 3], g.nrm[c * 3 + 1], g.nrm[c * 3 + 2]); g.uv.push(0, 0); }
      for (let j = 0; j < seg; j++) if (sg > 0) g.idx.push(c, b0 + j, b0 + j + 1); else g.idx.push(c, b0 + j + 1, b0 + j);
    }
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const p of path) for (let q = 0; q < 3; q++) { lo[q] = Math.min(lo[q], p[q] - r); hi[q] = Math.max(hi[q], p[q] + r); }
    this.mark(mat, lo[0], hi[0], lo[1], hi[1], lo[2], hi[2]);
  }
  rod(mat: string, a: V3, b: V3, r: number, seg = 8) { this.tube(mat, [a, b], r, seg); }

  /** Horizontal slab with any outline and a rolled edge. Outline follows the plan winding of core/poly. */
  slab(mat: string, out: Pt[], y: number, h: number, r = 0.004, grain: 0 | 2 = 0) {
    const g = this.part(mat), n = out.length;
    r = Math.min(r, h * 0.45);
    const inn = offsetSame(out, -r);
    const rings: [Pt[], number, number, number][] = [[inn, y, 0, -1], [out, y + r, 0.72, -0.7], [out, y + r, 1, 0], [out, y + h - r, 1, 0], [out, y + h - r, 0.72, 0.7], [inn, y + h, 0, 1]];
    let u = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, k = (i + n - 1) % n, l2 = (i + 2) % n;
      const N = (a: Pt, b: Pt): Pt => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [-dz / l, dx / l]; };
      const n0 = N(out[i], out[j]), np = N(out[k], out[i]), nn = N(out[j], out[l2]);
      const sm = (a: Pt, b: Pt): Pt => { if (a[0] * b[0] + a[1] * b[1] < 0.8) return a; const l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1; return [(a[0] + b[0]) / l, (a[1] + b[1]) / l]; };
      const na = sm(n0, np), nb = sm(n0, nn), L = Math.hypot(out[j][0] - out[i][0], out[j][1] - out[i][1]);
      for (let q = 0; q < 5; q++) {
        if (q === 2 && h - 2 * r < 1e-4) continue;
        const [ra, ya, ha, va] = rings[q], [rb, yb, hb, vb] = rings[q + 1];
        if (q === 1 || q === 3) continue;
        const A = this.v(g, ra[i][0], ya, ra[i][1], na[0] * (ha || 0.5), va, na[1] * (ha || 0.5), u, ya), B = this.v(g, ra[j][0], ya, ra[j][1], nb[0] * (ha || 0.5), va, nb[1] * (ha || 0.5), u + L, ya);
        const C = this.v(g, rb[j][0], yb, rb[j][1], nb[0] * (hb || 0.5), vb, nb[1] * (hb || 0.5), u + L, yb), D = this.v(g, rb[i][0], yb, rb[i][1], na[0] * (hb || 0.5), vb, na[1] * (hb || 0.5), u, yb);
        g.idx.push(A, B, C, A, C, D);
      }
      u += L;
    }
    const tris = THREE.ShapeUtils.triangulateShape(inn.map((p) => new THREE.Vector2(p[0], -p[1])), []);
    for (const up of [1, -1]) {
      const b = g.pos.length / 3;
      for (const p of inn) this.v(g, p[0], up > 0 ? y + h : y, p[1], 0, up, 0, grain ? p[1] : p[0], grain ? p[0] : p[1]);
      for (const [a, c, d] of tris) {
        const cr = (inn[c][0] - inn[a][0]) * -(inn[d][1] - inn[a][1]) + (inn[c][1] - inn[a][1]) * (inn[d][0] - inn[a][0]);
        if (cr > 0 === up > 0) g.idx.push(b + a, b + c, b + d); else g.idx.push(b + a, b + d, b + c);
      }
    }
    const xs = out.map((p) => p[0]), zs = out.map((p) => p[1]);
    this.mark(mat, Math.min(...xs), Math.max(...xs), y, y + h, Math.min(...zs), Math.max(...zs));
  }

  /** Double sided vertical or lofted strip between two paths, smooth along the path. */
  loft(mat: string, a: V3[], b: V3[], flip = false) {
    const g = this.part(mat), n = a.length, base = g.pos.length / 3;
    let u = 0;
    for (let i = 0; i < n; i++) {
      const p = a[Math.max(0, i - 1)], q = a[Math.min(n - 1, i + 1)], t = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], s = [b[i][0] - a[i][0], b[i][1] - a[i][1], b[i][2] - a[i][2]];
      const k = flip ? -1 : 1, nx = (t[1] * s[2] - t[2] * s[1]) * k, ny = (t[2] * s[0] - t[0] * s[2]) * k, nz = (t[0] * s[1] - t[1] * s[0]) * k, h = Math.hypot(...s);
      if (i) u += Math.hypot(a[i][0] - a[i - 1][0], a[i][1] - a[i - 1][1], a[i][2] - a[i - 1][2]);
      this.v(g, a[i][0], a[i][1], a[i][2], nx, ny, nz, u, 0); this.v(g, b[i][0], b[i][1], b[i][2], nx, ny, nz, u, h);
    }
    for (let i = 0; i + 1 < n; i++) { const q = base + i * 2; if (flip) g.idx.push(q, q + 3, q + 2, q, q + 1, q + 3); else g.idx.push(q, q + 2, q + 3, q, q + 3, q + 1); }
  }
  /** Curved or straight upright panel with thickness, following a plan path. */
  wall(mat: string, path: Pt[], y: number, h: number, t: number) {
    const n = path.length, off = (d: number): Pt[] => path.map((p, i) => {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
      return [p[0] - (dz / l) * d, p[1] + (dx / l) * d];
    });
    const A = off(t / 2), B = off(-t / 2), up = (p: Pt[], yy: number): V3[] => p.map((q) => [q[0], yy, q[1]]);
    this.loft(mat, up(A, y), up(A, y + h)); this.loft(mat, up(B, y), up(B, y + h), true);
    this.loft(mat, up(A, y + h), up(B, y + h)); this.loft(mat, up(A, y), up(B, y), true);
    for (const [i, f] of [[0, true], [n - 1, false]] as const) this.loft(mat, [[A[i][0], y, A[i][1]], [B[i][0], y, B[i][1]]], [[A[i][0], y + h, A[i][1]], [B[i][0], y + h, B[i][1]]], f);
    const xs = path.map((p) => p[0]), zs = path.map((p) => p[1]);
    this.mark(mat, Math.min(...xs) - t / 2, Math.max(...xs) + t / 2, y, y + h, Math.min(...zs) - t / 2, Math.max(...zs) + t / 2);
  }
  /** Flat card facing +z with atlas UVs 0..1. */
  card(mat: string, x: number, y: number, z: number, w: number, h: number, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    const g = this.part(mat), a = w / 2;
    const q = [this.v(g, x - a, y, z, 0, 0, 1, u0, v0), this.v(g, x + a, y, z, 0, 0, 1, u1, v0), this.v(g, x + a, y + h, z, 0, 0, 1, u1, v1), this.v(g, x - a, y + h, z, 0, 0, 1, u0, v1)];
    g.idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
  }
  /** Arched leaf blade with a crease: base point, heading, length, width, droop. */
  leaf(mat: string, x: number, y: number, z: number, yaw: number, pitch: number, L: number, W: number, droop: number, seg = 5) {
    const g = this.part(mat), base = g.pos.length / 3, cx = Math.cos(yaw), sx = Math.sin(yaw);
    let r = 0, yy = 0, p = pitch;
    for (let i = 0; i <= seg; i++) {
      const t = i / seg, w = W * Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.9)) * (i === seg ? 0.05 : 1) * 0.5;
      const px = x + cx * r, pz = z + sx * r, py = y + yy, nx = -Math.sin(p), ny = Math.cos(p);
      const fold = w * 0.35;
      for (const [k, s] of [[0, -1], [1, 0], [2, 1]] as const) {
        void k;
        this.v(g, px - sx * w * s, py + (s ? fold : 0), pz + cx * w * s, cx * nx - sx * s * -0.35, ny, sx * nx + cx * s * -0.35, 0.5 + s * 0.5, t);
      }
      r += (L / seg) * Math.cos(p); yy += (L / seg) * Math.sin(p); p -= droop / seg;
    }
    for (let i = 0; i < seg; i++) for (let k = 0; k < 2; k++) { const q = base + i * 3 + k; g.idx.push(q, q + 1, q + 4, q, q + 4, q + 3); }
  }

  /** Finished buffers per material, plus up to `n` boxes that read like the asset from outside the building. */
  finish(n = 4): { geo: Map<string, THREE.BufferGeometry>; far: FarBox[]; tris: number } {
    const geo = new Map<string, THREE.BufferGeometry>();
    let tris = 0;
    for (const [k, p] of this.parts) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p.pos), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(p.nrm), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.uv), 2));
      g.setIndex(new THREE.BufferAttribute(p.pos.length / 3 > 65535 ? new Uint32Array(p.idx) : new Uint16Array(p.idx), 1));
      g.computeBoundingSphere(); g.computeBoundingBox();
      geo.set(k, g);
      tris += p.idx.length / 3;
    }
    const sz = (b: FarBox) => b.s[0] * b.s[1] + b.s[1] * b.s[2] + b.s[0] * b.s[2];
    const far = this.far.filter((b) => sz(b) > 0.02).sort((a, b) => sz(b) - sz(a)).slice(0, n);
    return { geo, far, tris };
  }
}

/** Rounds the corners of a polyline so tubes look bent instead of welded. */
export function fillet(p: V3[], rad: number, n = 5): V3[] {
  const o: V3[] = [p[0]];
  for (let i = 1; i + 1 < p.length; i++) {
    const a = p[i - 1], b = p[i], c = p[i + 1];
    const u: V3 = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], v: V3 = [c[0] - b[0], c[1] - b[1], c[2] - b[2]], lu = Math.hypot(...u), lv = Math.hypot(...v);
    const k = Math.min(rad, lu * 0.48, lv * 0.48), A: V3 = [b[0] + (u[0] / lu) * k, b[1] + (u[1] / lu) * k, b[2] + (u[2] / lu) * k], C: V3 = [b[0] + (v[0] / lv) * k, b[1] + (v[1] / lv) * k, b[2] + (v[2] / lv) * k];
    for (let j = 0; j <= n; j++) { const t = j / n, x = (1 - t) * (1 - t), y = 2 * t * (1 - t), z = t * t; o.push([A[0] * x + b[0] * y + C[0] * z, A[1] * x + b[1] * y + C[1] * z, A[2] * x + b[2] * y + C[2] * z]); }
  }
  o.push(p[p.length - 1]);
  return o;
}
export const rectPts = (w: number, d: number, x = 0, z = 0): Pt[] => [[x - w / 2, z + d / 2], [x + w / 2, z + d / 2], [x + w / 2, z - d / 2], [x - w / 2, z - d / 2]];
export const ellipsePts = (rx: number, rz: number, n = 40, x = 0, z = 0): Pt[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [x + Math.sin(a) * rx, z + Math.cos(a) * rz] as Pt; });
/** Rectangle with rounded plan corners. */
export function roundRect(w: number, d: number, r: number, n = 6): Pt[] {
  const o: Pt[] = [];
  for (const [sx, sz, a0] of [[-1, 1, Math.PI * 1.5], [1, 1, 0], [1, -1, Math.PI / 2], [-1, -1, Math.PI]] as const) {
    for (let i = 0; i <= n; i++) { const a = a0 + ((i / n) * Math.PI) / 2; o.push([sx * (w / 2 - r) + Math.sin(a) * r, sz * (d / 2 - r) + Math.cos(a) * r]); }
  }
  return o;
}
