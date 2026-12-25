// The two slates on the town's Contract Board (docs/design/town/ui.md §5, ticket U5, slice B1; the tally, B2-9): their
// html, and the board's window driven on a stand-in element (there is no DOM in the tests).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAT, NODE_DEFS } from '../src/data/items';
import { MONSTER } from '../src/data/monsters';
import { QUESTS } from '../src/data/quests';
import { xpForLevel } from '../src/data/skills';
import type { Contract } from '../src/game/contracts';
import { Game } from '../src/game/game';
import { GOALS } from '../src/game/goals';
import { ensureNeeds } from '../src/game/needs';
import { newQuestSave, type QuestRun } from '../src/game/quests';
import { newGame } from '../src/game/save';
import { townAnswer } from '../src/game/townanswers';
import { wantsOf } from '../src/game/townanswers/common';
import { groundRows, lacksOf } from '../src/game/townanswers/road';
import { tallyRow } from '../src/game/townanswers/tasks';
import { RUIN_DAY, realmDay } from '../src/game/ruins';
import { setTownWire, type BeastState, type GroundRow, type HuntRow, type TallySave, type TownWire } from '../src/game/townkit';
import type { Station } from '../src/game/world';
import { matIcon } from '../src/ui/maticon';
import { Slates, beastsHtml, whereHtml } from '../src/ui/slates';
import { DONE_MS, ResidentCard, WAIT_MS, answerHtml, deskOf } from '../src/ui/townsfolk';
import { UI } from '../src/ui/ui';
import { peopled } from './r2live-kit';

// (what is drawn under a card needs a real page: looked at in pictures)
vi.mock('../src/ui/leafcard', () => ({ onLeaf: () => {}, overChat: () => {} }));

/** An element as far as the board's window uses one: its html, and a stand-in for each thing looked up in it. */
class El {
  style = {} as Record<string, string>;
  private own = '';
  writes = 0;
  scrollTop = 0;
  id = '';
  className = '';
  tabIndex = 0;
  dataset: Record<string, string> = {};
  value = '';
  disabled = false;
  onclick: ((e?: unknown) => void) | null = null;
  onchange: (() => void) | null = null;
  onkeydown: ((e: unknown) => void) | null = null;
  onpointerdown: (() => void) | null = null;
  onpointerup: (() => void) | null = null;
  onpointercancel: (() => void) | null = null;
  onpointerleave: (() => void) | null = null;
  ontoggle: (() => void) | null = null;
  handlers: Record<string, (e?: unknown) => void> = {};
  private readonly kids = new Map<string, El>();
  private readonly lists = new Map<string, El[]>();
  private readonly classes = new Set<string>();
  classList = { add: (c: string) => void this.classes.add(c), remove: (c: string) => void this.classes.delete(c), contains: (c: string) => this.classes.has(c), toggle: () => {} };

  constructor(private readonly root?: El) {}
  offsetWidth = 0;
  offsetHeight = 0;
  prepend() {}
  get firstChild(): object | null {
    return this.innerHTML ? {} : null;
  }
  get innerHTML(): string {
    return this.root ? this.own || this.root.innerHTML : this.own;
  }
  set innerHTML(v: string) {
    this.own = v;
    this.writes++;
    this.kids.clear();
    this.lists.clear();
  }
  private has(sel: string): boolean {
    const html = this.innerHTML;
    if (sel[0] === '.') return new RegExp(`class="([^"]* )?${sel.slice(1)}[ "]`).test(html);
    if (sel[0] === '#') return html.includes(`id="${sel.slice(1)}"`);
    if (sel[0] === '[') return html.includes(sel.slice(1, -1));
    return html.includes(`<${sel}`);
  }
  querySelector(sel: string): El | null {
    if (!this.root && !this.own) return null;
    let k = this.kids.get(sel);
    if (!k && this.has(sel)) this.kids.set(sel, (k = new El(this.root ?? this)));
    return k ?? null;
  }
  querySelectorAll(sel: string): El[] {
    let list = this.lists.get(sel);
    if (list) return list;
    const attr = /^\[data-([a-z]+)\]$/.exec(sel)?.[1];
    list = attr
      ? [...this.innerHTML.matchAll(new RegExp(` data-${attr}="([^"]*)"`, 'g'))].map((m) => Object.assign(new El(this.root ?? this), { dataset: { [attr]: m[1] } }))
      : [];
    this.lists.set(sel, list);
    return list;
  }
  setAttribute() {}
  replaceChildren() {
    this.innerHTML = '';
  }
  appendChild() {}
  contains = () => false;
  focus() {}
  addEventListener(type: string, fn: (e?: unknown) => void) {
    this.handlers[type] = fn;
  }
}

