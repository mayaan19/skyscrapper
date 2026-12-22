import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { Params } from '../state/params';
import type { Tower } from '../build/tower';
import type { MaterialLibrary } from './materials';
import type { TexId, TextureLab } from './textures';

const canvasTexture = (cv: HTMLCanvasElement, srgb: boolean) => {
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return t;
};
const toSrgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);

/** Converts the live shader materials into plain glTF PBR materials with the baked procedural textures. */
function portable(lib: MaterialLibrary, lab: TextureLab, p: Params) {
  const maps = new Map<TexId, { map: THREE.Texture; normalMap: THREE.Texture; rough: THREE.Texture }>();
  const cache = new Map<string, THREE.Material>();
  const setFor = (name: string) => {
    const t = lib.textureSet(name);
    if (!t) return null;
    let m = maps.get(t.id);
    if (!m) {
      m = {
        map: canvasTexture(lab.toCanvas(t.set.a, (r, g, b) => [toSrgb(Math.min(1, r / 0.72)), toSrgb(Math.min(1, g / 0.72)), toSrgb(Math.min(1, b / 0.72))]), true),
        normalMap: canvasTexture(lab.toCanvas(t.set.b, (r, g) => { const x = r * 2 - 1, y = g * 2 - 1; return [r, g, Math.sqrt(Math.max(0, 1 - x * x - y * y)) * 0.5 + 0.5]; }), false),
        rough: canvasTexture(lab.toCanvas(t.set.a, (_r, _g, _b, a) => [1, a, 1]), false),
      };
      maps.set(t.id, m);
    }
    return { ...m, tile: t.set.tile };
  };
  return (name: string, src: THREE.Material): { mat: THREE.Material; tile: number } => {
    const set = setFor(name);
    let m = cache.get(name);
    if (!m) {
      if (name === 'glass' || name === 'lobbyGlass' || name === 'curveGlass' || name === 'entGlass') {
        m = new THREE.MeshStandardMaterial({ color: p.glassColor, roughness: 0.04, metalness: 0.1, transparent: true, opacity: name === 'glass' ? 0.55 : 0.28 });
      } else if (name === 'spandrel') {
        m = new THREE.MeshStandardMaterial({ color: new THREE.Color(p.glassColor).multiplyScalar(0.42), roughness: 0.08, metalness: 0.5 });
      } else {
        const s = src as THREE.MeshStandardMaterial, c = lib.config(name);
        m = new THREE.MeshStandardMaterial({
          color: s.color?.clone().multiplyScalar(1.18) ?? new THREE.Color('#999'), metalness: c?.metal ?? 0, roughness: Math.min(1, c?.rough ?? 0.8), side: s.side,
        });
        const q = m as THREE.MeshStandardMaterial;
        if (set && name !== 'leaf' && name !== 'helipad') { q.map = set.map; q.normalMap = set.normalMap; q.roughnessMap = set.rough; }
        if (c?.emis) { q.emissive = new THREE.Color(name === 'redLight' ? '#ff2a18' : name === 'padLight' ? '#2dff8c' : '#ffe2b8'); q.emissiveIntensity = 1; }
        if (name === 'leaf') q.color.set('#4c6b2a');
        if (name === 'helipad') q.color.set('#3f6d5f');
      }
      m.name = name;
      cache.set(name, m);
    }
    return { mat: m, tile: set?.tile ?? 1 };
  };
}

