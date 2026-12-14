/** Camera tilt of the 3D view (from the horizon). */
export const PITCH = (50 * Math.PI) / 180;
/**
 * Vertical stretch of everything that stands up. With it, a height of `h` tiles on screen equals a ground depth of
 * `h` tiles, exactly like the 2D art: "(x, y - h)" overlays (names, bars, badges) still land on heads and roofs.
 */
export const VS = Math.tan(PITCH);
export const TS = 16; // texture pixels per tile (same as the 2D renderer)
export const CHUNK = 16; // tiles per terrain chunk