let win: El;
beforeEach(() => {
  win = new El();
  vi.stubGlobal('document', { createElement: () => new El(), createElementNS: () => new El(), querySelector: () => win, getElementById: () => null, activeElement: null, addEventListener: () => {} });
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  // (the drawn sheet under a window is laid when the window has a size, which it never has here)
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} });
});
afterEach(() => void vi.unstubAllGlobals());

const wire = (g: Game, over: Partial<TownWire> = {}): void => setTownWire(g, { beasts: [], pot: [0, []], marks: [], heads: 0, news: [], fair: {}, ...over });
const notice = (g: Game, id: number, mat: string, qty: number): void => {
  const c: Contract = { id, patron: 'the Quartermaster', mat, qty, gold: 100, skill: 'smithing', xp: 10, postedAt: g.now, expiresAt: g.now + 3600 };
  g.s.contracts.open.push(c);
};
function quiet(g: Game): Game {
  g.monsters.length = 0;
  g.s.market.orders = [];
  g.s.market.listings = [];
  g.s.contracts.open = [];
  ensureNeeds(g.s).open = [];
  g.p.inv.fill(null);
  g.p.stash.fill(null);
  g.p.equip = {};
  // (no goal left: its goods would head Kit's chips)
  g.p.goalsDone = GOALS.map((x) => x.id);
  return g;
}

/** A guide that only remembers the ground it was given. */
function guide(g: Game) {
  const fake = {
    pin: null as { ground: true; x: number; y: number } | null,
    update() {},
    setGround(at: { x: number; y: number } | null) {
      fake.pin = at && { ground: true, x: at.x, y: at.y };
    },
  };
  Object.defineProperty(g.world, 'guide', { configurable: true, value: fake });
  return fake;
}

interface Ui {
  openStation(st: Station | null): void;
  goToStation(st: Station, tab?: string): void;
  renderStation(): void;
  renderContracts(): void;
  slates: Slates | null;
  boardTab: string;
  stationKind: string | null;
}

/** The real UI's station window over a stand-in: no layout, no side panels. */
function uiOn(g: Game, loaded = true): Ui {
  const ui = Object.assign(Object.create(UI.prototype) as object, {
    g,
    book: { toggle() {} },
    profile: { isOpen: false, close() {} },
    root: { hasAttribute: () => false },
    dirty: { station: false },
    slates: loaded ? new Slates(g) : null,
    boardTab: 'notices',
    boardAsked: 'notices',
    slateDrawn: '',
    stationKind: null,
    asked: null,
    resident: null,
    introQ: { drop() {}, dismiss() {} },
    introShown: null,
    introSub: null,
    scrollKey: '',
    leftAt: [],
    patronsOpen: false,
    toggle() {},
    book: { toggle() {} }, // (a station closes the questbook)
    regTip: () => 't0',
    hideTip() {},
    markAsked() {},
  }) as unknown as Ui;
  g.on('station', (st: Station | null) => ui.openStation(st));
  return ui;
}

/** The capital, beside its board. */
function town() {
  const g = quiet(peopled(3));
  const t = g.world.towns![0];
  const board = g.world.stations.find((s) => s.id === 'contracts' && Math.hypot(s.x - t.x, s.y - t.y) < 60)!;
  const atBoard = () => void ([g.p.x, g.p.y] = [board.x + 0.5, board.y + 0.5]);
  atBoard();
  return { g, t, board, atBoard };
}

