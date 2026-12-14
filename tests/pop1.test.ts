import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { Game } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import { REALM_CAP, SEED_POPULATION } from '../src/game/sim';
import { ledgerTotals, moneySupply } from '../src/game/history';

// Population 1: a bigger realm that old saves grow into over time, with arrivals spread over the wild zones.
const SEED = 3131;

beforeEach(() => {
  const rr = new RNG(31);
  vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
  vi.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
});
afterEach(() => vi.restoreAllMocks());

const fresh = () => new Game(newGame('Pop', SEED), SEED);
const drift = (g: Game) => {
  const L = ledgerTotals(g.s);
  return moneySupply(g.s) - (L.gin - L.gout);
};

describe('population 1', () => {
  it('a brand new realm starts larger than before and grows to the new cap, never past it', () => {
    const g = fresh();
    expect(g.s.agents.length).toBe(SEED_POPULATION);
    expect(SEED_POPULATION).toBeGreaterThan(64);
    expect(REALM_CAP).toBeGreaterThan(90);
    g.sim.catchUp(2 * 86400);
    expect(g.s.agents.length).toBeGreaterThan(105);
    expect(g.s.agents.length).toBeLessThanOrEqual(REALM_CAP);
    expect(new Set(g.s.agents.map((a) => a.id)).size).toBe(g.s.agents.length);
    expect(new Set(g.s.agents.map((a) => a.name)).size).toBe(g.s.agents.length);
  }, 60000);

  it('an old-size realm loads untouched, then fills up one arrival at a time', () => {
    const g = fresh();
    // an old save: a realm at the previous cap
    while (g.s.agents.length < 90) g.sim.addAgent(20, true);
    const old = JSON.parse(JSON.stringify(g.s));
    const ids = old.agents.map((a: { id: string }) => a.id);
    const h = new Game(migrate(old), SEED);
    // nobody appears at once, nobody is deleted
    expect(h.s.agents.map((a) => a.id)).toEqual(ids);
    // an hour of live play adds at most a few arrivals
    const d0 = drift(h);
    for (let i = 0; i < 3600 * 4; i++) h.update(0.25);
    expect(h.s.agents.length).toBeLessThanOrEqual(90 + 7);
    expect(Math.abs(drift(h) - d0)).toBeLessThan(1);
    // a long absence lets the realm grow toward its new size
    h.sim.catchUp(2 * 86400);
    expect(h.s.agents.length).toBeGreaterThan(100);
    expect(h.s.agents.length).toBeLessThanOrEqual(REALM_CAP);
  }, 90000);

  it('live arrivals turn up across the wild zones suited to their level, on walkable ground', () => {
    const g = fresh();
    const zones = new Map<number, number>();
    let arrivals = 0;
    for (let i = 0; i < 400 && arrivals < 60; i++) {
      // keep room for arrivals
      while (g.s.agents.length >= REALM_CAP - 1) (g.sim as any).removeAgent(g.s.agents[0]);
      g.s.nextAgentAt = g.now - 1;
      const n = g.s.agents.length;
      g.sim.update(0.25);
      g.s.time += 0.25;
      if (g.s.agents.length <= n) continue;
      arrivals++;
      const a = g.s.agents[g.s.agents.length - 1];
      const tx = Math.floor(a.x);
      const ty = Math.floor(a.y);
      expect(g.world.walkable(tx, ty), a.name).toBe(true);
      const z = g.world.zoneAt(tx, ty);
      const cl = g.sim.combatLevel(a);
      expect(g.sim.zonesFor(cl), `${a.name} lvl ${cl} in zone ${z}`).toContain(z);
      zones.set(z, (zones.get(z) ?? 0) + 1);
    }
    expect(arrivals).toBeGreaterThan(30);
    expect(zones.has(0)).toBe(false);
    expect(zones.size).toBeGreaterThanOrEqual(3);
  }, 60000);

  it('seasoned wanderers bring their skills but only a light purse', () => {
    const g = fresh();
    const lvls: number[] = [];
    for (let i = 0; i < 60; i++) {
      const before = g.s.ledger.goldIn['new players'] ?? 0;
      const a = g.sim.newcomer();
      expect((g.s.ledger.goldIn['new players'] ?? 0) - before).toBe(a.gold);
      const wanderer = !!a.deeds?.some((d) => d.text.includes('distant lands'));
      if (!wanderer) continue;
      lvls.push(g.sim.combatLevel(a));
      // at most a third of what a native of their level would carry
      expect(a.gold).toBeLessThan(20 + Math.pow(62, 1.8) * 8 * 0.3 + 1);
    }
    // a share of arrivals, not most of them
    expect(lvls.length).toBeGreaterThan(5);
    expect(lvls.length).toBeLessThan(35);
    expect(Math.max(...lvls)).toBeGreaterThanOrEqual(9);
  });
});
