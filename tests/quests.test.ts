// Q1a: the quest engine core (docs/design/quests.md §2, §8): the runner, the act bus, per-player state, save v2.
import { readFileSync } from 'fs';
import { join } from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { migrate, newGame, saveJson, unpackSave } from '../src/game/save';
import { SAVE_VERSION } from '../src/game/state';
import { addMat, countMat } from '../src/game/inventory';
import { xpForLevel } from '../src/data/skills';
import { MONSTER } from '../src/data/monsters';
import { GOAL_ORDER } from '../src/game/goals';
import { FIRST_LAND } from '../src/data/firstlands';
import { WILD_LANDS } from '../src/data/wildlands';
import { tendWarren } from '../src/game/trapping';
import { harvest, plant } from '../src/game/farming';
import { DAY_CYCLE_MS } from '../src/render/daylight';
import { BOOK_GOAL, MAX_ACTIVE, QUEST, QUESTS, QUEST_WELCOME, campActId, type QuestDef } from '../src/data/quests';
import {
  abandon,
  accept,
  bookOpen,
  claim,
  markSeen,
  newOffers,
  offer,
  pinQuest,
  questHud,
  questStatus,
  questView,
  questbookLists,
  QUEST_CAPS,
  readWelcome,
  sanitizeQuests,
  tickQuests,
  welcomeDue,
} from '../src/game/quests';
import { peopled } from './r2live-kit';

const SEED = 4242;
const T0 = 1_800_000_000_000;
const C4 = 'q_bread_bristles';
/** Bytes of a book holding the residents' quests done and nothing else. */
// (quests2.md: eight more residents' quests in it, and their titles: 548. first-lands.md §4: the first night's four, given
// by the waysiders, and two titles more: 723. quests5.md: Hessa's second, its id in the two lists: 759, and
// the two round the walls with a title: 839. first-lands.md §4: the second night's, its id in the two lists and its title: 887, and
// the thorn's, its id in the two lists: 919.
// Today's content measured, not a budget: that is the 2 kB of docs/design/quests.md,
// for the whole book. Whoever adds a person's quest moves this number by what its id and title take, and no more.)
const TOWN_BOOK = 919;

/** A character just past goal `gear` (the book opens), standing in town. */
function pastGear(goals: 'some' | 'all' = 'some'): Game {
  const g = new Game(newGame('Q', SEED), SEED);
  const upTo = GOAL_ORDER.findIndex((x) => x.id === BOOK_GOAL);
  g.p.goalsDone = goals === 'all' ? GOAL_ORDER.map((x) => x.id) : GOAL_ORDER.slice(0, upTo + 1).map((x) => x.id);
  g.p.xp.combat = xpForLevel(9);
  return g;
}

function standAtStation(g: Game, id: string) {
  const st = g.world.stations.find((s) => s.id === id)!;
  g.p.x = st.x + 0.5;
  g.p.y = st.y + 0.5;
  g.path = [];
}

// test-only quests: a riddle-like step (a place, a day part, goods taken), a state step, a kill step
const TEST: QuestDef[] = [
  {
    id: 'qt_dusk',
    kind: 'riddle',
    title: 'Test Dusk',
    giver: { place: 'gw_lookout' },
    band: [1, 99],
    clue: 'A clue.',
    nudges: ['First nudge.', 'Second nudge.'],
    steps: [
      {
        text: 'Use the cairn at Dusk holding a Pine Log.',
        sys: 'place',
        goal: { act: 'use', id: 'gw_cairn', n: 1 },
        when: { part: ['Dusk'] },
        holding: [{ id: 'log_pine', qty: 1 }],
        take: true,
        miss: { time: 'The stones are only grey.', items: 'The cairn wants something of the woods.' },
      },
    ],
    reward: { gold: 10 },
    journal: 'Test.',
  },
  {
    id: 'qt_state',
    kind: 'chain',
    title: 'Test State',
    giver: { station: 'hearth' },
    band: [1, 99],
    steps: [
      { text: 'Hold 3 Pine Logs.', sys: 'logging', goal: { have: 'log_pine', n: 3 } },
      { text: 'Reach Mining 5.', sys: 'mining', goal: { level: ['mining', 5] } },
      { text: 'Slay a moss slime.', sys: 'combat', goal: { act: 'kill', id: 'moss_slime', n: 1 } },
    ],
    reward: { gold: 5, title: 'Tester' },
    journal: 'Test.',
  },
];

