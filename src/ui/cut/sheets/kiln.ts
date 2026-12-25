/**
 * The Kiln: the shelf of wares at the left on soot, what is banked over it.
 * The plate is the dome of brick; its mouth shows the colour of the fire, the only thing there that glows.
 * The one large thing is the word for the fire under the mouth, with the logs to throw at hand.
 */
import { cut, gouge, path, type Pt } from '../knife';
import { CHALK, INK, KEY, p, type Sheet } from '../sheets';
import { plateVars, station } from './station';

export const kiln: Sheet = (room) =>
  station(room, 149, (_h, r) => {
    const dome = (g: number): Pt[] => [[-4 - g, 326], [0 - g, 190], [18 - g, 104], [52 - g, 40], [96 - g, 2 - g], [102 - g, -58 - g], [168 + g, -60 - g], [172 + g, 2 - g], [216 + g, 40], [250 + g, 104], [268 + g, 190], [272 + g, 326]];
    const under = p(path(cut(dome(9), r, 70, 2)), KEY), ink = p(path(cut(dome(0), r, 70, 1.6)), INK);
    let key = path([[94, 2], [174, 2], [178, 11], [90, 11]]) + path([[98, -44], [172, -45], [172, -38], [98, -37]]);
    const half = (y: number) => (y < 40 ? 44 + (y - 2) * 1 : y < 104 ? 82 + (y - 40) * 0.53 : y < 190 ? 116 + (y - 104) * 0.21 : 134);
    for (let y = 34, i = 0; y < 322; y += 27, i++) {
      const e = half(y);
      key += gouge(134 - e, y + 3, 134 + e, y, 4.4, 0.3 + r() * 0.4);
      for (let x = 134 - e + 14 + (i % 2) * 20; x < 134 + e - 6; x += 40) key += gouge(x, y + 1, x + (r() - 0.5) * 3, y + 27, 4.4, 0.5);
    }
    // the mouth (its fire is the window's own: ui/kiln.ts draws it anew each second, in these same measures)
    const mouth: Pt[] = [[44, 300], [44, 176], [66, 124], [104, 98], [164, 98], [202, 124], [224, 176], [224, 300]];
    return [under, ink, p(key + path(cut(mouth, r, 60, 1.6)), KEY) + p(path([[20, 294], [248, 292], [256, 312], [12, 314]]), KEY) + p(gouge(28, 299, 238, 297, 4, 0.6), CHALK)];
  });
kiln.vars = plateVars(338);
