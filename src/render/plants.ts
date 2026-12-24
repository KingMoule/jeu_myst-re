/**
 * Plants (docs/design/look2.md): trees, bushes and stones grown from a few numbers instead of drawn, so that a wood is
 * not one tree a thousand times over. A crown is a handful of leafy balls, each lit from the top left and dark where it
 * passes under the next; a conifer is a stack of skirts. The small standing things (stump, rubble, reed, fern, flower,
 * crystal, crag) are made the same way, the fern alone being drawn by hand. `grow(kind, v)` gives the rows of a sprite (sprites.ts), its
 * letters being shades of the plant's own paints (`plantPalette`). Pure and seeded: variant `v` is the same tree for
 * everyone, for ever. Few variants (VARIANTS): each is one more instanced mesh of the 3D view.
 */
import { roll } from './icons/accents';
import { ramp, rgb, type Rgb } from './icons/materials';
import type { LookName } from './realmlooks';

export type PlantKind = 'oak' | 'pine' | 'snowpine' | 'dead' | 'bush' | 'rock' | 'birch' | 'willow' | 'stump' | 'rubble' | 'reed' | 'fern' | 'flower' | 'crystal' | 'crag';
export const VARIANTS = 3;
/** Which of its variants stands on a tile. */
export const variantAt = (x: number, y: number) => Math.floor(roll(x, y, 77) * VARIANTS);

/** How tall a tree stands beside the others of its kind (its sprite's scale): a wood has old trees and young ones. The mean is TREE_SCALE. */
export const TREE_SCALE = 1.45;
export const treeScaleAt = (x: number, y: number) => TREE_SCALE * (0.8 + 0.4 * roll(x, y, 78));
/** The same for a boulder. */
export const rockScaleAt = (x: number, y: number) => 0.8 + 0.45 * roll(x, y, 79);
/** How far off the middle of its tile a thing of the wild stands, in tiles (so that no wood or field of stones runs in rows): `axis` 0 across, 1 along (less: it must stay before what is behind it). */
export const offTile = (x: number, y: number, axis: 0 | 1) => (roll(x, y, 80 + axis) - 0.5) * (axis ? 0.3 : 0.5);

/** A wood's tree: its kind, leaf and bark, and how often it stands there beside the others. */
export type Wood = readonly [kind: PlantKind, leaf: string, bark: string, weight: number];
const OAKS: readonly Wood[] = [['oak', '#3a7a2e', '#5a3a22', 1]];
const DEEP: readonly Wood[] = [['oak', '#3a7a2e', '#5a3a22', 7], ['birch', '#6f9440', '#cfc8b8', 1]];
const WET: readonly Wood[] = [['willow', '#66803f', '#5a4630', 1]];
const HIGH: readonly Wood[] = [['birch', '#8a8f4a', '#c4bdb0', 2], ['oak', '#5f6f3a', '#54402e', 1]];
/** What grows where a land's broadleaved tree stands (a land not listed: oaks). */
export const WOODS: Partial<Record<LookName, readonly Wood[]>> = {
  meadow: [['oak', '#4d8a34', '#5a3a22', 5], ['birch', '#7f9f42', '#cfc8b8', 3]],
  woods: DEEP, forest: DEEP, marsh: WET, bog: WET, reeds: WET, heath: HIGH, moor: HIGH,
};
/** The tree of a tile in a land: the same for everyone, for ever. */
export function woodAt(look: LookName, x: number, y: number): Wood {
  const trees = WOODS[look] ?? OAKS;
  let all = 0;
  for (const t of trees) all += t[3];
  let left = roll(x, y, 82) * all;
  for (const t of trees) if ((left -= t[3]) < 0) return t;
  return trees[0];
}
/** A bush takes its land's leaf: green, heather, fen olive, or dry. */
const BUSH_LEAF: Partial<Record<LookName, string>> = {
  woods: '#3f7a35', meadow: '#4f8a3a', heath: '#75596a', marsh: '#5b6b3a', bog: '#5b6b3a', saltflat: '#8f9470', dunes: '#8a8a4a',
  ash: '#6a5a48', cinder: '#6a5a48', tundra: '#6b7a5c',
};
export const bushLeaf = (look: LookName) => BUSH_LEAF[look] ?? '#3f7a35';

