// Round the walls, release A (docs/design/quests5.md, data/questvale.ts): each quest from its offer to its claim, by two
// players on the server's realm (tests/landkit.ts); those of both worlds are played in the solo game by
// tests/questvale-solo.test.ts. The first one is written
// out as the example of the rest, with what a quest teaches (E1), the bowl washed twice (E2) and the plate's new line.
import { describe, expect, it, vi } from 'vitest';
import { FIRST_LAND } from '../src/data/firstlands';
import { VALE_QUESTS } from '../src/data/questvale';
import { QUEST, taughtLine } from '../src/data/quests';
import { PLAYER_RECIPES, QUEST_RECIPES, RECIPE, RECIPES, taughtName } from '../src/data/recipes';
import { SKILL_BY_ID, xpForLevel } from '../src/data/skills';
import { mine } from '../src/game/actor';
import { agentKnowsRecipe, knowsRecipe } from '../src/game/contracts';
import { landPlate } from '../src/game/firstlands';
import { Game } from '../src/game/game';
import { offer, questStatus } from '../src/game/quests';
import { newGame } from '../src/game/save';
import { both, bryn, claims, fit, hour, begin, o, realm, restart, steps, tick, wick } from './landkit';
import { hero, reload } from './questkit';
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
realm('hm-qv-');

const REALM_ONLY = ['q_clean_enough', 'q_nobodys_supper', 'q_shoulder_high'];

describe('who may take them', () => {
  it.each(VALE_QUESTS.map((d) => d.id))('%s: on the realm once every need is met, refused without any one of them; solo has those of both worlds alone', (id) => {
    const d = QUEST[id];
    const { goals = [], quests = [], skill } = d.needs ?? {};
    const refused = (why: string) => expect([wick.status(id), wick.op('questAccept', id).err], why).toEqual(['locked', 'refused']);
    for (const goal of goals) (wick.me((g) => (fit(g, id), (g.p.goalsDone = g.p.goalsDone.filter((x) => x !== goal)))), refused(`without ${goal}`));
    for (const q of quests) (wick.me((g) => (fit(g, id), (g.p.quests!.d = g.p.quests!.d.filter((x) => x !== q)))), refused(`without ${q}`));
    if (skill) (wick.me((g) => (fit(g, id), (g.p.xp[skill[0]] = xpForLevel(skill[1] - 1)))), refused(`${skill[0]} too low`));
    wick.me((g) => fit(g, id));
    expect([wick.status(id), wick.me((g) => offer(g).some((x) => x.id === id))]).toEqual(['available', true]);

    const solo = new Game(newGame('T', 4242), 4242);
    fit(solo, id);
    expect(questStatus(solo, id)).toBe(REALM_ONLY.includes(id) ? 'locked' : 'available');
  });
});

