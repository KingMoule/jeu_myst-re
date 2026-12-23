// A resident's card (docs/design/town/ui.md §4, ticket U4, first half): its html, the buttons behind it (`Desk`), and
// the card itself on a stand-in element (there is no DOM in the tests).
import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAT } from '../src/data/items';
import { QUEST, QUESTS, REALM_QUEST, type QuestDef } from '../src/data/quests';
import { RECIPES } from '../src/data/recipes';
import { SEATS, TOWNSFOLK, type SeatId } from '../src/data/townsfolk';
import { escapeHtml } from '../src/core/util';
import { DAY_CYCLE_MS, dayPhase } from '../src/render/daylight';
import type { Game } from '../src/game/game';
import { addMat, countMat, removeMat } from '../src/game/inventory';
import { ensureNeeds } from '../src/game/needs';
import { newQuestSave } from '../src/game/quests';
import { REFUSAL } from '../src/game/ops';
import { DAWN_AT, NIGHT_AT, whereIs } from '../src/game/realm/townsfolk';
import { townOf } from '../src/game/realm/town';
import { seasonAt } from '../src/game/seasons';
import { townAnswer } from '../src/game/townanswers';
import { BOWL, PARCEL_LIFE, WEIGH_COST, WEIGH_MAT, setTownWire, type CardModel, type CardQuest, type CardRow, type TownWire } from '../src/game/townkit';
import { weigh, weighLists } from '../src/game/weigh';
import { realmDay } from '../src/game/ruins';
import { Renderer } from '../src/render/renderer';
import { Residents } from '../src/render/townsfolk';
import { ASK_MS, DONE_MS, DOUBLE_MS, ResidentCard, SHOW_MS, WAIT_MS, answerHtml, bindAnswer, cardHtml, deskOf, lineHtml } from '../src/ui/townsfolk';
import { madeOf, noteCraft, noteStore, takeStored } from '../src/ui/deeds';
import { echoAnswers } from '../src/net/opecho';
import type { UI } from '../src/ui/ui';
import { peopled } from './r2live-kit';

const atPhase = (phase: number): number => {
  const from = 1_800_000_000_000;
  return from + Math.round(((phase - dayPhase(from) + 1) % 1) * DAY_CYCLE_MS);
};
const NOON = atPhase((DAWN_AT + 0.3) % 1);
const NIGHT = atPhase(NIGHT_AT + 0.15);

const wire = (g: Game, over: Partial<TownWire> = {}): void => setTownWire(g, { beasts: [], pot: [0, []], marks: [], heads: 0, news: [], fair: {}, ...over });

/** The capital at noon, a quiet book, empty bags. */
/** The quests residents give in the game: done here, so a card holds what a test puts on it. */
const THEIRS = QUESTS.filter((q) => q.giver && 'person' in q.giver && !q.id.startsWith('q_test')).map((q) => q.id);

function town() {
  const g = peopled(3);
  g.monsters.length = 0;
  g.wallClock = () => NOON;
  g.s.market.orders = [];
  g.s.market.listings = [];
  g.s.contracts.open = [];
  ensureNeeds(g.s).open = [];
  g.p.inv.fill(null);
  g.p.stash.fill(null);
  g.p.equip = {};
  g.p.gold = 1000;
  g.p.quests = { ...newQuestSave(), d: [...THEIRS] };
  const t = g.world.towns![0];
  const station = (seat: SeatId) => g.world.stations.find((s) => s.id === TOWNSFOLK[seat].station && Math.hypot(s.x - t.x, s.y - t.y) < 60)!;
  const person = (seat: SeatId) => {
    const w = whereIs(townOf(t.plan.hub)!, TOWNSFOLK[seat].bodies[0].key, g.wallClock(), seasonAt(g.now).def.id);
    return w.home ? null : { x: t.x + w.x + 0.5, y: t.y + w.y + 0.5 };
  };
  const stand = (x: number, y: number) => void ([g.p.x, g.p.y] = [x, y]);
  const atStation = (seat: SeatId) => stand(station(seat).x + 0.5, station(seat).y + 0.5);
  const bid = (mat: string, price: number, qty: number) => void g.s.market.orders.push({ id: g.s.market.orders.length + 1, owner: 'a1', side: 'buy', mat, price, qty, created: g.now });
  const ask = (mat: string, price: number, qty: number) => void g.s.market.orders.push({ id: g.s.market.orders.length + 1, owner: 'a1', side: 'sell', mat, price, qty, created: g.now });
  /** A realm's page: ops leave and nothing comes back by itself. */
  const sent: [string, unknown[]][] = [];
  const page = () => (g.remoteOp = (name: string, args: unknown[]) => (sent.push([name, args]), 'ok'));
  /** The realm's answer to the oldest op of that name but `left`, as src/net/opecho.ts tells it. */
  const answer = (op: string, err?: string, left = 0) => g.emit('op', op, !err, err, undefined, left);
  return { g, t, station, person, stand, atStation, bid, ask, sent, page, answer };
}

const ids = (html: string) => [...html.matchAll(/data-row="([^"]*)"/g)].map((m) => m[1]);

/** Every disabled button names a reason that is written out. */
function reasons(html: string): string[] {
  const out: string[] = [];
  for (const [button] of html.matchAll(/<button[^>]*\sdisabled[^>]*>/g)) {
    const id = /aria-describedby="([^"]*)"/.exec(button)?.[1];
    out.push((id && new RegExp(`id="${id}">([^<]+)<`).exec(html)?.[1]) || '');
  }
  return out;
}

describe('the card: its html', () => {
  it('the name, the trade and place, and the question printed, for every seat', () => {
    const { g } = town();
    for (const seat of SEATS) {
      const html = cardHtml(townAnswer(g, seat, g.now));
      const d = TOWNSFOLK[seat];
      expect(html).toContain(`<div class="tf-q">${escapeHtml(d.question)}</div>`);
      expect(html).toContain(`>${escapeHtml(d.name)}<span class="sub">${`${d.trade}|${d.place}`.replaceAll(' ', '\u00a0').replace('|', ' · ')}</span>`);
      expect(html).toContain('role="status"');
      expect(html.indexOf('tf-q')).toBeLessThan(html.indexOf('tf-line'));
      expect(html.indexOf('tf-line')).toBeLessThan(html.indexOf('tf-answer'));
      expect(html.indexOf('tf-answer')).toBeLessThan(html.indexOf('tf-foot'));
    }
  });

  it('a place too strong for you: said in red, and the button still works', () => {
    const { g } = town();
    const m = townAnswer(g, 'courier', g.now);
    m.rows = [{ id: 'g', icon: '⛏', text: 'Iron Ore', danger: 'Too <strong> for you yet', act: { label: 'Pin the way', op: 'pin', args: [] } }];
    const html = answerHtml(m);
    expect(html).toContain('<div class="fs-xs bad">Too &lt;strong&gt; for you yet</div>');
    expect(html).not.toContain('disabled');
  });

  it('three rows at most, then the thin one; a button that cannot be pressed says why', () => {
    const { g } = town();
    g.p.goalsDone = ['gear']; // (past the beginning: tests/townbeginner.test.ts)
    wire(g, { pot: [0, ['Bram']], marks: [['gate', 0, 0, []], ['lamps', 3, 0, []], ['awnings', 3, 0, []]] });
    let disabled = 0;
    for (const seat of SEATS) {
      const m = townAnswer(g, seat, g.now);
      const html = answerHtml(m);
      expect(ids(html).filter((id) => !id.startsWith('mark:')).length).toBeLessThanOrEqual(3);
      expect(ids(html)).toEqual([...m.rows.map((r) => r.id), ...(m.mark ? [m.mark.id] : [])]);
      for (const why of reasons(html)) {
        expect(why).not.toBe('');
        disabled++;
      }
    }
    expect(disabled).toBeGreaterThan(3);
  });

  it("names are text: nothing of a player's or an item's is html", () => {
    const { g } = town();
    wire(g, { pot: [BOWL, ['<b>Ash</b>']] });
    const html = answerHtml(townAnswer(g, 'innkeeper', g.now));
    expect(html).toContain('&lt;b&gt;Ash&lt;/b&gt;');
    expect(html).not.toContain('<b>');
    expect(lineHtml([{ text: 'Sit, <b>.' }])).toBe('<div>"Sit, &lt;b&gt;."</div>');
  });

  it('the wardens speak in two lines', () => {
    expect(lineHtml([{ who: 'Wilf', text: 'Boots.' }, { who: 'Tib', text: 'He means good day.' }])).toBe('<div>Wilf: "Boots."</div><div>Tib: "He means good day."</div>');
  });

  it("the card's rows are the slate's rows, for every seat", () => {
    const { g } = town();
    wire(g, { pot: [BOWL, ['Bram']], marks: [['gate', 0, 0, []]] });
    for (const seat of SEATS) {
      const m = townAnswer(g, seat, g.now);
      const desk = deskOf(g, seat);
      expect(answerHtml(m, desk, 'slate').replaceAll('slate-why-', 'tf-why-')).toBe(answerHtml(m, desk));
    }
  });
});

