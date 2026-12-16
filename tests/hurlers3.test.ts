import { describe, expect, it } from 'vitest';
import { HURLER_HAUNTS, MONSTER } from '../src/data/monsters';
import { HURL_HALF, HURL_SPLIT, HURL_WIND, HURL_SPEED, aimLane, hurlLanes, hurling, laneDist, laneReach } from '../src/game/behaviors';
import { applyElite } from '../src/game/elites';
import { Game, type Monster, type Ref } from '../src/game/game';
import { newGame } from '../src/game/save';
import { HURLER_ROOM, TOWN_X, TOWN_Y, World } from '../src/game/world';

const SEED = 5151;

const game = () => {
  const g = new Game(newGame('T', SEED), SEED);
  g.monsters = [];
  g.invuln = 0;
  for (const a of g.s.agents) a.online = false;
  return g;
};

/** An open spot (walkable all round, out of town) near a haunt of the zone. */
function wildSpot(g: Game, zone: number, R = 6): [number, number] {
  const w = g.world;
  const open = (x: number, y: number) => {
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) if (!w.walkable(x + dx, y + dy) || w.safeAt(x + dx, y + dy)) return false;
    return true;
  };
  for (const sp of w.spawners) {
    if (w.zoneAt(sp.x, sp.y) !== zone) continue;
    for (let r = 0; r < 12; r++) for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]]) if (open(sp.x + dx, sp.y + dy)) return [sp.x + dx + 0.5, sp.y + dy + 0.5];
  }
  throw new Error('no open spot');
}

function tick(g: Game, secs: number, dt = 0.02, each?: () => void) {
  for (let t = 0; t < secs - 1e-9; t += dt) {
    g.s.time += dt;
    each?.();
    g.updateMonsters(dt);
  }
}

function strikes(g: Game) {
  const log: { m: Monster; ref: Ref; dmg: number }[] = [];
  const strike = g.monsterStrike.bind(g);
  g.monsterStrike = (m, ref, dmg, melee = true) => {
    log.push({ m, ref, dmg });
    strike(m, ref, dmg, melee);
  };
  return log;
}

/** An elite slagheaver in the open with the player 3 tiles east of it, heaving its first boulder. */
function eliteHeave() {
  const g = game();
  const [x, y] = wildSpot(g, 3);
  g.p.x = x + 3;
  g.p.y = y;
  g.p.hp = 1e9;
  const m = g.spawnLoose(MONSTER.slagheaver, 36, x, y);
  applyElite(m, ['hardened'], 'Test the Unbroken');
  m.target = 'player';
  for (let t = 0; t < 3 && !hurling(m); t += 0.02) tick(g, 0.02, 0.02, () => ((m.x = x), (m.y = y)));
  expect(hurling(m)).toBe(true);
  return { g, m, x, y };
}

