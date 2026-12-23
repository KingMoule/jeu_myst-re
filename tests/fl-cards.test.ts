// Ticket H, the cards and the bubble. docs/design/first-lands.md §2c, §3, §5. The card on a stand-in element (there is no
// DOM in the tests).
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WAYSIDERS, WAYSIDE_IDS, type WaysideId } from '../src/data/waysiders';
import { mine } from '../src/game/actor';
import { landCard } from '../src/game/firstlands';
import type { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { currentGoal } from '../src/game/goalmarker';
import { OPS } from '../src/game/ops';
import { ensurePlaces } from '../src/game/places';
import { RUIN_DAY } from '../src/game/ruins';
import { BUBBLE_NEAR, waysideAnswer, waysideBubble, waysideGreet, waysideSwap, type BubbleMemory } from '../src/game/townanswers/wayside';
import { DOUBLE_MS, WAIT_MS } from '../src/ui/townsfolk';
import type { UI } from '../src/ui/ui';
import { WaysideCard, waysideAnswerHtml, waysideCardHtml } from '../src/ui/waysidecard';
import { peopled } from './r2live-kit';

const PLACES = ['fl_gauge', 'fl_weir', 'fl_rows'] as const;

function player() {
  const g = peopled(0);
  g.monsters.length = 0;
  g.p.inv.fill(null);
  g.p.goalsDone = [];
  let wall = 1_800_000_000_000;
  g.wallClock = () => wall;
  const stand = (x: number, y: number) => {
    [g.p.x, g.p.y] = [x, y];
    g.world.follow?.(x, y, 99);
  };
  const standByLand = (id: string) => {
    const at = g.world.placeSpot!(id, true)!;
    stand(at.x + 0.5, at.y + 1.5);
    return g.world.places.find((p) => p.id === id)!;
  };
  const standByWho = (id: WaysideId, off = 1) => {
    const t = g.world.towns![0];
    const { by, spots } = WAYSIDERS[id];
    const about = by ? g.world.placeSpot!(by, true)! : t;
    stand(about.x + spots[0][0] + 0.5, about.y + spots[0][1] + 0.5);
    const at = g.residentAt(id)!;
    stand(at.x, at.y + off);
  };
  const sent: [string, unknown[]][] = [];
  const page = () => (g.remoteOp = (name: string, args: unknown[]) => (sent.push([name, args]), 'ok'));
  return { g, stand, standByLand, standByWho, sent, page, tickWall: (ms: number) => (wall += ms) };
}

const bags = (g: Game) => JSON.stringify([g.p.inv, g.p.gold, mine(g).places ?? null]);
const stock = (g: Game) => {
  addMat(g.p.inv, 'log_pine', 40);
  addMat(g.p.inv, 'st_fieldstone', 3);
  addMat(g.p.inv, 'seed_hearthroot', 2);
  addMat(g.p.inv, 'fish_minnow', 2);
};

class Fake {
  innerHTML = '';
  id = '';
  className = '';
  tabIndex = 0;
  handlers: Record<string, (e?: unknown) => void> = {};
  readonly kids = new Map<string, Fake>();
  private classes = new Set<string>();
  classList = { add: (c: string) => this.classes.add(c), remove: (c: string) => this.classes.delete(c), contains: (c: string) => this.classes.has(c) };
  setAttribute() {}
  appendChild() {}
  contains = () => false;
  focus() {}
  addEventListener(type: string, fn: (e?: unknown) => void) {
    this.handlers[type] = fn;
  }
  querySelector(sel: string): Fake {
    let k = this.kids.get(sel);
    if (!k) this.kids.set(sel, (k = new Fake()));
    return k;
  }
}

function staged() {
  const k = player();
  let now = 100_000;
  const profile = { isOpen: false, close: () => void (profile.isOpen = false) };
  const ui = { root: { appendChild() {} }, profile, chatFocused: false, openStation() {}, hideTip() {}, clearOf() {}, underFrame() {} } as unknown as UI;
  const card = new WaysideCard(ui, k.g, () => now);
  const el = card.el as unknown as Fake;
  const answer = () => el.querySelector('.tf-answer').innerHTML;
  const line = () => el.querySelector('.tf-line').innerHTML;
  const click = (row: string, what = 'go', detail = 1, act?: number) => {
    const button = { dataset: { do: what, act: act === undefined ? undefined : String(act) }, disabled: false, hasAttribute: () => false, closest: () => ({ dataset: { row } }) };
    el.handlers.click({ target: { closest: () => button }, detail });
  };
  const pass = (ms: number) => {
    for (let t = 0; t < ms; t += 250) {
      now += 250;
      card.update(0.25);
    }
  };
  return { ...k, card, el, answer, line, click, pass };
}

beforeEach(() => void vi.stubGlobal('document', { createElement: () => new Fake(), activeElement: null, addEventListener() {} }));
afterEach(() => void vi.unstubAllGlobals());

describe('Ticket H, a place card', () => {
  it('nothing is taken by the first tap: opening sends nothing and takes nothing', () => {
    const k = staged();
    k.page();
    stock(k.g);
    for (const id of PLACES) {
      k.standByLand(id);
      const before = bags(k.g);
      k.card.openPlace(id);
      expect([k.card.isOpen, bags(k.g), k.sent]).toEqual([true, before, []]);
      for (const a of landCard(k.g, id)!.acts) {
        expect(k.answer()).toContain(`>${a.label}</button>`);
        expect(k.answer()).toContain(a.cost ? `Takes ${a.cost}` : 'Takes nothing.');
        if (a.why) expect(k.answer()).toContain(a.why);
      }
    }
  });

  it('a button sends `landAct` once; a double tap is one; no answer says so', () => {
    const k = staged();
    k.page();
    stock(k.g);
    k.standByLand('fl_gauge');
    k.card.openPlace('fl_gauge');
    k.click('load10');
    k.click('load10', 'go', 2);
    k.click('load20');
    expect(k.sent).toEqual([['landAct', ['fl_gauge', 'load10']]]);
    expect(k.answer()).toContain('disabled');
    k.pass(WAIT_MS);
    expect(k.answer()).toContain('No answer. Try again.');
  });

  it('goes when the player walks away', () => {
    const k = staged();
    k.standByLand('fl_weir');
    k.card.openPlace('fl_weir');
    k.pass(1000);
    expect(k.card.isOpen).toBe(true);
    k.stand(k.g.p.x, k.g.p.y + 8);
    k.pass(500);
    expect([k.card.isOpen, k.el.innerHTML]).toEqual([false, '']);
  });
});

describe('Ticket H, a waysider card', () => {
  it('the frame, their question, a line and the rows; one button a card, and opening sends nothing', () => {
    const k = staged();
    k.page();
    stock(k.g);
    for (const id of WAYSIDE_IDS) {
      k.standByWho(id);
      const before = bags(k.g);
      k.card.openPerson(id);
      expect(k.el.innerHTML).toContain(WAYSIDERS[id].question);
      expect(k.line()).toMatch(/^<div>".+"<\/div>$/);
      const model = waysideAnswer(k.g, id);
      expect(model.rows.length).toBeLessThanOrEqual(3);
      expect(model.rows.filter((r) => r.act).length).toBe(1);
      expect([bags(k.g), k.sent]).toEqual([before, []]);
      k.pass(250);
      expect(k.card.isOpen).toBe(true);
    }
  });

  it('Hessa: the fullest pine near, and what the logs are worth', () => {
    const k = player();
    k.standByWho('cutter');
    expect(waysideAnswer(k.g, 'cutter').rows.map((r) => r.id)).toEqual(['pine']);
    addMat(k.g.p.inv, 'log_pine', 12);
    const m = waysideAnswer(k.g, 'cutter');
    expect(m.rows.map((r) => r.id)).toEqual(['pine', 'logs', 'load']);
    expect(m.rows[1].sub).toContain('6 Pine Planks');
    expect(m.rows[2].sub).toContain('Light Load, 15 minutes');
    const near = k.g.world.nodes.filter((n) => n.def.yields === 'log_pine' && n.charges > 0 && Math.hypot(n.x + 0.5 - k.g.p.x, n.y + 0.5 - k.g.p.y) <= 40);
    expect(m.facts.pine!.n).toBe(Math.max(...near.map((n) => n.charges)));
    expect(m.facts.load).toEqual({ qty: 12, mat: 'log_pine' });
  });

  it('Marten: one Raw Minnow for one grilled, once a realm day, and only beside him', () => {
    const k = player();
    addMat(k.g.p.inv, 'fish_minnow', 3);
    k.standByWho('weirkeeper', 20);
    expect(waysideSwap(k.g)).toBe('Go closer first.');
    k.standByWho('weirkeeper');
    expect(waysideSwap(k.g)).toBe(true);
    expect([countMat(k.g.p.inv, 'fish_minnow'), countMat(k.g.p.inv, 'food_minnow')]).toEqual([2, 1]);
    expect(waysideSwap(k.g)).toMatch(/tomorrow/);
    expect(waysideAnswer(k.g, 'weirkeeper').rows.find((r) => r.id === 'swap')!.why).toMatch(/tomorrow/);
    // (a save keeps the day of it)
    expect(Object.keys(ensurePlaces(mine(k.g)).d)).toContain('realm.swap_weirkeeper');
    k.g.s.time += RUIN_DAY;
    expect(waysideSwap(k.g)).toBe(true);
    // (the button shows once the op is there)
    expect(waysideAnswerHtml(waysideAnswer(k.g, 'weirkeeper')).includes('>Swap one</button>')).toBe(Object.hasOwn(OPS, 'waysideSwap'));
  });

  it('Dunstan: Step up walks to the sack and shuts the card; the kites are said with their level', () => {
    const k = staged();
    k.standByWho('sparrer');
    const walked: [number, number][] = [];
    k.g.clickWorld = (x: number, y: number) => void walked.push([x, y]);
    k.card.openPerson('sparrer');
    expect(k.answer()).toContain('Your run: 0 clean');
    expect(k.answer()).toContain('Lv 3-5');
    k.click('step');
    const sack = k.g.world.places.find((p) => p.id === 'fl_sack')!;
    expect([walked, k.card.isOpen]).toEqual([[[sack.x + 0.5, sack.y + 0.5]], false]);
  });

  it('their quest is offered on the card, and its button takes it on', () => {
    const k = staged();
    k.g.p.goalsDone = ['chop'];
    k.standByWho('cutter');
    k.card.openPerson('cutter');
    expect(k.answer()).toContain('Wood for a Cold Morning');
    k.click('quest:q_cold_morning', 'quest', 1, 0);
    expect(k.g.p.quests?.a.q_cold_morning).toBeTruthy();
  });

  it('while their quest runs, the last step done is a fact, and Marten says his word for it', () => {
    const k = player();
    k.standByWho('weirkeeper');
    for (const n of [1, 2, 3]) {
      k.g.p.quests = { a: { q_button_short: { s: n, c: 0, t: 0 } }, d: [], j: [], titles: [], seen: [], rc: {}, pity: 0, v: 1 };
      const { facts } = waysideAnswer(k.g, 'weirkeeper');
      expect(facts[`q_button_short_${n}`]).toEqual({});
      const only = { [`q_button_short_${n}`]: {} };
      expect(waysideGreet('weirkeeper', only, { last: [], once: [] }, 0, 1, k.g.p.name, 0).length).toBeGreaterThan(0);
    }
    k.g.p.quests = { a: { q_button_short: { s: 1, c: 0, t: 0, x: 1 } }, d: [], j: [], titles: [], seen: [], rc: {}, pity: 0, v: 1 };
    expect(waysideAnswer(k.g, 'weirkeeper').facts.q_button_short_1).toBeUndefined();
  });

  it('every true trigger writes a line of theirs', () => {
    for (const id of WAYSIDE_IDS) {
      const k = player();
      stock(k.g);
      k.standByWho(id);
      const { facts } = waysideAnswer(k.g, id);
      for (let hash = 0; hash < 4; hash++) expect(waysideGreet(id, facts, { last: [], once: [] }, DOUBLE_MS, 1, 'Ada', hash).length, id).toBeGreaterThan(0);
    }
  });
});

describe('Ticket H, the one bubble', () => {
  it('a first word at the goal they serve, within 8 tiles, once a goal', () => {
    for (const [id, goals, done] of [
      ['cutter', ['chop', 'plank', 'slime'], 'chop'],
      ['weirkeeper', ['fish', 'cook'], 'fish'],
      ['sparrer', ['pinion'], 'pinion'],
    ] as const) {
      const k = player();
      const path = (goal: string) => {
        // (every goal before this one on the path)
        const done: string[] = [];
        for (let i = 0; i < 80 && currentGoal(done, true)?.id !== goal; i++) done.push(currentGoal(done, true)!.id);
        return done;
      };
      const mem: BubbleMemory = { said: [] };
      for (const goal of goals) {
        k.g.p.goalsDone = path(goal);
        if (k.g.p.goalsDone.includes('gear')) continue;
        k.standByWho(id, BUBBLE_NEAR + 4);
        expect(waysideBubble(k.g, mem)).toBeNull();
        k.standByWho(id);
        expect(waysideBubble(k.g, mem)).toMatchObject({ who: id });
        expect(waysideBubble(k.g, mem)).toBeNull();
      }
      expect(mem.said[0]).toBe(`${id}:${done}`);
    }
  });

  it('silent after the goal `gear`, whatever goal is left', () => {
    const k = player();
    for (const id of WAYSIDE_IDS) {
      k.standByWho(id);
      for (const goalsDone of [['gear'], ['gear', 'chop'], ['gear', 'chop', 'slime', 'post', 'fish']]) {
        k.g.p.goalsDone = goalsDone;
        expect(waysideBubble(k.g, { said: [] })).toBeNull();
      }
    }
  });

  it('Dunstan counts from the second clean swing, and speaks of a catch', () => {
    const k = player();
    k.g.p.goalsDone = ['gear'];
    k.standByWho('sparrer');
    const mem: BubbleMemory = { said: [] };
    const run = (n: number) => {
      (ensurePlaces(mine(k.g)).n ??= {}).fl_sack = n + 1;
      return waysideBubble(k.g, mem);
    };
    expect([run(0), run(1)]).toEqual([null, null]);
    expect(run(2)).toEqual({ who: 'sparrer', text: 'Two.' });
    expect(run(2)).toBeNull();
    expect(run(0)!.text).toMatch(/flour|Flour|Caught/);
  });
});

describe('Ticket H, on a phone (390 px wide)', () => {
  const css = (f: string) => readFileSync(new URL(`../src/ui/${f}`, import.meta.url), 'utf8');
  it('the card is the sheet along the bottom, with 44 px targets', () => {
    const mine = css('waysidecard.css');
    const phone = mine.slice(mine.indexOf('@media (max-width: 700px)'));
    expect(phone).toMatch(/#wayside \{ position: fixed; left: 0; right: 0; bottom: 0; top: auto; width: auto;/);
    expect(phone).toContain('#wayside button { min-height: 44px; }');
    expect(phone).toContain('#wayside button.x { width: 44px; height: 44px; }');
    // (the rows' buttons, under a finger: the residents' own rule)
    expect(css('townsfolk.css')).toMatch(/pointer: coarse\) \{\s*\.tf-answer button[^{]*\{ min-height: 44px; \}/);
    const k = player();
    k.standByLand('fl_gauge');
    const card = landCard(k.g, 'fl_gauge')!;
    expect(waysideCardHtml(card) + waysideAnswerHtml(card)).not.toMatch(/width:\s*\d+px/);
  });
});
