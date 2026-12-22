/**
 * Thistledown Croft (game/homestead.ts) as pixel-art sprites: its split-rail fence, the gate and its beam, the
 * overgrowth before the claim, the staked-out slots, and each structure at each of its levels. Everything standing is
 * drawn through the renderer's drawSprite (a voxel model in 3D, a crisp sprite in classic 2D); one sprite pixel is
 * 1/16 tile, anchored at the bottom centre. A structure's sprite is its front, extruded back over its slot in 3D
 * (gable ends face the yard, so the extrusion is a roof). The ground (paths, foundations) is static and painted with
 * the terrain.
 */
import { hash2 } from '../core/rng';
import { CROP } from '../data/crops';
import { COOP_SPOT, DECOR_PADS, GARDEN_BEDS, HIVE_SPOT, STRUCT, STRUCTS, UPGRADE, type HomeStructId, type TrophyId } from '../data/homestead';
import { shownCroft } from '../game/croftvisit';
import type { Game } from '../game/game';
import { growthStage } from '../game/farming';
import { GUEST_SPOT, croftGuest, decorSpots, hasUpgrade, mountedTrophies, readyCount } from '../game/homestead';
import { MAT } from '../data/items';
import { CURIO_IDS } from '../data/lore';
import { CROFT_GATE, type CroftSite, type Station } from '../game/world';
import type { VoxelOpts } from './three/voxel';
import { cropSprite, fromMatrix, shade } from './sprites';

const PAL: Record<string, string> = {
  // timber and posts
  W: '#a8804f',
  w: '#7c5a36',
  O: '#7a5634',
  o: '#4e3420',
  L: '#8e6640',
  l: '#5e3e22',
  // roofs: shingle, thatch
  R: '#7c4a32',
  r: '#5a3224',
  T: '#c8a050',
  t: '#957434',
  // stone
  S: '#8e8b84',
  s: '#63605b',
  // door, iron, window
  D: '#5c3b22',
  d: '#3a2414',
  H: '#3a3a40',
  G: '#f2c46a',
  g: '#c8863a',
  // fish and fire
  F: '#d0a47a',
  f: '#8e6648',
  E: '#ff8a3a',
  e: '#ffd56a',
  k: '#2e2622',
  // brambles and thistles
  B: '#47652e',
  b: '#2f4620',
  P: '#a873c8',
  p: '#d4aef0',
  // barn red, braces, hay, string
  K: '#8e3c2a',
  q: '#6a2a1e',
  x: '#eadfc6',
  h: '#dcc472',
  Y: '#e4d6a8',
  // trophies
  M: '#ff5ad8',
  m: '#a02a90',
  A: '#e0a040',
  Z: '#9c9890',
  Q: '#ffd04a',
  V: '#b878ff',
  U: '#4ad0ff',
  // flowers
  C: '#e86a6a',
  c: '#f0d060',
};
/** Gathering 2: each curio's own colour on the shelf (one palette letter per curio, in shelf order; Gathering 3 added the last eight). */
const CURIO_CH = '0123456789aijnuvyzIJNX%&';
CURIO_IDS.forEach((id, i) => (PAL[CURIO_CH[i]] = MAT[id].color));
const spr = (key: string, rows: () => string[]) => fromMatrix(`croft:${key}`, rows, PAL);

type Gr = string[][];
const grid = (w: number, h: number): Gr => Array.from({ length: h }, () => Array<string>(w).fill('.'));
const put = (g: Gr, x: number, y: number, c: string) => {
  if (y >= 0 && y < g.length && x >= 0 && x < g[0].length) g[y][x] = c;
};
const box = (g: Gr, x: number, y: number, w: number, h: number, c: string) => {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(g, x + i, y + j, c);
};
const out = (g: Gr) => g.map((r) => r.join(''));

/**
 * A gable end facing the viewer over the wall: rows [0, rise) of `g`, centred, `w` wide at the eaves. The top two
 * pixels of every column are shingles (seen from above in 3D they make the two roof slopes), the rest gable planks.
 */
function gable(g: Gr, x0: number, w: number, rise: number, roof: string, roofDark: string, wall: string, wallDark: string) {
  const cx = x0 + (w - 1) / 2;
  for (let y = 0; y < rise; y++) {
    const half = ((y + 1) / rise) * (w / 2);
    for (let x = x0; x < x0 + w; x++) {
      const d = Math.abs(x - cx);
      if (d > half) continue;
      const edge = half - d;
      put(g, x, y, edge < 1.2 ? roof : edge < 2.2 ? roofDark : (x - x0) % 4 === 0 ? wallDark : wall);
    }
  }
}

/** Vertical planks over [x0, x0+w) x [y0, y0+h): a seam every 4 px. */
function planks(g: Gr, x0: number, y0: number, w: number, h: number, c = 'W', seam = 'w') {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) put(g, x, y, (x - x0) % 4 === 3 ? seam : c);
}
/** Horizontal logs: 3 px each, a dark seam under every log. */
function logs(g: Gr, x0: number, y0: number, w: number, h: number) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) put(g, x, y, (y - y0) % 3 === 2 ? 'l' : 'L');
  // round log ends on both corners
  for (let y = y0; y < y0 + h; y += 3) {
    put(g, x0, y, 'O');
    put(g, x0 + w - 1, y, 'O');
  }
}
/** Courses of stone. */
function stones(g: Gr, x0: number, y0: number, w: number, h: number) {
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++) {
      const course = (y - y0) % 3 === 2;
      const joint = (x - x0 + ((((y - y0) / 3) | 0) % 2) * 3) % 6 === 5;
      put(g, x, y, course || joint ? 's' : 'S');
    }
}
function door(g: Gr, x: number, y: number, w: number, h: number, dbl = false) {
  box(g, x, y, w, h, 'D');
  for (let j = 0; j < h; j++) ((put(g, x, y + j, 'd')), put(g, x + w - 1, y + j, 'd'));
  for (let i = 0; i < w; i++) put(g, x + i, y, 'd');
  if (dbl) for (let j = 1; j < h; j++) put(g, x + (w >> 1), y + j, 'd');
  else put(g, x + w - 3, y + (h >> 1), 'H');
}
function windowAt(g: Gr, x: number, y: number, w = 5, h = 5) {
  box(g, x, y, w, h, 'g');
  box(g, x + 1, y + 1, w - 2, h - 2, 'G');
  for (let j = 1; j < h - 1; j++) put(g, x + (w >> 1), y + j, 'g');
}

// ------------------------------------------------------------------ the fence

/** A run of split rail across a tile, its post in the middle: `side` -1 rails to the left only, 1 right only. */
export function railRows(side: -1 | 0 | 1 = 0): string[] {
  const g = grid(16, 11);
  const x0 = side === 1 ? 8 : 0;
  const x1 = side === -1 ? 8 : 16;
  for (let x = x0; x < x1; x++) {
    put(g, x, 2, 'W');
    put(g, x, 3, 'w');
    put(g, x, 6, 'W');
    put(g, x, 7, 'w');
  }
  for (let y = 0; y < 11; y++) ((put(g, 7, y, 'O')), put(g, 8, y, 'o'));
  return out(g);
}
/** 3D side runs: the two rails alone, a tile long (turned along the side, between its posts). */
export function bareRailRows(): string[] {
  const g = grid(16, 8);
  for (let x = 0; x < 16; x++) ((put(g, x, 2, 'W')), put(g, x, 3, 'w'), put(g, x, 6, 'W'), put(g, x, 7, 'w'));
  return out(g);
}
/** A fence post alone. */
export function postRows(): string[] {
  const g = grid(2, 11);
  for (let y = 0; y < 11; y++) ((put(g, 0, y, 'O')), put(g, 1, y, 'o'));
  return out(g);
}
/** Classic 2D: a side run seen from above (the rails a stripe up to the next post). */
export function sideRows(): string[] {
  const g = grid(4, 27);
  for (let y = 0; y < 17; y++) ((put(g, 1, y, 'W')), put(g, 2, y, 'w'));
  for (let y = 16; y < 27; y++) ((put(g, 1, y, 'O')), put(g, 2, y, 'o'));
  return out(g);
}
/** A gatepost: thicker and taller than the fence posts. */
export function gatepostRows(): string[] {
  const g = grid(5, 18);
  for (let y = 0; y < 18; y++) ((put(g, 1, y, 'O')), put(g, 2, y, 'O'), put(g, 3, y, 'o'));
  for (let x = 0; x < 5; x++) put(g, x, 0, 'o');
  return out(g);
}
/** The beam over the gate, from one gatepost to the other (4 tiles), a board with a thistle hanging under it. */
export function beamRows(claimed: boolean): string[] {
  const W = 66;
  const g = grid(W, 18);
  for (let x = 0; x < W; x++) ((put(g, x, 0, 'W')), put(g, x, 1, 'w'));
  const bx = (W >> 1) - 9;
  // two short chains and the board
  for (const cx of [bx + 3, bx + 14]) ((put(g, cx, 2, 'H')), put(g, cx, 3, 'H'));
  box(g, bx, 4, 18, 7, 'w');
  box(g, bx + 1, 5, 16, 5, claimed ? 'W' : 'w');
  // a thistle burnt into it (once claimed, bright)
  put(g, bx + 8, 6, claimed ? 'P' : 'b');
  put(g, bx + 9, 6, claimed ? 'p' : 'b');
  put(g, bx + 8, 7, 'B');
  put(g, bx + 9, 7, 'B');
  put(g, bx + 8, 8, 'b');
  return out(g);
}

