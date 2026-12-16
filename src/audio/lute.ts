/**
 * The hearth's lute (Sound 4): a plucked string rendered once per pitch with the Karplus-Strong method (a burst of
 * noise circulating in a tuned delay line that a two-point average darkens on every pass), and a handful of short
 * folk phrases in a minor mode with a raised sixth (D dorian), lilting in six-eight. Pure data and maths: the
 * scheduling and the sound graph live in realm.ts.
 */

/** Phrase notes: [semitones from the tonic (D4), length in eighths]. Every phrase is two bars of 6/8 (12 eighths). */
export type LuteNote = readonly [number, number];

/** The tonic: D4. */
export const LUTE_TONIC_HZ = 293.66;
/** One eighth note, in seconds (a slow six-eight: a dotted quarter at ~56 a minute). */
export const LUTE_EIGHTH = 0.36;
/** The scale the phrases keep to (D dorian, over two octaves and a little below). */
export const LUTE_SCALE = [-7, -5, -2, 0, 2, 3, 5, 7, 9, 10, 12, 14] as const;

/** Original phrases (written for the hearth): rises, turns and falls that come home to the tonic or hang open. */
export const LUTE_PHRASES: readonly (readonly LuteNote[])[] = [
  [[7, 1], [5, 1], [3, 1], [2, 2], [0, 1], [2, 1], [3, 1], [5, 1], [7, 3]],
  [[10, 1], [9, 1], [7, 1], [5, 2], [7, 1], [9, 1], [7, 1], [5, 1], [2, 3]],
  [[0, 2], [2, 1], [3, 2], [5, 1], [7, 1], [5, 1], [3, 1], [2, 1], [0, 2]],
  [[12, 1], [10, 1], [9, 1], [7, 2], [5, 1], [3, 1], [5, 1], [7, 1], [0, 3]],
  [[5, 1], [7, 1], [9, 1], [10, 2], [9, 1], [7, 1], [5, 1], [3, 1], [2, 2], [-2, 1]],
  [[-5, 1], [0, 1], [2, 1], [3, 2], [2, 1], [0, 1], [-2, 1], [-5, 1], [0, 3]],
  [[3, 2], [2, 1], [0, 1], [2, 1], [3, 1], [5, 3], [7, 2], [3, 1]],
];

/** Low strings plucked softly under the first beat of each bar (the tonic below, or the fifth under it). */
export const LUTE_DRONES = [-12, -17] as const;

/** Frequency of a note `semi` semitones from the tonic. */
export const luteHz = (semi: number): number => LUTE_TONIC_HZ * Math.pow(2, semi / 12);

/** A phrase index other than `prev` (cosmetic randomness: `rand` is Math.random in the game). */
export function pickPhrase(prev: number, rand: () => number = Math.random): number {
  const n = LUTE_PHRASES.length;
  let i = Math.floor(rand() * n) % n;
  if (i === prev) i = (i + 1 + Math.floor(rand() * (n - 1))) % n;
  return i;
}

/** How long a plucked note rings (seconds to fade 60 dB): the low strings ring longer. */
export function pluckSustain(hz: number): number {
  return Math.max(0.9, Math.min(2.4, 2.4 - (hz - 110) / 420));
}

/**
 * Render one pluck of `hz` at sample rate `sr` into a new array of `secs` seconds (Karplus-Strong):
 *  - excitation: one period of soft noise (a one-pole low-pass takes the edge off, like a fingertip rather than a pick),
 *    with a comb that cancels the harmonics a pluck a fifth of the way along the string would not excite;
 *  - loop: the delay line, the two-point average (the string's damping: highs die first), a first-order all-pass for
 *    the fraction of a sample that keeps the pitch true, and a loss per pass set from `pluckSustain`;
 *  - a short fade at the end (no click), and a peak normalized to 1.
 * `rand` feeds the excitation (cosmetic); the result is the same shape for any source of noise.
 */
export function renderPluck(hz: number, sr: number, secs = 1.4, rand: () => number = Math.random): Float32Array {
  const len = Math.max(1, Math.floor(sr * secs));
  const y = new Float32Array(len);
  const period = sr / hz;
  // loop delay = N + 0.5 (average) + frac (all-pass, ~frac at low frequencies)
  let n = Math.floor(period - 0.5);
  let frac = period - 0.5 - n;
  if (frac < 0.1) (n -= 1), (frac += 1);
  n = Math.max(2, n);
  const c = (1 - frac) / (1 + frac);
  const rho = Math.pow(10, -3 / (pluckSustain(hz) * hz));
  // excitation
  const ex = new Float32Array(n);
  let lp = 0;
  for (let i = 0; i < n; i++) ex[i] = lp = lp * 0.45 + (rand() * 2 - 1) * 0.55;
  const comb = Math.max(1, Math.round(n * 0.2));
  for (let i = n - 1; i >= comb; i--) ex[i] -= ex[i - comb];
  let mean = 0;
  for (let i = 0; i < n; i++) mean += ex[i];
  mean /= n;
  for (let i = 0; i < n; i++) ex[i] -= mean;
  // the string
  let apX = 0;
  let apY = 0;
  for (let i = 0; i < len; i++) {
    const a = i - n >= 0 ? y[i - n] : 0;
    const b = i - n - 1 >= 0 ? y[i - n - 1] : 0;
    const s = 0.5 * (a + b);
    const ap = c * s + apX - c * apY;
    apX = s;
    apY = ap;
    y[i] = (i < n ? ex[i] : 0) + rho * ap;
  }
  // tail fade and peak
  const fade = Math.min(len, Math.floor(sr * 0.12));
  for (let i = 0; i < fade; i++) y[len - 1 - i] *= i / fade;
  let peak = 0;
  for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(y[i]));
  if (peak > 0) for (let i = 0; i < len; i++) y[i] /= peak;
  return y;
}
