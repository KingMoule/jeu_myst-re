// What a new character met in their first half hour, played by hand on the realm (2026-12-23): goals that did not end when
// their words were done, an arrow to a bench with nothing to work, a first errand nobody told them the step of. The walk
// itself, goal by goal and with nothing more than each asks, is tests/qa_launch.test.ts.
import { describe, expect, it } from 'vitest';
import { RECIPE } from '../src/data/recipes';
import { Game } from '../src/game/game';
import { findGoalTarget } from '../src/game/goalmarker';
import { GOALS, goalTally } from '../src/game/goals';
import { markerSpec, accept, pinQuest, readWelcome } from '../src/game/quests';
import { addMat, countMat, removeMat } from '../src/game/inventory';
import { newGame } from '../src/game/save';
import { BOOK_SHUT, Questbook, hudQuest, hudQuestHtml } from '../src/ui/questbook';
import { recipeMakes } from '../src/ui/text';

const SEED = 4242;
const fresh = () => {
  const g = new Game(newGame('Orla', SEED), SEED);
  g.p.inv = g.p.inv.map(() => null);
  return g;
};
const goal = (id: string) => GOALS.find((x) => x.id === id)!;
/** At a station's door, `n` of a recipe. */
function craft(g: Game, id: string, n: number) {
  const st = g.world.station(RECIPE[id].station as never);
  (g.p.x = st.x + 0.5), (g.p.y = st.y + 0.5);
  g.craftStart(id, n);
  for (let k = 0; k < 600 && g.action; k++) g.update(0.1);
}

describe('a goal ends when what it says is done', () => {
  it('five minnows cooked, one tonic brewed', () => {
    const g = fresh();
    addMat(g.p.inv, 'fish_minnow', 5);
    craft(g, 'cook_1', 4);
    expect(goal('cook').check(g)).toBe(false);
    expect(goalTally(g, goal('cook'))).toBe('4/5');
    craft(g, 'cook_1', 1);
    expect(goal('cook').check(g)).toBe(true);
    addMat(g.p.inv, 'herb_dawnpetal', 2);
    expect(goal('brew').check(g)).toBe(false);
    craft(g, 'brew_heal_1', 1);
    expect(goal('brew').check(g)).toBe(true);
  });

  it('twenty ore make the bars, the skill and a sword of their own', () => {
    const g = fresh();
    addMat(g.p.inv, 'ore_copper', 20);
    expect(goal('mine').check(g)).toBe(true);
    craft(g, 'smelt_1', 10);
    expect(goal('smelt').check(g)).toBe(false);
    expect(countMat(g.p.inv, 'bar_copper')).toBeGreaterThanOrEqual(2);
    craft(g, 'smith_sword_1', 1);
    expect(goal('smelt').check(g)).toBe(true);
  });

  it('the six logs of the first goal are the three planks of the third', () => {
    const g = fresh();
    addMat(g.p.inv, 'log_pine', 5);
    expect(goal('chop').check(g)).toBe(false);
    addMat(g.p.inv, 'log_pine', 1);
    expect(goal('chop').check(g)).toBe(true);
    craft(g, 'plank_1', 3);
    expect(goal('plank').check(g)).toBe(true);
  });

  it('the count stops at what was asked, and a goal with no number has none', () => {
    const g = fresh();
    addMat(g.p.inv, 'log_pine', 40);
    expect(goalTally(g, goal('chop'))).toBe('6/6');
    expect(goalTally(g, goal('post'))).toBeNull();
    for (const x of GOALS) expect(!!x.count, x.id).toBe(!!x.of);
    for (const x of GOALS) if (x.count) expect(x.count(fresh()), x.id).toBe(x.id === 'gear' ? x.count(fresh()) : 0);
  });
});

