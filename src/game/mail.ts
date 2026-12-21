// S3.4a (docs/design/server-s3.md "Build plan S3.4a"): where the market pays a player who cannot take it now. Two
// stores: the player's own Trading Post mailbox (what did not fit in their bags; it goes with them) and, on the realm,
// what came for a player who is not in the game (`MarketState.away`, by ref), handed over in the same turn they join.
// Solo the player is always in the game: their mailbox is `g.s.market.mailbox` as ever, `away` never exists. DOM-free.
import { MAT, type Item } from '../data/items';
import { actorOf, mine } from './actor';
import type { Game, Ref } from './game';
import { vendorPrice } from './loot';
import { LISTING_TAX } from './market';
import type { AwayMail, Listing, Mailbox } from './state';

/** Pieces of gear kept for one absent player; past it a piece comes as its vendor price. Goods and gold never pile up. */
export const AWAY_GEAR = 200;

export const newMailbox = (): Mailbox => ({ gold: 0, mats: {}, items: [] });

/** The acting player's own Trading Post mailbox (solo: the GameState's). A stray read in a realm phase, like `mine`. */
export function mailboxOf(g: Game): Mailbox {
  const w = mine(g);
  return w === g.s ? g.s.market.mailbox : (w.mailbox ??= newMailbox());
}

/** What the realm holds for the absent player `ref` (made on first use). */
function awayOf(g: Game, ref: Ref): AwayMail {
  return ((g.s.market.away ??= {})[ref] ??= { ...newMailbox(), sales: 0 });
}

/** `Game.credit` for a player who is not in the game. The tax and the ledger were the trade's: nothing is written here. */
export function awayGold(g: Game, ref: Ref, gold: number, reason: string) {
  if (!(gold > 0)) return;
  const m = awayOf(g, ref);
  m.gold += gold;
  if (reason === 'market sale' || reason === 'gear sale') m.sales++;
}

/** `Game.giveMat` for a player who is not in the game. */
export function awayMat(g: Game, ref: Ref, mat: string, qty: number) {
  if (!(qty > 0)) return;
  const m = awayOf(g, ref);
  m.mats[mat] = (m.mats[mat] ?? 0) + qty;
}

/** `Game.giveItem` for a player who is not in the game. */
export function awayItem(g: Game, ref: Ref, item: Item) {
  const m = awayOf(g, ref);
  if (m.items.length < AWAY_GEAR) return void m.items.push(item);
  const v = vendorPrice(item);
  g.ledger('in', 'vendor', v);
  m.gold += v;
}

/**
 * The acting player has just joined (`Game.addActor`): what the realm held for them goes to their purse and bags (their
 * mailbox when full), with one toast. The gold counts as earned now, each sale as one of theirs. Damaged entries (a hand
 * edited realm) are left out. Taken off the realm first, so it can only be paid once.
 */
export function collectAway(g: Game) {
  const all = g.s.market.away;
  const ref = g.actor.ref;
  const m = all?.[ref];
  if (!all || !m) return;
  delete all[ref];
  if (!Object.keys(all).length) delete g.s.market.away;
  const goods: string[] = [];
  const gold = Number.isFinite(m.gold) && m.gold > 0 ? m.gold : 0;
  if (gold) {
    g.credit(ref, gold, m.sales > 0 ? 'market sale' : 'mailbox');
    if (m.sales > 1) g.p.stats.sales = (g.p.stats.sales ?? 0) + m.sales - 1;
  }
  for (const [id, q] of Object.entries(m.mats ?? {})) {
    if (!MAT[id] || !(Number.isFinite(q) && q > 0)) continue;
    g.giveMat(ref, id, q);
    goods.push(`${q} ${MAT[id].name}`);
  }
  const items = (m.items ?? []).filter((it) => it && typeof it === 'object');
  for (const it of items) g.giveItem(ref, it);
  if (items.length) goods.push(`${items.length} ${items.length > 1 ? 'pieces' : 'piece'} of gear`);
  if (!gold && !goods.length) return;
  const got = [...(gold ? [`+${Math.round(gold)}g`] : []), ...goods.slice(0, 3), ...(goods.length > 3 ? [`${goods.length - 3} more`] : [])];
  g.toast(`Your ${!goods.length ? 'sell orders' : gold ? 'orders' : 'buy orders'} filled while you were away: ${got.join(', ')}`, '#ffd700');
}

/**
 * A listing was bought by `buyer` (a name; `why` ends the line): its seller is told, if they are a player in the game.
 * False for an adventurer's listing or an absent player's (told as they join).
 */
export function tellSeller(g: Game, l: Listing, buyer: string, why = ''): boolean {
  const ps = actorOf(g, l.seller);
  if (!ps) return false;
  g.withActor(ps, () => {
    g.say('', `${buyer} bought your [${l.item.name}] for ${l.price}g${why}.`, 'trade', '#ffd700');
    g.toast(`Sold: ${l.item.name} (+${Math.round(l.price * (1 - LISTING_TAX))}g)`, '#ffd700');
  });
  return true;
}
