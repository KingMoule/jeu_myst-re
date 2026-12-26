// Ticket D (docs/design/first-lands.md §2 "What is drawn"): what stands at a first land. One picture a place, by its state for
// this player, all of them through `drawSprite` (a voxel model in 3D, the sprite in classic 2D). One pixel is 1/16 tile,
// the anchor the bottom centre. Each has an outline nothing else in the Vale has, to be known from 12 tiles off.
import { ROWS, SACK, type FirstKind } from '../data/firstlands';
import { LAND, type LandKind } from '../data/lands';
import type { WildKind } from '../data/wildlands';
import { doneToday, landNum } from '../game/firstlands/common';
import { rowsShown } from '../game/firstlands/daily';
import { hutLit, hutMark } from '../game/firstlands/hut';
import { dawnsAt } from '../game/firstlands/weir';
import { thornPegs } from '../game/firstlands/thorn';
import type { Game } from '../game/game';
import { secondSack } from '../game/places';
import type { PlaceSite } from '../game/world';
import { fromMatrix, paintMatrix, type Palette } from './sprites';
import { thornFamily, thornRows } from './thorn';
import { WILD_HEIGHT, WILD_LOOKS, wildLook } from './wildlands';

const PAL: Palette = {
  k: '#3a231d', t: '#73452d', w: '#94603a', T: '#bd8951', // timber
  x: '#35323e', s: '#6b6672', S: '#a59e99', H: '#d6cfc4', // stone
  b: '#bd7734', B: '#ffe4a0', // brass
  u: '#5c4a26', v: '#93793c', V: '#cbae62', // withies
  m: '#5b7a3c', M: '#7fa350', // moss, reeds
  l: '#4a6f30', L: '#7c9e42', // an oak's leaves
  c: '#f4e8cc', C: '#cdb98f', r: '#c8463a', // cloth, chalk, paint
  a: '#3f8fb4', A: '#a8e0f0', // water
  f: '#dbe8ee', F: '#86a2b6', // a minnow
  o: '#4a3222', O: '#76502f', // soil, silt
  g: '#6fbf4a', G: '#4e8634', h: '#c0503a', j: '#ec8a5e', // hearthroot
  n: '#8fd06a', // slime
  d: '#2a2032', q: '#4b394c', Q: '#6d5468', E: '#a3afcb', // a hawthorn's bark, and the cold light along it
  D: '#96603c', U: '#ee9350', y: '#f4d25c', Y: '#fff0a8', // hide, copper in the ore, dawnpetals
};

type Put = (x: number, y: number, w: number, h: number, c: string) => void;
/** A string matrix painted by rectangles, clipped to it. */
export function paint(w: number, h: number, by: (p: Put) => void): string[] {
  const m = Array.from({ length: h }, () => Array<string>(w).fill('.'));
  by((x, y, a, b, c) => {
    for (let j = Math.max(0, y); j < Math.min(h, y + b); j++) for (let i = Math.max(0, x); i < Math.min(w, x + a); i++) m[j][i] = c;
  });
  return m.map((r) => r.join(''));
}
/** Small rows laid over the picture. */
const stamp = (p: Put, x: number, y: number, rows: readonly string[]) => rows.forEach((r, j) => [...r].forEach((c, i) => c !== '.' && p(x + i, y + j, 1, 1, c)));

const LOG = ['.kkk.', 'kTTwk', 'kTwTk', 'kwTTk', '.kkk.'];

/** The gauge: two banded measuring posts, and between them the load: a few logs, or up to the notch once one was left. */
export const gaugeRows = (full: boolean): string[] =>
  paint(34, 30, (p) => {
    for (const x of [1, 28]) {
      p(x, 2, 5, 28, 't');
      p(x, 2, 1, 28, 'T');
      p(x + 4, 2, 1, 28, 'k');
      for (const y of [5, 13, 21]) (p(x, y, 5, 4, 'c'), p(x + 4, y, 1, 4, 'C'));
      for (const y of [9, 17]) p(x, y, 5, 4, 'r');
      p(x, 0, 5, 2, 'b');
      p(x + 1, 0, 3, 1, 'B');
    }
    // the notch, cut in the inner side of both
    for (const x of [5, 28]) p(x, 12, 1, 3, 'k');
    p(6, 28, 22, 2, 't');
    const rows = full ? [4, 3, 4] : [3];
    rows.forEach((n, j) => { for (let i = 0; i < n; i++) stamp(p, 17 - Math.round(n * 2.5) + i * 5 + (full ? 0 : 1), 23 - j * 5, LOG); });
  });

