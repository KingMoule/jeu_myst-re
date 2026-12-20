// Q8: the week's riddle and the season rites (docs/design/quests.md §3c, §4, §8).
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { migrate, newGame, saveJson, unpackSave } from '../src/game/save';
import { addMat } from '../src/game/inventory';
import { xpForLevel } from '../src/data/skills';
import { GOAL_ORDER } from '../src/game/goals';
import { BOOK_GOAL, NUDGE_AT } from '../src/data/quests';
import { RITES } from '../src/data/questrites';
import { DAY_CYCLE_MS, dayPhase, timeOfDay, type DayPart } from '../src/render/daylight';
import { accept, claim, sanitizeQuests, offer, questStatus, questView, questbookLists } from '../src/game/quests';
import { campTale } from '../src/game/camptales';
import { printIssue } from '../src/game/chronicle';
import { seasonDef, seasonIndex, SEASON_LEN } from '../src/game/seasons';
import { RIDDLE_REF, WEEK_ID, WEEK_LEN, agentPart, firstSolver, noticesCatchUp, noticesTick, riddleWalkAct, weekIndex, weekRiddle } from '../src/game/notices';

const SEED = 4242;

function pastGear(): Game {
  const g = new Game(newGame('Q', SEED), SEED);
  const upTo = GOAL_ORDER.findIndex((x) => x.id === BOOK_GOAL);
  g.p.goalsDone = GOAL_ORDER.slice(0, upTo + 1).map((x) => x.id);
  g.p.xp.combat = xpForLevel(40);
  g.p.quests = sanitizeQuests(g.p);
  g.p.quests.d.push('q_bread_bristles');
  return g;
}

/** A wall time whose day part is `part`. */
function wallAt(part: DayPart): number {
  for (let t = 1_800_000_000_000; ; t += 60_000) if (timeOfDay(dayPhase(t)).part === part) return t;
}
/** Move world time forward (within the week) until the adventurers' hour is `part`. */
function worldTo(g: Game, part: DayPart) {
  for (let i = 0; i < 2000 && agentPart(g) !== part; i++) g.s.time += 60;
  expect(agentPart(g)).toBe(part);
}

