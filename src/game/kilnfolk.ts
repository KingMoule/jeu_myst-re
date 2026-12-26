/**
 * Adventurers and the kiln's ware (docs/design/skills-next.md §3.7): they buy it and use it up; they do not dig or fire
 * yet. No dice here, and nothing while closed (there is no ware row then).
 */
import { MAT, type GatherNodeDef } from '../data/items';
import { SEEDPOT_CROPS, WARE_ROWS } from '../data/kiln';
import { KILN_OPEN } from '../data/kilnopen';
import { AIM_WEAR, GEARED, MORE_IDS, NODE_AIMS } from '../data/aims';
import { AIM_RECIPES, RECIPE, type Recipe } from '../data/recipes';
import { levelForXp, xpForLevel } from '../data/skills';
import { dearness, gearAim } from './aims';
import { AIM_FED, BOOK_ROWS, bookReady } from './bookfolk';
import { lowestDurFrac } from './repair';
import type { AgentState } from './state';

interface Use {
  ware: string;
  plain: Recipe;
  /** The row that takes the ware. */
  row: Recipe;
  /** What it takes beside the ware. */
  takes: Recipe['inputs'];
  /** The goods one ware wins over the plain row, for the same main input. */
  extra: number;
}
const USES: readonly Use[] = (KILN_OPEN ? WARE_ROWS : []).map(({ ware, plain, row }) => {
  const r = RECIPE[row];
  const p = RECIPE[plain];
  return { ware, plain: p, row: r, takes: r.inputs.filter((i) => i.id !== ware), extra: r.outMat!.qty - (p.outMat!.qty * r.inputs[0].qty) / p.inputs[0].qty };
});
const BY_PLAIN: ReadonlyMap<string, Recipe> = new Map(KILN_OPEN ? WARE_ROWS.map((w) => [w.plain, RECIPE[w.row]]) : []);
const WARE_OF: ReadonlyMap<string, string> = new Map(USES.map((u) => [u.row.id, u.ware]));
/** Others' standing bids for a ware, at which nobody adds one. */
const BID_CAP = 24;
/** What they pay at most for a ware: this share of what it wins them at today's prices (a tenth at least is theirs)... */
const PAYS = 0.9;
/** ...and never more than this times its worth, however dear what it makes: a potter earns a trade's wage, no more. */
const OVER_WORTH = 1.15;

/** The ware a row uses up; undefined for every other row. */
export const wareOf = (r: Recipe): string | undefined => WARE_OF.get(r.id);

/**
 * The row they make instead of `r`: when `r` is the plain row of a ware (data/kiln.ts WARE_ROWS), they have the ware
 * row's level and the bag holds all its inputs, the ware's row; else `r` itself. No dice.
 */
export function wareRow(a: AgentState, r: Recipe): Recipe {
  const row = BY_PLAIN.get(r.id);
  if (!row || levelForXp(a.xp[row.skill]) < row.level) return r;
  for (const i of row.inputs) if (!((a.bag[i.id] ?? 0) >= i.qty)) return r;
  return row;
}

/**
 * What they set out to make, `r` being today's pick: the plain row of a ware they hold with all its row takes, first of
 * all (they bought it for that; `wareRow` then makes it the ware's row), else `r` itself. No dice.
 */
export const wareFirst = (a: AgentState, r: Recipe): Recipe => readyUse(a)?.plain ?? r;

/** The row of a ware they hold with all it takes, if there is one. No dice. */
export const wareReady = (a: AgentState): Recipe | undefined => readyUse(a)?.row;

function readyUse(a: AgentState): Use | undefined {
  let best: Use | undefined;
  for (const u of USES) {
    if ((best && best.ware !== u.ware) || !(a.bag[u.ware] > 0) || wareRow(a, u.plain) !== u.row) continue;
    // (two rows may take one ware: the one it wins them more in)
    if (!best || u.extra * believed(a, u.row.outMat!.id) > best.extra * believed(a, best.row.outMat!.id)) best = u;
  }
  return best;
}

/**
 * The ware a crafter, a merchant or a hunter keeps, and bids for at the post, onto the maps Sim.tradeAtPost is filling:
 * the row's skill at its level (5 at least unless a crafter), and in the bag what one such row takes (who has nothing to
 * put in a ware would only shelve it: its main good; what else the row takes they bid for beside the ware), which they then keep for it; keep 4 (crafter) or 2. `priceCap[ware]` comes from its value in use: PAYS x the
 * extra goods x `price(what it makes)`, OVER_WORTH x its worth at most. No new bid while `bidQty(ware)`, others' standing
 * bids, is 24 or more (what they hold they still keep). `ownQty`: their own standing bids, which count toward what they
 * keep, so they are never stacked. (The dear questions, the book and the prices, come last.)
 */
