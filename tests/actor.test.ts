// S3.1a: the actor kernel (src/game/actor.ts, Game.players / actor / withActor). docs/design/server-s3.md "Build plan".
import { describe, expect, it } from 'vitest';
import { Game, type PlayerAction } from '../src/game/game';
import { newGame } from '../src/game/save';
import { RUNTIME_KEYS, SOLO_REF, charOf, type Actor } from '../src/game/actor';
import { xpForLevel } from '../src/data/skills';

const SEED = 3101;
const fresh = (seed = SEED) => new Game(newGame('Wick', seed), seed);
/** A second character on the solo map, at the first's spot plus (dx, dy). */
const second = (g: Game, name = 'Bryn', dx = 0, dy = 0) => {
  const ch = newGame(name, SEED).player;
  ch.x = g.p.x + dx;
  ch.y = g.p.y + dy;
  return g.addActor(name.toLowerCase(), `p:${name}`, ch);
};
/** A walkable tile about `r` tiles from (x, y) in direction (ux, uy), searched outwards. */
const tileNear = (g: Game, x: number, y: number, ux: number, uy: number, r: number): [number, number] => {
  for (let k = r; k < r + 20; k++) {
    const tx = Math.floor(x + ux * k);
    const ty = Math.floor(y + uy * k);
    if (g.world.walkable(tx, ty) && g.world.findPath(x, y, tx, ty)) return [tx, ty];
  }
  throw new Error('no walkable tile');
};
/** One tick: the realm and the acting actor (Game.update), then `b`'s movement and actions (S3.1b makes this phased). */
const step = (g: Game, b: Actor, dt = 0.1) => {
  g.update(dt);
  g.withActor(b, () => (g as unknown as { updatePlayer(dt: number): void }).updatePlayer(dt));
};

describe('S3.1a actor kernel', () => {
  it('solo: one actor, the save player, always acting, its world state the GameState', () => {
    const g = fresh();
    expect([...g.players.keys()]).toEqual([SOLO_REF]);
    expect(g.actor.ref).toBe('player');
    expect(g.actor.ch).toBe(g.s.player);
    expect(g.actor.mine).toBe(g.s);
    expect(g.p).toBe(g.s.player);
    expect(g.stats.maxHp).toBeGreaterThan(0);
  });

  it('every runtime field is forwarded to the acting actor, and none shadows its accessor', () => {
    const g = fresh();
    const own = Object.keys(g);
    const rt = g.actor.rt as unknown as Record<string, unknown>;
    const gg = g as unknown as Record<string, unknown>;
    for (const k of RUNTIME_KEYS) {
      expect(own, k).not.toContain(k); // an own field (ES2022 define semantics) would hide the getter
      expect(gg[k], k).toBe(rt[k]);
      const v = typeof rt[k] === 'number' ? 7 : { marker: k };
      gg[k] = v;
      expect(rt[k], k).toBe(v);
    }
  });

  it('withActor switches p, s.player and the runtime fields, returns fn, and restores after a throw and when nested', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g, 'Bryn', 1, 0);
    const c = second(g, 'Cass', 0, 1);
    b.rt.path = [[1, 2]];
    const got = g.withActor(b, () => {
      expect(g.actor).toBe(b);
      expect(g.p).toBe(b.ch);
      expect(g.s.player).toBe(b.ch);
      expect(g.path).toEqual([[1, 2]]);
      g.withActor(c, () => expect(g.p).toBe(c.ch));
      expect(g.p).toBe(b.ch);
      return 42;
    });
    expect(got).toBe(42);
    expect(() => g.withActor(c, () => { throw new Error('boom'); })).toThrow('boom');
    expect(g.actor).toBe(a);
    expect(g.p).toBe(a.ch);
    expect(g.path).toEqual([]);
    // the acting actor: just fn()
    expect(g.withActor(a, () => g.actor)).toBe(a);
  });

  it('a direct s.player swap (S2 realm host, client realm view) is adopted by the acting actor', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const swapped = newGame('Keeper', SEED).player;
    g.s.player = swapped;
    expect(charOf(g, a)).toBe(swapped);
    g.withActor(b, () => expect(charOf(g, a)).toBe(swapped));
    expect(a.ch).toBe(swapped);
    expect(g.p).toBe(swapped);
  });

  it('addActor computes stats and refuses a taken id; removeActor frees monsters set on it, never the acting one', () => {
    const g = fresh();
    const b = second(g);
    expect(b.rt.stats.maxHp).toBeGreaterThan(0);
    expect(b.rt.stats).not.toBe(g.stats);
    expect(() => g.addActor(b.id, b.ref, b.ch)).toThrow();
    const m = g.monsters[0];
    m.target = b.ref;
    g.removeActor(b.id);
    expect(g.players.has(b.id)).toBe(false);
    expect(m.target).toBeNull();
    expect(() => g.removeActor(SOLO_REF)).toThrow();
  });

  it('two actors on the solo map keep their own paths, actions and cooldowns', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g, 'Bryn', 0.5, 0);
    const [ax, ay] = tileNear(g, g.p.x, g.p.y, 1, 0, 6);
    const [bx, by] = tileNear(g, b.ch.x, b.ch.y, -1, 0, 6);
    expect(g.walkTo(ax, ay)).toBe(true);
    expect(g.withActor(b, () => g.walkTo(bx, by))).toBe(true);
    expect(a.rt.path).not.toBe(b.rt.path);
    const action: PlayerAction = { type: 'ruin', ruin: 0 };
    b.rt.action = action;
    for (let i = 0; i < 80; i++) step(g, b);
    expect(Math.hypot(a.ch.x - (ax + 0.5), a.ch.y - (ay + 0.5))).toBeLessThan(1);
    expect(Math.hypot(b.ch.x - (bx + 0.5), b.ch.y - (by + 0.5))).toBeLessThan(1);
    expect(a.rt.path).toEqual([]);
    expect(b.rt.path).toEqual([]);
    expect(a.rt.action).toBeNull();
    // b's Second Wind: its cooldown and its heal are b's alone
    b.ch.xp.combat = xpForLevel(12);
    g.withActor(b, () => g.recalc());
    b.ch.hp = 1;
    a.ch.hp = 1;
    g.withActor(b, () => g.useAbility(2));
    expect(b.rt.cooldowns.wind).toBeGreaterThan(g.now);
    expect(a.rt.cooldowns.wind).toBeUndefined();
    expect(b.ch.hp).toBeGreaterThan(1);
    expect(a.ch.hp).toBe(1);
  });

  it('an idle second actor changes nothing in the solo realm', () => {
    const run = (withB: boolean) => {
      const g = fresh(77);
      if (withB) second(g);
      for (let i = 0; i < 600; i++) g.update(0.1);
      // (the wall-clock stamps of newGame aside)
      return JSON.stringify(g.s, (k, v) => (k === 'tele' || k === 'savedAt' || k === 'created' ? undefined : v));
    };
    expect(run(true)).toBe(run(false));
  });
});
