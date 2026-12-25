/**
 * Plants (docs/design/look2.md): trees, bushes and stones grown from a few numbers instead of drawn, so that a wood is
 * not one tree a thousand times over. A crown is a handful of leafy balls, each lit from the top left and dark where it
 * passes under the next; a conifer is a stack of skirts. The small standing things (stump, rubble, reed, fern, flower,
 * crystal, crag) are made the same way, the fern alone being drawn by hand. `grow(kind, v)` gives the rows of a sprite (sprites.ts), its
 * letters being shades of the plant's own paints (`plantPalette`). Pure and seeded: variant `v` is the same tree for
 * everyone, for ever. Few variants (VARIANTS): each is one more instanced mesh of the 3D view.
 */
import { valueNoise } from '../core/rng';
import { roll } from './icons/accents';
import { ramp, rgb, type Rgb } from './icons/materials';
import type { LookName } from './realmlooks';

export type PlantKind = 'oak' | 'mast' | 'pine' | 'snowpine' | 'dead' | 'bush' | 'rock' | 'birch' | 'willow' | 'ash' | 'iron' | 'stump' | 'rubble' | 'reed' | 'fern' | 'flower' | 'crystal' | 'crag' | BoulderKind | ReedKind;
/** The shapes of a plain boulder: a tall stone split in two, a low slab, a few small ones together. The round `rock` is an ore vein's alone. */
export type BoulderKind = 'split' | 'slab' | 'stones';
/** What stands in the wet: brown-headed reeds, tall plumed cane, low mounds of sedge. */
export type ReedKind = 'reed' | 'cane' | 'sedge';
export const VARIANTS = 3;
/** How much of the night's lit edge (voxel.ts `edge`) is for the wild's trees, for its stones (they bar the way: their tops must not sink into the ground), for a tree one can fell, and for a herb (an ore has all of it). Of a low sun's edge they take the square of it (world3d.ts `uShy`). */
export const EDGE_WILD = 0.1, EDGE_STONE = 0.5, EDGE_FELL = 0.5, EDGE_GATHER = 0.8;
/** Which of its variants stands on a tile. */
export const variantAt = (x: number, y: number) => Math.floor(roll(x, y, 77) * VARIANTS);

/** How tall a tree stands beside the others of its kind (its sprite's scale): a wood has old trees and young ones. The mean is TREE_SCALE. */
export const TREE_SCALE = 1.45;
export const treeScaleAt = (x: number, y: number) => TREE_SCALE * (0.8 + 0.4 * roll(x, y, 78));
/** The same for a crystal or a tuft of reeds. */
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
/** A bush takes its land's leaf: a yellower green than any crown under the trees, heather, fen olive. */
const BUSH_LEAF: Partial<Record<LookName, string>> = {
  meadow: '#83993f', heath: '#75596a', marsh: '#5b6b3a', bog: '#5b6b3a', saltflat: '#8f9470', dunes: '#8a8a4a',
  ash: '#6a5a48', cinder: '#6a5a48', tundra: '#6b7a5c',
};
export const bushLeaf = (look: LookName) => BUSH_LEAF[look] ?? '#748f38';

/** A boulder is of its land's stone: pale and cold on snow, dark on ash, sandy by the sea. */
const STONE: Partial<Record<LookName, string>> = {
  snow: '#808995', frost: '#808995', tundra: '#777c74', rock: '#6c6861', beach: '#93866c', dunes: '#97845f', saltflat: '#918c80',
  marsh: '#686a56', bog: '#686a56', ash: '#5c5552', cinder: '#544c4a', slag: '#77645e',
};
export const stoneOf = (look: LookName) => STONE[look] ?? '#6a625c';

/** Lands whose boulders wear a cap of snow. */
const CAPPED: ReadonlySet<LookName> = new Set<LookName>(['snow', 'frost', 'tundra']);
export const cappedIn = (look: LookName) => CAPPED.has(look);

