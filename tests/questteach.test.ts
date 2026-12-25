// What a finished quest teaches, as the page shows it (docs/design/quests5.md §5, E1): the station's list, the reward line of
// the Questbook, the item links, and what the townsfolk answer. The rule itself: tests/questvale.test.ts.
import { describe, expect, it } from 'vitest';
import { escapeHtml } from '../src/core/util';
import { MAT } from '../src/data/items';
import { QUEST, taughtLine } from '../src/data/quests';
import { QUEST_RECIPES, RECIPE } from '../src/data/recipes';
import { SKILL_BY_ID, xpForLevel } from '../src/data/skills';
import { qtyName } from '../src/game/contracts';
import type { Game } from '../src/game/game';
import { addMat } from '../src/game/inventory';
import { ensureNeeds } from '../src/game/needs';
import { accept, claim, newQuestSave, questView } from '../src/game/quests';
import { hilde, nextPiece } from '../src/game/townanswers/gear';
import { lacksOf } from '../src/game/townanswers/road';
import { sabeth } from '../src/game/townanswers/trade';
import { linksOf, recipeState } from '../src/ui/kit/links';
import { renderCrafting } from '../src/ui/panels/crafting';
import { Questbook, cardHtml, questCard } from '../src/ui/questbook';
import type { UI } from '../src/ui/ui';
import { hero } from './questkit';

const ID = 'q_listen_first';
const TAUGHT = RECIPE.quest_two_heat;
/** The reward's line, its name and level taken from the row. */
const TEACHES = `Teaches: ${TAUGHT.name} (${SKILL_BY_ID[TAUGHT.skill].name} ${TAUGHT.level})`;

