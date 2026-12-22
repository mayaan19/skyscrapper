import { useState } from 'react';
import { cn } from '../utils/cn';
import {
  DEFAULTS, HERO_PRESETS, randomParams, shapePatch, STYLE_PRESETS, type Params, type ShapeId, type StyleId,
} from '../state/params';
import { store, useParams, useStatus, useView, type CameraId } from '../state/store';
import { Button, Choice, Color, Group, Segmented, Slider, Switch, Toggle } from './controls';
import { Icon, ShapeIcon, type TabIcon } from './icons';

const SHAPES: { id: ShapeId; name: string }[] = [
  { id: 'rect', name: 'Rectangle' }, { id: 'square', name: 'Square' }, { id: 'L', name: 'L shape' }, { id: 'U', name: 'U shape' },
  { id: 'T', name: 'T shape' }, { id: 'triangle', name: 'Triangle' }, { id: 'hexagon', name: 'Hexagon' }, { id: 'cylinder', name: 'Cylinder' },
  { id: 'oval', name: 'Oval' }, { id: 'chamfer', name: 'Chamfered' }, { id: 'tapered', name: 'Tapered' }, { id: 'twisted', name: 'Twisted' },
  { id: 'stepped', name: 'Stepped' }, { id: 'diagrid', name: 'Diagrid' },
];
const STYLES: { id: StyleId; name: string; note: string }[] = [
  { id: 'modern', name: 'Modern glass', note: 'Unitised curtain wall, slim fins, open colonnade' },
  { id: 'artdeco', name: 'Art deco', note: 'Stone piers, bronze spandrels, stepped crown' },
  { id: 'brutalist', name: 'Brutalist', note: 'Board-marked concrete, deep recesses, heavy fins' },
  { id: 'postmodern', name: 'Postmodern', note: 'Punched stone windows, string courses, wedge roof' },
  { id: 'international', name: 'International', note: 'Expressed structural grid with I-section mullions' },
  { id: 'hightech', name: 'High tech', note: 'Exposed bracing, sunshades, helipad' },
  { id: 'parametric', name: 'Parametric', note: 'Vertical fins that swell in waves' },
];
type Tab = { id: TabIcon; name: string; title: string };
const TABS: Tab[] = [
  { id: 'presets', name: 'Presets', title: 'Presets' }, { id: 'shape', name: 'Shape', title: 'Shape' }, { id: 'style', name: 'Style', title: 'Style' },
  { id: 'facade', name: 'Facade', title: 'Facade' }, { id: 'ground', name: 'Ground', title: 'Ground and base plate' }, { id: 'roof', name: 'Roof', title: 'Roof' },
  { id: 'weather', name: 'Weathering', title: 'Weathering' }, { id: 'imperfect', name: 'Imperfections', title: 'Imperfections' },
  { id: 'light', name: 'Lighting', title: 'Lighting' }, { id: 'camera', name: 'Camera', title: 'Camera' },
];
const set = (p: Partial<Params>) => store.setParams(p);

