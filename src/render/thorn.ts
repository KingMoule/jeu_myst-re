// The Lost-and-Found Thorn (docs/design/first-lands.md §2, place 9): an old hawthorn with no leaf on it, all of its crown blown to
// one side, and six pegs on its boughs, each with a small thing on a cord. The thing follows the good on the peg by its
// family, so the tree is another one after a swap. 1 pixel = 1/16 tile, the anchor the bottom centre.
import { paint } from './firstlands';

/** What hangs, by family; '' is a bare peg. */
export const THORN_FAMILIES = ['log', 'hide', 'ore', 'stone', 'herb', 'other'] as const;
export type ThornFamily = (typeof THORN_FAMILIES)[number];

/** The start of a material's id, by family; all else is a parcel. */
const FAMILY: readonly (readonly [RegExp, ThornFamily])[] = [
  [/^(log|bark|burl)_/, 'log'],
  [/^(hide|coil_skin)/, 'hide'],
  [/^(ore|bar)_/, 'ore'],
  [/^(st|blk|clay)_/, 'stone'],
  [/^(herb|crop|seed)_/, 'herb'],
];
const known = new Map<string, ThornFamily>();
export function thornFamily(id: string): ThornFamily {
  let f = known.get(id);
  if (!f) known.set(id, (f = FAMILY.find(([re]) => re.test(id))?.[1] ?? 'other'));
  return f;
}

type At = readonly [x: number, y: number, thick: number];
/** The boughs, from the root of each to its tip. */
const BOUGHS: readonly (readonly At[])[] = [
  [[25, 51, 10], [23, 44, 7], [21, 38, 7], [23, 31, 7], [28, 25, 5]], // the trunk, bent twice
  [[24, 31, 5], [23, 23, 4], [26, 15, 4], [33, 9, 3], [42, 7, 2], [50, 8, 1], [56, 11, 1]],
  [[28, 26, 5], [35, 21, 4], [44, 20, 2], [52, 22, 1], [57, 25, 1]],
  [[23, 37, 5], [30, 36, 3], [38, 34, 2], [46, 36, 1], [51, 39, 1]],
  [[21, 38, 4], [15, 32, 3], [10, 31, 2], [6, 28, 1]], // the one stub on the side the wind comes from
];
/** Twigs, all blown the same way. */
const TWIGS: readonly (readonly [number, number, number, number])[] = [
  [24, 20, 21, 14], [21, 14, 23, 10], [27, 14, 28, 7], [28, 7, 34, 3], [33, 9, 39, 3], [39, 3, 46, 2], [40, 7, 47, 4], [47, 4, 54, 5],
  [44, 20, 49, 17], [49, 17, 56, 18], [36, 34, 41, 31], [41, 31, 47, 31], [15, 32, 14, 26], [14, 26, 17, 22],
];
const HAWS: readonly (readonly [number, number])[] = [[23, 9], [34, 2], [46, 1], [54, 4], [56, 17], [47, 30], [17, 21], [50, 7], [51, 38], [28, 6]];
/** Where the pegs are, from the windward side to the lee: no two at a height. */
export const THORN_PEGS: readonly (readonly [number, number])[] = [[9, 32], [35, 36], [33, 11], [41, 22], [45, 9], [53, 24]];

const THINGS: Readonly<Record<string, readonly string[]>> = {
  log: ['.wwwTT.', 'wwwTTTT', 'tttTkTT', 'wwwTTTT', '.tttTT.'],
  hide: ['D.DDD.D', 'DDDdDDD', '.DDdDD.', '.DDdDD.', 'DDDdDDD', 'D.DDD.D', '...D...'],
  ore: ['..xxx..', '.xsUUx.', 'xsUUsxx', 'xUsxUUx', 'xxxUUxx', '.xxxxx.'],
  stone: ['..HHH..', '.HHHSS.', 'HHHSSSs', 'HSSSSss', 'SSSssss', '.sssss.'],
  herb: ['...C...', '..GgG..', '..gGg..', '.GgGgG.', '.yyGyy.', 'yYyyYyy', '.yy.yy.'],
  other: ['.ccrcC.', 'cccrcCC', 'rrrrrrr', 'cccrcCC', 'cccrcCC', '.CCrCC.'],
};

/** The tree with its six things, by family (windward to lee). `near`: only the trunk and the things, which 3D builds
 *  thicker than the boughs (one depth for the whole tree makes shelves of the boughs and hides what hangs under them). */
export const thornRows = (things: readonly string[], near = false): string[] =>
  paint(58, 52, (p) => {
    // the boughs as one body first, so that where two meet there is no seam
    const bark = new Set<number>(), put = (x: number, y: number) => void bark.add(y * 100 + x);
    for (const b of near ? BOUGHS.slice(0, 1) : BOUGHS)
      for (let i = 1; i < b.length; i++) {
        const [x0, y0, t0] = b[i - 1], [x1, y1, t1] = b[i], n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2;
        for (let k = 0; k <= n; k++) {
          const u = k / n, t = Math.round(t0 + (t1 - t0) * u), x = Math.round(x0 + (x1 - x0) * u - t / 2), y = Math.round(y0 + (y1 - y0) * u - t / 2);
          for (let j = 0; j < t; j++) for (let a = 0; a < t; a++) if (t < 4 || !((j === 0 || j === t - 1) && (a === 0 || a === t - 1))) put(x + a, y + j);
        }
      }
    // roots
    for (const [x, y, w] of [[15, 50, 6], [17, 48, 5], [29, 49, 6], [31, 50, 8], [13, 51, 28]] as const) for (let a = 0; a < w; a++) put(x + a, y);
    if (!near) for (const [x0, y0, x1, y1] of TWIGS) {
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let k = 0; k <= n; k++) p(Math.round(x0 + ((x1 - x0) * k) / n), Math.round(y0 + ((y1 - y0) * k) / n), 1, 1, 'q');
    }
    for (const at of bark) {
      const x = at % 100, y = (at - x) / 100, up = bark.has(at - 100), left = bark.has(at - 1), down = bark.has(at + 100), right = bark.has(at + 1);
      // the rim is cold on the sky's side of whatever is thicker than a twig
      const c = !up && down ? 'E' : !left && right ? 'Q' : (!right && left) || (!down && up) ? 'd' : (x * 5 + (y >> 2) * 3) % 7 < 2 ? 'd' : (x * 3 + (y >> 3)) % 5 === 0 ? 'Q' : 'q';
      p(x, y, 1, 1, c);
    }
    // a hollow where the trunk bends
    p(20, 37, 3, 5, 'k');
    p(21, 36, 1, 1, 'k');
    if (!near) for (const [x, y] of HAWS) p(x, y, 2, 2, 'r');
    THORN_PEGS.forEach(([x, y], i) => {
      // the peg, pale new wood driven into old, and the cord
      if (!near) {
        p(x - 1, y - 2, 3, 2, 'T');
        p(x, y, 1, 3, 'c');
      }
      const t = THINGS[things[i]];
      t?.forEach((r, j) => [...r].forEach((c, a) => c !== '.' && p(x - 3 + a, y + 2 + j, 1, 1, c)));
    });
  });
