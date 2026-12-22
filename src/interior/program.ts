import type { FloorType, InteriorStyle } from '../state/options';
import type { Params } from '../state/params';
import { Rng } from '../core/rng';

/** Finishes and mood of one floor. Tints are linear multipliers for upholstery, accents and small objects. */
export interface Theme {
  wall: string; feature: string; tone: number; accentTone: number; floor: string; roomFloor: string; ceil: string; glassFronts: number; door: string;
  wood: number; tints: [number, number, number][]; light: [number, number, number]; bright: number; fixture: string; lobbyWall: string; lobbyFloor: string;
}

/** Stacks the building programme: public floors low, tenants in the middle, plant rooms between lift zones, the best views on top. */
export function assignTypes(p: Params, N: number, nPodium: number): FloorType[] {
  const r = new Rng(p.seed * 13 + p.furnSeed * 101 + 7), out: FloorType[] = new Array(N).fill('office');
  const mech = new Set<number>();
  const nm = N > 70 ? 3 : N > 36 ? 2 : N > 15 ? 1 : 0;
  for (let k = 1; k <= nm; k++) mech.add(Math.round((N * k) / (nm + 1)) + r.int(-1, 1));
  const low: FloorType[] = nPodium > 0 ? ['retail', 'luxury', 'cafeteria', 'conference', 'fitness', 'retail'] : [r.pick<FloorType>(['conference', 'retail', 'luxury']), 'cafeteria', 'fitness'];
  let i = 1;
  if (N > 9) for (const t of low) { if (i > Math.max(nPodium, Math.min(3, N * 0.12))) break; out[i++] = t; }
  const topN = N > 40 ? 6 : N > 20 ? 4 : N > 9 ? 2 : 1;
  const top: FloorType[] = p.roof === 'observation' || r.chance(0.5) ? ['observation', 'skylounge', 'penthouse', 'penthouse', 'executive', 'executive'] : ['skylounge', 'observation', 'penthouse', 'executive', 'penthouse', 'executive'];
  const end = N - topN; let last: FloorType = 'lobby', n = 0;
  while (i < end) {
    let t = r.pick<FloorType>(['office', 'openplan', 'office', 'openplan', 'collab', 'suites', 'executive', 'conference']);
    if (t === last) t = t === 'openplan' ? 'office' : 'openplan';
    last = t;
    for (let k = t === 'conference' || t === 'collab' ? r.int(1, 2) : r.int(3, 6); k > 0 && i < end; k--) out[i++] = t;
    if (i < end && ++n % 2 === 0) out[i++] = r.pick<FloorType>(['lounge', 'lounge', 'cafeteria', 'fitness']);
  }
  for (let k = 0; k < topN; k++) if (N - 1 - k > 0) out[N - 1 - k] = top[k];
  for (const k of mech) if (k > 2 && k < N - 2) { out[k] = 'mechanical'; if (N > 30 && k === Math.min(...mech)) out[k + 1] = 'service'; }
  if (p.interiorType !== 'auto') for (let k = 1; k < N; k++) if (out[k] !== 'mechanical' && out[k] !== 'service') out[k] = p.interiorType;
  out[0] = 'lobby';
  for (const [k, t] of Object.entries(p.floorTypes)) if (Number(k) > 0 && Number(k) < N) out[Number(k)] = t;
  return out;
}