// ------------------------------------------------------------------ before the claim, and empty slots

/** A bramble tangle with thistle heads (two shapes). */
export function brambleRows(v: number): string[] {
  const g = grid(14, 10);
  for (let y = 0; y < 10; y++)
    for (let x = 0; x < 14; x++) {
      const dx = (x - 6.5) / 7;
      const dy = (y - 6) / 5.5;
      if (dx * dx + dy * dy > 1) continue;
      const n = hash2(x, y, 31 + v);
      put(g, x, y, n < 0.3 ? 'b' : 'B');
    }
  for (const [x, y] of v ? [[3, 2], [9, 1], [11, 4]] : [[2, 3], [7, 1], [10, 3]]) {
    put(g, x, y, 'P');
    put(g, x + 1, y, 'p');
    put(g, x, y + 1, 'b');
  }
  return out(g);
}
/** A thicket filling a slot (before the claim): a wider tangle, a slot wide. */
export function thicketRows(w: number): string[] {
  const W = w * 16;
  const g = grid(W, 13);
  for (let y = 0; y < 13; y++)
    for (let x = 0; x < W; x++) {
      const top = 3 + Math.round(2.5 * Math.sin(x * 0.55) + 1.5 * Math.sin(x * 1.3));
      if (y < top || x < 1 || x > W - 2) continue;
      put(g, x, y, hash2(x, y, 57) < 0.32 ? 'b' : 'B');
    }
  for (let x = 3; x < W - 3; x += 5) {
    const y = 3 + Math.round(2.5 * Math.sin(x * 0.55) + 1.5 * Math.sin(x * 1.3));
    put(g, x, y - 1, 'P');
    put(g, x + 1, y - 1, 'p');
  }
  return out(g);
}
/** The claim-stake by the gate: a post and a weathered board. */
export function stakeSignRows(): string[] {
  const g = grid(12, 17);
  for (let y = 4; y < 17; y++) ((put(g, 5, y, 'O')), put(g, 6, y, 'o'));
  box(g, 0, 0, 12, 8, 'w');
  box(g, 1, 1, 10, 6, 'W');
  // a red claim mark and a few lines of writing
  box(g, 2, 2, 2, 2, 'K');
  for (let x = 5; x < 10; x++) ((put(g, x, 2, 'w')), put(g, x, 4, 'w'));
  return out(g);
}
/** A slot staked out for building: two pegs and the string between them, `w` tiles wide (front or back edge). */
export function pegRows(w: number): string[] {
  const W = w * 16 - 2;
  const g = grid(W, 6);
  for (let x = 1; x < W - 1; x++) put(g, x, 1, 'Y');
  for (const x of [0, W - 1]) for (let y = 0; y < 6; y++) put(g, x, y, y === 0 ? 'x' : 'O');
  return out(g);
}
/** A small stack of planks waiting on a staked slot. */
export function lumberRows(): string[] {
  const g = grid(14, 6);
  for (let y = 0; y < 6; y++) for (let x = (y < 2 ? 3 : y < 4 ? 1 : 0); x < (y < 2 ? 11 : y < 4 ? 13 : 14); x++) put(g, x, y, y % 2 ? 'w' : 'W');
  return out(g);
}
/**
 * Homestead 2: the gate stall, a plank table under a little thatch awning on two posts, a basket on it (heaped with
 * produce `J`/`j` when stocked) and an honesty box for the coin.
 */
export function stallRows(stocked: boolean): string[] {
  const g = grid(20, 20);
  // the awning: thatch, sloping a little to the front
  box(g, 0, 0, 20, 2, 'T');
  for (let x = 0; x < 20; x++) put(g, x, 2, x % 3 === 1 ? 'T' : 't');
  // posts
  for (let y = 3; y < 20; y++) ((put(g, 1, y, 'O')), put(g, 18, y, 'o'));
  // the table top and its front board
  box(g, 1, 12, 18, 1, 'W');
  planks(g, 2, 13, 16, 3);
  for (const x of [3, 16]) for (let y = 16; y < 20; y++) put(g, x, y, 'o');
  // the basket
  box(g, 3, 9, 8, 3, 'h');
  for (let x = 3; x < 11; x += 2) put(g, x, 10, 't');
  if (stocked)
    for (let x = 4; x < 10; x++) {
      put(g, x, 8, (x & 1) === 0 ? 'J' : 'j');
      if (x > 4 && x < 9) put(g, x, 7, (x & 1) === 1 ? 'J' : 'j');
    }
  // the honesty box, a coin slot on its lid
  box(g, 13, 8, 4, 4, 'D');
  put(g, 14, 8, 'd');
  put(g, 15, 8, 'd');
  put(g, 14, 10, 'Q');
  return out(g);
}

/**
 * Homestead 3: the beehive, a coiled straw skep on a little plank stand, its dark doorway low on the front, a honey
 * drip under it when combs wait, and a few bees (`k` bodies, `x` wings) that shift between the two frames.
 */
export function hiveRows(honey: boolean, frame: number): string[] {
  const g = grid(14, 18);
  // the skep: a dome of straw coils (alternating light and dark bands), widest at the bottom
  const rows = [3, 5, 7, 8, 9, 9, 10, 10];
  rows.forEach((w, i) => {
    const y = 4 + i;
    const x0 = 7 - (w >> 1);
    for (let x = x0; x < x0 + w; x++) put(g, x, y, i % 2 ? 't' : 'T');
    put(g, x0, y, 't');
  });
  put(g, 7, 3, 't');
  // the doorway and the bees' landing board
  box(g, 6, 10, 2, 2, 'k');
  box(g, 4, 12, 7, 1, 'W');
  // the stand: a plank top on two legs
  box(g, 2, 12, 11, 1, 'W');
  box(g, 2, 13, 11, 1, 'w');
  for (const x of [3, 11]) for (let y = 14; y < 18; y++) put(g, x, y, 'o');
  if (honey) ((put(g, 8, 13, 'Q')), put(g, 8, 14, 'A'));
  // the bees
  const bees = frame & 1 ? [[1, 2], [12, 5], [10, 1]] : [[2, 4], [11, 2], [4, 0]];
  for (const [x, y] of bees) ((put(g, x, y, 'k')), put(g, x, y - 1, 'x'));
  return out(g);
}

/**
 * Homestead 4: the hen coop, a plank house on short legs with a pitched straw roof, a round pop-hole and a ramp down
 * to the ground; a hen pecks in front (two frames), and eggs show in the straw at the door when some wait.
 */
export function coopRows(eggs: boolean, frame: number): string[] {
  const g = grid(18, 18);
  // the roof: straw thatch, pitched
  for (let i = 0; i < 5; i++) {
    const x0 = 7 - i * 2;
    box(g, Math.max(1, x0), 1 + i, Math.min(16, 4 + i * 4), 1, i % 2 ? 't' : 'T');
  }
  // the house: plank walls with darker seams, on legs
  box(g, 2, 6, 14, 6, 'W');
  for (const x of [5, 9, 13]) for (let y = 6; y < 12; y++) put(g, x, y, 'w');
  // the pop-hole, and the ramp down to the yard
  box(g, 7, 8, 3, 3, 'k');
  for (let i = 0; i < 4; i++) put(g, 9 + i, 12 + i, 'O');
  for (const x of [3, 14]) for (let y = 12; y < 16; y++) put(g, x, y, 'o');
  if (eggs) ((put(g, 7, 10, 'x')), put(g, 9, 10, 'Y'));
  // a hen pecking in front: body, red comb, yellow beak
  const hx = frame & 1 ? 4 : 5;
  const hy = frame & 1 ? 15 : 14;
  box(g, hx, hy, 3, 2, 'x');
  put(g, hx + 3, hy - 1, 'x');
  put(g, hx + 3, hy - 2, 'C');
  put(g, hx + 4, hy - 1, 'c');
  put(g, hx + 1, hy + 2, 'c');
  return out(g);
}

