// The first lands' second night (docs/design/first-lands.md §4, ticket N): `q_one_gold_down` from its offer to its claim, by two
// players on the server's realm (tests/landkit.ts), with everything that can go wrong on the way.
import { describe, expect, it, vi } from 'vitest';
import { QUEST } from '../src/data/quests';
import { landCard } from '../src/game/firstlands';
import { hutBoard, hutLit, hutMark } from '../src/game/firstlands/hut';
import { laidOn } from '../src/game/works';
import { type Hand, begin, both, bryn, claims, hour, realm, restart, steps, tick, wick } from './landkit';

// (one drawn world for every host of this file: making its chunks is most of a boot's time)
vi.mock('../src/game/realm/bigworld', async (load) => {
  const real = await load<typeof import('../src/game/realm/bigworld')>();
  const made = new Map<string, InstanceType<typeof real.BigWorld>>();
  const BigWorld = new Proxy(real.BigWorld, {
    construct(T, [plan, cfg]: ConstructorParameters<typeof real.BigWorld>) {
      const key = JSON.stringify([plan.state(), cfg?.seed]);
      if (!made.has(key)) made.set(key, new T(plan, cfg));
      return made.get(key)!;
    },
  });
  return { ...real, BigWorld };
});
realm('hm-qhut-');

const id = 'q_one_gold_down';
const REACH = 200;
const mark = (h: Hand) => h.me(hutMark);
const hut = (h: Hand, act: string) => h.land('fl_hut', act);
const refused = (msg: RegExp) => ({ err: 'refused', msg: expect.stringMatching(msg) });

