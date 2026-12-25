/**
 * A little box with its lid up and its handle out at the right.
 * The river is cut inside the lid; the three rolls lie in the box, each a row of pins.
 * The one large thing is the numbers to match, over the rolls.
 */
import { cut, fan, gouge, hand, path, type Pt } from '../knife';
import { INK, KEY, layers, p, type Sheet } from '../sheets';

export const ferry: Sheet = ({ w, h }) => {
  const r = hand(241);
  const lid = (g: number): Pt[] => [[-3 - g, 118], [12 - g, -20 - g], [w - 12 + g, -22 - g], [w + 3 + g, 118]];
  const box = (g: number): Pt[] => [[-12 - g, 112 - g], [w + 12 + g, 112 - g], [w + 9 + g, h * 0.6], [w + 13 + g, h + 6 + g], [w * 0.5, h + 8 + g], [-13 - g, h + 6 + g], [-9 - g, h * 0.6]];
  const crank = path([[w + 8, h * 0.52 - 7], [w + 38, h * 0.52 - 8], [w + 38, h * 0.52 + 8], [w + 8, h * 0.52 + 8]]) + path([[w + 29, h * 0.52 - 6], [w + 45, h * 0.52 - 2], [w + 40, h * 0.52 + 66], [w + 26, h * 0.52 + 62]]) + path([[w + 23, h * 0.52 + 54], [w + 62, h * 0.52 + 58], [w + 60, h * 0.52 + 80], [w + 21, h * 0.52 + 76]]);
  const feet = path([[2, h], [46, h], [40, h + 20], [8, h + 20]]) + path([[w - 46, h], [w - 2, h], [w - 8, h + 20], [w - 40, h + 20]]);
  const under = p(crank + feet, KEY) + p(path(cut(lid(6), r, 80, 1.8)), KEY) + p(path(cut(box(4), r, 90, 1.8)), KEY);
  // the wood's edge, all round the lid and the lip of the box
  const edge = path(lid(0)) + path([[8, 112], [21, -9], [w - 21, -11], [w - 8, 112]]);
  const lip = path(cut([[-9, 116], [w + 9, 115], [w + 8, 128], [-8, 129]], r, 80, 1.2));
  const key = fan([4, 116], [w - 20, 116], [22, 127], [w + 2, 127], Math.round(w / 34), 4, r);
  return layers(under, p(edge, INK, 'evenodd') + p(lip, INK) + p(gouge(w + 27, h * 0.52 + 66, w + 55, h * 0.52 + 69, 9, 0.5), INK), p(key, KEY));
};
