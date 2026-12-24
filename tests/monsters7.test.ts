import { describe, expect, it } from 'vitest';
import { PLACE } from '../src/data/places';
import { AFFIXES, BASE, MAT, MATERIALS } from '../src/data/items';
import { BEHAVIOR_HINTS, HALF_HINT, MONSTER, MONSTERS, NESTS, NEST_SHARE, NEST_SHARE_OUTER, ZONES, monsterStats, nestShare } from '../src/data/monsters';
import { CHAT } from '../src/data/names';
import { BOOK_TALISMANS } from '../src/data/itembook';
import { RECIPES } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { TALISMANS } from '../src/data/talismans';
import {
  DRAG_FIRST,
  DRAG_MUL,
  DRAG_WIND,
  NEAR_WAKE,
  ROOT_WIND,
  SMOKE_FIRST,
  SMOKE_LIFE,
  SMOKE_MUL,
  SMOKE_SHROUD,
  SMOKE_TICK,
  SMOKE_WIND,
  SPLIT_FORM,
  SPLIT_GEAR,
  SPLIT_HP,
  SPLIT_MELT,
  SPLIT_REWARD,
  SPLIT_SIZE,
  WINDED_MUL,
  behaviorTakenMul,
  dragRadius,
  hazardMonsters,
  holdOff,
  inSmokeAt,
  inWhirl,
  initBehavior,
  jawRadius,
  rootRadius,
  shrouded,
  sidestep,
  smokeRadius,
  winded,
} from '../src/game/behaviors';
import { generateFloor, populateFloor, stairGuests } from '../src/game/dungeon';
import { Game, type Monster, type Ref } from '../src/game/game';
import { migrate, newGame, WORLD_SEED } from '../src/game/save';
import { virtueLabel } from '../src/game/talismanry';
import { T, World } from '../src/game/world';
import { RNG } from '../src/core/rng';
import { breathFill, smokeLook, whirlFill } from '../src/render/hazards';
import { HOVERING } from '../src/render/groundshade';
import { SERPENT_ROWS, SHELL_ROWS, WISP_ROWS } from '../src/render/sprites';

const SEED = 5151;
const NEW = ['siltcoil', 'sootshell', 'hoarwisp'];
const ZONE: Record<string, number> = { siltcoil: 2, sootshell: 3, hoarwisp: 4 };
const GREEN = ['bramblekite', 'mossweaver', 'snagroot'];

const game = () => {
  const g = new Game(newGame('T', SEED), SEED);
  g.monsters = [];
  g.invuln = 0;
  // nobody else around: only the scenario's fighters
  for (const a of g.s.agents) a.online = false;
  return g;
};

/** An open spot in zone `z` (walkable ground all around it, out of town) for a scenario. */
function wildSpot(g: Game, z: number, hw = 6, hh = 3): [number, number] {
  const w = g.world;
  const open = (x: number, y: number) => {
    for (let dy = -hh; dy <= hh; dy++)
      for (let dx = -hw; dx <= hw; dx++) if (!w.walkable(x + dx, y + dy) || w.safeAt(x + dx, y + dy) || w.zoneAt(x + dx, y + dy) !== z) return false;
    return true;
  };
  for (const sp of w.spawners) {
    if (w.zoneAt(sp.x, sp.y) !== z) continue;
    for (let r = 0; r < 20; r++)
      for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]]) if (open(sp.x + dx, sp.y + dy)) return [sp.x + dx + 0.5, sp.y + dy + 0.5];
  }
  throw new Error(`no open spot in zone ${z}`);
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

/** Count the blows behaviours land (snaps and chokes go through monsterStrike; ordinary bites do not). */
function strikes(g: Game) {
  const log: { m: Monster; ref: Ref; dmg: number; melee: boolean }[] = [];
  const strike = g.monsterStrike.bind(g);
  g.monsterStrike = (m, ref, dmg, melee = true) => {
    log.push({ m, ref, dmg, melee });
    strike(m, ref, dmg, melee);
  };
  return log;
}

/** One of the new kinds in the open of its own zone with the player `dx` tiles east of it, in a fight. */
function setup(id: string, dx = 2, level?: number) {
  const g = game();
  const def = MONSTER[id];
  const [x, y] = wildSpot(g, def.zone);
  g.p.x = x + dx;
  g.p.y = y;
  g.p.hp = 1e9;
  g.p.xp.combat = xpForLevel(60);
  const m = g.spawnLoose(def, level ?? ZONES[def.zone].minLevel + 4, x, y);
  m.target = 'player';
  // (a scenario's player stands where it is put unless the scenario walks it)
  g.quietGround = () => false;
  return { g, m, x, y };
}

