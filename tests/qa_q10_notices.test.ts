// Q10 (quests phase 2 QA): the week's riddle and the season rites (game/notices.ts) as a player meets them. Every
// riddle site answered through the real click path; a wrong hour, a wrong item, a wrong place; the right answer twice;
// solving after an adventurer; the week boundary; the season boundary; a player back after three weeks (what the book
// shows, nothing lost or doubled); a damaged or missing `questRealm`; the ledger lines and the pay against the band.
// The defects found (D4, D6) are fixed in Q10b: each keeps a one-line note of its rule.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { migrate, newGame, saveJson } from '../src/game/save';
import { addMat, countMat } from '../src/game/inventory';
import { xpForLevel } from '../src/data/skills';
import { GOAL_ORDER } from '../src/game/goals';
import { BOOK_GOAL, QUEST, QUESTS } from '../src/data/quests';
import { RITES, RIDDLE_SITES } from '../src/data/questrites';
import { MAT } from '../src/data/items';
import { monsterStats } from '../src/data/monsters';
import { dayPhase, timeOfDay, type DayPart } from '../src/render/daylight';
import { abandon, accept, claim, markSeen, newOffers, offer, questStatus, questView, questbookLists, sanitizeQuests, tickQuests } from '../src/game/quests';
import { freshRiddle, questbookModel } from '../src/ui/questbook';
import { campTale } from '../src/game/camptales';
import { printIssue } from '../src/game/chronicle';
import { SEASON_LEN, seasonDef, seasonIndex } from '../src/game/seasons';
import { WEEK_ID, WEEK_LEN, firstSolver, noteSolve, noticesCatchUp, noticesTick, weekIndex, weekRiddle } from '../src/game/notices';

const SEED = 4242;
const noStamp = (j: string) => j.replace(/"savedAt":\d+/, '"savedAt":0');

/** Past goal `gear` with C4 done (the notices' `needs`), at Combat `cl`. */
function book(cl = 40): Game {
  const g = new Game(newGame('Q', SEED), SEED);
  const upTo = GOAL_ORDER.findIndex((x) => x.id === BOOK_GOAL);
  g.p.goalsDone = GOAL_ORDER.slice(0, upTo + 1).map((x) => x.id);
  g.p.xp.combat = xpForLevel(cl);
  g.p.quests = sanitizeQuests(g.p);
  g.p.quests.d.push('q_bread_bristles');
  return g;
}
function wallAt(part: DayPart): number {
  for (let t = 1_700_000_000_000; ; t += 60_000) if (timeOfDay(dayPhase(t)).part === part) return t;
}
const otherPart = (p: DayPart): DayPart => (p === 'Day' ? 'Night' : 'Day');
function clickPlace(g: Game, id: string) {
  const site = (g.world.places ?? []).find((p) => p.id === id)!;
  g.p.x = site.x + 0.5;
  g.p.y = site.y + 0.5;
  g.path = [];
  g.action = { type: 'place', site };
  g.update(1 / 30);
}
function reload(g: Game): Game {
  const site = g.world.walkable(Math.floor(g.p.x), Math.floor(g.p.y));
  if (!site) (g.p.x = 100.5), (g.p.y = 100.5);
  const j = noStamp(saveJson(g.s));
  const b = new Game(migrate(JSON.parse(j)), SEED);
  b.wallClock = g.wallClock;
  expect(noStamp(saveJson(b.s))).toBe(j);
  return b;
}
/** The first week (from `from`) whose riddle is set at `place`. */
function weekAt(g: Game, place: string, from = 0): number {
  for (let w = from; w < from + 400; w++) if (weekRiddle(g, w)?.site.place === place) return w;
  throw new Error(`no week at ${place}`);
}
/** Put the player in week `w`, at its riddle's band, holding its item, at its hour (the wall clock). */
function intoWeek(g: Game, w: number) {
  g.s.time = WEEK_LEN * w + 100;
  const r = weekRiddle(g, w)!;
  g.p.xp.combat = xpForLevel(Math.max(g.level('combat'), r.site.band[0]));
  g.wallClock = () => wallAt(r.part);
  return r;
}
const sys = (g: Game) => {
  const out: string[] = [];
  g.on('chat', (m: { text: string }) => out.push(m.text));
  return out;
};

