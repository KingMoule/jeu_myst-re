// QA of slice B2 of the starting town, played for real on a realm (docs/design/town/people.md §8, §10; ui.md §4, §5).
// The guests in a table fail until that defect is mended; the others keep what was.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accept, newQuestSave, questStatus, talkTo } from '../src/game/quests';
import { QUEST } from '../src/data/quests';
import { TALLY_KILLS } from '../src/game/townkit';
import { xpForLevel } from '../src/data/skills';
import { TOWNSFOLK, type SeatId } from '../src/data/townsfolk';
import { DAY_CYCLE_MS, dayPhase } from '../src/render/daylight';
import { DAWN_AT } from '../src/game/realm/townsfolk';
import type { Game } from '../src/game/game';
import { setTownWire, type TownWire } from '../src/game/townkit';
import { EVENINGS, Supper, type GlowHost, type SupperHost } from '../src/render/supper';
import { ResidentCard, deskOf } from '../src/ui/townsfolk';
import { yardSeats } from '../src/game/supperyard';
import { BRINDLEHOLLOW } from '../src/data/towns/brindlehollow';
import { dressTown } from '../src/render/three/kit/dress';
import type { UI } from '../src/ui/ui';
import { peopled } from './r2live-kit';

// (what is drawn under a card needs a real page: looked at in pictures)
vi.mock('../src/ui/leafcard', () => ({ onLeaf: () => {}, overChat: () => {} }));

const from = 1_800_000_000_000;
const MORNING = from + Math.round((((DAWN_AT + 0.3) % 1) - dayPhase(from) + 1) % 1 * DAY_CYCLE_MS);
const HUBS = [['sallowmere', 'Sallowmere', 568, 1516, 676, 1], ['gullwick', 'Gullwick', 1688, 980, 1776, 1]] as TownWire['posts'];

/** An element that keeps what it is given. `writes`: how often its html was put in anew (a list that is open or typed in dies of it). */
class El {
  id = '';
  className = '';
  tabIndex = 0;
  writes = 0;
  private html = '';
  get innerHTML() { return this.html; }
  set innerHTML(v: string) { this.html = v; this.writes++; }
  onclick: ((e: unknown) => void) | null = null;
  onchange: ((e: unknown) => void) | null = null;
  onkeydown: ((e: unknown) => void) | null = null;
  readonly kids = new Map<string, El>();
  private readonly classes = new Set<string>();
  classList = { add: (c: string) => this.classes.add(c), remove: (c: string) => this.classes.delete(c), contains: (c: string) => this.classes.has(c) };
  width = 0;
  height = 0;
  getContext = () => ({ createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} });
  setAttribute() {}
  appendChild() {}
  contains = () => false;
  focus() {}
  addEventListener() {}
  querySelector(sel: string): El {
    let k = this.kids.get(sel);
    if (!k) this.kids.set(sel, (k = new El()));
    return k;
  }
}
beforeEach(() => void vi.stubGlobal('document', { createElement: () => new El(), activeElement: null, addEventListener() {} }));
afterEach(() => void vi.unstubAllGlobals());

const wire = (g: Game, over: Partial<TownWire>) => setTownWire(g, { beasts: [], pot: [0, []], marks: [], heads: 0, news: [], fair: {}, ...over });

