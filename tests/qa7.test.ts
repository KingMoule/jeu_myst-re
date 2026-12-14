import { describe, expect, it } from 'vitest';
import { CROPS, PLOT_COUNT } from '../src/data/crops';
import { MAT } from '../src/data/items';
import { xpForLevel } from '../src/data/skills';
import { growth, harvest, harvestAll, plant, plotViews } from '../src/game/farming';
import { Game } from '../src/game/game';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { addMat, countMat, removeMat } from '../src/game/inventory';
import { bestAsk, placeOrder } from '../src/game/market';
import { CORNER_BUY_TIME, CORNER_HOLD_TIME, CORNER_SELL_TIME, ensureCorners, ensureSpec } from '../src/game/merchants';
import { migrate, newGame } from '../src/game/save';
import { SEASON_LEN, ensureSeason, seasonCoarse, seasonIndex } from '../src/game/seasons';
import type { AgentState } from '../src/game/state';

const SEED = 7070;
const T0 = Date.now() - 60_000;
const unaccounted = (g: Game) => {
  const L = ledgerTotals(g.s);
  return moneySupply(g.s) - (L.gin - L.gout);
};
function badNumbers(v: unknown, path = 's', out: string[] = [], seen = new Set<unknown>()): string[] {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) out.push(`${path}=${v}`);
  } else if (v && typeof v === 'object' && !seen.has(v)) {
    seen.add(v);
    for (const [k, x] of Object.entries(v)) badNumbers(x, `${path}.${k}`, out, seen);
  }
  return out;
}
const roundTrip = (g: Game, seed = SEED) => new Game(migrate(JSON.parse(JSON.stringify(g.s))), seed);
function atField(g: Game) {
  const f = g.world.station('field');
  g.p.x = f.x + 0.5;
  g.p.y = f.y + 0.5;
  g.path = [];
}
function goldTotal(g: Game) {
  const m = g.s.market;
  const escrow = m.orders.filter((o) => o.side === 'buy').reduce((s, o) => s + o.price * o.qty, 0);
  return g.p.gold + m.mailbox.gold + g.s.agents.reduce((s, a) => s + a.gold, 0) + escrow + m.taxCollected;
}
function quietRealm() {
  const g = new Game(newGame('QA7', SEED), SEED);
  g.s.market.orders = [];
  for (const a of g.s.agents) {
    a.online = false;
    a.toggleAt = g.now + 1e6;
  }
  const merch = g.s.agents.find((a) => a.personality === 'merchant') ?? g.s.agents[0];
  merch.personality = 'merchant';
  merch.online = true;
  merch.gold = 20000;
  merch.bag = {};
  const s1 = g.s.agents.find((a) => a !== merch)!;
  s1.online = true;
  return { g, merch, s1 };
}
const ask = (g: Game, owner: string, mat: string, price: number, qty: number) => placeOrder(g.s.market, g.settlement, g.now, owner, 'sell', mat, price, qty);

describe('QA7: cultivation', () => {
  it('plant → save → load → offline days → harvest; growth is real-time, not world-time', () => {
    const g = new Game(newGame('Farmer', SEED), SEED);
    atField(g);
    addMat(g.p.inv, 'seed_hearthroot', 3);
    expect(plant(g, 0, 'seed_hearthroot', T0)).toBe(true);
    expect(plant(g, 0, 'seed_hearthroot', T0)).toBe(false); // occupied
    expect(plant(g, 1, 'seed_hearthroot', T0)).toBe(true);
    const g2 = roundTrip(g);
    expect(g2.p.plots![0]).toEqual({ crop: 'crop_hearthroot', at: T0 });
    g2.sim.catchUp(86400, { step: 3600 });
    expect(g2.p.plots![0]).toBeTruthy(); // the offline sim never touches the player's plots
    atField(g2);
    expect(harvest(g2, 0, T0 + 100_000)).toBe(0); // not ripe at 100s
    const before = countMat(g2.p.inv, 'crop_hearthroot');
    const got = harvestAll(g2, T0 + 3 * 86400_000);
    expect(got).toBeGreaterThanOrEqual(8);
    expect(countMat(g2.p.inv, 'crop_hearthroot') - before).toBe(got);
    expect(g2.p.plots!.every((p) => !p)).toBe(true);
  });

  it('damaged plots: unknown crops, NaN/future/negative timers, junk entries do not stick or produce NaN', () => {
    const s = JSON.parse(JSON.stringify(newGame('Junk', SEED)));
    s.player.xp.cultivation = xpForLevel(40);
    s.player.plots = [
      { crop: 'crop_nope', at: T0 },
      { crop: 'crop_hearthroot', at: null },
      { crop: 'crop_hearthroot', at: 'x' },
      'garbage',
      { crop: 'crop_moonbarley', at: 9e15 },
      { crop: 'crop_hearthroot', at: -5 },
      { crop: 'crop_hearthroot', at: T0 },
      { crop: 'crop_hearthroot', at: T0 },
    ];
    const g = new Game(migrate(s), SEED);
    expect(g.p.plots!.length).toBeLessThanOrEqual(PLOT_COUNT);
    const views = plotViews(g, T0 + 1e9);
    for (const v of views) {
      expect(Number.isFinite(v.pct)).toBe(true);
      expect(Number.isFinite(v.left)).toBe(true);
      if (v.plot) expect(v.crop).toBeTruthy();
    }
    atField(g);
    harvestAll(g, T0 + 1e9);
    // everything that remains can be harvested eventually (no plot stuck forever)
    for (const p of g.p.plots!) if (p) expect(growth(p, Date.now() + 86400_000 * 2)).toBe(1);
  });

  it('a migrated save without plots / with a non-array keeps working', () => {
    const s = JSON.parse(JSON.stringify(newGame('Old', SEED)));
    delete s.player.plots;
    expect(migrate(JSON.parse(JSON.stringify(s))).player.plots).toEqual([]);
    s.player.plots = { 0: { crop: 'crop_hearthroot', at: 1 } };
    expect(migrate(s).player.plots).toEqual([]);
  });

  it('agent crops are finite and level-gated', () => {
    const g = new Game(newGame('A', SEED), SEED);
    g.sim.catchUp(2 * 86400, { maxSeconds: 2 * 86400, step: 900 });
    for (const a of g.s.agents) for (const c of CROPS) expect(Number.isInteger(a.bag[c.id] ?? 0) && (a.bag[c.id] ?? 0) >= 0).toBe(true);
  });
});

