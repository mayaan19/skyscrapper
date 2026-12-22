import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { INTERIOR_KEYS } from '../state/options';
import { GEOMETRY_KEYS, type Params } from '../state/params';
import { Interiors } from '../interior/manager';
import { store, type CameraId, type Quality, type View } from '../state/store';
import { buildTower, type Tower } from '../build/tower';
import { bounds, sdf } from '../core/poly';
import { clamp, lerp } from '../core/rng';
import { Atmosphere, type AtmosphereState } from './atmosphere';
import { shotFor } from './camera';
import { Explorer } from '../game/explorer';
import { MaterialLibrary } from './materials';
import { Post } from './post';
import { patchShadowChunks, shadowJitter, SunCascades } from './shadows';
import { Sky } from './sky';
import { TextureLab } from './textures';

const QUALITY: Record<Quality, { dpr: number; msaa: number; shadow: number; ao: number; half: boolean; acc: number }> = {
  performance: { dpr: 1, msaa: 2, shadow: 1536, ao: 8, half: true, acc: 16 },
  balanced: { dpr: 1.5, msaa: 4, shadow: 2048, ao: 12, half: true, acc: 40 },
  ultra: { dpr: 2, msaa: 4, shadow: 4096, ao: 18, half: false, acc: 72 },
};
const LIGHT_KEYS: (keyof Params)[] = ['time', 'sunAngle', 'interiorGlow', 'litRatio', 'fog', 'clouds', 'shadows', 'shadowSoft', 'exposure', 'seed', 'roofLight', 'entTint'];
const SDF_N = 96;
const DEG = Math.PI / 180;

