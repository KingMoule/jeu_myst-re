import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { newMarket, placeOrder, type Settlement } from '../src/game/market';

/** Seed for the game + sim RNGs so these long runs are reproducible. */
const SEED = 1103;

describe('new-player safety', () => {
  it('a level-1 player gathering at every T1 copper vein survives 30s', () => {
    const g0 = new Game(newGame('Probe', SEED), SEED);
    const veins = g0.world.nodes.filter((n) => n.def.id === 'rock_copper' && g0.world.approachTile(n.x, n.y, n.x, n.y + 1));
    expect(veins.length).toBeGreaterThan(0);
    const deaths: string[] = [];
    for (const v of veins) {
      const g = new Game(newGame('Newbie', SEED), SEED);
      const node = g.world.nodes[v.idx];
      const a = g.world.approachTile(node.x, node.y, node.x, node.y + 1)!;
      g.p.x = a[0] + 0.5;
      g.p.y = a[1] + 0.5;
      g.path = [];
      for (let t = 0; t < 30; t += 0.1) {
        if (node.charges <= 0) node.charges = 5;
        if (g.action?.type !== 'gather') g.startGather(node);
        g.update(0.1);
      }
      if (g.p.stats.deaths > 0) deaths.push(`${node.x},${node.y}`);
    }
    expect(deaths).toEqual([]);
  }, 30_000);
});

describe('market input guards', () => {
  it('placeOrder rejects non-finite or non-positive price/qty without touching the book', () => {
    const m = newMarket();
    const calls: string[] = [];
    const S: Settlement = { credit: () => calls.push('credit'), giveMat: () => calls.push('mat'), giveItem: () => calls.push('item') };
    placeOrder(m, S, 0, 'a', 'sell', 'ore_copper', 5, 3);
    const n0 = m.orders.length;
    for (const [p, q] of [[NaN, 1], [5, NaN], [Infinity, 1], [5, Infinity], [0, 1], [-3, 1], [5, 0], [5, -2]] as const) {
      expect(placeOrder(m, S, 0, 'b', 'buy', 'ore_copper', p, q)).toBe(0);
      expect(placeOrder(m, S, 0, 'b', 'sell', 'ore_copper', p, q)).toBe(0);
    }
    expect(m.orders.length).toBe(n0);
    expect(calls).toEqual([]);
    for (const o of m.orders) expect(Number.isFinite(o.price) && Number.isFinite(o.qty)).toBe(true);
  });
});

describe('offline rifts', () => {
  it('catch-up runs coarse rifts that hand out embers', () => {
    const g = new Game(newGame('Away', SEED), SEED);
    g.sim.catchUp(4 * 86400, { maxSeconds: 4 * 86400, step: 600 });
    const held = g.s.agents.reduce((s, a) => s + (a.bag['rift_ember'] ?? 0), 0);
    const listed = g.s.market.orders.filter((o) => o.mat === 'rift_ember').reduce((s, o) => s + o.qty, 0);
    const traded = (g.s.market.history['rift_ember'] ?? []).length;
    expect(held + listed + traded).toBeGreaterThan(0);
  }, 30000);
});
