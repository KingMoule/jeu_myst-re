// The rows of slice B2 (docs/design/town/people.md §8, ticket B2-8): tally, parcel, last mender. Staged as tests/townanswers-gear.test.ts
// does; the wire by hand (setTownWire: `hunts` as in tests/tally.test.ts, `posts` and rows as in tests/parcels.test.ts). The player
// stands by the wardens, or by Kit, at noon.
import { beforeAll, describe, expect, it } from 'vitest';
import { QUEST, REALM_QUEST, type QuestDef } from '../src/data/quests';
import { xpForLevel } from '../src/data/skills';
import { MONSTER } from '../src/data/monsters';
import { DAY_CYCLE_MS, dayPhase } from '../src/render/daylight';
import { refOf } from '../src/game/actor';
import { DAWN_AT } from '../src/game/realm/townsfolk';
import { Game } from '../src/game/game';
import { GOALS } from '../src/game/goals';
import { ensureNeeds } from '../src/game/needs';
import { newQuestSave } from '../src/game/quests';
import { RUIN_DAY, realmDay } from '../src/game/ruins';
import { newGame } from '../src/game/save';
import { townAnswer } from '../src/game/townanswers';
import { lastMended, parcelRow, tallyRow } from '../src/game/townanswers/tasks';
import { setTownWire, townWire, type HuntRow, type ParcelRow, type ParcelSave, type PostRow, type TallySave, type TownWire } from '../src/game/townkit';
import { lineFor } from '../src/game/townvoice';
import { newTown } from '../src/game/townwork';
import { peopled } from './r2live-kit';

const HUNTS: Record<string, HuntRow[]> = {
  boar: [['Vale', 458, 1001, 2, 24, 70]],
  toad: [['Levels', 416, 1136, 1, 24, 176]],
  wolf: [['Vale', 676, 747, 6, 31, 293]],
  husk: [['Levels', 408, 1141, 9, 32, 185]],
  golem: [['Reach', 835, 921, 31, 54, 317]],
  imp: [['Reach', 893, 749, 27, 53, 443]],
  raider: [['Reach', 825, 938, 36, 57, 303]],
};
/** At level 20 only the boar serves (three kinds serve it at all, so the level counts as open). */
const BOARS: Record<string, HuntRow[]> = { boar: HUNTS.boar, golem: HUNTS.golem, imp: HUNTS.imp };
const POSTS: PostRow[] = [
  ['hollin_cross', 'Hollin Cross', 816, 1164, 388, 13],
  ['sallowmere', 'Sallowmere', 568, 1516, 676, 8],
  ['scorchwell', 'Scorchwell Redoubt', 1120, 912, 912, 30],
  ['gullwick', 'Gullwick', 1688, 980, 1776, 24],
];
/** Waiting with Kit: Sallowmere 64 g for Bram, Hollin Cross 41 g, Scorchwell 83 g. */
const WAITING: ParcelRow[] = [
  [1, 'Ash', 'hollin_cross', 41, 0, 0, 0],
  [2, 'Bram', 'sallowmere', 64, 0, 0, 0],
  [3, 'Maelis', 'scorchwell', 83, 0, 0, 0],
];
const NOON = 1_800_000_000_000 + Math.round(((DAWN_AT + 0.3 - dayPhase(1_800_000_000_000) + 2) % 1) * DAY_CYCLE_MS);
/** The start of realm day 100. */
const START = 100 * RUIN_DAY;

const level = (g: Game, n: number): void => void (g.p.xp.combat = xpForLevel(n));
const tell = (g: Game, over: Partial<TownWire>): void => setTownWire(g, { ...townWire(g), ...over });

