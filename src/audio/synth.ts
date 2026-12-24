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

/**
 * A param that only ever moves slowly: worked out once a block of samples (3 ms) and not at each of them. Never one that an
 * envelope moves: that would click. (A browser without the setting works as before.)
 */
export function slow(p: AudioParam): AudioParam {
  if ('automationRate' in p) p.automationRate = 'k-rate';
  return p;
}

export function filter(ctx: AudioContext, type: BiquadFilterType, hz: number, q: number, gainDb = 0): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = hz;
  f.Q.value = q;
  if (gainDb) f.gain.value = gainDb;
  slow(f.frequency);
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
  return o;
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
  return s;
}

export const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** At most `max` voices at once: each slot is busy until its voice ends. No allocation once built. */
export class VoiceCap {
  private ends: Float64Array;
  constructor(readonly max: number) {
    this.ends = new Float64Array(max).fill(-Infinity);
  }
  /** A free slot for a voice from `at` lasting `dur` seconds (marked busy), or -1 when all are taken. */
  take(at: number, dur: number): number {
    for (let i = 0; i < this.max; i++)
      if (this.ends[i] <= at) {
        this.ends[i] = at + dur;
        return i;
      }
    return -1;
  }
  /** Takes slot `i` back before its voice has ended. */
  free(i: number) {
    this.ends[i] = -Infinity;
  }
  /** Voices still sounding at `t`. */
  busy(t: number): number {
    let n = 0;
    for (let i = 0; i < this.max; i++) if (this.ends[i] > t) n++;
    return n;
  }
}

/**
 * What a sound is worth when a phone can only bear so many: `first` tells of the player's own danger and is never held back;
 * `near`, what is done close by; `small`, all the rest of the land's and the town's voices.
 */
export type Rank = 'first' | 'near' | 'small';
/** On a phone, no stroke of that worth begins while so many (of any worth) sound. */
export const LITE_ROOM = { near: 6, small: 4 };
/** The first finger or pen: a phone or a tablet, not a small window. */
export const LITE_QUERY = '(pointer: coarse)';

/** All the strokes of the placed sounds, the realm's and the ambience's together. The player's own cues do not ask. */
export class Throng {
  /** The lighter set. Off: no more is held back than each sound's own caps do. */
  lite = false;
  /** Strokes held back so far (tests, debugging). */
  held = 0;
  private of = new WeakMap<BaseAudioContext, VoiceCap>();
  /** May a stroke worth `rank` begin at `at` and last `dur` seconds? It is counted when it may. */
  take(ctx: BaseAudioContext, rank: Rank, at: number, dur: number): boolean {
    if (!this.lite) return true;
    let cap = this.of.get(ctx);
    if (!cap) this.of.set(ctx, (cap = new VoiceCap(16)));
    if (rank !== 'first' && cap.busy(ctx.currentTime) >= LITE_ROOM[rank]) {
      this.held++;
      return false;
    }
    cap.take(at, dur);
    return true;
  }
}
export const throng = new Throng();
