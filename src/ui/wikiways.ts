/**
 * The ways into the Marchbook (docs/design/wiki2.md §5): what is under the mouse or the finger, in the world, in a window, or named in a
 * toast. Reads only, and says only what is there to be seen; whether it has a page is the book's to say (ui/book.ts).
 */
import { MONSTER, RIFT_BOSSES } from '../data/monsters';
import { PLAYER_RECIPES, RECIPE } from '../data/recipes';
import { TRAP_TIER } from '../data/trapping';
import type { Game, Monster } from '../game/game';
import { placeAt } from '../game/places';
import { STAIR_WARDEN } from '../game/spoils';
import { articleOf } from '../game/wiki';
import { unstirred } from '../game/wild/cairn';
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

/** A thing one may look up, as the world or a window has it (BookDoor.find says whether it has a page). */
export interface What {
  mob?: string;
  boss?: string;
  node?: string;
  place?: string;
  mat?: string;
  gear?: string;
  recipe?: string;
  skill?: string;
  station?: string;
  /** A page by its id, and a line of it. */
  id?: string;
  row?: string;
}
/** What a tooltip is about (UI.goodOfTip). */
export type TipThing = Pick<What, 'mat' | 'gear'>;

/** The benches that make something. */
const BENCHES: ReadonlySet<string> = new Set(PLAYER_RECIPES.map((r) => r.station));

/**
 * What stands at (wx, wy): a foe, a node, a warren, a place or a bench; null for nothing (a place not found is nothing: it must not show
 * by an answer). `three`: the 3D view.
 */
export function thingAtWorld(g: Game, wx: number, wy: number, three: boolean): What | null {
  const { obj } = pickHover(g, wx, wy, hit, three);
  const m = g.monsters.find((o) => o === obj);
  if (m) return unstirred(m) ? null : { boss: bossOf(g, m), mob: m.def.id }; // (a heap is only stones until it stirs)
  if (g.delve) return null;
  const tx = Math.floor(wx), ty = Math.floor(wy);
  // (a tree cut down or a vein worked out is that tree still)
  const warren = g.world.warrenAt?.get(g.world.idx(tx, ty));
  const node = g.world.nodeOn(tx, ty)?.def.id ?? (warren && `warren_${TRAP_TIER[warren.tier].critter}`);
  const place = placeAt(g, tx, ty)?.id;
  const found = place !== undefined && articleOf(g, { boss: place, place }) !== null;
  if (node) return found ? { node, boss: place, place } : { node };
  if (found) return { boss: place, place };
  // (in a drawn town a bench is its whole building, as for a click)
  const st = g.world.stations.find((s) => s === obj || (s.x === tx && s.y === ty));
  return st && BENCHES.has(st.id) ? { station: st.id } : null;
}

/**
 * What a window shows at `el`: a page it names (`data-read`), a good or a piece of gear (by its tooltip, a market row, a board chip), a
 * recipe's row, a trade's. `thingOf`: what a tooltip is about (UI.goodOfTip).
 */
export function thingAtElement(el: Element, thingOf: (tip: string) => TipThing | undefined): What | null {
  const near = (key: string) => el.closest<HTMLElement>(`[data-${key}]`)?.dataset[key];
  const read = near('read');
  if (read) return { id: read, row: near('row') };
  const tip = near('tip'), recipe = near('recipe');
  const made = recipe ? RECIPE[recipe] : undefined;
  const of = tip ? thingOf(tip) : undefined;
  // (what the row makes leads to the row's own line of its page; what it takes, to that good)
  if (of && !(made && ((of.mat && of.mat === made.outMat?.id) || (of.gear && of.gear === made.outGear?.base)))) return of;
  const mat = near('mat') ?? near('good');
  if (mat) return { mat };
  if (made) return { recipe };
  const skill = near('pin');
  return skill ? { skill } : null;
}

/** The beasts by their names, the longest first ("Dire Wolf" before "Wolf"). */
const NAMED = Object.values(MONSTER)
  .map((d) => [d.regional?.title ?? d.name, `beast.${d.id}`] as const)
  .sort((a, b) => b[0].length - a[0].length);
/** The article a lore toast is about, by the name in it: the kill that opens a page says so before the next look for news. */
export const articleNamed = (text: string): string | null => (text.startsWith('📜') ? (NAMED.find(([name]) => text.includes(name))?.[1] ?? null) : null);
