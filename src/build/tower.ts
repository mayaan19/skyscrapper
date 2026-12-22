import * as THREE from 'three';
import type { Params } from '../state/params';
import { computeMassing, PLINTH_H, SLAB_T, type Massing } from '../core/massing';
import { lobbyLine, type LobbyLine } from '../core/lobby';
import { landingEdge } from '../core/vertical';
import type { Mode } from '../render/materials';
import { Ctx, type GeoKind } from './sink';
import { deriveSpec, storey, type FacadeSpec } from './spec';
import { buildCore, buildLanding, buildStair, LANDING_MAT } from './core';
import { buildExo, buildFacade } from './facade';
import { buildStructure } from './structure';
import { buildGraffiti, buildGround, type GroundInfo } from './ground';
import { buildRoof, buildTerraces, type RoofInfo } from './roof';

export interface MaterialSource { get(name: string, kind: boolean | Mode): THREE.Material; castsShadow(name: string): boolean; order(name: string): number }

export interface Built { group: THREE.Group; tris: number; cut(i: number | null): void; dispose(): void }

export interface Tower {
  group: THREE.Group;
  /** stairs, shafts and landings: only drawn when the inside can be seen */
  inner: THREE.Group;
  massing: Massing;
  spec: FacadeSpec;
  line: LobbyLine;
  ground: GroundInfo;
  roof: RoofInfo;
  tip: number;
  soffitY: number;
  sill: number;
  tris: number;
  buildMs: number;
  /** hides everything above the ceiling-less floor i; null shows the full tower */
  cut(i: number | null): void;
  dispose(): void;
}

/** Shared unit geometries. uv = -1 marks box-like parts whose metric UVs are derived in the shader. */
const units = new Map<GeoKind, THREE.BufferGeometry>();
export function unit(kind: GeoKind): THREE.BufferGeometry {
  const have = units.get(kind);
  if (have) return have;
  let g: THREE.BufferGeometry;
  const flagBox = (q: THREE.BufferGeometry) => {
    const uv = q.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, -1, -1);
    return q;
  };
  switch (kind) {
    case 'box': g = flagBox(new THREE.BoxGeometry(1, 1, 1)); g.clearGroups(); break;
    case 'pane': {
      g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0.5, 0.5, -0.5, 0.5, 0.5, 0.5, 0.5, -0.5, 0.5, 0.5, 0.5, -0.5, -0.5, -0.5, -0.5, -0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5], 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1], 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(16).fill(-1), 2));
      g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
      break;
    }
    case 'cyl': g = new THREE.CylinderGeometry(0.5, 0.5, 1, 28, 1); g.clearGroups(); break;
    case 'tube': g = new THREE.CylinderGeometry(0.5, 0.5, 1, 12, 1); g.clearGroups(); break;
    case 'cone': g = new THREE.CylinderGeometry(0.02, 0.5, 1, 28, 1); g.clearGroups(); break;
    case 'dome': g = new THREE.SphereGeometry(0.5, 18, 12); break;
    case 'leaf': {
      // folded leaf: two triangles per half with a crease along the midrib
      g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([0, -0.5, 0, 0.42, -0.02, 0.12, 0, 0.5, -0.06, -0.42, -0.02, 0.12], 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, -0.3, 0, 0.95, 0, 0.1, 1, 0.3, 0, 0.95], 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0.5, 0, 1, 0.5, 0.5, 1, 0, 0.5], 2));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      break;
    }
  }
  units.set(kind, g);
  return g;
}
/** Buffers owned by the shared unit and asset geometries must survive when a floor or tower is thrown away. */
export function release(g: THREE.BufferGeometry, shared: string[] = ['position', 'normal', 'uv']) {
  for (const k of shared) g.deleteAttribute(k);
  g.setIndex(null);
  g.dispose();
}
export function sphereOf(m: Float32Array, a: number, b: number, pad = 0): THREE.Sphere {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = a; i < b; i++) {
    const o = i * 16;
    for (let k = 0; k < 3; k++) { const e = (Math.abs(m[o + k]) + Math.abs(m[o + 4 + k]) + Math.abs(m[o + 8 + k])) * (pad ? pad : 0.5), c = m[o + 12 + k]; if (c - e < lo[k]) lo[k] = c - e; if (c + e > hi[k]) hi[k] = c + e; }
  }
  const c = new THREE.Vector3((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2);
  return new THREE.Sphere(c, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2);
}

