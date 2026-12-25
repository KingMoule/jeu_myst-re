/**
 * The character's sheet: the one who wears it all, standing in the window's left side and taller than it. The piece for the
 * head lies where the face would be, the others where they are worn, or hang from a cord.
 */
import { cut, fan, gouge, hand, path, round, type Pt } from '../knife';
import { CHALK, INK, KEY, p } from '../sheets';

/** How wide the figure's side is, and how high it stands: character.css lays the worn pieces on it. */
export const FIGURE = 300;
export const FIGURE_H = 452;

export function character({ w, h }: { w: number; h: number; n: number }): string {
  const r = hand(61), c = FIGURE / 2, foot = FIGURE_H;
  // (a low window has a smaller figure; character.css sets the pieces by the same measure)
  const k = Math.min(1, h / (FIGURE_H + 24)), small = (s: string) => (k < 1 ? `<g transform="scale(${k.toFixed(3)})">${s}</g>` : s);
  const box: Pt[] = [[-7, 26], [c - 70, 20], [c + 74, 22], [w * 0.7, 3], [w + 7, 8], [w + 5, h * 0.5], [w + 9, h + 6], [w * 0.5, h + 9], [-5, h + 6], [-9, h * 0.55]];
  // the hood, the shoulders, the arms held out, the coat to the shins, two boots
  const body: Pt[] = [
    [c - 8, -52], [c + 16, -46], [c + 37, -22], [c + 43, 14], [c + 40, 52], [c + 32, 74], [c + 60, 84], [c + 84, 104], [c + 104, 150], [c + 122, 194], [c + 104, 214], [c + 92, 206], [c + 66, 158],
    [c + 58, 214], [c + 68, 286], [c + 76, 352], [c + 52, 362], [c + 50, foot - 22], [c + 66, foot - 8], [c + 64, foot], [c + 10, foot], [c + 6, 372], [c - 5, 371],
    [c - 9, foot], [c - 64, foot], [c - 66, foot - 9], [c - 49, foot - 22], [c - 52, 361], [c - 78, 354], [c - 67, 280], [c - 58, 212], [c - 66, 160],
    [c - 92, 208], [c - 106, 213], [c - 121, 192], [c - 102, 146], [c - 82, 102], [c - 58, 83], [c - 33, 73], [c - 41, 50], [c - 43, 12], [c - 34, -26],
  ];
  const under = p(path(cut(box, r, 80, 2.6)), KEY) + small(p(path(cut(body.map(([x, y]) => [c + (x - c) * 1.09 - 4, Math.min(y < 0 ? y - 5 : y + 4, foot + 3)] as Pt), r, 60, 1.6)), KEY));
  const ink = small(p(path(cut(body, r, 55, 1.6)), INK));
  let key = '';
  // the hood's folds; the collar; the coat pulled in at the belt and hanging from it
  key += p(gouge(c + 6, -44, c + 34, 34, 6, 0.4) + gouge(c - 12, -42, c - 35, 30, 6, 0.4) + gouge(c - 2, -46, c + 2, 2, 5, 0.3), KEY);
  key += p(path([[c - 4, -20], [c + 22, -8], [c + 31, 20], [c + 28, 54], [c + 2, 70], [c - 27, 54], [c - 31, 18], [c - 24, -8]]), KEY);
  key += p(path([[c - 34, 74], [c, 92], [c + 33, 74], [c + 30, 84], [c + 1, 103], [c - 31, 84]]), KEY);
  key += p(path(cut([[c - 60, 204], [c, 211], [c + 60, 204], [c + 61, 215], [c + 2, 222], [c - 61, 214]], r, 40, 1)), KEY);
  key += p(fan([c - 56, 226], [c - 34, 228], [c - 72, 346], [c - 40, 352], 4, 6, r) + fan([c + 34, 228], [c + 56, 226], [c + 40, 352], [c + 72, 346], 4, 6, r), KEY);
  key += p(gouge(c - 60, 112, c - 98, 184, 6, 0.4) + gouge(c + 62, 112, c + 100, 186, 6, 0.4) + gouge(c - 42, 96, c - 52, 190, 5, 0.3) + gouge(c + 44, 96, c + 53, 190, 5, 0.3), KEY);
  // the light down one side, and what stands under it
  key += p(gouge(c + 41, 14, c + 36, 58, 3.4, 0.4) + gouge(c + 84, 108, c + 116, 184, 3.6, 0.4) + gouge(c + 68, 268, c + 73, 344, 3.6, 0.5), CHALK);
  key += p(gouge(6, foot + 3, FIGURE - 8, foot + 1, 5, 0.6), INK);
  // cords, a knot where they start: the amulet's from the neck, the ring's and the gloves' from the wrists
  const cord = (pts: Pt[]): string => {
    const side = (d: number) => pts.map(([x, y], i) => {
      const [x0, y0] = pts[Math.max(0, i - 1)], [x1, y1] = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(x1 - x0, y1 - y0);
      return [x - ((y1 - y0) / l) * d, y + ((x1 - x0) / l) * d] as Pt;
    });
    return p(path([...side(1.4), ...side(-1.4).reverse()]) + path(round(pts[0][0], pts[0][1], 4.5, 6, r, 0.1)), CHALK);
  };
  key += cord([[c - 30, 78], [c - 54, 82], [c - 76, 76], [48, 60]]) + cord([[c - 118, 242], [c - 124, 258], [c - 118, 284], [40, 306]]) + cord([[c + 118, 242], [c + 125, 258], [c + 118, 284], [FIGURE - 40, 306]]);
  key = small(key) + p(gouge(FIGURE * k + 6, 36, FIGURE * k + 3, h - 18, 3.4, 0.55), INK);
  return `<g class="cut-under">${under}</g><g class="cut-ink">${ink}</g><g class="cut-key">${key}</g>`;
}
