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
}

type Key = [number, Daylight];

// Warm bounce from sunlit earth. Vertical faces mix sky and ground equally,
// so shaded walls keep their detail without lifting roof highlights or the night floor.
const DAY: Omit<Daylight, 'sunX' | 'sunY' | 'sun' | 'sunColor'> = { hemi: 1.15, sky: '#dcecff', ground: '#a18e74', fog: '#a9bccc', night: 0 };
const NIGHT: Omit<Daylight, 'sunX' | 'sunY'> = { sun: 0.85, sunColor: '#a8bcff', hemi: 0.88, sky: '#8ea2e2', ground: '#3a3a52', fog: '#3e4c6e', night: 1 };

export const DAY_KEYS: Key[] = [
  [0, { sun: 1.1, sunColor: '#ffb47a', sunX: 18, sunY: 14, hemi: 0.78, sky: '#cdb9dc', ground: '#4a3d3a', fog: '#c4a89c', night: 0.35 }],
  [0.06, { ...DAY, sun: 2.2, sunColor: '#ffe9cc', sunX: 15, sunY: 22 }],
  [0.3, { ...DAY, sun: 2.35, sunColor: '#fff4e4', sunX: 0, sunY: 32 }],
  [0.55, { ...DAY, sun: 2.2, sunColor: '#ffe6c4', sunX: -15, sunY: 22 }],
  [0.62, { sun: 1.2, sunColor: '#ff9a5c', sunX: -18, sunY: 14, hemi: 0.78, sky: '#d8aa94', ground: '#4a3632', fog: '#cf9c84', night: 0.3 }],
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

/** The low sun over snow: a pale rose-gold, its shade a cool lilac (the plain dusk turned the white ground salmon). */
const SNOW_LOW = { sunColor: '#ffd9c0', sky: '#c3bfd6', fog: '#bfb3c0' };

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
