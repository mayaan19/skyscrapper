import { useEffect, useId, useState, type ReactNode } from 'react';
import { cn } from '../utils/cn';
import type { Params } from '../state/params';
import { store, useParam } from '../state/store';

type NumKey = { [K in keyof Params]: Params[K] extends number ? K : never }[keyof Params];
type BoolKey = { [K in keyof Params]: Params[K] extends boolean ? K : never }[keyof Params];
type ColorKey = 'glassColor' | 'frameColor' | 'panelColor' | 'stoneColor';

const set = (p: Partial<Params>) => store.setParams(p);

export function Group({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="border-b border-line px-4 py-4 last:border-b-0">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h3 className="text-[13px] font-semibold text-ink">{title}</h3>
        {action}
      </div>
      <div className="space-y-3.5">{children}</div>
    </section>
  );
}

export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      className={cn('relative h-[18px] w-8 shrink-0 rounded-full transition-colors disabled:opacity-35', on ? 'bg-accent' : 'bg-white/15 hover:bg-white/25')}
    >
      <span className={cn('absolute left-[2px] top-[2px] size-[14px] rounded-full bg-white transition-transform duration-150', on && 'translate-x-[14px]')} />
    </button>
  );
}

export function Toggle({ k, label, disabled, note }: { k: BoolKey; label: string; disabled?: boolean; note?: string }) {
  const v = useParam(k) as boolean;
  return (
    <div className={cn('flex min-h-6 items-center justify-between gap-3 text-[13px]', disabled && 'opacity-45')}>
      <span className="text-soft">{label}{disabled && note ? <span className="ml-2 text-[12px] text-dim">{note}</span> : null}</span>
      <Switch on={v} label={label} disabled={disabled} onChange={(x) => set({ [k]: x } as Partial<Params>)} />
    </div>
  );
}

interface SliderProps {
  k: NumKey;
  label: string;
  min: number;
  max: number;
  step: number;
  unit?: string;
  /** show 0..1 values as percent */
  pct?: boolean;
  /** adds an on/off switch that keeps the value */
  switchable?: boolean;
  disabled?: boolean;
}

export function Slider({ k, label, min, max, step, unit, pct, switchable, disabled }: SliderProps) {
  const v = useParam(k) as number, off = useParam('off');
  const id = useId();
  const muted = switchable && !!off[k];
  const digits = pct ? 0 : step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
  const shown = pct ? v * 100 : v;
  const [text, setText] = useState<string | null>(null);
  useEffect(() => setText(null), [v]);
  const commit = () => {
    if (text === null) return;
    const n = Number(text.replace(',', '.'));
    if (Number.isFinite(n)) set({ [k]: Math.min(max, Math.max(min, pct ? n / 100 : n)) } as Partial<Params>);
    setText(null);
  };
  const fill = ((v - min) / (max - min)) * 100;
  return (
    <div className={cn(disabled && 'pointer-events-none opacity-40')}>
      <div className="mb-1 flex items-center gap-2 text-[13px]">
        <label htmlFor={id} className={cn('flex-1 truncate text-soft', muted && 'opacity-50')}>{label}</label>
        <span className="flex items-baseline gap-1">
          <input
            aria-label={`${label} value`} inputMode="decimal" value={text ?? shown.toFixed(digits)}
            onFocus={(e) => e.currentTarget.select()} onChange={(e) => setText(e.target.value)} onBlur={commit}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setText(null); e.currentTarget.blur(); } }}
            className="w-12 rounded border border-transparent bg-transparent py-0.5 text-right tabular-nums text-ink outline-none hover:border-line focus:border-white/40 focus:bg-black/30"
          />
          <span className="w-4 text-[12px] text-dim">{pct ? '%' : unit}</span>
        </span>
        {switchable && <Switch on={!muted} label={`${label} on`} onChange={(x) => set({ off: { ...off, [k]: !x } })} />}
      </div>
      <input
        id={id} type="range" min={min} max={max} step={step} value={v} disabled={disabled}
        onChange={(e) => set({ [k]: Number(e.target.value), ...(muted ? { off: { ...off, [k]: false } } : {}) } as Partial<Params>)}
        style={{ '--fill': `${fill}%` } as React.CSSProperties} className={cn('range', muted && 'opacity-40')}
      />
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; name: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-px overflow-hidden rounded-md bg-line p-px" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button
          key={o.id} type="button" role="radio" aria-checked={o.id === value} onClick={() => onChange(o.id)}
          className={cn('truncate bg-panel px-1.5 py-1.5 text-[12.5px] transition-colors', o.id === value ? 'bg-ink font-medium text-black' : 'text-soft hover:bg-white/10 hover:text-ink')}
        >
          {o.name}
        </button>
      ))}
    </div>
  );
}

