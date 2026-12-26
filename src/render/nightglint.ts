/**
 * Small foes after dark: near the player, the light they carry comes back from a foe's eyes, and from a slime's wet skin
 * along its crown. The night stays as dark as it is, and nothing shines by day or from afar. Pure: the renderer draws it on
 * the foe's own pixels, so it bends, hops and hides behind things with the body, in both views.
 */
import { depthOf, spritePixels } from './sprites';

export interface Glint {
  /** Pixels (x, y, x, y...) of the eyes, and those along the crown (`wet` only). */
  eyes: number[];
  rim: number[];
  /** The sprite's width, the row under its feet, and how far (pixels) its 3D front stands out. */
  w: number;
  base: number;
  z: number;
}

/** An eye's colour in the monsters' palette (sprites.ts), and the most pixels that are eyes and not a dark hide. */
const EYE = 17;
const EYES_MOST = 4;
/** The crown: rows from the top, at most, that take the light. */
const CROWN = 4;

/** The pixels of an RGBA picture that glint. */
export function glintsFrom(data: ArrayLike<number>, w: number, h: number, wet: boolean, half?: number): Glint {
  const solid = (x: number, y: number) => data[(y * w + x) * 4 + 3] >= 250;
  let eyes: number[] = [];
  const rim: number[] = [];
  let top = h, base = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!solid(x, y)) continue;
      top = Math.min(top, y);
      base = y + 1;
      const i = (y * w + x) * 4;
      if (data[i] === EYE && data[i + 1] === EYE && data[i + 2] === EYE) eyes.push(x, y);
    }
  if (wet)
    for (let x = 0; x < w; x++)
      for (let y = top; y < top + CROWN && y < h; y++)
        if (solid(x, y)) {
          rim.push(x, y);
          break;
        }
  if (eyes.length > EYES_MOST * 2) eyes = [];
  // (voxel.ts gives a picture this depth)
  return { eyes, rim, w, base, z: half ?? Math.max(1, Math.min(6, Math.floor(Math.min(w, Math.max(1, base - top)) * 0.2))) };
}

const known = new WeakMap<HTMLCanvasElement, Glint | null>();
/** A sprite's glints, worked out once; null when it has none (or was not painted from a matrix). */
export function glintOf(spr: HTMLCanvasElement, wet: boolean): Glint | null {
  let g = known.get(spr);
  if (g === undefined) {
    const px = spritePixels(spr);
    g = px ? glintsFrom(px.data, px.width, px.height, wet, depthOf.get(spr)) : null;
    if (g && !g.eyes.length && !g.rim.length) g = null;
    known.set(spr, g);
  }
  return g;
}

/** The player's light comes back whole from this near (tiles), and not at all from that far. */
export const GLINT_NEAR = 6;
export const GLINT_FAR = 11;

/** How strongly a foe `d` tiles away glints, `night` 0..1; one the player points at or fights (`marked`) does at any distance. */
export function glintLevel(night: number, d: number, marked: boolean): number {
  const n = Math.max(0, Math.min(1, (night - 0.35) / 0.45));
  return n * (marked ? 1 : Math.max(0, Math.min(1, (GLINT_FAR - d) / (GLINT_FAR - GLINT_NEAR))));
}

/** What can be gathered, and a foe, comes out of the dark whole this near the player (tiles), and not at all from that far. */
export const FOUND_NEAR = 7;
export const FOUND_FAR = 11;

/** How much brighter it is there, at most: a thing of a middling colour, and one darker than the night's ground by its own. */
export const FOUND = 0.35;
export const FOUND_DARK = 0.7;
/** A foe's share of that: it moves, and its eyes glint already. */
export const FOUND_FOE = 0.6;

const needs = new Map<string, number>();
/** The most a thing of this colour (#rrggbb) is lit by: the darker, the more. */
export function foundMost(color: string): number {
  let most = needs.get(color);
  if (most === undefined) {
    const n = parseInt(color.slice(1), 16), light = (0.3 * ((n >> 16) & 255) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)) / 255;
    needs.set(color, (most = FOUND + (FOUND_DARK - FOUND) * Math.max(0, Math.min(1, (0.4 - light) / 0.12))));
  }
  return most;
}

/** Foes that melt into their ground by 3D night alone, by day plain: these take more of the light than their colour asks. (The two
 * of the snow are pale on pale there, and stand out only once they are lighter than it. Ash Golem: tried, no light helps it.) */
const FOUND_MORE: Readonly<Record<string, number>> = { mossweaver: 1.2, whinhare: 0.75, wraith: 1.1, stalker: 1.2 };
/** The most a foe is lit by in 3D. */
export const foeMost = (id: string, color: string): number => FOUND_MORE[id] ?? foundMost(color) * FOUND_FOE;

/** What a thing found in the dark is lit by, a tint over its picture: 1 by day and from FOUND_FAR tiles, `night` 0..1. */
export function foundLight(night: number, d: number, most = FOUND): number {
  return 1 + most * night * Math.max(0, Math.min(1, (FOUND_FAR - d) / (FOUND_FAR - FOUND_NEAR)));
}

/** The strength (0..1) at `t` seconds of the small glint on tile (x, y): a short one every 3 s, each tile in its own moment. */
export function foundSpark(t: number, x: number, y: number): number {
  const ph = (((t + x * 0.83 + y * 1.37) % 3) + 3) % 3;
  return ph < 0.4 ? Math.sin((ph / 0.4) * Math.PI) : 0;
}

export type Ink = readonly [number, number, number];
const inks = new Map<string, { eyes: Ink; rim: Ink }>();
/** What a foe of this colour (#rrggbb) glints in, 0..1 sRGB: its own hue under a warm light, far paler in the eyes. */
export function glintInk(color: string): { eyes: Ink; rim: Ink } {
  let c = inks.get(color);
  if (!c) {
    const n = parseInt(color.slice(1), 16);
    const mix = (v: number, to: number, k: number) => (v + (to - v) * k) / 255;
    const ink = (k: number): Ink => [mix((n >> 16) & 255, 255, k), mix((n >> 8) & 255, 240, k), mix(n & 255, 190, k)];
    inks.set(color, (c = { eyes: ink(0.8), rim: ink(0.25) }));
  }
  return c;
}
