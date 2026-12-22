// S3.4a tests' shared staging (docs/design/server-s3.md "Build plan S3.4a" §5), on top of tests/s33b-kit.ts (fresh,
// second, as, heard, withKeeper): a clean book for the goods of a test, an adventurer's order with its escrow, a player who
// leaves and comes back, the realm's coin against its ledger. No assertions here.
import { RNG } from '../src/core/rng';
import { charOf, type Actor, type PlayerWorld } from '../src/game/actor';
import type { Game } from '../src/game/game';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { addMat } from '../src/game/inventory';
import { makeItem } from '../src/game/loot';
import { placeOrder } from '../src/game/market';
import { listGear, marketBuy, marketSell } from '../src/game/playerops';
import type { AgentState, PlayerState } from '../src/game/state';

/** No order left on the book for these goods: only the test's own orders meet. */
export function clearBook(g: Game, ...mats: string[]) {
  g.s.market.orders = g.s.market.orders.filter((o) => !mats.includes(o.mat));
}

/** Player `a` has exactly this purse, and these goods in otherwise empty bags. */
export function purse(g: Game, a: Actor, gold: number, goods: Record<string, number> = {}) {
  const c = charOf(g, a);
  c.gold = gold;
  c.inv = c.inv.map(() => null);
  for (const [id, q] of Object.entries(goods)) addMat(c.inv, id, q);
}

/** Every slot of `a`'s bags taken by one lump of ore each: nothing more fits (but more copper ore). */
export function fillBags(g: Game, a: Actor) {
  const c = charOf(g, a);
  c.inv = c.inv.map((e) => e ?? { kind: 'mat', id: 'ore_copper', qty: 1e9 });
}

/** Adventurer `w` has this purse, and these goods in their bag (stage before `drift`: it is new coin). */
export function stock(w: AgentState, gold: number, goods: Record<string, number> = {}) {
  w.gold = gold;
  Object.assign(w.bag, goods);
}

/** Adventurer `w` trades against the book as the sim does: the gold or goods leave them first. Units filled. */
export function agentOrder(g: Game, w: AgentState, side: 'buy' | 'sell', mat: string, price: number, qty: number, rest = false): number {
  if (side === 'buy') w.gold -= price * qty;
  else w.bag[mat] = (w.bag[mat] ?? 0) - qty;
  return placeOrder(g.s.market, g.settlement, g.now, w.id, side, mat, price, qty, rest);
}

export interface Away {
  id: string;
  ref: string;
  ch: PlayerState;
  mine: PlayerWorld;
}
/** Player `b` leaves the game (never the acting one): what their document keeps. */
export function leave(g: Game, b: Actor): Away {
  g.removeActor(b.id);
  return JSON.parse(JSON.stringify({ id: b.id, ref: b.ref, ch: b.ch, mine: b.mine })) as Away;
}
/** They come back, with the same ref. */
export const rejoin = (g: Game, w: Away): Actor => g.addActor(w.id, w.ref, w.ch, w.mine);

/** Coin in the realm less what its ledger says: a trade, a fill, a mail or a claim never moves it. */
export function drift(g: Game): number {
  const L = ledgerTotals(g.s);
  return moneySupply(g.s, g) - (L.gin - L.gout);
}

/** `fn` in a realm phase (as the keeper when there is one): how the sim, the fills and the offline pay really run. */
export function inRealm<T>(g: Game, fn: () => T): T {
  let r!: T;
  (g as unknown as { inRealm(f: () => void, dt: number): void }).inRealm(() => void (r = fn()), 0);
  return r;
}

/** Player `a` puts bargains on the book (goods, bids, one good cuirass at 6 gold): adventurers at the post will want them. */
export function bargains(g: Game, a: Actor) {
  purse(g, a, 5000, { ore_copper: 50, log_pine: 50, fish_trout: 30 });
  g.withActor(a, () => {
    marketSell(g, 'ore_copper', 1, 50);
    marketSell(g, 'log_pine', 1, 50);
    marketSell(g, 'fish_trout', 3, 30);
    marketBuy(g, 'hide', 9, 30);
    marketBuy(g, 'essence', 20, 10);
    g.giveItem(a.ref, makeItem(new RNG(3), 'cuirass', 3, 30, 3));
    listGear(g, g.p.inv.findIndex((e) => e?.kind === 'item'), 6);
  });
}

/** Adventurer number `i` (round the list) trades at the post now, in a realm phase, as when they walk up to it. */
export function tradeAtPost(g: Game, i: number) {
  const w = g.s.agents[i % g.s.agents.length];
  w.online = true;
  inRealm(g, () => g.sim.tradeAtPost(w));
}