/** How many tiles across a family of one shape is, near enough: boulders, reeds. */
const FAMILY = 4.5, BED = 6;
/** 0..1, slow over the land so that neighbours are alike (`wide` tiles, near enough), but one tile in seven strays. */
const kin = (x: number, y: number, wide: number, seed: number) => (roll(x, y, seed) < 1 / 7 ? roll(x, y, seed + 1) : valueNoise(x / wide, y / wide, 8228 + seed));
/** How big each shape is drawn, at the least and at the most, away from any mountain. */
const BOULDER_SIZE: Readonly<Record<BoulderKind, readonly [number, number]>> = { split: [0.85, 1.15], slab: [0.85, 1.15], stones: [0.85, 1.1] };
/** How much bigger by the tiles to the nearest mountain (0: none near). Never so wide that it covers the way beside it. */
const FALLEN = [1, 1.35, 1.25, 1.12];
/** The boulder of a tile: neighbours are of one family (a slow noise), but one in seven strays; at a mountain's foot (`near`: tiles to it, 0 none within 3) lie the large ones. */
export function boulderOf(x: number, y: number, near = 0): { kind: BoulderKind; size: number } {
  const n = kin(x, y, FAMILY, 83);
  let kind: BoulderKind = n < 0.4 ? 'stones' : n < 0.6 ? 'split' : 'slab';
  if (near && near < 3 && kind === 'stones') kind = roll(x, y, 85) < 0.5 ? 'split' : 'slab';
  const [a, b] = BOULDER_SIZE[kind];
  return { kind, size: (a + (b - a) * roll(x, y, 79)) * FALLEN[near] };
}
/** What stands on a tile of reeds: beds of one kind, the brown-headed ones where the low meet the tall. */
export function reedOf(x: number, y: number): ReedKind {
  const n = kin(x, y, BED, 87);
  return n < 0.42 ? 'sedge' : n < 0.58 ? 'reed' : 'cane';
}
/** Tiles to the nearest rock (1..3) along the eight ways, 0 when there is none. */
export function footOf(rock: (x: number, y: number) => boolean, x: number, y: number): number {
  for (let r = 1; r <= 3; r++) for (let dy = -r; dy <= r; dy += r) for (let dx = -r; dx <= r; dx += r) if ((dx || dy) && rock(x + dx, y + dy)) return r;
  return 0;
}

interface Grid { w: number; h: number; at: string[] }
const blank = (w: number, h: number): Grid => ({ w, h, at: new Array<string>(w * h).fill('.') });
const put = (g: Grid, x: number, y: number, c: string) => { if (x >= 0 && y >= 0 && x < g.w && y < g.h) g.at[y * g.w + x] = c; };
const rowsOf = (g: Grid) => Array.from({ length: g.h }, (_, y) => g.at.slice(y * g.w, (y + 1) * g.w).join(''));

/** The shades of a leaf, from under the crown to where the sun lands. */
const LEAF = 'kdgGL';
/** A mass of leaves: its first and last column, its first and last row. */
type Mass = readonly [x0: number, x1: number, y0: number, y1: number];
/** How far down from its top (or up from its foot) a mass starts, by the columns in from its side: one corner off, then flat. */
const SHOULDER = [2], HEM = [2, 1];
/**
 * Broad masses of leaves, the first ones behind. Each has a flat lit top, a middle and a dark underside, and a dark seam
 * where it lies over another. (The top is the first pixel of its column, all one sees of it from above in 3D: a crown that
 * climbs a pixel every column or two is a sliced loaf there, and each speck of light is a face more to draw.)
 */