export type WeirLook = 'open' | 'shut' | 'full';
/** The weir: two woven wings and a gap between two poles, the basket hung over it; a stone in the gap; tails in the basket. */
export const weirRows = (look: WeirLook, f = 0): string[] =>
  paint(46, 26, (p) => {
    for (const [x0, n] of [[0, 4], [30, 4]] as const) {
      for (let y = 12; y < 25; y++) for (let x = x0; x < x0 + 16; x++) p(x, y, 1, 1, y % 3 === 2 ? 'u' : ((x >> 2) + Math.floor(y / 3)) % 2 ? 'v' : 'V');
      for (let i = 0; i < n; i++) (p(x0 + 1 + i * 4, 9 + (i % 2), 2, 17, 't'), p(x0 + 1 + i * 4, 9 + (i % 2), 1, 17, 'w'));
    }
    for (const x of [15, 28]) (p(x, 0, 3, 26, 't'), p(x, 0, 1, 26, 'T'), p(x + 2, 0, 1, 26, 'k'));
    p(13, 2, 20, 2, 'w');
    p(13, 2, 20, 1, 'T');
    // the basket: high and empty while the gap stands open, let down on the stone once it is shut
    const y = look === 'open' ? 6 : 10;
    p(20, 4, 1, y - 4, 'C');
    p(25, 4, 1, y - 4, 'C');
    if (look === 'full') for (const [x, up] of [[19, f], [22, 1 - f], [25, f]] as const) stamp(p, x, y - 4 - up, ['f.f', 'fFf', '.F.', '.F.', '.F.']);
    p(18, y, 10, 2, 'V');
    for (let j = 0; j < 7; j++) for (let x = 19 + (j >> 2); x < 27 - (j >> 2); x++) p(x, y + 2 + j, 1, 1, (x + j) % 2 ? 'v' : 'V');
    p(20, y + 9, 6, 1, 'u');
    if (look !== 'open') {
      p(19, 19, 8, 1, 'H');
      p(18, 20, 10, 6, 'S');
      p(18, 23, 10, 3, 's');
      p(20, 20, 3, 1, 'H');
    } else p(18, 24, 10, 2, 'a'), p(19 + f * 3, 24, 4, 1, 'A');
  });

/** The sack on its arm: `k` -2 (struck out, to the left), -1, 0 at rest, 1 (drawn back). It scowls. `two`: a smaller one, of hide, hangs still behind. */
export const sackRows = (k: number, two = false): string[] =>
  paint(40, 38, (p) => {
    p(33, 0, 4, 38, 't');
    p(33, 0, 1, 38, 'T');
    p(36, 0, 1, 38, 'k');
    p(12, 2, 25, 3, 'w');
    p(12, 2, 25, 1, 'T');
    p(12, 4, 25, 1, 'k');
    for (let i = 0; i < 8; i++) p(32 - i, 12 - i, 2, 2, 't');
    p(29, 35, 11, 3, 'k');
    p(30, 35, 9, 1, 'w');
    // the best run is chalked on the post
    for (const y of [16, 19, 22]) p(34, y, 2, 1, 'c');
    if (two) {
      p(28, 5, 1, 8, 'C');
      stamp(p, 24, 13, ['..rrrr..', '.vVVVVv.', 'vVVVVVVv', 'vVkVVkVv', 'vVVVVVVv', 'vVVVVVVv', 'vVVkkVVv', 'vVkVVkVv', '.vVVVVv.', '..vvvv..']);
    }
    const a = k * 0.33, px = 18, py = 5;
    for (let d = 0; d < 17; d++) p(Math.round(px + Math.sin(a) * d), Math.round(py + Math.cos(a) * d), 1, 1, 'C');
    const x = Math.round(px + Math.sin(a) * 21) - 6, y = Math.round(py + Math.cos(a) * 21) - 8;
    stamp(p, x, y, [
      '....CccC.....',
      '....rrrr.....',
      '...cccccC....',
      '..cccccccC...',
      '.cccccccccC..',
      '.ckkccckkcC..',
      'cccckckcccCC.',
      'cckkccckkccC.',
      'cckkccckkccC.',
      'cccccccccccC.',
      'ccckkkkkcccC.',
      'cckcccccckcC.',
      '.cccccccccC..',
      '.CccccccCCC..',
      '...CCCCCC....',
    ]);
  });

