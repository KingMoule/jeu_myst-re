// S3.1b: the phased tick, the keeper, `strayP`, the ref helpers and the sweep's worked examples (R1 attune, R2/R3
// chronicle, R4 Game.credit/giveMat/giveItem, W attune's runtime). docs/design/server-s3.md "Build plan S3.1b".
import { describe, expect, it } from 'vitest';
import { Game, type Monster } from '../src/game/game';
import { newGame } from '../src/game/save';
import { KEEPER_ID, KEEPER_REF, SOLO_REF, actorOf, charOf, isMe, isPlayerRef, makeActor, refOf, type Actor } from '../src/game/actor';
import { attuneAfterHit, attuneHitMul, attuneOnHurt } from '../src/game/attune';
import { ensureChronicle, noteTrade } from '../src/game/chronicle';
import { countMat } from '../src/game/inventory';
import { xpForLevel } from '../src/data/skills';

const SEED = 3102;
const fresh = (seed = SEED) => new Game(newGame('Wick', seed), seed);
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
/** Records who acts in the per-actor movement phase (A1) and in the monsters' realm phase (R1). */
const spy = (g: Game) => {
  const log: string[] = [];
  const gg = g as unknown as { updatePlayer(dt: number): void; updateMonsters(dt: number): void };
  const up = gg.updatePlayer;
  const um = gg.updateMonsters;
  gg.updatePlayer = function (dt: number) {
    log.push(`A:${g.actor.id}:${g.s.player === g.actor.ch || g.actor === g.players.get(SOLO_REF)}`);
    up.call(this, dt);
  };
  gg.updateMonsters = function (dt: number) {
    log.push(`R:${g.actor.id}`);
    um.call(this, dt);
  };
  return log;
};
/** Moss slimes: slow, never aggressive, their embers harmless (every monster has a behaviour; this one stays put). */
const plain = (g: Game) => g.monsters.filter((m) => !m.dead && m.def.id === 'moss_slime' && !m.boss && !m.elite && !m.lurk);
const levelTo = (g: Game, a: Actor, combat: number) => {
  charOf(g, a).xp.combat = xpForLevel(combat);
  g.withActor(a, () => g.recalc());
};

describe('S3.1b ref helpers', () => {
  it('isPlayerRef, actorOf, refOf and isMe: solo they are exactly "player"', () => {
    const g = fresh();
    for (const r of ['player', 'p:1', 'p:Bryn']) expect(isPlayerRef(r), r).toBe(true);
    for (const r of ['a1', 'a240', 'camp', 'raid', KEEPER_REF, '', null, undefined]) expect(isPlayerRef(r), String(r)).toBe(false);
    expect(actorOf(g, 'player')).toBe(g.actor);
    expect(refOf(g)).toBe('player');
    expect(isMe(g, 'player')).toBe(true);
    expect(isMe(g, 'a1')).toBe(false);
    const b = second(g);
    expect(actorOf(g, b.ref)).toBe(b);
    expect(actorOf(g, 'a1')).toBeUndefined();
    expect(g.withActor(b, () => [refOf(g), isMe(g, b.ref), isMe(g, 'player')])).toEqual([b.ref, true, false]);
    g.removeActor(b.id);
    expect(actorOf(g, b.ref)).toBeUndefined();
    // outside `update` nothing counts as a stray
    expect(g.strayP).toBe(0);
  });

  it('addActor refuses a ref that is taken or not a player ref; withActor refuses a removed or foreign actor', () => {
    const g = fresh();
    const b = second(g);
    expect(() => g.addActor('x', b.ref, newGame('X', SEED).player)).toThrow();
    expect(() => g.addActor('y', 'a7', newGame('Y', SEED).player)).toThrow();
    expect(() => g.addActor(KEEPER_ID, 'p:K', newGame('K', SEED).player)).toThrow();
    g.removeActor(b.id);
    expect(() => g.withActor(b, () => 1)).toThrow(/not in the game/);
    const stranger = makeActor('zed', 'p:Zed', newGame('Zed', SEED).player, g.s);
    expect(() => g.withActor(stranger, () => 1)).toThrow(/not in the game/);
    expect(g.actor.id).toBe(SOLO_REF);
  });

  it('a listener runs while the emitting actor acts (S3.6 routes events by g.actor)', () => {
    const g = fresh();
    const b = second(g);
    const seen: string[] = [];
    g.on('toast', () => seen.push(g.actor.id));
    g.toast('one');
    g.withActor(b, () => g.toast('two'));
    expect(seen).toEqual([SOLO_REF, b.id]);
  });
});

