import { describe, expect, it } from 'vitest';
import { Game, type ChatMsg } from '../src/game/game';
import { newGame, migrate } from '../src/game/save';
import { RIVAL, adjustBond, affinity } from '../src/game/bonds';
import { CONTEST_LEN, DUEL_COOLDOWN, LOAN_DUE, OFFER_TTL } from '../src/game/ties';
import { agentProfile } from '../src/game/profile';
import { printIssue } from '../src/game/chronicle';
import { moneySupply } from '../src/game/history';
import { xpForLevel } from '../src/data/skills';
import type { AgentState } from '../src/game/state';

const SEED = 4411;
import { RNG } from '../src/core/rng';

/** A fresh world whose dice are all seeded (unseeded, the game and sim RNGs follow the clock: a lopsided duel could
 *  roll a dead-even draw about once in 300 runs, the old flaky failure). */
function game(): Game {
  const g = new Game(newGame('Tester', SEED), SEED);
  const r = new RNG(SEED);
  g.sim.r = r;
  for (const k of ['ties', 'bonds', 'parties', 'guilds', 'merchants']) (g.sim as any)[k].r = r;
  return g;
}

function pick(g: Game, n: number): AgentState[] {
  const out = g.s.agents.slice(0, n);
  for (const a of out) {
    a.online = true;
    a.toggleAt = g.now + 99999;
    a.quitAt = g.now + 9e6;
    a.bonds = {};
    a.duels = undefined;
    a.duelAt = undefined;
    a.debt = undefined;
    a.loanAt = undefined;
  }
  return out;
}

const purses = (g: Game) => g.s.agents.reduce((t, a) => t + a.gold, 0) + g.p.gold;

