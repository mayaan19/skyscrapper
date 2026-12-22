/** Option lists and presets for interiors, vertical transport, entrances and roofs. */

export type FloorType =
  | 'lobby' | 'office' | 'openplan' | 'executive' | 'conference' | 'suites' | 'collab' | 'lounge' | 'cafeteria' | 'fitness'
  | 'luxury' | 'retail' | 'skylounge' | 'observation' | 'mechanical' | 'service' | 'penthouse';

export const FLOOR_TYPES: { id: FloorType; name: string }[] = [
  { id: 'office', name: 'Corporate offices' }, { id: 'openplan', name: 'Open-plan office' }, { id: 'executive', name: 'Executive floor' },
  { id: 'conference', name: 'Conference centre' }, { id: 'suites', name: 'Private suites' }, { id: 'collab', name: 'Collaborative space' },
  { id: 'lounge', name: 'Staff lounge' }, { id: 'cafeteria', name: 'Cafeteria' }, { id: 'fitness', name: 'Fitness and wellness' },
  { id: 'luxury', name: 'Luxury commercial' }, { id: 'retail', name: 'Retail and showroom' }, { id: 'skylounge', name: 'Sky lounge' },
  { id: 'observation', name: 'Observation floor' }, { id: 'mechanical', name: 'Mechanical plant' }, { id: 'service', name: 'Maintenance and service' },
  { id: 'penthouse', name: 'Penthouse residence' }, { id: 'lobby', name: 'Lobby and reception' },
];
export const typeName = (t: FloorType) => FLOOR_TYPES.find((q) => q.id === t)!.name;

export type InteriorStyle = 'auto' | 'nordic' | 'corporate' | 'dark' | 'classic' | 'industrial' | 'gallery';
export type PaletteId = 'auto' | 'graphite' | 'sand' | 'forest' | 'ocean' | 'clay' | 'plum';
export type WallMat = 'auto' | 'paint' | 'wood' | 'stone' | 'acoustic' | 'concrete';
export type FloorMat = 'auto' | 'carpet' | 'oak' | 'marble' | 'terrazzo' | 'concrete';
export type CeilMat = 'auto' | 'tiles' | 'plaster' | 'slats' | 'open';
export type LightMood = 'auto' | 'neutral' | 'warm' | 'cool' | 'dramatic';
export type RoomLayout = 'auto' | 'cellular' | 'open' | 'mixed';
export type FurnSet = 'auto' | 'contemporary' | 'executive' | 'minimal' | 'classic';
export type Arrangement = 'auto' | 'regular' | 'staggered' | 'loose';
export type CabinId = 'steel' | 'mirror' | 'walnut' | 'bronze' | 'panorama';
export type LiftMat = 'steel' | 'bronze' | 'black' | 'white';
export type LiftLight = 'cove' | 'spots' | 'panel';
export type StairType = 'commercial' | 'concrete' | 'glass' | 'curved' | 'industrial';
export type StairMat = 'terrazzo' | 'concrete' | 'oak' | 'marble' | 'steel';
export type RailMat = 'steel' | 'black' | 'brass' | 'oak';

export type EntranceId =
  | 'glassLobby' | 'stoneLuxury' | 'doubleHeight' | 'recessed' | 'cantilever' | 'curvedGlass' | 'steelFrame' | 'decoPortal' | 'brutalPortal'
  | 'techPortal' | 'grandColumns' | 'frameless' | 'revolvingDrum' | 'slidingMulti' | 'symmetric' | 'asymmetric' | 'atrium' | 'podiumSteps' | 'sculptural' | 'hotel';
export type DoorCfg = 'revolving' | 'sliding' | 'swing' | 'mixed';
export type DoorMat = 'glass' | 'steel' | 'bronze' | 'wood';
export type FrameMat = 'steel' | 'black' | 'bronze' | 'white';
export type CanopyId = 'none' | 'slab' | 'glass' | 'wing' | 'arch' | 'deep';
export type ColumnId = 'none' | 'pair' | 'row' | 'vee' | 'blade' | 'grand';
export type EntLight = 'off' | 'downlights' | 'strips' | 'glow';