/** Homestead 3: a guest's blanket and pack, rolled out in front of the cottage for the night (seen from the front). */
export function bedrollRows(): string[] {
  const g = grid(16, 4);
  box(g, 0, 1, 13, 3, 'K');
  for (let x = 0; x < 13; x += 3) put(g, x, 2, 'q');
  box(g, 0, 0, 4, 2, 'x');
  box(g, 13, 1, 3, 3, 'L');
  put(g, 14, 1, 'l');
  return out(g);
}

/** Split logs stacked by the cottage, a chopping block and its axe. */
export function woodpileRows(): string[] {
  const g = grid(15, 10);
  for (let r = 0; r < 3; r++)
    for (let i = 0; i < 3 - (r === 0 ? 1 : 0); i++) {
      const x = 1 + i * 4 + (r === 0 ? 2 : 0);
      const y = 7 - r * 3;
      box(g, x, y, 4, 3, 'L');
      put(g, x + 1, y + 1, 'h');
      put(g, x + 2, y + 1, 'l');
    }
  box(g, 12, 6, 3, 4, 'O');
  put(g, 13, 5, 'H');
  put(g, 13, 4, 'H');
  put(g, 14, 4, 'S');
  return out(g);
}

// ------------------------------------------------------------------ Homestead 5: decorations and croft upgrades

/** Their own palette (the croft's, plus a few symbols: the croft's letters are all taken by the trophies and curios). */
const DPAL: Record<string, string> = {
  ...PAL,
  '@': '#b09868', // sacking
  $: '#86704a',
  '+': '#e6cfa4', // hen feather, light and dark bars
  '=': '#9a6a40',
  '!': '#f2d36b', // dawnpetal
  '?': '#fff2b8',
  '~': '#5aa0d8', // water
  '^': '#b8e4ff',
  '*': '#fff4c0', // a candle flame
  ',': '#8a8470', // unlit glass
  ';': '#6a4a30', // a wren
  '<': '#c9a0ff', // a warden splinter, and its glint
  '>': '#efe0ff',
  '{': '#2c4a2a', // the shade's dark ivy
};
const dspr = (key: string, rows: () => string[]) => fromMatrix(`croft:dec:${key}`, rows, DPAL);

/** The Dawnpetal Tub: half a staved barrel, iron-hooped, heaped with dawnpetals. */
export function tubRows(): string[] {
  const g = grid(12, 13);
  for (let y = 6; y < 13; y++) for (let x = y < 8 ? 0 : 1; x < (y < 8 ? 12 : 11); x++) put(g, x, y, x % 3 === 2 ? 'l' : 'L');
  // two iron hoops
  for (let x = 0; x < 12; x++) put(g, x, 7, 'H');
  for (let x = 1; x < 11; x++) put(g, x, 11, 'H');
  box(g, 1, 6, 10, 1, 'd');
  // leaves and flowers heaped over the rim
  for (const [x, y] of [[2, 4], [4, 3], [7, 3], [9, 4], [3, 5], [6, 5], [8, 5], [1, 5], [10, 5]] as const) ((put(g, x, y, 'B')), put(g, x, y + 1, 'b'));
  // the dawnpetals: yellow heads with a dark eye, a few catching the light
  [[2, 2], [5, 1], [8, 1], [10, 3], [3, 4], [6, 3], [9, 4], [0, 4]].forEach(([x, y], i) => {
    put(g, x, y, '!');
    put(g, x + 1, y, i % 3 ? 'g' : '!');
    put(g, x, y - 1, i % 3 ? '!' : '?');
    put(g, x + 1, y - 1, '!');
  });
  return out(g);
}

/** The Rag Warden: a scarecrow of sacking on a split pole, arms on a crossbar, a crest of hen feathers in its hat. */
export function wardenRows(): string[] {
  const g = grid(16, 27);
  for (let y = 9; y < 27; y++) ((put(g, 7, y, 'O')), put(g, 8, y, 'o'));
  for (let x = 1; x < 15; x++) put(g, x, 12, 'W');
  // the coat: sacking over the pole, a ragged hem, sleeves hanging off the crossbar
  for (let y = 11; y < 21; y++) for (let x = 4; x < 12; x++) put(g, x, y, (x + y) % 5 ? '@' : '$');
  for (let x = 4; x < 12; x += 2) put(g, x, 21, '@');
  for (const x0 of [1, 12]) for (let y = 13; y < 16; y++) for (let x = x0; x < x0 + 3; x++) put(g, x, y, y === 15 && (x & 1) ? 'h' : '$');
  box(g, 6, 13, 4, 1, 'H'); // a rope belt
  put(g, 6, 14, 'h');
  // the head: a stuffed sack, stitched eyes and mouth, straw at the neck
  box(g, 5, 4, 6, 6, '@');
  put(g, 6, 6, 'k');
  put(g, 9, 6, 'k');
  for (let x = 6; x < 10; x++) put(g, x, 8, x & 1 ? 'k' : '$');
  for (let x = 5; x < 11; x += 2) put(g, x, 10, 'h');
  // the hat: a wide brim, a crown, and the feather crest stuck in its band
  for (let x = 3; x < 13; x++) put(g, x, 4, 'd');
  box(g, 5, 1, 6, 3, 'D');
  for (let x = 5; x < 11; x++) put(g, x, 3, 'K');
  for (let i = 0; i < 4; i++) ((put(g, 10 + (i >> 1), 3 - i, i & 1 ? '=' : '+')), put(g, 11 + (i >> 1), 3 - i, '+'));
  put(g, 12, 0, '=');
  return out(g);
}

/** The Feather Whirligig: a hub on a tall pole, four vanes fletched with hen feathers (two frames: a quarter turn apart). */
export function whirligigRows(frame: number): string[] {
  const g = grid(15, 30);
  for (let y = 9; y < 30; y++) ((put(g, 7, y, 'O')), y % 6 === 0 && put(g, 6, y, 'o'));
  box(g, 6, 6, 3, 3, 'H');
  put(g, 7, 7, 'G');
  const vane = (x: number, y: number, dx: number, dy: number) => {
    for (let k = 1; k <= 5; k++) {
      const px = x + dx * k;
      const py = y + dy * k;
      put(g, px, py, k % 2 ? '+' : '=');
      // the feather's breadth, on one side of its shaft
      put(g, px + (dy ? 1 : 0), py + (dx ? 1 : 0), k > 1 ? '+' : '=');
    }
  };
  if (frame & 1) {
    vane(7, 7, -1, -1);
    vane(7, 7, 1, -1);
    vane(7, 7, -1, 1);
    vane(7, 7, 1, 1);
  } else {
    vane(7, 7, -1, 0);
    vane(7, 7, 1, 0);
    vane(7, 7, 0, -1);
    vane(7, 7, 0, 1);
  }
  return out(g);
}

/** The Waxlight Post: an oak post, an iron arm, a lantern hung from it with a beeswax candle (lit after dusk). */
export function lanternRows(lit: boolean): string[] {
  const g = grid(12, 30);
  for (let y = 4; y < 30; y++) ((put(g, 2, y, 'L')), put(g, 3, y, 'l'));
  box(g, 1, 3, 4, 1, 'O');
  for (let x = 3; x < 10; x++) put(g, x, 5, 'H');
  put(g, 8, 6, 'H');
  // the lantern: an iron frame, a little roof, glass round the candle
  box(g, 6, 7, 5, 1, 'H');
  box(g, 6, 8, 5, 7, 'H');
  box(g, 7, 9, 3, 5, lit ? 'G' : ',');
  put(g, 8, 12, 'x');
  put(g, 8, 13, 'x');
  if (lit) ((put(g, 8, 10, '*')), put(g, 8, 11, 'e'));
  box(g, 7, 15, 3, 1, 'H');
  return out(g);
}