/** A resident's card, open on a realm's page: what is pressed leaves, and the realm answers when the test says so. */
function card(seat: SeatId, over: Partial<TownWire> = {}, quests: string[] = []) {
  const g = peopled(3);
  g.monsters.length = 0;
  g.wallClock = () => MORNING;
  // (Kit has a quest for anybody, questweb.ts: with it done, the first button of the card is the quest's asked about)
  g.p.quests = { ...newQuestSave(), d: ['q_feathers_opinion'], a: Object.fromEntries(quests.map((q) => [q, { s: 0, c: 0, t: g.now }])) } as NonNullable<Game['p']['quests']>;
  wire(g, over);
  const t = g.world.towns![0];
  const s = g.world.stations.find((q) => q.id === TOWNSFOLK[seat].station && Math.hypot(q.x - t.x, q.y - t.y) < 60)!;
  [g.p.x, g.p.y] = [s.x + 0.5, s.y + 0.5];
  const sent: [string, unknown[]][] = [];
  g.remoteOp = (name: string, args: unknown[]) => (sent.push([name, args]), 'ok');
  let now = 100_000;
  const ui = { root: { appendChild() {} }, profile: { isOpen: false, close() {} }, chatFocused: false, openStation() {}, hideTip() {}, clearOf() {}, underFrame() {} } as unknown as UI;
  const c = new ResidentCard(ui, g, () => now);
  const answer = (c.el as unknown as El).querySelector('.tf-answer');
  const pass = (ms: number) => { for (let i = 0; i < ms; i += 250) ((now += 250), c.update(0.25)); };
  const target = (row: string, more: object) => ({ closest: () => ({ dataset: { row } }), ...more });
  const click = (row: string) => answer.onclick!({ target: { closest: () => target(row, { dataset: { do: 'go' }, disabled: false }) }, detail: 1 });
  const choose = (row: string, pick: string, value: string) => answer.onchange!({ target: target(row, { dataset: { pick }, value }) });
  // (as ui.ts does)
  const toasts: string[] = [];
  g.on('toast', (t: string, _c: string, from?: string, of?: string) => void ((from && c.hears(t, from, of)) || toasts.push(t)));
  const ask = (act = 0) => answer.onclick!({ target: { closest: () => ({ dataset: { do: 'quest', act: String(act) }, disabled: false }) }, detail: 1 });
  /** Beside the person themselves. */
  const by = () => {
    const at = g.residentAt(TOWNSFOLK[seat].bodies[0].key)!;
    [g.p.x, g.p.y] = [at.x, at.y];
  };
  c.open(seat);
  return { toasts, ask, by, g, c, sent, answer, pass, click, choose, reply: (op: string, err?: string) => g.emit('op', op, !err, err, undefined, 0) };
}
/** One row of the answer's html. */
const rowOf = (html: string, id: string) => html.split('<div class="recipe').find((h) => h.includes(`data-row="${id}"`)) ?? '';

describe("Kit's parcels", () => {
  it('"Somebody was first." is said of the parcel that went, not of the next one in its place', () => {
    const at = 0;
    const next = [8, 'Wyna', 'gullwick', 41, at, 0, 0] as const, first = [7, 'Bram', 'sallowmere', 64, at, 0, 0] as const;
    const k = card('courier', { posts: HUBS, parcels: [[...first], [...next]] });
    const shown = /A parcel for (\w+)/.exec(rowOf(k.answer.innerHTML, 'parcel'))![1];
    k.click('parcel');
    expect(k.sent).toHaveLength(1);
    // another took it: the wire has the other parcel alone
    wire(k.g, { posts: HUBS, parcels: [shown === 'Gullwick' ? [...first] : [...next]] });
    k.reply('parcelTake', 'gone');
    k.pass(1000);
    const row = rowOf(k.answer.innerHTML, 'parcel');
    expect(row).toContain(`A parcel for ${shown === 'Gullwick' ? 'Sallowmere' : 'Gullwick'}`);
    expect(row).toContain('Take it');
    // (it stood in red under a parcel nobody had taken, until the card was closed)
    expect(row).not.toContain('Somebody was first.');
  });
});

describe('what a resident answers is read on their card', () => {
  const said = (html: string, quest: string) => /class="tf-said" role="status">([^<]*)</.exec(rowOf(html, `quest:${quest}`))?.[1];
  const at = (g: Game, quest: string, s: number) => void (g.p.quests!.a[quest].s = s);
  const plain = (t: string) => t.replaceAll('"', '&quot;').replaceAll("'", '&#39;');

  it('a wrong name, a wrong answer, a hand with nothing in it: under the quest, no toast, and the button is back', () => {
    for (const [seat, quest, s, act, why] of [
      ['courier', 'q_light_kept', 1, 0, 'place'],
      ['gate_wardens', 'q_gate_sticks', 1, 0, 'answer'],
      ['gate_wardens', 'q_gate_sticks', 6, 0, 'items'],
    ] as const) {
      const k = card(seat, {}, [quest]);
      at(k.g, quest, s);
      k.by();
      k.pass(1000);
      k.ask(act);
      const [, [who, q, choice]] = k.sent[0] as [string, [SeatId, string, string]];
      // (the realm: what it says comes before its yes)
      expect(talkTo(k.g, who, q, choice || undefined)).toBe(true);
      k.reply('townTalk');
      k.pass(500);
      expect(said(k.answer.innerHTML, quest)).toBe(plain(QUEST[quest].steps[s].miss![why]!));
      expect(rowOf(k.answer.innerHTML, `quest:${quest}`)).not.toContain('disabled');
      expect(k.toasts).toEqual([]);
      // it stays to be read, until the next press
      k.pass(12_000);
      expect(said(k.answer.innerHTML, quest)).toBeTruthy();
      k.ask(act);
      expect(said(k.answer.innerHTML, quest)).toBeUndefined();
    }
  });

  it('the card closed, or another resident speaking: the toast says it', () => {
    const k = card('courier', {}, ['q_light_kept']);
    k.g.toast('One', '#fff', 'smith', 'q_light_kept');
    k.c.close();
    k.g.toast('Two', '#fff', 'courier', 'q_light_kept');
    expect(k.toasts).toEqual(['One', 'Two']);
  });

  it('a refusal is said once: under its row, not over the card', () => {
    const k = card('courier', { posts: HUBS, parcels: [[7, 'Bram', 'sallowmere', 64, 0, 0, 0]] });
    k.click('parcel');
    k.g.toast('Its road is too hard for you yet.', '#ff8080', 'op', 'parcelTake');
    k.reply('parcelTake', 'locked');
    k.pass(250);
    expect(rowOf(k.answer.innerHTML, 'parcel')).toContain('Its road is too hard for you yet.');
    expect(k.toasts).toEqual([]);
  });
});