/** Bakes one instanced batch into a regular indexed mesh with metric UVs, so any glTF viewer can open it. */
function bake(mesh: THREE.InstancedMesh, tile: number): THREE.BufferGeometry {
  const g = mesh.geometry, P = g.getAttribute('position'), N = g.getAttribute('normal'), T = g.getAttribute('uv'), I = g.getIndex()!;
  const n = mesh.count, v = P.count, pos = new Float32Array(n * v * 3), nrm = new Float32Array(n * v * 3), uv = new Float32Array(n * v * 2), idx = new Uint32Array(n * I.count);
  const m = mesh.instanceMatrix.array as Float32Array;
  let o = 0;
  for (let i = 0; i < n; i++) {
    const k = i * 16;
    const s = [Math.hypot(m[k], m[k + 1], m[k + 2]), Math.hypot(m[k + 4], m[k + 5], m[k + 6]), Math.hypot(m[k + 8], m[k + 9], m[k + 10])];
    for (let j = 0; j < v; j++, o++) {
      const x = P.getX(j), y = P.getY(j), z = P.getZ(j);
      const wx = m[k] * x + m[k + 4] * y + m[k + 8] * z + m[k + 12], wy = m[k + 1] * x + m[k + 5] * y + m[k + 9] * z + m[k + 13], wz = m[k + 2] * x + m[k + 6] * y + m[k + 10] * z + m[k + 14];
      pos[o * 3] = wx; pos[o * 3 + 1] = wy; pos[o * 3 + 2] = wz;
      const a = N.getX(j) / (s[0] * s[0]), b = N.getY(j) / (s[1] * s[1]), c = N.getZ(j) / (s[2] * s[2]);
      let nx = m[k] * a + m[k + 4] * b + m[k + 8] * c, ny = m[k + 1] * a + m[k + 5] * b + m[k + 9] * c, nz = m[k + 2] * a + m[k + 6] * b + m[k + 10] * c;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      nrm[o * 3] = nx; nrm[o * 3 + 1] = ny; nrm[o * 3 + 2] = nz;
      if (T.getX(j) > -0.5) { uv[o * 2] = (T.getX(j) * Math.PI * s[0]) / tile; uv[o * 2 + 1] = (T.getY(j) * s[1]) / tile; }
      else if (Math.abs(ny) > 0.7) { uv[o * 2] = wx / tile; uv[o * 2 + 1] = wz / tile; }
      else { const h = Math.hypot(nx, nz) || 1; uv[o * 2] = (wx * nz - wz * nx) / h / tile; uv[o * 2 + 1] = wy / tile; }
    }
    for (let j = 0; j < I.count; j++) idx[i * I.count + j] = I.getX(j) + i * v;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

export async function towerToGLB(t: Tower, lib: MaterialLibrary, lab: TextureLab, p: Params, extra: THREE.Object3D[] = []): Promise<ArrayBuffer> {
  const conv = portable(lib, lab, p), root = new THREE.Group();
  root.name = `Skyscraper_${p.shape}_${p.style}_${p.seed}`;
  root.userData = { generator: 'Procedural Skyscraper Generator', floors: t.massing.N, heightMetres: Number(t.tip.toFixed(2)), seed: p.seed };
  const parts: THREE.Object3D[] = [...t.group.children];
  // separately moving parts such as the entrance doors are exported where they stand
  for (const g of extra) { g.updateMatrixWorld(true); g.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.userData.mat) parts.push(o); }); }
  for (const o of parts) {
    const name = o.userData.mat as string;
    if (name === 'graffiti' || name === 'blind' || !o.visible) continue;
    const src = o as THREE.InstancedMesh, { mat, tile } = conv(name, src.material as THREE.Material);
    let g: THREE.BufferGeometry;
    if (src.isInstancedMesh) { if (!src.count) continue; g = bake(src, tile); } else {
      const q = src.geometry, range = q.drawRange, ix = q.getIndex()!;
      g = new THREE.BufferGeometry();
      g.setAttribute('position', q.getAttribute('position')); g.setAttribute('normal', q.getAttribute('normal'));
      const uv = (q.getAttribute('uv').array as Float32Array).map((x) => x / tile);
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      const count = Math.min(ix.count, range.count);
      g.setIndex(new THREE.BufferAttribute((ix.array as Uint32Array).slice(0, count), 1));
    }
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = o.name; mesh.applyMatrix4(o.matrixWorld);
    root.add(mesh);
  }
  const out = (await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: false, maxTextureSize: 512 })) as ArrayBuffer;
  root.traverse((o) => { const q = o as THREE.Mesh; if (q.isMesh && q.geometry) q.geometry.dispose(); });
  return out;
}

export async function exportTower(t: Tower, lib: MaterialLibrary, lab: TextureLab, p: Params, extra: THREE.Object3D[] = []) {
  const buf = await towerToGLB(t, lib, lab, p, extra);
  const url = URL.createObjectURL(new Blob([buf], { type: 'model/gltf-binary' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `skyscraper-${p.style}-${p.shape}-${p.seed}.glb`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