describe("Q8: the week's riddle", () => {
  it('is built deterministically from the templates, fair (its facts are in the clue), and changes by week', () => {
    const g = pastGear();
    const a = weekRiddle(g, 3)!;
    const b = weekRiddle(new Game(newGame('Q', SEED), SEED), 3)!;
    expect(a.def.clue).toBe(b.def.clue);
    for (const f of a.def.facts!) expect(a.def.clue!.toLowerCase()).toContain(f.via!.toLowerCase());
    // nudge 2 names the place, the item and the hour outright
    for (const f of a.def.facts!) expect(a.def.nudges![1]).toContain(f.v);
    const clues = new Set(Array.from({ length: 12 }, (_, w) => weekRiddle(g, w)!.def.clue));
    expect(clues.size).toBeGreaterThan(3);
  });

  it('an adventurer solves it from real sim activity; the camp-tale nudge comes only afterwards; Chronicle line', () => {
    const g = pastGear();
    g.s.time = WEEK_LEN * 5 + 100;
    const w = weekRiddle(g, weekIndex(g.now))!;
    // the player takes this week's riddle
    expect(offer(g).some((d) => d.id === WEEK_ID)).toBe(true);
    expect(accept(g, WEEK_ID)).toBe(true);
    const run = g.p.quests!.a[WEEK_ID];
    // an adventurer in band who really carries the thing (loot / gathering put it in their bag)
    const ag = g.s.agents.find((a) => a.online && a.hp > 0) ?? g.s.agents[0];
    ag.online = true;
    ag.xp.combat = xpForLevel(w.site.band[0] + 2);
    ag.bag[w.item] = 2;
    ag.task = { kind: 'idle', until: g.now + 9999 };
    for (const a of g.s.agents) if (a !== ag) delete a.bag[w.item];
    const cl = g.sim.combatLevel(ag);
    expect(cl >= w.site.band[0] - 4 && cl <= w.site.band[1] + 8).toBe(true);
    // before anyone solved: a fire tells no riddle tale, the player has no hint
    const fire = { x: ag.x, y: ag.y };
    const teller = g.s.agents.find((a) => a !== ag)!;
    teller.online = true;
    for (let i = 0; i < 5; i++) {
      const t = campTale(g, fire.x, fire.y, [teller]);
      if (t) expect(t.kind).not.toBe('riddle');
      g.s.time += 300;
    }
    expect(questView(g, WEEK_ID)!.nudges.length).toBe(0);
    // at the riddle's hour the seeker sets off; we walk them there (the pathing is the sim's)
    worldTo(g, w.part);
    printIssue(g, false); // the Chronicle's period starts before the solve
    noticesTick(g);
    expect(ag.task.ref).toBe(RIDDLE_REF);
    ag.x = w.x + 0.5;
    ag.y = w.y + 0.5;
    const art = g.sim.rt.get(ag.id)!;
    art.path = [];
    riddleWalkAct(g, ag);
    expect(firstSolver(g.s, w.week)).toBe(ag.name);
    expect(ag.bag[w.item]).toBe(1);
    expect(ag.deeds!.some((d) => /week's riddle/.test(d.text))).toBe(true);
    // now a fire tells it, and the player's running riddle gets its first hint at once
    g.s.time += 300;
    let told = false;
    for (let i = 0; i < 20 && !told; i++) {
      const t = campTale(g, fire.x, fire.y, [teller]);
      if (t?.kind === 'riddle') told = true;
      g.s.time += 300;
    }
    expect(told).toBe(true);
    expect(run.p).toBeGreaterThanOrEqual(NUDGE_AT[0]);
    expect(questView(g, WEEK_ID)!.nudges.length).toBe(1);
    // the Chronicle tells the first solver
    const iss = printIssue(g, false);
    expect(iss.stories.some((s) => s.includes(`first solved by ${ag.name}`))).toBe(true);
  });

  it('a late player solve (next week) still pays, and the new week is on offer again', () => {
    const g = pastGear();
    g.wallClock = () => wallAt(weekRiddle(g, weekIndex(WEEK_LEN * 2 + 50))!.part);
    g.s.time = WEEK_LEN * 2 + 50;
    const w = weekRiddle(g, 2)!;
    expect(accept(g, WEEK_ID)).toBe(true);
    // somebody else solved it first meanwhile
    g.s.questRealm = { first: { [`w${w.week}`]: { by: 'Corin', t: g.now, agent: 1 } } };
    g.s.time = WEEK_LEN * 3 + 10; // a week later
    expect(questStatus(g, WEEK_ID)).toBe('active');
    expect(questView(g, WEEK_ID)!.clue).toBe(w.def.clue);
    addMat(g.p.inv, w.item, 1);
    const site = g.world.places.find((p) => p.id === w.site.place)!;
    g.p.x = site.x + 0.5;
    g.p.y = site.y + 0.5;
    g.act('use', w.site.place);
    expect(questStatus(g, WEEK_ID)).toBe('ready');
    const gold = g.p.gold;
    expect(claim(g, WEEK_ID)).toBe(true);
    expect(g.p.gold).toBe(gold + w.def.reward.gold!);
    expect(firstSolver(g.s, w.week)).toBe('Corin');
    expect(questStatus(g, WEEK_ID)).toBe('available');
    expect(questView(g, WEEK_ID)!.clue).toBe(weekRiddle(g, 3)!.def.clue);
    // save round-trip keeps the claim and the realm's first solvers
    const back = migrate(JSON.parse(unpackSave(saveJson(g.s))));
    expect(back.player.quests!.rc[WEEK_ID]).toBe(2);
    expect(back.questRealm!.first.w2.by).toBe('Corin');
  });

  it('offline: a long absence lets an adventurer carrying the thing solve it (coarse)', () => {
    const g = pastGear();
    g.s.time = WEEK_LEN * 4 + 10;
    const w = weekRiddle(g, 4)!;
    for (const a of g.s.agents) delete a.bag[w.item];
    noticesCatchUp(g, 8 * 3600);
    expect(firstSolver(g.s, 4)).toBeNull();
    const ag = g.s.agents.find((a) => {
      const cl = g.sim.combatLevel(a);
      return cl >= w.site.band[0] - 4 && cl <= w.site.band[1] + 8;
    });
    if (!ag) return;
    ag.bag[w.item] = 1;
    noticesCatchUp(g, 3600);
    expect(firstSolver(g.s, 4)).toBeNull();
    noticesCatchUp(g, 8 * 3600);
    expect(firstSolver(g.s, 4)).toBe(ag.name);
  });
});

describe('Q8: the season rites', () => {
  it("the season's rite is offered, plays headless, pays, and comes back next year only", () => {
    const g = pastGear();
    for (let si = 0; si < 4; si++) {
      g.s.time = SEASON_LEN * si + 100;
      const season = seasonDef(seasonIndex(g.now)).id;
      const rite = RITES.find((r) => r.season === season)!;
      const others = RITES.filter((r) => r !== rite);
      expect(offer(g).some((d) => d.id === rite.id)).toBe(true);
      for (const o of others) expect(questStatus(g, o.id)).toBe('locked');
      expect(accept(g, rite.id)).toBe(true);
      const s0 = rite.steps[0].goal as any;
      const s1 = rite.steps[1].goal as any;
      const gid = s0.any[0].id;
      for (let i = 0; i < 3; i++) g.act('gather', gid, 1);
      g.act('brew', s1.any[0].id, 1);
      const last = rite.steps[2];
      if (last.when?.part) g.wallClock = () => wallAt(last.when!.part![0]);
      for (const h of last.holding ?? []) addMat(g.p.inv, h.id, h.qty);
      const site = g.world.places.find((p) => p.id === last.where!.site)!;
      g.p.x = site.x + 0.5;
      g.p.y = site.y + 0.5;
      g.act('use', last.where!.site!);
      expect(questStatus(g, rite.id)).toBe('ready');
      const gold = g.p.gold;
      expect(claim(g, rite.id)).toBe(true);
      expect(g.p.gold).toBe(gold + rite.reward.gold!);
      expect(questStatus(g, rite.id)).toBe('done');
      expect(questbookLists(g).done.some((v) => v.id === rite.id)).toBe(true);
    }
    // a year on, the first rite is offered again
    g.s.time = SEASON_LEN * 4 + 100;
    expect(questStatus(g, RITES.find((r) => r.season === seasonDef(4).id)!.id)).toBe('available');
  });
});
void DAY_CYCLE_MS;

describe('Q8: saves', () => {
  it('save -> load -> save is byte-identical with first solvers and a claimed notice; a garbage questRealm never throws', () => {
    const g = pastGear();
    g.p.quests!.rc[WEEK_ID] = 3;
    g.s.questRealm = { first: { w2: { by: 'Mira', t: 100, agent: 1 }, w3: { by: 'Q', t: 200 } } };
    const j1 = saveJson(g.s);
    const j2 = saveJson(migrate(JSON.parse(j1)));
    expect(j2).toBe(j1);
    for (const bad of [null, 5, [], { first: null }, { first: 'x' }]) {
      const raw = JSON.parse(j1);
      raw.questRealm = bad;
      const s = migrate(raw);
      const g2 = new Game(s, SEED);
      expect(() => printIssue(g2, true)).not.toThrow();
      expect(() => questbookLists(g2)).not.toThrow();
    }
    const old = JSON.parse(j1);
    delete old.questRealm;
    expect(() => new Game(migrate(old), SEED).update(1)).not.toThrow();
  });
});
