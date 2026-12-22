import type { Pt } from '../core/poly';
import { ellipsePts, fillet, rectPts, roundRect, type Kit } from './kit';

/** Asset contract: origin on the floor in the middle of the plan, back at -z, used from +z. */
export interface AssetDef {
  w: number; d: number; h: number;
  build: (k: Kit, v: number) => void;
  /** number of modelled variants */
  n?: number;
  /** walk-through objects such as rugs and wall fittings */
  ghost?: boolean;
  cast?: boolean;
}
export type Lib = Record<string, AssetDef>;

const pull = (k: Kit, x: number, y: number, z: number, L: number, mat = 'metalB') => { k.box(mat, x, y - 0.005, z + 0.022, L, 0.011, 0.009, 0.003); for (const s of [-1, 1]) k.box(mat, x + s * (L / 2 - 0.012), y - 0.004, z + 0.009, 0.009, 0.009, 0.02, 0.002); };
/** Drawer or door fronts with real reveals on the +z face. */
const fronts = (k: Kit, mat: string, x: number, y: number, z: number, w: number, h: number, cols: number, rows: number, hw = 0.13, hm = 'metalB') => {
  const cw = w / cols, rh = h / rows;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const cx = x - w / 2 + cw * (i + 0.5), cy = y + rh * j;
    k.box(mat, cx, cy + 0.002, z, cw - 0.005, rh - 0.005, 0.019, 0.002, 1, 0, w > h || rows > 1 ? 0 : 1);
    if (hw) { if (rows > 1 || cols === 1) pull(k, cx, cy + rh - 0.045, z + 0.0095, hw, hm); else k.box(hm, cx + (i % 2 ? -1 : 1) * (cw / 2 - 0.045), cy + rh * 0.5 - 0.07, z + 0.02, 0.011, 0.15, 0.013, 0.003); }
  }
};

/** Five-star swivel base with twin castors, gas lift and tilt mechanism. Returns nothing, tops out at `top`. */
const swivel = (k: Kit, top: number, mat = 'metalB', legs = 5, R = 0.31, wheels = true) => {
  for (let i = 0; i < legs; i++) k.sub(0, 0, 0, (i / legs) * Math.PI * 2 + 0.3, () => {
    k.sub(0, 0, 0, 0, () => k.tube(mat, [[0, 0.115, 0], [0, 0.112, R * 0.4], [0, 0.092, R * 0.8], [0, 0.078, R]], 0.019, 7));
    if (wheels) { for (const s of [-1, 1]) k.sub(s * 0.016, 0.03, R, 0, () => k.cyl('plasB', 0, -0.011, 0, 0.03, 0.022, 14, 0.005), 0, Math.PI / 2); k.box('plasB', 0, 0.034, R, 0.02, 0.034, 0.046, 0.008, 1); } else k.cyl('plasB', 0, 0, R, 0.026, 0.066, 12, 0.006);
  });
  k.cyl(mat, 0, 0.075, 0, 0.038, 0.07, 16, 0.008); k.cyl('chrome', 0, 0.13, 0, 0.014, top - 0.19, 14); k.cyl('plasB', 0, 0.14, 0, 0.026, (top - 0.14) * 0.55, 16);
  k.box('plasB', 0, top - 0.075, -0.01, 0.17, 0.055, 0.24, 0.014, 2); k.rod('metalB', [0.08, top - 0.05, 0.03], [0.23, top - 0.052, 0.05], 0.006); k.ball('plasB', 0.235, top - 0.052, 0.05, 0.012, 8);
};
const arms = (k: Kit, x: number, y0: number, y1: number, pad = 'plasB') => { for (const s of [-1, 1]) { k.tube('metalB', fillet([[s * 0.1, y0 - 0.02, 0], [s * x, y0 - 0.02, 0], [s * x, y1, 0.0]], 0.06, 4), 0.013, 7); k.box(pad, s * x, y1 - 0.004, 0.02, 0.085, 0.03, 0.25, 0.013, 2); } };

const deskLegs = (k: Kit, w: number, d: number, h: number, mat = 'metalW') => {
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.12);
    k.box(mat, x, 0, 0, 0.055, 0.022, d - 0.06, 0.006); k.box(mat, x, 0.022, -0.02, 0.045, h - 0.05, 0.075, 0.006); k.box(mat, x, h - 0.05, 0, 0.05, 0.03, d - 0.14, 0.005);
    for (const q of [-1, 1]) k.cyl('plasB', x, -0.001, q * (d / 2 - 0.07), 0.02, 0.012, 10);
  }
  k.box(mat, 0, h - 0.075, -0.1, w - 0.24, 0.045, 0.03, 0.004);
  k.box('metalB', 0, h - 0.16, -d / 2 + 0.17, w * 0.62, 0.085, 0.13, 0.006); for (const q of [-0.3, 0.3]) k.box('metalB', q * w * 0.7, h - 0.08, -d / 2 + 0.17, 0.02, 0.06, 0.08, 0.002);
};