const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export interface EngineOptions { manual?: boolean; textureSize?: number; skySize?: number; shadow?: number; dpr?: number; msaa?: number; probe?: number }

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 0.5, 9000);
  readonly lib: MaterialLibrary;
  tower: Tower | null = null;
  private lab: TextureLab;
  private atmosphere = new Atmosphere();
  private atmo: AtmosphereState | null = null;
  private atmoKey = '';
  private sky: Sky;
  private post: Post;
  private cascades: SunCascades;
  private orbit: OrbitControls;
  readonly walk: Explorer;
  private ground: THREE.Mesh;
  readonly interiors: Interiors;
  private probeRT: THREE.WebGLCubeRenderTarget[] = [];
  private probeCam: THREE.CubeCamera[] = [];
  private probeAt = new THREE.Vector3(1e9, 0, 0);
  private probeFace = -1;
  private probeFlip = 0;
  private probeZone = '';
  private spot = '';
  private probeCar = 0;
  private adapt = 1;
  private needRefurnish = false;
  private host: HTMLElement;
  private opts: EngineOptions;
  private p: Params = store.params;
  private v: View = store.view;
  private needBuild = true;
  private needLight = true;
  private needApply = true;
  private changedAt = 0;
  private raf = 0;
  private last = 0;
  private frameNo = 0;
  private moving = true;
  private tween: { t: number; dur: number; p0: THREE.Vector3; p1: THREE.Vector3; t0: THREE.Vector3; t1: THREE.Vector3; f0: number; f1: number; walk: boolean } | null = null;
  private fpsT = 0;
  private fpsN = 0;
  private scale = 1;
  private slow = 0;
  private w = 1;
  private h = 1;
  private ro: ResizeObserver;
  private unsub: () => void;
  private sdfTex: THREE.DataTexture;
  private levelTex: THREE.DataTexture;
  private plane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);
  private night = 0;
  private baseExposure = 1;

  constructor(host: HTMLElement, opts: EngineOptions = {}) {
    this.host = host;
    this.opts = opts;
    patchShadowChunks();
    const canvas = document.createElement('canvas');
    canvas.className = 'block h-full w-full touch-none outline-none';
    canvas.setAttribute('aria-label', '3D view of the generated skyscraper');
    canvas.tabIndex = 0;
    host.appendChild(canvas);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, powerPreference: 'high-performance' });
    const r = this.renderer;
    r.toneMapping = THREE.NoToneMapping;
    r.outputColorSpace = THREE.LinearSRGBColorSpace;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.localClippingEnabled = true;
    r.info.autoReset = false;
    this.lab = new TextureLab(r, opts.textureSize ?? 1024);
    this.lib = new MaterialLibrary(this.lab);
    this.sky = new Sky(r, opts.skySize ?? 1024);
    this.post = new Post(r);
    this.cascades = new SunCascades(opts.shadow ?? QUALITY[this.v.quality].shadow);
    this.interiors = new Interiors(this.lib);
    this.scene.add(this.cascades.group, this.sky.dome, this.interiors.group);
    for (let i = 0; i < 2; i++) { const t = new THREE.WebGLCubeRenderTarget(opts.probe ?? 128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); this.probeRT.push(t); this.probeCam.push(new THREE.CubeCamera(0.04, 1500, t)); }
    this.scene.matrixWorldAutoUpdate = true;

    this.sdfTex = new THREE.DataTexture(new Uint16Array(SDF_N * SDF_N * 2), SDF_N, SDF_N, THREE.RGFormat, THREE.HalfFloatType);
    this.sdfTex.minFilter = this.sdfTex.magFilter = THREE.LinearFilter;
    this.levelTex = new THREE.DataTexture(new Float32Array(256 * 4), 256, 1, THREE.RGBAFormat, THREE.FloatType);
    const sh = this.lib.shared;
    sh.tSdf.value = this.sdfTex; sh.tLevel.value = this.levelTex; sh.tAtmo.value = this.atmosphere.lut; sh.uSky.value = this.sky.cube.texture;
    this.sky.uniforms.tAtmo.value = this.atmosphere.lut;
    this.post.env.tAtmo.value = this.atmosphere.lut;

    // endless ground the base plate rests on
    const g = new THREE.CircleGeometry(6000, 96);
    g.rotateX(-Math.PI / 2);
    const pos = g.getAttribute('position') as THREE.BufferAttribute, n = pos.count;
    const uv = new Float32Array(n * 2), face = new Float32Array(n * 4), meta = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { uv[i * 2] = pos.getX(i); uv[i * 2 + 1] = pos.getZ(i); face.set([50, 50, 100, 100], i * 4); meta.set([-1, 0.3, 0, 0], i * 4); }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aFace', new THREE.BufferAttribute(face, 4)); g.setAttribute('aMeta', new THREE.BufferAttribute(meta, 4));
    this.ground = new THREE.Mesh(g, this.lib.get('ground', true));
    this.ground.position.y = -0.14;
    this.ground.receiveShadow = true;
    this.ground.frustumCulled = false;
    this.scene.add(this.ground);

    this.orbit = new OrbitControls(this.camera, canvas);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.075;
    this.orbit.maxPolarAngle = Math.PI * 0.86;
    this.orbit.minDistance = 1.5;
    this.orbit.maxDistance = 1400;
    this.orbit.screenSpacePanning = true;
    this.orbit.addEventListener('change', () => { this.moving = true; });
    this.orbit.addEventListener('start', () => { this.tween = null; });
    this.walk = new Explorer(this.camera, canvas, this.interiors, this.lib);
    this.scene.add(this.walk.group);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.unsub = store.subscribe(this.sync);
    this.resize();
    this.applyQuality();
    if (!opts.manual) this.raf = requestAnimationFrame(this.loop);
  }

  // ---- state -------------------------------------------------------------------
  private sync = () => {
    const p = store.params, v = store.view;
    if (p !== this.p) {
      const o = this.p;
      if (GEOMETRY_KEYS.some((k) => p[k] !== o[k])) { this.needBuild = true; this.changedAt = performance.now(); }
      if (INTERIOR_KEYS.some((k) => p[k] !== o[k])) this.needRefurnish = true;
      if (LIGHT_KEYS.some((k) => p[k] !== o[k])) this.needLight = true;
      this.p = p;
      this.needApply = true;
    }
    if (v !== this.v) {
      const o = this.v;
      this.v = v;
      if (v.quality !== o.quality) this.applyQuality();
      if (v.hideAbove !== o.hideAbove || v.section !== o.section || v.sectionPos !== o.sectionPos || v.showCeilings !== o.showCeilings || v.showFurniture !== o.showFurniture || (v.floor !== o.floor && v.hideAbove)) this.applyCuts();
      if (v.explore !== o.explore) { if (v.explore) this.startWalk(); else this.stopWalk(); }
      else if (v.cameraNonce !== o.cameraNonce) this.goto(v.camera, v.floor);
      // the floor also changes while someone walks upstairs; only a request from outside moves the visitor
      else if (v.floor !== o.floor && this.walk.enabled && this.tower && v.floor - 1 !== Math.min(this.walk.level, this.tower.massing.N - 1)) { if (this.walk.game) this.walk.goto(v.floor - 1); else this.goto('inside', v.floor); }
      if (v.fov !== o.fov) this.walk.refresh();
      this.moving = true;
    }
  };

  private applyQuality() {
    const q = QUALITY[this.v.quality], size = this.opts.shadow ?? q.shadow;
    for (const l of this.cascades.lights) {
      if (l.shadow.mapSize.x === size) continue;
      l.shadow.mapSize.set(size, size);
      l.shadow.map?.dispose();
      l.shadow.map = null;
    }
    this.cascades.invalidate();
    this.post.aoTaps = q.ao;
    if (this.post.halfAO !== q.half) { this.post.halfAO = q.half; this.w = 0; }
    this.resize();
  }

  private resize = () => {
    const q = QUALITY[this.v.quality];
    const dpr = (this.opts.dpr ?? Math.min(window.devicePixelRatio || 1, q.dpr)) * this.scale;
    const w = Math.max(2, Math.floor(this.host.clientWidth * dpr)), h = Math.max(2, Math.floor(this.host.clientHeight * dpr));
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    this.post.setSize(w, h, this.opts.msaa ?? q.msaa);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.moving = true;
  };

  // ---- building ------------------------------------------------------------------
  private rebuild() {
    this.needBuild = false;
    const first = !this.tower;
    const old = this.tower;
    const t = buildTower(this.p, this.lib);
    if (old) old.dispose();
    this.tower = t;
    this.scene.add(t.group, t.inner);
    t.group.updateMatrixWorld(true); t.inner.updateMatrixWorld(true);
    this.interiors.reset(t, this.p); this.probeAt.set(1e9, 0, 0); this.walk.attach(t, this.p);
    const m = t.massing, sh = this.lib.shared, S = m.site;

    // plan distance field for contact shading and daylight fall-off
    const b = bounds(m.base), pad = 14, x0 = b.x0 - pad, z0 = b.z0 - pad, size = Math.max(b.x1 - b.x0, b.z1 - b.z0) + pad * 2;
    const d = this.sdfTex.image.data as unknown as Uint16Array;
    for (let j = 0; j < SDF_N; j++) for (let i = 0; i < SDF_N; i++) {
      const x = x0 + ((i + 0.5) / SDF_N) * size, z = z0 + ((j + 0.5) / SDF_N) * size, o = (j * SDF_N + i) * 2;
      const a = sdf(m.towerBase, x, z);
      d[o] = THREE.DataUtils.toHalfFloat(a);
      d[o + 1] = THREE.DataUtils.toHalfFloat(m.podiumBase ? sdf(m.podiumBase, x, z) : a);
    }
    this.sdfTex.needsUpdate = true;
    sh.uSdfXf.value.set(x0, z0, 1 / size, m.podiumBase ? 1 : 0);
    sh.uPivot.value.set(m.pivot[0], m.pivot[1]);
    const lv = this.levelTex.image.data as Float32Array;
    for (let i = 0; i < 256; i++) {
      const L = m.levels[Math.min(i, m.N - 1)];
      lv.set([L.sB, L.rB, L.tier.podium ? 0 : L.tier.inset, L.tier.podium ? 1 : 0], i * 4);
    }
    this.levelTex.needsUpdate = true;
    sh.uLobby.value.set(t.spec.lobbyRecess, t.soffitY, m.levels[0].y0, this.night);
    sh.uPlate.value.set(S.half, 0, 0, 0);
    sh.uPad.value.set(m.levels[m.N - 1].core.x, m.levels[m.N - 1].core.z, Math.max(4.6, Math.min(9.5, sdf(m.roof, m.levels[m.N - 1].core.x, m.levels[m.N - 1].core.z) - Math.abs(t.spec.wIn) - 1.6)), 0);
    this.cascades.setBounds(new THREE.Box3(new THREE.Vector3(-S.half, -0.5, -S.half), new THREE.Vector3(S.half, t.tip, S.half)));
    this.needLight = true;
    this.applyCuts();
    store.setStatus({
      height: m.topY + this.p.parapet, tip: t.tip, floors: m.N, gfa: m.gfa, tris: Math.round(t.tris), buildMs: Math.round(t.buildMs),
      podiumFloors: m.nPodium + 1, ready: true, types: this.interiors.types, furnished: 0, lifts: m.sys.shafts.length, stairs: m.sys.wells.length, roofDeck: m.roofAccess,
    });
    const spot = `${m.entrance.x.toFixed(0)} ${m.entrance.z.toFixed(0)} ${this.v.camera === 'roof' ? m.topY.toFixed(0) : ''}`;
    if (first) this.goto(this.v.camera, this.v.floor, 0);
    // viewpoints that belong to the entrance or the roof follow when those move
    else if (!this.walk.enabled && spot !== this.spot && ['approach', 'entrance', 'street', 'roof'].includes(this.v.camera)) this.goto(this.v.camera, this.v.floor, 0.7);
    this.spot = spot;
    this.moving = true;
  }

  private applyCuts() {
    const t = this.tower;
    if (!t) return;
    const at = this.v.hideAbove ? clamp(this.v.floor - 1, 0, t.massing.N - 1) : null;
    t.cut(at); this.interiors.cut(at, this.v.showCeilings, this.v.showFurniture);
    if (this.walk.lifts) { this.walk.lifts.cut(at); this.walk.lifts.showAll = this.v.section || this.v.hideAbove; }
    if (this.v.section) {
      const r = Math.max(...t.massing.base.map((q) => Math.abs(q[0])));
      this.plane.set(new THREE.Vector3(-1, 0, 0), this.v.sectionPos * r + 0.013);
      this.lib.setSection([this.plane]);
    } else this.lib.setSection(null);
    this.cascades.invalidate();
    this.moving = true;
  }

  // ---- light -------------------------------------------------------------------------
  private relight() {
    this.needLight = false;
    const p = this.p, sh = this.lib.shared;
    const el = 58 * DEG * Math.sin((Math.PI * (p.time - 6)) / 12);
    const az = (100 - ((p.time - 6) / 12) * 200 + p.sunAngle) * DEG;
    const sun = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    const key = `${el.toFixed(4)}|${p.fog.toFixed(2)}`;
    if (key !== this.atmoKey || !this.atmo) { this.atmo = this.atmosphere.update(el, p.fog); this.atmoKey = key; }
    const A = this.atmo;
    const night = THREE.MathUtils.smoothstep(-el / DEG, -5, 5.5);
    this.night = night;
    const day = el > 0.4 * DEG;
    const dir = day ? sun : this.sky.uniforms.uMoonDir.value;
    const col = day ? A.sun.clone() : new THREE.Color(0.5, 0.62, 0.95).multiplyScalar(0.05 * night);
    const irr = A.irradiance.clone().add(new THREE.Color(0.016, 0.021, 0.036).multiplyScalar(night));
    this.cascades.setSun(dir, col, 1, p.shadowSoft, p.shadows);
    const u = this.sky.uniforms;
    u.uSunDir.value.copy(sun); u.uSunCol.value.copy(A.sun); u.uSkyIrr.value.copy(A.irradiance);
    u.uSkyP.value.set(p.clouds, (p.seed % 211) * 0.37 + 4, night, p.fog * p.fog * 0.95 + 0.05);
    this.scene.environment = this.sky.refresh();

    sh.uSunDir.value.copy(dir); sh.uSunCol.value.copy(col); sh.uSkyIrr.value.copy(irr);
    const glow = p.interiorGlow;
    sh.uGlowP.value.set(glow * lerp(0.13, 1.15, night), p.litRatio, (p.seed % 97) + 0.5, glow * lerp(0.2, 0.92, night));
    sh.uLobby.value.w = night;
    sh.uLampN.value = 0;
    sh.uInt.value.set(glow * lerp(0.62, 0.95, night), 1.15, glow * lerp(2.6, 3.6, night), 0.8);
    this.probeAt.set(1e9, 0, 0);
    sh.uRoom.value.copy(irr).multiplyScalar(0.05).add(new THREE.Color(1, 0.88, 0.72).multiplyScalar(0.2 * glow * night));
    const E = col.clone().multiplyScalar(Math.max(0, dir.y)).add(irr);
    const lum = E.r * 0.3 + E.g * 0.59 + E.b * 0.11;
    sh.uGroundCol.value.setRGB(0.3 * E.r, 0.302 * E.g, 0.306 * E.b).multiplyScalar(0.3183);
    this.lib.setEmissive('downlight', new THREE.Color(1, 0.82, 0.58).multiplyScalar(glow * (0.9 + 9 * night)));
    this.lib.setEmissive('lampGlow', new THREE.Color(1, 0.8, 0.55).multiplyScalar(0.25 + 13 * night));
    this.lib.setEmissive('stripGlow', new THREE.Color(1, 0.88, 0.7).multiplyScalar(1.2 + 7 * night));
    this.lib.setEmissive('crownGlow', new THREE.Color(1, 0.86, 0.66).multiplyScalar(p.roofLight * (0.12 + 3.4 * night)));
    this.lib.setEmissive('redLight', new THREE.Color(1, 0.06, 0.03).multiplyScalar(0.5 + 12 * night));
    this.lib.setEmissive('padLight', new THREE.Color(0.08, 1, 0.42).multiplyScalar(0.12 + 5 * night));

    const e = this.post.env;
    e.uSunDir.value.copy(sun);
    e.uFog.value.set(p.fog * p.fog * 0.0062 + 0.00005, 0.0075, night, 0.055 + 0.05 * night);
    e.uFogNight.value.setRGB(0.02, 0.021, 0.026).multiplyScalar(night);
    // slow auto exposure that still lets dusk and night stay dark
    this.baseExposure = p.exposure * clamp(0.6 * Math.pow(3.9 / Math.max(lum, 0.03), 0.42), 0.5, 2.1);
    e.uExposure.value = this.baseExposure * this.adapt;
    this.moving = true;
  }

  // ---- camera --------------------------------------------------------------------------
  goto(id: CameraId, floor: number, dur = 1.25) {
    if (!this.tower) return;
    const W = this.walk.world, y = W?.floorY(clamp(floor - 1, 0, this.tower.massing.N - 1)) ?? 0;
    const s = shotFor(id, this.tower, floor, this.camera.aspect, W ? (x, z, r) => W.free(x, z, y, 1.75, [], r) : undefined);
    // a flight through walls and floors helps nobody: views inside the building switch at once
    const cut = dur === 0 || s.walk || this.walk.enabled;
    this.walk.end();
    if (cut) { this.tween = null; this.place(s.pos, s.target, s.fov, s.walk); return; }
    const t0 = this.orbit.target.clone();
    this.orbit.enabled = false;
    this.tween = { t: 0, dur, p0: this.camera.position.clone(), p1: s.pos, t0, t1: s.target, f0: this.camera.fov, f1: s.fov, walk: s.walk };
  }
  /** Free camera placement, also used by the automated checks. */
  place(pos: THREE.Vector3, target: THREE.Vector3, fov: number, walk = false) {
    this.camera.position.copy(pos);
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.orbit.target.copy(target);
    this.orbit.enabled = !walk;
    this.camera.lookAt(target);
    if (walk && this.tower) this.walk.begin(pos, target, clamp(store.view.floor - 1, 0, this.tower.massing.N - 1));
    else this.orbit.update();
    this.moving = true;
  }

  /** First-person walk. Runs inside the click that asked for it, as pointer lock requires. */
  private startWalk() { this.tween = null; this.orbit.enabled = false; this.walk.play('here'); this.moving = true; }
  private stopWalk() { const i = this.v.floor; this.walk.stop(); this.goto(this.v.camera, i, 0); }

  private clip() {
    const c = this.camera, t = this.tower;
    let near = 0.5;
    if (this.walk.enabled) near = this.walk.zone === 'outside' || this.walk.zone === 'roof' ? 0.14 : 0.05;
    else if (t && this.v.hideAbove && c.position.y > t.massing.levels[clamp(this.v.floor - 1, 0, t.massing.N - 1)].y1 + 4 && this.v.camera === 'plan') near = (c.position.y - t.massing.levels[clamp(this.v.floor - 1, 0, t.massing.N - 1)].y1) * 0.6;
    else if (t) {
      const p = c.position, S = t.massing.site;
      const out = Math.max(0, -sdf(t.massing.base, p.x, p.z)), above = Math.max(0, p.y - t.tip);
      const wall = Math.hypot(out, above), site = Math.hypot(Math.max(0, Math.abs(p.x) - S.half), Math.max(0, Math.abs(p.z) - S.half), Math.max(0, p.y - 7));
      near = clamp(Math.min(wall, site > 0 ? site + 1 : Math.max(p.y, 0.6)) * 0.14, 0.08, 9);
    }
    if (Math.abs(near - c.near) > c.near * 0.05) { c.near = near; c.updateProjectionMatrix(); }
    c.far = 9000;
  }

  // ---- frame -----------------------------------------------------------------------------
  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.tick(dt, now);
  };

  private tick(dt: number, now: number) {
    // heavy towers wait for a short pause while a slider is dragged, light ones rebuild every frame
    const heavy = (this.tower?.buildMs ?? 0) > 90;
    if (this.needBuild && (!this.tower || !heavy || now - this.changedAt > 90)) this.rebuild();
    if (!this.tower) return;
    if (this.needApply) { this.needApply = false; this.lib.apply(this.p); this.walk.tune(this.p); this.moving = true; }
    if (this.needLight) this.relight();
    if (this.needRefurnish) { this.needRefurnish = false; this.interiors.reset(this.tower, this.p); this.walk.refurnish(this.p); this.applyCuts(); this.probeAt.set(1e9, 0, 0); store.setStatus({ types: this.interiors.types }); }
    this.stream(this.opts.manual ? 1e9 : 7);

    if (this.tween) {
      const q = this.tween;
      q.t = Math.min(1, q.t + dt / q.dur);
      const k = q.t < 0.5 ? 4 * q.t ** 3 : 1 - (-2 * q.t + 2) ** 3 / 2;
      this.camera.position.lerpVectors(q.p0, q.p1, k);
      this.orbit.target.lerpVectors(q.t0, q.t1, k);
      this.camera.fov = lerp(q.f0, q.f1, k);
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(this.orbit.target);
      this.moving = true;
      if (q.t >= 1) { this.tween = null; this.place(q.p1, q.t1, q.f1, q.walk); }
    } else if (this.walk.enabled) {
      this.walk.update(dt);
      if (this.walk.changed) { this.walk.changed = false; this.moving = true; }
    } else {
      this.walk.update(dt);
      this.orbit.autoRotate = this.v.autoRotate;
      this.orbit.autoRotateSpeed = 0.55;
      this.orbit.update(dt);
      if (this.v.autoRotate) this.moving = true;
      if (this.camera.position.y < 0.35) { this.camera.position.y = 0.35; this.camera.lookAt(this.orbit.target); }
    }
    this.resize();
    const moving = this.moving;
    this.moving = false;
    const max = QUALITY[this.v.quality].acc;
    if (!moving && this.post.samples >= max) { this.fpsN = 0; this.fpsT = now; return; }
    this.draw(moving);

    this.fpsN++;
    if (now - this.fpsT > 700) {
      const fps = (this.fpsN * 1000) / (now - this.fpsT);
      this.fpsT = now; this.fpsN = 0;
      const i = this.renderer.info.render;
      store.setStatus({ fps: Math.round(fps), draws: i.calls, tris: i.triangles });
      // drop internal resolution only while navigating on slow machines, restore when at rest
      if (!this.opts.manual) {
        if (moving && fps < 24) this.slow++; else if (!moving || fps > 50) this.slow = Math.max(0, this.slow - 1);
        const s = moving && this.slow > 1 ? (this.slow > 3 ? 0.55 : 0.75) : this.slow > 1 ? this.scale : 1;
        if (s !== this.scale) { this.scale = s; this.resize(); }
      }
    }
    if (!moving && this.scale < 1) { this.scale = 1; this.resize(); }
  }

  /** Keeps detailed floors around the point of interest and furnishes the rest of the tower in the background. */
  private stream(ms: number) {
    const t = this.tower!, m = t.massing, c = this.camera.position, N = m.N;
    const floorAt = (y: number) => { let i = 0; while (i < N - 1 && m.levels[i].y1 <= y) i++; return i; };
    let want: number[] = [], inside = false;
    const w = this.walk, wl = Math.min(w.level, N - 1);
    if (w.enabled) {
      inside = w.zone !== 'outside' && w.zone !== 'roof' && w.level < N;
      // a moving lift prepares its destination, the stairs show the storeys above and below
      want = w.zone === 'outside' ? [0, 1] : w.car ? [w.car.moving ? w.car.to : wl] : w.zone === 'stairs' ? [wl, wl + 1, wl - 1] : [wl];
    } else {
      const near = -sdf(m.base, c.x, c.z), f = floorAt(clamp(c.y + (this.orbit.target.y - c.y) * 0.25, 0, m.topY - 0.1));
      if (this.v.hideAbove) want.push(clamp(this.v.floor - 1, 0, N - 1));
      if (near < 30 && c.y < t.tip + 10) want.push(f, f + 1, f - 1, f + 2);
      if (this.v.section) { const g = floorAt(clamp(this.orbit.target.y, 0, m.topY - 0.1)); want.push(g, g + 1, g - 1, g - 2); }
    }
    if (this.interiors.want(want, this.opts.manual ? 4 : 1)) { this.moving = true; this.cascades.invalidate(); this.probeAt.set(1e9, 0, 0); }
    t.inner.visible = inside || ((this.v.hideAbove || this.v.section) && this.p.stairShow) || c.y > m.topY - 2 || (c.y < 16 && -sdf(m.base, c.x, c.z) < 34);
    // wings of L, U and T plans look at each other through the glass
    this.interiors.setFar(!inside || ['L', 'U', 'T'].includes(this.p.shape));
    const was = this.interiors.furnished;
    if (this.interiors.step(ms) || this.interiors.furnished !== was) { this.moving = true; store.setStatus({ furnished: this.interiors.furnished }); }
    // eyes adapt to rooms that are darker than the street
    const to = inside ? lerp(1.75, 1.12, this.night) : 1;
    if (Math.abs(to - this.adapt) > 0.004) { this.adapt = this.opts.manual ? to : this.adapt + (to - this.adapt) * 0.06; this.post.env.uExposure.value = this.baseExposure * this.adapt; this.moving = true; }
    this.probe(inside);
  }

  /** Reflection probe of the current room, refreshed one or two cube faces per frame while walking. */
  private probe(inside: boolean) {
    const sh = this.lib.shared, c = this.camera.position, w = this.walk, lv = Math.min(w.level, this.tower!.massing.N - 1), zone = w.car ? 'cabin' : w.zone;
    // the room a passenger sees mirrored travels with the lift
    if (w.car && this.probeZone === 'cabin') { const d = w.car.y - this.probeCar; if (d) { sh.uProbeP.value.y += d; sh.uProbeMin.value.y += d; sh.uProbeMax.value.y += d; this.probeAt.y += d; } this.probeCar = w.car.y; }
    if (zone !== this.probeZone) { this.probeZone = zone; this.probeCar = w.car?.y ?? 0; this.probeAt.set(1e9, 0, 0); }
    if (!inside) { if (sh.uProbeP.value.w) { sh.uProbeP.value.w = 0; this.probeAt.set(1e9, 0, 0); this.probeFace = -1; } return; }
    if (this.probeFace < 0) { if (this.probeAt.distanceTo(c) < 1.5) return; this.probeFace = 0; this.probeAt.copy(c); this.probeCam[this.probeFlip].position.copy(c); }
    const cube = this.probeCam[this.probeFlip], rt = this.probeRT[this.probeFlip], r = this.renderer;
    if (cube.coordinateSystem !== r.coordinateSystem) { cube.coordinateSystem = r.coordinateSystem; cube.updateCoordinateSystem(); }
    cube.updateMatrixWorld(true);
    const keep = sh.uProbeP.value.w; sh.uProbeP.value.w = 0;
    const n = this.opts.manual ? 6 : 2;
    for (let k = 0; k < n && this.probeFace < 6; k++, this.probeFace++) { rt.texture.generateMipmaps = this.probeFace === 5; r.setRenderTarget(rt, this.probeFace); r.clear(); r.render(this.scene, cube.children[this.probeFace] as THREE.PerspectiveCamera); }
    r.setRenderTarget(null); sh.uProbeP.value.w = keep;
    if (this.probeFace < 6) return;
    this.probeFace = -1; this.probeFlip = 1 - this.probeFlip;
    sh.uProbe.value = rt.texture; sh.uProbeP.value.set(this.probeAt.x, this.probeAt.y, this.probeAt.z, 1);
    // room extent for the parallax correction, measured with rays through the floor plan
    const i = lv, s = this.tower!.massing.sys;
    if (w.car) { const q = w.car, a = q.cz - q.s.out * q.back, b = q.cz - q.s.out * 0.42; sh.uProbeMin.value.set(q.cx - q.half, q.y, Math.min(a, b)); sh.uProbeMax.value.set(q.cx + q.half, q.y + 2.42, Math.max(a, b)); this.moving = true; return; }
    const well = w.zone === 'stairs' ? s.wells.find((q) => c.x > s.x + q.x0 && c.x < s.x + q.x1 && c.z > s.z + q.z0 && c.z < s.z + q.z1) : undefined;
    if (well) { sh.uProbeMin.value.set(s.x + well.x0, c.y - 3.4, s.z + well.z0); sh.uProbeMax.value.set(s.x + well.x1, c.y + 2.6, s.z + well.z1); this.moving = true; return; }
    const pl = this.interiors.plan(i), ray = (dx: number, dz: number) => { let d = 0.3; for (; d < 40; d += 0.25) { const x = c.x + dx * d, z = c.z + dz * d; if (pl.inside(x, z) < 0 || pl.walls.some((w) => { const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), tx = (w.b[0] - w.a[0]) / L, tz = (w.b[1] - w.a[1]) / L, u = (x - w.a[0]) * tx + (z - w.a[1]) * tz; return u > 0 && u < L && Math.abs((x - w.a[0]) * -tz + (z - w.a[1]) * tx) < 0.16; }) || pl.core.walls.some((w) => x - pl.cx > w.x0 && x - pl.cx < w.x1 && z - pl.cz > w.z0 && z - pl.cz < w.z1)) break; } return d; };
    const y = this.interiors.baseY(i); sh.uProbeMin.value.set(c.x - ray(-1, 0), y, c.z - ray(0, -1)); sh.uProbeMax.value.set(c.x + ray(1, 0), y + pl.ceilH, c.z + ray(0, 1));
    this.moving = true;
  }

  private draw(moving: boolean) {
    this.clip();
    const look = this.walk.enabled ? this.camera.position.clone().add(this.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(12)) : this.orbit.target;
    if (this.cascades.update(this.camera, look)) moving = true;
    if (moving) this.post.samples = 0;
    const n = this.post.samples;
    shadowJitter.value = moving ? 0 : (n % 64) + 1;
    if (!moving && n > 0) this.camera.setViewOffset(this.w, this.h, halton(n, 2) - 0.5, halton(n, 3) - 0.5, this.w, this.h);
    else this.camera.clearViewOffset();
    this.renderer.info.reset();
    this.renderer.setRenderTarget(this.post.hdr);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    this.post.run(this.camera, n, !moving);
    this.camera.clearViewOffset();
    this.frameNo++;
  }

  /** Deterministic stepping for automated screenshots. */
  step(frames: number) {
    const now = performance.now() + 1e6;
    this.sync();
    this.changedAt = -1e9;
    if (this.tween) this.tween.t = 1;
    this.tick(0.016, now);
    for (let i = 1; i < frames; i++) { this.moving = false; this.draw(false); }
  }
  /** Runs the walk without drawing, for automated checks of movement, doors and lifts. */
  simulate(seconds: number, dt = 1 / 60) { this.sync(); for (let t = 0; t < seconds; t += dt) this.walk.update(dt); }
  get info() { return { frames: this.frameNo, size: [this.w, this.h], ...this.renderer.info.render, near: this.camera.near }; }

  async exportGLB() {
    if (!this.tower) return;
    const { exportTower } = await import('./export');
    await exportTower(this.tower, this.lib, this.lab, this.p, this.walk.entry ? [this.walk.entry.group] : []);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.unsub(); this.ro.disconnect(); this.orbit.dispose(); this.walk.dispose();
    this.interiors.dispose(); this.probeRT.forEach((t) => t.dispose()); this.tower?.dispose(); this.post.dispose(); this.sky.dispose(); this.lab.dispose(); this.cascades.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