/** The Wren Basin: a dressed-stone bowl of rainwater on a pedestal, a wren on its rim. */
export function basinRows(): string[] {
  const g = grid(16, 15);
  box(g, 4, 13, 8, 2, 'S');
  for (let x = 4; x < 12; x += 3) put(g, x, 14, 's');
  stones(g, 6, 8, 4, 5);
  for (let x = 1; x < 15; x++) put(g, x, 4, 'S');
  for (let x = 1; x < 15; x++) put(g, x, 5, x < 2 || x > 12 ? 'S' : x % 5 === 1 ? '^' : '~');
  for (let x = 2; x < 14; x++) put(g, x, 6, 's');
  for (let x = 4; x < 12; x++) put(g, x, 7, 's');
  // the wren: cocked tail, round brown body, a dark beak
  box(g, 11, 2, 3, 2, ';');
  put(g, 14, 1, ';');
  put(g, 14, 0, ';');
  put(g, 10, 2, 'k');
  put(g, 12, 2, 'h');
  return out(g);
}

/** A run of wattle hurdle (the hen run's sides): two stakes and withies woven between them, a tile long. */
export function wattleRows(): string[] {
  const g = grid(16, 7);
  for (let y = 1; y < 7; y++) for (let x = 1; x < 15; x++) put(g, x, y, (x + y * 2) % 4 < 2 ? 'L' : 'l');
  for (let y = 0; y < 7; y++) ((put(g, 0, y, 'O')), put(g, 15, y, 'o'));
  return out(g);
}

/** A speckled hen, pecking (two frames). */
export function henRows(frame: number): string[] {
  const g = grid(8, 6);
  const down = frame & 1;
  box(g, 0, 2, 5, 3, 'x');
  put(g, 1, 3, 'Y');
  put(g, 3, 2, 'Y');
  put(g, 0, 1, 'x');
  box(g, 5, down ? 3 : 1, 2, 2, 'x');
  put(g, 5, down ? 2 : 0, 'C');
  put(g, 7, down ? 4 : 2, 'c');
  put(g, 2, 5, 'c');
  put(g, 4, 5, 'c');
  return out(g);
}

/** The Rain Cistern: a round tank of dressed stone, a plank lid, the down-pipe from the roofs and a spout at the front. */
export function cisternRows(): string[] {
  const g = grid(16, 18);
  stones(g, 1, 7, 14, 11);
  for (let x = 0; x < 16; x++) put(g, x, 7, 's');
  box(g, 2, 5, 12, 2, 'W');
  for (let x = 2; x < 14; x += 4) put(g, x, 5, 'w');
  // the down-pipe from the roofs into the lid
  for (let y = 0; y < 6; y++) put(g, 12, y, 'w');
  for (let x = 12; x < 16; x++) put(g, x, 0, 'w');
  // the spout and a drip
  box(g, 7, 12, 3, 1, 'H');
  put(g, 9, 13, '~');
  put(g, 9, 15, '^');
  return out(g);
}

/** The Shade Cover: two weathered ash posts, a hooped slat awning hung with sacking, dark ivy trailing off it, a warden splinter on each post. */
export function shadeCoverRows(): string[] {
  const g = grid(18, 16);
  // the posts
  for (let y = 3; y < 16; y++) for (const px of [1, 15]) ((put(g, px, y, 'O')), put(g, px + 1, y, 'o'));
  // the ash hoop, low in the middle of each side, and the slats across it
  for (let x = 0; x < 18; x++) {
    const top = x < 3 || x > 14 ? 2 : 1;
    put(g, x, top, 'L');
    put(g, x, top + 1, 'l');
    for (let y = top + 2; y < 6; y++) put(g, x, y, x % 3 === 0 ? 'l' : (x + y) % 5 ? '@' : '$');
  }
  for (let x = 0; x < 18; x++) put(g, x, 0, x > 2 && x < 15 ? (x % 2 ? 'w' : '.') : '.');
  // the ragged hem and ivy hanging off it
  for (let x = 1; x < 17; x += 2) put(g, x, 6, '$');
  for (const [x, len] of [[3, 3], [6, 2], [9, 4], [12, 2], [14, 3]] as const)
    for (let y = 6; y < 6 + len; y++) put(g, x, y, y === 6 + len - 1 ? 'B' : '{');
  for (const [x, y] of [[4, 7], [10, 8], [8, 6], [13, 7]] as const) put(g, x, y, 'b');
  // a warden splinter lashed to the head of each post
  for (const px of [1, 16]) ((put(g, px, 7, '<')), put(g, px, 8, '>'), put(g, px, 9, '<'));
  return out(g);
}

export const tubSprite = () => dspr('tub', tubRows);
export const shadeCoverSprite = () => dspr('shadecover', shadeCoverRows);
export const wardenSprite = () => dspr('warden', wardenRows);
export const whirligigSprite = (f: number) => dspr(`whirl:${f & 1}`, () => whirligigRows(f & 1));
export const lanternSprite = (lit: boolean) => dspr(`lantern:${+lit}`, () => lanternRows(lit));
export const basinSprite = () => dspr('basin', basinRows);
export const wattleSprite = () => dspr('wattle', wattleRows);
export const henSprite = (f: number) => dspr(`hen:${f & 1}`, () => henRows(f & 1));
export const cisternSprite = () => dspr('cistern', cisternRows);
/** A decoration's sprite and its voxel depth (frame: the whirligig's turn; lit: the lantern after dusk). */
export function decorSprite(id: string, frame: number, lit: boolean): { spr: HTMLCanvasElement; vox: VoxelOpts } | null {
  switch (id) {
    case 'tub':
      return { spr: tubSprite(), vox: { maxHalf: 5 } };
    case 'warden':
      return { spr: wardenSprite(), vox: { maxHalf: 2 } };
    case 'whirligig':
      return { spr: whirligigSprite(frame), vox: { maxHalf: 1, flat: true } };
    case 'lantern':
      return { spr: lanternSprite(lit), vox: { maxHalf: 2 } };
    case 'basin':
      return { spr: basinSprite(), vox: { maxHalf: 6 } };
  }
  return null;
}

// ------------------------------------------------------------------ the storehouse

export function storehouseRows(lv: number): string[] {
  if (lv === 1) {
    // Timber Shed: a lean-to on four posts, crates and a sack under it
    const g = grid(32, 24);
    for (let x = 0; x < 32; x++) {
      const y = Math.round((x / 31) * 5);
      put(g, x, y, 'R');
      put(g, x, y + 1, 'r');
    }
    for (let y = 2; y < 24; y++) for (const px of [1, 30]) if (y > Math.round((px / 31) * 5) + 1) ((put(g, px, y, 'O')), put(g, px + 1, y, 'o'));
    for (let x = 3; x < 30; x++) for (let y = Math.round((x / 31) * 5) + 2; y < 23; y++) put(g, x, y, (x % 4 === 0 ? 'l' : 'w'));
    // crates, a sack, a stack of planks
    for (const [cx, cy] of [[4, 15], [10, 15], [7, 9]] as const) {
      box(g, cx, cy, 6, 6, 'W');
      for (let i = 0; i < 6; i++) ((put(g, cx + i, cy + i, 'o')), put(g, cx + 5 - i, cy + i, 'o'));
    }
    box(g, 19, 16, 6, 5, 'h');
    put(g, 21, 15, 'h');
    put(g, 22, 15, 't');
    for (let y = 18; y < 23; y++) for (let x = 25; x < 29; x++) put(g, x, y, y % 2 ? 'w' : 'W');
    for (let x = 0; x < 32; x++) put(g, x, 23, 'o');
    return out(g);
  }
  if (lv === 2) {
    // Storehouse: plank walls under a gable, a double door, a stone footing
    const g = grid(32, 34);
    gable(g, 0, 32, 10, 'R', 'r', 'W', 'w');
    planks(g, 1, 10, 30, 24);
    for (let x = 0; x < 32; x++) put(g, x, 10, 'r');
    door(g, 10, 18, 12, 14, true);
    box(g, 14, 4, 4, 3, 'd');
    stones(g, 0, 32, 32, 2);
    return out(g);
  }
  // Great Barn: a gambrel roof over red walls, braced doors and a hay loft
  const g = grid(32, 42);
  for (let y = 0; y < 16; y++) {
    const half = y < 6 ? 6 + y * 1.4 : 14.4 + (y - 6) * 0.17;
    for (let x = 0; x < 32; x++) {
      const d = Math.abs(x - 15.5);
      if (d > half) continue;
      const e = half - d;
      put(g, x, y, e < 1.2 ? 'R' : e < 2.2 ? 'r' : (x % 4 === 0 ? 'q' : 'K'));
    }
  }
  for (let y = 16; y < 40; y++) for (let x = 1; x < 31; x++) put(g, x, y, x % 4 === 0 ? 'q' : 'K');
  for (let x = 0; x < 32; x++) put(g, x, 16, 'x');
  // the loft door with hay spilling out
  box(g, 12, 6, 8, 7, 'x');
  box(g, 13, 7, 6, 6, 'h');
  put(g, 14, 13, 'h');
  put(g, 17, 13, 'h');
  // big braced double door
  box(g, 8, 22, 16, 18, 'x');
  box(g, 9, 23, 14, 17, 'K');
  for (let i = 0; i < 17; i++) {
    put(g, 9 + Math.round((i * 6) / 16), 23 + i, 'x');
    put(g, 15 - Math.round((i * 6) / 16), 23 + i, 'x');
    put(g, 16 + Math.round((i * 6) / 16), 23 + i, 'x');
    put(g, 22 - Math.round((i * 6) / 16), 23 + i, 'x');
  }
  for (let y = 23; y < 40; y++) put(g, 15, y, 'x'), put(g, 16, y, 'x');
  stones(g, 0, 40, 32, 2);
  return out(g);
}

