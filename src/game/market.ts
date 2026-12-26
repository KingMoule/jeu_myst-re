import { MAT } from '../data/items';
import type { Item } from '../data/items';
import type { Listing, MarketState, Order, Trade } from './state';
import type { Game } from './game';
import { isPlayerRef, refOf } from './actor';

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
  /** Per material: its orders, and (R2.1) each side sorted best first (perf 3f: one entry, one lookup). */
  byMat: Map<string, MatBook>;
  /** The same orders by owner (perf 3: an adventurer re-pricing their own orders no longer scans the whole book). */
  byOwner: Map<string, Order[]>;
  /** Lower bound on creation times. Removing the oldest may make us scan early, never late. */
  oldest: number;
  /** Do the ids rise all along the book, as this module gives them? Then an order's id is its place (`topId` the highest); else SEQ holds it. */
  byId: boolean;
  topId: number;
}
/**
 * One material's orders in book order. R2.1 (was perf 3e's cached best, rescanned after every fill): each side's orders
 * with a finite price are also kept sorted best first, book order among equal prices (`bs` buys, `ss` sells), so the
 * best bid or ask is the first entry (the first not of a skipped owner); a side holding an odd price (not a finite
 * number: `oddB` / `oddS`) is scanned as before. Sides, materials and prices of resting orders change only here
 * (mergeInto re-sorts the one it re-prices).
 */
interface MatBook {
  orders: Order[];
  bs: Order[];
  ss: Order[];
  oddB: number;
  oddS: number;
  /** The index's `byId`. */
  byId: boolean;
}
/** Book order of the indexed orders (R2.1: ties of the sorted sides) where their ids do not tell it (BookIndex.byId); given in book order by buildIndex and addOrder. */
const SEQ = new WeakMap<Order, number>();
let seqNext = 0;
const fine = (o: Order) => typeof o.price === 'number' && Number.isFinite(o.price);
/** Does `x` come before `y` on its side (a better price, or the same one earlier in the book)? */
function ahead(x: Order, y: Order, buy: boolean, byId: boolean): boolean {
  if (x.price !== y.price) return buy ? x.price > y.price : x.price < y.price;
  return byId ? x.id < y.id : SEQ.get(x)! < SEQ.get(y)!;
}
/** Where `o` belongs on its sorted side (the first entry it comes ahead of). */
function slot(l: Order[], o: Order, buy: boolean, byId: boolean): number {
  let lo = 0;
  let hi = l.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ahead(l[mid], o, buy, byId)) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
function sideAdd(e: MatBook, o: Order) {
  const buy = o.side === 'buy';
  if (!fine(o)) {
    if (buy) e.oddB++;
    else e.oddS++;
    return;
  }
  const l = buy ? e.bs : e.ss;
  l.splice(slot(l, o, buy, e.byId), 0, o);
}
/** Take `o` (at the price it was sorted by) off its sorted side; false if it is not there. */
function sideCut(e: MatBook, o: Order): boolean {
  const buy = o.side === 'buy';
  if (!fine(o)) {
    if (buy ? e.oddB <= 0 : e.oddS <= 0) return false;
    if (buy) e.oddB--;
    else e.oddS--;
    return true;
  }
  const l = buy ? e.bs : e.ss;
  let i = slot(l, o, buy, e.byId);
  if (l[i] !== o) i = l.indexOf(o);
  if (i < 0) return false;
  l.splice(i, 1);
  return true;
}
function newMatBook(byId: boolean): MatBook {
  return { orders: [], bs: [], ss: [], oddB: 0, oddS: 0, byId };
}
/** A fresh book is in sequence order even when IDs repeat or are out of order.
 * Search large books by sequence. Verify identity for stale references, and
 * fall back to a scan if a caller has shared objects across different books. */
function orderIndex(arr: Order[], o: Order, indexed: boolean, byId: boolean): number {
  if (indexed && arr.length >= 1024) {
    const seq = byId ? o.id : SEQ.get(o);
    if (seq !== undefined) {
      let lo = 0, hi = arr.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if ((byId ? arr[mid].id : SEQ.get(arr[mid])!) < seq) lo = mid + 1;
        else hi = mid;
      }
      if (arr[lo] === o) return lo;
    }
  }
  return arr.indexOf(o);
}