describe('the arrow', () => {
  const upTo = (id: string) => ['chop', 'slime', 'plank', 'post', 'sell', 'fish', 'cook', 'herbs', 'brew', 'quaff', 'mine', 'smelt'].slice(0, ['chop', 'slime', 'plank', 'post', 'sell', 'fish', 'cook', 'herbs', 'brew', 'quaff', 'mine', 'smelt'].indexOf(id));

  it('leads to the bench with the goods in hand, and back to where they grow without', () => {
    for (const [id, mat, station, node] of [
      ['plank', 'log_pine', 'workbench', 'tree_pine'],
      ['cook', 'fish_minnow', 'hearth', 'fish_minnow'],
      ['brew', 'herb_dawnpetal', 'alembic', 'herb_dawnpetal'],
      ['smelt', 'ore_copper', 'forge', 'rock_copper'],
    ]) {
      const g = fresh();
      g.p.goalsDone = upTo(id);
      expect(markerSpec(g), id).toEqual({ key: `${id}:feed`, spec: { node } });
      addMat(g.p.inv, mat, 2);
      expect(markerSpec(g), id).toEqual({ key: id, spec: { station } });
    }
  });

  it('bars are enough at the forge, and the last fish on the fire does not send the cook away', () => {
    const g = fresh();
    g.p.goalsDone = upTo('smelt');
    addMat(g.p.inv, 'bar_copper', 2);
    expect(markerSpec(g)?.spec).toEqual({ station: 'forge' });
    removeMat(g.p.inv, 'bar_copper', 2);
    g.action = { type: 'craft', recipe: RECIPE.smelt_1, left: 1, timer: 1 };
    expect(markerSpec(g)?.spec).toEqual({ station: 'forge' });
  });

  it('a tonic wants a scratch first: a beast to get it from, and nothing once hurt', () => {
    const g = fresh();
    g.p.goalsDone = upTo('quaff');
    addMat(g.p.inv, 'pot_heal_1', 1);
    expect(markerSpec(g)).toMatchObject({ key: 'quaff', spec: { monster: true } });
    // from inside the town no beast is in sight: the arrow leads to the pines they live under
    const w = { px: g.p.x, py: g.p.y, nodes: g.world.nodes, stations: g.world.stations, monsters: [] };
    expect(findGoalTarget('quaff', w)).toMatchObject({ kind: 'monster', label: 'Slimes' });
    expect(findGoalTarget('slime', w)).toMatchObject({ kind: 'monster', label: 'Slimes' });
    g.p.hp = g.stats.maxHp - 5;
    expect(markerSpec(g)).toEqual({ key: 'quaff' });
  });
});

describe('the first errand', () => {
  const Q = 'q_bread_bristles';

  it('is told under the goal with its step, unpinned and with the book unread; past the book it is as before', () => {
    const g = fresh();
    // (an errand of the land, which the solo world has none of: any will do, taken as it is on offer)
    g.p.goalsDone = GOALS.map((x) => x.id).filter((id) => id !== 'coop');
    expect(accept(g, Q)).toBe(true);
    expect(hudQuest(g)).toMatchObject({ hint: true, title: 'The Questbook is open' });
    g.p.goalsDone = g.p.goalsDone.filter((id) => id !== 'gear');
    const h = hudQuest(g);
    expect(h).toMatchObject({ place: 'second', id: Q, lead: true });
    expect(hudQuestHtml(h, '')).toContain(`<div class="q-step">${h.step}</div>`);
    // a tap on its line opens the book on it; opened for itself, the book still says first how it works
    const cls = new Set<string>();
    const el = { innerHTML: '', scrollTop: 0, addEventListener() {}, querySelector: () => null, classList: { contains: (c: string) => cls.has(c), add: (c: string) => cls.add(c), remove: (c: string) => cls.delete(c) } };
    const book = new Questbook(g, { toast() {}, note() {}, modal: () => () => {}, goalsDirty() {}, beforeOpen() {} }, el as unknown as HTMLElement, () => false);
    book.toggle(true, Q);
    expect(el.innerHTML).toContain(`data-qcard="${Q}"`);
    book.toggle(false);
    book.toggle(true);
    expect(el.innerHTML).toContain('q-welcome');
    // pinned, it is the pinned line
    pinQuest(g, Q);
    expect(hudQuest(g).lead).toBeUndefined();
    pinQuest(g, null);
    g.p.goalsDone.push('gear');
    readWelcome(g);
    expect(hudQuest(g).place).toBe('none');
  });
});

it("the Questbook's key says why it stays shut before its goal", () => {
  const said: string[] = [];
  const cls = new Set<string>();
  const el = { innerHTML: '', querySelector: () => null, addEventListener() {}, classList: { contains: (c: string) => cls.has(c), add: (c: string) => cls.add(c), remove: (c: string) => cls.delete(c) } };
  const book = new Questbook(fresh(), { toast: (t) => void said.push(t), note() {}, modal: () => () => {}, goalsDirty() {}, beforeOpen() {} }, el as unknown as HTMLElement, () => false);
  book.toggle();
  expect(said).toEqual([BOOK_SHUT]);
  expect(cls.has('open')).toBe(false);
});

it('what is being made is said by its name, never by an id', () => {
  expect(recipeMakes(RECIPE.cook_1)).toBe('Grilled Minnow');
  expect(recipeMakes(RECIPE.brew_heal_1)).toBe('Mending Tonic');
  for (const r of Object.values(RECIPE)) expect(recipeMakes(r), r.id).not.toMatch(/_/);
});
