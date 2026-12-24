/**
 * What adventurers do with the item book's goods (data/itembook.ts), by rule and never by name: hunters and gatherers come
 * by them (bookdrops.ts) and sell what they do not want; a maker keeps one row in mind and bids for what it takes; whoever
 * an entry's `wanted` names buys the thing and uses it up as they do the older ones. No dice, nothing saved: everything is
 * worked out from who they are, the hour and the prices.
 */
import { BOOK_AIMS, BOOK_IDS, BOOK_RECIPES, BOOK_TALISMANS, ITEM, ITEMS, PATTERN, type From, type ItemEntry } from '../data/itembook';
import { MAT } from '../data/items';
import { MONSTER, REALM2_MONSTERS } from '../data/monsters';
import { REALM2_REGIONS } from '../data/realm2';
import { RECIPES, type Recipe } from '../data/recipes';
import { levelForXp } from '../data/skills';
import { PATTERN_VALUE } from './bookgear';
import { totalLevel, type AgentState } from './state';

const BOOK: ReadonlySet<string> = new Set(BOOK_IDS);
/** The book's rows: out of the makers' best few (sim.ts knownRecipes), made through `bookReady` only. */
export const BOOK_ROWS: ReadonlySet<Recipe> = new Set(BOOK_RECIPES);
/** The draughts adventurers drink at a hunt's start, whatever they do (sim.ts agentDrinkTonic knows the older kinds by their stat). */
export const BOOK_HUNT_TONICS: ReadonlySet<string> = new Set(ITEMS.filter((e) => e.buff && (e.buff.stat === 'moveSpeed' || e.buff.stat === 'evasion')).map((e) => e.id));
/** What they eat on an outing beside their usual food. */
export const BOOK_DISHES: readonly string[] = ITEMS.filter((e) => e.heal).map((e) => e.id);

// ------------------------------------------------------------------ what is not to be had here
const CLOSED_BOSS = (boss: string) => boss.startsWith('wb_') || boss.startsWith('rift') || boss === 'warden';
const REALM_KIND: ReadonlySet<string> = new Set(REALM2_MONSTERS.map((d) => d.id));
const FAMILIES: ReadonlySet<number> = new Set(REALM2_REGIONS.map((r) => r.family));
/** Is a source open: on the shared realm no rift, colossus or Stair (sim.ts absentGoods); in the solo game none of the realm's own kinds. */
function open(f: From, realm: boolean): boolean {
  if ('boss' in f) return !realm || !CLOSED_BOSS(f.boss);
  if ('beast' in f) return realm ? !MONSTER[f.beast] || REALM_KIND.has(f.beast) || FAMILIES.has(MONSTER[f.beast].zone) : !REALM_KIND.has(f.beast);
  return true;
}
/** The book's goods nobody can come by here: every way to them is shut, or takes what is (`closed`: older goods that are). */
export function bookShut(realm: boolean, closed: ReadonlySet<string> = new Set()): ReadonlySet<string> {
  const shut = new Set(BOOK_IDS);
  for (let moved = true; moved; ) {
    moved = false;
    for (const id of shut) {
      const e = ITEM[id];
      const had = !!e.fired || e.from?.some((f) => open(f, realm)) || RECIPES.some((r) => r.outMat?.id === id && r.inputs.every((i) => !shut.has(i.id) && !closed.has(i.id)));
      if (had) (shut.delete(id), (moved = true));
    }
  }
  return shut;
}
const SHUT = [bookShut(false), bookShut(true)] as const;
/** The same for the solo game and the shared realm, worked out once. */
export const shutHere = (realm: boolean): ReadonlySet<string> => SHUT[realm ? 1 : 0];
/** Is a row to be listed here: not one that takes what cannot be had. */
export const rowListed = (r: Recipe, realm: boolean): boolean => !BOOK_ROWS.has(r) || r.inputs.every((i) => !shutHere(realm).has(i.id));

// ------------------------------------------------------------------ makers
/** What they pay at most for all a row takes: this share of what its work is worth to them... */
const PAYS = 0.8;
/** ...and no more a piece than this times its worth. */
const OVER_WORTH = 1.5;
/** Others' standing bids for a good at which nobody adds one. */
const BID_CAP = 24;
/** A maker thinks of something else after so long (seconds): long enough for a rare part to be bid for and come. */
const MIND = 7200;

/** What others bid for draws makers to it: a batch asked for counts as much as all it leaves them, up to so many. */
const ASKED = 6;
/** So many sets of what a row takes are bought at once, where it makes goods and its key is to be had under its worth: a glut gets worked up. */
const SETS = 4;

