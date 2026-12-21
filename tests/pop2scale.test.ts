// Population 2.0 R2.1 (docs/design/population2.md §12, R2.1): the scale scaffolding. The session wheel and the
// adventurer grid against brute force; the scale path (`RealmConfig.pop.lod.on`) keeps its online list, wheel, grid and
// names in step with the realm through seeding, catch-up and live ticks, deterministically; the order book's sorted
// sides answer exactly what a scan of the book would; seeding 16,000 is fast. The 16,000-adventurer tick budget is a
// bench, skipped unless POP2_BENCH=1 (it takes ~30 s): `scripts/pop2bench.ts` prints the same numbers.
import { createHash } from 'crypto';
import { describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { AgentGrid, GRID_CELL } from '../src/game/agentgrid';
import { Game } from '../src/game/game';
import { bestAsk, bestBid, newMarket, placeOrder, takeOrder, takeOrders, type Settlement } from '../src/game/market';
import { soloRealm, type RealmConfig } from '../src/game/realm';
import { newGame } from '../src/game/save';
import { SessionWheel } from '../src/game/sessionwheel';
import { alliesRuntime, alliesTick } from '../src/game/allies';
import { bountyTick } from '../src/game/questboard';
import type { AgentState, MarketState, Order } from '../src/game/state';

const CI_SLACK = process.env.CI ? 3 : 1;

/** The solo map with the scale path on and `n` adventurers seeded. */
function scaledRealm(n: number): RealmConfig {
  const solo = soloRealm();
  return { ...solo, id: 'pop2test', pop: { ...solo.pop, cap: n, p0: n, lod: { ...solo.pop.lod, on: true } } };
}
const stub = (i: number, x = 0, y = 0, toggleAt = 0): AgentState => ({ id: 'a' + i, x, y, toggleAt }) as AgentState;

describe('SessionWheel (R2.1)', () => {
  it('gives exactly the due toggles, through re-files, stale moves and long jumps', () => {
    const r = new RNG(11);
    const w = new SessionWheel();
    const all: AgentState[] = [];
    let now = 100;
    for (let i = 0; i < 400; i++) {
      const a = stub(i, 0, 0, now + r.range(-5, 900));
      all.push(a);
      w.file(a);
    }
    const filed = new Set(all);
    for (let step = 0; step < 3000; step++) {
      now += step % 500 === 499 ? r.range(200, 3000) : r.range(0, 1.2);
      // now and then a toggle moves later without a re-file (the wheel finds it stale), or earlier with one
      if (r.chance(0.05)) {
        const a = r.pick(all);
        if (filed.has(a)) a.toggleAt += r.range(1, 50);
      }
      if (r.chance(0.05)) {
        const a = r.pick(all);
        if (filed.has(a)) {
          a.toggleAt = now + r.range(0, 3);
          w.file(a);
        }
      }
      const want = all.filter((a) => filed.has(a) && a.toggleAt <= now).sort((x, y) => x.id.localeCompare(y.id));
      const got = w.due(now).sort((x, y) => x.id.localeCompare(y.id));
      expect(got).toEqual(want);
      for (const a of got) {
        filed.delete(a);
        if (r.chance(0.1)) continue; // left the realm
        a.toggleAt = now + r.range(0.01, 600);
        w.file(a);
        filed.add(a);
      }
      if (r.chance(0.01)) {
        const a = r.pick(all);
        w.remove(a);
        filed.delete(a);
      }
      expect(w.size).toBe(filed.size);
    }
  });
});

describe('AgentGrid (R2.1)', () => {
  it('bins on the S1 cells and finds the same neighbours as a scan', () => {
    const r = new RNG(5);
    const g = new AgentGrid();
    const all: AgentState[] = [];
    for (let i = 0; i < 500; i++) {
      const a = stub(i, r.range(0, 200), r.range(0, 200));
      all.push(a);
      g.put(a);
    }
    for (let k = 0; k < 400; k++) {
      const a = r.pick(all);
      a.x = Math.max(0, Math.min(199.9, a.x + r.range(-40, 40)));
      a.y = Math.max(0, Math.min(199.9, a.y + r.range(-40, 40)));
      g.move(a);
      if (r.chance(0.05)) g.remove(r.pick(all));
      const x = r.range(0, 200);
      const y = r.range(0, 200);
      const rad = r.range(1, 70);
      const want = all.filter((b) => g.has(b) && (b.x - x) ** 2 + (b.y - y) ** 2 <= rad * rad);
      const got = g.near(x, y, rad);
      expect(new Set(got)).toEqual(new Set(want));
      expect(got.length).toBe(want.length);
    }
    for (const a of all) if (g.has(a)) expect(g.cell(Math.floor(a.x / GRID_CELL), Math.floor(a.y / GRID_CELL))).toContain(a);
  });
});

/** Everything the scale path keeps beside the realm list agrees with it. */
function checkIndexes(g: Game) {
  const sim = g.sim;
  const agents = g.s.agents;
  expect(sim.onlineCount()).toBe(agents.filter(a => a.online).length);
  expect(sim.online()).toEqual(agents.filter((a) => a.online));
  expect(sim.wheel.size).toBe(agents.length);
  for (const a of agents) expect(sim.wheel.has(a)).toBe(true);
  expect(sim.grid.size).toBe(agents.filter((a) => a.online).length);
  for (const a of agents) {
    expect(sim.grid.has(a)).toBe(a.online);
    if (a.online) expect(sim.grid.cell(Math.floor(a.x / GRID_CELL), Math.floor(a.y / GRID_CELL))).toContain(a);
  }
  expect(new Set(agents.map((a) => a.name)).size).toBe(agents.length);
  for (let i = 1; i < agents.length; i++) expect(sim.orderOf(agents[i])).toBeGreaterThan(sim.orderOf(agents[i - 1]));
}

const hashOf = (g: Game) =>
  createHash('sha1')
    .update(JSON.stringify(g.s, (k, v) => (k === 'tele' ? undefined : v)))
    .digest('hex');

describe('the scale path (R2.1)', () => {
  const run = () => {
    // (pinned like scripts/simhash.ts: a few code paths read the clock or Math.random)
    let seed = 12345;
    vi.useFakeTimers({ now: 1797000000000, toFake: ['Date'] });
    vi.spyOn(Math, 'random').mockImplementation(() => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x80000000);
    const g = new Game(newGame('Scale'), 21, scaledRealm(900));
    g.wallClock = () => Date.UTC(2026, 11, 19, 1) + g.now * 1000;
    checkIndexes(g);
    expect(g.sim.scaled).toBe(true);
    // a big realm starts mid-wave, not with everyone offline
    const on0 = g.sim.online().length;
    expect(on0).toBeGreaterThan(900 * 0.15);
    g.sim.catchUp(3 * 3600, { step: 120 });
    checkIndexes(g);
    let toggles = 0;
    let was = new Set(g.sim.online());
    for (let i = 0; i < 6000; i++) {
      g.update(0.05);
      if (i % 500 === 0) {
        checkIndexes(g);
        const now = new Set(g.sim.online());
        for (const a of now) if (!was.has(a)) toggles++;
        was = now;
      }
    }
    checkIndexes(g);
    expect(toggles).toBeGreaterThan(5);
    // nobody due is left waiting, and nobody is toggled early
    for (const a of g.s.agents) expect(a.toggleAt).toBeGreaterThan(g.now - 0.06);
    vi.useRealTimers();
    vi.restoreAllMocks();
    return hashOf(g);
  };
  it('keeps its indexes in step with the realm through seeding, catch-up and live ticks, deterministically', () => {
    expect(run()).toBe(run());
  }, 120_000);

  it('the solo realm keeps the plain scans', () => {
    const g = new Game(newGame('Solo'), 3);
    expect(g.sim.scaled).toBe(false);
    expect(g.sim.wheel.size).toBe(0);
    expect(g.sim.grid.size).toBe(0);
    // (a test's direct write is seen at once, as before)
    g.s.agents[0].online = true;
    expect(g.sim.onlineCount()).toBe(g.sim.online().length);
    expect(g.sim.online()).toContain(g.s.agents[0]);
    expect(g.sim.live()).toEqual(g.sim.online());
  });

  it('keeps periodic live-only checks off the far roster after load', () => {
    const g = new Game(newGame('Far'), 19, scaledRealm(100));
    bountyTick(g, 1);
    const rt = alliesRuntime(g);
    rt.scanAid = rt.scanEscort = 0;
    // Save repair runs once on load. Neither periodic scan should ask
    // for the complete pool after that, even if no live agent can help.
    const full = vi.spyOn(g.sim, 'agents', 'get');
    try {
      bountyTick(g, 1);
      alliesTick(g, 1);
      expect(full).not.toHaveBeenCalled();
    } finally {
      full.mockRestore();
    }
  });

  it('seeds 16,000 adventurers fast, with unique names', () => {
    const t = performance.now();
    const g = new Game(newGame('Seed'), 9, scaledRealm(16000));
    const ms = performance.now() - t;
    expect(g.s.agents.length).toBe(16000);
    expect(new Set(g.s.agents.map((a) => a.name)).size).toBe(16000);
    checkIndexes(g);
    // ~0.8 s on the dev PC (the whole Game: the world, 16,000 adventurers and their gear)
    expect(ms).toBeLessThan(4000 * CI_SLACK);
  }, 60_000);
});

// ---------------------------------------------------------------- the order book's sorted sides

const nul: Settlement = { credit() {}, giveMat() {}, giveItem() {} };
function scanBest(m: MarketState, mat: string, side: 'buy' | 'sell', skip?: string): Order | undefined {
  let b: Order | undefined;
  for (const o of m.orders)
    if (o.mat === mat && o.side === side && o.owner !== skip && (!b || (side === 'buy' ? o.price > b.price : o.price < b.price))) b = o;
  return b;
}

describe('order book sides (R2.1)', () => {
  it('best bid and ask are always the scan of the book, through fills, merges, cancels, batches and odd prices', () => {
    const r = new RNG(77);
    const m = newMarket();
    const mats = ['ore_copper', 'log_pine', 'fish_minnow'];
    const owners = ['a1', 'a2', 'a3', 'a4', 'player'];
    let now = 0;
    for (let step = 0; step < 4000; step++) {
      now += r.range(0, 30);
      const k = r.next();
      if (k < 0.6) placeOrder(m, nul, now, r.pick(owners), r.chance(0.5) ? 'buy' : 'sell', r.pick(mats), Math.round(r.range(1, 40)) / 2, r.int(1, 9), true, r.chance(0.4));
      else if (k < 0.8 && m.orders.length) takeOrder(m, r.pick(m.orders));
      else if (k < 0.95 && m.orders.length) {
        const some = m.orders.filter(() => r.chance(0.15));
        takeOrders(m, [...some, ...some.slice(0, 1)]);
      } else if (k < 0.97) {
        // a saved book with an odd price (outside this module: the index rebuilds)
        m.orders.push({ id: m.nextId++, owner: r.pick(owners), side: r.chance(0.5) ? 'buy' : 'sell', mat: r.pick(mats), price: NaN, qty: 1, created: now });
      } else {
        const odd = m.orders.find((o) => !Number.isFinite(o.price));
        if (odd) takeOrder(m, odd);
      }
      for (const mat of mats)
        for (const skip of [undefined, r.pick(owners)]) {
          expect(bestBid(m, mat, skip)).toBe(scanBest(m, mat, 'buy', skip));
          expect(bestAsk(m, mat, skip)).toBe(scanBest(m, mat, 'sell', skip));
        }
    }
  });

  it('takeOrders leaves the book as taking each order in turn does', () => {
    const r = new RNG(3);
    const fill = () => {
      const m = newMarket();
      const q = new RNG(8);
      for (let i = 0; i < 300; i++) placeOrder(m, nul, i, 'a' + q.int(1, 20), q.chance(0.5) ? 'buy' : 'sell', 'm' + q.int(1, 5), q.int(1, 50), q.int(1, 5), true);
      return m;
    };
    for (let k = 0; k < 20; k++) {
      const a = fill();
      const b = fill();
      // (a shuffled pick: the batch must not care about the order it is given)
      const pick = a.orders.filter(() => r.chance(0.2)).sort(() => (r.chance(0.5) ? 1 : -1));
      const ids = pick.map((o) => o.id);
      takeOrders(a, pick);
      for (const id of ids) takeOrder(b, b.orders.find((o) => o.id === id)!);
      expect(a.orders.map((o) => o.id)).toEqual(b.orders.map((o) => o.id));
      for (const mat of ['m1', 'm2', 'm3', 'm4', 'm5']) {
        expect(bestBid(a, mat)?.id).toBe(bestBid(b, mat)?.id);
        expect(bestAsk(a, mat)?.id).toBe(bestAsk(b, mat)?.id);
      }
    }
  });
});

// ---------------------------------------------------------------- the budget (bench, opt-in)

describe.skipIf(!process.env.POP2_BENCH)('16,000 all-T2 adventurers (R2.1 budget, POP2_BENCH=1)', () => {
  it('tick p95 <= 3 ms at the evening peak (9,600 online)', () => {
    const g = new Game(newGame('Bench'), 7, scaledRealm(16000));
    g.wallClock = () => Date.UTC(2026, 11, 19, 1) + g.now * 1000;
    g.sim.catchUp(1200, { step: 120 });
    const want = 9600;
    const off = g.s.agents.filter((a) => !a.online);
    for (let i = 0; g.sim.online().length < want && i < off.length; i += 2) {
      g.sim.setOnline(off[i], true);
      g.sim.schedule(off[i], g.now + off[i].sessionLen * 0.5);
    }
    for (let i = 0; i < 200; i++) g.update(0.05);
    const ms: number[] = [];
    for (let i = 0; i < 2400; i++) {
      const t = performance.now();
      g.update(0.05);
      ms.push(performance.now() - t);
    }
    ms.sort((a, b) => a - b);
    const p95 = ms[Math.floor(ms.length * 0.95)];
    console.log(`pop2 bench: online ${g.sim.online().length}, tick mean ${(ms.reduce((a, b) => a + b, 0) / ms.length).toFixed(2)} p95 ${p95.toFixed(2)} ms`);
    expect(p95).toBeLessThanOrEqual(3 * CI_SLACK);
  }, 300_000);
});
