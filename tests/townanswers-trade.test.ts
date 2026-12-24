// The residents' answers about trade (docs/design/town/people.md §2, tickets P1 and P3): real state in, rows out.
import { describe, expect, it } from 'vitest';
import { townAnswer } from '../src/game/townanswers';
import { priceEvents } from '../src/game/townanswers/trade';
import { setTownWire, townWire } from '../src/game/townkit';
import { marketSell } from '../src/game/playerops';
import { refOf } from '../src/game/actor';
import { xpForLevel } from '../src/data/skills';
import type { Contract } from '../src/game/contracts';
import { Game } from '../src/game/game';
import { addMat } from '../src/game/inventory';
import { ensureNeeds, type Need } from '../src/game/needs';
import { newQuestSave, type QuestRun } from '../src/game/quests';
import { newGame } from '../src/game/save';
import { QUESTS } from '../src/data/quests';

/** A quiet game: nobody's orders, an empty board, empty bags. */
function fresh(): Game {
  const g = new Game(newGame('Wren', 7), 7);
  g.s.contracts.open = [];
  ensureNeeds(g.s).open = [];
  g.s.market.orders = [];
  g.p.inv.fill(null);
  g.p.stash.fill(null);
  // (past the beginning: what a beginner reads is tests/townbeginner.test.ts)
  g.p.goalsDone = ['gear'];
  return g;
}
const notice = (g: Game, id: number, mat: string, qty: number, over: Partial<Contract> = {}): Contract => {
  const c: Contract = { id, patron: 'the Quartermaster', mat, qty, gold: 100, skill: 'smithing', xp: 10, postedAt: g.now, expiresAt: g.now + 3600, ...over };
  g.s.contracts.open.push(c);
  return c;
};
const need = (g: Game, id: number, mat: string, qty: number, over: Partial<Need> = {}): void =>
  void ensureNeeds(g.s).open.push({ id, kind: 'inputs', by: 'a1', name: 'Maelis_77', hub: 'town', mat, qty, pay0: 50, postedAt: g.now, expiresAt: g.now + 3600, ...over });

