// Q11b: slice B played headless, in Game (docs/design/quests3b-build.md §5). The kit is tests/questkit.ts, the worked examples of the
// chapter before are tests/questch3a.test.ts.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BASE } from '../src/data/items';
import { QUEST, type Cond } from '../src/data/quests';
import { QUEST_BY_ID, QUEST_TALK } from '../src/data/questchat';
import { ROUND, ROUND_HANDS, ROUND_ROADS } from '../src/data/questround';
import { xpForLevel } from '../src/data/skills';
import { QUEST_GAP } from '../src/game/chatdirector';
import { makeContract, playerHandIn } from '../src/game/contracts';
import { FACTOR_GOODS, factorSell } from '../src/game/factor';
import type { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { ensureNeeds, playerFill } from '../src/game/needs';
import { WEEK_LEN, postedNotices, weekIndex } from '../src/game/notices';
import { ROUND_COMBAT, ROUND_GOAL, ROUND_ID, longRound } from '../src/game/longround';
import { abandon, accept, claim, defOf, offer, questStatus, questView, tickQuests } from '../src/game/quests';
import { RUIN_DAY, SHARD_SURE, ruinSearched, searchRuin } from '../src/game/ruins';
import { seenOnRoad } from '../src/game/roundseen';
import { BOOK_TABS, bookHtml, questbookModel } from '../src/ui/questbook';
import { clickPlace, hero, reload, setPart, standAt } from './questkit';
import { as, second } from './s33b-kit';

afterEach(() => void vi.restoreAllMocks());

const LOOP = 'q_looping_hand';
const gear = (g: Game) => [...g.p.inv.flatMap((e) => (e && e.kind === 'item' ? [e.item] : [])), ...g.s.market.mailbox.items];
/** The player's click on old-realm ruins `i`: stand by them, then the click's own action (one Game.update). */
function clickRuin(g: Game, i: number) {
  const site = g.world.ruins[i];
  standAt(g, site.x, site.y);
  expect(g.useSite(site.x + 0.5, site.y + 0.5)).toBe(true);
  g.update(1 / 30);
}

const leaves = (c: Cond): Cond[] => ('any' in c ? c.any.flatMap(leaves) : [c]);
/** The clock at the start of this week (plus `s` seconds). */
const toWeek = (g: Game, w: number, s = 0) => void (g.s.time = w * WEEK_LEN + s);
/** The current step's `k`-th deed, as bare acts. */
function deed(g: Game, id: string, k = 0) {
  const ls = leaves(defOf(g, id)!.steps[g.p.quests!.a[id].s].goal);
  const c = ls[k % ls.length];
  if ('act' in c) g.act(c.act, c.id, c.n, c.from !== undefined ? String(c.from) : c.extra);
}
const play = (g: Game, id: string, k = 0) => {
  for (let i = 0; questStatus(g, id) === 'active' && i < 20; i++) deed(g, id, k);
};

describe('the Long Round', () => {
  it('twelve weeks: taken, walked by either deed, paid once a week, and never the same road twice running', () => {
    const g = hero(60);
    let last = '';
    for (let w = 0; w < 12; w++) {
      toWeek(g, w, 60);
      const r = longRound(g, w)!;
      expect(r.road.id).not.toBe(last);
      last = r.road.id;
      expect(questStatus(g, ROUND_ID), `week ${w}`).toBe('available');
      expect(accept(g, ROUND_ID)).toBe(true);
      play(g, ROUND_ID, w % 2);
      expect(questStatus(g, ROUND_ID)).toBe('ready');
      const xp = g.p.xp[r.road.skill];
      const pays = longRound(g, w)!.def.reward.xp![0].n;
      expect(claim(g, ROUND_ID)).toBe(true);
      expect(g.p.xp[r.road.skill]).toBe(xp + pays);
      expect([claim(g, ROUND_ID), accept(g, ROUND_ID) === true, questStatus(g, ROUND_ID)]).toEqual([false, false, 'done']);
      expect(g.p.quests!.rc[ROUND_ID]).toBe(w);
    }
    expect(g.p.quests!.d).not.toContain(ROUND_ID);
  });

  it('offered from Combat 46 with the goal `stair` done, not at 45, not without the goal; last in postedNotices(g)', () => {
    const at = hero(ROUND_COMBAT);
    expect(questStatus(at, ROUND_ID)).toBe('available');
    expect(offer(at).map((d) => d.id)).toContain(ROUND_ID);
    expect(postedNotices(at).map((d) => d.id).at(-1)).toBe(ROUND_ID);
    const under = hero(ROUND_COMBAT - 1);
    const noStair = hero(ROUND_COMBAT);
    noStair.p.goalsDone = noStair.p.goalsDone.filter((x) => x !== ROUND_GOAL);
    for (const g of [under, noStair]) {
      expect(questStatus(g, ROUND_ID)).toBe('locked');
      expect(offer(g).map((d) => d.id)).not.toContain(ROUND_ID);
      expect(accept(g, ROUND_ID)).not.toBe(true);
    }
  });
  it('away for the week: taken in week 3, back in week 5 (reload between): still week 3\'s road and hand, still claimable, and week 5\'s own can then be taken; week 4\'s is not owed', () => {
    let g = hero(60);
    toWeek(g, 3, 60);
    const was = longRound(g, 3)!;
    expect(accept(g, ROUND_ID)).toBe(true);
    deed(g, ROUND_ID);
    g = reload(g);
    toWeek(g, 5, 60);
    const old = longRound(g, 3)!;
    const now = longRound(g, 5)!;
    expect([old.road.id, old.hand.id]).toEqual([was.road.id, was.hand.id]);
    expect(now.def.clue, 'the two weeks differ, or this proves nothing').not.toBe(old.def.clue);
    expect(questStatus(g, ROUND_ID)).toBe('active');
    expect(g.p.quests!.a[ROUND_ID].s).toBe(1);
    expect(defOf(g, ROUND_ID)!.clue).toBe(old.def.clue);
    expect(defOf(g, ROUND_ID)!.steps).toEqual([...old.road.steps, ...old.hand.steps]);
    play(g, ROUND_ID);
    expect(questStatus(g, ROUND_ID)).toBe('ready');
    const xp = g.p.xp[old.road.skill];
    const pays = longRound(g, 3)!.def.reward.xp![0].n;
    expect(claim(g, ROUND_ID)).toBe(true);
    expect(g.p.xp[old.road.skill]).toBe(xp + pays);
    // week 5's own can then be taken
    expect(accept(g, ROUND_ID)).toBe(true);
    expect(defOf(g, ROUND_ID)!.steps).toEqual([...now.road.steps, ...now.hand.steps]);
    play(g, ROUND_ID);
    expect(claim(g, ROUND_ID)).toBe(true);
    expect(g.p.quests!.rc[ROUND_ID]).toBe(5);
    // week 4's is not owed: nothing more this week
    expect(questStatus(g, ROUND_ID)).toBe('done');
    expect(offer(g).map((d) => d.id)).not.toContain(ROUND_ID);
    expect(accept(g, ROUND_ID)).not.toBe(true);
  });
  it('claimed in week 5 after being taken in week 3: rc is 3, week 5\'s is available at once; claimed again never pays', () => {
    const g = hero(60);
    toWeek(g, 3, 60);
    expect(accept(g, ROUND_ID)).toBe(true);
    play(g, ROUND_ID);
    toWeek(g, 5, 60);
    expect(claim(g, ROUND_ID)).toBe(true);
    expect(g.p.quests!.rc[ROUND_ID]).toBe(3);
    expect(questStatus(g, ROUND_ID)).toBe('available');
    expect(defOf(g, ROUND_ID)!.clue).toBe(longRound(g, 5)!.def.clue);
    for (const h of [g, reload(g)]) {
      const had = JSON.stringify([h.p.xp, h.p.gold, h.p.inv, h.s.market.mailbox.items, h.p.quests]);
      expect(claim(h, ROUND_ID)).toBe(false);
      expect(JSON.stringify([h.p.xp, h.p.gold, h.p.inv, h.s.market.mailbox.items, h.p.quests])).toBe(had);
    }
  });
  it('eight hours away, a week change among them: a claimed round is not paid again, a running one keeps its road, its step and its one pay', () => {
    const AWAY = 8 * 3600;
    let g = hero(60);
    toWeek(g, 3, 60);
    expect(accept(g, ROUND_ID)).toBe(true);
    play(g, ROUND_ID);
    expect(claim(g, ROUND_ID)).toBe(true);
    g.sim.catchUp(AWAY, { step: 600 });
    g = reload(g);
    expect([weekIndex(g.now), questStatus(g, ROUND_ID), claim(g, ROUND_ID), accept(g, ROUND_ID) === true]).toEqual([3, 'done', false, false]);

    g = hero(60);
    g.s.time = 4 * WEEK_LEN - AWAY / 2;
    expect(accept(g, ROUND_ID)).toBe(true);
    deed(g, ROUND_ID);
    const { steps } = defOf(g, ROUND_ID)!;
    g.sim.catchUp(AWAY, { step: 600 });
    g = reload(g);
    expect(weekIndex(g.now)).toBe(4);
    expect([questStatus(g, ROUND_ID), g.p.quests!.a[ROUND_ID].s]).toEqual(['active', 1]);
    expect(defOf(g, ROUND_ID)!.steps).toEqual(steps);
    play(g, ROUND_ID);
    expect([claim(g, ROUND_ID), claim(g, ROUND_ID)]).toEqual([true, false]);
    expect(g.p.quests!.rc[ROUND_ID]).toBe(3);
  });
  it('set aside in week 3 (abandon) after one step: taken up again the same week it resumes at that step (questView().resumes is 1); in week 4 it is offered with no `resumes` and starts at step 0 on week 4\'s road', () => {
    const g = hero(60);
    toWeek(g, 3, 60);
    expect(accept(g, ROUND_ID)).toBe(true);
    deed(g, ROUND_ID);
    expect(g.p.quests!.a[ROUND_ID].s).toBe(1);
    expect(abandon(g, ROUND_ID)).toBe(true);
    expect(questStatus(g, ROUND_ID)).toBe('available');
    expect(questView(g, ROUND_ID)!.resumes).toBe(1);
    expect(accept(g, ROUND_ID)).toBe(true);
    expect(g.p.quests!.a[ROUND_ID].s).toBe(1);
    expect(abandon(g, ROUND_ID)).toBe(true);
    toWeek(g, 4, 60);
    expect(questStatus(g, ROUND_ID)).toBe('available');
    expect(questView(g, ROUND_ID)!.resumes).toBeUndefined();
    expect(accept(g, ROUND_ID)).toBe(true);
    expect([g.p.quests!.a[ROUND_ID].s, g.p.quests!.a[ROUND_ID].c]).toEqual([0, 0]);
    const next = longRound(g, 4)!;
    expect(next.road.id).not.toBe(longRound(g, 3)!.road.id);
    expect(defOf(g, ROUND_ID)!.steps).toEqual([...next.road.steps, ...next.hand.steps]);
  });
  it('two players of one Game: the same road and hand in the same week, each their own run, rc, xp and chest; one\'s acts never count for the other', () => {
    const g = hero(60);
    const a = g.actor;
    const b = second(g, 'Bryn');
    as(g, b, () => {
      g.p.goalsDone = [...a.ch.goalsDone];
      g.p.xp.combat = xpForLevel(60);
    });
    const w = weekIndex(g.now);
    const { skill } = longRound(g, w)!.road;
    a.ch.xp[skill] = xpForLevel(50);
    b.ch.xp[skill] = xpForLevel(70);
    for (const x of [a, b]) as(g, x, () => expect(accept(g, ROUND_ID)).toBe(true));
    const round = (x: typeof a) => as(g, x, () => defOf(g, ROUND_ID)!);
    expect(round(b).clue).toBe(round(a).clue);
    expect(round(b).steps).toEqual(round(a).steps);
    const paid = (x: typeof a) => round(x).reward.xp![0].n;
    expect(paid(a)).not.toBe(paid(b));
    const run = (x: typeof a) => as(g, x, () => g.p.quests!.a[ROUND_ID]);
    expect(run(a)).not.toBe(run(b));
    as(g, a, () => deed(g, ROUND_ID));
    expect([run(a).s, run(b).s, run(b).c]).toEqual([1, 0, 0]);
    const pieces = (x: typeof a) => x.ch.inv.filter((e) => e?.kind === 'item').length;
    for (const [x, other] of [[a, b], [b, a]]) {
      as(g, x, () => play(g, ROUND_ID));
      const theirs = JSON.stringify(other.ch);
      const had = { xp: x.ch.xp[skill], pieces: pieces(x), pays: paid(x) };
      as(g, x, () => expect(claim(g, ROUND_ID)).toBe(true));
      expect(x.ch.xp[skill]).toBe(had.xp + had.pays);
      expect(pieces(x)).toBe(had.pieces + 1);
      expect(x.ch.quests!.rc[ROUND_ID]).toBe(w);
      expect(JSON.stringify(other.ch)).toBe(theirs);
    }
  });
  it('the four hands by the real deeds: a Need filled (fillNeed, extra "need") counts and a contract does not; ruins by searchRuin at two ruins; a sale to the factor by factorSell; a caravan by g.act("caravan","far")', () => {
    /** A round whose hand is `hand`, taken, its road walked: the hand's step is the current one. */
    const atHand = (hand: string) => {
      const g = hero(60);
      let w = 0;
      while (longRound(g, w)!.hand.id !== hand) w++;
      toWeek(g, w, 60);
      expect(accept(g, ROUND_ID)).toBe(true);
      const def = defOf(g, ROUND_ID)!;
      const run = g.p.quests!.a[ROUND_ID];
      const last = def.steps.length - 1;
      for (let i = 0; run.s < last && i < 20; i++) deed(g, ROUND_ID);
      expect([run.s, run.c]).toEqual([last, 0]);
      const goal = def.steps[last].goal as Extract<Cond, { act: unknown }>;
      return { g, run, last, n: goal.n };
    };

    // a Need filled counts, a contract does not
    const need = atHand('need');
    const contract = makeContract(need.g.s, 9001, need.g.now);
    need.g.s.contracts.open.push(contract);
    addMat(need.g.p.inv, contract.mat, contract.qty);
    expect(playerHandIn(need.g, contract.id)).toBe('ok');
    expect([need.run.s, need.run.c]).toEqual([need.last, 0]);
    const [poster] = need.g.s.agents;
    for (let i = 0; i < need.n; i++) {
      expect(need.run.c).toBe(i);
      poster.gold = 5000;
      ensureNeeds(need.g.s).open.push({ id: 700 + i, kind: 'inputs', by: poster.id, name: poster.name, hub: 'town', mat: 'log_oak', qty: 3, why: 'test', pay0: 30, postedAt: need.g.now, expiresAt: need.g.now + 999 });
      addMat(need.g.p.inv, 'log_oak', 3);
      expect(playerFill(need.g, 700 + i)).toBe('ok');
    }
    expect(questStatus(need.g, ROUND_ID)).toBe('ready');

    // two ruins searched (the same one again is no second search)
    const ruins = atHand('ruins');
    const search = (i: number) => {
      standAt(ruins.g, ruins.g.world.ruins[i].x, ruins.g.world.ruins[i].y);
      return searchRuin(ruins.g, i);
    };
    expect(['found', 'relic']).toContain(search(0));
    expect(search(0)).toBe('done');
    expect([ruins.run.s, ruins.run.c]).toEqual([ruins.last, 1]);
    expect(['found', 'relic']).toContain(search(1));
    expect(questStatus(ruins.g, ROUND_ID)).toBe('ready');

    // goods sold to the factor at his counter
    const factor = atHand('factor');
    const counter = factor.g.world.stations.find((st) => st.id === 'scorch_factor')!;
    standAt(factor.g, counter.x, counter.y);
    const good = FACTOR_GOODS[0];
    addMat(factor.g.p.inv, good, factor.n);
    expect(factorSell(factor.g, good, factor.n - 1)).toBe(factor.n - 1);
    expect([factor.run.s, factor.run.c]).toEqual([factor.last, factor.n - 1]);
    expect(factorSell(factor.g, good, 1)).toBe(1);
    expect(questStatus(factor.g, ROUND_ID)).toBe('ready');

    // a caravan brought home
    const wagon = atHand('wagon');
    wagon.g.act('caravan', 'far');
    expect(questStatus(wagon.g, ROUND_ID)).toBe('ready');
  });
  it('the lines: over 40 weeks one of five adventurers near says one line at each accept and each claim, the round\'s own or the reader\'s general ones, whatever the chest\'s piece made the others say; none names a road, a hand or who walks it', () => {
    const g = hero(60);
    const crew = g.s.agents.slice(0, 5); // (a level and a rare piece take four of them at most: a remark, its answer, two cheers)
    g.s.nextAgentAt = Infinity;
    for (const road of ROUND_ROADS) seenOnRoad(g, road.id, g.s.agents[5].name);
    // what is handed to the chat: the reader's line through questSaid, and everybody's names
    const director = g.sim.director;
    const real = director.questSaid.bind(director);
    const heard: string[] = [];
    vi.spyOn(director, 'questSaid').mockImplementation((x, y, who, say) =>
      real(x, y, who, (speaker, r) => {
        const text = say(speaker, r);
        heard.push(text);
        return text;
      }),
    );
    const fill = (t: string) => t.split('{p}').join(g.p.name).split('{quest}').join(ROUND.title);
    const own = { accept: QUEST_BY_ID[ROUND_ID].accept!.map(fill), claim: QUEST_BY_ID[ROUND_ID].claim.map(fill) };
    const general = (cause: 'accept' | 'claim') => [...Object.values(QUEST_TALK[cause].open).flat(), ...Object.values(QUEST_TALK[cause].byPers).flat()].map(fill);
    const fromOwn = { accept: 0, claim: 0 };
    const beside = () => crew.forEach((a) => Object.assign(a, { online: true, toggleAt: g.now + 1e9, quitAt: Infinity, hp: 999, x: g.p.x + 2, y: g.p.y, lastChat: -999 }));
    for (let w = 0; w < 40; w++) {
      toWeek(g, w, 60);
      for (const cause of ['accept', 'claim'] as const) {
        beside();
        heard.length = 0;
        const said = director.questLines;
        if (cause === 'accept') expect(accept(g, ROUND_ID)).toBe(true);
        else {
          g.p.quests!.a[ROUND_ID].s = defOf(g, ROUND_ID)!.steps.length;
          expect(claim(g, ROUND_ID)).toBe(true);
        }
        expect([heard.length, director.questLines - said], `week ${w} ${cause}`).toEqual([1, 1]);
        expect([...own[cause], ...general(cause)], `week ${w} ${cause}`).toContain(heard[0]);
        if (own[cause].includes(heard[0])) fromOwn[cause]++;
        g.s.time += QUEST_GAP + 1;
      }
    }
    expect(fromOwn.accept).toBeGreaterThan(0);
    expect(fromOwn.claim).toBeGreaterThan(0);
    const names = [...ROUND_ROADS, ...ROUND_HANDS].map((r) => r.label).concat('Thornwake', 'Sepulchre', 'Rime', 'colossus', 'colossi', 'rifts?', 'Scorchwell', 'factor', 'ruins?', 'caravan', 'wagon', ...g.s.agents.map((x) => x.name));
    const named = new RegExp(`\\b(${names.join('|')})\\b`, 'i');
    for (const l of [...own.accept, ...own.claim, ...general('accept'), ...general('claim')]) expect(l).not.toMatch(named);
  });
});

describe('The Looping Hand', () => {
  it('from the shrine\'s stone to the pay by real clicks: offered at gw_cairn past the goals cairn and embers, at Combat 25 (28 - 3), not at 24; accepted; searches until a shard (at most four), the click at Dusk, 460 gold, the title Reader of Stones, an offhand', () => {
    const def = QUEST[LOOP];
    const cl = def.band[0] - 3;
    expect(questStatus(hero(cl - 1), LOOP)).toBe('locked');
    for (const goal of ['cairn', 'embers']) {
      const no = hero(cl);
      no.p.goalsDone = no.p.goalsDone.filter((x) => x !== goal);
      expect(questStatus(no, LOOP), goal).toBe('locked');
    }
    const g = hero(cl);
    expect(questView(g, LOOP)!.giver).toEqual({ place: 'gw_cairn' });
    expect(g.world.places!.some((p) => p.id === 'gw_cairn')).toBe(true);
    clickPlace(g, 'gw_cairn');
    expect(questStatus(g, LOOP)).toBe('available');
    expect(offer(g).map((d) => d.id)).toContain(LOOP);
    expect(accept(g, LOOP)).toBe(true);
    // a fresh ruin each realm day, by day, until one gives up a shard
    let searches = 0;
    while (!countMat(g.p.inv, 'ruin_relic') && searches <= SHARD_SURE) {
      g.s.time += RUIN_DAY;
      clickRuin(g, 0);
      searches++;
      expect(ruinSearched(g, 0)).toBe(true);
    }
    expect(countMat(g.p.inv, 'ruin_relic'), `after ${searches} searches`).toBeGreaterThanOrEqual(1);
    expect(questStatus(g, LOOP)).toBe('active');
    const shards = countMat(g.p.inv, 'ruin_relic');
    setPart(g, 'Dusk');
    clickRuin(g, 0);
    expect(questStatus(g, LOOP)).toBe('ready');
    expect(countMat(g.p.inv, 'ruin_relic')).toBe(shards - 1);
    const gold = g.p.gold;
    const had = gear(g);
    expect(claim(g, LOOP)).toBe(true);
    expect(g.p.gold - gold).toBe(def.reward.gold);
    expect(def.reward.title).toBe('Reader of Stones');
    expect(g.p.quests!.titles).toContain(def.reward.title);
    const got = gear(g).filter((i) => !had.includes(i));
    expect(got).toHaveLength(1);
    expect(BASE[got[0].base].slot).toBe('offhand');
  });
  it('set aside with the shard in hand, saved, loaded, taken up again: the same step; claimed: never offered again', () => {
    let g = hero(40);
    expect(accept(g, LOOP)).toBe(true);
    addMat(g.p.inv, 'ruin_relic', 1);
    const { s, c } = g.p.quests!.a[LOOP];
    expect(abandon(g, LOOP)).toBe(true);
    g = reload(g);
    expect(countMat(g.p.inv, 'ruin_relic')).toBe(1);
    expect(questStatus(g, LOOP)).toBe('available');
    expect(questView(g, LOOP)!.resumes).toBe(s);
    expect(accept(g, LOOP)).toBe(true);
    expect([g.p.quests!.a[LOOP].s, g.p.quests!.a[LOOP].c]).toEqual([s, c]);
    setPart(g, 'Dusk');
    clickRuin(g, 0);
    expect(questStatus(g, LOOP)).toBe('ready');
    expect(claim(g, LOOP)).toBe(true);
    for (const h of [g, reload(g)]) {
      h.s.time += WEEK_LEN;
      expect(questStatus(h, LOOP)).toBe('done');
      expect(offer(h).map((d) => d.id)).not.toContain(LOOP);
      expect(accept(h, LOOP)).not.toBe(true);
      expect(claim(h, LOOP)).toBe(false);
    }
  });
});

describe('old saves', () => {
  it('a book of slice A loads to the same bytes, and is offered the round with no `rc` of its own', () => {
    const g = hero(60);
    g.p.quests = { v: 1, a: { q_twice_lost: { s: 0, c: 0, t: 5 } }, d: ['q_bread_bristles', 'q_smoke_first'], j: [], titles: [], seen: [], rc: { rq_week: 0 }, pity: 2, w: 1 };
    const was = JSON.stringify(g.p.quests);
    const b = reload(g);
    expect(JSON.stringify(b.p.quests)).toBe(was);
    expect(questStatus(b, ROUND_ID)).toBe('available');
    expect(postedNotices(b).map((d) => d.id)).toContain(ROUND_ID);
  });
  it('a damaged round (run s 99, c -4, t "x"; rc { rq_round: "x" } or 1e9) is repaired, dropped or simply not offered this week, never a crash; the panel renders', () => {
    const damaged = (a: object, rc: object) => {
      const g = hero(60);
      g.p.quests = { v: 1, a, d: ['q_bread_bristles'], j: [], titles: [], seen: [], rc, pity: 0, w: 1 } as any;
      return reload(g);
    };
    const renders = (g: Game) => {
      expect(() => (tickQuests(g), g.update(0.1), g.act('caravan', 'far'))).not.toThrow();
      for (const [tab] of BOOK_TABS) expect(() => bookHtml(questbookModel(g), tab, () => null), tab).not.toThrow();
    };
    // the run: dropped
    const run = damaged({ [ROUND_ID]: { s: 99, c: -4, t: 'x' } }, {});
    expect(run.p.quests!.a[ROUND_ID]).toBeUndefined();
    expect(questStatus(run, ROUND_ID)).toBe('available');
    renders(run);
    // a claim stamp that is no number: dropped
    const word = damaged({}, { [ROUND_ID]: 'x' });
    expect(word.p.quests!.rc).toEqual({});
    expect(questStatus(word, ROUND_ID)).toBe('available');
    renders(word);
    // a week far off: kept, it bars nothing, and the next claim writes the real week over it
    const far = damaged({}, { [ROUND_ID]: 1e9 });
    expect(questStatus(far, ROUND_ID)).toBe('available');
    renders(far);
    expect(accept(far, ROUND_ID)).toBe(true);
    play(far, ROUND_ID);
    expect(claim(far, ROUND_ID)).toBe(true);
    expect(far.p.quests!.rc[ROUND_ID]).toBe(weekIndex(far.now));
    renders(far);
    // all of it at once
    const both = damaged({ [ROUND_ID]: { s: 99, c: -4, t: 'x' } }, { [ROUND_ID]: 'x' });
    expect(questStatus(both, ROUND_ID)).toBe('available');
    renders(both);
  });
});
