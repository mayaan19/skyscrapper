import * as THREE from 'three';
import type { Params, PlazaId } from '../state/params';
import type { MaterialSource } from '../build/tower';
import { K_COMMON, K_SCENE, SURF_FRAG, SURF_FRAG_PARS, SURF_LIT, SURF_VERT, SURF_VERT_PARS } from './glsl';
import { shadowJitter } from './shadows';
import { graffitiAtlas, type TexId, type TextureLab } from './textures';

type ColorRef = 'frame' | 'panel' | 'stone' | 'glass';

interface Cfg {
  color: string;
  ref?: ColorRef;
  /** multiplies the referenced colour */
  gain?: number;
  tex: TexId;
  nrm?: number;
  rough: number;
  metal?: number;
  contrast?: number;
  kind?: number;
  /** panel w, h, joint width, running bond */
  joint?: [number, number, number, number];
  /** fitted to the part, joint darkness, expansion joint spacing */
  jointFit?: boolean;
  jointDark?: number;
  expansion?: number;
  bevel?: number;
  /** scratches, dirt, rust, chips */
  wear?: [number, number, number, number];
  vari?: number;
  interior?: 0 | 1 | 2 | 3;
  emis?: 0 | 1 | 2;
  mis?: number;
  metalScratch?: number;
  side?: THREE.Side;
  cast?: boolean;
  blind?: boolean;
}

