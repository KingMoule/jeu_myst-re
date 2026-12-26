import { describe, expect, it } from 'vitest';
import { MONSTER } from '../src/data/monsters';
import { Game, type Monster } from '../src/game/game';
import { refOf } from '../src/game/actor';
import { newGame } from '../src/game/save';
import { SKIRT } from '../src/game/skirt';

// A beast that something small stops goes round it (skirt.ts): before, one tile between it and its quarry held it for good.
const SEED = 5151;
const DT = 0.05;

/** A game with nobody else in it, and the middle of an open field of the Greenwood, 21 by 13. */
function field(): { g: Game; x: number; y: number; solid: (rows: string[]) => void } {
  const g = new Game(newGame('T', SEED), SEED);
  g.monsters = [];
  for (const a of g.s.agents) a.online = false;
  const w = g.world;
  const sp = w.spawners[0];
  const [x, y] = [Math.floor(sp.x), Math.floor(sp.y)];
  // (the ground is what the test says: grass all about, but for the tiles it draws)
  const shut = new Set<number>();
  const at = (i: number, j: number) => j * 4096 + i;
  w.walkable = (i, j) => !shut.has(at(i, j));
  w.safeAt = () => false;
  g.p.x = x + 0.5;
  g.p.y = y + 0.5;
  g.p.hp = 1e9;
  // each row a line of tiles; '#' is solid, '@' the player's tile
  const solid = (rows: string[]) => {
    const j0 = rows.findIndex((r) => r.includes('@'));
    const i0 = rows[j0].indexOf('@');
    rows.forEach((r, j) => [...r].forEach((c, i) => c === '#' && shut.add(at(x + i - i0, y + j - j0))));
  };
  return { g, x, y, solid };
}

function beast(g: Game, dx: number, dy: number, id = 'wolf'): Monster {
  const m = g.spawnLoose(MONSTER[id], 3, g.p.x + dx, g.p.y + dy);
  m.target = refOf(g);
  return m;
}

interface Run {
  /** Seconds until it is close enough to bite (-1: never). */
  reached: number;
  /** How often it turned back on its own steps, and how often it turned at all. */
  back: number;
  turns: number;
  path: string[];
}
/** The beasts alone tick; the player stands. */
function run(g: Game, ms: Monster[], secs: number): Run[] {
  const out = ms.map(() => ({ reached: -1, back: 0, turns: 0, path: [] as string[] }));
  const last = ms.map(() => [0, 0]);
  for (let i = 0; i < secs / DT; i++) {
    const was = ms.map((m) => [m.x, m.y]);
    g.s.time += DT;
    g.p.hp = 1e9;
    g.updateMonsters(DT);
    ms.forEach((m, k) => {
      const o = out[k];
      const [vx, vy] = [m.x - was[k][0], m.y - was[k][1]];
      if (Math.hypot(vx, vy) > 1e-4) {
        const dot = (vx * last[k][0] + vy * last[k][1]) / (Math.hypot(vx, vy) * (Math.hypot(last[k][0], last[k][1]) || 1));
        if (last[k][0] || last[k][1]) (dot < -0.5 && o.back++, dot < 0.5 && o.turns++);
        last[k] = [vx, vy];
      }
      expect(g.world.walkable(Math.floor(m.x), Math.floor(m.y))).toBe(true);
      o.path.push(`${m.x},${m.y},${m.face}`);
      if (o.reached < 0 && Math.hypot(m.x - g.p.x, m.y - g.p.y) < 0.9 + m.size * 0.35 + 1e-6) o.reached = (i + 1) * DT;
    });
  }
  return out;
}

