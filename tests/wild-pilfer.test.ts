import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { PILFER_FINDS } from '../src/data/wildlands';
import { SIDESTEP_WITS, behaviorTakenMul, hazardMonsters } from '../src/game/behaviors';
import type { Game, GroundLoot, Monster } from '../src/game/game';
import { geoMix } from '../src/game/realm/geo';
import { monsterExtra } from '../src/game/realm/wire';
import { DEN2_FAR, DEN2_NEAR, DEN2_ONE_IN, DEN_TIME, FIND_TIME, PILFER_CUT, PILFER_GEAR, PILFER_ROAM, PILFER_TURN, PILFER_WARY, cutOff, denned, pickUp, pilferDeath, secondHole } from '../src/game/wild/pilfer';
import { by, setup, tick } from './wild-kit';

const BROCK = 'filchbrock';

/** Out `out` tiles west of its hole (on cleared ground), and the player `px` tiles east of the hole (negative: west). It has the one hole, or a second at `two` from the first. */
function abroad(out: number, px: number, two?: [dx: number, dy: number]) {
  const s = setup(BROCK, px);
  tick(s.g, 0.02); // (its hole is made where it lives)
  s.m.den2 = two && [s.x + two[0], s.y + two[1]];
  s.m.fleeUntil = s.m.bolts = s.m.runTo = undefined;
  s.m.x = s.x - out;
  s.m.wx = s.m.x;
  s.m.wy = s.m.y;
  s.m.wanderAt = s.g.now + 1e6;
  return s;
}
const said = (g: Game, text: string) => g.floaters.some((f) => f.text === text);
const from = (m: Monster) => Math.hypot(m.x - m.den![0], m.y - m.den![1]);
/** The first adventurer, up and about at (x, y) and after `m` (or after nothing). */
function adventurer(g: Game, x: number, y: number, m: Monster | null) {
  const a = g.s.agents[0];
  g.sim.stats(a);
  a.online = true;
  a.hp = 1e9;
  a.x = x;
  a.y = y;
  g.sim.rt.get(a.id)!.target = m;
  return a;
}
/** What pilferDeath leaves for the player of what it picked up at a minute of the game's clock, killed much later. */
function find(g: Game, m: Monster, minute: number): GroundLoot[] {
  g.s.time = minute * 60 + 1;
  pickUp(g, m);
  g.s.time += 600;
  g.loot.length = 0;
  pilferDeath(g, m, 'player', [{ a: g.actor, w: 1 }]);
  return [...g.loot];
}
const minuteFor = (m: Monster, want: (roll: number) => boolean) => {
  for (let k = 1; k < 5000; k++) if (want(geoMix(m.id, k) % 100)) return k;
  throw new Error('no such minute');
};

