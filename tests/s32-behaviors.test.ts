// S3.2 W1.1: monster behaviours against any player (behaviors.ts). docs/design/server-s3.md "Build plan S3.2" §5.
// Two players on the solo map; solo behaviour is pinned by simhash and tests/monsters*.test.ts.
import { describe, expect, it, vi } from 'vitest';
import { MONSTER } from '../src/data/monsters';
import { xpForLevel } from '../src/data/skills';
import { AMBUSH_RANGE, WAKE_R, behaviorTick, caught, initBehavior, victims } from '../src/game/behaviors';
import { charOf, type Actor } from '../src/game/actor';
import { Game, type Monster } from '../src/game/game';
import { newGame } from '../src/game/save';
import { TOWN_R, TOWN_X, TOWN_Y } from '../src/game/world';

const SEED = 3203;

/** A Game with nobody about but the scenario's fighters (no monsters, every adventurer offline). */
const fresh = () => {
  const g = new Game(newGame('Wick', SEED), SEED);
  g.monsters = [];
  g.invuln = 0;
  // (the trodden ground round a beginner's node is quiet: nothing starts a fight there; these scenarios are not about it)
  g.quietGround = () => false;
  for (const a of g.s.agents) a.online = false;
  return g;
};

/** An open spot in the Greenwood (walkable, out of town, ground all around it) for a scenario. */
function wildSpot(g: Game, hw = 7, hh = 3): [number, number] {
  const w = g.world;
  const open = (x: number, y: number) => {
    for (let dy = -hh; dy <= hh; dy++)
      for (let dx = -hw; dx <= hw; dx++) if (!w.walkable(x + dx, y + dy) || w.safeAt(x + dx, y + dy) || w.zoneAt(x + dx, y + dy) !== 1) return false;
    return true;
  };
  for (const sp of w.spawners) {
    if (w.zoneAt(sp.x, sp.y) !== 1 || Math.hypot(sp.x - TOWN_X, sp.y - TOWN_Y) < TOWN_R + 6) continue;
    for (let r = 0; r < 20; r++)
      for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]]) if (open(sp.x + dx, sp.y + dy)) return [sp.x + dx + 0.5, sp.y + dy + 0.5];
  }
  throw new Error('no open spot in the Greenwood');
}

/** The solo player 12 tiles west of an open spot, a second player `dx` tiles east of it, a level-`lvl` monster on it. */
function stage(id: string, dx: number, lvl = 8) {
  const g = fresh();
  const [x, y] = wildSpot(g);
  const first = g.actor;
  g.p.x = x - 12;
  g.p.y = y;
  g.p.hp = 1e9;
  g.p.xp.combat = xpForLevel(6);
  const ch = newGame('Bryn', SEED).player;
  ch.x = x + dx;
  ch.y = y;
  ch.xp.combat = xpForLevel(6);
  ch.hp = 1e9;
  const b = g.addActor('bryn', 'p:Bryn', ch);
  const m = g.spawnLoose(MONSTER[id], lvl, x, y);
  return { g, first, b, m, x, y };
}

/** The floaters showing `text`, as [x, y]. */
const floated = (g: Game, text: string) => g.floaters.filter((f) => f.text === text).map((f) => [f.x, f.y] as const);
const over = (a: Actor, g: Game) => {
  const c = charOf(g, a);
  return { x: c.x, y: c.y - 1.3 };
};