function crown(g: Grid, masses: readonly Mass[], seed: number) {
  masses.forEach(([x0, x1, y0, y1], n) => {
    const mine = (x: number, y: number) => { const e = Math.min(x - x0, x1 - x); return e >= 0 && y >= y0 + (SHOULDER[e] ?? 0) && y <= y1 - (HEM[e] ?? 0); };
    for (let y = y0 - 1; y <= y1; y++) for (let x = x0 - 1; x <= x1 + 1; x++) {
      if (!mine(x, y)) {
        if (g.at[y * g.w + x] !== '.' && x >= 0 && x < g.w && y >= 0 && (mine(x - 1, y) || mine(x + 1, y) || mine(x, y + 1))) put(g, x, y, 'k');
        continue;
      }
      const top = !mine(x, y - 1), over = top || !mine(x, y - 2), left = (x - x0) / (x1 - x0), deep = (y - y0) / (y1 - y0);
      const tuft = roll(((x - x0) / 3) | 0, (y - y0) >> 1, seed + n * 7);
      let light = over ? (left < 0.5 ? 4 : 3) : deep < 0.55 ? (left < 0.72 ? 3 : 2) : 2;
      if (!mine(x, y + 1)) light = 0;
      else if (!mine(x, y + 2) || (left > 0.86 && !over)) light = 1;
      else if (!over) light += tuft > 0.86 ? 1 : tuft < 0.14 ? -1 : 0;
      put(g, x, y, LEAF[light]);
    }
  });
}
/** A trunk `w` wide from `y0` down to the ground, lit on its left, its foot spread. */
function trunk(g: Grid, cx: number, y0: number, w: number, foot = 1) {
  for (let y = y0; y < g.h; y++) {
    const more = y >= g.h - 1 ? foot : 0, x0 = Math.round(cx - w / 2) - more, n = w + 2 * more;
    for (let k = 0; k < n; k++) put(g, x0 + k, y, k === 0 ? 'T' : k === n - 1 || y < y0 + 2 ? 's' : 't');
  }
}

/** A conifer's skirts, the lowest last: the row of its ledge, the row of its hem, half its width at each. */
type Skirt = readonly [y0: number, y1: number, top: number, hem: number];
const PINES: readonly (readonly Skirt[])[] = [
  [[0, 6, 0, 2], [5, 11, 1, 5], [10, 17, 3, 8]],
  [[0, 5, 0, 2], [4, 10, 1, 5], [9, 15, 3, 7]],
  [[0, 5, 0, 2], [5, 10, 1, 4], [9, 14, 2, 6], [13, 19, 4, 8]],
];
/** Ironbark's plates: thin, far apart, the bare trunk between them. */
const IRONS: readonly (readonly Skirt[])[] = [
  [[0, 5, 0, 2], [7, 9, 3, 4], [12, 14, 4, 5], [17, 19, 5, 6]],
  [[0, 4, 0, 2], [6, 8, 3, 4], [11, 13, 4, 6]],
  [[0, 6, 0, 2], [8, 10, 3, 4], [13, 15, 3, 5], [18, 20, 5, 6]],
];
/** Skirts on a straight trunk, each over the one below: a lit ledge, a broad face, a dark hem cut in teeth. */
function conifer(v: number, of: readonly Skirt[], tall: number, w: number, thick: number, snow: boolean, toothed: boolean): string[] {
  const g = blank(w, tall), mid = (w - 1) / 2;
  trunk(g, w / 2, 3, thick);
  for (const [y0, y1, top, hem] of [...of].reverse()) for (let y = y0, above = -1; y <= y1; y++) {
    const half = Math.round(top + ((hem - top) * Math.min(1, Math.ceil(((y - y0) * 2) / (y1 - y0)) / 2)));
    for (let dx = -half; dx <= half; dx++) {
      const x = mid + dx, last = y === y1;
      if (last && toothed && (x + v) % 5 === 0) continue;
      const step = Math.abs(dx) > above, lit = y < y0 + 2, side = dx > half * 0.5;
      const light = last ? 0 : y === y1 - 1 ? 1 : lit ? (side ? 2 : 3) : side ? 1 : 2;
      put(g, x, y, snow && (y < y0 + (side ? 1 : 2) || (step && dx < 1)) ? 'W' : LEAF[light]);
    }
    above = half;
  }
  return rowsOf(g);
}

