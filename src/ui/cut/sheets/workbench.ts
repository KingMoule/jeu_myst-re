/**
 * The Workbench: the list at the left on soot, arms, traps and boards by group.
 * The plate is boards stood on end with the vice before them; the piece in hand is held between its cheeks.
 * The one large thing is the title; the needs lie on the bench under the vice.
 */
import { cut, fan, gouge, path, ring, round } from '../knife';
import { CHALK, INK, INK2, KEY, p, type Sheet } from '../sheets';
import { plateVars, station } from './station';

export const workbench: Sheet = (room) =>
  station(room, 113, (h, r) => {
    const tops = [-24, -58, -34, -66, -18], B = [2, 54, 110, 162, 216, 268], foot = 318;
    let under = '', ink = '', grain = '';
    tops.forEach((t, i) => {
      const [a, b] = [B[i], B[i + 1]], tilt = (r() - 0.5) * 9;
      under += p(path([[a - 6, foot], [a - 6, t - 6 + tilt], [b + 5, t - 6 - tilt], [b + 5, foot]]), KEY);
      ink += p(path(cut([[a + 1, foot], [a + 1, t + tilt], [b - 4, t - tilt], [b - 4, foot + 2]], r, 90, 1.6)), i % 2 ? INK2 : INK);
      for (let k = 0; k < 4; k++) { const x = a + 9 + k * 11 + r() * 4, y = t + 16 + r() * 60; grain += gouge(x, y, x + (r() - 0.5) * 7, y + 70 + r() * 130, 3.6, 0.3 + r() * 0.4); }
      grain += path(round((a + b) / 2, t + 13, 3.4, 6, r));
    });
    grain += ring(82, 60, 15, 4, r) + path(round(82, 60, 5, 7, r)) + ring(243, 92, 12, 3.6, r) + path(round(243, 92, 4, 6, r));
    // the vice: two cheeks, the screw out through the right one, its bar across the end
    const vice = path(cut([[-14, 232], [34, 232], [38, 122], [62, 118], [66, 248], [204, 248], [206, 118], [230, 122], [234, 232], [282, 230], [282, 262], [232, 268], [226, 300], [268, 322], [268, h], [0, h], [0, 322], [44, 300], [36, 268], [-14, 262]], r, 70, 1.8));
    under += p(path([[230, 176], [286, 174], [286, 194], [230, 196]]) + path([[278, 128], [292, 126], [294, 244], [280, 246]]) + path(round(286, 126, 10, 8, r)) + path(round(287, 247, 10, 8, r)), KEY);
    const bright = gouge(44, 128, 44, 224, 5, 0.3) + gouge(224, 128, 224, 224, 5, 0.3) + gouge(72, 256, 196, 254, 4, 0.6) + fan([246, 178], [272, 178], [250, 193], [276, 193], 4, 3, r);
    return [under, ink, p(grain, KEY) + p(vice, KEY) + p(bright, CHALK)];
  });
workbench.vars = plateVars();