/** Physically plausible starting points; colours marked `ref` follow the facade colour pickers. */
const CFG: Record<string, Cfg> = {
  panel: { color: '#888', ref: 'panel', tex: 'paint', nrm: 1, rough: 0.46, metal: 0.42, bevel: 0.006, wear: [1, 1, 0.8, 0], vari: 1, mis: 1, metalScratch: 1, joint: [1.5, 1.3, 0.012, 0], jointFit: true, jointDark: 0.72 },
  fin: { color: '#ddd', ref: 'panel', tex: 'paint', nrm: 0.8, rough: 0.5, metal: 0.15, bevel: 0, wear: [1, 0.9, 0.5, 0], vari: 0.5, metalScratch: 1 },
  frame: { color: '#999', ref: 'frame', tex: 'paint', nrm: 0.5, rough: 0.42, metal: 0.78, bevel: 0.005, wear: [0.8, 0.8, 0.8, 0], vari: 0.25, metalScratch: 1 },
  trim: { color: '#3c4043', tex: 'paint', nrm: 0.5, rough: 0.5, metal: 0.55, bevel: 0.005, wear: [0.7, 0.8, 0.8, 0], vari: 0.2, metalScratch: 1 },
  stone: { color: '#ccc', ref: 'stone', tex: 'limestone', nrm: 1, rough: 0.92, bevel: 0.008, joint: [1.3, 0.66, 0.009, 0], jointFit: true, jointDark: 0.5, wear: [0.8, 1, 0.5, 1], vari: 0.8, mis: 0.15 },
  concrete: { color: '#aaa', ref: 'stone', tex: 'boards', nrm: 1, rough: 0.98, bevel: 0.012, joint: [2.4, 2.4, 0.012, 0], jointFit: true, jointDark: 0.42, wear: [0.7, 1.1, 0.9, 1], vari: 0.5 },
  deco: { color: '#765', ref: 'panel', tex: 'brushed', nrm: 0.7, rough: 0.5, metal: 0.85, bevel: 0.006, wear: [1, 1, 0.7, 0], vari: 0.5, metalScratch: 1 },
  coping: { color: '#9a9fa2', tex: 'paint', nrm: 1, rough: 0.44, metal: 0.72, bevel: 0.006, wear: [0.9, 0.7, 0.8, 0], vari: 0.4, metalScratch: 1, joint: [2.4, 9, 0.008, 0], jointDark: 0.5 },
  flash: { color: '#a5a9ab', tex: 'brushed', nrm: 0.8, rough: 0.55, metal: 0.8, bevel: 0.004, wear: [0.8, 0.8, 0.8, 0], vari: 0.4, metalScratch: 1 },
  brace: { color: '#ccc', ref: 'frame', gain: 1.12, tex: 'paint', nrm: 0.8, rough: 0.44, metal: 0.22, wear: [1, 0.9, 1, 0], vari: 0.25, metalScratch: 1 },
  steel: { color: '#b4b8ba', tex: 'brushed', nrm: 0.6, rough: 0.36, metal: 0.95, bevel: 0.004, wear: [1, 0.6, 0.6, 0], vari: 0.2, metalScratch: 1 },
  pole: { color: '#4a4e51', tex: 'paint', nrm: 0.6, rough: 0.5, metal: 0.5, bevel: 0.004, wear: [1, 0.6, 0.7, 0], metalScratch: 1 },
  mast: { color: '#c8cbcc', tex: 'paint', rough: 0.55, metal: 0.5, wear: [0.4, 0.6, 1, 0], metalScratch: 1 },
  spire: { color: '#c3c7c9', tex: 'brushed', nrm: 0.8, rough: 0.42, metal: 0.88, wear: [0.6, 0.6, 0.6, 0], metalScratch: 1 },
  canopy: { color: '#5c6266', tex: 'paint', nrm: 0.8, rough: 0.42, metal: 0.7, bevel: 0.007, wear: [1, 0.7, 0.6, 0], vari: 0.3, metalScratch: 1, joint: [1.6, 9, 0.006, 0], jointDark: 0.5 },
  // structure and rooms
  floor: { color: '#a19e98', tex: 'screed', nrm: 0.8, rough: 0.82, interior: 1, joint: [6, 6, 0.006, 0], jointDark: 0.3 },
  slab: { color: '#9b9891', tex: 'concrete', rough: 1, interior: 1 },
  ceiling: { color: '#c4c1ba', tex: 'concrete', rough: 1, interior: 1, joint: [2.44, 1.22, 0.006, 0], jointDark: 0.2, cast: true },
  beam: { color: '#bfbcb5', tex: 'concrete', rough: 1, interior: 1, bevel: 0.012 },
  column: { color: '#b9b6af', tex: 'concrete', rough: 1, interior: 1, bevel: 0.016 },
  core: { color: '#bcb9b2', tex: 'concrete', rough: 1, interior: 1, bevel: 0.01, joint: [2.44, 1.22, 0.007, 0], jointDark: 0.26 },
  liner: { color: '#c3c4c1', tex: 'paint', rough: 0.75, interior: 1, cast: false },
  luminaire: { color: '#e8e9e6', tex: 'paint', rough: 0.6, interior: 1, emis: 1, cast: false },
  blind: { color: '#cfcdc6', tex: 'paint', rough: 1, interior: 1, kind: 9, cast: false, blind: true, side: THREE.DoubleSide },
  // lobby
  lobbyFloor: { color: '#c9c3b8', tex: 'travertine', nrm: 0.5, rough: 0.42, interior: 2, joint: [1.2, 0.6, 0.004, 0.5], jointDark: 0.4, vari: 0.5 },
  coreLobby: { color: '#b7a893', tex: 'travertine', nrm: 0.7, rough: 0.62, interior: 2, bevel: 0.006, joint: [1.5, 0.75, 0.006, 0], jointDark: 0.5, vari: 0.6 },
  soffit: { color: '#d6d5d0', tex: 'paint', nrm: 0.8, rough: 0.66, metal: 0.1, interior: 3, joint: [1.8, 0.6, 0.014, 0], jointDark: 0.62, vari: 0.3 },
  colClad: { color: '#c6c5c0', tex: 'granite', nrm: 0.8, rough: 0.62, bevel: 0.006, joint: [1.2, 1.45, 0.008, 0], jointFit: true, jointDark: 0.6, wear: [1, 0.8, 0.4, 0.6], vari: 0.5 },
  skirt: { color: '#4a4b4c', tex: 'granite', nrm: 0.8, rough: 0.58, bevel: 0.006, wear: [1, 1, 0.3, 1], vari: 0.4 },
  mat: { color: '#2b2c2d', tex: 'asphalt', nrm: 0.8, rough: 1, contrast: 0.4, wear: [0, 0.6, 0, 0] },
  // site
  plinth: { color: '#aaa59b', tex: 'granite', nrm: 1, rough: 1.05, bevel: 0.008, joint: [1.2, 0.6, 0.006, 0.5], jointDark: 0.5, wear: [0.8, 1, 0.3, 1], vari: 0.55 },
  ramp: { color: '#a5a199', tex: 'paver', nrm: 1, rough: 1, bevel: 0.008, wear: [0.7, 1, 0.3, 1] },
  nosing: { color: '#2e3032', tex: 'asphalt', rough: 1, contrast: 0.5, wear: [0.5, 0.5, 0, 0], cast: false },
  plaza: { color: '#b4afa5', tex: 'granite', nrm: 1, rough: 1.12, joint: [0.9, 0.6, 0.006, 0.5], jointDark: 0.55, expansion: 9, wear: [0.4, 1, 0, 0], vari: 0.9 },
  terrace: { color: '#b2aea6', tex: 'paver', nrm: 1, rough: 1, joint: [0.6, 0.6, 0.008, 0], jointDark: 0.6, wear: [0.2, 0.8, 0, 0], vari: 0.6 },
  sidewalk: { color: '#a9a59d', tex: 'paver', nrm: 1, rough: 1, joint: [1.5, 1.5, 0.01, 0], jointDark: 0.52, expansion: 6, wear: [0.5, 1, 0, 0], vari: 0.6 },
  curb: { color: '#a3a09a', tex: 'granite', nrm: 1.2, rough: 1.15, bevel: 0.012, wear: [1, 1, 0.2, 1], vari: 0.5 },
  gutter: { color: '#8b8983', tex: 'paver', nrm: 1, rough: 1, joint: [3, 9, 0.01, 0], jointDark: 0.5, wear: [0.3, 1.2, 0, 0], vari: 0.4 },
  asphalt: { color: '#4b4c4d', tex: 'asphalt', nrm: 1.1, rough: 1.02, wear: [0.2, 0.7, 0, 0] },
  paint: { color: '#d9d8d2', tex: 'asphalt', nrm: 0.8, rough: 0.86, contrast: 0.42, wear: [0.6, 0.8, 0, 0], cast: false },
  tactile: { color: '#b7a67c', tex: 'paver', rough: 1, joint: [0.4, 0.4, 0.006, 0], jointDark: 0.5, wear: [0.4, 0.9, 0, 0], vari: 0.4, cast: false },
  channel: { color: '#1b1c1d', tex: 'concrete', rough: 1 },
  plate: { color: '#6d7073', tex: 'concrete', rough: 0.9, bevel: 0.02 },
  planter: { color: '#8d8a84', tex: 'granite', nrm: 1, rough: 0.95, bevel: 0.01, joint: [1.7, 0.6, 0.006, 0], jointFit: true, jointDark: 0.5, wear: [1, 1, 0.3, 1], vari: 0.4 },
  soil: { color: '#33271d', tex: 'gravel', nrm: 1.2, rough: 1.1, contrast: 0.8 },
  wood: { color: '#93704a', tex: 'wood', nrm: 1, rough: 0.95, bevel: 0.006, kind: 11, wear: [1, 0.7, 0, 0.6], vari: 0.4 },
  tankWood: { color: '#7d6248', tex: 'wood', nrm: 1.2, rough: 1.15, kind: 11, wear: [0.6, 1.3, 0.6, 0], vari: 0.7 },
  bark: { color: '#6b5a48', tex: 'wood', nrm: 2, rough: 1.4 },
  leaf: { color: '#ffffff', tex: 'paint', nrm: 0, rough: 0.7, kind: 10, side: THREE.DoubleSide },
  shrubCore: { color: '#141d0b', tex: 'gravel', nrm: 1, rough: 1.1 },
  // roof
  roofing: { color: '#8d8c88', tex: 'gravel', nrm: 1, rough: 1.1, wear: [0, 0.8, 0, 0] },
  metalRoof: { color: '#7f8a8c', tex: 'paint', nrm: 1.2, rough: 0.5, metal: 0.62, wear: [0.5, 0.8, 0.7, 0], vari: 0.3, metalScratch: 1 },
  plant: { color: '#b3b7b7', tex: 'paint', nrm: 1, rough: 0.62, metal: 0.35, bevel: 0.007, wear: [0.8, 1, 1, 0], vari: 0.5, metalScratch: 1, joint: [1.25, 1.1, 0.006, 0], jointFit: true, jointDark: 0.4 },
  plantDark: { color: '#26282a', tex: 'paint', rough: 0.8, metal: 0.3 },
  helipad: { color: '#ffffff', tex: 'paver', nrm: 1, rough: 0.95, kind: 12, wear: [0, 0.8, 0, 0] },
  // lights
  downlight: { color: '#f4efe4', tex: 'paint', rough: 0.6, emis: 2, cast: false },
  lampGlow: { color: '#f4f1e8', tex: 'paint', rough: 0.6, emis: 2, cast: false },
  redLight: { color: '#7c1a14', tex: 'paint', rough: 0.4, emis: 2, cast: false },
  padLight: { color: '#1d6e46', tex: 'paint', rough: 0.4, emis: 2, cast: false },
  ground: { color: '#85878a', tex: 'concrete', nrm: 0.4, rough: 1.1, kind: 13, contrast: 0.5, cast: false },
};

