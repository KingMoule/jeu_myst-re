import { describe, expect, it } from 'vitest';
import { MONSTER, MONSTERS, ZONES } from '../src/data/monsters';
import {
  FORK_ANGLE,
  FORK_BEFORE,
  HURL_FIRST,
  HURL_HALF,
  HURL_SPEED,
  HURL_WIND,
  aimLane,
  hurlDist,
  hurling,
  inHurlLane,
  laneDist,
  rollingLanes,
  sidestep,
} from '../src/game/behaviors';
import { applyElite } from '../src/game/elites';
import { Game, type Monster, type Ref } from '../src/game/game';
import { newGame } from '../src/game/save';
import { boulderAt, throwLength } from '../src/render/hazards';

const SEED = 5252;

const game = () => {
  const g = new Game(newGame('T', SEED), SEED);
  g.monsters = [];
  g.invuln = 0;
  for (const a of g.s.agents) a.online = false;
  return g;
};

/** An open spot in the zone (walkable all around, out of town). */
function wildSpot(g: Game, zone: number, hw = 10, hh = 4): [number, number] {
  const w = g.world;
  const open = (x: number, y: number) => {
    for (let dy = -hh; dy <= hh; dy++) for (let dx = -hw; dx <= hw; dx++) if (!w.walkable(x + dx, y + dy) || w.inTown(x + dx, y + dy)) return false;
    return true;
  };
  for (const sp of w.spawners) {
    if (w.zoneAt(sp.x, sp.y) !== zone) continue;
    for (let r = 0; r < 12; r++)
      for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]]) if (open(sp.x + dx, sp.y + dy)) return [sp.x + dx + 0.5, sp.y + dy + 0.5];
  }
  throw new Error('no open spot in zone ' + zone);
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

/** An elite hurler in the open with the player `dx` tiles east of it, in a fight. */
function setup(id = 'slagheaver', dx = 4, elite = true) {
  const g = game();
  const zone = MONSTER[id].zone;
  const [x, y] = wildSpot(g, zone);
  g.p.x = x + dx;
  g.p.y = y;
  g.p.hp = 1e9;
  const m = g.spawnLoose(MONSTER[id], zone === 3 ? 34 : 52, x, y);
  if (elite) applyElite(m, ['vampiric'], 'Test the Heaver');
  m.target = 'player';
  return { g, m, x, y };
}

/** Tick until it lifts its boulder, held on its spot (so its quarry stays where the scenario put it). */
function untilHeave(g: Game, m: Monster, secs = HURL_FIRST + 0.5) {
  let t = 0;
  const x = m.x;
  const y = m.y;
  while (!hurling(m) && t < secs) {
    tick(g, 0.02, 0.02, () => {
      m.x = x;
      m.y = y;
    });
    t += 0.02;
  }
  expect(hurling(m)).toBe(true);
}

describe('Monsters 5.2: hurlers in the open wilds', () => {
  it('a modest share of the deep spawners of zones 3 and 4 field hurlers; none nearer town', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const sp = g.world.spawners;
    for (const id of ['slagheaver', 'snowheaver']) {
      const def = MONSTER[id];
      expect(def.campOnly).toBe(true);
      expect(def.wilds).toBeGreaterThan(0);
      const mine = sp.filter((s) => s.def.id === id);
      const zone = sp.filter((s) => g.world.zoneAt(s.x, s.y) === def.zone);
      expect(mine.length).toBeGreaterThanOrEqual(1);
      expect(mine.length / zone.length).toBeLessThan(0.25);
      for (const s of mine) {
        expect(g.world.zoneAt(s.x, s.y)).toBe(def.zone);
        expect(s.level - ZONES[def.zone].minLevel + 1).toBeGreaterThanOrEqual(def.levelOffset);
        expect(s.max).toBeLessThanOrEqual(2);
      }
    }
    // only roaming camp kinds are swapped in
    for (const s of sp) if (s.def.campOnly) expect(s.def.wilds).toBeGreaterThan(0);
    expect(sp.filter((s) => g.world.zoneAt(s.x, s.y) <= 2 && s.def.behavior === 'hurl').length).toBe(0);
    // deterministic world gen
    const g2 = new Game(newGame('T', SEED), SEED);
    expect(g2.world.spawners.map((s) => s.def.id + s.x + ',' + s.y)).toEqual(sp.map((s) => s.def.id + s.x + ',' + s.y));
    // and they spawn there
    expect(g.monsters.some((m) => m.def.behavior === 'hurl' && m.camp === undefined)).toBe(true);
    expect(MONSTERS.filter((m) => m.wilds).every((m) => m.behavior === 'hurl')).toBe(true);
  });
});

