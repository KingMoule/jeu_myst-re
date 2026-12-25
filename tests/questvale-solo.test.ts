// Round the walls in the solo game (docs/design/quests5.md): the quests of both worlds, by the buttons of the Questbook
// alone, since nobody of the town stands there. Tools: tests/questkit.ts (`hero`, `reload`, `standAt`).
import { describe, expect, it } from 'vitest';
import { BASE } from '../src/data/items';
import { QUEST, REALM_QUEST } from '../src/data/quests';
import { VALE_QUESTS } from '../src/data/questvale';
import { RECIPE, RECIPES } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { knowsRecipe, qtyName } from '../src/game/contracts';
import type { Game } from '../src/game/game';
import { keepsakeEarned } from '../src/game/homestead';
import { addMat, countMat, removeMat } from '../src/game/inventory';
import { placeOrder } from '../src/game/market';
import { act } from '../src/game/ops';
import { defOf, newQuestSave, questStatus, questView, tickQuests } from '../src/game/quests';
import { hero, reload, standAt } from './questkit';

const BOTH = ['q_listen_first', 'q_priced_to_go', 'q_one_too_many'];

it('a quest of both worlds has a giver with a station, and no step that needs a body in the street', () => {
  for (const id of BOTH) {
    const d = QUEST[id];
    expect(VALE_QUESTS).toContain(d);
    expect(d.giver, id).toMatchObject({ station: expect.any(String) });
    expect(JSON.stringify(d.steps), id).not.toMatch(/"act":"talk"|"choices"/);
  }
});
it('the Knocking Stone is named on the realm alone', () => {
  expect(QUEST.q_listen_first.steps[0].text).not.toMatch(/Knocking Stone/);
  expect(REALM_QUEST.q_listen_first.steps[0].text).toMatch(/Knocking Stone/);
});