describe('Monsters 7: the outer zones’ bestiary', () => {
  it('adds a kind to each outer zone, each with a shape and a behaviour of its own, and drops that feed the crafts', () => {
    const shapes = new Set(MONSTERS.filter((m) => !NEW.includes(m.id)).map((m) => m.shape));
    const behaviours = new Set(MONSTERS.filter((m) => !NEW.includes(m.id)).map((m) => m.behavior));
    const mine = new Set<string>();
    for (const id of NEW) {
      const d = MONSTER[id];
      expect(d, id).toBeTruthy();
      expect(d.zone).toBe(ZONE[id]);
      expect(d.nests).toBe(true);
      expect(d.campOnly).toBeFalsy();
      expect(d.stair).toBeFalsy();
      expect(shapes.has(d.shape), d.shape).toBe(false);
      expect(behaviours.has(d.behavior), String(d.behavior)).toBe(false);
      mine.add(d.behavior!);
      for (const dr of d.drops) {
        expect(MAT[dr.id], dr.id).toBeTruthy();
        expect(dr.chance).toBeGreaterThan(0);
        expect(dr.min).toBeLessThanOrEqual(dr.max);
      }
      // a haunt in its own zone's range
      const n = NESTS.find((q) => q.id === id)!;
      expect(n).toBeTruthy();
      expect(n.lo).toBeGreaterThanOrEqual(ZONES[d.zone].minLevel);
      expect(n.hi).toBeLessThanOrEqual(ZONES[d.zone].maxLevel);
      expect(n.lo).toBeLessThan(n.hi);
      // a hint for the hover
      expect(BEHAVIOR_HINTS[d.behavior!].length).toBeGreaterThan(10);
    }
    expect(mine.size).toBe(3);
    expect(HALF_HINT.length).toBeGreaterThan(10);
    // the Greenwood keeps its share of nesters; out there they are fewer among more
    expect(nestShare(1)).toBe(NEST_SHARE);
    for (const z of [2, 3, 4]) expect(nestShare(z)).toBe(NEST_SHARE_OUTER);
    expect(NEST_SHARE_OUTER).toBeLessThan(NEST_SHARE);
    // the new goods have a use: the skin carves a talisman, the scute renders a second emberhide salve
    const used = (id: string) => RECIPES.some((r) => r.inputs.some((i) => i.id === id)) || TALISMANS.some((t) => t.inputs.some((i) => i.id === id));
    for (const id of ['coil_skin', 'soot_scute']) {
      expect(MAT[id], id).toBeTruthy();
      expect(used(id), id).toBe(true);
    }
    expect(RECIPES.find((r) => r.id === 'brew_scutehide')?.outMat?.id).toBe('pot_emberhide');
    const tal = TALISMANS.find((t) => t.id === 'tal_coilgrip')!;
    expect(tal.virtue).toBe('atkSpeed');
    expect(AFFIXES.find((a) => a.stat === 'atkSpeed')!.slots).toContain(BASE[tal.base].slot);
    expect(virtueLabel('atkSpeed')).not.toBe('virtue');
    // pattern ids are content ids: the new one came last, and only the item book's stand behind it
    expect(TALISMANS[TALISMANS.length - 1 - BOOK_TALISMANS.length].id).toBe('tal_coilgrip');
    expect(TALISMANS.slice(TALISMANS.length - BOOK_TALISMANS.length)).toEqual(BOOK_TALISMANS);
    // the new goods sit just before Monsters 6's (Monsters 6's tail and the curios after it stay as they were)
    const ids = MATERIALS.map((m) => m.id);
    expect(ids.slice(ids.indexOf('coil_skin'), ids.indexOf('coil_skin') + 3)).toEqual(['coil_skin', 'soot_scute', 'kite_pinion']);
    // adventurers say so when one catches them
    for (const k of ['dragged', 'smoked', 'splitwisp'] as const) {
      expect(CHAT[k].length).toBeGreaterThanOrEqual(3);
      for (const line of CHAT[k]) expect(line).toContain('{mob}');
    }
  });

  it('the new shapes are well-formed pixel art (even rows, the monster palette, two frames, eyes) and the wisp hovers', () => {
    const ok = /^[.cCaeHnlw]+$/;
    for (const frames of [SERPENT_ROWS, SHELL_ROWS, WISP_ROWS]) {
      expect(frames.length).toBe(2);
      for (const rows of frames) {
        const w = rows[0].length;
        expect(w).toBeLessThanOrEqual(16);
        for (const r of rows) {
          expect(r.length).toBe(w);
          expect(r).toMatch(ok);
        }
        expect(rows.join('')).toContain('e');
        expect(rows.join('').replace(/\./g, '').length).toBeGreaterThan(30);
      }
      // the two frames differ (it moves)
      expect(frames[0].join('')).not.toBe(frames[1].join(''));
    }
    expect(HOVERING.has('wisp')).toBe(true);
  });

  it('their haunts come last in world gen, in their own zones, at their levels, never in the way', () => {
    for (const seed of [WORLD_SEED, SEED, 4242, 7]) {
      const w = new World(seed);
      w.spawners.forEach((s, i) => expect(s.idx).toBe(i));
      // after everything, the Greenwood's nests included
      const firstOuter = w.spawners.findIndex((s) => NEW.includes(s.def.id));
      const lastGreen = w.spawners.map((s) => GREEN.includes(s.def.id)).lastIndexOf(true);
      expect(firstOuter).toBeGreaterThan(lastGreen);
      // (Monsters 5.2's wild hurlers come after them)
      const outer = w.spawners.slice(firstOuter).filter((s) => s.def.behavior !== 'hurl');
      expect(w.spawners.slice(firstOuter, firstOuter + outer.length).every((s) => NEW.includes(s.def.id))).toBe(true);
      for (const id of NEW) expect(outer.filter((s) => s.def.id === id).length, `${seed} ${id}`).toBeGreaterThanOrEqual(3);
      for (const s of outer) {
        const at = `${seed} ${s.def.id} ${s.x},${s.y}`;
        const n = NESTS.find((q) => q.id === s.def.id)!;
        expect(w.zoneAt(s.x, s.y), at).toBe(s.def.zone);
        expect(w.walkable(s.x, s.y), at).toBe(true);
        expect(w.safeAt(s.x, s.y), at).toBe(false);
        expect(s.level, at).toBeGreaterThanOrEqual(n.lo);
        expect(s.level, at).toBeLessThanOrEqual(n.hi);
        expect(s.max).toBe(n.max);
        // off the roads, clear of every other haunt, kin well apart
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) expect([T.ROAD, T.BRIDGE].includes(w.tile(s.x + dx, s.y + dy)), at).toBe(false);
        for (const o of w.spawners) {
          if (o === s) continue;
          expect(Math.max(Math.abs(o.x - s.x), Math.abs(o.y - s.y)), at).toBeGreaterThanOrEqual(4);
          if (o.def === s.def) expect(Math.hypot(o.x - s.x, o.y - s.y), at).toBeGreaterThanOrEqual(8);
        }
        // clear of camps, places, landmarks and nodes
        for (const c of w.camps) expect(Math.hypot(c.x - s.x, c.y - s.y), at).toBeGreaterThanOrEqual(10);
        // (a place of world gen step 30 comes after the haunts, by the late places' own rule: 6 tiles off any of them)
        for (const p of w.places) expect(Math.hypot(p.x - s.x, p.y - s.y), at).toBeGreaterThanOrEqual(PLACE[p.id].grove?.step === 30 ? 6 : 8);
        for (const p of [...w.rings, ...w.ruins]) expect(Math.hypot(p.x - s.x, p.y - s.y), at).toBeGreaterThanOrEqual(6);
        for (const nd of w.nodes) expect(Math.max(Math.abs(nd.x - s.x), Math.abs(nd.y - s.y)), at).toBeGreaterThan(1);
        // a siltcoil keeps to the water's edge
        if (s.def.id === 'siltcoil') {
          let wet = false;
          for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) wet ||= [T.WATER, T.DEEP].includes(w.tile(s.x + dx, s.y + dy));
          expect(wet, at).toBe(true);
        }
      }
    }
  });

  it('nothing placed before them moves: the world without its last step is the same world', () => {
    const proto = World.prototype as unknown as { placeOuterNests: (r: RNG) => void };
    const real = proto.placeOuterNests;
    const sig = (w: World) =>
      JSON.stringify({
        sp: w.spawners.filter((s) => !NEW.includes(s.def.id)).map((s) => [s.def.id, s.x, s.y, s.level, s.max]),
        nodes: w.nodes.map((n) => [n.def.id, n.x, n.y]),
        camps: w.camps.map((c) => [c.x, c.y]),
        places: w.places.map((p) => [p.x, p.y]),
        warrens: w.warrens.map((p) => [p.x, p.y]),
        tiles: Array.from(w.tiles).join(''),
      });
    for (const seed of [WORLD_SEED, 4242]) {
      const a = sig(new World(seed));
      proto.placeOuterNests = () => {};
      try {
        expect(sig(new World(seed))).toBe(a);
      } finally {
        proto.placeOuterNests = real;
      }
      // and it is deterministic
      const outer = (w: World) => JSON.stringify(w.spawners.filter((s) => NEW.includes(s.def.id)).map((s) => [s.def.id, s.x, s.y, s.level]));
      expect(outer(new World(seed))).toBe(outer(new World(seed)));
    }
  });

  it('they keep to the open: never in the Hollow Stair, its floors or camps', () => {
    for (const d of [1, 2, 3, 5, 8, 12, 20]) expect(stairGuests(d).some((m) => m.nests)).toBe(false);
    for (const d of [1, 4, 8, 12]) {
      const fl = generateFloor(d, WORLD_SEED);
      const { monsters } = populateFloor(fl, new RNG(3 + d));
      expect(monsters.some((m) => m.def.nests)).toBe(false);
    }
    for (const id of NEW) expect(MONSTER[id].campOnly).toBeFalsy();
  });

  it('spawned from their haunts, and their drops fall like any other loot', () => {
    const g0 = new Game(newGame('T', WORLD_SEED), WORLD_SEED);
    for (const id of NEW) expect(g0.monsters.some((m) => m.def.id === id), id).toBe(true);
    const g = game();
    const got: Record<string, number> = {};
    for (const id of NEW) {
      const [x, y] = wildSpot(g, ZONE[id]);
      g.p.x = x;
      g.p.y = y;
      for (let i = 0; i < 40; i++) {
        const m = g.spawnLoose(MONSTER[id], 30, x + 2, y);
        g.loot = [];
        g.hitMonster(m, 1e7, 'player');
        expect(m.dead).toBe(true);
        for (const l of g.loot) if (l.entry?.kind === 'mat') got[l.entry.id] = (got[l.entry.id] ?? 0) + l.entry.qty;
      }
    }
    expect(got.coil_skin).toBeGreaterThan(8);
    expect(got.soot_scute).toBeGreaterThan(6);
    expect(got.frost_shard).toBeGreaterThan(6);
  });
});

