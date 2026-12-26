// The first lands' quests (docs/design/first-lands.md §4, ticket J), each played from its offer to its claim on the server's
// realm by two players side by side: ops as the server runs them, the card's own buttons, clicks and gathering as
// intents. In the middle of each one of them leaves, the realm is saved and opened again, and they come back. The hour is
// set by hand; players are put where they must be. No sentence is written here: the lines are the quest's own.
import { describe, expect, it, vi } from 'vitest';
import { FIRST_LAND } from '../src/data/firstlands';
import { MAT } from '../src/data/items';
import { PLACE } from '../src/data/places';
import { LAND_QUESTS } from '../src/data/questlands';
import { QUEST } from '../src/data/quests';
import { REALM2_HUBS } from '../src/data/realm2';
import { PERSON, type PersonId } from '../src/data/townsfolk';
import { WAYSIDERS } from '../src/data/waysiders';
import { mine } from '../src/game/actor';
import { sackRun } from '../src/game/firstlands/sack';
import { Game } from '../src/game/game';
import { addMat } from '../src/game/inventory';
import { bookOpen, offer, questStatus } from '../src/game/quests';
import { newGame } from '../src/game/save';
import { type Hand, begin, both, bryn, claims, fit, hour, o, realm, restart, steps, tick, wick } from './landkit';
import { BRYN } from './s36-kit';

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

realm('hm-ql-');

describe('who may take them', () => {
  it.each(LAND_QUESTS.map((d) => d.id))('%s: refused without any one of its needs, and in the solo game', (id) => {
    const d = QUEST[id];
    const { goals = [], quests = [] } = d.needs ?? {};
    const refused = (why: string) => {
      expect([wick.status(id), wick.op('questAccept', id).err, wick.me((g) => offer(g).some((x) => x.id === id))], why).toEqual(['locked', 'refused', false]);
    };
    for (const goal of goals) (wick.me((g) => (fit(g, id), (g.p.goalsDone = g.p.goalsDone.filter((x) => x !== goal)))), refused(`without ${goal}`));
    for (const q of quests) (wick.me((g) => (fit(g, id), (g.p.quests!.d = g.p.quests!.d.filter((x) => x !== q)))), refused(`without ${q}`));
    if (d.band[0] > 3) (wick.me((g) => fit(g, id, d.band[0] - 4)), refused('under the level'));
    // an early one before the Questbook's goal, the riddle only after it
    if (!d.early) (wick.me((g) => (fit(g, id), (g.p.goalsDone = [...goals], (g.p.quests = undefined)))), refused('the book shut'));
    wick.me((g) => fit(g, id));
    expect([wick.status(id), wick.me(bookOpen)]).toEqual(['available', !d.early]);

    const solo = new Game(newGame('T', 4242), 4242);
    fit(solo, id);
    expect([questStatus(solo, id), offer(solo).some((x) => x.id === id)]).toEqual(['locked', false]);
  });
});