const PLAZA: Record<PlazaId, Partial<Cfg>> = {
  granite: { color: '#b0aba2', tex: 'granite', joint: [0.9, 0.6, 0.006, 0.5], rough: 1.12, vari: 0.9 },
  concrete: { color: '#b1aea7', tex: 'paver', joint: [1.2, 1.2, 0.009, 0], rough: 1, vari: 0.7 },
  travertine: { color: '#cabfa9', tex: 'travertine', joint: [1.2, 0.6, 0.005, 0.5], rough: 1.05, vari: 0.7 },
  basalt: { color: '#66686a', tex: 'basalt', joint: [0.8, 0.4, 0.005, 0.5], rough: 1, vari: 1 },
};

const v4 = (a = 0, b = 0, c = 0, d = 0) => new THREE.Vector4(a, b, c, d);
const lin = (hex: string) => new THREE.Color(hex);

export type Shared = ReturnType<typeof makeShared>;
export function makeShared(lab: TextureLab) {
  return {
    tNoise: { value: lab.noise as THREE.Texture },
    tSdf: { value: null as THREE.Texture | null },
    tLevel: { value: null as THREE.Texture | null },
    tAtmo: { value: null as THREE.Texture | null },
    uSdfXf: { value: v4(0, 0, 1, 0) },
    uPivot: { value: new THREE.Vector2() },
    uScr: { value: v4() }, uScr2: { value: v4() }, uDirt: { value: v4() }, uImp: { value: v4() }, uWin: { value: v4() },
    uGlowP: { value: v4() },
    uGlassT: { value: new THREE.Color(0.6, 0.65, 0.65) },
    uLobby: { value: v4(2.4, 7, 0.45, 0) },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunCol: { value: new THREE.Color() },
    uSkyIrr: { value: new THREE.Color() },
    uLamps: { value: Array.from({ length: 16 }, () => v4()) },
    uLampN: { value: 0 },
    uLampCol: { value: new THREE.Color(1, 0.78, 0.52) },
    uPad: { value: v4(0, 0, 9, 0) },
    uSection: { value: 0 },
    uShadowJitter: shadowJitter,
    // glass
    uSky: { value: null as THREE.Texture | null },
    uGlass: { value: new THREE.Color() },
    uGlassRefl: { value: new THREE.Color() },
    uGlassP: { value: v4(0.3, 0.6, 0, 0) },
    uPlate: { value: v4(58, 50, 0, 0) },
    uPlazaCol: { value: new THREE.Color() },
    uRoadCol: { value: new THREE.Color() },
    uRoom: { value: new THREE.Color() },
  };
}

