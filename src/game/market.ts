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

/**
 * Perf: a per-material view of the order book (same Order objects, same relative order as `m.orders`), so best
 * bid/ask lookups scan a handful of orders instead of the whole book. Not saved. It is rebuilt whenever the book was
 * changed outside this module (a new array, a different length, or different end elements) and kept in step by
 * this module's own pushes and removals, so results are exactly those of a full scan.
 */
interface BookIndex {
  arr: Order[];
  len: number;
  first: Order | undefined;
  last: Order | undefined;
  /** Per material: its orders, and (perf 3e) its cached best bid / ask (perf 3f: one entry, one lookup). */
  byMat: Map<string, MatBook>;
  /** The same orders by owner (perf 3: an adventurer re-pricing their own orders no longer scans the whole book). */
  byOwner: Map<string, Order[]>;
}
/**
 * One material's orders in book order. Perf 3e: `bid` / `ask` are its best bid / ask among all owners (see bestOfAll),
 * worked out on demand (undefined: not yet) and forgotten whenever an order of that material is added or removed
 * (prices, sides and materials of resting orders never change).
 */
interface MatBook {
  orders: Order[];
  bid: Order | null | false | undefined;
  ask: Order | null | false | undefined;
}
const books = new WeakMap<MarketState, BookIndex>();
/** Perf 3f: the last market whose index was looked up, and that index (nearly every lookup is for the realm's one market). */
let lastBookOf: MarketState | undefined;
let lastBook: BookIndex | undefined;
function bookOf(m: MarketState): BookIndex | undefined {
  if (m !== lastBookOf) {
    lastBookOf = m;
    lastBook = books.get(m);
  }
  return lastBook;
}
function setBook(m: MarketState, b: BookIndex) {
  books.set(m, b);
  lastBookOf = m;
  lastBook = b;
}
function dropBook(m: MarketState) {
  books.delete(m);
  if (lastBookOf === m) lastBook = undefined;
}
/** Orders added to or removed from any book by this module (perf 3f: expireOrders checks its refunds changed nothing). */
let bookEdits = 0;

function seal(b: BookIndex) {
  b.len = b.arr.length;
  b.first = b.arr[0];
  b.last = b.arr[b.len - 1];
}
function fresh(m: MarketState, b: BookIndex | undefined): b is BookIndex {
  return !!b && b.arr === m.orders && b.len === m.orders.length && b.first === m.orders[0] && b.last === m.orders[b.len - 1];
}
function ordersOf(m: MarketState, mat: string): readonly Order[] {
  let b = bookOf(m);
  if (!fresh(m, b)) {
    b = buildIndex(m);
  }
  return b.byMat.get(mat)?.orders ?? [];
}
function buildIndex(m: MarketState): BookIndex {
  const byMat = new Map<string, MatBook>();
  const byOwner = new Map<string, Order[]>();
  for (const o of m.orders) {
    const l = byMat.get(o.mat);
    if (l) l.orders.push(o);
    else byMat.set(o.mat, { orders: [o], bid: undefined, ask: undefined });
    const w = byOwner.get(o.owner);
    if (w) w.push(o);
    else byOwner.set(o.owner, [o]);
  }
  const b: BookIndex = { arr: m.orders, len: 0, first: undefined, last: undefined, byMat, byOwner };
  seal(b);
  setBook(m, b);
  return b;
}
/** An owner's resting orders, in book order (a copy: safe to take orders while iterating it). */
export function ordersBy(m: MarketState, owner: string): Order[] {
  let b = bookOf(m);
  if (!fresh(m, b)) b = buildIndex(m);
  return [...(b.byOwner.get(owner) ?? [])];
}
/** Take `o` out of the index's lists (false if it is not where it should be). */
function unindex(b: BookIndex, o: Order): boolean {
  const e = b.byMat.get(o.mat);
  const j = e ? e.orders.indexOf(o) : -1;
  const w = b.byOwner.get(o.owner);
  const k = w ? w.indexOf(o) : -1;
  if (j < 0 || k < 0) return false;
  e!.orders.splice(j, 1);
  w!.splice(k, 1);
  e!.bid = undefined;
  e!.ask = undefined;
  return true;
}
/** Remove `o` (at index `i`) from the book, keeping the index in step. */
function removeOrder(m: MarketState, i: number, o: Order) {
  const b = bookOf(m);
  const ok = fresh(m, b);
  m.orders.splice(i, 1);
  bookEdits++;
  touch(m, o.mat);
  if (!ok) return;
  if (!unindex(b!, o)) dropBook(m);
  else seal(b!);
}
/** Take a resting order off the book (no refund: the caller settles it). */
export function takeOrder(m: MarketState, o: Order) {
  const i = m.orders.indexOf(o);
  // a stale reference (already filled, cancelled or expired) is a no-op: splice(-1) would drop the last order
  if (i >= 0) removeOrder(m, i, o);
}
function addOrder(m: MarketState, o: Order) {
  const b = bookOf(m);
  const ok = fresh(m, b);
  m.orders.push(o);
  bookEdits++;
  touch(m, o.mat);
  if (!ok) return;
  const e = b!.byMat.get(o.mat);
  if (e) {
    e.orders.push(o);
    e.bid = undefined;
    e.ask = undefined;
  } else b!.byMat.set(o.mat, { orders: [o], bid: undefined, ask: undefined });
  const w = b!.byOwner.get(o.owner);
  if (w) w.push(o);
  else b!.byOwner.set(o.owner, [o]);
  seal(b!);
}

