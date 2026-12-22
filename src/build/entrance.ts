import type { Params } from '../state/params';
import { clamp } from '../core/rng';
import type { Pt } from '../core/poly';
import type { Massing } from '../core/massing';
import type { Ctx, Frame, V3 } from './sink';
import type { FacadeSpec } from './spec';

const HEAD = 2.45;

/** Glazed leaf with stiles, rails and pull handles. Local origin: hinge side bottom, leaf runs along +t. */
function leaf(f: Frame, t0: number, t1: number, handleAt: number) {
  const y1 = HEAD - 0.012, y0 = 0.014;
  f.box('frame', t0, t0 + 0.06, y0, y1, -0.026, 0.026);
  f.box('frame', t1 - 0.06, t1, y0, y1, -0.026, 0.026);
  f.box('frame', t0 + 0.06, t1 - 0.06, y1 - 0.085, y1, -0.025, 0.025);
  f.box('frame', t0 + 0.06, t1 - 0.06, y0, y0 + 0.2, -0.025, 0.025);
  f.box('lobbyGlass', t0 + 0.05, t1 - 0.05, y0 + 0.19, y1 - 0.075, -0.012, 0.012, 1, 0, 'pane');
  for (const s of [1, -1]) {
    f.rod('steel', [handleAt, 0.78, s * 0.085], [handleAt, 1.72, s * 0.085], 0.034);
    for (const y of [0.92, 1.58]) f.rod('steel', [handleAt, y, s * 0.02], [handleAt, y, s * 0.085], 0.02);
  }
}

function fixed(f: Frame, t0: number, t1: number) {
  if (t1 - t0 < 0.1) { f.box('frame', t0, t1, 0, HEAD, -0.05, 0.05); return; }
  f.box('skirt', t0, t1, -0.005, 0.2, -0.07, 0.055);
  f.box('frame', t0, t1, 0.2, 0.25, -0.05, 0.045);
  f.box('lobbyGlass', t0 + 0.02, t1 - 0.02, 0.24, HEAD + 0.01, -0.03, 0, 1, 0, 'pane');
}

/** Real revolving door: curved side screens, four wings on a shaft, drum canopy and mat. */
function revolving(ctx: Ctx, f: Frame, r: number) {
  const top = HEAD + 0.17, clear = 2.18;
  const N = 36;
  const ring = (q: number): Pt[] => {
    const out: Pt[] = [];
    for (let i = 0; i < N; i++) { const a = -(i / N) * Math.PI * 2 + Math.PI / 2; out.push(f.xz(Math.cos(a) * q, Math.sin(a) * q)); }
    return out;
  };
  const y = f.y;
  ctx.prism('frame', ring(r + 0.06), y + clear, ring(r + 0.06), y + top, 'both');
  ctx.prism('trim', ring(r + 0.066), y + clear + 0.02, ring(r + 0.066), y + clear + 0.05, 'none');
  ctx.prism('trim', ring(r + 0.066), y + top - 0.05, ring(r + 0.066), y + top - 0.025, 'none');
  f.post('mat', 0, 0, -0.01, 0.014, (r - 0.05) * 2);
  f.post('steel', 0, 0, 0, clear, 0.085);
  // quarter screens left and right
  const half = 0.92;
  for (const s of [0, Math.PI]) {
    const K = 10;
    for (let i = 0; i < K; i++) {
      const a = s - half + (2 * half * i) / K, b = s - half + (2 * half * (i + 1)) / K;
      const A = (ang: number, q: number, yy: number): V3 => [Math.cos(ang) * q, yy, Math.sin(ang) * q];
      f.quad('curveGlass', A(b, r, 0.09), A(a, r, 0.09), A(a, r, clear), A(b, r, clear), 1);
      f.quad('curveGlass', A(a, r - 0.02, 0.09), A(b, r - 0.02, 0.09), A(b, r - 0.02, clear), A(a, r - 0.02, clear), 1);
      f.quad('frame', A(b, r + 0.03, 0), A(a, r + 0.03, 0), A(a, r + 0.03, 0.1), A(b, r + 0.03, 0.1));
      f.quad('frame', A(a, r - 0.04, 0), A(b, r - 0.04, 0), A(b, r - 0.04, 0.1), A(a, r - 0.04, 0.1));
      f.quad('frame', A(b, r + 0.03, 0.1), A(a, r + 0.03, 0.1), A(a, r - 0.04, 0.1), A(b, r - 0.04, 0.1));
    }
    for (const e of [-half, half]) f.post('frame', Math.cos(s + e) * r, Math.sin(s + e) * r, 0, clear, 0.075);
  }
  for (let k = 0; k < 4; k++) {
    const w = f.sub(0, 0, 0, 0.42 + (k * Math.PI) / 2);
    const q = r - 0.05;
    w.box('frame', q - 0.055, q, 0.03, clear - 0.02, -0.02, 0.02);
    w.box('frame', 0.05, q - 0.055, 0.03, 0.2, -0.019, 0.019);
    w.box('frame', 0.05, q - 0.055, clear - 0.09, clear - 0.02, -0.019, 0.019);
    w.box('lobbyGlass', 0.04, q - 0.045, 0.19, clear - 0.08, -0.008, 0.008, 1, 0, 'pane');
    w.rod('steel', [q * 0.3, 1.05, 0.06], [q * 0.8, 1.05, 0.06], 0.03);
    for (const t of [0.32, 0.78]) w.rod('steel', [q * t, 1.05, 0.015], [q * t, 1.05, 0.06], 0.02);
  }
}