function surface(name: string, c: Cfg, sh: Shared, lab: TextureLab): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color: lin(c.color), roughness: 1, metalness: c.metal ?? 0, side: c.side ?? THREE.FrontSide,
  });
  m.name = name;
  const set = lab.sets[c.tex];
  const own = {
    tA: { value: set.a }, tB: { value: set.b },
    uKind: { value: c.kind ?? 0 },
    uTexP: { value: v4(set.tile, c.nrm ?? 1, c.rough, c.contrast ?? 1) },
    uJoint: { value: v4(...(c.joint ?? [1, 1, 0, 0])) },
    uJoint2: { value: v4(c.jointFit ? 1 : 0, c.jointDark ?? 0.5, c.expansion ?? 0, c.bevel ?? 0) },
    uWear: { value: v4(...(c.wear ?? [0, 0, 0, 0])) },
    uSurf: { value: v4(c.vari ?? 0, c.interior ?? 0, c.emis ?? 0, c.metalScratch ?? 0) },
    uMis: { value: c.mis ?? 0 },
    uBlind: { value: c.blind ? 1 : 0 },
    uAlt: { value: new THREE.Color() },
    uEmis: { value: new THREE.Color(0, 0, 0) },
  };
  m.userData.own = own;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, sh, own);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${SURF_VERT_PARS}`)
      .replace('#include <begin_vertex>', SURF_VERT);
    s.fragmentShader = s.fragmentShader
      .replace('#include <normal_pars_fragment>', `#include <normal_pars_fragment>\n${SURF_FRAG_PARS}\nuniform sampler2D tAtmo;\nfloat up_w(vec3 n){ return n.y>.5?1.:(n.y<-.5?.62:.82); }`)
      .replace('#include <normal_fragment_maps>', SURF_FRAG)
      .replace('#include <aomap_fragment>', SURF_LIT)
      .replace('#include <opaque_fragment>', /* glsl */ `
        outgoingLight += gExtra;
        if(uKind==13){
          // surrounding ground melts into the horizon haze
          vec3 dv=vWP-cameraPosition; float far=length(dv.xz); vec2 q=normalize(dv.xz), s2=normalize(uSunDir.xz+1e-5);
          vec3 hz=texture2D(tAtmo,vec2(acos(clamp(dot(q,s2),-1.,1.))/PI*.984+.008,.05)).rgb;
          outgoingLight=mix(outgoingLight,hz,1.-exp(-pow(far/520.,1.6)));
        }
        #include <opaque_fragment>
        if(uSection>.5&&!gl_FrontFacing) gl_FragColor=vec4(mix(vec3(.055,.06,.066),vec3(.30,.10,.04),step(.5,uSection-1.)),1.);`);
  };
  m.customProgramCacheKey = () => 'surf-v1';
  return m;
}

