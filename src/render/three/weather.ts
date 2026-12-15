/**
 * The weather on the ground of the 3D view, the pure parts (unit-tested): wakes of small rings behind walkers in the
 * shallows and through the marsh, rain rings on the water and puddle rings on the roads in the Greyrun drizzle, and
 * the Stillwhite's thin frost on the grass, fading in and out with the season. World3D draws the rings with its ripple
 * pool (one instanced call for every ring) and the frost through two uniforms (the ground's and the tufts' shaders).
 */
import { SEASONS } from '../../data/seasons';
import { T } from '../../game/world';
import { groundOn, WATER_Y } from './water';

const seasonIdx = (id: string) => SEASONS.findIndex((s) => s.id === id);
/** The season of the drizzle (rain rings, puddles). */
export const GREYRUN = seasonIdx('greyrun');
/** The season of the snow (frost on the grass). */
export const STILLWHITE = seasonIdx('stillwhite');
/** A season index (any integer) folded into 0..SEASONS.length-1; -1 when unknown. */
export const seasonOf = (idx: number | null) => (idx === null ? -1 : ((idx % SEASONS.length) + SEASONS.length) % SEASONS.length);

// ------------------------------------------------------------------ wakes
/** Feet this close above the water sheet count as in it: the very waterline, where a step wets the sand. */
export const WADE_EDGE = 0.012;
/** What a walker's feet are in: nothing, the water (the shallows by a shore), the marsh. */
export const WADE_NONE = 0;
export const WADE_WATER = 1;
export const WADE_MARSH = 2;
/** A ring on the ground (a puddle, the marsh) sits this far over it, under the ground-mark layer. */
export const GROUND_LIFT = 0.015;

type TileAt = (x: number, y: number) => number;

/**
 * What the feet at world (x, y) wade through: the water where the ground under them dips to the water sheet (the
 * shallows along a shore; open water too, for anything standing there), the marsh's sodden ground, else nothing.
 * Planks (a bridge), ice, walls and lava never ring.
 */
export function wadeKind(tile: TileAt, x: number, y: number): number {
  const t = tile(Math.floor(x), Math.floor(y));
  if (t === T.WATER || t === T.DEEP) return WADE_WATER;
  if (t === T.BRIDGE || t === T.ICE || t === T.WALL || t === T.LAVA) return WADE_NONE;
  if (groundOn(tile, x, y) < WATER_Y + WADE_EDGE) return WADE_WATER;
  return t === T.SWAMP ? WADE_MARSH : WADE_NONE;
}

export interface Wake {
  /** Rings per second while walking, and while standing still. */
  rate: number;
  idle: number;
  /** Diameter (tiles), strength (alpha) and seconds of a walking ring; a standing one is wider, softer and slower. */
  size: number;
  a: number;
  life: number;
  /** The lowest adaptive quality that shows them. */
  minQ: number;
}
/** Wakes by WADE_* kind: a quick trail of rings on the water (they spread behind into a V), fainter ones in the marsh. */
export const WAKES: readonly Wake[] = [
  { rate: 0, idle: 0, size: 0, a: 0, life: 1, minQ: 9 },
  { rate: 6, idle: 0.7, size: 0.8, a: 0.55, life: 0.95, minQ: 1 },
  { rate: 3.2, idle: 0, size: 0.5, a: 0.3, life: 0.7, minQ: 2 },
];
/** Wake rings per second for a walker on `kind` ground at an adaptive quality (0: none). */
export function wakeRate(kind: number, moving: boolean, quality: number): number {
  const k = WAKES[kind];
  if (!k || quality < k.minQ) return 0;
  return moving ? k.rate : k.idle;
}

// ------------------------------------------------------------------ rain
/** Rain rings per second on each water tile near the view in the Greyrun drizzle, at high quality. */
export const RAIN_RINGS = 0.12;
/** Rings on a road or the town's paving, against a water tile: fewer, only where the drizzle pools. */
export const PUDDLE_SHARE = 0.35;
/** Seconds a rain ring lasts (a puddle's a little less). */
export const RAIN_LIFE = 0.7;
/** The most tiles across and down the drizzle rings at once (the view's rectangle, bounded: a far zoom stays cheap,
 * and the ripple pool keeps room for wakes and fish). */
export const RAIN_SPAN_X = 36;
export const RAIN_SPAN_Y = 26;

/** Rain rings per water tile per second for a season and an adaptive quality: only in the Greyrun, half below high
 * quality, none at the lowest. */
export function rainRingRate(season: number | null, quality: number): number {
  if (seasonOf(season) !== GREYRUN || quality < 1) return 0;
  return RAIN_RINGS * (quality >= 2 ? 1 : 0.5);
}

/** How readily the drizzle rings a tile: open water 1, roads and paving PUDDLE_SHARE, anything else 0. */
export function rainOn(t: number): number {
  if (t === T.WATER || t === T.DEEP) return 1;
  if (t === T.ROAD || t === T.FLOOR) return PUDDLE_SHARE;
  return 0;
}

// ------------------------------------------------------------------ frost
/** Seconds the frost takes to come or go entirely when the season turns. */
export const FROST_FADE = 4;

/** The frost the grass should wear: full in the Stillwhite (not at the lowest quality), none otherwise. */
export function frostTarget(season: number | null, quality: number): number {
  return seasonOf(season) === STILLWHITE && quality >= 1 ? 1 : 0;
}

/** The frost `cur` one frame (`dt` s) later, moving toward `target` at 1/FROST_FADE a second; an unknown one (< 0)
 * starts right at its target (a game loaded in the Stillwhite does not watch it settle). */
export function frostStep(cur: number, target: number, dt: number): number {
  if (cur < 0) return target;
  const step = Math.max(0, dt) / FROST_FADE;
  return cur < target ? Math.min(target, cur + step) : Math.max(target, cur - step);
}

/** How much frost a ground tile takes: grass and dark grass fully, the marsh a little less, nothing else (paths,
 * sand, snow, ash, water and stone). */
export function frostOn(t: number): number {
  if (t === T.GRASS || t === T.DARKGRASS) return 1;
  if (t === T.SWAMP) return 0.75;
  return 0;
}
