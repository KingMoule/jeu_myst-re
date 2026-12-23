// Ticket B1.8 (docs/design/realm-parties.md §2.8): the company rows on the wardens' card and on the board's slate, from what a
// page was told (`setBand(g, mirror())`). The town is staged as tests/townanswers-tasks.test.ts does; there is no DOM, so the
// slate's press goes through a stand-in element. The press's own words (yes, no) are ui/townsfolk.ts's.
import { describe, expect, it } from 'vitest';
import { xpForLevel } from '../src/data/skills';
import { Game } from '../src/game/game';
import { GOALS } from '../src/game/goals';
import { ensureNeeds } from '../src/game/needs';
import { setBand, type BandMirror, type Key, type Offer } from '../src/game/realm/bandkit';
import { RUIN_DAY, realmDay } from '../src/game/ruins';
import { townAnswer } from '../src/game/townanswers';
import { companyRow } from '../src/game/townanswers/company';
import { setTownWire, townWire, type CardRow, type HuntRow, type TallySave } from '../src/game/townkit';
import { Slates, beastsHtml } from '../src/ui/slates';
import { answerHtml, deskOf } from '../src/ui/townsfolk';
import { mirror } from './band-kit';
import { peopled } from './r2live-kit';

const HUNTS: Record<string, HuntRow[]> = {
  boar: [['Vale', 458, 1001, 2, 24, 70]],
  golem: [['Reach', 835, 921, 31, 54, 317]],
  imp: [['Reach', 893, 749, 27, 53, 443]],
};
/** Three named beasts, up, in the card's order (the nearest by road first). */
const BEASTS = ['hackthorn', 'wat_coppersmile', 'gristlejaw'];
const [B1, B2, B3] = BEASTS.map((id): Key => `beast:${id}`);

/** The capital on day 100, level 20: no goal left, a quiet board, three beasts up, the lands told; a tally unless `left` is null (no lands told: no tally row). */
function town(run?: TallySave['run'], left: number | null = 1) {
  const g = peopled(3, { shared: true });
  g.monsters.length = 0;
  Object.defineProperty(g.world, 'guide', { configurable: true, value: undefined });
  g.s.time = 100 * RUIN_DAY;
  g.s.contracts.open = [];
  ensureNeeds(g.s).open = [];
  g.p.goalsDone = GOALS.map((x) => x.id);
  g.p.xp.combat = xpForLevel(20);
  const haunts = Object.fromEntries(BEASTS.map((id, i) => [id, [g.p.x + 50, g.p.y, 20, 10 + i] as [number, number, number, number]]));
  setTownWire(g, { ...townWire(g), beasts: BEASTS.map((id) => [id, 1 as const]), haunts, hunts: left === null ? {} : HUNTS });
  if (left !== null) g.p.town = { tally: { day: realmDay(g.now), left, run } };
  return g;
}
const running = () => town({ mob: 'boar', lv: 20, n: 7 }, 0);

