/**
 * The Tannery: the list at the left on soot, leather, packs and their needs.
 * The plate is a hide laced in its frame; the piece in hand lies on the hide it is cut from.
 * The one large thing is the title; the needs stand under the frame.
 */
import { cut, gouge, path, type Pt } from '../knife';
import { CHALK, INK, INK2, KEY, p, type Sheet } from '../sheets';
import { plateVars, station } from './station';

export const tannery: Sheet = (room) =>
  station(room, 137, (_h, r) => {
    const pole = (x1: number, y1: number, x2: number, y2: number, g: number): string => { const l = Math.hypot(x2 - x1, y2 - y1), nx = (-(y2 - y1) / l) * g, ny = ((x2 - x1) / l) * g; return path(cut([[x1 + nx, y1 + ny], [x2 + nx, y2 + ny], [x2 - nx, y2 - ny], [x1 - nx, y1 - ny]], r, 80, 1.4)); };
    const poles: [number, number, number, number][] = [[-22, 2, 300, -14], [-14, 322, 296, 330], [12, -52, 4, 346], [258, -60, 268, 348]];
    const under = p(poles.map((q) => pole(...q, 13)).join(''), KEY);
    const hide: Pt[] = [[34, 24], [66, 40], [92, 28], [112, 12], [134, 26], [158, 12], [178, 28], [204, 40], [236, 22], [244, 48], [222, 82], [226, 130], [236, 178], [224, 226], [244, 282], [232, 306], [198, 284], [160, 288], [140, 316], [128, 316], [108, 288], [70, 284], [38, 308], [24, 284], [44, 228], [32, 178], [42, 130], [46, 82], [24, 50]];
    const ink = p(poles.map((q) => pole(...q, 7)).join(''), INK2) + p(path(cut(hide, r, 44, 2)), INK);
    let key = '', lace = '';
    for (const [x, y, u, v] of [[34, 24, 10, 4], [66, 40, 62, -2], [112, 12, 110, -4], [158, 12, 162, -8], [204, 40, 210, -8], [236, 22, 262, -8], [226, 130, 264, 118], [236, 178, 265, 188], [244, 282, 266, 296], [198, 284, 206, 328], [128, 316, 130, 326], [70, 284, 62, 324], [24, 284, 6, 296], [32, 178, 7, 186], [42, 130, 9, 118]] as const) lace += gouge(x, y, u, v, 5, 0.5);
    for (const [x1, y1, x2, y2] of poles) for (let t = 0.12; t < 1; t += 0.2 + r() * 0.1) key += gouge(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, x1 + (x2 - x1) * (t + 0.1), y1 + (y2 - y1) * (t + 0.1), 3.4, 0.4);
    // the grain: short strokes that follow the back
    for (let i = 0; i < 26; i++) { const y = 56 + i * 8.6, s = i % 2 ? 1 : -1, x = 134 + s * (66 + r() * 22); key += gouge(x, y, x + s * (9 + r() * 7), y + 13, 4, 0.3); }
    return [under, ink, p(lace, CHALK) + p(key, KEY)];
  });
tannery.vars = plateVars(350);
