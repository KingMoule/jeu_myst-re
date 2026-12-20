// QA S3.2 (refs and combat per actor): attacks beyond the kernel's own tests. docs/design/server-s3.md "Build plan S3.2".
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'crypto';
import { Game, type Monster } from '../src/game/game';
import { newGame, saveJson } from '../src/game/save';
import { SOLO_REF, charOf, type Actor } from '../src/game/actor';
import { PAY_MIN_SHARE, killPayees } from '../src/game/shares';
import { applyElite } from '../src/game/elites';

const SEED = 3209;
const fresh = (seed = SEED) => new Game(newGame('Wick', seed), seed);
const join = (g: Game, name: string, dx = 0, dy = 0): Actor => {
  const ch = newGame(name, SEED).player;
  ch.x = g.p.x + dx;
  ch.y = g.p.y + dy;
  return g.addActor(name.toLowerCase(), `p:${name}`, ch);
};
const put = (g: Game, a: Actor, x: number, y: number) => {
  const c = charOf(g, a);
  c.x = x;
  c.y = y;
};
const plain = (g: Game) => g.monsters.filter((m) => !m.dead && m.def.id === 'moss_slime' && !m.boss && !m.elite && !m.lurk);
/** A walkable tile about `r` tiles from (x, y) towards +x, searched outwards. */
const tileNear = (g: Game, x: number, y: number, r: number): [number, number] => {
  for (let k = r; k < r + 20; k++) {
    const tx = Math.floor(x + k);
    const ty = Math.floor(y);
    if (g.world.walkable(tx, ty) && g.world.findPath(x, y, tx, ty)) return [tx, ty];
  }
  throw new Error('no walkable tile');
};
const elite = (g: Game, hp = 1000): Monster => {
  const m = plain(g)[0];
  m.def = { ...m.def, aggro: 0, behavior: undefined };
  applyElite(m, ['volatile'], 'Q the Kindled');
  m.maxHp = m.hp = hp;
  return m;
};