// ------------------------------------------------------------------ the cottage

export function cottageRows(lv: number): string[] {
  if (lv === 1) {
    // Lean-to: a thatched slope on two poles over a bedroll (the fire ring stands in front: fireRows)
    const g = grid(40, 20);
    for (let x = 0; x < 40; x++) {
      const y = Math.round(((39 - x) / 39) * 9);
      for (let k = 0; k < 3; k++) put(g, x, y + k, k === 2 ? 't' : (x + k) % 3 ? 'T' : 't');
    }
    for (const px of [2, 36]) for (let y = Math.round(((39 - px) / 39) * 9) + 3; y < 20; y++) ((put(g, px, y, 'O')), put(g, px + 1, y, 'o'));
    for (let x = 4; x < 36; x++) for (let y = Math.round(((39 - x) / 39) * 9) + 3; y < 19; y++) put(g, x, y, y % 3 ? 'w' : 'l');
    // a bedroll and a pack
    box(g, 8, 15, 16, 4, 'K');
    box(g, 8, 15, 4, 4, 'x');
    box(g, 27, 13, 6, 6, 'L');
    put(g, 29, 12, 'l');
    for (let x = 0; x < 40; x++) put(g, x, 19, 'o');
    return out(g);
  }
  if (lv === 2) {
    // Log Cabin: logs under a shingled gable, a door, two windows and a stone chimney on the right
    const g = grid(48, 38);
    gable(g, 0, 48, 13, 'R', 'r', 'W', 'w');
    logs(g, 1, 13, 46, 25);
    for (let x = 0; x < 48; x++) put(g, x, 13, 'r');
    door(g, 20, 24, 8, 14);
    windowAt(g, 7, 20, 7, 6);
    windowAt(g, 34, 20, 7, 6);
    // the chimney rises beside the gable
    stones(g, 40, 2, 5, 11);
    for (let x = 39; x < 46; x++) put(g, x, 1, 's');
    stones(g, 0, 36, 48, 2);
    return out(g);
  }
  // Hearthstone Cottage: a stone ground floor, a timber-framed gable, a tall chimney, flower boxes
  const g = grid(48, 46);
  gable(g, 0, 48, 20, 'R', 'r', 'W', 'w');
  // timber framing in the gable
  for (let y = 8; y < 20; y++) put(g, 23, y, 'd'), put(g, 24, y, 'd');
  for (let x = 12; x < 36; x++) put(g, x, 14, 'd');
  windowAt(g, 21, 9, 6, 5);
  stones(g, 1, 20, 46, 26);
  for (let x = 0; x < 48; x++) put(g, x, 20, 'r');
  door(g, 20, 31, 8, 15);
  box(g, 19, 30, 10, 1, 'S');
  windowAt(g, 6, 27, 8, 7);
  windowAt(g, 34, 27, 8, 7);
  // flower boxes under the windows
  for (const x0 of [5, 33]) {
    box(g, x0, 34, 10, 2, 'w');
    for (let i = 0; i < 10; i += 2) put(g, x0 + i, 33, i % 4 ? 'C' : 'c');
  }
  // the hearthstone chimney, tall on the left
  stones(g, 4, 0, 6, 20);
  for (let x = 3; x < 11; x++) put(g, x, 0, 's');
  return out(g);
}
/** The cottage's fire ring (the lean-to's hearth), in two flicker frames. */
export function fireRows(frame: number): string[] {
  const g = grid(16, 10);
  for (const x of [1, 3, 5, 10, 12, 14]) box(g, x, 7, 2, 2, (x + frame) % 3 ? 'S' : 's');
  box(g, 0, 9, 16, 1, 's');
  box(g, 5, 7, 6, 2, 'k');
  // the flames
  const f = frame % 2;
  const tips = f ? [[6, 4], [8, 2], [10, 5]] : [[6, 3], [8, 4], [9, 1]];
  for (const [x, y] of tips) for (let j = y; j < 8; j++) put(g, x, j, j < y + 2 ? 'e' : 'E');
  put(g, 7, 6, 'E');
  put(g, 9, 6, 'e');
  return out(g);
}

// ------------------------------------------------------------------ the smokehouse

/** A fish hanging by its tail (3 x 6), into rows `g` at (x, y). */
function fish(g: Gr, x: number, y: number) {
  put(g, x + 1, y, 'H');
  box(g, x, y + 1, 3, 1, 'f');
  box(g, x, y + 2, 3, 3, 'F');
  put(g, x + 1, y + 5, 'f');
}

export function smokehouseRows(lv: number, stocked: boolean, frame = 0): string[] {
  if (lv === 1) {
    // Drying Rack: two A-frames, a pole across, fish hung over a low smoky fire
    const g = grid(32, 22);
    for (let y = 1; y < 22; y++) {
      const k = Math.round((y / 21) * 4);
      for (const cx of [4, 27]) ((put(g, cx - k, y, 'O')), put(g, cx + k, y, 'o'));
    }
    for (let x = 1; x < 31; x++) put(g, x, 2, 'W');
    if (stocked) for (let x = 7; x < 25; x += 4) fish(g, x, 3);
    box(g, 9, 18, 14, 2, 'k');
    for (const [x, y] of frame % 2 ? [[11, 16], [15, 17], [19, 15]] : [[12, 17], [16, 15], [20, 16]]) ((put(g, x, y, 'E')), put(g, x, y + 1, 'E'), put(g, x + 1, y + 1, 'e'));
    for (let x = 8; x < 24; x += 3) put(g, x, 20, 'S');
    return out(g);
  }
  if (lv === 2) {
    // Smoke Shed: a plank shed, a vent in the gable, a hatch showing the fish inside
    const g = grid(32, 30);
    gable(g, 0, 32, 9, 'R', 'r', 'W', 'w');
    box(g, 14, 2, 4, 3, 'k');
    planks(g, 1, 9, 30, 21, 'W', 'w');
    for (let x = 0; x < 32; x++) put(g, x, 9, 'r');
    // the hatch
    box(g, 6, 12, 20, 9, 'd');
    box(g, 7, 13, 18, 7, 'k');
    if (stocked) for (let x = 8; x < 24; x += 4) fish(g, x, 13);
    door(g, 12, 22, 8, 8);
    stones(g, 0, 28, 32, 2);
    return out(g);
  }
  // Smokehouse: stone below, planks above, a tall chimney at the back
  const g = grid(32, 38);
  stones(g, 13, 0, 6, 10);
  for (let x = 12; x < 20; x++) put(g, x, 0, 's');
  const roof = grid(32, 12);
  gable(roof, 0, 32, 12, 'R', 'r', 'W', 'w');
  for (let y = 0; y < 12; y++) for (let x = 0; x < 32; x++) if (roof[y][x] !== '.') put(g, x, y + 6, roof[y][x]);
  planks(g, 1, 18, 30, 8, 'W', 'w');
  stones(g, 1, 26, 30, 12);
  for (let x = 0; x < 32; x++) put(g, x, 18, 'r');
  // the smoking-room window and an iron-bound door
  box(g, 5, 19, 9, 6, 'd');
  box(g, 6, 20, 7, 4, 'k');
  if (stocked) for (let x = 6; x < 12; x += 4) fish(g, x, 19);
  door(g, 18, 26, 9, 12);
  for (let y = 28; y < 38; y += 4) for (let x = 18; x < 27; x++) put(g, x, y, 'H');
  return out(g);
}

