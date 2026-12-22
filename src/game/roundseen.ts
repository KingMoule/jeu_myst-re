/**
 * Q11b H16: the last adventurer really seen on each road of the Long Round, for its card ("Last on this road: ..."). Runtime
 * only, never saved: after a load a road has no name until somebody walks it again. The keys are ROUND_ROADS ids.
 */
import type { Game } from './game';

/** The sigils that are roads of the round, the depth a run must reach to count, and the camp's zone (data/questround.ts). */
export const SIGIL_ROAD: Partial<Record<string, string>> = { sigil_thorn: 'thorn', sigil_gilt: 'gilt' };
export const ROAD_DEPTH = 10;
export const ROAD_CAMP_ZONE = 4;

const SEEN = new WeakMap<Game, Map<string, string>>();
export function seenOnRoad(g: Game, road: string, name: string) {
  let m = SEEN.get(g);
  if (!m) SEEN.set(g, (m = new Map()));
  m.set(road, name);
}
export const lastOnRoad = (g: Game, road: string): string | null => SEEN.get(g)?.get(road) ?? null;
