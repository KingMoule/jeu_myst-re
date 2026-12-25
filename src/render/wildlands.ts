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
/** Every picture of a kind, by name (the tests draw them all). */
export const WILD_LOOKS: Record<WildKind, Record<string, () => string[]>> = {
  reeds: { still: () => reedsRows(false), sung: () => reedsRows(true) },
  wrecklamp: { cold: () => lampRows(false), lit: () => lampRows(true) },
};
/** How high (tiles) each stands: the plate goes above it. */
export const WILD_HEIGHT: Record<WildKind, number> = { reeds: 1.9, wrecklamp: 2.4 };

/** What a place shows this player now. */
export function wildLook(g: Game, id: string, kind: WildKind): string {
  switch (kind) {
    case 'reeds':
      return doneToday(g, id) ? 'sung' : 'still';
    case 'wrecklamp':
      return landNum(g, id) > 0 ? 'lit' : 'cold';
  }
}
