/**
 * Labels 4: a clearer view, in both views (pure helpers, unit-tested; the renderer applies them).
 * - Far labels: names, tags and health bars recede with their distance from the player; zoomed out, far ones fade away
 *   entirely while near ones stay crisp.
 * - Trees and walls in front of the player (or their target) turn see-through only while they really hide the feet,
 *   the rule buildings already follow in 3D (buildings3d hidesPlayer): a toe is no reason.
 */
import { FADE_COVER } from './three/buildings3d';

/** Tiles from the player within which labels stay crisp, and over how many more tiles they recede. */
export const LABEL_NEAR = 9;
export const LABEL_SPAN = 10;
/** At this zoom and closer far names only dim (to half, bars not at all); at ZOOM_OUT and further they fade away. */
export const ZOOM_DIM = 2.4;
export const ZOOM_OUT = 1.9;

/** How zoomed out the view is, for the far-label fade: 0 at ZOOM_DIM and closer, 1 at ZOOM_OUT and further. */
export function zoomOut(zoom: number): number {
  return Math.max(0, Math.min(1, (ZOOM_DIM - zoom) / (ZOOM_DIM - ZOOM_OUT)));
}

/** How a label recedes `d` tiles from the player: 1 near, 0 at LABEL_NEAR + LABEL_SPAN tiles and beyond. */
const recede = (d: number) => Math.min(1, 1 - (d - LABEL_NEAR) / LABEL_SPAN);

/**
 * How visible a name tag is `d` tiles from the player with the view `zo` zoomed out (zoomOut): crisp near, dimmed to
 * half far away at the usual zoom, gone far away once zoomed out.
 */
export function labelFade(d: number, zo: number): number {
  return Math.max(0.5 * (1 - zo), recede(d));
}

/** The same for a health bar: bars always show at the usual zoom; zoomed out, far ones fade with the names. */
export function barFade(d: number, zo: number): number {
  return Math.max(1 - zo, recede(d));
}

/**
 * Crowd labels (Phone HUD): with many adventurers' names on screen, the ordinary ones dim a little so the player's own
 * (drawn bold) and those that matter (party, target, hovered) stand out. Up to CROWD_FROM names nothing changes; at
 * CROWD_FULL and more they show at CROWD_DIM. It multiplies the far-label fade, it never replaces it.
 */
export const CROWD_FROM = 6;
export const CROWD_FULL = 16;
export const CROWD_DIM = 0.72;

/** How visible an ordinary adventurer's name is with `n` of them on screen: 1 in a small group, CROWD_DIM in a crowd. */
export function crowdDim(n: number): number {
  const t = Math.max(0, Math.min(1, (n - CROWD_FROM) / (CROWD_FULL - CROWD_FROM)));
  return 1 - (1 - CROWD_DIM) * t;
}

/** A tree's or a wall's opacity while it hides the feet. */
export const SEE_ALPHA = 0.4;
/** Where the feet are sampled: across them (tiles from their centre) and up from the soles to FADE_COVER. */
const FEET_DX = [-0.15, 0, 0.15];
const FEET_UP = [0.02, FADE_COVER / 2, FADE_COVER - 0.02];
/** Sprite pixels per tile at scale 1. */
const PPT = 16;

/**
 * Whether a sprite standing with its bottom centre at (cx, by), drawn `scale` times its size (`w` x `h` pixels, RGBA
 * `px`), hides the feet whose soles are at (fx, fy): they stand behind its foot line (`back`, the depth it is sorted
 * at) and most of a small patch from the soles up to FADE_COVER lies under its own pixels on screen. The same in both
 * views: a height of h tiles at depth y shows at y - h.
 */
export function hidesFeet(px: ArrayLike<number>, w: number, h: number, cx: number, by: number, scale: number, back: number, fx: number, fy: number): boolean {
  const k = PPT / scale;
  if (fy >= back || fy <= by - h / k || Math.abs(fx - cx) > w / (2 * k) + 0.15) return false;
  let n = 0;
  for (let i = 0; i < FEET_UP.length; i++) {
    const row = Math.floor(h - (by - fy + FEET_UP[i]) * k);
    if (row < 0 || row >= h) continue;
    for (let j = 0; j < FEET_DX.length; j++) {
      const col = Math.floor((fx + FEET_DX[j] - cx) * k + w / 2);
      if (col >= 0 && col < w && px[(row * w + col) * 4 + 3] > 0) n++;
    }
  }
  return n >= 5;
}

/** One frame of a see-through fade, toward SEE_ALPHA while `hidden`, else back to opaque (1), in about 0.3 s. */
export function easeSee(a: number, hidden: boolean, dt: number): number {
  const t = hidden ? SEE_ALPHA : 1;
  const n = a + (t - a) * Math.min(1, dt * 8);
  return Math.abs(n - t) < 0.01 ? t : n;
}