/** The bowl: a wide old basin among reeds, silt heaped in it and buttons in the silt, or clear water once washed. */
export const bowlRows = (clean: boolean): string[] =>
  paint(34, 24, (p) => {
    for (const [x, y] of [[0, 9], [2, 3], [31, 6], [33, 11]] as const) (p(x, y, 1, 24 - y, 'M'), p(x, y, 1, 3, 'w'));
    p(8, 8, 18, 1, 'H');
    p(5, 9, 24, 1, 'H');
    p(3, 10, 28, 3, 'S');
    if (clean) (p(6, 10, 22, 3, 'a'), p(9, 10, 8, 1, 'A'), p(19, 11, 5, 1, 'A'));
    else {
      p(6, 9, 22, 4, 'O');
      p(10, 7, 13, 2, 'O');
      p(13, 6, 7, 1, 'O');
      p(6, 12, 22, 1, 'o');
      for (const [x, y, c] of [[11, 7, 'B'], [17, 6, 'r'], [21, 8, 'c'], [14, 9, 'A'], [24, 10, 'B']] as const) p(x, y, 2, 2, c);
    }
    p(3, 13, 28, 2, 'H');
    p(4, 15, 26, 3, 'S');
    p(6, 18, 22, 2, 's');
    p(12, 20, 10, 2, 's');
    p(9, 22, 16, 2, 'S');
    // where slimes have been over the rim
    if (!clean) for (const [x, h] of [[7, 5], [15, 3], [16, 6], [24, 4]] as const) p(x, 13, 2, h, 'n');
  });

/** The stone: tall and leaning, a pale dish of rings worn in it by knocking, the knocker at its foot. */
export const knockRows = (): string[] =>
  paint(22, 32, (p) => {
    for (let y = 0; y < 30; y++) {
      const x = 5 - Math.floor(y / 8) + (y < 2 ? 2 - y : 0), w = 9 + Math.min(5, y >> 1) - (y < 2 ? 2 - y : 0);
      p(x, y, w, 1, 's');
      p(x, y, 2, 1, 'S');
      p(x + w - 3, y, 3, 1, 'x');
    }
    p(5, 9, 8, 10, 'H');
    p(4, 11, 10, 6, 'H');
    p(6, 11, 6, 6, 'x');
    p(7, 12, 4, 4, 'H');
    p(8, 13, 2, 2, 'x');
    for (const [x, y, w] of [[1, 27, 6], [2, 25, 3], [12, 28, 5], [6, 1, 4]] as const) p(x, y, w, 2, 'm');
    p(0, 30, 18, 2, 'm');
    p(16, 27, 5, 5, 'S');
    p(16, 27, 4, 1, 'H');
  });

/** The rub: a lone oak, high in the crown, its bark gone in one pale band as high as a boar, scored brown by tusks. */
export const rubRows = (): string[] =>
  paint(29, 42, (p) => {
    for (let y = 0; y < 21; y++)
      for (let x = 0; x < 29; x++) {
        const a = (x - 14) / 14.2, b = (y - 10) / 10.4;
        if (a * a + b * b <= 1 + (((x * 5 + y * 3) % 7) - 3) * 0.03) p(x, y, 1, 1, 'l');
      }
    // the light on its tufts
    for (const [x, y, w] of [[8, 2, 9], [4, 6, 6], [13, 7, 7], [21, 6, 4], [2, 11, 5], [9, 12, 6], [18, 12, 6], [6, 16, 4], [22, 16, 3]] as const) (p(x, y, w, 2, 'L'), p(x + 1, y - 1, w - 2, 1, 'L'));
    p(10, 17, 9, 25, 't');
    p(10, 17, 2, 25, 'w');
    p(17, 17, 2, 25, 'k');
    p(7, 15, 3, 3, 't');
    p(19, 14, 3, 3, 't');
    p(9, 28, 11, 9, 'c');
    p(18, 28, 2, 9, 'C');
    for (const x of [10, 13, 16]) for (let i = 0; i < 5; i++) p(x + (i >> 1), 34 - i, 1, 1, 't');
    p(9, 27, 11, 1, 'k');
    p(6, 39, 17, 3, 'k');
    p(4, 40, 21, 2, 'o');
  });

