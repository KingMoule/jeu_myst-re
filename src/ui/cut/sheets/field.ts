/**
 * The Tilled Field: the furrows run back under the title, what grows stands over the skyline.
 * Under them the seeds to choose, then the plots, each with its growth as one thick mark.
 * The one large thing on a row is the time left; the granary's orders follow.
 */
import { cut, gouge, hand, path, round } from '../knife';
import { INK, INK2, KEY, layers, p, type Sheet } from '../sheets';
import { brindle } from './station';

export const field: Sheet = ({ w, h }) => {
  const r = hand(211), sky = 4, foot = 90, vx = w * 0.66;
  const under = p(path(cut([[-9, 6], [w * 0.4, -4], [w + 8, 2], [w + 6, h * 0.5], [w + 9, h + 5], [w * 0.5, h + 9], [-6, h + 5], [-10, h * 0.5]], r, 90, 2.2)), KEY);
  const ink = p(path(cut([[-3, sky + 8], [w * 0.3, sky], [w * 0.7, sky - 3], [w + 3, sky + 6], [w + 2, foot - 4], [w * 0.5, foot + 3], [-2, foot - 2]], r, 80, 2)), INK);
  let key = '', stalk = '', leaf = '';
  // (furrows only where the title is not)
  for (let i = -4; i <= 12; i++) { const t = Math.min(1, (w - 2 - vx - i * 5) / Math.max(1, i * 53)); if (i > 6 && i % 2) continue; key += gouge(vx + i * 5, sky + 2, vx + i * 5 + i * 53 * t, sky + 2 + (foot + 2 - sky) * t, (9 + Math.abs(i) * 0.7) * t, 0.86); }
  // three kinds side by side: ears, broad leaves, roots' tops
  for (let i = 0, x = w * 0.4; x < w + 2; i++, x += 23 + r() * 5) {
    const y = sky + 4 + r() * 4, t = 40 + r() * 17, k = i % 9 < 4 ? 0 : i % 9 < 7 ? 1 : 2;
    if (k === 0) { stalk += gouge(x, y + 6, x + 3, y - t, 7, 0.4); for (let e = 0; e < 4; e++) leaf += gouge(x + 2, y - t + 16 + e * 7, x - 8, y - t + 3 + e * 7, 7, 0.5) + gouge(x + 2, y - t + 16 + e * 7, x + 13, y - t + 5 + e * 7, 7, 0.5); leaf += gouge(x + 2, y - t + 12, x + 4, y - t - 12, 8, 0.5); }
    else if (k === 1) { stalk += gouge(x, y + 6, x, y - t * 0.6, 8, 0.4); for (const [dx, dy] of [[-15, -30], [-6, -48], [8, -46], [16, -26]]) leaf += gouge(x, y, x + dx, y + dy, 13, 0.6); }
    else { stalk += gouge(x, y + 6, x, y - 14, 9, 0.4); leaf += path(round(x, y - 24, 14, 9, r, 0.16)); }
  }
  return layers(under + p(stalk + leaf, KEY) + `<g stroke="var(--soot)" stroke-width="11" stroke-linejoin="bevel">${p(leaf + stalk, KEY)}</g>`, p(leaf, INK2) + ink, p(key, KEY) + p(brindle(-7, h * 0.7), INK));
};