/** A hero who is high enough to work the taught recipe, its quest not yet taken. */
function smith(): Game {
  const g = hero(10);
  g.p.xp[TAUGHT.skill] = xpForLevel(TAUGHT.level);
  return g;
}
/** The quest taken, at its last step. */
function running(g: Game): void {
  g.p.quests = { ...newQuestSave(), a: { [ID]: { s: QUEST[ID].steps.length - 1, c: 0, t: g.now } } };
}
function done(g: Game): void {
  g.p.quests = { ...newQuestSave(), d: [ID] };
}
/** The taught recipe's row in the Forge's window, as html ('' : not on the list). */
function forgeRow(g: Game): string {
  let body = '';
  const el = { querySelector: () => null, querySelectorAll: () => [] };
  const ui = {
    g,
    dirty: { station: false },
    regTip: () => 't0',
    matTip: () => '',
    hideTip() {},
    outpostStation: () => null,
    yardTabs: () => '',
    bindYardTabs() {},
    renderStation() {},
    stationShell: (_head: string, html: string) => ((body = html), el),
  };
  renderCrafting(ui as unknown as UI, 'forge');
  return body.split(/(?=<div class="recipe)/).find((row) => row.includes(`data-recipe="${TAUGHT.id}"`)) ?? '';
}
const words = (html: string) => html.replace(/<[^>]+>/g, '');

describe('a taught recipe on its station’s list', () => {
  it('is off it until its quest is taken, a locked row while it runs, and open once it is done', () => {
    const g = hero(10);
    const r = RECIPE.quest_two_heat;
    const at = () => recipeState(g, r);
    expect(at()).toBe('hidden');
    g.p.quests ??= newQuestSave();
    g.p.quests.a.q_listen_first = { s: 0, c: 0, t: 0 };
    expect(at()).toBe('secret');
    delete g.p.quests.a.q_listen_first;
    g.p.quests.d.push('q_listen_first');
    expect(at()).toBe(g.level('smithing') >= r.level ? 'open' : 'locked');
  });
  it('its row says "Two-Heat Copper → Copper Bar ×2", the quest’s title in its tag while locked with "Hilde teaches this: Listen First." on hover, and "✦ taught" once open', () => {
    const g = smith();
    addMat(g.p.inv, 'ore_copper', 3);
    const says = `${TAUGHT.name} → ${MAT.bar_copper.name} ×2`;
    const tag = (text: string) => `<span class="k-tag gold" title="${escapeHtml(taughtLine(ID))}">${text}</span>`;
    expect(forgeRow(g)).toBe('');

    running(g);
    const locked = forgeRow(g);
    expect(words(locked)).toContain(says);
    expect(locked).toContain(tag(`✦ ${escapeHtml(QUEST[ID].title)}`));
    expect(locked).toMatch(/^<div class="recipe locked"/);
    expect(locked).not.toContain('<button');

    done(g);
    const open = forgeRow(g);
    expect(words(open)).toContain(says);
    expect(open).toContain(tag('✦ taught'));
    expect(open).toMatch(/^<div class="recipe"/);
    expect(open).toContain(`data-c="${TAUGHT.id}"`);
  });
});
describe('elsewhere', () => {
  it('the reward of the quest’s card and of its claim say "Teaches: Two-Heat Copper (Smithing 2)"', () => {
    const g = smith();
    const card = () => questCard(g, questView(g, ID)!);
    expect(card().reward).toContain(TEACHES);
    expect(cardHtml(card(), null)).toContain(TEACHES);

    // the claim: what the book tells (no DOM: the panel stays shut)
    const said: string[] = [];
    const el = { addEventListener() {}, classList: { contains: () => false } } as unknown as HTMLElement;
    new Questbook(g, { toast() {}, note: (t) => said.push(t), modal: () => () => {}, goalsDirty() {}, beforeOpen() {} }, el, () => false);
    expect(accept(g, ID)).toBe(true);
    g.p.quests!.a[ID].s = QUEST[ID].steps.length;
    expect(cardHtml(card(), null)).toContain(TEACHES);
    expect(claim(g, ID)).toBe(true);
    expect(said.filter((t) => t.startsWith('Reward: '))).toEqual([expect.stringContaining(TEACHES)]);
    expect(card().reward).toContain(TEACHES);
  });

  it('the links of a Copper Bar do not name it before the quest is taken, and do after', () => {
    const g = smith();
    const named = () => [linksOf(g, 'bar_copper').made, linksOf(g, 'ore_copper').uses].map((list) => list.some((r) => r.id === TAUGHT.id));
    expect(named()).toEqual([false, false]);
    running(g);
    expect(named()).toEqual([true, true]);
    done(g);
    expect(named()).toEqual([true, true]);
  });

  it('the townsfolk’s answers (gear, road, trade) never build on it before the quest is done', () => {
    const g = smith();
    g.s.contracts.open = [];
    ensureNeeds(g.s).open = [];
    g.s.market.listings = [];
    // somebody buys ore, and pays more for bars
    g.s.market.orders = [
      { id: 1, owner: 'a1', side: 'buy', mat: 'ore_copper', price: 10, qty: 50, created: g.now },
      { id: 2, owner: 'a1', side: 'buy', mat: 'bar_copper', price: 40, qty: 50, created: g.now },
    ];
    /** Every good there is in the Vault, but no copper ore: it is lacked only by who counts on a recipe that takes it. */
    const stocked = Object.keys(MAT).filter((id) => id !== 'ore_copper').map((id) => ({ kind: 'mat' as const, id, qty: 999 }));
    const taughtIds = QUEST_RECIPES.map((r) => r.id);
    const gear = () => {
      expect(taughtIds).not.toContain(nextPiece(g).recipe?.id);
      for (const row of hilde(g, g.now).rows) for (const id of taughtIds) expect(row.id).not.toBe(`make:${id}`);
    };
    const road = () => {
      g.p.inv.fill(null);
      g.p.stash = [...stocked];
      return lacksOf(g, g.now);
    };
    /** What Sabeth says six ore would make. */
    const trade = () => {
      g.p.inv.fill(null);
      g.p.stash.fill(null);
      addMat(g.p.inv, 'ore_copper', 6);
      return sabeth(g, g.now).facts.craft?.items;
    };
    // not taken, then under way: the plain rows alone (two ore to a bar)
    for (const at of [() => {}, running]) {
      at(g);
      gear();
      expect(road()).toEqual([]);
      expect(trade()).toBe(qtyName('bar_copper', 3));
    }
    // done: three ore to two bars
    done(g);
    gear();
    expect(road()).toEqual(['ore_copper']);
    expect(trade()).toBe(qtyName('bar_copper', 4));
  });
});
