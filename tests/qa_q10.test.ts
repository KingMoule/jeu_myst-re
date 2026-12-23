// Q10: QA hunt on v0.195-v0.199 (Q7 bounties, Q8 riddle and rites, chapter 2 quests, S3.2). Headless scenarios on
// the gaps the feature tests leave: hostile saved shapes, a claimed slot across a reload, a death between strike and
// kill, the riddle shelved across a week, a rite across its season, chapter 2 shelved through an offline catch-up.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { exportSave, importSave, migrate, newGame, saveJson } from '../src/game/save';
import { xpForLevel } from '../src/data/skills';
import { GOAL_ORDER } from '../src/game/goals';
import { BOUNTY_BANDS, BOUNTY_SLOT } from '../src/data/questboard';
import { bountyGold, bountySlot, bountyTarget, ensureBounties, liveNotices } from '../src/game/questboard';
import { WEEK_ID, WEEK_LEN, firstSolver, noteSolve, noticesCatchUp, riddleStory, weekIndex } from '../src/game/notices';
import { RITES } from '../src/data/questrites';
import { seasonDef, seasonIndex, SEASON_LEN } from '../src/game/seasons';
import { sanitizeQuests, abandon, accept, offer, questStatus, questView, questbookLists, tickQuests } from '../src/game/quests';
import { questbookModel } from '../src/ui/questbook';
import type { GameState } from '../src/game/state';

const SEED = 4242;

/** A realm that lived a while, at the start of a fresh bounty slot, targets posted. */
function liveRealm(seed = SEED): Game {
  const g = new Game(newGame('Tester', seed), seed);
  g.wallClock = () => Date.UTC(2026, 11, 22, 18); // night camps follow the real clock: dusk between two runs made them differ
  g.sim.catchUp(3 * 3600, { step: 600 });
  g.s.time = (bountySlot(g.now) + 1) * BOUNTY_SLOT + 5;
  g.update(0.05);
  return g;
}

function hero(cl = 40, seed = SEED): Game {
  const g = new Game(newGame('Q', seed), seed);
  g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
  g.p.xp.combat = xpForLevel(cl);
  g.p.quests = sanitizeQuests(g.p);
  g.p.quests.d.push('q_bread_bristles');
  return g;
}

const reload = (s: GameState, seed = SEED) => new Game(migrate(JSON.parse(saveJson(s))), seed);

describe('Q10 bounties (Q7)', () => {
  it('hostile `bounties` shapes never throw on load, play, a slot change, a catch-up or save', { timeout: 60_000 }, () => {
    const junk: unknown[] = [
      { done: 'x', claims: [null, 7, { band: 1 }] },
      { done: NaN, claims: { a: 1 } },
      [],
      5,
      'bad',
      { claims: [{ band: 't1', slot: 'z', by: null, shared: 'no' }] },
    ];
    for (const j of junk) {
      const g = new Game(newGame('H', SEED), SEED);
      (g.s as any).bounties = j;
      const back = reload(g.s);
      expect(() => {
        for (let i = 0; i < 40; i++) back.update(0.05);
        back.s.time = (bountySlot(back.now) + 1) * BOUNTY_SLOT + 5;
        back.update(1.1);
        liveNotices(back);
        back.sim.catchUp(BOUNTY_SLOT * 2, { step: 900 });
        back.update(1.1);
        questbookModel(back);
        saveJson(back.s);
      }, JSON.stringify(j)).not.toThrow();
      const b = ensureBounties(back.s);
      expect(Array.isArray(b.claims)).toBe(true);
      for (const c of b.claims) expect(c && typeof c === 'object').toBe(true);
    }
  });

  it('a slot the player claimed stays claimed across a save and reload: no second target, no second pay', { timeout: 60_000 }, () => {
    const g = liveRealm();
    const m = bountyTarget(g, 't1')!;
    expect(m).toBeTruthy();
    const gold0 = g.p.gold;
    g.hitMonster(m, m.hp + 1e6, 'player');
    const pay = bountyGold(BOUNTY_BANDS[0], m.elite!.mods[0]);
    expect(g.p.gold - gold0).toBe(pay);
    const back = reload(g.s);
    for (let i = 0; i < 30; i++) back.update(0.05);
    expect(bountyTarget(back, 't1')).toBeNull();
    // the other bands walk again (runtime-only targets come back after a reload)
    expect(BOUNTY_BANDS.slice(1).some((b) => bountyTarget(back, b.id))).toBe(true);
    expect(back.s.bounties!.claims.filter((c) => c.band === 't1' && c.slot === bountySlot(back.now))).toHaveLength(1);
    expect(back.p.gold).toBe(g.p.gold);
  });

  it('a player who died between the first strike and the kill gets the gold but one roll only', { timeout: 60_000 }, () => {
    const g = liveRealm();
    const m = bountyTarget(g, 't2')!;
    g.hitMonster(m, 3, 'player');
    g.p.stats.deaths++;
    const loot0 = g.loot.length;
    const gold0 = g.p.gold;
    g.hitMonster(m, m.hp + 1e6, 'player');
    expect(g.p.gold - gold0).toBe(bountyGold(BOUNTY_BANDS[1], m.elite!.mods[0]));
    const rares = g.loot.slice(loot0).filter((l) => l.entry?.kind === 'item' && l.entry.item.rarity >= 2).length;
    // the elite's own drop may add a rare; the board's part is one roll, not two
    const g2 = liveRealm();
    const m2 = bountyTarget(g2, 't2')!;
    g2.hitMonster(m2, 3, 'player');
    const l2 = g2.loot.length;
    g2.hitMonster(m2, m2.hp + 1e6, 'player');
    const rares2 = g2.loot.slice(l2).filter((l) => l.entry?.kind === 'item' && l.entry.item.rarity >= 2).length;
    expect(rares2).toBeGreaterThan(rares);
  });

  it('determinism: two realms on one seed, same live play and catch-up, same claims and save', { timeout: 60_000 }, () => {
    const run = () => {
      const g = liveRealm(777);
      for (let i = 0; i < 200; i++) g.update(0.1);
      g.sim.catchUp(BOUNTY_SLOT * 3, { step: 900 });
      for (let i = 0; i < 50; i++) g.update(0.1);
      return g;
    };
    const a = run();
    const b = run();
    expect(a.s.bounties).toEqual(b.s.bounties);
    expect(a.s.bounties!.claims.length).toBeGreaterThan(0);
  });
});