describe('QA S3.2: shares at the edges', () => {
  it('the 5 % floor: exactly 5 % is paid (w 0.06), a hair under is not', () => {
    const g = fresh();
    const b = join(g, 'Bryn');
    const m = plain(g)[0];
    m.contrib.set(SOLO_REF, 95);
    m.contrib.set(b.ref, 5);
    expect(killPayees(g, m, SOLO_REF, false).map((p) => [p.a.id, +p.w.toFixed(9)])).toEqual([[SOLO_REF, 1], [b.id, 0.06]]);
    m.contrib.set(b.ref, 4.999);
    expect(killPayees(g, m, b.ref, false).map((p) => p.a.id)).toEqual([SOLO_REF]);
  });

  it('w is always in (0, 1] and finite, whoever is on it (2-5 players, adventurers, players gone)', () => {
    const g = fresh();
    const ps = [g.actor, join(g, 'Bryn'), join(g, 'Cass'), join(g, 'Dara'), join(g, 'Eli')];
    let sd = 99;
    const r = () => ((sd = (sd * 1103515245 + 12345) & 0x7fffffff) / 0x80000000);
    const m = plain(g)[0];
    let paidCases = 0;
    for (let c = 0; c < 2000; c++) {
      m.contrib.clear();
      const n = 2 + Math.floor(r() * 4);
      for (let i = 0; i < n; i++) m.contrib.set(ps[i].ref, r() < 0.1 ? 0 : r() * 1000);
      if (r() < 0.5) m.contrib.set('a3', r() * 2000);
      if (r() < 0.3) m.contrib.set('p:Gone', r() * 500);
      const pay = killPayees(g, m, ps[0].ref, false);
      const total = [...m.contrib.values()].reduce((s, v) => s + v, 0);
      for (const p of pay) {
        expect(Number.isFinite(p.w)).toBe(true);
        expect(p.w).toBeGreaterThan(0);
        expect(p.w).toBeLessThanOrEqual(1);
        expect(m.contrib.get(p.a.ref)!).toBeGreaterThanOrEqual(total * PAY_MIN_SHARE);
      }
      if (pay.length) paidCases++;
    }
    expect(paidCases).toBeGreaterThan(1500);
  });

  it('join order does not change who is paid nor how much (payees follow first strike, not the roster)', () => {
    const run = (order: string[]) => {
      const g = fresh();
      const by: Record<string, Actor> = {};
      for (const n of order) by[n] = join(g, n);
      const m = plain(g)[0];
      m.contrib.set(by.Cass.ref, 30);
      m.contrib.set(SOLO_REF, 50);
      m.contrib.set(by.Bryn.ref, 20);
      return killPayees(g, m, SOLO_REF, false).map((p) => [p.a.ref, +p.w.toFixed(9)]);
    };
    const one = run(['Bryn', 'Cass']);
    expect(one).toEqual(run(['Cass', 'Bryn']));
    expect(one.map(([r]) => r)).toEqual(['p:Cass', SOLO_REF, 'p:Bryn']);
  });

  it("a blow dealt in another player's name (a cleave, a thorn) kills for them: they alone are paid, the loot is theirs", () => {
    const g = fresh();
    const b = join(g, 'Bryn', 1, 0);
    const m = plain(g)[0];
    m.gold = 50;
    const before = g.loot.length;
    const k0 = b.ch.stats.kills;
    const a0 = g.p.stats.kills;
    g.hitMonster(m, m.hp * 10, b.ref); // the solo player acts
    expect(m.dead).toBe(true);
    expect(g.actor.ref).toBe(SOLO_REF);
    expect(b.ch.stats.kills).toBe(k0 + 1);
    expect(g.p.stats.kills).toBe(a0);
    const drops = g.loot.slice(before);
    expect(drops.length).toBeGreaterThan(0);
    for (const l of drops) expect(l.owner).toBe(b.ref);
  });

  it('pity: whole numbers solo, fractions only with two players', () => {
    const g = fresh();
    const m0 = plain(g)[0];
    const p0 = g.p.pity;
    g.hitMonster(m0, m0.hp * 10, SOLO_REF);
    expect(g.p.pity).toBe(p0 + 1);
    const b = join(g, 'Bryn');
    const m = plain(g)[0];
    m.contrib.set(SOLO_REF, 50);
    m.contrib.set(b.ref, 50);
    const pb = b.ch.pity;
    g.killMonster(m, SOLO_REF);
    expect(g.p.pity).toBeCloseTo(p0 + 1.6, 9);
    expect(b.ch.pity).toBeCloseTo(pb + 0.6, 9);
  });
});

describe('QA S3.2: scaling at the edges', () => {
  it('five players and a sixth on an elite: +50 % each up to 5 (x3), the sixth changes nothing; hp never above maxHp', () => {
    const g = fresh();
    const ps = [g.actor, ...['Bryn', 'Cass', 'Dara', 'Eli', 'Finn'].map((n) => join(g, n))];
    const m = elite(g, 1000);
    const want = [1000, 1500, 2000, 2500, 3000, 3000];
    ps.forEach((p, i) => {
      g.hitMonster(m, 5, p.ref);
      expect(m.maxHp, `striker ${i + 1}`).toBe(want[i]);
      expect(m.hp).toBeLessThanOrEqual(m.maxHp);
    });
  });

  it('a leash, then a fresh pair: it grows again from its own health, not from the grown one', () => {
    const g = fresh();
    const b = join(g, 'Bryn');
    const c = join(g, 'Cass');
    const m = elite(g, 1000);
    m.def = { ...m.def, aggro: 6 };
    for (const p of [g.actor, b, c]) g.hitMonster(m, 5, p.ref);
    expect(m.maxHp).toBe(2000);
    m.target = SOLO_REF;
    m.x = m.homeX + 20;
    g.updateMonsters(0.1);
    expect([m.maxHp, m.hp, m.contrib.size]).toEqual([1000, 1000, 0]);
    g.hitMonster(m, 5, b.ref);
    g.hitMonster(m, 5, c.ref);
    expect(m.maxHp).toBe(1500);
    expect(m.baseHp).toBe(1000);
  });

  // (QA S3.2 #1, fixed in the kernel: a grown non-boss whose players are all gone gives its growth back)
  it('a scaled elite whose fight ends without a leash (its players gone) gives the growth back before it heals', () => {
    const g = fresh();
    const b = join(g, 'Bryn');
    const c = join(g, 'Cass');
    const m = elite(g, 1000);
    g.hitMonster(m, 100, b.ref);
    g.hitMonster(m, 100, c.ref);
    expect(m.maxHp).toBe(1500);
    m.target = c.ref;
    g.removeActor(b.id);
    g.removeActor(c.id);
    expect(m.target).toBeNull();
    put(g, g.actor, m.x + 40, m.y); // the one left is far away
    for (let i = 0; i < 600; i++) g.updateMonsters(0.1);
    // plan §3: "a leash or a give-up of a non-boss calls unscale (back to baseHp) before it heals"
    expect(m.maxHp).toBe(1000);
    expect(m.hp).toBeLessThanOrEqual(1000);
  });
  
  it('two players grow an elite and both die: a newcomer alone does not meet it grown further (x2)', () => {
    const g = fresh();
    const b = join(g, 'Bryn', 1, 0);
    const m = elite(g, 1000);
    g.hitMonster(m, 100, g.actor.ref);
    g.hitMonster(m, 100, b.ref);
    expect(m.maxHp).toBe(1500);
    m.target = b.ref;
    g.withActor(b, () => g.hurtPlayer(1e9, 1, 'QA'));
    g.hurtPlayer(1e9, 1, 'QA');
    for (let i = 0; i < 300; i++) g.updateMonsters(0.1); // both woke in town; it idles and heals
    const c = join(g, 'Cass', 0, 0);
    put(g, c, m.x + 1, m.y);
    g.hitMonster(m, 5, c.ref);
    expect(m.maxHp).toBeLessThanOrEqual(1000);
  });
});