function ShapeTab({ p }: { p: Params }) {
  const roundPlan = p.shape === 'cylinder' || p.shape === 'oval';
  return (
    <>
      <Group title="Footprint">
        <div role="radiogroup" aria-label="Shape" className="grid grid-cols-4 gap-1.5">
          {SHAPES.map((s) => (
            <button
              key={s.id} type="button" role="radio" aria-checked={p.shape === s.id} onClick={() => set(shapePatch(s.id, p))}
              className={cn('flex flex-col items-center gap-1 rounded-md px-1 py-2 text-[11.5px] transition-colors', p.shape === s.id ? 'bg-ink text-black' : 'bg-white/[0.05] text-soft hover:bg-white/10 hover:text-ink')}
            >
              <ShapeIcon id={s.id} />{s.name}
            </button>
          ))}
        </div>
      </Group>
      <Group title="Size">
        <Slider k="floors" label="Number of floors" min={6} max={140} step={1} />
        <Slider k="width" label={p.shape === 'cylinder' ? 'Diameter' : 'Building width'} min={22} max={80} step={0.5} unit="m" />
        <Slider k="depth" label="Building depth" min={22} max={80} step={0.5} unit="m" disabled={p.shape === 'square' || p.shape === 'cylinder'} />
        <Slider k="floorHeight" label="Floor height" min={3.2} max={5.2} step={0.05} unit="m" />
      </Group>
      <Group title="Form">
        <Slider k="taper" label="Taper amount" min={0} max={0.7} step={0.01} pct />
        <Slider k="twist" label="Twist amount" min={-240} max={240} step={1} unit="°" />
        <Slider k="chamfer" label="Chamfer size" min={0} max={12} step={0.1} unit="m" disabled={roundPlan} />
        <Slider k="setback" label="Setback amount" min={0} max={7} step={0.1} unit="m" />
        <Slider k="setbackEvery" label="Setback every N floors" min={4} max={48} step={1} disabled={p.setback < 0.05} />
        <Slider k="crownTaper" label="Crown taper" min={0} max={0.8} step={0.01} pct />
      </Group>
    </>
  );
}

function StyleTab({ p }: { p: Params }) {
  return (
    <>
      <Group title="Architecture">
        <div role="radiogroup" aria-label="Style" className="space-y-1.5">
          {STYLES.map((s) => (
            <button
              key={s.id} type="button" role="radio" aria-checked={p.style === s.id}
              onClick={() => set({ ...STYLE_PRESETS[s.id], style: s.id, ...(p.shape === 'diagrid' ? { structure: 'diagrid' as const } : {}), ...(p.shape === 'stepped' ? { setback: Math.max(2.4, p.setback) } : {}) })}
              className={cn('block w-full rounded-md px-3 py-2 text-left transition-colors', p.style === s.id ? 'bg-ink text-black' : 'bg-white/[0.05] text-ink hover:bg-white/10')}
            >
              <span className="block text-[13.5px] font-medium">{s.name}</span>
              <span className={cn('block text-[12px]', p.style === s.id ? 'text-black/65' : 'text-dim')}>{s.note}</span>
            </button>
          ))}
        </div>
      </Group>
      <Group title="Exposed structure">
        <Segmented label="Exposed structure" value={p.structure} onChange={(x) => set({ structure: x })}
          options={[{ id: 'none', name: 'None' }, { id: 'xbrace', name: 'X bracing' }, { id: 'diagrid', name: 'Diagrid' }]} />
      </Group>
    </>
  );
}

function FacadeTab() {
  return (
    <>
      <Group title="Windows">
        <Choice k="windowType" label="Window type" options={[{ id: 'full', name: 'Full height' }, { id: 'punched', name: 'Punched' }, { id: 'ribbon', name: 'Ribbon' }, { id: 'grid', name: 'Grid' }]} />
        <Slider k="windowWidth" label="Window width" min={0.3} max={1} step={0.01} pct />
        <Slider k="windowHeight" label="Window height" min={0.4} max={1} step={0.01} pct />
        <Slider k="mullionSpacing" label="Mullion spacing" min={1} max={5} step={0.05} unit="m" />
        <Slider k="spandrel" label="Spandrel height" min={0.55} max={2.2} step={0.05} unit="m" />
        <Slider k="finDepth" label="Fin depth" min={0} max={1.4} step={0.01} unit="m" />
      </Group>
      <Group title="Glass">
        <Color k="glassColor" label="Glass colour" swatches={['#7fa1b0', '#8aa79c', '#9aa3a4', '#a08f7a', '#47555b']} />
        <Slider k="glassReflect" label="Reflectivity" min={0} max={1} step={0.01} pct />
        <Slider k="tintVariation" label="Tint variation" min={0} max={1} step={0.01} pct />
      </Group>
      <Group title="Solid materials">
        <Color k="frameColor" label="Frame" swatches={['#a3a9ad', '#c9ccca', '#4d5256', '#6b5b48', '#35302b']} />
        <Color k="panelColor" label="Panel" swatches={['#7d878d', '#e6e3dc', '#aeb6ba', '#756347', '#8a6a5b']} />
        <Color k="stoneColor" label="Stone and concrete" swatches={['#cfc2a8', '#cfae98', '#b9b1a4', '#aba69c', '#8f8b84']} />
      </Group>
    </>
  );
}

