import {
  entrancePatch, INTERIOR_DEFAULTS, roofPatch, TRANSPORT_KEYS, type EntranceId, type EntranceParams, type InteriorParams, type RoofId, type RoofParams, type TransportParams,
} from './options';

/** Every tweakable value of the generator lives in one flat, serialisable object. */

export type ShapeId =
  | 'rect' | 'square' | 'L' | 'U' | 'T' | 'triangle' | 'hexagon' | 'cylinder' | 'oval'
  | 'chamfer' | 'tapered' | 'twisted' | 'stepped' | 'diagrid';
export type StyleId =
  | 'modern' | 'artdeco' | 'brutalist' | 'postmodern' | 'international' | 'hightech' | 'parametric';
export type WindowType = 'full' | 'punched' | 'ribbon' | 'grid';
export type StructureId = 'none' | 'xbrace' | 'diagrid';
export type Side = 'front' | 'right' | 'back' | 'left';
export type CrownId = 'flat' | 'stepped' | 'sloped';

export interface Params extends InteriorParams, TransportParams, EntranceParams, RoofParams {
  // shape
  shape: ShapeId;
  floors: number;
  width: number;
  depth: number;
  floorHeight: number;
  taper: number;
  twist: number;
  chamfer: number;
  setback: number;
  setbackEvery: number;
  crownTaper: number;
  seed: number;
  // style
  style: StyleId;
  structure: StructureId;
  // facade
  windowType: WindowType;
  windowWidth: number;
  windowHeight: number;
  mullionSpacing: number;
  spandrel: number;
  finDepth: number;
  glassColor: string;
  glassReflect: number;
  tintVariation: number;
  frameColor: string;
  panelColor: string;
  stoneColor: string;
  // base and entrance position; the entrance and roof build-ups live in ./options
  entranceSide: Side;
  entrancePos: number;
  podium: boolean;
  podiumHeight: number;
  groundHeight: number;
  /** night-time crown and roof lighting */
  roofLight: number;
  // weathering
  scratch: number;
  scratchDensity: number;
  scratchScale: number;
  glassScratch: number;
  metalScratch: number;
  chips: number;
  streaks: number;
  rain: number;
  rust: number;
  grime: number;
  // imperfections
  faded: number;
  colorVar: number;
  misalign: number;
  darkWindows: number;
  brokenWindows: number;
  blinds: number;
  graffiti: number;
  /** rows switched off with their toggle keep their slider value */
  off: Record<string, boolean>;
  // lighting
  time: number;
  sunAngle: number;
  interiorGlow: number;
  litRatio: number;
  fog: number;
  clouds: number;
  shadows: boolean;
  shadowSoft: number;
  exposure: number;
}

/** Changing any of these requires new geometry; everything else is a uniform update. */
export const GEOMETRY_KEYS: (keyof Params)[] = [
  'shape', 'floors', 'width', 'depth', 'floorHeight', 'taper', 'twist', 'chamfer', 'setback', 'setbackEvery',
  'crownTaper', 'seed', 'style', 'structure', 'windowType', 'windowWidth', 'windowHeight', 'mullionSpacing',
  'spandrel', 'finDepth', 'entranceSide', 'entrancePos', 'podium', 'podiumHeight', 'groundHeight', 'roof', 'crown', 'parapet',
  'penthouse', 'helipad', 'spire', 'antenna', 'waterTank', 'railing', 'crownH', 'roofMech',
  'entrance', 'entW', 'entH', 'doorCfg', 'doorMat', 'frameMat', 'canopy', 'canopyW', 'canopyD', 'columns', 'entLight', 'entDetail',
  ...TRANSPORT_KEYS,
];

const WEATHER_DEFAULTS = {
  scratch: 0.18, scratchDensity: 0.35, scratchScale: 0.45, glassScratch: 0.12, metalScratch: 0.2, chips: 0.12,
  streaks: 0.22, rain: 0.18, rust: 0.06, grime: 0.28,
  faded: 0.12, colorVar: 0.22, misalign: 0.16, darkWindows: 0.03, brokenWindows: 0, blinds: 0.22, graffiti: 0,
};

