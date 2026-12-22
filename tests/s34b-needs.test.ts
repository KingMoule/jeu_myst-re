// S3.4b: adventurers' needs and quest roles' needs with several players (docs/design/server-s3.md "Build plan S3.4b" §3
// "Needs"). Worked example: tests/s34b-board.test.ts, first test.
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { charOf, type Actor } from '../src/game/actor';
import type { Game } from '../src/game/game';
import { countMat } from '../src/game/inventory';
import {
  PLAYER_BOND,
  RAISE_EVERY,
  agentFill,
  needPay,
  needsTick,
  playerFill,
  playerPay,
  postRoleNeed,
  roleNeed,
  sanitizeNeeds,
  withdrawRoleNeed,
  type Need,
} from '../src/game/needs';
import { STAND_IN, accept, dropOrphanNeeds, markerSpec, pinQuest, tickQuests } from '../src/game/quests';
import { GOAL_ORDER } from '../src/game/goals';
import { xpForLevel } from '../src/data/skills';
import type { AgentState } from '../src/game/state';
import { as, fresh, second } from './s33b-kit';
import { drift, inRealm, leave, purse, rejoin } from './s34-kit';
import { pin } from './s34b-kit';

/** Quest "q" (or `quest`) of player `x`: adventurer `w` pins 4 hides for it. */
function roleOf(g: Game, x: Actor, w: AgentState, quest = 'q'): Need {
  w.gold = 5000;
  return as(g, x, () => postRoleNeed(g, w, quest, 'hide', 4, 'the drums'))!;
}

const board = (g: Game) => g.s.contracts.needs!;
const up = (g: Game, n: Need) => board(g).open.some((x) => x.id === n.id);
const hides = (g: Game, x: Actor) => countMat(charOf(g, x).inv, 'hide');
const bond = (w: AgentState, ref: string) => w.bonds?.[ref] ?? 0;