/** The rows: a stake with its name rubbed out, and `n` plants walking off along the ridge; pulled, holes and sprouts. */
export const rowsRows = (n: number, pulled: boolean): string[] =>
  paint(48, 20, (p) => {
    p(0, 16, 48, 4, 'O');
    for (let x = 1; x < 48; x += 5) (p(x, 16, 3, 1, 'w'), p(x + 1, 18, 3, 2, 'o'));
    p(4, 8, 2, 10, 't');
    p(0, 1, 11, 8, 'c');
    p(0, 8, 11, 1, 'C');
    p(2, 3, 7, 1, 'k');
    // (the name, rubbed out)
    p(2, 5, 6, 2, 'C');
    for (let i = 0; i < ROWS.most; i++) {
      const x = 12 + i * 7;
      if (i >= n) continue;
      if (pulled) (p(x, 16, 5, 2, 'k'), stamp(p, x + 1, 14, ['g.g', '.g.']));
      else stamp(p, x, i % 2 ? 4 : 5, ['g..g..g', 'gg.g.gg', '.ggggg.', 'GggGggG', '.GgGgG.', '..hhh..', '.hjhhh.', '.hjhhh.', '.hhhhh.', '..hhh..', '..h.h..', '..h.h..']);
    }
  });

export type HutLook = 'none' | 'out' | 'struck';
/** The toll hut: roofless walls, a door gone and an empty window; the toll bar broken before it; the board, OUT and BACK, with this player's mark. */
export const hutRows = (mark: HutLook, lit = false): string[] =>
  paint(48, 36, (p) => {
    // the walls, their top as the weather left it
    const top = [9, 9, 10, 10, 8, 8, 9, 13, 14, 14, 12, 12, 11, 15, 16, 16, 15, 13, 13, 12, 10, 10, 9, 8, 7, 7, 8, 8];
    top.forEach((y, x) => {
      for (let j = y; j < 36; j++) p(x, j, 1, 1, j === y ? 'H' : j % 4 === 3 || (x + (j >> 2) * 3) % 7 === 0 ? 's' : 'S');
    });
    for (const [x, y, w] of [[0, 9, 4], [10, 12, 3], [21, 10, 3], [0, 34, 6], [23, 33, 5]] as const) p(x, y, w, 2, 'm'), p(x, y, w - 1, 1, 'M');
    // two rafters are all of the roof
    for (let i = 0; i < 10; i++) (p(2 + i, 9 - i, 2, 2, 't'), p(2 + i, 9 - i, 1, 1, 'T'));
    for (let i = 0; i < 6; i++) p(24 - i, 7 - i, 2, 2, 't');
    // the window
    p(3, 17, 10, 11, 't');
    p(4, 18, 8, 9, lit ? 'b' : 'x');
    p(2, 27, 12, 2, 'H');
    p(6, 26, 4, 1, 'b');
    if (lit) (p(5, 19, 6, 6, 'B'), p(7, 23, 2, 3, 'c'), p(7, 20, 2, 3, 'j'));
    // the door, gone
    p(16, 17, 9, 19, 't');
    p(17, 19, 7, 17, 'x');
    p(17, 34, 7, 2, 'o');
    // the board
    p(37, 24, 3, 12, 't');
    p(37, 24, 1, 12, 'T');
    p(29, 5, 19, 20, 'k');
    p(30, 6, 17, 18, 'w');
    p(30, 6, 17, 1, 'T');
    p(38, 7, 1, 16, 'k');
    p(31, 8, 6, 2, 'c');
    p(40, 8, 6, 2, 'c');
    for (let i = 0; i < 6; i++) p(31 + (i % 3) * 2, 12 + (i > 2 ? 4 : 0), 1, 3, 'c');
    for (let i = 0; i < 4; i++) p(40 + (i % 3) * 2, 12 + (i > 2 ? 4 : 0), 1, 3, 'c');
    if (mark !== 'none') p(33, 20, 2, 3, 'B');
    if (mark === 'struck') p(31, 21, 6, 1, 'r');
    // the toll bar, down and broken
    for (let i = 0; i < 6; i++) p(29 + i * 3, 31 + (i > 3 ? 1 : 0), 3, 3, i % 2 ? 'c' : 'r');
    p(27, 29, 3, 7, 'k');
  });

