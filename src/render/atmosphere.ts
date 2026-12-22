import * as THREE from 'three';

/** Single scattering atmosphere (Rayleigh, Mie, ozone) integrated on the CPU into a small lookup table. */
const RE = 6371e3, RA = 6471e3, HR = 7994, HM = 1200;
const BR = [5.802e-6, 13.558e-6, 33.1e-6], BO = [0.65e-6, 1.881e-6, 0.085e-6];
const BM = 4.4e-6, G = 0.77;
export const LUT_W = 64, LUT_H = 64;
export const SUN_E = 4.7;

function exitSphere(px: number, py: number, dx: number, dy: number, r: number): number {
  const b = px * dx + py * dy, c = px * px + py * py - r * r, d = b * b - c;
  return d < 0 ? -1 : -b + Math.sqrt(d);
}
const ozone = (h: number) => Math.max(0, 1 - Math.abs(h - 25e3) / 15e3);

/** Optical depth towards the sun from radius r with zenith cosine mu; null when the planet blocks it. */
function sunDepth(r: number, mu: number, steps: number, out: number[]): boolean {
  const s = Math.sqrt(Math.max(0, 1 - mu * mu));
  const b = r * mu, c = r * r - RE * RE, d = b * b - c;
  if (d > 0 && -b - Math.sqrt(d) > 0) return false;
  const L = exitSphere(0, r, s, mu, RA), dt = L / steps;
  let R = 0, M = 0, O = 0;
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) * dt, h = Math.hypot(s * t, r + mu * t) - RE;
    R += Math.exp(-h / HR); M += Math.exp(-h / HM); O += ozone(h);
  }
  out[0] = R * dt; out[1] = M * dt; out[2] = O * dt;
  return true;
}

export interface AtmosphereState { sun: THREE.Color; horizon: THREE.Color; zenith: THREE.Color; irradiance: THREE.Color }

export class Atmosphere {
  readonly lut: THREE.DataTexture;
  private data = new Uint16Array(LUT_W * LUT_H * 4);
  constructor() {
    this.lut = new THREE.DataTexture(this.data, LUT_W, LUT_H, THREE.RGBAFormat, THREE.HalfFloatType);
    this.lut.minFilter = this.lut.magFilter = THREE.LinearFilter;
    this.lut.wrapS = this.lut.wrapT = THREE.ClampToEdgeWrapping;
  }

  /** `el` is the sun elevation in radians. */
  update(el: number, haze: number): AtmosphereState {
    const r0 = RE + 300, sunY = Math.sin(el), sunX = Math.cos(el);
    const mie = BM * (0.8 + haze * 2.4);
    const od = [0, 0, 0];
    const trans = (R: number, M: number, O: number, c: number) => Math.exp(-(BR[c] * R + mie * 1.11 * M + BO[c] * O));
    const irr = [0, 0, 0], hor = [0, 0, 0], zen = [0, 0, 0];
    let wsum = 0, hsum = 0;
    const PS = 16;
    for (let y = 0; y < LUT_H; y++) {
      const v = y / (LUT_H - 1), e = v * v * Math.PI * 0.5, dy = Math.sin(e), dh = Math.cos(e);
      for (let x = 0; x < LUT_W; x++) {
        const az = (x / (LUT_W - 1)) * Math.PI;
        const dx = dh * Math.cos(az);
        const mu = dx * sunX + dy * sunY;
        const L = exitSphere(0, r0, dh, dy, RA);
        const pr = (3 / (16 * Math.PI)) * (1 + mu * mu);
        const g2 = G * G, pm = ((3 / (8 * Math.PI)) * (1 - g2) * (1 + mu * mu)) / ((2 + g2) * Math.pow(1 + g2 - 2 * G * mu, 1.5));
        let R = 0, M = 0, O = 0;
        const c = [0, 0, 0];
        let t0 = 0;
        for (let i = 0; i < PS; i++) {
          // denser samples close to the ground
          const t1 = L * Math.pow((i + 1) / PS, 1.8), dt = t1 - t0, t = (t0 + t1) / 2;
          t0 = t1;
          const px = dh * t, py = r0 + dy * t, r = Math.hypot(px, py), h = r - RE;
          const dR = Math.exp(-h / HR) * dt, dM = Math.exp(-h / HM) * dt, dO = ozone(h) * dt;
          R += dR / 2; M += dM / 2; O += dO / 2;
          const nx = (dh * Math.cos(az) * t) / r, ny = py / r;
          const smu = nx * sunX + ny * sunY;
          const lit = sunDepth(r, smu, 6, od);
          for (let k = 0; k < 3; k++) {
            const view = trans(R, M, O, k);
            const s = lit ? trans(od[0], od[1], od[2], k) : 0;
            const ms = 0.32 * trans(HR * 1.4, HM, 6e3, k) * Math.max(0, Math.min(1, (sunY + 0.12) * 2.2));
            c[k] += view * (s * (BR[k] * dR * pr + mie * dM * pm) + (ms / (4 * Math.PI)) * (BR[k] * dR + mie * dM));
          }
          R += dR / 2; M += dM / 2; O += dO / 2;
        }
        const o = (y * LUT_W + x) * 4;
        for (let k = 0; k < 3; k++) {
          const q = Math.min(60, c[k] * SUN_E);
          this.data[o + k] = THREE.DataUtils.toHalfFloat(q);
          // solid angle weighting for the average sky
          const w = dh * dy * v;
          irr[k] += q * w;
          if (y <= 6) hor[k] += Math.min(q, 6);
          if (y === LUT_H - 1) zen[k] += q / LUT_W;
        }
        wsum += dh * dy * v;
        if (y <= 6) hsum++;
        this.data[o + 3] = THREE.DataUtils.toHalfFloat(1);
      }
    }
    this.lut.needsUpdate = true;
    const sun = new THREE.Color(0, 0, 0);
    if (sunDepth(r0, sunY, 24, od)) {
      sun.setRGB(trans(od[0], od[1], od[2], 0) * SUN_E, trans(od[0], od[1], od[2], 1) * SUN_E, trans(od[0], od[1], od[2], 2) * SUN_E);
    }
    // the disc fades while it sinks through the horizon
    sun.multiplyScalar(Math.max(0, Math.min(1, (el + 0.012) / 0.035)));
    const col = (a: number[], k: number) => new THREE.Color(a[0] * k, a[1] * k, a[2] * k);
    return { sun, horizon: col(hor, 1 / hsum), zenith: col(zen, 1), irradiance: col(irr, Math.PI / wsum) };
  }
}