// ------------------------------------------------------------------ the trophy wall

const ICON: Record<TrophyId, string[]> = {
  tusk: ['x...', 'xx..', '.xx.', '..xx'],
  riftshard: ['.M..', 'MMm.', '.Mm.', '..m.'],
  horn: ['...A', '..AA', '.AA.', 'AA..'],
  banner: ['oKKK', 'oKKq', 'oKK.', 'o...'],
  pelts: ['ZZZZ', 'ZsZs', 'ZZZZ', '.Z.Z'],
  keystone: ['.QQ.', 'Q..Q', '.QQ.', '.Q.Q'],
  relic: ['.VV.', 'VVVV', '.VV.', '..V.'],
  virtue: ['.UU.', 'U..U', 'U..U', '.UU.'],
  skulls: ['xxxx', 'kxxk', 'xxxx', 'x.x.'],
};
/** Quests Q5: keepsakes on their plaques (an unknown one shows as a small iron piece). */
const KEEPSAKE_ICON: Record<string, string[]> = {
  ks_palisade_nail: ['QQQ.', '.Q..', '.Q..', '.q..'],
};
const PIECE_ICON = (id: string): string[] => ICON[id as TrophyId] ?? KEEPSAKE_ICON[id] ?? ['.QQ.', 'QqqQ', 'QqqQ', '.QQ.'];
/** A trophy on its plaque (6 x 6) at (x, y). */
function plaque(g: Gr, x: number, y: number, id: string | null) {
  box(g, x, y, 6, 6, 'o');
  box(g, x + 1, y + 1, 4, 4, id ? 'W' : 'w');
  if (!id) return;
  PIECE_ICON(id).forEach((row, j) => [...row].forEach((c, i) => c !== '.' && put(g, x + 1 + i, y + 1 + j, c)));
}

/** Planks on the curio shelf (eight curios each) and its height in px. */
const SHELF_PLANKS = Math.ceil(CURIO_IDS.length / 8);
const SHELF_H = SHELF_PLANKS * 5;
/**
 * The curio shelf (Gathering 2, lore.ts) between the wall's posts at (x0, y0): planks `w` px wide, each holding eight
 * curios (wood and stone on the top one, water and herbs below, then crops and warrens: Gathering 3), each in its own
 * place, 2 x 3 px. SHELF_H px tall.
 */
function curioShelf(g: Gr, x0: number, y0: number, placed: readonly string[], w = 24) {
  for (let k = 0; k < SHELF_PLANKS; k++) {
    const y = y0 + k * 5;
    for (let x = x0 - ((w - 24) >> 1); x < x0 + 24 + ((w - 24) >> 1); x++) ((put(g, x, y + 3, 'W')), put(g, x, y + 4, 'w'));
    for (let i = 0; i < 8; i++) {
      const n = k * 8 + i;
      if (!placed.includes(CURIO_IDS[n])) continue;
      const ch = CURIO_CH[n];
      const cx = x0 + 1 + i * 3;
      // a little rounded lump: a knob on top (left or right by its place), the body under it
      put(g, cx + (n & 1), y, ch);
      box(g, cx, y + 1, 2, 2, ch);
    }
  }
}

/** The trophy wall at a level with its plaques; with `shelf` (curio ids on it) the curio shelf under them too. */
export function trophyRows(lv: number, mounts: readonly string[], shelf?: readonly string[]): string[] {
  const at = (i: number) => mounts[i] ?? null;
  if (lv === 1) {
    // Trophy Post: two posts and a crossbar, three plaques hung from it (and the shelf between the posts below them)
    const g = grid(32, shelf ? Math.max(22, 12 + SHELF_H) : 22);
    for (let y = 0; y < g.length; y++) for (const px of [2, 28]) ((put(g, px, y, 'O')), put(g, px + 1, y, 'o'));
    for (let x = 0; x < 32; x++) ((put(g, x, 2, 'W')), put(g, x, 3, 'w'));
    for (let i = 0; i < 3; i++) {
      put(g, 7 + i * 8, 4, 'H');
      plaque(g, 5 + i * 8, 5, at(i));
    }
    if (shelf) curioShelf(g, 4, 12, shelf);
    return out(g);
  }
  // Trophy Wall: a plank board between posts; Hall of Trophies: two rows of plaques under a little roof; Keepsake
  // Gallery (Quests Q5): two rows of five
  const tall = lv >= 3;
  const cols = lv >= 4 ? 5 : tall ? 4 : 5;
  const hooks = lv >= 4 ? 10 : tall ? 8 : 5;
  // the shelf, when there is one, hangs between the posts under the board (the posts grow to carry it)
  const top = tall ? 5 : 1;
  const boardH = (tall ? 2 : 1) * 8 + 3;
  const g = grid(32, shelf ? Math.max(tall ? 28 : 22, top + boardH + 2 + SHELF_H) : tall ? 28 : 22);
  if (tall)
    for (let y = 0; y < 5; y++)
      for (let x = Math.max(0, 3 - y); x < Math.min(32, 29 + y); x++) put(g, x, y, y === 4 ? 'r' : (x + y) % 3 ? 'R' : 'r');
  for (let y = top; y < g.length; y++) for (const px of [1, 29]) ((put(g, px, y, 'O')), put(g, px + 1, y, 'o'));
  const rowsN = tall ? 2 : 1;
  planks(g, 3, top + 1, 26, boardH, 'W', 'w');
  for (let r = 0; r < rowsN; r++)
    for (let i = 0; i < cols; i++) {
      const n = r * cols + i;
      plaque(g, 4 + Math.round((i * 19) / (cols - 1)), top + 2 + r * 8, n < hooks ? at(n) : null);
    }
  if (shelf) curioShelf(g, 4, top + boardH + 2, shelf, 26);
  return out(g);
}

// ------------------------------------------------------------------ sprites (cached by look)

export const railSprite = (side: -1 | 0 | 1) => spr(`rail:${side}`, () => railRows(side));
export const sideSprite = () => spr('side', () => sideRows());
export const bareRailSprite = () => spr('bare', () => bareRailRows());
export const postSprite = () => spr('post', () => postRows());
export const gatepostSprite = () => spr('gatepost', () => gatepostRows());
export const beamSprite = (claimed: boolean) => spr(`beam:${+claimed}`, () => beamRows(claimed));
export const brambleSprite = (v: number) => spr(`bramble:${v & 1}`, () => brambleRows(v & 1));
export const thicketSprite = (w: number) => spr(`thicket:${w}`, () => thicketRows(w));
export const stakeSignSprite = () => spr('stakesign', () => stakeSignRows());
export const pegSprite = (w: number) => spr(`pegs:${w}`, () => pegRows(w));
export const lumberSprite = () => spr('lumber', () => lumberRows());
export const woodpileSprite = () => spr('woodpile', () => woodpileRows());
export const stallSprite = (fruit: string | null) =>
  fromMatrix(`croft:stall:${fruit ?? '-'}`, () => stallRows(!!fruit), () => (fruit ? { ...PAL, J: fruit, j: shade(fruit, -0.3) } : PAL));
export const hiveSprite = (honey: boolean, f: number) => spr(`hive:${+honey}:${f & 1}`, () => hiveRows(honey, f & 1));
export const coopSprite = (eggs: boolean, f: number) => spr(`coop:${+eggs}:${f & 1}`, () => coopRows(eggs, f & 1));
export const bedrollSprite = () => spr('bedroll', () => bedrollRows());
export const fireSprite = (f: number) => spr(`fire:${f & 1}`, () => fireRows(f & 1));
export function structSprite(id: HomeStructId, lv: number, stocked: boolean, frame: number, mounts: readonly string[], shelf: readonly string[] = []): HTMLCanvasElement {
  switch (id) {
    case 'storehouse':
      return spr(`store:${lv}`, () => storehouseRows(lv));
    case 'cottage':
      return spr(`cottage:${lv}`, () => cottageRows(lv));
    case 'smokehouse':
      return spr(`smoke:${lv}:${+stocked}:${lv === 1 ? frame & 1 : 0}`, () => smokehouseRows(lv, stocked, frame));
    case 'trophywall':
      return spr(`trophy:${lv}:${mounts.join(',')}:${shelf.join(',')}`, () => trophyRows(lv, mounts, shelf));
  }
}