export interface EntranceParams {
  entrance: EntranceId; entW: number; entH: number; doorCfg: DoorCfg; doorMat: DoorMat; frameMat: FrameMat; canopy: CanopyId;
  canopyW: number; canopyD: number; columns: ColumnId; entLight: EntLight; entTint: number; entDetail: number;
}
const E = (
  entrance: EntranceId, entW: number, entH: number, doorCfg: DoorCfg, doorMat: DoorMat, frameMat: FrameMat, canopy: CanopyId,
  canopyW: number, canopyD: number, columns: ColumnId, entLight: EntLight, entTint = 0.1, entDetail = 0.7,
): EntranceParams => ({ entrance, entW, entH, doorCfg, doorMat, frameMat, canopy, canopyW, canopyD, columns, entLight, entTint, entDetail });

export const ENTRANCES: { id: EntranceId; name: string; p: EntranceParams }[] = [
  { id: 'glassLobby', name: 'Monumental glass lobby', p: E('glassLobby', 11, 6.4, 'mixed', 'glass', 'steel', 'glass', 10, 4.2, 'none', 'downlights') },
  { id: 'stoneLuxury', name: 'Luxury stone', p: E('stoneLuxury', 10, 6.6, 'mixed', 'bronze', 'bronze', 'none', 8, 3, 'none', 'glow', 0.25) },
  { id: 'doubleHeight', name: 'Double-height corporate', p: E('doubleHeight', 12, 9.6, 'mixed', 'glass', 'black', 'slab', 8, 3.4, 'none', 'downlights') },
  { id: 'recessed', name: 'Modern recessed', p: E('recessed', 9, 4.6, 'sliding', 'glass', 'black', 'none', 8, 2.4, 'none', 'strips') },
  { id: 'cantilever', name: 'Cantilevered canopy', p: E('cantilever', 9, 5.2, 'sliding', 'glass', 'steel', 'deep', 14, 7.5, 'none', 'downlights') },
  { id: 'curvedGlass', name: 'Curved glass', p: E('curvedGlass', 9, 5.4, 'sliding', 'glass', 'steel', 'arch', 10, 3.6, 'none', 'downlights', 0.05) },
  { id: 'steelFrame', name: 'Stainless steel frame', p: E('steelFrame', 10, 7, 'swing', 'steel', 'steel', 'slab', 7, 2.8, 'none', 'strips') },
  { id: 'decoPortal', name: 'Art Deco monumental', p: E('decoPortal', 11, 11, 'swing', 'bronze', 'bronze', 'none', 7, 2.6, 'none', 'glow', 0.35, 1) },
  { id: 'brutalPortal', name: 'Brutalist concrete', p: E('brutalPortal', 12, 6.2, 'swing', 'steel', 'black', 'deep', 13, 5, 'blade', 'downlights', 0.3) },
  { id: 'techPortal', name: 'High-tech illuminated', p: E('techPortal', 10, 6.4, 'sliding', 'steel', 'steel', 'wing', 11, 4.4, 'vee', 'strips') },
  { id: 'grandColumns', name: 'Grand columns', p: E('grandColumns', 15, 9.5, 'swing', 'bronze', 'bronze', 'deep', 16, 5.4, 'grand', 'downlights', 0.2, 1) },
  { id: 'frameless', name: 'Minimal frameless glass', p: E('frameless', 9, 5, 'swing', 'glass', 'steel', 'glass', 7, 2.4, 'none', 'off', 0, 0.2) },
  { id: 'revolvingDrum', name: 'Revolving door', p: E('revolvingDrum', 8, 4.8, 'revolving', 'glass', 'steel', 'slab', 8, 3.4, 'none', 'downlights') },
  { id: 'slidingMulti', name: 'Automatic sliding doors', p: E('slidingMulti', 12, 5, 'sliding', 'glass', 'steel', 'slab', 13, 3.8, 'row', 'strips') },
  { id: 'symmetric', name: 'Symmetrical monumental', p: E('symmetric', 14, 8.6, 'mixed', 'bronze', 'black', 'slab', 8, 3, 'pair', 'glow', 0.2, 1) },
  { id: 'asymmetric', name: 'Asymmetrical contemporary', p: E('asymmetric', 12, 6.6, 'sliding', 'glass', 'black', 'wing', 11, 4.6, 'blade', 'strips') },
  { id: 'atrium', name: 'Double-height atrium', p: E('atrium', 13, 9, 'mixed', 'glass', 'steel', 'glass', 9, 3.2, 'none', 'downlights', 0) },
  { id: 'podiumSteps', name: 'Multi-level podium', p: E('podiumSteps', 13, 7, 'mixed', 'glass', 'black', 'slab', 12, 4, 'row', 'downlights') },
  { id: 'sculptural', name: 'Sculptural', p: E('sculptural', 11, 8, 'swing', 'glass', 'white', 'none', 9, 4, 'none', 'glow') },
  { id: 'hotel', name: 'Luxury hotel', p: E('hotel', 12, 5.6, 'mixed', 'bronze', 'bronze', 'deep', 13, 8, 'pair', 'glow', 0.1, 1) },
];
export const entrancePatch = (id: EntranceId): EntranceParams => ENTRANCES.find((e) => e.id === id)!.p;

