/**
 * What the world has done to a thing: coals, frost, moss, soot... painted over any picture, an item's (kit.ts) or a
 * creature's, a tree's or a stone's (../coat.ts). See docs/design/look2.md.
 */
import type { AccentName } from './marks';
import { mix, type Rgb } from './materials';

/** A fixed roll of 0 to 1 for a pixel: the same picture every time, in every place. */
export function roll(x: number, y: number, seed: number): number {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(seed + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** A picture being painted: its colours (-1 for nothing) and the part each pixel is of (-1 for none). */
export interface Easel {
  out: Int32Array;
  part: ArrayLike<number>;
  w: number;
  h: number;
}
/** Paints on it. `body`: the six paints of the thing itself (materials.ts `ramp`). */
type Paint = (e: Easel, seed: number, body: Rgb[]) => void;

/** Is there something at (x, y)? */
export const solidAt = ({ part, w, h }: Easel, x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && part[y * w + x] >= 0;
/** Every pixel of the thing, with whether it is open to the sky and whether it is on a lower edge. */
function each(e: Easel, f: (i: number, x: number, y: number, top: boolean, foot: boolean) => void) {
  for (let y = 0; y < e.h; y++) for (let x = 0; x < e.w; x++) if (solidAt(e, x, y)) f(y * e.w + x, x, y, !solidAt(e, x, y - 1), !solidAt(e, x, y + 1));
}

const HOT = [0xffe9a0, 0xffa23c, 0xd8481e], ICE = [0xf4fdff, 0xbfe6f7, 0x86bfe0], MOSS = [0x9cc95a, 0x6a9a3c, 0x47702e], GOLD = [0xffe4a0, 0xdc9a3c, 0x9a6126], RED = [0xd8433c, 0x9c2028];
/** Something lying on every upper edge, up to three pixels deep. */
const lying = (tones: readonly number[], often: number): Paint => (e, sd) => each(e, (i, x, y, top) => {
  if (!top || roll(x, 3, sd) > often) return;
  e.out[i] = tones[0];
  if (solidAt(e, x, y + 1) && roll(x, 5, sd) < 0.7) e.out[i + e.w] = tones[1];
  if (solidAt(e, x, y + 2) && roll(x, 7, sd) < 0.25) e.out[i + 2 * e.w] = tones[2];
});

export const ACCENT: Record<AccentName, Paint> = {
  /** Coals along its foot, a spark or two higher up. */
  ember: (e, sd) => each(e, (i, x, y, _top, foot) => {
    const r = roll(x, y, sd + 11);
    if (foot ? r < 0.75 : r < 0.07) e.out[i] = HOT[foot && r > 0.3 ? 1 : 0];
    if (foot && solidAt(e, x, y - 1) && r < 0.5) e.out[i - e.w] = HOT[2];
  }),
  frost: lying(ICE, 0.85),
  moss: lying(MOSS, 0.7),
  /** Bound in gold along its edge, darker away from the light. */
  gilt: (e) => each(e, (i, x, y, top, foot) => {
    const fall = x / e.w + y / e.h;
    if (top || foot || !solidAt(e, x - 1, y) || !solidAt(e, x + 1, y)) e.out[i] = GOLD[fall < 0.8 ? 0 : fall < 1.15 ? 1 : 2];
  }),
  /** Lit from within (the picture's own line of light round it is its painter's). */
  glow: (e, _sd, body) => each(e, (i, x, y) => {
    if (e.part[i] === 0 && Math.hypot(x + 0.5 - e.w / 2, y + 0.5 - e.h / 2) < 2.4) e.out[i] = mix(body[5], 0xffffff, 0.5);
  }),
  spark: () => {},
  /** One crooked crack from the top to the middle. */
  crack: (e, sd, body) => {
    let x = Math.floor(e.w * (0.38 + roll(1, 1, sd) * 0.24));
    for (let y = 0, left = 7; y < e.h && left; y++) {
      if (!solidAt(e, x, y)) continue;
      e.out[y * e.w + x] = body[0];
      x += roll(x, y, sd) < 0.5 ? -1 : 1;
      left--;
    }
  },
  blood: (e, sd) => each(e, (i, x, y, top) => {
    if (!top || roll(x, 9, sd) > 0.6) return;
    for (let k = 0, long = 1 + Math.floor(roll(x, 13, sd) * 4); k < long && solidAt(e, x, y + k); k++) e.out[i + k * e.w] = RED[k ? 1 : 0];
  }),
  soot: (e, sd) => each(e, (i, x, y) => {
    const low = (2 * y) / e.h - 0.9;
    if (low > 0 && roll(x, y, sd) < low * 0.8) e.out[i] = mix(e.out[i], 0x17121a, 0.7);
  }),
};
