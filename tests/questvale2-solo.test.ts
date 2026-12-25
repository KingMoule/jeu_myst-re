// Round the walls, release B, in the solo game (docs/design/quests5.md): the wardens' two quests, of both worlds, by the
// buttons of the Questbook alone; the other two belong to the realm. In the manner of tests/questvale-solo.test.ts.
import { describe, expect, it } from 'vitest';
import { QUEST, taughtLine } from '../src/data/quests';
import { RECIPE, RECIPES } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { SOLO_REF } from '../src/game/actor';
import { knowsRecipe } from '../src/game/contracts';
import type { Game } from '../src/game/game';
import { keepsakeEarned } from '../src/game/homestead';
import { addMat, countMat } from '../src/game/inventory';
import { act } from '../src/game/ops';
import { STAND_IN, newQuestSave, offer, questStatus, questView, tickQuests } from '../src/game/quests';
import { hear, hero, reload, standAt } from './questkit';

/** Beside a station of the town. */
function goTo(g: Game, id: string) {
  const st = g.world.stations.find((x) => x.id === id && !x.site)!;
  standAt(g, st.x, st.y);
  return st;
}
/** `n` of a recipe started at its station and run to the end of the action. */
function make(g: Game, recipe: string, n: number) {
  const rcp = RECIPE[recipe];
  g.openStation = goTo(g, rcp.station);
  act(g, 'craftStart', rcp.id, n);
  expect(g.action?.type, recipe).toBe('craft');
  for (let t = 0; t < 600 && g.action; t++) g.update(0.1);
  expect(g.action, recipe).toBeNull();
  tickQuests(g);
}
/** The plain recipe of a good. */
const plain = (mat: string) => RECIPES.find((x) => x.outMat?.id === mat && !x.patron)!.id;
const has = (g: Game, mat: string) => countMat(g.p.inv, mat);
const step = (g: Game, id: string) => g.p.quests?.a[id]?.s;
/** `n` of a kind, woken at their camps and killed by the player. */
function slay(g: Game, kind: string, n: number) {
  const camps = g.world.spawners.flatMap((s, i) => (s.def.id === kind ? [i] : []));
  expect(camps.length, `${kind} has a camp`).toBeGreaterThan(0);
  for (let k = 0; k < n; k++) g.killMonster(g.spawnMonster(camps[k % camps.length]), SOLO_REF);
}
/** A character with empty bags and every need of the quest behind them. */
function ready(id: string): Game {
  const { quests = [], skill } = QUEST[id].needs ?? {};
  const g = hero(QUEST[id].band[1]);
  g.p.inv.fill(null);
  if (quests.length) g.p.quests = { ...newQuestSave(), d: [...quests] };
  if (skill) g.p.xp[skill[0]] = xpForLevel(skill[1]);
  return g;
}
/** The claim pays the row's gold and experience, and pays once. */
function claims(g: Game, id: string) {
  const { gold, xp = [] } = QUEST[id].reward;
  expect(questStatus(g, id)).toBe('ready');
  const before = { gold: g.p.gold, xp: { ...g.p.xp } };
  expect(act(g, 'questClaim', id)).toBe(true);
  expect(g.p.gold - before.gold).toBe(gold);
  for (const x of xp) expect(g.p.xp[x.skill] - (before.xp[x.skill] ?? 0), x.skill).toBe(x.n);
  expect([questStatus(g, id), act(g, 'questClaim', id)]).toEqual(['done', false]);
}