describe('"Take it on"', () => {
  it('the card says what to do next while it is open, a riddle where its clue is, and neither the answer', () => {
    for (const [seat, quest] of [['gate_wardens', 'q_gate_sticks'], ['registrar', 'q_light_owed']] as const) {
      const k = card(seat);
      k.g.p.goalsDone = ['gear', 'firstcourse'];
      k.g.p.xp.combat = xpForLevel(16);
      expect(questStatus(k.g, quest)).toBe('available');
      k.pass(1000);
      k.ask();
      expect(k.sent).toEqual([['questAccept', [quest]]]);
      expect(accept(k.g, quest)).toBe(true);
      k.reply('questAccept');
      k.pass(10_000);
      const def = QUEST[quest], html = k.answer.innerHTML;
      expect(html).toContain(`Next: ${plainText(def.steps[0].text)}`);
      expect(html.includes('The clue is in your Questbook.')).toBe(def.kind === 'riddle');
      for (const f of def.facts ?? []) expect(html.split('<div class="recipe')[1]).not.toContain(f.v);
      k.c.close();
      expect(deskOf(k.g, seat).next).toBeUndefined();
    }
  });
  const plainText = (t: string) => t.replaceAll('"', '&quot;').replaceAll("'", '&#39;');
});

describe("the wardens' tally", () => {
  it('paid, its pin goes; a pin to somewhere else stays', () => {
    for (const elsewhere of [false, true]) {
      const k = card('gate_wardens', { hunts: { bandit: [['Here', 700, 900, 1, 30, 100]] } });
      const run = { mob: 'bandit', lv: 5, n: 3 };
      k.g.p.town = { tally: { day: 0, left: 0, run } };
      let ground: { x: number; y: number } | null = null;
      const guide = { signs: [], get pin() { return ground && { ...ground, ground: true }; }, setGround: (at: typeof ground) => void (ground = at), update() {}, tilesTo: () => null };
      (k.g.world as { guide?: unknown }).guide = guide;
      k.pass(1000);
      k.click('tally');
      expect(ground).toMatchObject({ x: 700, y: 900 });
      if (elsewhere) ground = { x: 1, y: 2 };
      run.n = TALLY_KILLS;
      k.pass(1000);
      k.click('tally');
      expect(k.sent).toEqual([['tallyPay', []]]);
      k.g.p.town = { tally: { day: 0, left: 0 } };
      k.reply('tallyPay');
      k.pass(500);
      expect(ground).toEqual(elsewhere ? { x: 1, y: 2 } : null);
    }
  });
});

