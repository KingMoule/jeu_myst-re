/**
 * The light of the day: a purely cosmetic day/night cycle on the wall clock (so it runs on while away and every view
 * agrees). Keyframes give the sun's colour, strength and direction, the sky/ground fill, the haze and a `night`
 * amount (0 by day, 1 at night) that lamps, glows and the classic-2D tint follow. Nights stay moonlit and readable.
 */

/** One full day, in milliseconds of real time. */
export const DAY_CYCLE_MS = 36 * 60_000;

/** Where in the day the clock is: 0 = sunrise, ~0.62 = sunset, ~0.7–0.93 = deep night. */
export function dayPhase(now = Date.now()): number {
  return (((now % DAY_CYCLE_MS) + DAY_CYCLE_MS) % DAY_CYCLE_MS) / DAY_CYCLE_MS;
}

export interface Daylight {
  sun: number;
  sunColor: string;
  /** Sun direction: offset east (+x) and height over the camera target; it always shines from the south (+z). */
  sunX: number;
  sunY: number;
  hemi: number;
  sky: string;
  ground: string;
  fog: string;
  night: number;
  /** How much of the wild's low sun is in it, 0 .. 1, and of its light on edges (`overWild`); absent: none. */
  low?: number;
  rim?: number;
}

type Key = [number, Daylight];

// Warm bounce from sunlit earth. Vertical faces mix sky and ground equally,
// so shaded walls keep their detail without lifting roof highlights or the night floor.
const DAY: Omit<Daylight, 'sunX' | 'sunY' | 'sun' | 'sunColor'> = { hemi: 1.15, sky: '#dcecff', ground: '#a18e74', fog: '#a9bccc', night: 0 };
const NIGHT: Omit<Daylight, 'sunX' | 'sunY'> = { sun: 0.85, sunColor: '#a8bcff', hemi: 0.88, sky: '#8ea2e2', ground: '#3a3a52', fog: '#3e4c6e', night: 1 };

export const DAY_KEYS: Key[] = [
  [0, { sun: 1.4, sunColor: '#ffb47a', sunX: 18, sunY: 14, hemi: 1.05, sky: '#cdb9dc', ground: '#4a3d3a', fog: '#c4a89c', night: 0.35 }],
  [0.06, { ...DAY, sun: 2.2, sunColor: '#ffe9cc', sunX: 15, sunY: 22 }],
  [0.3, { ...DAY, sun: 2.35, sunColor: '#fff4e4', sunX: 0, sunY: 32 }],
  [0.55, { ...DAY, sun: 2.2, sunColor: '#ffe6c4', sunX: -15, sunY: 22 }],
  [0.62, { sun: 1.7, sunColor: '#ffa468', sunX: -18, sunY: 14, hemi: 1.2, sky: '#d8aa94', ground: '#4a3632', fog: '#cf9c84', night: 0.3 }],
  [0.7, { ...NIGHT, sunX: -10, sunY: 30 }],
  [0.93, { ...NIGHT, sunX: 8, sunY: 30 }],
];