const LIGHT_DEFAULTS = {
  time: 10.2, sunAngle: 0, interiorGlow: 0.7, litRatio: 0.62, fog: 0.16, clouds: 0.45,
  shadows: true, shadowSoft: 0.4, exposure: 1,
};

export const DEFAULTS: Params = {
  shape: 'chamfer', floors: 52, width: 42, depth: 42, floorHeight: 4, taper: 0, twist: 0, chamfer: 5,
  setback: 0, setbackEvery: 16, crownTaper: 0, seed: 2417,
  style: 'modern', structure: 'none',
  windowType: 'full', windowWidth: 1, windowHeight: 1, mullionSpacing: 1.5, spandrel: 0.95, finDepth: 0.12,
  glassColor: '#7fa1b0', glassReflect: 0.52, tintVariation: 0.3, frameColor: '#a3a9ad', panelColor: '#7d878d',
  stoneColor: '#b9b1a4',
  entranceSide: 'front', entrancePos: 0, podium: false, podiumHeight: 16, groundHeight: 7.5, roofLight: 0.8,
  ...INTERIOR_DEFAULTS, ...entrancePatch('glassLobby'), ...roofPatch('mechPenthouse'),
  ...WEATHER_DEFAULTS,
  off: {},
  ...LIGHT_DEFAULTS,
};

