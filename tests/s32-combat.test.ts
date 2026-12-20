// S3.2: refs and combat per actor, the kernel (game.ts combat, shares.ts). docs/design/server-s3.md "Build plan S3.2".
// Solo is pinned by simhash; these tests pin what two players on the solo map do.
import { describe, expect, it } from 'vitest';
import { Game, type GroundLoot, type Monster } from '../src/game/game';
import { newGame } from '../src/game/save';
import { SOLO_REF, charOf, type Actor } from '../src/game/actor';
import { canTake, killPayees } from '../src/game/shares';
import { applyElite } from '../src/game/elites';
import { xpForLevel } from '../src/data/skills';

const SEED = 3202;
const fresh = (seed = SEED) => new Game(newGame('Wick', seed), seed);
const second = (g: Game, name = 'Bryn', dx = 0, dy = 0) => {
  const ch = newGame(name, SEED).player;
  ch.x = g.p.x + dx;
  ch.y = g.p.y + dy;
  return g.addActor(name.toLowerCase(), `p:${name}`, ch);
};
/** Moss slimes: slow, never aggressive (the S3.1b tests' quiet target). */
const plain = (g: Game) => g.monsters.filter((m) => !m.dead && m.def.id === 'moss_slime' && !m.boss && !m.elite && !m.lurk);
/** Records every `rewardPlayerKill` call as [acting actor id, weight]. */
const spyPay = (g: Game) => {
  const calls: [string, number][] = [];
  const orig = g.rewardPlayerKill;
  g.rewardPlayerKill = function (m: Monster, bonus = 0, w = 1) {
    calls.push([g.actor.id, w]);
    return orig.call(this, m, bonus, w);
  };
  return calls;
};
const levelTo = (g: Game, a: Actor, combat: number) => {
  charOf(g, a).xp.combat = xpForLevel(combat);
  g.withActor(a, () => g.recalc());
};
const put = (g: Game, a: Actor, x: number, y: number) => {
  const c = charOf(g, a);
  c.x = x;
  c.y = y;
};
/** A walkable tile about `r` tiles from (x, y) in direction (ux, uy), searched outwards (as in the S3.1b tests). */
const tileNear = (g: Game, x: number, y: number, ux: number, uy: number, r: number): [number, number] => {
  for (let k = r; k < r + 20; k++) {
    const tx = Math.floor(x + ux * k);
    const ty = Math.floor(y + uy * k);
    if (g.world.walkable(tx, ty) && g.world.findPath(x, y, tx, ty)) return [tx, ty];
  }
  throw new Error('no walkable tile');
};
/** A place on the solo map where no ground within 7 tiles (the four compass points) is safe or quiet. */
const openGround = (g: Game): [number, number] => {
  const ok = (x: number, y: number) => !g.quietGround(x, y) && !g.world.safeAt(x, y);
  for (const o of g.monsters) {
    if (o.dead) continue;
    if ([[0, 0], [7, 0], [-7, 0], [0, 7], [0, -7]].every(([dx, dy]) => ok(o.x + dx, o.y + dy))) return [o.x, o.y];
  }
  throw new Error('no open ground');
};
/** A quiet slime turned into an aggressive plain monster (aggro 6, no behaviour) standing on open ground. */
const hunter = (g: Game, level = 5): Monster => {
  const m = plain(g)[0];
  const [x, y] = openGround(g);
  m.x = m.wx = m.homeX = x;
  m.y = m.wy = m.homeY = y;
  m.def = { ...m.def, aggro: 6, behavior: undefined };
  m.level = level;
  m.target = null;
  return m;
};
/** A rift-style boss on open ground, tough enough that nothing here kills it; its behaviour (if any) removed. */
const bossAt = (g: Game, x: number, y: number): Monster => {
  const m = g.spawnBoss(x, y, 20, 'Test Boss', '#aa3333', '#ffcc33');
  m.def = { ...m.def, behavior: undefined };
  m.maxHp = m.hp = 10000;
  return m;
};
const tick = (g: Game, dt = 0.1) => g.updateMonsters(dt);

