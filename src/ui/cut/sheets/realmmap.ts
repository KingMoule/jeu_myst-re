/**
 * The map of the march, opened out: one sheet folded in eight.
 * 1. The land fills the window to its cut edge; the paper's folds show at the edge, where each panel sits a little off the next.
 * 2. Colour is the head and the way to where you go. The unseen is bare paper.
 * 3. Large: THE MARCH. The names on the land are quiet, and the card of a place lies on the map as its own slip.
 */
import { cut, hand, path, type Pt } from '../knife';
import { INK, KEY, layers, p, type Sheet } from '../sheets';

export const realmmap: Sheet = ({ w, h }) => {
  const r = hand(127), F = 4, up: Pt[] = [], down: Pt[] = [];
  // each panel of the fold rides a little higher or lower than the last
  for (let i = 0; i < F; i++) { const o = i % 2 ? 5 : -5, a = (i / F) * w, b = ((i + 1) / F) * w; up.push([a + 1, -4 + o], [b - 1, -4 - o * 0.6]); down.push([a + 1, h + 5 + o], [b - 1, h + 5 - o * 0.6]); }
  const shape = (g: number): Pt[] => [...up.map(([x, y], i) => [x + (i ? (i === up.length - 1 ? g : 0) : -g), y - g] as Pt), [w + 5 + g, h * 0.5], ...down.reverse().map(([x, y], i) => [x + (i ? (i === down.length - 1 ? -g : 0) : g), y + g] as Pt), [-5 - g, h * 0.52]];
  const s = shape(4); down.reverse();
  const under = p(path(cut(s.map(([x, y]) => [x - 5, y + 5] as Pt), r, 90, 1.6)), KEY);
  const ink = p(path(cut(shape(0), r, 90, 1.4)), INK);
  // a fold nicks the sheet's edge and stops there: the head stays one piece
  let key = '';
  for (let i = 1; i < F; i++) key += p(path([[(i / F) * w - 2.6, -12], [(i / F) * w + 2.2, -12], [(i / F) * w + 0.4, -1]]), KEY);
  return layers(under, ink, key);
};
