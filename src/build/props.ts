import type { Params } from '../state/params';
import type { Massing } from '../core/massing';
import { Frame, type Ctx, type V3 } from './sink';
import type { GroundInfo, Spot } from './ground';

/** Single leaf card with random orientation, biased to face outwards and up. */
function leafAt(ctx: Ctx, x: number, y: number, z: number, size: number, ox: number, oy: number, oz: number, tint: number) {
  const r = ctx.rng;
  let zx = ox + r.range(-0.7, 0.7), zy = oy + r.range(-0.2, 0.9), zz = oz + r.range(-0.7, 0.7);
  let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
  let xx = r.range(-1, 1), xy = r.range(-0.5, 0.5), xz = r.range(-1, 1);
  const d = xx * zx + xy * zy + xz * zz; xx -= d * zx; xy -= d * zy; xz -= d * zz;
  l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  const w = size * 0.62;
  ctx.b('leaf', 'leaf').push(ctx.floor, x, y, z, xx * w, xy * w, xz * w, yx * size, yy * size, yz * size, zx * size, zy * size, zz * size, tint, r.next(), 0, 0);
}

function shrub(ctx: Ctx, x: number, y: number, z: number, rx: number, ry: number, rz: number, tint: number) {
  const r = ctx.rng;
  ctx.b('shrubCore', 'dome').push(ctx.floor, x, y, z, rx * 1.55, 0, 0, 0, ry * 1.6, 0, 0, 0, rz * 1.55, tint, r.next(), 0, 0);
  const n = Math.round(150 * Math.min(1.8, rx * rz * 4 + 0.4));
  for (let i = 0; i < n; i++) {
    const a = r.range(0, Math.PI * 2), v = Math.pow(r.next(), 0.7), e = v * Math.PI * 0.5;
    const ox = Math.cos(a) * Math.cos(e), oz = Math.sin(a) * Math.cos(e), oy = Math.sin(e);
    const k = r.range(0.72, 1.08);
    leafAt(ctx, x + ox * rx * k, Math.max(y + 0.02, y + oy * ry * k), z + oz * rz * k, r.range(0.07, 0.13), ox, oy, oz, tint);
  }
}

function tree(ctx: Ctx, x: number, y: number, z: number, h: number) {
  const r = ctx.rng;
  const lean = r.range(-0.12, 0.12), lz = r.range(-0.12, 0.12);
  const top: V3 = [x + lean * h * 0.5, y + h * 0.52, z + lz * h * 0.5];
  const mid: V3 = [x + lean * h * 0.2, y + h * 0.26, z + lz * h * 0.18];
  ctx.strut('bark', [x, y - 0.05, z], mid, 0.15);
  ctx.strut('bark', mid, top, 0.115);
  const cx = top[0], cy = y + h * 0.7, cz = top[2], R = h * 0.27;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + r.range(-0.3, 0.3), e = r.range(0.25, 1.15);
    const L = R * r.range(0.75, 1.15);
    const s: V3 = i < 4 ? [mid[0] + (top[0] - mid[0]) * 0.7, mid[1] + (top[1] - mid[1]) * 0.7, mid[2] + (top[2] - mid[2]) * 0.7] : top;
    const t: V3 = [s[0] + Math.cos(a) * Math.cos(e) * L, s[1] + Math.sin(e) * L * 1.15, s[2] + Math.sin(a) * Math.cos(e) * L];
    ctx.strut('bark', s, t, 0.05);
    ctx.strut('bark', t, [t[0] + r.range(-0.5, 0.5), t[1] + r.range(0.2, 0.7), t[2] + r.range(-0.5, 0.5)], 0.024);
  }
  // clustered foliage: leaves gather in clumps so the crown keeps light and dark pockets
  const tint = r.next();
  for (let c = 0; c < 26; c++) {
    const a = r.range(0, Math.PI * 2), u = r.range(-0.75, 1), q = Math.sqrt(1 - u * u) * r.range(0.45, 1);
    const px = cx + Math.cos(a) * q * R, py = cy + u * R * 1.05, pz = cz + Math.sin(a) * q * R;
    const s = R * r.range(0.3, 0.46);
    for (let i = 0; i < 46; i++) {
      const b = r.range(0, Math.PI * 2), v = r.range(-1, 1), w = Math.sqrt(1 - v * v), k = s * Math.pow(r.next(), 0.4);
      const ox = Math.cos(b) * w, oz = Math.sin(b) * w;
      leafAt(ctx, px + ox * k, py + v * k * 0.8, pz + oz * k, r.range(0.09, 0.16), ox * 0.6 + (px - cx) / R * 0.6, v * 0.6 + 0.3, oz * 0.6 + (pz - cz) / R * 0.6, tint);
    }
  }
}

