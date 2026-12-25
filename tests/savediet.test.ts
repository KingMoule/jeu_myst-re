import { afterEach, describe, expect, it, vi } from 'vitest';
import { Game } from '../src/game/game';
import { SAVE_KEY, exportSave, importSave, loadGame, migrate, newGame, packSave, saveJson, storedJson } from '../src/game/save';
import { HISTORY_CAP, HISTORY_KEEP, HISTORY_MIN, avgPrice, lastPrice, trimSeries } from '../src/game/market';
import { SNAP_CAP, SNAP_EVERY, SNAP_FULL, SNAP_HOURLY, thinSnaps, type EconHistory, type EconSnap } from '../src/game/history';
import { MATERIALS } from '../src/data/items';
import { RNG } from '../src/core/rng';
import type { GameState, MarketState, Trade } from '../src/game/state';

const SEED = 1216;

/** Every price the game reads from a series at clock `now` (avgPrice's windows, the last price, the sparkline). */
function reads(h: Trade[], now: number) {
  const m = { history: { x: h } } as unknown as MarketState;
  return {
    w: [1800, 3600, 7200].map((w) => avgPrice(m, 'x', now, w)),
    before: avgPrice(m, 'x', now - 3600, 3600),
    last: lastPrice(m, 'x'),
    spark: h.slice(-80).map((t) => t.p),
    hour: h.filter((t) => t.t > now - 3600).reduce((s, t) => s + t.q, 0),
  };
}

/** A series as the market records it: one bucket per 30 s at most, uneven gaps, some long quiet spells. */
function series(r: RNG, n: number, t0 = 0): Trade[] {
  const h: Trade[] = [];
  let t = t0;
  for (let i = 0; i < n; i++) {
    t += r.chance(0.05) ? r.int(3600, 20000) : r.int(30, 400);
    h.push({ t, p: r.int(10, 900) / 10, q: r.int(1, 40) });
  }
  return h;
}

/** A save as builds before the diet wrote it: plain JSON, dense float beliefs, 400-bucket series, 200 ten-minute snapshots. */
function oldSave(): { raw: GameState; json: string } {
  const g = new Game(newGame('Elder', SEED), SEED);
  g.sim.catchUp(3 * 3600, { step: 600 });
  const s = JSON.parse(JSON.stringify(g.s)) as GameState;
  const r = new RNG(77);
  const end = s.time;
  // long price series, as the old cap (400 buckets) left them
  for (const m of MATERIALS.slice(0, 40)) {
    const h = series(r, 400, end - 4 * 86400);
    const shift = end - h[h.length - 1].t;
    s.market.history[m.id] = h.map((t) => ({ ...t, t: t.t + shift }));
  }
  // 200 snapshots, one every 10 minutes (the old SNAP_CAP)
  const snaps: EconSnap[] = [];
  for (let i = 199; i >= 0; i--) {
    const prices: Record<string, number> = {};
    for (const m of MATERIALS) if (r.chance(0.8)) prices[m.id] = r.int(5, 5000) / 10;
    snaps.push({ t: end - i * SNAP_EVERY, supply: 100000 + i, faucet: r.int(0, 900), sink: r.int(0, 900), index: 1.1, prices });
  }
  s.history = { ...s.history!, snaps };
  // beliefs with every digit a float can hold
  for (const a of s.agents) for (const id of Object.keys(a.beliefs)) a.beliefs[id] *= 1 + r.next() * 1e-3;
  return { raw: s, json: JSON.stringify(s) };
}

afterEach(() => vi.unstubAllGlobals());