/** A boulder is of its land's stone: pale and cold on snow, dark on ash, sandy by the sea. */
const STONE: Partial<Record<LookName, string>> = {
  snow: '#808995', frost: '#808995', tundra: '#777c74', rock: '#77736c', beach: '#93866c', dunes: '#97845f', saltflat: '#918c80',
  marsh: '#686a56', bog: '#686a56', ash: '#5c5552', cinder: '#544c4a', slag: '#77645e',
};
export const stoneOf = (look: LookName) => STONE[look] ?? '#6a625c';

type Ball = readonly [x: number, y: number, rx: number, ry: number];
interface Grid { w: number; h: number; at: string[] }
const blank = (w: number, h: number): Grid => ({ w, h, at: new Array<string>(w * h).fill('.') });
const put = (g: Grid, x: number, y: number, c: string) => { if (x >= 0 && y >= 0 && x < g.w && y < g.h) g.at[y * g.w + x] = c; };
const rowsOf = (g: Grid) => Array.from({ length: g.h }, (_, y) => g.at.slice(y * g.w, (y + 1) * g.w).join(''));

/** The shades of a leaf, from under the crown to where the sun lands. */
const LEAF = 'kdgGL';
/** Leafy balls, the first ones behind: each pixel takes the light of the ball in front, and a ragged edge. */
function crown(g: Grid, balls: readonly Ball[], seed: number) {
  for (const [cx, cy, rx, ry] of balls) for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
    const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry, d = Math.hypot(dx, dy), r = roll(x, y, seed);
    if (d > 1 || (d > 0.86 && r < 0.3)) continue;
    const light = 2.1 - dx * 1.1 - dy * 1.7 - (d > 0.8 && dx + dy > 0 ? 0.7 : 0) + (r > 0.93 ? 0.8 : 0);
    put(g, x, y, LEAF[Math.max(0, Math.min(4, Math.round(light)))]);
  }
}
/** A trunk `w` wide from `y0` down to the ground, lit on its left, its foot spread. */
function trunk(g: Grid, cx: number, y0: number, w: number, foot = 1) {
  for (let y = y0; y < g.h; y++) {
    const more = y >= g.h - 1 ? foot : 0, x0 = Math.round(cx - w / 2) - more, n = w + 2 * more;
    for (let k = 0; k < n; k++) put(g, x0 + k, y, k === 0 ? 'T' : k === n - 1 || y < y0 + 2 ? 's' : 't');
  }
}

function conifer(v: number, snow: boolean): string[] {
  const tall = [21, 19, 23][v], half = [7, 7.6, 6.6][v], g = blank(17, tall), tiers = [4, 4, 5][v], foot = tall - 3, sd = 40 + v;
  trunk(g, 8.5, foot - 1, 3);
  for (let t = tiers - 1; t >= 0; t--) {
    // a skirt: from its peak, hidden under the one above, out to a ragged hem
    const y0 = Math.round((t * foot) / (tiers + 0.6)), y1 = Math.round(((t + 1.75) * foot) / (tiers + 0.75)), wide = half * (0.42 + (0.58 * (t + 1)) / tiers);
    for (let y = y0; y <= y1; y++) for (let x = 0; x < g.w; x++) {
      const k = (y - y0 + 0.6) / (y1 - y0 + 0.6), dx = (x + 0.5 - 8.5) / Math.max(0.6, wide * k), r = roll(x, t * 9 + (y === y1 ? 1 : 0), sd);
      if (Math.abs(dx) > 1 || (y === y1 && r < 0.42)) continue;
      const hem = y >= y1 - 1, light = 2.2 - dx * 1.1 - (k - 0.5) * 1.6 + (roll(x, y, sd) > 0.86 ? 0.8 : 0);
      put(g, x, y, snow && !hem && dx < 0.45 && roll(x, y, sd + 5) < 0.75 - k * 0.5 ? 'W' : LEAF[Math.max(0, Math.min(4, Math.round(light - (hem ? 0.6 : 0))))]);
    }
  }
  return rowsOf(g);
}