describe('played whole, by two', () => {
  it('Wood for a Cold Morning', async () => {
    const id = 'q_cold_morning';
    begin(id);
    // nothing of the quest opens a window: the book alone is open now
    expect(wick.me(bookOpen)).toBe(true);
    for (const h of both) h.give('log_pine', 9);
    expect(wick.land('fl_gauge', 'load10')).toMatchObject({ err: 'refused', msg: expect.stringMatching(/ten/) });
    expect(wick.has('log_pine')).toBe(9);
    for (const h of both) h.give('log_pine', 5);
    expect(wick.land('fl_gauge', 'load10').err).toBeNull();
    steps(id, 1, 0);
    wick.craft('plank_pine', 1);
    // Bryn is there for the first load, and away while Wick goes on
    expect(bryn.land('fl_gauge', 'load10').err).toBeNull();
    steps(id, 1, 1);
    await o.host.leave(BRYN);
    wick.craft('plank_pine', 1);
    expect(wick.s(id)).toBe(2);
    await restart();
    steps(id, 2, 1);
    expect([bryn.has('log_pine'), wick.has('log_pine')]).toEqual([4, 0]);
    bryn.craft('plank_pine', 2);
    expect(wick.press('innkeeper', id)).toBeNull();
    // (one plank short: nothing is taken)
    bryn.me((g) => {
      g.p.inv.fill(null);
      addMat(g.p.inv, 'plank_pine', 1);
    });
    expect([bryn.press('innkeeper', id), bryn.has('plank_pine'), bryn.s(id)]).toEqual(['refused', 1, 2]);
    bryn.give('plank_pine', 1);
    expect([bryn.press('innkeeper', id), bryn.has('plank_pine'), wick.has('plank_pine')]).toEqual([null, 0, 0]);
    steps(id, 3, 3);
    hour('Night'); // (she has a lantern)
    for (const h of both) expect(h.press('cutter', id)).toBeNull();
    claims(id);
  }, 60_000);

  it('What the Weir Keeps', async () => {
    const id = 'q_what_weir_keeps';
    begin(id);
    expect(wick.land('fl_weir', 'stone')).toMatchObject({ err: 'refused', msg: expect.stringMatching(/Fieldstone/) });
    for (const h of both) h.gather('st_fieldstone');
    steps(id, 1, 1);
    for (const h of both) expect([h.land('fl_weir', 'stone').err, h.has('st_fieldstone')]).toEqual([null, 0]);
    steps(id, 2, 2);
    expect(wick.land('fl_weir', 'lift')).toMatchObject({ err: 'refused', msg: expect.stringMatching(/Dawn/) });
    await o.host.leave(BRYN);
    // a Dawn passes before the step comes round: lifted then, it counts for nothing, and a second stone is asked for
    hour('Day', 1);
    const fish = wick.has('fish_minnow');
    expect([wick.land('fl_weir', 'lift').err, wick.has('fish_minnow') - fish, wick.s(id)]).toEqual([null, 4, 2]);
    wick.craft('food_minnow', 4);
    expect([wick.s(id), wick.press('gate_wardens', id), wick.s(id)]).toEqual([3, null, 4]);
    expect(wick.land('fl_weir', 'lift')).toMatchObject({ err: 'refused' });
    wick.give('st_fieldstone', 1);
    expect(wick.land('fl_weir', 'stone').err).toBeNull();
    await restart();
    steps(id, 4, 2);
    // Bryn's stone held through his absence: he lifts when his step comes, fish and all
    bryn.give('fish_minnow', 4);
    bryn.craft('food_minnow', 4);
    expect([bryn.press('gate_wardens', id), bryn.has('food_minnow')]).toEqual([null, 2]);
    expect([bryn.land('fl_weir', 'lift').err, bryn.has('fish_minnow')]).toEqual([null, 4]);
    // (the same realm day, and the quest's own lift is free)
    hour('Dawn', 2);
    expect(wick.land('fl_weir', 'lift').err).toBeNull();
    claims(id);
  }, 60_000);

  it('Three Clean', async () => {
    const id = 'q_three_clean';
    begin(id);
    for (const h of both) {
      h.visit('fl_sack');
      expect([h.me(sackRun), h.s(id)], 'stepping up is no swing').toEqual([0, 0]);
      h.swings(2);
      h.swings(1, true);
      expect([h.me(sackRun), h.s(id)], 'a hit costs the count').toEqual([0, 0]);
      h.swings(3);
      expect([h.me(sackRun), h.s(id)]).toEqual([3, 1]);
      h.put(0, 0);
      h.put(h.me((g) => g.world.placeSpot!('fl_sack', true)!.x) + 12.5, h.me((g) => g.world.placeSpot!('fl_sack', true)!.y));
      tick();
    }
    expect(wick.hunt('bramblekite', 4)).toBe(4);
    steps(id, 2, 1);
    expect(bryn.hunt('bramblekite', 2)).toBe(2);
    await o.host.leave(BRYN);
    await restart();
    expect(bryn.me((g) => g.p.quests!.a[id])).toMatchObject({ s: 1, c: 2 });
    expect(bryn.hunt('bramblekite', 2)).toBe(2);
    for (const h of both) {
      h.me((g) => g.p.inv.forEach((e, i) => void (e?.kind === 'mat' && e.id === 'kite_pinion' && (g.p.inv[i] = null))));
      h.give('kite_pinion', 1);
      tick(60);
      expect(h.s(id), 'one pinion is not two').toBe(2);
      h.give('kite_pinion', 1);
      tick(60);
      expect([h.s(id), h.has('kite_pinion')], 'shown, not taken').toEqual([3, 2]);
      h.visit('fl_sack');
      h.swings(5);
      expect(h.s(id)).toBe(3);
      h.swings(1);
      expect(h.s(id)).toBe(4);
      expect(h.press('sparrer', id)).toBeNull();
    }
    claims(id);
  }, 60_000);

  it('One Button Short: by its clue alone', async () => {
    const id = 'q_button_short';
    const d = QUEST[id];
    begin(id);
    for (const h of both) h.me((g) => void (mine(g).places = { seen: ['gw_lookout', 'gw_cairn', 'gw_cache'], found: ['gw_lookout', 'gw_cairn', 'gw_cache'], d: {}, stones: 0 }));
    // what a player has: the clue's phrases, and what the places and the people say of themselves
    const known = { gw_lookout: /climb and look out/, gw_cairn: /lay a stone/, gw_cache: /wedged inside/ } as const;
    const phrase = { gw_lookout: 'climbed up to see the view', gw_cairn: 'left the road a stone', gw_cache: 'hid where a poacher would' };
    for (const [site, says] of Object.entries(known)) {
      expect(PLACE[site].hint).toMatch(says);
      expect(d.clue).toContain(phrase[site as keyof typeof phrase]);
    }
    expect(d.clue).toContain('minds a gate, and has company');
    expect(PERSON.gate_wardens).toMatchObject({ trade: expect.stringMatching(/warden/) });
    const heard: string[] = [];
    o.host.game.on('toast', (t: string) => heard.push(t));
    const wrong = (h: Hand, i: number, fn: () => void) => {
      heard.length = 0;
      fn();
      expect(h.s(id), `step ${i} stands`).toBe(i);
      expect(heard, `step ${i} says why`).toContain(d.steps[i].miss!.place);
    };
    // out of order, then in it: every wrong place has a word, none a cost
    wrong(wick, 0, () => wick.visit('gw_cache'));
    wick.visit('gw_lookout');
    wrong(wick, 1, () => wick.visit('gw_lookout'));
    wick.visit('gw_cairn');
    bryn.visit('gw_lookout');
    steps(id, 2, 1);
    await o.host.leave(BRYN);
    wick.visit('gw_cache'); // (long empty)
    await restart();
    steps(id, 3, 1);
    o.host.game.on('toast', (t: string) => heard.push(t));
    // whose coat: anybody may be asked
    wrong(wick, 3, () => expect(wick.press('innkeeper', id)).toBeDefined());
    wrong(wick, 3, () => expect(wick.press('cutter', id)).toBeDefined());
    expect([wick.press('gate_wardens', id), wick.status(id)]).toEqual([null, 'ready']);
    // the cairn counts for one who laid his stone today
    bryn.visit('gw_cairn');
    expect(bryn.s(id)).toBe(2);
    bryn.visit('gw_cache');
    expect(bryn.press('gate_wardens', id)).toBeNull();
    claims(id);
  }, 60_000);
});

it('no quest of these names a place, a good or a person that does not exist', () => {
  for (const d of LAND_QUESTS)
    for (const c of d.steps.flatMap((st) => ('any' in st.goal ? st.goal.any : [st.goal])) as { act?: string; id?: string; have?: string; extra?: string }[]) {
      const id = c.id ?? c.have!;
      expect(c.act === 'haul' ? REALM2_HUBS.some((h) => h.id === id) : c.act === 'use' ? FIRST_LAND[id] ?? PLACE[id] : c.act === 'talk' ? PERSON[id as PersonId] ?? WAYSIDERS[id as 'cutter'] : c.act === 'kill' ? true : MAT[id], `${d.id}: ${id}`).toBeTruthy();
    }
});