describe('Monsters 5.2: hurlers in the open wilds', () => {
  it('lone hurlers haunt roomy, reachable ground of the Ashen Reach and the Whitewold, away from their camps', () => {
    for (const seed of [SEED, 1, 77]) {
      const w = new World(seed);
      const haunts = w.spawners.filter((s) => s.def.behavior === 'hurl');
      for (const h of HURLER_HAUNTS) {
        const mine = haunts.filter((s) => s.def.id === h.id);
        expect(mine.length).toBeGreaterThanOrEqual(3);
        expect(mine.length).toBeLessThanOrEqual(h.n);
        for (const s of mine) {
          expect(w.zoneAt(s.x, s.y)).toBe(MONSTER[h.id].zone);
          expect(s.level).toBeGreaterThanOrEqual(h.lo);
          expect(s.level).toBeLessThanOrEqual(h.hi);
          expect(s.max).toBe(h.max);
          for (let dy = -HURLER_ROOM; dy <= HURLER_ROOM; dy++) for (let dx = -HURLER_ROOM; dx <= HURLER_ROOM; dx++) expect(w.walkable(s.x + dx, s.y + dy)).toBe(true);
          for (const c of w.camps) expect(Math.hypot(c.x - s.x, c.y - s.y)).toBeGreaterThanOrEqual(10);
          // the pathfinder walks there from the town square
          expect(w.findPath(TOWN_X, TOWN_Y, s.x, s.y, 200000)).not.toBeNull();
        }
      }
      // appended after every older haunt: the spawners before them are as they were
      const first = w.spawners.findIndex((s) => s.def.behavior === 'hurl');
      expect(w.spawners.slice(first).every((s) => s.def.behavior === 'hurl')).toBe(true);
      w.spawners.forEach((s, i) => expect(s.idx).toBe(i));
    }
  });

  it('a fresh game spawns them at their haunts', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const wild = g.monsters.filter((m) => m.def.behavior === 'hurl' && m.camp === undefined);
    expect(wild.length).toBeGreaterThanOrEqual(6);
  });

  it('a boulder never squeezes past a wall corner on a narrow diagonal', () => {
    const g = game();
    const [x, y] = wildSpot(g, 3);
    const w = g.world;
    const fx = Math.floor(x);
    const fy = Math.floor(y);
    const m = g.spawnLoose(MONSTER.slagheaver, 36, x, y);
    // the open lane runs on
    expect(laneReach(g, x, y, Math.SQRT1_2, Math.SQRT1_2, 4)).toBe(4);
    // two walls touching only at a corner on the diagonal: the middle line passes the corner, the boulder would not
    const base = w.walkable.bind(w);
    w.walkable = (tx: number, ty: number) => ((tx === fx + 2 && ty === fy + 1) || (tx === fx + 1 && ty === fy + 2) ? false : base(tx, ty));
    const len = laneReach(g, x, y, Math.SQRT1_2, Math.SQRT1_2, 4);
    expect(len).toBeLessThan(Math.SQRT2 * 1.5);
    expect(aimLane(g, m, x + 3, y + 3)).toBeNull();
    // a lone corner beside a slightly-off diagonal: cut short before the boulder grazes it
    w.walkable = (tx: number, ty: number) => (tx === fx + 2 && ty === fy + 1 ? false : base(tx, ty));
    const L = laneReach(g, x, y, Math.cos(0.6), Math.sin(0.6), 4);
    for (let a = 0; a <= L; a += 0.05) {
      const px = x + Math.cos(0.6) * a;
      const py = y + Math.sin(0.6) * a;
      // nowhere along it is the boulder's body inside the wall tile
      const cx = Math.max(fx + 2, Math.min(fx + 3, px));
      const cy = Math.max(fy + 1, Math.min(fy + 2, py));
      expect(Math.hypot(px - cx, py - cy)).toBeGreaterThan(0.2);
    }
    w.walkable = base;
  });

  it("an elite's boulder splits: two lanes lit while it heaves, forking HURL_SPLIT apart", () => {
    const { m } = eliteHeave();
    const [A, B] = hurlLanes(m);
    expect(A && B).toBeTruthy();
    expect(Math.acos(A.ux * B.ux + A.uy * B.uy)).toBeCloseTo(HURL_SPLIT, 5);
    expect(B.off).toBe(A.off);
    expect(B.hit).toBe(A.hit);
    // a plain hurler throws one boulder
    const g = game();
    const [x, y] = wildSpot(g, 3);
    g.p.x = x + 3;
    g.p.y = y;
    g.p.hp = 1e9;
    const q = g.spawnLoose(MONSTER.slagheaver, 36, x, y);
    q.target = 'player';
    for (let t = 0; t < 3 && !hurling(q); t += 0.02) tick(g, 0.02);
    expect(hurlLanes(q).length).toBe(1);
  });

  it('both halves strike whoever stands in their lane; stepping out of both dodges them', () => {
    // three throws: the player stays on the aimed lane, steps onto the fork's, or steps out to the open side
    const run = (where: 'main' | 'fork' | 'out') => {
      const { g, m, x, y } = eliteHeave();
      const [A, B] = hurlLanes(m);
      const at = 2.5;
      if (where === 'main') [g.p.x, g.p.y] = [A.x0 + A.ux * at, A.y0 + A.uy * at];
      else if (where === 'fork') [g.p.x, g.p.y] = [B.x0 + B.ux * at, B.y0 + B.uy * at];
      else {
        // out on the side away from the fork
        const s = Math.sign(-A.uy * (B.ux - A.ux) + A.ux * (B.uy - A.uy)) || 1;
        g.p.x = A.x0 + A.ux * 3 + A.uy * s * 1.4;
        g.p.y = A.y0 + A.uy * 3 - A.ux * s * 1.4;
        for (const L of [A, B]) expect(laneDist(L, g.p.x, g.p.y)).toBeGreaterThan(HURL_HALF);
      }
      const log = strikes(g);
      const hp = g.p.hp;
      tick(g, HURL_WIND + 10 / HURL_SPEED, 0.02, () => {
        m.x = x;
        m.y = y;
      });
      expect(hurling(m)).toBe(false);
      const hits = log.filter((e) => e.ref === 'player' && e.m === m);
      return { hits: hits.length, lost: hp - g.p.hp };
    };
    const main = run('main');
    expect(main.hits).toBe(1);
    expect(main.lost).toBeGreaterThan(0);
    const fork = run('fork');
    expect(fork.hits).toBe(1);
    expect(fork.lost).toBeGreaterThan(0);
    const out = run('out');
    expect(out.hits).toBe(0);
  });

  it("its death breaks up both halves, and neither strikes after", () => {
    const { g, m, x, y } = eliteHeave();
    const [A, B] = hurlLanes(m);
    tick(g, HURL_WIND + 0.1, 0.02, () => ((m.x = x), (m.y = y)));
    expect(A.at).toBeGreaterThan(0);
    expect(B.at).toBeGreaterThan(0);
    const log = strikes(g);
    g.p.x = B.x0 + B.ux * (B.len - 0.3);
    g.p.y = B.y0 + B.uy * (B.len - 0.3);
    g.hitMonster(m, 1e12, 'player');
    expect(m.dead).toBe(true);
    g.monsters = g.monsters.filter((q) => !q.dead);
    expect(hurling(m)).toBe(false);
    tick(g, 2);
    expect(log.filter((e) => e.m === m).length).toBe(0);
  });
});
