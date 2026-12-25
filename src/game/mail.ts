// S3.4a (docs/design/server-s3.md "Build plan S3.4a"): where the market pays a player who cannot take it now. Two
// stores: the player's own Trading Post mailbox (what did not fit in their bags; it goes with them) and, on the realm,
// what came for a player who is not in the game (`MarketState.away`, by ref), handed over in the same turn they join.
// Solo the player is always in the game: their mailbox is `g.s.market.mailbox` as ever, `away` never exists. DOM-free.
import { BASE, MAT, type Item } from '../data/items';
import { actorOf, charOf, mine } from './actor';
import { boxed, setAside } from './aside';
import { PATRON_BY_ID, playerRep } from './contracts';
import type { Game, Ref } from './game';
import { addItem } from './inventory';
import { vendorPrice } from './loot';
import { LISTING_TAX } from './market';
import type { AwayFill, AwayMail, Listing, Mailbox } from './state';

/** Pieces of gear kept for one absent player; past it a piece comes as its vendor price. Goods and gold never pile up. */
export const AWAY_GEAR = 200;
/** Lines kept for one absent player (the oldest go first). */
export const AWAY_NOTES = 12;
/** Fills kept for one absent player's quests (a run of the same side and good is one). */
export const AWAY_FILLS = 64;
/** The counters that can go up for an absent player. */
export type AwayStat = keyof NonNullable<AwayMail['stats']>;
const AWAY_STATS: readonly AwayStat[] = ['caravans', 'sponsored', 'sponsorGold'];

export const newMailbox = (): Mailbox => ({ gold: 0, mats: {}, items: [] });

/** The acting player's own Trading Post mailbox (solo: the GameState's). A stray read in a realm phase, like `mine`. */
export function mailboxOf(g: Game): Mailbox {
  const w = mine(g);
  return w === g.s ? g.s.market.mailbox : (w.mailbox ??= newMailbox());
}

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
const has = (o: object, k: unknown) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);

const isFill = (f: unknown): f is AwayFill => Array.isArray(f) && (f[0] === 'buy' || f[0] === 'sell') && has(MAT, f[1]) && count(f[2]) > 0;

/** A held entry with every part in shape: a part a hand edited realm damaged starts at nothing (never a throw in a fill or a join). */
function sound(v: unknown): AwayMail {
  const m = (record(v) ? v : {}) as unknown as AwayMail;
  m.gold = count(m.gold);
  if (!record(m.mats)) m.mats = {};
  if (!Array.isArray(m.items)) m.items = [];
  m.sales = count(m.sales);
  if (m.rep !== undefined && !record(m.rep)) delete m.rep;
  if (m.notes !== undefined && !Array.isArray(m.notes)) delete m.notes;
  if (m.stats !== undefined && !record(m.stats)) delete m.stats;
  if (m.fills !== undefined) {
    m.fills = Array.isArray(m.fills) ? m.fills.filter(isFill).slice(0, AWAY_FILLS) : [];
    if (!m.fills.length) delete m.fills;
  }
  return m;
}

