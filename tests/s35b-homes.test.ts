// S3.5b: a croft each on the one plot of ground (docs/design/server-s3.md "Build plan S3.5b"): two players and a keeper on the solo map.
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { charOf, mine, type Actor } from '../src/game/actor';
import type { Game } from '../src/game/game';
import { GOALS } from '../src/game/goals';
import { AWAY_MAX, HOME_REF, applyHomestead, build, claimCroft, croftGuest, crofterJoins, homeLevel, homeRuntime, homeVisitAct, homestead, homesteadCoarse, homesteadSimTick, hostOf, mountedTrophies, pickHost, stallSale, stockStall, storeAll, takeMat } from '../src/game/homestead';
import { addMat } from '../src/game/inventory';
import { setOnShelf, shelfOf } from '../src/game/lore';
import { CROFTWALK_REF, croftWalkRuntime, holdStallLooker, stallBarterers, stallStop } from '../src/game/croftguests';
import type { AgentState } from '../src/game/state';
import { TOWN_X, TOWN_Y } from '../src/game/world';
import { ADMIRE_COARSE_EVERY, DECORS } from '../src/data/homestead';
import { CURIO_IDS } from '../src/data/lore';
import { as, heard, withKeeper } from './s33b-kit';
import { drift, inRealm } from './s34-kit';

const CROP = 'crop_hearthroot';
const both = (g: Game, list: Actor[], fn: (a: Actor) => void) => list.forEach((a) => as(g, a, () => fn(a)));

/** Two players at the croft with gold and goods, nobody online but the first adventurer (rich, fond of the crop), at the gate. */
function yard() {
  const k = withKeeper();
  const { g, a, b } = k;
  const c = g.world.croft!;
  both(g, [a, b], () => {
    g.p.x = c.bx + 4.5;
    g.p.y = c.by + 4.5;
    g.p.gold = 60_000;
    g.p.inv = g.p.inv.map(() => null);
  });
  for (const x of g.s.agents) x.online = false;
  const w = g.s.agents[0];
  Object.assign(w, { online: true, hp: 50, gold: 5000, x: c.gx + 0.5, y: c.gy + 3, task: { kind: 'idle', until: 1e12 } });
  w.beliefs[CROP] = 50;
  return { ...k, w, c };
}
const claimed = () => {
  const y = yard();
  both(y.g, [y.a, y.b], () => expect(claimCroft(y.g)).toBe(true));
  return y;
};
const stock = (g: Game, n = 40, price = 2) => {
  addMat(g.p.inv, CROP, n);
  expect(stockStall(g, CROP)).toBeGreaterThan(0);
  Object.assign(homestead(g)!.stall!, { n, price });
};
/** The crofts' part of a realm phase, `n` times, the stall's look due each time. */
const ticks = (g: Game, owners: Actor[], n: number) => {
  for (let i = 0; i < n; i++) {
    both(g, owners, () => (homeRuntime(g).stallAt = 0));
    inRealm(g, () => homesteadSimTick(g));
  }
};

/** `fn` with the stray reads from the croft's files collected. */
function strays(g: Game, fn: () => void): string[] {
  const bad: string[] = [];
  g.onStray = () => {
    const st = new Error().stack ?? '';
    if (/game[\\/](homestead|croftguests|lore)\.ts/.test(st)) bad.push(st);
  };
  try {
    fn();
  } finally {
    g.onStray = null;
  }
  return bad;
}

