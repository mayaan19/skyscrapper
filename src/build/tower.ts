import * as THREE from 'three';
import type { Params } from '../state/params';
import { computeMassing, type Massing } from '../core/massing';
import type { Pt } from '../core/poly';
import { Ctx, type GeoKind, type V3 } from './sink';
import { deriveSpec, storey, type FacadeSpec } from './spec';
import { buildExo, buildFacade } from './facade';
import { buildStructure } from './structure';
import { buildGround, buildSite, fasciaDepth } from './ground';
import { buildGraffiti, buildProps } from './props';
import { buildRoof, buildTerraces } from './roof';

export interface MaterialSource { get(name: string, merged: boolean): THREE.Material; castsShadow(name: string): boolean; order(name: string): number }

export interface Tower {
  group: THREE.Group;
  massing: Massing;
  spec: FacadeSpec;
  lamps: V3[];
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
function unit(kind: GeoKind): THREE.BufferGeometry {
  const hit = units.get(kind);
  if (hit) return hit;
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
    case 'cyl': g = new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 1); g.clearGroups(); break;
    case 'tube': g = new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1); g.clearGroups(); break;
    case 'cone': g = new THREE.CylinderGeometry(0.02, 0.5, 1, 24, 1); g.clearGroups(); break;
    case 'dome': g = new THREE.SphereGeometry(0.5, 12, 8); break;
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

export function towerBasePolys(m: Massing): { tower: Pt[]; podium: Pt[] | null } {
  return { tower: m.towerBase, podium: m.podiumBase };
}

export function buildTower(p: Params, mats: MaterialSource): Tower {
  const t0 = performance.now();
  const spec = deriveSpec(p);
  const m = computeMassing(p, spec.wIn);
  const ctx = new Ctx(p.seed);
  buildSite(ctx, m, p);
  const g = buildGround(ctx, m, p, spec);
  buildStructure(ctx, m, p, spec);
  buildFacade(ctx, m, p, spec, fasciaDepth(p, spec));
  buildExo(ctx, m, p, spec);
  buildTerraces(ctx, m, p, spec);
  const tip = buildRoof(ctx, m, p, spec);
  const { lamps } = buildProps(ctx, m, p, g);
  buildGraffiti(ctx, g.spots);

  const group = new THREE.Group();
  group.name = 'Skyscraper';
  const cuts: ((i: number | null) => void)[] = [];
  const maxF = m.N + 1;
  let tris = 0;
  for (const b of ctx.batches.values()) {
    if (!b.n) continue;
    const r = b.finish(maxF);
    const src = unit(b.geo);
    const geo = new THREE.BufferGeometry();
    geo.setIndex(src.getIndex());
    for (const k of ['position', 'normal', 'uv']) geo.setAttribute(k, src.getAttribute(k));
    geo.setAttribute('aMeta', new THREE.InstancedBufferAttribute(r.d, 4));
    const mesh = new THREE.InstancedMesh(geo, mats.get(b.mat, false), 0);
    mesh.instanceMatrix = new THREE.InstancedBufferAttribute(r.m, 16);
    mesh.count = r.n;
    mesh.name = `${b.mat}_${b.geo}`;
    mesh.userData.mat = b.mat;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.castShadow = mats.castsShadow(b.mat);
    mesh.receiveShadow = true;
    mesh.renderOrder = mats.order(b.mat);
    tris += (src.getIndex()!.count / 3) * r.n;
    cuts.push((i) => { mesh.count = i === null ? r.n : r.starts[Math.min(maxF + 1, i + 2)]; mesh.visible = mesh.count > 0; });
    group.add(mesh);
  }
  for (const s of ctx.sinks.values()) {
    if (!s.t) continue;
    const r = s.finish(maxF);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(s.pos.slice(0, s.v * 3), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(s.nrm.slice(0, s.v * 3), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(s.uv.slice(0, s.v * 2), 2));
    geo.setAttribute('aFace', new THREE.BufferAttribute(s.face.slice(0, s.v * 4), 4));
    geo.setAttribute('aMeta', new THREE.BufferAttribute(s.meta.slice(0, s.v * 4), 4));
    geo.setIndex(new THREE.BufferAttribute(r.idx, 1));
    const mesh = new THREE.Mesh(geo, mats.get(s.mat, true));
    mesh.name = `${s.mat}_merged`;
    mesh.userData.mat = s.mat;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.castShadow = mats.castsShadow(s.mat);
    mesh.receiveShadow = true;
    mesh.renderOrder = mats.order(s.mat);
    tris += s.t;
    cuts.push((i) => {
      const n = i === null ? s.t : r.starts[Math.min(maxF + 1, i + 2)];
      geo.setDrawRange(0, n * 3);
      mesh.visible = n > 0;
    });
    group.add(mesh);
  }
  const L = m.levels[Math.min(1, m.N - 1)];
  return {
    group, massing: m, spec, lamps, tip, soffitY: g.soffitY, sill: storey(spec, p, L.h).sill, tris,
    buildMs: performance.now() - t0,
    cut: (i) => cuts.forEach((f) => f(i)),
    dispose: () => {
      group.traverse((o) => {
        const q = o as THREE.InstancedMesh;
        if (!q.geometry) return;
        // unit attributes are shared between rebuilds: drop references before disposing
        q.geometry.dispose();
        if (q.isInstancedMesh) q.dispose();
      });
      group.clear();
    },
  };
}