describe('Monsters 7: the Siltcoil drags', () => {
  it('churns a whirl round itself (the telegraph), drags whoever stands in it to its jaws, then snaps', () => {
    const { g, m } = setup('siltcoil', 2);
    const log = strikes(g);
    until(g, () => m.dragOff !== undefined, DRAG_FIRST + 0.2);
    const x0 = m.x;
    expect(inWhirl(g, g.p.x, g.p.y)).toBe(true);
    expect(hazardMonsters(g)).toContain(m);
    expect(whirlFill(g.now, m)).toBeLessThan(0.1);
    const d0 = Math.hypot(g.p.x - m.x, g.p.y - m.y);
    tick(g, DRAG_WIND * 0.6);
    // standing still, the player is drawn in, and nothing has struck yet; the coil holds still
    expect(Math.hypot(g.p.x - m.x, g.p.y - m.y)).toBeLessThan(d0 - 0.5);
    expect(m.x).toBe(x0);
    expect(log.length).toBe(0);
    expect(whirlFill(g.now, m)).toBeGreaterThan(0.5);
    until(g, () => m.dragOff === undefined, DRAG_WIND * 0.5);
    expect(log.length).toBe(1);
    expect(log[0].ref).toBe('player');
    expect(log[0].dmg).toBeCloseTo(m.dmg * DRAG_MUL, 5);
    expect(winded(g, m)).toBe(false);
  });

  it('walk out of the silt and its jaws snap on nothing: it is winded, gulping silt', () => {
    const { g, m } = setup('siltcoil', 2);
    const log = strikes(g);
    until(g, () => m.dragOff !== undefined, DRAG_FIRST + 0.2);
    tick(g, DRAG_WIND + 0.05, 0.02, () => g.moveEntity(g.p, 4 * 0.02, 0));
    expect(Math.hypot(g.p.x - m.x, g.p.y - m.y)).toBeGreaterThan(dragRadius(m));
    expect(log.length).toBe(0);
    expect(winded(g, m)).toBe(true);
    expect(behaviorTakenMul(g, m, 'player')).toBe(WINDED_MUL);
    expect(jawRadius(m)).toBeLessThan(dragRadius(m));
  });
});

