/**
 * The stockade out in the Mirefen (game/outpost.ts): its palisade stakes, the lintel over its gate and its watchfire,
 * as pixel-art sprites (voxel models in 3D). One sprite pixel is 1/16 tile; anchors are the bottom centre.
 */
import { STAKE_POST_L, STAKE_POST_R, STAKE_SIDE } from '../game/world';
import { fromMatrix } from './sprites';

const STAKE_PAL = { L: '#a07e52', l: '#7c5e3c', d: '#543e28', t: '#d2b88a', r: '#c4a46a', m: '#5a7440' };
/** Height of the palisade's stakes and of its gateposts (sprite pixels). */
export const STAKE_H = 18;
export const POST_H = 23;

/** A trunk `w` wide at column x0, `h` tall, standing on the sprite's bottom row: a sharpened top, lit on its left. */
function trunk(rows: string[][], x0: number, w: number, h: number) {
  const H = rows.length;
  for (let k = 0; k < h; k++) {
    const y = H - h + k;
    for (let i = 0; i < w; i++) {
      const edge = i === 0 || i === w - 1;
      let c = i === w - 1 ? 'd' : i < (w >> 1) ? 'L' : 'l';
      // the point: a pale cut, two rows to a sharp tip
      if (k === 0) c = edge ? '.' : 't';
      else if (k === 1) c = edge ? (i === 0 ? 'l' : 'd') : 't';
      rows[y][x0 + i] = c;
    }
  }
}

function lash(rows: string[][], y: number, x0: number, x1: number) {
  for (let x = x0; x <= x1; x++) rows[y][x] = 'r';
}

/**
 * A run of palisade: `v` 0..3 three trunks across the tile (heights vary), +STAKE_SIDE the same seen end-on (one
 * trunk: classic 2D draws the side walls so), STAKE_POST_L / _R the taller gateposts.
 */
export function stakeRows(v: number): string[] {
  const post = v === STAKE_POST_L || v === STAKE_POST_R;
  const H = post ? POST_H : STAKE_H;
  const rows = Array.from({ length: H }, () => Array(14).fill('.'));
  const k = v % STAKE_SIDE;
  if (post) {
    trunk(rows, 4, 6, POST_H);
    // a lashing ring and a pale carved band under the point
    lash(rows, POST_H - 7, 4, 9);
    lash(rows, POST_H - 13, 4, 9);
    for (let x = 5; x < 9; x++) rows[4][x] = 't';
  } else if (v >= STAKE_SIDE && v < STAKE_SIDE * 2) {
    trunk(rows, 5, 4, STAKE_H - 1 + (k & 1));
    lash(rows, STAKE_H - 6, 5, 8);
    lash(rows, STAKE_H - 11, 5, 8);
  } else {
    const hs = [STAKE_H - ((k + 1) % 3), STAKE_H - (k % 2) * 2, STAKE_H - ((k + 2) % 3)];
    for (let i = 0; i < 3; i++) trunk(rows, i * 5, 4, hs[i]);
    // two lashings across all three, through the gaps
    lash(rows, STAKE_H - 6, 0, 13);
    lash(rows, STAKE_H - 11, 0, 13);
  }
  // moss creeping up from the marsh
  const last = rows[H - 1];
  for (let x = 0; x < 14; x++) if (last[x] !== '.' && (x * 7 + k * 3) % 5 === 0) last[x] = 'm';
  return rows.map((r) => r.join(''));
}

export function stakeSprite(v: number): HTMLCanvasElement {
  return fromMatrix(`prop:stake:${v}`, () => stakeRows(v), STAKE_PAL);
}

/**
 * The beam over the gate, from one gatepost's centre to the other's (4 tiles), with the stockade's board hanging
 * from it: only its top rows are filled, so it stands on the posts. Anchored at the middle of the gate.
 */
export function lintelRows(): string[] {
  const W = 62;
  const rows = Array.from({ length: POST_H }, () => Array(W).fill('.'));
  for (let x = 0; x < W; x++) {
    rows[3][x] = 'L';
    rows[4][x] = 'l';
    rows[5][x] = 'd';
  }
  // lashed to the posts at both ends
  for (const x0 of [0, W - 6]) for (let x = x0; x < x0 + 6; x++) (rows[2][x] = 'r'), (rows[6][x] = 'r');
  // the board on two cords: a reed-cutter's sickle burned into it
  const b0 = 21;
  const b1 = 40;
  for (const x of [b0 + 2, b1 - 2]) rows[6][x] = rows[7][x] = 'r';
  for (let y = 8; y <= 13; y++)
    for (let x = b0; x <= b1; x++) rows[y][x] = y === 8 || y === 13 || x === b0 || x === b1 ? 'd' : 'b';
  const sickle: [number, number][] = [[29, 10], [30, 9], [31, 9], [32, 9], [33, 10], [33, 11], [32, 12], [27, 12], [28, 11], [29, 11]];
  for (const [x, y] of sickle) rows[y][x] = 'k';
  return rows.map((r) => r.join(''));
}

export function lintelSprite(): HTMLCanvasElement {
  return fromMatrix('prop:lintel', lintelRows, { ...STAKE_PAL, b: '#b8935e', k: '#3a2818' });
}

/** The watchfire: logs crossed on a ring of stones, two flicker frames. */
const FIRE = [
  ['.....f......', '....fFf..f..', '...fFWFf.f..', '..fFWWWFfF..', '..fFWWWFFf..'],
  ['......f.....', '..f..fFf....', '..f.fFWFf...', '..FfFWWWFf..', '..fFFWWWFf..'],
];
const FIRE_BASE = ['.sLlfFFflLs.', 'sSsLlLlLlsSs', 'sSSssssssSSs', '.sSSssssSSs.'];
export const FIRE_LIGHT_H = 0.45;

export function watchfireSprite(frame: number): HTMLCanvasElement {
  const f = frame & 1;
  return fromMatrix(`prop:watchfire:${f}`, () => [...FIRE[f], ...FIRE_BASE], { f: '#ff8a2a', F: '#ffc04a', W: '#fff2c8', L: '#7c5e3c', l: '#543e28', s: '#5e5a54', S: '#86827a' });
}
