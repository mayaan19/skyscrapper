import { ENTRANCES, entrancePatch, FLOOR_TYPES, roofHasDeck, roofPatch, ROOFS, typeName, type FloorType } from '../state/options';
import type { Params } from '../state/params';
import { store, useParams, useStatus, useView, type CameraId } from '../state/store';
import { Button, Choice, Group, ParamSelect, PresetGrid, Select, Slider, Toggle, ViewToggle } from './controls';

const set = (p: Partial<Params>) => store.setParams(p);
/** Shows what is being edited, unless the camera already looks at it. */
const lookAt = (id: CameraId, near: CameraId[]) => { if (!near.includes(store.view.camera)) store.goto(id); };
const atEntrance = () => lookAt('approach', ['approach', 'entrance', 'street']);
const atRoof = () => lookAt('roof', ['roof', 'aerial']);

export function GroundTab() {
  const p = useParams();
  return (
    <>
      <Group title="Entrance">
        <PresetGrid label="Entrance type" value={p.entrance} options={ENTRANCES} onPick={(id) => { set(entrancePatch(id)); atEntrance(); }} />
      </Group>
      <Group title="Position">
        <Choice k="entranceSide" label="Side of the tower" options={[{ id: 'front', name: 'Front' }, { id: 'right', name: 'Right' }, { id: 'back', name: 'Back' }, { id: 'left', name: 'Left' }]} />
        <Slider k="entrancePos" label="Position along the side" min={-1} max={1} step={0.01} />
      </Group>
      <Group title="Doors">
        <Choice k="doorCfg" label="Door type" options={[{ id: 'revolving', name: 'Revolving' }, { id: 'sliding', name: 'Sliding' }, { id: 'swing', name: 'Swing' }, { id: 'mixed', name: 'Mixed' }]} />
        <Choice k="doorMat" label="Leaf material" options={[{ id: 'glass', name: 'Glass' }, { id: 'steel', name: 'Steel' }, { id: 'bronze', name: 'Bronze' }, { id: 'wood', name: 'Wood' }]} />
        <Choice k="frameMat" label="Frame" options={[{ id: 'steel', name: 'Steel' }, { id: 'black', name: 'Black' }, { id: 'bronze', name: 'Bronze' }, { id: 'white', name: 'White' }]} />
        <Slider k="entW" label="Portal width" min={6} max={18} step={0.1} unit="m" />
        <Slider k="entH" label="Portal height" min={3.5} max={14} step={0.1} unit="m" />
        <Slider k="entTint" label="Glass tint" min={0} max={1} step={0.01} pct />
      </Group>
      <Group title="Canopy and columns">
        <ParamSelect k="canopy" label="Canopy" options={[{ id: 'none', name: 'None' }, { id: 'slab', name: 'Slim slab' }, { id: 'glass', name: 'Glass' }, { id: 'wing', name: 'Curved wing' }, { id: 'arch', name: 'Glass arch' }, { id: 'deep', name: 'Deep timber soffit' }]} />
        <Slider k="canopyW" label="Canopy width" min={3.5} max={20} step={0.1} unit="m" disabled={p.canopy === 'none'} />
        <Slider k="canopyD" label="Canopy depth" min={2} max={9.5} step={0.1} unit="m" disabled={p.canopy === 'none'} />
        <ParamSelect k="columns" label="Columns" options={[{ id: 'none', name: 'None' }, { id: 'pair', name: 'Pair' }, { id: 'row', name: 'Row' }, { id: 'vee', name: 'V shaped' }, { id: 'blade', name: 'Blades' }, { id: 'grand', name: 'Grand order' }]} />
        <Choice k="entLight" label="Lighting" options={[{ id: 'off', name: 'Off' }, { id: 'downlights', name: 'Spots' }, { id: 'strips', name: 'Strips' }, { id: 'glow', name: 'Glow' }]} />
        <Slider k="entDetail" label="Ornament" min={0} max={1} step={0.01} pct />
      </Group>
      <Group title="Base">
        <Slider k="groundHeight" label="Lobby height" min={4.8} max={13} step={0.1} unit="m" />
        <Toggle k="podium" label="Podium" />
        <Slider k="podiumHeight" label="Podium height" min={9} max={40} step={0.5} unit="m" disabled={!p.podium} />
      </Group>
    </>
  );
}

