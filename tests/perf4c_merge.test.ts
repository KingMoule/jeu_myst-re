import { describe, expect, it } from 'vitest';
import { expireOrders, newMarket, placeOrder, takeOrder, type Settlement } from '../src/game/market';

function led() {
  const gold: Record<string, number> = {};
  const mats: Record<string, number> = {};
  const s: Settlement = {
    credit: (o, g) => void (gold[o] = (gold[o] ?? 0) + g),
    giveMat: (o, _m, q) => void (mats[o] = (mats[o] ?? 0) + q),
    giveItem: () => {},
  };
  return { s, gold, mats };
}
const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);

describe('Perf 4c: merged orders conserve gold and goods', () => {
  it('bids: partial fill then expiry returns exactly the escrow', () => {
    const m = newMarket();
    const { s, gold } = led();
    let escrow = 0;
    for (const [p, q] of [[3.3, 7], [2.7, 3], [1.9, 5], [3.1, 2]] as const) {
      escrow += p * q;
      placeOrder(m, s, 0, 'a1', 'buy', 'log_oak', p, q, true, true);
    }
    expect(m.orders.length).toBe(1);
    const o = m.orders[0];
    const filled = placeOrder(m, s, 5, 'a2', 'sell', 'log_oak', 0.1, 4, true, true);
    expect(filled).toBe(4);
    // seller got paid o.price per unit through the ledger (credit to a2)
    expect(sum(gold) + m.taxCollected + o.price * o.qty).toBeCloseTo(escrow, 6);
    expireOrders(m, s, 1e9);
    expect(m.orders.length).toBe(0);
    expect(sum(gold) + m.taxCollected).toBeCloseTo(escrow, 6);
  });
  it('asks: goods conserved through fill, cancel', () => {
    const m = newMarket();
    const { s, mats } = led();
    placeOrder(m, s, 0, 'a1', 'sell', 'ore_iron', 9, 3, true, true);
    placeOrder(m, s, 1, 'a1', 'sell', 'ore_iron', 7, 5, true, true);
    expect(m.orders.length).toBe(1);
    placeOrder(m, s, 2, 'a2', 'buy', 'ore_iron', 100, 2, true, true);
    expect(mats.a2).toBe(2);
    takeOrder(m, m.orders[0]);
    expect(m.orders.length).toBe(0);
  });
});
