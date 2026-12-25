// Small wording helpers for interface strings (DOM-free, tested in tests/uitext.test.ts).
import { fmtDuration, fmtGold } from '../core/util';
import { BASE, MAT } from '../data/items';
import type { Recipe } from '../data/recipes';

/** "1 guest", "3 guests", "1,204 kills": the count (en-US grouping) and the word that fits it. */
export function plural(n: number, one: string, many = one + 's'): string {
  return `${Math.round(n).toLocaleString('en-US')} ${Math.round(n) === 1 ? one : many}`;
}

/** A sum in block letters, its unit small beside it (there a "g" is a capital, and reads as a weight). Html. */
export const coinHtml = (gold: number): string => fmtGold(gold).replace(/ ?(g|gold)$/, '<i>$1</i>');

/** What a recipe makes, as the player reads it: a recipe's own name may hold ids ("Cook food_minnow", "Copper sword_1h"). */
export function recipeMakes(r: Pick<Recipe, 'name' | 'outMat'>): string {
  return r.outMat ? MAT[r.outMat.id].name : r.name.replace(/(\w+)$/, (w) => BASE[w]?.name ?? w);
}

/** Glues a short phrase so a narrow line never breaks inside it ("2d 17h left" stays on one line). */
export function keepTogether(s: string): string {
  return s.replace(/ /g, ' ');
}

/**
 * The Contract Board header's urgent summary: '' with no urgent notice (an urgent one has `from`), else
 * "1 urgent · ends in 2h 22m" or "3 urgent · first ends in 12m 5s" (the soonest one; time never below 0).
 */
export function urgentSummary(open: readonly { from?: unknown; expiresAt: number }[], now: number): string {
  const urgent = open.filter((c) => !!c.from);
  if (!urgent.length) return '';
  const soonest = Math.max(0, Math.min(...urgent.map((c) => c.expiresAt)) - now);
  return `${urgent.length} urgent · ${urgent.length > 1 ? 'first ends' : 'ends'} in ${fmtDuration(soonest)}`;
}