function scanBid(l: readonly Order[], mat: string, skipOwner?: string): Order | undefined {
  let b: Order | undefined;
  for (const o of l) if (o.mat === mat && o.side === 'buy' && o.owner !== skipOwner && (!b || o.price > b.price)) b = o;
  return b;
}
function scanAsk(l: readonly Order[], mat: string, skipOwner?: string): Order | undefined {
  let b: Order | undefined;
  for (const o of l) if (o.mat === mat && o.side === 'sell' && o.owner !== skipOwner && (!b || o.price < b.price)) b = o;
  return b;
}
/**
 * The scans' answer with no owner skipped at all: the first order (in book order) with the best price, or null when
 * that side is empty, or false when a price is not a finite number. The first best among everyone is also the answer
 * when any other owner is skipped (it is still there, and nobody before it matches its price); with odd prices the
 * scans' order matters, so those always scan.
 */
function bestOfAll(l: readonly Order[], mat: string, side: 'buy' | 'sell'): Order | null | false {
  let b: Order | undefined;
  for (const o of l) {
    if (o.mat !== mat || o.side !== side) continue;
    if (typeof o.price !== 'number' || !Number.isFinite(o.price)) return false;
    if (!b || (side === 'buy' ? o.price > b.price : o.price < b.price)) b = o;
  }
  return b ?? null;
}
function freshIndex(m: MarketState): BookIndex {
  const b = bookOf(m);
  return fresh(m, b) ? b : buildIndex(m);
}
export function bestBid(m: MarketState, mat: string, skipOwner?: string): Order | undefined {
  const e = freshIndex(m).byMat.get(mat);
  if (!e) return undefined;
  let c = e.bid;
  if (c === undefined) e.bid = c = bestOfAll(e.orders, mat, 'buy');
  if (c === null) return undefined;
  return c && c.owner !== skipOwner ? c : scanBid(e.orders, mat, skipOwner);
}
export function bestAsk(m: MarketState, mat: string, skipOwner?: string): Order | undefined {
  const e = freshIndex(m).byMat.get(mat);
  if (!e) return undefined;
  let c = e.ask;
  if (c === undefined) e.ask = c = bestOfAll(e.orders, mat, 'sell');
  if (c === null) return undefined;
  return c && c.owner !== skipOwner ? c : scanAsk(e.orders, mat, skipOwner);
}

/** Total quantity resting on one side of the book for a material. */
export function bookDepth(m: MarketState, mat: string, side: 'buy' | 'sell'): number {
  let q = 0;
  for (const o of ordersOf(m, mat)) if (o.side === side && o.mat === mat) q += o.qty;
  return q;
}