/** The capital at noon on day 100, level 20: no goal left, a quiet board, empty bags; nothing told yet. */
function town(lv = 20) {
  const g = peopled(3);
  g.monsters.length = 0;
  // (the way as the wire's rows here give it: the page's own measure, `roadTo`, is tested in guidepin and qa_residents_page)
  Object.defineProperty(g.world, 'guide', { configurable: true, value: undefined });
  g.wallClock = () => NOON;
  g.s.time = START;
  g.s.contracts.open = [];
  ensureNeeds(g.s).open = [];
  g.p.inv.fill(null);
  g.p.stash.fill(null);
  g.p.equip = {};
  g.p.goalsDone = GOALS.map((x) => x.id);
  level(g, lv);
  return g;
}
const tally = (g: Game, left: number, run?: TallySave['run']): void => void (g.p.town = { tally: { day: realmDay(g.now), left, run } });
const boars = (n: number, lv = 20) => ({ mob: 'boar', lv, n });
/** The row `row` in the realm's list, carried by the acting player. */
function carry(g: Game, row: Omit<ParcelSave, 'id' | 'who'>) {
  (g.s.town ??= newTown()).parcels = [{ id: 1, ...row, who: refOf(g) }];
  g.p.town = { parcel: { day: realmDay(g.now), n: 1, id: 1 } };
}
const WAY = (tiles: number) => expect.stringMatching(new RegExp(`^. ${tiles} tiles by road`, 'u'));

