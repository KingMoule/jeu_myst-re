import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { CAMP_KINDS, MONSTER, MONSTERS, type MonsterDef } from '../src/data/monsters';
import { MAT } from '../src/data/items';
import { xpForLevel } from '../src/data/skills';
import {
  HURL_CD,
  HURL_FIRST,
  HURL_HALF,
  HURL_MUL,
  HURL_REST,
  HURL_SPEED,
  HURL_WIND,
  LEAP_FIRST,
  aimLane,
  hazardMonsters,
  heaveWindup,
  hurling,
  inHurlLane,
  laneDist,
  leaping,
  sidestep,
} from '../src/game/behaviors';
import { CAMP_ALT_CHANCE, campRuntime, spawnCamp } from '../src/game/camps';
import { enterDelve, generateFloor, populateFloor, stairGuests } from '../src/game/dungeon';
import { Game, type Monster, type Ref } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import { boulderAt, boulderFrame, laneFill } from '../src/render/hazards';
import { boulderRows } from '../src/render/sprites';

const SEED = 5151;
const HURLERS = ['slagheaver', 'snowheaver'];

const game = () => {
  const g = new Game(newGame('T', SEED), SEED);
  g.monsters = [];
  g.invuln = 0;
  // nobody else around: only the scenario's fighters
  for (const a of g.s.agents) a.online = false;
  return g;
};

/** An open spot in the zone (walkable ground all around it, out of town) for a scenario. */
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

/** Advance the clock and the monsters (the rest of the world stays still). */
function tick(g: Game, secs: number, dt = 0.02, each?: () => void) {
  for (let t = 0; t < secs - 1e-9; t += dt) {
    g.s.time += dt;
    each?.();
    g.updateMonsters(dt);
  }
}

/** Count the blows behaviours land (boulders go through monsterStrike; ordinary swings do not). */
function strikes(g: Game) {
  const log: { m: Monster; ref: Ref; dmg: number }[] = [];
  const strike = g.monsterStrike.bind(g);
  g.monsterStrike = (m, ref, dmg, melee = true) => {
    log.push({ m, ref, dmg });
    strike(m, ref, dmg, melee);
  };
  return log;
}

/** A hurler in the open with the player `dx` tiles east of it, in a fight. */
function setup(id = 'slagheaver', dx = 3, zone = MONSTER[id].zone) {
  const g = game();
  const [x, y] = wildSpot(g, zone);
  g.p.x = x + dx;
  g.p.y = y;
  g.p.hp = 1e9;
  const m = g.spawnLoose(MONSTER[id], zone === 3 ? 32 : 50, x, y);
  m.target = 'player';
  return { g, m, x, y };
}

/** Tick until the hurler lifts its boulder (at most `secs`). */
function untilHeave(g: Game, m: Monster, secs = HURL_FIRST + 0.5) {
  let t = 0;
  while (!hurling(m) && t < secs) {
    tick(g, 0.02);
    t += 0.02;
  }
  expect(hurling(m)).toBe(true);
}

/** A kill's goods at base value. */
const worth = (d: MonsterDef) => d.drops.reduce((s, r) => s + r.chance * ((r.min + r.max) / 2) * MAT[r.id].baseValue, 0);