const GLASS_VERT = /* glsl */ `
attribute vec4 aMeta;
#ifndef USE_INSTANCING
attribute vec4 aFace;
#endif
uniform vec4 uImp;
varying vec4 vFace; varying vec4 vMeta; varying vec3 vWP; varying vec3 vN; varying vec3 vT; varying float vSide;
#include <common>
#include <clipping_planes_pars_vertex>
void main(){
  vec3 tr=position; vMeta=aMeta;
#ifdef USE_INSTANCING
  vec3 aX=instanceMatrix[0].xyz, aY=instanceMatrix[1].xyz, aZ=instanceMatrix[2].xyz;
  vec3 sz=vec3(length(aX),length(aY),length(aZ));
  vec3 r=fract(aMeta.y*vec3(57.31,131.7,211.9))-.5;
  tr.z+=uImp.z*(r.x*.006+position.x*sz.x*r.y*.004)/sz.z;
  vec4 w4=modelMatrix*instanceMatrix*vec4(tr,1.);
  vN=normalize(mat3(instanceMatrix)*(normal/(sz*sz)));
  vec3 an=abs(normal);
  vT=an.x>.5?aZ/sz.z:aX/sz.x;
  vFace=an.z>.5?vec4((position.xy+.5)*sz.xy,sz.xy):an.x>.5?vec4((position.zy+.5)*sz.zy,sz.zy):vec4((position.xz+.5)*sz.xz,sz.xz);
  vSide=an.z>.5?sign(normal.z):1.;
#else
  vec4 w4=modelMatrix*vec4(tr,1.);
  vN=normal; vT=normalize(cross(vec3(0.,1.,0.),normal)+vec3(1e-5)); vFace=aFace; vSide=1.;
#endif
  vWP=w4.xyz;
  vec4 mvPosition=viewMatrix*w4;
  gl_Position=projectionMatrix*mvPosition;
  #include <clipping_planes_vertex>
}`;