/** Architectural presets: each one rewrites the facade build-up, crown and proportions, not only colours. */
export const STYLE_PRESETS: Record<StyleId, Partial<Params>> = {
  modern: {
    windowType: 'full', windowWidth: 1, windowHeight: 1, mullionSpacing: 1.5, spandrel: 0.95, finDepth: 0.12,
    glassColor: '#7fa1b0', glassReflect: 0.52, frameColor: '#a3a9ad', panelColor: '#7d878d', stoneColor: '#b9b1a4',
    structure: 'none', setback: 0, crownTaper: 0, groundHeight: 7.5,
    ...roofPatch('mechPenthouse'), ...entrancePatch('glassLobby'), interiorStyle: 'auto', stairType: 'commercial', stairMat: 'terrazzo', railMat: 'steel', cabin: 'steel', liftMat: 'steel',
  },
  artdeco: {
    windowType: 'punched', windowWidth: 0.56, windowHeight: 0.88, mullionSpacing: 2.6, spandrel: 1.25, finDepth: 0.36,
    glassColor: '#5d7177', glassReflect: 0.3, frameColor: '#6a5a42', panelColor: '#756347', stoneColor: '#cfc2a8',
    structure: 'none', setback: 2.2, setbackEvery: 17, crownTaper: 0, groundHeight: 8.5,
    ...roofPatch('decoCrown'), ...entrancePatch('decoPortal'), interiorStyle: 'auto', stairType: 'curved', stairMat: 'marble', railMat: 'brass', cabin: 'bronze', liftMat: 'bronze',
  },
  brutalist: {
    windowType: 'grid', windowWidth: 0.66, windowHeight: 0.82, mullionSpacing: 3.3, spandrel: 1.3, finDepth: 0.6,
    glassColor: '#47555b', glassReflect: 0.26, frameColor: '#3a3733', panelColor: '#8a8680', stoneColor: '#aba69c',
    structure: 'none', setback: 0, crownTaper: 0, groundHeight: 7,
    ...roofPatch('parapet'), ...entrancePatch('brutalPortal'), interiorStyle: 'auto', stairType: 'concrete', stairMat: 'concrete', railMat: 'black', cabin: 'walnut', liftMat: 'black',
  },
  postmodern: {
    windowType: 'punched', windowWidth: 0.56, windowHeight: 0.68, mullionSpacing: 3, spandrel: 1.2, finDepth: 0.2,
    glassColor: '#557180', glassReflect: 0.42, frameColor: '#47524f', panelColor: '#8a6a5b', stoneColor: '#cfae98',
    structure: 'none', setback: 0, crownTaper: 0, groundHeight: 8.5,
    ...roofPatch('sloped'), ...entrancePatch('stoneLuxury'), interiorStyle: 'auto', stairType: 'curved', stairMat: 'marble', railMat: 'brass', cabin: 'walnut', liftMat: 'bronze',
  },
  international: {
    windowType: 'grid', windowWidth: 0.87, windowHeight: 0.96, mullionSpacing: 3, spandrel: 0.95, finDepth: 0.32,
    glassColor: '#4a5a60', glassReflect: 0.36, frameColor: '#35302b', panelColor: '#dedbd3', stoneColor: '#d6d2c8',
    structure: 'none', setback: 0, crownTaper: 0, groundHeight: 7.5,
    ...roofPatch('observation'), ...entrancePatch('steelFrame'), interiorStyle: 'auto', stairType: 'glass', stairMat: 'terrazzo', railMat: 'steel', cabin: 'steel', liftMat: 'steel',
  },
  hightech: {
    windowType: 'full', windowWidth: 1, windowHeight: 0.94, mullionSpacing: 1.8, spandrel: 1, finDepth: 0.62,
    glassColor: '#87a8ae', glassReflect: 0.46, frameColor: '#c4c9cc', panelColor: '#aeb6ba', stoneColor: '#b3b3af',
    structure: 'xbrace', setback: 0, crownTaper: 0, groundHeight: 8,
    ...roofPatch('helipad'), ...entrancePatch('techPortal'), interiorStyle: 'auto', stairType: 'industrial', stairMat: 'steel', railMat: 'steel', cabin: 'panorama', liftMat: 'steel',
  },
  parametric: {
    windowType: 'full', windowWidth: 1, windowHeight: 1, mullionSpacing: 1.5, spandrel: 0.9, finDepth: 0.9,
    glassColor: '#6c8c99', glassReflect: 0.48, frameColor: '#cfcfca', panelColor: '#e6e3dc', stoneColor: '#d5d0c6',
    structure: 'none', setback: 0, crownTaper: 0.2, groundHeight: 7.5,
    ...roofPatch('parametric'), ...entrancePatch('sculptural'), interiorStyle: 'auto', stairType: 'glass', stairMat: 'oak', railMat: 'steel', cabin: 'mirror', liftMat: 'white',
  },
};

/** Picking a shape also seeds the modifier that defines it; the sliders stay free afterwards. */
export function shapePatch(shape: ShapeId, cur: Params): Partial<Params> {
  const base: Partial<Params> = { shape };
  const wasDiagrid = cur.shape === 'diagrid';
  if (wasDiagrid && shape !== 'diagrid') base.structure = cur.style === 'hightech' ? 'xbrace' : 'none';
  const reset = { taper: 0, twist: 0, ...(cur.shape === 'stepped' ? { setback: 0 } : {}) };
  switch (shape) {
    case 'chamfer': return { ...base, ...reset, chamfer: Math.max(cur.chamfer, 5) };
    case 'tapered': return { ...base, ...reset, taper: 0.42, chamfer: Math.min(cur.chamfer, 3) };
    case 'twisted': return { ...base, ...reset, twist: 95, chamfer: Math.max(2.5, Math.min(cur.chamfer, 4)) };
    case 'stepped': return { ...base, ...reset, setback: 3.2, setbackEvery: 14, chamfer: 0 };
    case 'diagrid': return { ...base, ...reset, structure: 'diagrid', chamfer: Math.max(cur.chamfer, 6) };
    case 'triangle': return { ...base, ...reset, width: Math.max(cur.width, 54), depth: Math.max(cur.depth, 48), chamfer: 4 };
    case 'L': case 'U': case 'T':
      return { ...base, ...reset, width: Math.max(cur.width, 54), depth: Math.max(cur.depth, 48), chamfer: 0 };
    case 'oval': return { ...base, ...reset, width: Math.max(cur.width, 54), depth: Math.min(cur.depth, 36), chamfer: 0 };
    default: return { ...base, ...reset, chamfer: 0 };
  }
}

