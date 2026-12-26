/**
 * What an item's picture is made of (icon kit, docs/design/look2.md). A material turns one colour into six paints, from
 * the deepest join to the glint, and says how its surface breaks the light. Shadows lean to a cool violet and lights to
 * a warm cream, as everywhere in the game, so that things drawn by different hands sit together in one bag.
 * No canvas and no page in this folder: the same code runs in Node (scripts/iconsheet.ts).
 */
export interface IconMat {
  /** How far shade and light stand from the colour (1: cloth; 1.5: polished metal). */
  depth: number;
  /** Steps lighter or darker at (x, y), whole or in part: grain, speckle, a band of shine. `r` is a fixed roll of 0 to 1 for the pixel. */
  grain?: (x: number, y: number, r: number) => number;
  /** Its own colour, whatever the item's is (the cork of any bottle). */
  own?: string;
  /** The lit edge may reach the glint (metal, glass, gems, wax). */
  shiny?: boolean;
  /** Edges are soft: no lit rim and no dark one (fur, down, smoke). */
  soft?: boolean;
}

const band = (x: number, y: number, at: number, w: number) => (Math.abs(x + y - at) < w ? 1 : 0);

export const MATS = {
  metal: { depth: 1.45, shiny: true, grain: (x, y) => band(x, y, 12, 1.5) + band(x, y, 17, 1) * 0.6 - band(x, y, 15, 1) * 0.7 },
  wood: { depth: 1.05, grain: (x, y, r) => (y % 3 === 0 ? -0.55 : 0) + (r > 0.86 ? -0.7 : 0) },
  bark: { depth: 1.2, grain: (x, y, r) => (r > 0.68 ? -1 : r < 0.14 ? 0.8 : 0) },
  stone: { depth: 0.95, grain: (x, y, r) => (r > 0.84 ? -0.9 : r < 0.12 ? 0.8 : 0) },
  gem: { depth: 1.5, shiny: true, grain: (x, y) => (x + 2 * y) % 7 < 2 ? 0.8 : (2 * x + y) % 9 === 0 ? -0.8 : 0 },
  glass: { depth: 1.15, shiny: true },
  liquid: { depth: 1, shiny: true, grain: (x, y, r) => (r > 0.9 ? 1 : 0) },
  leather: { depth: 0.95, grain: (x, y, r) => (r > 0.9 ? -0.7 : 0) },
  fur: { depth: 1.05, soft: true, grain: (x, y, r) => ((x + 2 * y) % 5 === 0 ? -0.8 : 0) + (r > 0.75 ? 0.7 : 0) },
  cloth: { depth: 0.85, grain: (x, y) => ((x + y) % 4 === 0 ? -0.35 : 0) },
  bone: { depth: 0.8, grain: (x, y, r) => (r > 0.92 ? -0.8 : 0) },
  leaf: { depth: 1.1, grain: (x, y, r) => (r > 0.85 ? -0.6 : 0) },
  petal: { depth: 0.9 },
  flesh: { depth: 1, shiny: true, grain: (x, y, r) => (r > 0.88 ? 0.7 : 0) },
  scale: { depth: 1.25, shiny: true, grain: (x, y) => ((x + (y % 2) * 2) % 4 === 0 ? -0.7 : 0) },
  crust: { depth: 1, grain: (x, y, r) => (r > 0.8 ? -0.6 : r < 0.12 ? 0.7 : 0) },
  clay: { depth: 1, grain: (x, y, r) => (y % 4 === 1 ? -0.4 : 0) + (r > 0.94 ? -0.6 : 0) },
  wax: { depth: 0.8, shiny: true },
  paper: { depth: 0.7, grain: (x, y, r) => (r > 0.92 ? -0.6 : 0) },
  glow: { depth: 0.75, shiny: true, soft: true },
  // what comes with a thing, always its own colour
  cork: { depth: 0.9, own: '#b98a56', grain: (x, y, r) => (r > 0.7 ? -0.6 : 0) },
  pane: { depth: 0.9, own: '#a9c3cc', shiny: true },
  rock: { depth: 0.95, own: '#7d7882', grain: (x, y, r) => (r > 0.84 ? -0.9 : r < 0.12 ? 0.8 : 0) },
  haft: { depth: 1, own: '#8a5c36', grain: (x, y, r) => (r > 0.8 ? -0.6 : 0) },
  heartwood: { depth: 0.9, own: '#d2a878' },
  brass: { depth: 1.35, own: '#c98a3c', shiny: true },
  iron: { depth: 1.3, own: '#8b8d99', shiny: true },
  cord: { depth: 0.9, own: '#c9b184', grain: (x, y) => ((x + y) % 3 === 0 ? -0.8 : 0) },
  green: { depth: 1.1, own: '#5d9a47' },
  strap: { depth: 0.95, own: '#7a4c30' },
  bowl: { depth: 1, own: '#8f6440', grain: (x, y) => (y % 2 ? -0.4 : 0) },
  linen: { depth: 0.75, own: '#d9cfb6' },
  ivory: { depth: 0.85, own: '#e6dcc0' },
  gore: { depth: 1, own: '#b03a3c', shiny: true },
  fire: { depth: 1, own: '#ffa63c', shiny: true, soft: true },
  dark: { depth: 0.6, own: '#2a2130' },
} satisfies Record<string, IconMat>;
export type MatName = keyof typeof MATS;

export type Rgb = number;
export const rgb = (hex: string): Rgb => parseInt(hex.length === 4 ? hex.replace(/^#(.)(.)(.)$/, '$1$1$2$2$3$3') : hex.slice(1), 16);
/** `a` with a share `t` of `b` mixed in. */
export function mix(a: Rgb, b: Rgb, t: number): Rgb {
  let out = 0;
  for (const s of [16, 8, 0]) out |= Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s;
  return out;
}
export const luma = (c: Rgb) => (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255;

const SHADE = rgb('#1f1530'), EDGE = rgb('#120b12');
export const LIGHT = rgb('#fff3cf');
/** The paints of a colour: 0 the deepest join, 3 the colour itself, 5 the glint. */
export function ramp(c: Rgb, depth: number): Rgb[] {
  const d = Math.min(1.3, depth);
  return [mix(c, SHADE, 0.62 * d), mix(c, SHADE, 0.42 * d), mix(c, SHADE, 0.2 * d), c, mix(c, LIGHT, 0.3 * d), mix(c, LIGHT, 0.62 * d)];
}
/** The line round a thing: its own colour, nearly black. */
export const edgeOf = (c: Rgb): Rgb => mix(c, EDGE, 0.82);