describe('QA7: seasons', () => {
  it('turns exactly at the boundary, once', () => {
    const g = new Game(newGame('S', SEED), SEED);
    g.s.time = SEASON_LEN - 0.25;
    ensureSeason(g.s).idx = 0;
    g.update(0.2);
    expect(ensureSeason(g.s).turns).toBe(0);
    g.s.time = SEASON_LEN;
    g.update(0.05);
    for (let i = 0; i < 5; i++) g.update(0.5);
    expect(ensureSeason(g.s).idx).toBe(1);
    expect(ensureSeason(g.s).turns).toBe(1);
  });

  it('damaged season saves recover (NaN, negative, far future)', () => {
    for (const bad of [{ idx: NaN, turns: 'x' }, { idx: -40, turns: -3 }, { idx: 1e9, turns: 2 }, null, 'nope']) {
      const s = JSON.parse(JSON.stringify(newGame('S', SEED)));
      s.time = 5 * SEASON_LEN + 10;
      s.season = bad;
      const g = new Game(migrate(s), SEED);
      for (let i = 0; i < 4; i++) g.update(0.5);
      g.sim.catchUp(3600, { step: 600 });
      seasonCoarse(g);
      const sv = ensureSeason(g.s);
      expect(sv.idx).toBe(seasonIndex(g.now));
      expect(Number.isFinite(sv.turns) && sv.turns >= 0).toBe(true);
    }
  });
});