export function Choice<K extends keyof Params>({ k, label, options }: { k: K; label: string; options: { id: Params[K] & string; name: string }[] }) {
  const v = useParam(k) as Params[K] & string;
  return (
    <div>
      <div className="mb-1.5 text-[13px] text-soft">{label}</div>
      <Segmented label={label} value={v} options={options} onChange={(x) => set({ [k]: x } as Partial<Params>)} />
    </div>
  );
}

const nativeSelect = 'w-full appearance-none rounded-md border border-line bg-black/25 px-2.5 py-1.5 pr-7 text-[13px] text-ink outline-none hover:border-white/25 focus:border-white/40 disabled:opacity-40';
/** Drop-down for longer option lists. */
export function Select<T extends string>({ label, value, options, onChange, disabled }: { label: string; value: T; options: { id: T; name: string }[]; onChange: (v: T) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="grid grid-cols-[1fr_172px] items-center gap-3">
      <label htmlFor={id} className={cn('truncate text-[13px] text-soft', disabled && 'opacity-45')}>{label}</label>
      <div className="relative">
        <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as T)} className={nativeSelect}>
          {options.map((o) => <option key={o.id} value={o.id} className="bg-panel">{o.name}</option>)}
        </select>
        <svg viewBox="0 0 12 12" className="pointer-events-none absolute right-2.5 top-1/2 size-2.5 -translate-y-1/2 text-dim" aria-hidden><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
      </div>
    </div>
  );
}
export function ParamSelect<K extends keyof Params>({ k, label, options, disabled }: { k: K; label: string; options: { id: Params[K] & string; name: string }[]; disabled?: boolean }) {
  const v = useParam(k) as Params[K] & string;
  return <Select label={label} value={v} options={options} disabled={disabled} onChange={(x) => set({ [k]: x } as Partial<Params>)} />;
}

/** Two-column list of named presets. */
export function PresetGrid<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: { id: T; name: string }[]; onPick: (id: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-1.5">
      {options.map((o) => (
        <button
          key={o.id} type="button" role="radio" aria-checked={o.id === value} onClick={() => onPick(o.id)}
          className={cn('rounded-md px-2.5 py-2 text-left text-[12.5px] leading-tight transition-colors', o.id === value ? 'bg-ink font-medium text-black' : 'bg-white/[0.05] text-soft hover:bg-white/10 hover:text-ink')}
        >{o.name}</button>
      ))}
    </div>
  );
}

/** Slider without a parameter behind it, for view settings. */
export function Range({ label, value, min, max, step, onChange, show, disabled }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; show: string; disabled?: boolean }) {
  const id = useId();
  return (
    <div className={cn(disabled && 'pointer-events-none opacity-40')}>
      <div className="mb-1 flex items-center justify-between text-[13px]"><label htmlFor={id} className="text-soft">{label}</label><span className="tabular-nums text-ink">{show}</span></div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} className="range" style={{ '--fill': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties} />
    </div>
  );
}
export function ViewToggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return <div className="flex min-h-6 items-center justify-between gap-3 text-[13px] text-soft">{label}<Switch label={label} on={on} onChange={onChange} /></div>;
}

export function Color({ k, label, swatches }: { k: ColorKey; label: string; swatches: string[] }) {
  const v = useParam(k);
  return (
    <div className="flex items-center gap-2 text-[13px]">
      <span className="flex-1 text-soft">{label}</span>
      {swatches.map((c) => (
        <button
          key={c} type="button" aria-label={`${label} ${c}`} onClick={() => set({ [k]: c })}
          className={cn('size-5 rounded-full border transition-transform hover:scale-110', c === v ? 'border-white ring-1 ring-white' : 'border-white/20')} style={{ background: c }}
        />
      ))}
      <label className="relative size-6 overflow-hidden rounded border border-white/25" style={{ background: v }}>
        <span className="sr-only">{label}, custom colour</span>
        <input type="color" value={v} onChange={(e) => set({ [k]: e.target.value })} className="absolute inset-0 size-full cursor-pointer opacity-0" />
      </label>
    </div>
  );
}

export function Button({ children, onClick, tone = 'plain', disabled, className, pressed }: {
  children: ReactNode; onClick: () => void; tone?: 'plain' | 'accent'; disabled?: boolean; className?: string; pressed?: boolean;
}) {
  return (
    <button
      type="button" onClick={onClick} disabled={disabled} aria-pressed={pressed}
      className={cn(
        'rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors disabled:opacity-40',
        tone === 'accent' ? 'bg-accent text-black hover:bg-accent/85' : pressed ? 'bg-ink text-black' : 'bg-white/[0.07] text-ink hover:bg-white/15',
        className,
      )}
    >
      {children}
    </button>
  );
}
