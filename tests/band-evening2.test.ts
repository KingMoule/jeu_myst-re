// Company on the realm, whole (docs/design/realm-parties.md §1; ticket B3), the rest of band-evening.test.ts: for a named
// beast; the player falls and comes back, or does not; a mate falls; the player leaves.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MONSTER } from '../src/data/monsters';
import type { AgentState } from '../src/game/state';
import { evening, far, open, shut, type XY } from './band-stage';
import { whole } from './band-whole';

beforeEach(open);
afterEach(shut);

describe('company: a whole evening, for a named beast', () => {
  // (whether anybody has a reason to come that evening goes by the realm: 10 of 14 have somebody, 12 of 14 before Kilncraft;
  // in realm 9 a mate is struck down on the road to their own errand afterwards, and wakes with another)
  for (const seed of [11, 12]) whole('beast', seed);
});

describe('company: what comes in the middle of it', () => {
  /** Out with two, on the way. */
  const out = (n = 40) => {
    const e = evening(7, 'tally', 2, { n, clock: undefined, settle: 20, staged: true });
    // (each who comes is a quest's 'join a party')
    const acts = vi.spyOn(e.g, 'act');
    expect(e.all()).toBe(2);
    expect(acts.mock.calls.filter(([kind]) => kind === 'party')).toEqual([['party', 'join'], ['party', 'join']]);
    acts.mockRestore();
    e.run(10);
    return { ...e, folk: e.mates.map((m) => m.a) };
  };
  type Out = ReturnType<typeof out>;
  /** Nothing of the outing holds them: their own day again, on foot. */
  const free = (e: Out, ...who: AgentState[]) => {
    for (const a of who) expect([e.band.has(a), e.f.body(a)!.act], a.name).toEqual([false, 'trade']);
    const at = who.map((a): XY => [a.x, a.y]);
    e.run(20);
    who.forEach((a, i) => {
      expect(e.f.body(a)).toBeDefined();
      expect(far(a, at[i])).toBeLessThan(20 * 12);
    });
    expect(e.errors).toEqual([]);
  };

  it('the player falls half way through the twelve, wakes in the town and walks back: they waited there, and it goes on to twelve', () => {
    const e = evening(13, 'tally');
    const { g, mates, run } = e;
    expect(e.all()).toBe(2);
    e.walk(e.ground, 10);
    const count = () => g.p.town!.tally!.run!.n;
    expect(e.hunt(900, () => count() >= 5)).toBe(true);
    const was = count();
    g.playerDie('a boar');
    g.action = null;
    expect(far(g.p, e.ground)).toBeGreaterThan(100);
    run(20);
    const at = mates.map(({ a }): XY => [a.x, a.y]);
    expect(e.told().run!.mates.map((m) => m.doing)).toEqual(['waiting', 'waiting']);
    e.walk(at[0], 4);
    run(5);
    expect(e.told().run!.mates.map((m) => m.doing)).not.toContain('waiting');
    // (what was after them they fought off; nobody left the place)
    mates.forEach(({ a }, i) => expect(far(a, at[i])).toBeLessThan(20));
    expect(e.hunt(900, e.isDone)).toBe(true);
    expect([count() - was > 0, count()]).toEqual([true, 12]);
    run(30); // (an outing is remembered from three minutes together on: twelve can fall sooner than that)
    expect(e.op('bandPart')).toBe('ok');
    expect(e.told().end!.mates.map((m) => m.kept)).toEqual([1, 1]);
    for (const { books } of mates) (books.close(), expect([books.loose, books.books]).toEqual([[], []]), expect(Math.abs(books.off())).toBeLessThan(0.01));
    expect(Math.abs(e.coin())).toBeLessThan(0.01);
    expect(e.errors).toEqual([]);
  }, 120_000);

  it('one mate is struck down: they wake at home and are their own, the other goes on; the other logs off: it is over', () => {
    const e = out();
    const [a, b] = e.folk;
    const m = e.g.spawnLoose({ ...MONSTER[e.mob], behavior: undefined }, 20, e.g.p.x + 2, e.g.p.y);
    e.g.sim.hurtAgent(a.id, 1e9, m);
    e.run(5);
    expect([e.band.has(a), e.band.has(b), a.hp > 0]).toEqual([false, true, true]);
    // (his day is over; no fight holds him)
    m.dead = true;
    e.run(22);
    e.g.sim.setOnline(b, false);
    e.run(2);
    const { run, end } = e.told();
    expect([run, end!.mates.map((x) => x.fell), e.band.count.ended]).toEqual([null, [1, 0], { alone: 1 }]);
    e.g.sim.setOnline(b, true);
    e.run(30);
    expect([e.band.has(b), e.errors]).toEqual([false, []]);
  }, 60_000);

  it('the player is carried far away and does not come back: they stay where they are, then part, each on foot from there', () => {
    const e = out();
    const { g, band, folk } = e;
    const at = folk.map((a): XY => [a.x, a.y]);
    g.playerDie('a boar');
    // (home is a ride away)
    const [wx, wy] = [g.p.x + 300, g.p.y];
    const there = () => (([g.p.x, g.p.y] = [wx, wy]), false);
    there();
    e.run(200, there);
    expect(folk.map((a) => band.has(a))).toEqual([true, true]);
    folk.forEach((a, i) => expect(far(a, at[i])).toBeLessThan(12));
    e.run(45, () => there() || !folk.some((a) => band.has(a)));
    expect(band.count.ended).toEqual({ alone: 1 });
    free(e, ...folk);
  }, 60_000);

  it('the player leaves the realm: they are free in that same tick, and nothing of it is left', () => {
    const e = out();
    e.band.gone(e.g.actor.ref);
    expect(e.band.count.ended).toEqual({ left: 1 });
    free(e, ...e.folk);
  }, 60_000);
});
