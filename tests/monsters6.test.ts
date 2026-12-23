import { describe, expect, it } from 'vitest';
import { LATE_IDS } from '../src/data/aims';
import { MAT, MATERIALS, UNDERCROFT_MATS } from '../src/data/items';
import { MONSTER, MONSTERS, NESTS, ZONES } from '../src/data/monsters';
import { CHAT } from '../src/data/names';
import { RECIPES } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { TALISMANS } from '../src/data/talismans';
import {
  ROOT_HOLD,
  ROOT_MUL,
  ROOT_WIND,
  SKY_H,
  SKY_RISE,
  SWOOP_CIRCLE,
  SWOOP_DIVE,
  SWOOP_FIRST,
  SWOOP_MUL,
  SWOOP_WIND,
  WAKE_R,
  WEB_BITE,
  WEB_FIRST,
  WEB_LIFE,
  WEB_SLOW,
  WEB_WIND,
  WINDED_MUL,
  aloft,
  behaviorTakenMul,
  biteMul,
  hazardMonsters,
  initBehavior,
  inSwoopMark,
  moveMul,
  rootRadius,
  rooted,
  sidestep,
  skyLift,
  swoopRadius,
  winded,
} from '../src/game/behaviors';
import { generateFloor, populateFloor, stairGuests } from '../src/game/dungeon';
import { Game, type Monster, type Ref } from '../src/game/game';
import { migrate, newGame, WORLD_SEED } from '../src/game/save';
import { TOWN_R, TOWN_X, TOWN_Y, World } from '../src/game/world';
import { RNG } from '../src/core/rng';
import { GOALS, GOAL_ORDER } from '../src/game/goals';
import { rootCreep, swoopFill, webLook } from '../src/render/hazards';
import { BIRD_ROWS, CRAWLER_ROWS, TREELING_ROWS } from '../src/render/sprites';

const SEED = 5151;
const NEW = ['bramblekite', 'mossweaver', 'snagroot'];

const game = () => {
  const g = new Game(newGame('T', SEED), SEED);
  g.monsters = [];
  g.invuln = 0;
  // nobody else around: only the scenario's fighters
  for (const a of g.s.agents) a.online = false;
  return g;
};

/** An open spot in the Greenwood (walkable ground all around it, out of town) for a scenario. */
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

/** Advance the clock and the monsters (the rest of the world stays still). */
function tick(g: Game, secs: number, dt = 0.02, each?: () => void) {
  for (let t = 0; t < secs - 1e-9; t += dt) {
    g.s.time += dt;
    each?.();
    g.updateMonsters(dt);
  }
}

/** Tick until `cond` holds (at most `secs`); returns the time it took. */
function until(g: Game, cond: () => boolean, secs: number, dt = 0.02): number {
  let t = 0;
  while (!cond() && t < secs) {
    g.s.time += dt;
    g.updateMonsters(dt);
    t += dt;
  }
  expect(cond()).toBe(true);
  return t;
}

/** Count the blows behaviours land (dives and roots go through monsterStrike; ordinary bites do not). */
function strikes(g: Game) {
  const log: { m: Monster; ref: Ref; dmg: number; melee: boolean }[] = [];
  const strike = g.monsterStrike.bind(g);
  g.monsterStrike = (m, ref, dmg, melee = true) => {
    log.push({ m, ref, dmg, melee });
    strike(m, ref, dmg, melee);
  };
  return log;
}

/** One of the new kinds in the open with the player `dx` tiles east of it, in a fight. */
function setup(id: string, dx = 3, level = 8) {
  const g = game();
  const [x, y] = wildSpot(g);
  g.p.x = x + dx;
  g.p.y = y;
  g.p.hp = 1e9;
  g.p.xp.combat = xpForLevel(6);
  const m = g.spawnLoose(MONSTER[id], level, x, y);
  m.target = 'player';
  return { g, m, x, y };
}

