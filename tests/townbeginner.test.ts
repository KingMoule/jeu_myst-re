// The residents before the Questbook opens (docs/design/town/voice.md "Beginners"): what a new character of level 1 reads
// on each card, in a realm with its adventurers; what comes back later; and the goals that name a resident.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Facts } from '../src/data/townlines';
import { SEATS, TOWNSFOLK, type SeatId } from '../src/data/townsfolk';
import { dayPhase, DAY_CYCLE_MS } from '../src/render/daylight';
import type { Game } from '../src/game/game';
import { GOALS, goalText } from '../src/game/goals';
import { OPS, opAt } from '../src/game/ops';
import { addMat } from '../src/game/inventory';
import { NIGHT_AT } from '../src/game/realm/townsfolk';
import { townAnswer } from '../src/game/townanswers';
import { TOO_STRONG } from '../src/game/townanswers/common';
import { residentsTown, setTownWire, townWire, type CardModel } from '../src/game/townkit';
import { greet } from '../src/game/townvoice';
import { CLOCK, WICK, as, open, viewer, type Opened } from './s36-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-beginner-'));
let o: Opened;
const me = <T>(fn: (g: Game) => T): T => as(o.host, WICK, fn);
const card = (seat: SeatId): CardModel => me((g) => townAnswer(g, seat, g.now));
const rowsOf = (m: CardModel) => [...m.rows, ...(m.mark ? [m.mark] : [])];
const said = (seat: SeatId, facts: Facts, hash = 0): string => greet(seat, facts, { last: [], once: [] }, 0, 1, 'Wick', hash).map((l) => l.text).join(' ');
const PATH = ['chop', 'slime', 'post', 'sell', 'plank', 'lore', 'fish', 'cook', 'lookout', 'cache', 'seeds', 'herbs', 'brew', 'fire', 'quaff', 'cairn', 'mine', 'smelt'];
/** A new character again, at this goal, with these goods and nothing else. */
const at = (goal: string, goods: Record<string, number> = {}) =>
  me((g) => {
    g.p.goalsDone = PATH.slice(0, PATH.indexOf(goal));
    g.p.quests = undefined;
    g.p.inv.fill(null);
    g.p.stash.fill(null);
    for (const [id, n] of Object.entries(goods)) addMat(g.p.inv, id, n);
  });

beforeAll(async () => {
  o = await open(join(root, 'd'), { folk: 60 });
  await o.host.join(WICK, 'Wick');
  const v = viewer(o.host, WICK);
  v.snap();
  for (let i = 0; i < 50; i++) v.frame();
}, 120_000);
afterAll(async () => {
  await o.close();
  rmSync(root, { recursive: true, force: true });
});

describe('a new character asks everybody', () => {
  it('as they arrive: a line on every card, no gift they lack, nothing too strong; one grey button at most, Hilde\'s advice', () => {
    expect(me((g) => [g.level('combat'), townWire(g).beasts.length > 0, townWire(g).marks.length])).toEqual([1, true, 3]);
    for (const seat of SEATS) {
      const m = card(seat);
      expect(said(seat, m.facts).length, seat).toBeGreaterThan(20);
      expect(m.mark, seat).toBeUndefined();
      for (const r of rowsOf(m)) {
        expect(r.danger, r.id).toBeUndefined();
        if (r.why) expect(r.id).toMatch(/^make:/);
      }
      expect(Object.keys(m.facts).filter((f) => ['danger', 'due', 'camp'].includes(f)), seat).toEqual([]);
    }
  });

  it.each<[SeatId, string, RegExp]>([
    ['trader', 'emptyNew', /sells|fetches/],
    ['vault_clerk', 'nothingNew', /[Ss]omebody (wants|asks)/],
  ])('%s has no row: a kind line, and what they are for', (seat, fact, says) => {
    at('chop');
    const m = card(seat);
    expect([m.rows, m.facts[fact]]).toEqual([[], {}]);
    for (const hash of [0, 1]) expect(said(seat, m.facts, hash)).toMatch(says);
  });

  it('the wardens: a tally of what a beginner can fight, and nothing too strong', () => {
    at('chop');
    const m = card('gate_wardens');
    expect(m.rows.map((r) => r.id)).toEqual(['tally']);
    expect(m.rows[0].danger).toBeUndefined();
    expect(m.facts.fair).toEqual({});
    for (const hash of [0, 1]) expect(said('gate_wardens', { fair: {} }, hash)).toMatch(/Moss Slime/);
  });

  it('Pell: no riddle to weigh before the Questbook, and he says when', () => {
    at('chop');
    const m = card('registrar');
    expect([m.rows, m.facts.closed, m.facts.noRiddle]).toEqual([[], {}, undefined]);
    expect(said('registrar', { closed: {} })).toContain('Questbook');
  });

  it('Ressa: an empty pot is said without a button; with a fish to spare, the gift is there', () => {
    at('chop');
    me((g) => setTownWire(g, { ...townWire(g), pot: [0, []] }));
    let m = card('innkeeper');
    expect(m.rows).toEqual([{ id: 'pot:eat', icon: '🍲', text: 'The pot is empty', sub: 'A bowl gives +3 health a second for 20 minutes' }]);
    expect(said('innkeeper', m.facts)).toContain("the fire's lit");
    at('chop', { fish_minnow: 6 });
    m = card('innkeeper');
    expect(m.rows[1]).toMatchObject({ text: '6 Raw Minnows', act: { op: 'potGive', args: ['fish_minnow', 6] } });
    expect(m.facts).toMatchObject({ empty: {} });
  });

  it('goods they do carry can be given to a mark', () => {
    at('chop', { hide: 3 });
    expect(card('trader').mark?.act).toEqual({ label: 'Give 3', op: 'markGive', args: ['awnings', 3] });
  });

  it('nobody bids: Sabeth says who pays at once', () => {
    at('sell', { log_pine: 12 });
    const kept = me((g) => g.s.market.orders);
    me((g) => void (g.s.market.orders = []));
    const { facts } = card('trader');
    me((g) => void (g.s.market.orders = kept));
    expect(facts.nobid).toEqual({});
    for (const hash of [0, 1]) expect(said('trader', facts, hash)).toContain('General Goods pays at once');
  });

  it('once the Questbook is open: the reasons and the warnings are back', () => {
    at('chop');
    me((g) => g.p.goalsDone.push('gear'));
    expect(card('trader')).toMatchObject({ mark: { why: 'You carry no Rough Hides.' }, facts: { empty: {} } });
    expect(card('smith').mark?.why).toBe('You carry no Iron Bars.');
    expect(card('vault_clerk').facts.nothing).toEqual({});
    expect(card('innkeeper').rows).toMatchObject([{ why: 'Nothing in it yet.' }, { why: 'You carry none to spare.' }]);
    const w = card('gate_wardens');
    expect(w.rows.length).toBeGreaterThan(0);
    expect(w.rows.filter((r) => r.id !== 'tally').map((r) => r.danger)).toEqual([TOO_STRONG, TOO_STRONG]);
    expect([!!w.facts.danger, !!w.facts.fair]).toEqual([true, false]);
  });
});