beforeAll(() => {
  for (const d of TEST) (QUESTS.push(d), (QUEST[d.id] = d));
});
afterAll(() => {
  for (const d of TEST) (QUESTS.splice(QUESTS.indexOf(d), 1), delete QUEST[d.id]);
});

describe('quests: the book and the guided goals', () => {
  it('a new character has no book before goal gear, and nothing is saved', () => {
    const g = new Game(newGame('New', SEED), SEED);
    expect(bookOpen(g)).toBe(false);
    expect(offer(g)).toEqual([]);
    expect(questbookLists(g).available).toEqual([]);
    expect(questStatus(g, C4)).toBe('locked');
    expect(accept(g, C4)).not.toBe(true);
    expect(welcomeDue(g)).toBe(false);
    g.act('gather', 'trap_quill', 4);
    g.act('kill', 'slime');
    for (let i = 0; i < 90; i++) g.update(1 / 30);
    expect(g.p.quests).toBeUndefined();
    expect(questHud(g)).toEqual({ slot: 'goal', marker: 'goal' });
    // every guided goal before `gear` done: still closed
    g.p.goalsDone = GOAL_ORDER.slice(0, GOAL_ORDER.findIndex((x) => x.id === BOOK_GOAL)).map((x) => x.id);
    expect(bookOpen(g)).toBe(false);
    g.p.goalsDone.push(BOOK_GOAL);
    expect(bookOpen(g)).toBe(true);
    expect(welcomeDue(g)).toBe(true);
    expect(offer(g).map((d) => d.id)).toContain(C4);
  });

  it('opens on a welcome page, with a badge for unseen offers only', () => {
    const g = pastGear();
    expect(QUEST_WELCOME).toMatch(/goal bar/);
    expect(welcomeDue(g)).toBe(true);
    readWelcome(g);
    expect(welcomeDue(g)).toBe(false);
    expect(newOffers(g)).toBeGreaterThan(0);
    markSeen(g);
    expect(newOffers(g)).toBe(0);
    expect(questView(g, C4)!.fresh).toBe(false);
  });

  it('while guided goals remain, the goal keeps the slot and the marker; the pinned quest is a second line', () => {
    const g = pastGear('some');
    expect(accept(g, C4)).toBe(true);
    // accepting never pins
    expect(g.p.quests!.pin).toBeUndefined();
    expect(questHud(g)).toEqual({ slot: 'goal', marker: 'goal' });
    expect(pinQuest(g, C4)).toBe(true);
    const h = questHud(g);
    expect(h.slot).toBe('goal');
    expect(h.marker).toBe('goal');
    expect(h.questLine).toMatch(/^Quest: Bread and Bristles: Bring 4 Thistlehog Quills/);
    expect(h.questMark).toBeUndefined();
    // every guided goal done: the pin takes the slot and the one marker
    g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
    const h2 = questHud(g);
    expect(h2.slot).toBe('quest');
    expect(h2.marker).toBe('quest');
    expect(h2.questMark).toEqual({ spot: 'warren' });
    pinQuest(g, null);
    expect(questHud(g)).toEqual({ slot: 'none', marker: 'none' });
  });
});

