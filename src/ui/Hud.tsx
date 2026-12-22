import { useEffect, useState } from 'react';
import { cn } from '../utils/cn';
import { typeName } from '../state/options';
import { store, useStatus, useView } from '../state/store';
import { Prompt } from './ExploreHud';
import { CAMERAS } from './Panel';

const INDOORS = ['inside', 'liftLobby', 'stairs'];

const nf = new Intl.NumberFormat('en-US');
const card = 'pointer-events-auto rounded-lg border border-line bg-panel/90 backdrop-blur-md';

function Stat({ value, unit, label }: { value: string; unit?: string; label: string }) {
  return (
    <div>
      <div className="text-[22px] font-medium leading-none tabular-nums text-ink">{value}{unit && <span className="ml-0.5 text-[14px] text-soft">{unit}</span>}</div>
      <div className="mt-1 text-[12px] text-dim">{label}</div>
    </div>
  );
}

function FloorCard() {
  const v = useView(), s = useStatus();
  const n = Math.max(1, s.floors);
  const type = s.types[v.floor - 1], kind = type ? typeName(type) : v.floor <= s.podiumFloors ? 'Podium' : 'Tower';
  const go = (f: number) => store.setView({ floor: Math.max(1, Math.min(n, f)) });
  const btn = 'grid size-7 place-items-center rounded-md bg-white/[0.07] text-[15px] text-ink hover:bg-white/15 disabled:opacity-35';
  return (
    <section className={cn(card, 'w-[252px] p-3 max-md:hidden')} aria-label="Floor selector">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 text-[13px] text-soft">Floor <span className="tabular-nums text-ink">{v.floor}</span> of {n}<span className="block truncate text-[12px] text-dim">{kind}</span></div>
        <button type="button" className={btn} aria-label="Floor down" disabled={v.floor <= 1} onClick={() => go(v.floor - 1)}>−</button>
        <button type="button" className={btn} aria-label="Floor up" disabled={v.floor >= n} onClick={() => go(v.floor + 1)}>+</button>
      </div>
      <input type="range" aria-label="Floor" min={1} max={n} step={1} value={v.floor} onChange={(e) => go(Number(e.target.value))} className="range mt-2.5" style={{ '--fill': `${((v.floor - 1) / Math.max(1, n - 1)) * 100}%` } as React.CSSProperties} />
      <div className="mt-3 grid grid-cols-3 gap-1.5 text-[12.5px]">
        {([
          ['Go inside', v.camera === 'inside', () => store.goto('inside')],
          ['Hide above', v.hideAbove, () => store.setView({ hideAbove: !v.hideAbove })],
          ['Section', v.section, () => store.setView({ section: !v.section })],
        ] as const).map(([name, on, fn]) => (
          <button key={name} type="button" aria-pressed={on} onClick={fn} className={cn('rounded-md py-1.5 transition-colors', on ? 'bg-ink text-black' : 'bg-white/[0.07] text-ink hover:bg-white/15')}>{name}</button>
        ))}
      </div>
      <button type="button" disabled={!s.ready} onClick={() => store.setView({ explore: true, hideAbove: false, section: false })} className="mt-1.5 w-full rounded-md bg-accent py-2 text-[13.5px] font-medium text-black hover:bg-accent/85 disabled:opacity-40">{INDOORS.includes(v.camera) ? 'Walk from here' : 'Explore on foot'}</button>
    </section>
  );
}

export function Hud() {
  const s = useStatus(), v = useView();
  const [hint, setHint] = useState(false);
  useEffect(() => {
    if (!INDOORS.includes(v.camera)) { setHint(false); return; }
    setHint(true);
    const t = setTimeout(() => setHint(false), 6000);
    return () => clearTimeout(t);
  }, [v.camera, v.cameraNonce]);
  return (
    <div className="pointer-events-none fixed inset-0 z-10 md:right-[388px]">
      <div className="absolute left-4 top-4 space-y-2">
        <header className={cn(card, 'w-[252px] px-3.5 py-3 max-md:w-auto')}>
          <h1 className="text-[15px] font-semibold text-ink">Skyscraper Generator</h1>
          <div className="mt-3 flex gap-5">
            <Stat value={s.height.toFixed(1)} unit="m" label={s.tip > s.height + 1 ? `Roof, tip ${s.tip.toFixed(0)} m` : 'Building height'} />
            <Stat value={String(s.floors)} label="Floors" />
            <Stat value={nf.format(Math.round(s.gfa / 100) / 10)} unit="k m²" label="Floor area" />
          </div>
          <p className="mt-3 border-t border-line pt-2 text-[11.5px] tabular-nums text-dim max-md:hidden">
            {nf.format(Math.round(s.tris / 1000))}k triangles, {s.draws} draws, built in {s.buildMs} ms
          </p>
        </header>
        <FloorCard />
      </div>
      {hint && <p className={cn(card, 'absolute left-1/2 top-4 -translate-x-1/2 px-3 py-1.5 text-[13px] text-soft max-md:hidden')}>Drag to look around, walk with W A S D, open doors with E.</p>}
      {INDOORS.includes(v.camera) && <div className="absolute inset-x-0 bottom-20 flex justify-center max-md:hidden"><Prompt /></div>}
      <nav className="absolute inset-x-0 bottom-4 flex justify-center px-4 max-md:hidden" aria-label="Camera viewpoints">
        <div className={cn(card, 'flex overflow-x-auto p-1')}>
          {CAMERAS.map((c) => (
            <button key={c.id} type="button" aria-pressed={v.camera === c.id} onClick={() => store.goto(c.id)}
              className={cn('rounded-md px-3 py-1.5 text-[13px] transition-colors', v.camera === c.id ? 'bg-ink font-medium text-black' : 'text-soft hover:bg-white/10 hover:text-ink')}>{c.name}</button>
          ))}
        </div>
      </nav>
      {s.busy && <div className="absolute inset-0 grid place-items-center bg-black/45"><p role="status" className={cn(card, 'px-4 py-3 text-[14px]')}>{s.busy}</p></div>}
    </div>
  );
}