function GroundTab({ p }: { p: Params }) {
  const st = useStatus();
  return (
    <>
      <Group title="Base plate">
        <Slider k="plateSize" label="Base plate size" min={70} max={200} step={1} unit="m" />
        {st.plate > p.plateSize + 0.6 && <p className="text-[12px] leading-snug text-dim">Extended to {st.plate.toFixed(0)} m so the building, steps and road fit.</p>}
        <Choice k="plaza" label="Plaza material" options={[{ id: 'granite', name: 'Granite' }, { id: 'concrete', name: 'Concrete' }, { id: 'travertine', name: 'Travertine' }, { id: 'basalt', name: 'Basalt' }]} />
      </Group>
      <Group title="Entrance and lobby">
        <Slider k="groundHeight" label="Ground floor height" min={5} max={13} step={0.1} unit="m" />
        <Choice k="entranceSide" label="Entrance side" options={[{ id: 'front', name: 'Front' }, { id: 'right', name: 'Right' }, { id: 'back', name: 'Back' }, { id: 'left', name: 'Left' }]} />
        <Slider k="entrancePos" label="Entrance position" min={-1} max={1} step={0.02} />
        <Slider k="canopySize" label="Canopy size" min={0.6} max={2} step={0.02} pct />
        <Toggle k="revolving" label="Revolving door" />
      </Group>
      <Group title="Podium">
        <Toggle k="podium" label="Podium" />
        <Slider k="podiumHeight" label="Podium height" min={9} max={42} step={0.5} unit="m" disabled={!p.podium} />
      </Group>
      <Group title="Plaza props">
        <Toggle k="bollards" label="Bollards" /><Toggle k="planters" label="Planters and trees" /><Toggle k="benches" label="Benches" />
        <Toggle k="lamps" label="Lamp posts" /><Toggle k="drains" label="Drainage grates" />
      </Group>
    </>
  );
}

function RoofTab({ p }: { p: Params }) {
  const s = p.crown === 'sloped', note = 'needs a flat top';
  return (
    <>
      <Group title="Crown">
        <Choice k="crown" label="Roof form" options={[{ id: 'flat', name: 'Flat' }, { id: 'stepped', name: 'Stepped' }, { id: 'sloped', name: 'Sloped' }]} />
        <Slider k="parapet" label="Parapet height" min={0.9} max={5} step={0.1} unit="m" />
      </Group>
      <Group title="Roof equipment">
        <Toggle k="penthouse" label="Mechanical penthouse" disabled={s} note={note} />
        <Toggle k="helipad" label="Helipad" disabled={s} note={note} />
        <Toggle k="waterTank" label="Water tank" disabled={s} note={note} />
        <Toggle k="railing" label="Roof railing" disabled={s} note={note} />
        <Toggle k="spire" label="Spire" /><Toggle k="antenna" label="Antenna mast" />
      </Group>
    </>
  );
}

const WEAR_LEVELS: { name: string; v: Partial<Params> }[] = [
  { name: 'Pristine', v: { scratch: 0, glassScratch: 0, metalScratch: 0, chips: 0, streaks: 0, rain: 0, rust: 0, grime: 0.03 } },
  { name: 'Kept', v: { scratch: DEFAULTS.scratch, scratchDensity: DEFAULTS.scratchDensity, glassScratch: DEFAULTS.glassScratch, metalScratch: DEFAULTS.metalScratch, chips: DEFAULTS.chips, streaks: DEFAULTS.streaks, rain: DEFAULTS.rain, rust: DEFAULTS.rust, grime: DEFAULTS.grime } },
  { name: 'Aged', v: { scratch: 0.45, scratchDensity: 0.5, glassScratch: 0.3, metalScratch: 0.5, chips: 0.4, streaks: 0.55, rain: 0.5, rust: 0.28, grime: 0.55 } },
  { name: 'Neglected', v: { scratch: 0.8, scratchDensity: 0.75, glassScratch: 0.6, metalScratch: 0.8, chips: 0.8, streaks: 0.95, rain: 0.9, rust: 0.7, grime: 0.95 } },
];