describe('quests: C4 Bread and Bristles, headless', () => {
  it('plays the first three steps through the real snare, field and hearth', () => {
    const g = pastGear('all');
    g.wallClock = () => T0;
    expect(accept(g, C4)).toBe(true);
    pinQuest(g, C4);
    const events: string[] = [];
    g.on('quest', (k: string, id: string) => events.push(`${k}:${id}`));

    // 1. quills from a snare (a beginner warren), not from a pocket: holding quills already does not count
    addMat(g.p.inv, 'trap_quill', 10);
    tickQuests(g);
    expect(g.p.quests!.a[C4].s).toBe(0);
    const wi = g.world.warrens.findIndex((w) => w.tier === 1);
    const w = g.world.warrens[wi];
    const ap = g.world.approachTile(w.x, w.y, w.x, w.y + 1)!;
    g.p.x = ap[0] + 0.5;
    g.p.y = ap[1] + 0.5;
    let t = T0;
    expect(tendWarren(g, wi, t)).toBe('set');
    for (let i = 0; i < 20 && g.p.quests!.a[C4].s === 0; i++) {
      t += 3600_000;
      expect(tendWarren(g, wi, t)).toBe('collect');
    }
    expect(g.p.quests!.a[C4].s).toBe(1);
    expect(events).toContain(`step:${C4}`);

    // 2. hearthroot harvested from the field (it grew while away)
    standAtStation(g, 'field');
    addMat(g.p.inv, 'seed_hearthroot', 2);
    expect(plant(g, 0, 'seed_hearthroot', t)).toBe(true);
    expect(questView(g, C4)!.have).toBe(0);
    expect(harvest(g, 0, t + 3 * 3600_000)).toBeGreaterThanOrEqual(3);
    expect(g.p.quests!.a[C4].s).toBe(2);

    // 3. two stews simmered at the Hearth (one pot makes two)
    g.p.xp.cooking = xpForLevel(6);
    addMat(g.p.inv, 'fish_minnow', 1);
    addMat(g.p.inv, 'crop_hearthroot', 3);
    standAtStation(g, 'hearth');
    g.craftStart('cook_rootstew', 1);
    expect(g.action?.type).toBe('craft');
    for (let i = 0; i < 30 * 10 && g.action; i++) g.update(1 / 30);
    expect(countMat(g.p.inv, 'food_rootstew')).toBeGreaterThanOrEqual(2);
    expect(g.p.quests!.a[C4].s).toBe(3);
    const v = questView(g, C4)!;
    expect(v.steps.map((s) => s.state)).toEqual(['done', 'done', 'done', 'current', 'ahead', 'ahead']);
    // the road ahead shows only its systems
    expect(v.steps[4].text).toBe('');
    expect(v.steps[4].icon).toBeTruthy();
    expect(questHud(g).questLine).toMatch(/Contract Board/);
  });

  it('the rest of C4 counts its acts (a camp cleared, a road camp shared) and pays on claim', () => {
    const g = pastGear();
    accept(g, C4);
    g.p.quests!.a[C4].s = 4;
    g.act('camp', campActId(2));
    expect(g.p.quests!.a[C4].s).toBe(4);
    g.act('camp', campActId(1));
    expect(g.p.quests!.a[C4].s).toBe(5);
    g.act('use', 'roadcamp');
    expect(questStatus(g, C4)).toBe('ready');
    const gold = g.p.gold;
    const cook = g.p.xp.cooking;
    expect(claim(g, C4)).toBe(true);
    expect(g.p.gold).toBe(gold + 150);
    expect(g.s.ledger.goldIn.quest).toBe(150);
    expect(g.p.xp.cooking).toBeGreaterThan(cook);
    expect(g.p.quests!.titles).toEqual(['Good Company']);
    expect(g.p.quests!.d).toEqual([C4]);
    expect(questStatus(g, C4)).toBe('done');
    expect(claim(g, C4)).toBe(false);
    expect(questbookLists(g).done.map((v) => v.id)).toEqual([C4]);
  });
});