const hex = (h: string): [number, number, number] => { const v = parseInt(h.slice(1), 16), f = (c: number) => Math.pow(c / 255, 2.2); return [f((v >> 16) & 255), f((v >> 8) & 255), f(v & 255)]; };
/** main fabric, second fabric, accent, plus three small-object colours */
const PALETTES: Record<string, string[]> = {
  graphite: ['#5d6166', '#2f3338', '#c98a4b', '#8b9096', '#d8d4cc', '#b5563c'], sand: ['#c9b79c', '#8f7f69', '#5f7d7a', '#e3d8c5', '#a8744c', '#6c6f58'],
  forest: ['#4c6352', '#a79f86', '#c78f4e', '#75866f', '#dcd5c3', '#31443a'], ocean: ['#456478', '#aab4b8', '#d08c55', '#2c4356', '#d9dcd8', '#6f96a0'],
  clay: ['#a8624a', '#d3bfa8', '#50655f', '#7c4736', '#e2d6c6', '#c69a5c'], plum: ['#6d5061', '#b8a6a4', '#c59a54', '#473744', '#dcd2cd', '#7f8b7a'],
};
const TONE: Record<string, number> = { graphite: 3, sand: 10, forest: 4, ocean: 5, clay: 6, plum: 8 };
type Look = Omit<Theme, 'tints' | 'light' | 'bright' | 'accentTone' | 'fixture'>;
const LOOK: Record<Exclude<InteriorStyle, 'auto'>, Look> = {
  nordic: { wall: 'wPaint', feature: 'wWood', tone: 0, floor: 'fOak', roomFloor: 'fCarpet', ceil: 'cPlaster', glassFronts: 0.8, door: 'doorWood', wood: 0.05, lobbyWall: 'wWood', lobbyFloor: 'fTerrazzo' },
  corporate: { wall: 'wPaint', feature: 'wAcoustic', tone: 1, floor: 'fCarpet', roomFloor: 'fCarpet', ceil: 'cTiles', glassFronts: 0.7, door: 'doorWood', wood: 0.35, lobbyWall: 'wStone', lobbyFloor: 'fTerrazzo' },
  dark: { wall: 'wPaint', feature: 'wWood', tone: 2, floor: 'fWalnut', roomFloor: 'fCarpetD', ceil: 'cSlats', glassFronts: 0.55, door: 'doorDark', wood: 0.95, lobbyWall: 'wStoneD', lobbyFloor: 'fMarbleD' },
  classic: { wall: 'wPaint', feature: 'wWood', tone: 10, floor: 'fMarble', roomFloor: 'fWalnut', ceil: 'cPlaster', glassFronts: 0.2, door: 'doorDark', wood: 0.8, lobbyWall: 'wStone', lobbyFloor: 'fMarble' },
  industrial: { wall: 'wConcrete', feature: 'wWood', tone: 0, floor: 'fConcrete', roomFloor: 'fCarpetD', ceil: 'cOpen', glassFronts: 0.85, door: 'doorGlass', wood: 0.5, lobbyWall: 'wConcrete', lobbyFloor: 'fConcrete' },
  gallery: { wall: 'wPaint', feature: 'wStone', tone: 0, floor: 'fMarble', roomFloor: 'fOak', ceil: 'cPlaster', glassFronts: 0.6, door: 'doorGlass', wood: 0.2, lobbyWall: 'wStone', lobbyFloor: 'fMarble' },
};
const WARM: [number, number, number] = [1, 0.78, 0.55], NEUTRAL: [number, number, number] = [1, 0.9, 0.78], COOL: [number, number, number] = [0.9, 0.96, 1];

