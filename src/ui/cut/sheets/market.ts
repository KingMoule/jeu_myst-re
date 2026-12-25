import { cut, gouge, hand, path, type Pt } from '../knife';
import { CHALK, INK, KEY, layers, p, type Sheet } from '../sheets';

/** A stall: the awning over the counter, the name on a board hung from its beam, the good in hand on a slate (`n`: where its top is, 0 = without it). */
const slateAt = (w: number): number => (w < 700 ? 252 : 322);
export const market: Sheet = ({ w, h, n }) => {
  const r = hand(53), L = -24, R = w + 24, N = 13, SLATE = slateAt(w), step = (R - L) / N, B = w < 700 ? 0.86 : 1;
  const box = (g: number): Pt[] => [[-3 - g, 20], [w + 3 + g, 20], [w + 5 + g, h * 0.5], [w + 2 + g, h + 3 + g], [w * 0.5, h + 5 + g], [-4 - g, h + 2 + g]];
  const legs = [[10, 1], [w - 44, -1]].map(([x, d]) => p(path([[x, h], [x + 34, h - 2], [x + 26 - d * 5, h + 21], [x + 6 - d * 5, h + 19]]), KEY)).join('');
  const under = legs + p(path(cut(box(7).map(([x, y]) => [x - 4, y + 4] as Pt), r, 80, 2.4)), KEY);
  const ground = p(path(cut(box(0), r, 90, 1.6)), CHALK);
  // each tongue of the cloth: narrow at the beam, wide at its end, cut to a point a little off its middle
  let shade = '', cloth = '', pale = '';
  for (let i = 0; i < N; i++) {
    const a = L + i * step, b = a + step, ta = 14 + (a / w) * (w - 28), tb = 14 + (b / w) * (w - 28), y = 55 + r() * 5, m = (a + b) / 2 + (r() - 0.5) * 12;
    const tongue = (d: number): Pt[] => [[ta, -14], [tb + 0.6, -14], [b + 0.6, y + d], [m, y + 16 + d], [a, y + d]];
    shade += path(tongue(9));
    if (i % 2) pale += path(tongue(0)); else cloth += path(tongue(0));
  }
  let key = p(path(cut([[2, -22], [w * 0.5, -25], [w - 4, -21], [w + 2, -10], [w * 0.4, -12], [-3, -9]], r, 90, 2)), KEY);
  for (let i = 1; i < N; i++) { const a = L + i * step; key += p(gouge(14 + (a / w) * (w - 28), -12, a, 57, 3.4, 0.7), KEY); }
  key += p(path(cut([[12, -30], [220 * B, -26], [462 * B, -31], [467 * B, 16], [461 * B, 44], [240 * B, 47], [16, 43], [9, 9]], r, 70, 2)), KEY);
  if (n) key += p(path(cut([[SLATE, n], [SLATE + 210, n + 3], [w + 12, n - 1], [w + 11, h * 0.6], [w + 13, h - 8], [SLATE + 120, h - 11], [SLATE - 1, h - 9], [SLATE + 1, h * 0.55]], r, 80, 1.8)), KEY);
  return layers(under, ground + p(shade, KEY) + p(pale, CHALK) + `<g class="cut-slip">${p(cloth, INK)}</g>`, key);
};
market.light = 'chalk';
market.vars = (w) => ({ '--list': `${slateAt(w) - 12}px`, '--title': `${w < 700 ? 60 : 71}px` });