describe('S3.2 shares (killPayees)', () => {
  // the worked example of the pattern every share test follows: set the contributions, kill, read who was paid
  it('two players at 50/50 on a plain monster are each paid 0.6, in the order they first struck, loot their own', () => {
    const g = fresh();
    const b = second(g);
    const m = plain(g)[0];
    m.contrib.set(SOLO_REF, 50);
    m.contrib.set(b.ref, 50);
    expect(killPayees(g, m, SOLO_REF, false).map((p) => [p.a.id, p.w])).toEqual([
      [SOLO_REF, expect.closeTo(0.6, 9)],
      [b.id, expect.closeTo(0.6, 9)],
    ]);
    const calls = spyPay(g);
    const before = g.loot.length;
    g.killMonster(m, SOLO_REF);
    expect(calls.map(([id]) => id)).toEqual([SOLO_REF, b.id]);
    for (const [, w] of calls) expect(w).toBeCloseTo(0.6, 9);
    const gold = g.loot.slice(before).filter((l) => l.gold > 0);
    expect(gold.map((l) => l.owner)).toEqual([SOLO_REF, b.ref]);
  });

  it('one player on a kill keeps the old rule: killer, or > 30 % of max health, else unpaid; weight 1', () => {
    const g = fresh();
    const b = second(g); // in the game but never struck it
    const m = plain(g)[0];
    m.maxHp = 100;
    const paid = (killer: string, ally = false) => killPayees(g, m, killer, ally).map((p) => [p.a.id, p.w]);
    // the only striker is the killer: paid whatever they dealt
    m.contrib.set(SOLO_REF, 5);
    expect(paid(SOLO_REF)).toEqual([[SOLO_REF, 1]]);
    // not the killer (an adventurer's blow ended it): 29 <= 30 % of 100 is unpaid, 31 is paid
    m.contrib.set(SOLO_REF, 29);
    m.contrib.set('a7', 71);
    expect(paid('a7')).toEqual([]);
    m.contrib.set(SOLO_REF, 31);
    expect(paid('a7')).toEqual([[SOLO_REF, 1]]);
    // a companion's kill pays the one on it
    m.contrib.set(SOLO_REF, 5);
    expect(paid('a7', true)).toEqual([[SOLO_REF, 1]]);
    // nobody on it: a player's killing blow with no entry is paid; an ally kill with no player pays the acting one
    m.contrib.clear();
    expect(paid(b.ref)).toEqual([[b.id, 1]]);
    m.contrib.set('a7', 50);
    expect(paid('a7')).toEqual([]);
    expect(paid('a7', true)).toEqual([[SOLO_REF, 1]]);
    // through the kill itself: one payee, weight 1
    m.contrib.clear();
    m.contrib.set(SOLO_REF, 40);
    const calls = spyPay(g);
    g.killMonster(m, SOLO_REF);
    expect(calls).toEqual([[SOLO_REF, 1]]);
  });

  it('an adventurer counts half: players 50/50 with an adventurer at 100 are paid 0.4 each', () => {
    const g = fresh();
    const b = second(g);
    const m = plain(g)[0];
    // total 200; pool = 50 + 50 + 0.5 x 100 = 150; w = min(1, 1.2 x 50 / 150) = 0.4
    m.contrib.set(SOLO_REF, 50);
    m.contrib.set('a3', 100);
    m.contrib.set(b.ref, 50);
    const pay = killPayees(g, m, 'a3', false);
    expect(pay.map((p) => p.a.id)).toEqual([SOLO_REF, b.id]);
    for (const p of pay) expect(p.w).toBeCloseTo(0.4, 9);
  });

  it('a player under 5 % of all the damage is not paid, even with the killing blow', () => {
    const g = fresh();
    const b = second(g);
    const m = plain(g)[0];
    // total 100: b's 3 is under 5 (b lands the killing blow) -> nothing for b; a: min(1, 1.2 x 97 / 100) = 1
    m.contrib.set(SOLO_REF, 97);
    m.contrib.set(b.ref, 3);
    expect(killPayees(g, m, b.ref, false).map((p) => [p.a.id, p.w])).toEqual([[SOLO_REF, 1]]);
    // 5 exactly is paid: 1.2 x 5 / 100 = 0.06
    m.contrib.set(SOLO_REF, 95);
    m.contrib.set(b.ref, 5);
    const pay = killPayees(g, m, SOLO_REF, false);
    expect(pay.map((p) => p.a.id)).toEqual([SOLO_REF, b.id]);
    expect(pay[1].w).toBeCloseTo(0.06, 9);
  });

  it('a player who left (removeActor) is not paid, but their damage still counts in the pool', () => {
    const g = fresh();
    const b = second(g, 'Bryn');
    const c = second(g, 'Cass');
    const m = plain(g)[0];
    m.contrib.set(SOLO_REF, 40);
    m.contrib.set(b.ref, 40);
    m.contrib.set(c.ref, 20);
    g.removeActor(c.id);
    // total 100, pool 100 (c's 20 stays at full weight): w = 1.2 x 40 / 100 = 0.48 (0.6 had c's damage been dropped)
    const pay = killPayees(g, m, SOLO_REF, false);
    expect(pay.map((p) => p.a.id)).toEqual([SOLO_REF, b.id]);
    for (const p of pay) expect(p.w).toBeCloseTo(0.48, 9);
    const calls = spyPay(g);
    g.killMonster(m, SOLO_REF);
    expect(calls.map(([id]) => id)).toEqual([SOLO_REF, b.id]);
  });

  it('weights cap at 1: a player with 90 % beside one with 10 % is paid 1 and 0.12', () => {
    const g = fresh();
    const b = second(g);
    const m = plain(g)[0];
    m.contrib.set(SOLO_REF, 90);
    m.contrib.set(b.ref, 10);
    // total = pool = 100: min(1, 1.2 x 0.9) = 1; 1.2 x 0.1 = 0.12
    const pay = killPayees(g, m, SOLO_REF, false);
    expect(pay.map((p) => [p.a.id, p.w])).toEqual([[SOLO_REF, 1], [b.id, expect.closeTo(0.12, 9)]]);
  });

  it('XP and gold scale with the weight; pity grows by the weight; a sure drop (chance 1) is still rolled whole', () => {
    const reward = (w: number) => {
      const g = fresh();
      const m = plain(g)[0];
      m.gold = 1000; // big enough that the rounding of the gold stays under one coin
      g.p.pity = 5;
      const chances: number[] = [];
      g.r.chance = (p: number) => (chances.push(p), false); // no gear rolls come up: the bad-luck count is not reset
      const xp0 = g.p.xp.combat;
      const before = g.loot.length;
      g.rewardPlayerKill(m, 0, w);
      const gold = g.loot.slice(before).reduce((s, l) => s + l.gold, 0);
      return { xp: g.p.xp.combat - xp0, gold, pity: g.p.pity, chances, m };
    };
    const full = reward(1);
    const half = reward(0.5);
    expect(full.xp).toBeGreaterThan(0);
    expect(half.xp).toBeCloseTo(full.xp * 0.5, 6);
    expect(Math.abs(half.gold * 2 - full.gold)).toBeLessThanOrEqual(1);
    expect(full.pity).toBe(6);
    expect(half.pity).toBe(5.5);
    // every non-sure chance is scaled: the slime's essence (0.04) and its gear roll (0.16) at half
    expect(half.chances.some((c) => Math.abs(c - 0.02) < 1e-12)).toBe(true);
    expect(half.chances.some((c) => Math.abs(c - 0.08) < 1e-12)).toBe(true);
    expect(full.chances.some((c) => Math.abs(c - 0.04) < 1e-12)).toBe(true);
    // a boss's sure drops (chance 1: its embers, its three gear rolls) stay sure at a small weight
    const g = fresh();
    const boss = bossAt(g, g.p.x, g.p.y);
    const before = g.loot.length;
    g.rewardPlayerKill(boss, 0, 0.1);
    const loot = g.loot.slice(before);
    expect(loot.some((l) => l.entry?.kind === 'mat' && l.entry.id === 'rift_ember')).toBe(true);
    expect(loot.filter((l) => l.entry?.kind === 'item').length).toBeGreaterThanOrEqual(3);
  });
});