function planter(f: Frame, L: number, W: number, withTree: boolean, spots: Spot[]) {
  const ctx = f.ctx, H = 0.56, t = 0.1, l = L / 2, w = W / 2;
  f.box('trim', -l + 0.05, l - 0.05, -0.02, 0.05, -w + 0.05, w - 0.05);
  f.box('planter', -l, l, 0.05, H, w - t, w, 4);
  f.box('planter', -l, l, 0.05, H, -w, -w + t, 4);
  f.box('planter', -l, -l + t, 0.05, H, -w + t, w - t, 4);
  f.box('planter', l - t, l, 0.05, H, -w + t, w - t, 4);
  f.box('soil', -l + t, l - t, 0.1, H - 0.07, -w + t, w - t);
  const r = ctx.rng, n = Math.max(2, Math.round((L - 0.4) / 0.62));
  for (let i = 0; i < n; i++) {
    for (const s of W > 1 ? [-1, 1] : [0]) {
      const [x, y, z] = f.p(-l + 0.42 + ((L - 0.84) * i) / (n - 1) + r.range(-0.06, 0.06), H - 0.1, s * w * 0.42 + r.range(-0.05, 0.05));
      if (withTree && Math.abs(i - (n - 1) / 2) < 0.6) continue;
      shrub(ctx, x, y, z, r.range(0.28, 0.4), r.range(0.24, 0.44), r.range(0.26, 0.36), r.next());
    }
  }
  if (withTree) { const [x, y, z] = f.p(0, H - 0.08, 0); tree(ctx, x, y, z, r.range(4.4, 5.6)); }
  spots.push({ f: f.sub(r.range(-L * 0.2, L * 0.2), H * 0.52, w + 0.001), w: Math.min(L, 1.7), h: 0.42, k: 2 });
}

function bench(f: Frame) {
  const L = 2.1;
  for (const t of [-0.78, 0.78]) {
    f.box('plinth', t - 0.13, t + 0.13, 0, 0.36, -0.22, 0.22);
    f.box('steel', t - 0.06, t + 0.06, 0.36, 0.385, -0.24, 0.24);
  }
  for (let i = 0; i < 6; i++) f.box('wood', -L / 2, L / 2, 0.385, 0.43, -0.25 + i * 0.085, -0.25 + i * 0.085 + 0.07);
}

function lamp(f: Frame): V3 {
  const H = 5.6;
  f.post('plinth', 0, 0, -0.05, 0.12, 0.44);
  f.post('trim', 0, 0, 0.12, 0.145, 0.32);
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) f.post('steel', a * 0.1, b * 0.1, 0.14, 0.175, 0.03, 'tube');
  f.post('pole', 0, 0, 0.14, 1.15, 0.15);
  f.post('pole', 0, 0, 1.15, H, 0.105);
  f.post('pole', 0, 0, 1.13, 1.19, 0.165);
  f.rod('pole', [0, H - 0.12, -0.06], [0, H, 1.05], 0.06);
  f.rod('pole', [0, H - 0.75, 0.02], [0, H - 0.07, 0.5], 0.028);
  f.box('pole', -0.14, 0.14, H - 0.015, H + 0.055, 0.7, 1.42);
  f.box('lampGlow', -0.11, 0.11, H - 0.026, H - 0.014, 0.76, 1.36);
  return f.p(0, H - 0.05, 1.05);
}

function bollard(f: Frame) {
  f.post('trim', 0, 0, -0.01, 0.018, 0.24);
  f.post('steel', 0, 0, 0.01, 0.94, 0.14);
  f.post('trim', 0, 0, 0.78, 0.82, 0.146);
  f.post('steel', 0, 0, 0.9, 0.98, 0.14, 'dome');
}