describe('played whole, by two', () => {
  it('Clean Enough to Drink', async () => {
    const id = 'q_clean_enough';
    const taught = RECIPE.quest_long_pour;
    begin(id);
    const hint = wick.me((g) => landPlate(g, 'fl_bowl')!.line);
    // Bryn washed the bowl this morning, before anybody asked
    bryn.visit('fl_bowl');
    expect(bryn.me((g) => landPlate(g, 'fl_bowl'))).toMatchObject({ line: FIRST_LAND.fl_bowl.spent, spent: true });
    for (const h of both) expect(h.hunt('moss_slime', 6, 'fl_rows')).toBe(6);
    steps(id, 1, 1);
    // asked for, it can be washed once more: it counts and gives nothing
    const full = (h: typeof wick) => h.me((g) => JSON.stringify([g.p.gold, g.p.inv]));
    expect(bryn.me((g) => landPlate(g, 'fl_bowl'))).toMatchObject({ line: hint, spent: false });
    const was = full(bryn);
    bryn.visit('fl_bowl');
    expect([bryn.s(id), full(bryn)]).toEqual([2, was]);
    const had = full(wick);
    wick.visit('fl_bowl');
    expect(wick.s(id)).toBe(2);
    expect(full(wick), 'the day’s find').not.toBe(had);
    // (asked no more: washed is washed)
    bryn.visit('fl_bowl');
    expect(bryn.me((g) => landPlate(g, 'fl_bowl')!.spent)).toBe(true);
    for (const h of both) h.give('herb_dawnpetal', 7);
    wick.craft('pot_heal_1', 2);
    await o.host.leave(BRYN);
    // what the quest teaches is refused until its end, in words that name it (the level is asked first)
    const heard: string[] = [];
    const xp = wick.me((g) => g.p.xp[taught.skill]);
    wick.me((g) => (g.p.xp[taught.skill] = Math.max(xp, xpForLevel(taught.level))));
    wick.me((g) => g.on('toast', (t: string) => heard.push(t)));
    expect(wick.op('craftStart', taught.id, 1)).toMatchObject({ err: 'said' });
    expect(heard).toEqual([taughtLine(id)]);
    expect(heard[0]).toBe('Dorcas teaches this: Clean Enough to Drink.');
    wick.me((g) => (g.p.xp[taught.skill] = xp));
    await restart();
    steps(id, 3, 2);
    bryn.craft('pot_heal_1', 2);
    for (const h of both) expect([h.press('apothecary', id), h.has('pot_heal_1')]).toEqual([null, 1]);
    claims(id);
    // the recipe is theirs, at the level the quest itself paid, and after the realm is opened again
    await restart();
    for (const h of both) {
      h.craft('pot_heal_1', 1, taught.id);
      expect([h.has('pot_heal_1'), h.has('herb_dawnpetal')]).toEqual([3, 0]);
      expect(h.me((g) => landPlate(g, 'fl_bowl')!.line)).toBe(FIRST_LAND.fl_bowl.spent);
    }
    // and the bowl has something new to show in the morning
    hour('Day', 1);
    tick();
    wick.me((g) => delete mine(g).places!.d.fl_bowl);
    expect(wick.me((g) => landPlate(g, 'fl_bowl'))).toMatchObject({ line: FIRST_LAND.fl_bowl.after!.line, spent: false });
  }, 60_000);

});

describe('what a quest teaches', () => {
  it('is a row of its own, named by the reward of its quest, for the player alone', () => {
    for (const r of QUEST_RECIPES) {
      expect(QUEST[r.quest!].reward.teaches, r.id).toBe(r.id);
      expect(PLAYER_RECIPES).toContain(r);
      expect(RECIPES).not.toContain(r);
      expect(taughtName(r.id)).toBe(`${r.name} (${SKILL_BY_ID[r.skill].name} ${r.level})`);
      // the same good as a plain row, for less
      const plain = RECIPES.find((x) => x.outMat?.id === r.outMat!.id && !x.patron)!;
      for (const i of r.inputs) expect(i.qty / r.outMat!.qty, r.id).toBeLessThanOrEqual(plain.inputs.find((x) => x.id === i.id)!.qty / plain.outMat!.qty);
      expect(agentKnowsRecipe(new Game(newGame('T', 4242), 4242).s.agents[0], r)).toBe(false);
    }
    for (const d of VALE_QUESTS) if (d.reward.teaches) expect(RECIPE[d.reward.teaches]?.quest).toBe(d.id);
  });
  it('is known once the quest is done, before and after a reload; an old save without a quest book loads and knows none', () => {
    const g = hero(10);
    delete g.p.quests;
    expect(QUEST_RECIPES.filter((r) => knowsRecipe(reload(g), r))).toEqual([]);
    g.p.quests = { a: {}, d: ['q_listen_first'], titles: [] } as never;
    for (const x of [g, reload(g)]) expect(QUEST_RECIPES.filter((r) => knowsRecipe(x, r)).map((r) => r.id)).toEqual(['quest_two_heat']);
  });
});