describe("Q10 the week's riddle, as a player answers it", () => {
  it('every riddle site of this realm answers through the real click path, at its hour, with its item', () => {
    const base = book();
    const places = [...new Set(RIDDLE_SITES.map((s) => s.place))].filter((p) => base.world.places.some((x) => x.id === p));
    expect(places.length).toBe(RIDDLE_SITES.length);
    for (const place of places) {
      const g = book();
      const w = weekAt(g, place);
      const r = intoWeek(g, w);
      expect(questStatus(g, WEEK_ID), place).toBe('available');
      expect(accept(g, WEEK_ID)).toBe(true);
      addMat(g.p.inv, r.item, 1);
      clickPlace(g, place);
      // a first visit may be the place's own lore or omen first: a second click is the answer at the latest
      if (questStatus(g, WEEK_ID) !== 'ready') clickPlace(g, place);
      expect(questStatus(g, WEEK_ID), `${place} w${w} ${r.item} at ${r.part}`).toBe('ready');
    }
  }, 120_000);

  it('a wrong hour and a missing item get their lines (the item stays); a wrong place answers once a click (Q11 H11); then the answer', () => {
    const g = book();
    const w = weekAt(g, 'gw_cairn');
    const r = intoWeek(g, w);
    accept(g, WEEK_ID);
    const toasts: string[] = [];
    g.on('toast', (t: string) => toasts.push(t));
    clickPlace(g, 'gw_cairn'); // no item
    expect(toasts).toContain(r.def.steps[0].miss!.items);
    addMat(g.p.inv, r.item, 1);
    g.wallClock = () => wallAt(otherPart(r.part));
    clickPlace(g, 'gw_cairn');
    expect(toasts).toContain(r.def.steps[0].miss!.time);
    expect(countMat(g.p.inv, r.item)).toBe(1);
    g.wallClock = () => wallAt(r.part);
    toasts.length = 0;
    clickPlace(g, 'gw_beetree');
    clickPlace(g, 'gw_lookout');
    expect(toasts.filter((t) => t === r.def.steps[0].miss!.place).length).toBe(2); // (one for each click with the item)
    expect(questStatus(g, WEEK_ID)).toBe('active');
    clickPlace(g, 'gw_cairn');
    expect(questStatus(g, WEEK_ID)).toBe('ready');
  }, 60_000);

  it('the right answer twice: paid once, the week reads done, a second take is refused; next week it is back', () => {
    let g = book();
    const w = weekAt(g, 'gw_beetree', 3);
    const r = intoWeek(g, w);
    accept(g, WEEK_ID);
    addMat(g.p.inv, r.item, 3);
    clickPlace(g, 'gw_beetree');
    if (questStatus(g, WEEK_ID) !== 'ready') clickPlace(g, 'gw_beetree');
    const lines = sys(g);
    const gold = g.p.gold;
    expect(claim(g, WEEK_ID)).toBe(true);
    expect(g.p.gold).toBe(gold + 6 * r.site.band[1]);
    expect(lines.some((l) => /first in the realm/.test(l))).toBe(true);
    expect(firstSolver(g.s, w)).toBe(g.p.name);
    const left = countMat(g.p.inv, r.item);
    clickPlace(g, 'gw_beetree');
    expect(countMat(g.p.inv, r.item)).toBe(left); // nothing more is taken
    expect(claim(g, WEEK_ID)).toBe(false);
    expect(questStatus(g, WEEK_ID)).toBe('done');
    expect(accept(g, WEEK_ID)).toBe('That quest is not on offer.');
    expect(g.p.gold).toBe(gold + 6 * r.site.band[1]);
    g = reload(g);
    expect(questStatus(g, WEEK_ID)).toBe('done');
    expect(g.p.quests!.rc[WEEK_ID]).toBe(w);
    g.s.time = WEEK_LEN * (w + 1) + 5;
    if (weekRiddle(g, w + 1)!.site.band[0] - 3 <= g.level('combat')) expect(questStatus(g, WEEK_ID)).toBe('available');
    expect(g.p.quests!.d).not.toContain(WEEK_ID);
  }, 60_000);

  it('an adventurer solved it first this week: the player is still paid, with no first-solver line; the Chronicle keeps the adventurer', () => {
    const g = book();
    const w = weekAt(g, 'gw_cairn', 2);
    const r = intoWeek(g, w);
    accept(g, WEEK_ID);
    for (const a of g.s.agents) delete a.bag[r.item];
    const ag = g.s.agents.find((a) => {
      const cl = g.sim.combatLevel(a);
      return cl >= r.site.band[0] - 4 && cl <= r.site.band[1] + 8;
    })!;
    expect(ag).toBeTruthy();
    ag.bag[r.item] = 1;
    noticesCatchUp(g, 8 * 3600);
    expect(firstSolver(g.s, w)).toBe(ag.name);
    const lines = sys(g);
    addMat(g.p.inv, r.item, 1);
    clickPlace(g, 'gw_cairn');
    const gold = g.p.gold;
    expect(claim(g, WEEK_ID)).toBe(true);
    expect(g.p.gold).toBe(gold + r.def.reward.gold!);
    expect(lines.some((l) => /first in the realm/.test(l))).toBe(false);
    expect(firstSolver(g.s, w)).toBe(ag.name);
    // the camp tale of the solve gave no hint after the claim (nothing running) and never throws
    expect(() => campTale(g, ag.x, ag.y, g.s.agents.filter((a) => a.online).slice(0, 3))).not.toThrow();
  }, 60_000);

  it('the week boundary: a riddle taken in week w keeps its clue in week w+1; only its own answer counts; the new week waits for it', () => {
    const g = book(60);
    // a week w at one site and a week w+1 at another
    let w = 1;
    while (weekRiddle(g, w)!.site.place === weekRiddle(g, w + 1)!.site.place) w++;
    const r = intoWeek(g, w);
    g.s.time = WEEK_LEN * (w + 1) - 30; // the last half-minute of week w
    accept(g, WEEK_ID);
    const clue = questView(g, WEEK_ID)!.clue;
    g.s.time = WEEK_LEN * (w + 1) + 30;
    tickQuests(g);
    expect(weekIndex(g.now)).toBe(w + 1);
    expect(questStatus(g, WEEK_ID)).toBe('active');
    expect(questView(g, WEEK_ID)!.clue).toBe(clue);
    // the new week's riddle is not offered beside it (one run per notice), nor doubled in the lists
    expect(offer(g).filter((d) => d.id === WEEK_ID)).toEqual([]);
    const L = questbookLists(g);
    expect([...L.active, ...L.available, ...L.done].filter((v) => v.id === WEEK_ID).length).toBe(1);
    // the new week's answer does not count for the old run
    const r2 = weekRiddle(g, w + 1)!;
    addMat(g.p.inv, r2.item, 1);
    g.wallClock = () => wallAt(r2.part);
    clickPlace(g, r2.site.place);
    clickPlace(g, r2.site.place);
    expect(questStatus(g, WEEK_ID)).toBe('active');
    // the old one does
    addMat(g.p.inv, r.item, 1);
    g.wallClock = () => wallAt(r.part);
    clickPlace(g, r.site.place);
    if (questStatus(g, WEEK_ID) !== 'ready') clickPlace(g, r.site.place);
    expect(questStatus(g, WEEK_ID)).toBe('ready');
    expect(claim(g, WEEK_ID)).toBe(true);
    expect(g.p.quests!.rc[WEEK_ID]).toBe(w);
    // and then this week's is on offer, with its own clue
    expect(questStatus(g, WEEK_ID)).toBe('available');
    expect(questView(g, WEEK_ID)!.clue).toBe(r2.def.clue);
  }, 60_000);

  it('set aside in week w and taken in week w+1: it starts afresh on the new riddle (one step, nothing to lose)', () => {
    const g = book(60);
    let w = 1;
    while (weekRiddle(g, w)!.site.place === weekRiddle(g, w + 1)!.site.place) w++;
    intoWeek(g, w);
    accept(g, WEEK_ID);
    for (let i = 0; i < 30; i++) tickQuests(g);
    expect(abandon(g, WEEK_ID)).toBe(true);
    g.s.time = WEEK_LEN * (w + 1) + 10;
    expect(questStatus(g, WEEK_ID)).toBe('available');
    expect(questView(g, WEEK_ID)!.clue).toBe(weekRiddle(g, w + 1)!.def.clue);
    expect(accept(g, WEEK_ID)).toBe(true);
    expect(g.p.quests!.a[WEEK_ID]).toMatchObject({ s: 0, c: 0 });
    expect(g.p.quests!.a[WEEK_ID].p ?? 0).toBe(0);
    expect(weekIndex(g.p.quests!.a[WEEK_ID].t)).toBe(w + 1);
  });

  it('a player back after three weeks: the running riddle is still theirs; one riddle and one rite in the book; nothing lost or doubled', () => {
    let g = book(60);
    const w = weekAt(g, 'gw_cairn', 2);
    const r = intoWeek(g, w);
    accept(g, WEEK_ID);
    // a rite claimed before leaving
    const si = seasonIndex(g.now);
    const rite = RITES.find((x) => x.season === seasonDef(si).id)!;
    const d0 = [...g.p.quests!.d];
    g.p.quests!.rc[rite.id] = si;
    g = reload(g);
    // three weeks pass (the realm's clock), with the coarse catch-up of the last stretch
    g.s.time += 3 * WEEK_LEN;
    g.sim.catchUp(6 * 3600, { step: 600 });
    tickQuests(g);
    expect(() => questbookModel(g)).not.toThrow();
    const L = questbookLists(g);
    const all = [...L.active, ...L.available, ...L.done].map((v) => v.id);
    expect(all.filter((id) => id === WEEK_ID).length).toBe(1);
    for (const x of RITES) expect(all.filter((id) => id === x.id).length).toBeLessThanOrEqual(1);
    expect(questStatus(g, WEEK_ID)).toBe('active');
    expect(questView(g, WEEK_ID)!.clue).toBe(r.def.clue);
    expect(g.p.quests!.d).toEqual(d0);
    expect(g.p.quests!.rc[rite.id]).toBe(si);
    // the season's rite now posted is on offer (a new season), the claimed one only next year
    const now = RITES.find((x) => x.season === seasonDef(seasonIndex(g.now)).id)!;
    expect(questStatus(g, now.id)).toBe(seasonIndex(g.now) === si ? 'done' : 'available');
    // the late answer still pays
    addMat(g.p.inv, r.item, 1);
    clickPlace(g, 'gw_cairn');
    if (questStatus(g, WEEK_ID) !== 'ready') clickPlace(g, 'gw_cairn');
    const gold = g.p.gold;
    expect(claim(g, WEEK_ID)).toBe(true);
    expect(g.p.gold).toBe(gold + r.def.reward.gold!);
    expect(questStatus(g, WEEK_ID)).toBe(weekRiddle(g, weekIndex(g.now)) ? (weekRiddle(g, weekIndex(g.now))!.site.band[0] - 3 <= 60 ? 'available' : 'locked') : 'locked');
  }, 120_000);
});