/** 27 inch display with a slim bezel on a formed stand. */
const monitor = (k: Kit, x: number, z: number, ry: number, y = 0, w = 0.615, h = 0.355, arm = false) => k.sub(x, y, z, ry, () => {
  const b = arm ? 0.2 : 0.13;
  k.box('plasB', 0, b, 0, w, h, 0.014, 0.004); k.box('plasB', 0, b + h * 0.2, -0.018, w * 0.52, h * 0.55, 0.03, 0.012, 2);
  k.card('screen', 0, b + 0.012, 0.0078, w - 0.016, h - 0.022);
  if (!arm) { k.box('alu', 0, 0.006, -0.05, 0.035, b + h * 0.42, 0.014, 0.004, 1); k.box('alu', 0, b + h * 0.38, -0.034, 0.05, 0.05, 0.03, 0.005); k.box('alu', 0, 0, -0.035, 0.24, 0.007, 0.17, 0.003); }
});
const keyboard = (k: Kit, x: number, z: number, ry = 0, y = 0) => k.sub(x, y, z, ry, () => {
  k.box('alu', 0, 0, 0, 0.43, 0.012, 0.125, 0.005);
  for (let r = 0; r < 5; r++) { const n = r === 4 ? 8 : 14, w = r === 4 ? [1, 1, 1.2, 5.6, 1.2, 1, 1, 1] : new Array(n).fill(1), t = w.reduce((a, b) => a + b, 0), u = 0.4 / t; let q = -0.2; for (const e of w) { k.box('plasW', q + (e * u) / 2, 0.0115, -0.046 + r * 0.0232, e * u - 0.004, 0.005, 0.0195, 0.002); q += e * u; } }
});
const mouse = (k: Kit, x: number, z: number, y = 0, mat = 'plasB') => k.box(mat, x, y, z, 0.062, 0.033, 0.108, 0.0162, 3);
const mug = (k: Kit, x: number, z: number, y = 0, mat = 'ceramic') => { k.lathe(mat, [[0, 0.002], [0.034, 0], [0.04, 0.006], [0.041, 0.09], [0.0385, 0.092], [0.036, 0.088], [0.036, 0.012], [0, 0.01]], x, y, z, 18); k.tube(mat, fillet([[x + 0.038, y + 0.076, z], [x + 0.07, y + 0.072, z], [x + 0.068, y + 0.026, z], [x + 0.038, y + 0.02, z]], 0.02, 4), 0.005, 6); };
const phone = (k: Kit, x: number, z: number, ry: number, y = 0) => k.sub(x, y, z, ry, () => { k.box('plasB', 0, 0, 0, 0.19, 0.03, 0.2, 0.009, 2); k.box('plasB', -0.066, 0.028, 0, 0.048, 0.034, 0.2, 0.014, 2); k.box('plasW', 0.03, 0.028, -0.055, 0.1, 0.006, 0.05, 0.003); for (let i = 0; i < 12; i++) k.box('plasW', 0.0 + (i % 3) * 0.03, 0.028, -0.01 + Math.floor(i / 3) * 0.022, 0.02, 0.006, 0.014, 0.002); k.tube('plasB', [[-0.07, 0.03, 0.09], [-0.1, 0.012, 0.1], [-0.12, 0.004, 0.06], [-0.11, 0.004, -0.06]], 0.004, 5); });
const papers = (k: Kit, x: number, z: number, ry: number, n = 3, y = 0) => { for (let i = 0; i < n; i++) k.sub(x, y + i * 0.0026, z, ry + (i % 2 ? 0.07 : -0.05) * i, () => k.box('paper', 0, 0, 0, 0.21, 0.0024, 0.297, 0.0005)); };
const penCup = (k: Kit, x: number, z: number, y = 0) => { k.lathe('metalB', [[0, 0], [0.038, 0], [0.038, 0.1], [0.035, 0.1], [0.035, 0.008], [0, 0.008]], x, y, z, 16); for (let i = 0; i < 5; i++) { const a = i * 1.3; k.rod(['tint', 'plasB', 'plasW', 'woodA', 'plasB'][i], [x + Math.cos(a) * 0.014, y + 0.01, z + Math.sin(a) * 0.014], [x + Math.cos(a) * 0.034, y + 0.16 + (i % 3) * 0.012, z + Math.sin(a) * 0.034], 0.004, 6); } };
const lamp = (k: Kit, x: number, z: number, ry: number, y = 0, mat = 'metalB') => k.sub(x, y, z, ry, () => { k.cyl(mat, 0, 0, 0, 0.085, 0.018, 24, 0.005); k.tube(mat, [[0, 0.015, 0], [-0.02, 0.2, 0], [-0.04, 0.38, 0]], 0.0075, 8); k.ball(mat, -0.04, 0.385, 0, 0.015, 10); k.rod(mat, [-0.04, 0.385, 0], [0.2, 0.52, 0], 0.0065); k.ball(mat, 0.2, 0.52, 0, 0.013, 10); k.sub(0.225, 0.5, 0, 0, () => { k.lathe(mat, [[0.02, 0.05], [0.026, 0.03], [0.07, -0.05], [0.067, -0.05], [0.022, 0.03]], 0, 0, 0, 20); k.cyl('glow', 0, -0.03, 0, 0.045, 0.012, 14); }, 0, 0.45); });
const pcTower = (k: Kit, x: number, z: number, y = 0) => { k.box('plasB', x, y + 0.012, z, 0.19, 0.42, 0.42, 0.008, 2); k.box('metalB', x, y + 0.03, z + 0.211, 0.165, 0.38, 0.006, 0.002); for (let i = 0; i < 9; i++) k.box('plasB', x, y + 0.05 + i * 0.026, z + 0.216, 0.14, 0.01, 0.005, 0.002); k.box('glowB', x + 0.05, y + 0.38, z + 0.216, 0.012, 0.012, 0.004, 0.002); for (const s of [-1, 1]) for (const q of [-1, 1]) k.cyl('rubber', x + s * 0.07, y, z + q * 0.16, 0.012, 0.014, 8); };
const books = (k: Kit, x: number, y: number, z: number, L: number, H: number, D: number, seed: number) => {
  let t = 0, i = seed * 7;
  const r = () => { i = (i * 16807 + 11) % 2147483647; return (i % 1000) / 1000; };
  r(); r();
  while (t < L - 0.02) {
    const w = 0.016 + r() * 0.03, h = H * (0.66 + r() * 0.32), lean = r() > 0.9 ? 0.14 : 0;
    if (t + w > L) break;
    k.sub(x - L / 2 + t + w / 2, y, z, 0, () => { k.box(['tint', 'bookA', 'bookB', 'bookC', 'paper', 'bookD'][Math.floor(r() * 6)], 0, 0, 0, w, h, D * (0.72 + r() * 0.2), 0.002); }, 0, lean);
    t += w + 0.001 + lean * h * 0.8 + (r() > 0.93 ? 0.09 : 0);
  }
};

/** Upholstered seat group: arms, seat and back cushions with piping, timber or metal feet. */
const sofa = (k: Kit, w: number, seats: number, o: { mat?: string; arm?: number; back?: number; legs?: string; depth?: number; tuft?: boolean } = {}) => {
  const m = o.mat ?? 'fabric', aw = o.arm ?? 0.17, D = o.depth ?? 0.9, bh = o.back ?? 0.76, iw = w - aw * 2, sw = iw / seats;
  k.box(m, 0, 0.13, 0, w - 0.02, 0.17, D - 0.04, 0.03, 2);
  for (const s of [-1, 1]) { k.box(m, s * (w / 2 - aw / 2), 0.15, 0.01, aw, 0.46, D - 0.02, 0.05, 3, 0.008); for (const q of [-1, 1]) k.cyl(o.legs ?? 'metalB', s * (w / 2 - 0.1), 0, q * (D / 2 - 0.1), 0.014, 0.14, 10, 0.003, 0.02); }
  k.box(m, 0, 0.2, -D / 2 + 0.1, w - aw * 1.2, bh - 0.22, 0.17, 0.05, 3, 0.006);
  for (let i = 0; i < seats; i++) {
    const x = -iw / 2 + sw * (i + 0.5);
    k.box(m, x, 0.29, 0.055, sw - 0.008, 0.15, D - 0.26, 0.045, 3, 0.022);
    k.tube(m, roundRect(sw - 0.03, D - 0.29, 0.04, 3).map(([a, b]) => [x + a, 0.424, 0.055 + b]), 0.0045, 5, true);
    k.sub(x, 0.4, -D / 2 + 0.255, 0, () => { k.box(m, 0, 0, 0, sw - 0.012, bh - 0.36, 0.17, 0.055, 3, 0.03); if (o.tuft) for (let a = -1; a <= 1; a++) for (const b of [0.12, 0.26]) k.ball(m, a * sw * 0.27, b, 0.105, 0.012, 8); }, -0.16);
  }
};
const pillow = (k: Kit, x: number, y: number, z: number, ry: number, mat = 'fabricB', s = 0.42) => k.sub(x, y, z, ry, () => k.box(mat, 0, 0, 0, s, s, 0.07, 0.034, 2, 0.045), -0.28);