const press = (sel: string, value: string): void => {
  const b = win.querySelectorAll(sel).find((x) => Object.values(x.dataset)[0] === value)!;
  b.onclick!();
};
const tab = (id: string) => press('[data-bt]', id);
/** A button of a slate's row, as a click on the answer finds it. */
const clickRow = (row: string): void => {
  const button = { dataset: { do: 'go' }, disabled: false, closest: () => ({ dataset: { row } }) };
  win.querySelector('.sl')!.querySelector('.tf-answer')!.onclick!({ target: { closest: () => button }, detail: 1 });
};
const rowIds = (html: string) => [...html.matchAll(/data-row="([^"]*)"/g)].map((m) => m[1]);
const chipIds = (html: string) => [...html.matchAll(/data-good="([^"]*)"/g)].map((m) => m[1]);

const BEASTS = Object.values(MONSTER)
  .filter((m) => m.regional)
  .map((m) => m.id)
  .slice(0, 4);
function beasts(g: Game, state: BeastState[], levels = [14, 20, 30, 9], roads = [10, 20, 900, 147]): void {
  g.p.xp.combat = xpForLevel(14);
  wire(g, {
    beasts: BEASTS.map((id, i) => [id, state[i]]),
    haunts: Object.fromEntries(BEASTS.map((id, i) => [id, [g.p.x + 50, g.p.y, levels[i], roads[i]] as [number, number, number, number]])),
  });
}

describe('the board: its tabs', () => {
  it("a click opens Contracts: the three tabs over today's board, unchanged", () => {
    const k = town();
    notice(k.g, 1, 'log_pine', 4);
    const before = uiOn(k.g, false);
    before.slates = { tabsHtml: () => '', held: false } as unknown as Slates;
    before.openStation(k.board);
    const today = win.innerHTML;
    win = new El();
    const ui = uiOn(k.g);
    ui.openStation(k.board);
    const tabs = ui.slates!.tabsHtml('notices');
    expect(win.innerHTML).toBe(today.replace('<div class="body">', `<div class="body">${tabs}`).replace(/<div class="intro-sub">.*?<\/div>/, ''));
    expect([...tabs.matchAll(/data-bt="([a-z]+)"[^>]*>([^<]+)</g)].map((m) => [m[1], m[2]])).toEqual([['notices', 'Contracts'], ['where', 'Where to find it'], ['beasts', 'Beasts']]);
    expect(tabs).toContain('data-bt="notices" class="on"');
  });

  it('the slates come when the board is first opened', async () => {
    const k = town();
    const ui = uiOn(k.g, false);
    ui.openStation(k.board);
    expect(win.innerHTML).not.toContain('data-bt');
    await vi.waitFor(() => expect(ui.slates).not.toBeNull());
    ui.renderStation();
    expect(win.innerHTML).toContain('data-bt="where"');
  });

  it('the solo game: no tabs, and nothing of the slates is loaded', () => {
    const g = new Game(newGame('Wren', 7), 7);
    const board = g.world.station('contracts');
    [g.p.x, g.p.y] = [board.x + 0.5, board.y + 0.5];
    const ui = uiOn(g, false);
    const load = vi.fn();
    Object.assign(ui, { loadSlates: load });
    ui.openStation(board);
    expect(win.innerHTML).toContain('Contracts pinned by the townsfolk');
    expect(win.innerHTML).not.toMatch(/data-bt|tabs2/);
    expect(load).not.toHaveBeenCalled();
  });

  it('a board away from the residents: no tabs, even with the slates already loaded', () => {
    const k = town();
    const ui = uiOn(k.g);
    ui.openStation(k.board);
    ui.openStation(null);
    const away = { ...k.board, x: k.board.x + 400 };
    k.g.world.stations.push(away);
    [k.g.p.x, k.g.p.y] = [away.x + 0.5, away.y + 0.5];
    ui.openStation(away);
    expect(win.innerHTML).toContain('Contracts pinned by the townsfolk');
    expect(win.innerHTML).not.toContain('data-bt');
    k.g.world.stations.pop();
  });

  it('the tab and the scroll stay across a redraw; an unchanged slate is not written again, nor one under a finger', () => {
    const k = town();
    wire(k.g, { grounds: { ore_copper: [['The Cut', k.g.p.x + 40, k.g.p.y, [1, 5], 60]] } });
    notice(k.g, 1, 'ore_copper', 6);
    const ui = uiOn(k.g);
    ui.openStation(k.board);
    tab('where');
    expect([ui.boardTab, win.innerHTML.includes('As Kit tells it')]).toEqual(['where', true]);
    // (the lit good's grounds are there at once: nothing was picked)
    expect(rowIds(win.innerHTML)).toEqual(['ground:ore_copper:0']);
    const writes = win.writes;
    win.querySelector('.body')!.scrollTop = 30;
    ui.renderStation();
    expect(win.writes).toBe(writes);
    // something changed under a finger: it waits, then is drawn with the scroll where it was
    wire(k.g, { grounds: { ore_copper: [['Elsewhere', k.g.p.x + 40, k.g.p.y, [1, 5], 60]] } });
    win.querySelector('.sl')!.onpointerdown!();
    ui.renderStation();
    expect(win.writes).toBe(writes);
    win.querySelector('.sl')!.onpointerup!();
    ui.renderStation();
    expect(win.writes).toBe(writes + 1);
    expect(win.innerHTML).toContain('Elsewhere');
    expect(win.querySelector('.body')!.scrollTop).toBe(30);
    // closed with the finger still down: the next opening draws all the same
    win.querySelector('.sl')!.onpointerdown!();
    ui.openStation(null);
    expect(win.innerHTML).toBe('');
    ui.openStation(k.board);
    expect(win.innerHTML).toContain('Contracts pinned by the townsfolk');
    tab('where');
    expect(win.innerHTML).toContain('Elsewhere');
    tab('notices');
    expect(win.innerHTML).toContain('Contracts pinned by the townsfolk');
  });
});

