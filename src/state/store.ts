import { useSyncExternalStore } from 'react';
import { DEFAULTS, type Params } from './params';
import type { FloorType } from './options';

export type CameraId = 'hero' | 'street' | 'approach' | 'entrance' | 'aerial' | 'facade' | 'roof' | 'inside' | 'liftLobby' | 'stairs' | 'plan';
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
  /** interior visibility while inspecting */
  showCeilings: boolean;
  showFurniture: boolean;
  /** first-person exploration */
  explore: boolean;
  sens: number;
  walk: number;
  sprint: number;
  fov: number;
  invertY: boolean;
  collide: boolean;
  jump: boolean;
  crouch: boolean;
  bob: boolean;
}

/** Live state of the explorer, written by the game layer and read by the overlay. */
export interface Explore {
  /** the walk is live: pointer locked, or dragging where the browser refuses the lock */
  locked: boolean;
  drag: boolean;
  level: number;
  type: FloorType | 'stairs' | 'outside' | 'roof' | 'cabin';
  prompt: string;
  /** open lift keypad: served levels and the cabin position */
  keypad: null | { lift: number; top: number; at: number };
  lift: null | { id: number; at: number; to: number; moving: boolean };
  room: string;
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
  podiumFloors: number;
  /** floor use per level and how many floors are furnished so far */
  types: FloorType[];
  furnished: number;
  lifts: number;
  stairs: number;
  /** a stair leads to an open roof deck */
  roofDeck: boolean;
}

class Store {
  params: Params = { ...DEFAULTS };
  view: View = {
    floor: 18, hideAbove: false, section: false, sectionPos: 0, camera: 'hero', cameraNonce: 0, autoRotate: false,
    quality: 'balanced', showCeilings: true, showFurniture: true, explore: false, sens: 1, walk: 2.2, sprint: 4.8, fov: 72, invertY: false, collide: true,
    jump: true, crouch: true, bob: true,
  };
  explore: Explore = { locked: false, drag: false, level: 0, type: 'outside', prompt: '', keypad: null, lift: null, room: '' };
  status: Status = {
    ready: false, busy: '', height: 0, tip: 0, floors: 0, gfa: 0, tris: 0, draws: 0, fps: 0, buildMs: 0,
    podiumFloors: 0, types: [], furnished: 0, lifts: 0, stairs: 0, roofDeck: false,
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
  setExplore(patch: Partial<Explore>) {
    const e = this.explore as unknown as Record<string, unknown>;
    if (Object.entries(patch).every(([k, v]) => e[k] === v)) return;
    this.explore = { ...this.explore, ...patch };
    this.emit();
  }
  private uncut = false;
  /** The floor plan needs the storeys above out of the way; leaving it brings them back. */
  goto(camera: CameraId, patch: Partial<View> = {}) {
    const from = this.view.camera, auto: Partial<View> = {};
    if (camera === 'plan') { if (from !== 'plan') this.uncut = !this.view.hideAbove; auto.hideAbove = true; } else if (from === 'plan' && this.uncut) { auto.hideAbove = false; this.uncut = false; }
    this.setView({ ...auto, ...patch, camera, cameraNonce: this.view.cameraNonce + 1 });
  }
}

export const store = new Store();

export const useParam = <K extends keyof Params>(key: K): Params[K] =>
  useSyncExternalStore(store.subscribe, () => store.params[key]);
export const useParams = (): Params => useSyncExternalStore(store.subscribe, () => store.params);
export const useView = (): View => useSyncExternalStore(store.subscribe, () => store.view);
export const useStatus = (): Status => useSyncExternalStore(store.subscribe, () => store.status);
export const useExplore = (): Explore => useSyncExternalStore(store.subscribe, () => store.explore);