describe('Monsters 7: the Sootshell smokes', () => {
  it('draws a breath (a ring marks the bank), belches smoke that chokes whoever stays in it and hides it, then thins', () => {
    const { g, m } = setup('sootshell', 1.2);
    const log = strikes(g);
    until(g, () => m.smokeOff !== undefined, SMOKE_FIRST + 0.2);
    expect(breathFill(g.now, m)).toBeLessThan(0.1);
    expect(hazardMonsters(g)).toContain(m);
    expect(Math.hypot(g.p.x - m.x, g.p.y - m.y)).toBeLessThan(smokeRadius(m));
    until(g, () => !!m.smoke, SMOKE_WIND + 0.1);
    expect(log.length).toBe(0);
    expect(inSmokeAt(g, g.p.x, g.p.y)).toBe(true);
    // it chokes, a little, every tick (not a melee blow: no thorns)
    tick(g, SMOKE_TICK * 3 + 0.05);
    expect(log.length).toBeGreaterThanOrEqual(3);
    for (const e of log) {
      expect(e.ref).toBe('player');
      expect(e.melee).toBe(false);
      expect(e.dmg).toBeCloseTo(m.dmg * SMOKE_MUL, 5);
    }
    // in its own smoke a blow finds it poorly; a fighter outside the bank holds off, one inside does not
    expect(shrouded(g, m)).toBe(true);
    expect(behaviorTakenMul(g, m, 'player')).toBe(SMOKE_SHROUD);
    const S = m.smoke!;
    expect(holdOff(g, m, S.x + S.r + 1, S.y)).toBe(true);
    expect(holdOff(g, m, g.p.x, g.p.y)).toBe(false);
    // out of the bank, nothing chokes
    g.p.x = S.x + S.r + 3;
    const n = log.length;
    tick(g, SMOKE_TICK * 2);
    expect(inSmokeAt(g, g.p.x, g.p.y)).toBe(false);
    expect(log.length).toBe(n);
    // the bank thins away
    until(g, () => !m.smoke, SMOKE_LIFE);
    expect(shrouded(g, m)).toBe(false);
  });

  it('out of its smoke it is struck in full, and its smoke goes with it when it dies', () => {
    const { g, m } = setup('sootshell', 1.2);
    until(g, () => !!m.smoke, SMOKE_FIRST + SMOKE_WIND + 0.3);
    m.x = m.smoke!.x + m.smoke!.r + 1;
    expect(shrouded(g, m)).toBe(false);
    expect(behaviorTakenMul(g, m, 'player')).toBe(1);
    g.hitMonster(m, 1e7, 'player');
    expect(hazardMonsters(g)).not.toContain(m);
    expect(inSmokeAt(g, g.p.x, g.p.y)).toBe(false);
  });
});