/** The page is told of names for `keys` (the mirror's, Bram first), and of nobody with the player unless `over` says so. */
function told(g: Game, keys: Key[], over: Partial<BandMirror> = {}) {
  const bram: Offer = mirror().offers[0];
  setBand(g, { run: null, offers: keys.map((key) => ({ ...bram, key })), end: null, ...over });
}
const card = (g: Game) => townAnswer(g, 'gate_wardens', g.now).rows;
const ids = (rows: CardRow[]) => rows.map((r) => r.id);
/** The rows of an answer's html: each row's id and how many buttons it has. */
const drawn = (html: string) =>
  [...html.matchAll(/<div class="recipe[^"]*" data-row="([^"]+)">(.*?)(?=<div class="recipe|$)/gs)].map((m) => [m[1], m[2].split('<button').length - 1]);

describe('company: band-card', () => {
  it('case 1: a tally runs, somebody would come for it', () => {
    const g = running();
    told(g, ['tally', B1]);
    const rows = card(g);
    // the tally, company for it, beast 1: beast 2 gives way, and the beast's own name waits
    expect(ids(rows)).toEqual(['tally', 'company:tally', B1]);
    expect(rows[1]).toEqual({
      id: 'company:tally', icon: '👣', text: 'Bram: heading there anyway', sub: 'level 20 · hunter',
      act: { label: 'Ask Bram', op: 'bandAsk', args: ['tally', 7] },
    });
  });

  it('case 2: nobody for the tally, somebody for the first beast, a tally row', () => {
    const g = running();
    told(g, [B1]);
    expect(ids(card(g))).toEqual(['tally', B1, `company:${B1}`]);
  });

  it('case 3: the same with no tally row', () => {
    const g = town(undefined, null);
    told(g, [B1]);
    expect(ids(card(g))).toEqual([B1, `company:${B1}`, B2]);
  });

  it('case 4: nobody would come, two are with the player, or it is done: as today', () => {
    const g = running();
    const today = card(g);
    expect(ids(today)).toEqual(['tally', B1, B2]);
    told(g, []);
    expect(card(g)).toEqual(today);
    // (only the second beast's: the card names nobody for it)
    told(g, [B2]);
    expect(card(g)).toEqual(today);
    const run = mirror().run!;
    told(g, ['tally', B1], { run });
    expect(card(g)).toEqual(today);
    told(g, ['tally', B1], { run: { ...run, done: 1, mates: run.mates.slice(0, 1) } });
    expect(card(g)).toEqual(today);
    // (one with the player, the outing on: a second is offered)
    told(g, ['tally'], { run: { ...run, mates: run.mates.slice(0, 1) } });
    expect(ids(card(g))).toEqual(['tally', 'company:tally', B1]);
    setBand(g, null);
    expect(card(g)).toEqual(today);
  });

  it('three rows at most, one button each, the row right under its own', () => {
    for (const [g, keys] of [[running(), ['tally', B1]], [running(), [B1]], [town(undefined, null), [B1]]] as const) {
      told(g, [...keys]);
      const model = townAnswer(g, 'gate_wardens', g.now);
      const rows = drawn(answerHtml({ ...model, mark: undefined, quest: undefined }));
      expect(rows.map(([id]) => id)).toEqual(ids(model.rows));
      expect(rows.map(([, buttons]) => buttons)).toEqual([1, 1, 1]);
      const at = ids(model.rows).findIndex((id) => id.startsWith('company:'));
      expect(model.rows[at - 1].id).toBe(model.rows[at].id.slice('company:'.length));
    }
  });

  it('the second name comes up when the first has been asked', () => {
    const g = running();
    const sent: unknown[] = [];
    g.remoteOp = (op, args) => (sent.push([op, ...args]), 'ok');
    setBand(g, { ...mirror(), run: null });
    const row = companyRow(g, 'tally')!;
    expect(row.act!.label).toBe('Ask Bram');
    deskOf(g, 'gate_wardens').press(row, 1, 'go', performance.now());
    expect(sent).toEqual([['bandAsk', 'tally', 7]]);
    // the server offers him no more
    setBand(g, { ...mirror(), run: null, offers: mirror().offers.filter((o) => o.n !== 7) });
    expect(companyRow(g, 'tally')).toMatchObject({ text: 'Isolde: short of coin', sub: 'level 18 · casual', act: { label: 'Ask Isolde', args: ['tally', 9] } });
  });

  it("the board's slate: nothing gives way", () => {
    const g = running();
    const before = beastsHtml(g);
    told(g, []);
    expect(beastsHtml(g)).toBe(before);
    told(g, ['tally', B1, B2]);
    const rows = drawn(beastsHtml(g));
    expect(rows.map(([id]) => id)).toEqual(['tally', 'company:tally', B1, `company:${B1}`, B2, `company:${B2}`, B3]);
    expect(rows.map(([, buttons]) => buttons)).toEqual([1, 1, 1, 1, 1, 1, 1]);
  });

  it("the board's slate: its button asks, waits, and says who comes", () => {
    const g = running();
    const sent: unknown[] = [];
    g.remoteOp = (op, args) => (sent.push([op, ...args]), 'ok');
    told(g, [B2]);
    // the slate as far as `bind` uses an element
    const answer = {} as { onclick: (e: unknown) => void };
    const box = { querySelectorAll: () => [], querySelector: (sel: string) => (sel === '.tf-answer' ? answer : null) };
    new Slates(g).bind({ querySelector: () => box } as unknown as HTMLElement, 'beasts', () => {});
    const button = { disabled: false, dataset: { do: 'go' }, closest: () => ({ dataset: { row: `company:${B2}` } }) };
    answer.onclick({ detail: 1, target: { closest: () => button } });
    expect(sent).toEqual([['bandAsk', B2, 7]]);
    expect(beastsHtml(g)).toMatch(/data-do="go" aria-label="Ask Bram[^"]*" disabled/);
    // the realm's yes, and he is offered no more: the line stands under the beast, where the row was
    g.emit('op', 'bandAsk', true, undefined, undefined, 0);
    told(g, []);
    const html = beastsHtml(g);
    expect(html).toContain('Bram comes with you');
    expect(html.indexOf('Bram comes with you')).toBeGreaterThan(html.indexOf(`data-row="${B2}"`));
    expect(html.indexOf('Bram comes with you')).toBeLessThan(html.indexOf(`data-row="${B3}"`));
  });
});
