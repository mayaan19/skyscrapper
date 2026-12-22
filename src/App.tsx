import { useEffect, useRef, useState } from 'react';
import { Engine, type EngineOptions } from './render/engine';
import { store, useExplore, useStatus, useView } from './state/store';
import { ExploreHud, Keypad, type WalkActions } from './ui/ExploreHud';
import { Hud } from './ui/Hud';
import { Panel } from './ui/Panel';

/** Query flags used by the automated visual checks: ?manual&tex=512&sky=512&shadow=1024&dpr=1&msaa=4&ui=0 */
function optionsFromUrl(): EngineOptions & { ui: boolean } {
  const q = new URLSearchParams(window.location.search);
  const num = (k: string) => (q.has(k) ? Number(q.get(k)) : undefined);
  return { manual: q.has('manual'), textureSize: num('tex'), skySize: num('sky'), shadow: num('shadow'), dpr: num('dpr'), msaa: num('msaa'), probe: num('probe'), ui: q.get('ui') !== '0' };
}

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const [error, setError] = useState('');
  const [opts] = useState(optionsFromUrl);
  const { ready } = useStatus(), { explore } = useView(), { keypad } = useExplore();
  const [act] = useState<WalkActions>(() => {
    const walk = () => engine.current?.walk;
    return { resume: () => walk()?.play('here'), goto: (p) => { walk()?.goto(p); walk()?.play('here'); }, choose: (i) => walk()?.choose(i), closePad: () => walk()?.closePad() };
  });

  useEffect(() => {
    if (!host.current) return;
    let e: Engine | null = null;
    try {
      e = new Engine(host.current, opts);
      engine.current = e;
      (window as unknown as Record<string, unknown>).__tower = { engine: e, store };
    } catch (err) {
      console.error(err);
      setError('This browser could not start WebGL 2. Turn on hardware acceleration or try another browser.');
    }
    return () => { e?.dispose(); engine.current = null; };
  }, [opts]);

  const onExport = async () => {
    store.setStatus({ busy: 'Baking geometry and textures for GLB' });
    // let the message paint before the main thread gets busy
    await new Promise((r) => setTimeout(r, 60));
    try { await engine.current?.exportGLB(); } catch (err) { console.error(err); } finally { store.setStatus({ busy: '' }); }
  };

  return (
    <main className="fixed inset-0 overflow-hidden bg-[#8f9aa3]">
      <div ref={host} className={opts.ui && !explore ? 'absolute inset-0 md:right-[388px]' : 'absolute inset-0'} />
      {!ready && !error && <p role="status" className="absolute inset-0 grid place-items-center text-[15px] text-black/70 md:right-[388px]">Raising the tower</p>}
      {error && <p role="alert" className="absolute inset-0 grid place-items-center px-8 text-center text-[15px] text-black/80 md:right-[388px]">{error}</p>}
      {opts.ui && <div className={explore ? 'hidden' : 'contents'}><Hud /><Panel onExport={onExport} />{keypad && !explore && <div className="fixed inset-0 z-30 md:right-[388px]"><Keypad act={act} /></div>}</div>}
      {opts.ui && explore && <ExploreHud act={act} />}
    </main>
  );
}
