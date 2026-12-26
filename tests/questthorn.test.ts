// The first lands' second night (docs/design/first-lands.md §4): `q_other_glove` from its offer to its claim, by two players on
// the server's realm (tests/landkit.ts), with everything that can go wrong on the way.
import { describe, expect, it, vi } from 'vitest';
import { QUEST } from '../src/data/quests';
import { xpForLevel } from '../src/data/skills';
import { landCard } from '../src/game/firstlands';
import { prepareTown, townTick } from '../src/game/realm/townview';
import { townWire } from '../src/game/townkit';
import { type Hand, begin, both, bryn, claims, hour, o, realm, restart, steps, tick, wick } from './landkit';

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
realm('hm-qthorn-');

const id = 'q_other_glove';
const LEATHER = 'leather_barktan';
const thorn = (h: Hand, act: string) => h.land('fl_thorn', act);
const refused = (msg: RegExp) => ({ err: 'refused', msg: expect.stringMatching(msg) });
/** The thorn's buttons for this player, from beside it. */
const rows = (h: Hand) => {
  thorn(h, 'nothing'); // (stands them there)
  return h.me((g) => landCard(g, 'fl_thorn')!.acts);
};
/** A swap by the card's own button, whichever is open. */
const swap = (h: Hand) => {
  const row = rows(h).find((r) => r.act !== 'taper' && !r.why);
  expect(row, 'a swap is open').toBeTruthy();
  return thorn(h, row!.act);
};
/** The other one of them buys `qty` at `price`, in the town's own way. */
function buy(h: Hand, price: number, qty: number) {
  h.by('trader');
  h.me((g) => void (g.p.gold = 10_000));
  expect(h.op('marketBuy', LEATHER, price, qty).err).toBeNull();
  tick(20);
}
/** The town's own second: parcels and the wire. */
const second = () => ((o.host.game.s.time += 1), wick.me((g) => townTick(g)));
/** Kit's parcel, taken by the button and walked to its post. */
function parcel(h: Hand) {
  h.by('courier');
  second();
  expect(h.op('parcelTake', 0, 'hollin_cross').err, 'a bag waits').toBeNull();
  second();
  expect(h.s(id), 'not carried until it is there').toBe(3);
  const post = h.me((g) => townWire(g).posts!.find((p) => p[0] === 'hollin_cross')!);
  h.put(post[2], post[3]);
  o.host.game.monsters.length = 0;
  second();
  tick(3);
}

describe('played whole, by two', () => {
  it('The Other Glove', async () => {
    begin(id);

    // 1: empty hands swap nothing; a good as dear does
    expect(rows(wick).filter((r) => r.act !== 'taper' && !r.why)).toEqual([]);
    steps(id, 0, 0);
    for (const h of both) {
      h.give(LEATHER, 1);
      expect(swap(h).err).toBeNull();
      expect(h.has(LEATHER), 'one is hung there').toBe(0);
    }
    steps(id, 1, 1);

    // 2: nobody buys at that price, so the order rests, through a restart too, and counts as it fills
    for (const h of both) {
      h.give(LEATHER, 6);
      h.by('trader');
    }
    expect(wick.op('marketSell', LEATHER, 500, 4).err).toBeNull();
    tick(20);
    steps(id, 1, 1);
    await restart();
    steps(id, 1, 1);
    buy(bryn, 500, 3);
    steps(id, 1, 1);
    buy(bryn, 500, 1);
    steps(id, 2, 1);
    bryn.by('trader');
    expect(bryn.op('marketSell', LEATHER, 400, 4).err).toBeNull();
    buy(wick, 400, 4);
    steps(id, 2, 2);

    // 3: one piece short is not enough, and nothing is taken
    for (const h of both) {
      h.me((g) => void g.p.inv.fill(null));
      h.give(LEATHER, 1);
    }
    expect([wick.press('trader', id), wick.has(LEATHER)]).toEqual(['refused', 1]);
    for (const h of both) h.give(LEATHER, 1);
    for (const h of both) expect([h.press('trader', id), h.has(LEATHER)]).toEqual([null, 0]);
    steps(id, 3, 3);

    // 4: a bag of the town's own waits at Kit's for whoever this sends
    prepareTown(o.host.game); // (a test's host leaves the open lands unread)
    for (const h of both) {
      h.me((g) => void (g.p.xp.combat = xpForLevel(9)));
      parcel(h);
    }
    steps(id, 4, 4);

    // 5: by day it is refused and costs nothing; at Dusk without a taper too. The day's swap being spent shuts no door.
    hour('Day', 1);
    for (const h of both) h.give('gift_taper', 1);
    expect([thorn(wick, 'taper'), wick.has('gift_taper')]).toEqual([refused(/Dusk/), 1]);
    hour('Night', 1);
    expect([thorn(wick, 'taper'), wick.has('gift_taper')]).toEqual([refused(/Dusk/), 1]);
    hour('Dusk', 2);
    wick.me((g) => void g.p.inv.fill(null));
    expect(thorn(wick, 'taper')).toEqual(refused(/Tallow Taper/));
    wick.give(LEATHER, 1);
    expect(rows(wick).filter((r) => r.act !== 'taper' && !r.why), 'no second swap that day').toEqual([]);
    wick.give('gift_taper', 2);
    expect([thorn(wick, 'taper').err, wick.has('gift_taper')]).toEqual([null, 1]);
    steps(id, 5, 4);
    // (it is lit once)
    expect([thorn(wick, 'taper').err, wick.has('gift_taper')]).toEqual(['refused', 1]);
    await restart();
    hour('Dusk', 5);
    expect([thorn(bryn, 'taper').err, bryn.has('gift_taper')]).toEqual([null, 0]);
    steps(id, 5, 5);

    // 6: she is indoors at Night, as the step says, and out again at Dawn
    hour('Night', 5);
    const stall = wick.me((g) => g.world.stations.find((s) => s.id === 'market')!);
    for (const h of both) {
      h.put(stall.x + 0.5, stall.y + 0.5);
      tick();
      expect([h.op('townTalk', 'trader', id).err, h.s(id)]).toEqual(['refused', 5]);
    }
    expect(QUEST[id].steps[5].text).toMatch(/At Night she is indoors.*Dawn/);
    hour('Dawn', 6);
    for (const h of both) expect(h.press('trader', id)).toBeNull();
    claims(id);
    expect(wick.me((g) => landCard(g, 'fl_thorn')!.acts.some((r) => r.act === 'taper'))).toBe(false);
  }, 120_000);

  it('a swap made before the quest was taken does not count, and the next one does', () => {
    begin(id);
    wick.me((g) => void delete g.p.quests!.a[id]);
    hour('Day', 9);
    wick.give(LEATHER, 2);
    expect(swap(wick).err).toBeNull();
    expect(wick.press('trader', id)).toBeNull();
    expect(wick.s(id)).toBe(0);
    // (the day's one swap is spent: the quest asks for its own all the same)
    expect(swap(wick).err).toBeNull();
    expect(wick.s(id)).toBe(1);
  }, 60_000);

  it('says where the far end is, how hard, and what an unsold order does', () => {
    const gloss = QUEST[id].gloss!.join(' ');
    expect(gloss).toMatch(/Hollin Cross: .*Lv 13 to 17.*road/);
    expect(gloss).toMatch(/counts when somebody buys/);
  });
});