describe('a beast that something stops', () => {
  const cases: [string, string[], number, number, number][] = [
    ['one tile', ['.......', '@..#...'], 6, 0, 5],
    ['one tile, seen from above', ['@', '.', '#', '.', '.'], 0, 4, 4],
    ['a hut three tiles wide', ['....#..', '@...#..', '....#..'], 7, 0, 7],
    ['a hut of three by three', ['..###..', '@.###..', '..###..'], 7, 0, 8],
    ['the inside of a corner', ['.....#..', '@....#..', '...###..'], 4, 0, 3],
    ['the hollow of a corner', ['...##...', '@...#...', '...##...'].map((r) => r.replace('...##', '....#')), 6, 0, 7],
    ['a pocket it stands in', ['....###', '@...#..', '....###'], 5, 0, 9],
    ['two trees with a gap', ['....#..', '@......', '....#..'], 6, 0, 3.5],
    ['two trees side by side', ['....#..', '@...#..', '.......'], 6, 0, 6],
  ];
  for (const [name, rows, dx, dy, secs] of cases)
    it(`gets round: ${name}`, () => {
      const { g, solid } = field();
      solid(rows);
      const m = beast(g, dx, dy);
      const [r] = run(g, [m], secs);
      expect(r.reached, `at ${m.x - g.p.x}, ${m.y - g.p.y}`).toBeGreaterThan(0);
      expect(r.back).toBeLessThanOrEqual(1);
      expect(r.turns).toBeLessThanOrEqual(8);
    });

  it('stood there for good before', () => {
    const { g, solid } = field();
    solid(['@..#...']);
    SKIRT.on = false;
    try {
      expect(run(g, [beast(g, 6, 0)], 30)[0].reached).toBe(-1);
    } finally {
      SKIRT.on = true;
    }
  });

  it('comes round an L of walls whose hollow it is in', () => {
    const { g, solid } = field();
    solid(['.....', '@..#..', '...#..', '####..']);
    const m = beast(g, 5, 2);
    const [r] = run(g, [m], 8);
    expect(r.reached).toBeGreaterThan(0);
  });

  it('gives up when it is walled in, and does not jitter', () => {
    // one tile, and a pen of three by three
    for (const rows of [['...###', '@..#.#', '...###'], ['...#####', '...#...#', '@..#...#', '...#...#', '...#####']]) {
      const { g, solid } = field();
      solid(rows);
      const m = beast(g, rows.length === 3 ? 4 : 5, 0);
      const [r] = run(g, [m], 60);
      expect(r.reached).toBe(-1);
      expect(r.back).toBeLessThanOrEqual(12);
      // most of the time it stands
      const moved = r.path.filter((p, i) => i && p !== r.path[i - 1]).length;
      expect(moved / r.path.length).toBeLessThan(0.45);
    }
  });

  it('leaves a long wall alone after a while, and drops its quarry as ever once that is far', () => {
    const { g, solid } = field();
    solid(Array.from({ length: 41 }, (_, j) => (j === 20 ? '@...#' : '....#')));
    const m = beast(g, 6, 0);
    const [r] = run(g, [m], 40);
    expect(r.reached).toBe(-1);
    expect(r.back).toBeLessThanOrEqual(10);
    expect(Math.hypot(m.x - m.homeX, m.y - m.homeY)).toBeLessThan(13);
    expect(m.target).toBe(refOf(g));
    g.p.x -= 60;
    m.x = m.homeX + 13.5;
    run(g, [m], DT);
    expect(m.target).toBeNull();
  });

  it('walks as before, to the last digit, where nothing stops it or it slides', () => {
    for (const [dx, dy, rows] of [[7, 2, ['@']], [-6, 5, ['@']], [6, 5, ['@....', '.....', '.....', '...##']]] as [number, number, string[]][]) {
      const one = (on: boolean) => {
        const { g, solid } = field();
        solid(rows);
        const m = beast(g, dx, dy);
        SKIRT.on = on;
        const [r] = run(g, [m], 5);
        SKIRT.on = true;
        return { path: r.path, m, rolls: g.r.next() };
      };
      const [a, b] = [one(true), one(false)];
      expect(a.path).toEqual(b.path);
      expect(a.rolls).toBe(b.rolls);
      expect(a.m.skirt).toBeUndefined();
    }
  });

  it('throws no die: the game rolls the same whether it goes round or stands', () => {
    const one = (on: boolean) => {
      const { g, solid } = field();
      solid(['....#..', '@...#..', '....#..']);
      const m = beast(g, 7, 0);
      SKIRT.on = on;
      run(g, [m], 2.5);
      SKIRT.on = true;
      return g.r.next();
    };
    expect(one(true)).toBe(one(false));
  });

  it('two side by side part and come round both ends', () => {
    const { g, solid } = field();
    solid(['....#..', '@...#..', '....#..']);
    const [a, b] = [beast(g, 6, 0), beast(g, 6.4, 0)];
    let apart = 0;
    const seen: Monster[] = [a, b];
    let near = [-1, -1];
    for (let i = 0; i < 7 / DT; i++) {
      const [r1, r2] = run(g, seen, DT);
      apart = Math.max(apart, Math.abs(a.y - b.y));
      near = [r1, r2].map((r, k) => (near[k] < 0 && r.reached > 0 ? i * DT : near[k]));
    }
    expect(Math.min(...near)).toBeGreaterThan(0);
    expect(apart).toBeGreaterThan(3);
  });

  it('goes home round a hut, and strolls about its home as before', () => {
    const { g, solid } = field();
    solid(['@', '.', '.', '.', '...#...', '...#...', '...#...']);
    const m = beast(g, 9, 5);
    m.target = null;
    m.def = { ...m.def, aggro: 0 };
    [m.homeX, m.homeY, m.wx, m.wy, m.wanderAt] = [g.p.x - 1, g.p.y + 5, g.p.x - 1, g.p.y + 5, 1e9];
    run(g, [m], 25);
    expect(Math.hypot(m.x - m.homeX, m.y - m.homeY)).toBeLessThan(0.3);
    // at its home a tile in the way of a stroll still ends the stroll
    const f = field();
    f.solid(['@', '.', '...#']);
    const n = beast(f.g, 4, 2);
    n.target = null;
    n.def = m.def;
    [n.homeX, n.homeY, n.wx, n.wy, n.wanderAt] = [n.x, n.y, n.x - 2.6, n.y, 1e9];
    run(f.g, [n], 10);
    expect(n.skirt).toBeUndefined();
  });

  it('leaves a boss as it was, and what lives in a room of a delve in that room', () => {
    const { g, solid } = field();
    solid(['@..#...']);
    const m = beast(g, 6, 0);
    m.boss = true;
    run(g, [m], 5);
    expect(m.skirt).toBeUndefined();

    // the field as a floor of one room: the wall reaches from the room's one side to its other, and the way round is outside
    const f = field();
    f.solid(['....#..', '@...#..', '....#..']);
    const room = { x: f.x - 2, y: f.y - 1, w: 12, h: 3 };
    f.g.delve = { floor: { world: f.g.world, rooms: [room] } } as never;
    const n = beast(f.g, 6, 0);
    const [r] = run(f.g, [n], 20);
    expect(r.reached).toBe(-1);
    for (const p of r.path) {
      const [px, py] = p.split(',').map(Number);
      expect(px >= room.x && px < room.x + room.w && py >= room.y && py < room.y + room.h).toBe(true);
    }
  });
});