describe('quests: the runner', () => {
  it('abandon keeps progress; taking it again resumes', () => {
    const g = pastGear();
    accept(g, C4);
    pinQuest(g, C4);
    g.p.quests!.a[C4].s = 2;
    g.act('cook', 'food_rootstew', 1);
    expect(abandon(g, C4)).toBe(true);
    expect(questStatus(g, C4)).toBe('available');
    expect(g.p.quests!.pin).toBeUndefined();
    expect(questView(g, C4)!.resumes).toBe(2);
    // a shelved quest does not listen
    g.act('cook', 'food_rootstew', 5);
    expect(g.p.quests!.a[C4].c).toBe(1);
    expect(accept(g, C4)).toBe(true);
    expect(g.p.quests!.a[C4]).toMatchObject({ s: 2, c: 1 });
    g.act('cook', 'food_rootstew', 1);
    expect(g.p.quests!.a[C4].s).toBe(3);
  });

  it('a state step that already holds completes at once; acts count only from the step', () => {
    const g = pastGear();
    addMat(g.p.inv, 'log_pine', 5);
    g.p.xp.mining = xpForLevel(6);
    expect(accept(g, 'qt_state')).toBe(true);
    // goods held and Mining 6: both steps done at once, the kill waits
    expect(g.p.quests!.a.qt_state.s).toBe(2);
    expect(countMat(g.p.inv, 'log_pine')).toBe(5); // not taken: no `take`
    // the kill hook: a credited kill counts
    const m = g.spawnLoose(MONSTER.moss_slime, 1, g.p.x + 1, g.p.y);
    g.killMonster(m, 'player');
    expect(questStatus(g, 'qt_state')).toBe('ready');
    claim(g, 'qt_state');
    expect(g.p.quests!.titles).toContain('Tester');
  });

  it('a timed step with goods: near-miss lines, then counts at the right hour and takes the goods', () => {
    const g = pastGear();
    const toasts: string[] = [];
    g.on('toast', (t: string) => toasts.push(t));
    accept(g, 'qt_dusk');
    expect(questView(g, 'qt_dusk')!.clue).toBe('A clue.');
    // the middle of the day, nothing held
    g.wallClock = () => T0 - (T0 % DAY_CYCLE_MS) + DAY_CYCLE_MS * 0.3;
    g.act('use', 'gw_cairn');
    expect(toasts.pop()).toBe('The cairn wants something of the woods.');
    addMat(g.p.inv, 'log_pine', 1);
    g.act('use', 'gw_cairn');
    expect(toasts.pop()).toBe('The stones are only grey.');
    const v = questView(g, 'qt_dusk')!;
    expect(v.waitPart).toBe('Dusk');
    expect(v.waitMs).toBeGreaterThan(0);
    expect(v.waitMs).toBeLessThanOrEqual(40 * 60_000);
    expect(g.p.quests!.a.qt_dusk.s).toBe(0);
    // dusk
    g.wallClock = () => T0 - (T0 % DAY_CYCLE_MS) + DAY_CYCLE_MS * 0.6;
    expect(questView(g, 'qt_dusk')!.waitMs).toBe(0);
    g.act('use', 'gw_cairn');
    expect(questStatus(g, 'qt_dusk')).toBe('ready');
    expect(countMat(g.p.inv, 'log_pine')).toBe(0);
    expect(g.s.ledger.matOut?.quest).toBeGreaterThan(0);
  });

  it('nudges unlock after 20 and 60 minutes of play with the riddle running', () => {
    const g = pastGear();
    accept(g, 'qt_dusk');
    expect(questView(g, 'qt_dusk')!.nudges).toEqual([]);
    for (let i = 0; i < 20 * 60; i++) tickQuests(g);
    expect(questView(g, 'qt_dusk')!.nudges).toEqual(['First nudge.']);
    for (let i = 0; i < 40 * 60; i++) tickQuests(g);
    expect(questView(g, 'qt_dusk')!.nudges).toEqual(['First nudge.', 'Second nudge.']);
  });

  it('caps the running quests at MAX_ACTIVE', () => {
    const g = pastGear();
    const extra: QuestDef[] = [];
    for (let i = 0; i < MAX_ACTIVE + 1; i++) extra.push({ ...TEST[1], id: `qt_cap${i}`, title: `Cap ${i}` });
    for (const d of extra) (QUESTS.push(d), (QUEST[d.id] = d));
    try {
      for (let i = 0; i < MAX_ACTIVE; i++) expect(accept(g, `qt_cap${i}`)).toBe(true);
      expect(accept(g, `qt_cap${MAX_ACTIVE}`)).toMatch(/at once/);
    } finally {
      for (const d of extra) (QUESTS.splice(QUESTS.indexOf(d), 1), delete QUEST[d.id]);
    }
  });

  it('draws no rng: acts and ticks leave the realm and sim streams untouched', () => {
    const g = pastGear();
    accept(g, C4);
    accept(g, 'qt_dusk');
    const r0 = g.r.state;
    const s0 = g.sim.r.state;
    for (let i = 0; i < 50; i++) (g.act('gather', 'trap_quill', 1), g.act('use', 'gw_cairn'), tickQuests(g));
    expect(g.r.state).toBe(r0);
    expect(g.sim.r.state).toBe(s0);
  });
});