export function wareWants(
  a: AgentState,
  needs: Record<string, number>,
  priceCap: Record<string, number>,
  price: (mat: string) => number,
  bidQty: (mat: string) => number,
  ownQty: (mat: string) => number,
): void {
  const p = a.personality;
  if (p !== 'crafter' && p !== 'merchant' && p !== 'hunter') return;
  const keep = p === 'crafter' ? 4 : 2;
  for (const u of USES) {
    const held = Math.min(keep, a.bag[u.ware] ?? 0);
    const main = u.takes[0];
    if (!held && !((a.bag[main.id] ?? 0) >= main.qty)) continue;
    const lvl = levelForXp(a.xp[u.row.skill]);
    if (lvl < u.row.level || (lvl < 5 && p !== 'crafter')) continue;
    const want = held === keep || bidQty(u.ware) >= BID_CAP ? held : Math.max(held, keep - ownQty(u.ware));
    if (want <= 0) continue;
    needs[u.ware] = Math.max(needs[u.ware] ?? 0, want);
    for (const i of u.takes) needs[i.id] = Math.max(needs[i.id] ?? 0, i.qty);
    // (a ware two rows take: for what it wins them in the better one)
    const pay = Math.min(PAYS * u.extra * price(u.row.outMat!.id), OVER_WORTH * MAT[u.ware].baseValue);
    priceCap[u.ware] = Math.max(priceCap[u.ware] ?? 0, pay);
  }
}

/**
 * What a fighter of combat level `cl` buys of the gathering aims' goods (§4, ticket 3.1): a pan of fish for the road, a
 * cheap wrap for young gear once it is worn. (The burl hone sits with the other hones, sim.ts tradeAtPost.)
 */
export function aimWants(a: AgentState, cl: number, needs: Record<string, number>): void {
  if (cl >= 8 && cl <= 21 && a.gold > 120) needs.food_perch = 3;
  if (cl >= 18 && cl <= 33 && a.gold > 250) needs.food_bream = 3;
  if (cl >= 8 && cl <= 14 && a.gold > 150 && lowestDurFrac(a.gear) < 0.7) needs.kit_mend_0 = 1;
}

// ---- the second helping (§6): the ware used outside a row, and the dishes that only a sinker or a crock brings about
/** The dishes, who eats them (combat level, purse), and the most they pay: this times worth. */
const DISHES: readonly { id: string; lo: number; hi: number; gold: number }[] = [
  { id: 'food_eelcrock', lo: 12, hi: 26, gold: 180 },
  { id: 'food_barbel', lo: 22, hi: 36, gold: 350 },
  { id: 'food_breamcrock', lo: 24, hi: 46, gold: 500 },
].filter((d) => MORE_IDS.includes(d.id));
/** The same by name: what a fighter takes out on a hunt and eats there (one of each an outing, as the pan of perch). */
export const OUTING_DISHES: readonly string[] = DISHES.map((d) => d.id);
const DISH_KEEP = 2;
/** Sinkers a fisher keeps, seedpots a grower. */
const SINKERS = 3;
const POTS = 2;
const HAS_POTS = MORE_IDS.includes('ware_seedpot');

/**
 * What anybody bids for of the second helping, onto the maps Sim.tradeAtPost is filling. A fighter (`cl` their combat
 * level; 0: not one) the dishes of their level. Whoever would do better with a sinker on the line than at `water`, their
 * best fishing node, a few of them, for at most PAYS of what one wins them. A grower of the commons rows (`crop`: the
 * best they grow; undefined: not one) a pair of seedpots, for at most PAYS of the crops one wins them. Never over
 * OVER_WORTH x worth, no new bid while others' stand at BID_CAP. (`price`, `bidQty`, `ownQty`: as for `wareWants`; `spots`: their best node of any other
 * skill with an aim that wants gear.)
 */
export function moreWants(
  a: AgentState,
  cl: number,
  water: GatherNodeDef,
  crop: string | undefined,
  needs: Record<string, number>,
  priceCap: Record<string, number>,
  price: (mat: string) => number,
  bidQty: (mat: string) => number,
  ownQty: (mat: string) => number,
  spots: readonly GatherNodeDef[] = [],
): void {
  const want = (id: string, keep: number, pay: number) => {
    const held = Math.min(keep, a.bag[id] ?? 0);
    const dead = pay < AIM_LEAST * MAT[id].baseValue || held === keep || bidQty(id) >= BID_CAP;
    const n = dead ? held : Math.max(held, keep - ownQty(id));
    if (n <= 0) return;
    needs[id] = Math.max(needs[id] ?? 0, n);
    priceCap[id] = Math.min(pay, OVER_WORTH * MAT[id].baseValue);
  };
  for (const d of DISHES) if (cl >= d.lo && cl <= d.hi && a.gold > d.gold) want(d.id, DISH_KEEP, OVER_WORTH * MAT[d.id].baseValue);
  const gear = (def: GatherNodeDef) => {
    const aim = a.gold > 40 ? gearAim(a, def, false) : undefined;
    if (aim) want(aim.gear!, SINKERS, (PAYS / AIM_WEAR) * (price(aim.id) - (price(def.yields) * aim.time) / def.time));
  };
  gear(water);
  spots.forEach(gear);
  if (HAS_POTS && crop && a.gold > 80) want('ware_seedpot', POTS, PAYS * SEEDPOT_CROPS * price(crop));
}