// Keep both indexes weak. A module-level "last lookup" pins a closed
// market, all of its orders and its history until the next lookup.
const books = new WeakMap<MarketState, BookIndex>();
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
/** One material's resting orders, in book order (the book's index: read it, never change it). */
export function ordersFor(m: MarketState, mat: string): readonly Order[] {
  return ordersOf(m, mat);
}
function ordersOf(m: MarketState, mat: string): readonly Order[] {
  let b = books.get(m);
  if (!fresh(m, b)) {
    b = buildIndex(m);
  }
  return b.byMat.get(mat)?.orders ?? [];
}
function buildIndex(m: MarketState): BookIndex {
  const byMat = new Map<string, MatBook>();
  const byOwner = new Map<string, Order[]>();
  let oldest = Infinity;
  let byId = true;
  let topId = -Infinity;
  for (const o of m.orders) {
    if (typeof o.id !== 'number' || !(o.id > topId)) {
      byId = false;
      break;
    }
    topId = o.id;
  }
  for (const o of m.orders) {
    if (o.created < oldest) oldest = o.created;
    if (!byId) SEQ.set(o, seqNext++);
    let l = byMat.get(o.mat);
    if (!l) byMat.set(o.mat, (l = newMatBook(byId)));
    l.orders.push(o);
    if (!fine(o)) {
      if (o.side === 'buy') l.oddB++;
      else l.oddS++;
    } else (o.side === 'buy' ? l.bs : l.ss).push(o);
    const w = byOwner.get(o.owner);
    if (w) w.push(o);
    else byOwner.set(o.owner, [o]);
  }
  // (a stable sort: book order among equal prices)
  for (const l of byMat.values()) {
    l.bs.sort((x, y) => y.price - x.price);
    l.ss.sort((x, y) => x.price - y.price);
  }
  const b: BookIndex = { arr: m.orders, len: 0, first: undefined, last: undefined, byMat, byOwner, oldest, byId, topId };
  seal(b);
  books.set(m, b);
  return b;
}
/** An owner's resting orders, in book order (a copy: safe to take orders while iterating it). */
export function ordersBy(m: MarketState, owner: string): Order[] {
  let b = books.get(m);
  if (!fresh(m, b)) b = buildIndex(m);
  return [...(b.byOwner.get(owner) ?? [])];
}
/** Take `o` out of the index's lists (false if it is not where it should be). */
function unindex(b: BookIndex, o: Order): boolean {
  const e = b.byMat.get(o.mat);
  const j = e ? orderIndex(e.orders, o, true, b.byId) : -1;
  const w = b.byOwner.get(o.owner);
  const k = w ? w.indexOf(o) : -1;
  if (j < 0 || k < 0) return false;
  if (!sideCut(e!, o)) return false;
  e!.orders.splice(j, 1);
  w!.splice(k, 1);
  if (!w!.length) b.byOwner.delete(o.owner);
  return true;
}
/** Remove `o` (at index `i`) from the book, keeping the index in step. */
function removeOrder(m: MarketState, i: number, o: Order) {
  const b = books.get(m);
  const ok = fresh(m, b);
  m.orders.splice(i, 1);
  bookEdits++;
  touch(m, o.mat);
  if (!ok) return;
  if (!unindex(b!, o)) books.delete(m);
  else seal(b!);
}
/** Take a resting order off the book (no refund: the caller settles it). */
export function takeOrder(m: MarketState, o: Order) {
  const b = books.get(m);
  const i = orderIndex(m.orders, o, fresh(m, b), !!b?.byId);
  // a stale reference (already filled, cancelled or expired) is a no-op: splice(-1) would drop the last order
  if (i >= 0) removeOrder(m, i, o);
}
/**
 * Take several resting orders off the book (R2.1: one pass over the book from the first of them, not one per order);
 * the book, its index and the price views end exactly as after `takeOrder` on each in turn. Stale references are
 * skipped, as there.
 */