describe('quests: saves', () => {
  it('round-trips through a save; damaged entries are dropped, never a crash', () => {
    const g = pastGear();
    accept(g, C4);
    pinQuest(g, C4);
    g.act('gather', 'trap_quill', 2);
    readWelcome(g);
    const back = migrate(JSON.parse(saveJson(g.s)));
    expect(back.version).toBe(SAVE_VERSION);
    expect(back.player.quests).toEqual(g.p.quests);
    const raw = JSON.parse(saveJson(g.s));
    raw.player.quests.a['Bad Id!'] = { s: 1, c: 0, t: 0 };
    raw.player.quests.a.q_far = { s: 1e6, c: 0, t: 0 };
    raw.player.quests.a.q_junk = 'junk';
    raw.player.quests.a[C4].s = 99;
    raw.player.quests.d = ['q_gone', 7, '<b>', 'x'.repeat(80)];
    raw.player.quests.pin = 'q_nope';
    const fixed = migrate(raw).player.quests!;
    expect(Object.keys(fixed.a)).toEqual([C4]);
    expect(fixed.a[C4].s).toBe(QUEST[C4].steps.length);
    expect(fixed.d).toEqual(['q_gone']);
    expect(fixed.pin).toBeUndefined();
    const p: any = { quests: 'junk' };
    expect(sanitizeQuests(p).a).toEqual({});
    // junk can't grow without limit
    const big: any = { quests: { a: {}, d: [], seen: [] } };
    for (let i = 0; i < 1000; i++) (big.quests.a[`q_x${i}`] = { s: 1, c: 1, t: 1 }), big.quests.d.push(`q_d${i}`), big.quests.seen.push(`q_s${i}`);
    const capped = sanitizeQuests(big);
    expect(Object.keys(capped.a).length).toBe(QUEST_CAPS.a);
    expect(capped.d.length).toBe(QUEST_CAPS.d);
    expect(capped.seen.length).toBe(QUEST_CAPS.seen);
  });

  it("keeps quests this build does not know (a newer build's), hidden and ignored", () => {
    const g = pastGear();
    accept(g, C4);
    pinQuest(g, 'q_future_run'); // (not known: refused)
    const raw = JSON.parse(saveJson(g.s));
    raw.player.quests.d.push('q_future_done');
    raw.player.quests.a.q_future_run = { s: 3, c: 2, t: 120, p: 600 };
    raw.player.quests.a.q_future_shelf = { s: 1, c: 0, t: 50, x: 1 };
    raw.player.quests.seen.push('q_future_seen');
    raw.player.quests.pin = 'q_future_run';
    const before = JSON.parse(JSON.stringify(raw.player.quests));
    const s = migrate(raw);
    expect(s.player.quests).toEqual(before);
    // load -> save untouched, twice over
    const once = saveJson(s);
    expect(JSON.parse(once).player.quests).toEqual(before);
    expect(saveJson(migrate(JSON.parse(once)))).toBe(once);
    // hidden from the book, ignored by the runner, never counted against the cap
    const g2 = new Game(s, SEED);
    const L = questbookLists(g2);
    const all = [...L.active, ...L.available, ...L.done].map((v) => v.id);
    expect(all.some((id) => id.startsWith('q_future'))).toBe(false);
    expect(questStatus(g2, 'q_future_run')).toBe('locked');
    expect(questView(g2, 'q_future_run')).toBeNull();
    expect(questHud(g2)).toEqual({ slot: 'goal', marker: 'goal' });
    g2.act('gather', 'trap_quill', 9);
    for (let i = 0; i < 5; i++) tickQuests(g2);
    expect(g2.p.quests!.a.q_future_run).toEqual({ s: 3, c: 2, t: 120, p: 600 });
    expect(claim(g2, 'q_future_run')).toBe(false);
    expect(abandon(g2, 'q_future_run')).toBe(false);
    expect(g2.p.quests!.d).toContain('q_future_done');
    expect(g2.p.quests!.seen).toContain('q_future_seen');
  });

  it('stays small: under 2 kB with every quest done', () => {
    const g = pastGear('all');
    g.p.xp.combat = xpForLevel(63); // chapter 1 reaches into the Mirefen (offered from Combat 13), chapter 2 up to Combat 43, the late thread to 63
    // (B2-14: the residents' quests are offered in their town alone, so no solo book can take them: their own bound is below)
    // (quests5.md: nor one with a place of the first lands in it: they lie round Brindlehollow alone)
    const solo = QUESTS.filter((d) => (!('person' in d.giver) || d.giver.station) && !d.sites?.some((x) => FIRST_LAND[x]));
    for (const [skill, n] of [['kilncraft', 22], ['alchemy', 60], ['smithing', 60], ['fishing', 11], ['cooking', 12], ['woodcraft', 9]] as const) g.p.xp[skill] = xpForLevel(n);
    for (const d of solo) {
      accept(g, d.id);
      g.p.quests!.a[d.id].s = d.steps.length;
      claim(g, d.id);
    }
    g.s.places = { found: ['gw_lookout', 'gw_cache', 'gw_cairn', 'gw_den', 'mf_skiff', 'mf_shrine', 'ar_forge', 'ww_sleeper'], seen: [], d: {}, stones: 0 };
    tickQuests(g);
    expect(g.p.quests!.d.length).toBe(solo.length);
    expect(JSON.stringify(g.p.quests).length).toBeLessThan(2048);
  });

  it("stays small: the residents' quests, all done in their town", () => {
    const g = peopled(0);
    g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
    for (const [skill, n] of [['combat', 60], ['alchemy', 8], ['cooking', 10]] as const) g.p.xp[skill] = xpForLevel(n);
    // (not the wild's: its places lie between other towns, never in this world; tests/questwild.test.ts plays it)
    const town = QUESTS.filter((d) => 'person' in d.giver && !d.giver.station && !d.sites?.some((x) => WILD_LANDS.some((l) => l.id === x)));
    for (const d of town) {
      expect(accept(g, d.id), d.id).toBe(true);
      g.p.quests!.a[d.id].s = d.steps.length;
      // (the longer of the two answers, which also opens the second riddle)
      if (d.id === 'q_light_owed') g.p.quests!.ch = { q_light_owed: 'declare' };
      expect(claim(g, d.id), d.id).toBe(true);
    }
    expect(g.p.quests!.d).toEqual(town.map((d) => d.id));
    // the size of that book as B2-14 offered them
    expect(JSON.stringify(g.p.quests).length).toBeLessThanOrEqual(TOWN_BOOK);
  });

  describe('the v1 fixture (a real packed v0.188 save past goal gear, guided goals open)', () => {
    const packed: string = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'save-v1-quests.json'), 'utf8'));
    const v1 = () => JSON.parse(unpackSave(packed));

    it('is a v1 save', () => {
      const raw = v1();
      expect(raw.version).toBe(1);
      expect(raw.player.goalsDone).toContain(BOOK_GOAL);
      expect(raw.player.quests).toBeUndefined();
    });

    it('loads: the book is made, opens on its welcome page with C4, and nothing else changes', () => {
      const raw = v1();
      const goals = [...raw.player.goalsDone];
      const s = migrate(v1());
      expect(s.version).toBe(2);
      expect(s.player.quests).toEqual({ v: 1, a: {}, d: [], j: ['gw_lookout', 'gw_cache'], titles: [], seen: [], rc: {}, pity: 0 });
      expect(s.player.goalsDone).toEqual(goals);
      // the same save loaded without the migration (marked v2): equal but for the book
      const plain = v1();
      plain.version = 2;
      const other = migrate(plain);
      expect(other.player.quests).toBeUndefined();
      const { quests, ...p1 } = s.player;
      expect(quests).toBeTruthy();
      expect({ ...s, player: p1 }).toEqual(other);
      // in play: the guided goal keeps the slot; the book opens on its welcome page with C4 on offer
      const g = new Game(s, SEED);
      expect(bookOpen(g)).toBe(true);
      expect(welcomeDue(g)).toBe(true);
      expect(offer(g).map((d) => d.id)).toContain(C4);
      expect(questHud(g).slot).toBe('goal');
      accept(g, C4);
      pinQuest(g, C4);
      expect(questHud(g)).toMatchObject({ slot: 'goal', marker: 'goal' });
      expect(questHud(g).questLine).toMatch(/^Quest: /);
    });

    it('save, load, save is byte-identical', () => {
      const a = saveJson(migrate(v1()));
      const b = saveJson(migrate(JSON.parse(a)));
      expect(b).toBe(a);
    });

    it('a v1 save before goal gear gets no book', () => {
      const raw = v1();
      raw.player.goalsDone = raw.player.goalsDone.filter((x: string) => x !== BOOK_GOAL);
      const s = migrate(raw);
      expect(s.player.quests).toBeUndefined();
      expect(bookOpen(new Game(s, SEED))).toBe(false);
    });
  });
});