/** Door wall at the back of the entrance recess; frame origin on its centreline at lobby floor level. */
export function buildDoors(ctx: Ctx, f: Frame, ew: number, hs: number, p: Params, recess: number) {
  const half = ew / 2 - 0.15;
  type Unit = { a: number; b: number; k: 'pair' | 'leaf' | 'fixed' | 'drum' };
  const units: Unit[] = [];
  const side = (a: number, b: number) => {
    // as many double doors as fit, remaining width becomes sidelights
    const w = b - a, n = Math.floor(w / 1.86);
    if (n >= 1) {
      const rest = (w - n * 1.86) / 2;
      if (rest > 0.02) units.push({ a, b: a + rest, k: 'fixed' });
      for (let i = 0; i < n; i++) units.push({ a: a + rest + i * 1.86, b: a + rest + (i + 1) * 1.86, k: 'pair' });
      if (rest > 0.02) units.push({ a: b - rest, b, k: 'fixed' });
    } else if (w >= 1.0) {
      const rest = (w - 0.96) / 2;
      if (rest > 0.02) units.push({ a, b: a + rest, k: 'fixed' });
      units.push({ a: a + rest, b: a + rest + 0.96, k: 'leaf' });
      if (rest > 0.02) units.push({ a: b - rest, b, k: 'fixed' });
    } else if (w > 0.05) units.push({ a, b, k: 'fixed' });
  };
  const r = Math.min(1.28, half - 0.12);
  if (p.revolving) {
    side(-half, -r - 0.09);
    units.push({ a: -r - 0.09, b: r + 0.09, k: 'drum' });
    side(r + 0.09, half);
  } else side(-half, half);

  for (const u of units) {
    if (u.k === 'drum') revolving(ctx, f, r);
    else if (u.k === 'fixed') fixed(f, u.a, u.b);
    else if (u.k === 'leaf') leaf(f, u.a + 0.035, u.b - 0.035, u.b - 0.13);
    else {
      const c = (u.a + u.b) / 2;
      leaf(f, u.a + 0.035, c - 0.004, c - 0.1);
      leaf(f, c + 0.004, u.b - 0.035, c + 0.1);
    }
    if (u.k === 'pair' || u.k === 'leaf') f.box('steel', u.a, u.b, -0.005, 0.012, -0.075, 0.075);
  }
  // posts between units, head beam and glazed overpanel up to the soffit
  const cuts = [-half, ...units.slice(1).map((u) => u.a), half];
  for (const t of cuts) f.box('frame', t - 0.034, t + 0.034, 0, hs, -0.1, 0.07);
  f.box('frame', -half, half, HEAD, HEAD + 0.13, -0.085, 0.055);
  f.box('frame', -half, half, hs - 0.09, hs, -0.085, 0.055);
  for (let i = 0; i + 1 < cuts.length; i++) {
    if (cuts[i + 1] - cuts[i] < 0.12) continue;
    f.box('lobbyGlass', cuts[i] + 0.02, cuts[i + 1] - 0.02, HEAD + 0.12, hs - 0.075, -0.035, 0, 1, 0, 'pane');
  }
  // recessed mat well in front of the doors
  f.box('steel', -half + 0.25, half - 0.25, -0.01, 0.004, 0.18, recess - 0.2);
  f.box('mat', -half + 0.29, half - 0.29, -0.01, 0.008, 0.22, recess - 0.24);
}

