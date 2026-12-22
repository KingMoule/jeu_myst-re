// S3.5a: a rival's contest and a friend's loan, one of each per player (docs/design/server-s3.md "Build plan S3.5" §1, §2). Staging:
// tests/s35-kit.ts. Texts come from src/data/bonds.ts, numbers from ties.ts and favors.ts: type neither.
import { describe, expect, it, vi } from 'vitest';
import type { RNG } from '../src/core/rng';
import { CONTEST_OFF, LOAN_GONE } from '../src/data/bonds';
import { charOf, type Actor } from '../src/game/actor';
import { GRUDGE } from '../src/game/bonds';
import { FAVOR_DUE, FAVOR_MIN } from '../src/game/favors';
import type { Game } from '../src/game/game';
import type { AgentState } from '../src/game/state';
import { CONTEST_LEN, OFFER_TTL } from '../src/game/ties';
import { as, fresh, heard, second } from './s33b-kit';
import { drift, inRealm, leave, purse, rejoin } from './s34-kit';
import { feels, upkeep } from './s35-kit';

/** Player `x` is challenged by this rival, without dice. */
const offered = (g: Game, x: Actor, w: AgentState) => as(g, x, () => g.sim.ties.offerPlayer(w, true));
const accepted = (g: Game, x: Actor) => as(g, x, () => g.sim.ties.acceptChallenge());
const score = (g: Game, x: Actor) => as(g, x, () => g.sim.ties.contestScore());

/** The sim's own choice: the die of a player's challenge falls, every other one misses. */
function simTick(g: Game, w: AgentState) {
  const r = (g.sim.ties as unknown as { r: RNG }).r;
  const spy = vi.spyOn(r, 'chance').mockImplementation((p) => p === 0.002);
  inRealm(g, () => g.sim.ties.tick(w));
  spy.mockRestore();
}

/** The adventurer leaves the realm. */
const depart = (g: Game, w: AgentState) => inRealm(g, () => (g.sim as unknown as { removeAgent(a: AgentState): void }).removeAgent(w));

/** Player `x`, short of gold, takes the loan this friend offers. */
function borrow(g: Game, x: Actor, f: AgentState) {
  purse(g, x, 5);
  return as(g, x, () => g.sim.ties.favors.offer(f, true) && g.sim.ties.favors.accept());
}
const repay = (g: Game, x: Actor) => as(g, x, () => g.sim.ties.favors.repay());

