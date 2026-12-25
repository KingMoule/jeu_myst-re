/**
 * The questbook: errands written on slips and driven on a nail.
 * 1. A handful of slips hang from one black nail; the top one is chalk and is where the words are, the ones under it stick out crooked.
 * 2. Colour is the slips underneath and the band the name stands on; the quest that is followed keeps the ink down its side.
 * 3. Large: QUESTS. Everything else is quiet black on chalk, a thick cut between two errands.
 */
import { cut, gouge, hand, path, round, type Pt } from '../knife';
import { CHALK, INK, INK2, KEY, layers, p, type Sheet } from '../sheets';

/** Where the nail goes in, from the window's right side. */
export const NAIL = 132;
export const quests: Sheet = ({ w, h, n }) => {
  const r = hand(83), nx = w - NAIL, ny = -20;
  // a slip hangs from the nail, turned round it by `a`; its upper corners are cut off, as a tag's are
  const slip = (a: number, g: number, foot: number, c = 40): Pt[] =>
    ([[-g, c - 16], [c * 0.8 - g, -26 - g], [w * 0.45, -30 - g], [w - c * 0.7, -25 - g], [w + g, c - 20], [w + g + 2, h * 0.5], [w + g - 2, h + foot], [w * 0.55, h + foot + 4], [w * 0.2, h + foot - 2], [-g - 3, h + foot + 3], [-g + 2, h * 0.45]] as Pt[]).map(([x, y]) => {
      const u = x - nx, v = y - ny;
      return [nx + u * Math.cos(a) - v * Math.sin(a), ny + u * Math.sin(a) + v * Math.cos(a)] as Pt;
    });
  const lay = (a: number, g: number, foot: number, c: string, corner?: number): string => {
    const s = cut(slip(a, g, foot, corner), r, 90, 2);
    return p(path(s.map(([x, y]) => [x - 5, y + 5] as Pt)), KEY) + p(path(s), c);
  };
  const turn = Math.min(0.05, 24 / h);
  const under = (n > 1 ? lay(turn, 3, -12, CHALK, 30) : '') + (n > 2 ? lay(-turn * 1.1, 4, -20, INK2, 52) : '') + lay(-turn * 0.45, 3, 8, INK) + p(path(cut(slip(0, 6, 4).map(([x, y]) => [x - 4, y + 5] as Pt), r, 90, 2)), KEY);
  const top = p(path(cut(slip(0, 0, 0), r, 90, 1.6)), CHALK);
  // the band the name stands on, torn off along its foot
  const band: Pt[] = [...slip(0, 0.5, 0).slice(0, 5), [w + 1, 62], [w * 0.82, 68], [w * 0.6, 62], [w * 0.34, 69], [w * 0.12, 63], [-1, 67]];
  const ink = top + p(path(cut(band, r, 60, 1.6)), INK);
  // the nail, driven in from above: the paper is torn and pulled about it
  let key = '';
  for (const [a, l] of [[0.35, 62], [0.75, 38], [2.2, 44], [2.75, 70]]) key += p(gouge(nx + Math.cos(a) * 6, ny + 20 + Math.sin(a) * 4, nx + Math.cos(a) * l, ny + 20 + Math.sin(a) * l * 0.6, 7, 0.15), KEY);
  key += p(path([[nx - 9, ny - 12], [nx + 12, ny - 16], [nx + 7, ny + 34], [nx + 1, ny + 58], [nx - 6, ny + 32]]), KEY);
  key += p(path(round(nx + 2, ny - 16, 29, 10, r, 0.07, 0.2).map(([x, y]) => [x, (y - ny + 16) * 0.55 + ny - 16 + (x - nx) * -0.12] as Pt)), KEY);
  key += p(gouge(nx - 19, ny - 13, nx + 8, ny - 25, 6, 0.4), CHALK) + p(gouge(nx - 2, ny + 4, nx - 1, ny + 38, 3.4, 0.3), CHALK);
  return layers(under, ink, key);
};
quests.light = 'chalk';
