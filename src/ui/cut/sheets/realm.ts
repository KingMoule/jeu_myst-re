/**
 * The realm's sheet: a banner carried over a crowd. A head for every two adventurers about (`n`), and what they talk
 * of written in the black they stand in.
 */
import { cut, gouge, hand, path, round, type Pt } from '../knife';
import { INK, INK2, KEY, p } from '../sheets';
import { bust } from './folk';

/** Where the crowd stands: the title is over it, everything else under. */
export const CROWD = 106;

export function realm({ w, h, n }: { w: number; h: number; n: number }): string {
  const r = hand(83);
  // the cloth: from a pole over the window to under it, where it is cut in two tails
  const box = (g: number): Pt[] => [[-6 - g, -4 - g], [w * 0.5, -8 - g], [w + 6 + g, -3 - g], [w + 3 + g, h * 0.4], [w + 7 + g, h + 4 + g], [w * 0.5, h + 7 + g], [-5 - g, h + 4 + g], [-8 - g, h * 0.6]];
  const under = p(path(cut(box(0), r, 80, 2.4)), KEY);
  const sky: Pt[] = [[1, 2], [w * 0.4, -1], [w - 2, 3], [w - 4, CROWD + 6], [3, CROWD + 6]];
  let ink = p(path(cut(sky, r, 90, 1.6)), INK), key = '';
  // two pennons over the crowd, clear of the title
  const x0 = w < 540 ? w * 0.69 : Math.min(w * 0.56, w - 238);
  let staves = '', flags = '';
  for (const [f, top, len] of [[0.3, -46, 62], [0.74, -30, 48]]) {
    const x = x0 + (w - 40 - x0) * f;
    staves += path([[x - 2, top - 7], [x + 1.6, top - 9], [x + 3, CROWD], [x - 2.4, CROWD]]);
    flags += path(cut([[x + 2, top], [x + len, top + 7], [x + len - 15, top + 17], [x + len - 3, top + 29], [x + 2, top + 30]], r, 30, 1.4));
  }
  key += p(path([[-14, -11], [w * 0.5, -15], [w + 15, -10], [w + 14, -3], [w * 0.5, -7], [-15, -3]]), KEY) + p(path(round(-15, -7, 7, 7, r)) + path(round(w + 15, -7, 7, 7, r)), KEY);
  key += p(staves, KEY) + `<g transform="translate(-4 4)">${p(flags, KEY)}</g><g class="cut-slip">${p(flags, INK2)}</g>`;
  // the crowd: a far row between the shoulders of the near one, tall at the right, only the crowns under the title.
  // It gathers from the right: a quiet hour leaves the cloth bare at the left, a full one has it lined from end to end
  const room = Math.round((w - 14 - x0) / 37), rank = Math.floor((x0 - 10) / 27);
  const heads = Math.max(2, Math.round(n / 2)), near = Math.min(room, Math.ceil(heads * 0.45)), far = Math.min(room + 1, heads - near), low = Math.min(rank, heads - near - far);
  let back = '', front = '', rim = '', pikes = '';
  for (let i = 0; i < low; i++) back += bust(8 + (1 - (i + 0.3 + r() * 0.4) / rank) * (x0 - 24), CROWD - 1 - r() * 3, 0.85, Math.floor(r() * 5), r, CROWD);
  for (let i = 0; i < far; i++) {
    const x = x0 + (1 - (i + 0.6 + r() * 0.3) / (room + 1)) * (w - 10 - x0), y = CROWD - 47 - r() * 14;
    back += bust(x, y, 1.15, Math.floor(r() * 5), r, CROWD);
    if (i % 3 === 1) pikes += path([[x + 17, y - 34], [x + 21, y - 46], [x + 24, y - 33], [x + 22, y - 28], [x + 23, CROWD], [x + 19, CROWD], [x + 19.5, y - 28]]);
  }
  for (let i = 0; i < near; i++) {
    const x = x0 + 14 + (1 - (i + 0.45 + r() * 0.3) / room) * (w - 24 - x0), y = CROWD - 26 - r() * 14, s = 1.5 + r() * 0.2;
    front += bust(x, y, s, Math.floor(r() * 5), r, CROWD);
    // (the light on the side the flags blow to parts each from the next)
    rim += gouge(x + 6 * s, y - 7 * s, x + 7 * s, y + 3 * s, 4, 0.4) + gouge(x + 7 * s, y + 12 * s, x + 13 * s, y + 16 * s, 3.6, 0.3);
  }
  key += p(pikes + back, KEY) + p(front, KEY) + p(rim, INK) + p(path(cut([[0, CROWD], [w, CROWD - 1], [w - 1, CROWD + 14], [1, CROWD + 14]], r, 60, 2)), KEY);
  // the hems of the cloth down both sides
  key += p(gouge(1, CROWD + 30, 2, h - 14, 4, 0.4) + gouge(w - 1, CROWD + 40, w - 3, h - 22, 4, 0.6), INK);
  return `<g class="cut-under">${under}</g><g class="cut-ink">${ink}</g><g class="cut-key">${key}</g>`;
}