describe('Monsters 6: the Greenwood bestiary', () => {
  it('adds three Greenwood kinds, each with a shape and a behaviour of its own, and drops that feed the crafts', () => {
    const shapes = new Set(MONSTERS.filter((m) => !NEW.includes(m.id)).map((m) => m.shape));
    const behaviours = new Set(MONSTERS.filter((m) => !NEW.includes(m.id)).map((m) => m.behavior));
    for (const id of NEW) {
      const d = MONSTER[id];
      expect(d, id).toBeTruthy();
      expect(d.zone).toBe(1);
      expect(d.nests).toBe(true);
      expect(d.campOnly).toBeFalsy();
      expect(shapes.has(d.shape), d.shape).toBe(false);
      expect(behaviours.has(d.behavior), String(d.behavior)).toBe(false);
      for (const dr of d.drops) {
        expect(MAT[dr.id], dr.id).toBeTruthy();
        expect(dr.chance).toBeGreaterThan(0);
        expect(dr.min).toBeLessThanOrEqual(dr.max);
      }
      expect(NESTS.some((n) => n.id === id)).toBe(true);
    }
    // the near-town kind is passive; the others never aggro from far off
    expect(MONSTER.bramblekite.aggro).toBe(0);
    expect(MONSTER.snagroot.aggro).toBe(0);
    expect(MONSTER.mossweaver.aggro).toBeLessThanOrEqual(3);
    // the haunts' levels sit inside the Greenwood's range and start gentle (the outer zones' nesters: monsters7.test.ts)
    for (const n of NESTS.filter((q) => NEW.includes(q.id))) {
      expect(n.lo).toBeGreaterThanOrEqual(ZONES[1].minLevel);
      expect(n.hi).toBeLessThanOrEqual(ZONES[1].maxLevel);
      expect(n.lo).toBeLessThanOrEqual(n.hi);
    }
    // the new goods come last (the realm's starting rolls stay as they were) and each has a use
    const ids = MATERIALS.filter((m) => !UNDERCROFT_MATS.includes(m) && !LATE_IDS.includes(m.id)).map((m) => m.id); // (ML3's six goods and Kilncraft's came after all of these)
    // (only Gathering 2's curios came after them, and they never take part in the starting rolls either)
    const at = ids.indexOf('kite_pinion');
    expect(ids.slice(at, at + 3)).toEqual(['kite_pinion', 'weaver_silk', 'pot_webmend']);
    expect(ids.slice(at + 3).every((id) => id.startsWith('cur_'))).toBe(true);
    const used = (id: string) => RECIPES.some((r) => r.inputs.some((i) => i.id === id)) || TALISMANS.some((t) => t.inputs.some((i) => i.id === id));
    expect(used('kite_pinion')).toBe(true);
    expect(used('weaver_silk')).toBe(true);
    expect(RECIPES.find((r) => r.id === 'brew_webmend')?.outMat?.id).toBe('pot_webmend');
    expect(MAT.pot_webmend.buff).toBeTruthy();
    expect(TALISMANS.find((t) => t.id === 'tal_kitewing')?.virtue).toBe('moveSpeed');
    // adventurers say so when one catches them
    for (const k of ['swooped', 'webbed', 'rooted'] as const) {
      expect(CHAT[k].length).toBeGreaterThanOrEqual(3);
      for (const line of CHAT[k]) expect(line).toContain('{mob}');
    }
  });

  it('the new shapes are well-formed pixel art (even rows, the monster palette, two frames and their extras)', () => {
    const ok = /^[.cCaeHnlw]+$/;
    const check = (frames: string[][], n: number) => {
      expect(frames.length).toBe(n);
      for (const rows of frames) {
        const w = rows[0].length;
        expect(w).toBeLessThanOrEqual(16);
        for (const r of rows) {
          expect(r.length).toBe(w);
          expect(r).toMatch(ok);
        }
        // eyes and some body
        expect(rows.join('').replace(/\./g, '').length).toBeGreaterThan(30);
      }
    };
    check(BIRD_ROWS, 4); // perched A/B, flight wings up/down
    check(CRAWLER_ROWS, 2);
    check(TREELING_ROWS, 3); // A/B and asleep
    for (const f of [...BIRD_ROWS.slice(0, 2), ...CRAWLER_ROWS, ...TREELING_ROWS.slice(0, 2)]) expect(f.join('')).toContain('e');
    // asleep, a snagroot keeps its eyes shut
    expect(TREELING_ROWS[2].join('')).not.toContain('e');
  });

  it('their haunts are their own: placed after everything else, in the Greenwood, gentle near town, never in the way', () => {
    for (const seed of [WORLD_SEED, SEED, 4242, 7]) {
      const w = new World(seed);
      // (the outer zones' nesters, appended after these by Monsters 7: monsters7.test.ts)
      const nests = w.spawners.filter((s) => s.def.nests && NEW.includes(s.def.id));
      // the ordinary haunts come first, untouched; the nests are appended
      const first = w.spawners.findIndex((s) => s.def.nests);
      expect(first).toBeGreaterThan(0);
      // (Monsters 5.2's wild hurlers are appended after every nest)
      expect(w.spawners.slice(first).every((s) => s.def.nests || s.def.behavior === 'hurl')).toBe(true);
      w.spawners.forEach((s, i) => expect(s.idx).toBe(i));
      for (const id of NEW) expect(nests.filter((s) => s.def.id === id).length, `${seed} ${id}`).toBeGreaterThanOrEqual(3);
      for (const s of nests) {
        const at = `${seed} ${s.def.id} ${s.x},${s.y}`;
        const n = NESTS.find((q) => q.id === s.def.id)!;
        expect(w.zoneAt(s.x, s.y), at).toBe(1);
        expect(w.walkable(s.x, s.y), at).toBe(true);
        expect(w.safeAt(s.x, s.y), at).toBe(false);
        expect(s.level, at).toBeLessThanOrEqual(n.hi);
        expect(s.level, at).toBeGreaterThanOrEqual(1);
        const dTown = Math.hypot(s.x - TOWN_X, s.y - TOWN_Y);
        // near the walls only the passive kite, and only at a low level
        if (dTown < TOWN_R + 13) {
          expect(s.def.aggro, at).toBe(0);
          expect(s.level, at).toBeLessThanOrEqual(n.lo);
        } else expect(s.level, at).toBeGreaterThanOrEqual(n.lo);
        // never on a road, never on top of another haunt
        for (const o of w.spawners) if (o !== s) expect(Math.max(Math.abs(o.x - s.x), Math.abs(o.y - s.y)), at).toBeGreaterThanOrEqual(4);
      }
      // the haunts of the ordinary kinds hold none of the nesters
      expect(w.spawners.slice(0, first).some((s) => s.def.nests)).toBe(false);
    }
  });

  it('they keep to the open wood: never in the Hollow Stair, in raids, caravans, rifts or camps', () => {
    for (const d of [1, 2, 3, 5, 8]) expect(stairGuests(d).some((m) => m.nests)).toBe(false);
    const fl = generateFloor(WORLD_SEED, 1);
    const { monsters } = populateFloor(fl, new RNG(3));
    expect(monsters.some((m) => m.def.nests)).toBe(false);
    for (const m of MONSTERS) if (m.nests) expect(m.campOnly).toBeFalsy();
  });

  it('their drops fall on the ground like any other loot, and a guided goal sends new players after the pinions', () => {
    const g = game();
    const [x, y] = wildSpot(g);
    g.p.x = x;
    g.p.y = y;
    const got: Record<string, number> = {};
    for (const id of NEW)
      for (let i = 0; i < 40; i++) {
        const m = g.spawnLoose(MONSTER[id], 8, x + 2, y);
        g.loot = [];
        g.hitMonster(m, 1e7, 'player');
        expect(m.dead).toBe(true);
        for (const l of g.loot) if (l.entry?.kind === 'mat') got[l.entry.id] = (got[l.entry.id] ?? 0) + l.entry.qty;
      }
    expect(got.kite_pinion).toBeGreaterThan(10);
    expect(got.weaver_silk).toBeGreaterThan(10);
    expect(got.log_pine).toBeGreaterThan(10);
    const goal = GOALS.find((q) => q.id === 'pinion')!;
    expect(goal.after).toBe('rootgrubber');
    expect(GOAL_ORDER.indexOf(goal)).toBeGreaterThan(GOAL_ORDER.findIndex((q) => q.id === 'rootgrubber'));
    expect(GOAL_ORDER.indexOf(goal)).toBeLessThan(GOAL_ORDER.findIndex((q) => q.id === 'stair'));
    expect(goal.check(g)).toBe(false);
    g.p.inv.push({ kind: 'mat', id: 'kite_pinion', qty: 3 });
    expect(goal.check(g)).toBe(true);
  });

  it('spawned from their haunts: snagroots sleep as stumps, the others are about', () => {
    const g = new Game(newGame('T', WORLD_SEED), WORLD_SEED);
    const mine = g.monsters.filter((m) => m.def.nests);
    expect(mine.length).toBeGreaterThan(5);
    for (const m of mine) expect(!!m.lurk).toBe(m.def.behavior === 'root');
  });
});