describe('Where to find it', () => {
  it('the chips: what a quest, then a notice, then a recipe lacks; the first is chosen, and stays', () => {
    const k = town();
    const gathered = new Set(NODE_DEFS.map((n) => n.yields));
    let asked = '';
    for (const d of QUESTS) {
      for (let s = 0; s < d.steps.length && !asked; s++) {
        k.g.p.quests = { ...newQuestSave(), a: { [d.id]: { s, c: 0, t: k.g.now, p: 1e9 } as QuestRun } }; // (p: a riddle names its goods once its hints are out)
        asked = wantsOf(k.g, k.g.now).find((x) => gathered.has(x.mat) && x.mat !== 'log_pine' && x.mat !== 'ore_iron')?.mat ?? '';
      }
      if (asked) break;
    }
    expect(asked).not.toBe('');
    notice(k.g, 1, 'ore_iron', 2000);
    const slates = new Slates(k.g);
    const html = slates.html('where');
    const chips = chipIds(html);
    expect(chips).toEqual(lacksOf(k.g, k.g.now));
    expect(chips.indexOf(asked)).toBeLessThan(chips.indexOf('ore_iron'));
    // (the recipes' own: nobody else asks for pine)
    expect(chips.indexOf('ore_iron')).toBeLessThan(chips.indexOf('log_pine'));
    expect(html).toContain(`data-good="${chips[0]}" class="on" aria-pressed="true">${matIcon(chips[0])} ${MAT[chips[0]].name}<`);
    k.g.p.quests = newQuestSave();
    expect(slates.html('where')).not.toContain(`data-good="${chips[0]}"`);
    expect(slates.html('where')).toContain(`<option value="${chips[0]}" selected>`);
  });

  it('any other good, grouped by skill; one with no ground; nothing lacking; before the grounds are told', () => {
    const k = town();
    wire(k.g, { grounds: {} });
    const html = whereHtml(k.g, ['log_pine'], 'log_oak');
    expect(html).toContain("As Kit tells it, in somebody else's hand. Pick a good.");
    expect(html).toContain('<option value="">Any other good</option><optgroup label="Logging"><option value="log_oak" selected>');
    expect(html).not.toContain('<option value="log_pine"');
    expect(html).toContain('<optgroup label="Mining">');
    expect(html).toContain('Nowhere you can walk. Try the Trading Post.');
    const none = whereHtml(k.g, [], undefined);
    expect(none).toContain('You lack nothing just now. Look up any good below.');
    expect(none).not.toContain('data-good');
    expect(none).not.toContain('Nowhere');
    wire(k.g);
    expect(whereHtml(k.g, ['log_pine'], 'log_pine')).not.toContain('Nowhere');
    expect(whereHtml(k.g, ['log_pine'], 'log_pine')).toContain('Kit is still chalking the roads.');
  });

  it("the aims' goods are offered under their skill and found at their node", () => {
    const k = town();
    wire(k.g, { grounds: { tree_pine: [], log_pine: [['Lowwood', k.g.p.x + 9, k.g.p.y, [1, 4], 100]] } });
    const html = whereHtml(k.g, [], 'log_pitch');
    const logging = html.slice(html.indexOf('<optgroup label="Logging">')).split('</optgroup>')[0];
    for (const id of ['log_pine', 'resin_pine', 'log_pitch', 'bark_oak', 'burl_oak']) expect(logging).toContain(`<option value="${id}"`);
    expect(rowIds(html)).toEqual(['ground:log_pitch:0']);
    expect(html).toContain('Pine Tree · ');
  });

  it("the ground rows are Kit's: the same three at most, the same button; a level too high in red; names are text", () => {
    const k = town();
    guide(k.g);
    k.g.p.xp.combat = xpForLevel(10);
    const rows: GroundRow[] = [
      ['<b>Briarholt</b>', k.g.p.x + 100, k.g.p.y, [15, 17], 92],
      ['Farholt', k.g.p.x, k.g.p.y + 200, [16, 20], 392],
    ];
    wire(k.g, { grounds: { log_oak: rows } });
    notice(k.g, 1, 'log_oak', 4);
    const card = townAnswer(k.g, 'courier', k.g.now).rows[0];
    const slate = groundRows(k.g, 'log_oak');
    expect(card).toEqual({ ...slate[0], text: `${MAT.log_oak.name} · ${slate[0].text}` });
    const html = whereHtml(k.g, ['log_oak'], 'log_oak');
    expect(rowIds(html)).toEqual(['ground:log_oak:0', 'ground:log_oak:1']);
    expect(html).toContain('&lt;b&gt;Briarholt&lt;/b&gt;');
    expect(html).not.toContain('<b>');
    expect(html).toContain('92 tiles by road · Lv 15-17</div>');
    expect(html).toContain('392 tiles by road · <span class="bad">Lv 16-20</span></div>');
    // the first row is, to the letter, the card's answer for that ground
    // (quests2.md: Kit's card now offers a quest too, which is no ground row)
    expect(html).toContain(answerHtml({ ...townAnswer(k.g, 'courier', k.g.now), quest: undefined, rows: [slate[0]] }, {}, 'slate'));
  });

  it('pin, unpin, pin another; the pin stays when the window closes; the choice stays too', () => {
    const k = town();
    const pins = guide(k.g);
    const toast = vi.spyOn(k.g, 'toast');
    wire(k.g, {
      grounds: {
        ore_copper: [['The Cut', k.g.p.x + 40, k.g.p.y, [1, 5], 60]],
        log_oak: [['Briarholt', k.g.p.x, k.g.p.y + 40, [1, 5], 70]],
      },
    });
    notice(k.g, 1, 'ore_copper', 6);
    const ui = uiOn(k.g);
    ui.openStation(k.board);
    tab('where');
    clickRow('ground:ore_copper:0');
    expect(pins.pin).toMatchObject({ x: k.g.p.x + 40, y: k.g.p.y });
    expect(toast).toHaveBeenCalledWith('Pinned. Follow the gold arrow.');
    expect(win.innerHTML).toContain('>Unpin</button>');
    // (the card's own memory of it: Kit will speak of it)
    expect(deskOf(k.g, 'courier').acts.pin).toMatchObject({ mat: 'ore_copper', name: 'The Cut' });
    clickRow('ground:ore_copper:0');
    expect(pins.pin).toBeNull();
    expect(win.innerHTML).toContain('>Pin the way</button>');
    clickRow('ground:ore_copper:0');
    const other = win.querySelector('.sl')!.querySelector('select')!;
    other.value = 'log_oak';
    other.onchange!();
    expect(rowIds(win.innerHTML)).toEqual(['ground:log_oak:0']);
    clickRow('ground:log_oak:0');
    expect(pins.pin).toMatchObject({ x: k.g.p.x, y: k.g.p.y + 40 });
    ui.openStation(null);
    expect(pins.pin).not.toBeNull();
    ui.openStation(k.board);
    tab('where');
    expect(rowIds(win.innerHTML)).toEqual(['ground:log_oak:0']);
    win.querySelector('.sl')!.querySelectorAll('[data-good]').find((b) => b.dataset.good === 'ore_copper')!.onclick!();
    expect(rowIds(win.innerHTML)).toEqual(['ground:ore_copper:0']);
  });
});