describe('the buttons', () => {
  /** A seat's card as it is now, and its desk. */
  const at = (g: Game, seat: SeatId) => {
    const model = townAnswer(g, seat, g.now);
    const desk = deskOf(g, seat);
    desk.sync(model);
    return { model, desk, html: answerHtml(model, desk), row: (i = 0) => model.rows[i] };
  };
  const price = MAT.pot_heal_1.baseValue;
  const belt = (m: CardModel) => m.rows.findIndex((r) => r.id === 'belt:fill');

  it('a price is asked twice; a risen one goes back to the first step, and nothing is sent', () => {
    const k = town();
    k.page();
    k.ask('pot_heal_1', price, 3);
    let c = at(k.g, 'apothecary');
    expect(c.html).toContain(`Fill my belt · ${3 * price}g`);
    expect(c.html).not.toContain('data-do="pay"');
    const i = belt(c.model);
    c.desk.press(c.row(i), i, 'go', 0);
    expect(c.desk.reply).toEqual({ did: 'total', slots: { gold: String(3 * price) } });
    c = at(k.g, 'apothecary');
    expect(c.html).toContain(`>Pay ${3 * price}g</button>`);
    expect(c.html).toContain('>Not now</button>');
    expect(k.sent).toEqual([]);
    // "Not now"
    c.desk.press(c.row(i), i, 'no', 1);
    expect(at(k.g, 'apothecary').html).not.toContain('data-do="pay"');
    // armed, then the seller asks more
    c.desk.press(c.row(i), i, 'go', 2);
    k.g.s.market.orders[0].price = price + 1;
    c = at(k.g, 'apothecary');
    expect(c.html).not.toContain('data-do="pay"');
    expect(c.html).toContain(`Fill my belt · ${3 * price + 3}g`);
    expect(c.desk.reply).toEqual({ did: 'rose', slots: {} });
    // a "Pay" that was never offered pays nothing
    c.desk.press(c.row(i), i, 'pay', 3);
    expect(k.sent).toEqual([]);
    c.desk.press(c.row(i), i, 'pay', 4);
    expect(k.sent).toEqual([['townBelt', [3 * price + 3]]]);
    // refused by the realm: step one again, and the words under the row
    k.answer('townBelt', 'risen');
    c = at(k.g, 'apothecary');
    expect(c.html).not.toContain('data-do="pay"');
    expect(c.html).toContain(REFUSAL.risen);
  });

  it('a button sends once, however often it is pressed; with no answer it says so after five seconds and sends nothing again', () => {
    const k = town();
    k.page();
    k.bid('ore_copper', 9, 5);
    addMat(k.g.p.inv, 'ore_copper', 5);
    let c = at(k.g, 'trader');
    c.desk.press(c.row(), 0, 'go', 1000);
    c.desk.press(c.row(), 0, 'go', 1001);
    c = at(k.g, 'trader');
    expect(c.html).toMatch(/data-do="go"[^>]* disabled/);
    c.desk.press(c.row(), 0, 'go', 1002);
    expect(k.sent).toEqual([['townSell', ['ore_copper', 5, 9]]]);
    expect(c.desk.tick(1000 + WAIT_MS - 1)).toBe(false);
    expect(c.desk.tick(1000 + WAIT_MS)).toBe(true);
    c = at(k.g, 'trader');
    expect(c.html).toContain('No answer. Try again.');
    expect(c.html).not.toContain('disabled');
    expect(k.sent).toHaveLength(1);
  });

  it('a gift is asked about once more in the same button; time, another press or another count take the question back', () => {
    const k = town();
    k.page();
    wire(k.g, { marks: [['gate', 10, 0, []]] });
    addMat(k.g.p.inv, 'bar_iron', 9);
    addMat(k.g.p.inv, 'fish_minnow', 10);
    const c = () => at(k.g, 'smith');
    const mark = () => c().model.mark!;
    const { desk } = c();
    const asks = () => c().html.includes('>Give 9 for free?</button>');
    expect(c().html).toContain('>Give 9</button>');
    desk.press(mark(), 3, 'go', 1000);
    expect([asks(), c().html.includes('>Give 9</button>'), k.sent]).toEqual([true, false, []]);
    // a finger's double tap, which may not count itself, is no yes
    desk.press(mark(), 3, 'free', 1000 + DOUBLE_MS - 1);
    expect([asks(), k.sent]).toEqual([true, []]);
    // a few seconds
    expect(desk.tick(1000 + ASK_MS - 1)).toBe(false);
    expect(desk.tick(1000 + ASK_MS)).toBe(true);
    expect(asks()).toBe(false);
    // a yes to a question that is gone gives nothing
    desk.press(mark(), 3, 'free', 9000);
    expect([asks(), k.sent]).toEqual([false, []]);
    // another count is another question
    desk.press(mark(), 3, 'go', 10_000);
    removeMat(k.g.p.inv, 'bar_iron', 1);
    expect(c().html).toContain('>Give 8</button>');
    desk.press(mark(), 3, 'go', 11_000);
    expect(c().html).toContain('>Give 8 for free?</button>');
    // another press
    desk.press({ id: 'x', icon: '', text: '', act: { label: '', op: 'show', args: ['recipe', 'x'] } }, 0, 'go', 12_000);
    expect(c().html).toContain('>Give 8</button>');
    // yes
    desk.press(mark(), 3, 'go', 13_000);
    desk.press(mark(), 3, 'free', 14_000);
    expect(k.sent).toEqual([['markGive', ['gate', 8]]]);
    expect(c().html).toMatch(/data-do="go"[^>]* disabled[^>]*>Give 8</);
    // the pot asks as well
    const pot = at(k.g, 'innkeeper');
    const i = pot.model.rows.findIndex((r) => r.id === 'pot:give');
    pot.desk.press(pot.row(i), i, 'go', 0);
    expect(at(k.g, 'innkeeper').html).toContain('>Put 10 in for free?</button>');
    expect(k.sent).toHaveLength(1);
  });

  it('a lost connection: the op is tried once, and the card waits, then says there is no answer', () => {
    const k = town();
    let tries = 0;
    k.g.remoteOp = () => (tries++, k.g.toast('The realm is out of reach for a moment.'), 'ok');
    addMat(k.g.p.stash, 'ore_copper', 6);
    k.g.s.contracts.open.push({ id: 1, patron: 'the Quartermaster', mat: 'ore_copper', qty: 6, gold: 100, skill: 'smithing', xp: 10, postedAt: k.g.now, expiresAt: k.g.now + 3600 });
    const c = at(k.g, 'vault_clerk');
    c.desk.press(c.row(), 0, 'go', 0);
    c.desk.press(c.row(), 0, 'go', 1);
    c.desk.tick(WAIT_MS);
    c.desk.tick(WAIT_MS * 3);
    expect([tries, at(k.g, 'vault_clerk').html.includes('No answer. Try again.')]).toEqual([1, true]);
  });

  it('done: the row says so where it stood for four seconds, then the fresh answer', () => {
    const k = town();
    k.page();
    k.bid('ore_copper', 9, 12);
    k.bid('hide', 30, 5);
    addMat(k.g.p.inv, 'ore_copper', 12);
    addMat(k.g.p.inv, 'hide', 5);
    let c = at(k.g, 'trader');
    const i = c.model.rows.findIndex((r) => r.id === 'sell:ore_copper');
    c.desk.press(c.row(i), i, 'go', 0);
    // the yes, then the server's patch: the goods are gone, the gold is in
    k.answer('townSell');
    expect(c.desk.tick(50)).toBe(false);
    removeMat(k.g.p.inv, 'ore_copper', 12);
    k.g.p.gold += 105;
    k.g.s.market.orders.shift();
    expect(c.desk.tick(100)).toBe(true);
    expect(c.desk.reply).toEqual({ did: 'sold', slots: { gold: '105' } });
    c = at(k.g, 'trader');
    expect(c.html).toContain('✓ Sold 12 Copper Ores · 105g');
    expect(c.html.indexOf('✓')).toBeLessThan(i ? c.html.length : c.html.indexOf('data-row="sell:hide"'));
    expect(c.html.match(/class="recipe/g)!.length).toBeLessThanOrEqual(3);
    expect(c.desk.acts.sale).toEqual({ mat: 'ore_copper', gold: '105' });
    c.desk.reply = undefined;
    c.desk.tick(99 + DONE_MS);
    expect(at(k.g, 'trader').html).toContain('✓');
    c.desk.tick(100 + DONE_MS);
    expect(c.desk.reply).toBe('fresh');
    expect(at(k.g, 'trader').html).not.toContain('✓');
  });

  it('a refusal is written under its row, or where it stood when the row is gone', () => {
    const k = town();
    k.page();
    k.bid('ore_copper', 9, 5);
    addMat(k.g.p.inv, 'ore_copper', 5);
    const c = at(k.g, 'trader');
    c.desk.press(c.row(), 0, 'go', 0);
    k.g.s.market.orders = [];
    k.answer('townSell', 'first');
    const html = at(k.g, 'trader').html;
    expect(html).toContain(REFUSAL.first);
    expect(html).not.toContain('<button');
    // nothing waited for: an answer to nobody
    k.answer('townSell', 'range');
    expect(at(k.g, 'trader').html).toContain(REFUSAL.first);
  });

  it('never "Sold" without a yes: the goods going another way settle nothing; a yes with nothing to show names no number', () => {
    const k = town();
    k.page();
    k.bid('ore_copper', 9, 5);
    addMat(k.g.p.inv, 'ore_copper', 5);
    const c = at(k.g, 'trader');
    c.desk.press(c.row(), 0, 'go', 0);
    // dropped, or sold elsewhere, while the op is away; and somebody's toast
    removeMat(k.g.p.inv, 'ore_copper', 5);
    k.g.toast(REFUSAL.first);
    c.desk.tick(500);
    expect(answerHtml(c.model, c.desk)).not.toMatch(/✓|bad/);
    k.answer('townSell', 'missing');
    expect(answerHtml(c.model, c.desk)).toContain(REFUSAL.missing);
    expect(answerHtml(c.model, c.desk)).not.toContain('✓');
    // a yes whose goods do not move within a second
    addMat(k.g.p.inv, 'ore_copper', 5);
    c.desk.press(c.row(), 0, 'go', 1000);
    k.answer('townSell');
    c.desk.tick(1100);
    expect(answerHtml(c.model, c.desk)).not.toContain('✓');
    c.desk.tick(1100 + SHOW_MS);
    expect(answerHtml(c.model, c.desk)).toContain('✓ Sold<');
    expect(c.desk.acts.sale).toBeUndefined();
  });

  it('a refusal is never silent: the game said its own words, or a word of tomorrow', () => {
    const k = town();
    k.page();
    k.bid('ore_copper', 9, 5);
    addMat(k.g.p.inv, 'ore_copper', 5);
    for (const err of ['said', 'of_tomorrow']) {
      const c = at(k.g, 'trader');
      c.desk.press(c.row(), 0, 'go', 0);
      k.answer('townSell', err);
      expect(at(k.g, 'trader').html).toContain(REFUSAL.refused);
    }
  });

  it('a late answer belongs to the op it answers, not to the next one', () => {
    const k = town();
    k.page();
    k.bid('ore_copper', 9, 5);
    addMat(k.g.p.inv, 'ore_copper', 5);
    let c = at(k.g, 'trader');
    c.desk.press(c.row(), 0, 'go', 0);
    c.desk.tick(WAIT_MS);
    c = at(k.g, 'trader');
    expect(c.html).toContain('No answer');
    c.desk.press(c.row(), 0, 'go', 6000);
    // the first one's yes, the second still out: sold once, and the second is refused under its own row
    k.answer('townSell', undefined, 1);
    removeMat(k.g.p.inv, 'ore_copper', 5);
    k.g.p.gold += 44;
    c.desk.tick(6100);
    expect(answerHtml(c.model, c.desk)).toContain('✓ Sold 5 Copper Ores · 44g');
    k.answer('townSell', 'missing');
    c.desk.tick(6100 + DONE_MS);
    expect(answerHtml(c.model, c.desk)).toContain(REFUSAL.missing);
    // one that was never answered at all (a fresh snapshot): the next answer is the newest one's
    addMat(k.g.p.inv, 'ore_copper', 5);
    c.desk.press(c.row(), 0, 'go', 20_000);
    c.desk.tick(20_000 + WAIT_MS);
    c.desk.press(c.row(), 0, 'go', 26_000);
    k.answer('townSell', 'first');
    expect(answerHtml(c.model, c.desk)).toContain(REFUSAL.first);
    expect(c.desk.sent).toBeUndefined();
  });

  it('the connection goes: what was out has no answer, and nobody answers it later', () => {
    const k = town();
    k.page();
    k.bid('ore_copper', 9, 5);
    addMat(k.g.p.inv, 'ore_copper', 5);
    const c = at(k.g, 'trader');
    c.desk.press(c.row(), 0, 'go', 0);
    k.g.emit('link', false);
    expect(at(k.g, 'trader').html).toContain('No answer. Try again.');
    k.answer('townSell');
    c.desk.tick(10);
    c.desk.tick(10 + SHOW_MS);
    expect(at(k.g, 'trader').html).not.toContain('✓');
  });

  it('the bowl: eaten when the day is marked; the last one gone to another is answered', () => {
    const k = town();
    k.page();
    wire(k.g, { pot: [BOWL, []] });
    let c = at(k.g, 'innkeeper');
    c.desk.press(c.row(), 0, 'go', 0);
    k.answer('potEat', 'empty');
    expect(c.desk.reply).toEqual({ did: 'lastBowl', slots: {} });
    c.desk.press(c.row(), 0, 'go', 1);
    k.answer('potEat');
    k.g.p.town = { bowl: Math.floor(k.g.now / 86400) };
    c.desk.tick(2);
    c = at(k.g, 'innkeeper');
    expect(c.html).toContain('✓ Ate a bowl');
    expect(k.sent.map((s) => s[0])).toEqual(['potEat', 'potEat']);
  });

  it('with no server between, the op runs and the row is done at once', () => {
    const k = town();
    k.atStation('trader');
    k.bid('ore_copper', 9, 5);
    addMat(k.g.p.inv, 'ore_copper', 5);
    const c = at(k.g, 'trader');
    c.desk.press(c.row(), 0, 'go', 0);
    expect(countMat(k.g.p.inv, 'ore_copper')).toBe(0);
    expect(at(k.g, 'trader').html).toContain('✓ Sold 5 Copper Ores');
  });
});

// ------------------------------------------------------------------------------------------------ the card itself
class Fake {
  innerHTML = '';
  id = '';
  className = '';
  tabIndex = 0;
  focused = 0;
  onclick: ((e: unknown) => void) | null = null;
  onchange: ((e: unknown) => void) | null = null;
  onkeydown: ((e: unknown) => void) | null = null;
  handlers: Record<string, (e?: unknown) => void> = {};
  readonly kids = new Map<string, Fake>();
  private classes = new Set<string>();
  classList = { add: (c: string) => this.classes.add(c), remove: (c: string) => this.classes.delete(c), contains: (c: string) => this.classes.has(c) };
  setAttribute() {}
  appendChild() {}
  contains = () => false;
  focus() {
    this.focused++;
  }
  addEventListener(type: string, fn: (e?: unknown) => void) {
    this.handlers[type] = fn;
  }
  querySelector(sel: string): Fake {
    let k = this.kids.get(sel);
    if (!k) this.kids.set(sel, (k = new Fake()));
    return k;
  }
}

describe('the card', () => {
  /** The page's listeners, as `document` has them. */
  const page: Record<string, (e: unknown) => void> = {};
  beforeEach(() => void vi.stubGlobal('document', { createElement: () => new Fake(), activeElement: null, addEventListener: (type: string, fn: (e: unknown) => void) => void (page[type] = fn) }));
  afterEach(() => void vi.unstubAllGlobals());

  function staged() {
    const k = town();
    k.page();
    let now = 100_000;
    let closedStations = 0;
    const went: unknown[] = [];
    const profile = { isOpen: false, close: () => void (profile.isOpen = false) };
    const ui = {
      root: { appendChild() {} },
      profile,
      chatFocused: false,
      openStation: () => void closedStations++,
      goToStation: (st: unknown) => void went.push(st),
      showInStation: (...a: unknown[]) => void went.push(a),
      hideTip() {},
      clearOf() {},
      underFrame() {},
    } as unknown as UI;
    const card = new ResidentCard(ui, k.g, () => now);
    const el = card.el as unknown as Fake;
    const part = (name: 'line' | 'answer' | 'foot') => el.querySelector(`.tf-${name}`);
    /** Time on the page, frame by frame. */
    const pass = (ms: number) => {
      for (let t = 0; t < ms; t += 250) {
        now += 250;
        card.update(0.25);
      }
    };
    const click = (row: string, what: string, detail = 1) => {
      const button = { dataset: { do: what }, disabled: false, closest: () => ({ dataset: { row } }) };
      part('answer').onclick!({ target: { closest: () => button }, detail });
    };
    const foot = (attr: string) => el.handlers.click({ target: { closest: () => ({ hasAttribute: (a: string) => a === attr }) } });
    return { ...k, card, el, part, pass, click, foot, profile, went, ui, closed: () => closedStations };
  }

  it('opens with the frame, a line, the rows and the foot; takes the focus; closes the profile and a station', () => {
    const k = staged();
    k.profile.isOpen = true;
    k.atStation('smith');
    k.card.open('smith');
    expect([k.card.isOpen, k.el.classList.contains('open'), k.profile.isOpen, k.closed(), k.el.focused]).toEqual([true, true, false, 1, 1]);
    expect(k.el.innerHTML).toContain('What should I wear next?');
    expect(k.part('line').innerHTML).toMatch(/^<div>".+"<\/div>$/);
    expect(k.part('foot').innerHTML).toContain('Open the Forge');
    expect(k.part('foot').innerHTML).toContain('The Bellfounders:');
    k.foot('data-close');
    expect([k.card.isOpen, k.el.innerHTML]).toEqual([false, '']);
  });

  it("a resident's quest claimed on the card: their word on it, once the realm says so (quests2.md)", () => {
    const def: QuestDef = {
      id: 'q_fair_day', kind: 'chain', title: 'One Fair Day', giver: { person: 'trader' }, band: [1, 9],
      steps: [{ text: 'Look.', sys: 'hearth', goal: { act: 'use', id: 'gw_lookout', n: 1 }, mark: 'none' }], reward: { gold: 10 }, journal: 'Done.',
    };
    const was: [number, QuestDef | undefined, QuestDef | undefined] = [QUESTS.findIndex((d) => d.id === def.id), QUEST[def.id], REALM_QUEST[def.id]];
    const had = QUESTS[was[0]];
    if (had) QUESTS[was[0]] = def;
    else QUESTS.push(def);
    QUEST[def.id] = REALM_QUEST[def.id] = def;
    try {
      const k = staged();
      k.g.p.goalsDone = ['gear'];
      k.g.p.quests = { ...newQuestSave(), a: { [def.id]: { s: 1, c: 0, t: 0 } } };
      k.atStation('trader');
      k.card.open('trader');
      const button = { dataset: { do: 'quest', act: '0' }, disabled: false, closest: () => null };
      k.part('answer').onclick!({ target: { closest: () => button }, detail: 1 });
      expect(k.sent.map((s) => s[0])).toEqual(['questClaim']);
      delete k.g.p.quests!.a[def.id];
      k.g.p.quests!.d.push(def.id);
      k.answer('questClaim');
      k.pass(500);
      expect(k.part('line').innerHTML).toContain('I was a boot once');
    } finally {
      if (had) QUESTS[was[0]] = had;
      else QUESTS.splice(QUESTS.indexOf(def), 1);
      if (was[1]) QUEST[def.id] = was[1];
      else delete QUEST[def.id];
      if (was[2]) REALM_QUEST[def.id] = was[2];
      else delete REALM_QUEST[def.id];
    }
  });

  it('the wardens: two lines on one card', () => {
    const k = staged();
    k.atStation('gate_wardens');
    k.card.open('gate_wardens');
    expect(k.part('line').innerHTML).toMatch(/^<div>Wilf: ".+"<\/div><div>Tib: ".+"<\/div>$/);
  });

  it('open 4.4 tiles from the station and far from the person; closed 4.6 from both', () => {
    const k = staged();
    const st = k.station('courier');
    const kit = k.person('courier')!;
    // (away from Kit, whichever way that is)
    const d = Math.hypot(st.x + 0.5 - kit.x, st.y + 0.5 - kit.y);
    const [ux, uy] = [(st.x + 0.5 - kit.x) / d, (st.y + 0.5 - kit.y) / d];
    expect(d).toBeGreaterThan(10);
    k.stand(st.x + 0.5 + ux * 4.4, st.y + 0.5 + uy * 4.4);
    k.card.open('courier');
    k.pass(2000);
    expect(k.card.isOpen).toBe(true);
    k.stand(st.x + 0.5 + ux * 4.6, st.y + 0.5 + uy * 4.6);
    k.pass(500);
    expect(k.card.isOpen).toBe(false);
  });

  it('by night, everyone home, the station still holds it; the profile and a fall close it', () => {
    const k = staged();
    k.g.wallClock = () => NIGHT;
    k.atStation('trader');
    k.card.open('trader');
    k.pass(2000);
    expect(k.card.isOpen).toBe(true);
    k.profile.isOpen = true;
    k.pass(250);
    expect([k.card.isOpen, k.profile.isOpen]).toEqual([false, true]);
    k.card.open('trader');
    k.g.emit('death');
    expect(k.card.isOpen).toBe(false);
  });

  it('closed, nothing is built; open, it redraws once a second, and not under a finger', () => {
    const k = staged();
    k.atStation('trader');
    k.bid('ore_copper', 9, 5);
    k.pass(3000);
    expect([k.el.innerHTML, k.el.kids.size]).toEqual(['', 0]);
    k.card.open('trader');
    expect(k.part('answer').innerHTML).toBe('');
    addMat(k.g.p.inv, 'ore_copper', 5);
    k.el.handlers.pointerdown();
    k.pass(3000);
    expect(k.part('answer').innerHTML).toBe('');
    k.el.handlers.pointerup();
    k.pass(250);
    expect(k.part('answer').innerHTML).toContain('sell:ore_copper');
  });

  it('a gift: a double click is no yes; a press beside the buttons, or closing, takes the question back', () => {
    const k = staged();
    k.atStation('innkeeper');
    addMat(k.g.p.inv, 'fish_minnow', 10);
    k.card.open('innkeeper');
    const asks = () => k.part('answer').innerHTML.includes('for free?');
    k.click('pot:give', 'go');
    expect(asks()).toBe(true);
    k.click('pot:give', 'free', 2);
    k.pass(500);
    expect([asks(), k.sent]).toEqual([true, []]);
    page.pointerdown({ target: { closest: () => null } });
    k.pass(250);
    expect(asks()).toBe(false);
    k.click('pot:give', 'go');
    k.card.close();
    k.card.open('innkeeper');
    expect(asks()).toBe(false);
    k.click('pot:give', 'go');
    k.pass(500);
    page.pointerdown({ target: { closest: () => ({}) } });
    k.click('pot:give', 'free');
    expect(k.sent).toEqual([['potGive', ['fish_minnow', 10]]]);
  });

  it('a double click sends once; done, the line answers, then the row clears', () => {
    const k = staged();
    k.atStation('trader');
    k.bid('ore_copper', 9, 5);
    addMat(k.g.p.inv, 'ore_copper', 5);
    k.card.open('trader');
    k.click('sell:ore_copper', 'go');
    k.click('sell:ore_copper', 'go', 2);
    expect(k.sent).toHaveLength(1);
    expect(k.part('answer').innerHTML).toContain('disabled');
    k.answer('townSell');
    removeMat(k.g.p.inv, 'ore_copper', 5);
    k.g.p.gold += 44;
    k.pass(250);
    expect(k.part('answer').innerHTML).toContain('✓ Sold 5 Copper Ores · 44g');
    expect(k.part('line').innerHTML).toContain('44');
    k.pass(DONE_MS);
    expect(k.part('answer').innerHTML).not.toContain('✓');
  });

  it('the second click of a double click does not pay', () => {
    const k = staged();
    k.atStation('apothecary');
    k.ask('pot_heal_1', MAT.pot_heal_1.baseValue, 3);
    k.card.open('apothecary');
    k.click('belt:fill', 'go');
    k.click('belt:fill', 'pay', 2);
    expect(k.sent).toEqual([]);
    k.click('belt:fill', 'pay');
    expect(k.sent.map((s) => s[0])).toEqual(['townBelt']);
  });

  it("the foot goes to the station; a resident's own page actions send nothing", () => {
    const k = staged();
    k.atStation('courier');
    const ground = k.station('courier');
    wire(k.g, { grounds: { ore_copper: [['The Cut', ground.x + 40, ground.y, [1, 5], 60]] } });
    const pins: unknown[] = [];
    k.g.world.guide!.setGround = (at) => void pins.push(at);
    k.g.s.contracts.open.push({ id: 1, patron: 'the Quartermaster', mat: 'ore_copper', qty: 6, gold: 100, skill: 'smithing', xp: 10, postedAt: k.g.now, expiresAt: k.g.now + 3600 });
    k.card.open('courier');
    k.click('ground:ore_copper:0', 'go');
    expect(pins).toEqual([{ x: ground.x + 40, y: ground.y, name: 'The Cut', band: [1, 5] }]);
    expect(k.sent).toEqual([]);
    expect(deskOf(k.g, 'courier').acts.pin).toMatchObject({ mat: 'ore_copper', name: 'The Cut' });
    // a parcel's pin takes its place on the ground: nobody asks after the copper any more
    deskOf(k.g, 'courier').press({ id: 'parcel', icon: '', text: '', act: { label: 'Pin the way', op: 'pin', args: [1, 2, 'Sallowmere', 1, 5] } }, 0, 'go', 0);
    expect(deskOf(k.g, 'courier').acts.pin).toBeUndefined();
    k.foot('data-foot');
    expect([k.card.isOpen, k.went]).toEqual([false, [ground]]);
  });

  it('Linus: a notice filled by somebody else is said, with the goods still yours; one that ran out, or goods that went, are not', () => {
    const k = staged();
    k.atStation('vault_clerk');
    const line = () => k.part('line').innerHTML;
    const post = (id: number, life: number) => k.g.s.contracts.open.push({ id, patron: 'the Quartermaster', mat: 'ore_copper', qty: 6, gold: 100, skill: 'smithing', xp: 10, postedAt: k.g.now, expiresAt: k.g.now + life });
    addMat(k.g.p.stash, 'ore_copper', 20);
    post(1, 3600);
    k.card.open('vault_clerk');
    expect(k.part('answer').innerHTML).toContain('notice:1');
    k.g.s.contracts.open = [];
    k.pass(1250);
    expect(line()).toContain('Somebody filled that one first');
    post(2, 3);
    k.card.open('vault_clerk');
    k.g.s.contracts.open = [];
    k.pass(1250);
    expect(line()).not.toContain('Somebody filled');
    post(3, 3600);
    k.card.open('vault_clerk');
    k.g.p.stash.fill(null);
    k.pass(1250);
    expect(k.part('answer').innerHTML).not.toContain('notice:3');
    expect(line()).not.toContain('Somebody filled');
  });

  it('an answer that throws rests that card a minute', () => {
    const k = staged();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    k.atStation('gate_wardens');
    wire(k.g, { beasts: null as unknown as TownWire['beasts'] });
    k.card.open('gate_wardens');
    wire(k.g);
    k.card.open('gate_wardens');
    expect([k.card.isOpen, log.mock.calls.length]).toEqual([false, 1]);
    k.pass(60_000);
    k.card.open('gate_wardens');
    expect(k.card.isOpen).toBe(true);
    log.mockRestore();
  });
});

describe('what the page remembers of your own acts', () => {
  it('a good put in the Vault, once, and only when it is there', () => {
    const { g } = town();
    addMat(g.p.inv, 'ore_copper', 5);
    noteStore(g, 0);
    expect(takeStored(g)).toBeUndefined();
    addMat(g.p.stash, 'ore_copper', 5);
    expect(takeStored(g)).toEqual({ n: 1, mat: 'ore_copper' });
    expect(takeStored(g)).toBeUndefined();
  });

  it("a draught of the town's Alembic and a piece of its Forge, once they are made; nothing made outside", () => {
    const { g, atStation, stand, t } = town();
    atStation('apothecary');
    noteCraft(g, 'brew_heal_1');
    expect(madeOf(g, 'brewed')).toBeUndefined();
    g.p.stats.crafted++;
    expect(madeOf(g, 'brewed')).toBe(MAT.pot_heal_1.name);
    atStation('smith');
    const piece = RECIPES.find((r) => r.station === 'forge' && r.outGear)!;
    noteCraft(g, piece.id);
    // (begun, then left for a bar: the piece was never made)
    noteCraft(g, RECIPES.find((r) => r.station === 'forge' && r.outMat)!.id);
    g.p.stats.crafted++;
    expect(madeOf(g, 'lastPiece')).toBeUndefined();
    stand(t.x + 200, t.y);
    noteCraft(g, piece.id);
    g.p.stats.crafted++;
    expect(madeOf(g, 'lastPiece')).toBeUndefined();
    atStation('smith');
    noteCraft(g, piece.id);
    g.p.stats.crafted++;
    expect(madeOf(g, 'lastPiece')).toBe(piece.name);
  });

  it("an op's answer is told after the binding's own hook, with how many of its name still wait", () => {
    const { g } = town();
    const heard: unknown[] = [];
    const pending = new Map([[7, { o: 'townSell', at: 0 }], [8, { o: 'potEat', at: 0 }]]);
    const view = { pending, onOpAnswer: (o: string) => void heard.push(o) } as unknown as Parameters<typeof echoAnswers>[1];
    echoAnswers(g, view);
    g.on('op', (...a: unknown[]) => heard.push(a));
    view.onOpAnswer!('townSell', false, 'first');
    expect(heard).toEqual(['townSell', ['townSell', false, 'first', undefined, 1]]);
  });
});

describe('slice B2 on the card (ticket B2-10)', () => {
  /** Two quests of the wardens': one to take on and answer, one whose answer is a riddle's (whom to ask). */
  const CARD: QuestDef = {
    id: 'q_test_card', kind: 'chain', title: '<b>Toll</b>', giver: { person: 'gate_wardens' }, band: [1, 9], clue: 'Who <b>takes</b> the toll?',
    steps: [{ text: 'Tell the wardens who.', sys: 'adventurers', goal: { act: 'talk', id: 'gate_wardens', n: 1, extra: 'wat' }, choices: [{ id: 'jaw', label: 'Gristlejaw' }, { id: 'wat', label: 'Wat' }, { id: 'no', label: 'Nobody <b>' }], mark: 'none' }],
    reward: { gold: 10 }, journal: 'Done.',
  };
  const GUESS: QuestDef = {
    id: 'q_test_guess', kind: 'riddle', title: 'Whom', giver: { person: 'courier' }, band: [1, 9],
    steps: [{ text: 'Ask the one.', sys: 'adventurers', goal: { act: 'talk', id: 'vault_clerk', n: 1 }, guess: true, mark: 'none' }],
    reward: { gold: 10 }, journal: 'Done.',
  };
  beforeAll(() => {
    for (const d of [CARD, GUESS]) (QUESTS.push(d), (QUEST[d.id] = REALM_QUEST[d.id] = d));
  });
  afterAll(() => {
    for (const d of [CARD, GUESS]) (QUESTS.splice(QUESTS.indexOf(d), 1), delete QUEST[d.id], delete REALM_QUEST[d.id]);
  });
  afterEach(() => void vi.unstubAllGlobals());

  /** `town()` with the Questbook open. */
  const booked = () => {
    const k = town();
    k.g.p.goalsDone = ['gear'];
    return k;
  };
  const model = (g: Game, seat: SeatId, rows: CardRow[] = [], quest?: CardQuest): CardModel => ({ ...townAnswer(g, seat, g.now), rows, quest });
  /** Presses a button of `answerHtml`'s box, as the browser would. */
  const box = (m: CardModel, g: Game) => {
    const el = {} as HTMLElement;
    bindAnswer(el, m, deskOf(g, m.seat), () => {}, () => {}, () => 0);
    return (dataset: Record<string, string>, row: string, detail = 1) => el.onclick!({ target: { closest: () => ({ dataset, disabled: false, closest: () => ({ dataset: { row } }) }) }, detail } as unknown as PointerEvent);
  };

  it('a row with `bar` [7, 12] draws role="progressbar" aria-valuenow="7" aria-valuemax="12"; one without draws none', () => {
    const { g } = town();
    const row: CardRow = { id: 'tally', icon: '⚔', text: 'Hedge <Bandits>: 7 of 12', bar: [7, 12] };
    const html = answerHtml(model(g, 'gate_wardens', [row]));
    for (const part of ['role="progressbar"', 'aria-valuenow="7"', 'aria-valuemax="12"', 'aria-label="Hedge &lt;Bandits&gt;: 7 of 12"', 'width:58%']) expect(html).toContain(part);
    expect(answerHtml(model(g, 'gate_wardens', [{ ...row, bar: undefined }]))).not.toContain('progressbar');
  });

  it('the quest row stands between the greeting and the answer: scroll, title, text, a button an answer; three answers wrap at 390 px and each is 44 px high; a name with <b> comes out escaped', () => {
    const k = booked();
    expect(townAnswer(k.g, 'gate_wardens', k.g.now).quest).toMatchObject({ id: 'q_test_card', title: '<b>Toll</b>' });
    expect(townAnswer(k.g, 'trader', k.g.now).quest).toBeUndefined();
    const quest: CardQuest = { id: 'q', title: '<b>Toll</b>', text: 'Who <b>?', acts: ['Gristlejaw', 'Wat', '<b>'].map((label) => ({ label, op: 'townTalk' as const, args: ['gate_wardens', 'q', label], ...(label === 'Wat' && { why: 'Not <yet>.' }) })) };
    const m = model(k.g, 'gate_wardens', [{ id: 'beast:x', icon: '💀', text: 'Somebody' }], quest);
    const html = answerHtml(m);
    expect(ids(html)).toEqual(['quest:q', 'beast:x']);
    const frame = cardHtml(m);
    expect(frame.indexOf('tf-line')).toBeLessThan(frame.indexOf('tf-answer'));
    expect(html).toContain('<span class="ic">📜</span>');
    expect([...html.matchAll(/class="primary" data-do="quest" data-act="(\d)"/g)].map((x) => x[1])).toEqual(['0', '1', '2']);
    expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;b&gt;Toll&lt;/b&gt;');
    expect(reasons(html)).toEqual(['Not &lt;yet&gt;.']);
    const css = readFileSync(new URL('../src/ui/townsfolk.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.tf-acts \{[^}]*flex-wrap: wrap/);
    expect(css).toMatch(/pointer: coarse\) \{\s*\.tf-answer button[^}]*min-height: 44px/);
    // no quest, no row
    expect(answerHtml(model(k.g, 'gate_wardens'))).toBe('');
  });

  it("the quest row's buttons go through the desk: sent once, waiting, a refusal in the realm's words; a double click keeps no choice", () => {
    const k = booked();
    k.page();
    k.atStation('gate_wardens');
    const offered = townAnswer(k.g, 'gate_wardens', k.g.now);
    const press = box(offered, k.g);
    press({ do: 'quest', act: '0' }, 'quest:q_test_card');
    press({ do: 'quest', act: '0' }, 'quest:q_test_card');
    expect(k.sent).toEqual([['questAccept', ['q_test_card']]]);
    const desk = deskOf(k.g, 'gate_wardens');
    expect(answerHtml(offered, desk)).toMatch(/data-do="quest"[^>]* disabled/);
    k.g.emit('op', 'questAccept', false, 'refused', 'Set one aside first.', 0);
    expect(answerHtml(offered, desk)).toContain('Set one aside first.');
    expect(answerHtml(offered, desk)).not.toContain('disabled');
    // (the quest row gone, the words stay)
    expect(answerHtml(model(k.g, 'gate_wardens'), desk)).toContain('Set one aside first.');
    press({ do: 'quest', act: '0' }, 'quest:q_test_card', 2);
    expect(k.sent).toHaveLength(1);
  });

  it('with no server the runner answers at once: taken on, then the choices; greeted again, no other word is added', () => {
    const k = booked();
    const at = k.g.residentAt(TOWNSFOLK.gate_wardens.bodies[0].key)!;
    k.stand(at.x, at.y);
    const desk = deskOf(k.g, 'gate_wardens');
    desk.ask(townAnswer(k.g, 'gate_wardens', k.g.now).quest!, 0, 0);
    let m = townAnswer(k.g, 'gate_wardens', k.g.now);
    expect([m.quest!.acts.map((a) => a.op), desk.sent, desk.done, desk.reply]).toEqual([['townTalk', 'townTalk', 'townTalk'], undefined, undefined, 'fresh']);
    // a finger's double tap falls on the choices the first one brought: it is no choice
    desk.ask(m.quest!, 1, DOUBLE_MS - 1);
    expect(townAnswer(k.g, 'gate_wardens', k.g.now).quest).toEqual(m.quest);
    desk.ask(m.quest!, 1, DOUBLE_MS);
    m = townAnswer(k.g, 'gate_wardens', k.g.now);
    expect(m.quest!.acts.map((a) => a.op)).toEqual(['questClaim']);
  });

  it('a scroll over whoever scrollsOf names, none for a riddle that asks whom to ask, and it gives way to the plate', () => {
    // a canvas that keeps the size it is given and forgets the rest
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: (_, key) => (w: number, h: number) => (key === 'createImageData' ? { data: new Uint8ClampedArray(w * h * 4) } : { addColorStop() {} }), set: () => true }) }) });
    const k = booked();
    const residents = new Residents();
    residents.on = true;
    residents.update(k.g, 1);
    expect([...residents.scrolls].sort()).toEqual(['courier', 'gate_wardens']);
    // asked once a second...
    k.g.p.goalsDone = [];
    k.g.p.quests = undefined; // (one with a questbook is past the beginning: bookOpen)
    residents.update(k.g, 1.5);
    expect(residents.scrolls.size).toBe(2);
    residents.update(k.g, 2);
    expect(residents.scrolls.size).toBe(0);
    // ...and at once when a quest moves
    k.g.p.goalsDone = ['gear'];
    k.g.p.quests = { a: { q_test_guess: { s: 0, c: 0, t: k.g.now } }, d: ['q_test_card', ...THEIRS], rc: {}, titles: [] } as unknown as NonNullable<Game['p']['quests']>;
    k.g.emit('quests');
    residents.update(k.g, 2.1);
    expect([...residents.scrolls]).toEqual([]);
    k.g.p.quests = undefined;
    k.g.emit('quests');
    residents.update(k.g, 2.2);
    const warden = residents.list.find((r) => r.seat === 'gate_wardens' && r.out)!;
    const drawn = (named: number) => {
      const at: number[] = [];
      const self = { __proto__: Renderer.prototype, residents, waysiders: { list: [] }, g: k.g, t: 0, zoom: 2.5, reducedMotion: null, labelAlpha: new Map([[warden.body.key, named]]), ctx: { drawImage: (_: unknown, _x: number, y: number) => void at.push(y) }, worldToScreen: (x: number, y: number) => [x * 40, y * 40] };
      (Renderer.prototype as unknown as { flushScrolls(): void }).flushScrolls.call(self);
      return at;
    };
    const [bare, named] = [drawn(0), drawn(1)];
    // (one a seat: two wardens, one card)
    expect(bare).toHaveLength(2);
    expect(Math.max(...bare.map((y, i) => y - named[i]))).toBeGreaterThan(20);
  });

  const HUBS = [['sallowmere', 'Sallowmere', 568, 1516, 676, 8], ['gullwick', 'Gullwick', 1688, 980, 1776, 24]] as TownWire['posts'];
  const tallyRun = (g: Game, n: number) => void (g.p.town = { tally: { day: realmDay(g.now), left: 0, run: { mob: 'bandit', lv: 20, n } } });

  it('done: "Tally taken · 12 Hedge Bandits", "12 Hedge Bandits tallied · 80g", "Yours · 64g on delivery"; the replies tallyPaid { gold } and parcelTaken { dest }; a reply only after the realm said yes', () => {
    const k = town();
    k.page();
    const press = (seat: SeatId, row: CardRow) => {
      const desk = deskOf(k.g, seat);
      desk.press(row, 0, 'go', 0);
      desk.tick(100);
      expect([desk.done, desk.reply]).toEqual([undefined, undefined]);
      return desk;
    };
    const done = (desk: ReturnType<typeof deskOf>, row: CardRow) => {
      k.answer(row.act!.op);
      desk.tick(200);
      desk.tick(200 + SHOW_MS);
      return answerHtml(model(k.g, desk.seat, [row]), desk);
    };
    const take: CardRow = { id: 'tally', icon: '⚔', text: '12 Hedge Bandits', act: { label: 'Take the tally', op: 'tallyTake', args: [] } };
    let desk = press('gate_wardens', take);
    tallyRun(k.g, 0);
    expect(done(desk, take)).toContain('✓ Tally taken · 12 Hedge Bandits<');
    expect(desk.reply).toBeUndefined();

    tallyRun(k.g, 12);
    const pay: CardRow = { id: 'tally', icon: '⚔', text: '12 of 12', act: { label: 'Hand it in · 80g', op: 'tallyPay', args: [] } };
    expect(answerHtml(model(k.g, 'gate_wardens', [pay]))).toMatch(/<button class="primary" data-do="go"[^>]*>Hand it in · 80g</);
    expect(answerHtml(model(k.g, 'gate_wardens', [take]))).not.toContain('class="primary"');
    desk = press('gate_wardens', pay);
    delete k.g.p.town!.tally!.run;
    k.g.p.gold += 80;
    expect(done(desk, pay)).toContain('✓ 12 Hedge Bandits tallied · 80g<');
    expect(desk.reply).toEqual({ did: 'tallyPaid', slots: { gold: '80' } });

    wire(k.g, { posts: HUBS, parcels: [[7, 'Bram', 'sallowmere', 64, Math.floor(k.g.now), 0, 0]] });
    const take7: CardRow = { id: 'parcel', icon: '📦', text: 'A parcel', act: { label: 'Take it', op: 'parcelTake', args: [7] } };
    desk = press('courier', take7);
    k.g.p.town = { parcel: { day: realmDay(k.g.now), n: 1, id: 7 } };
    expect(done(desk, take7)).toContain('✓ Yours · 64g on delivery<');
    expect(desk.reply).toEqual({ did: 'parcelTaken', slots: { dest: 'Sallowmere' } });
  });

  it("of the town's own two bags, the one pressed: Kit names its hub, and a refusal is said of it", () => {
    const k = town();
    k.page();
    wire(k.g, { posts: HUBS });
    const bag = (id: string, hub: string): CardRow => ({ id, icon: '📦', text: `The town's own bag for ${hub}`, act: { label: 'Take it', op: 'parcelTake', args: [0, hub] } });
    const [first, second] = [bag('parcel', 'sallowmere'), bag('parcel:1', 'gullwick')];
    const desk = deskOf(k.g, 'courier');
    desk.press(second, 1, 'go', 0);
    expect(k.sent.at(-1)).toEqual(['parcelTake', [0, 'gullwick']]);
    k.answer('parcelTake');
    desk.tick(100);
    desk.tick(100 + SHOW_MS);
    expect(desk.reply).toEqual({ did: 'parcelTaken', slots: { dest: 'Gullwick' } });
    desk.done = desk.reply = undefined;
    desk.press(second, 1, 'go', 5000);
    k.answer('parcelTake', 'gone');
    // (the other one gone, it moves up: its word goes with it; it goes too, and is named)
    const up = model(k.g, 'courier', [{ ...second, id: 'parcel' }]);
    desk.sync(up);
    expect(answerHtml(up, desk).match(/Somebody was first\./g)).toHaveLength(1);
    const left = model(k.g, 'courier', [first]);
    desk.sync(left);
    expect(answerHtml(left, desk)).toContain('The one for Gullwick: somebody was first.');
    expect(answerHtml(left, desk)).not.toContain('Somebody was first.');
  });

  it("a riddle asked about on another quest's row: its button comes second to the row's own, the answer stands there under the riddle's name", () => {
    const k = town();
    k.page();
    const quest: CardQuest = { id: 'q_no_name', title: 'No Name on It', text: 'A letter.', acts: [{ label: 'Take it on', op: 'questAccept', args: ['q_no_name'] }, { label: 'Ask about A Light Kept', op: 'townTalk', args: ['courier', 'q_light_kept', ''] }] };
    const m = model(k.g, 'courier', [], quest);
    const desk = deskOf(k.g, 'courier');
    expect([...answerHtml(m, desk).matchAll(/<button( class="primary")? data-do="quest"[^>]*>([^<]*)</g)].map((b) => [!!b[1], b[2]])).toEqual([[true, 'Take it on'], [false, 'Ask about A Light Kept']]);
    desk.ask(quest, 1, 1000);
    desk.tell('q_light_kept', 'Not the right name.');
    k.answer('townTalk');
    desk.tick(1100);
    expect(desk.sent).toBeUndefined();
    const html = answerHtml(m, desk);
    expect(ids(html)).toEqual(['quest:q_no_name']);
    expect(html).toContain('<div class="tf-said" role="status"><div class="tf-title">A Light Kept</div>Not the right name.</div>');
  });

  it('the keyboard stays on the quest button that was pressed, by its words: never on the one that comes in its place', () => {
    const had = (label: string) => ({ tagName: 'BUTTON', dataset: { act: '0' }, getAttribute: () => label, closest: () => ({ dataset: { row: 'quest:q' } }) });
    const el = { innerHTML: '', contains: () => true };
    vi.stubGlobal('document', { activeElement: had('Say "yes": Toll') });
    const put = (ResidentCard.prototype as unknown as { put(this: unknown, ...a: unknown[]): unknown }).put;
    expect(put.call({ html: { answer: '' }, el: { querySelector: () => el } }, 'answer', '.tf-answer', '<p>', true)).toEqual({ row: 'quest:q', sel: '[data-row="quest:q"] button[aria-label="Say \\"yes\\": Toll"]:not([disabled])' });
    vi.unstubAllGlobals();
  });

  it('the refusals in words: missing "Not twelve yet.", gone "Somebody was first.", had, locked, blocked', () => {
    const k = town();
    k.page();
    const said = (seat: SeatId, op: 'tallyPay' | 'tallyTake' | 'parcelTake', err: string) => {
      const row: CardRow = { id: op, icon: '⚔', text: 'Row', act: { label: 'Go', op, args: op === 'parcelTake' ? [7] : [] } };
      const desk = deskOf(k.g, seat);
      desk.press(row, 0, 'go', 0);
      k.answer(op, err);
      return desk.note!.text;
    };
    expect(said('gate_wardens', 'tallyPay', 'missing')).toBe('Not twelve yet.');
    expect(said('gate_wardens', 'tallyTake', 'blocked')).toBe(REFUSAL.blocked);
    expect(said('gate_wardens', 'tallyTake', 'none')).toBe(REFUSAL.refused);
    expect(said('courier', 'parcelTake', 'gone')).toBe('Somebody was first.');
    expect(said('courier', 'parcelTake', 'had')).toMatch(/^Three today\. The next in .+\.$/);
    expect(said('courier', 'parcelTake', 'locked')).toBe('Its road is too hard for you yet.');
    expect(said('courier', 'parcelTake', 'blocked')).toBe(REFUSAL.blocked);
  });

  it('the parcel last carried is gone: before its day was out, the next opening says wentTo { dest } (Gullwick: sawSea), after it parcelBack { who }', () => {
    vi.stubGlobal('document', { createElement: () => new Fake(), activeElement: null, addEventListener() {} });
    const k = town();
    k.page();
    k.atStation('courier');
    const ui = { root: { appendChild() {} }, profile: { isOpen: false, close() {} }, chatFocused: false, openStation() {}, hideTip() {}, clearOf() {}, underFrame() {} } as unknown as UI;
    const card = new ResidentCard(ui, k.g, () => 0);
    const line = () => (card.el as unknown as Fake).querySelector('.tf-line').innerHTML;
    /** Seen in hand on one opening, gone by the next one, `later` seconds after it was handed over. */
    const carried = (to: string, later: number) => {
      wire(k.g, { posts: HUBS, parcels: [[7, 'Bram', to, 64, Math.floor(k.g.now), 1, 0]] });
      k.g.p.town = { parcel: { day: realmDay(k.g.now), n: 1, id: 7 } };
      card.open('courier');
      card.close();
      // (not while its row is there)
      expect(deskOf(k.g, 'courier').acts.parcel).toMatchObject({ id: 7, to });
      wire(k.g, { posts: HUBS });
      k.g.s.time += later;
      deskOf(k.g, 'courier').said.at = undefined;
      deskOf(k.g, 'courier').said.once.length = 0;
      deskOf(k.g, 'courier').said.hook = undefined;
      card.open('courier');
      const said = line();
      card.close();
      expect(deskOf(k.g, 'courier').acts.parcel).toBeUndefined();
      return said;
    };
    expect(carried('sallowmere', 60)).toContain('Sallowmere. You went.');
    expect(carried('gullwick', 60)).toContain('The sea.');
    expect(carried('sallowmere', PARCEL_LIFE)).toContain('Bram has the coin again.');
  });
});