describe('QA S3.2: a player leaves or dies mid-fight', () => {
  it('leaving mid-fight: no throw, no orphan target, the other is paid; the leaver\'s loot stays locked, then expires', () => {
    const g = fresh();
    const a = g.actor;
    const [tx, ty] = tileNear(g, g.p.x, g.p.y, 6);
    const b = join(g, 'Bryn', tx + 0.5 - g.p.x, ty + 0.5 - g.p.y);
    // b's own loot lies at a's feet
    g.withActor(b, () => g.dropLoot(a.ch.x, a.ch.y, null, 77));
    const theirs = g.loot[g.loot.length - 1];
    expect(theirs.owner).toBe(b.ref);
    const m = elite(g, 1000);
    m.x = a.ch.x + 1;
    m.y = a.ch.y;
    g.hitMonster(m, 300, b.ref);
    g.hitMonster(m, 200, a.ref);
    m.target = b.ref;
    g.removeActor(b.id);
    expect(m.target).toBeNull();
    expect(g.monsters.some((x) => x.target === b.ref)).toBe(false);
    const ga = a.ch.gold;
    expect(() => { for (let i = 0; i < 30; i++) g.update(1 / 30); }).not.toThrow();
    expect(g.pickUp(theirs)).toBe(false);
    g.clickWorld(theirs.x, theirs.y);
    expect(g.action?.type).not.toBe('loot');
    expect(theirs.gold).toBe(77);
    // a finishes it: the one player left on it is paid by today's rule (plan §3 "0 or 1": weight 1)
    expect(killPayees(g, m, a.ref, false).map((p) => [p.a.id, p.w])).toEqual([[SOLO_REF, 1]]);
    expect(() => g.hitMonster(m, 1e6, a.ref)).not.toThrow();
    expect(m.dead).toBe(true);
    // the locked loot is never a's, and it is gone after its 180 s
    for (let i = 0; i < 30 * 185; i++) g.update(1 / 30);
    expect(g.loot.includes(theirs)).toBe(false);
    expect(a.ch.gold - ga).not.toBe(77);
  });

  it("dying mid-fight: only the dead player's monsters drop them; the elite fights on with the other", () => {
    const g = fresh();
    const a = g.actor;
    const b = join(g, 'Bryn', 1, 0);
    const m1 = elite(g, 5000);
    const m2 = plain(g)[1];
    g.hitMonster(m1, 10, a.ref);
    g.hitMonster(m1, 10, b.ref);
    m1.target = b.ref;
    m2.target = a.ref;
    g.withActor(b, () => g.hurtPlayer(1e9, 1, 'QA'));
    expect(m1.target).toBeNull();
    expect(m2.target).toBe(a.ref);
    expect(a.ch.hp).toBeGreaterThan(0);
    // the dead one still struck it: they are paid when it falls (present players with their share)
    m1.contrib.set(a.ref, 500);
    m1.contrib.set(b.ref, 500);
    expect(killPayees(g, m1, a.ref, false).map((p) => p.a.id)).toEqual([SOLO_REF, b.id]);
  });
});

