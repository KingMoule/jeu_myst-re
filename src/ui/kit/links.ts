/**
 * Where a good comes from and what it is for, as this player may know it (docs/design/look2-ui.md "Links"). The one door
 * for tooltips and lists: when the data gains an index of its own (loot tables, quests), it is read here and every
 * window follows. Nothing is told early: a beast is named once its page names the good, a recipe once it is on its list.
 */
import { rowListed } from '../../game/bookfolk';
import { MAT } from '../../data/items';
import { PLAYER_RECIPES, STATION_NAMES, type Recipe } from '../../data/recipes';
import { sourcesOf } from '../../game/beastlore';
import { playerKnowsRecipe, repOf, repTier } from '../../game/contracts';
import type { Game } from '../../game/game';
import { recipeMakes } from '../text';

/** A recipe is listed from this many levels before it can be made. */
const AHEAD = 15;
const MADE = new Map<string, Recipe[]>();
const USED = new Map<string, Recipe[]>();
const put = (m: Map<string, Recipe[]>, id: string, r: Recipe) => void (m.get(id)?.push(r) ?? m.set(id, [r]));
for (const r of PLAYER_RECIPES) {
  if (r.outMat) put(MADE, r.outMat.id, r);
  for (const i of r.inputs) put(USED, i.id, r);
}

/** Can the player make it now, may they only see it, or is it not on any list yet? (a patron's secret: once they know your name) */
export function recipeState(g: Game, r: Recipe): 'open' | 'locked' | 'secret' | 'hidden' {
  // (a row of the item book that takes what cannot be had in this game)
  if (!rowListed(r, g.chunked)) return 'hidden';
  const secret = !playerKnowsRecipe(g.s, r);
  const lvl = g.level(r.skill);
  if (secret && repTier(repOf(g.s, r.patron!)) < 1) return 'hidden';
  if ((secret || lvl < r.level) && r.level > lvl + AHEAD) return 'hidden';
  return secret ? 'secret' : lvl < r.level ? 'locked' : 'open';
}

export interface ItemLinks {
  /** Beasts, by name. */
  beasts: string[];
  /** Recipes that make it, lowest level first. */
  made: Recipe[];
  /** Recipes that take it, the nearest to the player's level first. */
  uses: Recipe[];
}
export function linksOf(g: Game, id: string): ItemLinks {
  const seen = (l?: Recipe[]) => (l ?? []).filter((r) => recipeState(g, r) !== 'hidden');
  const off = (r: Recipe) => Math.abs(r.level - g.level(r.skill));
  return { beasts: sourcesOf(g.p, id), made: seen(MADE.get(id)).sort((a, b) => a.level - b.level), uses: seen(USED.get(id)).sort((a, b) => off(a) - off(b) || a.level - b.level) };
}

/** The first few names, and how many more there are. */
export function someOf(names: readonly string[], max = 4): string {
  const all = [...new Set(names)];
  return all.length <= max + 1 ? all.join(', ') : `${all.slice(0, max).join(', ')} and ${all.length - max} more`;
}
/** The two lines of a good's tooltip: what makes it, what takes it. '' when no list has it. */
export function linksHtml(l: Pick<ItemLinks, 'made' | 'uses'>): string {
  const by = l.made[0];
  const made = by ? `<div><span class="k-lead">Made at the ${STATION_NAMES[by.station]}:</span> ${by.inputs.map((i) => `${i.qty}× ${MAT[i.id].name}`).join(', ')}</div>` : '';
  return made + (l.uses.length ? `<div><span class="k-lead">Used for:</span> ${someOf(l.uses.map(recipeMakes))}</div>` : '');
}