export function lastPrice(m: MarketState, mat: string): number {
  const h = m.history[mat];
  return h && h.length ? h[h.length - 1].p : MAT[mat]?.baseValue ?? 1;
}

/**
 * Perf: the last average computed per history series. Every adventurer at the post asks for the same averages in the
 * same instant; the history only changes through `record` (a merge raises the last bucket's qty, a new trade adds a
 * new last bucket), so a matching time, window, length and last bucket means the same answer. Perf 3e: at another time
 * too, when the window still holds exactly the same buckets (`from` is the oldest one summed, `minT` the earliest time
 * among those summed): the same sum in the same order.
 */
interface AvgMemo {
  now: number;
  window: number;
  len: number;
  last: Trade;
  p: number;
  q: number;
  v: number;
  from: number;
  minT: number;
}
const avgMemo = new WeakMap<Trade[], AvgMemo[]>();

/** Volume-weighted average over the last `window` seconds; falls back to last price. */
export function avgPrice(m: MarketState, mat: string, now: number, window = 3600): number {
  const h = m.history[mat];
  if (!h || !h.length) return MAT[mat]?.baseValue ?? 1;
  const last = h[h.length - 1];
  let memos = avgMemo.get(h);
  if (!memos) avgMemo.set(h, (memos = []));
  // (perf 3e: a plain loop and field stores, no closure or temporary object per call)
  let c: AvgMemo | undefined;
  for (let i = 0; i < memos.length; i++) {
    if (memos[i].window === window) {
      c = memos[i];
      break;
    }
  }
  if (c && c.len === h.length && c.last === last && c.p === last.p && c.q === last.q) {
    if (c.now === now) return c.v;
    // every bucket summed is still inside the window and the one before it still outside: the loop below would stop
    // at the same place (the coarse catch-up moves the clock on every step; rarely traded goods keep their buckets)
    const start = now - window;
    if (c.minT >= start && (c.from === 0 || h[c.from - 1].t < start)) {
      c.now = now;
      return c.v;
    }
  }
  const v = avgScan(h, now, window);
  if (c) {
    c.now = now;
    c.len = h.length;
    c.last = last;
    c.p = last.p;
    c.q = last.q;
    c.v = v;
    c.from = scanFrom;
    c.minT = scanMinT;
  } else memos.push({ now, window, len: h.length, last, p: last.p, q: last.q, v, from: scanFrom, minT: scanMinT });
  return v;
}

/** avgScan's oldest bucket summed (the index) and the earliest time among those summed (Infinity: none). */
let scanFrom = 0;
let scanMinT = Infinity;
/** The volume-weighted average of a non-empty history over the window, newest bucket first (see avgPrice). */
function avgScan(h: Trade[], now: number, window: number): number {
  let pq = 0;
  let q = 0;
  let i = h.length - 1;
  let minT = Infinity;
  for (; i >= 0 && h[i].t >= now - window; i--) {
    pq += h[i].p * h[i].q;
    q += h[i].q;
    if (h[i].t < minT) minT = h[i].t;
  }
  scanFrom = i + 1;
  scanMinT = minT;
  return q ? pq / q : h[h.length - 1].p;
}

/**
 * Perf 3c: a shared per-material price view for the belief drift (every adventurer at the post reads all materials).
 * Each entry is `avgPrice(window)`, or for flagged materials the max of that and the best bid, exactly as computed
 * fresh. Not saved. Entries are recomputed when the clock, the material list, the market or its book/history objects
 * change, and one by one when this module touches that material's history or book (`touch`), so values always equal a
 * fresh computation.
 */