const CROWNS: Readonly<Record<'oak' | 'birch' | 'ash', readonly (readonly Mass[])[]>> = {
  // broad and low: a great top over two shoulders
  oak: [
    [[10, 18, 5, 12], [0, 9, 6, 13], [4, 14, 0, 8]],
    [[0, 8, 5, 12], [8, 18, 7, 14], [4, 13, 0, 9]],
    [[9, 18, 4, 11], [0, 10, 7, 13], [4, 14, 0, 8]],
  ],
  // tall and thin: small ones up a pale stem, now left, now right
  birch: [
    [[4, 10, 0, 6], [1, 7, 6, 11], [8, 14, 9, 14]],
    [[5, 11, 0, 6], [8, 14, 6, 11], [1, 7, 9, 15]],
    [[4, 11, 0, 7], [1, 7, 9, 14], [8, 13, 7, 12]],
  ],
  // a flat roof held high
  ash: [
    [[0, 18, 3, 7], [4, 12, 0, 4]],
    [[0, 18, 2, 6], [8, 16, 0, 4]],
    [[0, 11, 1, 6], [8, 18, 3, 8]],
  ],
};
/** Where an oak in mast hangs its acorns, by twos on the shaded faces: the sign of one that can be felled. */
const ACORNS: readonly (readonly (readonly [x: number, y: number])[])[] = [[[11, 4], [2, 10], [7, 9], [15, 8]], [[6, 5], [2, 9], [11, 10], [15, 11]], [[12, 5], [8, 3], [3, 11], [14, 10]]];
function mast(v: number): string[] {
  const g = { w: 19, h: [18, 19, 18][v], at: leafy('oak', v).join('').split('') };
  for (const [x, y] of ACORNS[v]) for (const [dx, dy, c] of [[0, 0, 'q'], [1, 0, 'q'], [0, 1, 'O'], [1, 1, 'O']] as const) put(g, x + dx, y + dy, c);
  return rowsOf(g);
}
function leafy(kind: 'oak' | 'birch', v: number): string[] {
  const g = kind === 'birch' ? blank(16, [20, 21, 20][v]) : blank(19, [18, 19, 18][v]), mid = g.w / 2;
  trunk(g, mid, 5, kind === 'birch' ? 2 : 4);
  // a birch's bark is banded
  if (kind === 'birch') for (let y = 6 + v; y < g.h - 1; y += 3) put(g, 7 + (y % 2), y, 'k');
  crown(g, CROWNS[kind][v], 60 + v);
  return rowsOf(g);
}
/** Ash: a long bare stem that forks under a flat roof of leaves. */
function ash(v: number): string[] {
  const g = blank(19, [21, 20, 22][v]), fork = [13, 12, 14][v];
  trunk(g, 9.5, fork, 3);
  for (let y = 5; y <= fork; y++) {
    const out = Math.round(((fork - y) * 5) / (fork - 5));
    for (const [x, c, d] of [[9 - out, 'T', 't'], [9 + out, 't', 's']] as const) put(g, x, y, c), put(g, x + 1, y, d);
  }
  crown(g, CROWNS.ash[v], 60 + v);
  return rowsOf(g);
}
/** How far down each of a willow's curtains hangs (0: none there, the stem is seen). */
const CURTAINS: readonly (readonly number[])[] = [[14, 17, 11, 12, 16], [16, 13, 10, 17, 14], [13, 16, 12, 11, 17]];
function willow(v: number): string[] {
  const g = blank(19, 19);
  trunk(g, 9.5, 5, 3);
  crown(g, [[0, 18, 1, 8], [4, 14, 0, 5]], 60 + v);
  // curtains three wide, the light between them
  CURTAINS[v].forEach((foot, i) => {
    for (let y = 6; y <= foot; y++) for (let k = 0; k < 4; k++) {
      const x = i * 4 + k;
      if (x < g.w) put(g, x, y, k === 3 ? (y > 8 ? '.' : 'k') : y >= foot - 1 ? 'd' : k === 0 ? 'G' : k === 1 ? 'g' : 'd');
    }
  });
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

/** Two or three heads side by side with a notch between: a bush stands up from the ground, a crown spreads over it. */
const BUSHES: readonly (readonly Mass[])[] = [
  [[8, 13, 4, 8], [0, 7, 1, 8]],
  [[0, 5, 4, 8], [5, 13, 2, 8]],
  [[0, 5, 3, 8], [9, 13, 5, 8], [4, 10, 1, 8]],
];
/** Sprigs that stand out of them, column and row: without them a bush is a mossy stone. */
const SPRIGS: readonly (readonly (readonly [x: number, y: number])[])[] = [[[2, 0], [3, 0], [6, 0], [10, 3]], [[1, 3], [6, 1], [9, 1], [10, 1]], [[1, 2], [5, 0], [8, 0], [12, 4]]];
function bush(v: number): string[] {
  const g = blank(14, 9);
  crown(g, BUSHES[v], 20 + v);
  for (const [x, y] of SPRIGS[v]) put(g, x, y, 'L');
  return rowsOf(g);
}

/** Where a vein shows on a rock's face: nuggets of three or four pixels. */
const VEINS: readonly (readonly [number, number])[][] = [[[4, 3], [9, 5], [5, 7], [12, 7]], [[6, 3], [11, 4], [3, 6], [8, 7]], [[4, 5], [9, 3], [12, 6], [7, 7]]];
/** A vein's rock, round: faces of one stone, each flat and of one light, the seams between them dark. `vein`: ore shows in it. */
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

/**
 * A hewn block: its outline's corners, clockwise from the top left, the edge between its lit face and its shaded one
 * (across at the top row and at the foot), and how many rows of its top the sky lights. `treads`: its top goes in broad flat
 * steps instead, each from a column on, at a row (a step every few columns is a rib in 3D, and the stone a sliced loaf).
 */
interface Block { at: readonly (readonly [x: number, y: number])[]; edge: readonly [top: number, foot: number]; lit: number; treads?: readonly (readonly [x: number, y: number])[] }
const BOULDERS: Readonly<Record<BoulderKind, { w: number; h: number; of: readonly (readonly Block[])[] }>> = {
  // two shards of one stone, leaning apart, daylight between their heads
  split: { w: 15, h: 17, of: [
    [{ at: [[9.4, 6], [12.4, 7.4], [14.4, 17], [7.4, 17]], edge: [10.8, 11.4], lit: 2 }, { at: [[2.6, 2.4], [5.4, 0], [7.6, 3.4], [8.6, 17], [0.4, 17]], edge: [5.2, 5.6], lit: 3 }],
    [{ at: [[2, 8.6], [4.4, 7], [6.6, 17], [0.4, 17]], edge: [3.6, 3.8], lit: 2 }, { at: [[6.4, 3], [10, 0.2], [12.4, 4.6], [14.6, 17], [5.8, 17]], edge: [9.4, 10.6], lit: 3 }],
    [{ at: [[8.8, 3.6], [11.6, 1.8], [13.4, 6], [14.4, 17], [7.4, 17]], edge: [11, 11.4], lit: 2 }, { at: [[1.4, 6.4], [4.6, 4], [7.2, 6.6], [8.2, 17], [0.4, 17]], edge: [4.6, 5], lit: 2 }],
  ] },
  // a table of stone, tipped: one end up, the other sunk (never a vein's even dome)
  slab: { w: 19, h: 8, of: [
    [{ at: [[0.4, 0], [18.2, 0], [18.4, 8], [0.4, 8]], edge: [13, 13.8], lit: 2, treads: [[0, 4], [6, 2], [12, 0]] }],
    [{ at: [[1.2, 0], [18.4, 0], [18.4, 8], [0.6, 8]], edge: [15, 13], lit: 2, treads: [[0, 0], [7, 2], [13, 4]] }],
    [{ at: [[0.4, 0], [18.2, 0], [18.4, 8], [0.4, 8]], edge: [13.6, 14.2], lit: 2, treads: [[0, 2], [5, 0], [13, 1]] }],
  ] },
  // small ones that came to rest together, ground between them
  stones: { w: 18, h: 9, of: [
    [{ at: [[11, 2.6], [14, 2], [16, 5], [15.6, 7], [10, 7]], edge: [13.4, 13.6], lit: 2 }, { at: [[2.4, 1.6], [6, 0], [9, 2.6], [9.4, 8], [1, 8]], edge: [6, 6.4], lit: 2 }, { at: [[11, 6], [13.6, 6], [14.4, 9], [10.4, 9]], edge: [13, 13], lit: 1 }],
    [{ at: [[1.4, 3.6], [4, 3], [6, 5], [6, 7], [0.4, 7]], edge: [4, 4], lit: 1 }, { at: [[8.6, 1], [12.4, 0], [15.4, 3], [16, 8], [7.4, 8]], edge: [12, 12.6], lit: 2 }, { at: [[3, 6], [5.4, 6], [6.4, 9], [2, 9]], edge: [5, 5], lit: 1 }],
    [{ at: [[7, 1.4], [10, 0.6], [12.4, 3], [12.4, 6], [6, 6]], edge: [10, 10], lit: 2 }, { at: [[1.6, 4], [4.4, 3], [7, 5], [7.4, 9], [0.6, 9]], edge: [4.6, 5], lit: 2 }, { at: [[12.4, 4.6], [15.4, 4], [17.4, 6.6], [17.4, 9], [11, 9]], edge: [15, 15], lit: 2 }],
  ] },
};
const within = (at: Block['at'], x: number, y: number): boolean => at.every(([ax, ay], i) => { const [bx, by] = at[(i + 1) % at.length]; return (bx - ax) * (y - ay) - (by - ay) * (x - ax) >= 0; });
/** A plain boulder, hewn and not beaten round as a vein's rock is: two flat faces and a lit head. `capped`: snow lies on it. */
function boulder(kind: BoulderKind, v: number, capped: boolean): string[] {
  const { w, h, of } = BOULDERS[kind], g = blank(w, h);
  of[v].forEach(({ at, edge, lit, treads }, n) => {
    const y0 = Math.min(...at.map((p) => p[1])), y1 = Math.max(...at.map((p) => p[1])), top = (x: number) => treads?.reduce((t, [from, row]) => (x >= from ? row : t), h) ?? 0;
    const mine = (x: number, y: number) => y >= top(x) && within(at, x + 0.5, y + 0.5);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!mine(x, y)) {
        // a dark join where it lies against the one behind
        if (g.at[y * w + x] !== '.' && (mine(x - 1, y) || mine(x + 1, y) || mine(x, y + 1))) put(g, x, y, 'k');
        continue;
      }
      let over = 1;
      while (over <= lit && mine(x, y - over)) over++;
      const shade = x + 0.5 > edge[0] + ((edge[1] - edge[0]) * (y - y0)) / (y1 - y0), low = y >= y1 - 2;
      // (its marks are chips of a few pixels, not grains: calmer to look at, and a third fewer triangles)
      const chip = roll((x + (y >> 1)) >> 2, y >> 1, 100 + v * 3 + n);
      // (a tread's first row is all one sees of it from above in 3D: plain stone, or a slab outshines the ore; the lit lip is under it)
      put(g, x, y, over <= lit ? (shade || (treads && over === 1) ? 'r' : chip < 0.4 && !treads ? 'H' : 'R') : shade ? (low ? 'k' : 'd') : low || (chip > 0.8 && !treads) ? 'r' : 'R');
    }
  });
  // snow where it can lie: the uppermost of each column, two deep away from the wind
  if (capped) for (let x = 0; x < w; x++) for (let y = 0, n = roll(x, 4, v) < 0.45 ? 2 : 1; y < h - 3 && n; y++) if (g.at[y * w + x] !== '.') (put(g, x, y, 'W'), n--);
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
const lean = (root: number, tip: number, top: number, y: number, foot = 11) => Math.round(root + (tip - root) * ((foot - y) / (foot - top)) ** 2);
function reed(v: number): string[] {
  const g = blank(10, 12);
  REEDS[v].forEach(([root, tip, top, head], n) => {
    for (let y = 11; y >= top; y--) put(g, lean(root, tip, top, y), y, y > 9 ? 'd' : tip < root ? 'G' : n % 2 ? 'g' : 'd');
    if (head) for (let y = top + 1; y < top + 5; y++) put(g, lean(root, tip, top, y), y, 'T'), put(g, lean(root, tip, top, y) + 1, y, 's');
  });
  return rowsOf(g);
}