describe("Pell's lists", () => {
  it('the keyboard comes back to the button once the weighing is told', () => {
    const k = card('registrar', {}, ['q_red_hour']);
    const el = k.c.el as unknown as El, doc = document as unknown as { activeElement: unknown };
    const id = /data-row="(weigh:[^"]*)"/.exec(k.answer.innerHTML)![1];
    k.choose(id, 'part', 'Dusk');
    k.pass(1000);
    // (an element is there only while the html has it, and holds the keyboard once asked to)
    const button = { closest: () => ({ dataset: { row: id } }), dataset: { do: 'go' }, focus: () => void (doc.activeElement = button) };
    const find = el.querySelector.bind(el);
    el.querySelector = ((sel: string) => (!sel.startsWith('[data-row') ? find(sel) : sel.includes('button') && /<button(?![^>]* disabled)/.test(rowOf(k.answer.innerHTML, id)) ? button : null)) as typeof el.querySelector;
    el.focus = () => void (doc.activeElement = el);
    k.answer.contains = ((x: unknown) => x === button) as typeof k.answer.contains;
    button.focus();
    k.click(id);
    expect(doc.activeElement).toBe(el);
    k.reply('weigh', 'missing');
    k.pass(250);
    expect(doc.activeElement).toBe(button);
  });

  it('a choice made with the keys leaves the list in its place: the next letter goes on with the name', () => {
    const k = card('registrar', {}, ['q_red_hour']);
    const id = /data-row="([^"]*)"[^]*?<select/.exec(k.answer.innerHTML)![1];
    const things = [...k.answer.innerHTML.matchAll(/<select data-pick="item"[^>]*>(.*?)<\/select>/g)][0][1];
    const [a, b] = [...things.matchAll(/value="([^"]+)"/g)].map((m) => m[1]);
    const n = k.answer.writes;
    k.choose(id, 'item', a);
    k.choose(id, 'item', b);
    // (a closed list tells each letter as a change; every change writes all the lists anew, and the browser forgets the letters before)
    expect(k.answer.writes - n).toBe(0);
  });

  it('twenty seconds with nothing done write nothing: an open list stays open', () => {
    const k = card('registrar', {}, ['q_red_hour', 'q_light_kept']);
    k.pass(1000);
    const n = k.answer.writes;
    k.pass(20_000);
    expect(k.answer.writes - n).toBe(0);
  });
});

describe('the Hearth at Dusk', () => {
  /** What stands in the yard on an evening, as boxes on the ground round the yard's tile: the tables, the pot and the keg. */
  function things(look: 0 | 1 | 2) {
    const plan = peopled(0).world.towns![0].plan;
    const s = new Supper(), out: { x: number; y: number; w: number; d: number }[] = [], yard = plan.meet.hearth_yard;
    s.update({ plan, x: 0, y: 0 }, { at: 0, look, names: [] }, 100, 5);
    const host: SupperHost = {
      three: true, t: 1, night: 0.6, shadow() {}, light() {},
      // (told by their pictures, an outline's pixel on each side: the pot is 18 by 18, the keg 14 by 15; a table is the deep flat one)
      draw: (c, x, y, vox) => {
        const [w, h] = [c.width - 2, c.height - 2];
        const table = vox?.flat && vox.maxHalf === 5, pot = w === 18 && h === 18, keg = w === 14 && h === 15;
        if (table || pot || keg) out.push({ x: x - yard[0] - 0.5, y: y - yard[1], w: w / 16, d: Math.min(w / 2, vox!.maxHalf!) / 8 });
      },
    };
    const list: { y: number; f: () => void }[] = [], halo: GlowHost = { glow() {} };
    s.drawables(list, host, halo, () => true);
    for (const d of list) d.f();
    return { out, yard };
  }

  it('no guest is sent to a tile where a table, the pot or the keg stands', () => {
    const g = peopled(3), t = g.world.towns![0];
    const seats = (g.sim.folk as unknown as { table: [number, number][] }).table;
    expect(seats.length).toBeGreaterThan(0);
    const bad: string[] = [];
    for (const look of [0, 1, 2] as const) {
      const { out, yard } = things(look);
      expect(out.length).toBeGreaterThan(EVENINGS[look].tables);
      for (const [x, y] of seats) {
        const [dx, dy] = [x - t.x - yard[0] - 0.5, y - t.y - yard[1]];
        if (out.some((o) => Math.abs(dx - o.x) < o.w / 2 && Math.abs(dy - o.y) < o.d / 2 + 0.1)) bad.push(`evening ${look}: ${dx},${dy}`);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe("the Hearth's yard, as the town is dressed", () => {
  // (seen in play: a guest of a small supper stood in the crates of the garden south of the table, another behind its palings)
  it("no guest's place is inside a household's fenced yard", () => {
    const fenced = dressTown(BRINDLEHOLLOW).bodies.filter((b) => b.spec.type === 'yard' || b.spec.type === 'garden');
    const [mx, my] = BRINDLEHOLLOW.meet.hearth_yard;
    const bad: string[] = [];
    for (const look of [0, 1, 2] as const)
      for (const { x, y } of yardSeats(look)) {
        const b = fenced.find((r) => mx + x >= r.x && mx + x < r.x + r.w && my + y >= r.y && my + y < r.y + r.h);
        if (b) bad.push(`evening ${look}: ${x},${y} in ${b.id}`);
      }
    expect(bad).toEqual([]);
  });
});
