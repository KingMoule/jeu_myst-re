// S3.5a: the works, contests, loans and festivals in realm phases with a keeper (docs/design/server-s3.md "Build plan S3.5" §1): nothing
// reads a player by accident. Pattern: tests/s34c-keeper.test.ts (its `watch`).
import { describe, expect, it } from 'vitest';
import { COURSE_NAMES, WORK } from '../src/data/works';
import { KEEPER_REF, charOf, type Actor } from '../src/game/actor';
import { GRUDGE, adjustBond, affinity } from '../src/game/bonds';
import { FAVOR_DUE, FAVOR_FORGIVE, FAVOR_MIN } from '../src/game/favors';
import { FEST_GOAL, FEST_MIN, keepsakesFree } from '../src/game/seasons';
import { CONTEST_LEN } from '../src/game/ties';
import { agentLay, ensureWorks, laidOn } from '../src/game/works';
import type { Game } from '../src/game/game';
import { as, heard, withKeeper } from './s33b-kit';
import { drift, inRealm, leave, purse, rejoin, stock } from './s34-kit';
import { WAY, closeFest, feels, offers, openFest, upkeep } from './s35-kit';

/** A stack that runs through one of the step's files. */
const CODE = /game[\\/](works|ties|favors|seasons|mail)\.ts/;

/** `fn` with every stray read from those files collected (whole stacks). */
function watch(g: Game, fn: () => void): string[] {
  const bad: string[] = [];
  g.onStray = () => {
    const st = new Error().stack ?? '';
    if (CODE.test(st)) bad.push(st);
  };
  const limit = Error.stackTraceLimit;
  Error.stackTraceLimit = 60;
  try {
    fn();
    return bad;
  } finally {
    Error.stackTraceLimit = limit;
    g.onStray = null;
  }
}

/** Every toast from now on, with the ref of the player it was shown to. */
function toasted(g: Game): { ref: string; text: string }[] {
  const out: { ref: string; text: string }[] = [];
  g.on('toast', (text: string) => out.push({ ref: g.actor.ref, text }));
  return out;
}

/** Every adventurer online for good (a new game starts with none). */
function allOnline(g: Game) {
  for (const w of g.s.agents) Object.assign(w, { online: true, hp: Math.max(1, w.hp), toggleAt: g.now + 9e7, quitAt: g.now + 9e8 });
}

/** Each adventurer likes or loathes one of the two players, so that both have rivals and friends; both short of gold. */
function opinions(g: Game, a: Actor, b: Actor) {
  allOnline(g);
  g.sim.agents.forEach((w, i) => adjustBond(w, i % 2 ? a.ref : b.ref, i % 4 < 2 ? -40 : 45));
  purse(g, a, 5);
  purse(g, b, 5);
}

/** The sim's own hook of the rivals and friends, forty times round the adventurers online, in realm phases. */
function ticks(g: Game) {
  for (let n = 0; n < 40; n++) inRealm(g, () => g.sim.agents.forEach((w) => w.online && g.sim.ties.tick(w)));
}

/**
 * Two players and 1200 updates, with on the way: a contest and a loan each, the loans let go, a course finished by an
 * adventurer, and a whole festival that `b` is away for the end of.
 */