describe('Monsters 5.2: an elite’s boulder splits in two', () => {
  it('the lane forks short of its quarry, both forks lit; standing still is struck once, never twice', () => {
    const { g, m } = setup('slagheaver', 4);
    const log = strikes(g);
    untilHeave(g, m);
    const L = m.hurl!;
    expect(L.forks?.length).toBe(2);
    const d = Math.hypot(g.p.x - m.x, g.p.y - m.y);
    expect(L.len).toBeCloseTo(d - FORK_BEFORE, 5);
    for (const f of L.forks!) {
      expect(f.x0).toBeCloseTo(L.x0 + L.ux * L.len, 5);
      expect(Math.acos(Math.min(1, f.ux * L.ux + f.uy * L.uy))).toBeCloseTo(FORK_ANGLE, 4);
      expect(f.hit).toBe(L.hit);
      expect(f.off).toBeCloseTo(L.off + L.len / HURL_SPEED, 5);
    }
    // the quarry's spot is in the throw
    expect(hurlDist(L, g.p.x, g.p.y)).toBeLessThanOrEqual(HURL_HALF);
    expect(inHurlLane(g, g.p.x, g.p.y)).toBe(true);
    expect(throwLength(L)).toBeGreaterThan(L.len + 1);
    // thrown: one boulder down the trunk, then two
    tick(g, HURL_WIND + (L.len * 0.5) / HURL_SPEED);
    expect(rollingLanes(g.now, L)).toEqual([L]);
    tick(g, (L.len * 0.5 + 0.5) / HURL_SPEED);
    const two = rollingLanes(g.now, L);
    expect(two.length).toBe(2);
    const a = boulderAt(g.now, m, two[0])!;
    const b = boulderAt(g.now, m, two[1])!;
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0.1);
    expect(a.lift).toBeLessThan(0.1);
    tick(g, throwLength(L) / HURL_SPEED + 0.3);
    expect(hurling(m)).toBe(false);
    expect(log.filter((e) => e.ref === 'player').length).toBe(1);
    // a crumble at the split and one at each fork's end
    expect(g.fx.filter((f) => f.kind === 'crumble').length).toBeGreaterThanOrEqual(3);
  });

  it('dodgeable: well out to the side, or on into the gap between the forks; a short sidestep is not enough', () => {
    const cases: [string, number, number, boolean][] = [
      ['stay', 0, 0, true],
      ['short side', 0, HURL_HALF + 0.4, true],
      ['far side', 0, 1.6, false],
      ['far other side', 0, -1.6, false],
      ['into the gap', 1.6, 0, false],
    ];
    for (const [, fwd, side, hit] of cases) {
      const { g, m } = setup('snowheaver', 4);
      const log = strikes(g);
      untilHeave(g, m);
      const L = m.hurl!;
      g.p.x += L.ux * fwd - L.uy * side;
      g.p.y += L.uy * fwd + L.ux * side;
      tick(g, HURL_WIND + throwLength(L) / HURL_SPEED + 0.2, 0.02, () => {
        g.p.hp = 1e9;
      });
      expect(log.some((e) => e.ref === 'player')).toBe(hit);
    }
  });

  it('ordinary hurlers still throw straight; a fork with no room is dropped', () => {
    const plain = setup('slagheaver', 4, false);
    untilHeave(plain.g, plain.m);
    expect(plain.m.hurl!.forks).toBeUndefined();
    const { g, m, x, y } = setup('slagheaver', 4);
    const w = g.world;
    const base = w.walkable.bind(w);
    // a wall along one side: the fork that way has no room, the other rolls on
    w.walkable = (tx: number, ty: number) => (ty === Math.floor(y) - 1 ? false : base(tx, ty));
    const one = aimLane(g, m, x + 4, y)!;
    expect(one.forks?.length).toBe(1);
    expect(one.forks![0].uy).toBeGreaterThan(0);
    expect(one.len).toBeCloseTo(4 - FORK_BEFORE, 5);
    // walls on both sides, right from its feet: the quarry could not get out, no throw at all (as in 5.1)
    w.walkable = (tx: number, ty: number) => (ty !== Math.floor(y) ? false : base(tx, ty));
    expect(aimLane(g, m, x + 4, y)).toBeNull();
    w.walkable = base;
  });

  it('adventurers step out of both forks (dead between them, they step on into the gap or aside)', () => {
    const { g, m } = setup('slagheaver', 4);
    untilHeave(g, m);
    const L = m.hurl!;
    for (const [k, f] of L.forks!.entries()) {
      // on a fork's middle line, and at the quarry's spot (in both)
      const spots: [number, number][] = [
        [f.x0 + f.ux * 2, f.y0 + f.uy * 2],
        [L.x0 + L.ux * (L.len + FORK_BEFORE), L.y0 + L.uy * (L.len + FORK_BEFORE)],
      ];
      for (const [i, [sx, sy]] of spots.entries()) {
        const who = { id: `a${k}${i}`, x: sx, y: sy };
        let t = 0;
        while (hurlDist(L, who.x, who.y) <= HURL_HALF && t < HURL_WIND * 2) {
          expect(sidestep(g, who, 4, 0.05, 1)).toBe(true);
          t += 0.05;
        }
        expect(hurlDist(L, who.x, who.y)).toBeGreaterThan(HURL_HALF);
        expect(t).toBeLessThan(HURL_WIND + L.len / HURL_SPEED);
      }
    }
  });
});

describe('Monsters 5.2: a boulder never scrapes a wall corner on a diagonal', () => {
  it('two walls meeting at a corner across its diagonal stop the lane there', () => {
    const { g, m, x, y } = setup('slagheaver', 3, false);
    const w = g.world;
    const base = w.walkable.bind(w);
    const mx = Math.floor(x);
    const my = Math.floor(y);
    m.x = mx + 0.5;
    m.y = my + 0.5;
    // open ground: a lane down the diagonal
    const open = aimLane(g, m, mx + 3.5, my + 3.5);
    expect(open).not.toBeNull();
    // the two tiles beside its first diagonal step are walls: it would graze both corners
    w.walkable = (tx: number, ty: number) => ((tx === mx + 1 && ty === my) || (tx === mx && ty === my + 1) ? false : base(tx, ty));
    expect(aimLane(g, m, mx + 3.5, my + 3.5)).toBeNull();
    // one wall only, further out: the lane stops short of that corner
    w.walkable = (tx: number, ty: number) => (tx === mx + 3 && ty === my + 2 ? false : base(tx, ty));
    const cut = aimLane(g, m, mx + 2.2, my + 2.2);
    expect(cut).not.toBeNull();
    expect(cut!.len).toBeLessThan(Math.hypot(2.6, 2.6));
    w.walkable = base;
    expect(laneDist(open!, mx + 2.5, my + 2.5)).toBeLessThan(0.05);
  });
});