interface PriceView {
  mats: readonly string[];
  withBid: readonly boolean[];
  window: number;
  now: number;
  orders: Order[];
  history: MarketState['history'];
  idx: Map<string, number>;
  v: Float64Array;
  dirty: Uint8Array;
  anyDirty: boolean;
  /** Perf 4d: the dirty entries' positions, the first `nDirty` of them (a trade dirties one: no walk over them all). */
  dirtyAt: Int32Array;
  nDirty: number;
  /**
   * Gathering 3 (perf): what each entry was worked out from, so a new clock reworks only the entries that can have
   * moved. The history series (`hist`: its array, length and last bucket with that bucket's price and quantity) and
   * the window's span over it (`from` the oldest bucket summed, `minT` the earliest time among those summed). While
   * the series is unchanged, every bucket summed is still inside the window and the one before it still outside,
   * avgPrice's loop would sum the very same buckets in the same order: the same value (avgPrice's own memo test).
   * The best bid of a flagged entry changes only with that material's book (`touch` marks it) or a new book array.
   */
  hist: (Trade[] | undefined)[];
  hlen: Int32Array;
  hlast: (Trade | undefined)[];
  hp: Float64Array;
  hq: Float64Array;
  from: Int32Array;
  minT: Float64Array;
}
const views = new WeakMap<MarketState, PriceView>();
/** Perf 3f: the last market whose price view was looked up, and that view (every order and trade touches it). */
let lastViewOf: MarketState | undefined;
let lastView: PriceView | undefined;
function viewOf(m: MarketState): PriceView | undefined {
  if (m !== lastViewOf) {
    lastViewOf = m;
    lastView = views.get(m);
  }
  return lastView;
}
function touch(m: MarketState, mat: string) {
  const pv = viewOf(m);
  if (!pv) return;
  const i = pv.idx.get(mat);
  if (i !== undefined) {
    if (!pv.dirty[i]) {
      pv.dirty[i] = 1;
      pv.dirtyAt[pv.nDirty++] = i;
    }
    pv.anyDirty = true;
  }
}
/** Work out entry `i` afresh: avgPrice(window) at the view's clock (with the best bid for flagged ones), and remember what from. */
function viewPrice(m: MarketState, pv: PriceView, i: number): number {
  const id = pv.mats[i];
  const h = m.history[id];
  pv.hist[i] = h;
  let avg: number;
  if (!h || !h.length) {
    avg = MAT[id]?.baseValue ?? 1;
    pv.hlen[i] = 0;
    pv.hlast[i] = undefined;
  } else {
    avg = avgScan(h, pv.now, pv.window);
    const last = h[h.length - 1];
    pv.hlen[i] = h.length;
    pv.hlast[i] = last;
    pv.hp[i] = last.p;
    pv.hq[i] = last.q;
    pv.from[i] = scanFrom;
    pv.minT[i] = scanMinT;
  }
  if (pv.withBid[i]) avg = Math.max(avg, bestBid(m, id)?.price ?? 0);
  return avg;
}
/** Is entry `i` still what viewPrice would work out at the view's clock (see PriceView), its book untouched? */
function viewStill(m: MarketState, pv: PriceView, i: number): boolean {
  const h = m.history[pv.mats[i]];
  if (h !== pv.hist[i]) return false;
  if (!h) return true;
  const n = h.length;
  if (n !== pv.hlen[i]) return false;
  if (!n) return true;
  const last = h[n - 1];
  if (last !== pv.hlast[i] || last.p !== pv.hp[i] || last.q !== pv.hq[i]) return false;
  const start = pv.now - pv.window;
  const from = pv.from[i];
  return pv.minT[i] >= start && (from === 0 || h[from - 1].t < start);
}
/** Every material's drift target at `now` (see PriceView). The returned array is shared: read it, don't keep it. */
export function priceView(m: MarketState, now: number, window: number, mats: readonly string[], withBid: readonly boolean[]): Float64Array {
  let pv = viewOf(m);
  if (!pv || pv.mats !== mats || pv.withBid !== withBid || pv.window !== window) {
    const n = mats.length;
    pv = {
      mats,
      withBid,
      window,
      now: NaN,
      orders: m.orders,
      history: m.history,
      idx: new Map(mats.map((id, i) => [id, i])),
      v: new Float64Array(n),
      dirty: new Uint8Array(n),
      anyDirty: false,
      dirtyAt: new Int32Array(n),
      nDirty: 0,
      hist: new Array(n).fill(undefined),
      hlen: new Int32Array(n),
      hlast: new Array(n).fill(undefined),
      hp: new Float64Array(n),
      hq: new Float64Array(n),
      from: new Int32Array(n),
      minT: new Float64Array(n),
    };
    views.set(m, pv);
    lastViewOf = m;
    lastView = pv;
  }
  if (pv.now !== pv.now) {
    // a new view: every entry worked out
    pv.now = now;
    pv.orders = m.orders;
    pv.history = m.history;
    for (let i = 0; i < mats.length; i++) pv.v[i] = viewPrice(m, pv, i);
    pv.dirty.fill(0);
    pv.anyDirty = false;
    pv.nDirty = 0;
  } else if (pv.now !== now || pv.orders !== m.orders || pv.history !== m.history) {
    // Gathering 3 (perf): a new clock, book or history reworks only the entries that can have moved (see PriceView);
    // a new book array can only move the flagged entries' best bids
    const newBook = pv.orders !== m.orders;
    pv.now = now;
    pv.orders = m.orders;
    pv.history = m.history;
    for (let i = 0; i < mats.length; i++) {
      if (pv.dirty[i] || (newBook && withBid[i]) || !viewStill(m, pv, i)) pv.v[i] = viewPrice(m, pv, i);
    }
    pv.dirty.fill(0);
    pv.anyDirty = false;
    pv.nDirty = 0;
  } else if (pv.anyDirty) {
    // (perf 4d: just the entries touched since, each worked out on its own, so the order they come in is no matter)
    for (let j = 0; j < pv.nDirty; j++) {
      const i = pv.dirtyAt[j];
      pv.v[i] = viewPrice(m, pv, i);
      pv.dirty[i] = 0;
    }
    pv.nDirty = 0;
    pv.anyDirty = false;
  }
  return pv.v;
}