function WeatherTab() {
  return (
    <>
      <Group title="Condition">
        <div className="grid grid-cols-4 gap-1.5">{WEAR_LEVELS.map((w) => <Button key={w.name} className="px-1 text-[12.5px]" onClick={() => set({ ...w.v, off: {} })}>{w.name}</Button>)}</div>
      </Group>
      <Group title="Scratches">
        <Slider k="scratch" label="Scratch intensity" min={0} max={1} step={0.01} pct switchable />
        <Slider k="scratchDensity" label="Scratch density" min={0} max={1} step={0.01} pct switchable />
        <Slider k="scratchScale" label="Scratch scale" min={0} max={1} step={0.01} pct />
        <Slider k="glassScratch" label="Glass scratches" min={0} max={1} step={0.01} pct switchable />
        <Slider k="metalScratch" label="Metal panel scratches" min={0} max={1} step={0.01} pct switchable />
        <Slider k="chips" label="Concrete chips" min={0} max={1} step={0.01} pct switchable />
      </Group>
      <Group title="Dirt and water">
        <Slider k="streaks" label="Dirt streaks under windows" min={0} max={1} step={0.01} pct switchable />
        <Slider k="rain" label="Rain staining" min={0} max={1} step={0.01} pct switchable />
        <Slider k="rust" label="Rust streaks" min={0} max={1} step={0.01} pct switchable />
        <Slider k="grime" label="Dust and grime near ground" min={0} max={1} step={0.01} pct switchable />
      </Group>
    </>
  );
}

function ImperfectTab() {
  return (
    <>
      <Group title="Cladding">
        <Slider k="faded" label="Faded panels" min={0} max={1} step={0.01} pct switchable />
        <Slider k="colorVar" label="Panel colour variation" min={0} max={1} step={0.01} pct switchable />
        <Slider k="misalign" label="Misaligned panels" min={0} max={1} step={0.01} pct switchable />
      </Group>
      <Group title="Windows">
        <Slider k="darkWindows" label="Dark windows" min={0} max={1} step={0.01} pct switchable />
        <Slider k="brokenWindows" label="Broken windows" min={0} max={0.5} step={0.005} pct switchable />
        <Slider k="blinds" label="Blinds drawn" min={0} max={1} step={0.01} pct switchable />
      </Group>
      <Group title="Vandalism">
        <Slider k="graffiti" label="Graffiti near the base" min={0} max={1} step={0.01} pct switchable />
      </Group>
    </>
  );
}

function LightTab({ p }: { p: Params }) {
  const h = Math.floor(p.time), m = Math.floor((p.time - h) * 60);
  const quick = [['Morning', 8.2], ['Midday', 12.4], ['Afternoon', 15.4], ['Sunset', 17.72], ['Dusk', 18.35], ['Night', 21.5]] as const;
  return (
    <>
      <Group title="Time of day" action={<span className="text-[13px] tabular-nums text-soft">{String(h).padStart(2, '0')}:{String(m).padStart(2, '0')}</span>}>
        <div className="grid grid-cols-3 gap-1.5">
          {quick.map(([n, t]) => <Button key={n} pressed={Math.abs(p.time - t) < 0.02} onClick={() => set({ time: t })}>{n}</Button>)}
        </div>
        <Slider k="time" label="Time of day" min={0} max={24} step={0.05} unit="h" />
        <Slider k="sunAngle" label="Sun angle" min={-180} max={180} step={1} unit="°" />
        <Slider k="exposure" label="Exposure" min={0.4} max={2} step={0.01} />
      </Group>
      <Group title="Interior light">
        <Slider k="interiorGlow" label="Ceiling light glow" min={0} max={1.5} step={0.01} pct />
        <Slider k="litRatio" label="Lit floor area" min={0} max={1} step={0.01} pct />
      </Group>
      <Group title="Sky and air">
        <Slider k="clouds" label="Clouds" min={0} max={1} step={0.01} pct />
        <Slider k="fog" label="Fog" min={0} max={1} step={0.01} pct />
        <Toggle k="skyline" label="Distant skyline in sky and reflections" />
      </Group>
      <Group title="Shadows">
        <Toggle k="shadows" label="Sun shadows" />
        <Slider k="shadowSoft" label="Shadow softness" min={0} max={1} step={0.01} pct disabled={!p.shadows} />
      </Group>
    </>
  );
}

