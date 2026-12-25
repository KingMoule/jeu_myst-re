// Realm 2.0, the R1 gate walk (docs/design/map2.md §2.12, §10 "Gate"): what a chunked realm shows from afar. A regional
// elite is "visible from ~40 tiles"; so are the rolled elites and the road's signposts. The renderer draws these marks
// (render/realmmarks.ts): over the thing when it is on screen, as a chip at the screen's edge when it is not. Pure and
// DOM-free (the gate scenario reads the same list headlessly). Chunked realms only: the solo game shows none.
import type { Game } from './game';
import { REGIONAL_COLOR } from './regionals';
import { ELITE_COLOR } from '../data/elites';
import { unstirred } from './wild/cairn';

/** Tiles from which elites and signposts show. */
export const FAR_SIGHT = 40;

export interface FarMark {
  kind: 'elite' | 'sign';
  x: number;
  y: number;
  /** Straight tiles from the player. */
  d: number;
  label: string;
  sub: string;
  color: string;
  /** A regional elite (map2 §2.12), not a rolled one. */
  regional: boolean;
  /** The monster's id (elites) or the signpost's id. */
  ref: number | string;
}

/** The marks round the player, nearest first (fills `out`, which it clears). */
export function farMarks(g: Game, out: FarMark[] = []): FarMark[] {
  out.length = 0;
  if (!g.chunked || g.delve) return out;
  const px = g.p.x;
  const py = g.p.y;
  const r2 = FAR_SIGHT * FAR_SIGHT;
  for (const m of g.monsters) {
    if (!m.elite || m.dead || unstirred(m)) continue;
    const dx = m.x - px;
    const dy = m.y - py;
    const q = dx * dx + dy * dy;
    if (q > r2) continue;
    const regional = !!m.def.regional;
    out.push({ kind: 'elite', x: m.x, y: m.y, d: Math.sqrt(q), label: m.name, sub: regional ? `${m.def.name} · Lv ${m.level}` : `Elite · Lv ${m.level}`, color: regional ? REGIONAL_COLOR : ELITE_COLOR, regional, ref: m.id });
  }
  for (const s of g.world.guide?.signs ?? []) {
    const dx = s.x + 0.5 - px;
    const dy = s.y + 0.5 - py;
    const q = dx * dx + dy * dy;
    if (q > r2) continue;
    out.push({ kind: 'sign', x: s.x + 0.5, y: s.y + 0.5, d: Math.sqrt(q), label: s.title, sub: s.lines.join('   '), color: '#e8d8a8', regional: false, ref: s.id });
  }
  out.sort((a, b) => a.d - b.d);
  return out;
}