describe('Linus Thrupp: what do I already have that somebody wants?', () => {
  const ask = (g: Game) => townAnswer(g, 'vault_clerk', g.now);

  it('six bars wanted: four in the Vault and two in the bags are enough, five are not', () => {
    const g = fresh();
    notice(g, 1, 'bar_iron', 6);
    addMat(g.p.stash, 'bar_iron', 4);
    addMat(g.p.inv, 'bar_iron', 1);
    expect(ask(g).rows).toEqual([]);
    expect(ask(g).facts.nothing).toEqual({});
    addMat(g.p.inv, 'bar_iron', 1);
    const m = ask(g);
    expect(m.rows).toEqual([{ id: 'notice:1', icon: expect.any(String), text: '6 Iron Bars for the Quartermaster', sub: '100g', act: { label: 'Fetch 4', op: 'townFetch', args: ['bar_iron', 4] } }]);
    expect(m.facts).toMatchObject({ one: {}, together: { qty: 6 }, hour: {} });
    expect([m.name, m.station, m.line]).toEqual(['Linus Thrupp', 'vault', []]);
  });

  it("another player's commission is never listed, their own is; an expired notice is not", () => {
    const g = fresh();
    addMat(g.p.stash, 'hide', 50);
    notice(g, 1, 'hide', 5, { forYou: true, to: 'p2' });
    notice(g, 2, 'hide', 5, { expiresAt: g.now });
    expect(ask(g).rows).toEqual([]);
    notice(g, 3, 'hide', 5, { forYou: true });
    expect(ask(g).rows.map((r) => r.id)).toEqual(['notice:3']);
  });

  it('goods are counted once, the best paid first, three rows at most', () => {
    const g = fresh();
    addMat(g.p.stash, 'hide', 10);
    notice(g, 1, 'hide', 6, { gold: 60 });
    notice(g, 2, 'hide', 6, { gold: 90 });
    expect(ask(g).rows.map((r) => r.id)).toEqual(['notice:2']);
    for (const [i, mat] of ['bar_iron', 'log_oak', 'fish_trout'].entries()) {
      addMat(g.p.stash, mat, 4);
      notice(g, 10 + i, mat, 4, { gold: 20 + i });
    }
    const m = ask(g);
    expect(m.rows.map((r) => r.id)).toEqual(['notice:2', 'notice:12', 'notice:11']);
    expect(m.facts.many).toEqual({ n: 4 });
  });

  it('full bags: the button says why; all of it in the bags: no button', () => {
    const g = fresh();
    addMat(g.p.stash, 'hide', 5);
    notice(g, 1, 'hide', 5);
    for (let i = 0; i < g.p.inv.length; i++) g.p.inv[i] = { kind: 'mat', id: 'log_pine', qty: 1000 };
    expect(ask(g).rows[0].why).toBe('Your bags are full.');
    g.p.inv.fill(null);
    addMat(g.p.inv, 'hide', 5);
    expect(ask(g).rows[0]).toMatchObject({ sub: '100g · all in your bags' });
    expect(ask(g).rows[0].act).toBeUndefined();
  });

  it("an adventurer's need is listed with its pay, a need kept for a quest is left to the quest", () => {
    const g = fresh();
    addMat(g.p.stash, 'herb_mirewort', 9);
    need(g, 1, 'herb_mirewort', 3);
    need(g, 2, 'herb_mirewort', 3, { q: 'q_any', to: 'p2' });
    const m = ask(g);
    expect(m.rows.map((r) => [r.id, r.text])).toEqual([['need:1', '3 Mireworts for Maelis_77']]);
    expect(m.rows[0].sub).toMatch(/^\d+g$/);
  });

  it("a running quest's goods come first, whatever a notice pays", () => {
    const g = fresh();
    const def = QUESTS.find((d) => d.kind !== 'riddle' && d.steps.some((s) => s.holding))!; // (a riddle's goods stay unsaid: qa_q2gate)
    const s = def.steps.findIndex((x) => x.holding);
    const { id, qty } = def.steps[s].holding![0];
    g.p.quests = { ...newQuestSave(), a: { [def.id]: { s, c: 0, t: g.now } as QuestRun } };
    addMat(g.p.stash, 'hide', 5);
    addMat(g.p.stash, id, qty);
    notice(g, 1, 'hide', 5, { gold: 9999 });
    const m = ask(g);
    expect(m.rows.map((r) => r.id)).toEqual([`quest:${def.id}:${id}`, 'notice:1']);
    expect(m.rows[0].sub).toBe('for your quest');
    expect(m.facts.errand).toEqual({ qty, mat: id });
  });

  it('changes nothing, and gives the same answer twice', () => {
    const g = fresh();
    addMat(g.p.stash, 'hide', 5);
    notice(g, 1, 'hide', 5);
    const before = JSON.stringify(g.s);
    expect(ask(g)).toEqual(ask(g));
    expect(JSON.stringify(g.s)).toBe(before);
  });
});

let orderId = 1;
const order = (g: Game, side: 'buy' | 'sell', mat: string, price: number, qty: number, owner = 'a1'): void =>
  void g.s.market.orders.push({ id: orderId++, owner, side, mat, price, qty, created: g.now });
const bid = (g: Game, mat: string, price: number, qty: number, owner?: string) => order(g, 'buy', mat, price, qty, owner);
const ask = (g: Game, mat: string, price: number, qty: number) => order(g, 'sell', mat, price, qty);

