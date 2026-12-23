// The adventurers' homes on a shared realm (docs/design/realm-purse.md), by the realm's config (`pop.homes`; the solo game has
// none, and draws nothing here). One with money to spare keeps a house: at the Post they bid for a few goods that go cheap, and
// what those bids bring is used up there; every few hours online they have work done on it, for a share of what they have to
// spare, at most as much again as was ever put in. Gold and goods leave the realm (ledger `homes`). A player never pays any of it.
import { RNG } from '../core/rng';
import { MAT, type MaterialDef } from '../data/items';
import type { Game } from './game';
import { avgPrice, bookDepth, ordersBy, placeOrder } from './market';
import type { AgentState } from './state';

export interface AgentHome {
  /** Gold put into it so far. */
  v: number;
  /** World time from which they have more work done. */
  next: number;
  /** What is on order for it: units not yet come, by good. */
  want?: Record<string, number>;
}

/** What a home is called once so much gold went into it. */
export const HOME_NAMES: readonly (readonly [number, string])[] = [
  [5000, 'a room of their own'],
  [25000, 'a cottage'],
  [100000, 'a house with a garden'],
  [400000, 'a hall'],
  [1600000, 'an estate'],
];
/** What a house goes through whatever the season: shards keep the cellar cold, cinders the stove lit. The beasts of the high lands leave more of both than all the benches use. */
const CELLAR = ['frost_shard', 'frost_shard', 'cinder'] as const;
/**
 * What a beginner has to buy: a house never bids for it, so it is there when they come. Of the first two tiers, what heals, what
 * mends gear, and the raw fish and bars such things are made of; and the tonics one drinks for a fight, up to the third.
 */
export const forTheRoad = (id: string): boolean => {
  const { tier, heal, mend, buff } = MAT[id];
  if (tier <= 2 && (heal || mend || id.startsWith('fish_') || id.startsWith('bar_'))) return true;
  return tier <= 3 && (buff?.stat === 'dmgPct' || buff?.stat === 'ward');
};
/**
 * And where there are homes, nobody sells such a good to the store while fewer than this many of it are for sale at the Post: they
 * put it up there. Few adventurers ask for some of them (the stitcher's roll), so at the store's price every one went to the store.
 */
const SHELF = 5;
export const shelfWants = (g: Game, id: string): boolean => !!g.realm.pop.homes && forTheRoad(id) && bookDepth(g.s.market, id, 'sell') < SHELF;
/** -1: nothing to speak of yet. */
export const homeRank = (v: number): number => HOME_NAMES.filter(([at]) => v >= at).length - 1;

/** What a visit brought: gold paid for work, and the home's new name when it earned one. */
export interface HomeWork {
  paid: number;
  name?: string;
}

/** Goods they bought: as many as are on order for the house are used up there, at once. Returns how many. */
export function homeUses(g: Game, a: AgentState, mat: string, qty: number): number {
  const want = a.home?.want;
  const n = Math.min(want?.[mat] ?? 0, qty, a.bag[mat] ?? 0);
  if (!want || !(n > 0)) return 0;
  if ((want[mat] -= n) <= 0) delete want[mat];
  if ((a.bag[mat] -= n) <= 0) delete a.bag[mat];
  g.ledgerGoods('out', 'homes', mat, n);
  return n;
}

/**
 * At the Post, once their stale bids are off the book and before they bid for themselves: what is still on order for the house is
 * what their standing bids are for (one of less than 10 minutes stays up through a visit), and nothing they now want themselves.
 */
export function homeOrders(g: Game, a: AgentState, needs: Readonly<Record<string, number>>): void {
  const want = a.home?.want;
  if (!want) return;
  const up: Record<string, number> = {};
  for (const o of ordersBy(g.s.market, a.id)) if (o.side === 'buy') up[o.mat] = (up[o.mat] ?? 0) + o.qty;
  for (const id of Object.keys(want)) if (needs[id] || !((want[id] = Math.min(want[id], up[id] ?? 0)) > 0)) delete want[id];
}

/**
 * At the Post, their own needs seen to and what was left of their last bids back in their purse: bids for the house, and work
 * on it when it is time. `goods`: what may be asked for; `needs`: what they want for themselves, never bought for the house (what
 * comes in is used up); `absent`: what the realm does not have. The dice are the visit's own: nobody else's luck moves.
 */
export function homeVisit(g: Game, a: AgentState, goods: readonly MaterialDef[], needs: Readonly<Record<string, number>>, absent?: ReadonlySet<string>): HomeWork | null {
  const R = g.realm.pop.homes;
  if (!R) return null;
  if (!(a.gold > R.purse)) return null;
  const r = new RNG(Math.imul(Number(a.id.slice(1)) || 0, 0x9e3779b1) ^ Math.floor(g.now * 10));
  const home = (a.home ??= { v: 0, next: g.now + r.range(0, R.every) });
  const m = g.s.market;
  for (let i = 0, left = R.kinds; i < R.tries && left > 0; i++) {
    const { id, baseValue } = !i && R.cellar ? MAT[r.pick(CELLAR)] : r.pick(goods);
    if (needs[id] || absent?.has(id) || home.want?.[id] || forTheRoad(id)) continue;
    // a little over what it goes for, so a glut's price climbs back over some hours, not in one
    const goes = avgPrice(m, id, g.now, 7200);
    if (goes > baseValue * R.price) continue;
    const price = Math.min(baseValue * R.price, goes * R.over);
    const q = Math.min(R.qty, Math.floor((a.gold * R.share) / price));
    if (q < 1) continue;
    (home.want ??= {})[id] = q;
    a.gold -= price * q;
    placeOrder(m, g.settlement, g.now, a.id, 'buy', id, price, q, true, true);
    left--;
  }
  if (g.now < home.next) return null;
  home.next = g.now + R.every * r.range(0.75, 1.25);
  const paid = Math.floor(Math.min((a.gold - R.purse) * R.part, Math.max(R.first, home.v)));
  if (paid < R.least) return null;
  const was = homeRank(home.v);
  a.gold -= paid;
  home.v += paid;
  g.ledger('out', 'homes', paid);
  const rank = homeRank(home.v);
  return rank > was ? { paid, name: HOME_NAMES[rank][1] } : { paid };
}

/** A saved home, mended: a number that is none would pass into purses. */
export function sanitizeHome(a: { home?: unknown }): void {
  if (a.home === undefined) return;
  const h = a.home as AgentHome;
  const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  if (!h || typeof h !== 'object' || !num(h.v) || !num(h.next)) {
    delete a.home;
    return;
  }
  if (h.want === undefined) return;
  if (!h.want || typeof h.want !== 'object') delete h.want;
  else for (const k of Object.keys(h.want)) if (!Object.hasOwn(MAT, k) || !(num(h.want[k]) && h.want[k] > 0)) delete h.want[k];
}