const CROWNS: Readonly<Record<'oak' | 'birch' | 'willow', readonly (readonly Ball[])[]>> = {
  oak: [
    [[9.5, 10, 7, 4], [4.8, 8.5, 4.3, 3.8], [14.2, 8.8, 4.3, 3.8], [9.8, 5.2, 5.8, 4.6], [6.6, 9.6, 3.6, 3], [12.4, 10.2, 3.6, 2.8]],
    [[9, 9.8, 6.6, 3.8], [13.8, 9.6, 4.6, 3.6], [6, 6.4, 5, 4.6], [12, 5.4, 4.8, 4.4], [8.6, 10.2, 3.8, 2.8]],
    [[9.5, 9, 7, 5], [5, 10.4, 4.2, 3.2], [14.4, 7.4, 4, 4], [8.6, 4.8, 5.2, 4.6], [11.4, 9.8, 4, 3]],
  ],
  birch: [
    [[8.5, 12, 5, 3.6], [8.6, 4.4, 3.6, 4.2], [6, 8.8, 3.6, 3.6], [11, 8.4, 3.6, 3.8]],
    [[8, 11.6, 5, 3.6], [9.4, 4.6, 3.8, 4.4], [5.8, 8, 3.4, 3.8], [11, 9.8, 3.4, 3.2]],
    [[9, 11.8, 5, 3.8], [7.6, 4.8, 3.8, 4.4], [11.2, 7.6, 3.4, 3.8], [6, 10, 3.4, 3.2]],
  ],
  willow: [
    [[9.5, 6.2, 8, 5], [5, 9.6, 3.8, 5.4], [14, 9.8, 3.8, 5.6], [9.5, 8.6, 4.4, 5]],
    [[9.5, 6, 7.8, 4.8], [4.6, 9, 3.6, 5.8], [14.4, 9, 3.6, 5], [8.2, 9, 4, 5.4]],
    [[9.5, 6.4, 8.2, 5], [5.4, 10, 3.8, 5], [14, 9.4, 3.8, 6], [10.6, 8.4, 4, 5.2]],
  ],
};
function leafy(kind: 'oak' | 'birch' | 'willow', v: number): string[] {
  const g = blank(kind === 'birch' ? 17 : 19, [18, 20, 19][kind === 'birch' ? 1 : kind === 'oak' ? 0 : 2] + (v === 1 ? 1 : 0)), mid = g.w / 2;
  trunk(g, mid, 9, kind === 'birch' ? 2 : 3);
  crown(g, CROWNS[kind][v], 60 + v);
  // a birch's bark is banded; a willow lets its hem hang in strands
  if (kind === 'birch') for (let y = 13; y < g.h; y++) if (roll(1, y, v) < 0.4) put(g, Math.floor(mid - 1) + (y % 2), y, 'k');
  if (kind === 'willow') for (let x = 1; x < g.w - 1; x++) for (let y = 13, n = Math.floor(roll(x, 2, v) * 4); n > 0; y++, n--) if (Math.abs(x - 9) > 2) put(g, x, y, n === 1 ? 'g' : 'd');
  return rowsOf(g);
}