function longRun() {
  const s = withKeeper();
  const { g, a, b, k } = s;
  const keeper = () => JSON.stringify([charOf(g, k).gold, charOf(g, k).inv]);
  const keeperAtStart = keeper();
  opinions(g, a, b);
  const def = WORK[WAY];
  ensureWorks(g.s).laid[WAY] = def.courses[0] - 2;
  const mason = g.s.agents[0];
  mason.bag[def.block] = 20;
  const d0 = drift(g);
  const seen = {
    contests: [] as boolean[],
    loans: [] as boolean[],
    lent: [] as boolean[],
    ended: [] as boolean[],
    letGo: [] as boolean[],
    laid: 0,
    fest: undefined as { ok?: boolean; done?: boolean } | undefined,
    kept: 0,
    back: b,
  };
  const bad = watch(g, () => {
    ticks(g);
    for (const x of [a, b]) {
      // (an offer the sim's dice did not make is made here, as in tests/s35-ties.test.ts)
      if (!x.mine.rivalry?.cur) {
        const rival = g.s.agents.find((w) => w.online && affinity(w, x.ref) <= GRUDGE)!;
        as(g, x, () => g.sim.ties.offerPlayer(rival, true));
      }
      if (!x.mine.favor?.cur) {
        const friend = g.s.agents.find((w) => w.online && affinity(w, x.ref) >= FAVOR_MIN && !w.debt)!;
        inRealm(g, () => g.sim.ties.favors.maybeOffer(friend, true));
      }
      seen.contests.push(as(g, x, () => g.sim.ties.acceptChallenge()));
      seen.loans.push(as(g, x, () => g.sim.ties.favors.accept()));
      seen.lent.push(!!x.mine.favor?.cur?.accepted);
    }
    let gone: ReturnType<typeof leave> | undefined;
    for (let i = 0; i < 1200; i++) {
      if (i === 200) {
        upkeep(g, FAVOR_DUE + FAVOR_FORGIVE + 10);
        for (const x of [a, b]) {
          seen.ended.push(!x.mine.rivalry!.cur);
          seen.letGo.push(!x.mine.favor!.cur);
        }
      }
      if (i === 400) seen.laid = inRealm(g, () => agentLay(g, mason, def.block, 10, null));
      if (i === 500) openFest(g);
      if (i === 600) {
        offers(g, a, FEST_GOAL);
        offers(g, b, FEST_MIN);
        gone = leave(g, b);
      }
      if (i === 700) {
        closeFest(g);
        seen.fest = { ok: g.s.season!.fest!.ok, done: g.s.season!.fest!.done };
      }
      if (i === 900) {
        seen.back = rejoin(g, gone!);
        seen.back.rt.invuln = 1e9;
        seen.kept = keepsakesFree(seen.back.mine);
      }
      g.update(0.1);
    }
  });
  return { ...s, ...seen, d0, bad, keeperAtStart, keeperAtEnd: keeper() };
}