const hash = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
};
const mix = (h: number): number => {
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};
interface Row {
  r: Recipe;
  /** The good that brings a maker to it: the first of the book's it takes, else the first it takes. */
  key: Recipe['inputs'][number];
  /** The worth of all it takes. */
  worth: number;
  /** A pattern's name, or a carving's: no second one while the first is unsold. */
  name?: string;
  /** Its number in a maker's draw. */
  salt: number;
}
const CARVED: ReadonlyMap<string, string> = new Map(BOOK_TALISMANS.map((t) => [t.id, t.name]));
const rowOf = (r: Recipe): Row => ({ r, salt: hash(r.id), key: r.inputs.find((i) => BOOK.has(i.id)) ?? r.inputs[0], worth: r.inputs.reduce((s, i) => s + (MAT[i.id]?.baseValue ?? 0) * i.qty, 0), name: PATTERN[r.id]?.name ?? CARVED.get(r.id) });
const ALL: readonly Row[] = BOOK_RECIPES.map(rowOf);
const STEADY: ReadonlySet<string> = new Set(BOOK_AIMS.map((x) => x.id));
/** The rows a steady good of the book goes in with nothing rare beside it: bid for by today's rule (kilnfolk.ts aimBids), not kept in mind. */
export const AIM_FED: readonly Recipe[] = BOOK_RECIPES.filter((r) => r.outMat && r.inputs.some((i) => STEADY.has(i.id)) && r.inputs.every((i) => STEADY.has(i.id) || !BOOK.has(i.id)));
/**
 * They press motes (docs/design/items2.md §5.3) only while the pressed one is this far over its worth, or the many small
 * ones would drown it, and the radiant one never: so few change hands that five a day took a third off its price (§5.7:
 * motes hold theirs; scripts/motebench.ts). That row is the players'.
 */
const PRESS_OVER = 1.2;
const idlePress = ({ r }: Row, price: (mat: string) => number): boolean => r.station === 'runestone' && !!r.outMat && !BOOK.has(r.outMat.id) && (r.outMat.id === 'mote_radiant' || price(r.outMat.id) < PRESS_OVER * MAT[r.outMat.id].baseValue);
const PIECES: readonly Row[] = ALL.filter((x) => x.r.outGear);
const MADE: readonly Row[] = ALL.filter((x) => x.r.outMat && !AIM_FED.includes(x.r));

/** What a row's work is worth to who makes it: a pattern's or a carving's by its goods (bookgear.ts), a good's by its price. */
const valueOf = (x: Row, price: (mat: string) => number): number => (x.r.outMat ? price(x.r.outMat.id) * x.r.outMat.qty : PATTERN_VALUE * x.worth);
/**
 * What it costs them: the book's goods at their price, older ones too, but at no more than half over their worth (they mostly
 * make those, and one dear day of bars must not stop a row for good), and at their worth where the piece is a pattern.
 */
function costOf(x: Row, price: (mat: string) => number): number {
  let cost = 0;
  for (const i of x.r.inputs) {
    const worth = MAT[i.id].baseValue;
    cost += (BOOK.has(i.id) ? price(i.id) : x.name ? worth : Math.min(price(i.id), OVER_WORTH * worth)) * i.qty;
  }
  return cost;
}

/**
 * The row a maker has in mind for two hours: gear every other time. Of what they can make and what leaves them a fifth,
 * one drawn by their own hash, each with a chance as great as its weight: more the more it leaves, the more others bid for
 * it, the more its key lies about unsold, most of all what they hold the key of, and less the further it is under their
 * skill (gear most of all: a master does not cut whistles). So makers spread over the rows, and what is asked for is made. `absent`: the older goods not to be had here
 * (sim.ts absentGoods); `offer`: what a good sells for now, the best bid for it if that is more; `bidQty`: the bids standing; `unsold`: is a piece of theirs of that name still on the board?
 */
export function bookMind(
  a: AgentState,
  now: number,
  realm: boolean,
  mason: boolean,
  price: (mat: string) => number,
  offer: (mat: string) => number = price,
  bidQty: (mat: string) => number = () => 0,
  unsold: (name: string) => boolean = () => false,
  absent?: ReadonlySet<string>,
): Recipe | undefined {
  if (!ALL.length) return undefined;
  const me = hash(a.id);
  const turn = Math.floor(now / MIND + (me % 97) / 97);
  const mine = Math.imul(me ^ turn, 0x9e3779b1);
  const rows = turn % 2 === 0 || !PIECES.length ? MADE : PIECES;
  const shut = shutHere(realm);
  let best: Row | undefined;
  let least = Infinity;
  for (const x of rows) {
    const { r } = x;
    const lvl = levelForXp(a.xp[r.skill]);
    if (lvl < r.level || (r.skill === 'stonewright' && !mason) || r.inputs.some((i) => shut.has(i.id) || absent?.has(i.id))) continue;
    const share = costOf(x, price) / Math.max(1, valueOf(x, offer));
    if (share > PAYS || (x.name && unsold(x.name)) || idlePress(x, price)) continue;
    const asked = r.outMat ? Math.min(ASKED, bidQty(r.outMat.id) / r.outMat.qty) : 0;
    const held = a.bag[x.key.id] >= x.key.qty ? 4 : 0;
    const plenty = BOOK.has(x.key.id) ? 2 * Math.max(0, 1 - price(x.key.id) / MAT[x.key.id].baseValue) : 0;
    // (a master's name goes on a master's piece; a good that others ask for, most of them can still be had to make)
    const near = r.level / lvl;
    // (the first to come of so many clocks, each as quick as its weight: a true draw. The greatest of weight times a die is
    // none: among thirty rows the light ones never won, and what they take never sold)
    const v = -Math.log((mix(mine ^ x.salt) + 1) / 4294967297) / ((1 + PAYS - share + asked + held + plenty) * (x.name ? near * near : near));
    if (v < least) (best = x), (least = v);
  }
  return best?.r;
}

