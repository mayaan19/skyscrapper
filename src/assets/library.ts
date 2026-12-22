import type * as THREE from 'three';
import { Kit, type FarBox } from './kit';
import { DECOR } from './decor';
import { OFFICE, type AssetDef, type Lib } from './office';
import { SERVICE } from './service';

/** Every interior object of the project, modelled on first use and shared by all floors afterwards. */
export const ASSETS: Lib = { ...OFFICE, ...DECOR, ...SERVICE };

export interface Built { def: AssetDef; geo: Map<string, THREE.BufferGeometry>; far: FarBox[]; tris: number }
const cache = new Map<string, Built>();

export function asset(id: string, variant = 0): Built {
  const def = ASSETS[id];
  if (!def) throw new Error(`Unknown asset ${id}`);
  const v = Math.max(0, Math.floor(variant)) % (def.n ?? 1), key = `${id}#${v}`;
  let b = cache.get(key);
  if (!b) {
    const k = new Kit();
    def.build(k, v);
    b = { def, ...k.finish() };
    cache.set(key, b);
  }
  return b;
}