describe('Beasts', () => {
  const beast = (i: number) => `beast:${BEASTS[i]}`;
  const words = (html: string) => [...html.matchAll(/flex:none;font-weight:700">([^<]+)</g)].map((m) => m[1]);

  it('every one, in order, each with its word; a fallen one has no button and no time', () => {
    const k = town();
    guide(k.g);
    beasts(k.g, [0, 1, 2, 1]);
    const html = beastsHtml(k.g);
    expect(html).toContain('Chalked by the wardens. Tib checks the spelling.');
    expect(rowIds(html)).toEqual([3, 2, 1, 0].map(beast));
    expect(words(html)).toEqual(['Up', 'Due back', 'Up', 'Fallen']);
    expect(html).toContain('class="fs-xs warn"');
    expect([...html.matchAll(/<button/g)]).toHaveLength(3);
    expect(html).toContain('Lv 14 · Down for now.');
    expect(html).not.toContain('Nothing with a name');
    // each row but its chip is the card's own
    const card = townAnswer(k.g, 'gate_wardens', k.g.now);
    const bare = html.replace(/<span class="fs-xs (good|warn|dim)" style="[^"]*">[^<]*<\/span>/g, '');
    // (the board draws no quest row: the wardens' quest, offered since B2-14, is on their card alone)
    for (const row of card.rows) expect(bare).toContain(answerHtml({ ...card, rows: [row], mark: undefined, quest: undefined }, {}, 'slate'));
  });

  it('one that falls loses its button; all fallen is said', () => {
    const k = town();
    beasts(k.g, [1, 1, 1, 1]);
    const ui = uiOn(k.g);
    ui.openStation(k.board);
    tab('beasts');
    expect([...win.innerHTML.matchAll(/>Pin the way</g)]).toHaveLength(4);
    beasts(k.g, [1, 1, 1, 0]);
    ui.renderStation();
    expect([...win.innerHTML.matchAll(/>Pin the way</g)]).toHaveLength(3);
    expect(win.innerHTML).toContain('Down for now.');
    expect(win.innerHTML).not.toMatch(/\d+ ?(h|m|s|min)\b/);
    beasts(k.g, [0, 0, 0, 0]);
    ui.renderStation();
    expect(win.innerHTML.indexOf('Nothing with a name out there. Plenty without one.')).toBeLessThan(win.innerHTML.indexOf('data-row'));
  });

  it('pin and unpin; the wardens remember whom', () => {
    const k = town();
    const pins = guide(k.g);
    beasts(k.g, [1, 1, 1, 1]);
    const ui = uiOn(k.g);
    ui.openStation(k.board);
    tab('beasts');
    const first = rowIds(win.innerHTML)[0];
    clickRow(first);
    expect(pins.pin).not.toBeNull();
    expect(win.innerHTML).toContain('>Unpin</button>');
    expect(deskOf(k.g, 'gate_wardens').acts.pin).not.toHaveProperty('mat');
    clickRow(first);
    expect(pins.pin).toBeNull();
  });
});

describe("a resident's foot button", () => {
  function staged() {
    const k = town();
    const ui = uiOn(k.g);
    Object.assign(ui, { profile: { isOpen: false, close() {} }, root: { appendChild() {}, hasAttribute: () => false }, chatFocused: false, clearOf() {} });
    const card = new ResidentCard(ui as unknown as UI, k.g, () => 100_000);
    const foot = () => (card.el as unknown as El).handlers.click({ target: { closest: () => ({ hasAttribute: (a: string) => a === 'data-foot' }) } });
    return { ...k, ui, card, foot };
  }

  it("Kit's opens the board on Kit's slate, the wardens' on theirs; a click on the board, on Contracts", () => {
    const k = staged();
    for (const [seat, tabId] of [['courier', 'where'], ['gate_wardens', 'beasts']] as const) {
      k.card.open(seat);
      k.foot();
      expect([k.ui.stationKind, k.ui.boardTab]).toEqual(['contracts', tabId]);
      k.ui.openStation(null);
      k.ui.openStation(k.board);
      expect(k.ui.boardTab).toBe('notices');
      k.ui.openStation(null);
    }
  });

  it('from afar the tab waits for the walk there, and is dropped by setting off elsewhere', () => {
    const k = staged();
    const away = () => void ([k.g.p.x, k.g.p.y] = [k.board.x + 0.5, k.board.y + 12.5]);
    const arrive = () => (k.atBoard(), k.g.emit('station', k.board));
    away();
    k.ui.goToStation(k.board, 'where');
    expect(k.ui.stationKind).toBeNull();
    arrive();
    expect(k.ui.boardTab).toBe('where');
    k.ui.openStation(null);
    away();
    k.ui.goToStation(k.board, 'beasts');
    k.g.clickWorld(k.g.p.x, k.g.p.y + 3);
    arrive();
    expect(k.ui.boardTab).toBe('notices');
  });
});

describe('the tally on the board (slice B2, ticket B2-9)', () => {
  /** At level 20 only the boar serves (three kinds serve it at all, so the level counts as open). */
  const HUNTS: Record<string, HuntRow[]> = {
    boar: [['Vale', 458, 1001, 2, 24, 70]],
    golem: [['Reach', 835, 921, 31, 54, 317]],
    imp: [['Reach', 893, 749, 27, 53, 443]],
  };
  const boars = (n: number) => ({ mob: 'boar', lv: 20, n });
  const tally = (g: Game, left: number, run?: TallySave['run']): void => void (g.p.town = { tally: { day: realmDay(g.now), left, run } });
  /** The capital at level 20 on day 100, its beasts (fallen or up) and the lands told. */
  function staged(state: BeastState = 1) {
    const k = town();
    k.g.s.time = 100 * RUIN_DAY;
    k.g.p.xp.combat = xpForLevel(20);
    tell(k.g, state);
    return k;
  }
  function tell(g: Game, state: BeastState): void {
    const haunts = Object.fromEntries(BEASTS.map((id) => [id, [g.p.x + 50, g.p.y, 20, 10] as [number, number, number, number]]));
    wire(g, { beasts: BEASTS.map((id) => [id, state]), haunts, hunts: HUNTS });
  }
  /** The board open on the wardens' slate. */
  function onSlate() {
    const k = staged();
    guide(k.g);
    const ui = uiOn(k.g);
    ui.openStation(k.board);
    tab('beasts');
    return { ...k, ui };
  }
  const desk = (g: Game) => deskOf(g, 'gate_wardens');
  /** The wardens' card's rows as it draws them now, under the slate's ids. */
  const card = (g: Game) => answerHtml(townAnswer(g, 'gate_wardens', g.now), desk(g), 'slate');
  const tallyPart = (html: string) => /<div class="recipe[^"]*" data-row="tally">.*?(?=<div class="recipe|<p>|<\/div>$)/s.exec(html)?.[0] ?? '';

  it('the tab reads "Beasts and tally"; its first row is `tallyRow`, drawn as on the card (a button a row: take, then the pin, then hand in), over the beasts and over "Nothing with a name out there."', () => {
    const k = staged();
    expect(new Slates(k.g).tabsHtml('beasts')).toContain('>Beasts and tally</button>');
    const buttons = () => [...tallyPart(beastsHtml(k.g)).matchAll(/<button[^>]*>([^<]+)</g)].map((m) => m[1]);
    for (const [run, label] of [[undefined, 'Take the tally'], [boars(7), 'Pin the way'], [boars(12), 'Hand it in · 80g']] as const) {
      tally(k.g, 1, run);
      const html = beastsHtml(k.g);
      expect([rowIds(html)[0], rowIds(html).length]).toEqual(['tally', BEASTS.length + 1]);
      expect(buttons()).toEqual([label]);
      // (without the wardens' quest, as above)
      const own = answerHtml({ ...townAnswer(k.g, 'gate_wardens', k.g.now), rows: [tallyRow(k.g, k.g.now)!], mark: undefined, quest: undefined }, {}, 'slate');
      expect(html).toContain(own);
    }
    tell(k.g, 0);
    const html = beastsHtml(k.g);
    const none = html.indexOf('Nothing with a name out there.');
    expect(html.indexOf('data-row="tally"')).toBeLessThan(none);
    expect(none).toBeLessThan(html.indexOf('data-row="beast:'));
  });

  it('running: the bar and "7 of 12"; twelve: "Hand it in · 80g", primary; none left: "The tally is clear." and when the next is chalked, no button', () => {
    let clock = 1000;
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const k = onSlate();
    expect(tallyPart(win.innerHTML)).toContain('12 Thornback Boars · 80g and the wardens&#39; thanks');
    clickRow('tally');
    expect(k.g.p.town?.tally?.run).toMatchObject({ mob: 'boar', lv: 20, n: 0 });
    clock += DONE_MS;
    k.g.p.town!.tally!.run!.n = 7;
    k.ui.renderStation();
    expect(tallyRow(k.g, k.g.now)!.bar).toEqual([7, 12]);
    expect(tallyPart(win.innerHTML)).toContain('Thornback Boars: 7 of 12');
    expect(tallyPart(win.innerHTML)).toContain('>Pin the way</button>');
    k.g.p.town!.tally!.run!.n = 12;
    k.ui.renderStation();
    expect(tallyPart(win.innerHTML)).toMatch(/<button class="primary" data-do="go"[^>]*>Hand it in · 80g</);
    expect(tallyPart(win.innerHTML).match(/class="primary"/g)).toHaveLength(1);
    const gold = k.g.p.gold;
    clickRow('tally');
    expect([k.g.p.gold - gold, k.g.p.town?.tally?.run]).toEqual([80, undefined]);
    // what was done stands on its line a moment, then the fresh row
    expect(win.innerHTML).toContain('tf-main good');
    clock += DONE_MS;
    k.ui.renderStation();
    expect(tallyPart(win.innerHTML)).toContain('The tally is clear.');
    expect(tallyPart(win.innerHTML)).toMatch(/The next is chalked in [^<]+\.</);
    expect(tallyPart(win.innerHTML)).not.toContain('<button');
    spy.mockRestore();
  });

  it('no lands told: no row, and the tab reads "Beasts"', () => {
    const k = town();
    beasts(k.g, [0, 1, 2, 1]);
    const slates = new Slates(k.g);
    expect(slates.tabsHtml('beasts')).toContain('>Beasts</button>');
    const html = [slates.tabsHtml('beasts'), slates.html('beasts'), slates.html('where')].join();
    expect(html).not.toMatch(/tally/i);
  });

  it("pressed here and pressed on the wardens' card are one desk: what is out here is disabled there", () => {
    let clock = 1000;
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const k = onSlate();
    const sent: string[] = [];
    k.g.remoteOp = (name: string) => (sent.push(name), 'ok');
    const off = /data-do="go"[^>]* disabled/;
    clickRow('tally');
    expect(sent).toEqual(['tallyTake']);
    expect(tallyPart(win.innerHTML)).toMatch(off);
    expect(tallyPart(card(k.g))).toMatch(off);
    // a refusal is written under the row, here as there
    k.g.emit('op', 'tallyTake', false, 'none', undefined, 0);
    k.ui.renderStation();
    expect(tallyPart(win.innerHTML)).not.toMatch(off);
    expect(tallyPart(win.innerHTML)).toContain('class="fs-xs bad" id="slate-why-gate_wardens-0"');
    // out from the card: out here too; with no answer the slate itself gives up on it
    desk(k.g).press(tallyRow(k.g, k.g.now)!, 0, 'go', clock);
    k.ui.renderStation();
    expect(tallyPart(win.innerHTML)).toMatch(off);
    clock += WAIT_MS;
    k.ui.renderStation();
    expect(tallyPart(win.innerHTML)).not.toMatch(off);
    expect(tallyPart(win.innerHTML)).toContain('No answer. Try again.');
    // what was done about the card's mark is not the tally's to show
    desk(k.g).done = { id: 'mark:lamps', at: 0, icon: 'x', text: 'Gave 3 Tapers', until: clock + DONE_MS };
    expect(beastsHtml(k.g)).not.toContain('Gave 3 Tapers');
    spy.mockRestore();
  });
});
