import { describe, expect, it } from 'vitest';
import { newMarket, ordersBy, placeOrder, takeOrder, type Settlement } from '../src/game/market';

const S: Settlement = { credit: () => {}, giveMat: () => {}, giveItem: () => {} };

describe('order book owner index', () => {
  it('matches a full scan of the book through places, fills and takes', () => {
    const m = newMarket();
    const owners = ['a', 'b', 'c', 'player'];
    const mats = ['ore_copper', 'log_pine', 'herb_dawnpetal'];
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 400; i++) {
      const owner = owners[Math.floor(rnd() * owners.length)];
      const mat = mats[Math.floor(rnd() * mats.length)];
      if (rnd() < 0.2 && m.orders.length) takeOrder(m, m.orders[Math.floor(rnd() * m.orders.length)]);
      else placeOrder(m, S, i, owner, rnd() < 0.5 ? 'buy' : 'sell', mat, 1 + Math.floor(rnd() * 20), 1 + Math.floor(rnd() * 5));
      for (const o of owners) expect(ordersBy(m, o)).toEqual(m.orders.filter((x) => x.owner === o));
    }
    // the copy is safe to take from while iterating
    for (const o of ordersBy(m, 'a')) takeOrder(m, o);
    expect(m.orders.some((o) => o.owner === 'a')).toBe(false);
    expect(ordersBy(m, 'a')).toEqual([]);
  });

  it('rebuilds when the book is replaced from outside', () => {
    const m = newMarket();
    placeOrder(m, S, 0, 'a', 'sell', 'ore_copper', 9, 2);
    expect(ordersBy(m, 'a').length).toBe(1);
    m.orders = [];
    expect(ordersBy(m, 'a')).toEqual([]);
  });
});