describe('Q10 the season rites at the season boundary', () => {
  it('a rite taken late in its season finishes in the next one, is claimed for its own season, and the new rite runs beside it', () => {
    const g = book(20);
    g.s.time = SEASON_LEN * 5 - 60; // the last minute of season 4
    const si = seasonIndex(g.now);
    const rite = RITES.find((x) => x.season === seasonDef(si).id)!;
    expect(accept(g, rite.id)).toBe(true);
    const s0 = rite.steps[0].goal as { any: { id: string }[] };
    g.act('gather', s0.any[0].id, 3);
    g.s.time = SEASON_LEN * 5 + 60; // the next season
    tickQuests(g);
    expect(questStatus(g, rite.id)).toBe('active');
    const next = RITES.find((x) => x.season === seasonDef(si + 1).id)!;
    expect(questStatus(g, next.id)).toBe('available');
    expect(accept(g, next.id)).toBe(true);
    const s1 = rite.steps[1].goal as { any: { id: string }[] };
    g.act('brew', s1.any[0].id, 1);
    const last = rite.steps[2];
    if (last.when?.part) g.wallClock = () => wallAt(last.when!.part![0]);
    for (const h of last.holding!) addMat(g.p.inv, h.id, h.qty);
    clickPlace(g, last.where!.site!);
    if (questStatus(g, rite.id) !== 'ready') clickPlace(g, last.where!.site!);
    expect(questStatus(g, rite.id)).toBe('ready');
    const gold = g.p.gold;
    expect(claim(g, rite.id)).toBe(true);
    expect(g.p.gold).toBe(gold + rite.reward.gold!);
    expect(g.p.quests!.rc[rite.id]).toBe(si);
    // off its season it is not on the board; the new one still runs
    expect(questStatus(g, rite.id)).toBe('locked');
    expect(questStatus(g, next.id)).toBe('active');
    // a year on it comes back
    g.s.time = SEASON_LEN * (si + 4) + 10;
    expect(questStatus(g, rite.id)).toBe('available');
  });

  it('a rite set aside and left past its season is off the board; next year it starts afresh', () => {
    const g = book(20);
    g.s.time = SEASON_LEN * 2 + 100;
    const si = seasonIndex(g.now);
    const rite = RITES.find((x) => x.season === seasonDef(si).id)!;
    accept(g, rite.id);
    g.act('gather', (rite.steps[0].goal as { any: { id: string }[] }).any[0].id, 3);
    expect(g.p.quests!.a[rite.id].s).toBe(1);
    expect(abandon(g, rite.id)).toBe(true);
    g.s.time = SEASON_LEN * (si + 1) + 10;
    expect(questStatus(g, rite.id)).toBe('locked');
    expect(() => questbookModel(g)).not.toThrow();
    g.s.time = SEASON_LEN * (si + 4) + 10;
    expect(questStatus(g, rite.id)).toBe('available');
    expect(accept(g, rite.id)).toBe(true);
    expect(g.p.quests!.a[rite.id].s).toBe(0);
  });
});