describe('Monsters 7: the Hoarwisp splits', () => {
  it('cracks when badly hurt, then bursts into two lesser halves that form, then go for its killer', () => {
    const { g, m } = setup('hoarwisp', 1);
    g.hitMonster(m, m.maxHp * 0.7, 'player');
    tick(g, 0.04);
    expect(m.cracked).toBe(true);
    const before = g.monsters.length;
    g.hitMonster(m, 1e7, 'player');
    expect(m.dead).toBe(true);
    const halves = g.monsters.filter((q) => q.half && !q.dead);
    expect(g.monsters.length).toBe(before + 2);
    expect(halves.length).toBe(2);
    const st = monsterStats(m.level, m.def);
    for (const h of halves) {
      expect(h.name).toBe(`Lesser ${m.def.name}`);
      expect(h.def.drops.length).toBe(0);
      expect(h.def.nests).toBe(true);
      expect(h.maxHp).toBeLessThan(st.hp * SPLIT_HP + 2);
      expect(h.size).toBeCloseTo((m.def.size ?? 1) * SPLIT_SIZE, 5);
      expect(h.xp).toBe(Math.round(st.xp * SPLIT_REWARD));
      expect(h.target).toBe('player');
      expect(h.homeX).toBe(m.homeX);
      expect(h.spawner).toBe(-1);
      expect(g.world.walkable(Math.floor(h.x), Math.floor(h.y))).toBe(true);
    }
    // forming: still, harmless
    const at = halves.map((h) => [h.x, h.y]);
    const hp = g.p.hp;
    tick(g, SPLIT_FORM * 0.9);
    halves.forEach((h, i) => expect([h.x, h.y]).toEqual(at[i]));
    expect(g.p.hp).toBe(hp);
    // a half slain leaves no trophies and never splits again; its gear roll is cut
    const seen: number[] = [];
    const chance = g.r.chance.bind(g.r);
    g.r.chance = (p: number) => (seen.push(p), chance(p));
    g.loot = [];
    const n = g.monsters.filter((q) => !q.dead).length;
    g.hitMonster(halves[0], 1e7, 'player');
    g.r.chance = chance;
    expect(g.monsters.filter((q) => !q.dead).length).toBe(n - 1);
    expect(g.loot.some((l) => l.entry?.kind === 'mat')).toBe(false);
    expect(seen.some((p) => Math.abs(p - (0.16 + 0.04) * SPLIT_GEAR) < 1e-9)).toBe(true);
    expect(seen.some((p) => Math.abs(p - 0.2) < 1e-9)).toBe(false);
  });

  it('a half with nobody left to fight melts away, leaving nothing', () => {
    const { g, m } = setup('hoarwisp', 1);
    g.hitMonster(m, 1e7, 'player');
    const halves = g.monsters.filter((q) => q.half && !q.dead);
    expect(halves.length).toBe(2);
    g.p.x += 60;
    g.invuln = 999;
    for (const h of halves) h.target = null;
    g.loot = [];
    tick(g, SPLIT_FORM + SPLIT_MELT + 0.5, 0.05, () => {
      for (const h of halves) h.target = null;
    });
    expect(halves.every((h) => h.dead)).toBe(true);
    expect(g.loot.length).toBe(0);
  });

  it('an adventurer who slays one meets its halves too (and rolls less gear off them)', () => {
    const { g, m } = setup('hoarwisp', 1);
    const a = g.s.agents[0];
    a.online = true;
    a.hp = 1e6;
    a.x = m.x + 1;
    a.y = m.y;
    g.hitMonster(m, 1e7, a.id);
    const halves = g.monsters.filter((q) => q.half && !q.dead);
    expect(halves.length).toBe(2);
    for (const h of halves) expect(h.target).toBe(a.id);
    const seen: number[] = [];
    const sr = (g.sim as unknown as { r: RNG }).r;
    const chance = sr.chance.bind(sr);
    sr.chance = (p: number) => (seen.push(p), chance(p));
    g.hitMonster(halves[0], 1e7, a.id);
    sr.chance = chance;
    expect(seen.some((p) => Math.abs(p - 0.18 * SPLIT_GEAR) < 1e-9)).toBe(true);
  });
});