describe('S3.5a realm phases with a keeper', () => {
  // The worked example: one realm act under `watch`, its effect, no stray, nothing in the keeper's own world.
  it('an adventurer\'s blocks go up in a realm phase without a player being read', () => {
    const { g, k } = withKeeper();
    const w = g.s.agents[0];
    stock(w, 0, { blk_field: 20 });
    let laid = 0;
    const bad = watch(g, () => inRealm(g, () => void (laid = agentLay(g, w, 'blk_field', 10, null))));
    expect(laid).toBeGreaterThan(0);
    expect(laidOn(g.s, WAY)).toBe(laid);
    expect(bad).toEqual([]);
    expect(k.mine).toEqual({});
  });

  it('an adventurer finishing a course: both players told once, the keeper nothing, no stray read', () => {
    const { g, a, b, k } = withKeeper();
    const w = g.s.agents[0];
    const def = WORK[WAY];
    ensureWorks(g.s).laid[WAY] = def.courses[0] - 2;
    stock(w, 0, { [def.block]: 20 });
    const said = heard(g);
    const before = [a.rt.stats, b.rt.stats];
    const keeper = () => JSON.stringify([charOf(g, k).gold, charOf(g, k).inv]);
    const kept = keeper();
    const bad = watch(g, () => void inRealm(g, () => agentLay(g, w, def.block, 10, () => {})));
    expect(laidOn(g.s, WAY)).toBeGreaterThanOrEqual(def.courses[0]);
    const told = said.filter((l) => l.text.includes(def.name));
    expect(told.map((l) => l.ref)).toEqual([a.ref, b.ref]);
    for (const l of told) {
      expect(l.text).toContain(`${def.name}'s ${COURSE_NAMES[0]}`);
      expect(l.text).toContain(def.effect.replace('{v}', String(def.values[0])));
    }
    // (the course counts for both: their stats were made again)
    expect(a.rt.stats).not.toBe(before[0]);
    expect(b.rt.stats).not.toBe(before[1]);
    expect(said.filter((l) => l.ref === KEEPER_REF)).toEqual([]);
    expect(keeper()).toBe(kept);
    expect(k.mine).toEqual({});
    expect(bad).toEqual([]);
  });

  it('ties.tick for every adventurer online, with rivals and friends of both players: offers land in the players\' own worlds, no stray read', () => {
    const { g, a, b, k } = withKeeper();
    opinions(g, a, b);
    const shown = toasted(g);
    const bad = watch(g, () => ticks(g));
    expect(b.mine).not.toBe(g.s);
    for (const x of [a, b]) {
      const contest = x.mine.rivalry!.cur!;
      const loan = x.mine.favor!.cur!;
      const rival = g.sim.byId(contest.from)!;
      const friend = g.sim.byId(loan.from)!;
      expect(affinity(rival, x.ref)).toBeLessThanOrEqual(GRUDGE);
      expect(affinity(friend, x.ref)).toBeGreaterThanOrEqual(FAVOR_MIN);
      const mineShown = shown.filter((l) => l.ref === x.ref).map((l) => l.text);
      expect(mineShown).toHaveLength(2);
      expect(mineShown.some((t) => t.startsWith(`${rival.name} `))).toBe(true);
      expect(mineShown.some((t) => t.startsWith(`${friend.name} `) && t.includes(`${loan.gold}g`))).toBe(true);
    }
    expect(b.mine.rivalry).not.toBe(g.s.rivalry);
    expect(b.mine.favor).not.toBe(g.s.favor);
    expect(shown.filter((l) => l.ref === KEEPER_REF)).toEqual([]);
    expect(k.mine).toEqual({});
    expect(bad).toEqual([]);
  });

  it('ties.update through a contest won, one lost, a loan late and one let go: no stray read, coin drift 0', () => {
    const { g, a, b, k } = withKeeper();
    purse(g, a, 5);
    purse(g, b, 5);
    // a friend and a rival each, none of them anything to the other player
    const fa = feels(g, 2, 2000, { [a.ref]: 45, [b.ref]: 0 });
    const fb = feels(g, 3, 2000, { [a.ref]: 0, [b.ref]: 45 });
    const ra = feels(g, 4, 2000, { [a.ref]: -50, [b.ref]: 0 });
    const rb = feels(g, 5, 2000, { [a.ref]: 0, [b.ref]: -50 });
    const d0 = drift(g);
    const bad = watch(g, () => {
      for (const [x, friend, rival] of [[a, fa, ra], [b, fb, rb]] as const) {
        expect(inRealm(g, () => g.sim.ties.favors.maybeOffer(friend, true))).toBe(true);
        expect(as(g, x, () => g.sim.ties.favors.accept())).toBe(true);
        // (the loan first: the wager comes out of it)
        expect(as(g, x, () => g.sim.ties.offerPlayer(rival, true))).toBe(true);
        expect(as(g, x, () => g.sim.ties.acceptChallenge())).toBe(true);
      }
      const wagers = [a.mine.rivalry!.cur!.wager, b.mine.rivalry!.cur!.wager];
      for (const wager of wagers) expect(wager).toBeGreaterThan(0);
      const gold = [charOf(g, a).gold, charOf(g, b).gold];
      // a out-hunts their rival, b's rival out-hunts them
      charOf(g, a).stats.kills += 3;
      rb.kills += 3;
      upkeep(g, CONTEST_LEN + 5);
      expect(a.mine.rivalry!.cur).toBeUndefined();
      expect(b.mine.rivalry!.cur).toBeUndefined();
      expect([charOf(g, a).gold, charOf(g, b).gold]).toEqual([gold[0] + wagers[0], gold[1] - wagers[1]]);
      expect([ra.gold, rb.gold]).toEqual([2000 - wagers[0], 2000 + wagers[1]]);
      expect(ra.duels!.at(-1)).toMatchObject({ vs: a.ref, res: -1, wager: wagers[0] });
      expect(rb.duels!.at(-1)).toMatchObject({ vs: b.ref, res: 1, wager: wagers[1] });

      upkeep(g, FAVOR_DUE - CONTEST_LEN);
      expect([a.mine.favor!.cur!.late, b.mine.favor!.cur!.late]).toEqual([true, true]);
      // a pays up, late; b never does
      const owed = a.mine.favor!.cur!.gold;
      expect(as(g, a, () => g.sim.ties.favors.repay())).toBe(owed);
      expect(a.mine.favor!.cur).toBeUndefined();
      expect(a.mine.favor!.lateCount).toBe(1);
      const kept = charOf(g, b).gold;
      upkeep(g, FAVOR_FORGIVE + 10);
      expect(b.mine.favor!.cur).toBeUndefined();
      expect(b.mine.favor!.lateCount ?? 0).toBe(0);
      expect(charOf(g, b).gold).toBe(kept);
    });
    expect(Math.abs(drift(g) - d0)).toBeLessThan(1e-6);
    expect(k.mine).toEqual({});
    expect(bad).toEqual([]);
  });

  it('a season\'s turn, its festival opened, met and closed live: no stray read, each player toasted once', () => {
    const { g, a, b, k } = withKeeper();
    allOnline(g);
    const shown = toasted(g);
    let def!: ReturnType<typeof openFest>;
    const bad = watch(g, () => {
      def = openFest(g);
      offers(g, a, FEST_GOAL);
      offers(g, b, FEST_MIN);
      closeFest(g);
    });
    expect(g.s.season!.fest).toMatchObject({ done: true, ok: true });
    for (const x of [a, b]) {
      const mineShown = shown.filter((l) => l.ref === x.ref).map((l) => l.text);
      // the turn once; the opening and the goal, once each
      expect(mineShown.filter((t) => t.includes(def.name))).toHaveLength(1);
      const fest = mineShown.filter((t) => t.includes(def.fest.name));
      expect(fest).toHaveLength(2);
      expect(new Set(fest).size).toBe(2);
    }
    expect(shown.filter((l) => l.ref === KEEPER_REF)).toEqual([]);
    expect(k.mine).toEqual({});
    expect(bad).toEqual([]);
  });

  it('1200 updates of 0.1 s with two players: no stray read from the five files, the keeper\'s world stays empty', () => {
    const r = longRun();
    // the staging held: a contest and a loan each, both loans let go, a course finished, a festival met with b away at its end
    expect(r.contests).toEqual([true, true]);
    expect(r.loans).toEqual([true, true]);
    expect(r.lent).toEqual([true, true]);
    expect(r.ended).toEqual([true, true]);
    expect(r.letGo).toEqual([true, true]);
    expect(r.laid).toBeGreaterThan(0);
    expect(laidOn(r.g.s, WAY)).toBeGreaterThanOrEqual(WORK[WAY].courses[0]);
    expect(r.fest).toEqual({ done: true, ok: true });
    expect(r.back).not.toBe(r.b);
    expect(r.kept).toBe(1);
    // the hook did run (the keeper's realm phases do read the acting player elsewhere), and none came from the five
    expect(r.g.strayP).toBeGreaterThan(0);
    expect(r.bad[0] ?? '').toBe('');
    expect(r.bad).toEqual([]);
    expect(r.k.mine).toEqual({});
    expect(r.keeperAtEnd).toBe(r.keeperAtStart);
    expect(Math.abs(drift(r.g) - r.d0)).toBeLessThan(1e-6);
  }, 120000);
});