describe('the goals that name a resident', () => {
  const NAMED: Record<string, SeatId> = { post: 'trader', sell: 'trader', cook: 'innkeeper', brew: 'apothecary', smelt: 'smith' };

  it('say who and which building, in the realm alone', () => {
    for (const [id, seat] of Object.entries(NAMED)) {
      const goal = GOALS.find((x) => x.id === id)!;
      const name = TOWNSFOLK[seat].name;
      const hint = goalText(goal, true).hint;
      expect(hint, id).toMatch(seat === 'trader' ? /Sabeth/ : new RegExp(name));
      expect(hint, id).toContain({ trader: 'Trading Post', innkeeper: 'Hearth', apothecary: 'Alembic', smith: 'Forge' }[seat as 'trader']);
      expect(goalText(goal, false).hint, id).toBe(goal.hint);
      expect(goal.hint, id).not.toContain(name.split(' ').pop());
    }
    expect(goalText(GOALS.find((x) => x.id === 'lore')!, true).hint.split(' ').length).toBeLessThan(15);
  });

  it.each<[string, Record<string, number>, string, RegExp]>([
    ['cook', { fish_minnow: 5 }, 'catch', /Hearth/],
    ['brew', { herb_dawnpetal: 5 }, 'petals', /Alembic/],
    ['smelt', { ore_copper: 20 }, 'copper', /Forge/],
  ])('%s: the resident speaks of it first, while the goods are there', (goal, goods, fact, says) => {
    at(goal, goods);
    expect(said(NAMED[goal], card(NAMED[goal]).facts)).toMatch(says);
    at(goal);
    expect(card(NAMED[goal]).facts[fact]).toBeUndefined();
  });

  it('beside Sabeth on any side is near enough to look a price up at the Trading Post', () => {
    me((g) => {
      const t = residentsTown(g)!;
      const [x, y] = t.plan.seats.trader.work[0];
      for (const [dx, dy] of [[1.2, 0], [0, 1.2], [0.85, 0.85], [-1.2, 0]]) {
        [g.p.x, g.p.y] = [t.x + x + 0.5 + dx, t.y + y + 0.5 + dy];
        expect(opAt(OPS.lookPrice, g), `${dx},${dy}`).toBe(true);
      }
      [g.p.x, g.p.y] = [t.x + 0.5, t.y + 0.5];
      expect(opAt(OPS.lookPrice, g)).toBe(false);
    });
  });
});

it('at Night Kit is by the well, a few steps from where a new character arrives, and has an answer', () => {
  at('chop');
  me((g) => {
    const clock = g.wallClock;
    g.wallClock = () => CLOCK + Math.round(((NIGHT_AT + 0.1 - dayPhase(CLOCK) + 1) % 1) * DAY_CYCLE_MS);
    const t = residentsTown(g)!;
    const kit = g.residentAt('courier')!;
    const far = Math.hypot(kit.x - t.x - t.plan.arrive[0] - 0.5, kit.y - t.y - t.plan.arrive[1] - 0.5);
    const m = townAnswer(g, 'courier', g.now);
    g.wallClock = clock;
    expect([far > 1.5, far < 6]).toEqual([true, true]);
    expect(m.rows[0].text).toContain('Pine Log');
    expect('night' in m.facts).toBe(true);
    expect(said('courier', m.facts)).toMatch(/Pine Log/);
  });
});