describe('Monsters 6: the Bramblekite swoops', () => {
  it('takes wing, circles out of reach, marks its quarry’s spot, then dives on it', () => {
    const { g, m } = setup('bramblekite');
    const log = strikes(g);
    until(g, () => aloft(m), SWOOP_FIRST + 0.2);
    // in the air nothing reaches it
    const hp = m.hp;
    g.hitMonster(m, 50, 'player');
    expect(m.hp).toBe(hp);
    expect(behaviorTakenMul(g, m, 'player')).toBe(0);
    tick(g, SKY_RISE);
    expect(skyLift(g.now, m)).toBeCloseTo(SKY_H, 5);
    // circling, then the mark on the player's spot (the telegraph)
    until(g, () => m.swoopOff !== undefined, SWOOP_CIRCLE + 0.3);
    expect(Math.hypot(m.swoopX! - g.p.x, m.swoopY! - g.p.y)).toBeLessThan(0.01);
    expect(inSwoopMark(g, g.p.x, g.p.y)).toBe(true);
    expect(hazardMonsters(g)).toContain(m);
    expect(swoopFill(g.now, m)).toBeLessThan(0.1);
    expect(log.length).toBe(0);
    tick(g, SWOOP_WIND * 0.8);
    expect(log.length).toBe(0);
    expect(swoopFill(g.now, m)).toBeGreaterThan(0.6);
    // the dive lands: the player is struck (harder than a peck), the kite is on the ground and can be hit
    until(g, () => !aloft(m), SWOOP_WIND * 0.2 + SWOOP_DIVE + 0.1);
    expect(log.length).toBe(1);
    expect(log[0].ref).toBe('player');
    expect(log[0].dmg).toBeCloseTo(m.dmg * SWOOP_MUL, 5);
    expect(Math.hypot(m.x - g.p.x, m.y - g.p.y)).toBeLessThan(0.01);
    expect(skyLift(g.now, m)).toBe(0);
    expect(behaviorTakenMul(g, m, 'player')).toBe(1);
    expect(winded(g, m)).toBe(false);
  });

  it('a player who steps out of the mark is spared; the kite comes down winded and takes more', () => {
    const { g, m } = setup('bramblekite');
    const log = strikes(g);
    until(g, () => m.swoopOff !== undefined, SWOOP_FIRST + SKY_RISE + SWOOP_CIRCLE + 0.5);
    // a couple of steps aside, well inside the time it gives
    g.p.x += swoopRadius(m) + 0.6;
    until(g, () => !aloft(m), SWOOP_WIND + SWOOP_DIVE + 0.1);
    expect(log.length).toBe(0);
    expect(winded(g, m)).toBe(true);
    expect(behaviorTakenMul(g, m, 'player')).toBe(WINDED_MUL);
  });

  it('gives up a quarry that runs home to town, and flies back to its haunt', () => {
    const { g, m } = setup('bramblekite');
    until(g, () => aloft(m), SWOOP_FIRST + 0.2);
    g.p.x = TOWN_X + 0.5;
    g.p.y = TOWN_Y + 0.5;
    tick(g, 0.1);
    expect(m.target).toBeNull();
    until(g, () => !aloft(m), 20);
    expect(Math.hypot(m.x - m.homeX, m.y - m.homeY)).toBeLessThan(0.3);
    expect(m.hp).toBe(m.maxHp);
  });
});