export interface HeroPreset { id: string; name: string; note: string; params: Partial<Params> }

export const HERO_PRESETS: HeroPreset[] = [
  { id: 'glass', name: 'Harbour Glass', note: 'Chamfered curtain wall', params: {} },
  {
    id: 'deco', name: 'Deco Landmark', note: 'Stone piers, stepped crown',
    params: { ...STYLE_PRESETS.artdeco, style: 'artdeco', shape: 'square', chamfer: 0, floors: 58, width: 44, depth: 44, seed: 1931 },
  },
  {
    id: 'brutal', name: 'Concrete Monolith', note: 'Deep recesses and fins',
    params: { ...STYLE_PRESETS.brutalist, style: 'brutalist', shape: 'rect', chamfer: 0, floors: 34, width: 48, depth: 34, seed: 1972 },
  },
  {
    id: 'postmodern', name: 'Rose Granite HQ', note: 'Punched stone, sloped crown',
    params: { ...STYLE_PRESETS.postmodern, style: 'postmodern', shape: 'rect', chamfer: 0, floors: 42, width: 45, depth: 39, seed: 1984 },
  },
  {
    id: 'international', name: 'International Slab', note: 'White structural grid',
    params: { ...STYLE_PRESETS.international, style: 'international', shape: 'rect', chamfer: 0, floors: 38, width: 54, depth: 30, seed: 1958 },
  },
  {
    id: 'braced', name: 'Braced High-Tech', note: 'Exposed steel, helipad',
    params: { ...STYLE_PRESETS.hightech, style: 'hightech', shape: 'square', chamfer: 0, floors: 56, width: 44, depth: 44, seed: 1986 },
  },
  {
    id: 'twist', name: 'Parametric Twist', note: 'Wave fins, 110° turn',
    params: { ...STYLE_PRESETS.parametric, style: 'parametric', shape: 'twisted', twist: 110, chamfer: 3, floors: 62, width: 40, depth: 40, seed: 2012 },
  },
  {
    id: 'diagrid', name: 'Diagrid Cylinder', note: 'Round tower, steel lattice',
    params: { ...STYLE_PRESETS.modern, style: 'hightech', finDepth: 0, windowHeight: 1, structure: 'diagrid', shape: 'cylinder', chamfer: 0, floors: 48, width: 46, depth: 46, frameColor: '#d7d9d8', panelColor: '#c9cdce', taper: 0.18, crownTaper: 0.3, ...roofPatch('diagridCrown'), ...entrancePatch('curvedGlass'), seed: 2004 },
  },
  {
    id: 'supertall', name: 'Tapered Supertall', note: '96 floors with spire',
    params: { ...STYLE_PRESETS.modern, shape: 'tapered', taper: 0.46, chamfer: 3, floors: 96, width: 54, depth: 54, ...roofPatch('spire'), ...entrancePatch('atrium'), glassColor: '#8aa6b4', finDepth: 0.2, seed: 2030 },
  },
];

const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
const between = (a: number, b: number, step = 1) => Math.round((a + Math.random() * (b - a)) / step) * step;

