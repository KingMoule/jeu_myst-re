import { DUSK_CREW, RAISE_LEN } from '../../data/seasonwork';
import type { XY } from '../../data/towns/types';
import { DAY_CYCLE_MS } from '../../render/daylight';
import type { Game } from '../game';
import { beginRaising, crewSpot, haulSpots, restsUntil, worthRaising } from '../raising';
import { ROPE_HANDS, TOWN_SITE } from '../ropes';
import { seasonOn, seasonSave, type SeasonWorkSave } from '../seasonsave';
import { DUSK_AT, NIGHT_AT } from './townsfolk';

/**
 * The raising of the season's work on the realm: it falls on a Dusk, the residents come and up to DUSK_CREW adventurers in town
 * join them (docs/design/works2.md 3.4; the folk's side of it: folk.ts `raise`). The end of a raising is
 * raising.ts `raisingTick`, as in solo; what a page is told is seasonsave.ts `seasonWire`.
 */

/** Seconds of game time until the next Dusk begins (page and server alike: the wall clock drives the day). */
export function nextDusk(g: Game): number {
  const day = g.wallClock() / DAY_CYCLE_MS - DUSK_AT;
  return ((Math.floor(day) + 1 - day) * DAY_CYCLE_MS) / 1000;
}

/** The least a raising is worth beginning with, and going on with after a restart, in seconds. */
const LEAST = 120;
const LEAST_LEFT = 40;
const DUSK_S = ((NIGHT_AT - DUSK_AT) * DAY_CYCLE_MS) / 1000;

/** Will the Dusk that begins at game time `at` have a raising: names are down or one is due, the crew has rested, and there is something to raise? */
function willHold(w: SeasonWorkSave, at: number): boolean {
  if (w.raise || w.lastRaise >= at || restsUntil(w) > at) return false;
  return worthRaising(w) && (!!w.called?.length || at >= w.next);
}

/** The adventurers of the town who come, onto the places after the residents' (their ids, in the order of `crewSpot`). */
function muster(g: Game, until: number): string[] {
  const n = Math.min(DUSK_CREW, haulSpots(g).length - ROPE_HANDS.length);
  const tiles: XY[] = [];
  for (let i = 0; i < n; i++) {
    const s = crewSpot(g, i)!;
    tiles.push([s.x, s.y]);
  }
  return g.sim.folk?.raise?.(n, until, tiles) ?? [];
}

/**
 * Hook of townview.ts, once as each Dusk begins (game time `at`), right after the supper was held (its guests are called by then: they
 * are not taken); after a restart in the middle of a Dusk, once more. Holds the raising if it may be held. One that was on as the
 * server stopped goes on with whoever is in town now; one that would begin too late in the Dusk waits for the next with its names.
 */
export function duskRaising(g: Game, at: number): void {
  const w = seasonOn(g) ? seasonSave(g) : null;
  if (!w) return;
  if (w.raise) {
    if (w.raise.until - g.now >= LEAST_LEFT) w.raise.crew = muster(g, w.raise.until);
    return;
  }
  const until = Math.min(g.now + RAISE_LEN, at + DUSK_S);
  if (until - g.now < LEAST || !willHold(w, at)) return;
  beginRaising(g, [], g.now, until);
  w.raise!.crew = muster(g, until);
}

/**
 * Hook of townview.ts `gatherAt`: where the residents stand on the Dusk that begins at `at` (a tile from the town's centre), or undefined.
 * Asked once, 5 s before that Dusk begins: will a raising be held then? After a restart in the middle of it: was one?
 */
export function raisingSpot(g: Game, at: number): XY | undefined {
  const w = seasonOn(g) ? seasonSave(g) : null;
  if (!w) return undefined;
  return (g.now < at ? willHold(w, at) : !!w.raise || w.lastRaise >= at - 1) ? TOWN_SITE : undefined;
}