describe("Q10 the week's riddle and rites (Q8)", () => {
  it('a `questRealm.first` saved as an array or with junk entries: solves are kept through a save, nothing throws', () => {
    for (const first of [[], { w1: null, w2: 'x', w3: { by: 5 } }]) {
      const g = hero();
      (g.s as any).questRealm = { first };
      const back = reload(g.s);
      expect(() => firstSolver(back.s, 1)).not.toThrow();
      expect(() => riddleStory(back.s, 0)).not.toThrow();
      const wk = weekIndex(back.now) + 5;
      expect(noteSolve(back, wk, 'Corin', true)).toBe(true);
      const again = reload(back.s);
      expect(firstSolver(again.s, wk), JSON.stringify(first)).toBe('Corin');
      expect(() => questbookModel(again)).not.toThrow();
    }
  });

  it('the riddle shelved keeps its progress within the week, and starts afresh on the next week', () => {
    const g = hero();
    g.s.time = WEEK_LEN * 4 + 100;
    expect(accept(g, WEEK_ID)).toBe(true);
    for (let i = 0; i < 30; i++) tickQuests(g);
    const p = g.p.quests!.a[WEEK_ID].p ?? 0;
    expect(p).toBeGreaterThan(0);
    expect(abandon(g, WEEK_ID)).toBe(true);
    const back = reload(g.s);
    expect(questStatus(back, WEEK_ID)).toBe('available');
    expect(accept(back, WEEK_ID)).toBe(true);
    expect(back.p.quests!.a[WEEK_ID].p ?? 0).toBe(p);
    expect(abandon(back, WEEK_ID)).toBe(true);
    back.s.time = WEEK_LEN * 5 + 100;
    expect(accept(back, WEEK_ID)).toBe(true);
    const run = back.p.quests!.a[WEEK_ID];
    expect(weekIndex(run.t)).toBe(5);
    expect(run.s).toBe(0);
    expect(run.p ?? 0).toBe(0);
    expect(() => questbookLists(back)).not.toThrow();
  });

  it("a rite is offered only in its season; one running when the season turns stays in the book and loads", () => {
    const g = hero();
    const rite = RITES[0];
    let t = 100;
    for (let k = 0; k < 16 && seasonDef(seasonIndex(t)).id !== rite.season; k++) t += SEASON_LEN;
    g.s.time = t;
    expect(offer(g).some((d) => d.id === rite.id)).toBe(true);
    expect(accept(g, rite.id)).toBe(true);
    g.s.time = t + SEASON_LEN; // the next season
    expect(offer(g).some((d) => d.id === rite.id)).toBe(false);
    expect(questStatus(g, rite.id)).toBe('active');
    const back = reload(g.s);
    expect(questStatus(back, rite.id)).toBe('active');
    expect(questView(back, rite.id)).toBeTruthy();
    expect(() => questbookModel(back)).not.toThrow();
    for (let i = 0; i < 30; i++) back.update(0.1);
  });

  it('an offline solve while the player holds the riddle shelved: the player can still take and finish it later', () => {
    const g = hero();
    for (let w = 6; w < 40; w++) {
      g.s.time = WEEK_LEN * w + 100;
      if (questStatus(g, WEEK_ID) === 'available') break;
    }
    expect(accept(g, WEEK_ID)).toBe(true);
    expect(abandon(g, WEEK_ID)).toBe(true);
    noticesCatchUp(g, 6 * 3600);
    expect(questStatus(g, WEEK_ID)).toBe('available');
    expect(accept(g, WEEK_ID)).toBe(true);
    expect(questStatus(g, WEEK_ID)).toBe('active');
  });
});

describe('Q10 chapter 2 and saves', () => {
  it('chapter 2 quests shelved and running through a long catch-up: nothing advances, nothing lost, save stable', { timeout: 60_000 }, () => {
    const g = hero(60);
    const ids = ['q_masons_debt', 'q_kiln_letters', 'q_borrowed_beat', 'q_threefold', 'q_ring_company', 'q_sleepers_count'];
    for (const id of ids) if (questStatus(g, id) === 'available') accept(g, id);
    g.act('gather', 'st_fenslate', 10);
    g.act('harvest', 'crop_cinderpepper', 4);
    abandon(g, 'q_kiln_letters');
    const before = JSON.stringify(g.p.quests!.a);
    g.sim.catchUp(2 * 86400, { step: 1800 });
    expect(JSON.stringify(g.p.quests!.a)).toBe(before);
    const j = exportSave(g.s);
    const back = new Game(importSave(j), SEED);
    expect(JSON.stringify(back.p.quests!.a)).toBe(before);
    expect(accept(back, 'q_kiln_letters')).toBe(true);
    expect(back.p.quests!.a.q_kiln_letters.s).toBe(1);
  });
});