describe('QA S3.2: personal loot through every door', () => {
  it("the S2 host's loot intent path (action + walk) never takes another's loot; the action ends", () => {
    const g = fresh();
    const a = g.actor;
    const b = join(g, 'Bryn', 40, 0); // far away: the owner does not pick it up first
    const [tx, ty] = tileNear(g, g.p.x, g.p.y, 3);
    g.withActor(b, () => g.dropLoot(tx + 0.5, ty + 0.5, null, 55));
    const l = g.loot[g.loot.length - 1];
    const ga = a.ch.gold;
    g.action = { type: 'loot', loot: l };
    g.walkTo(tx, ty);
    for (let i = 0; i < 30 * 8; i++) g.update(1 / 30);
    expect(l.gold).toBe(55);
    expect(a.ch.gold).toBe(ga);
    expect(a.rt.action).toBeNull();
    expect(Math.hypot(a.ch.x - l.x, a.ch.y - l.y)).toBeLessThan(1.6);
  });

  it('a keeper-only realm (one player + keeper): the player\'s kill loot is theirs, realm-phase loot is free', () => {
    const g = fresh();
    const k = newGame('Keeper', SEED).player;
    g.useKeeper(k);
    const m = plain(g)[0];
    m.gold = 40;
    const before = g.loot.length;
    g.hitMonster(m, m.hp * 10, SOLO_REF);
    const drops = g.loot.slice(before);
    expect(drops.length).toBeGreaterThan(0);
    for (const l of drops) expect(l.owner).toBe(SOLO_REF);
    g.withActor(g.keeper!, () => g.dropLoot(g.p.x, g.p.y, null, 10));
    expect(g.loot[g.loot.length - 1].owner).toBeUndefined();
    // and the player takes their own
    for (const l of drops) expect(g.pickUp(l)).toBe(true);
  });
});

describe('QA S3.2: determinism with two actors', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  const run = () => {
    // the wall clock and Math.random pinned as in scripts/simhash.ts (cosmetic clocks read them)
    vi.useFakeTimers({ toFake: ['Date'], now: 1797000000000 });
    let sd = 12345;
    vi.spyOn(Math, 'random').mockImplementation(() => (sd = (sd * 1103515245 + 12345) & 0x7fffffff) / 0x80000000);
    const g = fresh(4711);
    const [tx, ty] = tileNear(g, g.p.x, g.p.y, 4);
    const b = join(g, 'Bryn', tx + 0.5 - g.p.x, ty + 0.5 - g.p.y);
    for (const p of [g.actor, b]) {
      charOf(g, p).xp.combat = 300000;
      g.withActor(p, () => g.recalc());
    }
    const ms = plain(g).slice(0, 12);
    for (let i = 0; i < 30 * 90; i++) {
      if (i % 150 === 0) {
        const m = ms.find((x) => !x.dead);
        if (m) {
          for (const p of [g.actor, b]) {
            put(g, p, m.x + (p === b ? -0.7 : 0.7), m.y);
            p.rt.path = [];
            p.rt.action = { type: 'attack', monster: m };
          }
        }
      }
      g.update(1 / 30);
    }
    expect(g.p.stats.kills).toBeGreaterThan(2);
    expect(b.ch.stats.kills).toBeGreaterThan(2);
    return createHash('sha1').update(saveJson(g.s)).update(JSON.stringify(b.ch)).update(JSON.stringify(g.loot)).digest('hex');
  };

  it('the same seed twice gives the same realm', () => {
    expect(run()).toBe(run());
  });
});