/** Stalks of cane, the ones behind first: root and tip across, the row of the tip, the row of a leaf (its side by its sign). */
const CANES: readonly (readonly (readonly [root: number, tip: number, top: number, leaf: number])[])[] = [
  [[3, 1, 4, -10], [7, 8, 2, 9], [5, 4, 0, -7]],
  [[4, 2, 2, -8], [6, 7, 0, 7], [7, 9, 6, 11]],
  [[3, 2, 1, -9], [5, 5, 5, 10], [7, 7, 0, 8]],
];
function cane(v: number): string[] {
  const g = blank(12, 16), foot = 15;
  CANES[v].forEach(([root, tip, top, leaf], n) => {
    const at = (y: number) => lean(root, tip, top, y, foot), side = Math.sign(leaf), l = Math.abs(leaf);
    for (let y = foot; y >= top; y--) put(g, at(y), y, y > 12 ? 'd' : n % 2 ? 'g' : 'G');
    for (const [dx, dy, c] of [[1, 0, 'g'], [2, -1, 'G'], [3, -1, 'G']] as const) put(g, at(l) + side * dx, l + dy, c);
    // the plume, blown over to one side
    for (const [dx, dy, c] of [[0, 0, 't'], [0, 1, 'T'], [1, 1, 't'], [0, 2, 'T'], [1, 2, 't'], [1, 3, 'T'], [2, 3, 's'], [2, 4, 's']] as const) put(g, at(top) + dx, top + dy, c);
  });
  return rowsOf(g);
}

