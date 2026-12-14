import { MAT } from '../data/items';
import type { Item } from '../data/items';
import type { Listing, MarketState, Order, Trade } from './state';

export const MARKET_TAX = 0.04;
export const LISTING_TAX = 0.06;
export const AGENT_ORDER_TTL = 1800;

/** How the market moves gold and goods. Implemented by the game. */
export interface Settlement {
  credit(owner: string, gold: number, reason: string): void;
  giveMat(owner: string, mat: string, qty: number): void;
  giveItem(owner: string, item: Item): void;
  onTrade?(mat: string, price: number, qty: number, buyer: string, seller: string): void;
}

export function newMarket(): MarketState {
  return { orders: [], listings: [], history: {}, nextId: 1, taxCollected: 0, mailbox: { gold: 0, mats: {}, items: [] } };
}

export function bestBid(m: MarketState, mat: string, skipOwner?: string): Order | undefined {
  let b: Order | undefined;
  for (const o of m.orders) if (o.mat === mat && o.side === 'buy' && o.owner !== skipOwner && (!b || o.price > b.price)) b = o;
  return b;
}
export function bestAsk(m: MarketState, mat: string, skipOwner?: string): Order | undefined {
  let b: Order | undefined;
  for (const o of m.orders) if (o.mat === mat && o.side === 'sell' && o.owner !== skipOwner && (!b || o.price < b.price)) b = o;
  return b;
}

export function lastPrice(m: MarketState, mat: string): number {
  const h = m.history[mat];
  return h && h.length ? h[h.length - 1].p : MAT[mat]?.baseValue ?? 1;
}

/** Volume-weighted average over the last `window` seconds; falls back to last price. */
export function avgPrice(m: MarketState, mat: string, now: number, window = 3600): number {
  const h = m.history[mat];
  if (!h || !h.length) return MAT[mat]?.baseValue ?? 1;
  let pq = 0;
  let q = 0;
  for (let i = h.length - 1; i >= 0 && h[i].t >= now - window; i--) {
    pq += h[i].p * h[i].q;
    q += h[i].q;
  }
  return q ? pq / q : h[h.length - 1].p;
}

function record(m: MarketState, mat: string, t: Trade) {
  const h = (m.history[mat] ??= []);
  // merge trades in the same 30s bucket to keep saves small
  const last = h[h.length - 1];
  if (last && Math.floor(last.t / 30) === Math.floor(t.t / 30)) {
    const q = last.q + t.q;
    last.p = Math.round(((last.p * last.q + t.p * t.q) / q) * 100) / 100;
    last.q = q;
  } else h.push({ ...t });
  if (h.length > 400) h.splice(0, h.length - 400);
}

/**
 * Place an order. Escrow must already be taken by the caller
 * (gold = price*qty for buys, goods for sells). Returns qty filled.
 * If `rest` is false, any unfilled part is refunded instead of resting on the book.
 */
export function placeOrder(m: MarketState, s: Settlement, now: number, owner: string, side: 'buy' | 'sell', mat: string, price: number, qty: number, rest = true): number {
  // defensive: never let a non-finite or non-positive price/qty into the book (callers validate input first)
  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(qty) || qty <= 0) return 0;
  const limit = price;
  // Buys round DOWN to the 0.1g tick and refund the difference, so the escrow the
  // caller took (limit*qty) always matches what the book holds (price*qty).
  price = Math.max(0.1, (side === 'buy' ? Math.floor(price * 10 + 1e-9) : Math.round(price * 10)) / 10);
  if (side === 'buy' && limit > price) s.credit(owner, (limit - price) * qty, 'refund');
  let left = qty;
  while (left > 0) {
    // no self-trading: one's own resting orders are skipped, not a wall in front of everyone else's
    const opp = side === 'buy' ? bestAsk(m, mat, owner) : bestBid(m, mat, owner);
    if (!opp) break;
    if (side === 'buy' ? opp.price > price : opp.price < price) break;
    const q = Math.min(left, opp.qty);
    const tp = opp.price; // resting order sets the price
    const buyer = side === 'buy' ? owner : opp.owner;
    const seller = side === 'buy' ? opp.owner : owner;
    const gross = tp * q;
    const tax = gross * MARKET_TAX;
    m.taxCollected += tax;
    s.credit(seller, gross - tax, 'market sale');
    s.giveMat(buyer, mat, q);
    if (side === 'buy') {
      // refund the difference between the buyer's limit and the trade price
      const diff = (price - tp) * q;
      if (diff > 0) s.credit(buyer, diff, 'refund');
    }
    record(m, mat, { t: now, p: tp, q });
    s.onTrade?.(mat, tp, q, buyer, seller);
    opp.qty -= q;
    left -= q;
    if (opp.qty <= 0) m.orders.splice(m.orders.indexOf(opp), 1);
  }
  if (left > 0) {
    if (rest) m.orders.push({ id: m.nextId++, owner, side, mat, price, qty: left, created: now });
    else refund(s, owner, side, mat, price, left);
  }
  return qty - left;
}

function refund(s: Settlement, owner: string, side: 'buy' | 'sell', mat: string, price: number, qty: number) {
  if (side === 'buy') s.credit(owner, price * qty, 'refund');
  else s.giveMat(owner, mat, qty);
}

export function cancelOrder(m: MarketState, s: Settlement, id: number): boolean {
  const i = m.orders.findIndex((o) => o.id === id);
  if (i < 0) return false;
  const o = m.orders[i];
  m.orders.splice(i, 1);
  refund(s, o.owner, o.side, o.mat, o.price, o.qty);
  return true;
}

/** Remove stale agent orders. Returns the expired orders (so agents can update beliefs). */
export function expireOrders(m: MarketState, s: Settlement, now: number): Order[] {
  const expired: Order[] = [];
  m.orders = m.orders.filter((o) => {
    if (o.owner !== 'player' && now - o.created > AGENT_ORDER_TTL) {
      expired.push(o);
      refund(s, o.owner, o.side, o.mat, o.price, o.qty);
      return false;
    }
    return true;
  });
  return expired;
}

export function listItem(m: MarketState, now: number, seller: string, sellerName: string, item: Item, price: number): Listing {
  const l: Listing = { id: m.nextId++, seller, sellerName, item, price: Math.max(1, Math.round(price)), created: now };
  m.listings.push(l);
  return l;
}

export function buyListing(m: MarketState, s: Settlement, id: number, buyer: string): Listing | null {
  const i = m.listings.findIndex((l) => l.id === id);
  if (i < 0) return null;
  const l = m.listings[i];
  m.listings.splice(i, 1);
  const tax = l.price * LISTING_TAX;
  m.taxCollected += tax;
  s.credit(l.seller, l.price - tax, 'gear sale');
  s.giveItem(buyer, l.item);
  return l;
}

export function delistItem(m: MarketState, s: Settlement, id: number): boolean {
  const i = m.listings.findIndex((l) => l.id === id);
  if (i < 0) return false;
  const l = m.listings[i];
  m.listings.splice(i, 1);
  s.giveItem(l.seller, l.item);
  return true;
}