describe('S3.2 personal loot', () => {
  it("solo: no loot ever carries an owner (a kill, an elite's spoils, a cache)", () => {
    const g = fresh();
    const [m, e] = plain(g);
    m.gold = 100;
    e.gold = 100;
    applyElite(e, ['volatile'], 'X the Kindled');
    e.contrib.set(SOLO_REF, e.maxHp);
    m.contrib.set(SOLO_REF, m.maxHp);
    const before = g.loot.length;
    g.killMonster(m, SOLO_REF);
    g.killMonster(e, SOLO_REF);
    g.dropLoot(g.p.x, g.p.y, null, 25); // (a cache opened, as far as the ground is concerned)
    const fresh_ = g.loot.slice(before);
    expect(fresh_.length).toBeGreaterThan(3);
    for (const l of fresh_) {
      expect(l.owner).toBeUndefined();
      expect('owner' in l).toBe(false);
    }
  });

  it("with two players: one's kill loot is not picked up by the other standing on it, nor found by their click", () => {
    const g = fresh();
    const a = g.actor;
    const [tx, ty] = tileNear(g, g.p.x, g.p.y, 1, 0, 8);
    const b = second(g, 'Bryn', tx + 0.5 - g.p.x, ty + 0.5 - g.p.y);
    const m = plain(g)[0];
    m.gold = 100;
    m.x = tx + 0.5;
    m.y = ty + 0.5;
    m.contrib.set(SOLO_REF, m.maxHp);
    const before = g.loot.length;
    g.killMonster(m, SOLO_REF); // a is acting: a is paid, the loot is a's
    const mine = g.loot.slice(before);
    expect(mine.length).toBeGreaterThan(0);
    for (const l of mine) expect(l.owner).toBe(a.ref);
    const gold = mine.find((l) => l.gold > 0)!;
    const ga = a.ch.gold;
    const gb = b.ch.gold;
    // b stands on it: not taken, not even by the direct call
    g.update(0.1);
    expect(b.ch.gold).toBe(gb);
    expect(gold.gold).toBeGreaterThan(0);
    expect(g.withActor(b, () => g.pickUp(gold))).toBe(false);
    expect(b.ch.gold).toBe(gb);
    // a's click finds it; b's click on it finds nothing to loot
    g.clickWorld(gold.x, gold.y);
    expect(a.rt.action?.type).toBe('loot');
    a.rt.action = null;
    g.withActor(b, () => g.clickWorld(gold.x, gold.y));
    expect(b.rt.action?.type).not.toBe('loot');
    // a stands on it: taken
    put(g, a, gold.x, gold.y);
    g.update(0.1);
    expect(a.ch.gold).toBeGreaterThan(ga);
    expect(gold.gold).toBe(0);
  });

  it('loot dropped in a realm phase (monsters, the world tick) is free: either player picks it up', () => {
    const g = fresh();
    const a = g.actor;
    const [tx, ty] = tileNear(g, g.p.x, g.p.y, 1, 0, 8);
    const b = second(g, 'Bryn', tx + 0.5 - g.p.x, ty + 0.5 - g.p.y);
    const inRealm = (fn: () => void) => (g as unknown as { inRealm(f: () => void, dt: number): void }).inRealm(fn, 0);
    const before = g.loot.length;
    inRealm(() => {
      g.dropLoot(b.ch.x, b.ch.y, null, 40);
      g.dropLoot(a.ch.x, a.ch.y, null, 40);
    });
    const drops = g.loot.slice(before);
    expect(drops).toHaveLength(2);
    for (const l of drops) expect(l.owner).toBeUndefined();
    const ga = a.ch.gold;
    const gb = b.ch.gold;
    g.update(0.1);
    expect(a.ch.gold).toBeGreaterThan(ga);
    expect(b.ch.gold).toBeGreaterThan(gb);
    // and the same drop, when a player acts, is theirs
    g.withActor(b, () => g.dropLoot(b.ch.x, b.ch.y, null, 40));
    expect(g.loot[g.loot.length - 1].owner).toBe(b.ref);
  });

  it('canTake: free loot to anyone, owned loot to its owner only', () => {
    const free: GroundLoot = { id: 1, x: 0, y: 0, entry: null, gold: 5, expires: 9 };
    const owned: GroundLoot = { ...free, id: 2, owner: 'p:Bryn' };
    for (const r of [SOLO_REF, 'p:Bryn', 'p:Cass']) expect(canTake(free, r)).toBe(true);
    expect(canTake(owned, 'p:Bryn')).toBe(true);
    expect(canTake(owned, SOLO_REF)).toBe(false);
    expect(canTake(owned, 'p:Cass')).toBe(false);
  });
});