/** The boughs of a bare tree, thickest first: bent lines from the trunk to the tip, and how thick they start. */
const BOUGHS: readonly (readonly (readonly [thick: number, ...at: number[]])[])[] = [
  [[3, 8, 17, 7, 12, 8.4, 7], [2, 7.6, 11, 4, 7.6, 3, 3], [2, 8.4, 9, 12, 5.6, 13.4, 1], [1, 11, 6.6, 15, 5], [1, 4, 7, 1, 5.4], [1, 8.4, 7, 7.6, 2]],
  [[3, 8, 15, 9, 10, 7.6, 6], [2, 8.6, 10, 12.4, 7, 15, 6.4], [2, 7.6, 7, 4.4, 3.4, 4, 0], [1, 12, 7, 12.8, 3.4], [1, 5, 4.4, 1.6, 3], [1, 8, 6.6, 9.4, 2]],
  [[3, 7, 18, 8, 12, 7, 8], [2, 7.4, 10, 11, 6, 11.6, 1], [2, 7, 8.4, 3.6, 5, 1.4, 4.4], [1, 11, 6, 14.6, 4], [1, 4, 5.4, 4.6, 1], [1, 7.6, 13, 12.4, 10.4]],
];
function bare(v: number): string[] {
  const g = blank(17, [18, 16, 19][v]);
  for (const [thick, ...at] of [...BOUGHS[v]].reverse()) for (let k = 0; k + 3 < at.length; k += 2) {
    const [x0, y0, x1, y1] = at.slice(k, k + 4), n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 1.5);
    const w = Math.max(1, thick - (k > 0 ? 1 : 0));
    for (let i = 0; i <= n; i++) for (let q = 0; q < w; q++) put(g, Math.round(x0 + ((x1 - x0) * i) / n - w / 2) + q, Math.round(y0 + ((y1 - y0) * i) / n), q === 0 ? 'T' : q === w - 1 && w > 1 ? 's' : 't');
  }
  for (const [x, c] of [[5, 'T'], [6, 't'], [9, 't'], [10, 's']] as const) put(g, x, g.h - 1, c);
  return rowsOf(g);
}

const BUSHES: readonly (readonly Ball[])[] = [
  [[7, 6, 6, 2.8], [4.4, 4.8, 3.6, 3.2], [9.4, 5, 3.8, 3.4]],
  [[7, 6.2, 6.2, 2.6], [8.4, 4.2, 4, 3.6], [3.6, 6, 3, 2.6]],
  [[7, 5.8, 5.2, 3], [6, 4, 3.8, 3.4], [10.4, 6.2, 3, 2.4]],
];
function bush(v: number): string[] {
  const g = blank(14, 9);
  crown(g, BUSHES[v], 20 + v);
  return rowsOf(g);
}

/** Where a vein shows on a boulder's face: nuggets of three or four pixels. */
const VEINS: readonly (readonly [number, number])[][] = [[[4, 3], [9, 5], [5, 7], [12, 7]], [[6, 3], [11, 4], [3, 6], [8, 7]], [[4, 5], [9, 3], [12, 6], [7, 7]]];
/** A boulder: faces of one stone, each flat and of one light, the seams between them dark. `vein`: ore shows in it. */
function rock(v: number, vein: boolean): string[] {
  const g = blank(16, 10), faces = [[[5, 3], [10, 3.4], [3, 7], [8.4, 7], [13, 7]], [[6, 2.6], [11, 4.4], [3.4, 6.6], [9, 8], [13.4, 8]], [[4, 4], [9, 2.8], [12.6, 6], [6.6, 7.6], [2.6, 8.4]]][v];
  const top = [[2, 5.6], [1.4, 4.6], [2.4, 6.4]][v];
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    const dx = (x + 0.5 - 8) / 7.6, dy = (y + 0.5 - g.h) / (g.h - (x < top[1] + 4 ? top[0] : 1));
    if (Math.abs(dx) ** 2.6 + Math.abs(dy) ** 2.6 > 1) continue;
    let a = 0, da = 99, db = 99;
    faces.forEach(([fx, fy], i) => { const d = Math.hypot(x + 0.5 - fx, (y + 0.5 - fy) * 1.2); if (d < da) { db = da; da = d; a = i; } else if (d < db) db = d; });
    const light = 2.4 - (faces[a][0] - 8) * 0.16 - (faces[a][1] - 5) * 0.4;
    put(g, x, y, db - da < 0.55 ? 'k' : 'kdrRH'[Math.max(1, Math.min(4, Math.round(light + (roll(x, y, v) > 0.92 ? 0.7 : 0))))]);
  }
  if (vein) for (const [x, y] of VEINS[v]) for (const [dx, dy, c] of [[0, 0, 'O'], [1, 0, 'o'], [0, 1, 'o'], [1, 1, 'q'], [2, 1, 'q']] as const) if (g.at[(y + dy) * g.w + x + dx] !== '.') put(g, x + dx, y + dy, c);
  return rowsOf(g);
}