/** Canopy slab on posts that stand on the landing, tied back to the lobby structure and to the fascia. */
export function buildCanopy(ctx: Ctx, f: Frame, m: Massing, s: FacadeSpec, hs: number, rg: number) {
  ctx.floor = 0; ctx.lit = 0;
  const E = m.entrance, hw = E.cw / 2, cd = E.cd;
  const heavy = s.style === 'brutalist', deco = s.style === 'artdeco', stone = s.style === 'postmodern';
  const T = heavy ? 0.55 : deco ? 0.46 : 0.3;
  const yc = clamp(hs * 0.52, 3.05, 4.1);
  const n0 = 0.24;
  const yt = yc + T;
  const metal = deco ? 'deco' : heavy ? 'concrete' : 'canopy';
  // neck between the columns, back to the glass line
  const clearW = s.masonry ? E.bayW - (2 * m.r0 + 0.5) - 0.12 : E.bayW - 2 * m.r0 - 0.5;
  const nw = Math.min(hw, Math.max(1.2, clearW / 2));
  if (heavy) {
    f.box('concrete', -hw, hw, yc, yt, n0, cd, 4, 0.5);
    f.box('concrete', -nw, nw, yc + 0.05, yt - 0.03, -rg + 0.06, n0);
    f.box('coping', -hw - 0.02, hw + 0.02, yt, yt + 0.035, n0 - 0.0, cd + 0.02);
  } else {
    const b = 0.1;
    f.box(metal, -hw, hw, yc, yt, cd - b, cd, 0, 0.6);
    f.box(metal, -hw, hw, yc, yt, n0, n0 + b);
    f.box(metal, -hw, -hw + b, yc, yt, n0 + b, cd - b, 0, 0.6);
    f.box(metal, hw - b, hw, yc, yt, n0 + b, cd - b, 0, 0.6);
    f.box('soffit', -hw + b, hw - b, yc + 0.045, yc + 0.075, n0 + b, cd - b);
    f.box('coping', -hw + b, hw - b, yt - 0.06, yt - 0.02, n0 + b, cd - b);
    // cross beams carry the soffit
    f.box('soffit', -nw, nw, yc + 0.05, yc + 0.09, -rg + 0.06, n0);
    f.box(metal, -nw, nw, yc + 0.09, yt - 0.03, -rg + 0.06, n0);
    if (deco || stone) {
      f.box(metal, -hw - 0.05, hw + 0.05, yt - 0.1, yt + 0.05, n0, cd + 0.05, 0, 0.6);
      f.box(metal, -hw - 0.03, hw + 0.03, yc + 0.05, yc + 0.11, n0 + 0.02, cd + 0.03, 0, 0.6);
      const k = Math.round((2 * hw) / 0.34);
      if (deco) for (let i = 0; i <= k; i++) { const t = -hw + 0.06 + ((2 * hw - 0.12) * i) / k; f.box(metal, t - 0.045, t + 0.045, yc + 0.11, yt - 0.1, cd, cd + 0.035); }
    } else {
      f.box('trim', -hw - 0.006, hw + 0.006, yc + 0.03, yc + 0.055, cd - 0.02, cd + 0.007);
    }
  }
  // posts
  const xs = [-(hw - 0.5), hw - 0.5];
  if (E.cw > 11) xs.push(-(hw - 0.5) * 0.42, (hw - 0.5) * 0.42);
  const np = cd - 0.52;
  for (const t of xs) {
    if (heavy) {
      f.box('concrete', t - 0.16, t + 0.16, 0, yc + 0.02, np - 0.42, np + 0.3, 4, 0.5);
      f.box('skirt', t - 0.19, t + 0.19, -0.01, 0.12, np - 0.45, np + 0.33);
    } else if (stone || deco) {
      f.box('stone', t - 0.24, t + 0.24, 0, yc + 0.02, np - 0.24, np + 0.24, 4, 0.5);
      f.box('skirt', t - 0.29, t + 0.29, -0.01, 0.34, np - 0.29, np + 0.29);
      f.box('stone', t - 0.28, t + 0.28, yc - 0.26, yc - 0.04, np - 0.28, np + 0.28, 2, 0.5);
    } else {
      f.post('steel', t, np, 0.02, yc + 0.06, 0.18);
      f.box('steel', t - 0.2, t + 0.2, -0.005, 0.024, np - 0.2, np + 0.2);
      for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) f.post('trim', t + a * 0.15, np + b * 0.15, 0.02, 0.052, 0.034, 'tube');
      f.box('steel', t - 0.13, t + 0.13, yc + 0.02, yc + 0.05, np - 0.13, np + 0.13);
    }
  }
  // tension rods up to the fascia
  if (!heavy) {
    for (const t of [-hw * 0.62, hw * 0.62]) {
      const a: V3 = [t, yt + 0.09, cd * 0.62], b: V3 = [t, hs + 0.42, s.spOut + 0.05];
      f.rod('steel', a, b, 0.036);
      f.box('steel', t - 0.022, t + 0.022, yt - 0.04, yt + 0.16, cd * 0.62 - 0.07, cd * 0.62 + 0.07);
      f.box('steel', t - 0.022, t + 0.022, hs + 0.34, hs + 0.52, s.spOut - 0.02, s.spOut + 0.1);
      f.box('steel', t - 0.09, t + 0.09, hs + 0.3, hs + 0.56, s.spOut - 0.02, s.spOut + 0.016);
    }
  }
  // downlights
  const cols = Math.max(2, Math.round(E.cw / 2.1)), rows = Math.max(1, Math.round((cd - n0) / 2));
  const yl = heavy ? yc : yc + 0.045;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const t = -hw + ((i + 0.5) * E.cw) / cols, n = n0 + 0.1 + ((j + 0.5) * (cd - n0 - 0.2)) / rows;
    f.post('trim', t, n, yl - 0.014, yl + 0.01, 0.19);
    f.post('downlight', t, n, yl - 0.02, yl + 0.005, 0.14);
  }
}
