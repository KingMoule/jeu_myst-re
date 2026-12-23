/**
 * Adventurers and the kiln's ware (docs/design/skills-next.md §3.7): they buy it and use it up; they do not dig or fire
 * yet. No dice here, and nothing while closed (there is no ware row then).
 */
import { MAT } from '../data/items';
import { WARE_ROWS } from '../data/kiln';
import { KILN_OPEN } from '../data/kilnopen';
import { RECIPE, type Recipe } from '../data/recipes';
import { levelForXp } from '../data/skills';
import { lowestDurFrac } from './repair';
import type { AgentState } from './state';

interface Use {
  ware: string;
  plain: Recipe;
  /** The row that takes the ware. */
  row: Recipe;
  /** The goods one ware wins over the plain row, for the same main input. */
  extra: number;
}
const USES: readonly Use[] = (KILN_OPEN ? WARE_ROWS : []).map(({ ware, plain, row }) => {
  const r = RECIPE[row];
  const p = RECIPE[plain];
  return { ware, plain: p, row: r, extra: r.outMat!.qty - (p.outMat!.qty * r.inputs[0].qty) / p.inputs[0].qty };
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
  for (const u of USES) if (a.bag[u.ware] > 0 && wareRow(a, u.plain) === u.row) return u;
  return undefined;
}

/**
 * The ware a crafter, a merchant or a hunter keeps, and bids for at the post, onto the maps Sim.tradeAtPost is filling:
 * the row's skill at its level (5 at least unless a crafter), and in the bag what one such row takes (who has nothing to
 * put in a ware would only shelve it), which they then keep for it; keep 4 (crafter) or 2. `priceCap[ware]` comes from its value in use: PAYS x the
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
    const main = u.row.inputs[0];
    if (!held && !((a.bag[main.id] ?? 0) >= main.qty)) continue;
    const lvl = levelForXp(a.xp[u.row.skill]);
    if (lvl < u.row.level || (lvl < 5 && p !== 'crafter')) continue;
    const want = held === keep || bidQty(u.ware) >= BID_CAP ? held : Math.max(held, keep - ownQty(u.ware));
    if (want <= 0) continue;
    needs[u.ware] = Math.max(needs[u.ware] ?? 0, want);
    needs[main.id] = Math.max(needs[main.id] ?? 0, main.qty);
    priceCap[u.ware] = Math.min(PAYS * u.extra * price(u.row.outMat!.id), OVER_WORTH * MAT[u.ware].baseValue);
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