describe('S3.2 monsters target any player', () => {
  it('an idle aggressive monster picks the nearest engageable player (not the acting one)', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    for (const x of [a, b]) levelTo(g, x, 30);
    const m = hunter(g);
    put(g, a, m.x + 5, m.y);
    put(g, b, m.x + 2, m.y);
    expect(g.quarry(m, 6)).toBe(b);
    tick(g);
    expect(m.target).toBe(b.ref);
    // equal distance: the earlier joiner; out of range: nobody
    put(g, b, m.x, m.y + 3);
    put(g, a, m.x + 3, m.y);
    expect(g.quarry(m, 6)).toBe(a);
    put(g, a, m.x + 8, m.y);
    put(g, b, m.x, m.y - 8);
    expect(g.quarry(m, 6)).toBeUndefined();
  });

  it("an invulnerable, safe-ground or far-outlevelled player is skipped for the other", () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const town = { x: g.p.x, y: g.p.y };
    for (const x of [a, b]) levelTo(g, x, 30);
    const m = hunter(g);
    // invulnerable (just woke): a is nearer but b is picked
    put(g, a, m.x + 2, m.y);
    put(g, b, m.x + 4, m.y);
    a.rt.invuln = 3;
    expect(g.engageable(a, m)).toBe(false);
    expect(g.quarry(m, 6)).toBe(b);
    tick(g);
    expect(m.target).toBe(b.ref);
    m.target = null;
    a.rt.invuln = 0;
    expect(g.quarry(m, 6)).toBe(a);
    // far outlevelled: a monster 20 levels up passes over a combat-1 player for a combat-30 one
    levelTo(g, a, 1);
    m.level = 20;
    expect(g.engageable(a, m)).toBe(false);
    expect(g.quarry(m, 6)).toBe(b);
    m.level = 13; // 12 over is still fair game
    expect(g.engageable(a, m)).toBe(true);
    levelTo(g, a, 30);
    // safe ground (the town, where they start) and quiet ground (a slime's field) are never engaged
    const [qx, qy] = [plain(g)[1].x, plain(g)[1].y];
    expect(g.world.safeAt(town.x, town.y)).toBe(true);
    put(g, a, town.x, town.y);
    expect(g.engageable(a, m)).toBe(false);
    put(g, a, qx, qy);
    expect(g.world.safeAt(qx, qy)).toBe(false);
    expect(g.quietGround(qx, qy)).toBe(true);
    expect(g.engageable(a, m)).toBe(false);
    expect(g.engageable(b, m)).toBe(true);
  });

  it("a monster's blow on the second player hurts that player only (hp, lastHurt), never the first", () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const m = hunter(g);
    put(g, b, m.x + 0.5, m.y);
    const hpA = a.ch.hp;
    const hpB = b.ch.hp;
    m.target = b.ref;
    m.atkTimer = 0;
    tick(g);
    expect(b.ch.hp).toBeLessThan(hpB);
    expect(b.rt.lastHurt).toBe(g.now);
    expect(a.ch.hp).toBe(hpA);
    expect(a.rt.lastHurt).toBe(-99);
    expect(g.actor).toBe(a);
  });

  it("a boss's quake hurts every player within 3 tiles and no one farther", () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g, 'Bryn');
    const c = second(g, 'Cass');
    const [x, y] = openGround(g);
    const m = bossAt(g, x, y);
    put(g, a, x + 1, y); // the boss's quarry
    put(g, b, x, y + 2.5);
    put(g, c, x - 3.5, y);
    for (const p of [a, b, c]) charOf(g, p).hp = 1e6;
    m.target = a.ref;
    m.atkTimer = 0;
    g.r.chance = () => true; // the quake comes (30 % a blow)
    tick(g);
    expect(a.ch.hp).toBeLessThan(1e6);
    expect(b.ch.hp).toBeLessThan(1e6);
    expect(c.ch.hp).toBe(1e6);
    expect(c.rt.lastHurt).toBe(-99);
    expect(b.rt.lastHurt).toBe(g.now);
  });

  it('posOf gives each player their own position; a removed player has none', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g, 'Bryn', 3, 0);
    put(g, b, 40.5, 41.5);
    expect(g.posOf(a.ref)).toMatchObject({ x: a.ch.x, y: a.ch.y });
    expect(g.posOf(b.ref)).toMatchObject({ x: 40.5, y: 41.5 });
    expect(g.posOf(a.ref)).not.toMatchObject({ x: 40.5 });
    g.removeActor(b.id);
    expect(g.posOf(b.ref)).toBeNull();
  });
});