export function takeOrders(m: MarketState, os: readonly Order[]) {
  if (os.length < 2) {
    for (const o of os) takeOrder(m, o);
    return;
  }
  const b = books.get(m);
  const ok = fresh(m, b);
  const arr = m.orders;
  const at: number[] = [];
  const gone: Order[] = [];
  for (const o of os) {
    const i = orderIndex(arr, o, ok, !!b?.byId);
    if (i < 0 || at.includes(i)) continue;
    at.push(i);
    gone.push(o);
  }
  if (!at.length) return;
  at.sort((x, y) => x - y);
  // Only compact the gaps between cancelled orders in JS. The usually much
  // longer untouched tail moves once, in the engine's native array operation.
  let w = at[0];
  for (let k = 1; k < at.length; k++)
    for (let r = at[k - 1] + 1; r < at[k]; r++) arr[w++] = arr[r];
  arr.splice(w, at.length);
  for (const o of gone) {
    bookEdits++;
    touch(m, o.mat);
  }
  if (!ok) return;
  for (const o of gone)
    if (!unindex(b!, o)) {
      books.delete(m);
      return;
    }
  seal(b!);
}
function addOrder(m: MarketState, o: Order) {
  const b = books.get(m);
  const ok = fresh(m, b);
  m.orders.push(o);
  bookEdits++;
  touch(m, o.mat);
  if (!ok) return;
  if (b!.byId) {
    if (!(o.id > b!.topId)) {
      // (an id out of its turn: the index is built anew, by SEQ)
      books.delete(m);
      return;
    }
    b!.topId = o.id;
  } else SEQ.set(o, seqNext++);
  if (o.created < b!.oldest) b!.oldest = o.created;
  let e = b!.byMat.get(o.mat);
  if (!e) b!.byMat.set(o.mat, (e = newMatBook(b!.byId)));
  e.orders.push(o);
  sideAdd(e, o);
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
function freshIndex(m: MarketState): BookIndex {
  const b = books.get(m);
  return fresh(m, b) ? b : buildIndex(m);
}
export function bestBid(m: MarketState, mat: string, skipOwner?: string): Order | undefined {
  const e = freshIndex(m).byMat.get(mat);
  if (!e) return undefined;
  // (the scan's answer: the first best in book order, past a skipped owner; with odd prices the scan itself)
  if (e.oddB) return scanBid(e.orders, mat, skipOwner);
  for (const o of e.bs) if (o.owner !== skipOwner) return o;
  return undefined;
}
export function bestAsk(m: MarketState, mat: string, skipOwner?: string): Order | undefined {
  const e = freshIndex(m).byMat.get(mat);
  if (!e) return undefined;
  if (e.oddS) return scanAsk(e.orders, mat, skipOwner);
  for (const o of e.ss) if (o.owner !== skipOwner) return o;
  return undefined;
}

/** Total quantity resting on one side of the book for a material. */
export function bookDepth(m: MarketState, mat: string, side: 'buy' | 'sell'): number {
  let q = 0;
  for (const o of ordersOf(m, mat)) if (o.side === side && o.mat === mat) q += o.qty;
  return q;
}

/** Perf: what others than `owner` bid for a material (bookDepth of its bids less their own), in one look and nothing allocated. */
export function bidsBeside(m: MarketState, mat: string, owner: string): number {
  let q = 0;
  for (const o of ordersOf(m, mat)) if (o.side === 'buy' && o.owner !== owner && o.mat === mat) q += o.qty;
  return q;
}

/** Perf: has an owner an order of this side resting for a material? (ordersBy without its copy) */
export function hasOrder(m: MarketState, owner: string, mat: string, side: 'buy' | 'sell'): boolean {
  let b = books.get(m);
  if (!fresh(m, b)) b = buildIndex(m);
  const l = b.byOwner.get(owner);
  if (l) for (const o of l) if (o.side === side && o.mat === mat) return true;
  return false;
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
/**
 * A series' buckets as columns of plain numbers (`n` of them from place `o`): the averages read a hundred buckets at a time, and
 * the objects lie all over the memory. Only the last bucket ever changes, new ones follow it and old ones leave at the front
 * (`record`, `trimSeries`): so the start moves along, and what is missing is read from the last bucket known.
 */
interface Columns {
  o: number;
  n: number;
  last: Trade | undefined;
  t: Float64Array;
  p: Float64Array;
  q: Float64Array;
}
const columnsBy = new WeakMap<Trade[], Columns>();
function columnsOf(h: Trade[]): Columns {
  const n = h.length;
  let c = columnsBy.get(h);
  if (!c) columnsBy.set(h, (c = { o: 0, n: 0, last: undefined, t: new Float64Array(0), p: new Float64Array(0), q: new Float64Array(0) }));
  // how many left at the front since: the first bucket's own time tells, and the last one known must stand where that puts it
  const front = h[0].t;
  let gone = 0;
  while (gone < c.n && c.t[c.o + gone] !== front) gone++;
  let i = c.n - 1 - gone;
  if (i < 0 || c.last !== h[i]) (i = 0), (c.o = 0);
  else c.o += gone;
  if (c.o + n > c.t.length) {
    if (n * 2 > c.t.length) {
      const room = Math.max(64, n * 3);
      (c.t = new Float64Array(room)), (c.p = new Float64Array(room)), (c.q = new Float64Array(room));
    }
    (c.o = 0), (i = 0);
  }
  for (; i < n; i++) {
    const b = h[i];
    c.t[c.o + i] = b.t;
    c.p[c.o + i] = b.p;
    c.q[c.o + i] = b.q;
  }
  c.n = n;
  c.last = h[n - 1];
  return c;
}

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
  const start = now - window;
  // (nothing in the window: no columns for a good that seldom trades)
  if (h[i].t >= start) {
    const c = columnsOf(h);
    const { o, t, p, q: qs } = c;
    for (; i >= 0; i--) {
      const at = t[o + i];
      if (!(at >= start)) break;
      pq += p[o + i] * qs[o + i];
      q += qs[o + i];
      if (at < minT) minT = at;
    }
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
function touch(m: MarketState, mat: string) {
  const pv = views.get(m);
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
  let pv = views.get(m);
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

/** The book's price for one asked or offered: whole tenths, a bid's rounded down (its escrow covers it). */
const tick = (side: 'buy' | 'sell', price: number) => Math.max(0.1, (side === 'buy' ? Math.floor(price * 10 + 1e-9) : Math.round(price * 10)) / 10);

/** S3.6c: orders one player of a shared realm may have waiting on the book (solo: as many as they like). */
export const PLAYER_ORDERS = 40;
export const ORDERS_FULL = `You have ${PLAYER_ORDERS} orders waiting at the Trading Post. Take one down first.`;
/** Has the acting player no room on the book for this order? One that others' orders fill at once always goes through. */
export function orderBlocked(g: Game, side: 'buy' | 'sell', mat: string, price: number, qty: number): boolean {
  if (!g.keeper) return false;
  const m = g.s.market;
  const me = refOf(g);
  if (ordersBy(m, me).length < PLAYER_ORDERS) return false;
  const p = tick(side, price);
  let left = qty;
  for (const o of ordersOf(m, mat)) if (o.side !== side && o.owner !== me && (side === 'buy' ? o.price <= p : o.price >= p)) left -= o.qty;
  return left > 0;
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
  price = tick(side, price);
  // (a bid under the smallest coin buys nothing: lifted to it, the book would pay out gold nobody put in)
  if (side === 'buy' && price > limit + 1e-9) {
    s.credit(owner, limit * qty, 'refund');
    return 0;
  }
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
    if (opp.qty <= 0) takeOrder(m, opp);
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
  // (re-priced in place: it keeps its place in the book and moves on its sorted side)
  const e = b.byMat.get(mat)!;
  if (p !== o.price) {
    const sorted = sideCut(e, o);
    o.price = p;
    if (sorted) sideAdd(e, o);
    else books.delete(m);
  }
  o.qty = q;
  merged.set(o, (merged.get(o) ?? 1) + 1);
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
  const b = books.get(m);
  const keep = fresh(m, b) ? b : undefined;
  if (keep && now - keep.oldest <= AGENT_ORDER_TTL) return expired;
  // perf 3e: the book is replaced only when something expired. A new array makes the order index rebuild from scratch
  // (see fresh) and on most offline steps nothing is old enough yet
  let any = false;
  let oldest = Infinity;
  for (const o of m.orders) {
    // (whose it is comes last: a look at the owner's name costs more than the clock)
    if (now - o.created > AGENT_ORDER_TTL) any ||= !isPlayerRef(o.owner);
    else if (o.created < oldest && !isPlayerRef(o.owner)) oldest = o.created;
  }
  if (!any) {
    if (keep) keep.oldest = oldest;
    return expired;
  }
  const old = m.orders;
  const n0 = old.length;
  const edits = bookEdits;
  m.orders = m.orders.filter((o) => {
    if (now - o.created > AGENT_ORDER_TTL && !isPlayerRef(o.owner)) {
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
      keep.oldest = oldest;
      seal(keep);
    } else books.delete(m);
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