describe('the save diet: price history', () => {
  it('trims only buckets no reader reaches', () => {
    const r = new RNG(5);
    for (let k = 0; k < 40; k++) {
      const h = series(r, r.int(1, 500));
      const last = h[h.length - 1].t;
      const now = last + (r.chance(0.5) ? 0 : r.int(0, 9000));
      const cut = h.map((t) => ({ ...t }));
      trimSeries(cut, now);
      // what stays: the newest buckets, all of the last HISTORY_KEEP seconds, at least HISTORY_MIN, at most HISTORY_CAP
      expect(cut).toEqual(h.slice(h.length - cut.length));
      expect(cut.length).toBeLessThanOrEqual(HISTORY_CAP);
      expect(cut.length).toBeGreaterThanOrEqual(Math.min(h.length, HISTORY_MIN));
      const inWindow = h.filter((t) => t.t >= now - HISTORY_KEEP).length;
      expect(cut.length).toBeGreaterThanOrEqual(Math.min(inWindow, HISTORY_CAP));
      // every read gives the very same numbers, now and later
      for (const at of [now, now + 1, now + r.int(0, 5000)]) expect(reads(cut, at)).toEqual(reads(h, at));
    }
  });

  it('a realm keeps short series while trading on', () => {
    const g = new Game(newGame('Trader', SEED), SEED);
    g.sim.catchUp(86400, { step: 900 });
    const series = Object.values(g.s.market.history);
    expect(series.length).toBeGreaterThan(40);
    for (const h of series) {
      expect(h.length).toBeLessThanOrEqual(HISTORY_CAP);
      // at step 900, 80 buckets reach back 20 hours (more than the 2 hours read): longer series are trimmed to 2 hours
      expect(h.length).toBeLessThanOrEqual(HISTORY_MIN);
    }
  });
});

describe('the save diet: economy snapshots', () => {
  function run(days: number) {
    const h: EconHistory = { snaps: [], nextAt: 0, lastIn: 0, lastOut: 0 };
    const all: EconSnap[] = [];
    const r = new RNG(9);
    for (let t = 0; t <= days * 86400; t += SNAP_EVERY) {
      const sn: EconSnap = { t, supply: t, faucet: r.int(0, 50), sink: r.int(0, 50), index: 1, prices: { ore_copper: 1 + (t % 7) } };
      all.push({ ...sn });
      h.snaps.push(sn);
      thinSnaps(h);
    }
    return { h, all };
  }

  it('keeps full detail lately, hourly then 6-hourly further back, and the flows add up', () => {
    const { h, all } = run(4);
    const s = h.snaps;
    const newest = s[s.length - 1].t;
    expect(s.length).toBeLessThanOrEqual(SNAP_CAP);
    for (let i = 1; i < s.length; i++) expect(s[i].t).toBeGreaterThan(s[i - 1].t);
    // the last SNAP_FULL seconds untouched (the chronicle and the camp tales read only these)
    const recent = all.filter((x) => x.t >= newest - SNAP_FULL);
    expect(s.slice(-recent.length)).toEqual(recent);
    // older ones: at most one an hour, then one every 6 hours
    const hourly = s.filter((x) => newest - x.t > SNAP_FULL && newest - x.t <= SNAP_HOURLY).map((x) => Math.floor(x.t / 3600));
    expect(new Set(hourly).size).toBe(hourly.length);
    const sixes = s.filter((x) => newest - x.t > SNAP_HOURLY).map((x) => Math.floor(x.t / 21600));
    expect(new Set(sixes).size).toBe(sixes.length);
    // nothing fell off the cap in 4 days: every faucet and sink is still counted
    expect(s.reduce((t, x) => t + x.faucet, 0)).toBe(all.reduce((t, x) => t + x.faucet, 0));
    expect(s.reduce((t, x) => t + x.sink, 0)).toBe(all.reduce((t, x) => t + x.sink, 0));
    // thinning again changes nothing
    const copy = JSON.parse(JSON.stringify(h));
    thinSnaps(copy);
    expect(copy).toEqual(JSON.parse(JSON.stringify(h)));
  });

  it('stays at SNAP_CAP over a long realm, about a week of charts', () => {
    const { h } = run(20);
    // (a merge can leave one or two places free below the cap)
    expect(h.snaps.length).toBeLessThanOrEqual(SNAP_CAP);
    expect(h.snaps.length).toBeGreaterThanOrEqual(SNAP_CAP - 2);
    const span = h.snaps[h.snaps.length - 1].t - h.snaps[0].t;
    expect(span).toBeGreaterThan(6 * 86400);
  });
});