export function buildProps(ctx: Ctx, m: Massing, p: Params, g: GroundInfo): { lamps: V3[] } {
  ctx.floor = -1; ctx.lit = -1;
  const { half: H, swZ0, swZ1 } = m.site, E = m.entrance;
  const lamps: V3[] = [];
  const placed: [number, number, number][] = [];
  const free = (x: number, z: number, r: number) =>
    Math.abs(x) + r < H - 0.7 && z + r < swZ0 - 0.6 && z - r > -H + 0.7 && !g.blocked(x, z, r)
    && placed.every(([a, b, c]) => Math.hypot(a - x, b - z) > r + c + 0.35);
  const front = E.nz > 0.7;
  const crossing = front ? Math.max(-H + 6, Math.min(H - 6, E.x)) : H * 0.55;

  if (p.bollards) {
    const n = Math.round((2 * H - 4) / 2.05);
    for (let i = 0; i <= n; i++) {
      const x = -H + 2 + (i * (2 * H - 4)) / n;
      if (Math.abs(x - crossing) < 3.3) continue;
      bollard(new Frame(ctx, x, 0, swZ1 - 0.62));
    }
    for (const t of [-2.4, -0.8, 0.8, 2.4]) bollard(new Frame(ctx, crossing + t, 0, swZ0 + 0.45));
  }

  const EF = new Frame(ctx, E.x, 0, E.z, E.tx, E.tz);
  if (p.planters) {
    // symmetrical pairs flanking the approach, then a loose row along the sides
    let k = 0;
    for (const off of [6.3, 11.6, 17.2]) {
      for (let n = E.ld + 4.4; n < H; n += 6.4) {
        for (const s of [-1, 1]) {
          const t = s * (E.lw / 2 + off - 1.4);
          const [x, , z] = EF.p(t, 0, n);
          if (!free(x, z, 1.9)) continue;
          placed.push([x, z, 1.9]);
          planter(EF.sub(t, 0, n), 3.4, 1.35, k % 2 === 0, g.spots);
          k++;
        }
      }
    }
    for (const s of [-1, 1]) {
      for (let z = -H + 8; z < swZ0 - 9; z += 9.5) {
        const x = s * (H - 3.6);
        if (!free(x, z, 1.9)) continue;
        placed.push([x, z, 1.9]);
        planter(new Frame(ctx, x, 0, z, 0, -1), 3.4, 1.35, true, g.spots);
      }
    }
  }
  if (p.benches) {
    for (const [ox, oz, r] of [...placed.map((q) => [q[0], q[1], q[2]] as const)]) {
      if (placed.length > 64) break;
      const s = Math.abs(ox) > H - 6 ? -Math.sign(ox) : 0;
      const x = ox + (s ? s * 1.75 : 0), z = oz + (s ? 0 : 1.75);
      void r;
      if (Math.abs(x) + 1 > H || z + 1 > swZ0 - 0.4 || g.blocked(x, z, 0.9)) continue;
      if (!placed.every(([a, b, c]) => (a === ox && b === oz) || Math.hypot(a - x, b - z) > c + 0.9)) continue;
      bench(new Frame(ctx, x, 0, z, s ? 0 : 1, s ? 1 : 0));
      placed.push([x, z, 0.7]);
    }
  }
  if (p.lamps) {
    const post = (x: number, z: number, tx: number, tz: number, force = false) => {
      if (!force && !free(x, z, 0.35)) return;
      placed.push([x, z, 0.4]);
      lamps.push(lamp(new Frame(ctx, x, 0, z, tx, tz)));
    };
    const n = Math.max(3, Math.round((2 * H - 14) / 17));
    for (let i = 0; i <= n; i++) {
      const x = -H + 7 + (i * (2 * H - 14)) / n;
      if (Math.abs(x - crossing) < 3) continue;
      post(x, swZ0 + 0.55, 1, 0, true);
    }
    for (const s of [-1, 1]) for (let z = -H + 14; z < swZ0 - 14; z += 19) post(s * (H - 1.3), z, 0, s, false);
  }
  return { lamps };
}

/** Spray tags as thin decals on low solid surfaces; the shader reveals them with the intensity slider. */
export function buildGraffiti(ctx: Ctx, spots: Spot[]) {
  ctx.floor = 0; ctx.lit = 0;
  const r = ctx.rng;
  const order = spots.map((s) => ({ s, k: r.next() + (s.k === 3 ? 0.35 : s.k === 2 ? 0 : 0.12) })).sort((a, b) => a.k - b.k);
  const n = Math.min(order.length, 46);
  for (let i = 0; i < n; i++) {
    const { f, w, h } = order[i].s;
    const tall = h > 0.9;
    const W = Math.min(w * 0.94, tall ? r.range(1.1, 2.4) : r.range(0.9, 1.6)), Hh = Math.min(h, W * r.range(0.42, 0.62));
    const ox = r.range(-0.5, 0.5) * Math.max(0, w - W), oy = tall ? r.range(-0.35, 0.25) : 0;
    const [x, y, z] = f.p(ox, oy, 0.009);
    const a = r.range(-0.07, 0.07), c = Math.cos(a), s = Math.sin(a);
    ctx.b('graffiti', 'pane').push(
      0, x, y, z, f.tx * W * c, W * s, f.tz * W * c, -f.tx * Hh * s, Hh * c, -f.tz * Hh * s, f.nx * 0.004, 0, f.nz * 0.004,
      Math.floor(r.next() * 8), (i + 0.5) / n, 0, 0,
    );
  }
}