describe('Monsters 7: a Snagroot brushed past', () => {
  const sleeper = () => {
    const s = setup('snagroot', 1.2, 10);
    s.g.p.xp.combat = xpForLevel(6);
    s.m.target = null;
    initBehavior(s.m);
    expect(s.m.lurk).toBe(true);
    // the quiet ground round a beginner's node: a fight never starts there
    s.g.quietGround = () => true;
    return s;
  };

  it('stirs for a passer right beside it even on quiet ground, but starts no fight if they walk on', () => {
    const { g, m } = sleeper();
    const log = strikes(g);
    g.moving = true;
    tick(g, 0.04);
    expect(m.lurk).toBe(false);
    expect(m.rootOff).toBeDefined();
    expect(m.target).toBeNull();
    // they walk on out of the ring before it closes
    tick(g, ROOT_WIND + 0.1, 0.02, () => g.moveEntity(g.p, 4 * 0.02, 0));
    expect(Math.hypot(g.p.x - m.x, g.p.y - m.y)).toBeGreaterThan(rootRadius(m));
    expect(log.length).toBe(0);
    expect(m.target).toBeNull();
    // and it settles back into a stump
    g.moving = false;
    tick(g, 0.1);
    expect(m.lurk).toBe(true);
  });

  it('whoever stays in the ring is caught, and the fight is on', () => {
    const { g, m } = sleeper();
    const log = strikes(g);
    g.moving = true;
    tick(g, 0.04);
    g.moving = false;
    until(g, () => m.rootOff === undefined, ROOT_WIND + 0.1);
    expect(log.length).toBe(1);
    expect(log[0].ref).toBe('player');
    expect(m.target).toBe('player');
  });

  it('sleeps on for someone standing still at work, too far off, far under it, or in a quiet moment', () => {
    const { g, m } = sleeper();
    g.moving = false;
    tick(g, 0.3);
    expect(m.lurk).toBe(true);
    g.moving = true;
    g.p.x = m.x + NEAR_WAKE + 0.3;
    tick(g, 0.3);
    expect(m.lurk).toBe(true);
    g.p.x = m.x + 1.2;
    g.invuln = 5;
    tick(g, 0.3);
    expect(m.lurk).toBe(true);
    g.invuln = 0;
    g.p.xp.combat = 0;
    m.level = 20;
    tick(g, 0.3);
    expect(m.lurk).toBe(true);
    m.level = 6;
    tick(g, 0.04);
    expect(m.lurk).toBe(false);
  });
});

