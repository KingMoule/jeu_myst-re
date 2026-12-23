// The first fights (docs/design/first-lands.md §2b): the hunting grounds round the first town (data/firstlands.ts
// FIRST_HAUNTS) and the Hollow Stair's haunts by depth. `firstWild` and `stairWild` are the one truth of a tile's level:
// RealmPlan.wildAt asks them for the haunts, the worlds, the HUD, the maps and the signs alike.
// Exact maths only (tests/realm2chunk.test.ts scans this file). No stream is drawn: nothing else of a chunk moves.
import { FIRST_HAUNTS, type FirstHaunt } from '../../data/firstlands';
import { MONSTERS, REALM2_MONSTERS, type MonsterDef } from '../../data/monsters';
import type { Band } from '../worldlike';
import type { ContentCtx, RealmSpawner } from './content';
import { geoMix } from './geo';

export const FIRST_HUB = 'brindlehollow';
export const STAIR_POCKET = 'hollow_stair';
/** The Hollow Stair: its level at the middle, what it loses on the way out, and over how many tiles. */
export const STAIR_TOP = 17;
export const STAIR_FALL = 12;
export const STAIR_RADIUS = 32;
/** Of a hunting ground's haunts of a kind that attacks on sight, one in this many stays. */
export const HUNTERS_KEPT = 3;

/** A tile's own level and the band shown for it; `row`: the hunting ground it lies in (none by the Stair). */
export interface Wild {
  level: number;
  band: Band;
  row?: FirstHaunt;
}

/** The hunting ground (dx, dy) tiles from the first town's middle, or null. */
export function firstWild(dx: number, dy: number): Wild | null {
  for (const row of FIRST_HAUNTS) {
    const [ax, ay] = row.at;
    const ox = dx - ax;
    const oy = dy - ay;
    if (ox * ox + oy * oy >= row.r * row.r) continue;
    // how far along the way out from the town: 0 at the circle's near edge, 1 at its far one
    const t = ((ox * ax + oy * ay) / Math.sqrt(ax * ax + ay * ay) / row.r + 1) / 2;
    const [lo, hi] = row.levels;
    return { level: Math.min(hi, lo + Math.floor(Math.max(0, t) * (hi - lo + 1))), band: row.levels, row };
  }
  return null;
}

/** The Hollow Stair's ground (dx, dy) tiles from its middle: 17 there, 5 from 32 tiles out; shown with a level each side. */
export function stairWild(dx: number, dy: number): Wild {
  const level = Math.floor(STAIR_TOP - STAIR_FALL * Math.min(1, Math.sqrt(dx * dx + dy * dy) / STAIR_RADIUS) + 0.5);
  return { level, band: [Math.max(STAIR_TOP - STAIR_FALL, level - 1), Math.min(STAIR_TOP, level + 1)] };
}

const KIND = new Map<string, MonsterDef>([...MONSTERS, ...REALM2_MONSTERS].map((m) => [m.id, m]));

/** After placeContent, before clearVerges (which numbers the haunts anew): each haunt there takes its ground's kind and level. */
export function placeFirstHaunts(ctx: Pick<ContentCtx, 'plan' | 'seed' | 'c'>): void {
  const { plan, c } = ctx;
  const at = (x: number, y: number) => plan.wildAt(x, y, c.district[(y - c.cy * 64) * 64 + x - c.cx * 64] - 1);
  c.spawners = c.spawners.filter((s: RealmSpawner) => {
    if (s.kind === 'elite' || s.kind === 'hurler') return true;
    const wild = at(s.x, s.y);
    if (!wild) return true;
    const def = wild.row && KIND.get(wild.row.kind)!;
    if (def && (s.kind !== 'signature' || s.def === def)) {
      s.def = def;
      s.kind = def.nests ? 'nest' : def.realm ? 'signature' : 'common';
      s.level = wild.level;
      s.max = wild.row!.max;
      return def.aggro === 0 || geoMix(geoMix(ctx.seed, 0xf155), s.idx) % HUNTERS_KEPT === 0;
    }
    // (the land's own signature kind stays within the levels it keeps)
    const [lo, hi] = (s.kind === 'signature' && s.def.band) || wild.band;
    s.level = Math.min(Math.max(wild.level, lo), hi);
    return true;
  });
  // the Stair's camps, a little above the ground round them as everywhere
  for (const cp of c.camps) {
    const wild = cp.key ? null : at(cp.x, cp.y);
    if (wild && !wild.row) cp.level = Math.min(STAIR_TOP, wild.level + 2);
  }
}