const GLASS_FRAG = /* glsl */ `
varying vec4 vFace; varying vec4 vMeta; varying vec3 vWP; varying vec3 vN; varying vec3 vT; varying float vSide;
uniform samplerCube uSky;
uniform vec3 uGlass, uGlassRefl, uPlazaCol, uRoadCol, uRoom;
uniform vec4 uGlassP;   // F0, transmittance, exterior tint strength, -
uniform vec4 uPlate;    // half size, curb line, -, -
uniform float uClear;   // lobby / door glass: less coating
#include <common>
#include <clipping_planes_pars_fragment>
${K_COMMON}
${K_SCENE}
vec3 skyRef(vec3 R,vec3 P,float lod){
  vec3 c=textureLod(uSky,R,lod).rgb;
  if(R.y<-.004){
    // rays that hit the base plate see plaza, sidewalk and road instead of the distant ground
    vec2 q=P.xz+R.xz*(P.y/-R.y); vec2 a=abs(q);
    float w=(1.-smoothstep(uPlate.x-.6,uPlate.x,max(a.x,a.y)));
    vec3 g=mix(uPlazaCol,uRoadCol,smoothstep(uPlate.y-.1,uPlate.y+.1,q.y));
    g*=.92+.16*texture2D(tNoise,q*.05).r;
    c=mix(c,g,w);
  }
  float s=dot(R,uSunDir);
  return c+uSunCol*42.*smoothstep(.99994,.999985,s)+uSunCol*.35*pow(max(s,0.),900.);
}
void main(){
  #include <clipping_planes_fragment>
  vec3 N=normalize(vN), T=normalize(vT), B=normalize(cross(N,T))*vSide;
  if(vSide<0.) B=-normalize(cross(N,T));
  vec3 V=normalize(cameraPosition-vWP);
  vec2 fl=vFace.xy, fs=vFace.zw, p=fl/fs-.5;
  vec2 fw=max(fwidth(fl),vec2(1e-5)); float px=max(fw.x,fw.y);
  float r=vMeta.y, r1=fract(r*57.31), r2=fract(r*131.7), r3=fract(r*211.9), r4=fract(r*17.13), r5=fract(r*331.3), r6=fract(r*77.7);
  bool inner=vSide<0.;

  // every unit sits a fraction of a degree off, and sealed units bow slightly
  float k=.55+uImp.z*2.4;
  vec2 tilt=(vec2(r1,r2)-.5)*.0125*k;
  float bow=(r3-.42)*.0105*k*min(1.,fs.x/1.4);
  vec2 bend=tilt+p*2.*bow;
  bend.y+=sin(p.y*fs.y*7.+r*40.)*.00042; bend.x+=sin(p.x*fs.x*9.+r2*20.)*.0003;
  vec3 n=normalize(N+T*bend.x+B*bend.y);

  // ---- cracked units --------------------------------------------------------
  float crack=0., hole=0.;
  if(uWin.y>0.&&r5<uWin.y){
    vec2 c=(vec2(r6,fract(r*991.))-.5)*fs*.55, q=fl-fs*.5-c;
    float d=length(q), a=atan(q.y,q.x);
    float spokes=11.+floor(r3*7.);
    float wob=(texture2D(tNoise,q*.33+r).g-.5)*.5+(texture2D(tNoise,q*1.7+r).b-.5)*.12;
    float s=a/6.2831853*spokes+wob; float id=floor(s), f=abs(fract(s)-.5);
    float reach=fs.y*mix(.3,1.2,kh(id+r*50.));
    float w=f*6.2831853/spokes*d;
    crack=(kLine(w,.0011,px)+.35*kLine(w,.005,px))*step(d,reach);
    float ringR=d*(1.+.16*(kh(id+r*9.)-.5));
    float ri=fract(log(ringR*9.+1.)*1.15+kh(id+3.)*.3);
    crack=max(crack,(kLine(abs(ri-.5)*ringR*.8,.0011,px))*step(d,.75)*step(.3,kh(id*1.7+floor(log(ringR*9.+1.)*1.15)+r)));
    float hr=mix(.0,.24,step(.45,r4)*r6)*(1.+.55*(kh(id+r*4.)-.5));
    hole=step(d,hr); crack=max(crack,kLine(abs(d-hr),.004,px)*step(.01,hr));
    n=normalize(n+T*(kh(id+7.)-.5)*.05+B*(kh(id+11.)-.5)*.05);
  }
  if(hole>.5) discard;

  float c=clamp(dot(n,V),0.,1.);
  float F0=mix(uGlassP.x,.075,uClear), F=F0+(1.-F0)*pow(1.-c,5.);
  vec3 R=reflect(-V,n);
  float low=exp(-max(vWP.y-.4,0.)/3.2);

  // ---- film of dust, dried run-off, scratches ----------------------------------
  vec2 u=vec2(dot(vWP,T),vWP.y);
  float n1=texture2D(tNoise,u*.23+r).r, n2=texture2D(tNoise,u*.9).g;
  float td=fs.y-fl.y;
  float st=texture2D(tNoise,vec2(u.x*.9+r*3.,u.y*.03)).a;
  float film=uDirt.w*(low*.42*(.4+n1)+exp(-min(min(fl.x,fs.x-fl.x),fl.y)/.045)*.2*(.35+n2)+.018*n1);
  film+=uDirt.y*smoothstep(.5,.9,st)*.13*(.4+.6*n1);
  film+=uDirt.x*smoothstep(.45,.8,st)*exp(-td/.8)*.17;
  film=clamp(film,0.,.8);
  float sc=0.;
  float zone=smoothstep(14.,1.,vWP.y);
  if(uScr2.x*uScr.x>0.){
    float fq=mix(9.,1.6,uScr.z), z=mix(uScr.w,1.,zone);
    vec3 s=kScratch(u*fq+r*9.,clamp(uScr.y*(.25+z),0.,1.),px*fq);
    sc=s.x*uScr2.x*clamp(uScr.x*2.2,0.,1.)*(.35+.9*z);
  }
  vec3 E=uSkyIrr+uSunCol*max(dot(N,uSunDir),0.)*.4;
  vec3 dust=vec3(.36,.335,.3)*E*.3183;
  vec3 refl=skyRef(R,vWP,film*5.)*F*mix(uGlassRefl,vec3(1.),pow(1.-c,3.));
  refl*=1.-film*.55;

#ifdef OPAQUE_GLASS
  // back painted spandrel unit: same coating, solid colour behind
  vec3 body=uGlass*uGlass*.3*(1.+(r4-.5)*uImp.y*.5);
  vec3 col=refl+body*E*.3183*(1.-F);
  col=mix(col,dust,film*.5)+sc*E*.12;
  gl_FragColor=vec4(col,1.);
#else
  float dark=r5>=uWin.y&&fract(r*613.1)<uWin.x?1.:0.;
  float tr=mix(uGlassP.y,.86,uClear);
  vec3 tint=uGlass*(1.+(vec3(r4,r6,r3)-.5)*.28*uImp.w);
  vec3 col; float a;
  if(inner){
    // seen from the room: faint reflection of the lit interior, clear view out
    vec3 room=uRoom*(.55+.45*smoothstep(-.4,.5,R.y));
    float Fi=.06+.94*pow(1.-c,5.);
    a=1.-mix(.86,.93,uClear)*(1.-Fi*.9);
    col=room*Fi+tint*E*.006;
    a=mix(a,.96,dark); col=mix(col,vec3(.004),dark*.8);
  } else {
    float w=1.+(r4-.5)*.5*uImp.w;
    a=1.-clamp(tr*w,.05,.95)*(1.-F);
    col=refl+tint*E*.034*(1.-F);
    a=mix(a,.985,dark); col=mix(col,refl*.75,dark);
  }
  // glass thickness reads as a green-grey line along exposed edges
  float ed=min(min(fl.x,fs.x-fl.x),min(fl.y,fs.y-fl.y));
  col+=vec3(.03,.075,.06)*E*.3*(1.-smoothstep(.004,.012,ed))*uClear;
  col=mix(col,dust,film*.7); a=mix(a,1.,film*.6);
  col+=sc*(E*.14+refl*.4); a=max(a,sc*.5);
  col+=crack*(E*.2+refl*.7); a=max(a,crack*.85);
  gl_FragColor=vec4(col,a);
#endif
}`;

