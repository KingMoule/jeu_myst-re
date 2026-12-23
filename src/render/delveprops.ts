/**
 * The Hollow Stair's standing props as pixel-art sprites (string matrices, like props.ts): the treasure chest (shut,
 * or open with its lid thrown back), the stone steps of the way up, the arch over the way down and the standing
 * stones at the entrance. Drawn through Renderer.drawSprite, they are voxel models in 3D and crisp sprites in classic
 * 2D. One sprite pixel is 1/16 tile; the anchor is the bottom centre of the canvas. The row builders are pure (tested).
 */
import { fromMatrix } from './sprites';

// ------------------------------------------------------------------ chest
/** A shut chest: rounded lid with two gold straps over it, gold corners and bands, a lock on the seam. */
export const CHEST = [
  '..dTgTTTTgTd..',
  '.dWWgWWWWgWWd.',
  'gWWWgWWWWgWWWg',
  'gwwwgwwwwgwwwg',
  'gdddgddddgdddg',
  'ggggggLLgggggg',
  'gwwwwwLkwwwwwg',
  'gwwwwwwwwwwwwg',
  'gwwwwwwwwwwwwg',
  'gddddddddddddg',
  'gggggggggggggg',
];
/** An open chest's box: the dark hollow along the top row (in 3D, the box's top face). */
export const CHEST_BOX = ['gkkkkkkkkkkkkg', 'gwwwwwwwwwwwwg', 'gwwwwwwwwwwwwg', 'gwwwwwwwwwwwwg', 'gddddddddddddg', 'gggggggggggggg'];
/** The lid thrown back, standing behind the box: its inside faces the viewer. */
export const CHEST_LID = [
  '..gggggggggg..',
  '.gddddddddddg.',
  'gdKKKKKKKKKKdg',
  'gdKKKKKKKKKKdg',
  'gdKKKKKKKKKKdg',
  'gdKKKKKKKKKKdg',
  'gddddddddddddg',
  'gwwwwwwwwwwwwg',
  'gwwwwwwwwwwwwg',
  'gwwwwwwwwwwwwg',
  'gggggggggggggg',
];
/** How far behind the box the open lid stands (tiles): just past the box's back face. */
export const CHEST_LID_BACK = 0.3;
/** Half the box's depth in sprite pixels (3D thickness): half a tile deep. */
export const CHEST_HALF = 4;
const CHEST_PAL = { g: '#d9b44a', T: '#ad7a46', w: '#7d532c', W: '#94653a', d: '#5a3a1e', L: '#f0d070', k: '#1a120c', K: '#4a3020' };

export const chestSprite = () => fromMatrix('delve:chest', CHEST, CHEST_PAL);
export const chestBoxSprite = () => fromMatrix('delve:chestbox', CHEST_BOX, CHEST_PAL);
export const chestLidSprite = () => fromMatrix('delve:chestlid', CHEST_LID, CHEST_PAL);

// ------------------------------------------------------------------ the way up: stone steps
export const STEPS = 4;
export const STEP_W = 20;
/** Rise of one step, in sprite pixels. */
export const STEP_RISE = 3;
/** Depth of one step: its blocks are 2 * STEP_HALF pixels thick in 3D, and stand that far apart. */
export const STEP_HALF = 2;
export const STEP_DEPTH = (STEP_HALF * 2) / 16;
/** The stone cheeks flanking the steps: their width, and how far they stand above each tread (pixels). */
export const CHEEK_W = 2;
export const CHEEK_UP = 2;

/**
 * Step `i` (0 = the lowest, nearest) as a block standing on the floor, `tread` rows of its walking surface painted on
 * top (classic 2D shows treads that way; in 3D the block's own top face is the tread, so 0 there). A cheek stone
 * stands a little higher at each end: together they climb beside the steps like a stepped parapet.
 */
