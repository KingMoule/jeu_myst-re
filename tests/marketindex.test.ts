import { describe, expect, it } from 'vitest';
import { AGENT_ORDER_TTL, bestBid, expireOrders, newMarket, ordersBy, ordersFor, placeOrder, takeOrder, takeOrders, type Settlement } from '../src/game/market';
import type { Order } from '../src/game/state';

const mat = 'ore_copper';
const sink: Settlement = { credit() {}, giveMat() {}, giveItem() {} };

describe('large market edits', () => {
  it('compacts sparse and adjacent removals once with stable ties and no reliance on IDs', () => {
    const m = newMarket();
    const original: Order[] = Array.from({ length: 3000 }, (_, i) => ({
      id: (i * 73) % 101, owner: 'a' + (i % 9), side: 'buy', mat, price: 4, qty: 1, created: i,
    }));
    m.orders = original.slice();
    expect(bestBid(m, mat)).toBe(original[0]);
    const indexes = [2999, 21, 0, 1, 1, 2, 1290, 1098, 2998, 2000];
    const removed = indexes.map(i => original[i]);
    takeOrders(m, [...removed, { ...original[4] }]);
    takeOrder(m, original[1]);
    takeOrder(m, original[3]);
    const expected = original.filter((o, i) => i !== 3 && !removed.includes(o));
    expect(m.orders).toEqual(expected);
    expect(ordersFor(m, mat)).toEqual(expected);
    expect(ordersBy(m, 'a4')).toEqual(expected.filter(o => o.owner === 'a4'));
    expect(bestBid(m, mat)).toBe(original[4]);
    expect(bestBid(m, mat, 'a4')).toBe(original[5]);
    placeOrder(m, sink, 5000, 'a4', 'buy', mat, 4, 2, true, true);
    expect(bestBid(m, mat)).toBe(original[4]);
    expect(original[4].qty).toBe(3);
    expect(placeOrder(m, sink, 5001, 'seller', 'sell', mat, 4, 3)).toBe(3);
    expect(bestBid(m, mat)).toBe(original[5]);
  });

  it('keeps expiry exact for out-of-order additions, replacements and player exemptions', () => {
    const m = newMarket();
    const credits: string[] = [];
    const s = { ...sink, credit: (owner: string) => { credits.push(owner); } };
    for (const [i, owner] of ['player', 'p:2', 'a1', 'a2'].entries()) {
      placeOrder(m, s, i, owner, 'buy', mat, 2, 1);
    }
    const t = AGENT_ORDER_TTL;
    expect(expireOrders(m, s, t + 2)).toEqual([]);
    expect(expireOrders(m, s, t + 3).map(o => o.owner)).toEqual(['a1']);
    expect(expireOrders(m, s, t + 3)).toEqual([]);
    placeOrder(m, s, -1, 'a3', 'buy', mat, 2, 1);
    expect(expireOrders(m, s, t + 3).map(o => o.owner)).toEqual(['a3']);
    m.orders = m.orders.map(o => ({ ...o, created: -2 }));
    expect(expireOrders(m, s, t + 3).map(o => o.owner)).toEqual(['a2']);
    expect(credits).toEqual(['a1', 'a3', 'a2']);
    expect(m.orders.map(o => o.owner)).toEqual(['player', 'p:2']);
  });

  it('can retry expiry when settlement throws before the replacement book is installed', () => {
    const m = newMarket();
    placeOrder(m, sink, 0, 'a1', 'buy', mat, 1, 2);
    const now = AGENT_ORDER_TTL + 1;
    expect(() => expireOrders(m, { ...sink, credit: () => { throw Error('stopped'); } }, now)).toThrow('stopped');
    expect(expireOrders(m, sink, now)).toHaveLength(1);
    expect(bestBid(m, mat)).toBeUndefined();
  });
});