describe('Monsters 5.1: data', () => {
  it('hurl is given to a new camp kind in each of zones 3 and 4, standing in for a kind it mirrors', () => {
    const hurl = MONSTERS.filter((m) => m.behavior === 'hurl');
    expect(hurl.map((m) => m.id).sort()).toEqual([...HURLERS].sort());
    expect(new Set(hurl.map((m) => m.zone))).toEqual(new Set([3, 4]));
    for (const d of hurl) {
      expect(d.campOnly).toBe(true);
      expect(d.shape).toBe('brute');
      const k = CAMP_KINDS.find((c) => c.zone === d.zone)!;
      expect(k.alt?.id).toBe(d.id);
      const was = MONSTER[k.alt!.slot];
      expect(k.members).toContain(was.id);
      expect(k.members).not.toContain(d.id);
      expect(k.members.length).toBe(3);
      // same strength, and its own goods worth about the same (monster-lore.md): the camp's economy is unchanged
      expect(d.hpMul).toBe(was.hpMul);
      expect(d.dmgMul).toBe(was.dmgMul);
      expect(Math.abs(worth(d) / worth(was) - 1), d.id).toBeLessThan(0.15);
      expect(d.levelOffset).toBe(was.levelOffset);
    }
    // the eight older behaviours are all still given out
    for (const b of ['pack', 'skittish', 'ambush', 'shield', 'mend', 'burrow', 'leap', 'scorch']) expect(MONSTERS.some((m) => m.behavior === b)).toBe(true);
  });

  it('some musters hold the hurler, the others the usual kind; never both, always three and a leader', () => {
    const g = game();
    for (const zone of [3, 4]) {
      const c = g.world.camps.find((k) => k.zone === zone)!;
      const kind = CAMP_KINDS.find((k) => k.zone === zone)!;
      let alt = 0;
      const N = 60;
      for (let i = 0; i < N; i++) {
        g.monsters = g.monsters.filter((m) => m.camp !== c.i);
        campRuntime(g).live.delete(c.i);
        g.s.time = 4000 + i * 37.3;
        const ms = spawnCamp(g, c).members;
        const ids = ms.filter((m) => !m.leader).map((m) => m.def.id);
        expect(ids.length).toBe(3);
        const has = ids.includes(kind.alt!.id);
        expect(has).not.toBe(ids.includes(kind.alt!.slot));
        if (has) alt++;
        for (const m of ms) expect(m.camp).toBe(c.i);
      }
      expect(alt / N).toBeGreaterThan(CAMP_ALT_CHANCE - 0.25);
      expect(alt / N).toBeLessThan(CAMP_ALT_CHANCE + 0.25);
    }
  });

  it('the boulder sprite is a round rock with streaks that turn as it rolls', () => {
    const f = [0, 1, 2, 3].map(boulderRows);
    for (const rows of f) {
      expect(rows.length).toBe(12);
      for (const r of rows) expect(r.length).toBe(12);
      const all = rows.join('');
      expect(all).toMatch(/o/);
      expect(all).toMatch(/H/);
      expect(all).toMatch(/d/);
      // round: the corners are empty
      expect(rows[0][0]).toBe('.');
      expect(rows[11][11]).toBe('.');
    }
    expect(f[1].join('')).not.toBe(f[0].join(''));
    expect(boulderRows(4).join('')).toBe(f[0].join(''));
    expect([0, 0.39, 0.41, 0.81, 1.21, 1.61].map(boulderFrame)).toEqual([0, 0, 1, 2, 3, 0]);
    expect(boulderFrame(NaN)).toBe(0);
  });
});

