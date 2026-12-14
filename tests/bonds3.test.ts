import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { Game, type ChatMsg } from '../src/game/game';
import { newGame, migrate } from '../src/game/save';
import { adjustBond, affinity } from '../src/game/bonds';
import { BOND_LATE, BOND_ON_TIME, FAVOR_DUE, FAVOR_FORGIVE, FAVOR_OFFER_TTL } from '../src/game/favors';
import { FEUD_LEN } from '../src/game/feuds';
import { printIssue } from '../src/game/chronicle';
import { moneySupply } from '../src/game/history';
import type { Guild } from '../src/game/guilds';
import type { AgentState } from '../src/game/state';

const SEED = 7319;

function game(): Game {
  const g = new Game(newGame('Tester', SEED), SEED);
  const r = new RNG(SEED);
  g.sim.r = r;
  for (const k of ['ties', 'bonds', 'parties', 'guilds', 'merchants']) (g.sim as any)[k].r = r;
  return g;
}

function pick(g: Game, n: number, from = 0): AgentState[] {
  const out = g.s.agents.slice(from, from + n);
  for (const a of out) {
    a.online = true;
    a.toggleAt = g.now + 99999;
    a.quitAt = g.now + 9e6;
    a.bonds = {};
    a.debt = undefined;
  }
  return out;
}

const purses = (g: Game) => g.s.agents.reduce((t, a) => t + a.gold, 0) + g.p.gold;
/** Advance live time in 5s steps through the favor upkeep only. */
function play(g: Game, seconds: number) {
  for (let t = 0; t < seconds; t += 5) {
    g.s.time += 5;
    g.sim.ties.favors.update();
  }
}

function twoGuilds(g: Game): { ga: Guild; gb: Guild; A: AgentState[]; B: AgentState[] } {
  const G = g.sim.guilds;
  G.S.list.length = 0;
  (G as any).reindex();
  const ag = pick(g, 6);
  const ga = (G as any).create(ag[0].id, 'warband', 'The Ashen Anvil', 'AAN') as Guild;
  const gb = (G as any).create(ag[3].id, 'artisans', 'Quill Lodge', 'QLO') as Guild;
  G.join(ga, ag[1]);
  G.join(ga, ag[2]);
  G.join(gb, ag[4]);
  G.join(gb, ag[5]);
  return { ga, gb, A: ag.slice(0, 3), B: ag.slice(3) };
}

