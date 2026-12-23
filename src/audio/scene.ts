/**
 * Sound 5: the rules (pure, unit-tested) of the weather, the market, far battles and the croft's hearth; the sound
 * graph lives in realm.ts and what reaches the ears is read by hearing.ts.
 *  - the Greyrun's drizzle hisses and ticks on the roofs inside a settlement's walls, softer on leaves and grass outside;
 *  - the wind rises in the same gusts the trees and banners move in (render/three/world3d.ts windAt), more in the open
 *    lands than behind the town's walls;
 *  - the Trading Post bustles as much as it really trades (its last ten minutes of fills), more on a festival day;
 *  - a crew clearing a monster camp, or defending a warren from a raid, is heard from afar: clashes, thuds and shouts;
 *  - a friend staying the night at the croft hums by the hearth, or plays the lute; the fire crackles by any hearth.
 */

/** Seconds a layer stays built at gain 0 before its sources are stopped (rebuilt when heard again). */
export const IDLE_STOP = 20;

// ------------------------------------------------------------------ rain

/** The drizzle: gain of the rain layer, and how much of it reaches you out in the wilds (no roofs to drum on). */
export const RAIN = { level: 0.055, wilds: 0.55, roofHz: 7000, wildsHz: 2600, eaves: 0.5 };

/** The rain layer's loudness 0..1: only in the drizzle, never below ground; roofs inside the walls ring fullest. */
export function rainGain(raining: boolean, delve: boolean, roofs: boolean): number {
  if (!raining || delve) return 0;
  return roofs ? 1 : RAIN.wilds;
}

/** Heavier drops falling from the eaves, per second (inside the walls only). */
export function eaveRate(raining: boolean, delve: boolean, roofs: boolean): number {
  return raining && !delve && roofs ? RAIN.eaves : 0;
}

/**
 * The rain's loop, rendered once (`secs` at `sr`): a hiss of soft noise and a few hundred taps a second, each a tiny
 * damped ring at a random pitch, most of them faint and a few heavier (drops on shingles, a gutter, a cask lid). Its
 * ends are faded into each other so it loops without a click; peak normalized to 1. `rand` is cosmetic.
 */
export function renderRain(sr: number, secs = 2, rand: () => number = Math.random): Float32Array {
  const len = Math.max(1, Math.floor(sr * secs));
  const y = new Float32Array(len);
  // the hiss: white noise through a one-pole low-pass (~4 kHz)
  const a = Math.exp((-2 * Math.PI * 4000) / sr);
  let lp = 0;
  for (let i = 0; i < len; i++) y[i] = lp = (1 - a) * (rand() * 2 - 1) + a * lp;
  for (let i = 0; i < len; i++) y[i] *= 0.6;
  // the taps
  const taps = Math.floor(260 * secs);
  for (let k = 0; k < taps; k++) {
    const at = Math.floor(rand() * len);
    const hz = 1700 + rand() * 4300;
    const amp = 0.08 + 0.6 * Math.pow(rand(), 4);
    const tau = sr * (0.002 + rand() * 0.006);
    const w = (2 * Math.PI * hz) / sr;
    const n = Math.min(len - at, Math.floor(tau * 5));
    for (let i = 0; i < n; i++) y[at + i] += amp * Math.exp(-i / tau) * Math.sin(w * i);
  }
  const fade = Math.min(Math.floor(sr * 0.1), Math.floor(len / 4));
  for (let i = 0; i < fade; i++) y[len - fade + i] = y[len - fade + i] * (1 - i / fade) + y[i] * (i / fade);
  let peak = 0;
  for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(y[i]));
  if (peak > 0) for (let i = 0; i < len; i++) y[i] /= peak;
  return y;
}

// ------------------------------------------------------------------ wind

/** Gain of the wind layer in the strongest gust of the most open land. */
export const WIND_LEVEL = 0.05;
/** How exposed each zone is (0 town … 4 Whitewold): the walls shelter the town, the Whitewold is all open sky. */
export const WIND_EXPOSURE: readonly number[] = [0.3, 0.55, 0.5, 0.7, 1];
/** How much a high, thin whistle rides the strong gusts, by zone (the frost and the ash hills whistle most). */
export const WIND_WHISTLE: readonly number[] = [0.15, 0.2, 0.25, 0.6, 1];

/** 0 in calm air … 1 in the strongest gust, from windAt's strength (0.55 calm … 1). */
export function gust(wind: number): number {
  if (!Number.isFinite(wind)) return 0;
  return Math.max(0, Math.min(1, (wind - 0.55) / 0.45));
}

