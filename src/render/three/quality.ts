/**
 * Adaptive quality for the 3D view: 3 (sharp, fine shadows) down to 0 (no shadows). It steps down while frames stay
 * slow, and since a slow spell can be passing (a long load, the offline catch-up, another app busy), it also steps
 * back up after a long run of fast frames. A climb that must be taken back within HOLD_FOR seconds failed: after two
 * failed ones it stays down, so a device on the edge never seesaws, while a passing load (another game on the same
 * graphics card) never costs the picture for the rest of the session.
 */
export interface QualityState {
  quality: number;
  /** Seconds of slow spells (decays while the frames are fine). */
  slow: number;
  /** Seconds of fast spells in a row (roughly). */
  fast: number;
  /** Step-ups that failed (taken back within HOLD_FOR) so far this session. */
  ups: number;
  /** Seconds since the last step-up (Infinity: none to judge). */
  sinceUp: number;
  /** The spell being judged: its length, frames, and how many of them were slow and fast. */
  spell: { t: number; n: number; slow: number; fast: number };
}

export const SLOW_DT = 1 / 38;
export const FAST_DT = 1 / 52;
export const SLOW_FOR = 4;
export const FAST_FOR = 25;
export const MAX_UPS = 2;
export const HOLD_FOR = 60;
/** Frames are judged by spells this long, on the middle frame: a view too heavy for the device slows most of its frames,
 * while stalls among fast frames (another program on the same graphics card, a load) are not the picture's fault. */
export const SPELL = 0.5;
export const TOP_QUALITY = 3;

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
    if (s.sinceUp < HOLD_FOR) s.ups++;
    s.sinceUp = Infinity;
    s.quality--;
    return -1;
  }
  if (s.fast >= FAST_FOR && s.quality < TOP_QUALITY && s.ups < MAX_UPS) {
    s.slow = 0;
    s.fast = 0;
    s.sinceUp = 0;
    s.quality++;
    return 1;
  }
  return 0;
}