describe('Sabeth Crane: what should I sell?', () => {
  const sabeth = (g: Game) => townAnswer(g, 'trader', g.now);

  it('bids 5, 9 and 2 on one good, 9 for four units: the row sells four at 9, with the total less the tax', () => {
    const g = fresh();
    addMat(g.p.inv, 'hide', 10);
    bid(g, 'hide', 5, 50);
    bid(g, 'hide', 9, 1);
    bid(g, 'hide', 2, 50);
    bid(g, 'hide', 9, 3, 'a2');
    const m = sabeth(g);
    expect(m.rows).toEqual([{ id: 'sell:hide', icon: expect.any(String), text: '4 Rough Hides', sub: '9g each · the shop pays 2g', act: { label: 'Sell 4 · 34g', op: 'townSell', args: ['hide', 4, 9] } }]);
    expect(m.facts.sell).toEqual({ price: '9g', mat: 'hide', shop: '2g', qty: 4, n: 1 });
    // the sale itself brings what the button said
    const gold = g.p.gold;
    expect(marketSell(g, 'hide', 9, 4)).toEqual([4, 4]);
    expect(Math.floor(g.p.gold - gold)).toBe(34);
  });

  it('three goods with bids: the order is by gain over what General Goods pays, a fourth is left out', () => {
    const g = fresh();
    for (const mat of ['hide', 'bar_iron', 'log_oak', 'ore_iron']) addMat(g.p.inv, mat, 10);
    bid(g, 'hide', 9, 10);
    bid(g, 'bar_iron', 40, 10);
    bid(g, 'log_oak', 30, 10);
    bid(g, 'ore_iron', 6, 10);
    const m = sabeth(g);
    expect(m.rows.map((r) => r.id)).toEqual(['sell:bar_iron', 'sell:log_oak', 'sell:hide']);
    expect(m.facts.sell).toMatchObject({ mat: 'bar_iron', n: 4 });
  });

  it('a good General Goods pays more for has no row; alone, the fact is `shop`, not `nobid`', () => {
    const g = fresh();
    addMat(g.p.inv, 'ore_iron', 10);
    bid(g, 'ore_iron', 4, 10);
    const m = sabeth(g);
    expect(m.rows).toEqual([]);
    expect(m.facts.shop).toEqual({ shop: '4g', mat: 'ore_iron' });
    expect(m.facts.nobid).toBeUndefined();
  });

  it("the player's own bid is never counted", () => {
    const g = fresh();
    addMat(g.p.inv, 'hide', 10);
    bid(g, 'hide', 50, 10, refOf(g));
    expect(sabeth(g).rows).toEqual([]);
    expect(sabeth(g).facts.nobid).toEqual({});
    bid(g, 'hide', 9, 2);
    expect(sabeth(g).rows[0].act!.args).toEqual(['hide', 2, 9]);
  });

  it('of 10 hides with 6 wanted by a notice, 4 are offered; with 10 wanted, none', () => {
    const g = fresh();
    addMat(g.p.inv, 'hide', 10);
    bid(g, 'hide', 9, 50);
    notice(g, 1, 'hide', 6);
    expect(sabeth(g).rows[0].act!.args).toEqual(['hide', 4, 9]);
    notice(g, 2, 'hide', 4);
    expect(sabeth(g).rows).toEqual([]);
    expect(sabeth(g).facts.empty).toEqual({});
  });

  /** Ten or twelve iron ore in the bags, a bid for them and one for the bars; Smithing 15 unless told otherwise. */
  const smelter = (ore: number, orePrice: number, barPrice: number, level = 15): Game => {
    const g = fresh();
    g.p.xp.smithing = xpForLevel(level);
    addMat(g.p.inv, 'ore_iron', ore);
    bid(g, 'ore_iron', orePrice, 100);
    bid(g, 'bar_iron', barPrice, 100);
    return g;
  };

  it('iron ore at 13 against bars at 40, 1.5 x the ore: the sub-row "as N Iron Bars: Ng", and the fact `craft`', () => {
    const m = sabeth(smelter(12, 13, 40));
    expect(m.rows[0]).toMatchObject({ text: '12 Iron Ores', sub: 'as 6 Iron Bars: 230g', act: { label: 'Sell 12 · 149g' } });
    expect(m.facts.craft).toEqual({ items: '6 Iron Bars', gold: '230' });
  });

  it('bars worth just under 1.1 x the ore: no sub-row; just at it: one', () => {
    const under = sabeth(smelter(10, 10, 21.9));
    expect(under.rows[0].sub).toBe('10g each · the shop pays 4g');
    expect(under.facts.craft).toBeUndefined();
    expect(sabeth(smelter(10, 10, 22)).rows[0].sub).toBe('as 5 Iron Bars: 105g');
  });

  it('the other inputs are bought at the lowest ask; one nobody sells: no sub-row', () => {
    const g = fresh();
    g.p.xp.alchemy = xpForLevel(4);
    addMat(g.p.inv, 'crop_hearthroot', 6);
    bid(g, 'crop_hearthroot', 20, 6);
    bid(g, 'pot_heal_1', 200, 9);
    expect(sabeth(g).facts.craft).toBeUndefined();
    ask(g, 'herb_dawnpetal', 30, 9);
    ask(g, 'herb_dawnpetal', 10, 9);
    // (three roots and a petal make two) 4 x 200 less the tax, less 2 petals at 10
    expect(sabeth(g).rows[0].sub).toBe('as 4 Mending Tonics: 748g');
  });

  it("a recipe over the player's level, or a patron's secret they do not know: no sub-row", () => {
    expect(sabeth(smelter(12, 13, 40, 14)).facts.craft).toBeUndefined();
    // planks at 20 are worth no more than the logs by the common saw (2 for 1), a third more by Haldric's (3 for 2)
    const g = fresh();
    g.p.xp.woodcraft = xpForLevel(20);
    addMat(g.p.inv, 'log_oak', 3);
    bid(g, 'log_oak', 10, 3);
    bid(g, 'plank_oak', 20, 9);
    expect(sabeth(g).rows[0].sub).toBe('10g each · the shop pays ' + g.matVendorPrice('log_oak') + 'g');
    g.s.contracts.rep = { haldric: 140 };
    expect(sabeth(g).rows[0].sub).toBe('as 2 Oak Planks: 38g');
  });

  it('empty bags: `empty`; no bid on anything: `nobid`; both without a row', () => {
    const g = fresh();
    expect(sabeth(g).rows).toEqual([]);
    expect(sabeth(g).facts.empty).toEqual({});
    addMat(g.p.inv, 'hide', 3);
    expect(sabeth(g).rows).toEqual([]);
    expect(sabeth(g).facts).toMatchObject({ nobid: {}, hour: { n: 0 } });
    expect(sabeth(g).facts.empty).toBeUndefined();
  });

  it('waiting gold, a bow, the awnings: their facts and the fourth row', () => {
    const g = fresh();
    g.s.market.mailbox.gold = 12.7;
    g.p.equip.weapon = { base: 'bow' } as never;
    expect(sabeth(g).facts).toMatchObject({ filled: { gold: '12' }, bow: {} });
    expect(sabeth(g).mark).toBeUndefined();
    setTownWire(g, { ...townWire(g), marks: [['awnings', 40, 1, []]] });
    expect(sabeth(g).facts.clothWorn).toEqual({ n: 80 });
    expect(sabeth(g).mark).toMatchObject({ id: 'mark:awnings', text: "The stalls' awnings: 40 of 120 hides" });
  });

  it('gives the same answer twice and changes nothing', () => {
    const g = smelter(12, 13, 40);
    const before = JSON.stringify(g.s);
    expect(sabeth(g)).toEqual(sabeth(g));
    expect(JSON.stringify(g.s)).toBe(before);
  });
});