describe('Monsters 6: the Mossweaver spins webs', () => {
  it('rears (its glob marks the spot), spits a web, and the web slows whoever stands in it for a while', () => {
    const { g, m } = setup('mossweaver', 4);
    // keep the player put (the weaver walks in; the player is a post)
    until(g, () => m.webOff !== undefined, WEB_FIRST + 0.2);
    const [wx, wy] = [m.webX!, m.webY!];
    expect(Math.hypot(wx - g.p.x, wy - g.p.y)).toBeLessThan(0.01);
    expect(hazardMonsters(g)).toContain(m);
    // it stands still while it rears
    const [mx, my] = [m.x, m.y];
    tick(g, WEB_WIND * 0.5);
    expect([m.x, m.y]).toEqual([mx, my]);
    expect(moveMul(g, 'player', g.p.x, g.p.y)).toBe(1);
    // the glob flies at the end of it
    until(g, () => g.projectiles.some((p) => p.kind === 'spit' && Math.hypot(p.tx - wx, p.ty - wy) < 0.01), WEB_WIND);
    until(g, () => (m.webs?.length ?? 0) === 1, WEB_WIND);
    expect(moveMul(g, 'player', g.p.x, g.p.y)).toBe(WEB_SLOW);
    expect(moveMul(g, 'player', g.p.x + 3, g.p.y)).toBe(1);
    expect(biteMul(g, m, g.p.x, g.p.y)).toBe(WEB_BITE);
    expect(biteMul(g, m, g.p.x + 3, g.p.y)).toBe(1);
    // the web wears off
    tick(g, WEB_LIFE + 0.1);
    expect(m.webs!.some((w) => Math.hypot(w.x - wx, w.y - wy) < 0.01)).toBe(false);
  });

  it('webs slow the player’s pace, and they never land in town', () => {
    const { g, m } = setup('mossweaver', 4);
    until(g, () => (m.webs?.length ?? 0) === 1, WEB_FIRST + WEB_WIND + 0.3);
    // the player walks through it at a crawl
    const x0 = g.p.x;
    g.path = [[Math.floor(g.p.x) + 6, Math.floor(g.p.y)]];
    (g as any).updatePlayer(0.1);
    const step = g.p.x - x0;
    expect(step).toBeGreaterThan(0);
    expect(step).toBeLessThan(4.4 * 0.1 * WEB_SLOW + 0.02);
    // a quarry in town is never spat at
    const t = game();
    t.p.x = TOWN_X + 0.5;
    t.p.y = TOWN_Y + 0.5;
    const w = t.spawnLoose(MONSTER.mossweaver, 8, TOWN_X + TOWN_R + 3.5, TOWN_Y + 0.5);
    w.target = 'player';
    tick(t, 4);
    expect(w.webOff).toBeUndefined();
    expect(w.webs?.length ?? 0).toBe(0);
  });
});