describe('Monsters 5.1: hurl', () => {
  it('heaves a boulder while a lane lights up through its quarry’s spot, then rolls it down and flattens them', () => {
    const { g, m } = setup('slagheaver', 3);
    const log = strikes(g);
    tick(g, HURL_FIRST - 0.2);
    expect(hurling(m)).toBe(false);
    untilHeave(g, m, 0.6);
    const L = m.hurl!;
    // aimed through the player and past them
    expect(laneDist(L, g.p.x, g.p.y)).toBeLessThan(0.05);
    expect(L.len).toBeGreaterThan(Math.hypot(g.p.x - m.x, g.p.y - m.y) + 1);
    expect(hazardMonsters(g)).toContain(m);
    expect(inHurlLane(g, g.p.x, g.p.y)).toBe(true);
    // heaving: it holds still, nothing is struck yet, the lane fills
    const at = { x: m.x, y: m.y };
    tick(g, HURL_WIND * 0.8);
    expect(log.length).toBe(0);
    expect(Math.hypot(m.x - at.x, m.y - at.y)).toBeLessThan(0.01);
    expect(heaveWindup(g.now, m)).toBeGreaterThan(0.6);
    expect(laneFill(g.now, m)).toBeGreaterThan(0.6);
    // thrown: it reaches the player who stayed put, once
    tick(g, HURL_WIND * 0.2 + 3 / HURL_SPEED + 0.1);
    const onMe = log.filter((e) => e.ref === 'player');
    expect(onMe.length).toBe(1);
    expect(onMe[0].dmg).toBeCloseTo(m.dmg * HURL_MUL, 5);
    expect(g.fx.some((f) => f.kind === 'slam')).toBe(true);
    // it breaks up at the end of its lane; the next comes a while later
    tick(g, L.len / HURL_SPEED);
    expect(hurling(m)).toBe(false);
    expect(g.fx.some((f) => f.kind === 'crumble')).toBe(true);
    expect(m.hurlAt).toBeGreaterThan(g.now + HURL_CD - 1.5);
    expect(log.filter((e) => e.ref === 'player').length).toBe(1);
  });

  it('a player who steps out to the side is spared; backing away down the lane is not enough', () => {
    for (const side of [true, false]) {
      const { g, m } = setup('snowheaver', 3);
      const log = strikes(g);
      untilHeave(g, m);
      const L = m.hurl!;
      if (side) {
        g.p.x += -L.uy * (HURL_HALF + 0.4);
        g.p.y += L.ux * (HURL_HALF + 0.4);
      } else {
        g.p.x += L.ux * 2;
        g.p.y += L.uy * 2;
      }
      tick(g, HURL_WIND + L.len / HURL_SPEED + 0.1);
      expect(log.some((e) => e.ref === 'player')).toBe(!side);
    }
  });

  it('it stands still while heaving and through its follow-through, then fights on while the boulder rolls', () => {
    const { g, m } = setup('slagheaver', 3);
    untilHeave(g, m, HURL_FIRST + 3);
    const L = m.hurl!;
    // its quarry steps well aside
    g.p.x = m.x - L.uy * 4;
    g.p.y = m.y + L.ux * 4;
    const at = { x: m.x, y: m.y };
    tick(g, HURL_WIND + HURL_REST * 0.8);
    expect(Math.hypot(m.x - at.x, m.y - at.y)).toBeLessThan(0.01);
    expect(hurling(m)).toBe(true);
    tick(g, 0.5);
    // after the throw it goes after its quarry, while the boulder still rolls
    expect(Math.hypot(m.x - at.x, m.y - at.y)).toBeGreaterThan(0.2);
  });

  it('the boulder strikes everyone in the lane once (adventurers too), and spares those beside or behind it', () => {
    const { g, m } = setup('slagheaver', 2.5);
    const log = strikes(g);
    const [a, b, c] = g.s.agents;
    for (const q of [a, b, c]) {
      q.online = true;
      q.hp = 1e6;
    }
    untilHeave(g, m);
    const L = m.hurl!;
    // a: in the lane past the player; b: beside the lane; c: behind the hurler
    a.x = L.x0 + L.ux * (L.len - 0.6);
    a.y = L.y0 + L.uy * (L.len - 0.6);
    b.x = L.x0 + L.ux * 2 - L.uy * (HURL_HALF + 0.5);
    b.y = L.y0 + L.uy * 2 + L.ux * (HURL_HALF + 0.5);
    c.x = L.x0 - L.ux * 1.2;
    c.y = L.y0 - L.uy * 1.2;
    tick(g, HURL_WIND + L.len / HURL_SPEED + 0.2);
    const n = (id: Ref) => log.filter((e) => e.ref === id).length;
    expect(n('player')).toBe(1);
    expect(n(a.id)).toBe(1);
    expect(a.hp).toBeLessThan(1e6);
    expect(n(b.id)).toBe(0);
    expect(n(c.id)).toBe(0);
    expect(b.hp).toBe(1e6);
  });

  it('never rolls through a wall, into town, or down a lane its quarry cannot step out of', () => {
    const { g, m, x, y } = setup('slagheaver', 3);
    const w = g.world;
    const base = w.walkable.bind(w);
    // a wall between it and its quarry: no lane
    w.walkable = (tx: number, ty: number) => (tx === Math.floor(x + 1.5) ? false : base(tx, ty));
    expect(aimLane(g, m, x + 3, y)).toBeNull();
    // a wall just past its quarry: the lane stops there (still reaches them)
    w.walkable = (tx: number, ty: number) => (tx === Math.floor(x + 4) ? false : base(tx, ty));
    const L = aimLane(g, m, x + 3, y)!;
    expect(L).not.toBeNull();
    expect(L.len).toBeLessThanOrEqual(4);
    expect(L.len).toBeGreaterThanOrEqual(3);
    // a corridor one tile wide along the lane: its quarry could not get out, so it does not hurl
    w.walkable = (tx: number, ty: number) => (ty !== Math.floor(y) ? false : base(tx, ty));
    expect(aimLane(g, m, x + 3, y)).toBeNull();
    w.walkable = base;
    expect(aimLane(g, m, x + 3, y)).not.toBeNull();
    // the town: the lane is cut at its edge, and a quarry in town is never a target
    const inTown = w.inTown.bind(w);
    w.inTown = (tx: number) => tx >= x + 2.2;
    expect(aimLane(g, m, x + 1.5, y)?.len ?? 0).toBeLessThan(2.3);
    expect(aimLane(g, m, x + 3, y)).toBeNull();
    w.inTown = inTown;
    // out of range: no heave
    m.hurlAt = g.now;
    g.p.x = x + 9;
    tick(g, 0.1, 0.02, () => {
      m.x = x;
      m.y = y;
    });
    expect(hurling(m)).toBe(false);
  });

  it('when the hurler dies its boulder breaks up where it is, and strikes no one after', () => {
    const { g, m } = setup('snowheaver', 3);
    const log = strikes(g);
    untilHeave(g, m);
    const L = m.hurl!;
    tick(g, HURL_WIND + 0.15);
    expect(L.at).toBeGreaterThan(0.3);
    // the player ahead in the lane, beyond where the boulder is
    g.p.x = L.x0 + L.ux * (L.len - 0.4);
    g.p.y = L.y0 + L.uy * (L.len - 0.4);
    const before = log.length;
    g.hitMonster(m, 1e12, 'player');
    expect(m.dead).toBe(true);
    expect(m.hurl).toBeUndefined();
    expect(g.fx.some((f) => f.kind === 'crumble')).toBe(true);
    g.monsters = g.monsters.filter((q) => !q.dead);
    tick(g, 2);
    expect(log.length).toBe(before);
    expect(hazardMonsters(g)).not.toContain(m);
  });

  it('a player fighting it from outside the lane holds the ground while it heaves, then closes in', () => {
    const { g, m } = setup('slagheaver', 5);
    untilHeave(g, m, HURL_FIRST + 3);
    const L = m.hurl!;
    // out of the lane, out of reach
    g.p.x = m.x - L.uy * 4;
    g.p.y = m.y + L.ux * 4;
    expect(inHurlLane(g, g.p.x, g.p.y, 0.3)).toBe(false);
    g.action = { type: 'attack', monster: m };
    g.path = [];
    const upd = (n: number) => {
      for (let i = 0; i < n; i++) {
        g.s.time += 0.03;
        (g as unknown as { updatePlayer(dt: number): void }).updatePlayer(0.03);
      }
    };
    const x0 = g.p.x;
    const y0 = g.p.y;
    upd(10);
    expect(g.p.x).toBe(x0);
    expect(g.p.y).toBe(y0);
    // once the boulder is well on its way, the player walks in again
    L.off = g.now - 1;
    L.at = 2;
    upd(20);
    expect(Math.hypot(g.p.x - x0, g.p.y - y0)).toBeGreaterThan(0.1);
  });

  it('render helpers: held overhead and rising while it heaves, thrown down to the lane, then rolling along it', () => {
    const { g, m } = setup('slagheaver', 3);
    expect(boulderAt(g.now, m)).toBeNull();
    untilHeave(g, m);
    const L = m.hurl!;
    const a = boulderAt(g.now, m)!;
    tick(g, HURL_WIND * 0.6);
    const b = boulderAt(g.now, m)!;
    expect(a.lift).toBeGreaterThan(m.size * 0.8);
    expect(b.lift).toBeGreaterThan(a.lift);
    expect(b.scale).toBeGreaterThan(a.scale);
    tick(g, HURL_WIND * 0.4 + 0.25);
    const c = boulderAt(g.now, m)!;
    expect(c.lift).toBeLessThan(0.1);
    expect(Math.hypot(c.x - (L.x0 + L.ux * L.at), c.y - (L.y0 + L.uy * L.at))).toBeLessThan(1e-9);
    expect(laneFill(g.now, m)).toBe(1);
  });
});

