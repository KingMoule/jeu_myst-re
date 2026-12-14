import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame, migrate } from '../src/game/save';
import { makeItem } from '../src/game/loot';
import { addItem } from '../src/game/inventory';
import { computeStats } from '../src/game/state';
import { DEATH_WEAR, agentRepair, durability, isBroken, maxDurability, playerRepairAll, repairCost } from '../src/game/repair';

function atVendor(g: Game) {
  const st = g.world.station('vendor');
  g.p.x = st.x + 0.5;
  g.p.y = st.y + 0.5;
  g.path = [];
}

describe('gear durability & repairs', () => {
  it('an item without a durability field is at full durability (old saves)', () => {
    const g = new Game(newGame('T'));
    const it = makeItem(g.r, 'ring', 0, 20, 2);
    expect(it.dur).toBeUndefined();
    expect(durability(it)).toBe(maxDurability(it));
    expect(isBroken(it)).toBe(false);
    expect(repairCost(it)).toBe(0);
    // a save made before durability existed loads and keeps items whole
    const raw = JSON.parse(JSON.stringify(g.s));
    raw.player.equip.ring = JSON.parse(JSON.stringify(it));
    const s = migrate(raw);
    expect(durability(s.player.equip.ring!)).toBe(maxDurability(it));
  });

  it('dying wears every equipped item by 10% of its max', () => {
    const g = new Game(newGame('T'));
    const ring = makeItem(g.r, 'ring', 0, 20, 1);
    g.p.equip.ring = ring;
    g.recalc();
    g.playerDie('a test');
    expect(durability(ring)).toBeCloseTo(maxDurability(ring) * (1 - DEATH_WEAR), 5);
    expect(g.p.stats.deaths).toBe(1);
  });

  it('a broken item gives no stats but stays equipped', () => {
    const g = new Game(newGame('T'));
    const ring = makeItem(g.r, 'ring', 0, 30, 3);
    const withRing = computeStats(g.p.xp, { ring });
    const bare = computeStats(g.p.xp, {});
    ring.dur = 0;
    expect(isBroken(ring)).toBe(true);
    expect(computeStats(g.p.xp, { ring })).toEqual(bare);
    expect(withRing).not.toEqual(bare);
  });

  it('repair cost scales with ilvl, rarity and missing durability', () => {
    const g = new Game(newGame('T'));
    const lo = makeItem(g.r, 'ring', 0, 10, 0);
    const hi = makeItem(g.r, 'ring', 0, 60, 4);
    lo.dur = maxDurability(lo) / 2;
    hi.dur = maxDurability(hi) / 2;
    expect(repairCost(hi)).toBeGreaterThan(repairCost(lo));
    const half = repairCost(hi);
    hi.dur = 0;
    expect(repairCost(hi)).toBeGreaterThan(half);
  });

  it('Repair all at General Goods destroys gold into the repair ledger', () => {
    const g = new Game(newGame('T'));
    const ring = makeItem(g.r, 'ring', 0, 30, 2);
    const spare = makeItem(g.r, 'ring', 0, 30, 1);
    ring.dur = 0;
    spare.dur = 5;
    g.p.equip.ring = ring;
    addItem(g.p.inv, spare);
    g.recalc();
    g.p.gold = 10000;
    // away from town: refused
    g.p.x += 40;
    expect(playerRepairAll(g)).toBe(0);
    atVendor(g);
    const expected = repairCost(ring) + repairCost(spare);
    const paid = playerRepairAll(g);
    expect(paid).toBe(expected);
    expect(g.p.gold).toBe(10000 - expected);
    expect(g.s.ledger.goldOut.repair).toBe(expected);
    expect(ring.dur).toBeUndefined();
    expect(spare.dur).toBeUndefined();
    expect(g.stats.maxHp).toBe(computeStats(g.p.xp, g.p.equip).maxHp);
  });

  it('agents never spend more than a third of their purse on repairs', () => {
    const g = new Game(newGame('T'));
    const gear = { ring: makeItem(g.r, 'ring', 0, 80, 5), amulet: makeItem(g.r, 'amulet', 0, 80, 5) };
    gear.ring.dur = 0;
    gear.amulet.dur = 0;
    const spent = agentRepair(gear, 20);
    expect(spent).toBeLessThanOrEqual(6 + 1e-9);
    expect(spent).toBeGreaterThan(0);
  });

  it('simulated adventurers wear gear and pay repairs during catch-up', () => {
    const g = new Game(newGame('T'));
    g.sim.catchUp(12 * 3600);
    expect(g.s.ledger.goldOut.repair ?? 0).toBeGreaterThan(0);
    for (const a of g.s.agents) expect(a.gold).toBeGreaterThanOrEqual(0);
  });
});