/**
 * How much price history each material keeps (the save's diet). Every reader looks back at most two hours:
 * avgPrice's widest call is `avgPrice(now - 3600, 3600)`, whose scan sums every bucket from `now - 7200` on, and the
 * market panel's volume and averages read the last hour. So a bucket older than HISTORY_KEEP seconds before the newest
 * trade is never read again, except by the market panel's sparkline, which draws the last HISTORY_MIN buckets.
 * HISTORY_CAP is the old hard cap, still a ceiling.
 */
export const HISTORY_KEEP = 7200;
export const HISTORY_MIN = 80;
export const HISTORY_CAP = 400;

/** Drop the buckets no reader can reach any more (see HISTORY_KEEP), given the clock `now` (never before the newest bucket). */
export function trimSeries(h: Trade[], now: number) {
  const cut = now - HISTORY_KEEP;
  const most = h.length - HISTORY_MIN;
  let k = 0;
  while (k < most && h[k].t < cut) k++;
  k = Math.max(k, h.length - HISTORY_CAP);
  if (k > 0) h.splice(0, k);
}

function record(m: MarketState, mat: string, t: Trade) {
  touch(m, mat);
  const h = (m.history[mat] ??= []);
  // merge trades in the same 30s bucket to keep saves small
  const last = h[h.length - 1];
  if (last && Math.floor(last.t / 30) === Math.floor(t.t / 30)) {
    const q = last.q + t.q;
    last.p = Math.round(((last.p * last.q + t.p * t.q) / q) * 100) / 100;
    last.q = q;
  } else h.push({ ...t });
  if (h.length > HISTORY_MIN && h[0].t < t.t - HISTORY_KEEP) trimSeries(h, t.t);
  else if (h.length > HISTORY_CAP) h.splice(0, h.length - HISTORY_CAP);
}

/**
 * Place an order. Escrow must already be taken by the caller
 * (gold = price*qty for buys, goods for sells). Returns qty filled.
 * If `rest` is false, any unfilled part is refunded instead of resting on the book.
 */
