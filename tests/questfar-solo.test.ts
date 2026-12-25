// The late thread, release C, in the solo game (docs/design/quests5.md, data/questfar.ts): the levels that open it, and the
// four quests by the buttons of the Questbook and the player's own click on a place. The realm: tests/questfar.test.ts.
import { describe, expect, it } from 'vitest';
import { LOOKOUT_VIEW } from '../src/data/places';
import { QUEST, taughtLine } from '../src/data/quests';
import { MAT } from '../src/data/items';
import { RECIPE } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { knowsRecipe } from '../src/game/contracts';
import type { Game } from '../src/game/game';
import { keepsakeEarned } from '../src/game/homestead';
import { addMat, countMat, removeMat } from '../src/game/inventory';
import { act } from '../src/game/ops';
import { gates, newQuestSave, questStatus, questView, tickQuests } from '../src/game/quests';
import { cardHtml, questCard } from '../src/ui/questbook';
import { clickPlace, hear, hero, reload, setPart, standAt } from './questkit';

const has = (g: Game, mat: string) => countMat(g.p.inv, mat);
const step = (g: Game, id: string) => g.p.quests?.a[id]?.s;
/** A character with empty bags, every quest the row needs behind them, and no skill. */
function ready(id: string): Game {
  const g = hero(QUEST[id].band[1]);
  g.p.inv.fill(null);
  g.p.quests = { ...newQuestSave(), d: [...(QUEST[id].needs?.quests ?? [])] };
  return g;
}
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
/** What the quest teaches is refused before the claim, with the line that names the quest, and nothing is used. */
function notYetTaught(g: Game, id: string) {
  const taught = RECIPE[QUEST[id].reward.teaches!];
  const mats = () => taught.inputs.map((i) => has(g, i.id));
  for (const i of taught.inputs) addMat(g.p.inv, i.id, Math.max(0, i.qty - has(g, i.id)));
  const before = mats();
  g.openStation = goTo(g, taught.station);
  const heard = hear(g);
  act(g, 'craftStart', taught.id, 1);
  expect([heard, g.action, mats(), knowsRecipe(g, taught)]).toEqual([[taughtLine(id)], null, before, false]);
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

describe('the late thread in the solo game', () => {
  it('Enough for Three and A Longer Wick open with any one of their skills at 60', () => {
    for (const id of ['q_enough_for_three', 'q_longer_wick']) {
      for (const [skill, lv] of QUEST[id].needs!.oneOf!) {
        const g = ready(id);
        expect(questStatus(g, id), `${id}, no skill`).toBe('locked');
        g.p.xp[skill] = xpForLevel(lv - 1);
        expect(questStatus(g, id), `${id}, ${skill} ${lv - 1}`).toBe('locked');
        g.p.xp[skill] = xpForLevel(lv);
        expect(questStatus(g, id), `${id}, ${skill} ${lv}`).toBe('available');
      }
    }
  });

  it('The Far Hand: watched at Night alone, every wrong answer has its own line and costs nothing, the right one is taken', () => {
    const id = 'q_far_hand';
    let g = ready(id);
    let heard = hear(g);
    const says = () => {
      heard.length = 0;
      clickPlace(g, 'gw_lookout');
      return heard;
    };
    const [watch, leave] = QUEST[id].steps;
    expect(act(g, 'questAccept', id)).toBe(true);
    // the watch, with the whole answer in the bags already: it is one act, and takes nothing
    addMat(g.p.inv, 'pot_heal_4', 2);
    addMat(g.p.inv, 'log_iron', 1);
    expect(says()).toContain(watch.miss!.time);
    expect(step(g, id)).toBe(0);
    setPart(g, 'Night');
    expect(says()).toContain(watch.said);
    expect([step(g, id), has(g, 'pot_heal_4'), has(g, 'log_iron')]).toEqual([1, 2, 1]);
    g = reload(g);
    heard = hear(g);
    // the right goods by day
    setPart(g, 'Day');
    expect(says()).toContain(leave.miss!.time);
    setPart(g, 'Night');
    // one philter; then one philter and two logs
    removeMat(g.p.inv, 'pot_heal_4', 1);
    removeMat(g.p.inv, 'log_iron', 1);
    expect(says()).toContain(leave.miss!.items);
    addMat(g.p.inv, 'log_iron', 2);
    expect(says()).toContain(leave.miss!.some);
    expect([step(g, id), has(g, 'pot_heal_4'), has(g, 'log_iron')]).toEqual([1, 1, 2]);
    // the right goods at another named place
    addMat(g.p.inv, 'pot_heal_4', 1);
    heard.length = 0;
    clickPlace(g, 'gw_cairn');
    expect(heard).toContain(leave.miss!.place);
    expect(step(g, id)).toBe(1);
    says();
    expect([has(g, 'pot_heal_4'), has(g, 'log_iron')]).toEqual([0, 1]);
    tickQuests(g);
    claims(g, id);
  });

  it('the signal once watched stays on the card and shows again at Night: after a reload, and set aside and taken up again; never what it asks for', () => {
    for (const id of ['q_far_hand', 'q_three_lights']) {
      const [watch, answer] = QUEST[id].steps;
      let g = ready(id);
      const card = () => cardHtml(questCard(g, questView(g, id)!), null);
      const look = () => {
        const heard = hear(g);
        clickPlace(g, 'gw_lookout');
        return heard;
      };
      act(g, 'questAccept', id);
      expect(card(), 'not before it is watched').not.toContain(watch.said);
      setPart(g, 'Night');
      look();
      const kept = () => {
        expect([step(g, id), questView(g, id)!.steps.map((x) => x.said)]).toEqual([1, [watch.said, undefined]]);
        expect(card()).toContain(watch.said);
        for (const h of answer.holding!) expect(card()).not.toContain(MAT[h.id].name);
        setPart(g, 'Night');
        const heard = look();
        expect(heard).toContain(watch.said);
        expect(heard).toContain(answer.miss!.items);
        setPart(g, 'Day');
        expect(look()).not.toContain(watch.said);
      };
      kept();
      g = reload(g);
      kept();
      expect(act(g, 'questAbandon', id)).toBe(true);
      g = reload(g);
      expect(act(g, 'questAccept', id)).toBe(true);
      kept();
    }
    // what another step said when it was done is no clue: its row stays as it was
    const g = ready('q_longer_wick');
    g.p.quests!.a.q_longer_wick = { s: 3, c: 0, t: g.now };
    expect(questView(g, 'q_longer_wick')!.steps.map((x) => x.said)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('Enough for Three: 12 Rimebell in the bags (a step done at once by who holds them), 3 Clearsight Philters, refused without 2 Glazed Flasks; The Third Dose before and after the claim, and after a reload', () => {
    const id = 'q_enough_for_three';
    let g = ready(id);
    g.p.xp.alchemy = xpForLevel(60);
    const give = QUEST[id].steps[2];
    const goods = () => [has(g, 'herb_rimebell'), has(g, 'pot_sage'), has(g, 'ware_flask_glazed')];
    addMat(g.p.inv, 'herb_rimebell', 12);
    expect(act(g, 'questAccept', id)).toBe(true);
    expect(step(g, id)).toBe(1);
    addMat(g.p.inv, 'pot_sage', 3);
    tickQuests(g);
    expect([step(g, id), goods()]).toEqual([2, [12, 3, 0]]);
    goTo(g, 'alembic');
    expect(act(g, 'questHandOver', id)).toBe(give.miss!.items);
    addMat(g.p.inv, 'ware_flask_glazed', 1);
    expect(act(g, 'questHandOver', id)).toBe(give.miss!.items);
    expect([step(g, id), goods()]).toEqual([2, [12, 3, 1]]);
    g = reload(g);
    addMat(g.p.inv, 'ware_flask_glazed', 1);
    goTo(g, 'alembic');
    expect(act(g, 'questHandOver', id)).toBe(true);
    // the flowers are the sender's: only the philters and the flasks go
    expect([questStatus(g, id), goods()]).toEqual(['ready', [12, 0, 0]]);

    notYetTaught(g, id);
    claims(g, id);
    make(g, 'quest_third_dose', 1);
    expect([has(g, 'pot_heal_4'), has(g, 'herb_rimebell')]).toEqual([2, 9]);
    g = reload(g);
    make(g, 'quest_third_dose', 1);
    expect([has(g, 'pot_heal_4'), has(g, 'herb_rimebell')]).toEqual([4, 6]);
  });

  it('A Longer Wick: the 5 bars are warmed at the Banked Forge on a day it was read already, and kept; 4 and the 3 planks go, one bar stays; Far Pour before and after', () => {
    const id = 'q_longer_wick';
    let g = ready(id);
    g.p.xp.smithing = xpForLevel(60);
    const [, , warm, give] = QUEST[id].steps;
    let heard = hear(g);
    const says = () => {
      heard.length = 0;
      clickPlace(g, 'ar_forge');
      return heard;
    };
    const goods = () => [has(g, 'bar_star'), has(g, 'plank_iron')];
    // the day's reading, before the quest is taken
    says();
    expect(g.s.places!.d.ar_forge).toBeDefined();
    const read = g.s.places!.d.ar_forge;
    expect(act(g, 'questAccept', id)).toBe(true);
    addMat(g.p.inv, 'bar_star', 4);
    addMat(g.p.inv, 'plank_iron', 3);
    tickQuests(g);
    expect(step(g, id)).toBe(0);
    addMat(g.p.inv, 'bar_star', 1);
    tickQuests(g);
    expect(step(g, id)).toBe(2);
    removeMat(g.p.inv, 'bar_star', 1);
    expect(says()).toContain(warm.miss!.items);
    expect([step(g, id), goods()]).toEqual([2, [4, 3]]);
    addMat(g.p.inv, 'bar_star', 1);
    g = reload(g);
    heard = hear(g);
    // the same day still: nothing new is read, and the bars are warmed
    expect(says()).toContain(warm.said);
    expect(heard.join(' ')).not.toContain('shown you all');
    expect([g.s.places!.d.ar_forge, step(g, id), goods()]).toEqual([read, 3, [5, 3]]);

    removeMat(g.p.inv, 'plank_iron', 1);
    goTo(g, 'forge');
    expect(act(g, 'questHandOver', id)).toBe(give.miss!.items);
    expect(goods()).toEqual([5, 2]);
    addMat(g.p.inv, 'plank_iron', 1);
    expect(act(g, 'questHandOver', id)).toBe(true);
    expect([questStatus(g, id), goods()]).toEqual(['ready', [1, 0]]);

    notYetTaught(g, id);
    claims(g, id);
    make(g, 'quest_far_pour', 1);
    expect([has(g, 'bar_star'), has(g, 'ore_star')]).toEqual([3, 0]);
    g = reload(g);
    addMat(g.p.inv, 'ore_star', 3);
    make(g, 'quest_far_pour', 1);
    expect([has(g, 'bar_star'), has(g, 'ore_star')]).toEqual([5, 0]);
  });

  it('Three Lights: each of the three signs misread is refused, the right goods are taken; chest, title, keepsake; the lookout names the third light from then on', () => {
    const id = 'q_three_lights';
    let g = ready(id);
    // the lamp has hung on the rail since the light past the wall
    g.p.quests!.d.push('q_light_past_the_wall', 'q_far_hand');
    setPart(g, 'Night');
    let heard = hear(g);
    const says = () => {
      heard.length = 0;
      clickPlace(g, 'gw_lookout');
      return heard;
    };
    const [watch, set] = QUEST[id].steps;
    const goods = () => [has(g, 'bar_star'), has(g, 'pot_sage'), has(g, 'log_iron')];
    const put = (bar: number, philter: number, log: number) => {
      g.p.inv.fill(null);
      if (bar) addMat(g.p.inv, 'bar_star', bar);
      if (philter) addMat(g.p.inv, 'pot_sage', philter);
      if (log) addMat(g.p.inv, 'log_iron', log);
    };
    expect(act(g, 'questAccept', id)).toBe(true);
    expect(says()).toContain(watch.said);
    expect(step(g, id)).toBe(1);
    // nothing of it; then slow, flicker and short misread, one at a time
    for (const [bar, philter, log, why] of [[0, 0, 0, 'items'], [0, 2, 3, 'some'], [1, 1, 3, 'some'], [1, 2, 2, 'some']] as const) {
      put(bar, philter, log);
      expect(says(), `${bar} ${philter} ${log}`).toContain(set.miss![why]);
      expect([step(g, id), goods()]).toEqual([1, [bar, philter, log]]);
    }
    g = reload(g);
    heard = hear(g);
    put(1, 2, 3);
    // one light answers yours until the answer is out
    expect(says()).toContain(set.said);
    expect(heard).toContain(LOOKOUT_VIEW.north);
    expect([questStatus(g, id), goods()]).toEqual(['ready', [0, 0, 0]]);
    const third = () => {
      const view = says();
      expect(view).toContain(LOOKOUT_VIEW.third);
      expect(view).not.toContain(LOOKOUT_VIEW.north);
    };
    third();

    const gear = () => g.p.inv.filter((e) => e?.kind === 'item').length;
    expect(gear()).toBe(0);
    claims(g, id);
    const { title, keepsake } = QUEST[id].reward;
    expect([gear(), g.p.quests!.titles.includes(title!), keepsakeEarned(g.s, keepsake!)]).toEqual([1, true, true]);
    g = reload(g);
    heard = hear(g);
    third();
  });

  it('the Questbook says "Not yet" with the closest of the skills, and no longer once one of them is reached', () => {
    const id = 'q_enough_for_three';
    const g = ready(id);
    g.p.quests!.d.push('q_light_past_the_wall');
    const gate = () => gates(g).find((x) => x.id === id);
    g.p.xp.herbalism = xpForLevel(40);
    g.p.xp.cooking = xpForLevel(55);
    expect(gate()?.needs).toEqual([['cooking', 60]]);
    g.p.xp.cooking = xpForLevel(60);
    expect([questStatus(g, id), gate()]).toEqual(['available', undefined]);
  });
});