describe('S3.5a rival contests by player', () => {
  // The worked example: stage, leave, let the clock pass, rejoin, and look at both the document and what was said.
  it('a contest whose end passed while its player was away is called off as they join: told once, no gold moves', () => {
    const g = fresh();
    const b = second(g);
    purse(g, b, 500);
    const w = feels(g, 2, 4000, { [b.ref]: -30 });
    b.mine.rivalry = { next: 0, cur: { from: w.id, name: w.name, wager: 50, expires: g.now + 1, start: g.now, until: g.now + CONTEST_LEN, baseP: 0, baseA: w.kills } };
    const d0 = drift(g);
    const gone = leave(g, b);
    g.s.time += CONTEST_LEN + 5;
    const said = heard(g);
    const back = rejoin(g, gone);
    expect(back.mine.rivalry!.cur).toBeUndefined();
    expect(said.filter((m) => m.text === CONTEST_OFF(w.name))).toEqual([{ ref: back.ref, text: CONTEST_OFF(w.name) }]);
    expect([charOf(g, back).gold, w.gold]).toEqual([500, 4000]);
    expect(drift(g)).toBeCloseTo(d0, 6);
    const again = heard(g);
    rejoin(g, leave(g, back));
    expect(again.filter((m) => m.text === CONTEST_OFF(w.name))).toEqual([]);
  });

  it('a contest still running when its player comes back goes on with the same score, and pays its wager at its end', () => {
    const g = fresh();
    const b = second(g);
    purse(g, b, 500);
    const w = feels(g, 2, 4000, { [b.ref]: -30 });
    expect([offered(g, b, w), accepted(g, b)]).toEqual([true, true]);
    charOf(g, b).stats.kills += 3;
    w.kills += 1;
    const cur = { ...b.mine.rivalry!.cur! };
    expect(cur.wager).toBeGreaterThan(0);
    const before = score(g, b)!;
    expect(before).toMatchObject({ p: 3, a: 1 });
    const d0 = drift(g);
    const gone = leave(g, b);
    g.s.time += CONTEST_LEN / 3;
    const said = heard(g);
    const back = rejoin(g, gone);
    expect(back.mine.rivalry!.cur).toEqual(cur);
    const after = score(g, back)!;
    expect([after.p, after.a]).toEqual([before.p, before.a]);
    expect(after.left).toBeCloseTo(CONTEST_LEN - CONTEST_LEN / 3, 6);
    expect(said.filter((m) => m.text === CONTEST_OFF(w.name))).toEqual([]);
    upkeep(g, after.left - 10);
    expect(back.mine.rivalry!.cur).toEqual(cur);
    expect([charOf(g, back).gold, w.gold]).toEqual([500, 4000]);
    upkeep(g, 15);
    expect(back.mine.rivalry!.cur).toBeUndefined();
    expect([charOf(g, back).gold, w.gold]).toEqual([500 + cur.wager, 4000 - cur.wager]);
    expect(drift(g)).toBeCloseTo(d0, 6);
  });

  it('an offer that lapsed while its player was away is gone at the join, without a word', () => {
    const g = fresh();
    const b = second(g);
    purse(g, b, 500);
    const w = feels(g, 2, 4000, { [b.ref]: -30 });
    expect(offered(g, b, w)).toBe(true);
    expect(b.mine.rivalry!.cur).toMatchObject({ from: w.id });
    expect(b.mine.rivalry!.cur!.start).toBeUndefined();
    const d0 = drift(g);
    const gone = leave(g, b);
    g.s.time += OFFER_TTL + 5;
    const said = heard(g);
    const back = rejoin(g, gone);
    expect(back.mine.rivalry!.cur).toBeUndefined();
    expect(said).toEqual([]);
    expect([charOf(g, back).gold, w.gold]).toEqual([500, 4000]);
    expect(drift(g)).toBeCloseTo(d0, 6);
  });

  it('two players each run a contest with a rival of their own: each score counts its own kills, each wager moves between its own two purses', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    purse(g, a, 1000);
    purse(g, b, 500);
    const wa = feels(g, 2, 4000, { [a.ref]: -30 });
    const wb = feels(g, 3, 4000, { [b.ref]: -30 });
    expect([offered(g, a, wa), offered(g, b, wb), accepted(g, a), accepted(g, b)]).toEqual([true, true, true, true]);
    const [ca, cb] = [a, b].map((x) => ({ ...x.mine.rivalry!.cur! }));
    expect([ca.from, cb.from]).toEqual([wa.id, wb.id]);
    expect(ca.wager).toBeGreaterThan(0);
    expect(cb.wager).toBeGreaterThan(0);
    expect(ca.wager).not.toBe(cb.wager);
    charOf(g, a).stats.kills += 5;
    wa.kills += 2;
    charOf(g, b).stats.kills += 1;
    wb.kills += 4;
    expect(score(g, a)).toMatchObject({ p: 5, a: 2 });
    expect(score(g, b)).toMatchObject({ p: 1, a: 4 });
    const d0 = drift(g);
    upkeep(g, CONTEST_LEN + 5);
    expect([a.mine.rivalry!.cur, b.mine.rivalry!.cur]).toEqual([undefined, undefined]);
    expect([charOf(g, a).gold, wa.gold]).toEqual([1000 + ca.wager, 4000 - ca.wager]);
    expect([charOf(g, b).gold, wb.gold]).toEqual([500 - cb.wager, 4000 + cb.wager]);
    expect(drift(g)).toBeCloseTo(d0, 6);
  });

  it('an adventurer who loathes two players challenges the one it holds the coldest grudge against; at a tie, the one who joined first', () => {
    // whom the sim's die picks among the players, given what the adventurer thinks of the first and of the second
    const picks = (first: number, then: number) => {
      const g = fresh();
      const a = g.actor;
      const b = second(g);
      const w = feels(g, 2, 4000, { [a.ref]: first, [b.ref]: then });
      simTick(g, w);
      return [a, b].filter((x) => x.mine.rivalry?.cur?.from === w.id).map((x) => x.ref);
    };
    expect(picks(GRUDGE - 20, GRUDGE - 40)).toEqual(['p:Bryn']);
    expect(picks(GRUDGE - 40, GRUDGE - 20)).toEqual(['player']);
    expect(picks(GRUDGE - 30, GRUDGE - 30)).toEqual(['player']);
    expect(picks(GRUDGE, GRUDGE)).toEqual(['player']);
    // join order, not the acting player: the first one bears no grudge here, the two who joined after are tied
    const g = fresh();
    const b = second(g);
    const c = second(g, 'Cade');
    const w = feels(g, 2, 4000, { [g.actor.ref]: 0, [b.ref]: GRUDGE - 30, [c.ref]: GRUDGE - 30 });
    simTick(g, w);
    expect([g.actor, b, c].filter((x) => x.mine.rivalry?.cur).map((x) => x.ref)).toEqual([b.ref]);
  });

  it('a player with a contest already, or whose own rest is not over, or below the Stair, is passed over for the next coldest grudge', () => {
    // three players, the adventurer coldest to the second, then the third, then the first; `busy` of them can't be asked
    const picks = (why: 'contest' | 'rest' | 'below', busy: number) => {
      const g = fresh();
      const a = g.actor;
      const b = second(g);
      const c = second(g, 'Cade');
      const other = feels(g, 3, 4000, {});
      const w = feels(g, 2, 4000, { [a.ref]: GRUDGE - 10, [b.ref]: GRUDGE - 40, [c.ref]: GRUDGE - 25 });
      for (const x of [b, c].slice(0, busy))
        if (why === 'below') x.rt.delve = {} as NonNullable<typeof x.rt.delve>;
        else x.mine.rivalry = why === 'contest' ? { next: 0, cur: { from: other.id, name: other.name, wager: 0, expires: g.now + OFFER_TTL } } : { next: g.now + 60 };
      simTick(g, w);
      return [a, b, c].filter((x) => x.mine.rivalry?.cur?.from === w.id).map((x) => x.ref);
    };
    for (const why of ['contest', 'rest', 'below'] as const) {
      expect(picks(why, 0)).toEqual(['p:Bryn']);
      expect(picks(why, 1)).toEqual(['p:Cade']);
      expect(picks(why, 2)).toEqual(['player']);
    }
  });

  it('the rival leaving the realm calls off the contest of every player in the game, and moves no gold', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    purse(g, a, 1000);
    purse(g, b, 500);
    const w = feels(g, 2, 4000, { [a.ref]: -30, [b.ref]: -30 });
    for (const x of [a, b]) {
      w.duelAt = undefined;
      expect([offered(g, x, w), accepted(g, x)]).toEqual([true, true]);
      expect(x.mine.rivalry!.cur).toMatchObject({ from: w.id });
    }
    const d0 = drift(g);
    depart(g, w);
    expect(g.sim.byId(w.id)).toBeUndefined();
    expect([a.mine.rivalry!.cur, b.mine.rivalry!.cur]).toEqual([undefined, undefined]);
    expect([charOf(g, a).gold, charOf(g, b).gold]).toEqual([1000, 500]);
    expect(drift(g)).toBeCloseTo(d0, 6);
    upkeep(g, CONTEST_LEN + 5);
    expect([charOf(g, a).gold, charOf(g, b).gold]).toEqual([1000, 500]);
    expect(drift(g)).toBeCloseTo(d0, 6);
  });

  it('a catch-up calls off every player\'s contest that ended in it and lapses their offers: no gold moves, no due clock runs', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    purse(g, a, 1000);
    purse(g, b, 500);
    const [wa, wb] = [feels(g, 2, 4000, { [a.ref]: -30 }), feels(g, 3, 4000, { [b.ref]: -30 })];
    expect([offered(g, a, wa), offered(g, b, wb), accepted(g, b)]).toEqual([true, true, true]);
    wb.kills += 5; // b is losing
    const f = feels(g, 4, 4000, { [b.ref]: FAVOR_MIN });
    expect(borrow(g, b, f)).toBe(true);
    upkeep(g, 10);
    const left = b.mine.favor!.cur!.left;
    const d0 = drift(g);
    const gold = charOf(g, b).gold;
    g.s.time += CONTEST_LEN + OFFER_TTL;
    inRealm(g, () => g.sim.ties.coarseStep());
    expect([a.mine.rivalry!.cur, b.mine.rivalry!.cur]).toEqual([undefined, undefined]);
    upkeep(g, 5);
    expect(b.mine.favor!.cur!.left).toBe(left);
    expect([charOf(g, a).gold, charOf(g, b).gold, wb.gold]).toEqual([1000, gold, 4000]);
    expect(drift(g)).toBeCloseTo(d0, 6);
  });

  it('the whisper of a challenge is said to the challenged player only, and to nobody when they leave before it is spoken', () => {
    const whispers = (leaves: boolean) => {
      const g = fresh();
      const b = second(g);
      const w = feels(g, 2, 4000, { [b.ref]: -30 });
      const out: string[] = [];
      g.on('chat', (m: { from: string; kind: string }) => m.kind === 'whisper' && m.from === w.name && out.push(g.actor.ref));
      expect(offered(g, b, w)).toBe(true);
      expect(out).toEqual([]); // still to be spoken
      if (leaves) leave(g, b);
      for (let i = 0; i < 30; i++) g.update(0.1);
      return out;
    };
    expect(whispers(false)).toEqual(['p:Bryn']);
    expect(whispers(true)).toEqual([]);
  });
});