export function lerpHex(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return '#' + ((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0');
}

/** The light at a day phase in [0, 1), eased between keyframes (wrapping from the last back to sunrise). */
export function daylight(phase: number): Daylight {
  const t = ((phase % 1) + 1) % 1;
  let i = DAY_KEYS.length - 1;
  while (i > 0 && DAY_KEYS[i][0] > t) i--;
  const [t0, a] = DAY_KEYS[i];
  const [t1, b] = i + 1 < DAY_KEYS.length ? DAY_KEYS[i + 1] : [1, DAY_KEYS[0][1]];
  const u = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
  const k = u * u * (3 - 2 * u); // smoothstep: no kinks at the keyframes
  const n = (x: number, y: number) => x + (y - x) * k;
  return {
    sun: n(a.sun, b.sun),
    sunColor: lerpHex(a.sunColor, b.sunColor, k),
    sunX: n(a.sunX, b.sunX),
    sunY: n(a.sunY, b.sunY),
    hemi: n(a.hemi, b.hemi),
    sky: lerpHex(a.sky, b.sky, k),
    ground: lerpHex(a.ground, b.ground, k),
    fog: lerpHex(a.fog, b.fog, k),
    night: n(a.night, b.night),
  };
}

/** The low sun over snow: a pale gold, its shade a soft lilac (the plain dusk turned the white ground salmon). */
const SNOW_LOW = { sunColor: '#ffcba4', sky: '#cbb4c4', fog: '#c4aeb4' };

/** How warm a low sun is, 0 (day, night) .. 1 (sunset), read from its colour. */
function lowSun(sunColor: string): number {
  const c = parseInt(sunColor.slice(1), 16);
  return Math.min(1, Math.max(0, ((c >> 16) - (c & 255) - 60) / 100));
}

/** Softens the orange of dawn and dusk where the view is snow (`k` 0..1, its share of the ground), in place. */
export function overSnow(d: Daylight, k: number): Daylight {
  const w = k > 0.01 ? Math.min(1, k) * lowSun(d.sunColor) : 0;
  if (w <= 0.01) return d;
  d.sunColor = lerpHex(d.sunColor, SNOW_LOW.sunColor, w);
  d.sky = lerpHex(d.sky, SNOW_LOW.sky, w);
  d.fog = lerpHex(d.fog, SNOW_LOW.fog, w);
  return d;
}

/**
 * The low sun outside the towns. What lies flat takes the sky's cool fill, what stands takes the sun and the bounce off
 * the ground (a hemisphere light gives its sky to level faces and half its ground to upright ones): warm figures on a
 * cool ground, where one warm light over all of it made them the same brown. The sun is lower too, for longer shadows
 * and less of it on the level. Dawn is a pale gold over blue, dusk an amber over blue.
 * `flat` (as strong as `haze`) and `up` are the classic view's: a tint for the ground alone, then one for everything.
 */
export const WILD_LOW = {
  dawn: { sun: 2.5, sunColor: '#ffd8a8', sunY: 12, hemi: 1.35, sky: '#9cace4', ground: '#b8a08c', fog: '#b4c0d8', flat: '#94b4f2', haze: 0.24, up: '#ffe0c0' },
  dusk: { sun: 2.3, sunColor: '#ffb066', sunY: 12, hemi: 2, sky: '#7ea8d8', ground: '#b88a68', fog: '#ab9ab8', flat: '#84b4cc', haze: 0.18, up: '#ffc48c' },
};
/**
 * How far into dawn or dusk the light is, 0 .. 1. Wider than `lowSun`, which is spent halfway into the night while the
 * brown of the evening is still in the sky; `night` is what tells a warm evening from a warm noon.
 */
export function edgeOfDay(d: Daylight): number {
  const c = parseInt(d.sunColor.slice(1), 16);
  return Math.min(1, Math.max(0, ((c >> 16) - (c & 255) + 40) / 140)) * Math.min(1, d.night / 0.15);
}
/**
 * Turns dawn and dusk into the wild's, in place. `k` 0..1: how far from a town's light one is (a town keeps its own);
 * `low` the day's `edgeOfDay`, read before `overSnow`; `snow` the share of snow in view: its sun stays pale; `pale` the
 * share of any pale ground (snow, bare rock): what stands on it shows by being dark, so it is not lit up, and dawn, when
 * both would be pale, keeps most of its plain light.
 */
export function overWild(d: Daylight, k: number, low: number, snow = 0, pale = snow): Daylight {
  const w = Math.min(1, Math.max(0, k)) * low * (d.sunX > 0 ? 1 - 0.7 * pale : 1);
  if (w <= 0.01) return d;
  const to = d.sunX > 0 ? WILD_LOW.dawn : WILD_LOW.dusk, n = (a: number, b: number) => a + (b - a) * w;
  d.sun = n(d.sun, to.sun);
  d.sunY = n(d.sunY, to.sunY);
  d.hemi = n(d.hemi, to.hemi);
  d.sunColor = lerpHex(d.sunColor, to.sunColor, w * (1 - snow));
  d.sky = lerpHex(d.sky, to.sky, w);
  d.ground = lerpHex(d.ground, to.ground, w * (1 - 0.7 * pale));
  d.fog = lerpHex(d.fog, to.fog, w);
  d.low = w;
  d.rim = w * (1 - 0.85 * pale);
  return d;
}

/**
 * How brightly house windows glow for a `night` amount: dark by day, a first warm hint at dusk, full after dark.
 * Smoothstep-eased so it follows the cycle without a pop.
 */
export function windowGlow(night: number): number {
  const u = Math.min(1, Math.max(0, (night - 0.18) / 0.62));
  return u * u * (3 - 2 * u);
}

export type DayPart = 'Dawn' | 'Day' | 'Dusk' | 'Night';
/** Where each part of the day starts (phase), matching the keyframes above. */
const PARTS: [number, DayPart][] = [
  [0, 'Dawn'],
  [0.06, 'Day'],
  [0.55, 'Dusk'],
  [0.7, 'Night'],
  [0.93, 'Dawn'],
];
/** The sun is up from sunrise to sunset; the moon has the rest. */
export const SUNSET = 0.62;

/**
 * The time of day for the HUD hint: the part of the day, the next part and the real ms until it, whether the sun
 * (or the moon) is in the sky, and `arc` in [0, 1]: how far that body has crossed the sky.
 */
export function timeOfDay(phase: number): { part: DayPart; next: DayPart; msLeft: number; sun: boolean; arc: number } {
  const t = ((phase % 1) + 1) % 1;
  let i = PARTS.length - 1;
  while (i > 0 && PARTS[i][0] > t) i--;
  let j = i + 1;
  // dawn wraps across the end of the cycle: after the late dawn comes day
  if (j >= PARTS.length) j = 1;
  const nextAt = j > i ? PARTS[j][0] : 1 + PARTS[j][0];
  const sun = t < SUNSET;
  const arc = sun ? t / SUNSET : (t - SUNSET) / (1 - SUNSET);
  return { part: PARTS[i][1], next: PARTS[j][1], msLeft: (nextAt - t) * DAY_CYCLE_MS, sun, arc };
}
