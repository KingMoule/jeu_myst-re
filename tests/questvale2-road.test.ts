// Round the walls, release B (docs/design/quests5.md, data/questvale2.ts): the two quests of the road, 8 and 10, from their
// offer to their claim, by two players on the server's realm (tests/landkit.ts), in the manner of the worked example,
// tests/questvale.test.ts.
import { describe, expect, it, vi } from 'vitest';
import { QUEST } from '../src/data/quests';
import { sackRun } from '../src/game/firstlands/sack';
import { removeMat } from '../src/game/inventory';
import { secondSack } from '../src/game/places';
import { begin, both, bryn, claims, realm, restart, steps, tick, wick, type Hand } from './landkit';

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
realm('hm-qv2r-');

/** Ticks past the quests' once-a-second look at the bags. */
const look = () => tick(40);
const empty = (h: Hand) => h.me((g) => void g.p.inv.fill(null));

describe('played whole, by two', () => {
  it('The Second Sack: 4 leather without the 6 hides are refused; the second sack hangs from step 4 on, for this player alone; a hit costs the count', async () => {
    const id = 'q_second_sack';
    const miss = QUEST[id].steps[2].miss!.items;
    const hung = () => both.map((h) => h.me(secondSack));
    begin(id);
    for (const h of both) expect(h.hunt('wolf', 6, 'fl_knock')).toBe(6);
    steps(id, 1, 1);
    for (const h of both) {
      empty(h);
      h.give('hide', 9);
      h.give('log_pine', 3);
      h.craft('leather_barktan', 3);
      expect([h.has('leather_barktan'), h.has('hide'), h.has('log_pine')]).toEqual([6, 0, 0]);
    }
    steps(id, 2, 2);
    expect(hung()).toEqual([false, false]);

    const give = (h: Hand) => {
      h.give('hide', 5);
      h.by('sparrer');
      expect(h.op('questHandOver', id)).toMatchObject({ err: 'refused', msg: miss });
      expect([h.has('leather_barktan'), h.has('hide'), h.s(id), h.me(secondSack)]).toEqual([6, 5, 2, false]);
      h.give('hide', 1);
      expect([h.press('sparrer', id), h.has('leather_barktan'), h.has('hide')]).toEqual([null, 2, 0]);
    };
    give(wick);
    steps(id, 3, 2);
    expect(hung()).toEqual([true, false]);
    give(bryn);
    expect(hung()).toEqual([true, true]);

    for (const h of both) {
      h.visit('fl_sack');
      h.swings(5);
      expect([h.me(sackRun), h.s(id)]).toEqual([5, 3]);
      h.swings(1, true);
      expect([h.me(sackRun), h.s(id)], 'a hit costs the count').toEqual([0, 3]);
      h.swings(5);
      expect(h.s(id)).toBe(3);
      h.swings(1);
      expect(h.s(id)).toBe(4);
      expect(h.press('sparrer', id)).toBeNull();
    }
    claims(id);
    expect(QUEST[id].reward.title).toBe('Swings Back');
    expect(hung()).toEqual([true, true]);
  }, 60_000);

  it('Mended Twice: 6 silk is enough for the salve and the net; 4 silk without the salve are refused', async () => {
    const id = 'q_mended_twice';
    const miss = QUEST[id].steps[4].miss!.items;
    begin(id);
    expect(wick.hunt('mossweaver', 4, 'fl_rub')).toBe(4);
    // (the thicket is small, and `hunt` leaves its lairs holding what it put away: opened again, they are full)
    await restart();
    expect(bryn.hunt('mossweaver', 4, 'fl_rub')).toBe(4);
    steps(id, 1, 1);
    for (const h of both) {
      empty(h);
      h.give('weaver_silk', 5);
    }
    look();
    steps(id, 1, 1);
    for (const h of both) h.give('weaver_silk', 1);
    look();
    steps(id, 2, 2);
    for (const h of both) {
      h.give('herb_dawnpetal', 1);
      h.craft('pot_webmend', 1);
      expect([h.has('pot_webmend'), h.has('weaver_silk'), h.has('herb_dawnpetal')]).toEqual([1, 4, 0]);
    }
    steps(id, 3, 3);
    for (const h of both) {
      // (beside the keeper, on the weir's bank, where the minnows are)
      h.by('weirkeeper');
      for (let i = 0; i < 6 && h.s(id) === 3; i++) h.gather('fish_minnow');
      expect([h.has('fish_minnow'), h.s(id)]).toEqual([6, 4]);
    }
    for (const h of both) {
      h.me((g) => void removeMat(g.p.inv, 'pot_webmend', 1));
      h.by('weirkeeper');
      expect(h.op('questHandOver', id)).toMatchObject({ err: 'refused', msg: miss });
      expect([h.has('weaver_silk'), h.s(id)]).toEqual([4, 4]);
      h.give('pot_webmend', 1);
      expect([h.press('weirkeeper', id), h.has('weaver_silk'), h.has('pot_webmend'), h.has('fish_minnow')]).toEqual([null, 0, 0, 6]);
    }
    claims(id);
  }, 60_000);
});
