/**
 * THE MARCHBOOK: a broadsheet, folded once down its length, held open over the realm.
 *   Its narrow leaf is turned in and lies in shadow (soot): the lists. Its wide leaf is chalk: the page one reads, and nothing else.
 *   Over both the masthead, a black board with the name; under them the next leaf, of which only the edge and a turned corner show: the ink.
 */
import { cut, fan, hand, path, type Pt } from '../knife';
import { CHALK, INK, KEY, layers, p, type Sheet } from '../sheets';

const by = (pts: Pt[], dx: number, dy: number): Pt[] => pts.map(([x, y]) => [x + dx, y + dy]);

/** How wide the turned leaf is, and how high the masthead (wiki.css has the same two). */
export const LEAF = 186;
export const HEAD = 64;
/** The corner that is turned over: how far along each side. */
const EAR = 32;

export const book: Sheet = ({ w, h }) => {
  const r = hand(61), f = LEAF;
  // (seen from a little above: the turned leaf runs up to the fold, the wide one down from it)
  const wide: Pt[] = [[f, 4], [w * 0.62, 0], [w + 2, 6], [w + 4, h * 0.52], [w + 1, h - EAR], [w - EAR, h + 1], [w * 0.55, h + 6], [f, h + 3]];
  const leaf: Pt[] = [[-6, 14], [f + 1, 4], [f + 1, h + 3], [f * 0.6, h + 9], [-9, h + 7], [-5, h * 0.48]];
  const next: Pt[] = [[f + 30, 10], [w + 11, 14], [w + 13, h * 0.5], [w + 10, h + 11], [w * 0.6, h + 14], [f + 14, h + 10]];

  const under = p(path(cut(by(next, -2, 6), r, 90, 2)) + path(cut(by(wide, 5, 5), r, 90, 2)) + path(cut(by(leaf, -5, 5), r, 80, 2)), KEY);
  const ink = p(path(cut(next, r, 90, 1.8)), INK);

  let key = p(path(by(wide, 3, 3)), KEY) + p(path(cut(wide, r, 110, 1.4)), CHALK) + p(path(cut(leaf, r, 80, 1.8)), KEY);
  // the turned corner: its black, then the back of the leaf
  key += p(path([[w + 4, h - EAR - 3], [w - EAR - 4, h + 4], [w - EAR + 1, h - EAR - 1]]), KEY) + p(path([[w - 1, h - EAR + 1], [w - EAR + 1, h - 2], [w - EAR + 5, h - EAR + 4]]), INK);
  // the masthead, over both leaves; at its right end the brindle of the printers' own block
  key += p(path(cut([[-13, -9], [w * 0.3, -14], [w * 0.7, -10], [w + 13, -15], [w + 10, HEAD - 9], [w * 0.55, HEAD - 3], [f, HEAD], [-10, HEAD - 2]], r, 90, 1.8)), KEY);
  key += p(fan([w * 0.62, -7], [w - 60, -9], [w * 0.62 - 9, 0], [w - 70, -2], 14, 3.4, r), INK);
  return layers(under, ink, key);
};
book.light = 'chalk';