describe('Q10 questRealm damaged or absent in a save', () => {
  const shapes: unknown[] = [
    undefined,
    null,
    'x',
    7,
    [],
    { first: null },
    { first: 'x' },
    { first: [] },
    { first: { w3: null, w4: 'Corin', w5: 9, w6: { by: 5, t: 'x' }, w7: { by: 'Mira' }, junk: { by: 'X', t: 1 } } },
  ];
  it('never throws: load, the 1 Hz ticks and the seeker, the catch-up, a camp tale, the Chronicle, a claim, a save', () => {
    for (const bad of shapes) {
      const g0 = book(60);
      const w = weekAt(g0, 'gw_cairn', 3);
      intoWeek(g0, w);
      accept(g0, WEEK_ID);
      const raw = JSON.parse(saveJson(g0.s));
      if (bad === undefined) delete raw.questRealm;
      else raw.questRealm = bad;
      const g = new Game(migrate(raw), SEED);
      g.wallClock = g0.wallClock;
      const tag = JSON.stringify(bad);
      expect(() => {
        for (let i = 0; i < 30 * 40; i++) g.update(1 / 30);
        noticesTick(g);
        noticesCatchUp(g, 8 * 3600);
        campTale(g, 100, 100, g.s.agents.filter((a) => a.online).slice(0, 3));
        printIssue(g, true);
        questbookModel(g);
        firstSolver(g.s, w);
        noteSolve(g, w + 1, 'Q', false);
        const r = weekRiddle(g, w)!;
        addMat(g.p.inv, r.item, 1);
        clickPlace(g, 'gw_cairn');
        clickPlace(g, 'gw_cairn');
        claim(g, WEEK_ID);
        saveJson(g.s);
      }, tag).not.toThrow();
    }
  }, 120_000);

  // D5 (fixed in v0.200.1): `first: []` in a save (an array is an object) no longer swallows a first solve.
  it('D5: with `questRealm.first` an array in the save, a first solve survives a save and load', () => {
    const g = book(60);
    g.s.questRealm = { first: [] as never };
    noteSolve(g, 9, 'Corin', true);
    const back = migrate(JSON.parse(saveJson(g.s)));
    expect(firstSolver(back, 9)).toBe('Corin');
  });
});