export const CAMERAS: { id: CameraId; name: string }[] = [
  { id: 'hero', name: 'Hero' }, { id: 'street', name: 'Street' }, { id: 'plaza', name: 'Plaza' }, { id: 'entrance', name: 'Entrance' }, { id: 'base', name: 'Base' },
  { id: 'facade', name: 'Facade' }, { id: 'roof', name: 'Roof' }, { id: 'aerial', name: 'Aerial' }, { id: 'inside', name: 'Inside' },
];

function CameraTab() {
  const v = useView();
  return (
    <>
      <Group title="Viewpoints">
        <div className="grid grid-cols-3 gap-1.5">{CAMERAS.map((c) => <Button key={c.id} pressed={v.camera === c.id} onClick={() => store.goto(c.id)}>{c.name}</Button>)}</div>
        <div className="flex items-center justify-between text-[13px] text-soft">Auto rotate<Switch label="Auto rotate" on={v.autoRotate} onChange={(x) => store.setView({ autoRotate: x })} /></div>
      </Group>
      <Group title="Cutaway">
        <div className="flex items-center justify-between text-[13px] text-soft">Hide floors above {v.floor}<Switch label="Hide floors above" on={v.hideAbove} onChange={(x) => store.setView({ hideAbove: x })} /></div>
        <div className="flex items-center justify-between text-[13px] text-soft">Vertical section<Switch label="Vertical section" on={v.section} onChange={(x) => store.setView({ section: x })} /></div>
        <div className={cn(!v.section && 'pointer-events-none opacity-40')}>
          <label htmlFor="secpos" className="mb-1 block text-[13px] text-soft">Section position</label>
          <input id="secpos" type="range" min={-0.98} max={0.98} step={0.01} value={v.sectionPos} disabled={!v.section} className="range"
            style={{ '--fill': `${((v.sectionPos + 0.98) / 1.96) * 100}%` } as React.CSSProperties} onChange={(e) => store.setView({ sectionPos: Number(e.target.value) })} />
        </div>
      </Group>
      <Group title="Render quality">
        <Segmented label="Render quality" value={v.quality} onChange={(q) => store.setView({ quality: q })}
          options={[{ id: 'performance', name: 'Fast' }, { id: 'balanced', name: 'Balanced' }, { id: 'ultra', name: 'Ultra' }]} />
        <p className="text-[12px] leading-snug text-dim">The image keeps refining while the camera rests.</p>
      </Group>
      <Group title="Controls">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[12.5px] text-dim">
          <dt className="text-soft">Drag</dt><dd>orbit, or look around when inside</dd>
          <dt className="text-soft">Right drag</dt><dd>pan</dd>
          <dt className="text-soft">Wheel</dt><dd>zoom, or walk when inside</dd>
          <dt className="text-soft">W A S D</dt><dd>walk when inside</dd>
        </dl>
      </Group>
    </>
  );
}

function PresetTab() {
  return (
    <Group title="Complete towers">
      <div className="space-y-1.5">
        {HERO_PRESETS.map((h) => (
          <button
            key={h.id} type="button" onClick={() => { const c = store.params; set({ ...DEFAULTS, time: c.time, sunAngle: c.sunAngle, clouds: c.clouds, fog: c.fog, ...h.params }); store.goto('hero', { hideAbove: false }); }}
            className="block w-full rounded-md bg-white/[0.05] px-3 py-2 text-left transition-colors hover:bg-white/10"
          >
            <span className="block text-[13.5px] font-medium text-ink">{h.name}</span>
            <span className="block text-[12px] text-dim">{h.note}</span>
          </button>
        ))}
      </div>
    </Group>
  );
}

