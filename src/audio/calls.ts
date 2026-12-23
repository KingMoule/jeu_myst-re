/**
 * Small voices more than one place has: a tree's bird, a cricket, a footstep. Each plays into the node it is given, at
 * the loudness it is given; where it stands is the caller's.
 */
import { burst, rnd, tone } from './synth';

/** A tree's own bird: how it sings, and how high (Hz). The same tree always has the same. */
export function songOf(tree: number): { kind: 0 | 1 | 2 | 3; hz: number } {
  return { kind: ((tree * 3 + 1) % 4) as 0 | 1 | 2 | 3, hz: 1900 + ((tree * 397) % 1000) };
}

const NOTES = [2, 6, 2, 3];
const MORE = [2, 5, 3, 4];
const GAPS = [0.25, 0.062, 0.21, 0.095];
/** How many notes a bird sings this time, and how long it takes (s). */
export function phraseOf(kind: number): { n: number; secs: number } {
  const n = NOTES[kind] + Math.floor(Math.random() * MORE[kind]);
  return { n, secs: n * GAPS[kind] * 1.1 + 0.3 };
}
/** A slow falling whistle; a trill; two notes, high and low; a chatter of chirps. */
export function sing(ctx: AudioContext, to: AudioNode, t: number, kind: number, hz: number, n: number, v: number) {
  const f = hz * rnd(0.97, 1.03);
  for (let k = 0; k < n; k++) {
    if (kind === 0) tone(ctx, to, 'sine', f * (1.2 - 0.12 * k), f * (0.98 - 0.12 * k), t, 0.2, v, 0.03);
    else if (kind === 1) tone(ctx, to, 'sine', f * (k & 1 ? 1.12 : 1), f * (k & 1 ? 1.12 : 1), t, 0.05, v * (0.5 + (0.5 * k) / n), 0.01);
    else if (kind === 2) tone(ctx, to, 'sine', f * (k & 1 ? 1 : 1.25), f * (k & 1 ? 0.98 : 1.25), t, 0.17, v, 0.025);
    else tone(ctx, to, 'sine', f * 0.95, f * rnd(1.15, 1.3), t, 0.055, v * 0.9, 0.012);
    t += GAPS[kind] * rnd(0.92, 1.1);
  }
}

export const CRICKET_SECS = 0.2;
export function chirp(ctx: AudioContext, to: AudioNode, t: number, v: number) {
  const f = rnd(3500, 3900);
  const n = 3 + Math.floor(Math.random() * 2);
  for (let i = 0; i < n; i++) tone(ctx, to, 'sine', f, f * 0.99, t + i * 0.038, 0.026, v, 0.006);
}

/** What the ground under a footstep sounds like. */
export type StepKind = 'grass' | 'stone' | 'sand' | 'mud' | 'ash' | 'snow' | 'wood' | 'earth' | 'gravel' | 'wet' | 'litter' | 'heather' | 'reeds' | 'scree' | 'crust' | 'ice';

/** A footstep on `k`: the player's own at v 1 (soft: felt more than heard), another's softer. */
export function footstep(ctx: AudioContext, w: AudioBuffer, to: AudioNode, t: number, k: StepKind, v: number) {
  const j = rnd(0.89, 1.11);
  const hush = (at: number, dur: number, vol: number, type: BiquadFilterType, hz: number, attack = 0.004) => burst(ctx, w, to, t + at, dur, vol * v, type, hz * j, attack);
  const knock = (type: OscillatorType, f0: number, f1: number, at: number, dur: number, vol: number) => tone(ctx, to, type, f0 * j, f1 * j, t + at, dur, vol * v);
  switch (k) {
    case 'grass':
      return hush(0, 0.07, 0.035, 'lowpass', 900);
    case 'sand':
      return hush(0, 0.09, 0.03, 'bandpass', 2400);
    case 'snow':
      return hush(0, 0.11, 0.04, 'bandpass', 1500, 0.02);
    case 'mud':
      return hush(0, 0.12, 0.04, 'lowpass', 380, 0.02);
    case 'ash':
      return hush(0, 0.06, 0.035, 'bandpass', 1100);
    case 'earth':
      return hush(0, 0.08, 0.045, 'lowpass', 520), hush(0.01, 0.03, 0.01, 'bandpass', 1500);
    case 'gravel':
      return hush(0, 0.05, 0.03, 'bandpass', 1900), hush(0.035, 0.07, 0.024, 'bandpass', 2700);
    case 'wet':
      return hush(0, 0.1, 0.035, 'bandpass', 1000, 0.015), knock('sine', 520, 900, 0.04, 0.05, 0.012);
    case 'wood':
      return knock('triangle', 190, 150, 0, 0.08, 0.05), hush(0, 0.04, 0.02, 'bandpass', 700);
    // dead leaves, and sometimes a twig among them
    case 'litter':
      hush(0, 0.08, 0.032, 'lowpass', 750), hush(0.015, 0.09, 0.016, 'bandpass', 3100, 0.03);
      if (Math.random() < 0.1) hush(0.05, 0.02, 0.05, 'bandpass', 1700, 0.002);
      return;
    // wiry stems that brush the boot
    case 'heather':
      return hush(0, 0.07, 0.03, 'lowpass', 800), hush(0.02, 0.12, 0.012, 'bandpass', 2300, 0.05);
    // stalks aside, then the wet ground
    case 'reeds':
      return hush(0, 0.13, 0.014, 'bandpass', 2700, 0.05), hush(0.03, 0.11, 0.036, 'lowpass', 420, 0.02);
    // a stone that shifts under the foot
    case 'scree':
      hush(0, 0.05, 0.034, 'bandpass', 1300);
      return knock('triangle', 410, 330, 0.03 + 0.03 * Math.random(), 0.035, 0.014), hush(0.06, 0.05, 0.016, 'bandpass', 2100);
    // a thin skin that gives
    case 'crust':
      return hush(0, 0.025, 0.04, 'bandpass', 2900, 0.002), hush(0.025, 0.08, 0.03, 'bandpass', 1400);
    case 'ice':
      return knock('sine', 620, 540, 0, 0.05, 0.016), hush(0, 0.06, 0.026, 'bandpass', 2000);
    default:
      return knock('sine', 140, 90, 0, 0.05, 0.04), hush(0, 0.035, 0.03, 'highpass', 1800);
  }
}