describe('Monsters 6: the Snagroot roots', () => {
  it('sleeps as a stump until someone passes close; then its roots creep in, close, hold and strike', () => {
    const { g, m } = setup('snagroot', 6, 10);
    // (off the quiet ground round the beginners' nodes, where nothing starts a fight with the player)
    g.quietGround = () => false;
    m.target = null;
    initBehavior(m);
    expect(m.lurk).toBe(true);
    const log = strikes(g);
    // far off, nothing stirs
    tick(g, 2);
    expect(m.lurk).toBe(true);
    // walk right past it
    g.p.x = m.x + WAKE_R - 0.4;
    tick(g, 0.04);
    expect(m.lurk).toBe(false);
    expect(m.target).toBe('player');
    expect(m.rootOff).toBeDefined();
    expect(hazardMonsters(g)).toContain(m);
    // the ring fills: no blow yet, it stands still
    const [mx, my] = [m.x, m.y];
    tick(g, ROOT_WIND * 0.7);
    expect(log.length).toBe(0);
    expect(rootCreep(g.now, m)).toBeGreaterThan(0.6);
    expect([m.x, m.y]).toEqual([mx, my]);
    // it closes on the player inside: held, struck (not a melee blow: no thorns off it)
    until(g, () => m.rootOff === undefined, ROOT_WIND);
    expect(log.length).toBe(1);
    expect(log[0].dmg).toBeCloseTo(m.dmg * ROOT_MUL, 5);
    expect(log[0].melee).toBe(false);
    expect(rooted(g, 'player')).toBe(true);
    expect(moveMul(g, 'player', g.p.x, g.p.y)).toBe(0);
    // the player cannot take a step until the roots let go
    const x0 = g.p.x;
    g.path = [[Math.floor(g.p.x) + 5, Math.floor(g.p.y)]];
    (g as any).updatePlayer(0.1);
    expect(g.p.x).toBe(x0);
    tick(g, ROOT_HOLD + 0.05);
    expect(rooted(g, 'player')).toBe(false);
    expect(moveMul(g, 'player', g.p.x, g.p.y)).toBe(1);
  });

  it('a player who steps out of the ring is spared; a blow wakes a sleeper too', () => {
    const { g, m } = setup('snagroot', 6, 10);
    m.target = null;
    initBehavior(m);
    const log = strikes(g);
    g.hitMonster(m, 1, 'player');
    expect(m.lurk).toBe(false);
    expect(m.rootOff).toBeDefined();
    // the player is outside the ring already: it never reaches them
    expect(Math.hypot(g.p.x - m.x, g.p.y - m.y)).toBeGreaterThan(rootRadius(m));
    until(g, () => m.rootOff === undefined, ROOT_WIND + 0.1);
    expect(log.length).toBe(0);
    expect(rooted(g, 'player')).toBe(false);
  });

  it('a sleeper never stirs for a player on quiet ground, out of its league, or in a quiet moment', () => {
    const { g, m } = setup('snagroot', 6, 10);
    m.target = null;
    initBehavior(m);
    g.p.x = m.x + 1;
    // the quiet ground round a beginner's node: it sleeps on (a blow still wakes it)
    g.quietGround = () => true;
    tick(g, 0.5);
    expect(m.lurk).toBe(true);
    g.quietGround = () => false;
    g.invuln = 5;
    tick(g, 0.5);
    expect(m.lurk).toBe(true);
    g.invuln = 0;
    g.p.xp.combat = 0;
    m.level = 20;
    tick(g, 0.5);
    expect(m.lurk).toBe(true);
    m.level = 10;
    tick(g, 0.04);
    expect(m.lurk).toBe(false);
  });
});

