// A resident's card (docs/design/town/ui.md §4, ticket U4, first half): its html, the buttons behind it (`Desk`), and
// the card itself on a stand-in element (there is no DOM in the tests).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAT } from '../src/data/items';
import { RECIPES } from '../src/data/recipes';
import { SEATS, TOWNSFOLK, type SeatId } from '../src/data/townsfolk';
import { escapeHtml } from '../src/core/util';
import { DAY_CYCLE_MS, dayPhase } from '../src/render/daylight';
import type { Game } from '../src/game/game';
import { addMat, countMat, removeMat } from '../src/game/inventory';
import { ensureNeeds } from '../src/game/needs';
import { REFUSAL } from '../src/game/ops';
import { DAWN_AT, NIGHT_AT, whereIs } from '../src/game/realm/townsfolk';
import { townOf } from '../src/game/realm/town';
import { seasonAt } from '../src/game/seasons';
import { townAnswer } from '../src/game/townanswers';
import { BOWL, setTownWire, type CardModel, type TownWire } from '../src/game/townkit';
import { ASK_MS, DONE_MS, DOUBLE_MS, ResidentCard, SHOW_MS, WAIT_MS, answerHtml, cardHtml, deskOf, lineHtml } from '../src/ui/townsfolk';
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