describe('S3.1b phased tick', () => {
  it('per-actor phases run every player in join order as the acting one; realm phases run once, as the primary', () => {
    const g = fresh();
    const b = second(g, 'Bryn', 1, 0);
    const c = second(g, 'Cass', 0, 1);
    const log = spy(g);
    g.update(0.1);
    expect(log).toEqual([`A:${SOLO_REF}:true`, `A:${b.id}:true`, `A:${c.id}:true`, `R:${SOLO_REF}`]);
    expect(g.actor.id).toBe(SOLO_REF);
    // each one's play time is their own
    expect(b.ch.stats.playSeconds).toBeCloseTo(0.1, 6);
    expect(c.ch.stats.playSeconds).toBeCloseTo(0.1, 6);
  });

  it('solo: one actor, no keeper, the tick reads the player in its realm phases as before and counts them', () => {
    const g = fresh();
    const log = spy(g);
    for (let i = 0; i < 30; i++) g.update(0.1);
    expect(log.slice(0, 2)).toEqual([`A:${SOLO_REF}:true`, `R:${SOLO_REF}`]);
    // the sweep's remaining work: realm phases still read "the player" (S3.14 brings it to 0 with a keeper)
    expect(g.strayP).toBeGreaterThan(0);
  });

  it('two actors walk, fight and regen independently', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g, 'Bryn', 0.5, 0);
    // walk
    const [ax, ay] = tileNear(g, g.p.x, g.p.y, 1, 0, 6);
    const [bx, by] = tileNear(g, b.ch.x, b.ch.y, -1, 0, 6);
    expect(g.walkTo(ax, ay)).toBe(true);
    expect(g.withActor(b, () => g.walkTo(bx, by))).toBe(true);
    for (let i = 0; i < 60; i++) g.update(0.1);
    expect(Math.hypot(a.ch.x - (ax + 0.5), a.ch.y - (ay + 0.5))).toBeLessThan(1);
    expect(Math.hypot(b.ch.x - (bx + 0.5), b.ch.y - (by + 0.5))).toBeLessThan(1);
    // fight: each strikes its own monster on its own swing timer
    const ms = plain(g);
    const m1 = ms[0];
    const m2 = ms.find((m) => Math.hypot(m.x - m1.x, m.y - m1.y) > 12)!;
    expect(m2).toBeTruthy();
    for (const [act, m] of [[a, m1], [b, m2]] as [Actor, Monster][]) {
      levelTo(g, act, 30);
      const ch = charOf(g, act);
      ch.x = m.x + 0.4;
      ch.y = m.y;
      act.rt.path = [];
      act.rt.action = { type: 'attack', monster: m };
      act.rt.atkTimer = 0;
      m.maxHp = m.hp = 1e6;
    }
    for (let i = 0; i < 25; i++) g.update(0.1);
    expect(m1.hp).toBeLessThan(1e6);
    expect(m2.hp).toBeLessThan(1e6);
    expect(a.rt.action).not.toBe(b.rt.action);
    // regen: b wounded and out of combat heals at its own rate; a stays as it was
    for (const m of [m1, m2]) m.dead = true;
    a.rt.action = b.rt.action = null;
    a.ch.hp = a.rt.stats.maxHp;
    b.ch.hp = 1;
    a.rt.lastHurt = b.rt.lastHurt = -99;
    for (let i = 0; i < 20; i++) g.update(0.1);
    expect(a.ch.hp).toBe(a.rt.stats.maxHp);
    expect(b.ch.hp).toBeGreaterThan(1 + b.rt.stats.maxHp * 0.025 * 1.5);
    expect(b.ch.hp).toBeLessThanOrEqual(b.rt.stats.maxHp);
  });
});