describe('Monsters 5.1: adventurers read the lane', () => {
  it('step out of a lane they noticed, to the side, before the boulder comes', () => {
    const { g, m } = setup('slagheaver', 3);
    untilHeave(g, m);
    const L = m.hurl!;
    // dead on the middle line, and a little off it
    for (const off of [0, 0.2, -0.3]) {
      const who = { id: 'x' + off, x: L.x0 + L.ux * 2.5 - L.uy * off, y: L.y0 + L.uy * 2.5 + L.ux * off };
      let t = 0;
      while (laneDist(L, who.x, who.y) <= HURL_HALF && t < HURL_WIND) {
        expect(sidestep(g, who, 4, 0.05, 1)).toBe(true);
        t += 0.05;
      }
      expect(t).toBeLessThan(HURL_WIND * 0.5);
      // they went sideways, not down the lane
      const along = (who.x - L.x0) * L.ux + (who.y - L.y0) * L.uy;
      expect(Math.abs(along - 2.5)).toBeLessThan(0.15);
    }
    // with no wits nobody does
    expect(sidestep(g, { id: 'x9', x: L.x0 + L.ux * 2, y: L.y0 + L.uy * 2 }, 4, 0.05, 0)).toBe(false);
    // behind the boulder, nothing to dodge
    tick(g, HURL_WIND + 4 / HURL_SPEED);
    expect(sidestep(g, { id: 'x8', x: L.x0 + L.ux * 1, y: L.y0 + L.uy * 1 }, 4, 0.05, 1)).toBe(false);
  });

  it('adventurers dodge most boulders and still finish their fights against hurlers (no stalls, no NaN)', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const [x, y] = wildSpot(g, 4);
    g.monsters = g.monsters.filter((m) => Math.hypot(m.x - x, m.y - y) > 25);
    g.p.x = x + 40;
    g.p.y = y;
    const kinds = ['slagheaver', 'snowheaver', 'slagheaver', 'snowheaver', 'snowheaver', 'slagheaver'];
    const foes: Monster[] = kinds.map((id, i) => g.spawnLoose(MONSTER[id], 22, x + (i % 2) * 2, y + (i % 3) - 1));
    const a = g.s.agents.find((q) => q.online) ?? g.s.agents[0];
    a.online = true;
    a.x = x + 1;
    a.y = y;
    a.xp.combat = xpForLevel(34);
    const log = strikes(g);
    const sim = g.sim as unknown as { runtime(a: unknown): { target: Monster | null } };
    const thrown = new Set<number>();
    let atHer = 0;
    for (let i = 0; i < 12000 && foes.some((m) => !m.dead); i++) {
      a.hp = 1e6;
      a.task = { kind: 'fight', until: g.now + 999 };
      const rt = sim.runtime(a);
      if (!rt.target || rt.target.dead) rt.target = foes.find((m) => !m.dead) ?? null;
      g.update(0.05);
      for (const m of foes) {
        if (m.hurl && !thrown.has(m.hurl.off) && m.target === a.id) {
          thrown.add(m.hurl.off);
          if (laneDist(m.hurl, a.x, a.y) <= HURL_HALF) atHer++;
        }
        expect(Number.isFinite(m.hp)).toBe(true);
        expect(Number.isFinite(m.x) && Number.isFinite(m.y)).toBe(true);
      }
      expect(Number.isFinite(a.hp)).toBe(true);
    }
    expect(foes.every((m) => m.dead)).toBe(true);
    expect(atHer).toBeGreaterThanOrEqual(3);
    const flattened = log.filter((e) => e.ref === a.id && e.m.def.behavior === 'hurl').length;
    // most lanes are read in time (a few are not: they are no perfect players)
    expect(flattened).toBeLessThan(atHer * 0.7);
  });

  it('nothing of it is saved: a save taken mid-heave round-trips', () => {
    const { g, m } = setup('snowheaver', 3);
    untilHeave(g, m);
    const raw = JSON.stringify(g.s);
    expect(raw).not.toContain('"hurl"');
    expect(raw).not.toContain('hurlAt');
    const g2 = new Game(migrate(JSON.parse(raw)), SEED);
    for (const q of g2.monsters) expect(hurling(q)).toBe(false);
  });
});