/** Blades of sedge, short and spread wide, the ones behind first: root and tip across, the row of the tip. */
const SEDGES: readonly (readonly (readonly [root: number, tip: number, top: number])[])[] = [
  [[5, 0, 3], [7, 12, 2], [6, 3, 0], [6, 9, 1], [5, 1, 5], [7, 11, 5]],
  [[5, 1, 2], [7, 12, 4], [6, 5, 0], [7, 10, 1], [5, 0, 5], [6, 8, 3]],
  [[5, 0, 4], [7, 11, 1], [5, 2, 1], [6, 7, 0], [7, 12, 5], [6, 4, 3]],
];
function sedge(v: number): string[] {
  const g = blank(13, 8);
  SEDGES[v].forEach(([root, tip, top], n) => {
    for (let y = 7; y >= top; y--) {
      // (a blade that lies over runs along its row, up to where the row below left it)
      const x = lean(root, tip, top, y, 7), from = y < 7 ? lean(root, tip, top, y + 1, 7) : x, step = Math.sign(from - x);
      for (let i = x; ; i += step) {
        put(g, i, y, y > 5 ? 'd' : tip < root ? 'G' : n % 2 ? 'g' : 'd');
        if (!step || i + step === from) break;
      }
    }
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

/** The rows of a plant's variant. `more`: a rock's vein shows, a boulder is capped with snow. */
export function grow(kind: PlantKind, v: number, more = false): string[] {
  switch (kind) {
    case 'pine': case 'snowpine': return conifer(v, PINES[v], [21, 19, 23][v], 17, 3, kind === 'snowpine', true);
    case 'iron': return conifer(v, IRONS[v], [23, 20, 24][v], 13, 3, false, false);
    case 'ash': return ash(v);
    case 'willow': return willow(v);
    case 'dead': return bare(v);
    case 'mast': return mast(v);
    case 'bush': return bush(v);
    case 'rock': return rock(v, more);
    case 'split': case 'slab': case 'stones': return boulder(kind, v, more);
    case 'stump': return stump(v);
    case 'rubble': return rubble(v);
    case 'reed': return reed(v);
    case 'cane': return cane(v);
    case 'sedge': return sedge(v);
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
