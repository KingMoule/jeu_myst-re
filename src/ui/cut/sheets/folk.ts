/** The realm's people, as the knife cuts them. */
import { path, round, type Pt, type Rnd } from '../knife';

/** How many ways a head is dressed. */
export const KINDS = 5;
/** What a hood leaves of a face: the dark in it (nothing for the others). */
export const shade = (x: number, y: number, s: number, kind: number): string =>
  kind === 1 ? path(([[-7, 7], [-7, -4], [-1, -11], [6, -9], [7, -2], [6, 7], [0, 11]] as Pt[]).map(([u, v]) => [x + u * s, y + v * s] as Pt)) : '';
/** One of the realm's people from the shoulders up, down to `foot`: bare, hooded, hatted, helmed or with the hair tied. */
export function bust(x: number, y: number, s: number, kind: number, r: Rnd, foot = y + 30 * s): string {
  const at = (pts: Pt[]): string => path(pts.map(([u, v]) => [x + u * s, y + v * s] as Pt));
  const down = (foot - y) / s, body = at([[-15, down], [-13, 14], [-5, 9], [-5, 3], [5, 3], [5, 9], [13, 13], [16, down]]);
  const skull = path(round(x, y - 3 * s, 8.4 * s, 9, r, 0.05));
  const on = [
    '',
    at([[-12, 10], [-11, -6], [-3, -17], [4, -15], [11, -5], [12, 10]]),
    at([[-17, -3], [-8, -7], [-6, -15], [5, -16], [8, -7], [17, -4], [8, -1], [-8, 0]]),
    at([[-9, 0], [-9, -9], [-2, -14], [0, -21], [2, -14], [9, -9], [9, 0], [3, -3], [-3, -3]]),
    at([[-9, -5], [-3, -13], [6, -12], [15, -14], [12, -5], [16, 4], [8, -1]]),
  ][kind];
  return body + skull + on;
}