/** A felled trunk: where its cut face starts and how wide it is, then where its roots reach the ground. */
const STUMPS: readonly (readonly [x: number, w: number, ...roots: number[]])[] = [[2, 8, 0, 1, 4, 7, 10, 11], [3, 7, 0, 1, 2, 5, 9, 10], [1, 9, 0, 3, 6, 9, 10, 11]];
function stump(v: number): string[] {
  const g = blank(12, 6), [x0, w, ...roots] = STUMPS[v], x1 = x0 + w - 1;
  // bark, furrowed, lit on the left
  for (let y = 2; y < 5; y++) for (let x = x0; x <= x1; x++) put(g, x, y, x === x0 ? 'T' : x === x0 + 1 || (x - x0) % 3 === 1 && x < x1 - 1 ? 't' : 's');
  for (const x of roots) put(g, x, 5, x < 6 ? 't' : 's');
  for (let x = x0 - 1; x <= x1 + 1; x++) if (roots.includes(x)) put(g, x, 4, x < 6 ? 't' : 's');
  // the cut face over it, pale new wood (the bark paint's lightest), with a ring round its heart
  for (let y = 0; y < 3; y++) for (let x = x0 + +(y !== 1); x <= x1 - +(y !== 1); x++) {
    const rim = x === x0 + +(y !== 1) || x === x1 - +(y !== 1), ring = y === 1 ? x === x0 + 1 || x === x1 - 1 : !rim;
    put(g, x, y, ring ? 't' : 'O');
  }
  if (v === 1) put(g, x0 + 3, 1, 't'), put(g, x0 + 4, 1, 't'); // the old heart
  if (v === 2) put(g, x1 - 2, 0, 's'), put(g, x1 - 3, 1, 's'), put(g, x1 - 3, 2, 's'); // split by the frost
  return rowsOf(g);
}

/** Broken stones, the ones behind first: left edge, ground row, width and height. */
const RUBBLES: readonly (readonly (readonly [x: number, foot: number, w: number, h: number])[])[] = [
  [[3, 3, 5, 4], [8, 5, 6, 4], [0, 5, 5, 3], [6, 5, 4, 2]],
  [[1, 4, 5, 5], [8, 3, 4, 3], [5, 5, 5, 3], [11, 5, 3, 2], [0, 5, 3, 2]],
  [[7, 4, 5, 5], [2, 4, 4, 3], [0, 5, 4, 2], [5, 5, 4, 3], [11, 5, 3, 3]],
];
function rubble(v: number): string[] {
  const g = blank(14, 6);
  for (const [x, foot, w, h] of RUBBLES[v]) for (let j = 0; j < h; j++) {
    // a broken top: narrower than the body, one corner knocked off; a dark join where it lies against another
    const y = foot - h + 1 + j, a = x + +(j === 0), b = x + w - 1 - (j === 0 ? 1 + +(w > 4) : 0);
    for (const side of [a - 1, b + 1]) if (g.at[y * g.w + side] !== '.' && side >= 0 && side < g.w) put(g, side, y, 'k');
    for (let i = a; i <= b; i++) put(g, i, y, j === h - 1 ? 'd' : j === 0 ? (i < a + 2 ? 'H' : 'R') : i === b ? 'd' : i === a && j === 1 ? 'R' : 'r');
  }
  return rowsOf(g);
}