describe('S3.2 death per actor', () => {
  it("one player dying keeps the other's hp, gold, position, path, action and monsters' targets on them", () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g, 'Bryn', 4, 0);
    const [mA, mB] = plain(g);
    a.ch.hp = 33;
    a.ch.gold = 1000;
    a.rt.path = [[Math.floor(a.ch.x) + 1, Math.floor(a.ch.y)]];
    a.rt.action = { type: 'attack', monster: mA };
    mA.target = a.ref;
    mB.target = b.ref;
    b.ch.gold = 1000;
    const posA = { x: a.ch.x, y: a.ch.y };
    const path = a.rt.path;
    const action = a.rt.action;
    put(g, b, a.ch.x + 20, a.ch.y); // far from the respawn point
    const bx = b.ch.x;
    g.withActor(b, () => g.hurtPlayer(1e9, 5, 'a test'));
    // b died: lost a tenth, woke up elsewhere, invulnerable, its monster let go
    expect(b.ch.gold).toBe(900);
    expect(b.ch.x).not.toBe(bx);
    expect(b.rt.invuln).toBe(4);
    expect(mB.target).toBeNull();
    // a is as it was
    expect(a.ch.hp).toBe(33);
    expect(a.ch.gold).toBe(1000);
    expect({ x: a.ch.x, y: a.ch.y }).toEqual(posA);
    expect(a.rt.path).toBe(path);
    expect(a.rt.action).toBe(action);
    expect(a.rt.invuln).toBe(0);
    expect(mA.target).toBe(a.ref);
    expect(g.actor).toBe(a);
  });

  it("a player's blows land in their own name: contribution under their ref, their own lifeOnHit heal", () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const m = plain(g)[0];
    m.maxHp = m.hp = 1e6;
    b.rt.stats.lifeOnHit = 5;
    a.rt.stats.lifeOnHit = 0;
    a.ch.hp = 10;
    b.ch.hp = 10;
    g.hitMonster(m, 40, b.ref); // struck while a acts: still b's blow
    expect(m.contrib.get(b.ref)).toBeGreaterThan(0);
    expect(m.contrib.has(SOLO_REF)).toBe(false);
    expect(b.ch.hp).toBe(15);
    expect(a.ch.hp).toBe(10);
    // and a's own, while b acts
    g.withActor(b, () => g.hitMonster(m, 40, SOLO_REF));
    expect(m.contrib.get(SOLO_REF)).toBeGreaterThan(0);
    expect(a.ch.hp).toBe(10);
    expect(b.ch.hp).toBe(15);
  });
});