/** Where the sack hangs by the wall clock: it strikes at every whole `SACK.every` seconds, and is drawn back while the ring shows. */
export function sackSwing(wallMs: number): number {
  const u = (wallMs / 1000) % SACK.every, left = SACK.every - u;
  if (left < SACK.shown[0][1]) return left < 0.06 ? 0 : 1;
  return u < 0.05 ? 0 : u < 0.35 ? -2 : u < 0.55 ? -1 : u < 0.8 ? 0 : u < 1.15 ? 1 : u < 1.45 ? 0 : u < 1.8 ? -1 : 0;
}

/** Every picture of a kind, by name (the tests draw them all). */
export const LAND_LOOKS: Record<FirstKind, Record<string, () => string[]>> = {
  gauge: { bare: () => gaugeRows(false), full: () => gaugeRows(true) },
  weir: { open0: () => weirRows('open', 0), open1: () => weirRows('open', 1), shut: () => weirRows('shut'), full0: () => weirRows('full', 0), full1: () => weirRows('full', 1) },
  sack: Object.fromEntries([-2, -1, 0, 1].flatMap((k) => [[`${k}`, () => sackRows(k)], [`${k}b`, () => sackRows(k, true)]])),
  bowl: { silt: () => bowlRows(false), clean: () => bowlRows(true) },
  knock: { stone: knockRows },
  rub: { oak: rubRows },
  rows: Object.fromEntries([2, 3, 4, 5].flatMap((n) => [[`${n}`, () => rowsRows(n, false)], [`${n}p`, () => rowsRows(n, true)]])),
  hut: Object.fromEntries((['none', 'out', 'struck'] as const).flatMap((m) => [[m, () => hutRows(m)], [`${m}l`, () => hutRows(m, true)]])),
  // (any six families joined by a comma name a picture: these are the first, a bare tree, and one of each)
  thorn: Object.fromEntries(['log,log,hide,ore,stone,herb', ',,,,,', 'log,hide,ore,stone,herb,other'].map((l) => [l, () => thornRows(l.split(','))])),
};
const looksOf = (kind: LandKind) => LAND_LOOKS[kind as FirstKind] ?? WILD_LOOKS[kind as WildKind];
const MADE = new Map<string, Map<string, HTMLCanvasElement>>();
export function landPicture(kind: LandKind, look: string): HTMLCanvasElement {
  let of = MADE.get(kind);
  if (!of) MADE.set(kind, (of = new Map()));
  let c = of.get(look);
  // (what is not in the list is the thorn in one of its many sets of goods: kept by HUNG, not for good)
  const rows = looksOf(kind)[look];
  if (!c && !rows) return keepFew(HUNG, look, () => paintMatrix(thornRows(look.split(',')), PAL, 'rgba(20,14,10,0.9)', false));
  if (!c) of.set(look, (c = fromMatrix(`land:${kind}:${look}`, rows, PAL)));
  return c;
}
/** The thorn's pictures, whole and near, by what hangs on it: the last few sets of goods, so that days of swaps leave no pile. */
export const HUNG_MOST = 6;
const HUNG = new Map<string, HTMLCanvasElement>(), NEAR = new Map<string, HTMLCanvasElement>();
const gone: HTMLCanvasElement[] = [];
/** The picture of a look, painted if it is not kept; past HUNG_MOST the one painted longest ago goes. */
function keepFew(of: Map<string, HTMLCanvasElement>, look: string, paint: () => HTMLCanvasElement): HTMLCanvasElement {
  let c = of.get(look);
  if (c) return c;
  if (of.size >= HUNG_MOST) {
    const [old, spr] = of.entries().next().value!;
    of.delete(old);
    gone.push(spr);
  }
  of.set(look, (c = paint()));
  return c;
}
/** After a frame: the next picture let go of, for the 3D view to free its models (`World3D.forget`); undefined: none. */
export const sweepHung = (): HTMLCanvasElement | undefined => gone.pop();