describe('S3.2 behaviours against every player', () => {
  it('victims lists every player standing where the test holds (the second, not the first), then adventurers', () => {
    const { g, first, b, x, y } = stage('moss_slime', 1);
    const near = (px: number, py: number) => Math.hypot(px - x, py - y) < 3;
    expect(victims(g, near)).toEqual([b.ref]);
    // both in: join order
    g.p.x = x;
    g.p.y = y;
    expect(victims(g, near)).toEqual([first.ref, b.ref]);
    // then an online adventurer, after the players; an offline one is never there
    const [ad, off] = g.s.agents;
    ad.online = true;
    ad.hp = 50;
    ad.x = x + 1;
    ad.y = y + 1;
    off.online = false;
    off.x = x;
    off.y = y;
    expect(victims(g, near)).toEqual([first.ref, b.ref, ad.id]);
    // nobody there: nobody
    expect(victims(g, () => false)).toEqual([]);
  });

  it("caught floats the catch's text over the caught player (the second one), and tells the sim nothing for a player", () => {
    const { g, first, b, m } = stage('moss_slime', 1);
    const told = vi.fn();
    g.sim.caught = told;
    expect(g.actor).toBe(first);
    caught(g, b.ref, m, 'web');
    const at = over(b, g);
    const hit = floated(g, 'Webbed!');
    expect(hit.length).toBe(1);
    expect(Math.abs(hit[0][0] - at.x)).toBeLessThanOrEqual(0.2 + 1e-9);
    expect(hit[0][1]).toBeCloseTo(at.y, 9);
    // never over the acting (first) player, and nothing was told to the sim
    expect(Math.abs(hit[0][0] - g.p.x)).toBeGreaterThan(5);
    expect(told).not.toHaveBeenCalled();
    // the solo player is caught the same way; an adventurer is not a player: no floater, the sim hears of it
    caught(g, first.ref, m, 'split');
    expect(floated(g, 'It splits!').length).toBe(1);
    expect(told).not.toHaveBeenCalled();
    const before = g.floaters.length;
    caught(g, g.s.agents[0].id, m, 'root');
    expect(g.floaters.length).toBe(before);
    expect(told).toHaveBeenCalledWith(g.s.agents[0].id, m, 'root');
  });

  it('a lurking ambusher springs on the second player within AMBUSH_RANGE while the first is far: target is their ref', () => {
    const { g, b, m } = stage('lurker', AMBUSH_RANGE - 0.8);
    initBehavior(m);
    expect(m.lurk).toBe(true);
    behaviorTick(g, m, 0.02);
    expect(m.lurk).toBe(false);
    expect(m.target).toBe(b.ref);
    expect(m.ambushHit).toBe(true);
    // out of range of both: it stays hidden
    const far = stage('lurker', AMBUSH_RANGE + 1);
    initBehavior(far.m);
    behaviorTick(far.g, far.m, 0.02);
    expect(far.m.lurk).toBe(true);
    expect(far.m.target).toBeNull();
  });

  it('a sleeping root wakes on the second player within WAKE_R (target their ref); an invulnerable one is let be', () => {
    const { g, b, m } = stage('snagroot', WAKE_R - 1, 10);
    initBehavior(m);
    expect(m.lurk).toBe(true);
    // just woken (invulnerable): neither the quarry test nor a brush-past wakes it
    b.rt.invuln = 5;
    b.rt.moving = true;
    behaviorTick(g, m, 0.02);
    expect(m.lurk).toBe(true);
    expect(m.target).toBeNull();
    b.rt.invuln = 0;
    behaviorTick(g, m, 0.02);
    expect(m.lurk).toBe(false);
    expect(m.target).toBe(b.ref);
    expect(m.rootOff).toBeDefined();
  });

  it("a hit's 'Thorns!' / 'Pricked!' floater shows over the player who was struck, wherever the acting player stands", () => {
    const { g, first, b, m } = stage('hackthorn', 1, 14);
    m.target = b.ref;
    expect(g.actor).toBe(first);
    // the coat is up: the second player's blow from within reach is pricked back, over them
    m.thornUntil = g.now + 5;
    const hp0 = charOf(g, b).hp;
    g.hitMonster(m, 1, b.ref);
    expect(g.actor).toBe(first);
    const at = over(b, g);
    const pricked = floated(g, 'Pricked!');
    expect(pricked.length).toBe(1);
    expect(Math.abs(pricked[0][0] - at.x)).toBeLessThanOrEqual(0.2 + 1e-9);
    expect(pricked[0][1]).toBeCloseTo(at.y, 9);
    expect(charOf(g, b).hp).toBeLessThan(hp0);
    expect(g.p.hp).toBe(1e9);
    // the coat bursts as it falls: the second player, in its ring, is struck and the floater is theirs
    g.s.time += 1;
    m.thornUntil = g.now - 0.01;
    m.thornOff = undefined;
    m.thornBurst = true;
    behaviorTick(g, m as Monster, 0.02);
    const thorns = floated(g, 'Thorns!');
    expect(thorns.length).toBe(1);
    expect(Math.abs(thorns[0][0] - at.x)).toBeLessThanOrEqual(0.2 + 1e-9);
    expect(thorns[0][1]).toBeCloseTo(at.y, 9);
    expect(g.p.hp).toBe(1e9);
  });
});
