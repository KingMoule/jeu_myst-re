import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { Sim, CRAFT_BATCH, batchRoom } from '../src/game/sim';
import { RECIPES } from '../src/data/recipes';
import { newMarket, placeOrder, placements, type Settlement } from '../src/game/market';

/** A settlement that only counts gold and goods handed back. */
function ledgerSettlement() {
  const gold: Record<string, number> = {};
  const mats: Record<string, number> = {};
  const s: Settlement = {
    credit: (o, g) => void (gold[o] = (gold[o] ?? 0) + g),
    giveMat: (o, _m, q) => void (mats[o] = (mats[o] ?? 0) + q),
    giveItem: () => {},
  };
  return { s, gold, mats };
}

describe('Perf 4c: offline catch-up volume', () => {
  it("an adventurer's repeated bid joins their resting one, escrow and placements kept", () => {
    const m = newMarket();
    const { s, gold } = ledgerSettlement();
    placeOrder(m, s, 0, 'a1', 'buy', 'log_oak', 3.3, 4, true, true);
    placeOrder(m, s, 10, 'a1', 'buy', 'log_oak', 2.0, 2, true, true);
    expect(m.orders.length).toBe(1);
    const o = m.orders[0];
    expect(o.qty).toBe(6);
    expect(o.created).toBe(0);
    expect(placements(o)).toBe(2);
    // the escrow taken (3.3*4 + 2*2) is what the book holds plus what came back
    expect(o.price * o.qty + (gold.a1 ?? 0)).toBeCloseTo(3.3 * 4 + 2 * 2, 9);
    // another owner, the other side, or a caller that does not ask: separate orders, as before
    placeOrder(m, s, 20, 'a2', 'buy', 'log_oak', 2.5, 1, true, true);
    placeOrder(m, s, 20, 'a1', 'sell', 'log_pine', 9, 1, true, true);
    placeOrder(m, s, 20, 'player', 'buy', 'log_oak', 1, 1);
    placeOrder(m, s, 20, 'player', 'buy', 'log_oak', 1, 1);
    expect(m.orders.length).toBe(5);
    // the merged bid still trades as one, at its price
    const filled = placeOrder(m, s, 30, 'a3', 'sell', 'log_oak', 0.5, 7, true, true);
    expect(filled).toBe(7);
    expect(m.orders.filter((x) => x.mat === 'log_oak' && x.side === 'buy').map((x) => x.owner).sort()).toEqual(['player', 'player']);
  });

  it('material crafts are batched (fewer picks than crafts) and no adventurer stacks orders', () => {
    const g = new Game(newGame('Perf4c'));
    const P = Sim.prototype as any;
    const pick = P.pickRecipe;
    const many = P.craftMany;
    let picks = 0;
    let batched = 0;
    P.pickRecipe = function (this: unknown, ...a: unknown[]) {
      picks++;
      return pick.apply(this, a);
    };
    P.craftMany = function (this: unknown, ...a: any[]) {
      batched += a[2];
      return many.apply(this, a);
    };
    try {
      g.sim.catchUp(6 * 3600);
    } finally {
      P.pickRecipe = pick;
      P.craftMany = many;
    }
    expect(batched).toBeGreaterThan(picks * 0.5);
    const seen = new Set<string>();
    for (const o of g.s.market.orders) {
      if (o.owner === 'player') continue;
      const k = `${o.owner}|${o.side}|${o.mat}`;
      expect(seen.has(k)).toBe(false);
      seen.add(k);
    }
  });

  it('a batch never takes more than the bag holds', () => {
    const r = RECIPES.find((x) => x.outMat && x.inputs.length >= 1 && x.inputs[0].qty >= 1)!;
    const bag: Record<string, number> = {};
    for (const i of r.inputs) bag[i.id] = i.qty * 3;
    expect(batchRoom(bag, r)).toBe(3);
    bag[r.inputs[0].id] -= 1;
    expect(batchRoom(bag, r)).toBe(2);
    expect(CRAFT_BATCH).toBeGreaterThan(1);
  });
});