/** Beside a station of the town. */
function goTo(g: Game, id: string) {
  const st = g.world.stations.find((x) => x.id === id && !x.site)!;
  standAt(g, st.x, st.y);
  return st;
}
/** `n` of a recipe made at its station, to the end of the action. */
function craft(g: Game, recipe: string, n: number) {
  const rcp = RECIPE[recipe];
  g.openStation = goTo(g, rcp.station);
  g.p.xp[rcp.skill] = Math.max(g.p.xp[rcp.skill] ?? 0, xpForLevel(rcp.level));
  for (const i of rcp.inputs) addMat(g.p.inv, i.id, Math.max(0, i.qty * n - countMat(g.p.inv, i.id)));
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
/** A character with empty bags and the needs of the quest behind them, who takes it. */
function begin(id: string, ready: (g: Game) => void = () => {}): Game {
  const { quests = [], skill } = QUEST[id].needs ?? {};
  const g = hero(QUEST[id].band[1]);
  g.p.inv.fill(null);
  if (quests.length) g.p.quests = { ...newQuestSave(), d: [...quests] };
  if (skill) g.p.xp[skill[0]] = xpForLevel(skill[1]);
  ready(g);
  expect(act(g, 'questAccept', id), id).toBe(true);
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

describe('played whole', () => {
  it('Listen First: 8 ore in the bags at the start count at once; a save and a reload after step 2; the bars without the blocks are refused with the miss line and stay in the bags; the claim teaches quest_two_heat', () => {
    const id = 'q_listen_first';
    let g = begin(id, (x) => void addMat(x.p.inv, 'ore_copper', 8));
    expect(step(g, id)).toBe(1);
    craft(g, plain('blk_field'), 4);
    expect(step(g, id)).toBe(2);
    g = reload(g);
    expect([step(g, id), has(g, 'blk_field'), has(g, 'ore_copper')]).toEqual([2, 4, 8]);
    craft(g, plain('bar_copper'), 4);
    expect([step(g, id), has(g, 'bar_copper')]).toEqual([3, 4]);
    goTo(g, 'forge');
    removeMat(g.p.inv, 'blk_field', 4);
    expect(act(g, 'questHandOver', id)).toBe(defOf(g, id)!.steps[3].miss!.items);
    expect([step(g, id), has(g, 'bar_copper')]).toEqual([3, 4]);
    addMat(g.p.inv, 'blk_field', 4);
    expect(act(g, 'questHandOver', id)).toBe(true);
    expect([has(g, 'bar_copper'), has(g, 'blk_field')]).toEqual([2, 0]);
    expect(knowsRecipe(g, RECIPE.quest_two_heat)).toBe(false);
    claims(g, id);
    expect([knowsRecipe(g, RECIPE.quest_two_heat), knowsRecipe(reload(g), RECIPE.quest_two_heat)]).toEqual([true, true]);
  });

  it('Priced to Go: a standing order of an adventurer takes 2 planks and a listing the other 2; a sale to General Goods does not count; a save and a reload after step 2; the chest holds gloves', () => {
    const id = 'q_priced_to_go';
    let g = begin(id);
    craft(g, plain('plank_pine'), 6);
    expect([step(g, id), has(g, 'plank_pine')]).toEqual([1, 6]);
    // General Goods buys 2 (the other 4 put aside, since it takes a whole stack)
    removeMat(g.p.inv, 'plank_pine', 4);
    goTo(g, 'vendor');
    const gold = g.p.gold;
    act(g, 'sellToVendor', g.p.inv.findIndex((e) => e?.kind === 'mat' && e.id === 'plank_pine'));
    expect(g.p.gold).toBeGreaterThan(gold);
    expect([step(g, id), g.p.quests!.a[id].c, has(g, 'plank_pine')]).toEqual([1, 0, 0]);
    addMat(g.p.inv, 'plank_pine', 4);
    goTo(g, 'market');
    const buyer = g.s.agents[0].id;
    const bid = (price: number) => placeOrder(g.s.market, g.settlement, g.now, buyer, 'buy', 'plank_pine', price, 2);
    g.s.market.orders = g.s.market.orders.filter((x) => x.mat !== 'plank_pine');
    bid(20);
    expect(act(g, 'marketSell', 'plank_pine', 20, 2)).toEqual([2, 2]);
    expect([step(g, id), g.p.quests!.a[id].c]).toEqual([1, 2]);
    expect(act(g, 'marketSell', 'plank_pine', 500, 2)).toEqual([0, 2]);
    expect(g.p.quests!.a[id].c).toBe(2);
    expect(bid(500)).toBe(2);
    expect(step(g, id)).toBe(2);
    g = reload(g);
    expect(step(g, id)).toBe(2);
    goTo(g, 'market');
    g.s.market.orders = g.s.market.orders.filter((x) => x.mat !== 'ore_copper');
    placeOrder(g.s.market, g.settlement, g.now, g.s.agents[0].id, 'sell', 'ore_copper', 20, 1);
    g.p.gold += 100;
    expect(act(g, 'marketBuy', 'ore_copper', 20, 1)).toBe(1);
    expect(step(g, id)).toBe(3);
    craft(g, 'wood_snare_braided', 1);
    expect([step(g, id), has(g, 'snare_braided')]).toEqual([4, 1]);
    goTo(g, 'market');
    expect(act(g, 'questHandOver', id)).toBe(true);
    expect(has(g, 'snare_braided')).toBe(0);
    const gear = () => g.p.inv.flatMap((e) => (e?.kind === 'item' ? [e.item] : []));
    expect(gear()).toEqual([]);
    claims(g, id);
    expect(gear().map((x) => BASE[x.base].slot)).toEqual(['hands']);
  });

  it('One Too Many: a Walking Knot had before the quest completes step 1 at once; a save and a reload after step 1; with two kinds in the bags one alone goes, the one the button names', () => {
    const id = 'q_one_too_many';
    let g = begin(id, (x) => void addMat(x.p.inv, 'pt_walkingknot', 1));
    expect(step(g, id)).toBe(1);
    g = reload(g);
    expect([step(g, id), has(g, 'pt_walkingknot')]).toEqual([1, 1]);
    addMat(g.p.inv, 'plank_pine', 3);
    goTo(g, 'vault');
    expect(act(g, 'questHandOver', id)).toBe(true);
    expect([step(g, id), has(g, 'plank_pine')]).toEqual([2, 0]);
    const two = ['pt_boartusk', 'pt_walkingknot'];
    addMat(g.p.inv, 'pt_boartusk', 1);
    const label = questView(g, id)!.handOver!;
    const named = two.filter((t) => label.includes(qtyName(t, 1)));
    expect(named, label).toHaveLength(1);
    expect(act(g, 'questHandOver', id)).toBe(true);
    expect(two.map((t) => has(g, t))).toEqual(two.map((t) => (t === named[0] ? 0 : 1)));
    claims(g, id);
    expect(keepsakeEarned(g.s, QUEST[id].reward.keepsake!)).toBe(true);
  });
});