/** Blades, the ones behind first: root and tip across, the row of the tip, and whether a brown head stands on it. */
const REEDS: readonly (readonly (readonly [root: number, tip: number, top: number, head?: 1])[])[] = [
  [[3, 0, 5], [6, 9, 4], [4, 2, 0, 1], [6, 7, 1, 1], [4, 4, 6], [5, 8, 8], [3, 1, 9]],
  [[5, 9, 4], [3, 0, 3], [5, 4, 0, 1], [6, 8, 2, 1], [4, 2, 8], [6, 6, 6]],
  [[3, 0, 6], [6, 9, 3], [3, 2, 1, 1], [5, 6, 0, 1], [5, 5, 7], [6, 8, 8], [4, 1, 9]],
];
/** Where a blade stands at row `y`: it leans more the higher it goes. */
const lean = (root: number, tip: number, top: number, y: number) => Math.round(root + (tip - root) * ((11 - y) / (11 - top)) ** 2);
function reed(v: number): string[] {
  const g = blank(10, 12);
  REEDS[v].forEach(([root, tip, top, head], n) => {
    for (let y = 11; y >= top; y--) put(g, lean(root, tip, top, y), y, y > 9 ? 'd' : tip < root ? 'G' : n % 2 ? 'g' : 'd');
    if (head) for (let y = top + 1; y < top + 5; y++) put(g, lean(root, tip, top, y), y, 'T'), put(g, lean(root, tip, top, y) + 1, y, 's');
  });
  return rowsOf(g);
}

/** Fronds from one root, drawn as they are: five arches, the near half of each thick, their tips drooping. */
const FERNS: readonly (readonly string[])[] = [
  ['.....LG.....', '..LL.LG.GG..', '.LggLLGGddG.', 'LL..gLGd..GG', 'g..LLgdGG..d', '..Lg.gd.dG..', '.....dd.....'],
  ['.......LG...', '.LLL..LGd...', 'LgggL.LG.GGG', 'g...gLGdGddG', '..LLLgGd...d', '.Lg..gddGGG.', '.....dd...d.'],
  ['...LG.......', '...dLG..GGG.', 'LL..LG.GddGG', 'gLL.LGGd...G', '..gLgdGGGG..', '.LLg.dd.ddG.', '.g...dd.....'],
];

/** Three blooms: the heart of each. */
const BLOOMS: readonly (readonly (readonly [x: number, y: number])[])[] = [[[1, 2], [4, 1], [6, 3]], [[1, 1], [6, 1], [3, 3]], [[2, 3], [5, 1], [6, 4]]];
function flower(v: number): string[] {
  const g = blank(8, 8);
  for (const [x, y] of BLOOMS[v]) for (let j = y + 1; j < 7; j++) put(g, x, j, 'd');
  // the tuft they rise from
  for (const [y, row] of [[4, ['..g..g..', '...gg...', '....g.g.'][v]], [5, ['.GGggGg.', 'G.Gggg.g', '.GGggGg.'][v]], [6, 'GGgGggdg'], [7, '.Ggggdd.']] as const) for (let x = 0; x < 8; x++) if (row[x] !== '.') put(g, x, y, row[x]);
  for (const [x, y] of BLOOMS[v]) {
    for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) put(g, x + dx, y + dy, dx < 0 || dy < 0 ? 'O' : 'o');
    put(g, x, y, 'T');
  }
  return rowsOf(g);
}

/** Prisms, the ones behind first: the middle of the foot and of the point, the row of the point, and the width. */
const PRISMS: readonly (readonly (readonly [foot: number, tip: number, top: number, w: number])[])[] = [
  [[4, 1, 3, 3], [6, 9, 2, 3], [5, 5, 0, 3], [3, 2, 7, 3], [7, 8, 6, 3]],
  [[6, 8, 0, 3], [4, 1, 4, 3], [5, 4, 3, 5], [8, 9, 7, 3]],
  [[5, 4, 1, 3], [6, 9, 4, 3], [4, 1, 5, 3], [6, 7, 6, 3]],
];
function crystal(v: number): string[] {
  const g = blank(11, 12);
  for (const [foot, tip, top, w] of PRISMS[v]) for (let y = top; y < 12; y++) {
    const x = Math.round(tip + ((foot - tip) * (y - top)) / (11 - top)), half = Math.min(w >> 1, y - top);
    // a dark join where it stands before another
    for (const side of [x - half - 1, x + half + 1]) if (side >= 0 && side < g.w && g.at[y * g.w + side] !== '.') put(g, side, y, 'k');
    for (let d = -half; d <= half; d++) put(g, x + d, y, half === 0 ? 'L' : d < 0 ? 'G' : d > 0 ? 'd' : 'L');
  }
  return rowsOf(g);
}