/** What a maker bids for the row they have in mind, onto the maps Sim.tradeAtPost is filling: one set of what it takes. */
export function bookBids(
  a: AgentState,
  mind: Recipe | undefined,
  needs: Record<string, number>,
  priceCap: Record<string, number>,
  offer: (mat: string) => number,
  bidQty: (mat: string) => number,
): void {
  if (!mind) return;
  const x = rowOf(mind);
  const pay = PAYS * valueOf(x, offer);
  const sets = mind.outMat && BOOK.has(x.key.id) && offer(x.key.id) < 0.9 * MAT[x.key.id].baseValue ? SETS : 1;
  for (const i of mind.inputs) {
    const all = i.qty * sets;
    const held = Math.min(all, a.bag[i.id] ?? 0);
    const want = BOOK.has(i.id) && held < all && bidQty(i.id) >= BID_CAP ? held : all;
    if (want <= 0) continue;
    needs[i.id] = Math.max(needs[i.id] ?? 0, want);
    // (an older good is bought as they always buy it: no cap of the book's on it)
    if (BOOK.has(i.id)) priceCap[i.id] = Math.max(priceCap[i.id] ?? 0, Math.min((pay * MAT[i.id].baseValue) / x.worth, OVER_WORTH * MAT[i.id].baseValue));
  }
}

const believed = (a: AgentState, mat: string): number => a.beliefs[mat] ?? MAT[mat].baseValue;
/**
 * A row of the book they hold everything for, at its level: gear first (they bought for it), else the one that leaves the
 * most, when it leaves anything. Asked at every pick of a recipe: one look in the bag a row, and more only where the key is held.
 */
export function bookReady(a: AgentState, unsold?: (a: AgentState, name: string) => boolean): Recipe | undefined {
  let best: Row | undefined;
  let most = 0;
  for (const x of ALL) {
    const { r, key } = x;
    if (!(a.bag[key.id] >= key.qty) || (best?.r.outGear && !r.outGear)) continue;
    const lvl = levelForXp(a.xp[r.skill]);
    if (lvl < r.level || !r.inputs.every((i) => a.bag[i.id] >= i.qty)) continue;
    const price = (mat: string) => believed(a, mat);
    const left = valueOf(x, price) - costOf(x, price);
    if (!(left > 0) || !(left > most || (r.outGear && !best?.r.outGear)) || (x.name && unsold?.(a, x.name)) || idlePress(x, price)) continue;
    (best = x), (most = left);
  }
  return best?.r;
}

// ------------------------------------------------------------------ who uses what
const WHO: Record<NonNullable<NonNullable<ItemEntry['wanted']>['who']>[number], readonly AgentState['personality'][]> = {
  fighters: ['grinder', 'hunter', 'casual'],
  hunters: ['hunter'],
  casuals: ['casual'],
  gatherers: ['gatherer', 'casual'],
  makers: ['crafter', 'merchant'],
};
const WANTED = ITEMS.flatMap((e) => (e.wanted ? [{ id: e.id, w: e.wanted, who: e.wanted.who && new Set(e.wanted.who.flatMap((k) => WHO[k])) }] : []));

/** What an adventurer buys of the book to use, onto the same maps: when one is on sale, or their purse is five times its price. */
export function bookWants(
  a: AgentState,
  now: number,
  realm: boolean,
  needs: Record<string, number>,
  priceCap: Record<string, number>,
  onSale: (mat: string) => boolean,
  bidQty: (mat: string) => number,
): void {
  const shut = shutHere(realm);
  let total = -1;
  for (const e of WANTED) {
    const { w } = e;
    if (a.gold < w.purse || (e.who && !e.who.has(a.personality)) || shut.has(e.id)) continue;
    const lvl = w.skill === 'total' ? (total < 0 ? (total = totalLevel(a.xp)) : total) : levelForXp(a.xp[w.skill]);
    if (lvl < w.from || lvl > (w.to ?? Infinity)) continue;
    if (w.oneIn && hash(`${a.id}${e.id}${Math.floor(now / 600)}`) % w.oneIn) continue;
    const held = Math.min(w.keep ?? 1, a.bag[e.id] ?? 0);
    const buys = held === (w.keep ?? 1) || onSale(e.id) || (a.gold >= 5 * believed(a, e.id) && bidQty(e.id) < BID_CAP);
    const want = buys ? w.keep ?? 1 : held;
    if (want <= 0) continue;
    needs[e.id] = Math.max(needs[e.id] ?? 0, want);
    priceCap[e.id] = OVER_WORTH * MAT[e.id].baseValue;
    if (w.instead) delete needs[w.instead];
  }
}