describe('Monsters 5.1: leapers in the Hollow Stair', () => {
  it('Fen Leapers prowl the rooms from depth 5 to 12; never the first floors, never a warden', () => {
    for (let d = 1; d <= 4; d++) expect(stairGuests(d)).toEqual([]);
    for (let d = 5; d <= 12; d++) expect(stairGuests(d).map((m) => m.id)).toContain('fen_leaper');
    for (const d of [13, 20, 40]) expect(stairGuests(d).map((m) => m.id)).not.toContain('fen_leaper');
    // the hurlers stay in their camps (a lane down a corridor would leave no room to step aside)
    for (let d = 1; d <= 40; d++) for (const m of stairGuests(d)) expect(m.behavior).not.toBe('hurl');
    let leapers = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const deep = populateFloor(generateFloor(7, seed), new RNG(seed));
      const warden = deep.monsters.find((m) => m.id === deep.wardenId)!;
      expect(warden.def.campOnly).toBeFalsy();
      leapers += deep.monsters.filter((m) => m.def.id === 'fen_leaper').length;
      const top = populateFloor(generateFloor(2, seed), new RNG(seed));
      expect(top.monsters.some((m) => m.def.behavior === 'leap')).toBe(false);
    }
    expect(leapers).toBeGreaterThan(5);
    // deeper down, Rime Trolls still leap
    const deep = Array.from({ length: 20 }, (_, i) => populateFloor(generateFloor(15, i + 1), new RNG(i + 1)).monsters).flat();
    expect(deep.some((m) => m.def.behavior === 'leap')).toBe(true);
  });

  it('a Fen Leaper below marks its quarry, crashes down and strikes the companions in its ring', () => {
    let g: Game | null = null;
    let m: Monster | undefined;
    for (let seed = 1; seed < 80 && !m; seed++) {
      g = new Game(newGame('T', SEED), SEED);
      g.p.checkpoint = 5;
      enterDelve(g, 6, seed);
      m = g.monsters.find((q) => q.def.id === 'fen_leaper' && q.id !== g!.delve!.wardenId);
    }
    expect(m).toBeTruthy();
    const gg = g!;
    const leaper = m!;
    for (const q of gg.monsters) if (q !== leaper) q.dead = true;
    gg.monsters = [leaper];
    // the player two tiles off in the leaper's own room
    const w = gg.world;
    let spot: [number, number] | null = null;
    for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2], [2, 1], [-2, -1]]) {
      const tx = Math.floor(leaper.x) + dx;
      const ty = Math.floor(leaper.y) + dy;
      if (w.walkable(tx, ty)) {
        spot = [tx + 0.5, ty + 0.5];
        break;
      }
    }
    expect(spot).not.toBeNull();
    gg.p.x = spot![0];
    gg.p.y = spot![1];
    gg.p.hp = 1e9;
    gg.invuln = 0;
    leaper.target = 'player';
    const log = strikes(gg);
    let marked = false;
    tick(gg, LEAP_FIRST + 0.3, 0.02, () => {
      if (leaping(leaper)) marked = true;
    });
    expect(marked).toBe(true);
    tick(gg, 2);
    expect(log.some((e) => e.ref === 'player' && e.m === leaper)).toBe(true);
    expect(gg.fx.some((f) => f.kind === 'slam')).toBe(true);
  });
});