/** How high (tiles) each stands: the plate goes above it. */
export const LAND_HEIGHT: Record<FirstKind, number> = { gauge: 1.9, weir: 1.65, sack: 2.4, bowl: 1.4, knock: 2.0, rub: 2.65, rows: 1.25, hut: 2.15, thorn: 3.35 };

const FULL = ['full0', 'full1'], OPEN = ['open0', 'open1'], PLAIN = ['2', '3', '4', '5'], PULLED = ['2p', '3p', '4p', '5p'];
/** What a place shows this player now. */
function lookOf(g: Game, id: string, kind: FirstKind, t: number): string {
  switch (kind) {
    case 'gauge':
      return doneToday(g, id) ? 'full' : 'bare';
    case 'weir': {
      const from = landNum(g, id);
      if (from <= 0) return OPEN[Math.floor(t * 1.5) & 1];
      return dawnsAt(g.wallClock()) >= from ? FULL[Math.floor(t * 4) & 1] : 'shut';
    }
    case 'sack':
      return (secondSack(g) ? SWUNG_TWO : SWUNG)[sackSwing(g.wallClock()) + 2];
    case 'bowl':
      return doneToday(g, id) ? 'clean' : 'silt';
    case 'knock':
      return 'stone';
    case 'rub':
      return 'oak';
    case 'rows':
      return (doneToday(g, id) ? PULLED : PLAIN)[Math.max(ROWS.least, Math.min(ROWS.most, rowsShown(g))) - ROWS.least];
    case 'hut':
      return (hutLit(g) ? LIT : DARK)[hutMark(g).at];
    case 'thorn':
      return thornLook(thornPegs(g));
  }
}
const hung: string[] = [];
let hungLook = '';
/** The six on the pegs as the name of a picture; worked out again only once one of them is another good. */
function thornLook(pegs: readonly { id: string }[]): string {
  let same = hung.length === pegs.length;
  for (let i = 0; same && i < pegs.length; i++) same = pegs[i].id === hung[i];
  if (same) return hungLook;
  hung.length = 0;
  for (const p of pegs) hung.push(p.id);
  return (hungLook = hung.map((id) => (id ? thornFamily(id) : '')).join());
}
/** 3D: the thorn's trunk and hanging things alone, laid over the tree at a depth of their own. */
export function thornNear(g: Game): HTMLCanvasElement {
  const look = thornLook(thornPegs(g));
  return keepFew(NEAR, look, () => paintMatrix(thornRows(look.split(','), true), PAL, 'rgba(0,0,0,0)', false));
}
const DARK = { none: 'none', out: 'out', struck: 'struck' } as const, LIT = { none: 'nonel', out: 'outl', struck: 'struckl' } as const;
const SWUNG = ['-2', '-1', '0', '1'], SWUNG_TWO = ['-2b', '-1b', '0b', '1b'];

export function landSprite(g: Game, site: PlaceSite, t = 0): HTMLCanvasElement {
  const { kind } = LAND[site.id];
  return landPicture(kind, Object.hasOwn(WILD_LOOKS, kind) ? wildLook(g, site.id, kind as WildKind) : lookOf(g, site.id, kind as FirstKind, t));
}
/** How high (tiles) what stands at a small place is; undefined: no such place. */
export const landHeight = (id: string): number | undefined => {
  const kind = LAND[id]?.kind;
  return LAND_HEIGHT[kind as FirstKind] ?? WILD_HEIGHT[kind as WildKind];
};