export type RoofId =
  | 'parapet' | 'mechPenthouse' | 'decoCrown' | 'parametric' | 'sloped' | 'curved' | 'tiered' | 'dome' | 'helipad' | 'antenna' | 'spire' | 'multiSpire'
  | 'diagridCrown' | 'techSteel' | 'terraced' | 'skyGarden' | 'observation' | 'illuminated' | 'cantilever' | 'geometric';

export interface RoofParams {
  roof: RoofId; crown: 'flat' | 'stepped' | 'sloped'; parapet: number; penthouse: boolean; helipad: boolean; spire: boolean; antenna: boolean;
  waterTank: boolean; railing: boolean; crownH: number; roofMech: number;
}
const R = (roof: RoofId, o: Partial<RoofParams> = {}): RoofParams => ({ roof, crown: 'flat', parapet: 1.4, penthouse: true, helipad: false, spire: false, antenna: false, waterTank: false, railing: false, crownH: 1, roofMech: 0.6, ...o });
export const ROOFS: { id: RoofId; name: string; p: RoofParams }[] = [
  { id: 'parapet', name: 'Flat with parapets', p: R('parapet', { penthouse: false, railing: true, roofMech: 0.8, parapet: 1.1 }) },
  { id: 'mechPenthouse', name: 'Mechanical penthouse', p: R('mechPenthouse', { parapet: 2.2, antenna: true, roofMech: 1 }) },
  { id: 'decoCrown', name: 'Stepped Art Deco', p: R('decoCrown', { crown: 'stepped', penthouse: false, spire: true, parapet: 1.3, roofMech: 0.3 }) },
  { id: 'parametric', name: 'Parametric sculpture', p: R('parametric', { parapet: 1.2 }) },
  { id: 'sloped', name: 'Sloped crown', p: R('sloped', { crown: 'sloped', penthouse: false }) },
  { id: 'curved', name: 'Curved vault', p: R('curved', { parapet: 1.1, roofMech: 0.3 }) },
  { id: 'tiered', name: 'Multi-tiered crown', p: R('tiered', { penthouse: false, parapet: 1.2, roofMech: 0.3 }) },
  { id: 'dome', name: 'Glass dome', p: R('dome', { penthouse: false, parapet: 1.1, roofMech: 0.3 }) },
  { id: 'helipad', name: 'Helipad', p: R('helipad', { helipad: true, railing: true, parapet: 1.3 }) },
  { id: 'antenna', name: 'Communications mast', p: R('antenna', { antenna: true, roofMech: 0.8 }) },
  { id: 'spire', name: 'Architectural spire', p: R('spire', { spire: true, roofMech: 0.3 }) },
  { id: 'multiSpire', name: 'Multiple spires', p: R('multiSpire', { penthouse: true, spire: true, roofMech: 0.3 }) },
  { id: 'diagridCrown', name: 'Diagrid crown', p: R('diagridCrown', { parapet: 1.1, roofMech: 0.5 }) },
  { id: 'techSteel', name: 'Exposed steel masts', p: R('techSteel', { railing: true, roofMech: 1 }) },
  { id: 'terraced', name: 'Terraced rooftop', p: R('terraced', { crown: 'stepped', penthouse: false, railing: false, parapet: 1.1, roofMech: 0.2 }) },
  { id: 'skyGarden', name: 'Sky garden', p: R('skyGarden', { parapet: 1.2, penthouse: false, roofMech: 0.15 }) },
  { id: 'observation', name: 'Observation deck', p: R('observation', { parapet: 0.9, penthouse: false, roofMech: 0.15 }) },
  { id: 'illuminated', name: 'Illuminated crown', p: R('illuminated', { parapet: 1.2, roofMech: 0.6 }) },
  { id: 'cantilever', name: 'Cantilevered roof', p: R('cantilever', { parapet: 1.1, penthouse: false, roofMech: 0.2 }) },
  { id: 'geometric', name: 'Faceted geometry', p: R('geometric', { penthouse: false, parapet: 1.1, roofMech: 0.2 }) },
];
export const roofPatch = (id: RoofId): RoofParams => ROOFS.find((r) => r.id === id)!.p;
/** Roof forms with an open deck the stair can reach. */
export const roofHasDeck = (r: RoofId, crown: string) => crown !== 'sloped' && !['geometric', 'tiered', 'curved'].includes(r);

