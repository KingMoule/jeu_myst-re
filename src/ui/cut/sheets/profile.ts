/** An adventurer's sheet: a plain crooked one, with who it is about looking over its edge (`n`: how the head is dressed). */
import { cut, gouge, hand, path, type Pt } from '../knife';
import { INK, KEY, p } from '../sheets';
import { KINDS, bust, shade } from './folk';

export function profile({ w, h, n }: { w: number; h: number; n: number }): string {
  const r = hand(97 + n), x = w - 92, kind = n % KINDS;
  const box: Pt[] = [[-6, 6], [w * 0.5, -3], [w + 5, 4], [w + 3, h * 0.5], [w + 7, h + 5], [w * 0.5, h + 7], [-7, h + 4], [-4, h * 0.45]];
  const under = p(bust(x - 4, 8, 3.1, kind, hand(7), 72), KEY) + p(path(cut(box, r, 80, 2.4)), KEY);
  // (the light on the brow, the cheek and the shoulder; the line it stands behind)
  let key = p((shade(x, 4, 2.9, kind) || gouge(x - 20, -2, x - 15, 20, 7, 0.4) + gouge(x + 9, 22, x + 13, 36, 5, 0.4)) + gouge(x - 34, 52, x - 12, 36, 6, 0.4) + gouge(x + 19, 34, x + 36, 48, 6, 0.4), KEY);
  key += p(path(cut([[4, 66], [w * 0.5, 68], [w - 4, 65], [w - 3, 76], [w * 0.5, 74], [5, 77]], r, 60, 1.6)), KEY);
  return `<g class="cut-under">${under}</g><g class="cut-ink">${p(bust(x, 4, 2.9, kind, hand(7), 70), INK)}</g><g class="cut-key">${key}</g>`;
}
