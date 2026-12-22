import type { FacadeSpec } from '../build/spec';
import type { Params } from '../state/params';
import { PLINTH_H, type Massing } from './massing';
import { offsetClean, spliceRect, type Pt } from './poly';

/** Depth of the band between lobby soffit and first floor. */
export const fasciaDepth = (p: Params, s: FacadeSpec) => (s.masonry ? 1.15 : Math.max(0.95, p.spandrel * 0.7));

export interface LobbyLine { G: Pt[]; tags: number[]; /** glass line recess */ rg: number; /** door plane, metres from the facade line (positive projects) */ dn: number; soffitY: number; hs: number; notch: boolean }

/** Glass line of the ground floor with the door bay pushed in or out according to the entrance type. */
export function lobbyLine(m: Massing, p: Params, s: FacadeSpec): LobbyLine {
  const E = m.entrance, soffitY = m.levels[0].y1 - fasciaDepth(p, s) + 0.03, hs = soffitY - PLINTH_H;
  const rg = s.lobbyRecess, g0 = offsetClean(m.base, -rg);
  // recessed portals sit deep, vestibules and drums come forward to the facade line or beyond it
  const push: Partial<Record<Params['entrance'], number>> = {
    recessed: -rg - 2.6, brutalPortal: -rg - 1.8, decoPortal: -rg - 1.5, stoneLuxury: -rg - 1.4, symmetric: -rg - 1.6, techPortal: -0.25, curvedGlass: 0.15, frameless: -rg - 0.02,
    glassLobby: -0.2, atrium: 0.5, revolvingDrum: -rg - 0.4, hotel: -rg - 0.9, cantilever: -rg - 0.02, slidingMulti: -0.2, steelFrame: 0.05, sculptural: -rg - 1.2,
  };
  const dn = push[p.entrance] ?? -rg - 1.5;
  const nt = spliceRect(g0, E, E.ew / 2, dn);
  return { G: nt ? nt.pts : g0, tags: nt ? nt.tags : g0.map(() => 0), rg, dn: nt ? dn : -rg, soffitY, hs, notch: !!nt };
}
