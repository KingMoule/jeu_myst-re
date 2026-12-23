/**
 * What is heard of the roads from where the player stands, read from the game a few times a second (sounds:
 * roadsound.ts). Nothing sounds that is not there:
 *  - the trade caravan: its wheels while it really rolls, its harness, and the ox's bell, which carries furthest of all and
 *    is rung most by one that draws near;
 *  - the nearest fire by the road that burns: a road camp's once it is lit, and the weir-keeper's while he sits at it;
 *  - a work of the realm's (render/workstages.ts) when blocks or fittings are laid on it: a few strokes for each delivery, as
 *    the dust one sees, and never a hammer where nobody brought anything.
 * On a realm without caravans or road camps those parts are simply silent. Fills one reused `RoadEar`. Reads only.
 */
import { activeCaravan } from '../game/caravans';
import type { Game } from '../game/game';
import { waysideAt, type WaysideAt } from '../game/realm/waysiders';
import { roadCamps } from '../game/roadcamps';
import { workSites } from '../render/workstages';
import { hear } from './field';
import { spot, type Spot } from './placed';

/** Full loudness within `near` tiles, nothing past `far`. */
export const ROAD_REACH = {
  wheels: [2, 21],
  harness: [1.5, 14],
  bell: [5, 46],
  fire: [1.2, 15],
  site: [3, 30],
} as const satisfies Record<string, readonly [number, number]>;

/** Most strokes one delivery is heard as, however much was brought. */
export const MOST_STROKES = 6;
/** Tiles nearer than at the last look, evened out over a few, that make a wagon one that draws near. */
const NEARS = 0.06;

export interface RoadEar {
  on: boolean;
  /** The wagon has moved since the last look; it comes nearer. */
  rolls: boolean;
  nears: boolean;
  wheels: Spot;
  harness: Spot;
  bell: Spot;
  fire: Spot;
  /** Where the strokes fall, how many are still to be heard (set by a look, taken by the sound), on wood or on stone. */
  site: Spot;
  strokes: number;
  wood: boolean;
  // ---- the last look
  /** Which wagon it was (its slot), where, how far, how fast it came nearer (tiles a look). */
  cv: number;
  x: number;
  y: number;
  d: number;
  closing: number;
  /** Blocks and fittings on each work (none yet: not looked at). */
  laid: Map<string, number>;
  fits: Map<string, number>;
}

export function newRoadEar(): RoadEar {
  return {
    on: false, rolls: false, nears: false, wheels: spot(), harness: spot(), bell: spot(), fire: spot(), site: spot(), strokes: 0, wood: false,
    cv: NaN, x: 0, y: 0, d: Infinity, closing: 0, laid: new Map(), fits: new Map(),
  };
}

/** Not listening for a while: what moved or was laid meanwhile is not told late. */
export function forgetRoad(ear: RoadEar): void {
  ear.cv = NaN;
  ear.strokes = 0;
  ear.laid.clear();
  ear.fits.clear();
}

/** How many strokes a delivery of `n` is heard as: one more than was brought, `MOST_STROKES` at most. */
export const strokesFor = (n: number): number => (n > 0 ? Math.min(MOST_STROKES, 1 + Math.ceil(n)) : 0);

const KEEPER = {} as WaysideAt;

/** Fill `ear` from the game. */
export function scanRoad(g: Game, ear: RoadEar): void {
  const { x, y } = g.p;
  ear.wheels.v = ear.harness.v = ear.bell.v = ear.fire.v = 0;
  wagon(g, ear, x, y);
  if (!g.delve) {
    fires(g, ear, x, y);
    works(g, ear, x, y);
  } else forgetRoad(ear);
  ear.on = ear.bell.v > 0 || ear.fire.v > 0 || ear.strokes > 0;
}

function wagon(g: Game, ear: RoadEar, x: number, y: number) {
  const cv = g.delve ? null : activeCaravan(g);
  ear.rolls = false;
  if (!cv) {
    ear.cv = NaN;
    ear.nears = false;
    return;
  }
  const dx = cv.x - x;
  const dy = cv.y - y;
  const d = Math.hypot(dx, dy);
  // (another wagon, or the first look at it: where it was is not known)
  const met = ear.cv === cv.slot;
  ear.rolls = met && Math.abs(cv.x - ear.x) + Math.abs(cv.y - ear.y) > 0.01;
  ear.closing = met ? 0.75 * ear.closing + 0.25 * Math.max(-1, Math.min(1, ear.d - d)) : 0;
  ear.nears = ear.rolls && ear.closing > NEARS;
  ear.cv = cv.slot;
  ear.x = cv.x;
  ear.y = cv.y;
  ear.d = d;
  hear(dx, dy, ROAD_REACH.bell, ear.bell);
  hear(dx, dy, ROAD_REACH.harness, ear.harness);
  if (ear.rolls) hear(dx, dy, ROAD_REACH.wheels, ear.wheels);
}

function fires(g: Game, ear: RoadEar, x: number, y: number) {
  let best: number = ROAD_REACH.fire[1] ** 2;
  let fx = Infinity;
  let fy = 0;
  const at = (dx: number, dy: number) => {
    const d2 = dx * dx + dy * dy;
    if (d2 < best) (best = d2), (fx = dx), (fy = dy);
  };
  for (const c of roadCamps(g)) if (c.lit) at(c.x - x, c.y - y);
  const k = g.world.placeSpot ? waysideAt(g, 'weirkeeper', KEEPER) : null;
  if (k && !k.moving) at(k.x - x, k.y - y);
  if (fx < Infinity) hear(fx, fy, ROAD_REACH.fire, ear.fire);
}

function works(g: Game, ear: RoadEar, x: number, y: number) {
  // (a save the player has touched no work in has no record yet: it is not made here)
  const w = g.s.works;
  for (const s of workSites(g.world)) {
    // (a finished work still takes the player's own stone, which only their own count shows)
    const stone = (w?.laid[s.id] ?? 0) + (w?.mine?.[s.id] ?? 0);
    const wood = w?.fit?.[s.id] ?? 0;
    const dStone = stone - (ear.laid.get(s.id) ?? stone);
    const dWood = wood - (ear.fits.get(s.id) ?? wood);
    ear.laid.set(s.id, stone);
    ear.fits.set(s.id, wood);
    if (dStone <= 0 && dWood <= 0) continue;
    const at = hear(s.x + 0.5 - x, s.y + 0.5 - y, ROAD_REACH.site, SPARE);
    if (!(at.v > 0) || (ear.strokes > 0 && at.v < ear.site.v)) continue;
    Object.assign(ear.site, at);
    ear.strokes = strokesFor(Math.max(dStone, dWood));
    ear.wood = dWood > dStone;
  }
}
const SPARE = spot();