function glass(sh: Shared, opaque: boolean, clear: number): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    vertexShader: GLASS_VERT, fragmentShader: GLASS_FRAG,
    uniforms: { ...sh, uClear: { value: clear } } as unknown as Record<string, THREE.IUniform>,
    defines: opaque ? { OPAQUE_GLASS: 1 } : {},
    transparent: !opaque, depthWrite: true, clipping: true,
  });
  if (!opaque) {
    m.blending = THREE.CustomBlending;
    m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
    m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  }
  return m;
}

function graffitiMaterial(sh: Shared, atlas: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.62, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, sh, { tTag: { value: atlas }, uTag: m.userData.uTag });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aMeta; varying vec2 vTag; varying float vK;')
      .replace('#include <begin_vertex>', `vec3 transformed=vec3(position);
        float id=aMeta.x; vTag=(position.xy+.5+vec2(mod(id,2.),3.-floor(id/2.)))*vec2(.5,.25); vK=aMeta.y;
        if(normal.z<0.) transformed=vec3(0.);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vTag; varying float vK; uniform sampler2D tTag; uniform float uTag; uniform sampler2D tNoise;`)
      .replace('#include <map_fragment>', `vec4 tg=texture2D(tTag,vTag);
        float on=smoothstep(vK-.02,vK+.1,uTag*1.15);
        diffuseColor.rgb=tg.rgb/max(tg.a,.001); diffuseColor.a=tg.a*on*mix(.72,.96,uTag)*(.82+.3*texture2D(tNoise,vTag*5.).g);
        if(diffuseColor.a<.01) discard;`);
  };
  m.userData.uTag = { value: 0 };
  m.customProgramCacheKey = () => 'graffiti-v1';
  return m;
}

export class MaterialLibrary implements MaterialSource {
  readonly shared: Shared;
  private lab: TextureLab;
  private map = new Map<string, THREE.Material>();
  private planes: THREE.Plane[] | null = null;
  private stoneTex: TexId = 'limestone';
  private plaza: PlazaId = 'granite';
  private emis: Record<string, THREE.Color> = {};
  private p: Params | null = null;

  constructor(lab: TextureLab) {
    this.lab = lab;
    this.shared = makeShared(lab);
  }

  get(name: string, merged: boolean): THREE.Material {
    const key = name + (merged ? '|m' : '');
    const hit = this.map.get(key);
    if (hit) return hit;
    let m: THREE.Material;
    if (name === 'spandrel') m = glass(this.shared, true, 0);
    else if (name === 'glass') m = glass(this.shared, false, 0);
    else if (name === 'lobbyGlass' || name === 'curveGlass') m = glass(this.shared, false, 1);
    else if (name === 'graffiti') m = graffitiMaterial(this.shared, graffitiAtlas(7));
    else {
      const c = CFG[name];
      if (!c) throw new Error(`Unknown material ${name}`);
      m = surface(name, c, this.shared, this.lab);
    }
    m.name = name;
    this.map.set(key, m);
    if (this.planes) this.clipOne(m, this.planes);
    if (this.p) this.styleOne(name, m, this.p);
    return m;
  }

  castsShadow(name: string): boolean {
    if (['glass', 'lobbyGlass', 'curveGlass', 'graffiti', 'ground'].includes(name)) return false;
    return CFG[name]?.cast ?? true;
  }
  order(name: string): number {
    return name === 'glass' ? 10 : name === 'curveGlass' ? 11 : name === 'lobbyGlass' ? 12 : name === 'graffiti' ? 5 : 0;
  }
  config(name: string) { return CFG[name]; }
  textureSet(name: string) {
    const c = CFG[name];
    if (!c) return null;
    const id = name === 'stone' ? this.stoneTex : name === 'plaza' ? PLAZA[this.plaza].tex! : c.tex;
    return { id, set: this.lab.sets[id] };
  }

  private refColor(ref: ColorRef, p: Params): string {
    return ref === 'frame' ? p.frameColor : ref === 'panel' ? p.panelColor : ref === 'stone' ? p.stoneColor : p.glassColor;
  }

