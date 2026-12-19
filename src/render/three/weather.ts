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

// ------------------------------------------------------------------ the drizzle in the air
/**
 * The Greyrun's rain as streaks in the air (3D: one sheet of thin quads that follows the camera, sky.ts; classic 2D:
 * a light streak overlay). The same rule as its sound (audio/scene.ts rainGain): the drizzle season, never below
 * ground; the same density in town and in the wilds (only the roofs make the town sound louder).
 */
export const RAIN_AIR = {
  /** Streaks in the air per ground tile at high quality (3D). */
  density: 0.55,
  /** Fall speed (world units a second) and the height the streaks fall from. */
  speed: 9.5,
  fall: 4.2,
  /** A streak's length (world units) and width (screen pixels). */
  len: 0.75,
  px: 1.5,
  /** Sideways slant per unit of fall: a little in calm air, steeper in the strongest gust. */
  lean: 0.1,
  leanGust: 0.42,
  /** Seconds the rain takes to set in or clear entirely when the season turns. */
  fade: 3,
  /** Classic 2D: streaks on screen per 10,000 screen pixels. */
  per2d: 2.4,
};

/** Whether the drizzle falls: the Greyrun season (any season index), and never below ground. */
export function rainFalls(season: number | null, delve: boolean): boolean {
  return !delve && seasonOf(season) === GREYRUN;
}

/** 0 in calm air … 1 in the strongest gust, from windAt's strength (0.55 calm … 1): the same as the wind's sound. */
export function gustOf(wind: number): number {
  if (!Number.isFinite(wind)) return 0;
  return Math.max(0, Math.min(1, (wind - 0.55) / 0.45));
}

/** How far the rain drifts downwind per unit it falls (the streaks lean with the gusts, the way the trees bend). */
export function rainLean(wind: number): number {
  return RAIN_AIR.lean + RAIN_AIR.leanGust * gustOf(wind);
}

/** The share of the rain's streaks drawn at an adaptive quality: thinner on a slow machine, never gone. */
export function rainShare(quality: number): number {
  return quality >= 2 ? 1 : quality >= 1 ? 0.6 : 0.35;
}

/** `cur` one frame (`dt` s) later, moving toward `target` over `secs`; an unknown one (< 0) starts at its target. */
export function fadeStep(cur: number, target: number, dt: number, secs: number): number {
  if (cur < 0) return target;
  const step = Math.max(0, dt) / secs;
  return cur < target ? Math.min(target, cur + step) : Math.max(target, cur - step);
}

// ------------------------------------------------------------------ the snow in the air
/**
 * The Stillwhite's snowfall (3D: one sheet of soft flakes that follows the camera, sky.ts `SnowSheet`; classic 2D: a
 * light overlay of flakes). Its rule is the season's own, the same one the frost on the grass follows and the
 * Stillwhite's sound keys on (audio/ambience.ts, season 3 above ground): the Stillwhite at any season index, never
 * below ground. The flakes fall slowly and the whole snowfall drifts downwind with the gusts (+x, the way the trees
 * bend), each flake fluttering a little on its own.
 */
export const SNOW_AIR = {
  /** Flakes in the air per ground tile at high quality (3D). */
  density: 0.6,
  /** Fall speed (world units a second) and the height the flakes fall from. */
  speed: 0.8,
  fall: 4.2,
  /** A flake's size (tiles across at its largest seed; the smallest are 0.6 of it) and its fewest screen pixels. */
  size: 0.13,
  minPx: 2,
  /** Tiles a second the snowfall drifts downwind: a breath in calm air, more in the strongest gust. */
  drift: 0.18,
  driftGust: 0.75,
  /** A flake's own flutter: tiles each way, and its pace (radians a second, varied per flake). */
  wob: 0.16,
  wobHz: 1.3,
  /** Seconds the snow takes to set in or stop entirely when the season turns (as long as the frost). */
  fade: FROST_FADE,
  /** Classic 2D: flakes on screen per 10,000 screen pixels. */
  per2d: 5,
};

/** Whether the snow falls: the Stillwhite season (any season index), and never below ground. */
export function snowFalls(season: number | null, delve: boolean): boolean {
  return !delve && seasonOf(season) === STILLWHITE;
}

/** Tiles a second the snowfall drifts downwind at the wind's strength `wind` (windAt's 0.55 … 1, via gustOf). */
export function snowDrift(wind: number): number {
  return SNOW_AIR.drift + SNOW_AIR.driftGust * gustOf(wind);
}

/** The snowfall's travel downwind (tiles) `dt` seconds later, folded into `wrap` tiles (the flakes' box: a whole
 * number of turns leaves every flake where it was, so the fold is unseen). */
export function snowDriftStep(off: number, wind: number, dt: number, wrap: number): number {
  const v = (Number.isFinite(off) ? off : 0) + snowDrift(wind) * Math.max(0, Number.isFinite(dt) ? dt : 0);
  return wrap > 0 ? v % wrap : v;
}

/** The share of the flakes drawn at an adaptive quality: the rain's (thinner on a slow machine, never gone). */
export function snowShare(quality: number): number {
  return rainShare(quality);
}

// ------------------------------------------------------------------ cloud shadows
/**
 * Large soft cloud shadows drifting over the land by day (3D: one plane over the view, darkening what lies under the
 * clouds' noise, sky.ts). They travel downwind, the way the trees bend and the smoke drifts (+x, a little north), as
 * fast as the wind blows. The Greyrun's sky is heavier: more of the land lies in shade.
 */
export const CLOUD = {
  /** Tiles a second the shadows travel per unit of windAt's strength (0.55 … 1). */
  speed: 1.1,
  /** Their heading over the ground (x, y; unit length): downwind. */
  dirX: 0.97,
  dirY: -0.243,
  /** How dark the heart of a shadow is by day (share of the light it takes). */
  shade: 0.2,
  /** Tiles across one turn of the noise (the larger octave; the finer one turns twice as often, and drifts 1.5 times
   * as fast so the shapes change as they go). */
  scale: 64,
  /** The noise level where the shade starts and where it is full: fair weather, and the Greyrun's overcast. */
  lo: 0.53,
  hi: 0.68,
  rainLo: 0.36,
  rainHi: 0.62,
};

/** The shadows' travel (tiles along their heading) `dt` seconds later, at the wind's strength `wind`. */
export function cloudStep(off: number, wind: number, dt: number): number {
  const w = Number.isFinite(wind) ? Math.max(0, wind) : 0.55;
  return off + CLOUD.speed * w * Math.max(0, dt);
}

/** One axis of the travel folded into a turn of the noise (the shader's offset stays small; seamless for both
 * octaves: the finer one moves 1.5 turns of its own for each turn of the larger). */
export function cloudWrap(v: number): number {
  return Number.isFinite(v) ? ((v % CLOUD.scale) + CLOUD.scale) % CLOUD.scale : 0;
}

/** How strongly the cloud shadows show: by day only (they fade out through dusk), none below ground or at the
 * lowest quality. */
export function cloudShade(night: number, delve: boolean, quality: number): number {
  if (delve || quality < 1) return 0;
  return CLOUD.shade * Math.max(0, Math.min(1, 1 - night / 0.45));
}
