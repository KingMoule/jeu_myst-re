/**
 * Adaptive quality for the 3D view: 3 (sharp, fine shadows) down to 0 (no shadows). It steps down while frames stay
 * slow, and since a slow spell can be passing (a long load, the offline catch-up, another app busy), it also steps
 * back up after a long run of fast frames. A climb that must be taken back within HOLD_FOR seconds failed: after two
 * failed ones it stays down, so a device on the edge never seesaws, while a passing load (another game on the same
 * graphics card) never costs the picture for the rest of the session.
 */
export interface QualityState {
  quality: number;
  /** Seconds of slow frames (decays while frames are fine). */
  slow: number;
  /** Seconds of fast frames in a row (roughly). */
  fast: number;
  /** Step-ups that failed (taken back within HOLD_FOR) so far this session. */
  ups: number;
  /** Seconds since the last step-up (Infinity: none to judge). */
  sinceUp: number;
}

export const SLOW_DT = 1 / 38;
export const FAST_DT = 1 / 52;
export const SLOW_FOR = 4;
export const FAST_FOR = 25;
export const MAX_UPS = 2;
export const HOLD_FOR = 60;
export const TOP_QUALITY = 3;

/** Feed one visible frame's `dt`; returns the change of quality (-1, 0 or +1), already applied to `s`. */
export function qualityStep(s: QualityState, dt: number): -1 | 0 | 1 {
  if (dt > 0.2 || dt <= 0) return 0; // a hitch or a tab coming back, not a trend
  s.sinceUp += dt;
  s.slow = dt > SLOW_DT ? s.slow + dt : Math.max(0, s.slow - dt * 0.5);
  s.fast = dt < FAST_DT ? s.fast + dt : Math.max(0, s.fast - dt * 4);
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