describe('in the solo game', () => {
  it('Slow to Let Go, by its buttons, with a save and a reload in the middle; its step 1 names the Greenwood', () => {
    const id = 'q_slow_to_let_go';
    let g = ready(id);
    expect(act(g, 'questAccept', id)).toBe(true);
    expect(questView(g, id)!.steps[0].text).toContain('in the Greenwood');
    expect(questView(g, id)!.steps[0].text).not.toContain('Levels Gate');
    slay(g, 'snagroot', 5);
    expect(step(g, id)).toBe(1);
    g.p.inv.fill(null);
    addMat(g.p.inv, 'resin_pine', 2);
    addMat(g.p.inv, 'hide', 1);
    addMat(g.p.inv, 'log_pine', 2);
    make(g, plain('plank_pine'), 1);
    make(g, plain('kit_mend_0'), 1);
    expect(step(g, id)).toBe(2);
    g = reload(g);
    expect([step(g, id), has(g, 'kit_mend_0'), has(g, 'plank_pine')]).toEqual([2, 1, 0]);
    addMat(g.p.inv, 'log_pine', 12);
    make(g, plain('plank_pine'), 6);
    expect(step(g, id)).toBe(3);
    goTo(g, 'contracts');
    expect(act(g, 'questHandOver', id)).toBe(true);
    expect([has(g, 'kit_mend_0'), has(g, 'plank_pine')]).toEqual([0, 0]);
    claims(g, id);
  });

  it('The Next Pair of Boots, by its buttons; the recipe it teaches is refused before and works after, and after a reload', () => {
    const id = 'q_next_boots';
    const taught = RECIPE[QUEST[id].reward.teaches!];
    let g = ready(id);
    // nobody is about: the part is the cook's
    for (const a of g.s.agents) {
      a.online = false;
      a.toggleAt = g.now + 1e9;
    }
    g.s.nextAgentAt = Infinity;
    addMat(g.p.inv, 'pot_heal_1', 3);
    addMat(g.p.inv, 'hone_field', 1);
    expect(act(g, 'questAccept', id)).toBe(true);
    expect(step(g, id)).toBe(2);
    addMat(g.p.inv, 'fish_minnow', 4);
    addMat(g.p.inv, 'crop_hearthroot', 2);
    make(g, plain('gift_pasty'), 2);
    expect([step(g, id), has(g, 'gift_pasty')]).toEqual([3, 2]);
    addMat(g.p.inv, 'kit_mend_0', 1);
    goTo(g, 'contracts');
    expect(act(g, 'questHandOver', id)).toBe(true);
    expect([has(g, 'kit_mend_0'), has(g, 'pot_heal_1'), has(g, 'hone_field'), step(g, id)]).toEqual([0, 0, 0, 4]);
    expect([g.p.quests!.a[id].who, questView(g, id)!.steps[4].text]).toEqual([STAND_IN, QUEST[id].steps[4].role!.alone]);
    goTo(g, 'hearth');
    expect(act(g, 'questHandOver', id)).toBe(true);
    expect(has(g, 'gift_pasty')).toBe(0);

    // what the wardens teach, before the claim (the level is asked first)
    g.p.xp[taught.skill] = xpForLevel(taught.level);
    const mats = () => taught.inputs.map((i) => has(g, i.id));
    for (const i of taught.inputs) addMat(g.p.inv, i.id, i.qty);
    g.openStation = goTo(g, taught.station);
    const heard = hear(g);
    act(g, 'craftStart', taught.id, 1);
    expect([heard, g.action, mats()]).toEqual([[taughtLine(id)], null, [3, 1, 1]]);
    expect(knowsRecipe(g, taught)).toBe(false);

    claims(g, id);
    expect(keepsakeEarned(g.s, QUEST[id].reward.keepsake!)).toBe(true);
    make(g, taught.id, 1);
    expect([has(g, 'kit_mend_0'), mats()]).toEqual([2, [0, 0, 0]]);
    g = reload(g);
    for (const i of taught.inputs) addMat(g.p.inv, i.id, i.qty);
    make(g, taught.id, 1);
    expect([has(g, 'kit_mend_0'), mats()]).toEqual([4, [0, 0, 0]]);
  });

  it.each(['q_second_sack', 'q_mended_twice'])('%s is never offered', (id) => {
    const g = ready(id);
    expect([questStatus(g, id), offer(g).some((d) => d.id === id), act(g, 'questAccept', id), g.p.quests?.a[id]]).toEqual(['locked', false, 'That quest is not on offer.', undefined]);
  });
});