describe('bonds 2.0: challenges, loans, contests', () => {
  it('rivals settle a grudge with a challenge; the wager moves and gold is conserved', () => {
    const g = game();
    const [a, b] = pick(g, 2);
    a.gold = 2000;
    b.gold = 1000;
    a.xp.combat = xpForLevel(40);
    b.xp.combat = xpForLevel(2);
    adjustBond(a, b.id, -40);
    adjustBond(b, a.id, -30);
    expect(g.sim.ties.rivalToChallenge(a)?.id).toBe(b.id);
    printIssue(g, false); // start a Chronicle period
    const total = purses(g);
    const supply = moneySupply(g.s);
    const chat: ChatMsg[] = [];
    g.on('chat', (m: ChatMsg) => chat.push(m));
    (g.sim as any).restat(a); // stats are cached per adventurer; refresh after editing xp
    (g.sim as any).restat(b);
    const w = g.sim.ties.duel(a, b, 'spar');
    expect(purses(g)).toBe(total);
    expect(moneySupply(g.s)).toBe(supply);
    expect(w).not.toBeNull();
    const l = w === a ? b : a;
    const wr = w!.duels!.at(-1)!;
    expect(wr.res).toBe(1);
    expect(wr.wager).toBe(50); // 5% of the poorer purse
    expect(l.duels!.at(-1)!.res).toBe(-1);
    expect(w!.gold).toBe(w === a ? 2050 : 1050);
    expect(w!.deeds!.at(-1)!.text).toMatch(/^Bested /);
    // cooldown: no immediate rematch
    expect(a.duelAt).toBeGreaterThan(g.now + DUEL_COOLDOWN * 0.7);
    expect(g.sim.ties.rivalToChallenge(a)).toBeNull();
    // the challenge and the outcome are announced in chat
    g.s.time += 40;
    g.sim.update(0.01);
    expect(chat.some((m) => m.from === a.name)).toBe(true);
    expect(chat.some((m) => m.kind === 'event' && m.text.includes('bested'))).toBe(true);
    // the Chronicle reports it
    const iss = printIssue(g, false);
    expect(iss.stories.some((s) => s.startsWith('Grudges'))).toBe(true);
    // profile lists it
    expect(agentProfile(g, w!).duels[0].text).toMatch(/^Won a sparring bout/);
  });

  it('a friend lends gold toward a goal; it is repaid from earnings', () => {
    const g = game();
    const [a, f] = pick(g, 2);
    adjustBond(a, f.id, 40);
    adjustBond(f, a.id, 40);
    a.gold = 300;
    f.gold = 1000;
    a.goal = { kind: 'gear', label: 'a fine Sword', set: g.now, gold: 400, base: 'sword', tier: 0, ilvl: 3 };
    const total = purses(g);
    expect(g.sim.ties.maybeBorrow(a, true, true)).toBe(true);
    expect(a.debt).toEqual({ to: f.id, gold: 100, lent: 100, t: g.now });
    expect(f.gold).toBe(900);
    expect(purses(g)).toBe(total);
    expect(agentProfile(g, a).owes).toEqual({ id: f.id, name: f.name, gold: 100 });
    expect(agentProfile(g, f).owedBy).toEqual([{ id: a.id, name: a.name, gold: 100 }]);
    // goal completes thanks to the loan
    g.sim.bonds.tick(a);
    expect(a.goal).toBeUndefined();
    expect(a.debt?.gold).toBe(100); // the loan stays owed after spending it
    // no second loan while one is open
    a.goal = { kind: 'gear', label: 'x', set: g.now, gold: 10, base: 'sword' };
    expect(g.sim.ties.maybeBorrow(a, true, true)).toBe(false);
    a.goal = undefined;
    // earnings arrive: repaid in instalments, gold conserved
    a.gold = 500;
    const t2 = purses(g);
    for (let i = 0; i < 10 && a.debt; i++) g.sim.ties.debtTick(a, true, true);
    expect(a.debt).toBeUndefined();
    expect(f.gold).toBe(1000);
    expect(purses(g)).toBe(t2);
    expect(a.deeds!.some((d) => d.text.startsWith('Paid back'))).toBe(true);
  });

  it('an unpaid loan is forgiven by a close friend, or sours the bond', () => {
    const g = game();
    const [a, f, b, e] = pick(g, 4);
    a.gold = 0;
    b.gold = 0;
    adjustBond(f, a.id, 80);
    a.debt = { to: f.id, gold: 120, lent: 150, t: g.now };
    adjustBond(e, b.id, 20);
    adjustBond(b, e.id, 20);
    b.debt = { to: e.id, gold: 80, lent: 80, t: g.now };
    g.s.time += LOAN_DUE + 10;
    g.sim.ties.debtTick(a, true);
    expect(a.debt).toBeUndefined();
    expect(f.deeds!.at(-1)!.text).toMatch(/^Forgave/);
    expect(affinity(a, f.id)).toBeGreaterThan(0);
    // a lukewarm lender: either forgives or writes it off bitterly; seen across seeds, at least one sours
    let soured = false;
    for (let i = 0; i < 12 && !soured; i++) {
      b.debt = { to: e.id, gold: 80, lent: 80, t: g.now - LOAN_DUE - 1 };
      e.bonds = { [b.id]: 20 };
      b.bonds = { [e.id]: 20 };
      g.sim.ties.debtTick(b, true);
      expect(b.debt).toBeUndefined();
      soured = affinity(e, b.id) < 20;
    }
    expect(soured).toBe(true);
    expect(affinity(e, b.id)).toBe(2);
    // a lender leaving the realm cancels the debt
    a.debt = { to: f.id, gold: 10, lent: 10, t: g.now };
    f.quitAt = 0;
    f.online = false;
    f.toggleAt = 0;
    g.sim.update(0.01);
    expect(g.sim.byId(f.id)).toBeUndefined();
    expect(a.debt).toBeUndefined();
  });

  it('a rival challenges the player: decline is harmless, accept runs a contest', () => {
    const g = game();
    const [a] = pick(g, 1);
    a.gold = 1000;
    g.p.gold = 500;
    adjustBond(a, 'player', RIVAL - 10);
    const before = affinity(a, 'player');
    expect(g.sim.ties.offerPlayer(a, true)).toBe(true);
    expect(g.sim.ties.challenge!.wager).toBe(50);
    expect(agentProfile(g, a).challenge).toEqual({ offered: true, wager: 50 });
    expect(g.sim.ties.declineChallenge()).toBe(true);
    expect(g.sim.ties.challenge).toBeUndefined();
    expect(g.p.gold).toBe(500);
    expect(affinity(a, 'player')).toBe(before);
    // offers expire on their own
    g.sim.ties.offerPlayer(a, true);
    g.s.time += OFFER_TTL + 1;
    g.sim.ties.update();
    expect(g.sim.ties.challenge).toBeUndefined();
    // accepted: player out-hunts the rival and collects the wager
    g.sim.ties.offerPlayer(a, true);
    expect(g.sim.ties.acceptChallenge()).toBe(true);
    const total = purses(g);
    g.p.stats.kills += 5;
    a.kills += 2;
    expect(agentProfile(g, a).challenge).toMatchObject({ offered: false, you: 5, them: 2 });
    g.s.time += CONTEST_LEN + 1;
    g.sim.ties.update();
    expect(g.sim.ties.challenge).toBeUndefined();
    expect(g.p.gold).toBe(550);
    expect(a.gold).toBe(950);
    expect(purses(g)).toBe(total);
    expect(affinity(a, 'player')).toBeGreaterThan(before);
    expect(a.duels!.at(-1)).toMatchObject({ vs: 'player', res: -1, wager: 50 });
    // a poor player risks nothing
    g.p.gold = 5;
    g.sim.ties.offerPlayer(a, true);
    expect(g.sim.ties.challenge!.wager).toBe(0);
  });

  it('offline catch-up settles grudges and loans quietly and voids a running player contest', () => {
    const g = game();
    const ag = pick(g, 12);
    for (let i = 0; i < ag.length; i += 2) {
      adjustBond(ag[i], ag[i + 1].id, -50);
      adjustBond(ag[i + 1], ag[i].id, -50);
      ag[i].gold = ag[i + 1].gold = 800;
    }
    const [x] = ag;
    adjustBond(x, 'player', -40);
    g.p.gold = 300;
    g.sim.ties.offerPlayer(x, true);
    g.sim.ties.acceptChallenge();
    const chat: ChatMsg[] = [];
    g.on('chat', (m: ChatMsg) => chat.push(m));
    const goldBefore = g.p.gold;
    g.sim.catchUp(12 * 3600, { step: 900 });
    expect(g.sim.ties.challenge).toBeUndefined();
    expect(g.p.gold).toBe(goldBefore); // absence never costs the player
    expect(g.s.agents.some((a) => (a.duels ?? []).some((d) => d.vs !== 'player'))).toBe(true);
    expect(chat.filter((m) => m.kind !== 'system').map((m) => m.text)).toEqual([]); // adventurers stay silent offline
    for (const a of g.s.agents) {
      expect(Number.isFinite(a.gold)).toBe(true);
      if (a.debt) expect(g.sim.byId(a.debt.to)).toBeDefined();
    }
  });

  it('save/load round-trips ties and repairs damaged values', () => {
    const g = game();
    const [a, f, c] = pick(g, 3);
    a.debt = { to: f.id, gold: 42, lent: 60, t: g.now };
    a.duels = [{ t: g.now, vs: f.id, name: f.name, kind: 'spar', res: 1, wager: 12 }];
    a.duelAt = g.now + 100;
    adjustBond(c, 'player', -40);
    g.sim.ties.offerPlayer(c, true);
    const s2 = migrate(JSON.parse(JSON.stringify(g.s)));
    const a2 = s2.agents.find((x) => x.id === a.id)!;
    expect(a2.debt).toEqual(a.debt);
    expect(a2.duels).toEqual(a.duels);
    expect(s2.rivalry!.cur!.from).toBe(c.id);
    // damaged
    const raw = JSON.parse(JSON.stringify(g.s));
    const ra = raw.agents.find((x: any) => x.id === a.id);
    const rf = raw.agents.find((x: any) => x.id === f.id);
    ra.debt = { to: 'gone_forever', gold: 50, t: 0 };
    rf.debt = { to: a.id, gold: null, lent: 5, t: 1 };
    raw.agents.find((x: any) => x.id === c.id).debt = { to: a.id, gold: 9.2, lent: 'x', t: 1e15 };
    ra.duels = [null, { t: 'x' }, { t: 1, vs: 'p', name: 'Q', kind: 'spar', res: 1, wager: NaN }, ...Array(9).fill({ t: 2, vs: 'p', name: 'Q', kind: 'race', res: 0, wager: 0 })];
    rf.duels = 'oops';
    rf.duelAt = null;
    raw.rivalry.cur.from = 'nobody';
    const s3 = migrate(raw);
    const g3 = new Game(s3);
    const a3 = g3.sim.byId(a.id)!;
    expect(a3.debt).toBeUndefined();
    expect(g3.sim.byId(f.id)!.debt).toBeUndefined();
    const c3 = g3.sim.byId(c.id)!;
    expect(c3.debt).toEqual({ to: a.id, gold: 10, lent: 10, t: s3.time });
    expect(a3.duels!.length).toBe(5);
    expect(a3.duels!.every((d) => Number.isFinite(d.wager))).toBe(true);
    expect(g3.sim.byId(f.id)!.duels).toBeUndefined();
    expect(g3.sim.byId(f.id)!.duelAt).toBeUndefined();
    expect(s3.rivalry!.cur).toBeUndefined();
    // the repaired game still runs and renders profiles
    g3.sim.update(0.5);
    expect(agentProfile(g3, a3).duels.length).toBe(5);
    // a save from before ties existed loads fine
    const old = JSON.parse(JSON.stringify(g.s));
    delete old.rivalry;
    for (const x of old.agents) delete x.debt, delete x.duels, delete x.duelAt, delete x.loanAt;
    const s4 = migrate(old);
    expect(s4.rivalry).toBeUndefined();
    expect(new Game(s4).sim.ties.challenge).toBeUndefined();
  });
});