describe('what a sale would pay, and what is kept back', () => {
  const sabeth = (g: Game) => townAnswer(g, 'trader', g.now);
  /** Twelve iron ore bid at 13, Smithing 15; the bars' bids to be laid. */
  const ore = (): Game => {
    const g = fresh();
    g.p.xp.smithing = xpForLevel(15);
    addMat(g.p.inv, 'ore_iron', 12);
    bid(g, 'ore_iron', 13, 100);
    return g;
  };

  it('the bars walk the depth of the book: two at 40 and four at 35, less the tax', () => {
    const g = ore();
    bid(g, 'bar_iron', 35, 10);
    bid(g, 'bar_iron', 40, 2);
    // (80 + 140) x 0.96
    expect(sabeth(g).rows[0].sub).toBe('as 6 Iron Bars: 211g');
    expect(sabeth(g).facts.craft).toEqual({ items: '6 Iron Bars', gold: '211' });
    // and the sale pays it
    const gold = g.p.gold;
    addMat(g.p.inv, 'bar_iron', 6);
    marketSell(g, 'bar_iron', 35, 6);
    expect(Math.floor(g.p.gold - gold)).toBe(211);
  });

  it('a thin book: only the bars it takes are counted', () => {
    const g = ore();
    bid(g, 'bar_iron', 40, 2);
    expect(sabeth(g).rows[0].sub).toBe('as 2 Iron Bars: 76g');
    bid(g, 'bar_iron', 10, 50);
    // (80 + 40) x 0.96 for six is not a tenth over the ore
    expect(sabeth(g).rows[0].sub).toBe('13g each · the shop pays 4g');
  });

  it('the other inputs walk their asks, and only what they supply is made', () => {
    const g = fresh();
    g.p.xp.alchemy = xpForLevel(4);
    addMat(g.p.inv, 'crop_hearthroot', 6);
    bid(g, 'crop_hearthroot', 20, 6);
    bid(g, 'pot_heal_1', 200, 1);
    bid(g, 'pot_heal_1', 100, 5);
    ask(g, 'herb_dawnpetal', 10, 1);
    // one petal, one making of two: (200 + 100) x 0.96, less 10
    expect(sabeth(g).rows[0].sub).toBe('as 2 Mending Tonics: 278g');
    ask(g, 'herb_dawnpetal', 30, 5);
    // (200 + 3 x 100) x 0.96, less 10 and 30
    expect(sabeth(g).rows[0].sub).toBe('as 4 Mending Tonics: 440g');
  });

  it('a notice holds goods back only if bags and Vault can fill it', () => {
    const g = fresh();
    addMat(g.p.inv, 'hide', 10);
    bid(g, 'hide', 9, 50);
    notice(g, 1, 'hide', 16);
    addMat(g.p.stash, 'hide', 5);
    expect(sabeth(g).rows[0].act!.args).toEqual(['hide', 10, 9]);
    addMat(g.p.stash, 'hide', 1);
    expect(sabeth(g).rows).toEqual([]);
  });

  it('two notices for the same ten hides: one is filled, one holds nothing back; Linus the same', () => {
    const g = fresh();
    addMat(g.p.inv, 'hide', 10);
    bid(g, 'hide', 9, 50);
    notice(g, 1, 'hide', 6, { gold: 90 });
    notice(g, 2, 'hide', 6, { gold: 60 });
    expect(sabeth(g).rows[0].act!.args).toEqual(['hide', 4, 9]);
    expect(townAnswer(g, 'vault_clerk', g.now).rows.map((r) => r.id)).toEqual(['notice:1']);
    g.s.contracts.open = [];
    notice(g, 3, 'hide', 16, { gold: 90 });
    notice(g, 4, 'hide', 6, { gold: 60 });
    expect(sabeth(g).rows[0].act!.args).toEqual(['hide', 4, 9]);
    expect(townAnswer(g, 'vault_clerk', g.now).rows.map((r) => r.id)).toEqual(['notice:4']);
  });

  it('the belt is never offered: of 14 meals, four', () => {
    const g = fresh();
    addMat(g.p.inv, 'food_minnow', 14);
    bid(g, 'food_minnow', 9, 50);
    expect(sabeth(g).rows[0].act!.args).toEqual(['food_minnow', 4, 9]);
  });
});

