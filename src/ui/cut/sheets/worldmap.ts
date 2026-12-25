/**
 * The map of the whole land: a block of wood, inked and never quite wiped.
 * 1. The land is cut in one square block; its edge is the block's own, thick and out of true, and the name stands on its top.
 * 2. Colour is the fields (moss) and the burnt side (ember); the sea is black, the unseen is not told apart.
 * 3. Large: MAP. Names lie on the land on black slips, only where there is something to find.
 */
import { cut, gouge, hand, path, type Pt } from '../knife';
import { INK, KEY, layers, p, type Sheet } from '../sheets';

export const worldmap: Sheet = ({ w, h }) => {
  const r = hand(61);
  const block = (g: number): Pt[] => [[-g, 2 - g], [w * 0.42, -4 - g], [w + g, 1 - g], [w + 4 + g, h * 0.5], [w + g - 1, h + g], [w * 0.5, h + 3 + g], [-g + 2, h + g - 1], [-4 - g, h * 0.47]];
  const under = p(path(cut(block(7).map(([x, y]) => [x - 7, y + 7] as Pt), r, 90, 2)), KEY);
  const ink = p(path(cut(block(7), r, 80, 2)), INK);
  // the grain that the ink did not take, down both sides
  let key = '';
  for (let i = 0; i < 9; i++) { const y = 70 + r() * (h - 110), l = 24 + r() * 44, s = i % 2 ? 1 : 0; key += p(gouge(s ? w + 4 : -4, y, s ? w + 5 : -5, y + l, 3 + r() * 2, 0.4), KEY); }
  return layers(under, ink, key);
};
