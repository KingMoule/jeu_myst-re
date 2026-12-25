/**
 * THE CARDS (a resident's, a reading card of the town, a wayside one, the card beside the play): one leaf off the same press.
 *   Chalk with a slightly crooked edge; across its head a black board with the name; one ink, seen as a strip along the foot and one side.
 *   The words are on the chalk; what can be done is a row under them, black where it is pointed at.
 */
import { cut, hand, path, type Pt } from '../knife';
import { CHALK, INK, KEY, layers, p, type Sheet } from '../sheets';

/** `n`: how high the board across its head is (0: none). */
export const leaf: Sheet = ({ w, h, n }) => {
  const r = hand(29);
  const sheet = (g: number): Pt[] => [[-2 - g, 1 - g], [w * 0.5, -2 - g], [w + 2 + g, 2 - g], [w + 3 + g, h * 0.5], [w + 1 + g, h + 1 + g], [w * 0.45, h + 3 + g], [-3 - g, h + g], [-1 - g, h * 0.5]];
  const by = (pts: Pt[], dx: number, dy: number): Pt[] => pts.map(([x, y]) => [x + dx, y + dy]);
  const under = p(path(cut(by(sheet(4), 3, 5), r, 70, 1.8)), KEY);
  const ink = p(path(cut(by(sheet(0), 5, 6), r, 70, 1.4)), INK);
  let key = p(path(cut(sheet(1.5), r, 80, 1.2)), KEY) + p(path(cut(sheet(0), r, 80, 1)), CHALK);
  if (n) key += p(path(cut([[-9, -6], [w * 0.4, -9], [w + 9, -5], [w + 7, n - 3], [w * 0.55, n + 2], [-7, n - 1]], r, 70, 1.6)), KEY);
  return layers(under, ink, key);
};
leaf.light = 'chalk';
