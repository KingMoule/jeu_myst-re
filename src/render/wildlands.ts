// What stands at the small places of the wild between the towns (docs/design/wild2.md §4), as render/firstlands.ts draws
// the first lands: one picture a place, by its state for this player, 1 pixel = 1/16 tile, the anchor the bottom centre.
import type { WildKind } from '../data/wildlands';
import { doneToday, landNum } from '../game/firstlands/common';
import type { Game } from '../game/game';
import { paint } from './firstlands';

/** The bank, and three reeds cut to three lengths, each with its mouth cut slantwise; `sung`: a ring on the water by them. */
const reedsRows = (sung: boolean): string[] =>
  paint(26, 32, (p) => {
    p(0, 28, 26, 4, 'o');
    p(2, 27, 20, 2, 'O');
    [[4, 14], [11, 8], [18, 2]].forEach(([x, y]) => {
      p(x, y, 4, 28 - y, 'v');
      p(x, y, 1, 28 - y, 'V');
      p(x + 3, y, 1, 28 - y, 'u');
      p(x, y, 2, 1, '.');
      p(x + 1, y + 2, 2, 2, 'k');
      for (let j = y + 7; j < 27; j += 7) p(x, j, 4, 1, 'u');
    });
    for (const [x, y, h] of [[1, 20, 8], [9, 19, 9], [16, 21, 7], [24, 18, 10]]) (p(x, y, 1, h, 'm'), p(x, y, 1, 2, 'M'));
    if (sung) (p(7, 30, 12, 1, 'A'), p(5, 31, 16, 1, 'a'));
  });
/** A leaning post with an arm out over the shore, and the lamp that hangs from it: cold, or burning. */
const lampRows = (lit: boolean): string[] =>
  paint(26, 40, (p) => {
    for (let y = 4; y < 38; y++) (p(5 + (y >> 4), y, 4, 1, 't'), p(5 + (y >> 4), y, 1, 1, 'T'), p(8 + (y >> 4), y, 1, 1, 'k'));
    p(4, 4, 18, 3, 'w');
    p(4, 4, 18, 1, 'T');
    p(10, 9, 3, 2, 't');
    p(19, 7, 1, 3, 'x');
    p(15, 10, 9, 2, 'x');
    p(15, 12, 9, 9, lit ? 'B' : 's');
    p(17, 14, 5, 6, lit ? 'c' : 'k');
    for (const x of [15, 19, 23]) p(x, 12, 1, 9, 'x');
    p(14, 21, 11, 2, 'x');
    p(1, 36, 15, 4, 's');
    p(2, 35, 6, 2, 'S');
    p(11, 35, 4, 2, 'S');
  });
/**
 * A turfed bank with three holes in it, a root over each and the earth thrown out before them; `shut`: all three stopped
 * with soil and stones. They look alike: which is which is the card's to say.
 */
const settRows = (shut: boolean): string[] =>
  paint(50, 27, (p) => {
    // the bank: its turf over its soil, lower at both ends
    const top = (x: number) => Math.round(3 + ((x - 24.5) / 25) ** 2 * 9 + (x % 7 === 3 ? 1 : 0));
    for (let x = 0; x < 50; x++) {
      const y = top(x);
      p(x, y, 1, 27 - y, 'O');
      p(x, y, 1, 4 + (x % 3), 'm');
      p(x, y, 1, 1 + (x % 2), 'M');
    }
    for (const [x, y, w] of [[1, 20, 4], [16, 14, 2], [32, 13, 2], [45, 19, 4], [16, 21, 2], [31, 22, 3]]) p(x, y, w, 1, 'o');
    for (const x of [5, 20, 35]) {
      // the mouth, and the lip worn round it
      p(x + 1, 11, 8, 13, 'o');
      p(x, 13, 10, 11, 'o');
      p(x + 2, 12, 6, 12, shut ? 'O' : 'x');
      p(x + 1, 14, 8, 10, shut ? 'O' : 'x');
      if (shut) for (const [i, j, w, h] of [[2, 14, 3, 2], [5, 17, 3, 3], [1, 19, 3, 3], [4, 22, 3, 2]]) (p(x + i, j, w, h, 's'), p(x + i, j, w, 1, 'S'));
      // the root it was dug under, one end down beside it
      p(x - 1, 9, 11, 2, 't');
      p(x, 9, 9, 1, 'T');
      p(x - 2, 10, 2, 5, 't');
      p(x + 9, 10, 2, 9, 't');
      p(x + 10, 19, 1, 3, 'k');
      // the doorstep
      p(x - 1, 24, 12, 3, 'v');
      p(x + 1, 24, 8, 1, 'V');
    }
  });
/** Cairns in a line, each a little its own: seven, or the six there are (as far from end to end). */
const rowRows = (n: number): string[] =>
  paint(62, 24, (p) => {
    for (let i = 0; i < n; i++) {
      const x = Math.round((i * 54) / (n - 1));
      const y = [2, 0, 3, 1, 4, 0, 2][i];
      p(x + 1, 22, 7, 2, 'm');
      for (const [dx, dy, w, h] of [[0, 17, 8, 5], [1, 12, 6, 5], [i % 2 ? 1 : 2, 8, 5, 4], [2, 4 + y, 4, 4 - y]]) {
        p(x + dx, dy, w, h, 's');
        p(x + dx, dy, w - 1, h - 1, 'S');
        p(x + dx, dy, w - 2, 1, 'H');
        p(x + dx, dy + h - 1, w, 1, 'x');
      }
      p(x + (i % 3), 18, 2, 2, 'M');
    }
  });
/** Every picture of a kind, by name (the tests draw them all). */
export const WILD_LOOKS: Record<WildKind, Record<string, () => string[]>> = {
  reeds: { still: () => reedsRows(false), sung: () => reedsRows(true) },
  wrecklamp: { cold: () => lampRows(false), lit: () => lampRows(true) },
  sett: { open: () => settRows(false), shut: () => settRows(true) },
  cairnrow: { seven: () => rowRows(7), six: () => rowRows(6) },
};
/** How high (tiles) each stands: the plate goes above it. */
export const WILD_HEIGHT: Record<WildKind, number> = { reeds: 1.9, wrecklamp: 2.4, sett: 1.6, cairnrow: 1.5 };

/** What a place shows this player now. */
export function wildLook(g: Game, id: string, kind: WildKind): string {
  switch (kind) {
    case 'reeds':
      return doneToday(g, id) ? 'sung' : 'still';
    case 'wrecklamp':
      return landNum(g, id) > 0 ? 'lit' : 'cold';
    case 'sett':
      return doneToday(g, id) ? 'shut' : 'open';
    case 'cairnrow':
      return doneToday(g, id) ? 'six' : 'seven';
  }
}