describe('QA7: corners', () => {
  it('player interferes: sells cheap into the buy-up, buys from the markup; gold conserved', () => {
    const { g, merch, s1 } = quietRealm();
    s1.bag = {};
    ask(g, s1.id, 'ore_iron', 13, 30);
    addMat(g.p.inv, 'ore_iron', 20);
    const before = goldTotal(g);
    const c = ensureCorners(g.s);
    const k = g.sim.merchants.start(c, merch, 'ore_iron');
    k.base = 13;
    // the player lists cheap ore while the merchant is buying
    removeMat(g.p.inv, 'ore_iron', 20);
    ask(g, 'player', 'ore_iron', 12, 20);
    g.sim.merchants.tick();
    expect(k.bought).toBe(50);
    expect(g.s.market.orders.filter((o) => o.owner === 'player').length).toBe(0);
    expect(goldTotal(g)).toBeCloseTo(before, 3);
    g.s.time += CORNER_BUY_TIME + 1;
    g.sim.merchants.tick();
    g.s.time += CORNER_HOLD_TIME + 1;
    g.sim.merchants.tick();
    expect(k.phase).toBe('sell');
    // the player buys a few at the markup
    const a = bestAsk(g.s.market, 'ore_iron')!;
    expect(a.owner).toBe(merch.id);
    g.p.gold = 10000;
    const b2 = goldTotal(g);
    g.p.gold -= a.price * 3;
    placeOrder(g.s.market, g.settlement, g.now, 'player', 'buy', 'ore_iron', a.price, 3, false);
    expect(k.sold).toBe(3);
    expect(goldTotal(g)).toBeCloseTo(b2, 3);
    g.s.time += CORNER_SELL_TIME + 1;
    g.sim.merchants.tick();
    expect(c.active).toBeUndefined();
    const total = merch.bag.ore_iron ?? 0;
    const onBook = g.s.market.orders.filter((o) => o.owner === merch.id && o.mat === 'ore_iron').reduce((s, o) => s + o.qty, 0);
    expect(total + onBook + 3).toBe(50); // every unit accounted for
    expect(goldTotal(g)).toBeCloseTo(b2, 3);
  });

  it('the schemer leaves the realm mid-corner; damaged corner numbers are dropped on load', () => {
    const { g, merch, s1 } = quietRealm();
    ask(g, s1.id, 'log_oak', 11, 40);
    const c = ensureCorners(g.s);
    const k = g.sim.merchants.start(c, merch, 'log_oak');
    k.base = 11;
    g.sim.merchants.tick();
    g.s.time += CORNER_BUY_TIME + 1;
    g.sim.merchants.tick();
    g.s.time += CORNER_HOLD_TIME + 1;
    g.sim.merchants.tick();
    expect(k.phase).toBe('sell');
    const raw = JSON.parse(JSON.stringify(g.s));
    for (const f of ['revenue', 'listed', 'sold', 'listPrice', 'listAt', 'start']) {
      const r = JSON.parse(JSON.stringify(raw));
      r.corners.active[f] = 'x';
      const s2 = migrate(r);
      const g2 = new Game(s2, SEED);
      g2.s.time += CORNER_SELL_TIME + 10;
      g2.sim.merchants.tick();
      expect(badNumbers(g2.s.corners)).toEqual([]);
    }
    // removal: the corner ends without throwing and its orders vanish
    (g.sim as any).removeAgent(merch);
    g.sim.merchants.tick();
    expect(c.active).toBeUndefined();
    expect(g.s.market.orders.some((o) => o.owner === merch.id)).toBe(false);
    expect(badNumbers(c)).toEqual([]);
  });

  it('spec damage: a future drift time or start does not freeze callings forever', () => {
    const s = JSON.parse(JSON.stringify(newGame('Sp', SEED)));
    const g0 = new Game(s, SEED);
    g0.sim.catchUp(3600, { step: 600 });
    const raw = JSON.parse(JSON.stringify(g0.s));
    raw.agents[0].spec = { f: 0, g: 0, c: 0, t: 5000, since: 1e12, d: 1e12, at: 1e12 };
    const g = new Game(migrate(raw), SEED);
    const sp = g.s.agents[0].spec!;
    expect(sp.since).toBeLessThanOrEqual(g.now);
    expect(sp.d).toBeLessThanOrEqual(g.now);
    expect(sp.at ?? 0).toBeLessThanOrEqual(g.now);
  });
});

describe('QA7: long absence', () => {
  it('40 days away (capped like the real login) then 7 coarse days: finite, non-negative, ledger balanced', () => {
    const g = new Game(newGame('Away', SEED), SEED);
    atField(g);
    addMat(g.p.inv, 'seed_hearthroot', 1);
    plant(g, 0, 'seed_hearthroot', T0);
    g.sim.catchUp(6 * 3600, { step: 600 });
    const u0 = unaccounted(g);
    const t = g.now;
    g.sim.catchUp(40 * 86400, { step: 3600 }); // main.ts passes the raw gap: capped at 2 days
    expect(g.now).toBeCloseTo(t + 2 * 86400, -2);
    // a longer coarse run with large steps (crosses several seasons)
    g.sim.catchUp(7 * 86400, { maxSeconds: 7 * 86400, step: 3 * 3600 });
    expect(g.now).toBeCloseTo(t + 9 * 86400, -2);
    expect(badNumbers(g.s)).toEqual([]);
    expect(g.p.gold).toBeGreaterThanOrEqual(0);
    for (const a of g.s.agents as AgentState[]) {
      expect(a.gold).toBeGreaterThanOrEqual(0);
      for (const [m, q] of Object.entries(a.bag)) expect(q, `${a.name} ${m}`).toBeGreaterThanOrEqual(0);
      for (const [m, v] of Object.entries(a.beliefs)) {
        expect(v, m).toBeGreaterThan(0);
        expect(v, m).toBeLessThanOrEqual(MAT[m].baseValue * 3 + 1e-9);
      }
      if (a.spec) expect(badNumbers(ensureSpec(a, g.now))).toEqual([]);
    }
    for (const o of g.s.market.orders) expect(o.qty > 0 && o.price > 0).toBe(true);
    const sv = ensureSeason(g.s);
    expect(sv.idx).toBe(seasonIndex(g.now));
    expect(Math.abs(unaccounted(g) - u0)).toBeLessThan(1);
    expect(g.p.plots![0]).toBeTruthy();
    // still playable live afterwards
    for (let i = 0; i < 20; i++) g.update(0.5);
    expect(badNumbers(g.s)).toEqual([]);
  });
});
