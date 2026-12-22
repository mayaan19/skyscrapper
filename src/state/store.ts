import { useSyncExternalStore } from 'react';
import { DEFAULTS, type Params } from './params';

export type CameraId = 'hero' | 'street' | 'plaza' | 'entrance' | 'aerial' | 'facade' | 'roof' | 'inside' | 'base';
export type Quality = 'performance' | 'balanced' | 'ultra';

export interface View {
  floor: number;
  hideAbove: boolean;
  section: boolean;
  sectionPos: number;
  camera: CameraId;
  cameraNonce: number;
  autoRotate: boolean;
  quality: Quality;
}

export interface Status {
  ready: boolean;
  busy: string;
  height: number;
  tip: number;
  floors: number;
  gfa: number;
  tris: number;
  draws: number;
  fps: number;
  buildMs: number;
  plate: number;
  podiumFloors: number;
}

class Store {
  params: Params = { ...DEFAULTS };
  view: View = {
    floor: 18, hideAbove: false, section: false, sectionPos: 0, camera: 'hero', cameraNonce: 0, autoRotate: false,
    quality: 'balanced',
  };
  status: Status = {
    ready: false, busy: '', height: 0, tip: 0, floors: 0, gfa: 0, tris: 0, draws: 0, fps: 0, buildMs: 0, plate: 0,
    podiumFloors: 0,
  };
  private subs = new Set<() => void>();

  subscribe = (fn: () => void) => {
    this.subs.add(fn);
    return () => { this.subs.delete(fn); };
  };
  private emit() { this.subs.forEach((f) => f()); }

  setParams(patch: Partial<Params>) {
    this.params = { ...this.params, ...patch };
    const maxFloor = Math.max(1, Math.round(this.params.floors));
    if (this.view.floor > maxFloor) this.view = { ...this.view, floor: maxFloor };
    this.emit();
  }
  setView(patch: Partial<View>) {
    this.view = { ...this.view, ...patch };
    this.emit();
  }
  setStatus(patch: Partial<Status>) {
    this.status = { ...this.status, ...patch };
    this.emit();
  }
  goto(camera: CameraId, patch: Partial<View> = {}) {
    this.setView({ ...patch, camera, cameraNonce: this.view.cameraNonce + 1 });
  }
}

export const store = new Store();

export const useParam = <K extends keyof Params>(key: K): Params[K] =>
  useSyncExternalStore(store.subscribe, () => store.params[key]);
export const useParams = (): Params => useSyncExternalStore(store.subscribe, () => store.params);
export const useView = (): View => useSyncExternalStore(store.subscribe, () => store.view);
export const useStatus = (): Status => useSyncExternalStore(store.subscribe, () => store.status);
