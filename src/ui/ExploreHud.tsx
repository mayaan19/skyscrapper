import { useEffect, useRef, useState } from 'react';
import type { Place } from '../game/explorer';
import { typeName } from '../state/options';
import { store, useExplore, useStatus, useView } from '../state/store';
import { cn } from '../utils/cn';
import { Button, Range } from './controls';

export interface WalkActions { resume(): void; goto(p: Place): void; choose(level: number): void; closePad(): void }

const card = 'pointer-events-auto rounded-lg border border-line bg-panel/92 text-ink backdrop-blur-md';
const label = (level: number) => (level === 0 ? 'Lobby' : `Floor ${level + 1}`);
const Key = ({ children }: { children: string }) => <kbd className="rounded border border-white/25 bg-black/40 px-1.5 py-0.5 font-sans text-[11.5px] font-medium text-ink">{children}</kbd>;

const KEYS: [string[], string][] = [
  [['W', 'A', 'S', 'D'], 'walk'], [['Shift'], 'run'], [['Space'], 'jump'], [['C'], 'crouch'], [['E'], 'doors, lifts'], [['Esc'], 'pause'],
];

/** Lift control panel: click a floor, or type its number and press Enter. */
export function Keypad({ act }: { act: WalkActions }) {
  const pad = useExplore().keypad!, types = useStatus().types;
  const [text, setText] = useState('');
  const field = useRef<HTMLInputElement>(null), here = useRef<HTMLButtonElement>(null);
  useEffect(() => { field.current?.focus(); here.current?.scrollIntoView({ block: 'center' }); }, []);
  const n = text.trim().toUpperCase() === 'L' ? 1 : Number(text), ok = Number.isInteger(n) && n >= 1 && n <= pad.top + 1;
  return (
    <div className="absolute inset-0 grid place-items-center bg-black/35">
      <section role="dialog" aria-label="Choose a floor" className={cn(card, 'flex max-h-[78vh] w-[360px] flex-col p-4')}>
        <div className="flex items-baseline justify-between"><h2 className="text-[16px] font-semibold">Choose a floor</h2><span className="text-[13px] text-dim">You are at {label(pad.at).toLowerCase()}</span></div>
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (ok) act.choose(n - 1); }}>
          <input
            ref={field} value={text} inputMode="numeric" aria-label="Floor number" placeholder={`1 to ${pad.top + 1}`} onChange={(e) => setText(e.target.value.replace(/[^\dlL]/g, '').slice(0, 3))}
            onKeyDown={(e) => { if (e.key === 'Escape') act.closePad(); }}
            className="min-w-0 flex-1 rounded-md border border-line bg-black/30 px-3 py-1.5 text-[14px] tabular-nums outline-none placeholder:text-dim focus:border-white/40"
          />
          <button type="submit" disabled={!ok} className="rounded-md bg-accent px-4 py-1.5 text-[13px] font-medium text-black disabled:opacity-40">Go</button>
        </form>
        <div className="scroll mt-3 grid min-h-0 grid-cols-5 gap-1.5 overflow-y-auto pr-1">
          {Array.from({ length: pad.top + 1 }, (_, i) => (
            <button
              key={i} ref={i === pad.at ? here : undefined} type="button" title={types[i] ? typeName(types[i]) : undefined} aria-current={i === pad.at} onClick={() => act.choose(i)}
              className={cn('rounded-md py-2 text-[13.5px] tabular-nums transition-colors', i === pad.at ? 'bg-ink text-black' : 'bg-white/[0.07] hover:bg-white/20')}
            >{i === 0 ? 'L' : i + 1}</button>
          ))}
        </div>
        <Button className="mt-3" onClick={act.closePad}>Close</Button>
      </section>
    </div>
  );
}