describe('Monsters 6: adventurers', () => {
  it('step out of a mark, a glob’s spot or a closing ring they noticed', () => {
    const { g, m } = setup('bramblekite');
    until(g, () => m.swoopOff !== undefined, SWOOP_FIRST + SKY_RISE + SWOOP_CIRCLE + 0.5);
    const who = { id: 'x1', x: m.swoopX!, y: m.swoopY! + 0.1 };
    let t = 0;
    while (Math.hypot(who.x - m.swoopX!, who.y - m.swoopY!) <= swoopRadius(m) && t < SWOOP_WIND) {
      expect(sidestep(g, who, 4, 0.05, 1)).toBe(true);
      t += 0.05;
    }
    expect(t).toBeLessThan(SWOOP_WIND * 0.6);
    // with no wits nobody does
    expect(sidestep(g, { id: 'x2', x: m.swoopX!, y: m.swoopY! }, 4, 0.05, 0)).toBe(false);
    // a glob's spot
    const s2 = setup('mossweaver', 4);
    until(s2.g, () => s2.m.webOff !== undefined, WEB_FIRST + 0.2);
    const w2 = { id: 'x3', x: s2.m.webX! + 0.1, y: s2.m.webY! };
    expect(sidestep(s2.g, w2, 4, 0.05, 1)).toBe(true);
    // a closing ring of roots: out, away from its feet
    const s3 = setup('snagroot', 1.2, 10);
    s3.m.target = null;
    initBehavior(s3.m);
    s3.g.hitMonster(s3.m, 1, 'player');
    expect(s3.m.rootOff).toBeDefined();
    const w3 = { id: 'x4', x: s3.m.x + 1, y: s3.m.y };
    let t3 = 0;
    while (Math.hypot(w3.x - s3.m.x, w3.y - s3.m.y) <= rootRadius(s3.m) && t3 < ROOT_WIND) {
      expect(sidestep(s3.g, w3, 4, 0.05, 1)).toBe(true);
      t3 += 0.05;
    }
    expect(w3.x).toBeGreaterThan(s3.m.x + rootRadius(s3.m));
    expect(t3).toBeLessThan(ROOT_WIND);
  });

  it('hunt the new kinds to the end like any other (no stalls, no NaN), and the dives, webs and roots catch some', () => {
    // (hunt after hunt until one is caught: a quick one may end before anything lands on them, about one in three)
    const caught = new Set<string | undefined>();
    let aloftSeen = 0;
    for (let seed = SEED; seed < SEED + 8 && !caught.size; seed++) {
      const g = new Game(newGame('T', seed), seed);
      const [x, y] = wildSpot(g);
      g.monsters = g.monsters.filter((m) => Math.hypot(m.x - x, m.y - y) > 25);
      g.p.x = x + 40;
      g.p.y = y;
      const kinds = ['bramblekite', 'mossweaver', 'snagroot', 'bramblekite', 'mossweaver', 'snagroot'];
      const foes: Monster[] = kinds.map((id, i) => {
        const m = g.spawnLoose(MONSTER[id], 9, x + (i % 3) * 2 - 2, y + (i % 2) * 2 - 1);
        initBehavior(m);
        return m;
      });
      const a = g.s.agents.find((q) => q.online) ?? g.s.agents[0];
      a.online = true;
      a.x = x + 1;
      a.y = y;
      a.xp.combat = xpForLevel(14);
      const log = strikes(g);
      const sim = g.sim as unknown as { runtime(a: unknown): { target: Monster | null } };
      for (let i = 0; i < 16000 && foes.some((m) => !m.dead); i++) {
        a.hp = 1e6;
        a.online = true; // (their hour in the realm may end in the middle of the hunt)
        a.task = { kind: 'fight', until: g.now + 999 };
        const rt = sim.runtime(a);
        if (!rt.target || rt.target.dead) rt.target = foes.find((m) => !m.dead) ?? null;
        g.update(0.05);
        for (const m of foes) {
          if (aloft(m)) aloftSeen++;
          expect(Number.isFinite(m.hp)).toBe(true);
          expect(Number.isFinite(m.x) && Number.isFinite(m.y)).toBe(true);
        }
        expect(Number.isFinite(a.hp)).toBe(true);
        expect(Number.isFinite(a.x) && Number.isFinite(a.y)).toBe(true);
      }
      expect(foes.every((m) => m.dead)).toBe(true);
      for (const e of log) if (e.ref === a.id) caught.add(e.m.def.behavior);
    }
    expect(aloftSeen).toBeGreaterThan(0);
    expect(caught.size).toBeGreaterThanOrEqual(1);
  });

  it('nothing of it is saved: a save taken mid-dive, mid-web and mid-root round-trips', () => {
    const { g, m } = setup('bramblekite');
    until(g, () => m.swoopOff !== undefined, SWOOP_FIRST + SKY_RISE + SWOOP_CIRCLE + 0.5);
    const w = g.spawnLoose(MONSTER.mossweaver, 8, m.homeX - 2, m.homeY);
    w.webs = [{ x: g.p.x, y: g.p.y, at: g.now }];
    const raw = JSON.stringify(g.s);
    for (const k of ['swoopOff', 'skyAt', 'webs', 'rootHeld', 'rootOff']) expect(raw).not.toContain(`"${k}"`);
    const g2 = new Game(migrate(JSON.parse(raw)), SEED);
    for (const q of g2.monsters) {
      expect(aloft(q)).toBe(false);
      expect(q.webs?.length ?? 0).toBe(0);
    }
    expect(g2.s.agents.every((a) => typeof a.beliefs.weaver_silk === 'number' && typeof a.beliefs.kite_pinion === 'number')).toBe(true);
  });

  it('render helpers: a web splats out, holds, then frays away', () => {
    expect(webLook(-1).a).toBe(0);
    expect(webLook(0).r).toBeLessThan(webLook(0.5).r);
    expect(webLook(1).a).toBe(1);
    expect(webLook(WEB_LIFE - 0.5).a).toBeCloseTo(0.5, 5);
    expect(webLook(WEB_LIFE).a).toBe(0);
  });
});
