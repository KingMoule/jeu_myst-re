/** Somebody asks you along: the one who asks stands at the left of the slab with a hand up, head over its edge; a guild's sends
    its banner bearer. `n`: how the head is dressed. */
import { cut, gouge, hand, path, type Pt } from '../knife';
import { INK, INK2, KEY, type Room, p } from '../sheets';
import { KINDS, bust, shade } from './folk';

const slab = (w: number, h: number): Pt[] => [[-5, 14], [w * 0.4, 8], [w + 6, 13], [w + 2, h * 0.5], [w + 5, h + 4], [w * 0.55, h + 7], [-6, h + 3], [-2, h * 0.5]];

function ask({ w, h, n }: Room, bearer: boolean): string {
  const r = hand(41 + n), kind = n % KINDS, x = 50, y = 16;
  // the arm: up beside the head, five fingers of it or round a pole
  const arm: Pt[] = [[72, 96], [88, 62], [84, 30], [93, 29], [100, 64], [88, 118]];
  const palm: Pt[] = [[82, 34], [77, 18], [82, 17], [85, 25], [85, 10], [89, 10], [90, 24], [94, 12], [98, 13], [96, 27], [101, 22], [103, 26], [95, 38]];
  const pole: Pt[] = [[85, -40], [89, -41], [94, h - 2], [89, h - 2]];
  const flag: Pt[] = [[87, -38], [128, -31], [176, -37], [162, -20], [174, -4], [128, 1], [88, -5]];
  const over = p(bust(x - 4, y + 4, 3.3, kind, hand(7), h - 1), KEY) + p(path((bearer ? pole : palm).map(([a, b]) => [a - 4, b + 4] as Pt)), KEY);
  const under = over + p(path(cut(slab(w, h).map(([a, b]) => [a - 5, b + 5] as Pt), r, 90, 2)), INK2) + p(path(cut(slab(w, h), r, 80, 2)), KEY);
  let ink = p(bust(x, y, 3, kind, hand(7), h - 4) + path(arm), INK);
  ink += bearer ? p(path(pole), INK2) + p(path(cut(flag, r, 40, 1.4)), INK2) + p(path([[82, 26], [97, 24], [98, 38], [83, 40]]), INK) : p(path(palm), INK);
  // the light on the brow, the fold of the cloak, the sleeve
  const key = (shade(x, y, 3, kind) || gouge(x - 19, y - 8, x - 14, y + 16, 7, 0.4) + gouge(x + 9, y + 18, x + 13, y + 32, 5, 0.4)) + gouge(x - 30, y + 50, x - 18, h - 8, 7, 0.3) + gouge(x + 2, y + 44, x - 3, h - 6, 6, 0.3) + gouge(76, 88, 90, 58, 4, 0.5);
  return `<g class="cut-under">${under}</g><g class="cut-ink">${ink}</g><g class="cut-key">${p(key, KEY)}</g>`;
}
export const asks = (o: Room): string => ask(o, false);
export const recruits = (o: Room): string => ask(o, true);
/** The same one always looks the same. */
export const faceOf = (name: string): number => [...name].reduce((n, c) => n + c.charCodeAt(0), 0);