describe('prices that moved', () => {
  /** A game at a late hour, `hide` traded at `was` two hours long, then `units` at `price` just now. */
  const traded = (g: Game, mat: string, was: number, price: number, units: number, seller = true): void => {
    g.s.market.history[mat] = [{ t: g.now - 3000, p: was, q: 200 }, { t: g.now - 10, p: price, q: units }];
    if (seller) ask(g, mat, price, 5);
  };
  const late = (): Game => {
    const g = fresh();
    g.s.time = 100_000;
    g.s.market.history = {};
    return g;
  };

  it('a good traded at 10 for two hours, then six units at 13: up, 13 and what it was', () => {
    const g = late();
    traded(g, 'hide', 10, 13, 6);
    expect(priceEvents(g, g.now)).toEqual([{ kind: 'up', mat: 'hide', price: 13, was: expect.closeTo(10.09, 2) }]);
  });

  it('a price that moved with nothing left to buy is told once, as an empty shelf', () => {
    const g = late();
    traded(g, 'hide', 10, 13, 6, false);
    expect(priceEvents(g, g.now).map((e) => [e.kind, e.mat])).toEqual([['none', 'hide']]);
  });

  it('four units only: nothing', () => {
    const g = late();
    traded(g, 'hide', 10, 13, 4);
    expect(priceEvents(g, g.now)).toEqual([]);
  });

  it('traded lately and no sell order left: none', () => {
    const g = late();
    traded(g, 'hide', 10, 10, 4, false);
    expect(priceEvents(g, g.now)).toEqual([{ kind: 'none', mat: 'hide', price: 10, was: 10 }]);
    g.s.time += 7300;
    expect(priceEvents(g, g.now)).toEqual([]);
  });

  it('five at most, the furthest from what they were first', () => {
    const g = late();
    traded(g, 'hide', 10, 14, 6);
    traded(g, 'log_oak', 10, 5, 6);
    traded(g, 'bar_iron', 10, 16, 6);
    traded(g, 'ore_iron', 10, 7, 6);
    traded(g, 'fish_trout', 10, 10, 6, false);
    traded(g, 'log_pine', 10, 10, 6, false);
    expect(priceEvents(g, g.now).map((e) => [e.kind, e.mat])).toEqual([
      ['down', 'log_oak'], ['up', 'bar_iron'], ['down', 'ore_iron'], ['up', 'hide'], ['none', 'fish_trout'],
    ]);
  });
});
