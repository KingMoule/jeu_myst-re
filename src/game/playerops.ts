// S2.3 (docs/SERVER.md "S2.3"): the player's actions that the panels used to do inline (sorting the bags, destroying
// a stack, the Trading Post's orders and listings, the mailbox, selling the common gear), as functions of the Game, so
// the solo UI and the realm server run the same code (src/game/ops.ts lists them as `op` intents). In the solo game
// each does exactly what its panel did before (same order of changes, same events). DOM-free.
import { MAT, type InvEntry } from '../data/items';
import { isMe, refOf } from './actor';
import type { Game } from './game';
import { bagSize, clearSlot, countMat, removeMat } from './inventory';
import { mailboxOf, tellSeller } from './mail';
import { buyListing, cancelOrder, delistItem, listItem, orderBlocked, placeOrder } from './market';
import type { Listing } from './state';

/** The bags sorted: gear first (rarest, then highest level), then materials by id; empty slots last. */
export function sortBags(g: Game): void {
  const size = bagSize(g.p.inv);
  const pouch = (g.p.inv.slice(size) as { kind: 'mat'; id: string; qty: number }[]).sort((a, b) => (MAT[a.id]?.tier ?? 0) - (MAT[b.id]?.tier ?? 0) || (MAT[a.id]?.name ?? a.id).localeCompare(MAT[b.id]?.name ?? b.id));
  const items = g.p.inv.slice(0, size).filter(Boolean) as InvEntry[];
  items.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'item' ? -1 : 1;
    if (a.kind === 'item' && b.kind === 'item') return b.item.rarity - a.item.rarity || b.item.ilvl - a.item.ilvl;
    if (a.kind === 'mat' && b.kind === 'mat') return a.id.localeCompare(b.id);
    return 0;
  });
  g.p.inv = [...items, ...new Array(size - items.length).fill(null), ...(pouch as InvEntry[])];
}

/** A bag slot destroyed for good. False if it held nothing. */
export function destroySlot(g: Game, slot: number): boolean {
  if (!g.p.inv[slot]) return false;
  clearSlot(g.p.inv, slot);
  g.emit('inv');
  return true;
}

/** A piece of gear from the bags listed on the Trading Post. Null if the slot holds no gear or the price is bad. */
export function listGear(g: Game, slot: number, price: number): Listing | null {
  const e = g.p.inv[slot];
  if (!e || e.kind !== 'item' || !(price >= 1)) return null;
  g.p.inv[slot] = null;
  const l = listItem(g.s.market, g.now, refOf(g), g.p.name, e.item, price);
  g.emit('inv');
  return l;
}

/** Why a listing cannot be bought now ('gone', 'gold', 'bags'), or null. */
export function listingBlock(g: Game, id: number): 'gone' | 'gold' | 'bags' | null {
  const l = g.s.market.listings.find((x) => x.id === id);
  if (!l) return 'gone';
  if (g.p.gold < l.price) return 'gold';
  if (g.freeSlots() < 1) return 'bags';
  return null;
}

/** A listing bought: its price paid, the gear into the bags. The listing, or null (`listingBlock` says why). */
export function buyGearListing(g: Game, id: number): Listing | null {
  if (listingBlock(g, id)) return null;
  const l = g.s.market.listings.find((x) => x.id === id)!;
  g.p.gold -= l.price;
  const got = buyListing(g.s.market, g.settlement, l.id, refOf(g));
  if (got) g.act('buy', got.item.base, 1, 'book');
  if (got && !isMe(g, got.seller)) tellSeller(g, got, g.p.name);
  return got;
}

/** A material this build knows (never a name an object has of its own, like `constructor`: the wire takes any id). */
const known = (mat: string) => Object.prototype.hasOwnProperty.call(MAT, mat);
/** The book's smallest price: a bid under it would rest at it, holding more coin than was paid. */
const MIN_BID = 0.1;

/** They have seen what a good goes for: noted until the goal `post`, which asks for it, is behind them. */
export function sawPrice(g: Game): void {
  if (!g.p.goalsDone.includes('post')) g.p.stats.priced = 1;
}

/** A good's price seen at the Trading Post (the goal `post`): picked in its list, or traded there. False if there is no such good. */
export function lookPrice(g: Game, mat: string): boolean {
  if (!known(mat)) return false;
  sawPrice(g);
  g.checkGoals();
  return true;
}

/**
 * A buy order for `qty` of `mat` at `price` each, paid up front. Units filled at once, or -1 if the purse is short, -2 if they
 * have too many orders waiting (`orderBlocked`).
 */
export function marketBuy(g: Game, mat: string, price: number, qty: number): number {
  if (!known(mat) || !(price >= MIN_BID) || !(qty >= 1)) return -1;
  const cost = qty * price;
  if (g.p.gold < cost) return -1;
  if (orderBlocked(g, 'buy', mat, price, qty)) return -2;
  g.p.gold -= cost;
  sawPrice(g);
  return placeOrder(g.s.market, g.settlement, g.now, refOf(g), 'buy', mat, price, qty);
}

/** A sell order for up to `qty` of `mat` from the bags at `price` each. [filled, offered], null if none carried, [-1, 0] if `orderBlocked`. */
export function marketSell(g: Game, mat: string, price: number, qty: number): [number, number] | null {
  if (!known(mat) || !(price > 0)) return null;
  const q = Math.min(qty, countMat(g.p.inv, mat));
  if (q <= 0) return null;
  if (orderBlocked(g, 'sell', mat, price, q)) return [-1, 0];
  removeMat(g.p.inv, mat, q);
  sawPrice(g);
  const f = placeOrder(g.s.market, g.settlement, g.now, refOf(g), 'sell', mat, price, q);
  g.emit('inv');
  g.checkGoals();
  return [f, q];
}

/** One of the player's own orders cancelled (what is left comes back). False if it is not theirs or gone. */
export function cancelMyOrder(g: Game, id: number): boolean {
  const o = g.s.market.orders.find((x) => x.id === id);
  if (!o || !isMe(g, o.owner)) return false;
  return cancelOrder(g.s.market, g.settlement, id);
}

/** One of the player's own listings taken down (the gear comes back). False if it is not theirs or gone. */
export function delistMine(g: Game, id: number): boolean {
  const l = g.s.market.listings.find((x) => x.id === id);
  if (!l || !isMe(g, l.seller)) return false;
  return delistItem(g.s.market, g.settlement, id);
}

/** The Trading Post's mailbox emptied into the purse and bags (what does not fit goes back to the mailbox). */
export function claimMailbox(g: Game): void {
  const mb = mailboxOf(g);
  if (mb.gold > 0) {
    g.credit(refOf(g), mb.gold, 'mailbox');
    mb.gold = 0;
  }
  for (const [id, q] of Object.entries(mb.mats)) {
    delete mb.mats[id];
    g.giveMat(refOf(g), id, q); // anything that doesn't fit goes back to the mailbox
  }
  const items = mb.items.splice(0);
  for (const it of items) g.giveItem(refOf(g), it);
}

/** Every piece of Common gear in the bags sold to the vendor. */
export function sellCommonGear(g: Game): void {
  g.p.inv.forEach((e, i) => {
    if (e && e.kind === 'item' && e.item.rarity === 0) g.sellToVendor(i);
  });
}
