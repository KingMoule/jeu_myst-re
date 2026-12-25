/**
 * The Trophy Lodge: the list at the left on soot, then the re-carving of what is worn.
 * The plate is the skull and horns over their board; the talisman in hand hangs from its cord.
 * The one large thing is the title; the needs stand under the board.
 */
import { cut, fan, gouge, path, type Pt } from '../knife';
import { CHALK, INK, KEY, p, type Sheet } from '../sheets';
import { plateVars, station } from './station';

export const lodge: Sheet = (room) =>
  station(room, 131, (_h, r) => {
    const horn = (s: number, g: number): Pt[] => ([[20, 18], [44, 6], [72, 2], [98, -12], [112, -36], [108, -68], [128, -40], [130, -8], [112, 20], [80, 34], [44, 38], [20, 42]] as Pt[]).map(([x, y], i) => [134 + s * (x + (i > 5 ? g : -g * 0.2)), y + (i > 7 ? g : i < 5 ? -g : 0)] as Pt);
    const skull: Pt[] = [[104, 0], [120, -12], [148, -12], [164, 0], [172, 26], [164, 46], [154, 62], [150, 92], [134, 100], [118, 92], [114, 62], [104, 46], [96, 26]];
    const under = p(path(horn(1, 8)), KEY) + p(path(horn(-1, 8)), KEY) + p(path(skull.map(([x, y]) => [134 + (x - 134) * 1.22, 40 + (y - 40) * 1.16] as Pt)), KEY);
    const board: Pt[] = [[18, 34], [70, 24], [134, 34], [198, 24], [250, 34], [246, 200], [222, 268], [134, 320], [46, 268], [22, 200]];
    const ink = p(path(cut(board, r, 70, 2.2)), INK) + p(path(horn(1, 0)), CHALK) + p(path(horn(-1, 0)), CHALK) + p(path(skull), CHALK);
    let key = path([[108, 24], [126, 32], [122, 46], [108, 42]]) + path([[160, 24], [142, 32], [146, 46], [160, 42]]) + path([[130, 62], [138, 62], [141, 76], [127, 76]]);
    for (const s of [1, -1]) for (let i = 0; i < 6; i++) { const x = 134 + s * (52 + i * 12), y = 34 - i * i * 1.5; key += gouge(x, y, x + s * 7, y - 24 - i * 1.5, 4.4, 0.4); }
    key += fan([40, 222], [70, 262], [54, 196], [96, 252], 5, 5, r) + fan([228, 222], [198, 262], [214, 196], [172, 252], 5, 5, r);
    // the cord it hangs by
    key += gouge(120, 92, 96, 126, 5, 0.4) + gouge(148, 92, 172, 126, 5, 0.4);
    return [under, ink, p(key, KEY)];
  });
lodge.vars = plateVars();