describe("Pell's three lists (ticket B2-16)", () => {
  const facts: QuestDef['facts'] = [{ kind: 'place', v: 'Old-realm ruins' }, { kind: 'part', v: 'Dusk' }, { kind: 'item', v: MAT.ore_copper.name }];
  const riddle = (id: string, title: string): QuestDef => ({
    id, kind: 'riddle', title, giver: { person: 'registrar' }, band: [1, 9], facts,
    steps: [{ text: 'Go.', sys: 'adventurers', goal: { act: 'talk', id: 'vault_clerk', n: 1 }, mark: 'none' }],
    reward: { gold: 10 }, journal: 'Done.',
  });
  const DEFS = [riddle('q_test_one', '<b>One</b>'), riddle('q_test_two', 'Two')];
  const [ONE, TWO] = ['weigh:q_test_one', 'weigh:q_test_two'];
  const NOTHING = 'Name a place, an hour or a thing first.';
  beforeAll(() => {
    for (const d of DEFS) (QUESTS.push(d), (QUEST[d.id] = REALM_QUEST[d.id] = d));
  });
  afterAll(() => {
    for (const d of DEFS) (QUESTS.splice(QUESTS.indexOf(d), 1), delete QUEST[d.id], delete REALM_QUEST[d.id]);
  });
  beforeEach(() => void vi.stubGlobal('document', { createElement: () => new Fake(), activeElement: null, addEventListener() {} }));
  afterEach(() => void vi.unstubAllGlobals());

  /** `town()` with these riddles running and Copper Ore in the Vault. */
  const running = (...quests: string[]) => {
    const k = town();
    k.g.p.goalsDone = ['gear'];
    k.g.p.quests = { ...newQuestSave(), a: Object.fromEntries(quests.map((q) => [q, { s: 0, c: 0, t: k.g.now }])) } as NonNullable<Game['p']['quests']>;
    addMat(k.g.p.stash, 'ore_copper', 3);
    return k;
  };
  /** Pell's card, open on a realm's page. `realm` does what was sent, as the server would, and says yes. */
  const staged = (...quests: string[]) => {
    const k = running(...quests);
    k.page();
    k.atStation('registrar');
    let now = 100_000;
    const ui = { root: { appendChild() {} }, profile: { isOpen: false, close() {} }, chatFocused: false, openStation() {}, hideTip() {}, clearOf() {}, underFrame() {} } as unknown as UI;
    const card = new ResidentCard(ui, k.g, () => now);
    const el = card.el as unknown as Fake;
    const answerEl = el.querySelector('.tf-answer');
    const pass = (ms: number) => {
      for (let t = 0; t < ms; t += 250) ((now += 250), card.update(0.25));
    };
    // (the lists are not written at the choice, tests/qa_townlife_page.test.ts: the html has it at the next second's redraw)
    const choose = (row: string, pick: string, value: string) => (answerEl.onchange!({ target: { dataset: { pick }, value, closest: () => ({ dataset: { row } }) } }), pass(1000));
    const click = (row: string, detail = 1) => answerEl.onclick!({ target: { closest: () => ({ dataset: { do: 'go' }, disabled: false, closest: () => ({ dataset: { row } }) }) }, detail });
    const realm = () => {
      const [quest, place, part, item] = k.sent[k.sent.length - 1][1] as string[];
      expect(weigh(k.g, quest, { place, part, item })).toBe('ok');
      k.answer('weigh');
    };
    card.open('registrar');
    return { ...k, card, pass, choose, click, realm, answerEl, html: () => answerEl.innerHTML, line: () => el.querySelector('.tf-line').innerHTML };
  };
  /** One row of the answer's html. */
  const rowOf = (html: string, row: string) => html.split('<div class="recipe').find((h) => h.includes(`data-row="${row}"`))!;
  const lists = (html: string) =>
    [...html.matchAll(/<select data-pick="(\w+)" aria-label="([^"]*)">(.*?)<\/select>/g)].map(([, pick, label, options]) => ({
      pick, label,
      options: [...options.matchAll(/<option value="([^"]*)"( selected)?>([^<]*)</g)].map((o) => o[3]),
      empty: /^<option value="">/.test(options),
      chosen: /value="([^"]*)" selected/.exec(options)?.[1] ?? '',
    }));
  /** A riddle's button (his card holds a quest's row too). */
  const button = (html: string) => /<button[^>]*>([^<]*)<\/button>/.exec(rowOf(html, ONE))![1];

  it('three lists under the words, each with its empty choice first, then exactly what `weighLists` returns, in its order', () => {
    const k = staged('q_test_one');
    const all = weighLists(k.g);
    const got = lists(k.html());
    expect(got.map((l) => l.pick)).toEqual(['place', 'part', 'item']);
    expect(got.map((l) => l.options)).toEqual([['A place', ...all.places], ['An hour', ...all.parts], ['A thing', ...all.items]].map((o) => o.map(escapeHtml)));
    expect(got.every((l) => l.empty && l.chosen === '')).toBe(true);
    expect(got[0].label).toBe('A place: &lt;b&gt;One&lt;/b&gt;: what do you make of it?');
    expect(k.html()).not.toContain('<b>');
    // the button stands after them
    const row = rowOf(k.html(), ONE);
    expect(row.indexOf('<button')).toBeGreaterThan(row.lastIndexOf('</select>'));
  });

  it('nothing named: the button is disabled, says why, and sends nothing; one name is enough', () => {
    const k = staged('q_test_one');
    expect(button(k.html())).toBe('Weigh it');
    expect(reasons(rowOf(k.html(), ONE))).toEqual([NOTHING]);
    k.click(ONE);
    expect(k.sent).toEqual([]);
    k.choose(ONE, 'part', 'Dawn');
    expect(rowOf(k.html(), ONE)).not.toContain('disabled');
    k.choose(ONE, 'part', '');
    expect(reasons(rowOf(k.html(), ONE))).toEqual([NOTHING]);
  });

  it('a choice survives a redraw; a list that has the keyboard is not written over; the next opening starts empty', () => {
    const k = staged('q_test_one');
    k.choose(ONE, 'place', 'Hollow Stair');
    addMat(k.g.p.inv, 'hide', 1);
    k.pass(1250);
    expect(k.html()).toContain(`>${MAT.hide.name}</option>`);
    expect(lists(k.html())[0].chosen).toBe('Hollow Stair');
    // (a list has the keyboard: it may be open)
    (document as unknown as { activeElement: unknown }).activeElement = { tagName: 'SELECT', dataset: { pick: 'item' }, closest: () => ({ dataset: { row: ONE } }) };
    k.answerEl.contains = () => true;
    const before = k.html();
    addMat(k.g.p.inv, 'fish_minnow', 1);
    k.pass(2000);
    expect(k.html()).toBe(before);
    // (nor by a choice made in it: the next letter typed goes on with the name)
    k.choose(ONE, 'item', MAT.ore_copper.name);
    expect(k.html()).toBe(before);
    (document as unknown as { activeElement: unknown }).activeElement = null;
    k.pass(1250);
    expect(lists(k.html()).map((l) => l.chosen)).toEqual(['Hollow Stair', '', MAT.ore_copper.name]);
    expect(k.html()).toContain(`>${MAT.fish_minnow.name}</option>`);
    k.card.close();
    k.card.open('registrar');
    expect(lists(k.html()).map((l) => l.chosen)).toEqual(['', '', '']);
  });

  it('a name no longer offered shows as not named, and is not sent', () => {
    const k = staged('q_test_one');
    addMat(k.g.p.inv, 'hide', 1);
    k.g.s.market.history = {};
    k.pass(1250);
    k.choose(ONE, 'item', MAT.hide.name);
    k.choose(ONE, 'part', 'Dusk');
    removeMat(k.g.p.inv, 'hide', 1);
    k.click(ONE);
    expect(k.sent).toEqual([['weigh', ['q_test_one', '', 'Dusk', '']]]);
  });

  it('free, then with a price on the button; without the essence it says so; a double click weighs once', () => {
    const k = staged('q_test_one');
    k.choose(ONE, 'part', 'Dusk');
    expect(button(k.html())).toBe('Weigh it');
    k.click(ONE);
    k.click(ONE, 2);
    expect(k.sent).toEqual([['weigh', ['q_test_one', '', 'Dusk', '']]]);
    expect(k.html()).toMatch(/<button data-do="go"[^>]* disabled/);
    k.realm();
    k.pass(250);
    k.pass(DONE_MS);
    expect(button(k.html())).toBe(`Weigh it · ${WEIGH_COST} ${MAT[WEIGH_MAT].name}s`);
    expect(reasons(rowOf(k.html(), ONE))[0]).toContain('You do not carry that.');
    // the choice is still there
    expect(lists(k.html())[1].chosen).toBe('Dusk');
  });

  it("done: the count alone, and Pell's line for none, one, two and all", () => {
    const k = staged('q_test_one');
    addMat(k.g.p.inv, WEIGH_MAT, 10 * WEIGH_COST);
    const cases: [place: string, part: string, item: string, done: string, line: RegExp][] = [
      ['Hollow Stair', '', '', '✓ 0 of 3 right<', /None of it/],
      ['Hollow Stair', 'Dusk', '', '✓ 1 of 3 right<', /One is right/],
      ['Old-realm ruins', 'Dusk', '', '✓ 2 of 3 right<', /(2|[Tt]wo) are (right|sound)/],
      ['Old-realm ruins', 'Dusk', MAT.ore_copper.name, '✓ All of it is right<', /All of it\./],
    ];
    for (const [place, part, item, done, line] of cases) {
      k.choose(ONE, 'place', place);
      k.choose(ONE, 'part', part);
      k.choose(ONE, 'item', item);
      k.click(ONE);
      k.realm();
      k.pass(250);
      expect(k.html()).toContain(done);
      expect(k.html()).not.toContain('<select');
      expect(k.line()).toMatch(line);
      k.pass(DONE_MS);
      expect(lists(k.html()).map((l) => l.chosen)).toEqual([place, part, item]);
    }
  });

  it('the same answer twice in a row is still noticed, once the state shows it', () => {
    const k = running('q_test_one');
    k.page();
    addMat(k.g.p.inv, WEIGH_MAT, 3 * WEIGH_COST);
    const desk = deskOf(k.g, 'registrar');
    desk.pick(ONE, 'part', 'Dusk');
    const press = (at: number) => desk.press({ id: ONE, icon: '⚖️', text: 'One', ...desk.weighing(ONE) }, 0, 'go', at);
    for (const at of [1000, 9000]) {
      press(at);
      k.answer('weigh');
      // (the yes alone: what `said` holds may be the last time's)
      desk.tick(at + 10);
      expect(desk.done).toBeUndefined();
      expect(weigh(k.g, 'q_test_one', { place: '', part: 'Dusk', item: '' })).toBe('ok');
      expect(desk.tick(at + 20)).toBe(true);
      expect(desk.done!.text).toBe('✓ 1 of 3 right');
      expect(desk.reply).toEqual({ did: 'one', slots: {} });
      desk.done = desk.reply = undefined;
    }
    expect(countMat(k.g.p.inv, WEIGH_MAT)).toBe(2 * WEIGH_COST);
    // the state never shows it: no count is named
    press(20_000);
    k.answer('weigh');
    desk.tick(20_010);
    desk.tick(20_010 + SHOW_MS);
    expect([desk.done!.text, desk.reply]).toEqual(['✓ Weighed', undefined]);
  });

  it('a refusal is written under its row, and the choices stay', () => {
    const k = staged('q_test_one');
    k.choose(ONE, 'part', 'Dusk');
    k.click(ONE);
    k.answer('weigh', 'missing');
    k.pass(250);
    expect(rowOf(k.html(), ONE)).toContain(REFUSAL.missing);
    expect(k.html()).not.toContain('✓');
    expect(lists(k.html())[1].chosen).toBe('Dusk');
  });

  it('two riddles, two rows, each with its own lists and choices', () => {
    const k = staged('q_test_one', 'q_test_two');
    k.choose(ONE, 'part', 'Dawn');
    k.choose(TWO, 'part', 'Night');
    k.choose(TWO, 'place', 'Hollow Stair');
    expect(lists(rowOf(k.html(), ONE)).map((l) => l.chosen)).toEqual(['', 'Dawn', '']);
    expect(lists(rowOf(k.html(), TWO)).map((l) => l.chosen)).toEqual(['Hollow Stair', 'Night', '']);
    k.click(TWO);
    expect(k.sent).toEqual([['weigh', ['q_test_two', 'Hollow Stair', 'Night', '']]]);
  });

  it('the keys pressed in a list stay there; on a phone the lists and the button are tall enough', () => {
    const k = staged('q_test_one');
    let stopped = 0;
    const key = (tagName: string, name: string) => k.answerEl.onkeydown!({ key: name, repeat: false, target: { tagName }, preventDefault() {}, stopPropagation: () => void stopped++ });
    key('SELECT', 'ArrowDown');
    key('SELECT', 'Escape');
    key('BUTTON', 'ArrowDown');
    expect(stopped).toBe(1);
    const css = readFileSync(new URL('../src/ui/townsfolk.css', import.meta.url), 'utf8');
    expect(css).toMatch(/max-width: 700px[^{]*\{[\s\S]*\.tf-picks select, \.tf-answer \.tf-picks button \{ min-height: 44px/);
    expect(css).toMatch(/\.tf-picks \{[^}]*flex-wrap: wrap/);
  });
});