export function placeOrder(m: MarketState, s: Settlement, now: number, owner: string, side: 'buy' | 'sell', mat: string, price: number, qty: number, rest = true, merge = false): number {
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
    if (opp.qty <= 0) removeOrder(m, m.orders.indexOf(opp), opp);
  }
  if (left > 0) {
    if (rest && merge && mergeInto(m, s, owner, side, mat, price, left)) return qty - left;
    if (rest) addOrder(m, { id: m.nextId++, owner, side, mat, price, qty: left, created: now });
    else refund(s, owner, side, mat, price, left);
  }
  return qty - left;
}

/** Perf 4c: how many placements an order stands for (see mergeInto; runtime only: a reload counts each as one). */
const merged = new WeakMap<Order, number>();
export function placements(o: Order): number {
  return merged.get(o) ?? 1;
}
/**
 * Perf 4c: an adventurer's new resting order joins the one they already have on the same side of the same material
 * (they used to stack a fresh bid on every visit until the stale ones were taken down): one order, the quantities
 * added, at their average price (a buy's down to the tick, the remainder refunded, so its escrow still matches). It
 * keeps its place and its age (re-priced as before once stale). Neither price crosses the book (the new one just
 * stopped matching, the old one rests), so neither does their average.
 */
function mergeInto(m: MarketState, s: Settlement, owner: string, side: 'buy' | 'sell', mat: string, price: number, qty: number): boolean {
  const b = freshIndex(m);
  const mine = b.byOwner.get(owner);
  if (!mine) return false;
  let o: Order | undefined;
  for (const x of mine) if (x.mat === mat && x.side === side) {
    o = x;
    break;
  }
  if (!o) return false;
  const q = o.qty + qty;
  const total = o.price * o.qty + price * qty;
  const p = Math.max(0.1, (side === 'buy' ? Math.floor((total / q) * 10 + 1e-9) : Math.round((total / q) * 10)) / 10);
  if (side === 'buy' && total - p * q > 1e-9) s.credit(owner, total - p * q, 'refund');
  o.price = p;
  o.qty = q;
  merged.set(o, (merged.get(o) ?? 1) + 1);
  const e = b.byMat.get(mat)!;
  e.bid = undefined;
  e.ask = undefined;
  bookEdits++;
  touch(m, mat);
  return true;
}

function refund(s: Settlement, owner: string, side: 'buy' | 'sell', mat: string, price: number, qty: number) {
  if (side === 'buy') s.credit(owner, price * qty, 'refund');
  else s.giveMat(owner, mat, qty);
}

export function cancelOrder(m: MarketState, s: Settlement, id: number): boolean {
  const i = m.orders.findIndex((o) => o.id === id);
  if (i < 0) return false;
  const o = m.orders[i];
  removeOrder(m, i, o);
  refund(s, o.owner, o.side, o.mat, o.price, o.qty);
  return true;
}

/** Remove stale agent orders. Returns the expired orders (so agents can update beliefs). */
export function expireOrders(m: MarketState, s: Settlement, now: number): Order[] {
  const expired: Order[] = [];
  // perf 3e: the book is replaced only when something expired. A new array makes the order index rebuild from scratch
  // (see fresh) and on most offline steps nothing is old enough yet
  let any = false;
  for (const o of m.orders) {
    if (o.owner !== 'player' && now - o.created > AGENT_ORDER_TTL) {
      any = true;
      break;
    }
  }
  if (!any) return expired;
  const b = bookOf(m);
  const keep = fresh(m, b) ? b : undefined;
  const old = m.orders;
  const n0 = old.length;
  const edits = bookEdits;
  m.orders = m.orders.filter((o) => {
    if (o.owner !== 'player' && now - o.created > AGENT_ORDER_TTL) {
      expired.push(o);
      refund(s, o.owner, o.side, o.mat, o.price, o.qty);
      return false;
    }
    return true;
  });
  // perf 3f: a fresh index follows the new book (the expired orders taken out of its lists, the others keep their
  // order: what a rebuild would give) rather than being rebuilt on the next lookup; not if the refunds changed the book
  if (keep && edits === bookEdits && old.length === n0) {
    let all = true;
    for (const o of expired) if (!(all = unindex(keep, o))) break;
    if (all) {
      keep.arr = m.orders;
      seal(keep);
    } else dropBook(m);
  }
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