// ------------------------------------------------------------------ the ground

/**
 * What lies flat in the croft (static: drawn with the terrain, in 2D and under the 3D view): an earth path from the
 * gate to the cottage's door, foundations under every slot, and trodden earth along the fence.
 */
export function drawCroftGround(ctx: CanvasRenderingContext2D, st: Station, ox: number, oy: number, TS: number) {
  const W = st.w * TS;
  const H = st.h * TS;
  // trodden grass along the inside of the fence
  ctx.fillStyle = 'rgba(92,72,44,0.22)';
  ctx.fillRect(ox + 2, oy + 2, W - 4, H - 4);
  ctx.fillStyle = 'rgba(70,110,50,0.35)';
  ctx.fillRect(ox + TS * 0.8, oy + TS * 0.8, W - TS * 1.6, H - TS * 1.6);
  // the path: in through the gate and up to the cottage's door, widening into a little yard
  const gx = (st.w >> 1) * TS;
  ctx.fillStyle = '#8a6a42';
  ctx.fillRect(ox + gx - TS * 0.1, oy + TS * 3, TS * 1.2, H - TS * 3);
  ctx.fillRect(ox + TS * 3.2, oy + TS * 3.1, TS * 3.6, TS * 0.9);
  ctx.fillStyle = '#9c7a4e';
  ctx.fillRect(ox + gx + TS * 0.05, oy + TS * 3.1, TS * 0.9, H - TS * 3.1);
  for (let k = 0; k < 9; k++) {
    const px = ox + gx + hash2(k, st.bx, 5) * TS;
    const py = oy + TS * 3 + hash2(k, st.by, 7) * (H - TS * 3);
    ctx.fillStyle = k % 2 ? '#6e5434' : '#b0905e';
    ctx.fillRect(Math.round(px), Math.round(py), 2, 2);
  }
  // Homestead 2: the garden beds, dark tilled earth in rows with a plank edging
  for (const b of GARDEN_BEDS) {
    const x = ox + b.x * TS;
    const y = oy + b.y * TS;
    ctx.fillStyle = '#7c5a36';
    ctx.fillRect(x + 1, y + 1, TS - 2, TS - 2);
    ctx.fillStyle = '#4e3420';
    ctx.fillRect(x + 2, y + 2, TS - 4, TS - 4);
    ctx.fillStyle = '#3a2614';
    for (let k = 0; k < 3; k++) ctx.fillRect(x + 3, y + 4 + k * Math.max(2, Math.floor((TS - 6) / 3)), TS - 6, 1);
  }
  // foundations: packed earth with a kerb of stones
  for (const s of STRUCTS) {
    const x = ox + s.slot.x * TS;
    const y = oy + s.slot.y * TS;
    const w = s.slot.w * TS;
    const h = s.slot.h * TS;
    ctx.fillStyle = '#5e4630';
    ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = '#72583a';
    ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
    ctx.fillStyle = '#8e8b84';
    for (let i = 0; i < w; i += 4) ((ctx.fillRect(x + i, y + h - 1, 3, 2)), ctx.fillRect(x + i, y - 1, 3, 1));
  }
}

// ------------------------------------------------------------------ in the world

export interface CroftHost {
  three: boolean;
  t: number;
  night: number;
  draw(spr: HTMLCanvasElement, x: number, y: number, vox?: VoxelOpts): void;
  /** 3D only: a model turned a quarter round (a side run of fence). */
  turned(spr: HTMLCanvasElement, x: number, y: number, vox?: VoxelOpts): void;
  shadow(x: number, y: number, r: number): void;
  /** A warm glow (2D overlay) and, in 3D, a light: `h` tiles up. */
  light(x: number, y: number, h: number, k: number, fire: boolean): void;
  /** 3D only: a puff of smoke `h` tiles up. */
  smoke(x: number, y: number, h: number): void;
}

const RAIL_VOX: VoxelOpts = { maxHalf: 1, flat: true };
const POST_VOX: VoxelOpts = { maxHalf: 2 };
const THIN_VOX: VoxelOpts = { maxHalf: 1 };
const BRAMBLE_VOX: VoxelOpts = { maxHalf: 5 };
/** A structure's depth in 3D: half its slot (pixels), a little inside the foundation's kerb. */
const slotVox = (h: number, flat = true): VoxelOpts => ({ maxHalf: h * 8 - 1, flat });
const STRUCT_VOX: Record<HomeStructId, (lv: number) => VoxelOpts> = {
  storehouse: (lv) => (lv === 1 ? { maxHalf: 13, flat: true } : slotVox(2)),
  cottage: (lv) => (lv === 1 ? { maxHalf: 9, flat: true } : slotVox(2)),
  smokehouse: (lv) => (lv === 1 ? { maxHalf: 5, flat: true } : slotVox(2)),
  trophywall: (lv) => ({ maxHalf: lv === 3 ? 3 : 2, flat: true }),
};

type Drawable = { y: number; f: () => void };

