/**
 * The Mason's Yard: the list at the left on soot, then the town's works that ask for stone.
 * The plate is a wall going up; the block in hand is the great one being dressed.
 * The one large thing is the title; the needs stand under the last course.
 */
import { cut, fan, gouge, path } from '../knife';
import { INK, INK2, KEY, p, type Sheet } from '../sheets';
import { plateVars, station } from './station';

export const yard: Sheet = (room) =>
  station(room, 139, (_h, r) => {
    const rows: [number, number[]][] = [[-62, [178, 226, 270]], [-24, [92, 150, 210, 272]], [14, [0, 60, 122, 196, 270]], [250, [0, 88, 160, 270]], [288, [0, 42, 130, 208, 270]]];
    let under = '', ink = '', key = '';
    for (const [y, xs] of rows) xs.slice(1).forEach((b, i) => {
      const a = xs[i];
      under += path([[a - 5, y - 6], [b + 6, y - 5], [b + 6, y + 42], [a - 5, y + 42]]);
      ink += p(path(cut([[a + 2, y + 1 + r() * 2], [b - 2, y + r() * 3], [b - 3, y + 34], [a + 3, y + 35]], r, 60, 1.6)), (i + y) % 3 ? INK : INK2);
      for (let k = 0; k < 2 + ((b - a) >> 5); k++) { const x = a + 9 + r() * (b - a - 26), v = y + 7 + r() * 10; key += gouge(x, v, x + 9, v + 13, 5, 0.35); }
    });
    // the block being dressed: one great face, its margin cut clean
    ink += p(path(cut([[14, 56], [254, 54], [257, 244], [11, 246]], r, 80, 2)), INK);
    key += fan([24, 64], [120, 62], [18, 92], [110, 74], 7, 5, r) + fan([246, 236], [150, 240], [252, 204], [160, 226], 7, 5, r) + fan([20, 238], [70, 240], [18, 214], [60, 230], 4, 5, r) + fan([248, 62], [200, 60], [250, 88], [206, 72], 4, 5, r);
    return [p(under, KEY), ink, p(key, KEY)];
  });
yard.vars = plateVars();
