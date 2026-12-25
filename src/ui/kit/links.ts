/**
 * Where a good comes from and what it is for, as this player may know it (docs/design/look2-ui.md "Links"). The one door
 * for tooltips and lists: when the data gains an index of its own (loot tables, quests), it is read here and every
 * window follows. Nothing is told early: a beast is named once its page names the good, a recipe once it is on its list.
 */
import { rowListed } from '../../game/bookfolk';
import { escapeHtml } from '../../core/util';
import { ITEM } from '../../data/itembook';
import { MAT } from '../../data/items';
import { PLAYER_RECIPES, STATION_NAMES, type Recipe } from '../../data/recipes';
import { SKILL_BY_ID } from '../../data/skills';
import { sourcesOf } from '../../game/wiki';
import { knowsRecipe, repOf, repTier } from '../../game/contracts';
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

/** Can the player make it now, may they only see it, or is it not on any list yet? (a patron's secret: once they know your name; a quest's: once it is taken) */
export function recipeState(g: Game, r: Recipe): 'open' | 'locked' | 'secret' | 'hidden' {
  // (a row of the item book that takes what cannot be had in this game)
  if (!rowListed(r, g.chunked)) return 'hidden';
  const secret = !knowsRecipe(g, r);
  const lvl = g.level(r.skill);
  // (what a quest teaches: on the list once that quest is under way)
  if (secret && (r.quest ? !g.p.quests?.a[r.quest] : repTier(repOf(g.s, r.patron!)) < 1)) return 'hidden';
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

/** What a recipe makes, and where and from what level: "Green Eye Locket (Trophy Lodge, Talismanry 13)". */
export const madeAt = (r: Recipe): string => `${recipeMakes(r)} (${STATION_NAMES[r.station]}, ${SKILL_BY_ID[r.skill].name} ${r.level})`;
/** So many products are listed, one to a line, and one more when it is the last. */
const USES = 3;
function usesHtml(uses: readonly Recipe[]): string {
  // (a thing made in two ways has one line: the way nearest to the player's level)
  const all = uses.filter((r, i) => uses.findIndex((x) => recipeMakes(x) === recipeMakes(r)) === i);
  const some = all.length <= USES + 1 ? all : all.slice(0, USES);
  const more = all.length > some.length ? `<div class="dim">and ${all.length - some.length} more</div>` : '';
  return `<div><span class="k-lead">Used for:</span>${some.map((r) => `<div>${escapeHtml(madeAt(r))}</div>`).join('')}${more}</div>`;
}
/** A strange good the board may ask for (contracts.ts `oddAsk`): that somebody may, never who or why. '' for the rest. */
export const askedLine = (id: string): string => (ITEM[id]?.ask ? '<div>Sometimes asked for on the Contract Board</div>' : '');
/** The lines of a good's tooltip: what makes it, what takes it. '' when no list has it. */
export function linksHtml(l: Pick<ItemLinks, 'made' | 'uses'>): string {
  const by = l.made[0];
  const made = by ? `<div><span class="k-lead">Made at the ${STATION_NAMES[by.station]}:</span> ${by.inputs.map((i) => `${i.qty}× ${MAT[i.id].name}`).join(', ')}</div>` : '';
  return made + (l.uses.length ? usesHtml(l.uses) : '');
}
