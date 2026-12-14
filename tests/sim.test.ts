import { guildBankTotal } from '../src/game/guilds';
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame, migrate } from '../src/game/save';
import { placeOrder, newMarket, cancelOrder, type Settlement } from '../src/game/market';
import { levelForXp, xpForLevel, xpToNext } from '../src/data/skills';
import { RNG } from '../src/core/rng';
import { randomDrop, makeItem } from '../src/game/loot';
import { TOWN_X, TOWN_Y } from '../src/game/world';

/** Seed for the game + sim RNGs so these long runs are reproducible. */
const SEED = 1102;

function totalGold(g: Game) {
  const m = g.s.market;
  const escrow = m.orders.filter((o) => o.side === 'buy').reduce((s, o) => s + o.price * o.qty, 0);
  return g.s.agents.reduce((s, a) => s + a.gold, 0) + g.p.gold + escrow + guildBankTotal(g.s);
}

describe('xp curve', () => {
  it('is monotonic and invertible', () => {
    for (let l = 1; l < 120; l++) {
      expect(xpToNext(l)).toBeGreaterThan(0);
      expect(xpForLevel(l + 1)).toBeGreaterThan(xpForLevel(l));
      expect(levelForXp(xpForLevel(l))).toBe(l);
      expect(levelForXp(xpForLevel(l + 1) - 1)).toBe(l);
    }
  });
});

describe('market', () => {
  it('matches orders at the resting price, conserves goods and taxes the seller', () => {
    const m = newMarket();
    const wallet: Record<string, number> = { a: 0, b: 0 };
    const goods: Record<string, number> = { a: 0, b: 0 };
    const s: Settlement = {
      credit: (o, g) => (wallet[o] += g),
      giveMat: (o, _m, q) => (goods[o] += q),
      giveItem: () => {},
    };
    // a sells 10 @ 5 (escrowed goods)
    placeOrder(m, s, 0, 'a', 'sell', 'log_pine', 5, 10);
    // b buys 4 @ 7 (escrowed 28 gold)
    const filled = placeOrder(m, s, 1, 'b', 'buy', 'log_pine', 7, 4);
    expect(filled).toBe(4);
    expect(goods.b).toBe(4);
    expect(wallet.b).toBeCloseTo(8); // refund of (7-5)*4
    expect(wallet.a).toBeCloseTo(20 * 0.96);
    expect(m.orders[0].qty).toBe(6);
    cancelOrder(m, s, m.orders[0].id);
    expect(goods.a).toBe(6);
    expect(m.orders.length).toBe(0);
  });
});

describe('loot', () => {
  it('produces sane items', () => {
    const r = new RNG(42);
    const counts = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 20000; i++) {
      const it = randomDrop(r, r.int(1, 60), 0);
      counts[it.rarity]++;
      expect(it.name.length).toBeGreaterThan(2);
      for (const a of it.affixes) expect(Number.isFinite(a.value)).toBe(true);
    }
    expect(counts[0]).toBeGreaterThan(counts[1]);
    expect(counts[1]).toBeGreaterThan(counts[2]);
    expect(counts[2]).toBeGreaterThan(counts[3]);
    const s = makeItem(r, 'sword', 1, 1, 0);
    expect(s.dmg).toBeGreaterThan(0);
  });
});

describe('world + simulation', () => {
  const g = new Game(newGame('Tester', SEED), SEED);

  it('generates a reachable town with nodes and spawners', () => {
    expect(g.world.walkable(TOWN_X, TOWN_Y)).toBe(true);
    expect(g.world.nodes.length).toBeGreaterThan(200);
    expect(g.world.spawners.length).toBeGreaterThan(150);
    for (const id of ['market', 'forge', 'hearth', 'workbench', 'vendor'] as const) {
      const st = g.world.station(id);
      expect(g.world.walkable(st.x, st.y)).toBe(true);
      expect(g.world.findPath(TOWN_X, TOWN_Y, st.x, st.y)).not.toBeNull();
    }
    // every starter tree/rock reachable
    for (const n of g.world.nodes.slice(-8)) expect(g.world.approachTile(n.x, n.y, TOWN_X, TOWN_Y)).not.toBeNull();
  });

  it('runs offline catch-up without breaking invariants', () => {
    const t0 = performance.now();
    g.sim.catchUp(6 * 3600);
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(15000);
    for (const a of g.s.agents) {
      expect(Number.isFinite(a.gold)).toBe(true);
      expect(a.gold).toBeGreaterThanOrEqual(-0.01);
      for (const v of Object.values(a.bag)) expect(v).toBeGreaterThanOrEqual(0);
    }
    const traded = Object.values(g.s.market.history).reduce((s, h) => s + h.length, 0);
    expect(traded).toBeGreaterThan(20);
  });

  it('runs real-time simulation for 10 minutes of world time', () => {
    const before = totalGold(g);
    for (let i = 0; i < 600 * 20; i++) g.update(0.05);
    const after = totalGold(g);
    expect(Number.isFinite(after)).toBe(true);
    expect(g.s.agents.some((a) => a.online)).toBe(true);
    // gold supply shouldn't explode in 10 minutes
    expect(after).toBeLessThan(before * 1.5 + 50000);
    for (const m of g.monsters) expect(Number.isFinite(m.x) && Number.isFinite(m.hp)).toBe(true);
  });

  it('round-trips through save/migrate', () => {
    const json = JSON.parse(JSON.stringify(g.s));
    const s2 = migrate(json);
    const g2 = new Game(s2);
    expect(g2.s.agents.length).toBe(g.s.agents.length);
    expect(g2.p.name).toBe('Tester');
  });
});
