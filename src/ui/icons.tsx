import type { ShapeId } from '../state/params';

const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };

/** Plan outlines for footprints, elevations for the massing-driven shapes. */
export function ShapeIcon({ id }: { id: ShapeId }) {
  const d: Record<ShapeId, string> = {
    rect: 'M3 7h18v10H3z',
    square: 'M5 5h14v14H5z',
    L: 'M4 4h7v9h9v7H4z',
    U: 'M4 5h5v8h6V5h5v14H4z',
    T: 'M4 5h16v6h-5v8H9v-8H4z',
    triangle: 'M12 4l9 15H3z',
    hexagon: 'M7.5 4.5h9L21 12l-4.5 7.5h-9L3 12z',
    cylinder: 'M12 4a8 8 0 100 16 8 8 0 000-16z',
    oval: 'M12 7c5.5 0 9 2.2 9 5s-3.5 5-9 5-9-2.2-9-5 3.5-5 9-5z',
    chamfer: 'M8 4h8l4 4v8l-4 4H8l-4-4V8z',
    tapered: 'M9.5 3h5l3 18h-11zM8.6 9h6.8M7.6 15h8.8',
    twisted: 'M8 3h8l1 18H7zM8 3c2 5 7 8 9 18M16 3c-2 5-7 8-9 18',
    stepped: 'M10 3h4v5h2v5h2v8H6v-8h2V8h2z',
    diagrid: 'M7 3h10v18H7zM7 9l5-6 5 6-5 6zM7 21l5-6 5 6M7 9l5 6 5-6',
  };
  return <svg viewBox="0 0 24 24" className="size-6" aria-hidden><path d={d[id]} {...P} /></svg>;
}

export type TabIcon = 'presets' | 'shape' | 'style' | 'facade' | 'ground' | 'roof' | 'interior' | 'lifts' | 'weather' | 'imperfect' | 'light' | 'camera';
export function Icon({ id }: { id: TabIcon }) {
  const d: Record<TabIcon, string> = {
    presets: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
    shape: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
    style: 'M4 21V9l8-6 8 6v12M9 21v-7a3 3 0 016 0v7M3 21h18',
    facade: 'M4 4h16v16H4zM4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16',
    ground: 'M3 20h18M6 20v-4h12v4M8.5 16V9h7v7M7 9h10M10.5 16v-3h3v3',
    roof: 'M4 21V11h16v10M4 11l0-2h16v2M8 9V6h5v3M17 9V3M15.5 3h3',
    interior: 'M3 20v-7a2 2 0 012-2h14a2 2 0 012 2v7M3 16.5h18M6 11V7.5a2 2 0 012-2h8a2 2 0 012 2V11M12 5.5V11',
    lifts: 'M4 3h16v18H4zM12 3v18M7.2 10.5L8.6 8 10 10.5M14 13.5l1.4 2.5 1.4-2.5',
    weather: 'M7 14a4 4 0 01.6-7.9A5 5 0 0117 7.5a3.3 3.3 0 010 6.5zM8 17l-1 3M12.5 17l-1 3M17 17l-1 3',
    imperfect: 'M4 4h16v16H4zM12 4l-2 5 3 2-3 3 2 6M10 9L4 8M13 11l7-2M10 14l-6 3',
    light: 'M12 7.5a4.5 4.5 0 100 9 4.5 4.5 0 000-9zM12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M19.1 4.9l-1.8 1.8M6.7 17.3l-1.8 1.8',
    camera: 'M3 7.5h4L8.5 5h7L17 7.5h4V19H3zM12 9.5a3.6 3.6 0 100 7.2 3.6 3.6 0 000-7.2z',
  };
  return <svg viewBox="0 0 24 24" className="size-5" aria-hidden><path d={d[id]} {...P} strokeWidth={1.4} /></svg>;
}