describe('the pilferer (ticket W1-A: src/game/wild/pilfer.ts)', () => {
  it('wanders PILFER_ROAM from its hole with its find in sight, and never strikes first', () => {
    const { g, m, x, y } = setup(BROCK, 30);
    let far = 0;
    tick(g, 240, () => void (m.den && (far = Math.max(far, from(m)))), 0.1);
    expect(m.den).toEqual([x, y]);
    expect(m.carrying).toBe(true);
    expect(far).toBeGreaterThan(4.5); // (farther than the ordinary wander of 3 each way)
    expect(far).toBeLessThanOrEqual(PILFER_ROAM + 0.2);
    expect([m.target, m.fleeUntil, m.dennedUntil]).toEqual([null, undefined, undefined]);

    // right beside it, away from its hole: it runs, and lifts no paw
    const near = abroad(6, -7);
    tick(near.g, 3);
    expect(near.m.target).toBeNull();
    expect(near.g.p.hp).toBe(1e9);
  });

  it('a page is told where its hole is from its first moment awake, and it is no hazard to anyone', () => {
    const { g, m } = abroad(3, 20);
    expect(monsterExtra(m)).toMatchObject({ den: m.den, carrying: true });
    expect(hazardMonsters(g)).toEqual([]);
  });

  it('noticed within PILFER_WARY or struck, it runs for the hole; reaching it, nothing can touch it for DEN_TIME', () => {
    const { g, m, x } = abroad(6, -10);
    expect(m.fleeUntil).toBeUndefined();
    g.p.x = m.x - (PILFER_WARY - 0.5);
    tick(g, 0.02);
    expect(m.fleeUntil).toBeDefined();
    expect(said(g, 'runs for it!')).toBe(true);
    const was = m.x;
    tick(g, 0.5);
    expect(m.x - was).toBeCloseTo(m.def.speed * 1.75 * 0.5, 0);
    expect(m.target).toBeNull();
    tick(g, 1.5);
    expect(denned(m)).toBe(true);
    expect(from(m)).toBeLessThanOrEqual(0.5);
    expect([m.carrying, m.fleeUntil, m.target]).toEqual([false, undefined, null]);
    expect(Math.abs(m.x - x)).toBeLessThanOrEqual(0.5);

    g.p.x = x + 30;
    m.hp = 5;
    m.contrib.set('player', 3);
    expect(behaviorTakenMul(g, m, 'player')).toBe(0);
    g.hitMonster(m, 1e9, 'player');
    expect([m.hp, m.dead, m.target]).toEqual([5, false, null]);
    tick(g, DEN_TIME - 2, undefined, 0.1);
    expect(denned(m)).toBe(true);
    tick(g, 2, undefined, 0.1);
    expect([denned(m), m.hp, m.contrib.size, m.carrying, m.target]).toEqual([false, m.maxHp, 0, false, null]);
    tick(g, FIND_TIME - DEN_TIME, undefined, 0.1);
    expect(m.carrying).toBe(true);

    // struck from beyond its wariness: off it goes, hurt
    const far = abroad(6, -15);
    far.g.hitMonster(far.m, 100, 'player');
    expect(far.m.hp).toBeLessThan(far.m.maxHp);
    expect([far.m.target, far.m.fleeUntil !== undefined]).toEqual([null, true]);
    far.g.hitMonster(far.m, 100, 'player');
    expect(far.m.target).toBeNull();
    tick(far.g, 3);
    expect(denned(far.m)).toBe(true);
  });

  it('a fighter by the hole or on its line ahead cuts it off: it drops nothing yet, turns and fights, and a blow on it then counts 1.4', () => {
    for (const [name, px, py] of [['by the hole', 1, 0], ['on the line', -3, 0], ['beside the line', -3, PILFER_CUT - 0.2]] as const) {
      const { g, m, y } = abroad(6, px);
      g.p.y = y + py;
      expect(behaviorTakenMul(g, m, 'player'), name).toBe(1);
      g.hitMonster(m, 10, 'player');
      tick(g, 0.1);
      expect([m.target, m.fleeUntil, denned(m), g.loot.length], name).toEqual(['player', undefined, false, 0]);
      expect(said(g, 'cornered!'), name).toBe(true);
      expect(behaviorTakenMul(g, m, 'player'), name).toBe(1.4);
      // struck again it stays and fights
      g.hitMonster(m, 10, 'player');
      tick(g, 4);
      expect([m.target, m.fleeUntil, denned(m)], name).toEqual(['player', undefined, false]);
      expect(g.p.hp, name).toBeLessThan(1e9);
    }
    // behind it, or well off the line, is no help: it gets home
    for (const [name, px, py] of [['behind', -9, 0], ['off the line', -3, PILFER_CUT + 1]] as const) {
      const { g, m, y } = abroad(6, px);
      g.p.y = y + py;
      tick(g, 2.5);
      expect([denned(m), m.target], name).toEqual([true, null]);
    }

    // once it has lost whom it fought, it runs again
    const { g, m } = abroad(6, -3);
    tick(g, 0.1);
    expect(m.target).toBe('player');
    g.p.x = m.den![0] - 40;
    m.target = null;
    tick(g, 0.1);
    g.hitMonster(m, 10, 'player');
    expect([m.target, m.fleeUntil !== undefined]).toEqual([null, true]);
  });

  it('with no way home it turns on whoever is after it', () => {
    const { g, m, x, y } = abroad(6, -8);
    const w = g.world as import('../src/game/world').World;
    for (let dy = -5; dy <= 5; dy++) w.solid[w.idx(Math.floor(x) - 3, Math.floor(y) + dy)] = 1;
    g.hitMonster(m, 10, 'player');
    tick(g, 0.8);
    expect([m.target, m.fleeUntil !== undefined]).toEqual([null, true]);
    tick(g, 1.4);
    expect([m.target, m.fleeUntil, denned(m)]).toEqual(['player', undefined, false]);
    expect(said(g, 'cornered!')).toBe(true);
  });

  it('it cannot be shut in: whoever stands at the hole as it comes out finds it cornered', () => {
    const { g, m, x } = abroad(6, -10);
    g.p.x = m.x - 2;
    tick(g, 2.5);
    expect(denned(m)).toBe(true);
    g.p.x = x + PILFER_CUT - 0.2;
    tick(g, DEN_TIME, undefined, 0.1);
    expect([denned(m), m.target, m.hp]).toEqual([false, 'player', m.maxHp]);
    expect(behaviorTakenMul(g, m, 'player')).toBe(1.4);
  });

  it('stays under, silently, while a player who has not cut it off is about, and comes up once they are gone', () => {
    const { g, m, x } = abroad(6, -10);
    g.p.x = m.x - 2;
    tick(g, 2.5);
    expect(denned(m)).toBe(true);
    g.p.x = x + 3;
    g.floaters.length = 0;
    let up = 0;
    tick(g, 120, () => void (denned(m) || up++), 0.1);
    expect([up, denned(m), g.floaters.length]).toEqual([0, true, 0]);
    g.p.x = x + 30;
    tick(g, 0.2, undefined, 0.1);
    expect([denned(m), m.target, m.fleeUntil, m.carrying]).toEqual([false, null, undefined, true]);
  });

  it('killed while carrying, it leaves its find beside its drops; killed empty, its drops alone', () => {
    const fall = (carrying: boolean) => {
      const { g, m } = setup(BROCK, 1.2);
      tick(g, 0.02);
      m.carrying = carrying;
      g.hitMonster(m, 1e9, 'player');
      expect(m.dead).toBe(true);
      return { g, m, loot: g.loot.map((l) => (l.entry?.kind === 'mat' ? `${l.entry.id} ${l.entry.qty}` : (l.entry?.item.base ?? `${l.gold}g`))) };
    };
    const full = fall(true);
    const empty = fall(false);
    expect(full.loot.length).toBe(empty.loot.length + 1);
    expect(full.loot.slice(0, empty.loot.length)).toEqual(empty.loot);

    // killed with no paid player: no find
    const { g, m } = setup(BROCK, 5);
    pilferDeath(g, m, 'a1', []);
    expect(g.loot).toEqual([]);

    // the rows of PILFER_FINDS, by the hash
    let lo = 0;
    for (const row of PILFER_FINDS) {
      const top = Math.min(row.upTo, 100 - PILFER_GEAR);
      const loot = find(g, m, minuteFor(m, (roll) => roll >= lo && roll < top));
      expect(loot.map((l) => l.entry)).toEqual([{ kind: 'mat', id: row.id, qty: row.qty }]);
      lo = row.upTo;
    }
  });

  it('PILFER_GEAR in 100 finds are one piece of gear of its own level, Rare or better, by a hash and no dice: the same beast with a find of the same minute leaves the same piece', () => {
    const { g, m } = setup(BROCK, 5);
    const minute = minuteFor(m, (roll) => roll >= 100 - PILFER_GEAR);
    const piece = (game: Game) => {
      const [l, ...more] = find(game, m, minute);
      expect(more).toEqual([]);
      expect(l.entry?.kind).toBe('item');
      return l.entry?.kind === 'item' ? { ...l.entry.item, uid: '' } : null;
    };
    const first = piece(g)!;
    expect(first.ilvl).toBe(m.level);
    expect(first.rarity).toBeGreaterThanOrEqual(2);
    expect(said(g, 'it had THAT?')).toBe(true);
    g.r = new RNG(999);
    expect(piece(g)).toEqual(first);

    // what gleams is what falls, whenever it is killed
    let gear = 0;
    let low = 9;
    const id = m.id;
    for (let k = 0; k < 3000; k++) {
      m.id = id + k;
      const [l] = find(g, m, minute);
      expect(!!m.gleam).toBe(l.entry?.kind === 'item');
      if (l.entry?.kind !== 'item') continue;
      gear++;
      low = Math.min(low, l.entry.item.rarity);
    }
    expect(gear / 3000).toBeGreaterThan(0.02);
    expect(gear / 3000).toBeLessThan(0.04);
    expect(low).toBe(2);
  });

  it('its find is settled as it sets out and as it finds another, told to the page as a gleam and no more, and gone when it goes under', () => {
    const { g, m, x } = abroad(6, -10);
    const first = m.find;
    expect(first).toBe(geoMix(m.id, Math.floor(g.now / 60)));
    g.p.x = x + 30;
    tick(g, 180, undefined, 0.1);
    expect(m.find).toBe(first);
    m.gleam = true;
    expect(monsterExtra(m)).toMatchObject({ gleam: true, carrying: true });
    expect(monsterExtra(m)).not.toHaveProperty('find');
    [m.x, m.y] = [x - 6, m.den![1]];
    g.p.x = x - 8;
    tick(g, 3);
    expect(denned(m)).toBe(true);
    expect([m.carrying, m.find, m.gleam, m.runTo]).toEqual([false, undefined, undefined, undefined]);
    expect(monsterExtra(m)).not.toHaveProperty('gleam');
    g.p.x = x + 30;
    tick(g, FIND_TIME + 1, undefined, 0.1);
    expect([m.carrying, m.find]).toEqual([true, geoMix(m.id, Math.floor((g.now - 1) / 60))]);
  });

  it('about one home in DEN2_ONE_IN has a second hole: on open ground, near, a clear run from the first, the same each time', () => {
    const solo = setup(BROCK, 30).g;
    const live = by('wl_reeds').g;
    for (const [name, g] of [['solo', solo], ['realm', live]] as const) {
      const w = g.world;
      const [ox, oy] = [Math.floor(g.p.x), Math.floor(g.p.y)];
      let homes = 0;
      let two = 0;
      let left = 0;
      for (let dy = -30; dy < 30; dy++)
        for (let dx = -30; dx < 30; dx++) {
          const [hx, hy] = [ox + dx + 0.5, oy + dy + 0.5];
          if (!w.walkable(ox + dx, oy + dy) || w.safeAt(hx, hy)) continue;
          homes++;
          const den2 = secondHole(g, hx, hy);
          expect(secondHole(g, hx, hy)).toEqual(den2);
          if (!den2) continue;
          two++;
          const far = Math.hypot(den2[0] - hx, den2[1] - hy);
          expect(far).toBeGreaterThanOrEqual(DEN2_NEAR);
          expect(far).toBeLessThanOrEqual(DEN2_FAR);
          expect(w.walkable(Math.floor(den2[0]), Math.floor(den2[1])) && !w.safeAt(den2[0], den2[1])).toBe(true);
          // (it can be run, as a beast runs, from either to the other)
          for (const [fx, fy, tx, ty] of [[hx, hy, ...den2], [...den2, hx, hy]]) {
            const e = { x: fx, y: fy };
            let d = far;
            for (let k = 0; k < 120 && d > 0.45; k++) {
              g.moveEntity(e, ((tx - e.x) / d) * 0.08, ((ty - e.y) / d) * 0.08);
              d = Math.hypot(tx - e.x, ty - e.y);
            }
            left = Math.max(left, d);
          }
        }
      expect(left, name).toBeLessThanOrEqual(0.5);
      expect(homes, name).toBeGreaterThan(500);
      expect(two / homes, name).toBeGreaterThan(0.2);
      expect(two / homes, name).toBeLessThan(1 / DEN2_ONE_IN + 0.05);
    }
    // walled in, there is none
    const { g, x, y } = setup(BROCK, 30);
    const w = g.world as import('../src/game/world').World;
    let at = 0;
    while (at < 6 && !secondHole(g, x + at, y)) at++;
    expect(at).toBeLessThan(6);
    const h = [x + at, y];
    for (let dy = -9; dy <= 9; dy++) for (let dx = -9; dx <= 9; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) > 2) w.solid[w.idx(Math.floor(h[0]) + dx, Math.floor(h[1]) + dy)] = 1;
    expect(secondHole(g, h[0], h[1])).toBeUndefined();
  });

  it('with two holes it takes the nearer, turns for the other when that is cut off, and is cornered only with both cut off', () => {
    // nobody in the way: the nearer (the second, here), and it comes up where it went down
    const near = abroad(6, -11, [-3, 4]);
    expect(monsterExtra(near.m)).toMatchObject({ den: near.m.den, den2: near.m.den2 });
    near.g.hitMonster(near.m, 10, 'player');
    tick(near.g, 3);
    expect(denned(near.m)).toBe(true);
    expect(Math.hypot(near.m.x - near.m.den2![0], near.m.y - near.m.den2![1])).toBeLessThanOrEqual(0.5);
    near.g.p.x = near.x; // (somebody at the first hole has not cut off the one it is down)
    tick(near.g, DEN_TIME + 5, undefined, 0.1);
    expect([denned(near.m), near.m.target]).toEqual([true, null]);
    [near.g.p.x, near.g.p.y] = near.m.den2!;
    tick(near.g, 0.2, undefined, 0.1);
    expect([denned(near.m), near.m.target]).toEqual([false, 'player']);

    // each cut off in turn, from the start or halfway: down the other
    for (const [name, first] of [['the first', true], ['the second', false]] as const)
      for (const wait of [0, 0.5]) {
        const { g, m } = abroad(6, -20, [0, -5]);
        g.hitMonster(m, 10, 'player');
        tick(g, wait + 0.02);
        const [cut, left] = first ? [m.den!, m.den2!] : [m.den2!, m.den!];
        [g.p.x, g.p.y] = cut;
        tick(g, 3.5);
        expect([denned(m), m.target], name).toEqual([true, null]);
        expect(Math.hypot(m.x - left[0], m.y - left[1]), name).toBeLessThanOrEqual(0.5);
        expect(said(g, 'cornered!')).toBe(false);
      }

    // both: by one who stands close before it, or by two
    const close = abroad(6, -5, [0, -5]);
    close.g.p.y -= 0.5;
    close.g.hitMonster(close.m, 10, 'player');
    tick(close.g, 0.1);
    expect([close.m.target, close.m.fleeUntil, close.m.runTo]).toEqual(['player', undefined, undefined]);
    const { g, m, x, y } = abroad(6, 0, [0, -5]);
    const a = adventurer(g, x, y - 5, m);
    g.hitMonster(m, 10, 'player');
    tick(g, 0.1);
    expect(m.fleeUntil).toBeUndefined();
    expect(['player', a.id]).toContain(m.target);
    expect(said(g, 'cornered!')).toBe(true);
    expect(behaviorTakenMul(g, m, 'player')).toBe(1.4);
  });

  it('one who stands at the hole on quiet ground cuts it off: it turns on them only if they have struck it, else on who has', () => {
    for (const struck of [true, false]) {
      const { g, m, x, y } = abroad(6, 0);
      g.quietGround = (qx, qy) => Math.hypot(qx - x, qy - y) < 3;
      expect(g.engageable(g.roster[0], m)).toBe(false);
      const a = adventurer(g, x - 9, y, m);
      g.hitMonster(m, 10, struck ? 'player' : a.id);
      if (struck) g.sim.rt.get(a.id)!.target = null;
      tick(g, 0.1);
      expect([denned(m), m.fleeUntil, m.target]).toEqual([false, undefined, struck ? 'player' : a.id]);
    }
    // nobody has struck it, and nobody else is about: it is left in peace
    const { g, m, x, y } = abroad(2, 0);
    g.quietGround = (qx, qy) => Math.hypot(qx - x, qy - y) < 9;
    tick(g, 5);
    expect([m.target, m.fleeUntil]).toEqual([null, undefined]);
  });

  it('it turns on nobody farther off than PILFER_TURN: cut off by one it may not fight, it only stops', () => {
    for (const near of [true, false]) {
      const { g, m, x, y } = abroad(6, 0);
      g.quietGround = (qx, qy) => Math.hypot(qx - x, qy - y) < 3;
      const far = adventurer(g, m.x - PILFER_TURN + (near ? 0.5 : -0.5), y, m);
      g.hitMonster(m, 10, far.id);
      tick(g, 0.1);
      expect([m.fleeUntil, m.runTo, m.target]).toEqual([undefined, undefined, near ? far.id : null]);
      expect(said(g, 'cornered!')).toBe(near);
    }
  });

  it('no way to one hole, it tries the other; no way to either, it turns', () => {
    for (const both of [false, true]) {
      const { g, m, x, y } = abroad(5, -9, [-5, -5]);
      m.y = m.wy = y + 1;
      const w = g.world as import('../src/game/world').World;
      const wall = (wx: number, wy: number) => (w.solid[w.idx(Math.floor(wx), Math.floor(wy))] = 1);
      // (the first hole behind a wall from top to bottom; the second open, or shut off as well)
      for (let dy = -6; dy <= 6; dy++) wall(x - 2, y + dy);
      if (both) for (let dx = -12; dx <= -2; dx++) wall(x + dx, y - 2);
      m.runTo = undefined;
      g.hitMonster(m, 10, 'player');
      m.runTo = m.den; // (it had set out for the first)
      let turned = false;
      tick(g, 11, () => (turned ||= m.target === 'player'));
      expect([denned(m), turned]).toEqual(both ? [false, true] : [true, false]);
    }
  });

  it('adventurers after one with two holes make for the one it runs to, and one who holds the other stays by it', () => {
    const { g, m, x, y } = abroad(6, -20, [0, -5]);
    const who = { id: 'a1', x: m.x - 2, y };
    expect(cutOff(g, who, m, 1)).toEqual({ x, y });
    expect(cutOff(g, { id: 'a2', x: x + 1, y: y - 5 }, m, 1)).toEqual({ x, y: y - 5 });
    // one at each, both after it: cornered
    const a = adventurer(g, x, y, m);
    tick(g, 0.1);
    expect(m.runTo).toBe(m.den2);
    expect(cutOff(g, who, m, 1)).toEqual({ x, y: y - 5 });
    expect(cutOff(g, a, m, 1)).toEqual({ x, y });
    const b = g.s.agents[1];
    g.sim.stats(b);
    Object.assign(b, { online: true, hp: 1e9, x, y: y - 5 });
    g.sim.rt.get(b.id)!.target = m;
    tick(g, 0.1);
    expect([a.id, b.id]).toContain(m.target);
    expect(m.fleeUntil).toBeUndefined();
  });

  it('nobody is ever robbed: loot on the ground by it stays where it is', () => {
    const { g, m, x, y } = abroad(4, -15);
    g.p.inv.fill(null);
    g.p.inv[0] = { kind: 'mat', id: 'hide', qty: 3 };
    g.dropLoot(m.x + 0.5, y, { kind: 'mat', id: 'burl_oak', qty: 1 }, 0);
    g.dropLoot(x, y, null, 50);
    const loot = structuredClone(g.loot);
    const bags = structuredClone(g.p.inv);
    tick(g, 5, undefined, 0.1);
    g.hitMonster(m, 10, 'player');
    tick(g, DEN_TIME + FIND_TIME, undefined, 0.1);
    expect(g.loot).toEqual(loot);
    expect(g.p.inv).toEqual(bags);
  });

  it('adventurers who notice go to the hole, and do not swing at one that is denned', () => {
    const { g, m, x, y } = abroad(6, -20);
    const who = { id: 'a1', x: m.x - PILFER_WARY - 1, y };
    expect(cutOff(g, who, m, 1)).toBeNull();
    expect(m.fleeUntil).toBeUndefined();
    who.x = m.x - PILFER_WARY + 1;
    expect(cutOff(g, who, m, 1)).toEqual({ x, y });
    expect(m.fleeUntil).toBeDefined();
    expect(cutOff(g, who, m, 0)).toBeNull();

    // one at the hole who is not after it is in nobody's way; one who is, is
    const a = adventurer(g, x + 1, y, null);
    tick(g, 0.1);
    expect(m.fleeUntil).toBeDefined();
    g.sim.rt.get(a.id)!.target = m;
    tick(g, 0.1);
    expect([m.target, m.fleeUntil]).toEqual([a.id, undefined]);
    expect(cutOff(g, who, m, SIDESTEP_WITS)).toBeNull();

    // down its hole they let it be
    const down = abroad(3, -20);
    down.g.hitMonster(down.m, 10, 'player');
    tick(down.g, 1.5);
    expect(denned(down.m)).toBe(true);
    const b = adventurer(down.g, down.m.x, down.m.y, down.m);
    const rt = down.g.sim.rt.get(b.id)!;
    rt.timer = 0;
    const hp = down.m.hp;
    down.g.sim.liveFight(b, rt, down.m, 0.1, () => true);
    expect([rt.target, down.m.hp]).toEqual([null, hp]);
    expect(cutOff(down.g, b, down.m, 1)).toBeNull();
  });
});
