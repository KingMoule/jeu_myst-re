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
 * A turfed bank with three holes in it, each its own size and height, roots over the mouths and the earth trodden out
 * before them; `shut`: all three stopped with soil and stones. The day's order is on the card, never here.
 */
const settRows = (shut: boolean): string[] =>
  paint(58, 30, (p) => {
    // the bank: grass over a shoulder of earth, lower and lower to both ends
    const top = (x: number) => Math.round(2 + (Math.abs(x - 27) / 30) ** 2.4 * 17 + (x % 9 === 4 ? 1 : 0) - (x % 13 === 6 ? 1 : 0));
    for (let x = 0; x < 58; x++) {
      const y = top(x);
      p(x, y, 1, 30 - y, 'l');
      p(x, y, 1, 3 + ((x * 5) % 3), 'L');
      p(x, 27 + (x % 2), 1, 3 - (x % 2), 'm');
      if (x % 4 === 1) p(x, y + 8 + ((x * 7) % 9), 1, 2, 'L');
      if (x % 5 === 3) p(x, y + 7 + ((x * 3) % 11), 1, 2, 'm');
    }
    for (const [cx, base, r, h] of [[11, 27, 6, 12], [29, 23, 5, 11], [46, 27, 6, 11]]) {
      // the earth round the mouth, and what was thrown out of it
      for (let i = -r - 2; i <= r + 2; i++) {
        const up = Math.round((h + 3) * Math.sqrt(1 - (i / (r + 3)) ** 2));
        p(cx + i, base - up, 1, up + 2, 'O');
        p(cx + i, base - up, 1, 1, 'o');
        p(cx + i, base + 1, 1, i % 3 ? 2 : 1, i % 2 ? 'o' : 'O');
      }
      // the hole itself, round at the top
      for (let i = -r + 1; i < r; i++) {
        const up = Math.round(h * Math.sqrt(1 - (i / r) ** 2));
        p(cx + i, base - up, 1, up, shut ? 'o' : 'k');
        if (shut) p(cx + i, base - up + ((i + r) % 3), 1, 1, 'O');
      }
      if (shut) for (const [i, j, w] of [[-3, 9, 3], [1, 7, 3], [-4, 5, 4], [1, 3, 4], [-2, 2, 3]]) (p(cx + i, base - j, w, 2, 's'), p(cx + i, base - j, w - 1, 1, 'S'));
      // roots: one along the lip, its ends let down on either side, one hanging in the way
      p(cx - 4, base - h - 1, 8, 1, 'w');
      p(cx - r - 1, base - h + 1, 3, 1, 'w');
      p(cx - r - 1, base - h + 2, 1, 5, 't');
      p(cx + 4, base - h, 3, 1, 'w');
      p(cx + r, base - h + 1, 1, 7, 't');
      if (!shut) (p(cx + 2, base - h, 1, 4, 'w'), p(cx + 1, base - h + 4, 1, 2, 't'), p(cx - 2, base - h, 1, 2, 't'));
    }
  });
/** Cairns in a line, each a little its own, the ground open between them: seven, or the six there are (as far from end to end). */
const rowRows = (n: number): string[] =>
  paint(75, 24, (p) => {
    for (let i = 0; i < n; i++) {
      const x = Math.round((i * 66) / (n - 1));
      const tall = [1, 0, 2, 0, 1, 2, 0][i];
      // (from the ground up: how far in, how wide, how high; no two stones of a pile sit square)
      const pile = [[0, 9, 5], [1, 7, 4], [i % 2 ? 1 : 3, 5, 4], [i % 3 ? 3 : 2, 4, 3], [i % 2 ? 4 : 3, 3, 3]].slice(0, 5 - (tall >> 1));
      let y = 23 - (tall ? 0 : 1);
      pile.forEach(([dx, w, h], k) => {
        y -= h;
        const pale = (i + k) % 3 === 0;
        p(x + dx, y, w, h, pale ? 'S' : 's');
        p(x + dx, y, w - 2, 1, pale ? 'H' : 'S');
        p(x + dx, y + h - 1, w, 1, 'x');
        p(x + dx + w - 1, y + 1, 1, h - 1, 'x');
      });
      p(x - (x ? 1 : 0), 22, 9, 2, 'm');
      p(x + 1 + (i % 4), 19, 2, 2, 'M');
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
export const WILD_HEIGHT: Record<WildKind, number> = { reeds: 1.9, wrecklamp: 2.4, sett: 1.9, cairnrow: 1.5 };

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
