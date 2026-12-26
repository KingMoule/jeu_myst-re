/**
 * Coats (docs/design/look2.md): what turns a flat matrix sprite into a lit thing of fur, bark or stone. A sprite's rows
 * say which pixel is of which paint (its palette); its coat says what each paint is MADE of, and the coat works out the
 * fall of the light, the lit and the dark edge and the grain, with the icon kit's own materials, so that a hide on a
 * beast and a hide in a bag are one stuff. `accents` are what the land did to it (frost, moss, soot, coals); `rim` is
 * an edge that tells it from the ground it stands on.
 * Worked out once, when the sprite is first painted; nothing in the frame. Both views, since both start from the sprite.
 */
import { ACCENT, type Easel, roll, solidAt } from './icons/accents';
import type { AccentName } from './icons/marks';
import { LIGHT, MATS, mix, type IconMat, type MatName, ramp, type Rgb } from './icons/materials';

export interface Coat {
  /** What each palette letter is made of. A letter left out keeps its flat colour (eyes, glass, flame). */
  mats: Readonly<Record<string, MatName>>;
  accents?: readonly AccentName[];
  /** Added to the light of every pixel with an open side: under 0 a dark edge (on snow), over 0 a pale one (on mud). */
  rim?: number;
  /** How far the edge the moon finds (its open tops and sides, never its foot) goes towards the light's own cream, 0 to
   * 1: `rim` stops at the palest its paint has, and a dark paint has none pale enough for a dark ground. */
  pale?: number;
  /** How far its light and shade stand apart, times the usual: more for what is of one colour with its ground. */
  depth?: number;
  /** Varies the grain of two alike. */
  seed?: number;
}

/** How far light and shade stand apart on a standing thing: less than on an icon, for the 3D view lights it again. */
const DEPTH = 0.8;
/** Paints `rgb` (one colour a pixel, -1 for nothing; `letters`: which paint each is) in its coat, in place. */
export function putOn(coat: Coat, rgb: Int32Array, letters: readonly string[], w: number, h: number): void {
  const part = Int8Array.from(rgb, (c) => (c < 0 ? -1 : 0)), e: Easel = { out: rgb, part, w, h }, sd = coat.seed ?? 0;
  const ramps = new Map<string, Rgb[]>();
  let top = h, foot = 0, body: Rgb[] | undefined;
  for (let i = 0; i < part.length; i++) if (part[i] >= 0) { top = Math.min(top, (i / w) | 0); foot = Math.max(foot, (i / w) | 0); }
  for (let y = top; y <= foot; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, name = coat.mats[letters[i]];
    if (part[i] < 0 || !name) continue;
    const m: IconMat = MATS[name], key = `${letters[i]}${rgb[i]}`;
    let paints = ramps.get(key);
    if (!paints) ramps.set(key, (paints = ramp(rgb[i], m.depth * DEPTH * (coat.depth ?? 1))));
    body ??= paints;
    let v = 3.3 + (m.grain?.(x, y, roll(x, y, sd)) ?? 0) - ((y - top) / Math.max(1, foot - top)) * 1.5;
    const up = solidAt(e, x, y - 1), left = solidAt(e, x - 1, y), down = solidAt(e, x, y + 1), right = solidAt(e, x + 1, y);
    v += (up ? 0 : 1) + (left ? 0 : 0.4) - (down ? 0 : 0.8) - (right ? 0 : 0.5) + (up && left && down && right ? 0 : (coat.rim ?? 0));
    rgb[i] = paints[Math.max(0, Math.min(m.shiny ? 5 : 4, Math.round(v)))];
    if (coat.pale && !(up && left && right)) rgb[i] = mix(rgb[i], LIGHT, coat.pale);
  }
  if (body) for (const a of coat.accents ?? []) ACCENT[a](e, sd, body);
}
