import { ITEM, PATTERN } from '../data/itembook';
import { BASE, MAT, type Slot } from '../data/items';
import { MARKET_GROUPS } from '../data/marketgroups';
import { PLAYER_RECIPES, type Recipe, type StationId } from '../data/recipes';
import { TALISMAN } from '../data/talismans';
import { rowListed } from './bookfolk';
import { knowsRecipe, repOf, repTier } from './contracts';
import type { Game } from './game';
import { bagSize } from './inventory';
import { packOf } from './leatherwork';

/**
 * Which recipes a player may see, and which make or take a good: one answer for the benches, the tips and the Marchbook.
 * DOM-free; reads only.
 */

/** A recipe is listed from this many levels before it can be made. */
export const AHEAD = 15;

/** The recipes that make a good, and those that take it, in PLAYER_RECIPES order. */
export const MADE: ReadonlyMap<string, readonly Recipe[]> = byGood((r) => (r.outMat ? [r.outMat.id] : []));
export const USED: ReadonlyMap<string, readonly Recipe[]> = byGood((r) => r.inputs.map((i) => i.id));
function byGood(ids: (r: Recipe) => string[]): Map<string, Recipe[]> {
  const m = new Map<string, Recipe[]>();
  for (const r of PLAYER_RECIPES) for (const id of ids(r)) void (m.get(id)?.push(r) ?? m.set(id, [r]));
  return m;
}

/**
 * Can the player make it now, may they only see it, or is it not on any list yet? (a patron's secret: once they know your name; a quest's: once it is taken)
 * `lvl`: as if they stood at that level of its skill.
 */
export function recipeState(g: Game, r: Recipe, lvl = g.level(r.skill)): 'open' | 'locked' | 'secret' | 'hidden' {
  // (a row of the item book that takes what cannot be had in this game)
  if (!rowListed(r, g.chunked)) return 'hidden';
  const secret = !knowsRecipe(g, r);
  if (secret && (r.quest ? !g.p.quests?.a[r.quest] : repTier(repOf(g.s, r.patron!)) < 1)) return 'hidden';
  if ((secret || lvl < r.level) && r.level > lvl + AHEAD) return 'hidden';
  return secret ? 'secret' : lvl < r.level ? 'locked' : 'open';
}

/** What a recipe makes, as it is read: a talisman's or a pattern's own name, the good, or the tier and the base ("Iron Sword"). */
export const recipeLabel = (r: Recipe): string =>
  TALISMAN[r.id]?.name ?? (PATTERN[r.id] ? r.name : r.outMat ? MAT[r.outMat.id].name : r.name.replace(/(\w+)$/, (w) => BASE[w]?.name ?? w));

const WORN: Partial<Record<Slot, string>> = { weapon: 'Arms', offhand: 'Arms', ring: 'Talismans', amulet: 'Talismans' };
/** The group a recipe stands under at its bench: gear by where it goes, goods as on the Trading Post's list. */
export const craftKind = (r: Recipe): string =>
  r.outBags ? 'Packs' : r.outGear ? WORN[BASE[r.outGear.base].slot] ?? 'Armour' : MARKET_GROUPS.find(([, ids]) => ids.includes(r.outMat!.id))?.[0] ?? 'Other goods';

/** What a bench lists for this player, by level; a pack no bigger than the bags is no row. */
export const recipesAt = (g: Game, st: StationId): Recipe[] =>
  PLAYER_RECIPES.filter((r) => r.station === st && recipeState(g, r) !== 'hidden' && bagSize(g.p.inv) < (packOf(r.id)?.bags ?? Infinity)).sort((a, b) => a.level - b.level);

/** The item book holds a riddle about where it is found, instead of a source. */
export const hasRiddle = (id: string): boolean => !!ITEM[id]?.hint;
