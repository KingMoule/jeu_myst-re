/**
 * Adaptive quality for the 3D view: 3 (sharp, fine shadows) down to 0 (no shadows). It steps down while frames stay
 * slow, and since a slow spell can be passing (a long load, the offline catch-up, another app busy), it also steps
 * back up after a long run of fast frames. A climb that is taken back failed: each failure doubles the wait before the
 * next try, up to MAX_WAIT, so a device on the edge seldom seesaws, while a load that comes and goes (another game on the
 * same graphics card) never costs the picture for the rest of the session: it is back within minutes of the load's end.
 */
export interface QualityState {
  quality: number;
  /** Seconds of slow spells (decays while the frames are fine). */
  slow: number;
  /** Seconds of fast spells in a row (roughly). */
  fast: number;
  /** Step-ups that failed (taken back later), forgotten once one holds for FORGET seconds. */
  ups: number;
  /** Seconds since the last step-up (Infinity: the last change was a step down, or there was none). */
  sinceUp: number;
  /** The spell being judged: its length, frames, and how many of them were slow and fast. */
  spell: { t: number; n: number; slow: number; fast: number };
}

export const SLOW_DT = 1 / 38;
export const FAST_DT = 1 / 52;
export const SLOW_FOR = 4;
export const FAST_FOR = 25;
/** The longest wait (seconds of fast frames) before trying a level that failed again. */
export const MAX_WAIT = 300;
/** A climb that held this long (seconds) proved the level: what failed before it no longer counts. */
export const FORGET = 600;
/** Frames are judged by spells this long, on the middle frame: a view too heavy for the device slows most of its frames,
 * while stalls among fast frames (another program on the same graphics card, a load) are not the picture's fault. */
export const SPELL = 0.5;
export const TOP_QUALITY = 3;

/** Seconds of fast frames before the next step-up: a level that failed waits longer, the steps after a climb do not. */
export const climbWait = (s: QualityState) => (s.sinceUp < Infinity ? FAST_FOR : Math.min(MAX_WAIT, FAST_FOR * 2 ** s.ups));

/** Feed one visible frame's `dt`; returns the change of quality (-1, 0 or +1), already applied to `s`. */
export function qualityStep(s: QualityState, dt: number): -1 | 0 | 1 {
  if (dt > 0.2 || dt <= 0) return 0; // a hitch or a tab coming back, not a trend
  s.sinceUp += dt;
  const w = s.spell;
  w.t += dt;
  w.n++;
  if (dt > SLOW_DT) w.slow++;
  if (dt < FAST_DT) w.fast++;
  if (w.t < SPELL) return 0;
  s.slow = w.slow * 2 > w.n ? s.slow + w.t : Math.max(0, s.slow - w.t * 0.5);
  s.fast = w.fast * 2 > w.n ? s.fast + w.t : Math.max(0, s.fast - w.t * 4);
  w.t = w.n = w.slow = w.fast = 0;
  if (s.slow >= SLOW_FOR && s.quality > 0) {
    s.slow = 0;
    s.fast = 0;
    if (s.sinceUp < Infinity) s.ups = s.sinceUp >= FORGET ? 1 : s.ups + 1;
    s.sinceUp = Infinity;
    s.quality--;
    return -1;
  }
  if (s.quality < TOP_QUALITY && s.fast >= climbWait(s)) {
    s.slow = 0;
    s.fast = 0;
    s.sinceUp = 0;
    s.quality++;
    return 1;
  }
  return 0;
}
