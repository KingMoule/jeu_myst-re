// Q11 A2.4 (H11): a riddle's wrong place answers, and a step's count with deeds of unequal n (quests.ts strayWord,
// stepCount). docs/design/quests3a-build.md §2.4. The first test is the worked example: a stand-in def, no real row.
import { afterEach, describe, expect, it } from 'vitest';
import { QUEST, type QuestDef } from '../src/data/quests';
import { addMat } from '../src/game/inventory';
import { accept, questView } from '../src/game/quests';
import { hear, hero } from './questkit';

const ID = 'q_red_hour';
const real = QUEST[ID];
/** The Red Hour's id with another first step, for one test (the real def comes back after it). */
const lend = (step: Partial<QuestDef['steps'][0]>) => void (QUEST[ID] = { ...real, steps: [{ ...real.steps[0], when: undefined, ...step }] });
afterEach(() => void (QUEST[ID] = real));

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
    g.act('use', 'hearth');
    g.act('search', 'ruin');
    expect(heard).toEqual([]); // a station, another act
    g.act('use', 'mf_shrine');
    expect(heard).toEqual([real.steps[0].miss!.place]);
    lend({ holding });
    g.act('use', 'mf_shrine');
    expect(heard.length).toBe(1);
  });
  it.todo('an act another running quest asked for is no guess; two riddles astray give one answer');
  it.todo('the week\'s riddle answers a wrong place with its own miss.place, and still nothing without its item');
  it.todo('no quest of chapters 1 and 2 has `guess`; every step with it has a use at a named place, goods and miss.place');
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
  it.todo('8 quills one by one end it too; the card reads 0/8 at the start, whatever the order of the deeds');
});