/** Tasteful randomiser: picks a style first, then only combinations that make architectural sense. */
export function randomParams(cur: Params): Params {
  const style = pick<StyleId>(['modern', 'modern', 'artdeco', 'brutalist', 'postmodern', 'international', 'hightech', 'parametric']);
  const shapes: Record<StyleId, ShapeId[]> = {
    modern: ['chamfer', 'tapered', 'twisted', 'cylinder', 'oval', 'triangle', 'hexagon', 'L', 'rect'],
    artdeco: ['square', 'rect', 'stepped', 'chamfer', 'U'],
    brutalist: ['rect', 'square', 'L', 'T', 'hexagon'],
    postmodern: ['rect', 'square', 'chamfer', 'U', 'T', 'hexagon'],
    international: ['rect', 'square', 'L', 'T'],
    hightech: ['square', 'rect', 'diagrid', 'cylinder', 'chamfer'],
    parametric: ['twisted', 'cylinder', 'oval', 'tapered', 'triangle', 'chamfer'],
  };
  const shape = pick(shapes[style]);
  let p: Params = { ...cur, ...DEFAULTS, ...STYLE_PRESETS[style], style, off: {} };
  p.width = between(34, 54);
  p.depth = between(32, 50);
  p = { ...p, ...shapePatch(shape, p) } as Params;
  p.floors = between(28, 84);
  p.floorHeight = between(3.6, 4.3, 0.1);
  p.seed = Math.floor(Math.random() * 99999);
  if (shape === 'twisted') p.twist = between(45, 150, 5) * (Math.random() < 0.5 ? -1 : 1);
  if (shape === 'tapered') p.taper = between(0.25, 0.5, 0.01);
  if (style === 'modern') {
    p.glassColor = pick(['#7fa1b0', '#8aa79c', '#6f8fa8', '#9aa3a4', '#a08f7a', '#5f7f86']);
    p.frameColor = pick(['#a3a9ad', '#4d5256', '#c9ccca', '#6b5b48']);
    p.finDepth = between(0.05, 0.35, 0.01);
  }
  if (style === 'postmodern') p.stoneColor = pick(['#cfae98', '#c9b79c', '#b9a9a0', '#d3c3ad']);
  if (style === 'artdeco') p.stoneColor = pick(['#cfc2a8', '#c5b394', '#bdb5a8']);
  p.podium = Math.random() < 0.3;
  const roofs: Record<StyleId, RoofId[]> = {
    modern: ['mechPenthouse', 'observation', 'illuminated', 'cantilever', 'skyGarden', 'dome', 'antenna', 'spire', 'geometric'],
    artdeco: ['decoCrown', 'spire', 'tiered', 'multiSpire', 'terraced'], brutalist: ['parapet', 'mechPenthouse', 'terraced', 'cantilever', 'skyGarden'],
    postmodern: ['sloped', 'dome', 'tiered', 'curved', 'multiSpire'], international: ['parapet', 'observation', 'cantilever', 'mechPenthouse', 'antenna'],
    hightech: ['helipad', 'techSteel', 'diagridCrown', 'antenna', 'curved'], parametric: ['parametric', 'geometric', 'curved', 'dome', 'illuminated'],
  };
  const ents: Record<StyleId, EntranceId[]> = {
    modern: ['glassLobby', 'doubleHeight', 'recessed', 'cantilever', 'curvedGlass', 'frameless', 'revolvingDrum', 'slidingMulti', 'atrium', 'asymmetric'],
    artdeco: ['decoPortal', 'stoneLuxury', 'symmetric', 'hotel'], brutalist: ['brutalPortal', 'recessed', 'podiumSteps', 'cantilever'],
    postmodern: ['stoneLuxury', 'grandColumns', 'symmetric', 'hotel'], international: ['steelFrame', 'glassLobby', 'slidingMulti', 'doubleHeight', 'grandColumns'],
    hightech: ['techPortal', 'steelFrame', 'slidingMulti', 'cantilever'], parametric: ['sculptural', 'curvedGlass', 'asymmetric', 'atrium'],
  };
  p = { ...p, ...roofPatch(pick(roofs[style])), ...entrancePatch(pick(ents[style])) };
  p.elevators = between(4, 10, 2);
  p.furnSeed = Math.floor(Math.random() * 9999);
  p.time = pick([8.4, 9.5, 10.2, 14.5, 16.2, 17.6]);
  return p;
}