export function stepRows(i: number, tread: number): string[] {
  const rows: string[] = [];
  const W = STEP_W;
  const inner = W - CHEEK_W * 2;
  const cheek = (c: string) => c.repeat(CHEEK_W);
  for (let y = 0; y < CHEEK_UP; y++) rows.push((y === 0 ? cheek('C') : cheek('c')) + '.'.repeat(inner) + (y === 0 ? cheek('C') : cheek('c')));
  for (let y = 0; y < tread; y++) rows.push(cheek('c') + (y === 0 ? 'T' : 't').repeat(inner) + cheek('c'));
  const rise = STEP_RISE * (i + 1);
  for (let y = 0; y < rise; y++) {
    const course = Math.floor(y / STEP_RISE);
    let row = cheek(y % STEP_RISE === STEP_RISE - 1 ? 'j' : 'c');
    for (let x = 0; x < inner; x++) {
      if (y === 0) row += 'E'; // the worn nosing
      else if (y % STEP_RISE === STEP_RISE - 1) row += 'j'; // bed joint under each course
      else row += (x + course * 7 + i * 3) % 9 === 0 ? 'j' : 'r'; // head joints, staggered course to course
    }
    rows.push(row + cheek(y % STEP_RISE === STEP_RISE - 1 ? 'j' : 'c'));
  }
  return rows;
}
const STEP_PAL = { C: '#8a8174', c: '#625b52', T: '#948a7d', t: '#80776b', E: '#857b6e', r: '#6a6258', j: '#4f4942' };
export const stepSprite = (i: number, tread: number) => fromMatrix(`delve:step:${i}:${tread}`, () => stepRows(i, tread), STEP_PAL);
/** Where step `i` stands (its feet), from the stair's foot at `y0`: each a step's depth further back. */
export const stepY = (y0: number, i: number) => y0 - i * STEP_DEPTH;

// ------------------------------------------------------------------ the way down: a gate behind the stairwell
export const ARCH_W = 37;
export const ARCH_H = 26;
/** Half-width of the round-arched opening (pixels): about the stairwell's own. */
export const ARCH_OPEN = 11;
/** Rows of stone over the opening's crown (the cornice and the ring of voussoirs). */
const CROWN = 6;
const RING = 3;

/**
 * The gate: a slab of dressed stone with a round-arched opening, a ring of voussoirs around it and a keystone with
 * the warden's rune. It stands at the back of the stairwell, framing the steps going down.
 */
export function archRows(): string[] {
  const W = ARCH_W;
  const mid = (W - 1) / 2;
  const a = ARCH_OPEN + 0.5;
  const yc = CROWN + ARCH_OPEN; // the round top's centre row
  const rows: string[] = [];
  for (let y = 0; y < ARCH_H; y++) {
    let row = '';
    for (let x = 0; x < W; x++) {
      const dx = x - mid;
      const dy = Math.min(0, y + 0.5 - yc);
      const r = Math.hypot(dx, dy);
      const edge = Math.min(x, W - 1 - x);
      let c: string;
      if (y === 0) c = edge >= 1 ? 'S' : '.'; // the cornice, set back at the ends
      else if (y === 1) c = 'd';
      else if (r < a) c = '.'; // the opening
      else if (Math.abs(dx) <= 1.5 && y >= CROWN - RING - 1 && y < CROWN) c = Math.abs(dx) <= 0.5 && y >= CROWN - RING ? 'R' : 'K'; // keystone
      else if (r < a + RING) c = Math.round((Math.atan2(dy, dx) * 9) / Math.PI) % 2 ? 'V' : 'v'; // voussoirs
      else if (y >= ARCH_H - 2) c = 'S'; // the plinth
      else if (y % 4 === 1) c = 'd'; // bed joints
      else c = (x + (Math.floor(y / 4) % 2) * 3) % 6 === 0 ? 'd' : edge === 0 ? 'D' : 's'; // ashlar
      row += c;
    }
    rows.push(row);
  }
  return rows;
}
/** `open`: the warden is dead and the rune burns bright; sealed it smoulders. */
export const archSprite = (open: boolean) =>
  fromMatrix(`delve:arch:${open ? 1 : 0}`, archRows, {
    S: '#857c70',
    s: '#665f56',
    D: '#57514a',
    d: '#4a443d',
    V: '#7a7266',
    v: '#6e665b',
    K: '#8a8276',
    R: open ? '#d6b0ff' : '#6e4f94',
  });

