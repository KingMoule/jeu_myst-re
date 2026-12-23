/**
 * The small tools the realm's and the town's sounds are made with (realm.ts, townsound.ts): a tone and a burst of noise
 * with soft ends, a filter, and an `Aim` that touches an AudioParam only when its target moves.
 * An envelope's gain is set low at once, not only from its first event on: a source whose start falls between two
 * samples plays one sample before that event, and at a gain of 1 that sample is a loud click (measured, soundcheck.mjs).
 */

export type Out = { ctx: AudioContext; master: GainNode };

/** An AudioParam with the last target sent to it (the timeline only grows when the target moves). */
export interface Aim {
  p: AudioParam;
  v: number;
}

export function aim(a: Aim, v: number, t: number, tau: number, least = 1e-4) {
  if (Math.abs(a.v - v) < least) return;
  a.v = v;
  a.p.setTargetAtTime(v, t, tau);
}

export function filter(ctx: AudioContext, type: BiquadFilterType, hz: number, q: number, gainDb = 0): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = hz;
  f.Q.value = q;
  if (gainDb) f.gain.value = gainDb;
  return f;
}

/** A tone gliding from `f0` to `f1`, swelling in over `attack` and out to nothing by `dur`. */
export function tone(ctx: AudioContext, dest: AudioNode, type: OscillatorType, f0: number, f1: number, at: number, dur: number, vol: number, attack = 0.005) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, at);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), at + dur);
  g.gain.value = 0.0001;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(dest);
  o.start(at);
  o.stop(at + dur + 0.02);
}

/** A burst cut from a shared noise loop (no buffer made per sound). */
export function burst(ctx: AudioContext, buf: AudioBuffer, dest: AudioNode, at: number, dur: number, vol: number, type: BiquadFilterType, hz: number, attack = 0.004, q = 1) {
  const s = ctx.createBufferSource();
  s.buffer = buf;
  const f = filter(ctx, type, hz, q);
  const g = ctx.createGain();
  g.gain.value = 0.0001;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  s.connect(f).connect(g).connect(dest);
  s.start(at, Math.random() * Math.max(0, buf.duration - dur - 0.05), dur + 0.03);
}