// ---- what is made of the aims' goods (data/aims.ts): made when it pays, beside the older rows and never in their place
const OF_AIMS: readonly Recipe[] = KILN_OPEN ? AIM_RECIPES : [];
/** The aims' rows and the item book's; adventurers make them through `aimRow` only (none while closed). */
export const AIM_ROWS: ReadonlySet<Recipe> = new Set([...OF_AIMS, ...BOOK_ROWS]);
const AIM_GOODS: ReadonlySet<string> = new Set(NODE_AIMS.map((a) => a.id));
/** Each with its aim's good, and the rest it takes. */
const AIM_USES = [...OF_AIMS, ...AIM_FED].map((row) => {
  const aim = row.inputs.find((i) => AIM_GOODS.has(i.id))!;
  return { row, aim, rest: row.inputs.filter((i) => i !== aim), out: row.outMat!, xp: xpForLevel(row.level) };
});
/** Batches of an aim's good a maker keeps at hand; of one that wants gear, pieces, and others' standing bids at which nobody adds one. */
const AIM_BATCHES = 6;
const GEARED_KEEP = 8;
const GEARED_BIDS = 40;
/** What they pay at most for an aim's good: this share of what it leaves them. */
const AIM_PAYS = 0.8;
/** Under this share of its worth they bid nothing: nobody sells for that, and the book takes no bid under a tenth of a coin. */
const AIM_LEAST = 0.25;

const believed = (a: AgentState, mat: string): number => a.beliefs[mat] ?? MAT[mat].baseValue;
/** What a row leaves them for a second's work, as they believe the prices. */
function gain(a: AgentState, r: Recipe): number {
  let v = believed(a, r.outMat!.id) * r.outMat!.qty;
  for (const i of r.inputs) v -= believed(a, i.id) * i.qty;
  return v / r.time;
}

/**
 * The row they make instead of today's pick `r` (null: nothing else can be made): an aim's row whose goods they hold, at
 * its level, when it pays, and pays better than `r` does; the best of them. Never put off for one: a piece of gear, a
 * mason's stone (few dress it), a good that is dear (over its worth: aims.ts). A row of the item book they hold everything
 * for comes before all (bookfolk.ts `bookReady`: they bought it for that). `unsold`: is a piece of theirs of that
 * name still on the board? No dice.
 */
export function aimRow(a: AgentState, r: Recipe | null, unsold?: (a: AgentState, name: string) => boolean): Recipe | null {
  const own = bookReady(a, unsold);
  if (own) return own;
  if (r && (!r.outMat || r.skill === 'stonewright' || dearness(a, r.outMat.id) > 1)) return r;
  let best = r;
  let most = NaN;
  for (const u of AIM_USES) {
    if (!((a.bag[u.aim.id] ?? 0) >= u.aim.qty) || !(a.xp[u.row.skill] >= u.xp)) continue;
    if (!u.rest.every((i) => (a.bag[i.id] ?? 0) >= i.qty)) continue;
    if (Number.isNaN(most)) most = r ? Math.max(0, gain(a, r)) : 0;
    const v = gain(a, u.row);
    if (v > most) (best = u.row), (most = v);
  }
  return best;
}

/**
 * What a maker bids for the aims' goods, onto the maps Sim.tradeAtPost is filling: for each row at their level, some
 * batches, at most AIM_PAYS of what the good leaves them once the rest is paid for; nothing when that is next to nothing
 * (AIM_LEAST). They never bid for the rest: the planks and hides of others stay on the book. `mason`: they dress stone.
 * `bidQty(mat)`: others' standing bids (asked only for the goods that want gear).
 */
export function aimBids(a: AgentState, needs: Record<string, number>, priceCap: Record<string, number>, mason: boolean, price: (mat: string) => number, bidQty: (mat: string) => number): void {
  for (const { row, aim, rest, out, xp } of AIM_USES) {
    if ((row.skill === 'stonewright' && !mason) || !(a.xp[row.skill] >= xp)) continue;
    let left = price(out.id) * out.qty;
    for (const i of rest) left -= price(i.id) * i.qty;
    const pay = (AIM_PAYS * left) / aim.qty;
    if (!(pay >= AIM_LEAST * MAT[aim.id].baseValue)) continue;
    if (GEARED.has(aim.id)) {
      const held = Math.min(GEARED_KEEP, a.bag[aim.id] ?? 0);
      const want = held === GEARED_KEEP || bidQty(aim.id) >= GEARED_BIDS ? held : GEARED_KEEP;
      if (!want) continue;
      needs[aim.id] = Math.max(needs[aim.id] ?? 0, want);
    } else needs[aim.id] = Math.max(needs[aim.id] ?? 0, aim.qty * AIM_BATCHES);
    // (two rows may take one good: for the better of them)
    priceCap[aim.id] = Math.max(priceCap[aim.id] ?? 0, pay);
  }
}