// ------------------------------------------------------------------ the entrance: standing stones
/** A standing stone `h` pixels tall, its top leaning `lean` pixels (sign: which way), with a violet rune. */
export function menhirRows(h: number, lean: number): string[] {
  const W = 4 + Math.abs(lean) * 2 + 1;
  const rows: string[] = [];
  for (let y = 0; y < h; y++) {
    // the shift eases from the top (full lean) to none at the foot
    const shift = Math.round(lean * (1 - y / (h - 1)));
    const w = y === 0 ? 2 : y === 1 || y >= h - 2 ? 4 + (y >= h - 2 ? 1 : 0) : 4;
    const x0 = Math.floor((W - w) / 2) + shift;
    let row = '';
    for (let x = 0; x < W; x++) {
      const i = x - x0;
      if (i < 0 || i >= w) row += '.';
      else if (y === 5 && (i === 1 || i === 2)) row += 'R';
      else if (y === 4 && i === 1) row += 'R';
      else row += i === 0 ? 'L' : i === w - 1 ? 'D' : 'm';
    }
    rows.push(row);
  }
  return rows;
}
export const menhirSprite = (h: number, lean: number) =>
  fromMatrix(`delve:menhir:${h}:${lean}`, () => menhirRows(h, lean), { L: '#958c80', m: '#7d756a', D: '#5e574e', R: '#9a8fd6' });

// ------------------------------------------------------------------ the stairwell (flat: painted into the ground art)
/** The way down seen from above: a ring of worn stones around a hole, its treads going down away from the viewer. */
export const STAIRWELL = [
  '...........ssSSSSSSjs...........',
  '........sssssjSSSSSjssss........',
  '.....SjjsssssjSSSSSsssssssj.....',
  '....SSSSjssssswwwwjsssssjSSS....',
  '...SSSSSSwwwwwkkkkwwwwwjSSSSS...',
  '..jSSSSwwkkkkkkkkkkkkkkwwSSSSS..',
  '.sssjjwkkkkkkkkkkkkkkkkkkwSSjjs.',
  '.sssswkkkkkkkkkkkkkkkkkkkkwssss.',
  'sssswkkkkkk5555555555kkkkkkwssss',
  'jjsskkkkkkddddddddddddkkkkkkssss',
  'SSSSkkkkkk444444444444kkkkkkSSjj',
  'jSSSkkkkcccccccccccccccckkkkSSSj',
  '.SSSSkkk3333333333333333kkkSSSS.',
  '.jjjsskbbbbbbbbbbbbbbbbbbkjjSSj.',
  '..jssss222222222222222222ssssj..',
  '...jssssjaaaaaaaaaaaaaasssssj...',
  '....jssjSSSSSj1111SSSSSjsssj....',
  '.....jjjSSSSSsssssjSSSSSjjj.....',
  '........jjjSjsssssjSSjjj........',
  '...........jjjjjjjjjj...........',
];
const WELL_HOLE = { w: '#2c2723', k: '#070507', 1: '#8d8478', a: '#5d564e', 2: '#746c62', b: '#4a443e', 3: '#59524b', c: '#37322e', 4: '#3e3934', d: '#262220', 5: '#282421' };
/** At the entrance, under the sky; and on a floor below, cut in the darker rock. */
const WELL_PAL = { S: '#7d7468', s: '#6a6258', j: '#48423b', ...WELL_HOLE };
const WELL_PAL_DEEP = { S: '#554e46', s: '#474139', j: '#2e2a25', ...WELL_HOLE };

export const stairwellSprite = (deep: boolean) => fromMatrix(deep ? 'delve:well:deep' : 'delve:well', STAIRWELL, deep ? WELL_PAL_DEEP : WELL_PAL);

/** The warden's seal over a shut way down: a ring and two bars locked by a bright boss (a quarter; mirrored both ways). */
const SEAL_QUARTER = ['.....vvVVVV', '...vVv.....', '.vVv.......', '.V..vv.....', 'vV....vv...', 'VV......vv.', 'Vp.......Vp'];
export function sealRows(): string[] {
  const top = SEAL_QUARTER.map((r) => r + [...r].reverse().join(''));
  return [...top, ...top.slice().reverse()];
}
export const sealSprite = () => fromMatrix('delve:seal', sealRows, { v: '#8a5ccc', V: '#c88cff', p: '#f2deff' }, 'rgba(30,12,48,0.85)');