export function themeFor(p: Params, type: FloorType, i: number): Theme {
  const r = new Rng(p.seed * 7 + p.furnSeed * 53 + i * 977 + 3);
  const byStyle: Record<string, Exclude<InteriorStyle, 'auto'>[]> = {
    modern: ['corporate', 'nordic', 'corporate', 'gallery'], artdeco: ['classic', 'dark', 'classic'], brutalist: ['industrial', 'industrial', 'dark'], postmodern: ['classic', 'corporate', 'classic'],
    international: ['corporate', 'nordic', 'corporate'], hightech: ['industrial', 'corporate', 'industrial'], parametric: ['gallery', 'nordic', 'gallery'],
  };
  const byType: Partial<Record<FloorType, Exclude<InteriorStyle, 'auto'>[]>> = {
    executive: ['dark', 'classic', 'dark'], luxury: ['gallery', 'dark'], skylounge: ['dark'], observation: ['gallery', 'dark'], penthouse: ['nordic', 'dark', 'gallery'], fitness: ['industrial'],
    collab: ['nordic', 'industrial'], mechanical: ['industrial'], service: ['industrial'], cafeteria: ['nordic', 'industrial', 'nordic'], retail: ['gallery', 'nordic'],
  };
  const zone = Math.floor(i / 5);
  const rz = new Rng(p.seed * 3 + zone * 71 + p.furnSeed * 11);
  const st = p.interiorStyle !== 'auto' ? p.interiorStyle : byType[type] && r.chance(0.8) ? r.pick(byType[type]!) : rz.pick(byStyle[p.style]);
  const L = LOOK[st];
  const pal = p.palette !== 'auto' ? p.palette : r.pick(Object.keys(PALETTES));
  const v = p.matVar, tints = PALETTES[pal].map((h) => { const c = hex(h), k = 1 + (r.next() - 0.5) * 0.5 * v; return [c[0] * k, c[1] * k, c[2] * k] as [number, number, number]; });
  const plant = type === 'mechanical' || type === 'service';
  const t: Theme = {
    ...L, accentTone: TONE[pal] ?? 3, tints, light: st === 'dark' || st === 'classic' ? WARM : st === 'industrial' ? NEUTRAL : r.chance(0.5) ? NEUTRAL : COOL,
    bright: { skylounge: 0.42, observation: 0.5, luxury: 0.8, executive: 0.75, penthouse: 0.62, lounge: 0.75, collab: 0.9 }[type as string] ?? 1,
    fixture: L.ceil === 'cTiles' ? r.pick(['panelLight', 'troffer']) : L.ceil === 'cOpen' ? 'linearLight' : r.pick(['linearFlush', 'downlight']),
    wood: Math.min(1, Math.max(0, L.wood * 0.65 + p.woodTone * 0.35 + (r.next() - 0.5) * 0.25 * v)),
  };
  if (plant) Object.assign(t, { wall: 'wBlock', feature: 'wBlock', floor: 'fEpoxy', roomFloor: 'fEpoxy', ceil: 'cOpen', glassFronts: 0, door: 'doorSteel', light: COOL, fixture: 'linearLight', bright: 0.85 });
  if (type === 'fitness') Object.assign(t, { floor: 'fRubber', roomFloor: 'fOak' });
  if (type === 'cafeteria') Object.assign(t, { floor: r.pick(['fTerrazzo', 'fTile', 'fOak']), glassFronts: 0.9 });
  if (['skylounge', 'luxury', 'observation'].includes(type) && t.floor.startsWith('fCarpet')) t.floor = 'fMarbleD';
  if (['skylounge', 'penthouse', 'executive', 'luxury'].includes(type)) { t.fixture = 'downlight'; t.light = WARM; }
  if (type === 'lobby') { t.floor = t.lobbyFloor; t.wall = t.lobbyWall; t.fixture = 'downlight'; t.light = NEUTRAL; t.bright = 0.9; }
  const W: Record<string, string> = { paint: 'wPaint', wood: 'wWood', stone: 'wStone', acoustic: 'wAcoustic', concrete: 'wConcrete' }, F: Record<string, string> = { carpet: 'fCarpet', oak: 'fOak', marble: 'fMarble', terrazzo: 'fTerrazzo', concrete: 'fConcrete' }, C: Record<string, string> = { tiles: 'cTiles', plaster: 'cPlaster', slats: 'cSlats', open: 'cOpen' };
  if (!plant) {
    if (p.wallMat !== 'auto') { t.wall = W[p.wallMat]; t.lobbyWall = t.wall; }
    if (p.floorMat !== 'auto') { t.floor = t.roomFloor = F[p.floorMat]; if (type === 'lobby') t.lobbyFloor = t.floor; }
    if (p.ceilMat !== 'auto') { t.ceil = C[p.ceilMat]; t.fixture = t.ceil === 'cTiles' ? 'panelLight' : t.ceil === 'cOpen' ? 'linearLight' : 'linearFlush'; }
  }
  if (p.interiorLight !== 'auto') { t.light = p.interiorLight === 'warm' || p.interiorLight === 'dramatic' ? WARM : p.interiorLight === 'cool' ? COOL : NEUTRAL; if (p.interiorLight === 'dramatic') { t.bright *= 0.5; if (t.ceil !== 'cOpen') t.fixture = 'downlight'; } }
  if (p.furnSet === 'classic' || p.furnSet === 'executive') t.wood = Math.max(t.wood, 0.75);
  t.bright *= p.interiorBright;
  return t;
}
