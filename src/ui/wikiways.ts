/**
 * The ways into the Marchbook (docs/design/wiki.md §3.4): which article a thing under the mouse or the finger is, in the world, in a
 * window, or named in a toast. Reads only; what is not open for the player has no article (game/wiki.ts `articleOf`).
 */
import { MONSTER, RIFT_BOSSES } from '../data/monsters';
import { RECIPE } from '../data/recipes';
import { TRAP_TIER } from '../data/trapping';
import type { Game, Monster } from '../game/game';
import { placeAt } from '../game/places';
import { STAIR_WARDEN } from '../game/spoils';
import { articleOf } from '../game/wiki';
import { newHoverHit, pickHover } from '../render/hover';

const hit = newHoverHit();

/** Which of the great ones a foe is, if it is one (the keys of game/spoils.ts' record). */
function bossOf(g: Game, m: Monster): string | undefined {
  if (m.worldBoss) return m.worldBoss;
  if (m.boss) return RIFT_BOSSES.find((b) => b.name === m.name)?.id;
  if (g.delve?.wardenId === m.id) return STAIR_WARDEN;
  // (the two beasts of a place go by it; articleOf knows no other place as a boss)
  return m.place;
}

/**
 * The article of what stands at (wx, wy): a foe, a node, a warren or a place; '' for a foe or a node that has none yet, null for nothing
 * (a place not found is nothing: it must not show by an answer). `three`: the 3D view.
 */
export function articleAtWorld(g: Game, wx: number, wy: number, three: boolean): string | null {
  const { obj } = pickHover(g, wx, wy, hit, three);
  const m = g.monsters.find((o) => o === obj);
  if (m) return articleOf(g, { boss: bossOf(g, m), mob: m.def.id }) ?? '';
  if (g.delve) return null;
  const tx = Math.floor(wx), ty = Math.floor(wy);
  // (a tree cut down or a vein worked out is that tree still)
  const warren = g.world.warrenAt?.get(g.world.idx(tx, ty));
  const node = g.world.nodeOn(tx, ty)?.def.id ?? (warren && `warren_${TRAP_TIER[warren.tier].critter}`);
  const place = placeAt(g, tx, ty)?.id;
  return articleOf(g, { node, boss: place, place }) ?? (node ? '' : null);
}

/**
 * The article of what a window shows at `el`: a good (by its tooltip, a market row, a board chip), what a recipe makes, a skill's row,
 * or an element that names one (`data-read`); '' for a good that has none yet. `goodOf`: which good a tooltip is about (UI.goodOfTip).
 */
export function articleAtElement(g: Game, el: Element, goodOf: (tip: string) => string | undefined): string | null {
  const near = (key: string) => el.closest<HTMLElement>(`[data-${key}]`)?.dataset[key];
  const read = near('read');
  if (read) return read;
  const tip = near('tip');
  const mat = (tip ? goodOf(tip) : undefined) ?? near('mat') ?? near('good') ?? RECIPE[near('recipe') ?? '']?.outMat?.id;
  return articleOf(g, { mat, skill: near('pin') }) ?? (mat ? '' : null);
}

/** The beasts by their names, the longest first ("Dire Wolf" before "Wolf"). */
const NAMED = Object.values(MONSTER)
  .map((d) => [d.regional?.title ?? d.name, `beast.${d.id}`] as const)
  .sort((a, b) => b[0].length - a[0].length);
/** The article a lore toast is about, by the name in it: the kill that opens a page says so before the next look for news. */
export const articleNamed = (text: string): string | null => (text.startsWith('📜') ? (NAMED.find(([name]) => text.includes(name))?.[1] ?? null) : null);