describe('S3.2 scaled elites and bosses', () => {
  /** A fresh elite of 1000 health on open ground. */
  const elite = (g: Game) => {
    const m = hunter(g);
    applyElite(m, ['volatile'], 'X the Kindled');
    m.maxHp = m.hp = 1000;
    return m;
  };

  it('an elite struck by a second player grows +50 % of its own health, damage taken kept; a third: +100 %', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g, 'Bryn');
    const c = second(g, 'Cass');
    const m = elite(g);
    g.hitMonster(m, 50, a.ref); // the first player alone: nothing grows
    expect(m.maxHp).toBe(1000);
    expect(m.baseHp).toBeUndefined();
    const hpA = m.hp;
    g.hitMonster(m, 50, b.ref); // n = 2: round(1000 x 1.5)
    expect(m.maxHp).toBe(1500);
    expect(m.baseHp).toBe(1000);
    expect(m.scaledFor).toBe(2);
    // health grew by the same 500 before b's blow landed: the damage already taken stays taken
    expect(m.hp).toBeCloseTo(hpA + 500 - m.contrib.get(b.ref)!, 9);
    g.hitMonster(m, 50, a.ref); // an old striker again: no change
    expect(m.maxHp).toBe(1500);
    const hpC = m.hp;
    g.hitMonster(m, 50, c.ref); // n = 3: round(1000 x 2), +500 again
    expect(m.maxHp).toBe(2000);
    expect(m.scaledFor).toBe(3);
    expect(m.hp).toBeCloseTo(hpC + 500 - m.contrib.get(c.ref)!, 9);
  });

  it('a boss grows +70 % per extra player; capped at 5 players; never shrinks while it fights', () => {
    const g = fresh();
    g.s.rift.active = true; // a rift boss: its saved bar follows
    const names = ['Bryn', 'Cass', 'Dara', 'Eli', 'Finn'];
    const actors = [g.actor, ...names.map((n) => second(g, n))];
    const [x, y] = openGround(g);
    const m = bossAt(g, x, y);
    // n = 1: 10000; 2: x1.7; 3: x2.4; 4: x3.1; 5: x3.8; a sixth player: capped at 5, still x3.8
    const want = [10000, 17000, 24000, 31000, 38000, 38000];
    actors.forEach((p, i) => {
      g.hitMonster(m, 10, p.ref);
      expect(m.maxHp, `striker ${i + 1}`).toBe(want[i]);
    });
    expect(m.scaledFor).toBe(5);
    expect(g.s.rift.bossMaxHp).toBe(38000);
    expect(m.baseHp).toBe(10000);
    // players leave; a newcomer's first blow counts fewer on it, and it does not shrink
    g.removeActor(actors[1].id);
    g.removeActor(actors[2].id);
    g.removeActor(actors[3].id);
    const late = second(g, 'Gale');
    g.hitMonster(m, 10, late.ref);
    expect(m.maxHp).toBe(38000);
    expect(m.hp).toBeLessThanOrEqual(m.maxHp);
  });

  it('a leashed elite goes back to its own health (unscale) and heals to it', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const m = elite(g);
    put(g, a, m.x + 1, m.y);
    put(g, b, m.x + 1.5, m.y);
    g.hitMonster(m, 50, a.ref);
    g.hitMonster(m, 50, b.ref);
    expect(m.maxHp).toBe(1500);
    expect(m.hp).toBeGreaterThan(1000); // grown and wounded: more than its own health
    m.target = a.ref;
    m.x = m.homeX + 20; // dragged past the leash
    tick(g);
    expect(m.target).toBeNull();
    expect(m.maxHp).toBe(1000);
    expect(m.hp).toBe(1000);
    expect(m.scaledFor).toBe(1);
    expect(m.contrib.size).toBe(0);
  });

  it('solo: a lone player never scales anything (maxHp unchanged after many hits)', () => {
    const g = fresh();
    const e = elite(g);
    e.maxHp = e.hp = 1e6;
    const [x, y] = openGround(g);
    const boss = bossAt(g, x, y + 2);
    boss.maxHp = boss.hp = 1e6;
    for (let i = 0; i < 60; i++) {
      g.hitMonster(e, 30, SOLO_REF);
      g.hitMonster(boss, 30, SOLO_REF);
    }
    for (const m of [e, boss]) {
      expect(m.maxHp).toBe(1e6);
      expect(m.baseHp).toBeUndefined();
      expect(m.scaledFor).toBeUndefined();
    }
  });
});