describe('a croft each', () => {
  it('one claims, builds and stores: the other has none of it; both can have one, each their own', () => {
    const { g, a, b } = yard();
    as(g, a, () => {
      expect(claimCroft(g)).toBe(true);
      for (const id of ['log_pine', 'log_ash', 'ore_copper', 'ore_iron', 'block_field']) addMat(g.p.inv, id, 60);
      build(g, 'storehouse');
      storeAll(g);
    });
    expect(a.mine.homestead).toBeDefined();
    expect(b.mine.homestead).toBeUndefined();
    const was = JSON.stringify(a.mine.homestead);
    as(g, b, () => {
      expect([homestead(g), homeLevel(mine(g)), build(g, 'cottage'), storeAll(g), takeMat(g, 'log_pine', 1)]).toEqual([undefined, 0, false, 0, 0]);
      const gold = g.p.gold;
      expect(claimCroft(g)).toBe(true);
      expect(g.p.gold).toBeLessThan(gold);
      expect(claimCroft(g)).toBe(false);
      addMat(g.p.inv, 'hide', 5);
      storeAll(g);
      expect(takeMat(g, 'log_pine', 1)).toBe(0);
    });
    expect(JSON.stringify(a.mine.homestead)).toBe(was);
    expect(a.mine.homestead).not.toBe(b.mine.homestead);
  });

  it("the wall and the shelf are the owner's: a trophy of one's own finds, the xp of one's own wall, a curio on one's own shelf", () => {
    const { g, a, b } = claimed();
    both(g, [a, b], () => (homestead(g)!.lv.trophywall = 2));
    a.mine.places = { ...(a.mine.places ?? { v: 1 }), found: ['gw_den'] } as never;
    const wall = (x: Actor) => as(g, x, () => mountedTrophies(g.s, mine(g)).map((t) => t.id));
    expect(wall(a)).toContain('tusk');
    expect(wall(b)).not.toContain('tusk');
    const gain = (x: Actor) => as(g, x, () => applyHomestead({ xpGain: 0 } as never, g.s, mine(g)).xpGain);
    expect(gain(a)).toBeGreaterThan(gain(b));
    as(g, a, () => {
      addMat(g.p.inv, CURIO_IDS[0], 1);
      expect(setOnShelf(g, CURIO_IDS[0])).toBeTruthy();
    });
    expect([shelfOf(a.mine), shelfOf(b.mine)]).toEqual([[CURIO_IDS[0]], []]);
  });

  it("the croft's goals are checked on one's own croft", () => {
    const { g, a, b } = yard();
    as(g, a, () => claimCroft(g));
    const claim = GOALS.find((x) => x.id === 'claim')!;
    const met = (x: Actor) => as(g, x, () => claim.check(g));
    expect([met(a), met(b)]).toEqual([true, false]);
  });
});

describe('the crofts in a realm phase', () => {
  it("each stall sells for its owner: gold to them alone, told to them alone, no coin made, no stray read", () => {
    const { g, a, b, w } = claimed();
    both(g, [a, b], () => stock(g));
    const before = [charOf(g, a).gold, charOf(g, b).gold, w.gold];
    const d0 = drift(g);
    const said = heard(g);
    b.mine.homestead!.stall!.price = 1e6; // (nobody wants b's)
    expect(strays(g, () => ticks(g, [a, b], 30))).toEqual([]);
    const sold = 40 - (a.mine.homestead!.stall?.n ?? 0);
    expect(sold).toBeGreaterThan(0);
    expect(b.mine.homestead!.stall!.n).toBe(40);
    expect(charOf(g, a).gold - before[0]).toBeCloseTo(before[2] - w.gold, 6);
    expect(charOf(g, b).gold).toBe(before[1]);
    expect(drift(g)).toBeCloseTo(d0, 6);
    const lines = said.filter((x) => /at your gate stall/.test(x.text));
    expect(lines.length).toBeGreaterThan(0);
    expect(new Set(lines.map((x) => x.ref))).toEqual(new Set([a.ref]));
    expect(g.keeper!.mine).toEqual({});
  });

  it('a player with no croft can sell nothing of another\'s: stallSale as them is 0', () => {
    const { g, a, b, w } = yard();
    as(g, a, () => (claimCroft(g), stock(g)));
    expect(as(g, b, () => stallSale(g, w, new RNG(1), true))).toBe(0);
    expect(a.mine.homestead!.stall!.n).toBe(40);
  });

  it('an adventurer looks in on one player, the one they are fondest of; the visit counts there alone, and ends if that player leaves', () => {
    const { g, a, b, w } = claimed();
    both(g, [a, b], () => (homestead(g)!.lv.cottage = 1));
    expect(pickHost(g, w)).toBe(a); // (a tie: who joined first)
    w.bonds = { ...w.bonds, [b.ref]: 60 };
    expect(pickHost(g, w)).toBe(b);
    as(g, b, () => (homeRuntime(g).nextAt = 0));
    as(g, a, () => (homeRuntime(g).nextAt = 1e12));
    Object.assign(w, { task: { kind: 'idle', until: 0 }, x: TOWN_X + 0.5, y: TOWN_Y + 3.5 });
    const art = (g.sim as unknown as { runtime(x: AgentState): { path: [number, number][]; think: number } }).runtime(w);
    const bad = strays(g, () => {
      for (let i = 0; i < 60 && w.task.ref !== HOME_REF; i++) {
        as(g, b, () => (homeRuntime(g).nextAt = 0));
        inRealm(g, () => homesteadSimTick(g));
      }
      expect(w.task.ref).toBe(HOME_REF);
      expect(hostOf(g, w)).toBe(b);
      const c = g.world.croft!;
      Object.assign(w, { x: c.gx + 0.5, y: c.gy - 1.5 });
      for (let i = 0; i < 20 && !b.mine.homestead!.visits; i++) {
        art.path = [];
        art.think = 0;
        inRealm(g, () => homeVisitAct(g, w));
      }
    });
    expect(bad).toEqual([]);
    expect([a.mine.homestead!.visits, b.mine.homestead!.visits]).toEqual([0, 1]);
    g.removeActor(b.id);
    expect(hostOf(g, w)).toBeUndefined();
    w.task = { kind: 'idle', ref: HOME_REF, until: 1e12 };
    inRealm(g, () => homeVisitAct(g, w));
    expect(w.task.until).toBe(0);
    expect(a.mine.homestead!.visits).toBe(0);
  });

  it("a looker at one's stall barters with that owner alone, and one's guest for the night is no one else's", () => {
    const { g, a, b, w } = claimed();
    const { walks } = croftWalkRuntime(g);
    w.task = { kind: 'idle', ref: CROFTWALK_REF, until: 1e12 };
    walks.set(w.id, { kind: 'stall', phase: 'look', at: 0, linger: 1e9, farmFor: 0, host: b.ref });
    expect([a, b].map((x) => as(g, x, () => [stallBarterers(g).length, holdStallLooker(g, w)]))).toEqual([[0, false], [1, true]]);
    as(g, b, () => (homeRuntime(g).guest = { id: w.id, until: 1e9 }));
    expect([a, b].map((x) => as(g, x, () => croftGuest(g)?.id))).toEqual([undefined, w.id]);
  });

  it('with nobody who has a croft: nothing happens, no guest stops at the stall', () => {
    const { g, w } = yard();
    const rng = g.sim.r.state;
    expect(strays(g, () => inRealm(g, () => (homesteadSimTick(g), homesteadCoarse(g, 9000), expect(stallStop(g, w)).toBe(false))))).toEqual([]);
    expect(g.sim.r.state).toBe(rng);
  });
});