describe('Monsters 7: adventurers', () => {
  it('step out of a whirl, a breath or a bank they noticed, and keep clear while it sulks in its smoke', () => {
    const { g, m } = setup('siltcoil', 2);
    until(g, () => m.dragOff !== undefined, DRAG_FIRST + 0.2);
    const who = { id: 'x1', x: m.x + 1.5, y: m.y };
    let t = 0;
    while (Math.hypot(who.x - m.x, who.y - m.y) <= dragRadius(m) && t < DRAG_WIND) {
      expect(sidestep(g, who, 4, 0.05, 1)).toBe(true);
      t += 0.05;
    }
    expect(t).toBeLessThan(DRAG_WIND * 0.8);
    expect(sidestep(g, { id: 'x2', x: m.x + 1, y: m.y }, 4, 0.05, 0)).toBe(false);
    // a breath, then its bank
    const s2 = setup('sootshell', 1.2);
    until(s2.g, () => s2.m.smokeOff !== undefined, SMOKE_FIRST + 0.2);
    expect(sidestep(s2.g, { id: 'x3', x: s2.m.x + 1, y: s2.m.y }, 4, 0.05, 1)).toBe(true);
    until(s2.g, () => !!s2.m.smoke, SMOKE_WIND + 0.1);
    const S = s2.m.smoke!;
    // just outside the bank but its maker sulks inside: keep well clear
    expect(shrouded(s2.g, s2.m)).toBe(true);
    expect(sidestep(s2.g, { id: 'x4', x: S.x + S.r + 0.8, y: S.y }, 4, 0.05, 1)).toBe(true);
    // it came out: just outside is fine
    s2.m.x = S.x - S.r - 1;
    expect(sidestep(s2.g, { id: 'x4', x: S.x + S.r + 0.8, y: S.y }, 4, 0.05, 1)).toBe(false);
    expect(sidestep(s2.g, { id: 'x4', x: S.x + S.r - 0.3, y: S.y }, 4, 0.05, 1)).toBe(true);
  });

  it('hunt the new kinds to the end like any other (halves too; no stalls, no NaN), and the tricks catch some', () => {
    const log0: { ref: Ref; kind: string }[] = [];
    let total = 0;
    for (const id of NEW) {
      const g = new Game(newGame('T', SEED), SEED);
      const [x, y] = wildSpot(g, ZONE[id]);
      g.monsters = g.monsters.filter((m) => Math.hypot(m.x - x, m.y - y) > 25);
      g.p.x = x + 40;
      g.p.y = y;
      const lvl = NESTS.find((n) => n.id === id)!.lo;
      const foes: Monster[] = [0, 1].map((i) => {
        const m = g.spawnLoose(MONSTER[id], lvl, x + i * 2 - 1, y + i - 0.5);
        // (who notices a trick hangs on the monster's id: pin unique ids so this never depends on how many monsters
        // world gen spawned before)
        m.id = 1000000 + i;
        initBehavior(m);
        return m;
      });
      const a = g.s.agents.find((q) => q.online) ?? g.s.agents[0];
      a.online = true;
      a.x = x + 1;
      a.y = y;
      a.xp.combat = xpForLevel(lvl + 6);
      const log = strikes(g);
      const sim = g.sim as unknown as { runtime(a: unknown): { target: Monster | null } };
      const live = () => g.monsters.filter((m) => !m.dead && m.spawner === -1 && m.def.id === id);
      for (let i = 0; i < 20000 && live().length; i++) {
        a.hp = 1e6;
        a.task = { kind: 'fight', until: g.now + 999 };
        const rt = sim.runtime(a);
        if (!rt.target || rt.target.dead) rt.target = live()[0] ?? null;
        g.update(0.05);
        for (const m of live()) {
          expect(Number.isFinite(m.hp)).toBe(true);
          expect(Number.isFinite(m.x) && Number.isFinite(m.y)).toBe(true);
        }
        expect(Number.isFinite(a.hp)).toBe(true);
        expect(Number.isFinite(a.x) && Number.isFinite(a.y)).toBe(true);
      }
      expect(live().length, id).toBe(0);
      expect(foes.every((m) => m.dead)).toBe(true);
      for (const e of log) if (e.ref === a.id) log0.push({ ref: e.ref, kind: e.m.def.behavior! });
      total++;
    }
    expect(total).toBe(3);
    expect(new Set(log0.map((e) => e.kind)).size).toBeGreaterThanOrEqual(1);
  }, 60000);

  it('offline, some of an outer zone’s kills fall on its nesters', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const names = new Set<string>();
    const sim = g.sim as unknown as { rewardAgentKill: (...args: unknown[]) => void };
    const real = sim.rewardAgentKill.bind(g.sim);
    sim.rewardAgentKill = (...args: unknown[]) => {
      names.add(String(args[5]));
      real(...args);
    };
    for (const a of g.s.agents) a.xp.combat = xpForLevel(30 + (a.id.length % 3) * 12);
    g.sim.catchUp(12 * 3600, { maxSeconds: 12 * 3600, step: 600 });
    expect(NEW.filter((id) => names.has(MONSTER[id].name)).length).toBeGreaterThanOrEqual(2);
  }, 60000);
});