export function RoofTab() {
  const p = useParams(), sloped = p.crown === 'sloped', note = 'needs a flat top', deck = roofHasDeck(p.roof, p.crown);
  return (
    <>
      <Group title="Roof type">
        <PresetGrid label="Roof type" value={p.roof} options={ROOFS} onPick={(id) => { set(roofPatch(id)); atRoof(); }} />
      </Group>
      <Group title="Crown">
        <Choice k="crown" label="Top of the tower" options={[{ id: 'flat', name: 'Flat' }, { id: 'stepped', name: 'Stepped' }, { id: 'sloped', name: 'Sloped' }]} />
        <Slider k="crownH" label="Crown height" min={0.5} max={1.6} step={0.01} pct />
        <Slider k="parapet" label="Parapet height" min={0.9} max={5} step={0.1} unit="m" />
        <Slider k="roofLight" label="Crown lighting" min={0} max={1.5} step={0.01} pct />
      </Group>
      <Group title="Roof equipment">
        <Toggle k="roofAccess" label="Stair to the roof deck" disabled={!deck} note="this roof has no deck" />
        <Toggle k="penthouse" label="Mechanical penthouse" disabled={sloped} note={note} />
        <Toggle k="helipad" label="Helipad" disabled={sloped} note={note} />
        <Toggle k="waterTank" label="Water tank" disabled={sloped} note={note} />
        <Toggle k="railing" label="Roof railing" disabled={sloped} note={note} />
        <Toggle k="spire" label="Spire" /><Toggle k="antenna" label="Antenna mast" />
        <Slider k="roofMech" label="Plant on the deck" min={0} max={1} step={0.01} pct disabled={sloped} />
      </Group>
    </>
  );
}

export function InteriorTab() {
  const p = useParams(), v = useView(), s = useStatus(), i = v.floor - 1, own = p.floorTypes[i], off = !p.interiors;
  const setFloor = (t: FloorType | 'auto') => { const f = { ...p.floorTypes }; if (t === 'auto') delete f[i]; else f[i] = t; set({ floorTypes: f }); };
  const auto = { id: 'auto' as const, name: 'Automatic' };
  return (
    <>
      <Group title="Use of the floors">
        <Toggle k="interiors" label="Furnished interiors" />
        <ParamSelect k="interiorType" label="Whole tower" disabled={off} options={[{ id: 'auto', name: 'Mixed programme' }, ...FLOOR_TYPES.filter((t) => t.id !== 'lobby')]} />
        <Select label={`Only floor ${v.floor}`} disabled={off || i === 0} value={own ?? 'auto'} onChange={setFloor}
          options={[{ id: 'auto' as FloorType | 'auto', name: s.types[i] ? `Automatic (${typeName(s.types[i])})` : 'Automatic' }, ...FLOOR_TYPES.filter((t) => t.id !== 'lobby')]} />
        <div className="grid grid-cols-3 gap-1.5">
          <Button className="px-1" pressed={v.camera === 'inside'} onClick={() => store.goto('inside')}>Go inside</Button>
          <Button className="px-1" pressed={v.camera === 'plan'} onClick={() => store.goto('plan')}>Floor plan</Button>
          <Button className="px-1" disabled={!Object.keys(p.floorTypes).length} onClick={() => set({ floorTypes: {} })}>Clear floors</Button>
        </div>
      </Group>
      <Group title="Character">
        <ParamSelect k="interiorStyle" label="Style" disabled={off} options={[auto, { id: 'nordic', name: 'Nordic' }, { id: 'corporate', name: 'Corporate' }, { id: 'dark', name: 'Dark timber' }, { id: 'classic', name: 'Classic' }, { id: 'industrial', name: 'Industrial' }, { id: 'gallery', name: 'Gallery' }]} />
        <ParamSelect k="palette" label="Colours" disabled={off} options={[auto, { id: 'graphite', name: 'Graphite' }, { id: 'sand', name: 'Sand' }, { id: 'forest', name: 'Forest' }, { id: 'ocean', name: 'Ocean' }, { id: 'clay', name: 'Clay' }, { id: 'plum', name: 'Plum' }]} />
        <ParamSelect k="wallMat" label="Walls" disabled={off} options={[auto, { id: 'paint', name: 'Paint' }, { id: 'wood', name: 'Timber' }, { id: 'stone', name: 'Stone' }, { id: 'acoustic', name: 'Acoustic slats' }, { id: 'concrete', name: 'Concrete' }]} />
        <ParamSelect k="floorMat" label="Floors" disabled={off} options={[auto, { id: 'carpet', name: 'Carpet' }, { id: 'oak', name: 'Oak' }, { id: 'marble', name: 'Marble' }, { id: 'terrazzo', name: 'Terrazzo' }, { id: 'concrete', name: 'Concrete' }]} />
        <ParamSelect k="ceilMat" label="Ceilings" disabled={off} options={[auto, { id: 'tiles', name: 'Tiles' }, { id: 'plaster', name: 'Plaster' }, { id: 'slats', name: 'Timber slats' }, { id: 'open', name: 'Exposed services' }]} />
        <Slider k="woodTone" label="Wood tone" min={0} max={1} step={0.01} pct disabled={off} />
        <Slider k="matVar" label="Colour variation" min={0} max={1} step={0.01} pct disabled={off} />
      </Group>
      <Group title="Rooms and furniture">
        <ParamSelect k="roomLayout" label="Layout" disabled={off} options={[auto, { id: 'cellular', name: 'Cellular offices' }, { id: 'open', name: 'Open' }, { id: 'mixed', name: 'Mixed' }]} />
        <ParamSelect k="arrangement" label="Arrangement" disabled={off} options={[auto, { id: 'regular', name: 'Regular' }, { id: 'staggered', name: 'Staggered' }, { id: 'loose', name: 'Loose' }]} />
        <ParamSelect k="furnSet" label="Furniture" disabled={off} options={[auto, { id: 'contemporary', name: 'Contemporary' }, { id: 'executive', name: 'Executive' }, { id: 'minimal', name: 'Minimal' }, { id: 'classic', name: 'Classic' }]} />
        <Slider k="interiorDensity" label="Rooms along the facade" min={0} max={1} step={0.01} pct disabled={off} />
        <Slider k="furnitureDensity" label="Furniture density" min={0.2} max={1} step={0.01} pct disabled={off} />
        <Slider k="decor" label="Plants and decor" min={0} max={1} step={0.01} pct disabled={off} />
        <Button className="w-full" disabled={off} onClick={() => set({ furnSeed: Math.floor(Math.random() * 9999) })}>New layout</Button>
      </Group>
      <Group title="Light">
        <ParamSelect k="interiorLight" label="Mood" disabled={off} options={[auto, { id: 'neutral', name: 'Neutral' }, { id: 'warm', name: 'Warm' }, { id: 'cool', name: 'Cool' }, { id: 'dramatic', name: 'Dramatic' }]} />
        <Slider k="interiorBright" label="Brightness" min={0.3} max={1.8} step={0.01} pct disabled={off} />
      </Group>
      <Group title="While looking inside">
        <ViewToggle label="Show ceilings" on={v.showCeilings} onChange={(x) => store.setView({ showCeilings: x })} />
        <ViewToggle label="Show furniture" on={v.showFurniture} onChange={(x) => store.setView({ showFurniture: x })} />
      </Group>
    </>
  );
}

