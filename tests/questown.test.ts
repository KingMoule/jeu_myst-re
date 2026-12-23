// Whose act is it? A talk or a hand-over made through a quest's own button serves that quest only, two quests that wait on
// one person are done one after the other, and an order that filled while its player was away counts for the step that was
// running then, once (mail.ts `awayFill`; docs/design/town/quests2.md).
import { describe, expect, it } from 'vitest';
import type { DayPart } from '../src/render/daylight';
import { QUEST, QUESTS, REALM_QUEST, type QuestDef } from '../src/data/quests';
import { PERSON, type PersonId } from '../src/data/townsfolk';
import { charOf } from '../src/game/actor';
import { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { AWAY_FILLS, awayFill } from '../src/game/mail';
import { marketBuy, marketSell } from '../src/game/playerops';
import { handOverTo, newQuestSave, sanitizeQuests, talkTo } from '../src/game/quests';
import { migrate, saveJson } from '../src/game/save';
import { at } from './questkit';
import { peopled } from './r2live-kit';
import { as, fresh, heard, SEED, second } from './s33b-kit';
import { agentOrder, clearBook, leave, purse, rejoin, stock } from './s34-kit';

const def = (id: string, steps: QuestDef['steps']): QuestDef => {
  const d: QuestDef = { id, kind: 'chain', title: id, giver: { found: 'x' }, band: [1, 9], steps, reward: { gold: 1 }, journal: 'x' } as unknown as QuestDef;
  QUESTS.push(d);
  return (QUEST[id] = REALM_QUEST[id] = d);
};
const step = (goal: QuestDef['steps'][number]['goal']): QuestDef['steps'][number] => ({ text: 'x', sys: 'market', goal, mark: 'none' });
const end = step({ act: 'kill', n: 99 });
for (const id of ['q_test_give_a', 'q_test_give_b']) def(id, [step({ act: 'give', id: 'bar_iron', n: 6, extra: 'smith' }), end]);
def('q_test_sells', [step({ act: 'sell', id: 'log_ash', n: 5, extra: 'book' }), step({ act: 'buy', id: 'hide', n: 3, extra: 'book' }), step({ act: 'sell', id: 'log_ash', n: 5, extra: 'book' }), end]);
def('q_test_watch', [step({ act: 'kill', n: 2 }), end]);

const run = (s: number) => ({ s, c: 0, t: 0 });

describe("an act made through a quest's own button", () => {
  function town(part: DayPart) {
    const g = peopled(0);
    g.monsters.length = 0;
    g.wallClock = () => at(part);
    g.p.inv.fill(null);
    g.p.quests = newQuestSave();
    const by = (who: PersonId) => {
      const p = PERSON[who].bodies.map((b) => g.residentAt(b.key)).find((x) => x)!;
      [g.p.x, g.p.y] = [p.x, p.y];
    };
    return { g, by, s: (id: string) => g.p.quests!.a[id].s };
  }

  it('the same goods for the same keeper, asked by two quests: each hand-over takes its own and ends its own step', () => {
    const { g, by, s } = town('Day');
    g.p.quests!.a = { q_test_give_a: run(0), q_test_give_b: run(0) };
    addMat(g.p.inv, 'bar_iron', 12);
    by('smith');
    expect(handOverTo(g, 'q_test_give_b')).toBe(true);
    expect([s('q_test_give_a'), s('q_test_give_b'), countMat(g.p.inv, 'bar_iron')]).toEqual([0, 1, 6]);
    expect(handOverTo(g, 'q_test_give_a')).toBe(true);
    expect([s('q_test_give_a'), s('q_test_give_b'), countMat(g.p.inv, 'bar_iron')]).toEqual([1, 1, 0]);
  });

  it('two quests that wait to tell Linus at Dusk: told one after the other, in either order', () => {
    for (const order of [['q_left_over', 'q_light_owed'], ['q_light_owed', 'q_left_over']]) {
      const { g, by, s } = town('Dusk');
      g.p.quests!.a = { q_left_over: run(6), q_light_owed: run(1) };
      by('vault_clerk');
      expect(talkTo(g, 'vault_clerk', order[0])).toBe(true);
      expect([s('q_left_over'), s('q_light_owed')]).toEqual(order[0] === 'q_left_over' ? [7, 1] : [6, 2]);
      expect(talkTo(g, 'vault_clerk', order[1])).toBe(true);
      expect([s('q_left_over'), s('q_light_owed')]).toEqual([7, 2]);
    }
  });

  it('a deed addressed to no quest still counts for all that watch for it', () => {
    const { g, s } = town('Day');
    g.p.quests!.a = { q_test_sells: run(3), q_test_watch: run(0) };
    g.act('kill', 'boar', 2);
    expect([g.p.quests!.a.q_test_sells.c, s('q_test_watch')]).toEqual([2, 1]);
  });
});

describe('orders that fill while their player is away', () => {
  /** b with orders on the book for everything `q_test_sells` asks, at its step `s`; then they leave. */
  function gone(s: number, running = true) {
    const g = fresh();
    const b = second(g);
    clearBook(g, 'log_ash', 'hide');
    purse(g, b, 1000, { log_ash: 20 });
    as(g, b, () => {
      sanitizeQuests(g.p);
      if (running) g.p.quests!.a = { q_test_sells: run(s) };
      marketSell(g, 'log_ash', 10, 20);
      marketBuy(g, 'hide', 4, 10);
    });
    const [w] = g.s.agents;
    stock(w, 1000, { hide: 10 });
    const buy = (n: number) => expect(agentOrder(g, w, 'buy', 'log_ash', 10, n)).toBe(n);
    const sell = (n: number) => expect(agentOrder(g, w, 'sell', 'hide', 4, n)).toBe(n);
    return { g, b, doc: leave(g, b), buy, sell };
  }

  it('they count at the join in the order they filled, for the step that was running then, and only once', () => {
    const { g, b, doc, buy, sell } = gone(0);
    sell(2); // (nobody had asked for hides yet)
    buy(3);
    buy(2);
    sell(3);
    buy(4);
    expect(g.s.market.away![b.ref].fills).toEqual([['buy', 'hide', 2], ['sell', 'log_ash', 5], ['buy', 'hide', 3], ['sell', 'log_ash', 4]]);
    const said = heard(g);
    const back = rejoin(g, doc);
    expect(charOf(g, back).quests!.a.q_test_sells).toMatchObject({ s: 2, c: 4 });
    expect(said.map((x) => x.text.split(':')[0])).toEqual(['Your orders filled while you were away', 'q_test_sells', 'q_test_sells']);
    expect(g.s.market.away).toBeUndefined();
    expect(charOf(g, rejoin(g, leave(g, back))).quests!.a.q_test_sells).toMatchObject({ s: 2, c: 4 });
  });

  it('the realm restarted while they are away: the same count', () => {
    const { g, doc, buy } = gone(0);
    buy(5);
    const g2 = new Game(migrate(JSON.parse(saveJson(g.s))), SEED);
    expect(g2.s.market.away).toEqual(g.s.market.away);
    expect(charOf(g2, rejoin(g2, doc)).quests!.a.q_test_sells).toMatchObject({ s: 1, c: 0 });
  });

  it('a quest set aside, or none at all: paid as ever, nothing counted', () => {
    const none = gone(0, false);
    none.buy(5);
    expect(charOf(none.g, rejoin(none.g, none.doc)).quests!.a).toEqual({});
    const aside = gone(0);
    aside.doc.ch.quests!.a.q_test_sells.x = 1;
    aside.buy(5);
    expect(charOf(aside.g, rejoin(aside.g, aside.doc)).quests!.a.q_test_sells).toMatchObject({ s: 0, c: 0, x: 1 });
  });

  it(`never more than ${AWAY_FILLS} kept: past that only what is there already grows`, () => {
    const { g, b } = gone(0);
    for (let i = 0; i < 1000; i++) awayFill(g, b.ref, i % 2 ? 'buy' : 'sell', 'log_ash', 1);
    awayFill(g, b.ref, 'buy', 'hide', 1);
    const f = g.s.market.away![b.ref].fills!;
    expect(f).toHaveLength(AWAY_FILLS);
    expect(f.reduce((n, x) => n + x[2], 0)).toBe(1000);
  });

  it('a damaged list is mended: what is sound counts, a fill on top is kept, no throw', () => {
    for (const bad of [5, 'x', null, {}, [], [null, 3, ['sell'], ['sell', 'nope', 5], ['steal', 'log_ash', 5], ['sell', 'log_ash', NaN], ['sell', '__proto__', 5], ['sell', 'log_ash', -4], ['sell', 'log_ash', '5']], new Array(5000).fill(0)]) {
      const { g, b, doc, buy } = gone(0);
      g.s.market.away = { [b.ref]: { gold: 0, mats: {}, items: [], sales: 0, fills: JSON.parse(JSON.stringify(bad)) } };
      buy(2);
      expect(g.s.market.away[b.ref].fills).toEqual([['sell', 'log_ash', 2]]);
      expect(charOf(g, rejoin(g, doc)).quests!.a.q_test_sells).toMatchObject({ s: 0, c: 2 });
    }
  });

  it('solo has no such gap: an order that fills in the offline catch-up counts there and then', () => {
    const g = fresh();
    clearBook(g, 'log_pine');
    def('q_test_pine', [step({ act: 'sell', id: 'log_pine', n: 1, extra: 'book' }), end]);
    sanitizeQuests(g.p).a = { q_test_pine: run(0) };
    purse(g, g.actor, 0, { log_pine: 40 });
    marketSell(g, 'log_pine', 1, 40);
    expect(g.p.quests!.a.q_test_pine.s).toBe(0);
    g.sim.catchUp(7200);
    expect(g.p.quests!.a.q_test_pine.s).toBe(1);
    expect(g.s.market.away).toBeUndefined();
  });
});