/** The wind layer's gain: a breath in calm air, swelling with the gust; none below ground. `open`: hearing.ts, -1 unknown. */
export function windGain(zone: number, wind: number, delve: boolean, open = -1): number {
  if (delve) return 0;
  const g = gust(wind);
  return WIND_LEVEL * (open < 0 ? (WIND_EXPOSURE[zone] ?? WIND_EXPOSURE[1]) : 0.22 + 0.78 * open) * (0.15 + 0.85 * Math.pow(g, 1.5));
}

/** The whoosh's centre (Hz): low in calm air, rising as the gust builds. */
export function windHz(wind: number): number {
  return 320 + 900 * gust(wind);
}

/** The whistle's share of the wind layer (only in the strong gusts). */
export function whistleGain(zone: number, wind: number, open = -1): number {
  const g = Math.max(0, gust(wind) - 0.45) / 0.55;
  return (open < 0 ? (WIND_WHISTLE[zone] ?? 0.2) : open ** 3) * g * g * 0.5;
}

// ------------------------------------------------------------------ the market

/** The Trading Post's bustle: heard within `far` tiles, full within `near`; `full` trades (30 s buckets) in ten minutes. */
export const MARKET = { near: 4, far: 24, level: 0.045, full: 240, window: 600 };

/** How busy the market is, 0..1, from the trade buckets of its last ten minutes; a festival day fills it more. */
export function marketBusy(buckets: number, festival: boolean): number {
  const b = Math.max(0, Math.min(1, buckets / MARKET.full));
  return festival ? Math.min(1, 0.25 + b * 1.15) : b;
}

/** The bustle's loudness 0..1: near the Trading Post, as busy as it is (a quiet post is nearly silent). */
export function bustleGain(busy: number, postD: number): number {
  if (!(busy > 0)) return 0;
  return Math.pow(Math.min(1, busy), 0.8) * falloffSq(postD, MARKET.near, MARKET.far);
}

/** Calls and haggling cries a second from the stalls; a wooden knock (crates set down) a little less often. */
export function callRate(busy: number): number {
  return 0.35 * Math.max(0, Math.min(1, busy));
}

/** Coins clinking for the market's real fills since the last look (`tax` the fees they paid): one to three. */
export function clinks(tax: number): number {
  if (!(tax > 0)) return 0;
  return Math.min(3, 1 + Math.floor(tax / 6));
}

// ------------------------------------------------------------------ far battles

/** A crew fighting at a camp (or a warren's defenders): heard within `far`, full within `near`. */
export const BATTLE = { near: 10, far: 70, level: 0.05 };

/** Battle sounds a second from `n` fighters engaged (a skirmish is sparse, a crew of four a steady din). */
export function battleRate(n: number): number {
  return n > 0 ? 0.9 + 0.7 * Math.min(n, 5) : 0;
}

// ------------------------------------------------------------------ the croft's hearth

/** The croft's hearth: the guest's song heard within `far`, full within `near`. */
export const CROFT = { near: 2, far: 15, hum: 0.05 };
/** A hearth's fire crackles within this many tiles (any hearth: the town's, an outpost's, the croft's). */
export const CRACKLE = { near: 1.5, far: 7, rate: 1.6 };

/** Does tonight's guest play the lute (else they hum)? Fixed per adventurer, from their name. */
export function guestPlaysLute(name: string): boolean {
  let h = 5381;
  for (let i = 0; i < name.length; i++) h = (Math.imul(h, 33) ^ name.charCodeAt(i)) >>> 0;
  return (h >>> 3) % 3 === 0;
}

/** The pitch a guest hums at (Hz): their speaking voice (realm.ts voicePitch, 95..220) lifted into a hum, 110..210. */
export function humTonic(voiceHz: number): number {
  return 110 + Math.max(0, Math.min(125, voiceHz - 95)) * 0.8;
}

/** The croft's song 0..1 at distance `d` from the guest (they only stay at night). */
export function croftGain(night: number, d: number): number {
  if (night < 0.5) return 0;
  return falloffSq(d, CROFT.near, CROFT.far);
}

/** Crackles a second from the nearest hearth's fire at distance `d`. */
export function crackleRate(d: number): number {
  return CRACKLE.rate * falloffSq(d, CRACKLE.near, CRACKLE.far);
}

// ------------------------------------------------------------------ music

/** Is anything of the realm worth listening for? Skip the hearing scan while sound is off, or both settings are. */
export function listening(soundOut: boolean, ambience: boolean, music: boolean, hidden: boolean): boolean {
  return soundOut && !hidden && (ambience || music);
}

/** 1 within `near`, 0 past `far`, an eased (squared) fall between (realm.ts falloff, here to keep this file pure). */
function falloffSq(d: number, near: number, far: number): number {
  if (!(d < far)) return 0;
  if (d <= near) return 1;
  const u = (far - d) / (far - near);
  return u * u;
}