describe('S3.5a loans by player', () => {
  it('two players short of gold each get a loan of their own; repaying one leaves the other untouched', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    purse(g, a, 5);
    purse(g, b, 5);
    const bonds = { [a.ref]: FAVOR_MIN, [b.ref]: FAVOR_MIN };
    const [fa, fb] = [feels(g, 2, 4000, bonds), feels(g, 3, 4000, bonds)];
    expect([fa, fb].map((f) => inRealm(g, () => g.sim.ties.favors.maybeOffer(f, true)))).toEqual([true, true]);
    expect([a.mine.favor!.cur!.from, b.mine.favor!.cur!.from]).toEqual([fa.id, fb.id]);
    expect([a, b].map((x) => as(g, x, () => g.sim.ties.favors.accept()))).toEqual([true, true]);
    const lent = a.mine.favor!.cur!.gold;
    const other = { ...b.mine.favor!.cur! };
    expect([charOf(g, a).gold, charOf(g, b).gold]).toEqual([5 + lent, 5 + other.gold]);
    expect(repay(g, a)).toBe(lent);
    expect(a.mine.favor!.cur).toBeUndefined();
    expect([charOf(g, a).gold, fa.gold]).toEqual([5, 4000]);
    expect(b.mine.favor!.cur).toEqual(other);
    expect([charOf(g, b).gold, fb.gold]).toEqual([5 + other.gold, 4000 - other.gold]);
  });

  it('the due clock stands still while the borrower is out of the game: the time left at the join is the time left when they left', () => {
    const g = fresh();
    const b = second(g);
    const f = feels(g, 2, 4000, { [b.ref]: FAVOR_MIN });
    expect(borrow(g, b, f)).toBe(true);
    upkeep(g, 100);
    const left = b.mine.favor!.cur!.left!;
    expect(left).toBeCloseTo(FAVOR_DUE - 100, 6);
    const gone = leave(g, b);
    upkeep(g, FAVOR_DUE);
    g.s.time += FAVOR_DUE;
    const back = rejoin(g, gone);
    expect(back.mine.favor!.cur!.left).toBe(left);
    upkeep(g, 10); // the first upkeep back only starts their clock again
    expect(back.mine.favor!.cur!.left).toBeCloseTo(left - 5, 6);
    expect(back.mine.favor!.cur!.late).toBeUndefined();
  });

  it('a lender who left the realm while the borrower was away: at the first upkeep after the join the debt is forgotten, told once', () => {
    const g = fresh();
    const b = second(g);
    const f = feels(g, 2, 4000, { [b.ref]: FAVOR_MIN });
    expect(borrow(g, b, f)).toBe(true);
    const owed = b.mine.favor!.cur!.gold;
    const gone = leave(g, b);
    depart(g, f);
    const said = heard(g);
    const told = () => said.filter((m) => m.text === LOAN_GONE(f.name, owed));
    const back = rejoin(g, gone);
    expect(told()).toEqual([]);
    upkeep(g, 5);
    expect(back.mine.favor!.cur).toBeUndefined();
    expect(told()).toEqual([{ ref: back.ref, text: LOAN_GONE(f.name, owed) }]);
    expect(charOf(g, back).gold).toBe(5 + owed);
    upkeep(g, 30);
    const later = rejoin(g, leave(g, back));
    upkeep(g, 30);
    expect(told()).toHaveLength(1);
    expect(later.mine.favor!.cur).toBeUndefined();
  });

  it('an adventurer fond of the second player only makes the offer to them, never to the first', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    purse(g, a, 5);
    purse(g, b, 5);
    const f = feels(g, 2, 4000, { [a.ref]: FAVOR_MIN - 1, [b.ref]: FAVOR_MIN });
    const offers = () => inRealm(g, () => g.sim.ties.favors.maybeOffer(f, true));
    const said = heard(g);
    for (let i = 0; i < 3; i++) {
      expect(offers()).toBe(true);
      expect(b.mine.favor!.cur).toMatchObject({ from: f.id });
      expect(a.mine.favor?.cur).toBeUndefined();
      expect(offers()).toBe(false); // theirs is still open: it does not pass to the first
      expect(a.mine.favor?.cur).toBeUndefined();
      expect(as(g, b, () => g.sim.ties.favors.decline())).toBe(true);
    }
    expect(said.length).toBeGreaterThan(0);
    expect(said.filter((m) => m.ref !== b.ref)).toEqual([]);
    purse(g, b, 4000); // the second is no longer short
    expect(offers()).toBe(false);
    leave(g, b);
    expect(offers()).toBe(false);
    expect(a.mine.favor?.cur).toBeUndefined();
  });

  it('accepting and repaying as either player keeps the realm\'s coin against its ledger', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    purse(g, a, 5);
    purse(g, b, 5);
    const [fa, fb] = [feels(g, 2, 4000, { [a.ref]: FAVOR_MIN }), feels(g, 3, 4000, { [b.ref]: FAVOR_MIN })];
    expect([as(g, a, () => g.sim.ties.favors.offer(fa, true)), as(g, b, () => g.sim.ties.favors.offer(fb, true))]).toEqual([true, true]);
    const d0 = drift(g);
    for (const x of [a, b]) {
      expect(as(g, x, () => g.sim.ties.favors.accept())).toBe(true);
      expect(drift(g)).toBeCloseTo(d0, 6);
    }
    const [la, lb] = [a.mine.favor!.cur!.gold, b.mine.favor!.cur!.gold];
    expect(repay(g, a)).toBe(la);
    expect(drift(g)).toBeCloseTo(d0, 6);
    // the second repays in two parts (each purse staged is new coin: the drift is read again)
    purse(g, b, lb - 10);
    const d1 = drift(g);
    expect(repay(g, b)).toBe(lb - 10);
    expect(b.mine.favor!.cur!.gold).toBe(10);
    expect(drift(g)).toBeCloseTo(d1, 6);
    purse(g, b, 100);
    const d2 = drift(g);
    expect(repay(g, b)).toBe(10);
    expect(b.mine.favor!.cur).toBeUndefined();
    expect(drift(g)).toBeCloseTo(d2, 6);
    expect([fa.gold, fb.gold]).toEqual([4000, 4000]);
  });
});
