// The season's work where players do what nobody planned (docs/design/works2.md 3.2 to 3.7): they die, leave, reload or go below
// with a rope in hand, give at odd moments, come back seasons later. Gold, goods and marks are neither lost nor doubled.
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { MAT } from '../src/data/items';
import { GILD_MARKS, LINE_FULL, RAISE_LEN, ROPE_MARKS, SEASON_GOODS, seasonGood, seasonWorkDef } from '../src/data/seasonwork';
import { charOf, refOf, type Actor } from '../src/game/actor';
import { enterDelve, leaveDelve } from '../src/game/dungeon';
import { forgetPlayer } from '../src/game/forget';
import { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { beginRaising, callCrew, raising, raisingTick, takeRope } from '../src/game/raising';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { migrate, saveJson } from '../src/game/save';
import type { SeasonWorkSave } from '../src/game/seasonsave';
import { FEST_LEN, SEASON_LEN } from '../src/game/seasons';
import { addMarks, giveSeason, giveSeasonGood, mySeasonWork, payChest, seasonWorkTick, workIndex } from '../src/game/seasonwork';
import type { AgentState } from '../src/game/state';
import { ensureWorks } from '../src/game/works';
import { seasonSite } from '../src/game/worksite';
import { SEED, as, fresh, second } from './s33b-kit';

const H = 3600;
const work = (g: Game) => g.s.works!.season!;
/** `over` on a work of index `idx`, the clock past the festival before it. */
function staged(over: Partial<SeasonWorkSave> = {}, g = fresh()): Game {
  const idx = over.idx ?? 1;
  g.s.time = idx * SEASON_LEN + FEST_LEN + 100;
  ensureWorks(g.s).season = { idx, at: g.now, pts: [0, 0, 0, 0], ready: 0, raised: 0, chest: 0, next: g.now + 4 * H, lastRaise: 0, ...over };
  return g;
}
/** The same on a big realm. */
function realm(over: Partial<SeasonWorkSave> = {}): Game {
  const cfg = harnessRealm();
  return staged(over, new Game(harnessState('Probe', 7), 7, cfg, buildHarnessWorld(cfg)));
}
const toSite = (g: Game, a: Actor = g.actor) => {
  const s = seasonSite(g)!;
  Object.assign(charOf(g, a), { x: s.x + 0.5, y: s.y + 3.5 });
};
const marks = (g: Game, a: Actor = g.actor) => as(g, a, () => mySeasonWork(g).marks);
const again = (g: Game) => new Game(migrate(JSON.parse(saveJson(g.s))), SEED);
/** The hooks of the board's tick, until the raising is over. */
const over = (g: Game) => {
  g.s.time = work(g).raise!.until + 1;
  seasonWorkTick(g, false);
  raisingTick(g, false);
};

describe('a rope in hand', () => {
  for (const [name, make] of [['solo', staged], ['realm', realm]] as const) {
    it(`${name}: one who dies on it, far off as they wake, has its marks once, and loses to death alone`, () => {
      const g = make({ pts: [100, 100, 100, 100], ready: 1 });
      const b = second(g);
      for (const a of [g.actor, b]) toSite(g, a);
      beginRaising(g, [], g.now, g.now + RAISE_LEN);
      for (const a of [g.actor, b]) expect(as(g, a, () => takeRope(g))).toBe('ok');
      as(g, b, () => {
        g.p.gold = 1000;
        g.playerDie('a boar');
      });
      expect(charOf(g, b).gold).toBe(900);
      as(g, b, () => expect(takeRope(g)).not.toBe('ok'));
      over(g);
      expect(work(g).raise).toBeUndefined();
      for (let i = 0; i < 3; i++) (g.s.time += 5), seasonWorkTick(g, false), raisingTick(g, false);
      expect([marks(g), marks(g, b), work(g).raised]).toEqual([ROPE_MARKS, ROPE_MARKS, 1]);
      expect(charOf(g, b).gold).toBe(900);
    });

    it(`${name}: one who leaves holding it and is back during it, or after it, or after the next season, has its marks once`, () => {
      for (const when of ['during', 'after', 'seasons later'] as const) {
        const g = make({ pts: [100, 100, 100, 100], ready: 1 });
        const b = second(g);
        toSite(g, b);
        beginRaising(g, [], g.now, g.now + RAISE_LEN);
        expect(as(g, b, () => takeRope(g))).toBe('ok');
        const ch = charOf(g, b);
        const mine = b.mine;
        g.removeActor(b.id);
        const back = () => g.addActor(b.id, b.ref, ch, mine);
        let c: Actor | undefined;
        if (when === 'during') {
          c = back();
          toSite(g, c);
          expect(as(g, c, () => takeRope(g))).toBe('had');
        }
        over(g);
        const idx = work(g).idx;
        if (when === 'seasons later') {
          g.s.time += 2 * SEASON_LEN;
          seasonWorkTick(g, false);
          expect(work(g).idx).toBe(idx + 2);
        }
        c ??= back();
        for (let i = 0; i < 3; i++) (g.s.time += 5), seasonWorkTick(g, false), raisingTick(g, false);
        const own = c.mine.works?.own;
        expect(own, when).toMatchObject({ idx, marks: ROPE_MARKS });
        expect(g.s.works!.owed, when).toBeUndefined();
      }
    });
  }

  it('solo: the page closed on it, back during it, past its end or past the turn: paid once, the stage up, the crown not lost', () => {
    for (const away of [60, RAISE_LEN + 60, SEASON_LEN]) {
      const g = staged({ pts: [300, 300, 300, 300], ready: 3, raised: 2 });
      toSite(g);
      addMarks(g, refOf(g), GILD_MARKS - ROPE_MARKS);
      expect(callCrew(g)).toBe('ok');
      expect(takeRope(g)).toBe('ok');
      let h = again(g);
      h.sim.catchUp(away);
      if (away === 60) over(h);
      h = again(h);
      seasonWorkTick(h, false);
      const own = h.s.works!.own!;
      expect([own.marks, own.ribbon], `${away}`).toEqual([GILD_MARKS, 2]);
      expect(own.ribbons[seasonWorkDef(1).season], `${away}`).toEqual([1, 1]);
      expect(h.s.works!.crowns, `${away}`).toEqual([1]);
    }
  }, 60_000);

  it('solo: a raising that falls due, or ends, while the player is down the Hollow Stair', () => {
    const g = staged({ pts: [100, 100, 100, 100], ready: 1 });
    toSite(g);
    expect(callCrew(g)).toBe('ok');
    expect(takeRope(g)).toBe('ok');
    const until = raising(g)!.until;
    enterDelve(g, 1);
    expect(g.delve).toBeTruthy();
    g.s.time = until - 5;
    for (let i = 0; i < 15 * 12; i++) (g.p.hp = g.stats.maxHp), g.update(1 / 15);
    expect([work(g).raise, work(g).raised, g.s.works!.own?.marks]).toEqual([undefined, 1, ROPE_MARKS]);
    // the next, begun while they are below
    Object.assign(work(g), { pts: [200, 200, 200, 200], ready: 2, next: g.now + 5 });
    for (let i = 0; i < 15 * 12; i++) (g.p.hp = g.stats.maxHp), g.update(1 / 15);
    expect(work(g).raise).toBeTruthy();
    leaveDelve(g, 'stairs');
    toSite(g);
    expect(takeRope(g)).toBe('ok');
  });
});

describe('gold and goods', () => {
  it('a thousand gifts at odd amounts, at full lines, in a raising and over a turn: what leaves the bags is on the lines, and in the marks, and the chest is what was paid', () => {
    const r = new RNG(99);
    const g = staged();
    toSite(g);
    const a = g.s.agents[0] as AgentState;
    let refused = 0;
    let given = 0;
    for (let i = 0; i < 1000; i++) {
      const good = SEASON_GOODS[r.int(0, SEASON_GOODS.length - 1)];
      const mat = good.id;
      if (r.chance(0.7)) addMat(g.p.inv, mat, r.int(1, 30));
      if (r.chance(0.1)) g.s.time += r.range(60, 8 * H);
      if (r.chance(0.02)) g.s.time = (work(g).idx + 1) * SEASON_LEN + FEST_LEN + 1;
      if (r.chance(0.05) && !work(g).raise) beginRaising(g, [], g.now, g.now + RAISE_LEN), takeRope(g);
      seasonWorkTick(g, false);
      raisingTick(g, false);
      const before = SEASON_GOODS.map((x) => countMat(g.p.inv, x.id));
      const m0 = marks(g);
      const gold = g.p.gold;
      const idx = work(g).idx;
      const n = [1, 7, 1e9, 0, -3, NaN, 2.7][r.int(0, 6)];
      const got = r.chance(0.2) ? giveSeason(g) : giveSeasonGood(g, mat, n) * seasonGood(mat)!.pts;
      const left = SEASON_GOODS.reduce((t, x, k) => {
        const d = before[k] - countMat(g.p.inv, x.id);
        expect(d).toBeGreaterThanOrEqual(0);
        return t + d * x.pts;
      }, 0);
      expect(left).toBe(got);
      if (!got) refused++;
      else given += got;
      expect(work(g).idx).toBe(idx);
      expect(marks(g) - m0).toBeCloseTo(got, 6);
      expect(g.p.gold).toBe(gold);
      for (const p of work(g).pts) expect(p >= 0 && p <= LINE_FULL).toBe(true);
      expect(work(g).ready >= work(g).raised && work(g).raised <= 3).toBe(true);
      const [purse, chest, led] = [(a.gold = r.range(0, 90)), work(g).chest, g.s.ledger.goldOut.season ?? 0];
      const paid = payChest(g, a, r.range(-5, 60));
      expect([a.gold + paid, work(g).chest - paid]).toEqual([expect.closeTo(purse, 6), chest]);
      expect((g.s.ledger.goldOut.season ?? 0) - led).toBeCloseTo(paid, 6);
    }
    expect(refused).toBeGreaterThan(100);
    expect(given).toBeGreaterThan(1000);
  });

  it('a gift while the turn waits for a crew at work: on the old work, and its marks with it', () => {
    const g = staged({ pts: [100, 100, 100, 100], ready: 1 });
    toSite(g);
    g.s.time = 2 * SEASON_LEN + FEST_LEN - 60;
    beginRaising(g, [], g.now, g.now + RAISE_LEN);
    expect(takeRope(g)).toBe('ok');
    g.s.time += 120;
    seasonWorkTick(g, false);
    expect([workIndex(g), work(g).idx]).toEqual([2, 1]);
    const good = SEASON_GOODS.find((x) => seasonWorkDef(1).lines.includes(x.line) && x.pts === 1) ?? SEASON_GOODS.find((x) => seasonWorkDef(1).lines.includes(x.line))!;
    addMat(g.p.inv, good.id, 10);
    const k = giveSeasonGood(g, good.id, 10);
    expect(k).toBe(10);
    g.s.time += RAISE_LEN;
    seasonWorkTick(g, false);
    raisingTick(g, false);
    expect(work(g).idx).toBe(2);
    expect(g.s.works!.own).toMatchObject({ idx: 1, marks: ROPE_MARKS + 10 * good.pts });
    expect(marks(g)).toBe(0);
  });

  it('a good that is no good of the work, or none at all, is refused and stays', () => {
    const g = staged();
    toSite(g);
    for (const mat of ['nothing', '', '__proto__', 'constructor', 'toString', Object.keys(MAT).find((m) => !seasonGood(m))!]) {
      expect(() => expect(giveSeasonGood(g, mat, 3)).toBe(0), mat).not.toThrow();
    }
    expect(work(g).pts).toEqual([0, 0, 0, 0]);
  });
});

describe('marks that wait', () => {
  it('owed from two works, back during a third already helped: oldest first, a ribbon for each, none of the newest lost', () => {
    const g = staged();
    const b = second(g);
    const ch = charOf(g, b);
    const mine = b.mine;
    g.removeActor(b.id);
    g.s.works!.owed = [[b.ref, 2, 30], [b.ref, 1, 30], ['p:Other', 1, 10]];
    Object.assign(work(g), { idx: 3 });
    g.s.time = 3 * SEASON_LEN + FEST_LEN + 100;
    const c = g.addActor(b.id, b.ref, ch, mine);
    addMarks(g, c.ref, 7);
    seasonWorkTick(g, false);
    const at = as(g, c, () => mySeasonWork(g));
    expect(at.marks).toBe(7);
    expect(Object.values(at.ribbons).reduce((n, x) => n + x[0], 0)).toBe(2);
    expect(g.s.works!.owed).toEqual([['p:Other', 1, 10]]);
  });

  it('a character deleted from the realm: what it was owed goes whole, the others\' rows stand', () => {
    const g = staged();
    for (const ref of ['p:Gone', 'p:Here']) addMarks(g, ref, 10);
    forgetPlayer(g, 'p:Gone');
    expect(g.s.works!.owed).toEqual([['p:Here', 1, 10]]);
    forgetPlayer(g, 'p:Here');
    expect(g.s.works!.owed).toBeUndefined();
  });

  it('a character deleted with a rope in hand: the raising ends for the others', () => {
    const g = staged({ ready: 1 });
    beginRaising(g, [], g.now, g.now + RAISE_LEN);
    raising(g)!.ropes.push('p:Gone', refOf(g));
    forgetPlayer(g, 'p:Gone');
    over(g);
    expect([marks(g), g.s.works!.owed, work(g).raised]).toEqual([ROPE_MARKS, undefined, 1]);
  });
});