export function LiftTab() {
  const p = useParams(), s = useStatus(), v = useView(), deck = roofHasDeck(p.roof, p.crown);
  return (
    <>
      <Group title="Lifts" action={<span className="text-[12px] tabular-nums text-dim">{s.lifts} shafts, {s.stairs} {s.stairs === 1 ? 'stair' : 'stairs'}</span>}>
        <Slider k="elevators" label="Passenger lifts" min={1} max={16} step={1} />
        <Toggle k="serviceLift" label="Service lift" />
        <ParamSelect k="cabin" label="Cabin" options={[{ id: 'steel', name: 'Brushed steel' }, { id: 'mirror', name: 'Mirror' }, { id: 'walnut', name: 'Walnut' }, { id: 'bronze', name: 'Bronze' }, { id: 'panorama', name: 'Glass' }]} />
        <ParamSelect k="liftMat" label="Doors and frames" options={[{ id: 'steel', name: 'Steel' }, { id: 'bronze', name: 'Bronze' }, { id: 'black', name: 'Black' }, { id: 'white', name: 'White' }]} />
        <Choice k="liftLight" label="Cabin light" options={[{ id: 'cove', name: 'Cove' }, { id: 'spots', name: 'Spots' }, { id: 'panel', name: 'Panel' }]} />
        <Slider k="liftSpeed" label="Travel speed" min={0.5} max={3} step={0.05} pct />
        <Slider k="liftDoor" label="Door speed" min={0.5} max={2.5} step={0.05} pct />
        <Button className="w-full" pressed={v.camera === 'liftLobby'} onClick={() => store.goto('liftLobby')}>Look at the lift lobby on floor {v.floor}</Button>
      </Group>
      <Group title="Stairs">
        <ParamSelect k="stairType" label="Main stair" options={[{ id: 'commercial', name: 'Commercial' }, { id: 'concrete', name: 'Concrete' }, { id: 'glass', name: 'Glass balustrade' }, { id: 'curved', name: 'Winding' }, { id: 'industrial', name: 'Steel grating' }]} />
        <ParamSelect k="stairMat" label="Treads" disabled={p.stairType === 'industrial'} options={[{ id: 'terrazzo', name: 'Terrazzo' }, { id: 'concrete', name: 'Concrete' }, { id: 'oak', name: 'Oak' }, { id: 'marble', name: 'Marble' }, { id: 'steel', name: 'Steel' }]} />
        <ParamSelect k="railMat" label="Handrails" options={[{ id: 'steel', name: 'Steel' }, { id: 'black', name: 'Black' }, { id: 'brass', name: 'Brass' }, { id: 'oak', name: 'Oak' }]} />
        <Slider k="stairLight" label="Stairwell light" min={0} max={2} step={0.05} pct />
        <Toggle k="roofAccess" label="Continue to the roof deck" disabled={!deck} note="this roof has no deck" />
        <Toggle k="stairShow" label="Show core in cutaways" />
        <Button className="w-full" pressed={v.camera === 'stairs'} onClick={() => store.goto('stairs')}>Look at the stairs on floor {v.floor}</Button>
      </Group>
    </>
  );
}
