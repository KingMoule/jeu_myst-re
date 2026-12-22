// S3.6b (docs/design/server-s3.md "Build plan S3.6b" §2, "Errors"): an error raised while a player is made to act in the
// middle of other work ends with that player (`Game.onActorError`, `Game.guarded`): nobody else's turn, kill or trade is
// lost to it. The solo game has no `onActorError`: an error is thrown as it always was.
import { describe, expect, it } from 'vitest';
import { charOf, type Actor } from '../src/game/actor';
import type { Game, Monster } from '../src/game/game';
import { second, withKeeper } from './s33b-kit';

/** A place on the solo map where no ground within 7 tiles (the four compass points) is safe or quiet (s32-combat). */
const openGround = (g: Game): [number, number] => {
  const ok = (x: number, y: number) => !g.quietGround(x, y) && !g.world.safeAt(x, y);
  for (const o of g.monsters) {
    if (o.dead) continue;
    if ([[0, 0], [7, 0], [-7, 0], [0, 7], [0, -7]].every(([dx, dy]) => ok(o.x + dx, o.y + dy))) return [o.x, o.y];
  }
  throw new Error('no open ground');
};

describe('S3.6b: an error of one player, inside the game', () => {
  it('in a tick, a player whose phase throws is named with the error; the other and the realm have the whole tick, and whoever acted before it acts after it (the host: the keeper; here: player a)', () => {
    const { g, a, b } = withKeeper();
    const hit: [string, string][] = [];
    g.onActorError = (x, e) => void hit.push([x.id, (e as Error).message]);
    Object.defineProperty(b.rt, 'path', { get: () => { throw new Error('bad path'); }, configurable: true });
    a.rt.invuln = 5;
    const t = g.now;
    g.guarded = true;
    for (let i = 0; i < 3; i++) g.update(0.1);
    g.guarded = false;
    expect(hit.length).toBeGreaterThanOrEqual(3);
    expect(hit.every(([id, m]) => id === b.id && m === 'bad path')).toBe(true);
    expect(g.now).toBeCloseTo(t + 0.3, 5);
    expect(a.rt.invuln).toBeCloseTo(4.7, 5);
    expect([g.actor === a, g.s.player === a.ch, g.guarded]).toEqual([true, true, false]);
  });

  it('without `onActorError` (the solo game) the same error leaves `update`, whatever `guarded` says, and the acting player is put back', () => {
    for (const guarded of [false, true]) {
      const { g, a, b } = withKeeper();
      Object.defineProperty(b.rt, 'path', { get: () => { throw new Error('bad path'); }, configurable: true });
      expect(g.onActorError).toBeNull();
      g.guarded = guarded;
      expect(() => g.update(0.1)).toThrow('bad path');
      expect([g.actor === a, g.s.player === a.ch, g.guarded]).toEqual([true, true, guarded]);
    }
  });
  it('the outermost work is its caller\'s: `withActor(a, fn)` made with nothing under way throws what `fn` throws, `onActorError` or not (an op, an intent, a view: the host answers for those)', () => {
    const { g, a, b } = withKeeper();
    const hit: string[] = [];
    const bad = new Error('bad op');
    const fail = () => { throw bad; };
    for (const handler of [null, (x: Actor) => void hit.push(x.id)]) {
      g.onActorError = handler;
      expect(g.guarded).toBe(false);
      for (const who of [a, b]) expect(() => g.withActor(who, fail)).toThrow(bad);
      expect([g.actor === a, g.s.player === a.ch, g.guarded]).toEqual([true, true, false]);
    }
    expect(hit).toEqual([]);
  });
  it('an error in the keeper\'s phase leaves `update` and is given to nobody: it is the realm\'s, not a player\'s', () => {
    const { g, a } = withKeeper();
    const hit: string[] = [];
    g.onActorError = (x) => void hit.push(x.id);
    g.sim.update = () => { throw new Error('realm broke'); };
    for (const guarded of [false, true]) {
      g.guarded = guarded;
      expect(() => g.update(0.1)).toThrow('realm broke');
      expect([g.actor === a, g.s.player === a.ch, g.guarded]).toEqual([true, true, guarded]);
    }
    expect(hit).toEqual([]);
  });
  it('a blow that throws at its victim (a monster\'s, `hurtPlayer` made to throw for one player) leaves the monster\'s turn and every later monster\'s done, and the error is the victim\'s', () => {
    const { g, a, b } = withKeeper();
    const hit: [string, string][] = [];
    g.onActorError = (x, e) => void hit.push([x.id, (e as Error).message]);
    // a boss on b (its quake comes after the blow, in the same turn), then a monster on a and another on b
    const [x, y] = openGround(g);
    const boss = g.spawnBoss(x, y, 20, 'Test Boss', '#aa3333', '#ffcc33');
    const [onA, onB] = g.monsters.filter((m) => !m.boss && !m.dead);
    const turns: [Monster, Actor][] = [[boss, b], [onA, a], [onB, b]];
    for (const [m, p] of turns) {
      m.x = m.wx = m.homeX = x;
      m.y = m.wy = m.homeY = y;
      m.def = { ...m.def, aggro: 0, behavior: undefined };
      m.elite = undefined;
      m.target = p.ref;
      m.atkTimer = 0;
    }
    g.monsters = [boss, onA, onB];
    for (const p of [a, b]) {
      charOf(g, p).x = x + 0.5;
      charOf(g, p).y = y;
      charOf(g, p).hp = 1e6;
    }
    a.rt.invuln = 0;
    g.r.chance = () => true; // the quake comes
    const real = g.hurtPlayer;
    const blows: string[] = [];
    g.hurtPlayer = (amount, level, src) => {
      blows.push(g.actor.ref);
      if (g.actor === b) throw new Error('bad blow');
      real.call(g, amount, level, src);
    };
    g.guarded = true;
    g.update(0.1);
    g.guarded = false;
    // the boss's blow, its quake on both, then the two later turns
    expect(blows).toEqual([b.ref, a.ref, b.ref, a.ref, b.ref]);
    expect(hit).toEqual([[b.id, 'bad blow'], [b.id, 'bad blow'], [b.id, 'bad blow']]);
    expect(turns.every(([m]) => m.atkTimer > 0)).toBe(true);
    expect(a.ch.hp).toBeLessThan(1e6);
    expect(a.rt.lastHurt).toBe(g.now);
    expect([g.actor === a, g.s.player === a.ch]).toEqual([true, true]);
  });
  it('inside player A\'s guarded work, an error raised as player B is B\'s: A\'s work goes on, `withActor` gave it `undefined`, A is acting again', () => {
    const { g, a, b } = withKeeper();
    const c = second(g, 'Cass');
    const hit: [string, string][] = [];
    g.onActorError = (x, e) => void hit.push([x.id, (e as Error).message]);
    // A is b, B is c: the host has marked nothing, A's own `withActor` is the work under way
    const seen: unknown[] = [];
    const done = g.withActor(b, () => {
      const got = g.withActor(c, (): string => { throw new Error('bad share'); });
      seen.push(got, g.actor === b, g.s.player === b.ch);
      return 'done';
    });
    expect(done).toBe('done');
    expect(seen).toEqual([undefined, true, true]);
    expect(hit).toEqual([[c.id, 'bad share']]);
    expect([g.actor === a, g.s.player === a.ch, g.guarded]).toEqual([true, true, false]);
  });
  it('after an error `guarded`, the acting player and the realm phase are what they were before the call', () => {
    const { g, a, b, k } = withKeeper();
    const hit: string[] = [];
    g.onActorError = (x) => void hit.push(x.id);
    const fail = () => { throw new Error('bad'); };
    const realmRead = () => {
      const s0 = g.strayP;
      void g.p; // counted in a realm phase only
      return g.strayP - s0;
    };
    // outside a realm phase: the error taken, then the error thrown
    g.guarded = true;
    g.withActor(b, fail);
    expect([g.actor === a, g.s.player === a.ch, g.guarded, realmRead()]).toEqual([true, true, true, 0]);
    g.guarded = false;
    expect(() => g.withActor(b, fail)).toThrow('bad');
    expect([g.actor === a, g.s.player === a.ch, g.guarded, realmRead()]).toEqual([true, true, false, 0]);
    // inside a realm phase (the keeper's)
    let inside: unknown[] = [];
    g.sim.update = () => {
      g.withActor(b, fail);
      inside = [g.actor === k, g.s.player === k.ch, g.guarded, realmRead()];
    };
    g.update(0.1);
    expect(inside).toEqual([true, true, true, 1]);
    expect(hit).toEqual([b.id, b.id]);
    expect([g.actor === a, g.s.player === a.ch, g.guarded, realmRead()]).toEqual([true, true, false, 0]);
  });
});