describe('Monsters 7: saves and looks', () => {
  it('nothing of it is saved: a save taken mid-whirl, in smoke and among halves round-trips', () => {
    const { g, m } = setup('siltcoil', 2);
    until(g, () => m.dragOff !== undefined, DRAG_FIRST + 0.2);
    const s = g.spawnLoose(MONSTER.sootshell, 30, m.homeX - 2, m.homeY);
    s.smoke = { x: s.x, y: s.y, at: g.now, r: smokeRadius(s) };
    s.smokeOff = g.now + 1;
    const h = g.spawnLoose(MONSTER.hoarwisp, 46, m.homeX + 2, m.homeY);
    g.hitMonster(h, 1e7, 'player');
    expect(g.monsters.some((q) => q.half)).toBe(true);
    const raw = JSON.stringify(g.s);
    for (const k of ['dragOff', 'dragAt', 'smokeOff', 'smokeAt', 'chokeAt', 'cracked', 'formUntil', 'meltAt']) expect(raw).not.toContain(`"${k}"`);
    expect(raw).not.toContain('"smoke":');
    expect(raw).not.toContain('"half":');
    // an old save without the new goods' beliefs gets them filled in
    const old = JSON.parse(raw);
    for (const a of old.agents) {
      delete a.beliefs.coil_skin;
      delete a.beliefs.soot_scute;
    }
    const g2 = new Game(migrate(old), SEED);
    for (const q of g2.monsters) {
      expect(q.dragOff).toBeUndefined();
      expect(q.smoke).toBeUndefined();
      expect(q.half).toBeFalsy();
    }
    expect(g2.s.agents.every((a) => typeof a.beliefs.coil_skin === 'number' && typeof a.beliefs.soot_scute === 'number')).toBe(true);
    // new adventurers start with no rolled opinion of them (the realm's starting rolls stay as they were)
    const g3 = new Game(newGame('T', SEED), SEED);
    expect(g3.s.agents.every((a) => a.beliefs.coil_skin === MAT.coil_skin.baseValue && a.beliefs.soot_scute === MAT.soot_scute.baseValue)).toBe(true);
  });

  it('render helpers: a whirl and a breath fill up, a bank billows out, hangs, then thins away', () => {
    const { g, m } = setup('siltcoil', 2);
    expect(whirlFill(g.now, m)).toBe(0);
    m.dragOff = g.now + DRAG_WIND;
    expect(whirlFill(g.now, m)).toBeCloseTo(0, 5);
    expect(whirlFill(g.now + DRAG_WIND / 2, m)).toBeCloseTo(0.5, 5);
    m.smokeOff = g.now + SMOKE_WIND;
    expect(breathFill(g.now + SMOKE_WIND / 2, m)).toBeCloseTo(0.5, 5);
    expect(smokeLook(-1).a).toBe(0);
    expect(smokeLook(0).r).toBeLessThan(smokeLook(0.5).r);
    expect(smokeLook(1).a).toBe(1);
    expect(smokeLook(SMOKE_LIFE - 0.6).a).toBeCloseTo(0.5, 5);
    expect(smokeLook(SMOKE_LIFE).a).toBe(0);
  });
});
