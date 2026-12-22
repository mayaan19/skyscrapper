import type { Params, StyleId, WindowType } from '../state/params';
import { clamp } from '../core/rng';

/** Resolved facade build-up for one style / window type combination. All depths are metres from the facade line. */
export interface FacadeSpec {
  style: StyleId;
  type: WindowType;
  wall: string;
  spandrel: string;
  pierMat: string;
  sillMat: string;
  /** glass plane sits at -recess, wall back at wIn */
  recess: number;
  wIn: number;
  spOut: number;
  /** solid share of every bay */
  solid: number;
  pierOut: number;
  pierProud: boolean;
  majorEvery: number;
  majorOut: number;
  mullW: number;
  mullOut: number;
  cornerS: number;
  cornerOut: number;
  band: null | { h: number; out: number; every: number; mat: string };
  lightW: number;
  rows: number[];
  waveFins: boolean;
  brise: boolean;
  relief: boolean;
  ibeam: boolean;
  surround: boolean;
  masonry: boolean;
  lobbyRecess: number;
  roundCols: boolean;
  /** furthest projection of any facade part */
  maxOut: number;
  parapetExt: number;
}

export function deriveSpec(p: Params): FacadeSpec {
  const st = p.style, type = p.windowType, fin = p.finDepth;
  const jambed = type === 'punched' || type === 'grid';
  const masonry = st === 'artdeco' || st === 'postmodern' || st === 'brutalist';
  const baseRecess: Record<StyleId, number> = {
    modern: 0, artdeco: 0.3, brutalist: 0.8, postmodern: 0.26, international: 0.32, hightech: 0, parametric: 0,
  };
  let recess = baseRecess[st];
  if (jambed) recess = Math.max(recess, type === 'grid' ? 0.3 : 0.22);
  const minSolid: Record<StyleId, number> = {
    modern: 0, artdeco: 0.24, brutalist: 0.18, postmodern: 0.2, international: 0.11, hightech: 0, parametric: 0,
  };
  const ww = clamp(p.windowWidth, 0.25, 1);
  const solid = Math.max(jambed || ww < 0.97 ? Math.max(0.04, 1 - ww) : 0, minSolid[st]);
  const wall = st === 'artdeco' || st === 'postmodern' ? 'stone' : st === 'brutalist' ? 'concrete'
    : st === 'modern' && !jambed ? 'spandrel' : 'panel';

  const s: FacadeSpec = {
    style: st, type, wall, spandrel: wall, pierMat: wall === 'spandrel' ? 'panel' : wall, sillMat: 'frame',
    recess, wIn: -(recess + 0.18), spOut: 0, solid,
    pierOut: 0, pierProud: false, majorEvery: 0, majorOut: 0,
    mullW: 0.065, mullOut: 0.07, cornerS: 0.2, cornerOut: 0.03,
    band: null, lightW: 1.75, rows: [], waveFins: false, brise: false, relief: false, ibeam: false, surround: false,
    masonry, lobbyRecess: masonry ? 0.8 : 2.4, roundCols: !masonry && st !== 'international',
    maxOut: 0.1, parapetExt: 0,
  };
  switch (st) {
    case 'modern':
      s.mullOut = 0.06 + fin;
      break;
    case 'artdeco':
      s.pierOut = 0.12 + fin * 0.75; s.pierProud = true; s.majorEvery = 3; s.majorOut = s.pierOut + 0.2;
      s.spOut = -0.13; s.spandrel = 'deco'; s.cornerS = 1.55; s.cornerOut = s.pierOut + 0.06;
      s.lightW = 0.82; s.rows = [0.52]; s.relief = true; s.sillMat = 'stone'; s.parapetExt = 0.7;
      break;
    case 'brutalist':
      s.pierOut = fin; s.pierProud = fin > 0.03; s.spOut = 0; s.cornerS = 1.15; s.cornerOut = fin * 0.98 + 0.01;
      s.band = { h: 0.62, out: fin * 0.58 + 0.02, every: 1, mat: 'concrete' };
      s.lightW = 1.5; s.sillMat = 'concrete';
      break;
    case 'postmodern':
      s.majorEvery = 4; s.majorOut = 0.06 + fin * 0.6; s.cornerS = 1.35; s.cornerOut = 0;
      s.band = { h: 0.34, out: 0.1 + fin * 0.4, every: 4, mat: 'stone' };
      s.lightW = 0.95; s.rows = [0.7]; s.sillMat = 'stone'; s.surround = true;
      break;
    case 'international':
      s.pierOut = Math.max(0.04, fin); s.pierProud = true; s.cornerS = 0.52; s.cornerOut = s.pierOut;
      s.band = { h: 0.44, out: s.pierOut - 0.025, every: 1, mat: 'panel' };
      s.lightW = 1.45; s.ibeam = true;
      break;
    case 'hightech':
      s.mullOut = 0.08; s.brise = fin > 0.12; s.lightW = 2;
      break;
    case 'parametric':
      s.mullOut = 0.05; s.waveFins = fin > 0.03;
      break;
  }
  if (type === 'grid') { if (!s.rows.length) s.rows = [0.27]; s.lightW = Math.min(s.lightW, 1.45); }
  if (type === 'punched' && !s.rows.length) s.lightW = Math.min(s.lightW, 1.3);
  s.maxOut = Math.max(
    s.pierOut, s.majorOut, s.mullOut, s.cornerOut, s.band?.out ?? 0, s.brise ? fin + 0.12 : 0, s.waveFins ? fin : 0, 0.08,
  );
  return s;
}

/** Splits one storey into upstand (sill), opening and downstand (head). */
export function storey(s: FacadeSpec, p: Params, h: number): { sill: number; head: number } {
  const S = Math.min(p.spandrel, h - 1.3);
  const solid = h - (h - S) * clamp(p.windowHeight, 0.3, 1);
  let head = s.type === 'full' ? Math.max(0.44, S * 0.68)
    : s.type === 'ribbon' ? Math.max(0.44, S * 0.42)
      : s.type === 'punched' ? Math.max(0.46, solid * 0.38) : Math.max(0.44, solid * 0.5);
  head = Math.min(head, solid - 0.07);
  return { head, sill: solid - head };
}
