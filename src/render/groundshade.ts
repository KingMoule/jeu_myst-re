/**
 * Soft contact shade on the ground (3D view) for things that come and go or move, so it cannot be baked into the
 * terrain like the walls' and decor's (World3D contactShaders): resource trees (felled and regrown) and monsters that
 * float over the ground. Drawn as instanced quads (World3D.shade). Classic 2D keeps its own shadow ellipses. Sizes in tiles.
 */

/** Monster shapes that float over the ground. */
export const HOVERING = new Set(['wraith', 'wisp', 'moth']);
/** How high a floating monster hovers (3D, tiles as seen on screen), and how far it bobs up and down. */
export const HOVER_H = 0.15;
export const HOVER_BOB = 0.06;

/** The height a monster of `shape` floats at, `t` seconds in (`seed` keeps them out of step; `still`: hit-stop). */
export function hoverLift(shape: string, t: number, seed: number, still = false): number {
  if (!HOVERING.has(shape)) return 0;
  return HOVER_H + (still ? 0 : Math.sin(t * 3 + seed) * HOVER_BOB);
}

/** A blob of shade: half-width and half-depth in tiles, strength (alpha of its dense middle). */
export interface Shade {
  rx: number;
  ry: number;
  a: number;
}

/** Under a floating monster of `size`: a small pool that spreads and fades as it rises (into `out`). */
export function hoverShade(lift: number, size: number, out: Shade): Shade {
  const up = Math.max(0, lift);
  const spread = 1 + up * 1.2;
  out.rx = 0.32 * size * spread;
  out.ry = 0.18 * size * spread;
  out.a = 0.5 * Math.max(0, 1 - up / 0.7);
  return out;
}

/**
 * Under a flier up in the air (Monsters 6's kites, `sky` tiles up): a small firm shadow that stays readable however high
 * it circles (it shows where it is, and where it would come down), a touch wider the higher it is.
 */
export function skyShade(sky: number, size: number, out: Shade): Shade {
  const spread = 1 + Math.max(0, sky) * 0.25;
  out.rx = 0.3 * size * spread;
  out.ry = 0.16 * size * spread;
  out.a = 0.38;
  return out;
}

/**
 * Under anything that stands on the ground (walkers, monsters, carts; `r` is the classic 2D shadow's scale): a small
 * faint pool of contact shade at the feet, the 3D twin of classic 2D's shadow ellipse. Faint, as the sun's own
 * shadow falls on top of it in daylight.
 */
export function contactShade(r: number, out: Shade): Shade {
  out.rx = 0.38 * r;
  out.ry = 0.2 * r;
  out.a = 0.42;
  return out;
}

/** Under a standing resource tree: a wide soft pool around the trunk, where the crown keeps the sky off. */
export const TREE_SHADE: Readonly<Shade> = { rx: 0.7, ry: 0.36, a: 0.3 };

let disc: HTMLCanvasElement | null = null;
/** A soft black disc (cached): dense in the middle, fading smoothly to nothing at the rim. */
export function shadeDisc(): HTMLCanvasElement {
  if (disc) return disc;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,1)');
  g.addColorStop(0.35, 'rgba(0,0,0,0.75)');
  g.addColorStop(0.7, 'rgba(0,0,0,0.25)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return (disc = c);
}
