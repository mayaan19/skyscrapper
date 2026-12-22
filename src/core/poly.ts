/**
 * 2D polygon helpers in the ground plane. Points are [x, z].
 * Winding convention: walking an edge a -> b with the outside on the viewer's side goes left to right,
 * so the outward normal of an edge with direction t is n = (-tz, tx).
 */
export type Pt = [number, number];

export interface EdgeInfo { len: number; tx: number; tz: number; nx: number; nz: number }

export function edgeOf(a: Pt, b: Pt): EdgeInfo {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const len = Math.hypot(dx, dz) || 1e-9;
  const tx = dx / len, tz = dz / len;
  return { len, tx, tz, nx: -tz, nz: tx };
}

export const edgesOf = (pts: Pt[]): EdgeInfo[] => pts.map((p, i) => edgeOf(p, pts[(i + 1) % pts.length]));

/** Negative for convex corners, positive for re-entrant ones. */
export function turnAt(pts: Pt[], i: number): number {
  const n = pts.length;
  const a = edgeOf(pts[(i + n - 1) % n], pts[i]);
  const b = edgeOf(pts[i], pts[(i + 1) % n]);
  return Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz);
}

/** Mitred offset that keeps the vertex count (d > 0 grows the polygon). */
export function offsetSame(pts: Pt[], d: number): Pt[] {
  const n = pts.length;
  const out: Pt[] = new Array(n);
  let prev = edgeOf(pts[n - 1], pts[0]);
  for (let i = 0; i < n; i++) {
    const next = edgeOf(pts[i], pts[(i + 1) % n]);
    const k = Math.max(0.2, 1 + prev.nx * next.nx + prev.nz * next.nz);
    out[i] = [pts[i][0] + ((prev.nx + next.nx) / k) * d, pts[i][1] + ((prev.nz + next.nz) / k) * d];
    prev = next;
  }
  return out;
}

/** Offset with edge elimination, safe for insets larger than small chamfers. */
export function offsetClean(pts: Pt[], d: number): Pt[] {
  type Line = { nx: number; nz: number; tx: number; tz: number; c: number; px: number; pz: number };
  let lines: Line[] = pts.map((p, i) => {
    const e = edgeOf(p, pts[(i + 1) % pts.length]);
    return { ...e, c: e.nx * p[0] + e.nz * p[1] + d, px: p[0] + e.nx * d, pz: p[1] + e.nz * d };
  });
  for (let guard = 0; guard < 200; guard++) {
    const n = lines.length;
    const v: Pt[] = lines.map((b, i) => {
      const a = lines[(i + n - 1) % n];
      const det = a.nx * b.nz - a.nz * b.nx;
      if (Math.abs(det) < 1e-6) return [b.px, b.pz];
      return [(a.c * b.nz - b.c * a.nz) / det, (a.nx * b.c - b.nx * a.c) / det];
    });
    if (n <= 3) return v;
    let worst = -1, worstLen = 0.05;
    for (let i = 0; i < n; i++) {
      const w = v[(i + 1) % n];
      const l = (w[0] - v[i][0]) * lines[i].tx + (w[1] - v[i][1]) * lines[i].tz;
      if (l < worstLen) { worstLen = l; worst = i; }
    }
    if (worst < 0) return v;
    lines = lines.filter((_, i) => i !== worst);
  }
  return pts;
}

/** Signed distance to the outline, positive inside. */
export function sdf(pts: Pt[], x: number, z: number): number {
  let d2 = Infinity, inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const ax = pts[j][0], az = pts[j][1], bx = pts[i][0], bz = pts[i][1];
    const ex = bx - ax, ez = bz - az, wx = x - ax, wz = z - az;
    const t = Math.max(0, Math.min(1, (wx * ex + wz * ez) / (ex * ex + ez * ez || 1e-12)));
    const qx = wx - ex * t, qz = wz - ez * t;
    const q = qx * qx + qz * qz;
    if (q < d2) d2 = q;
    if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  return (inside ? 1 : -1) * Math.sqrt(d2);
}

export function area(pts: Pt[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(s) / 2;
}

export function perimeter(pts: Pt[]): number {
  return edgesOf(pts).reduce((s, e) => s + e.len, 0);
}

export function bounds(pts: Pt[]) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of pts) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  }
  return { x0, x1, z0, z1 };
}

export function xform(pts: Pt[], s: number, r: number, pivot: Pt): Pt[] {
  if (s === 1 && r === 0) return pts;
  const c = Math.cos(r) * s, k = Math.sin(r) * s;
  return pts.map(([x, z]) => {
    const dx = x - pivot[0], dz = z - pivot[1];
    return [pivot[0] + dx * c + dz * k, pivot[1] - dx * k + dz * c] as Pt;
  });
}

/** Cuts every convex corner back by c along both edges. */
export function chamferPoly(pts: Pt[], c: number): Pt[] {
  if (c < 0.4) return pts;
  const n = pts.length;
  const e = edgesOf(pts);
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = e[(i + n - 1) % n], b = e[i];
    if (turnAt(pts, i) >= -0.15) { out.push(pts[i]); continue; }
    const k = Math.min(c, a.len * 0.32, b.len * 0.32);
    out.push([pts[i][0] - a.tx * k, pts[i][1] - a.tz * k], [pts[i][0] + b.tx * k, pts[i][1] + b.tz * k]);
  }
  return out;
}

export interface Frame2 { x: number; z: number; tx: number; tz: number; nx: number; nz: number }

/**
 * Replaces the stretch of outline between t = -hw and t = +hw (seen from `f`) with a rectangle whose far edge
 * sits at n = depth. Positive depth makes a bump (landing), negative depth a notch (recessed doorway).
 * Returns the new outline and a tag per edge: 0 original, 1 left return, 2 far edge, 3 right return.
 */
export function spliceRect(pts: Pt[], f: Frame2, hw: number, depth: number): { pts: Pt[]; tags: number[]; nA: number; nB: number } | null {
  const n = pts.length;
  const loc = pts.map(([x, z]) => {
    const dx = x - f.x, dz = z - f.z;
    return [dx * f.tx + dz * f.tz, dx * f.nx + dz * f.nz] as Pt;
  });
  const find = (t: number) => {
    let best = -1, bestN = -Infinity;
    for (let i = 0; i < n; i++) {
      const a = loc[i], b = loc[(i + 1) % n];
      if (a[0] < t && b[0] >= t) {
        const k = (t - a[0]) / (b[0] - a[0]);
        const nn = a[1] + (b[1] - a[1]) * k;
        if (nn > bestN) { bestN = nn; best = i; }
      }
    }
    return { i: best, n: bestN };
  };
  const A = find(-hw), B = find(hw);
  if (A.i < 0 || B.i < 0) return null;
  const w = (t: number, nn: number): Pt => [f.x + f.tx * t + f.nx * nn, f.z + f.tz * t + f.nz * nn];
  const out: Pt[] = [w(-hw, A.n), w(-hw, depth), w(hw, depth), w(hw, B.n)];
  const tags = [1, 2, 3, 0];
  for (let i = (B.i + 1) % n, g = 0; g < n; i = (i + 1) % n, g++) {
    out.push(pts[i]);
    tags.push(0);
    if (i === A.i) break;
  }
  return { pts: out, tags, nA: A.n, nB: B.n };
}