/** Turns collected instances and quads into meshes, split into storey bands so that frustum culling works on tall towers. */
export function finalize(ctx: Ctx, mats: MaterialSource, maxF: number, chunk = 9): Built {
  const group = new THREE.Group(), cuts: ((i: number | null) => void)[] = [], drop: (() => void)[] = [];
  let tris = 0;
  const setup = (mesh: THREE.Mesh, mat: string) => { mesh.name = mat; mesh.userData.mat = mat; mesh.matrixAutoUpdate = false; mesh.castShadow = mats.castsShadow(mat); mesh.receiveShadow = true; mesh.renderOrder = mats.order(mat); group.add(mesh); };
  const bands = (n: number, small: number) => (n < small ? 1 : Math.ceil((maxF + 2) / chunk));
  for (const b of ctx.batches.values()) {
    if (!b.n) continue;
    const r = b.finish(maxF), src = unit(b.geo), nc = bands(b.n, 260);
    tris += (src.getIndex()!.count / 3) * r.n;
    for (let c = 0; c < nc; c++) {
      const g0 = nc === 1 ? 0 : c * chunk, g1 = nc === 1 ? maxF + 1 : Math.min(maxF + 1, g0 + chunk - 1), a = r.starts[g0], e = r.starts[g1 + 1];
      if (e <= a) continue;
      const geo = new THREE.BufferGeometry();
      geo.setIndex(src.getIndex());
      for (const k of ['position', 'normal', 'uv']) geo.setAttribute(k, src.getAttribute(k));
      geo.setAttribute('aMeta', new THREE.InstancedBufferAttribute(r.d.subarray(a * 4, e * 4), 4));
      const mesh = new THREE.InstancedMesh(geo, mats.get(b.mat, false), 0);
      mesh.instanceMatrix = new THREE.InstancedBufferAttribute(r.m.subarray(a * 16, e * 16), 16);
      mesh.count = e - a;
      mesh.boundingSphere = sphereOf(r.m, a, e);
      setup(mesh, b.mat);
      cuts.push((i) => { mesh.count = i === null ? e - a : Math.max(0, Math.min(e - a, r.starts[Math.min(maxF + 1, i + 2)] - a)); mesh.visible = mesh.count > 0; });
      drop.push(() => { release(geo); mesh.dispose(); });
    }
  }
  for (const s of ctx.sinks.values()) {
    if (!s.t) continue;
    const r = s.finish(maxF), nc = bands(s.t, 900);
    tris += s.t;
    const at: Record<string, THREE.BufferAttribute> = {
      position: new THREE.BufferAttribute(s.pos.slice(0, s.v * 3), 3), normal: new THREE.BufferAttribute(s.nrm.slice(0, s.v * 3), 3), uv: new THREE.BufferAttribute(s.uv.slice(0, s.v * 2), 2),
      aFace: new THREE.BufferAttribute(s.face.slice(0, s.v * 4), 4), aMeta: new THREE.BufferAttribute(s.meta.slice(0, s.v * 4), 4),
    };
    const geos: THREE.BufferGeometry[] = [];
    for (let c = 0; c < nc; c++) {
      const g0 = nc === 1 ? 0 : c * chunk, g1 = nc === 1 ? maxF + 1 : Math.min(maxF + 1, g0 + chunk - 1), a = r.starts[g0], e = r.starts[g1 + 1];
      if (e <= a) continue;
      const geo = new THREE.BufferGeometry(), idx = r.idx.subarray(a * 3, e * 3);
      for (const k of Object.keys(at)) geo.setAttribute(k, at[k]);
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      const box = new THREE.Box3(), v = new THREE.Vector3(), P = s.pos;
      for (let i = 0; i < idx.length; i++) box.expandByPoint(v.set(P[idx[i] * 3], P[idx[i] * 3 + 1], P[idx[i] * 3 + 2]));
      geo.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const mesh = new THREE.Mesh(geo, mats.get(s.mat, true));
      setup(mesh, s.mat);
      cuts.push((i) => { const n = i === null ? e - a : Math.max(0, Math.min(e - a, r.starts[Math.min(maxF + 1, i + 2)] - a)); geo.setDrawRange(0, n * 3); mesh.visible = n > 0; });
      geos.push(geo);
    }
    drop.push(() => geos.forEach((g) => g.dispose()));
  }
  return { group, tris, cut: (i) => cuts.forEach((f) => f(i)), dispose: () => { drop.forEach((f) => f()); group.clear(); group.removeFromParent(); } };
}

