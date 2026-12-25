/**
 * The croft: the window hangs under its own roof, the chimney smoking once somebody lives there.
 * Its parts are words under the eave; each part is rows on soot.
 * The one large thing is the title under the ridge.
 */
import { cut, gouge, hand, path, type Pt } from '../knife';
import { CHALK, INK, INK2, KEY, layers, p, type Sheet } from '../sheets';

export const homestead: Sheet = ({ w, h, n }) => {
  const r = hand(223), top = w * 0.62, eave = 40, ridge = -60;
  const roof = (g: number): Pt[] => [[-26 - g, eave + 8 + g], [-22 - g, eave - 8], [top - 40, ridge - g], [top + 44, ridge + 1 - g], [w + 22 + g, eave - 10], [w + 28 + g, eave + 7 + g]];
  const walls = p(path(cut([[-4, 30], [w + 4, 30], [w + 6, h * 0.5], [w + 3, h + 5], [w * 0.4, h + 8], [-5, h + 4], [-7, h * 0.5]], r, 90, 2)), KEY);
  const cx = w * 0.84, chim = path([[cx - 20, 10], [cx - 21, -64], [cx - 27, -65], [cx - 26, -78], [cx + 25, -79], [cx + 26, -66], [cx + 20, -65], [cx + 21, 20]]);
  const under = p(chim, KEY) + walls + p(path(roof(7)), KEY);
  let shingle = '', key = '';
  const span = (y: number): [number, number] => { const t = (y - ridge) / (eave - ridge); return [top - 40 + (-22 - top + 40) * t, top + 44 + (w + 22 - top - 44) * t]; };
  for (let y = ridge + 21, i = 0; y < eave - 4; y += 21, i++) { const [a, b] = span(y); key += gouge(a, y + 1, b, y - 1, 4.6, 0.5); for (let x = a + 12 + (i % 2) * 14; x < b - 4; x += 29) key += gouge(x, y, x + (r() - 0.5) * 5, y + 20, 5, 0.3); }
  for (let i = 0; i < 5; i++) { const [a, b] = span(ridge + 24 + i * 15), x = a + (b - a) * (0.1 + r() * 0.8); shingle += path([[x, ridge + 23 + i * 15], [x + 24, ridge + 22 + i * 15], [x + 23, ridge + 39 + i * 15], [x + 1, ridge + 40 + i * 15]]); }
  const smoke = n ? p(gouge(cx - 4, -84, cx + 16, -116, 14, 0.5), KEY) + p(gouge(cx - 2, -88, cx + 13, -112, 6, 0.5), CHALK) : '';
  return layers(under + smoke, p(path(cut(roof(0), r, 90, 1.8)), INK) + p(shingle, INK2) + p(path([[cx - 13, -44], [cx + 12, -45], [cx + 12, -30], [cx - 13, -29]]), INK2), p(key, KEY));
};
