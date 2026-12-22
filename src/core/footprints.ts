import type { Params } from '../state/params';
import { clamp } from './rng';
import { bounds, chamferPoly, offsetClean, type Pt } from './poly';

export interface Footprint {
  pts: Pt[];
  /** every edge is one facade bay of a curved wall */
  smooth: boolean;
  /** curved walls: columns stand on every `stride`-th vertex */
  stride: number;
  /** vertical axis of taper and twist; the core is centred here */
  pivot: Pt;
}

const COLUMN_BAY = 8.2;

/** Ellipse split into equal arc-length bays, with one bay centred on the front (+z). */
function ellipse(rx: number, rz: number, spacing: number): { pts: Pt[]; stride: number } {
  const STEPS = 1440;
  const acc = new Float64Array(STEPS + 1);
  const at = (a: number): Pt => [Math.sin(a) * rx, Math.cos(a) * rz];
  let prev = at(0);
  for (let i = 1; i <= STEPS; i++) {
    const q = at((i / STEPS) * Math.PI * 2);
    acc[i] = acc[i - 1] + Math.hypot(q[0] - prev[0], q[1] - prev[1]);
    prev = q;
  }
  const total = acc[STEPS];
  const bays = Math.max(6, 2 * Math.round(total / COLUMN_BAY / 2));
  // an odd number of facade bays per structural bay keeps a pane on the entrance axis
  const raw = total / bays / spacing;
  let stride = 2 * Math.round((raw - 1) / 2) + 1;
  stride = clamp(stride, 1, 11);
  const n = bays * stride;
  const pts: Pt[] = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    let s = ((i - 0.5) / n) * total;
    if (s < 0) s += total;
    if (i <= 1) j = 0;
    while (j < STEPS && acc[j + 1] < s) j++;
    const f = (s - acc[j]) / (acc[j + 1] - acc[j] || 1);
    pts.push(at(((j + f) / STEPS) * Math.PI * 2));
    if (i === 0) j = 0;
  }
  return { pts, stride };
}

/** Outline of one floor plate, `inset` metres inside the base outline (negative grows it). */
export function makeFootprint(p: Params, inset: number, spacing: number): Footprint {
  const W = p.width, D = p.shape === 'square' ? p.width : p.depth;
  const hw = W / 2, hd = D / 2;
  const straight = (raw: Pt[], pivot: Pt, minChamfer = 0): Footprint => {
    let pts = chamferPoly(raw, Math.max(p.chamfer, minChamfer));
    if (Math.abs(inset) > 1e-6) pts = offsetClean(pts, -inset);
    return { pts, smooth: false, stride: 0, pivot };
  };
  switch (p.shape) {
    case 'cylinder': {
      const r = hw - inset;
      const e = ellipse(r, r, spacing);
      return { ...e, smooth: true, pivot: [0, 0] };
    }
    case 'oval': {
      const e = ellipse(hw - inset, hd - inset, spacing);
      return { ...e, smooth: true, pivot: [0, 0] };
    }
    case 'L': {
      const a = clamp(W * 0.46, 15, Math.max(15, W - 13)), b = clamp(D * 0.5, 15, Math.max(15, D - 13));
      return straight(
        [[-hw, hd], [-hw + a, hd], [-hw + a, -hd + b], [hw, -hd + b], [hw, -hd], [-hw, -hd]],
        [-hw + a / 2, -hd + b / 2],
      );
    }
    case 'U': {
      const a = clamp(W * 0.29, 12, Math.max(12, (W - 15) / 2)), b = clamp(D * 0.44, 14, Math.max(14, D - 9));
      return straight(
        [[-hw, hd], [-hw + a, hd], [-hw + a, -hd + b], [hw - a, -hd + b], [hw - a, hd], [hw, hd], [hw, -hd], [-hw, -hd]],
        [0, -hd + b / 2],
      );
    }
    case 'T': {
      const a = clamp(W * 0.42, 16, Math.max(16, W - 14)), b = clamp(D * 0.44, 14, Math.max(14, D - 10));
      return straight(
        [[-a / 2, hd], [a / 2, hd], [a / 2, -hd + b], [hw, -hd + b], [hw, -hd], [-hw, -hd], [-hw, -hd + b], [-a / 2, -hd + b]],
        [0, -hd + b / 2],
      );
    }
    case 'triangle':
      return straight([[-hw, hd], [hw, hd], [0, -hd]], [0, hd - D / 3], 3);
    case 'hexagon': {
      const kz = D / (W * 0.8660254);
      const pts: Pt[] = [-30, 30, 90, 150, 210, 270].map((a) => {
        const r = (a * Math.PI) / 180;
        return [Math.sin(r) * hw, Math.cos(r) * hw * kz] as Pt;
      });
      return straight(pts, [0, 0]);
    }
    default:
      return straight([[-hw, hd], [hw, hd], [hw, -hd], [-hw, -hd]], [0, 0], p.shape === 'chamfer' ? 1.5 : 0);
  }
}

/** Podiums fill the whole block, so concave towers sit on a rectangular base. */
export function makePodiumFootprint(p: Params, grow: number, spacing: number): Footprint {
  const base = makeFootprint(p, 0, spacing);
  if (p.shape === 'L' || p.shape === 'U' || p.shape === 'T') {
    const b = bounds(base.pts);
    const pts: Pt[] = [
      [b.x0 - grow, b.z1 + grow], [b.x1 + grow, b.z1 + grow], [b.x1 + grow, b.z0 - grow], [b.x0 - grow, b.z0 - grow],
    ];
    return { pts, smooth: false, stride: 0, pivot: base.pivot };
  }
  const f = makeFootprint(p, -grow, spacing);
  return { ...f, pivot: base.pivot };
}
