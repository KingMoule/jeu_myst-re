// R2-live (docs/design/r2-live.md §6): the market as it comes to a page once adventurers trade: by parts (server/marketwire.ts),
// each whole at first and then by the rows that changed (wire.ts `takeGs`), put back together here.
import type { GameState, Listing, Order, Trade } from '../game/state';

/** `gs` keys that are parts of the market: `mo.<material>`, `mh.<material>`, `ml.<0-15>`. */
export const isMarketPart = (k: string) => k.startsWith('mo.') || k.startsWith('mh.') || k.startsWith('ml.');

/** `mo.<material>`: [id, owner, 0 buy | 1 sell, price, qty, created], in book order. */
type OrderRow = [number, string, 0 | 1, number, number, number];
/** `mh.<material>`: [t, p, q], the newest trades. */
type TradeRow = [number, number, number];

/** What a state's market was last built from, and the book built. */
const built = new WeakMap<GameState, { parts: Map<string, unknown>; orders: Order[] }>();

/** Puts the parts in `gs` into `s.market` (the small rest came as `gs.market`). No parts: the market as it is. */
export function joinMarket(s: GameState, gs: Record<string, unknown>): void {
  const keys = Object.keys(gs).filter(isMarketPart);
  if (!keys.length) return;
  const was = built.get(s);
  if (was && s.market.orders === was.orders && keys.length === was.parts.size && keys.every((k) => was.parts.get(k) === gs[k])) return;
  const orders: Order[] = [];
  const listings: Listing[] = [];
  const history: Record<string, Trade[]> = {};
  for (const k of keys) {
    const mat = k.slice(3);
    if (k.startsWith('mo.')) for (const [id, owner, side, price, qty, created] of gs[k] as OrderRow[]) orders.push({ id, owner, side: side ? 'sell' : 'buy', mat, price, qty, created });
    else if (k.startsWith('mh.')) history[mat] = (gs[k] as TradeRow[]).map(([t, p, q]) => ({ t, p, q }));
    else for (const l of gs[k] as Listing[]) listings.push(l);
  }
  orders.sort((a, b) => a.id - b.id);
  listings.sort((a, b) => a.id - b.id);
  s.market.orders = orders;
  s.market.listings = listings;
  s.market.history = history;
  built.set(s, { parts: new Map(keys.map((k) => [k, gs[k]])), orders });
}
