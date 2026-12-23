// Q11 A2.4 (H11): a riddle's wrong place answers, and a step's count with deeds of unequal n (quests.ts strayWord,
// stepCount). docs/design/quests3a-build.md §2.4. The first test is the worked example: a stand-in def, no real row.
import { afterEach, describe, expect, it } from 'vitest';
import { PLACE } from '../src/data/places';
import { LAND_QUESTS } from '../src/data/questlands';
import { QUEST, QUESTS, type QuestDef } from '../src/data/quests';
import { addMat, removeMat } from '../src/game/inventory';
import { WEEK_ID, weekIndex, weekRiddle } from '../src/game/notices';
import { RUIN_ACT } from '../src/game/ruins';
import { accept, claim, questView } from '../src/game/quests';
import { hear, hero, standAt } from './questkit';

const ID = 'q_red_hour';
const real = QUEST[ID];
const DROWNED = 'q_drowned_asks';
const drowned = QUEST[DROWNED];
/** The Red Hour's id with another first step, for one test (the real def comes back after it). */
const lend = (step: Partial<QuestDef['steps'][0]>) => void (QUEST[ID] = { ...real, steps: [{ ...real.steps[0], when: undefined, ...step }] });
afterEach(() => {
  QUEST[ID] = real;
  QUEST[DROWNED] = drowned;
});

describe('a wrong place answers', () => {
  it('only a `use` of another named place, only with every good in the bags, only on a step with `guess`', () => {
    const holding = [{ id: 'herb_mirewort', qty: 2 }, { id: 'food_fenjerky', qty: 1 }];
    lend({ holding, guess: true });
    const g = hero(20);
    accept(g, ID);
    const heard = hear(g);
    addMat(g.p.inv, 'herb_mirewort', 2);
    g.act('use', 'mf_shrine');
    expect(heard).toEqual([]); // one good short: an ordinary visit
    addMat(g.p.inv, 'food_fenjerky', 1);
    removeMat(g.p.inv, 'herb_mirewort', 1);
    g.act('use', 'mf_shrine');
    expect(heard).toEqual([]); // both goods, but one leaf of two
    addMat(g.p.inv, 'herb_mirewort', 1);
    g.act('use', 'hearth');
    g.act('search', 'ruin');
    g.act('search', 'mf_shrine');
    expect(heard).toEqual([]); // a station, another act
    g.act('use', 'mf_shrine');
    expect(heard).toEqual([real.steps[0].miss!.place]);
    lend({ holding });
    g.act('use', 'mf_shrine');
    expect(heard.length).toBe(1);
  });
  it('an act another running quest asked for is no guess; two riddles astray give one answer', () => {
    const holding = [{ id: 'herb_mirewort', qty: 2 }, { id: 'food_fenjerky', qty: 1 }];
    lend({ holding, guess: true });
    const g = hero(20);
    accept(g, ID);
    accept(g, DROWNED);
    addMat(g.p.inv, 'herb_mirewort', 2);
    addMat(g.p.inv, 'food_fenjerky', 1);
    const shrine = g.world.places.find((p) => p.id === 'mf_shrine')!;
    standAt(g, shrine.x, shrine.y);
    const heard = hear(g);
    g.act('use', 'mf_shrine');
    expect(heard).toEqual([drowned.steps[0].miss!.some]);
    QUEST[DROWNED] = { ...drowned, steps: [{ ...drowned.steps[0], when: undefined, holding, guess: true }] };
    heard.length = 0;
    g.act('use', 'gw_cairn'); // the lent Red Hour asks for the cairn: its own line, no guess from the other
    expect(heard).toEqual([real.steps[0].miss!.place]);
    heard.length = 0;
    g.act('use', 'gw_beetree'); // neither asks for it
    expect(heard.length).toBe(1);
  });
  it('the week\'s riddle answers a wrong place with its own miss.place, and still nothing without its item', () => {
    const g = hero(60);
    accept(g, 'q_bread_bristles');
    g.p.quests!.a.q_bread_bristles.s = 6;
    claim(g, 'q_bread_bristles');
    expect(accept(g, WEEK_ID)).toBe(true);
    const r = weekRiddle(g, weekIndex(g.now))!;
    const other = r.site.place === 'gw_cairn' ? 'gw_beetree' : 'gw_cairn';
    const heard = hear(g);
    g.act('use', other);
    expect(heard).toEqual([]);
    addMat(g.p.inv, r.item, 1);
    g.act('use', other);
    expect(heard).toEqual([r.def.steps[0].miss!.place]);
  });
  it('no quest of chapters 1 and 2 has `guess`; every step with it has a use at a named place, goods and miss.place', () => {
    expect(QUESTS.slice(0, 10).flatMap((q) => q.steps).filter((st) => st.guess)).toEqual([]);
    const g = hero(60);
    const week = weekRiddle(g, weekIndex(g.now))!.def;
    // (B2-14: a talk with `guess` asks whom to see, so it has no place to use and no goods. That every such step answers
    // the wrong resident with its miss.place is proved in tests/questpeople.test.ts)
    // (the first lands' riddle looks for a thing, it brings none: tests/questlands.test.ts tries every wrong place of it)
    for (const st of [...QUESTS.filter((q) => !LAND_QUESTS.includes(q)), week].flatMap((q) => q.steps).filter((x) => x.guess)) {
      if ('act' in st.goal && st.goal.act === 'talk') continue;
      expect('act' in st.goal && st.goal.act === 'use' && (!!PLACE[st.goal.id!] || st.goal.id === RUIN_ACT), st.text).toBe(true);
      expect(st.holding?.length, st.text).toBeGreaterThan(0);
      expect(st.miss?.place, st.text).toBeTruthy();
    }
  });
});

describe('the count of a step whose deeds have unequal n', () => {
  it('shows the longest deed, and an n = 1 deed still ends the step at once', () => {
    const any = [{ act: 'gather', id: 'trap_quill', n: 8 }, { act: 'raid', n: 1 }] as const;
    lend({ goal: { any: [...any] }, where: undefined, miss: undefined });
    const g = hero(20);
    accept(g, ID);
    g.act('gather', 'trap_quill', 5);
    expect([questView(g, ID)!.have, questView(g, ID)!.need]).toEqual([5, 8]);
    g.act('raid');
    expect(questView(g, ID)!.status).toBe('ready');
  });
  it('8 quills one by one end it too; the card reads 0/8 at the start, whatever the order of the deeds', () => {
    const quills = { act: 'gather', id: 'trap_quill', n: 8 } as const;
    const raid = { act: 'raid', n: 1 } as const;
    for (const any of [[quills, raid], [raid, quills]]) {
      lend({ goal: { any: [...any] }, where: undefined, miss: undefined });
      const g = hero(20);
      accept(g, ID);
      expect([questView(g, ID)!.have, questView(g, ID)!.need]).toEqual([0, 8]);
      for (let i = 0; i < 8; i++) {
        expect(questView(g, ID)!.status).toBe('active');
        g.act('gather', 'trap_quill');
      }
      expect(questView(g, ID)!.status).toBe('ready');
    }
  });
});