/** The beds of a crag, top first: left end, right end (not of it), and how many rows it takes, its seam among them. */
const BEDS: readonly (readonly (readonly [x0: number, x1: number, h: number])[])[] = [
  [[4, 10, 3], [3, 13, 3], [1, 14, 3], [0, 16, 4]],
  [[7, 14, 4], [3, 14, 4], [0, 16, 5]],
  [[2, 9, 4], [2, 12, 3], [1, 13, 3], [0, 16, 3]],
];
function crag(v: number): string[] {
  const g = blank(16, 13);
  let y0 = 0;
  BEDS[v].forEach(([x0, x1, h], n) => {
    const split = x0 + 2 + Math.floor(roll(n, v, 91) * (x1 - x0 - 5));
    for (let j = 0; j < h; j++) for (let x = x0; x < x1; x++) {
      // weathered: the top bed rounded, the others bitten at one end here and there
      if ((j === 0 && n === 0 && (x === x0 || x === x1 - 1)) || (j === 1 && n > 0 && x === (roll(n, 3, v) < 0.5 ? x0 : x1 - 1))) continue;
      const y = y0 + j, bare = y === 0 || g.at[(y - 1) * g.w + x] === '.';
      put(g, x, y, j === h - 1 ? 'k' : bare ? 'H' : x === split && j > 0 ? 'k' : j === 0 ? 'r' : x >= x1 - 3 ? 'd' : x === x0 ? 'R' : 'r');
    }
    y0 += h;
  });
  // moss creeping up from the foot
  for (let x = 0; x < 16; x++) for (let y = 12, n = [2, 3, 2, 1, 0, 0, 1, 0, 0, 0, 0, 1, 2, 0, 1, 1][(x + v * 5) % 16]; n > 0; y--, n--) put(g, x, y, 'g');
  return rowsOf(g);
}

/** The rows of a plant's variant. */
export function grow(kind: PlantKind, v: number, vein = false): string[] {
  switch (kind) {
    case 'pine': case 'snowpine': return conifer(v, kind === 'snowpine');
    case 'dead': return bare(v);
    case 'bush': return bush(v);
    case 'rock': return rock(v, vein);
    case 'stump': return stump(v);
    case 'rubble': return rubble(v);
    case 'reed': return reed(v);
    case 'fern': return [...FERNS[v]];
    case 'flower': return flower(v);
    case 'crystal': return crystal(v);
    case 'crag': return crag(v);
    default: return leafy(kind, v);
  }
}
const css = (c: Rgb) => `#${c.toString(16).padStart(6, '0')}`;
/** Its paints: `leaf` for the crown (or the stone), `bark` for the wood (or the vein). */
export function plantPalette(leaf: string, bark: string): Record<string, string> {
  const l = ramp(rgb(leaf), 1), lit = ramp(rgb(leaf), 0.5), b = ramp(rgb(bark), 0.9); // (little light of their own: the 3D sun is on their tops)
  return { k: css(l[1]), d: css(l[2]), g: css(l[3]), G: css(lit[4]), L: css(lit[5]), r: css(l[3]), R: css(lit[4]), H: css(lit[5]), W: '#f0f6ff', s: css(b[1]), t: css(b[3]), T: css(b[4]), q: css(b[2]), o: css(b[3]), O: css(b[5]) };
}
