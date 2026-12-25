import { cut, hand, path } from '../knife';
import { CHALK, KEY, layers, p, type Sheet } from '../sheets';

/** A slip pulled off the block: chalk, on its own black. */
export const tip: Sheet = ({ w, h }) => {
  const r = hand(5);
  return layers(p(path(cut([[-7, 3], [w * 0.4, -1], [w - 3, 4], [w - 2, h + 7], [w * 0.5, h + 5], [-8, h + 8]], r, 60, 2)), KEY), p(path(cut([[-1, -3], [w * 0.6, 0], [w + 3, -4], [w + 2, h * 0.6], [w + 4, h + 1], [w * 0.4, h - 1], [-2, h + 2]], r, 60, 1.6)), CHALK), '');
};
tip.light = 'chalk';
tip.still = true;