describe('bonds 3.0: friends lend to the player', () => {
  it('a close friend offers a loan when the player is short; accept, repay on time', () => {
    const g = game();
    const [a] = pick(g, 1);
    g.p.gold = 5;
    a.gold = 2000;
    const F = g.sim.ties.favors;
    expect(F.maybeOffer(a, true)).toBe(false); // not a friend yet
    adjustBond(a, 'player', 40);
    g.p.gold = 5000;
    expect(F.maybeOffer(a, true)).toBe(false); // not short
    g.p.gold = 5;
    const total = purses(g);
    const supply = moneySupply(g.s);
    expect(F.maybeOffer(a, true)).toBe(true);
    const offered = F.loan!.gold;
    expect(offered).toBeGreaterThanOrEqual(50);
    expect(F.loan!.accepted).toBeUndefined();
    expect(g.p.gold).toBe(5); // nothing moves before accepting
    expect(F.accept()).toBe(true);
    expect(g.p.gold).toBe(5 + offered);
    expect(a.gold).toBe(2000 - offered);
    expect(purses(g)).toBe(total);
    expect(moneySupply(g.s)).toBe(supply);
    expect(a.deeds!.at(-1)!.text).toMatch(/^Lent /);
    // partial repayment keeps the loan open
    play(g, 600);
    g.p.gold = 10;
    expect(F.repay()).toBe(10);
    expect(F.loan!.gold).toBe(offered - 10);
    // full repayment on time
    const before = affinity(a, 'player');
    g.p.gold = 1000;
    expect(F.repay()).toBe(offered - 10);
    expect(F.loan).toBeUndefined();
    expect(affinity(a, 'player')).toBe(before + BOND_ON_TIME);
    expect(g.s.favor!.onTime).toBe(1);
    expect(a.gold).toBe(2000);
    // no second offer straight away
    g.p.gold = 5;
    expect(F.maybeOffer(a)).toBe(false);
  });

  it('declined or ignored offers lapse harmlessly', () => {
    const g = game();
    const [a] = pick(g, 1);
    adjustBond(a, 'player', 40);
    a.gold = 2000;
    g.p.gold = 0;
    const F = g.sim.ties.favors;
    F.maybeOffer(a, true);
    const op = affinity(a, 'player');
    expect(F.decline()).toBe(true);
    expect(F.loan).toBeUndefined();
    expect(affinity(a, 'player')).toBe(op);
    F.maybeOffer(a, true);
    play(g, FAVOR_OFFER_TTL + 5);
    expect(F.loan).toBeUndefined();
    expect(g.p.gold).toBe(0);
  });

  it('late repayment cools the bond gently; offline time never counts; long-forgotten loans are let go', () => {
    const g = game();
    const [a] = pick(g, 1);
    adjustBond(a, 'player', 40);
    a.gold = 3000;
    g.p.gold = 0;
    const F = g.sim.ties.favors;
    F.maybeOffer(a, true);
    F.accept();
    play(g, 60);
    const left = F.loan!.left!;
    // a long absence: the due clock does not move
    g.sim.catchUp(6 * 3600, { step: 900 });
    expect(F.loan!.left).toBe(left);
    play(g, 5); // the first live tick after returning does not charge the absence either
    expect(F.loan!.left).toBe(left);
    expect(F.loan!.late).toBeFalsy();
    // a fresh game for the late path (catch-up may have retired the lender)
    const g2 = game();
    const [b] = pick(g2, 1);
    adjustBond(b, 'player', 40);
    b.gold = 3000;
    g2.p.gold = 0;
    const F2 = g2.sim.ties.favors;
    F2.maybeOffer(b, true);
    F2.accept();
    const chat: ChatMsg[] = [];
    g2.on('chat', (m: ChatMsg) => chat.push(m));
    const op = affinity(b, 'player');
    play(g2, FAVOR_DUE + 10);
    expect(F2.loan!.late).toBe(true);
    expect(affinity(b, 'player')).toBe(op + BOND_LATE);
    g2.p.gold = 5000;
    F2.repay();
    expect(F2.loan).toBeUndefined();
    expect(g2.s.favor!.lateCount).toBe(1);
    expect(affinity(b, 'player')).toBeGreaterThan(op + BOND_LATE);
    expect(g2.p.gold).toBeGreaterThan(0); // never pushed below zero, no fees
    // forgotten for good: the friend lets it go
    g2.p.gold = 0;
    g2.s.favor!.next = 0;
    F2.maybeOffer(b, true);
    F2.accept();
    const pg = g2.p.gold;
    play(g2, FAVOR_DUE + FAVOR_FORGIVE + 30);
    expect(F2.loan).toBeUndefined();
    expect(g2.p.gold).toBe(pg); // nothing taken from the player
    expect(b.deeds!.at(-1)!.text).toMatch(/^Let Tester off/);
    // the whispers came from real events
    g2.s.time += 5;
    g2.sim.update(0.01);
    expect(chat.some((m) => m.from === b.name)).toBe(true);
  });

  it('the lender leaving the realm clears the loan', () => {
    const g = game();
    const [a] = pick(g, 1);
    adjustBond(a, 'player', 40);
    a.gold = 3000;
    g.p.gold = 0;
    const F = g.sim.ties.favors;
    F.maybeOffer(a, true);
    F.accept();
    (g.sim as any).removeAgent(a);
    expect(F.loan).toBeUndefined();
  });
});