describe('the save diet: saves', () => {
  it('writes beliefs and snapshot prices as rows and reads them back', () => {
    const g = new Game(newGame('Keeper', SEED), SEED);
    g.sim.catchUp(6 * 3600, { step: 300 });
    const json = saveJson(g.s);
    expect(json).toContain('"matKeys":[');
    expect(json).not.toContain('"beliefs":{');
    expect(json).not.toContain('"prices":{');
    const back = migrate(JSON.parse(json));
    expect((back as any).matKeys).toBeUndefined();
    // the reference: the same state saved the old way (plain JSON) and loaded
    const ref = migrate(JSON.parse(JSON.stringify(g.s)));
    const noBeliefs = (s: GameState) => JSON.stringify(s, (k, v) => (k === 'beliefs' ? undefined : v));
    expect(noBeliefs(back)).toBe(noBeliefs(ref));
    expect(back.history!.snaps).toEqual(ref.history!.snaps);
    for (let i = 0; i < ref.agents.length; i++) {
      const a = ref.agents[i].beliefs;
      const b = back.agents[i].beliefs;
      expect(Object.keys(b).sort()).toEqual(Object.keys(a).sort());
      for (const id of Object.keys(a)) expect(Math.abs(b[id] - a[id])).toBeLessThanOrEqual(a[id] * 5e-4);
    }
    // the backup code takes the same diet
    expect(importSave(exportSave(g.s)).agents.length).toBe(g.s.agents.length);
    // and the realm plays on from it
    const g2 = new Game(back, SEED);
    g2.sim.catchUp(3600);
    for (let i = 0; i < 300; i++) g2.update(1 / 30);
    expect(g2.s.agents.every((a) => Object.values(a.beliefs).every((v) => Number.isFinite(v) && v > 0))).toBe(true);
  });

  it('a row with a key that is not a material, or a broken row, never breaks a load', () => {
    const g = new Game(newGame('Odd', SEED), SEED);
    g.sim.catchUp(3600);
    (g.s.agents[0].beliefs as any).not_a_material = 3;
    const raw = JSON.parse(saveJson(g.s));
    expect(Array.isArray(raw.agents[0].beliefs)).toBe(false); // written as it was
    expect(Array.isArray(raw.agents[1].beliefs)).toBe(true);
    raw.agents[1].beliefs = [null, 'x', -1, 2];
    delete raw.matKeys;
    raw.agents[2].beliefs = [1, 2, 3]; // rows without their keys
    const s = migrate(raw);
    expect(s.agents[0].beliefs.not_a_material).toBe(3);
    for (const a of s.agents.slice(1, 3)) for (const m of MATERIALS) expect(a.beliefs[m.id]).toBeGreaterThan(0);
  });

  it('an old save loads trimmed and reads the same prices', () => {
    const { raw, json } = oldSave();
    const store = new Map<string, string>([[SAVE_KEY, packSave(json)]]);
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
    const s = loadGame()!;
    expect(s).not.toBeNull();
    const now = raw.time;
    for (const [id, h] of Object.entries(raw.market.history)) {
      const cut = s.market.history[id];
      expect(cut.length).toBeLessThanOrEqual(Math.max(HISTORY_MIN, h.filter((t) => t.t >= now - HISTORY_KEEP).length));
      expect(reads(cut, now)).toEqual(reads(h, now));
    }
    const snaps = s.history!.snaps;
    expect(snaps.length).toBeLessThan(raw.history!.snaps.length);
    expect(snaps.length).toBeLessThanOrEqual(SNAP_CAP);
    const recent = raw.history!.snaps.filter((x) => x.t >= now - SNAP_FULL);
    expect(snaps.slice(-recent.length)).toEqual(recent);
    expect(snaps.reduce((t, x) => t + x.faucet, 0)).toBe(raw.history!.snaps.reduce((t, x) => t + x.faucet, 0));
    // beliefs untouched until the next save
    expect(s.agents.map((a) => a.beliefs)).toEqual(raw.agents.map((a) => a.beliefs));
    // the realm plays on, and its next save is a fraction of the old one
    const g = new Game(s, SEED);
    g.sim.catchUp(1800);
    const next = saveJson(g.s);
    expect(next.length).toBeLessThan(json.length * 0.6);
  });

  // (one realm against itself swings by 3 to 4 % with its order book, up or down, whatever is new in the game: seeds 7, 11, 23 and SEED gave
  // +3.3, +0.8, +0.3 and +1.0 % on one tree, 0.0, +1.2, +4.2 and +3.4 % on the next. So the line of 3 % is held by four realms together)
  const growth: number[] = [];
  it.each([SEED, 7, 11, 23])('bounds the save as the realm ages, seed %i: under budget', (seed) => {
    const g = new Game(newGame('Ages', seed), seed);
    const size = () => packSave(saveJson(g.s)).length;
    // coarse one-hour steps keep it fast. By day 12 the realm is grown up (160 adventurers, their gear and the order
    // book) and the busy price series are at their caps (80 buckets: 80 trading hours at this step)
    g.sim.catchUp(12 * 86400, { maxSeconds: 12 * 86400, step: 3600 });
    const day12 = size();
    const rows = saveJson(g.s).length / JSON.stringify(g.s).length;
    const four = () => (g.sim.catchUp(4 * 86400, { maxSeconds: 4 * 86400, step: 3600 }), size());
    const day16 = four();
    // what a player's browser holds is the stored form (saveGame), and it has a line of its own
    const kept = () => packSave(storedJson(g.s)).length;
    const stored = [kept()];
    const later = [0, 0].map(() => {
      const x = four();
      stored.push(kept());
      return x;
    });
    expect(g.s.agents.length).toBeGreaterThan(100);
    // the rows alone (beliefs, snapshot prices) take a third off the JSON
    expect(rows).toBeLessThan(0.75);
    // what grows with the realm's age is capped
    for (const h of Object.values(g.s.market.history)) expect(h.length).toBeLessThanOrEqual(HISTORY_MIN);
    expect(g.s.history!.snaps.length).toBeLessThanOrEqual(SNAP_CAP);
    // a budget in all and per adventurer (packed units; gear is now the biggest part, beliefs ~0.4 k)
    // (750 k and 4.7 k until the item book; 776 k on day 12 with its first wave's 45 goods. Nothing empty is written for them: no count of
    // none in a bag, no series of a good that never sold, no belief that is still the good's worth, which 1,387 of their 7,200 were)
    // (850 k until the book's second wave: this is the EXPORTED form, a file the player keeps, not what the browser stores. The stored form
    // has the tight line, below, and it did not move: docs/design/items2.md, "The save's diet")
    expect(day16).toBeLessThan(1_000_000);
    // (the same line, over the 160 adventurers of a grown realm: 5,300 was the 850 k)
    expect(day16 / g.s.agents.length).toBeLessThan(1_000_000 / 160);
    // more days add next to nothing. One day against another swings by 4 % with the order book, both ways (measured to day
    // 36: 668-700 k, no trend), so days 20 and 24 are held against days 12 and 16: eight days of growth in under 3 % (below)
    const early = (day12 + day16) / 2;
    growth.push((later[0] + later[1]) / 2 / early - 1);
    for (const x of later) expect(x).toBeLessThan(1_000_000);
    // (425 k at most on days 16 to 24 with the bags and the snapshots' prices as rows, 495 k before them: tests/bagrows.test.ts)
    for (const x of stored) expect(x).toBeLessThan(600_000);
  }, 90_000);

  it('grows by next to nothing once the caps are reached', () => {
    expect(growth.length).toBe(4);
    expect(Math.abs(growth.reduce((t, x) => t + x, 0) / 4)).toBeLessThan(0.03);
  });
});
