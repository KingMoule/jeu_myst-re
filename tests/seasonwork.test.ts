// The season's work: its rules (docs/design/works2.md 3.2 to 3.7; src/game/seasonwork.ts). T2 writes these.
import { describe, expect, it, vi } from 'vitest';
import { RNG, hash2 } from '../src/core/rng';
import { MAT } from '../src/data/items';
import { LINE_FULL, SEASON_WORK, SHARE_MIN, SHARE_SEED, SHARE_SPAN, seasonWorkDef } from '../src/data/seasonwork';
import { SEASON_SAID } from '../src/data/seasonworktext';
import { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { bestAsk, placeOrder } from '../src/game/market';
import { beginRaising } from '../src/game/raising';
import { RealmGameWorld, buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { WORLD_SEED, migrate, newGame, saveJson } from '../src/game/save';
import type { SeasonWorkSave } from '../src/game/seasonsave';
import { FEST_LEN, SEASON_LEN } from '../src/game/seasons';
import {
  addMarks, endRaising, giveGoods, giveSeason, giveSeasonGood, mySeasonWork, payChest, seasonGive, seasonWork, seasonWorkStories, seasonWorkTick,
  seasonXp, spareGoods, workIndex,
} from '../src/game/seasonwork';
import type { AgentState } from '../src/game/state';
import { ensureWorks } from '../src/game/works';
import { seasonSite } from '../src/game/worksite';
import { fresh, second } from './s33b-kit';

const H = 3600;
/** A solo game whose clock stands past the first festival, with `over` on a new work of index `idx` (Cinder Stack: stone, metal, wood, food). */
function staged(over: Partial<SeasonWorkSave> = {}, g = fresh()): Game {
  const idx = over.idx ?? 1;
  g.s.time = idx * SEASON_LEN + FEST_LEN + 100;
  ensureWorks(g.s).season = { idx, at: g.now, pts: [0, 0, 0, 0], ready: 0, raised: 0, chest: 0, next: g.now + 4 * H, lastRaise: 0, ...over };
  return g;
}
const work = (g: Game) => g.s.works!.season!;
/** Sets the lines as of now. */
const lines = (g: Game, pts: [number, number, number, number]) => Object.assign(work(g), { pts, at: g.now });
function raiseNow(g: Game, crew: string[] = []) {
  beginRaising(g, crew, g.now, g.now + 240);
  endRaising(g);
}
/** An adventurer with an empty bag and `gold`. */
function hand(g: Game, gold = 100, i = 0): AgentState {
  // (a harness realm starts with nobody: two are made up)
  const a = (g.s.agents[i] ??= { id: `a${i + 1}`, name: `Hand ${i + 1}` } as AgentState);
  a.bag = {};
  a.gold = gold;
  return a;
}
const bag = (g: Game, mat: string, n: number) => void addMat(g.p.inv, mat, n);
const emptyBags = (g: Game) => void g.p.inv.fill(null);
const toSite = (g: Game) => {
  const s = seasonSite(g)!;
  [g.p.x, g.p.y] = [s.x + 0.5, s.y + 1.5];
};

describe("the season's work: fill, use and boon", () => {
  it('72 h of use in one step equals 72 steps of 1 h, and reading or ticking writes nothing', () => {
    const one = staged({ pts: [300, 200, 100, 50] });
    const many = staged({ pts: [300, 200, 100, 50] });
    for (let i = 0; i < 72; i++) {
      many.s.time += H;
      Object.assign(work(many), { pts: seasonWork(many)!.pts, at: many.now });
    }
    one.s.time += 72 * H;
    const a = seasonWork(one)!;
    const b = seasonWork(many)!;
    for (let i = 0; i < 4; i++) expect(b.pts[i]).toBeCloseTo(a.pts[i], 9);
    expect(a.pts[0]).toBeCloseTo(300 / 64, 9);
    expect(work(one).pts).toEqual([300, 200, 100, 50]);
    const g = staged({ pts: [300, 200, 100, 50] });
    const before = JSON.stringify(work(g));
    g.s.time += 12 * H;
    seasonWorkTick(g, false);
    expect(JSON.stringify(work(g))).toBe(before);
    expect(seasonWork(g)!.pts[0]).toBeCloseTo(150, 9);
  });

  it('the whole falls to 5%: `raised` stays, the boon is gone; back to 65% with the crown raised: +10%', () => {
    const g = staged({ ready: 3, raised: 3, pts: [15, 15, 15, 15] });
    expect([seasonWork(g)!.fill, seasonWork(g)!.boon, seasonWork(g)!.raised, seasonXp(g, 'mining')]).toEqual([0.05, 0, 3, 1]);
    lines(g, [195, 195, 195, 195]);
    expect([seasonWork(g)!.boon, seasonXp(g, 'mining'), seasonXp(g, 'logging')]).toEqual([10, 1.1, 1]);
    // never above the stage raised, and nothing before one is
    for (const [raised, boon] of [[0, 0], [1, 3], [2, 6]]) {
      work(g).raised = raised;
      expect(seasonWork(g)!.boon).toBe(boon);
    }
    work(g).raised = 3;
    for (const [each, boon] of [[29, 0], [30, 3], [104, 3], [105, 6], [194, 6]]) {
      lines(g, [each, each, each, each]);
      expect(seasonWork(g)!.boon, `${each}`).toBe(boon);
    }
    // both xp hooks take it
    lines(g, [195, 195, 195, 195]);
    g.p.xp.mining = 0;
    const bonus = g.stats.xpGain;
    g.addXp('mining', 100);
    expect(g.p.xp.mining).toBeCloseTo(110 * (1 + bonus / 100), 6);
  });

  it('`left` counts to the next work in solo only; a work not begun is null', () => {
    const g = fresh();
    expect([seasonWork(g), mySeasonWork(g).marks, mySeasonWork(g).down, spareGoods(g)]).toEqual([null, 0, false, []]);
    staged({}, g);
    expect(seasonWork(g)!.left).toBe(2 * SEASON_LEN + FEST_LEN - g.now);
  });
});

describe("the season's work: goods and marks", () => {
  it('points of 3.2 for a pine log, a star bar, a slate block and the last tier; a full line takes nothing and the bags keep the rest', () => {
    const g = staged();
    emptyBags(g);
    for (const [mat, n] of [['log_pine', 1], ['bar_star', 1], ['blk_slate', 1], ['plank_iron', 1], ['herb_dawnpetal', 1]] as const) bag(g, mat, n);
    for (const mat of ['log_pine', 'bar_star', 'blk_slate', 'plank_iron']) expect(giveGoods(g, 'player', mat, 1), mat).toBe(1);
    expect(seasonWork(g)!.pts).toEqual([4, 16, 17, 0]);
    expect([mySeasonWork(g).marks, seasonWork(g)!.last]).toEqual([37, 'Wick']);
    // the Stack takes no herbs
    expect(giveGoods(g, 'player', 'herb_dawnpetal', 1)).toBe(0);
    expect(countMat(g.p.inv, 'herb_dawnpetal')).toBe(1);
    lines(g, [0, 270, LINE_FULL, 0]);
    bag(g, 'bar_star', 3);
    bag(g, 'log_pine', 5);
    expect([giveGoods(g, 'player', 'log_pine', 5), countMat(g.p.inv, 'log_pine')]).toEqual([0, 5]);
    expect([giveGoods(g, 'player', 'bar_star', 3), countMat(g.p.inv, 'bar_star')]).toEqual([1, 2]);
    expect(work(g).pts[1]).toBe(286);
    expect(giveGoods(g, 'player', 'bar_star', 2)).toBe(0);
  });

  it('a stage made ready waits, and the crown names whose load it was', () => {
    const g = staged({ pts: [75, 75, 75, 74] });
    bag(g, 'log_pine', 1);
    giveGoods(g, 'player', 'log_pine', 1);
    expect([work(g).ready, work(g).raised, work(g).by]).toEqual([1, 0, undefined]);
    g.s.time += 48 * H;
    expect([seasonWork(g)!.ready, seasonWork(g)!.fill < 0.03]).toEqual([1, true]);
    lines(g, [300, 300, 300, 50]);
    emptyBags(g);
    bag(g, 'food_pike', 20);
    giveGoods(g, 'player', 'food_pike', 20);
    expect([work(g).ready, work(g).by]).toEqual([3, 'Wick']);
    expect(g.chat.map((m) => m.text)).toContain(SEASON_SAID.ready(seasonWorkDef(1), 3, 'Wick'));
  });

  it('"Give what you can spare": raw goods of tiers 1 and 2 with room, most first, in reach only', () => {
    const g = staged({ pts: [0, 0, 290, 0] });
    emptyBags(g);
    for (const [mat, n] of [['log_pine', 14], ['fish_minnow', 6], ['st_fieldstone', 5], ['plank_pine', 3], ['log_ash', 2], ['bar_copper', 4]] as const) bag(g, mat, n);
    expect(spareGoods(g)).toEqual([{ mat: 'log_pine', n: 10, pts: 10 }, { mat: 'fish_minnow', n: 6, pts: 6 }, { mat: 'st_fieldstone', n: 5, pts: 5 }]);
    [g.p.x, g.p.y] = [1.5, 1.5];
    expect([giveSeason(g), countMat(g.p.inv, 'log_pine')]).toEqual([0, 14]);
    toSite(g);
    expect(giveSeason(g)).toBe(21);
    expect([countMat(g.p.inv, 'log_pine'), countMat(g.p.inv, 'fish_minnow'), countMat(g.p.inv, 'plank_pine'), countMat(g.p.inv, 'log_ash')]).toEqual([4, 0, 3, 2]);
    expect([mySeasonWork(g).marks, giveSeason(g)]).toEqual([21, 0]);
    // made goods and the higher tiers by their own button
    expect([giveSeasonGood(g, 'bar_copper', 4), giveSeasonGood(g, 'herb_dawnpetal', 1), giveSeasonGood(g, 'plank_pine', 3)]).toEqual([4, 0, 0]);
    expect([mySeasonWork(g).marks, mySeasonWork(g).ribbon]).toEqual([29, 1]);
  });
});

describe("the season's work: the raising's end and the chest", () => {
  it('`endRaising`: a line at 150 goes to 174, at 170 to 180, at 250 stays 250. Fifty calls in a row never make stage 3 ready', () => {
    const g = staged({ pts: [150, 170, 250, 0], ready: 1 });
    endRaising(g); // (no raising on: nothing happens)
    expect(work(g).pts).toEqual([150, 170, 250, 0]);
    raiseNow(g, ['a1', 'a2']);
    expect([work(g).pts, work(g).raised, work(g).raise]).toEqual([[174, 180, 250, 24], 1, undefined]);
    // the lift brought the whole past a half: that stage waits now
    expect(work(g).ready).toBe(2);
    const calls = staged();
    for (let i = 0; i < 50; i++) raiseNow(calls);
    expect([work(calls).pts, work(calls).ready, work(calls).raised, calls.s.works!.crowns]).toEqual([[180, 180, 180, 180], 2, 2, undefined]);
  });

  it('one stage a raising: with goods for two, the second waits and the crew comes again as soon as it has rested', () => {
    const g = staged({ pts: [200, 200, 200, 100], ready: 2, lastRaise: 1 });
    work(g).lastRaise = g.now;
    raiseNow(g);
    expect([work(g).raised, work(g).ready, work(g).next]).toEqual([1, 2, work(g).lastRaise + 3600]);
    expect(g.chat.map((m) => m.text)).toEqual(expect.arrayContaining([SEASON_SAID.raised(seasonWorkDef(1), 1), SEASON_SAID.ready(seasonWorkDef(1), 2)]));
    raiseNow(g);
    expect([work(g).raised, work(g).ready]).toEqual([2, 2]);
    // a stage that only the lift made ready is no hurry: the next raising is due as ever
    const one = staged({ pts: [150, 150, 150, 100], ready: 1 });
    const { next } = work(one);
    raiseNow(one);
    expect([work(one).raised, work(one).ready, work(one).next >= next]).toEqual([1, 2, true]);
  });

  it('a rope is 10 marks; the crown is written once', () => {
    const g = staged({ ready: 3, raised: 2, called: ['player'], by: 'Mara' });
    raiseNow(g, ['a1', 'a2', 'a3', 'a4', 'a5', 'a6']);
    expect([work(g).raised, g.s.works!.crowns, mySeasonWork(g).marks]).toEqual([3, [1], 10]);
    expect(g.chat.map((m) => m.text)).toEqual(expect.arrayContaining([SEASON_SAID.crowned(seasonWorkDef(1), 'Mara'), SEASON_SAID.rope(6, 10)]));
    raiseNow(g);
    expect(g.s.works!.crowns).toEqual([1]);
  });

  it('an adventurer with 4,999 gold pays nothing; the same one always pays the same share, between 2 and 10%; not again within 2 h', () => {
    const g = staged();
    const a = hand(g, 4999);
    g.s.market.orders.length = 0;
    seasonGive(g, a, null);
    expect([a.gold, work(g).chest]).toEqual([4999, 0]);
    const share = SHARE_MIN + SHARE_SPAN * hash2(Number(a.id.slice(1)), 0, SHARE_SEED);
    expect(share >= 0.02 && share <= 0.1).toBe(true);
    for (const gold of [5000, 5001]) {
      a.gold = gold;
      seasonGive(g, a, null);
      expect(a.gold).toBe(gold);
    }
    a.gold = 105_000;
    const paid = Math.floor(100_000 * share);
    seasonGive(g, a, null);
    expect([a.gold, work(g).chest, g.s.ledger.goldOut.season]).toEqual([105_000 - paid, paid, paid]);
    g.s.time += 2 * H - 1;
    seasonGive(g, a, null);
    expect(work(g).chest).toBe(paid);
    g.s.time += 1;
    a.gold = 105_000;
    seasonGive(g, a, null);
    expect(work(g).chest).toBe(2 * paid);
    // never more than they hold, and nothing for nothing
    a.gold = 7.5;
    expect([payChest(g, a, 100), a.gold, payChest(g, a, 100), payChest(g, a, -5)]).toEqual([7, 0.5, 0, 0]);
  });

  it('adventurers give to the emptiest line under 60%, lowest tier first, half of what is over 6, and never past 60%', () => {
    const g = staged({ pts: [100, 20, 60, 170] });
    g.s.market.orders.length = 0;
    const a = hand(g);
    a.bag = { bar_copper: 8, bar_iron: 40, log_pine: 40, st_fieldstone: 40, fish_minnow: 6 };
    const said: string[] = [];
    seasonGive(g, a, (t) => said.push(t));
    // the metal line is emptiest: one copper bar of the 8 (half of what is over 6), and nothing else this visit
    expect([a.bag.bar_copper, a.bag.bar_iron, work(g).pts[1], said]).toEqual([7, 40, 22, []]);
    const b = hand(g, 100, 1);
    b.bag = { bar_iron: 40 };
    seasonGive(g, b, (t) => said.push(t));
    expect([b.bag.bar_iron, work(g).pts[1], work(g).last, said.length]).toEqual([34, 46, b.name, 1]);
    expect(said[0]).toMatch(/iron bar/i);
    expect(said[0]).toContain('6');
    lines(g, [180, 180, 177, 180]);
    const c = hand(g, 100, 2);
    c.bag = { log_oak: 40, log_pine: 40 };
    seasonGive(g, c, null);
    expect([c.bag.log_pine, c.bag.log_oak, work(g).pts[2]]).toEqual([37, 40, 180]);
    const d = hand(g, 100, 3);
    d.bag = { log_pine: 40 };
    seasonGive(g, d, null);
    expect(d.bag.log_pine).toBe(40);
  });

  it('nothing to spare and 1,500 gold: they buy a good of the line off the book, at no more than 1.2 x base', () => {
    const g = staged({ pts: [0, 100, 100, 100] });
    g.s.market.orders.length = 0;
    const seller = hand(g, 0, 1);
    const sell = (price: number) => placeOrder(g.s.market, g.settlement, g.now, seller.id, 'sell', 'st_fieldstone', price, 50);
    const base = MAT.st_fieldstone.baseValue;
    sell(base * 1.3);
    const a = hand(g, 1499);
    seasonGive(g, a, null);
    expect(work(g).pts[0]).toBe(0);
    a.gold = 1500;
    seasonGive(g, a, null);
    expect([work(g).pts[0], a.gold]).toEqual([0, 1500]);
    sell(base);
    const said: string[] = [];
    seasonGive(g, a, (t) => said.push(t));
    expect([work(g).pts[0], a.gold, a.bag.st_fieldstone, bestAsk(g.s.market, 'st_fieldstone')!.qty]).toEqual([6, 1500 - 6 * base, undefined, 44]);
    expect(said[0]).toMatch(/fieldstone/i);
    expect(said[0]).toContain('6');
  });
});

describe("the season's work: over time", () => {
  /** Everything saved but the play data, after `hours` of catch-up of a new realm with a fixed clock and dice. */
  function run(hours: number): { g: Game; text: string } {
    let seed = 12345;
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1_797_000_000_000);
    const dice = vi.spyOn(Math, 'random').mockImplementation(() => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x80000000);
    try {
      const g = new Game(newGame('Wick', 7), WORLD_SEED);
      g.r = new RNG(7);
      g.sim.catchUp(hours * H);
      return { g, text: JSON.stringify(g.s, (k, v) => (k === 'tele' ? undefined : v)) };
    } finally {
      clock.mockRestore();
      dice.mockRestore();
    }
  }

  it('no player, 24 h of `catchUp`: every line at most 60%, stage 2, never 3. Same seed twice: same hash', () => {
    const a = run(24);
    const w = work(a.g);
    for (const p of seasonWork(a.g)!.pts) expect(p).toBeLessThanOrEqual(180 + 1e-6);
    expect(w.ready).toBe(2);
    expect(w.raised).toBeLessThanOrEqual(2);
    expect(a.g.s.ledger.goldOut.season).toBeGreaterThan(0);
    expect(run(24).text).toBe(a.text);
  }, 240_000);

  it('solo: during the festival the old work is fed; at its close the new one begins at 25% if `ok`, at 0 if not', () => {
    for (const ok of [true, false]) {
      const g = fresh();
      g.s.time = SEASON_LEN + 100;
      seasonWorkTick(g, false);
      expect([workIndex(g), work(g).idx]).toEqual([0, 0]);
      bag(g, 'log_pine', 3);
      expect(giveGoods(g, 'player', 'log_pine', 3)).toBe(3);
      g.s.season = { idx: 1, turns: 1, fest: { idx: 1, pts: ok ? 5000 : 10, by: {}, done: true, ok } };
      g.s.time = SEASON_LEN + FEST_LEN - 1;
      seasonWorkTick(g, false);
      expect(work(g).idx).toBe(0);
      g.s.time = SEASON_LEN + FEST_LEN;
      seasonWorkTick(g, false);
      const p = ok ? 75 : 0;
      expect(work(g)).toEqual({ idx: 1, at: g.now, pts: [p, p, p, p], ready: ok ? 1 : 0, raised: 0, chest: 0, next: g.now + 4 * H, lastRaise: 0 });
      expect([mySeasonWork(g).marks, g.chat.some((m) => m.text === SEASON_SAID.begun(seasonWorkDef(1), false, true))]).toEqual([0, ok]);
      expect(seasonWorkStories(g, g.now - 1)).toEqual([SEASON_SAID.story(seasonWorkDef(0), false)]);
      expect(seasonWorkStories(g, g.now)).toEqual([]);
    }
  });

  it('the turn waits for a crew at work, and one whose time is over ends before it', () => {
    const g = staged({ ready: 3, raised: 2, by: 'Mara' });
    g.s.time = 2 * SEASON_LEN + FEST_LEN - 100;
    beginRaising(g, ['a1'], g.now, g.now + 240);
    g.s.time += 100;
    seasonWorkTick(g, false);
    expect(work(g).idx).toBe(1);
    g.s.time += 200;
    seasonWorkTick(g, false);
    expect([work(g).idx, g.s.works!.crowns]).toEqual([2, [1]]);
    expect(seasonWorkStories(g, 0)).toEqual([SEASON_SAID.story(seasonWorkDef(1), true, 'Mara')]);
  });

  it('realm: at the turn, at 0, whatever the festival did; its coin is a sixth, 500 at most', () => {
    const cfg = harnessRealm();
    const world: RealmGameWorld = buildHarnessWorld(cfg);
    const g = new Game(harnessState('Probe', 7), 7, cfg, world);
    g.s.season = { idx: 1, turns: 1, fest: { idx: 1, pts: 5000, by: {}, done: true, ok: true } };
    g.s.time = SEASON_LEN - 1;
    seasonWorkTick(g, false);
    expect(work(g).idx).toBe(0);
    g.s.time = SEASON_LEN;
    seasonWorkTick(g, false);
    expect([work(g).idx, work(g).pts, work(g).ready, seasonWork(g)!.left]).toEqual([1, [0, 0, 0, 0], 0, undefined]);
    g.s.market.orders.length = 0;
    const a = hand(g, 5000 + 6000);
    a.bag = { log_pine: 40 };
    const share = SHARE_MIN + SHARE_SPAN * hash2(Number(a.id.slice(1)), 0, SHARE_SEED);
    seasonGive(g, a, null);
    expect([a.bag.log_pine, work(g).chest]).toEqual([37, Math.floor((6000 * share) / 6)]);
    const rich = hand(g, 1e7, 1);
    seasonGive(g, rich, null);
    expect(1e7 - rich.gold).toBeLessThanOrEqual(500);
    expect(1e7 - rich.gold).toBeGreaterThanOrEqual(490);
  }, 60_000);

  it('absent two days, and away for four seasons: no error, the work of the day stands, ribbons are kept', () => {
    const g = staged();
    addMarks(g, 'player', 30);
    g.sim.catchUp(48 * H);
    seasonWorkTick(g, false);
    expect(work(g).idx).toBe(workIndex(g));
    expect(mySeasonWork(g).ribbons).toEqual({ cinderwane: [1, 0] });
    g.s.time += 4 * SEASON_LEN;
    seasonWorkTick(g, false);
    g.sim.catchUp(4 * SEASON_LEN);
    seasonWorkTick(g, false);
    expect([work(g).idx, mySeasonWork(g).marks, mySeasonWork(g).ribbons]).toEqual([workIndex(g), 0, { cinderwane: [1, 0] }]);
  }, 240_000);

  it('goods in an hour before the turn, the page closed over it: the crown goes up with the turn, paid once', () => {
    // (the next raising by itself is three hours off: past the turn)
    const g = staged({ pts: [300, 300, 150, 200], ready: 2, raised: 1 });
    g.s.time = 2 * SEASON_LEN + FEST_LEN - H;
    Object.assign(work(g), { at: g.now, lastRaise: g.now - H, next: g.now + 3 * H });
    addMarks(g, 'player', 90);
    bag(g, 'log_pine', 20);
    giveGoods(g, 'player', 'log_pine', 20);
    expect([work(g).ready, work(g).raised, mySeasonWork(g).marks >= 100, mySeasonWork(g).ribbon]).toEqual([3, 1, true, 1]);
    const back = new Game(migrate(JSON.parse(saveJson(g.s))), WORLD_SEED);
    back.sim.catchUp(2 * H);
    expect([work(back).idx, back.s.works!.crowns]).toEqual([2, [1]]);
    expect(seasonWorkStories(back, 0)).toEqual([SEASON_SAID.story(seasonWorkDef(1), true, work(g).by)]);
    for (let i = 0; i < 3; i++) seasonWorkTick(back, false);
    expect([back.s.works!.crowns, mySeasonWork(back).ribbons]).toEqual([[1], { cinderwane: [1, 1] }]);
    expect(back.chat.filter((m) => m.text === SEASON_SAID.gilded('The Cinderwane'))).toHaveLength(1);
  }, 60_000);

  it('at the turn: what waits goes up at once with one line, a name down is paid once, a stage without its goods does not', () => {
    for (const realm of [false, true]) {
      const cfg = harnessRealm();
      const g = staged({ ready: 3, raised: 1, by: 'Mara' }, realm ? new Game(harnessState('Probe', 7), 7, cfg, buildHarnessWorld(cfg)) : fresh());
      const me = g.actor.ref;
      work(g).called = [me];
      addMarks(g, me, 95);
      g.s.time = 2 * SEASON_LEN + FEST_LEN;
      g.chat.length = 0;
      for (let i = 0; i < 3; i++) seasonWorkTick(g, false);
      const said = g.chat.map((m) => m.text);
      expect(said.filter((t) => t === SEASON_SAID.crowned(seasonWorkDef(1), 'Mara'))).toHaveLength(1);
      expect(said.filter((t) => t === SEASON_SAID.rope(0, 10))).toHaveLength(1);
      expect(said).not.toContain(SEASON_SAID.raised(seasonWorkDef(1), 2));
      expect([work(g).idx, work(g).called, g.s.works!.crowns, g.s.works!.own]).toEqual([2, undefined, [1], { idx: 1, marks: 105, ribbon: 2, ribbons: { cinderwane: [1, 1] } }]);
    }
    const none = staged({ ready: 2, raised: 2 });
    none.s.time = 2 * SEASON_LEN + FEST_LEN;
    none.chat.length = 0;
    seasonWorkTick(none, false);
    expect([work(none).idx, none.s.works!.crowns, none.chat.length]).toEqual([2, undefined, 1]);
  }, 60_000);

  it('at the turn with no stage ready: every name that was down has its marks and a word, one who left as they are back, once', () => {
    for (const realm of [false, true]) {
      const cfg = harnessRealm();
      const g = staged({ chest: 900 }, realm ? new Game(harnessState('Probe', 7), 7, cfg, buildHarnessWorld(cfg)) : fresh());
      const me = g.actor.ref;
      work(g).called = realm ? [me, 'p:9'] : [me];
      g.s.time = 2 * SEASON_LEN + FEST_LEN;
      g.chat.length = 0;
      for (let i = 0; i < 3; i++) seasonWorkTick(g, false);
      expect(g.chat.filter((m) => m.text === SEASON_SAID.called(10))).toHaveLength(1);
      expect([work(g).idx, work(g).called, g.s.works!.crowns, g.s.works!.own?.idx, g.s.works!.own?.marks]).toEqual([2, undefined, undefined, 1, 10]);
      // (the old work's marks, for one who is not there)
      expect(g.s.works!.owed).toEqual(realm ? [['p:9', 1, 10]] : undefined);
    }
  }, 60_000);

  it('save and load in the middle of a raising: the same work, and it ends the same way', () => {
    const g = staged({ pts: [200, 200, 200, 190], ready: 2, chest: 900 });
    bag(g, 'log_pine', 30);
    giveGoods(g, 'player', 'log_pine', 30);
    beginRaising(g, ['a1'], g.now, g.now + 240);
    g.s.time += 100;
    const back = new Game(migrate(JSON.parse(saveJson(g.s))), WORLD_SEED);
    expect(back.s.works).toEqual(g.s.works);
    expect(seasonWork(back)).toEqual(seasonWork(g));
    endRaising(g);
    endRaising(back);
    expect(back.s.works).toEqual(g.s.works);
    expect(mySeasonWork(back).ribbons).toEqual({ cinderwane: [1, 0] });
  });

  it('switched off: nothing is given, paid, begun or written', () => {
    const g = staged({ ready: 3, raised: 3, pts: [300, 300, 300, 100] });
    bag(g, 'log_pine', 3);
    const a = hand(g, 100_000);
    a.bag = { bar_copper: 20 };
    const before = JSON.stringify(g.s.works);
    SEASON_WORK.solo = false;
    try {
      g.s.time += SEASON_LEN;
      seasonWorkTick(g, false);
      seasonGive(g, a, null);
      addMarks(g, 'player', 200);
      endRaising(g);
      expect([giveGoods(g, 'player', 'log_pine', 3), giveSeason(g), payChest(g, a, 50), seasonXp(g, 'mining'), seasonWork(g), spareGoods(g)]).toEqual([0, 0, 0, 1, null, []]);
      expect([JSON.stringify(g.s.works), a.gold]).toEqual([before, 100_000]);
    } finally {
      SEASON_WORK.solo = true;
    }
  });
});

describe("the season's work: ribbons", () => {
  const ribbons = (g: Game) => mySeasonWork(g).ribbons.cinderwane;
  const crown = (g: Game) => {
    Object.assign(work(g), { ready: 3, raised: 2 });
    raiseNow(g);
  };

  it('100 marks then the crown, the crown then 100 marks: gilded each time, once', () => {
    const g = staged();
    addMarks(g, 'player', 24);
    expect(ribbons(g)).toBeUndefined();
    addMarks(g, 'player', 1);
    expect([mySeasonWork(g).ribbon, ribbons(g)]).toEqual([1, [1, 0]]);
    addMarks(g, 'player', 75);
    expect(mySeasonWork(g).ribbon).toBe(1);
    crown(g);
    addMarks(g, 'player', 50);
    seasonWorkTick(g, false);
    expect([mySeasonWork(g).ribbon, ribbons(g)]).toEqual([2, [1, 1]]);
    const late = staged();
    crown(late);
    addMarks(late, 'player', 99);
    expect(mySeasonWork(late).ribbon).toBe(1);
    addMarks(late, 'player', 1);
    addMarks(late, 'player', 100);
    expect([mySeasonWork(late).ribbon, ribbons(late)]).toEqual([2, [1, 1]]);
    expect(late.chat.filter((m) => m.text === SEASON_SAID.gilded('Cinderwane'))).toHaveLength(1);
  });

  it('100 marks then away over the crown and the turn: gilded on their return, once; a name down whose player is gone is paid then', () => {
    const g = staged();
    const b = second(g);
    addMarks(g, b.ref, 95);
    const saved = b.mine;
    g.removeActor(b.id);
    addMarks(g, b.ref, 4);
    addMarks(g, b.ref, 1);
    addMarks(g, 'a1', 10);
    expect(g.s.works!.owed).toEqual([[b.ref, 1, 5]]);
    crown(g);
    g.s.time += SEASON_LEN;
    seasonWorkTick(g, false);
    const back = second(g, 'Bryn', saved);
    seasonWorkTick(g, false);
    seasonWorkTick(g, false);
    expect(g.s.works!.owed).toBeUndefined();
    g.withActor(back, () => expect([mySeasonWork(g).marks, ribbons(g)]).toEqual([0, [1, 1]]));
    addMarks(g, back.ref, 30);
    g.withActor(back, () => expect([mySeasonWork(g).marks, mySeasonWork(g).ribbons]).toEqual([30, { cinderwane: [1, 1], greyrun: [1, 0] }]));
    expect(mySeasonWork(g).ribbons).toEqual({});
  });

  it('a crown raised during a catch-up gilds at the next live tick', () => {
    const g = staged({ ready: 3, raised: 2 });
    addMarks(g, 'player', 120);
    beginRaising(g, [], g.now, g.now + 240);
    g.s.time += 300;
    vi.spyOn(g.sim, 'isAway', 'get').mockReturnValue(true);
    endRaising(g);
    seasonWorkTick(g, true);
    expect([g.s.works!.crowns, mySeasonWork(g).ribbon]).toEqual([[1], 1]);
    vi.restoreAllMocks();
    seasonWorkTick(g, false);
    expect(mySeasonWork(g).ribbon).toBe(2);
  });
});