export function Panel({ onExport }: { onExport: () => void }) {
  const p = useParams(), st = useStatus();
  const [tab, setTab] = useState<TabIcon>('shape');
  const [open, setOpen] = useState(true);
  const [seed, setSeed] = useState<string | null>(null);
  const cur = TABS.find((t) => t.id === tab)!;
  const commitSeed = () => {
    if (seed !== null) { const n = Math.abs(Math.floor(Number(seed))); if (Number.isFinite(n)) set({ seed: n % 1000000 }); }
    setSeed(null);
  };
  return (
    <aside className={cn('pointer-events-auto fixed inset-x-0 bottom-0 z-20 flex flex-col border-line bg-panel text-ink max-md:border-t md:inset-y-0 md:left-auto md:w-[388px] md:flex-row md:border-l', open ? 'max-md:h-[52dvh]' : 'max-md:h-auto')} aria-label="Controls">
      <nav className="flex shrink-0 overflow-x-auto border-line max-md:order-2 max-md:border-t md:w-[76px] md:flex-col md:overflow-y-auto md:border-r md:py-1.5" aria-label="Sections">
        {TABS.map((t) => (
          <button
            key={t.id} type="button" aria-current={t.id === tab} onClick={() => { setOpen(t.id !== tab || !open); setTab(t.id); if (window.innerWidth >= 768) setOpen(true); }}
            className={cn('flex min-w-[74px] flex-col items-center gap-1 px-1 py-2.5 text-[11px] transition-colors', t.id === tab ? 'text-accent' : 'text-dim hover:text-ink')}
          >
            <Icon id={t.id} />{t.name}
          </button>
        ))}
      </nav>
      <div className={cn('flex min-h-0 min-w-0 flex-1 flex-col', !open && 'max-md:hidden')}>
        <header className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="text-[17px] font-semibold">{cur.title}</h2>
        </header>
        <div className="scroll min-h-0 flex-1 overflow-y-auto">
          {tab === 'presets' && <PresetTab />}
          {tab === 'shape' && <ShapeTab p={p} />}
          {tab === 'style' && <StyleTab p={p} />}
          {tab === 'facade' && <FacadeTab />}
          {tab === 'ground' && <GroundTab p={p} />}
          {tab === 'roof' && <RoofTab p={p} />}
          {tab === 'weather' && <WeatherTab />}
          {tab === 'imperfect' && <ImperfectTab />}
          {tab === 'light' && <LightTab p={p} />}
          {tab === 'camera' && <CameraTab />}
        </div>
        <footer className="space-y-2 border-t border-line px-4 py-3">
          <div className="flex items-center gap-2 text-[13px]">
            <label htmlFor="seed" className="text-soft">Seed</label>
            <input
              id="seed" inputMode="numeric" value={seed ?? String(p.seed)} onChange={(e) => setSeed(e.target.value.replace(/\D/g, ''))} onBlur={commitSeed}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              className="w-20 rounded-md border border-line bg-black/25 px-2 py-1 tabular-nums outline-none focus:border-white/40"
            />
            <Button className="flex-1" onClick={() => set({ seed: Math.floor(Math.random() * 99999) })}>New seed</Button>
            <Button className="flex-1" onClick={() => { set({ ...DEFAULTS }); store.goto('hero', { hideAbove: false, section: false }); }}>Reset</Button>
          </div>
          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => { store.setParams(randomParams(store.params)); store.goto('hero', { hideAbove: false }); }}>Randomize</Button>
            <Button tone="accent" className="flex-1" disabled={!st.ready || !!st.busy} onClick={onExport}>Export GLB</Button>
          </div>
        </footer>
      </div>
    </aside>
  );
}