describe('bonds 3.0: guild feuds', () => {
  it('cross-guild grudges spark a feud that is scored by real deeds and resolves with a winner', () => {
    const g = game();
    const { ga, gb, A, B } = twoGuilds(g);
    const Fd = g.sim.guilds.feuds;
    expect(Fd.hottest()).toBeNull();
    adjustBond(A[1], B[1].id, -40);
    adjustBond(B[1], A[1].id, -25);
    const h = Fd.hottest()!;
    expect(h.heat).toBe(65);
    expect([h.ga, h.gb].sort((x, y) => x.id.localeCompare(y.id))).toEqual([ga, gb].sort((x, y) => x.id.localeCompare(y.id)));
    const chat: ChatMsg[] = [];
    g.on('chat', (m: ChatMsg) => chat.push(m));
    // the guild tick eventually lets the bad blood boil over
    for (let i = 0; i < 400 && !Fd.cur; i++) {
      g.s.time += 20;
      Fd.tick(20);
    }
    const f = Fd.cur!;
    expect(f).toBeTruthy();
    expect(chat.some((m) => m.kind === 'event' && m.text.includes('feud erupts'))).toBe(true);
    // deeds score: the xp hook credits each side
    const gold = purses(g);
    g.sim.guilds.xpBoost(A[0].id, 'combat', 500);
    g.sim.guilds.xpBoost(A[2].id, 'mining', 500);
    g.sim.guilds.xpBoost(B[0].id, 'smithing', 100);
    const sc = Fd.score()!;
    const tot = (p: number[]) => p[0] + p[1] + p[2];
    const [pa, pb] = sc.a === ga ? [sc.pa, sc.pb] : [sc.pb, sc.pa];
    expect(pa[0]).toBeGreaterThan(0);
    expect(pa[1]).toBeGreaterThan(0);
    expect(pb[2]).toBeGreaterThan(0);
    expect(tot(pa)).toBeGreaterThan(tot(pb));
    // no one else scores
    const other = g.s.agents.find((x) => !g.sim.guilds.guildOf(x.id))!;
    g.sim.guilds.xpBoost(other.id, 'combat', 500);
    expect(tot(Fd.score()!.pa) + tot(Fd.score()!.pb)).toBe(tot(pa) + tot(pb));
    // time runs out: the winner is crowned in chat, the Chronicle and the guild record
    printIssue(g, false);
    g.s.time = f.ends + 1;
    Fd.tick(20);
    expect(Fd.cur).toBeNull();
    expect(ga.feudsWon).toBe(1);
    expect(gb.feudsWon ?? 0).toBe(0);
    expect(Fd.history.at(-1)).toMatchObject({ winner: f.a === ga.id ? 'a' : 'b' });
    expect(chat.some((m) => m.kind === 'event' && m.text.includes('Feud over') && m.text.includes(`<${ga.tag}>`))).toBe(true);
    expect(purses(g)).toBe(gold); // no gold moves in a feud
    const iss = printIssue(g, false);
    expect(iss.stories.some((s) => s.startsWith('Feuds'))).toBe(true);
    // a cooldown before the next one
    for (let i = 0; i < 50; i++) Fd.tick(20);
    expect(Fd.cur).toBeNull();
  });

  it('the player\'s guild takes part: the player\'s deeds score for it', () => {
    const g = game();
    const { ga, gb, A, B } = twoGuilds(g);
    ga.members.push('player');
    (g.sim.guilds as any).reindex();
    const chat: ChatMsg[] = [];
    g.on('chat', (m: ChatMsg) => chat.push(m));
    g.sim.guilds.feuds.start(ga, gb, A[1], B[1]);
    expect(chat.some((m) => m.kind === 'system' && m.text.includes('Your guild is in a feud'))).toBe(true);
    g.addXp('mining', 400);
    expect(g.sim.guilds.feuds.cur!.pts[ga.id][1]).toBeGreaterThan(0);
    g.s.time += FEUD_LEN + 1;
    g.sim.guilds.feuds.tick(20);
    expect(chat.some((m) => m.kind === 'system' && /Your guild (won|lost)|draw/.test(m.text))).toBe(true);
  });

  it('a dissolved guild calls off its feud; offline catch-up resolves feuds quietly', () => {
    const g = game();
    const { ga, gb, A, B } = twoGuilds(g);
    const Fd = g.sim.guilds.feuds;
    Fd.start(ga, gb, A[1], B[1]);
    (g.sim.guilds as any).dissolve(gb);
    expect(Fd.cur).toBeNull();
    // offline
    const g2 = game();
    const t2 = twoGuilds(g2);
    for (const a of g2.s.agents) a.quitAt = g2.now + 9e6;
    g2.sim.guilds.feuds.start(t2.ga, t2.gb, t2.A[1], t2.B[1]);
    const chat: ChatMsg[] = [];
    g2.on('chat', (m: ChatMsg) => chat.push(m));
    g2.sim.catchUp(4 * 3600, { step: 600 });
    const last = g2.sim.guilds.feuds.history.at(-1);
    expect(g2.sim.guilds.list).toContain(t2.ga);
    expect(last).toBeTruthy();
    expect(last!.ptsA + last!.ptsB).toBeGreaterThan(0); // members kept scoring offline
    expect(chat.filter((m) => m.kind !== 'system').map((m) => m.text)).toEqual([]);
  });

  it('save/load round-trips feuds and loans and repairs damaged values', () => {
    const g = game();
    const { ga, gb, A, B } = twoGuilds(g);
    g.sim.guilds.feuds.start(ga, gb, A[1], B[1]);
    g.sim.guilds.xpBoost(A[0].id, 'combat', 300);
    const lender = B[2];
    adjustBond(lender, 'player', 50);
    lender.gold = 4000;
    g.p.gold = 0;
    g.sim.ties.favors.maybeOffer(lender, true);
    g.sim.ties.favors.accept();
    const s2 = migrate(JSON.parse(JSON.stringify(g.s)));
    expect(s2.guilds!.feud).toEqual(g.s.guilds!.feud);
    expect(s2.favor).toEqual(g.s.favor);
    const g2 = new Game(s2);
    expect(g2.sim.guilds.feuds.score()!.a.id).toBe(ga.id);
    expect(g2.sim.ties.favors.loan!.from).toBe(lender.id);
    // damaged
    const raw = JSON.parse(JSON.stringify(g.s));
    raw.favor.cur.from = 'nobody';
    raw.favor.next = 1e15;
    raw.guilds.feud.pts[ga.id] = ['x', null];
    raw.guilds.feud.ends = 1e15;
    raw.guilds.feuds = [null, { t: 'x' }];
    raw.guilds.list.find((x: any) => x.id === ga.id).feudsWon = NaN;
    const s3 = migrate(raw);
    expect(s3.favor!.cur).toBeUndefined();
    expect(s3.favor!.next).toBeLessThan(s3.time + 3 * 86400);
    const g3 = new Game(s3);
    const f3 = g3.sim.guilds.feuds.cur!;
    expect(f3.pts[ga.id]).toEqual([0, 0, 0]);
    expect(f3.ends).toBeLessThanOrEqual(f3.start + FEUD_LEN);
    expect(g3.sim.guilds.feuds.history).toEqual([]);
    g3.sim.guilds.tick(20);
    expect(g3.sim.guilds.list.find((x) => x.id === ga.id)!.feudsWon).toBe(0);
    // a feud naming a guild that no longer exists is dropped
    const raw2 = JSON.parse(JSON.stringify(g.s));
    raw2.guilds.feud.b = 'g999';
    raw2.favor = 'oops';
    const s4 = migrate(raw2);
    expect(s4.favor).toBeUndefined();
    expect(new Game(s4).sim.guilds.feuds.cur).toBeNull();
    // a save from before Bonds 3.0 loads fine
    const old = JSON.parse(JSON.stringify(g.s));
    delete old.favor;
    delete old.guilds.feud;
    delete old.guilds.feuds;
    delete old.guilds.feudNext;
    const g5 = new Game(migrate(old));
    expect(g5.sim.ties.favors.loan).toBeUndefined();
    expect(g5.sim.guilds.feuds.cur).toBeNull();
    g5.sim.update(0.5);
  });
});
