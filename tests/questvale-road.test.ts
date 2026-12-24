// Round the walls, release A (docs/design/quests5.md, data/questvale.ts): the two realm quests of the road and the rub,
// from their offer to their claim, by two players on the server's realm (tests/landkit.ts), in the manner of the worked
// example, tests/questvale.test.ts.
import { describe, expect, it, vi } from 'vitest';
import { FIRST_LAND, ROWS } from '../src/data/firstlands';
import { QUEST } from '../src/data/quests';
import { mine } from '../src/game/actor';
import { landPlate } from '../src/game/firstlands';
import { ensurePlaces, placeFound, rootgrubber } from '../src/game/places';
import { potWorth } from '../src/game/townwork';
import { begin, both, bryn, claims, hour, o, realm, steps, tick, wick, type Hand } from './landkit';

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
realm('hm-qvr-');

const empty = (h: Hand) => h.me((g) => void g.p.inv.fill(null));
const plate = (h: Hand, place: string) => h.me((g) => landPlate(g, place)!);
/** A new realm day for this hand at one daily place. */
const dayPasses = (h: Hand, place: string) => h.me((g) => void delete mine(g).places!.d[place]);
const potPoints = () => o.host.game.s.town?.pot.pts ?? 0;

describe('played whole, by two', () => {
  it('Nobody’s Supper: no seed put back the same day, the next day a pull and a seed count; 5 Hearthroot without a stew are refused; the pot holds the 5; the rows’ plate has its other line after', () => {
    const id = 'q_nobodys_supper';
    begin(id);
    // Wick carries a seed, pulls, and puts it back at once
    wick.give(ROWS.seed, 1);
    for (const h of both) expect(h.land('fl_rows', 'pull').err).toBeNull();
    steps(id, 1, 1);
    expect(wick.land('fl_rows', 'seed').err).toBeNull();
    expect(wick.has(ROWS.seed)).toBe(0);
    steps(id, 2, 1);
    // Bryn had none: a day later the seed cannot go back, until he has pulled again
    hour('Day', 1);
    tick();
    dayPasses(bryn, 'fl_rows');
    bryn.give(ROWS.seed, 1);
    expect(bryn.land('fl_rows', 'seed').err).toBe('refused');
    expect([bryn.s(id), bryn.has(ROWS.seed)]).toEqual([1, 1]);
    expect(bryn.land('fl_rows', 'pull').err).toBeNull();
    steps(id, 2, 1);
    expect(bryn.land('fl_rows', 'seed').err).toBeNull();
    expect(bryn.has(ROWS.seed)).toBe(0);
    steps(id, 2, 2);

    for (const h of both) {
      empty(h);
      h.give(ROWS.crop, 3);
      h.give('fish_minnow', 1);
      h.craft('food_rootstew', 1);
      expect([h.has('food_rootstew'), h.has(ROWS.crop), h.has('fish_minnow')]).toEqual([2, 0, 0]);
    }
    steps(id, 3, 3);

    const miss = QUEST[id].steps[3].miss!.items;
    for (const h of both) {
      empty(h);
      h.give(ROWS.crop, 5);
      expect(h.press('innkeeper', id)).toBe('refused');
      const before = potPoints();
      expect(h.op('questHandOver', id)).toMatchObject({ err: 'refused', msg: miss });
      expect([h.has(ROWS.crop), potPoints(), h.s(id)]).toEqual([5, before, 3]);
      h.give('food_rootstew', 1);
      h.by('innkeeper');
      const held = potPoints();
      expect(h.op('questHandOver', id).err).toBeNull();
      expect([h.has(ROWS.crop), h.has('food_rootstew')]).toEqual([0, 0]);
      expect(potPoints() - held).toBe(5 * potWorth(ROWS.crop));
      expect(potWorth(ROWS.crop)).toBeGreaterThan(0);
    }
    claims(id);

    for (const h of both) {
      dayPasses(h, 'fl_rows');
      expect(plate(h, 'fl_rows')).toMatchObject({ line: FIRST_LAND.fl_rows.after!.line, spent: false });
      empty(h);
      h.give(ROWS.crop, 4);
      h.give('fish_minnow', 1);
      h.craft('food_rootstew', 1, 'quest_stretched_pot');
      expect([h.has('food_rootstew'), h.has(ROWS.crop), h.has('fish_minnow')]).toEqual([3, 0, 0]);
    }
  }, 60_000);

  it('Shoulder High: Rootgrubber woken and not killed counts, and an empty wallow counts; the rub’s plate and its words change after', () => {
    const id = 'q_shoulder_high';
    const after = FIRST_LAND.fl_rub.after!;
    const toasts: string[] = [];
    wick.me((g) => g.on('toast', (t: string) => toasts.push(t)));
    const readRub = (h: Hand) => {
      const from = toasts.length;
      h.visit('fl_rub');
      return toasts.slice(from);
    };
    begin(id);
    // (Bryn has been to the wallow before: it is empty for him, and the rub says the other of its two lines of today)
    bryn.me((g) => void ensurePlaces(mine(g)).found.push('gw_den'));
    const hint = plate(wick, 'fl_rub').line;
    const today = both.map(readRub);
    expect(today.map((x) => x.length)).toEqual([1, 1]);
    expect(today[0][0]).not.toBe(today[1][0]);
    expect(today.flat()).not.toContain(after.read);
    steps(id, 1, 1);
    for (const h of both) expect(h.hunt('boar', 8, 'fl_rub')).toBe(8);
    steps(id, 2, 2);

    // Wick wakes him and walks away: the step counts, and nothing is killed
    const kills = wick.me((g) => g.p.stats.kills);
    wick.visit('gw_den');
    expect(rootgrubber(o.host.game)).toBeTruthy();
    steps(id, 3, 2);
    const t = o.host.game.world.towns![0];
    wick.put(t.x + 0.5, t.y + 38.5);
    tick(20);
    expect(rootgrubber(o.host.game)).toBeNull();
    expect(wick.me((g) => [g.p.stats.kills, placeFound(g, 'gw_den')])).toEqual([kills, false]);
    bryn.visit('gw_den');
    expect(rootgrubber(o.host.game)).toBeNull();
    steps(id, 3, 3);

    for (const h of both) {
      h.give('hide', 3);
      h.give('log_pine', 1);
      h.craft('leather_barktan', 1);
      expect([h.has('leather_barktan'), h.has('hide'), h.has('log_pine')]).toEqual([2, 0, 0]);
    }
    steps(id, 4, 4);
    for (const h of both) {
      expect(plate(h, 'fl_rub').line).toBe(hint);
      expect([h.press('cutter', id), h.has('leather_barktan')]).toEqual([null, 0]);
    }
    claims(id);

    for (const h of both) {
      expect(plate(h, 'fl_rub').line).toBe(after.line);
      expect(readRub(h)).toEqual([after.read]);
    }
  }, 60_000);
});