describe('S3.4b needs', () => {
  it('one need, two players: b fills it first and is paid playerPay(n) from the poster\'s purse, the hides are in the poster\'s bag; a then gets "gone" and keeps their hides; coin drift 0 and no new ledger line', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const w = g.s.agents[0];
    // old enough that an adventurer would get more than a player does
    const n = pin(g, w, { postedAt: g.now - 20 * RAISE_EVERY });
    purse(g, a, 0, { hide: 5 });
    purse(g, b, 0, { hide: 5 });
    const pay = playerPay(n, g.now);
    expect(pay).toBeLessThan(needPay(n, g.now));
    const bag = w.bag.hide ?? 0;
    const ledger = structuredClone(g.s.ledger);
    const d0 = drift(g);

    expect(as(g, b, () => playerFill(g, n.id))).toBe('ok');
    expect(charOf(g, b).gold).toBe(pay);
    expect(w.gold).toBe(5000 - pay);
    expect(w.bag.hide).toBe(bag + 5);
    expect(hides(g, b)).toBe(0);

    expect(as(g, a, () => playerFill(g, n.id))).toBe('gone');
    expect(hides(g, a)).toBe(5);
    expect(charOf(g, a).gold).toBe(0);
    expect(w.gold).toBe(5000 - pay);
    expect(w.bag.hide).toBe(bag + 5);
    expect(drift(g) - d0).toBeCloseTo(0, 6);
    expect(g.s.ledger).toEqual(ledger);
  });

  it('the log names who filled it: you is "p:Bryn" and by "Bryn" for b\'s, you is true and by "Wick" for the solo player\'s, no key you on an adventurer\'s (agentFill); the poster\'s bond moved by PLAYER_BOND toward the filler\'s ref only', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const [w1, w2, w3, c] = g.s.agents;
    const n1 = pin(g, w1);
    const n2 = pin(g, w2);
    const n3 = pin(g, w3);
    purse(g, a, 0, { hide: 5 });
    purse(g, b, 0, { hide: 5 });
    const was = [w1, w2, w3].map((w) => ({ a: bond(w, a.ref), b: bond(w, b.ref) }));

    expect(as(g, b, () => playerFill(g, n1.id))).toBe('ok');
    expect(board(g).log[0].you).toBe('p:Bryn');
    expect(board(g).log[0].by).toBe('Bryn');
    expect(bond(w1, b.ref) - was[0].b).toBe(PLAYER_BOND);
    expect(bond(w1, a.ref)).toBe(was[0].a);

    expect(as(g, a, () => playerFill(g, n2.id))).toBe('ok');
    expect(board(g).log[0].you).toBe(true);
    expect(board(g).log[0].by).toBe('Wick');
    expect(bond(w2, a.ref) - was[1].a).toBe(PLAYER_BOND);
    expect(bond(w2, b.ref)).toBe(was[1].b);

    // one adventurer online, holding enough (a crafter keeps as much again for themself)
    for (const x of g.s.agents) x.online = false;
    c.online = true;
    c.bag.hide = 10;
    expect(inRealm(g, () => agentFill(g, new RNG(5), n3, false))).toBe(true);
    expect(board(g).log[0].by).toBe(c.name);
    expect('you' in board(g).log[0]).toBe(false);
    expect(bond(w3, a.ref)).toBe(was[2].a);
    expect(bond(w3, b.ref)).toBe(was[2].b);
  });

  it('a poster who cannot pay: b gets "gone", keeps the goods, the notice is down and gone counts one', () => {
    const g = fresh();
    const b = second(g);
    const w = g.s.agents[0];
    const n = pin(g, w);
    w.gold = playerPay(n, g.now) - 1;
    const left = w.gold;
    const bag = w.bag.hide ?? 0;
    purse(g, b, 0, { hide: 5 });
    const gone = board(g).gone;

    expect(as(g, b, () => playerFill(g, n.id))).toBe('gone');
    expect(hides(g, b)).toBe(5);
    expect(charOf(g, b).gold).toBe(0);
    expect(w.gold).toBe(left);
    expect(w.bag.hide ?? 0).toBe(bag);
    expect(up(g, n)).toBe(false);
    expect(board(g).gone).toBe(gone + 1);
  });

  it('the same quest for two players: postRoleNeed as a and as b for quest "q" with two adventurers; roleNeed(g.s, "q", ref) finds each one\'s own (the solo one has no key to, the other to = "p:Bryn"); a filling b\'s gets "gone"; withdrawRoleNeed as b takes b\'s down and leaves a\'s', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const [w1, w2] = g.s.agents;
    const na = roleOf(g, a, w1);
    const nb = roleOf(g, b, w2);

    expect(roleNeed(g.s, 'q', a.ref)).toBe(na);
    expect(roleNeed(g.s, 'q', b.ref)).toBe(nb);
    expect(na.by).toBe(w1.id);
    expect(nb.by).toBe(w2.id);
    expect('to' in na).toBe(false);
    expect(nb.to).toBe('p:Bryn');

    purse(g, a, 0, { hide: 4 });
    expect(as(g, a, () => playerFill(g, nb.id))).toBe('gone');
    expect(hides(g, a)).toBe(4);
    expect(charOf(g, a).gold).toBe(0);
    expect(w2.gold).toBe(5000);
    expect(up(g, nb)).toBe(true);

    expect(as(g, b, () => withdrawRoleNeed(g, 'q'))).toBe(true);
    expect(up(g, nb)).toBe(false);
    expect(up(g, na)).toBe(true);
    expect(roleNeed(g.s, 'q', a.ref)).toBe(na);
    expect(roleNeed(g.s, 'q', b.ref)).toBeUndefined();
  });

  it('dropOrphanNeeds as b (who has no such quest) takes b\'s own orphan down and never a\'s; as a (no such quest either) takes a\'s', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const [w1, w2] = g.s.agents;
    const na = roleOf(g, a, w1);
    const nb = roleOf(g, b, w2);
    expect(charOf(g, a).quests?.a.q).toBeUndefined();
    expect(charOf(g, b).quests?.a.q).toBeUndefined();

    as(g, b, () => dropOrphanNeeds(g));
    expect(up(g, nb)).toBe(false);
    expect(up(g, na)).toBe(true);
    // nothing of b's is left: a second look still leaves a's alone
    as(g, b, () => dropOrphanNeeds(g));
    expect(up(g, na)).toBe(true);

    as(g, a, () => dropOrphanNeeds(g));
    expect(up(g, na)).toBe(false);
  });

  it('an absent player\'s role need: while b is in the game needsTick keeps it past expiresAt; after b leaves it stays until expiresAt, then comes down and counts expired; its poster keeps their gold', () => {
    const g = fresh();
    const b = second(g);
    const [w1, w2] = g.s.agents;
    const tick = () => inRealm(g, () => needsTick(g, 5, false, new RNG(5)));
    const first = roleOf(g, b, w1);
    g.s.time += 1000;
    const later = roleOf(g, b, w2, 'r');

    g.s.time = first.expiresAt + 1;
    tick();
    expect(up(g, first)).toBe(true);
    expect(up(g, later)).toBe(true);

    leave(g, b);
    const expired = board(g).expired;
    // the one already past its time comes down now, the other has time left
    tick();
    expect(up(g, first)).toBe(false);
    expect(up(g, later)).toBe(true);
    expect(board(g).expired).toBe(expired + 1);

    g.s.time = later.expiresAt - 1;
    tick();
    expect(up(g, later)).toBe(true);
    expect(board(g).expired).toBe(expired + 1);

    g.s.time = later.expiresAt;
    tick();
    expect(up(g, later)).toBe(false);
    expect(board(g).expired).toBe(expired + 2);
    expect(w1.gold).toBe(5000);
    expect(w2.gold).toBe(5000);
  });

  it('sanitizeNeeds on a saved board keeps two role needs of the same quest with different to, drops a second one with the same quest and to, and deletes a to that is not a player\'s ref or that sits on an ordinary need', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const [w1, w2, w3] = g.s.agents;
    const na = roleOf(g, a, w1);
    const nb = roleOf(g, b, w2);
    const plain = pin(g, w3);
    const raw = { contracts: { needs: JSON.parse(JSON.stringify(board(g))) } };
    const open = raw.contracts.needs.open as Need[];
    open.find((n) => n.id === plain.id)!.to = b.ref;
    open.push({ ...na, id: 100 }, { ...nb, id: 101 }, { ...na, id: 102, q: 'r', to: w1.id });

    sanitizeNeeds(raw);
    const kept = raw.contracts.needs.open as Need[];
    const by = (id: number) => kept.find((n) => n.id === id)!;
    expect(kept.map((n) => n.id)).toEqual([na.id, nb.id, plain.id, 102]);
    expect(by(na.id).q).toBe('q');
    expect('to' in by(na.id)).toBe(false);
    expect(by(nb.id).q).toBe('q');
    expect(by(nb.id).to).toBe('p:Bryn');
    expect(by(102).q).toBe('r');
    expect('to' in by(102)).toBe(false);
    expect('to' in by(plain.id)).toBe(false);
  });

  // added at the review: the quest book's own readers of a role's Need (quests.ts keepRole, stepMark)
  it('two players on the same quest step: each keeps their own holder and Need over a minute of quest ticks, and the pinned mark of each points at the board; b away past the Need\'s time: it comes down, a\'s stays, and b\'s quest hands the role on when they are back', () => {
    const C1 = 'q_palisade';
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    for (const w of g.s.agents) {
      Object.assign(w, { online: true, personality: 'crafter', gold: 5000 });
      w.xp.combat = xpForLevel(18);
      w.task = { kind: 'idle', until: g.now + 1e6 };
    }
    const runs = [a, b].map((x, i) => {
      g.s.time += 10 * i; // (the hour it was taken picks the holder: two different ones here)
      const ch = charOf(g, x);
      ch.goalsDone = GOAL_ORDER.map((o) => o.id);
      ch.xp.combat = xpForLevel(18);
      return as(g, x, () => {
        expect(accept(g, C1)).toBe(true);
        pinQuest(g, C1);
        g.p.quests!.a[C1].s = 2; // the step whose builder posts a Need for planks
        tickQuests(g);
        return g.p.quests!.a[C1];
      });
    });
    const needs = [a, b].map((x) => roleNeed(g.s, C1, x.ref)!);
    expect(needs[0].id).not.toBe(needs[1].id);
    expect(needs.map((n) => n.by)).toEqual(runs.map((r) => r.who));
    const holders = runs.map((r) => r.who);
    expect(holders[0]).not.toBe(holders[1]);
    for (let i = 0; i < 60; i++) {
      g.s.time += 1;
      for (const x of [a, b]) as(g, x, () => tickQuests(g));
    }
    expect(runs.map((r) => r.who)).toEqual(holders);
    expect([a, b].map((x) => roleNeed(g.s, C1, x.ref)!.id)).toEqual(needs.map((n) => n.id));

    as(g, a, () => withdrawRoleNeed(g, C1)); // only b's hangs now: b's mark is still the board, a's is not
    expect(as(g, b, () => markerSpec(g))!.spec).toEqual({ station: 'contracts' });
    expect(as(g, a, () => markerSpec(g))!.spec).not.toEqual({ station: 'contracts' });
    as(g, a, () => tickQuests(g));
    const own = roleNeed(g.s, C1, a.ref)!;
    expect(own.by).toBe(runs[0].who);

    const doc = leave(g, b);
    g.s.time = needs[1].expiresAt + 1;
    as(g, a, () => tickQuests(g));
    inRealm(g, () => needsTick(g, 5, false, new RNG(5)));
    expect(up(g, needs[1])).toBe(false);
    expect(up(g, own)).toBe(true);
    const back = rejoin(g, doc);
    as(g, back, () => tickQuests(g));
    const run = charOf(g, back).quests!.a[C1];
    expect(run.who).not.toBe(STAND_IN);
    expect(roleNeed(g.s, C1, back.ref)).toMatchObject({ by: run.who, to: back.ref, mat: 'plank_oak' });
    expect(roleNeed(g.s, C1, a.ref)).toBe(own);
  });
});