export const OFFICE: Lib = {
  deskExec: { w: 2.1, d: 1, h: 0.76, build: (k) => {
    k.box('woodB', 0, 0.71, 0, 2.1, 0.05, 1, 0.008, 2); k.box('leatherB', 0, 0.7585, 0.2, 0.92, 0.0045, 0.5, 0.002);
    k.box('woodB', 0, 0.16, -0.38, 1.9, 0.55, 0.024, 0.003); k.box('brass', 0, 0.69, 0, 2.02, 0.012, 0.92, 0.002);
    for (const s of [-1, 1]) { k.box('woodB', s * 0.79, 0.07, 0.03, 0.46, 0.62, 0.84, 0.004, 1, 0, 1); fronts(k, 'woodB', s * 0.79, 0.09, 0.46, 0.44, 0.58, 1, 3, 0.16, 'brass'); k.box('metalB', s * 0.79, 0, 0.03, 0.4, 0.07, 0.76, 0.004); }
  } },
  deskGlass: { w: 1.9, d: 0.9, h: 0.75, build: (k) => { k.box('glassTop', 0, 0.735, 0, 1.9, 0.014, 0.9, 0.004, 2); for (const s of [-1, 1]) { k.tube('chrome', fillet([[s * 0.8, 0.73, -0.34], [s * 0.86, 0.012, -0.38], [s * 0.86, 0.012, 0.38], [s * 0.8, 0.73, 0.34]], 0.04, 4), 0.017, 10); } k.box('chrome', 0, 0.69, 0, 1.6, 0.03, 0.04, 0.006); k.box('woodB', 0.56, 0.4, -0.02, 0.5, 0.28, 0.6, 0.006); fronts(k, 'woodB', 0.56, 0.41, 0.29, 0.49, 0.26, 1, 2, 0.12, 'chrome'); } },
  workstation: { w: 1.6, d: 0.8, h: 0.74, n: 2, build: (k, v) => { k.box(v ? 'woodA' : 'lamW', 0, 0.715, 0, 1.6, 0.025, 0.8, 0.004, 2); k.box('plasB', 0, 0.7, 0, 1.585, 0.016, 0.785, 0.002); k.cyl('plasB', 0.52, 0.7395, -0.32, 0.034, 0.003, 18); deskLegs(k, 1.6, 0.8, 0.715, v ? 'metalB' : 'metalW'); } },
  divider: { w: 1.56, d: 0.03, h: 0.42, ghost: true, build: (k) => { k.box('felt', 0, 0, 0, 1.56, 0.4, 0.026, 0.008, 2); k.box('alu', 0, -0.01, 0, 1.56, 0.014, 0.03, 0.002); for (const s of [-1, 1]) k.box('alu', s * 0.6, -0.05, 0, 0.04, 0.05, 0.05, 0.004); } },
  pedestal: { w: 0.42, d: 0.56, h: 0.58, build: (k) => { k.box('lamW', 0, 0.05, 0, 0.42, 0.51, 0.54, 0.006, 2); fronts(k, 'lamW', 0, 0.06, 0.278, 0.4, 0.49, 1, 3, 0.12); k.box('fabric', 0, 0.56, 0, 0.42, 0.035, 0.54, 0.014, 2, 0.006); for (const s of [-1, 1]) for (const q of [-1, 1]) k.sub(s * 0.17, 0.025, q * 0.22, 0, () => k.cyl('plasB', 0, -0.012, 0, 0.025, 0.024, 12), 0, Math.PI / 2); } },
  deskKit: { w: 1.4, d: 0.6, h: 0.5, n: 6, ghost: true, build: (k, v) => {
    if (v === 0) { monitor(k, 0, -0.17, 0); keyboard(k, -0.02, 0.12); mouse(k, 0.28, 0.13); mug(k, -0.45, 0.02); papers(k, 0.5, 0.08, 0.2, 4); phone(k, -0.52, -0.16, 0.3); } else if (v === 1) { monitor(k, -0.31, -0.15, 0.2); monitor(k, 0.31, -0.15, -0.2); keyboard(k, 0, 0.13); mouse(k, 0.28, 0.14); penCup(k, 0.6, 0.04); papers(k, -0.52, 0.14, -0.12, 2); } else if (v === 2) {
      k.box('alu', 0, 0, 0.06, 0.32, 0.014, 0.22, 0.005, 2); for (let r = 0; r < 4; r++) for (let q = 0; q < 11; q++) k.box('plasB', -0.13 + q * 0.026, 0.0135, 0.0 + r * 0.022, 0.021, 0.003, 0.017, 0.001);
      k.sub(0, 0.014, -0.05, 0, () => { k.box('alu', 0, 0, -0.003, 0.32, 0.215, 0.007, 0.003); k.card('screen', 0, 0.008, 0.0016, 0.302, 0.196); }, -0.3); lamp(k, -0.52, -0.14, 0.4); mug(k, 0.36, 0.0); k.box('bookA', 0.55, 0, -0.05, 0.16, 0.024, 0.22, 0.003); k.box('tint', 0.56, 0.024, -0.05, 0.15, 0.018, 0.21, 0.003);
    } else if (v === 3) { monitor(k, 0.08, -0.17, -0.06, 0, 0.8, 0.345); keyboard(k, 0.02, 0.13); mouse(k, 0.33, 0.14); phone(k, -0.54, 0.02, 0.2); lamp(k, 0.58, -0.18, 2.6); k.box('paper', -0.36, 0, 0.13, 0.15, 0.018, 0.21, 0.002); } else if (v === 4) { monitor(k, 0, -0.17, 0, 0, 0.56, 0.33); keyboard(k, 0, 0.12); mouse(k, 0.27, 0.13); for (const [x, q] of [[0.5, 0], [0.5, 1], [0.5, 2]]) k.box(q % 2 ? 'metalB' : 'alu', x, q * 0.07, -0.08, 0.26, 0.012, 0.33, 0.003); papers(k, 0.5, -0.08, 0, 3, 0.012); papers(k, 0.5, -0.08, 0.04, 2, 0.082); mug(k, -0.48, 0.1); } else { papers(k, 0.0, 0.1, 0.05, 5); k.box('leatherB', -0.28, 0, 0.08, 0.17, 0.016, 0.24, 0.004); penCup(k, 0.42, -0.16); lamp(k, -0.55, -0.14, 0.3, 0, 'brass'); monitor(k, 0.2, -0.17, -0.2); keyboard(k, 0.2, 0.08, -0.1); }
  } },
  pc: { w: 0.2, d: 0.44, h: 0.44, build: (k) => pcTower(k, 0, 0) },
  chairTask: { w: 0.66, d: 0.64, h: 1.04, n: 2, build: (k, v) => {
    swivel(k, 0.5, v ? 'alu' : 'metalB');
    k.box('fabric', 0, 0.435, 0.02, 0.5, 0.075, 0.48, 0.034, 3, 0.012); k.box('plasB', 0, 0.425, 0.01, 0.44, 0.03, 0.42, 0.012, 1);
    // mesh back stretched over a bowed frame
    const P = (u: number, t: number): [number, number, number] => { const w = 0.235 - 0.045 * t * t + 0.012 * Math.sin(t * 3.1); return [u * w, 0.55 + t * 0.47, -0.245 - 0.035 * Math.sin(t * 2.6 + 0.3) - t * 0.045 + u * u * 0.055]; };
    for (let j = 0; j < 9; j++) { const a = [], b = []; for (let i = 0; i <= 8; i++) { const u = i / 4 - 1; a.push(P(u, j / 9)); b.push(P(u, (j + 1) / 9)); } k.loft('mesh', a, b); k.loft('mesh', a, b, true); }
    const rim: [number, number, number][] = []; for (let i = 0; i <= 8; i++) rim.push(P(-1, i / 8)); for (let i = 1; i < 8; i++) rim.push(P(i / 4 - 1, 1)); for (let i = 8; i >= 0; i--) rim.push(P(1, i / 8)); for (let i = 7; i > 0; i--) rim.push(P(i / 4 - 1, 0));
    k.tube('plasB', rim, 0.0125, 7, true); k.box('plasB', 0, 0.66, -0.262, 0.4, 0.09, 0.022, 0.01, 2);
    k.tube('plasB', fillet([[0, 0.44, -0.12], [0, 0.44, -0.29], [0, 0.78, -0.315]], 0.08, 5), 0.021, 8); arms(k, 0.3, 0.45, 0.67);
    if (v) { k.box('mesh', 0, 1.07, -0.3, 0.27, 0.13, 0.03, 0.014, 2, 0.006); k.rod('plasB', [0, 1, -0.31], [0, 1.1, -0.315], 0.011); }
  } },
  chairExec: { w: 0.7, d: 0.7, h: 1.18, n: 2, build: (k, v) => {
    const m = v ? 'leatherB' : 'leather';
    swivel(k, 0.5, 'chrome', 5, 0.33); k.box(m, 0, 0.42, 0.02, 0.53, 0.12, 0.52, 0.045, 3, 0.02); k.box('plasB', 0, 0.41, 0, 0.46, 0.03, 0.44, 0.01);
    k.sub(0, 0.52, -0.215, 0, () => { for (let i = 0; i < 5; i++) k.box(m, 0, i * 0.124, 0.012 * Math.sin(i * 0.9) - i * 0.003, 0.5 - i * 0.012, 0.122, 0.095, 0.04, 3, 0.012); k.box('plasB', 0, 0.02, -0.052, 0.44, 0.56, 0.02, 0.01, 1); k.box(m, 0, 0.61, 0.0, 0.36, 0.13, 0.1, 0.045, 3, 0.012); }, -0.13);
    for (const s of [-1, 1]) { k.tube('chrome', fillet([[s * 0.2, 0.43, 0.08], [s * 0.31, 0.43, 0.08], [s * 0.31, 0.66, 0.1], [s * 0.31, 0.68, -0.18], [s * 0.24, 0.66, -0.23]], 0.05, 5), 0.0135, 9); k.box(m, s * 0.31, 0.672, -0.02, 0.06, 0.03, 0.24, 0.013, 2); }
  } },
  chairMeet: { w: 0.58, d: 0.58, h: 0.84, n: 2, build: (k, v) => {
    const m = v ? 'leather' : 'fabric';
    if (v) for (const s of [-1, 1]) k.tube('chrome', fillet([[s * 0.24, 0.62, -0.22], [s * 0.24, 0.43, -0.18], [s * 0.24, 0.43, 0.24], [s * 0.24, 0.012, 0.25], [s * 0.24, 0.012, -0.24], [0, 0.012, -0.24]], 0.06, 5), 0.0125, 9); else swivel(k, 0.47, 'alu', 4, 0.27, false);
    k.box(m, 0, 0.42, 0.02, 0.5, 0.065, 0.47, 0.03, 3, 0.01);
    const a: [number, number, number][] = [], b: [number, number, number][] = [], c: [number, number, number][] = [], d: [number, number, number][] = [];
    for (let i = 0; i <= 12; i++) { const t = (i / 12 - 0.5) * 2.1, x = Math.sin(t) * 0.255, z = 0.03 - Math.cos(t) * 0.265; const top = 0.84 - Math.abs(t) * 0.12; a.push([x, 0.49, z]); b.push([x * 1.02, top, z - 0.035]); c.push([x * 1.12, 0.49, z - 0.03]); d.push([x * 1.12, top, z - 0.068]); }
    k.loft(m, a, b, true); k.loft(m, c, d); k.loft(m, b, d); k.tube(m, b.map((p, i) => [(p[0] + d[i][0]) / 2, p[1], (p[2] + d[i][2]) / 2]), 0.0195, 7); k.tube(m, a.map((p, i) => [(p[0] + c[i][0]) / 2, p[1], (p[2] + c[i][2]) / 2]), 0.018, 7);
  } },
  chairGuest: { w: 0.64, d: 0.66, h: 0.8, build: (k) => {
    for (const s of [-1, 1]) { k.tube('woodA', [[s * 0.28, 0, 0.27], [s * 0.27, 0.3, 0.25], [s * 0.27, 0.6, 0.235]], 0.016, 9); k.tube('woodA', [[s * 0.28, 0, -0.3], [s * 0.27, 0.35, -0.24], [s * 0.265, 0.78, -0.29]], 0.016, 9); k.box('woodA', s * 0.275, 0.595, -0.02, 0.05, 0.024, 0.56, 0.01, 2); k.rod('woodA', [s * 0.27, 0.33, 0.25], [s * 0.27, 0.33, -0.24], 0.012); }
    for (const z of [0.25, -0.24]) k.rod('woodA', [-0.27, 0.33, z], [0.27, 0.33, z], 0.012);
    k.box('fabric', 0, 0.345, 0.02, 0.52, 0.1, 0.52, 0.035, 3, 0.016); k.sub(0, 0.46, -0.24, 0, () => k.box('fabric', 0, 0, 0, 0.5, 0.33, 0.075, 0.03, 3, 0.012), -0.12);
  } },
  tableConf: { w: 3.6, d: 1.3, h: 0.74, n: 3, build: (k, v) => {
    const L = [2.4, 3.6, 5.4][v], D = [1.1, 1.3, 1.5][v], out: Pt[] = [];
    for (const s of [1, -1]) for (let i = 0; i <= 10; i++) { const t = (i / 10 - 0.5) * 2 * s; out.push([t * L * 0.5, s * D * 0.5 * (1 - 0.13 * t * t)]); }
    k.slab(v === 2 ? 'marbleB' : 'woodB', out, 0.705, 0.036, 0.01); k.slab('metalB', out.map(([x, z]) => [x * 0.985, z * 0.97] as Pt), 0.692, 0.014, 0.002);
    for (const s of L > 5 ? [-0.34, 0, 0.34] : [-0.3, 0.3]) { k.box('metalB', s * L, 0, 0, 0.09, 0.692, D * 0.5, 0.012, 2); k.box('metalB', s * L, 0, 0, 0.36, 0.016, D * 0.62, 0.006, 1); }
    for (const s of v ? [-0.22, 0.22] : [0]) { k.box('alu', s * L, 0.7405, 0, 0.3, 0.003, 0.12, 0.001); k.box('plasB', s * L, 0.742, 0, 0.26, 0.0025, 0.085, 0.001); }
    for (const s of v ? [-0.12, 0.12] : [0.18]) { k.cyl('plasB', s * L, 0.741, 0.02, 0.055, 0.022, 20, 0.008); }
  } },
  tableRound: { w: 1.1, d: 1.1, h: 0.74, n: 2, build: (k, v) => { k.slab(v ? 'marbleW' : 'woodA', ellipsePts(0.55, 0.55, 44), 0.712, 0.028, 0.008); k.lathe('metalB', [[0, 0], [0.29, 0], [0.29, 0.008], [0.06, 0.028], [0.035, 0.07], [0.032, 0.64], [0.12, 0.712], [0, 0.712]], 0, 0, 0, 30); } },
  reception: { w: 4.2, d: 1.5, h: 1.12, n: 3, build: (k, v) => {
    if (v === 0) {
      const arc = (r: number, a: number): Pt[] => Array.from({ length: 25 }, (_, i) => { const t = (i / 24 - 0.5) * 2 * a; return [Math.sin(t) * r, 2.6 - Math.cos(t) * r - 0.0]; });
      k.wall('marbleW', arc(3.25, 0.68), 0.1, 0.98, 0.06); k.wall('metalB', arc(3.2, 0.68), 0, 0.1, 0.04); k.wall('glowW', arc(3.262, 0.66), 0.1, 0.018, 0.012);
      const o = arc(3.3, 0.69), n = arc(3.0, 0.69); k.slab('marbleB', [...n, ...o.slice().reverse()], 1.08, 0.035, 0.008); const m = arc(2.55, 0.66); k.slab('woodB', [...m, ...arc(3.2, 0.66).slice().reverse()], 0.72, 0.03, 0.006);
      for (let i = 0; i < 46; i++) { const t = (i / 45 - 0.5) * 1.3; k.sub(Math.sin(t) * 3.292, 0.2, 2.6 - Math.cos(t) * 3.292, -t, () => k.box('woodB', 0, 0, 0, 0.034, 0.8, 0.026, 0.006)); }
      for (const s of [-0.34, 0.34]) k.sub(Math.sin(s) * 2.86, 0.75, 2.6 - Math.cos(s) * 2.86, -s, () => { monitor(k, 0, -0.06, 0); keyboard(k, 0, 0.16); mouse(k, 0.27, 0.16); });
    } else if (v === 1) {
      k.box('marbleB', 0, 0.08, -0.45, 4.2, 1.0, 0.24, 0.006, 2); k.box('metalB', 0, 0, -0.42, 4.05, 0.08, 0.2); k.box('marbleB', 0, 1.08, -0.4, 4.2, 0.045, 0.44, 0.006, 2); k.box('glowW', 0, 0.06, -0.572, 4.0, 0.016, 0.01);
      for (let i = 0; i < 3; i++) k.box('brass', 0, 0.32 + i * 0.26, -0.571, 4.2, 0.014, 0.006, 0.001); k.box('woodB', 0, 0.72, 0.05, 4.1, 0.03, 0.8, 0.005); for (const s of [-1, 1]) k.box('marbleB', s * 2.03, 0, 0.05, 0.14, 1.08, 0.84, 0.006, 2, 0, 1);
      for (const s of [-0.95, 0.95]) { k.sub(s, 0.75, 0, 0, () => { monitor(k, 0, -0.12, 0); keyboard(k, 0, 0.14); mouse(k, 0.27, 0.15); }); } k.box('woodB', 0, 0.05, 0.1, 0.44, 0.65, 0.6, 0.004); fronts(k, 'woodB', 0, 0.06, 0.41, 0.42, 0.62, 1, 3, 0.14);
    } else {
      k.box('lamW', 0, 0.1, -0.42, 4.0, 0.98, 0.1, 0.03, 3); k.box('woodA', 0, 1.06, -0.36, 4.1, 0.045, 0.42, 0.01, 2); k.box('metalB', 0, 0, -0.4, 3.9, 0.1, 0.08); for (let i = 0; i < 60; i++) k.box('woodA', -1.95 + i * 0.066, 0.14, -0.482, 0.036, 0.88, 0.024, 0.008, 1); k.box('glowW', 0, 1.045, -0.5, 3.96, 0.012, 0.02);
      k.box('lamW', 0, 0.72, 0.06, 3.9, 0.03, 0.8, 0.005); for (const s of [-1, 1]) k.box('lamW', s * 1.94, 0, 0.04, 0.05, 0.72, 0.8, 0.005); for (const s of [-0.9, 0.9]) k.sub(s, 0.75, 0, 0, () => { monitor(k, 0, -0.12, 0); keyboard(k, 0, 0.14); mouse(k, 0.27, 0.15); });
    }
  } },
  credenza: { w: 1.8, d: 0.46, h: 0.72, n: 3, build: (k, v) => { const m = ['woodA', 'woodB', 'lamW'][v]; k.box(m, 0, 0.12, 0, 1.8, 0.58, 0.44, 0.004, 1); k.box(m, 0, 0.7, 0, 1.82, 0.022, 0.46, 0.004, 2); fronts(k, m, 0, 0.13, 0.228, 1.78, 0.56, 4, 1); for (const s of [-1, 1]) for (const q of [-1, 1]) k.cyl(v === 1 ? 'brass' : 'metalB', s * 0.8, 0, q * 0.17, 0.011, 0.12, 10, 0.002, 0.015); } },
  cabinetTall: { w: 0.9, d: 0.45, h: 2, n: 2, build: (k, v) => { const m = v ? 'lamW' : 'woodA'; k.box(m, 0, 0.06, 0, 0.9, 1.94, 0.42, 0.004, 1, 0, 1); k.box('metalB', 0, 0, -0.01, 0.86, 0.06, 0.38); fronts(k, m, 0, 0.07, 0.22, 0.89, 1.91, 2, 1); } },
  filing: { w: 0.47, d: 0.62, h: 1.32, build: (k) => { k.box('metalG', 0, 0.03, 0, 0.47, 1.29, 0.6, 0.006, 2); fronts(k, 'metalG', 0, 0.05, 0.308, 0.45, 1.26, 1, 4, 0); for (let i = 0; i < 4; i++) { pull(k, 0, 0.27 + i * 0.315, 0.318, 0.14, 'chrome'); k.box('chrome', 0, 0.2 + i * 0.315, 0.319, 0.08, 0.036, 0.003, 0.001); k.box('paper', 0, 0.205 + i * 0.315, 0.3205, 0.068, 0.026, 0.002, 0.0005); } k.box('plasB', 0, 0, 0, 0.44, 0.035, 0.56); } },
  bookshelf: { w: 1.2, d: 0.34, h: 2.05, n: 3, build: (k, v) => {
    const m = ['woodA', 'woodB', 'metalB'][v];
    for (const s of [-1, 0, 1]) k.box(m, s * 0.587, 0.05, 0, 0.026, 2, 0.34, 0.002, 1, 0, 1); k.box(v === 2 ? 'woodA' : m, 0, 0.05, -0.162, 1.17, 2, 0.012);
    for (let i = 0; i <= 5; i++) k.box(v === 2 ? 'woodA' : m, 0, 0.05 + i * 0.395, 0, 1.19, 0.026, 0.335, 0.002); k.box('metalB', 0, 0, -0.01, 1.14, 0.05, 0.3);
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { const y = 0.076 + i * 0.395, q = (i * 2 + (s > 0 ? 1 : 0) + v * 3) % 7, x = s * 0.295; if (q === 3) { k.lathe('ceramic', [[0, 0], [0.05, 0], [0.085, 0.07], [0.07, 0.15], [0.03, 0.2], [0.04, 0.23], [0.034, 0.23], [0, 0.2]], x, y, 0, 20); books(k, x + 0.17, y, 0.02, 0.16, 0.32, 0.26, i + 5); } else if (q === 5) { k.box('bookB', x, y, 0.02, 0.24, 0.03, 0.2); k.box('tint', x + 0.01, y + 0.03, 0.02, 0.22, 0.026, 0.19); k.ball('brass', x, y + 0.11, 0.02, 0.055, 16); } else books(k, x - (q % 2 ? 0.05 : 0), y, 0.02, q % 2 ? 0.42 : 0.52, 0.34, 0.27, i * 3 + s + 11 + v); }
  } },
  coffeeTable: { w: 1.1, d: 0.62, h: 0.38, n: 4, build: (k, v) => {
    if (v === 0) { k.slab('woodA', roundRect(1.1, 0.62, 0.09), 0.345, 0.03, 0.01); for (const s of [-1, 1]) for (const q of [-1, 1]) k.rod('woodA', [s * 0.42, 0.345, q * 0.2], [s * 0.48, 0, q * 0.25], 0.015, 10); } else if (v === 1) { k.slab('marbleW', ellipsePts(0.46, 0.46, 44), 0.33, 0.028, 0.009); k.lathe('brass', [[0, 0], [0.26, 0], [0.265, 0.012], [0.02, 0.05], [0.02, 0.3], [0.2, 0.328], [0, 0.33]], 0, 0, 0, 28); } else if (v === 2) { k.box('glassTop', 0, 0.36, 0, 1.1, 0.012, 0.62, 0.003); k.tube('metalB', rectPts(1.04, 0.56).map(([x, z]) => [x, 0.345, z]), 0.011, 6, true); for (const s of [-1, 1]) for (const q of [-1, 1]) k.rod('metalB', [s * 0.52, 0, q * 0.28], [s * 0.52, 0.35, q * 0.28], 0.011); k.box('woodB', 0, 0.12, 0, 1.03, 0.018, 0.55, 0.003); } else { k.slab('woodB', ellipsePts(0.36, 0.36, 40, -0.2, 0.05), 0.36, 0.026, 0.008); k.slab('metalB', ellipsePts(0.25, 0.25, 36, 0.32, -0.1), 0.27, 0.02, 0.006); k.lathe('metalB', [[0.27, 0], [0.28, 0.01], [0.27, 0.02]], -0.2, 0, 0.05, 32); for (let i = 0; i < 3; i++) { const a = i * 2.1; k.rod('metalB', [-0.2 + Math.cos(a) * 0.27, 0.01, 0.05 + Math.sin(a) * 0.27], [-0.2 + Math.cos(a) * 0.2, 0.36, 0.05 + Math.sin(a) * 0.2], 0.008); } k.cyl('metalB', 0.32, 0, -0.1, 0.19, 0.27, 30, 0.01, 0.15); }
    k.box('bookB', v === 3 ? -0.2 : -0.12, v === 1 ? 0.358 : v === 0 ? 0.375 : v === 2 ? 0.372 : 0.386, 0.05, 0.24, 0.018, 0.3, 0.002); k.box('paper', v === 3 ? -0.19 : -0.11, v === 1 ? 0.376 : v === 0 ? 0.393 : v === 2 ? 0.39 : 0.404, 0.06, 0.21, 0.008, 0.28, 0.001);
    if (v !== 3) k.lathe('ceramic', [[0, 0], [0.05, 0], [0.09, 0.05], [0.1, 0.06], [0.094, 0.062], [0.045, 0.012], [0, 0.01]], 0.24, v === 1 ? 0.358 : v === 0 ? 0.375 : 0.372, 0, 24);
  } },
  sideTable: { w: 0.45, d: 0.45, h: 0.52, n: 2, build: (k, v) => { k.slab(v ? 'marbleB' : 'woodA', ellipsePts(0.22, 0.22, 34), 0.5, 0.02, 0.006); k.cyl(v ? 'brass' : 'metalB', 0, 0.01, 0, 0.012, 0.49, 12); k.cyl(v ? 'brass' : 'metalB', 0, 0, 0, 0.15, 0.012, 28, 0.004); } },
  sofa3: { w: 2.2, d: 0.9, h: 0.78, n: 3, build: (k, v) => { sofa(k, 2.2, 3, v === 1 ? { mat: 'leather', tuft: true, legs: 'chrome' } : v === 2 ? { arm: 0.1, back: 0.7, legs: 'woodA' } : {}); pillow(k, -0.78, 0.45, -0.06, 0.25); if (v !== 1) pillow(k, 0.74, 0.45, -0.06, -0.2, 'tint'); } },
  sofa2: { w: 1.6, d: 0.88, h: 0.78, n: 2, build: (k, v) => { sofa(k, 1.6, 2, v ? { mat: 'leather', legs: 'chrome', depth: 0.88 } : { depth: 0.88, legs: 'woodA' }); pillow(k, 0.5, 0.45, -0.06, -0.2, v ? 'fabric' : 'fabricB'); } },
  armchair: { w: 0.84, d: 0.82, h: 0.78, n: 3, build: (k, v) => {
    if (v === 0) { sofa(k, 0.84, 1, { depth: 0.82, arm: 0.13 }); return; }
    const m = v === 1 ? 'fabric' : 'leather';
    const a: [number, number, number][] = [], b: [number, number, number][] = [], c: [number, number, number][] = [], d: [number, number, number][] = [];
    for (let i = 0; i <= 20; i++) { const t = (i / 20 - 0.5) * 3.7, x = Math.sin(t), z = -Math.cos(t), top = 0.77 - 0.17 * Math.pow(Math.abs(t) / 1.85, 1.6); a.push([x * 0.29, 0.3, z * 0.27]); b.push([x * 0.33, top, z * 0.31]); c.push([x * 0.36, 0.17, z * 0.34]); d.push([x * 0.4, top, z * 0.385]); }
    k.loft(m, a, b, true); k.loft(m, c, d); k.tube(m, b.map((p, i) => [(p[0] + d[i][0]) / 2, p[1], (p[2] + d[i][2]) / 2]), 0.038, 9);
    for (const i of [0, 20]) k.tube(m, [[(a[i][0] + c[i][0]) / 2, 0.2, (a[i][2] + c[i][2]) / 2], [(b[i][0] + d[i][0]) / 2, b[i][1], (b[i][2] + d[i][2]) / 2]], 0.037, 9);
    k.lathe(m, [[0, 0.16], [0.33, 0.16], [0.36, 0.19], [0.36, 0.3], [0, 0.3]], 0, 0, 0, 30); k.lathe(m, [[0, 0.29], [0.27, 0.29], [0.305, 0.32], [0.305, 0.37], [0.27, 0.41], [0.12, 0.428], [0, 0.43]], 0, 0, 0.03, 30);
    if (v === 1) for (const s of [-1, 1]) for (const q of [-1, 1]) k.rod('woodA', [s * 0.2, 0.17, q * 0.2], [s * 0.27, 0, q * 0.27], 0.014, 10); else k.lathe('chrome', [[0, 0], [0.27, 0], [0.27, 0.008], [0.03, 0.024], [0.025, 0.17], [0, 0.17]], 0, 0, 0, 28);
  } },
  ottoman: { w: 0.55, d: 0.55, h: 0.42, n: 2, build: (k, v) => { k.lathe(v ? 'leather' : 'tint', [[0, 0.03], [0.24, 0.03], [0.27, 0.07], [0.275, 0.33], [0.25, 0.39], [0.15, 0.415], [0, 0.42]], 0, 0, 0, 32); k.cyl('metalB', 0, 0, 0, 0.22, 0.035, 28); k.lathe(v ? 'leather' : 'tint', [[0.272, 0.34], [0.279, 0.345], [0.272, 0.35]], 0, 0, 0, 32); } },
  benchSeat: { w: 1.6, d: 0.5, h: 0.45, n: 2, build: (k, v) => { k.box(v ? 'leather' : 'fabric', 0, 0.34, 0, 1.6, 0.1, 0.5, 0.034, 3, 0.012); k.box('woodA', 0, 0.31, 0, 1.56, 0.035, 0.46, 0.006); for (const s of [-1, 1]) k.tube('metalB', fillet([[s * 0.62, 0.31, -0.2], [s * 0.62, 0.012, -0.22], [s * 0.62, 0.012, 0.22], [s * 0.62, 0.31, 0.2]], 0.03, 4), 0.012, 8); } },
  screenPanel: { w: 1.6, d: 0.4, h: 1.5, build: (k) => { k.box('felt', 0, 0.1, 0, 1.6, 1.4, 0.05, 0.02, 3); for (const s of [-1, 1]) { k.box('metalB', s * 0.6, 0, 0, 0.05, 0.012, 0.4, 0.004); k.box('metalB', s * 0.6, 0.01, 0, 0.04, 0.12, 0.02, 0.003); } for (let i = 1; i < 4; i++) k.box('fabricB', -0.8 + i * 0.4, 0.12, 0, 0.006, 1.36, 0.053, 0.002); } },
  whiteboard: { w: 1.8, d: 0.06, h: 1.2, ghost: true, build: (k) => { k.box('alu', 0, 0, -0.012, 1.8, 1.2, 0.02, 0.004); k.box('lamGloss', 0, 0.025, 0.0, 1.75, 1.15, 0.006, 0.001); k.card('scribble', 0.05, 0.12, 0.0036, 1.4, 0.95); k.box('alu', 0, 0.0, 0.025, 1.2, 0.012, 0.06, 0.003); for (let i = 0; i < 4; i++) k.sub(-0.3 + i * 0.14, 0.02, 0.03, 0.2, () => k.cyl(['bookA', 'plasB', 'bookB', 'bookC'][i], 0, -0.055, 0, 0.008, 0.11, 8), 0, Math.PI / 2); } },
  whiteboardMob: { w: 1.7, d: 0.6, h: 1.9, build: (k) => { k.box('lamGloss', 0, 0.75, 0, 1.6, 1.1, 0.02, 0.004); k.tube('metalB', rectPts(1.64, 1.14).map(([x, z]) => [x, 1.3 + z, 0]), 0.012, 6, true); k.card('scribble', 0, 0.82, 0.0106, 1.4, 0.95); for (const s of [-1, 1]) { k.rod('metalB', [s * 0.84, 0.08, 0], [s * 0.84, 1.88, 0], 0.014); k.box('metalB', s * 0.84, 0.06, 0, 0.035, 0.03, 0.56, 0.006); for (const q of [-1, 1]) k.sub(s * 0.84, 0.03, q * 0.26, 0, () => k.cyl('rubber', 0, -0.01, 0, 0.03, 0.02, 12), 0, Math.PI / 2); } } },
  wallTv: { w: 1.7, d: 0.08, h: 0.98, n: 2, ghost: true, build: (k, v) => { const w = v ? 2.2 : 1.7, h = v ? 1.26 : 0.98; k.box('plasB', 0, 0, 0, w, h, 0.035, 0.006, 1); k.box('metalB', 0, h * 0.3, -0.03, w * 0.4, h * 0.4, 0.03); k.card('screen', 0, 0.012, 0.0182, w - 0.02, h - 0.026); k.box('plasB', 0, -0.13, 0.01, 0.9, 0.07, 0.07, 0.014, 2); k.ball('glassTop', 0, -0.095, 0.046, 0.022, 14); } },
  phoneBooth: { w: 1.15, d: 1.1, h: 2.25, build: (k) => {
    for (const s of [-1, 1]) k.box('lamW', s * 0.545, 0.04, 0, 0.06, 2.17, 1.1, 0.02, 2, 0, 1); k.box('lamW', 0, 2.17, 0, 1.15, 0.08, 1.1, 0.02, 2); k.box('lamW', 0, 0.04, -0.52, 1.05, 2.15, 0.06, 0.004); k.box('metalB', 0, 0, 0, 1.08, 0.05, 1.04); k.box('carpetS', 0, 0.05, 0, 1.03, 0.008, 1);
    for (const s of [-1, 1]) k.box('felt', s * 0.505, 0.05, -0.02, 0.02, 2.1, 0.98, 0.006); k.box('felt', 0, 0.05, -0.48, 1.0, 2.1, 0.02, 0.006); k.box('glowW', 0, 2.155, -0.1, 0.5, 0.014, 0.12); k.box('woodA', 0, 0.98, -0.32, 1.0, 0.03, 0.3, 0.006, 2); k.cyl('metalB', 0, 0.05, 0.1, 0.014, 0.62, 10); k.cyl('metalB', 0, 0.05, 0.1, 0.17, 0.012, 24); k.lathe('fabric', [[0, 0.67], [0.16, 0.67], [0.175, 0.69], [0.17, 0.73], [0.1, 0.75], [0, 0.752]], 0, 0, 0.1, 26);
    k.box('glassI', -0.02, 0.1, 0.52, 0.92, 2.03, 0.01); k.box('metalB', 0, 0.06, 0.52, 1.02, 0.045, 0.035, 0.003); k.box('metalB', 0, 2.12, 0.52, 1.02, 0.045, 0.035, 0.003); for (const s of [-1, 1]) k.box('metalB', s * 0.49, 0.06, 0.52, 0.045, 2.1, 0.035, 0.003); k.rod('chrome', [0.4, 0.9, 0.56], [0.4, 1.25, 0.56], 0.009);
  } },
  highTable: { w: 2.2, d: 0.8, h: 1.05, n: 2, build: (k, v) => { k.box(v ? 'marbleW' : 'woodA', 0, 1.01, 0, 2.2, 0.04, 0.8, 0.007, 2); for (const s of [-1, 1]) { k.tube('metalB', fillet([[s * 0.92, 1.0, -0.3], [s * 0.92, 0.012, -0.3], [s * 0.92, 0.012, 0.3], [s * 0.92, 1.0, 0.3]], 0.03, 3), 0.018, 8); } k.rod('metalB', [-0.92, 0.22, 0], [0.92, 0.22, 0], 0.015); for (const s of [-1, 1]) k.rod('metalB', [s * 0.92, 0.22, -0.3], [s * 0.92, 0.22, 0.3], 0.015); } },
  copier: { w: 0.7, d: 0.72, h: 1.2, build: (k) => { k.box('plasW', 0, 0.04, 0, 0.64, 0.78, 0.66, 0.012, 2); for (let i = 0; i < 4; i++) { k.box('plasW', 0, 0.08 + i * 0.15, 0.335, 0.6, 0.142, 0.02, 0.005); k.box('plasB', 0, 0.185 + i * 0.15, 0.347, 0.2, 0.022, 0.008, 0.003); } k.box('plasB', 0, 0.82, 0.02, 0.6, 0.1, 0.56, 0.006); k.box('plasW', 0, 0.92, 0, 0.66, 0.12, 0.62, 0.014, 2); k.box('plasW', -0.03, 1.04, -0.04, 0.56, 0.1, 0.5, 0.025, 2); k.sub(0.2, 1.05, 0.32, 0, () => { k.box('plasB', 0, 0, 0, 0.26, 0.17, 0.02, 0.006); k.card('screen', 0, 0.01, 0.0106, 0.24, 0.145); }, -0.6); papers(k, -0.08, 0.05, Math.PI / 2, 4, 0.835); } },
  lockers: { w: 1.2, d: 0.48, h: 1.9, build: (k) => { k.box('metalG', 0, 0.08, 0, 1.2, 1.82, 0.46, 0.005); k.box('metalB', 0, 0, -0.01, 1.16, 0.08, 0.42); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const x = -0.45 + i * 0.3, y = 0.09 + j * 0.452; k.box((i + j) % 5 === 0 ? 'tint' : 'lamW', x, y, 0.236, 0.292, 0.444, 0.018, 0.003, 1, 0, 1); k.cyl('chrome', x + 0.1, y + 0.23, 0.236, 0.001, 0.001, 6); k.box('metalB', x + 0.105, y + 0.2, 0.25, 0.026, 0.05, 0.012, 0.004); for (let q = 0; q < 3; q++) k.box('metalB', x - 0.03, y + 0.37 + q * 0.018, 0.2458, 0.12, 0.005, 0.002, 0.0005); } } },
  serverRack: { w: 0.62, d: 1.05, h: 2.05, build: (k) => { k.box('metalB', 0, 0.03, -0.02, 0.6, 2, 1, 0.006); for (let i = 0; i < 22; i++) { const y = 0.12 + i * 0.084, a = i % 5; k.box(a === 2 ? 'metalG' : 'plasB', 0, y, 0.485, 0.5, 0.078, 0.02, 0.003); if (a < 3) { for (let q = 0; q < 5; q++) k.box(q % 3 ? 'glowG' : 'glowB', -0.2 + q * 0.022, y + 0.05, 0.4965, 0.007, 0.007, 0.003, 0.001); for (let q = 0; q < 7; q++) k.box('metalB', -0.02 + q * 0.034, y + 0.016, 0.4965, 0.026, 0.046, 0.003, 0.001); } } for (const s of [-1, 1]) k.box('metalB', s * 0.28, 0.06, 0.49, 0.04, 1.94, 0.05, 0.003); k.box('metalB', 0, 2.03, -0.02, 0.5, 0.02, 0.8); } },
};