/** The croft's pieces as y-sorted drawables (only those in view). */
export function croftDrawables(g: Game, host: CroftHost, inView: (x: number, y: number) => boolean): Drawable[] {
  const c: CroftSite | null = g.delve ? null : g.world.croft ?? null;
  if (!c || !inView(c.bx + c.w / 2, c.by + c.h / 2) && !inView(c.bx, c.by) && !inView(c.bx + c.w, c.by + c.h)) return [];
  const out: Drawable[] = [];
  const shown = shownCroft(g);
  const h = shown.home;
  const three = host.three;
  const lx = c.bx + c.w - 1;
  const ly = c.by + c.h - 1;
  // ---- the fence: front and back runs (post and rails), the side runs (turned in 3D: bare rails between posts)
  for (let x = c.bx; x <= lx; x++)
    for (const y of [c.by, ly]) {
      if (y === ly && Math.abs(x - c.gx) <= CROFT_GATE) continue;
      const post = y === ly && Math.abs(x - c.gx) === CROFT_GATE + 1;
      const side: -1 | 0 | 1 = x === c.bx || (post && x > c.gx) ? 1 : x === lx || (post && x < c.gx) ? -1 : 0;
      const ay = y + 0.7;
      out.push({
        y: ay,
        f: () => {
          if (post) host.draw(gatepostSprite(), x + 0.5, ay, POST_VOX);
          host.draw(railSprite(side), x + 0.5, ay, RAIL_VOX);
        },
      });
    }
  for (let y = c.by + 1; y <= ly; y++)
    for (const x of [c.bx, lx]) {
      const ay = y + 0.7;
      out.push({
        y: ay,
        f: () => {
          if (!three) return host.draw(sideSprite(), x + 0.5, ay);
          host.turned(bareRailSprite(), x + 0.5, ay - 0.5, RAIL_VOX);
          if (y < ly) host.draw(postSprite(), x + 0.5, ay, POST_VOX);
        },
      });
    }
  const gy = ly + 0.7;
  out.push({ y: gy + 0.01, f: () => host.draw(beamSprite(!!h), c.gx + 0.5, gy, POST_VOX) });
  // ---- before the claim: brambles over the yard and thickets on the slots, and the claim-stake by the gate
  if (!h) {
    for (const s of STRUCTS) {
      const fy = c.by + s.slot.y + s.slot.h;
      const cx = c.bx + s.slot.x + s.slot.w / 2;
      out.push({ y: fy - 0.05, f: () => host.draw(thicketSprite(s.slot.w), cx, three ? fy - s.slot.h / 2 : fy - 0.05, { maxHalf: s.slot.h * 6, flat: false }) });
    }
    for (let k = 0; k < 7; k++) {
      const x = c.bx + 1 + Math.floor(hash2(k, c.bx, 11) * (c.w - 2));
      const y = c.by + 3 + Math.floor(hash2(k, c.by, 13) * 3);
      if (!g.world.walkable(x, y)) continue;
      const bx = x + 0.5 + (hash2(k, 3, 7) - 0.5) * 0.4;
      out.push({ y: y + 0.8, f: () => host.draw(brambleSprite(k), bx, y + 0.8, BRAMBLE_VOX) });
    }
    out.push({ y: ly + 1.6, f: () => host.draw(stakeSignSprite(), c.gx + 2.6, ly + 1.6, THIN_VOX) });
    return out;
  }
  // ---- claimed: the woodpile, and each slot as built (or staked out)
  out.push({ y: c.by + 1.7, f: () => host.draw(woodpileSprite(), c.bx + 7.5, c.by + 1.7, { maxHalf: 4, flat: false }) });
  // ---- Homestead 2: what grows in the garden beds, and the gate stall just outside the gate
  const nowMs = Date.now();
  GARDEN_BEDS.forEach((b, i) => {
    const p = h.garden?.[i];
    const cr = p ? CROP[p.crop] : undefined;
    if (!p || !cr) return;
    const x = c.bx + b.x + 0.5;
    const y = c.by + b.y + 0.85;
    const cs = cropSprite(growthStage(p, nowMs), cr.leaf, cr.fruit);
    out.push({ y: y - 0.05, f: () => host.draw(cs, x, y, { maxHalf: 3 }) });
  });
  const stall = h.stall;
  const sx = c.gx + 2.5;
  const sy = ly + 1.55;
  const ss = stallSprite(stall ? CROP[stall.id]?.fruit ?? MAT[stall.id]?.color ?? null : null);
  out.push({
    y: sy,
    f: () => {
      host.shadow(sx, sy - 0.1, 0.55);
      host.draw(ss, sx, sy, { maxHalf: 4, flat: false });
    },
  });
  const frame = Math.floor(host.t * 5);
  // ---- Homestead 3: the beehive beside the garden, and tonight's guest's blanket in front of the cottage
  if (h.hive) {
    const hx = c.bx + HIVE_SPOT.x + 0.5;
    const hy = c.by + HIVE_SPOT.y + 0.8;
    const hs = hiveSprite(h.hive.combs > 0, Math.floor(host.t * 3));
    out.push({
      y: hy,
      f: () => {
        host.shadow(hx, hy - 0.1, 0.35);
        host.draw(hs, hx, hy, { maxHalf: 4 });
      },
    });
  }
  // ---- Homestead 4: the hen coop in the yard's corner
  if (h.coop) {
    const kx = c.bx + COOP_SPOT.x + 0.5;
    const ky = c.by + COOP_SPOT.y + 0.85;
    const ks = coopSprite(h.coop.eggs > 0, Math.floor(host.t * 2));
    out.push({
      y: ky,
      f: () => {
        host.shadow(kx, ky - 0.1, 0.42);
        host.draw(ks, kx, ky, { maxHalf: 4 });
      },
    });
  }
  // ---- Homestead 5: the croft upgrades (the hen run beside the coop, the cistern in the back nook) and the decorations
  if (hasUpgrade(h, 'henrun')) {
    const sp = UPGRADE.henrun.spot;
    const rx = c.bx + sp.x + 0.5;
    const ry = c.by + sp.y;
    const ws = wattleSprite();
    out.push({ y: ry + 0.12, f: () => host.draw(ws, rx, ry + 0.12, RAIL_VOX) });
    if (three)
      for (const sx of [rx - 0.47, rx + 0.47]) out.push({ y: ry + 0.5, f: () => host.turned(ws, sx, ry + 0.5, RAIL_VOX) });
    const hf = Math.floor(host.t * 2);
    out.push({ y: ry + 0.45, f: () => host.draw(henSprite(hf), rx - 0.2, ry + 0.45, { maxHalf: 2 }) });
    out.push({ y: ry + 0.7, f: () => host.draw(henSprite(hf + 1), rx + 0.18, ry + 0.7, { maxHalf: 2 }) });
    out.push({ y: ry + 0.92, f: () => host.draw(ws, rx, ry + 0.92, RAIL_VOX) });
  }
  if (hasUpgrade(h, 'cistern')) {
    const sp = UPGRADE.cistern.spot;
    const tx = c.bx + sp.x + 0.5;
    const ty = c.by + sp.y + 0.85;
    const cs = cisternSprite();
    out.push({
      y: ty,
      f: () => {
        host.shadow(tx, ty - 0.1, 0.45);
        host.draw(cs, tx, ty, { maxHalf: 6 });
      },
    });
  }
  if (hasUpgrade(h, 'shadecover')) {
    // ML3: the Shade Cover's awning at the beds' end (spot 3,3)
    const sp = UPGRADE.shadecover.spot;
    const ax = c.bx + sp.x + 0.5;
    const ay = c.by + sp.y + 0.85;
    const as = shadeCoverSprite();
    out.push({
      y: ay,
      f: () => {
        host.shadow(ax, ay - 0.1, 0.5);
        host.draw(as, ax, ay, { maxHalf: 5 });
      },
    });
  }
  const lit = host.night > 0.05;
  decorSpots(h).forEach((d, i) => {
    if (!d) return;
    const look = decorSprite(d.id, Math.floor(host.t * 4), lit);
    if (!look) return;
    const dx = c.bx + DECOR_PADS[i].x + 0.5;
    const dy = c.by + DECOR_PADS[i].y + 0.8;
    out.push({
      y: dy,
      f: () => {
        host.shadow(dx, dy - 0.1, 0.32);
        host.draw(look.spr, dx, dy, look.vox);
      },
    });
    if (d.id === 'lantern' && lit) host.light(dx + 0.2, dy, 1.3, host.night, false);
  });
  const guest = !shown.owner && croftGuest(g);
  if (guest) {
    const by = c.by + GUEST_SPOT.y + 0.75;
    out.push({ y: by - 0.3, f: () => host.draw(bedrollSprite(), c.bx + GUEST_SPOT.x + 0.5, by, { maxHalf: 4, flat: true }) });
  }
  const stocked = !!h.rack || readyCount(h) > 0;
  const mounts = shown.owner ? (h.wall ?? []) : mountedTrophies(g.s).map((t) => t.id);
  for (const s of STRUCTS) {
    const lv = h.lv[s.id] ?? 0;
    const x0 = c.bx + s.slot.x;
    const front = c.by + s.slot.y + s.slot.h;
    const cx = x0 + s.slot.w / 2;
    if (!lv) {
      out.push({
        y: front - 0.05,
        f: () => {
          host.draw(pegSprite(s.slot.w), cx, front - 0.08, THIN_VOX);
          host.draw(pegSprite(s.slot.w), cx, front - s.slot.h + 0.08, THIN_VOX);
          host.draw(lumberSprite(), cx, front - s.slot.h / 2 + 0.2, { maxHalf: 3, flat: true });
        },
      });
      continue;
    }
    const vox = STRUCT_VOX[s.id](lv);
    const half = (vox.maxHalf ?? 8) / 16;
    const spr = structSprite(s.id, lv, stocked, frame, mounts, h.shelf ?? []);
    // 2D: the sprite's foot on the slot's front edge; 3D: the model's front face there
    const ay = three ? front - half - 0.04 : front - 0.02;
    out.push({
      y: front - 0.02,
      f: () => {
        host.shadow(cx, front - 0.2, s.slot.w * 0.55);
        host.draw(spr, cx, ay, vox);
      },
    });
    // the lean-to's fire ring stands in front of it; the cottage's windows glow after dusk and its chimney smokes
    if (s.id === 'cottage') {
      if (lv === 1) {
        const fy = front + 0.4;
        out.push({ y: fy, f: () => host.draw(fireSprite(frame), cx, fy, { maxHalf: 4 }) });
        host.light(cx, fy, 0.3, 1, true);
        host.smoke(cx, fy, 0.45);
      } else {
        if (host.night > 0.05) host.light(cx, front + 0.1, 0.9, host.night, false);
        host.smoke(lv === 2 ? x0 + 2.65 : x0 + 0.45, front - s.slot.h / 2, lv === 2 ? 2.45 : 2.95);
      }
    }
    // the smokehouse smokes while something hangs in it
    if (s.id === 'smokehouse' && h.rack) host.smoke(cx, lv === 1 ? front - 0.35 : front - s.slot.h / 2, lv === 1 ? 0.4 : lv === 2 ? 1.75 : 2.4);
  }
  return out;
}

/** The structures' names on the map and in tests: a slot's current look. */
export const structLook = (id: HomeStructId, lv: number) => (lv ? STRUCT[id].levels[lv - 1].name : 'staked out');
