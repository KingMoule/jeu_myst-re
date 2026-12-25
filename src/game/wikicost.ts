import type { Game } from './game';
import { refOf } from './actor';
import { MARKET_TAX, ordersFor } from './market';
import { haulOf } from './spoils';
import { RATE } from '../data/wikidefs';
import { priceOf } from './wikikit';

/**
 * What a batch costs in goods and what it leaves over (docs/design/wiki2.md §2.5): the parts as they are for sale now, and
 * marked where they are not. DOM-free; reads only.
 */

/** From how long without a sale a price is an old one, in seconds: the tables say so. */
export const OLD_AFTER = 24 * 3600;

export interface Worth {
  /** Gold for all of it; null while a part of it has no price. */
  gold: number | null;
  /** The last sale of a part is a day gone, and that sale is what it is counted by. */
  old: boolean;
  /** A part of it is not for sale now, or not enough of it: that much is counted at the last hour's prices. */
  short: boolean;
}
const NONE: Worth = { gold: null, old: false, short: false };
const whole = (n: number): number => Math.round(n * 10) / 10;

/** The counter's prices, to be asked once for a whole table. */
export type Counter = ReadonlyMap<string, number>;
export const counterOf = (g: Game): Counter => new Map(g.vendorStock().map((s) => [s.id, s.price]));

/** So many of one good, bought now: the lowest asks first, up to the counter's price, which has no end of it. */
function toBuy(g: Game, counter: Counter, id: string, qty: number): Worth {
  const me = refOf(g), shop = counter.get(id) ?? Infinity;
  const asks = ordersFor(g.s.market, id).filter((o) => o.side === 'sell' && o.owner !== me && o.price < shop).sort((a, b) => a.price - b.price);
  let left = qty, gold = 0, dearest = 0;
  for (const o of asks) {
    const n = Math.min(left, o.qty);
    gold += n * o.price;
    left -= n;
    if (n > 0) dearest = o.price;
    if (left <= 0) break;
  }
  if (left <= 0) return { gold, old: false, short: false };
  if (shop < Infinity) return { gold: gold + left * shop, old: false, short: false };
  // (the rest is there for nobody: never counted under what was asked for the last of it)
  const post = priceOf(g, id);
  if (post === null && !dearest) return NONE;
  return { gold: gold + left * Math.max(post ?? 0, dearest), old: (post ?? 0) > dearest && isOld(g, id), short: true };
}
const isOld = (g: Game, id: string): boolean => g.now - (g.s.market.history[id]?.at(-1)?.t ?? g.now) > OLD_AFTER;

/** All that one batch takes. */
export function costOf(g: Game, counter: Counter, needs: readonly { id: string; qty: number }[]): Worth {
  const parts = needs.map((n) => toBuy(g, counter, n.id, n.qty));
  if (!parts.length || parts.some((p) => p.gold === null)) return NONE;
  return { gold: whole(parts.reduce((n, p) => n + p.gold!, 0)), old: parts.some((p) => p.old), short: parts.some((p) => p.short) };
}

/** What the batch brings at the Trading Post after its tax, less its cost. Gear has no price there. */
export function marginOf(g: Game, cost: Worth, out: { id: string; qty: number } | undefined): Worth {
  const price = out ? priceOf(g, out.id) : null;
  if (!out || price === null || cost.gold === null) return NONE;
  return { gold: whole(price * out.qty * (1 - MARKET_TAX) - cost.gold), old: cost.old || isOld(g, out.id), short: cost.short };
}

export interface KillWorth extends Omit<Worth, 'short'> {
  gold: number;
  /** A good that fell was never sold at the Trading Post, or a piece of gear fell: it is worth more than this. */
  least: boolean;
}
/** What a kill has been worth to this player: its coin, and the goods it left at Trading Post prices, over all their kills; null for too few of them. */
export function killWorth(g: Game, key: string): KillWorth | null {
  const h = haulOf(g.p, key);
  if (!h || h.kills < RATE.kills) return null;
  const goods = h.finds.filter((f) => f.what === 'good').map((f) => ({ id: f.id, qty: f.qty, price: priceOf(g, f.id) }));
  const gold = (h.coin + goods.reduce((n, f) => n + (f.price ?? 0) * f.qty, 0)) / h.kills;
  return { gold: whole(gold), old: goods.some((f) => f.price !== null && isOld(g, f.id)), least: goods.some((f) => f.price === null) || h.finds.some((f) => f.what !== 'good') };
}