describe('Q10 notices: defects found (failing on purpose; fix tickets in the Q10 report)', () => {
  // D4 (fixed in Q10b: the first solve is noted when the riddle is answered, and only in the riddle's own week).
  it('D4: a riddle answered after its week ended does not take the first-solver mention', () => {
    const g = book(60);
    const w = weekAt(g, 'gw_cairn', 2);
    const r = intoWeek(g, w);
    accept(g, WEEK_ID);
    for (const a of g.s.agents) delete a.bag[r.item];
    g.s.time = WEEK_LEN * (w + 2) + 100;
    const lines = sys(g);
    addMat(g.p.inv, r.item, 1);
    clickPlace(g, 'gw_cairn');
    if (questStatus(g, WEEK_ID) !== 'ready') clickPlace(g, 'gw_cairn');
    expect(claim(g, WEEK_ID)).toBe(true);
    expect(lines.some((l) => /first in the realm/.test(l))).toBe(false);
    expect(firstSolver(g.s, w)).toBeNull();
  });

  // D6 (fixed in Q10b: `seen` names a notice with its cycle, one entry a notice; a new week's riddle is a fresh offer).
  it("D6: a new week's riddle is a fresh offer (badge and riddle card) after last week's was seen and solved", () => {
    const g = book(60);
    const w = weekAt(g, 'gw_cairn', 2);
    const r = intoWeek(g, w);
    g.p.quests!.w = 1;
    accept(g, WEEK_ID);
    addMat(g.p.inv, r.item, 1);
    clickPlace(g, 'gw_cairn');
    if (questStatus(g, WEEK_ID) !== 'ready') clickPlace(g, 'gw_cairn');
    claim(g, WEEK_ID);
    let w2 = w + 1;
    while (!(weekRiddle(g, w2)!.site.band[0] - 3 <= 60)) w2++;
    g.s.time = WEEK_LEN * w2 + 10;
    // every authored quest and rite already seen: only the new week's riddle could be fresh
    g.p.quests!.seen = [...new Set([...g.p.quests!.seen, ...QUESTS.map((q) => q.id), ...RITES.map((r) => r.id)])].sort();
    expect(questStatus(g, WEEK_ID)).toBe('available');
    expect(newOffers(g)).toBeGreaterThanOrEqual(1);
    expect(freshRiddle(g)?.id).toBe(WEEK_ID);
  });

  // Q10b (docs/design/quests.md "Q10b fixes" §2, ticket W1.2)
  // Taken and answered a minute before week w ends: firstSolver is the player before the claim, noteSolve(w, 'Corin',
  // true) is refused; then the week turns, the claim still says "first in the realm" and pays.
  it('Q10b: answered in time and claimed next week, the player is still the first solver', () => {
    const g = book(60);
    const w = weekAt(g, 'gw_cairn', 2);
    const r = intoWeek(g, w);
    for (const a of g.s.agents) delete a.bag[r.item];
    g.s.time = WEEK_LEN * (w + 1) - 60;
    accept(g, WEEK_ID);
    addMat(g.p.inv, r.item, 1);
    clickPlace(g, 'gw_cairn');
    if (questStatus(g, WEEK_ID) !== 'ready') clickPlace(g, 'gw_cairn');
    expect(questStatus(g, WEEK_ID)).toBe('ready');
    expect(firstSolver(g.s, w)).toBe(g.p.name);
    expect(noteSolve(g, w, 'Corin', true)).toBe(false);
    g.s.time = WEEK_LEN * (w + 1) + 60;
    tickQuests(g);
    expect(weekIndex(g.now)).toBe(w + 1);
    const lines = sys(g);
    const gold = g.p.gold;
    expect(claim(g, WEEK_ID)).toBe(true);
    expect(g.p.gold).toBe(gold + r.def.reward.gold!);
    expect(lines.filter((l) => /first in the realm/.test(l)).length).toBe(1);
    expect(firstSolver(g.s, w)).toBe(g.p.name);
  }, 60_000);

  // 60 seasons, markSeen(g) in each: newOffers is 0 right after; never more than one entry a notice (5 in all) matches
  // /^(rq_|rt_)/; `seen` stays sorted; save -> load gives the same quests bytes.
  it('Q10b: seen keeps one entry a notice however long the realm runs', () => {
    let g = book(60);
    g.p.quests!.w = 1;
    const notices = () => g.p.quests!.seen.filter((x) => /^(rq_|rt_)/.test(x));
    for (let si = 0; si < 60; si++) {
      g.s.time = SEASON_LEN * si + 100;
      markSeen(g);
      expect(newOffers(g), `season ${si}`).toBe(0);
      expect(notices().length, `season ${si}`).toBeLessThanOrEqual(5);
      expect(new Set(notices().map((x) => x.replace(/_\d+$/, ''))).size, `season ${si}`).toBe(notices().length);
      expect(g.p.quests!.seen, `season ${si}`).toEqual([...g.p.quests!.seen].sort());
    }
    expect(notices().length).toBe(1 + RITES.length);
    const bytes = JSON.stringify(g.p.quests);
    g = reload(g);
    expect(JSON.stringify(g.p.quests)).toBe(bytes);
  }, 120_000);

  // `seen` holding the bare ids (rq_week and the four rites) as a v0.205 save has them: the posted riddle is fresh once,
  // markSeen clears it and the bare rq_week is gone from `seen`.
  it('Q10b: an older save with bare notice ids shows the posted riddle once more, then never again that week', () => {
    let g = book(60);
    const w = weekAt(g, 'gw_cairn', 2);
    intoWeek(g, w);
    g.p.quests!.w = 1;
    g.p.quests!.seen = [...QUESTS.map((q) => q.id), WEEK_ID, ...RITES.map((r) => r.id)].sort();
    g = reload(g);
    expect(g.p.quests!.seen).toContain(WEEK_ID);
    expect(questStatus(g, WEEK_ID)).toBe('available');
    expect(newOffers(g)).toBeGreaterThanOrEqual(1);
    expect(freshRiddle(g)?.id).toBe(WEEK_ID);
    markSeen(g);
    expect(freshRiddle(g)).toBeNull();
    expect(newOffers(g)).toBe(0);
    expect(g.p.quests!.seen).not.toContain(WEEK_ID);
    expect(g.p.quests!.seen).toContain(`${WEEK_ID}_${w}`);
    g = reload(g);
    g.s.time = WEEK_LEN * (w + 1) - 10; // the end of the same week
    expect(questStatus(g, WEEK_ID)).toBe('available');
    expect(freshRiddle(g)).toBeNull();
  }, 60_000);
});