describe('S3.1b keeper and strayP', () => {
  const withKeeper = () => {
    const g = fresh();
    const b = second(g, 'Bryn', 1, 0);
    const kch = newGame('Keeper', SEED).player;
    kch.x = 1.5;
    kch.y = 1.5;
    const k = g.useKeeper(kch);
    return { g, b, k, kch };
  };

  it('realm phases run as the keeper: never a player, never in players, stray reads counted and hooked', () => {
    const { g, b, k, kch } = withKeeper();
    expect(g.keeper).toBe(k);
    expect(g.players.has(KEEPER_ID)).toBe(false);
    expect(actorOf(g, KEEPER_REF)).toBeUndefined();
    expect(isPlayerRef(k.ref)).toBe(false);
    expect(() => g.useKeeper(kch)).toThrow();
    const log = spy(g);
    let hooked = 0;
    g.onStray = () => hooked++;
    // inside a realm phase: g.p is the keeper, refOf its ref; naming a player with withActor is no stray
    const gg = g as unknown as { updateMonsters(dt: number): void };
    const um = gg.updateMonsters;
    const probe: unknown[] = [];
    gg.updateMonsters = function (dt: number) {
      const s0 = g.strayP;
      probe.push(g.p === kch, refOf(g) === KEEPER_REF, g.strayP - s0);
      const s1 = g.strayP;
      probe.push(g.withActor(b, () => g.p.name), g.strayP - s1);
      um.call(this, dt);
    };
    g.update(0.1);
    expect(log).toEqual([`A:${SOLO_REF}:true`, `A:${b.id}:true`, `R:${KEEPER_ID}`]);
    expect(probe).toEqual([true, true, 2, 'Bryn', 0]);
    expect(g.strayP).toBeGreaterThan(2);
    expect(hooked).toBe(g.strayP);
    // between ticks, reads are not strays
    const s = g.strayP;
    void g.p.hp;
    void g.stats.maxHp;
    expect(g.strayP).toBe(s);
    expect(g.actor.id).toBe(SOLO_REF);
    expect(g.p).toBe(g.players.get(SOLO_REF)!.ch);
  });

  it('a realm with a keeper and two players runs 60 s without a crash, and the players still walk', () => {
    const { g, b } = withKeeper();
    const [bx, by] = tileNear(g, b.ch.x, b.ch.y, -1, 0, 5);
    expect(g.withActor(b, () => g.walkTo(bx, by))).toBe(true);
    for (let i = 0; i < 600; i++) g.update(0.1);
    expect(Math.hypot(b.ch.x - (bx + 0.5), b.ch.y - (by + 0.5))).toBeLessThan(1);
    expect(g.strayP).toBeGreaterThan(0);
  });
});

describe('S3.1b sweep worked examples', () => {
  it('R4: credit, giveMat and giveItem pay the named player, as the acting one; an offline ref pays nobody', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const ga = a.ch.gold;
    const gb = b.ch.gold;
    g.credit(b.ref, 50, 'loot');
    expect(b.ch.gold).toBe(gb + 50);
    expect(a.ch.gold).toBe(ga);
    expect(b.ch.stats.goldEarned).toBe(50);
    g.giveMat(b.ref, 'ore_copper', 3);
    expect(countMat(b.ch.inv, 'ore_copper')).toBe(3);
    expect(countMat(a.ch.inv, 'ore_copper')).toBe(0);
    g.credit('p:Gone', 99, 'loot');
    g.giveMat('p:Gone', 'ore_copper', 2);
    expect([a.ch.gold, b.ch.gold]).toEqual([ga, gb + 50]);
    // solo ref: as before
    g.credit('player', 7, 'loot');
    expect(a.ch.gold).toBe(ga + 7);
  });

  it("R1 in game.ts: a player's own pick-up pays that player (the phased tick runs its pick-ups as it)", () => {
    const g = fresh();
    const a = g.actor;
    const [tx, ty] = tileNear(g, g.p.x, g.p.y, 1, 0, 8);
    const b = second(g, 'Bryn', tx + 0.5 - g.p.x, ty + 0.5 - g.p.y);
    const ga = a.ch.gold;
    const gb = b.ch.gold;
    // (S3.2: with two players, loot dropped outside a realm phase is the acting player's: drop it as b's own)
    g.withActor(b, () => g.dropLoot(b.ch.x, b.ch.y, null, 40));
    g.update(0.1);
    expect(a.ch.gold).toBe(ga);
    expect(b.ch.gold).toBeGreaterThan(gb);
  });

  it('R2: chronicle names the acting player by its own name (R3: isPlayerRef keeps players out of the bouts)', () => {
    const g = fresh();
    const b = second(g);
    g.withActor(b, () => noteTrade(g, 'ore_copper', 500, 100, b.ref, 'a1'));
    expect(ensureChronicle(g.s).bigTrade?.buyer).toBe('Bryn');
    noteTrade(g, 'ore_copper', 900, 100, 'player', 'a1');
    expect(ensureChronicle(g.s).bigTrade?.buyer).toBe('Wick');
  });

  it("W: attune's runtime is each actor's own; R1: its cleave strikes in the acting player's name", () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    for (const act of [a, b]) {
      charOf(g, act).attune = { sword: ['edge_deep', 'edge_wide', 'edge_tally', 'edge_riposte', 'edge_cleave'] };
      levelTo(g, act, 60);
    }
    const [m, o] = plain(g);
    o.x = m.x + 0.8;
    o.y = m.y;
    // b is struck: only b's next basic hit carries the riposte
    g.withActor(b, () => attuneOnHurt(g));
    expect(attuneHitMul(g, m, true)).toBe(1);
    expect(g.withActor(b, () => attuneHitMul(g, m, true))).toBe(1.5);
    // b's cleave splashes the neighbour in b's name
    g.withActor(b, () => attuneAfterHit(g, m, 40, true));
    expect(o.contrib.has(b.ref)).toBe(true);
    expect(o.contrib.has('player')).toBe(false);
  });
});
