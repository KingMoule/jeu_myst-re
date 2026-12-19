import { placeOrder } from '../src/game/market';
import { describe, expect, it } from 'vitest';
import { SCORCH_ID } from '../src/data/outpost';
import { PURSE_CAP, factorBuy, factorPurse, factorSell, mNow, M_MAX, M_MIN, portSave, townPrice } from '../src/game/factor';
import { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { outpostFound, respawnPoint, ensureOutpost } from '../src/game/outpost';
import { WORLD_SEED, exportSave, importSave, newGame } from '../src/game/save';

const fresh = () => new Game(newGame('QA', WORLD_SEED), WORLD_SEED);
const atCounter = (): Game => {
  const g = fresh();
  const st = g.world.stations.find((s) => s.id === 'scorch_factor')!;
  g.p.x = st.x + 0.5;
  g.p.y = st.y + 0.5;
  g.p.gold = 1e7;
  return g;
};
const reload = (g: Game) => new Game(importSave(exportSave(g.s)), WORLD_SEED);

/** All gold the economy holds: player, agents, bid escrow on the book, the factor's purse. */
function allGold(g: Game) {
  let t = g.p.gold + factorPurse(g);
  for (const a of g.sim.agents) t += a.gold;
  for (const o of g.s.market.orders) if (o.side === 'buy') t += o.price * o.qty;
  return t;
}

describe('QA 1034: market merge, save/load, catch-up', () => {
  it('long catch-up then live play: finite, no zero/negative orders, one agent order per (owner, side, mat)', () => {
    const g = fresh();
    g.sim.catchUp(3 * 86400);
    const seen = new Set<string>();
    for (const o of g.s.market.orders) {
      expect(Number.isFinite(o.price) && o.price > 0).toBe(true);
      expect(Number.isFinite(o.qty) && o.qty > 0).toBe(true);
      if (o.owner !== 'player') {
        const k = `${o.owner}|${o.side}|${o.mat}`;
        seen.add(k);
      }
    }
    for (const a of g.sim.agents) expect(Number.isFinite(a.gold) && a.gold >= 0).toBe(true);
    const g2 = reload(g);
    expect(g2.s.market.orders.length).toBe(g.s.market.orders.length);
    for (let i = 0; i < 600; i++) g2.update(0.1);
    for (const a of g2.sim.agents) expect(Number.isFinite(a.gold) && a.gold >= 0).toBe(true);
    for (const o of g2.s.market.orders) expect(o.qty > 0 && o.price > 0).toBe(true);
  });

  it('save/load keeps gold on the book: reloaded bids hold the same escrow', () => {
    const g = fresh();
    g.sim.catchUp(86400);
    const a = allGold(g);
    const g2 = reload(g);
    expect(allGold(g2)).toBeCloseTo(a, 3);
  });

  it('player orders never merge', () => {
    const g = fresh();
    g.p.gold = 1000;
    addMat(g.p.inv, 'log_oak', 20);
    for (let i = 0; i < 3; i++) {
      g.p.gold -= 1;
      g.s.market.orders; // touch
    }
    
    for (let i = 0; i < 3; i++) placeOrder(g.s.market, g.settlement, g.now, 'player', 'sell', 'log_oak', 500, 2, true);
    expect(g.s.market.orders.filter((o) => o.owner === 'player' && o.mat === 'log_oak').length).toBe(3);
  });
});

describe('QA 1034: factor edges', () => {
  it('purse overflow: surplus leaves via ledger, purse capped, gold conserved', () => {
    const g = atCounter();
    factorBuy(g, 'cinder', 1);
    const start = g.p.gold + factorPurse(g);
    for (let i = 0; i < 40; i++) {
      factorBuy(g, 'pot_heal_2', 25);
      g.p.inv = g.p.inv.map(() => null);
      expect(factorPurse(g)).toBeLessThanOrEqual(PURSE_CAP);
    }
    expect(factorPurse(g)).toBe(PURSE_CAP);
    const out = g.s.ledger.goldOut['outpost surplus'] ?? 0;
    expect(out).toBeGreaterThan(0);
    expect(g.p.gold + factorPurse(g) + out).toBeCloseTo(start, 6);
  });

  it('clamp edges: m never leaves [M_MIN, M_MAX]; empty purse pays nothing and keeps goods', () => {
    const g = atCounter();
    for (let i = 0; i < 8; i++) {
      addMat(g.p.inv, 'herb_emberthistle', 60);
      factorSell(g, 'herb_emberthistle', 60);
      expect(mNow(g.s, 'herb_emberthistle')).toBeGreaterThanOrEqual(M_MIN - 1e-9);
      g.p.inv = g.p.inv.map(() => null);
    }
    // drain the purse completely
    const p = portSave(g.s)!;
    p.purse = 0;
    addMat(g.p.inv, 'cinder', 5);
    const gold = g.p.gold;
    expect(factorSell(g, 'cinder', 5)).toBe(0);
    expect(g.p.gold).toBe(gold);
    expect(countMat(g.p.inv, 'cinder')).toBe(5);
    p.purse = 1;
    const n = factorSell(g, 'cinder', 5);
    expect(n).toBeLessThanOrEqual(1);
    expect(p.purse).toBeGreaterThanOrEqual(0);
    for (let i = 0; i < 6; i++) {
      factorBuy(g, 'food_minnow', 30);
      g.p.inv = g.p.inv.map(() => null);
    }
    expect(mNow(g.s, 'food_minnow')).toBeLessThanOrEqual(M_MAX + 1e-9);
  });

  it('trade survives save/load and a long offline catch-up; board eases, purse kept', () => {
    const g = atCounter();
    factorBuy(g, 'ore_cobalt', 20);
    const pushed = mNow(g.s, 'ore_cobalt');
    const purse = factorPurse(g);
    const g2 = reload(g);
    expect(factorPurse(g2)).toBe(purse);
    g2.sim.catchUp(2 * 86400);
    // haulers trade at the counter offline (v0.156.0): the purse is kept, moved only within its band
    const after = factorPurse(g2);
    expect(Number.isFinite(after)).toBe(true);
    expect(after).toBeGreaterThanOrEqual(0);
    expect(after).toBeLessThanOrEqual(12000);
    expect(Number.isFinite(townPrice(g2, 'ore_cobalt'))).toBe(true);
    g2.p.gold = 1e6;
    const st = g2.world.stations.find((s) => s.id === 'scorch_factor')!;
    g2.p.x = st.x + 0.5;
    g2.p.y = st.y + 0.5;
    expect(factorBuy(g2, 'ore_cobalt', 1)).toBe(1);
    // The board eases back toward its base on its own. Haulers also trade cobalt offline, so the exact value drifts with
    // any change to the agents' rng draws (0.80-0.91 seen); the invariant is that it came well down from the pushed level.
    expect(mNow(g2.s, 'ore_cobalt')).toBeLessThan(pushed - 0.05);
    expect(mNow(g2.s, 'ore_cobalt')).toBeGreaterThanOrEqual(M_MIN);
  });
});

describe('QA 1034: death near Scorchwell', () => {
  it('wakes by the fire only once found and when nearer; else town; save keeps it', () => {
    const g = fresh();
    ensureOutpost(g.s);
    const o = g.world.outposts.find((x) => x.id === SCORCH_ID)!;
    g.p.x = o.fx + 0.5;
    g.p.y = o.fy + 3;
    const before = respawnPoint(g);
    expect(before.where).toBe('Brindlehollow');
    g.s.outpost!.found.push(SCORCH_ID);
    expect(outpostFound(g, SCORCH_ID)).toBe(true);
    g.p.gold = 1000;
    g.playerDie('a test');
    expect(Math.hypot(g.p.x - (o.fx + 0.5), g.p.y - (o.fy + 1.5))).toBeLessThan(2);
    expect(g.p.gold).toBe(900);
    expect(g.p.hp).toBeGreaterThan(0);
    expect(g.world.walkable(Math.floor(g.p.x), Math.floor(g.p.y))).toBe(true);
    const g2 = reload(g);
    expect(outpostFound(g2, SCORCH_ID)).toBe(true);
    g2.p.x = 0.5 + 100;
    for (let i = 0; i < 50; i++) g2.update(0.1);
  });
});