describe('Q10 economy of phase 2', () => {
  it('ledger lines on every notice claim, and the pay table against the coin of a kill at the band top', () => {
    const rows: string[] = [];
    const coin = (lvl: number) => monsterStats(lvl, { hpMul: 1, dmgMul: 1 }).gold;
    // the week's riddle at each site, claimed: goldIn.quest grows by the reward, matOut.quest by the item's base value
    for (const place of [...new Set(RIDDLE_SITES.map((s) => s.place))]) {
      const g = book(60);
      const w = weekAt(g, place);
      const r = intoWeek(g, w);
      accept(g, WEEK_ID);
      addMat(g.p.inv, r.item, 1);
      const mo = g.s.ledger.matOut?.quest ?? 0;
      clickPlace(g, place);
      if (questStatus(g, WEEK_ID) !== 'ready') clickPlace(g, place);
      const gi = g.s.ledger.goldIn.quest ?? 0;
      expect(claim(g, WEEK_ID)).toBe(true);
      expect(g.s.ledger.goldIn.quest).toBe(gi + r.def.reward.gold!);
      expect(g.s.ledger.matOut!.quest).toBe(mo + MAT[r.item].baseValue);
      rows.push(`rq_week@${place} band ${r.site.band.join('-')}: ${r.def.reward.gold}g = ${(r.def.reward.gold! / coin(r.site.band[1])).toFixed(1)} kills' coin; takes ${MAT[r.item].name} (${MAT[r.item].baseValue}g)`);
    }
    for (const rite of RITES) rows.push(`${rite.id} any level: ${rite.reward.gold}g = ${(rite.reward.gold! / coin(20)).toFixed(1)} kills' coin at 20, ${(rite.reward.gold! / coin(50)).toFixed(1)} at 50; no keepsake`);
    for (const id of ['q_threefold', 'q_ring_company', 'q_sleepers_count', 'q_masons_debt', 'q_kiln_letters', 'q_borrowed_beat']) {
      const q = QUEST[id];
      const taken = q.steps.reduce((s, st) => s + (st.take ? (st.holding ?? []).reduce((a, h) => a + MAT[h.id].baseValue * h.qty, 0) : 0), 0);
      rows.push(`${id} band ${q.band.join('-')}: ${q.reward.gold}g = ${(q.reward.gold! / coin(q.band[1])).toFixed(1)} kills' coin; goods taken ${taken}g${q.kind === 'chain' ? ` (${Math.round((100 * taken) / q.reward.gold!)}% of the gold; spec: >= 50%)` : ''}`);
    }
    if (process.env.DIAG) console.log(rows.join('\n'));
    expect(rows.length).toBe(RIDDLE_SITES.length + RITES.length + 6);
  }, 120_000);
});