describe('tallyRow', () => {
  it('level 20, a boar offered: the kind, the pay, the levels and the way; two waiting are said', () => {
    const g = town();
    tell(g, { hunts: BOARS });
    expect(tallyRow(g, g.now)).toEqual({
      id: 'tally', icon: '⚔', text: "12 Thornback Boars · 80g and the wardens' thanks",
      sub: expect.stringMatching(/^Lv 15-21 · . 70 tiles by road$/u), act: { label: 'Take the tally', op: 'tallyTake', args: [] },
    });
    tally(g, 2);
    expect(tallyRow(g, g.now)!.sub).toMatch(/^Lv 15-21 · . 70 tiles by road · 2 tallies waiting$/u);
  });

  it('running at 7: the count, a bar, the pin where they are hunted; at 12: hand it in', () => {
    const g = town();
    tell(g, { hunts: BOARS });
    tally(g, 0, boars(7));
    expect(tallyRow(g, g.now)).toEqual({
      id: 'tally', icon: '⚔', text: 'Thornback Boars: 7 of 12', bar: [7, 12], sub: expect.stringMatching(/^Lv 15-21 · . 70 tiles by road$/u),
      act: { label: 'Pin the way', op: 'pin', args: [458, 1001, 'Thornback Boars', 15, 21] },
    });
    tally(g, 0, boars(12));
    expect(tallyRow(g, g.now)).toEqual({ id: 'tally', icon: '⚔', text: 'Thornback Boars: 12 of 12', bar: [12, 12], act: { label: 'Hand it in · 80g', op: 'tallyPay', args: [] } });
  });

  it('a running one outlevelled is not called the strongest; a kind no open land has any more: no way, no button', () => {
    const g = town(21);
    tell(g, { hunts: BOARS });
    tally(g, 0, boars(3));
    expect(tallyRow(g, g.now)!.sub).not.toContain('strongest');
    tell(g, { hunts: { golem: HUNTS.golem } });
    const row = tallyRow(g, g.now)!;
    expect([row.sub, row.act]).toEqual(['Lv 15-21', undefined]);
  });

  it('none left at 18:48: both done, and how long until the next, no button', () => {
    const g = town();
    tell(g, { hunts: BOARS });
    g.s.time = START + RUIN_DAY - (5 * 3600 + 12 * 60);
    tally(g, 0);
    expect(tallyRow(g, g.now)).toEqual({ id: 'tally', icon: '⚔', text: 'The tally is clear.', sub: 'The next is chalked in 5h 12m.' });
  });

  it('level 60: the strongest that is out there, never `danger`', () => {
    const g = town(60);
    tell(g, { hunts: HUNTS });
    const row = tallyRow(g, g.now)!;
    expect(row.sub).toMatch(/^Lv 48-54 · . \d+ tiles by road · The strongest that is out there\.$/u);
    expect(row.text).toContain('212g');
    expect(row.danger).toBeUndefined();
  });

  it('no hunts told, or the solo game: null', () => {
    const g = town();
    expect(tallyRow(g, g.now)).toBeNull();
    const m = townAnswer(g, 'gate_wardens', g.now);
    expect(m.rows).toEqual([]);
    expect([m.facts.tallyNew, m.facts.tallyTwo, m.facts.tallyWay]).toEqual([undefined, undefined, undefined]);
    const solo = new Game(newGame('Wren', 7), 7);
    tell(solo, { hunts: HUNTS });
    expect(tallyRow(solo, solo.now)).toBeNull();
  });

  it('wardens: the tally first, then two beasts; its facts follow it; a first beast too strong is still said before them', () => {
    const g = town();
    const beasts = Object.values(MONSTER).filter((m) => m.regional).map((m) => m.id).slice(0, 3);
    const see = (lv: number) =>
      tell(g, { hunts: BOARS, beasts: beasts.map((id) => [id, 1]), haunts: Object.fromEntries(beasts.map((id, i) => [id, [g.p.x, g.p.y, lv, 10 + i]])) });
    see(20);
    const card = () => townAnswer(g, 'gate_wardens', g.now);
    const told = () => [card().facts.tallyNew, card().facts.tallyTwo, card().facts.tallyWay];
    expect(card().rows.map((r) => r.id)).toEqual(['tally', `beast:${beasts[0]}`, `beast:${beasts[1]}`]);
    expect(told()).toEqual([{ n: 12, mobs: 'Thornback Boars' }, undefined, undefined]);
    tally(g, 2);
    expect(told()).toEqual([undefined, {}, undefined]);
    tally(g, 0, boars(7));
    expect(told()).toEqual([undefined, undefined, { qty: 7, n: 5 }]);
    for (const done of [() => tally(g, 0, boars(12)), () => tally(g, 0)]) {
      done();
      expect(told()).toEqual([undefined, undefined, undefined]);
    }
    tally(g, 1);
    see(40);
    expect(card().facts.tallyNew).toBeDefined();
    expect(lineFor('gate_wardens', card().facts, 0, [], g.p.name)!.id).toMatch(/^danger#/);
  });
});

describe('parcelRow', () => {
  const HAUL: QuestDef = {
    id: 'q_test_haul', kind: 'chain', title: 'The Long Way', giver: { person: 'courier' }, band: [1, 9],
    steps: [{ text: 'Carry a bag to Gullwick.', sys: 'adventurers', goal: { act: 'haul', id: 'gullwick', n: 1 }, mark: 'none' }],
    reward: { gold: 10 }, journal: 'A bag went to Gullwick.',
  };
  beforeAll(() => {
    QUEST[HAUL.id] = REALM_QUEST[HAUL.id] = HAUL;
  });
  const told = (lv: number) => {
    const g = town(lv);
    tell(g, { posts: POSTS, parcels: WAITING });
    return g;
  };

  it('the one that pays most among those the player may take', () => {
    const g = told(10);
    expect(parcelRow(g, g.now)).toEqual({
      id: 'parcel', icon: '📦', text: 'A parcel for Sallowmere · 64g', sub: expect.stringMatching(/^. 676 tiles by road, for Bram$/u),
      act: { label: 'Take it', op: 'parcelTake', args: [2] },
    });
    level(g, 25);
    expect(parcelRow(g, g.now)).toMatchObject({ text: 'A parcel for Scorchwell Redoubt · 83g', act: { args: [3] } });
  });

  it('none may be taken: the nearest, with why; after three, the time of the next', () => {
    const g = told(2);
    expect(parcelRow(g, g.now)).toMatchObject({ text: 'A parcel for Hollin Cross · 41g', why: 'Its road is too hard for you yet.' });
    g.s.time = START + RUIN_DAY - (5 * 3600 + 12 * 60);
    g.p.town = { parcel: { day: realmDay(g.now), n: 3 } };
    expect(parcelRow(g, g.now)!.why).toBe('Three today. The next in 5h 12m.');
    const { facts } = townAnswer(g, 'courier', g.now);
    expect([facts.parcelsDone, facts.parcel]).toEqual([{}, undefined]);
  });

  it('nothing waits, or no post is told: null', () => {
    const g = town();
    tell(g, { parcels: WAITING });
    expect(parcelRow(g, g.now)).toBeNull();
    tell(g, { posts: POSTS, parcels: [[1, 'Bram', 'sallowmere', 64, 0, 1, 0]] });
    expect(parcelRow(g, g.now)).toBeNull();
  });

  it('in hand: the fee, the way, the time left, the pin at the post', () => {
    const g = told(10);
    g.s.time = START;
    carry(g, { by: 'a1', name: 'Bram', to: 'sallowmere', gold: 64, at: g.now - (RUIN_DAY - (20 * 3600 + 5 * 60)) });
    expect(parcelRow(g, g.now)).toEqual({
      id: 'parcel', icon: '📦', text: 'For Sallowmere · 64g', sub: expect.stringMatching(/^. 676 tiles by road · 20h 5m left$/u),
      act: { label: 'Pin the way', op: 'pin', args: [568, 1516, 'Sallowmere', 8, 8] },
    });
    expect(townAnswer(g, 'courier', g.now).facts.parcel).toBeUndefined();
  });

  it('in hand, to the town: no post, so the time only; the town\'s own bag says no gold', () => {
    const g = told(10);
    carry(g, { by: 'a1', name: 'Bram', to: 'brindlehollow', gold: 32, at: g.now, back: 1 });
    expect(parcelRow(g, g.now)).toEqual({ id: 'parcel', icon: '📦', text: 'For Brindlehollow · 32g', sub: '1d 0h left' });
    carry(g, { by: 'town', name: 'the town', to: 'gullwick', gold: 0, at: g.now });
    expect(parcelRow(g, g.now)).toMatchObject({ text: 'For Gullwick', sub: WAY(1776) });
  });

  it("a quest asks a haul to Gullwick at level 5: the town's own bag", () => {
    const g = told(5);
    g.p.quests = { ...newQuestSave(), a: { [HAUL.id]: { s: 0, c: 0, t: g.now } } };
    expect(parcelRow(g, g.now)).toEqual({
      id: 'parcel', icon: '📦', text: "The town's own bag for Gullwick", sub: expect.stringMatching(/^. 1776 tiles by road · No fee\. A quest asks for it\.$/u),
      act: { label: 'Take it', op: 'parcelTake', args: [0, 'gullwick'] },
    });
    expect(townAnswer(g, 'courier', g.now).facts.parcel).toBeUndefined();
  });

  it('kit: the parcel first, then two grounds; none waits: grounds only', () => {
    const g = told(10);
    g.s.contracts.open = ['log_oak', 'ore_iron', 'log_pine'].map((mat, i) => ({ id: i + 1, patron: 'the Quartermaster', mat, qty: 4, gold: 100, skill: 'smithing' as const, xp: 1, postedAt: g.now, expiresAt: g.now + 3600 }));
    tell(g, { grounds: Object.fromEntries(['log_oak', 'ore_iron', 'log_pine'].map((mat) => [mat, [['Lowwood', g.p.x, g.p.y + 9, [3, 6], 100]]])) });
    const card = () => townAnswer(g, 'courier', g.now);
    expect(card().rows.map((r) => r.id.split(':')[0])).toEqual(['parcel', 'ground', 'ground']);
    expect(card().facts.parcel).toEqual({ dest: 'Sallowmere', gold: '64', who: 'Bram' });
    expect(card().facts.parcelsDone).toBeUndefined();
    tell(g, { parcels: [] });
    expect(card().rows.map((r) => r.id.split(':')[0])).toEqual(['ground', 'ground', 'ground']);
    expect(card().facts.parcel).toBeUndefined();
  });
});

describe('lastMended', () => {
  it('under the gate, the awnings and the lamps; a mark of four parts: no sub', () => {
    const g = town();
    const seats = ['smith', 'trader', 'gate_wardens'] as const;
    const subs = () => seats.map((s) => townAnswer(g, s, g.now).mark!.sub);
    tell(g, { marks: [['gate', 48, 2, [], 'Bram'], ['awnings', 40, 1, [], 'Bram'], ['lamps', 20, 1, [], 'Bram']] });
    expect(subs()).toEqual(['Last mended by Bram.', 'Last mended by Bram.', 'Last mended by Bram.']);
    tell(g, { marks: [['gate', 14, 0, []], ['awnings', 40, 1, []], ['lamps', 20, 1, []]] });
    expect(subs()).toEqual([undefined, undefined, undefined]);
    expect(lastMended(g, 'gate')).toBeUndefined();
  });
});
