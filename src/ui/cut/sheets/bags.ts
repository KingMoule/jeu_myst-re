import { cut, fan, gouge, hand, path, type Pt } from '../knife';
import { CHALK, INK, KEY, layers, p, type Sheet } from '../sheets';

/** A sack, tied at the neck and slumped to the right (so its neck stands clear of the goals and the menu's buttons). */
export const bags: Sheet = ({ w, h }) => {
  const r = hand(11), n0 = 14, n1 = 78;
  const body = (g: number): Pt[] => [
    [n0 - 34 - g, -43 - g * 0.6], [n0 - 6, -33 - g], [n0 + 16, -48 - g], [n0 + 36, -34 - g], [n1 - 14, -52 - g], [n1 - 6, -36 - g], [n1 + 2, -47 - g], [n1 + 30 + g, -38 - g],
    [n1 + 12 + g, -14], [n1 + 10 + g, 0], [w * 0.5, 1 - g], [w * 0.8, 3 - g], [w - 5 + g, 1 - g], [w + 2 + g, 26], [w + 5 + g, h * 0.45], [w + 7 + g, h * 0.8], [w - 6 + g, h + 3 + g], [w * 0.6, h + 9 + g], [w * 0.2, h + 7 + g],
    [-12 - g, h - 6 + g], [-20 - g, h * 0.72], [-13 - g, h * 0.4], [-9 - g, 40], [n0 - 13 - g, 6], [n0 - 14 - g, -14],
  ];
  const under = p(path(cut(body(7).map(([x, y]) => [x - 5, y + 5] as Pt), r, 60, 2.6)), KEY);
  const ink = p(path(cut(body(0), r, 60, 2)), INK);
  let key = '';
  // the mouth's folds, the tie, and what the tie pulls
  key += p(fan([n0 - 22, -36], [n1 + 26, -34], [n0 + 4, -14], [n1 - 2, -14], 9, 7, r), KEY);
  key += p(fan([n1 + 10, 0], [n1 - 26, 5], [w * 0.7, 24], [w * 0.5, 16], 5, 6, r), KEY);
  key += p(path([[n0 - 20, -17], [n1 + 17, -20], [n1 + 19, 3], [n0 - 18, 6]]), KEY);
  for (let x = n0 - 14; x < n1 + 8; x += 11) key += p(gouge(x, 2, x + 11, -15, 4.4, 0.5), CHALK);
  // (the cord's end hangs outside, down the short shoulder)
  key += p(path([[n0 - 14, -14], [n0 - 32, -4], [n0 - 43, 30], [n0 - 37, 33], [n0 - 26, 6], [n0 - 12, 0]]), KEY) + p(path([[n0 - 36, 25], [n0 - 46, 27], [n0 - 52, 48], [n0 - 45, 44], [n0 - 41, 52], [n0 - 34, 38]]), KEY);
  return layers(under, ink, key);
};
bags.light = 'ink';