/** What the realm holds for the absent player `ref` (made on first use). */
function awayOf(g: Game, ref: Ref): AwayMail {
  const mk = g.s.market;
  if (!record(mk.away)) mk.away = {};
  return (mk.away[ref] = sound(mk.away[ref]));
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
  m.mats[mat] = count(m.mats[mat]) + qty;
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
 * An order of a player who is not in the game filled: kept in order, so that only the quest step running at that moment
 * counts it (`collectAway`; nobody's quests move while they are away). A full list still adds to a side and good it
 * holds, never a new one.
 */
export function awayFill(g: Game, ref: Ref, side: AwayFill[0], mat: string, qty: number) {
  if (!(qty > 0)) return;
  const l = (awayOf(g, ref).fills ??= []);
  let i = l.length - 1;
  if (l.length >= AWAY_FILLS) while (i >= 0 && (l[i][0] !== side || l[i][1] !== mat)) i--;
  const f = l[i];
  if (f && f[0] === side && f[1] === mat) f[2] += qty;
  else if (l.length < AWAY_FILLS) l.push([side, mat, qty]);
}

/** `playerRep` for a player who is not in the game (contracts.ts `playerRepFor`). */
export function awayRep(g: Game, ref: Ref, patronId: string, pts: number) {
  if (!(pts > 0)) return;
  const rep = (awayOf(g, ref).rep ??= {});
  rep[patronId] = count(rep[patronId]) + pts;
}

/** The acting player is given `n` festival keepsakes (no import of seasons.ts here: it would load the sim's modules in a new order). */
function addKeepsakes(g: Game, n: number) {
  const own = (mine(g).season ??= {});
  own.keepsakes = count(own.keepsakes) + n;
}

/** A festival keepsake for player `ref`: now, or (not in the game) as they join. */
export function keepsakeFor(g: Game, ref: Ref) {
  const pa = actorOf(g, ref);
  if (pa) return g.withActor(pa, () => addKeepsakes(g, 1));
  const m = awayOf(g, ref);
  m.keepsakes = count(m.keepsakes) + 1;
}

/** A system line for player `ref`: now, or (not in the game) as they join. Word it so that it is true when they read it. */
export function tellFor(g: Game, ref: Ref, text: string, color?: string) {
  const pa = actorOf(g, ref);
  if (pa) return g.withActor(pa, () => g.system(text, color));
  const notes = (awayOf(g, ref).notes ??= []);
  notes.push(text);
  if (notes.length > AWAY_NOTES) notes.shift();
}

/** Player `ref`'s counter goes up by `n` (kept to a tenth): now, or (not in the game) as they join. */
export function countFor(g: Game, ref: Ref, key: AwayStat, n: number) {
  const pa = actorOf(g, ref);
  const o: AwayMail['stats'] & {} = pa ? charOf(g, pa).stats : (awayOf(g, ref).stats ??= {});
  // (a held counter a hand edited realm damaged starts at nothing, as its gold and goods do)
  o[key] = Math.round(((pa ? o[key] ?? 0 : count(o[key])) + n) * 10) / 10;
}

/**
 * The acting player has just joined (`Game.addActor`): what the realm held for them goes to their purse and bags (their
 * mailbox when full), with one toast. The gold counts as earned now, each sale as one of theirs. Damaged entries (a hand
 * edited realm) are left out. Taken off the realm first, so it can only be paid once.
 */
export function collectAway(g: Game) {
  const all = g.s.market.away;
  const ref = g.actor.ref;
  if (!record(all) || !has(all, ref)) return;
  const m = sound(all[ref]);
  delete all[ref];
  if (!Object.keys(all).length) delete g.s.market.away;
  // (what this build does not know waits with them)
  setAside(g.p, boxed(m.mats, m.items));
  const goods: string[] = [];
  const gold = m.gold;
  if (gold) {
    g.credit(ref, gold, m.sales > 0 ? 'market sale' : 'mailbox');
    if (m.sales > 1) g.p.stats.sales = (g.p.stats.sales ?? 0) + m.sales - 1;
  }
  for (const [id, q] of Object.entries(m.mats)) {
    if (!has(MAT, id) || !count(q)) continue;
    g.giveMat(ref, id, q);
    goods.push(`${q} ${MAT[id].name}`);
  }
  const items = m.items.filter((it) => it && has(BASE, it.base));
  // (not `giveItem`: with full bags it says so for every piece, and there may be AWAY_GEAR of them)
  let over = 0;
  for (const it of items) if (!addItem(g.p.inv, it)) mailboxOf(g).items.push(it), over++;
  if (items.length) {
    g.emit('inv');
    goods.push(`${items.length} ${items.length > 1 ? 'pieces' : 'piece'} of gear`);
  }
  if (over) g.system(`Your bags are full — ${over > 1 ? `${over} items were` : 'the item was'} sent to your Trading Post mailbox.`);
  for (const [id, q] of Object.entries(m.rep ?? {})) {
    if (!has(PATRON_BY_ID, id) || !count(q)) continue;
    const P = PATRON_BY_ID[id];
    g.system(`A gathering ended while you were away. ${P.name.charAt(0).toUpperCase() + P.name.slice(1)} did not forget your part in it (+${q} standing).`, '#e8c87a');
    playerRep(g, P.name, q);
  }
  for (const k of AWAY_STATS) if (count(m.stats?.[k])) countFor(g, ref, k, m.stats![k]!);
  if (count(m.keepsakes)) addKeepsakes(g, m.keepsakes!);
  const notes = (m.notes ?? []).filter((t) => typeof t === 'string');
  for (const t of notes) g.system(t, '#e8b86a');
  if (gold || goods.length) tellAway(g, gold, goods, notes.length > 0);
  // their fills count for the quest steps that waited for them, told last (the goods are in the bags by now)
  for (const [side, mat, q] of m.fills ?? []) g.act(side, mat, q, 'book');
}

/** The one toast of `collectAway`. */
function tellAway(g: Game, gold: number, goods: string[], noted: boolean) {
  const got = [...(gold ? [`+${Math.round(gold)}g`] : []), ...goods.slice(0, 3), ...(goods.length > 3 ? [`${goods.length - 3} more`] : [])];
  // (with a line of its own above, not all of it came from the order book)
  const what = noted ? 'Waiting for you' : `Your ${!goods.length ? 'sell orders' : gold ? 'orders' : 'buy orders'} filled while you were away`;
  g.toast(`${what}: ${got.join(', ')}`, '#ffd700');
}

/**
 * A listing was bought by `buyer` (a name; `why` ends the line): its seller is told, if they are a player in the game.
 * False for an adventurer's listing or an absent player's (told as they join).
 */
export function tellSeller(g: Game, l: Listing, buyer: string, why = ''): boolean {
  const ps = actorOf(g, l.seller);
  if (!ps) return false;
  g.withActor(ps, () => {
    g.say('', `${buyer} bought your [${l.item.name}] for ${l.price}g${why}.`, 'trade', '#ffd700', true);
    g.toast(`Sold: ${l.item.name} (+${Math.round(l.price * (1 - LISTING_TAX))}g)`, '#ffd700');
  });
  return true;
}