describe('the time without them', () => {
  const back = (hours: number, left = true) => {
    const { g, b, w } = claimed();
    as(g, b, () => stock(g, 99, 1));
    const world = JSON.parse(JSON.stringify(b.mine));
    const ch = charOf(g, b);
    g.removeActor(b.id);
    if (left) world.homestead.left = g.now;
    g.s.time += hours * 3600;
    for (const x of g.s.agents) (x.gold = 5000), (x.beliefs[CROP] = 50);
    const purses = () => g.s.agents.reduce((n, x) => n + x.gold, 0);
    const p0 = purses();
    const gold = ch.gold;
    const n = g.addActor(b.id, b.ref, ch, world);
    return { g, n, w, sold: 99 - (n.mine.homestead!.stall?.n ?? 0), took: p0 - purses(), got: charOf(g, n).gold - gold };
  };
  it('counted once at the join, paid by the adventurers, told at the first tick; `left` is gone from the live croft', () => {
    const { g, n, sold, took, got } = back(6);
    expect(sold).toBeGreaterThan(0);
    expect(got).toBeCloseTo(took, 6);
    expect(got).toBeGreaterThan(0);
    expect(n.mine.homestead!.left).toBeUndefined();
    const stall = JSON.stringify(n.mine.homestead!.stall);
    as(g, n, () => crofterJoins(g));
    expect(JSON.stringify(n.mine.homestead!.stall)).toBe(stall);
    for (const x of g.s.agents) x.online = false;
    const said = heard(g);
    inRealm(g, () => homesteadSimTick(g));
    inRealm(g, () => homesteadSimTick(g));
    expect(said.filter((x) => /passers-by bought/.test(x.text)).map((x) => x.ref)).toEqual([n.ref]);
  });
  it('no `left`, or a clock behind it (an older realm save brought back): nothing is counted', () => {
    expect(back(6, false).sold).toBe(0);
    expect(back(-6).sold).toBe(0);
  });
  it('a year away counts as a day', () => {
    const { g, b } = claimed();
    as(g, b, () => {
      const rt = homeRuntime(g);
      homestead(g)!.left = g.now - 365 * 86400;
      const was = rt.admireCoarse;
      const h = homestead(g)!;
      h.lv = {};
      h.decor = [DECORS[0].id];
      crofterJoins(g);
      expect(h.left).toBeUndefined();
      expect(AWAY_MAX).toBe(86400);
      expect(rt.admireCoarse - was).toBeLessThanOrEqual(AWAY_MAX);
      expect(h.admired).toBe(AWAY_MAX / ADMIRE_COARSE_EVERY);
    });
  });
});