export interface InteriorParams {
  interiors: boolean; interiorType: FloorType | 'auto'; interiorStyle: InteriorStyle; interiorDensity: number; furnitureDensity: number;
  roomLayout: RoomLayout; wallMat: WallMat; floorMat: FloorMat; ceilMat: CeilMat; interiorLight: LightMood; interiorBright: number; palette: PaletteId;
  furnSet: FurnSet; arrangement: Arrangement; woodTone: number; matVar: number; furnSeed: number; decor: number;
  /** per-floor overrides, keyed by level index */
  floorTypes: Record<number, FloorType>;
}
export interface TransportParams {
  elevators: number; cabin: CabinId; liftMat: LiftMat; liftLight: LiftLight; liftSpeed: number; liftDoor: number; serviceLift: boolean;
  stairType: StairType; stairMat: StairMat; railMat: RailMat; stairLight: number; stairShow: boolean; roofAccess: boolean;
}
export const INTERIOR_DEFAULTS: InteriorParams & TransportParams = {
  interiors: true, interiorType: 'auto', interiorStyle: 'auto', interiorDensity: 0.6, furnitureDensity: 0.8, roomLayout: 'auto', wallMat: 'auto',
  floorMat: 'auto', ceilMat: 'auto', interiorLight: 'auto', interiorBright: 1, palette: 'auto', furnSet: 'auto', arrangement: 'auto', woodTone: 0.35,
  matVar: 0.5, furnSeed: 1, decor: 0.75, floorTypes: {},
  elevators: 6, cabin: 'steel', liftMat: 'steel', liftLight: 'cove', liftSpeed: 1, liftDoor: 1, serviceLift: true,
  stairType: 'commercial', stairMat: 'terrazzo', railMat: 'steel', stairLight: 1, stairShow: true, roofAccess: true,
};
/** Changing these only refurnishes the floors, the shell stays. */
export const INTERIOR_KEYS: (keyof InteriorParams)[] = [
  'interiors', 'interiorType', 'interiorStyle', 'interiorDensity', 'furnitureDensity', 'roomLayout', 'wallMat', 'floorMat', 'ceilMat', 'interiorLight',
  'interiorBright', 'palette', 'furnSet', 'arrangement', 'woodTone', 'matVar', 'furnSeed', 'decor', 'floorTypes',
];
export const TRANSPORT_KEYS: (keyof TransportParams)[] = ['elevators', 'serviceLift', 'stairType', 'stairMat', 'railMat', 'stairLight', 'roofAccess', 'liftMat', 'cabin', 'liftLight'];