describe('played whole, by two', () => {
  it('Down, One Gold', async () => {
    begin(id);
    const board = wick.me(hutBoard);
    for (const h of both) h.me((g) => void (g.p.gold = 100));

    // 1: nothing goes under BACK that is not OUT, and no gold, no mark
    expect(hut(wick, 'back')).toEqual(refused(/not under OUT/));
    wick.me((g) => void (g.p.gold = 0));
    expect(hut(wick, 'out')).toEqual(refused(/toll is 1 gold/));
    steps(id, 0, 0);
    wick.me((g) => void (g.p.gold = 100));
    for (const h of both) expect([hut(h, 'out').err, h.me((g) => g.p.gold)]).toEqual([null, 99]);
    steps(id, 1, 1);

    // 2: Wick dies after three wolves. The line is through the mark, and the three stay his.
    expect(wick.hunt('wolf', 3, 'fl_hut', REACH)).toBe(3);
    expect(mark(wick)).toEqual({ at: 'out', kills: 3 });
    wick.me((g) => g.playerDie('a wolf'));
    expect([mark(wick).at, mark(bryn).at]).toEqual(['struck', 'out']);
    expect(wick.hunt('wolf', 4, 'fl_hut', REACH)).toBe(4);
    steps(id, 1, 1);
    expect(wick.hunt('wolf', 1, 'fl_hut', REACH)).toBe(1);
    steps(id, 2, 1);

    // the realm goes down and comes up in the middle: marks, counts and the board are kept
    await restart();
    steps(id, 2, 1);
    expect([mark(wick).at, mark(bryn).at]).toEqual(['struck', 'out']);
    expect(wick.me(hutBoard)).toEqual({ out: board.out + 2, back: board.back });
    expect(bryn.hunt('wolf', 8, 'fl_hut', REACH)).toBe(8);

    // 3: bandits or snagroots. Eight of one, whatever there was of the other.
    expect(wick.hunt('snagroot', 2, 'fl_hut', REACH)).toBe(2);
    expect(wick.hunt('bandit', 5, 'fl_hut', REACH)).toBe(5);
    const mix = wick.s(id);
    if (mix === 2) wick.hunt('bandit', 3, 'fl_hut', REACH);
    expect(bryn.hunt('snagroot', 8, 'fl_hut', REACH)).toBe(8);
    steps(id, 3, 3);

    // 4: a struck mark cannot come back, and a new one wants its own five, brought down since
    expect(hut(wick, 'back')).toEqual(refused(/line through/));
    expect(hut(wick, 'out').err).toBeNull();
    expect(hut(wick, 'back')).toEqual(refused(/^0 of 5/));
    expect(wick.hunt('wolf', 4, 'fl_hut', REACH)).toBe(4);
    expect(hut(wick, 'back')).toEqual(refused(/^4 of 5/));
    expect(wick.hunt('wolf', 1, 'fl_hut', REACH)).toBe(1);
    for (const h of both) expect(hut(h, 'back').err).toBeNull();
    steps(id, 4, 4);
    expect(wick.me(hutBoard)).toEqual({ out: board.out + 3, back: board.back + 2 });

    // 5: the stone, for one; the parcel, for the other (its road is walked in tests/questtown2.test.ts)
    wick.by('gate_wardens');
    const yard = wick.me((g) => g.world.stations.find((s) => s.id === 'yard')!);
    wick.put(yard.x + 0.5, yard.y + 0.5);
    tick();
    wick.give('blk_field', 6);
    const laid = wick.me((g) => laidOn(g.s, 'wk_brindle_way'));
    expect([wick.op('deliverBlocks', 'wk_brindle_way', 6).err, wick.has('blk_field')]).toEqual([null, 0]);
    expect(wick.me((g) => laidOn(g.s, 'wk_brindle_way'))).toBeGreaterThanOrEqual(laid);
    bryn.me((g) => g.act('haul', 'hollin_cross'));
    steps(id, 5, 5);

    // 6: by day it is refused and costs nothing; at night without a taper too
    hour('Day', 1);
    for (const h of both) h.give('gift_taper', 1);
    expect([hut(wick, 'taper'), wick.has('gift_taper')]).toEqual([refused(/Night is in \d+ min/), 1]);
    hour('Night', 1);
    wick.me((g) => void g.p.inv.fill(null));
    expect(hut(wick, 'taper')).toEqual(refused(/no Tallow Taper/));
    wick.give('gift_taper', 2);
    // (set aside, the quest has no row on the card: it would burn the taper and count for nothing)
    wick.me((g) => void (g.p.quests!.a[id].x = 1));
    expect(wick.me((g) => landCard(g, 'fl_hut')!.acts.map((r) => r.act))).not.toContain('taper');
    wick.me((g) => void delete g.p.quests!.a[id].x);
    expect([hut(wick, 'taper').err, wick.has('gift_taper')]).toEqual([null, 1]);
    steps(id, 6, 5);
    // (the light is there for whoever lit it, and is not lit twice)
    expect([hut(wick, 'taper').err, wick.has('gift_taper')]).toEqual(['refused', 1]);
    expect([hut(bryn, 'taper').err, bryn.has('gift_taper')]).toEqual([null, 0]);
    steps(id, 6, 6);

    // 7: the same Night for one; the Night ran out for the other, and another does
    expect(wick.press('gate_wardens', id)).toBeNull();
    hour('Day', 2);
    bryn.by('gate_wardens');
    expect(bryn.op('questHandOver', id).err).not.toBeNull();
    steps(id, 7, 6);
    await restart();
    hour('Night', 4);
    expect(bryn.press('gate_wardens', id)).toBeNull();
    claims(id);
    expect(wick.me((g) => landCard(g, 'fl_hut')!.acts.length)).toBe(2);
    // (the light they set there stays, the quest done)
    expect(both.map((h) => h.me(hutLit))).toEqual([true, true]);
  }, 120_000);

  it('a mark put out before the quest, or brought back too soon, shuts no door', () => {
    for (const h of both) h.me((g) => void (g.p.gold = 100));
    begin(id);
    // the step is taken again from the first: out, then BACK while the quest still counts the wolves
    wick.me((g) => {
      delete g.p.quests!.a[id];
      g.p.gold = 100;
    });
    expect(hut(wick, 'out').err).toBeNull();
    expect(wick.press('gate_wardens', id)).toBeNull();
    expect(wick.s(id)).toBe(0);
    expect(hut(wick, 'out').err).toBeNull(); // (it asks for one of its own)
    expect(wick.s(id)).toBe(1);
    expect(wick.hunt('wolf', 5, 'fl_hut', REACH)).toBe(5);
    expect(hut(wick, 'back').err).toBeNull();
    expect(hut(wick, 'out')).toEqual(refused(/tomorrow/));
    expect(wick.s(id)).toBe(1);
    wick.me((g) => void (g.p.quests!.a[id] = { ...g.p.quests!.a[id], s: 3, c: 0 }));
    // step 4 came round the same day: the board takes a gold again
    expect(hut(wick, 'out').err).toBeNull();
    expect(wick.hunt('wolf', 5, 'fl_hut', REACH)).toBe(5);
    expect(hut(wick, 'back').err).toBeNull();
    expect(wick.s(id)).toBe(4);
  }, 60_000);

  it('says the levels of its ground and what a death costs', () => {
    expect(QUEST[id].gloss!.join(' ')).toMatch(/[Ss]truck through.*still count/);
  });
});