function Pause({ act, first }: { act: WalkActions; first: boolean }) {
  const s = useStatus(), v = useView(), e = useExplore(), N = Math.max(1, s.floors);
  const [floor, setFloor] = useState(v.floor);
  return (
    <div className="absolute inset-0 grid place-items-center bg-black/45" onPointerDown={(q) => { if (q.target === q.currentTarget) act.resume(); }}>
      <section role="dialog" aria-label="Walk paused" className={cn(card, 'w-[380px] p-5')}>
        <h2 className="text-[17px] font-semibold">{first ? 'Explore on foot' : 'Walk paused'}</h2>
        <p className="mt-1 text-[13px] text-dim">You are at: {e.level < N ? `${label(e.level)}, ${e.room.toLowerCase()}` : 'roof deck'}</p>
        <button type="button" autoFocus onClick={act.resume} className="mt-4 w-full rounded-md bg-accent py-2.5 text-[14px] font-medium text-black hover:bg-accent/85">{first ? 'Start walking' : 'Continue walking'}</button>
        <h3 className="mt-5 text-[13px] font-semibold">Go to</h3>
        <div className="mt-2 grid grid-cols-3 gap-1.5">
          <Button onClick={() => act.goto('street')}>Street</Button><Button onClick={() => act.goto('lobby')}>Lobby</Button><Button disabled={!s.roofDeck} onClick={() => act.goto('roof')}>Roof</Button>
        </div>
        <div className="mt-3 flex items-end gap-3">
          <div className="flex-1"><Range label={s.types[floor - 1] ? typeName(s.types[floor - 1]) : 'Floor'} min={1} max={N} step={1} value={Math.min(floor, N)} onChange={setFloor} show={`Floor ${floor}`} /></div>
          <Button onClick={() => act.goto(floor - 1)}>Go</Button>
        </div>
        <h3 className="mt-5 text-[13px] font-semibold">Controls</h3>
        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12.5px] text-dim">
          {KEYS.map(([k, t]) => <div key={t} className="flex items-center gap-1.5"><dt className="flex gap-0.5">{k.map((q) => <Key key={q}>{q}</Key>)}</dt><dd>{t}</dd></div>)}
        </dl>
        <div className="mt-4"><Range label="Mouse sensitivity" min={0.2} max={3} step={0.05} value={v.sens} onChange={(x) => store.setView({ sens: x })} show={`${Math.round(v.sens * 100)}%`} /></div>
        <Button className="mt-4 w-full" onClick={() => store.setView({ explore: false })}>Leave the building</Button>
      </section>
    </div>
  );
}

/** What the interior viewpoints and the walk have in common: the action under the cursor. */
export function Prompt() {
  const { prompt } = useExplore();
  if (!prompt) return null;
  const passive = prompt.startsWith('Lift is') || prompt.startsWith('Step');
  return <p role="status" className={cn(card, 'pointer-events-none flex items-center gap-2.5 px-3.5 py-2 text-[14px]')}>{!passive && <Key>E</Key>}{prompt}</p>;
}

export function ExploreHud({ act }: { act: WalkActions }) {
  const e = useExplore(), s = useStatus();
  const [first, setFirst] = useState(true), [hint, setHint] = useState(false);
  useEffect(() => { if (!e.locked) return; setFirst(false); setHint(true); const t = setTimeout(() => setHint(false), 9000); return () => clearTimeout(t); }, [e.locked]);
  const lift = e.lift, where = e.level < s.floors ? label(e.level) : 'Roof';
  return (
    <div className="pointer-events-none fixed inset-0 z-30 max-md:hidden">
      {e.locked && !e.keypad && <span aria-hidden className={cn('absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border transition-all', e.prompt ? 'size-4 border-white/90' : 'size-1.5 border-black/40 bg-white/85')} />}
      <div className={cn(card, 'pointer-events-none absolute left-4 top-4 min-w-[176px] px-3.5 py-2.5')}>
        <div className="text-[19px] font-medium leading-tight">{lift?.moving ? `${label(lift.at)} to ${label(lift.to).toLowerCase()}` : where}</div>
        <div className="text-[13px] text-soft">{e.room}{e.type !== 'outside' && e.type !== 'roof' && e.type !== 'lobby' && s.types[e.level] && e.room !== typeName(s.types[e.level]) && <span className="text-dim">, {typeName(s.types[e.level]).toLowerCase()}</span>}</div>
      </div>
      <div className="absolute inset-x-0 bottom-[16%] flex justify-center">{e.locked && !e.keypad && <Prompt />}</div>
      {e.locked && !e.keypad && hint && (
        <p className={cn(card, 'pointer-events-none absolute bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-4 px-4 py-2 text-[12.5px] text-soft')}>
          {KEYS.map(([k, t]) => <span key={t} className="flex items-center gap-1.5 whitespace-nowrap">{k.map((q) => <Key key={q}>{q}</Key>)}{t}</span>)}
          {e.drag && <span>drag to look</span>}
        </p>
      )}
      {e.keypad ? <Keypad act={act} /> : !e.locked && <Pause act={act} first={first} />}
    </div>
  );
}