  private styleOne(name: string, m: THREE.Material, p: Params) {
    const c = CFG[name];
    if (!c || !(m instanceof THREE.MeshStandardMaterial)) return;
    const own = m.userData.own;
    if (c.ref) m.color.set(this.refColor(c.ref, p)).multiplyScalar(c.gain ?? 1);
    if (name === 'stone') { const t = this.lab.sets[this.stoneTex]; own.tA.value = t.a; own.tB.value = t.b; own.uTexP.value.x = t.tile; own.uTexP.value.z = this.stoneTex === 'granite' ? 0.95 : 0.92; }
    if (name === 'concrete') { const t = this.lab.sets[p.style === 'brutalist' ? 'boards' : 'concrete']; own.tA.value = t.a; own.tB.value = t.b; }
    if (name === 'colClad') m.color.set(p.style === 'international' ? p.panelColor : p.style === 'hightech' ? p.frameColor : '#c6c5c0');
    if (name === 'plaza') {
      const q = PLAZA[p.plaza], t = this.lab.sets[q.tex!];
      m.color.set(q.color!); own.tA.value = t.a; own.tB.value = t.b;
      own.uTexP.value.set(t.tile, 1, q.rough!, 1); own.uJoint.value.set(...(q.joint!)); own.uSurf.value.x = q.vari!;
    }
    if (this.emis[name]) own.uEmis.value.copy(this.emis[name]);
  }

  /** Pushes every non-geometric parameter into uniforms. Cheap enough to run on each slider event. */
  apply(p: Params) {
    this.p = p;
    this.stoneTex = p.style === 'postmodern' ? 'granite' : 'limestone';
    this.plaza = p.plaza;
    const s = this.shared, on = (k: keyof Params) => (p.off[k as string] ? 0 : (p[k] as number));
    const I = on('scratch');
    // upper floors stay subtle until the intensity is pushed past half
    s.uScr.value.set(I, on('scratchDensity'), p.scratchScale, THREE.MathUtils.lerp(0.1, 1, THREE.MathUtils.smoothstep(I, 0.45, 1)));
    s.uScr2.value.set(on('glassScratch'), 0.25 + 1.5 * on('metalScratch') * (p.off.metalScratch ? 0 : 1), on('chips'), 0);
    if (p.off.metalScratch || p.metalScratch === 0) s.uScr2.value.y = 0;
    s.uDirt.value.set(on('streaks'), on('rain'), on('rust'), on('grime'));
    s.uImp.value.set(on('faded'), on('colorVar'), on('misalign'), p.tintVariation);
    s.uWin.value.set(on('darkWindows'), on('brokenWindows'), on('blinds'), p.seed);
    const g = lin(p.glassColor);
    s.uGlass.value.copy(g);
    const mx = Math.max(g.r, g.g, g.b, 0.001);
    s.uGlassRefl.value.setRGB(g.r / mx, g.g / mx, g.b / mx).lerp(new THREE.Color(1, 1, 1), 0.62);
    s.uGlassP.value.set(0.045 + 0.44 * Math.pow(p.glassReflect, 1.25), THREE.MathUtils.lerp(0.74, 0.4, p.glassReflect), 0, 0);
    s.uGlassT.value.setRGB(g.r / mx, g.g / mx, g.b / mx).lerp(new THREE.Color(1, 1, 1), 0.55).multiplyScalar(0.82);
    for (const [key, m] of this.map) {
      const name = key.split('|')[0];
      if (name === 'graffiti') { m.userData.uTag.value = on('graffiti'); m.visible = on('graffiti') > 0.001; } else this.styleOne(name, m, p);
    }
  }

  setEmissive(name: string, c: THREE.Color) {
    this.emis[name] = c.clone();
    for (const k of [name, name + '|m']) {
      const m = this.map.get(k);
      if (m) m.userData.own.uEmis.value.copy(c);
    }
  }

  private clipOne(m: THREE.Material, planes: THREE.Plane[] | null) {
    if (m.name === 'ground') return;
    m.clippingPlanes = planes;
    m.clipShadows = true;
    const opaque = !m.transparent;
    const base = CFG[m.name]?.side ?? THREE.FrontSide;
    m.side = planes && opaque ? THREE.DoubleSide : base;
    m.needsUpdate = true;
  }
  /** Architectural section: cut faces are filled by shading the exposed back faces flat. */
  setSection(planes: THREE.Plane[] | null) {
    const was = !!this.planes;
    this.planes = planes;
    this.shared.uSection.value = planes ? 1 : 0;
    if (was !== !!planes) for (const m of this.map.values()) this.clipOne(m, planes);
    else for (const m of this.map.values()) if (m.name !== 'ground') m.clippingPlanes = planes;
  }
}
