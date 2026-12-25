/**
 * The Runestone Circle: the window is the standing stone, its fellows behind it, the marks down its right side.
 * The pieces in the bags are one block at the left, the chosen one and what can be worked on it at the right.
 * The one large thing is the name of the piece on the stone.
 */
import { cut, gouge, hand, path, type Pt } from '../knife';
import { INK, KEY, layers, p, type Sheet } from '../sheets';

/** The realm's old marks: a stem and what leans on it. Never letters. */
const RUNES: readonly (readonly (readonly [number, number, number, number])[])[] = [
  [[8, 0, 8, 34], [8, 4, 20, 14], [20, 14, 8, 22]], [[4, 0, 4, 34], [18, 0, 18, 34], [4, 10, 18, 24]], [[11, 0, 11, 34], [11, 0, 0, 12], [11, 0, 22, 12]], [[6, 0, 6, 34], [6, 34, 20, 22], [6, 18, 20, 6]],
  [[2, 0, 20, 34], [20, 0, 2, 34], [11, 17, 24, 17]], [[11, 0, 0, 17], [0, 17, 11, 34], [11, 34, 22, 17], [22, 17, 11, 0]], [[4, 0, 4, 34], [4, 0, 20, 10], [4, 14, 20, 24]],
];

export const runestone: Sheet = ({ w, h }) => {
  const r = hand(227);
  const stone: Pt[] = [[-6, 58], [10, 14], [w * 0.2, -22], [w * 0.52, -58], [w * 0.74, -52], [w * 0.9, -20], [w + 6, 26], [w + 10, h * 0.4], [w + 5, h * 0.75], [w + 12, h + 4], [w * 0.5, h + 9], [-14, h + 5], [-8, h * 0.7], [-13, h * 0.36]];
  const small = (x: number, top: number, wide: number, lean: number): string => path(cut([[x - wide, h + 4], [x - wide * 0.9 + lean, top + 26], [x - wide * 0.2 + lean, top], [x + wide * 0.7 + lean, top + 14], [x + wide, h + 4]], r, 60, 2.4));
  const under = p(small(-16, h - 190, 24, -5) + small(w + 18, h - 262, 25, 6), KEY) + p(path(cut(stone, r, 70, 2.6)), KEY);
  // light on the shoulder, and the marks: lit from inside
  let ink = p(path([[w * 0.2 + 4, -14], [w * 0.52, -50], [w * 0.73, -45], [w * 0.88, -16], [w * 0.72, -30], [w * 0.53, -34], [w * 0.3, -12]]), INK), marks = '';
  RUNES.forEach((m, i) => { const y = 92 + i * 56; if (y > h - 60) return; for (const [a, b, c, d] of m) marks += gouge(w - 44 + a, y + b, w - 44 + c, y + d, 7, 0.45); });
  ink += p(marks, INK) + p(gouge(-16, h - 160, -20, h - 60, 5, 0.4) + gouge(w + 20, h - 226, w + 22, h - 90, 5, 0.4), INK);
  return layers(under, ink, '');
};