export function buildTower(p: Params, mats: MaterialSource): Tower {
  const t0 = performance.now();
  const spec = deriveSpec(p);
  const m = computeMassing(p, spec.wIn), line = lobbyLine(m, p, spec), N = m.N;
  const ctx = new Ctx(p.seed), inn = new Ctx(p.seed + 5);
  const ground = buildGround(ctx, m, p, spec, line);
  buildStructure(ctx, m, p, spec);
  // structural core, lift landings and stairs run through every storey
  const lm = LANDING_MAT[p.liftMat];
  for (const L of m.levels) {
    const g = L.i === 0, y0 = g ? PLINTH_H : L.y0, y1 = g ? line.soffitY + 0.02 : L.y1 - SLAB_T;
    ctx.floor = inn.floor = L.i; ctx.lit = inn.lit = L.i;
    const q = buildCore(ctx, inn, m.sys, L.core, L.i, y0, y1, 'core', p);
    for (const l of q.lifts) buildLanding(inn, m.sys, l, y0, y1 - y0, lm);
    for (const w of q.wells) { if (L.i < w.top) buildStair(inn, m.sys, w, y0, L.y1 - y0, p, L.i ? m.levels[L.i - 1].h : undefined); else landing(inn, m, w, y0, p); }
  }
  buildFacade(ctx, m, p, spec, m.levels[0].y1 - line.soffitY + 0.03);
  buildExo(ctx, m, p, spec);
  buildTerraces(ctx, m, p, spec);
  const roof = buildRoof(ctx, inn, m, p, spec);
  // the stair to the deck arrives on a plate of its own
  if (m.roofAccess) { inn.floor = N; inn.lit = N - 1; landing(inn, m, m.sys.wells[0], roof.deckY, p); }
  buildGraffiti(ctx, ground.spots);

  const A = finalize(ctx, mats, N + 1), B = finalize(inn, mats, N + 1);
  A.group.name = 'Skyscraper'; B.group.name = 'Core';
  const L = m.levels[Math.min(1, N - 1)];
  return {
    group: A.group, inner: B.group, massing: m, spec, line, ground, roof, tip: roof.tip, soffitY: line.soffitY, sill: storey(spec, p, L.h).sill, tris: A.tris,
    buildMs: performance.now() - t0,
    cut: (i) => { A.cut(i); B.cut(i); },
    dispose: () => { A.dispose(); B.dispose(); },
  };
}

/** Topmost landing of a stairwell: slab edge plus a guard rail in front of the open flight. */
function landing(ctx: Ctx, m: Massing, w: Massing['sys']['wells'][number], y0: number, p: Params) {
  const s = m.sys, x0 = s.x + w.x0, z = s.z, y = y0, e = s.x + landingEdge(w, m.levels[w.top - 1].h, w.main && p.stairType === 'curved');
  const put = (mat: string, a: number, b: number, c: number, d: number, e: number, f: number) => ctx.b(mat).push(ctx.floor, (a + b) / 2, (c + d) / 2, (e + f) / 2, b - a, 0, 0, 0, d - c, 0, 0, 0, f - e, ctx.lit, ctx.rng.next(), 0, 0);
  put('concreteI', x0, e + 0.01, y - 0.2, y + 0.012, z + w.z0, z + w.z1);
  const zm = (w.z0 + w.z1) / 2;
  for (const h of [0.35, 0.65, 1.0]) put('steelI', e - 0.04, e - 0.01, y + h, y + h + 0.03, z + w.z0 + 0.02, z + zm);
  for (const q of [w.z0 + 0.05, zm]) put('steelI', e - 0.045, e - 0.005, y, y + 1.03, z + q - 0.02, z + q + 0.02);
}
