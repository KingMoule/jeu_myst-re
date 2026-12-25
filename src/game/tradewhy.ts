/**
 * Why an adventurer's trade was made, as far as the book, the bench and the two of them really show it: what the buyer may say
 * of it, or the two may talk over (words: data/chatwhy.ts). Only reads; the picking is the chat's own (chatter.ts). Called while
 * the trade is being made, so the resting order it takes from still stands with all it had (market.ts `placeOrder`).
 */
import type { Why } from '../data/chatwhy';
import { levelForXp } from '../data/skills';
import { FRIEND, RIVAL, affinity } from './bonds';
import type { ChatRng } from './chatdirector';
import { rowListed } from './bookfolk';
import type { Game } from './game';
import { ordersFor } from './market';
import { AHEAD, USED, recipeLabel } from './recipebook';
import type { AgentState, MarketState } from './state';

export interface MadeTrade {
  /** The good's id. */
  id: string;
  /** Gold for one, as it was paid. */
  price: number;
  qty: number;
  buyer: AgentState;
  seller?: AgentState;
  /** How many of them the buyer's house takes. */
  home?: number;
}
export type Reason = { why: Why; slots: Record<string, string | number> };

/** Yesterday's price: what was paid between half a day and a day and a half ago (one day of the realm is 36 minutes). */
const DAY = 36 * 60;
export function yesterday(m: MarketState, mat: string, now: number): number {
  const h = m.history[mat];
  if (!h) return 0;
  let n = 0;
  let gold = 0;
  for (let i = h.length - 1; i >= 0; i--) {
    const t = h[i];
    if (t.t < now - DAY * 1.5) break;
    if (t.t <= now - DAY * 0.5) (n += t.q), (gold += t.p * t.q);
  }
  return n ? gold / n : 0;
}

/** "an Iron Sword", "Copper Boots", "Pike Stew". */
const PLAIN = /(s|Stew|Leather|Mash|Jerky|Broth|Roast|Bread|Ice|Bake|Feast|Trout|Minnow|Ore|Thread|Cord|Wrap|Twine)$/;
export const oneOf = (name: string): string => (PLAIN.test(name) ? name : `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`);

/** How long a bid has stood, as one says it. */
export const saidWait = (s: number): string => (s >= 6300 ? `${Math.round(s / 3600)} hours` : s >= 3000 ? 'an hour' : `${Math.round(s / 300) * 5} minutes`);

export function reasons(g: Game, t: MadeTrade, r: ChatRng, byId: (id: string) => AgentState | null | undefined): Reason[] {
  const { id, qty, buyer, seller } = t;
  const now = g.now;
  const price = Math.max(1, Math.round(t.price));
  const out: Reason[] = [];
  const add = (why: Why, slots: Reason['slots'] = {}) => out.push({ why, slots });

  const was = Math.round(yesterday(g.s.market, id, now));
  if (was >= 2 && price > was && t.price >= was * 1.12) add('up', { was });
  if (was >= 2 && price < was && t.price <= was * 0.88) add('down', { was });

  // the book beside this trade
  const sellers = new Set<string>();
  let ask: { who: string; price: number } | null = null;
  let bid: { who: string; price: number } | null = null;
  let left = 0;
  let shelf = false; // (taken off the shelf, not sold to a bid)
  for (const o of ordersFor(g.s.market, id)) {
    if (o.qty <= 0 || o.owner === buyer.id && o.side === 'sell') continue;
    if (o.side === 'sell') {
      if (o.owner === seller?.id) {
        if (o.price === t.price) shelf = true;
        left += o.price === t.price ? Math.max(0, o.qty - qty) : o.qty;
        continue;
      }
      left += o.qty;
      sellers.add(o.owner);
      const who = byId(o.owner);
      if (who && (!ask || o.price < ask.price)) ask = { who: who.name, price: o.price };
    } else if (o.owner === buyer.id) {
      if (o.price === t.price && now - o.created >= 600) add('waited', { wait: saidWait(now - o.created) });
    } else {
      const who = byId(o.owner);
      if (who && who !== seller && (!bid || o.price > bid.price)) bid = { who: who.name, price: o.price };
    }
  }
  if (ask && ask.price >= t.price * 1.04 && Math.round(ask.price) > price) add('under', { who: ask.who, ask: Math.round(ask.price) });
  if (bid && bid.price <= t.price * 0.96 && Math.round(bid.price) < price && Math.round(bid.price) >= 1) add('over', { other: bid.who, bid: Math.round(bid.price) });
  if (shelf && !left) add('last');
  if (sellers.size >= 3) add('plenty', { n: sellers.size });

  // what the buyer can make of it: nothing a player has yet to be told of (a patron's, a quest's, one that a beginner's bench
  // does not list; no player's own state is read: the realm's trades are nobody's turn)
  const make = (USED.get(id) ?? []).filter((x) => !x.patron && !x.quest && levelForXp(buyer.xp[x.skill]) >= x.level && x.level <= AHEAD && rowListed(x, g.chunked));
  if (make.length) add('use', { make: oneOf(recipeLabel(r.pick(make))) });

  if (t.home) add('home');
  if (qty >= 20) add('heap');
  if (seller) {
    const like = affinity(buyer, seller.id);
    if (like >= FRIEND) add('friend', { who: seller.name });
    else if (like <= RIVAL) add('rival', { who: seller.name });
  }
  return out;
}
