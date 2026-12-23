import { describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { BEHAVIOR_HINTS, CAMP_KINDS, HURLER_HAUNTS, MONSTER, MONSTERS, NESTS, REALM2_MONSTERS, monsterStats } from '../src/data/monsters';
import { xpForLevel } from '../src/data/skills';
import {
  SPINE_HALF,
  SPINE_MUL,
  SPINE_N,
  SPINE_SPEED,
  SURGE_CD,
  SURGE_FIRST_MUL,
  SURGE_FIRST,
  SURGE_HALF,
  SURGE_LEE_LEN,
  SURGE_MUL,
  SURGE_PAST,
  SURGE_SPEED,
  SURGE_WASH_EVERY,
  SURGE_WASH_GAP,
  SURGE_WIND,
  VOLLEY_CD,
  VOLLEY_ECHO,
  VOLLEY_ECHO_EVERY,
  VOLLEY_FIRST,
  VOLLEY_LEN,
  VOLLEY_RANGE,
  VOLLEY_WIND,
  hazardMonsters,
  inLee,
  inSurgePath,
  laneDist,
  onSpoke,
  sidestep,
  volleyLanes,
} from '../src/game/behaviors';
import { stairGuests } from '../src/game/dungeon';
import { Game, type Monster, type Ref } from '../src/game/game';
import { realm2Kinds, realm2Level, spawnRealm2 } from '../src/game/regionals';
import { newGame, WORLD_SEED } from '../src/game/save';
import { T, World } from '../src/game/world';
import { echoFill, posed, surgeFill, volleyFill } from '../src/render/hazards';
import { CRAB_ROWS, URCHIN_ROWS } from '../src/render/sprites';

// Realm 2.0's content lane, land C, Gullwick Shore (docs/design/map2.md §2.12): the Shingle Urchin (Spine Volley) and
// Old Clatterjack the tide crab (Breaker). Region-tagged kinds the solo game never meets.

const SEED = 5151;
const URCHIN = 'shingle_urchin';
const CRAB = 'old_clatterjack';
/** Land C's band (map2 §2.3): a start land, 1-12; its regional elite roams at the band's top +2. */
const C_BAND = [1, 12] as const;

const game = () => {
  const g = new Game(newGame('T', SEED), SEED);
  g.monsters = [];
  g.invuln = 0;
  for (const a of g.s.agents) a.online = false;
  return g;
};

/** A glade in the Greenwood for a scenario: open ground round a spot, its trees and rocks cleared. */
function wildSpot(g: Game, hw = 8, hh = 6): [number, number] {
  const w = g.world as World;
  const ground = (x: number, y: number) => {
    const t = w.tile(x, y);
    return t !== T.WATER && t !== T.DEEP && t !== T.WALL && t !== T.LAVA && !w.safeAt(x, y) && w.zoneAt(x, y) === 1;
  };
  for (const sp of w.spawners) {
    if (w.zoneAt(sp.x, sp.y) !== 1) continue;
    let ok = true;
    for (let dy = -hh; dy <= hh && ok; dy++) for (let dx = -hw; dx <= hw && ok; dx++) ok = ground(sp.x + dx, sp.y + dy);
    if (!ok) continue;
    for (let dy = -hh; dy <= hh; dy++) for (let dx = -hw; dx <= hw; dx++) w.solid[w.idx(sp.x + dx, sp.y + dy)] = 0;
    return [sp.x + 0.5, sp.y + 0.5];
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

function until(g: Game, cond: () => boolean, secs: number, dt = 0.02, each?: () => void): number {
  let t = 0;
  while (!cond() && t < secs) {
    g.s.time += dt;
    each?.();
    g.updateMonsters(dt);
    t += dt;
  }
  expect(cond()).toBe(true);
  return t;
}

/** The blows behaviours land through monsterStrike (spines, a wave; ordinary bites go straight to hurtPlayer). */
function strikes(g: Game) {
  const log: { m: Monster; ref: Ref; dmg: number; at: number }[] = [];
  const strike = g.monsterStrike.bind(g);
  g.monsterStrike = (m, ref, dmg, melee = true) => {
    log.push({ m, ref, dmg, at: g.now });
    strike(m, ref, dmg, melee);
  };
  return log;
}

/** A Realm 2.0 kind in the open with the player `dx` tiles east of it, in a fight (the dev staging's way in). */
function setup(id: string, dx: number, level?: number) {
  const g = game();
  const [x, y] = wildSpot(g);
  g.p.x = x + dx;
  g.p.y = y;
  g.p.hp = 1e9;
  g.p.xp.combat = xpForLevel(60);
  g.quietGround = () => false;
  const m = spawnRealm2(g, id, x, y, level);
  m.target = 'player';
  return { g, m, x, y };
}

/** Pin the player at (x, y) every frame (no walking into the monster). */
const pin = (g: Game, x: number, y: number) => () => {
  g.p.x = x;
  g.p.y = y;
};

describe('Realm 2.0, land C: the pair (data)', () => {
  it('two new kinds, region-tagged to land C, levelled to its band, with their tricks, hints, drops and looks', () => {
    expect(realm2Kinds('C').map((d) => d.id)).toEqual([URCHIN, CRAB]);
    for (const d of realm2Kinds('C')) {
      expect(MONSTER[d.id]).toBe(d);
      expect(d.realm).toBe('realm2');
      expect(d.zone).toBe(1); // the forest family (heath and sea cliffs)
      expect(BEHAVIOR_HINTS[d.behavior!].length).toBeGreaterThan(10);
      for (const dr of d.drops) expect(MAT[dr.id], dr.id).toBeTruthy();
    }
    // ids are unique across both realms
    const ids = [...MONSTERS, ...REALM2_MONSTERS].map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    const u = MONSTER[URCHIN];
    expect(u.name).toBe('Shingle Urchin');
    expect(u.behavior).toBe('volley');
    expect(u.regional).toBeUndefined();
    expect(u.band![0]).toBeGreaterThanOrEqual(C_BAND[0]);
    expect(u.band![1]).toBe(C_BAND[1]);
    const c = MONSTER[CRAB];
    expect(c.regional?.title).toBe('Old Clatterjack');
    expect(c.behavior).toBe('surge');
    expect(c.band).toEqual([C_BAND[1] + 2, C_BAND[1] + 2]);
    expect(realm2Level(c)).toBe(14);
    expect(realm2Level(u)).toBeGreaterThanOrEqual(u.band![0]);
    expect(realm2Level(u)).toBeLessThanOrEqual(u.band![1]);
  });

  it('the solo game never meets them: not in MONSTERS nor any pool, spawner lists unchanged, a solo game spawns none', () => {
    const ids = realm2Kinds('C').map((d) => d.id);
    expect(MONSTERS.some((d) => d.realm || ids.includes(d.id))).toBe(false);
    for (const k of CAMP_KINDS) for (const id of [...k.members, k.leader, k.alt?.id ?? '']) expect(ids).not.toContain(id);
    for (const n of [...NESTS, ...HURLER_HAUNTS]) expect(ids).not.toContain(n.id);
    for (let depth = 1; depth <= 24; depth++) for (const d of stairGuests(depth)) expect(d.realm).toBeUndefined();
    // the solo spawner lists, pinned (count and a hash of [kind, x, y, level, max]; they moved once since, with world gen's step 31, the first walks)
    const sig = (seed: number) => {
      const w = new World(seed);
      for (const s of w.spawners) expect(s.def.realm).toBeUndefined();
      const str = JSON.stringify(w.spawners.map((s) => [s.def.id, s.x, s.y, s.level, s.max]));
      let h = 2166136261;
      for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
      return `${w.spawners.length}:${(h >>> 0).toString(16)}`;
    };
    expect(sig(WORLD_SEED)).toBe('261:3131b41f');
    expect(sig(4242)).toBe('261:eb1cabab');
    const g = new Game(newGame('Solo', 7), 7);
    for (let i = 0; i < 120; i++) g.update(1 / 30);
    expect(g.monsters.some((m) => m.def.realm)).toBe(false);
  });

  it('their sprites are well-formed pixel art: an urchin curled and splayed, a crab drumming claws up and down', () => {
    const ok = /^[.cCaeHnlws]+$/;
    for (const frames of [URCHIN_ROWS, CRAB_ROWS]) {
      expect(frames.length).toBe(4);
      for (const rows of frames) {
        for (const r of rows) {
          expect(r.length).toBe(16);
          expect(r).toMatch(ok);
        }
        expect(rows.join('').replace(/\./g, '').length).toBeGreaterThan(60);
      }
      expect(new Set(frames.map((f) => f.join(''))).size).toBe(4);
    }
    // the urchin's spine tips (accent) stand higher curled than creeping; the crab's claws go up, then down
    const top = (rows: string[], ch: string) => rows.findIndex((r) => r.includes(ch));
    expect(top(URCHIN_ROWS[2], 'a')).toBeLessThan(top(URCHIN_ROWS[0], 'a'));
    expect(top(CRAB_ROWS[2], 'a')).toBeLessThan(top(CRAB_ROWS[0], 'a'));
    expect(top(CRAB_ROWS[3], 'a')).toBeGreaterThan(top(CRAB_ROWS[0], 'a'));
  });
});

describe('Realm 2.0: the Shingle Urchin looses its spines (Spine Volley)', () => {
  it('curls while spokes light (one through its quarry), then spines fly down them: struck once, after the wind-up', () => {
    const { g, m } = setup(URCHIN, 1.5, 8);
    const log = strikes(g);
    const hold = pin(g, g.p.x, g.p.y);
    until(g, () => m.volley !== undefined, VOLLEY_FIRST + 0.2, 0.02, hold);
    const lit = g.now;
    const V = m.volley!;
    expect(V.spokes.length).toBe(SPINE_N);
    expect(V.echo).toBeUndefined();
    expect(hazardMonsters(g)).toContain(m);
    // one spoke runs through the player's spot; the player stands on it
    expect(onSpoke(g, g.p.x, g.p.y)).toBe(true);
    expect(Math.min(...V.spokes.map((L) => laneDist(L, g.p.x, g.p.y)))).toBeLessThan(0.05);
    for (const L of V.spokes) expect(L.len).toBeGreaterThanOrEqual(VOLLEY_LEN - 0.25);
    expect(volleyFill(g.now, m)).toBeLessThan(0.1);
    expect(posed(m, g.now, 0)).toBe(2);
    // curled: it holds still, nothing yet
    const at = [m.x, m.y];
    tick(g, VOLLEY_WIND * 0.9, 0.02, hold);
    expect([m.x, m.y]).toEqual(at);
    expect(log.length).toBe(0);
    expect(volleyFill(g.now, m)).toBeGreaterThan(0.8);
    until(g, () => m.volley === undefined, VOLLEY_WIND * 0.2 + VOLLEY_LEN / SPINE_SPEED + 0.2, 0.02, hold);
    expect(log.length).toBe(1);
    expect(log[0].ref).toBe('player');
    expect(log[0].dmg).toBeCloseTo(m.dmg * SPINE_MUL, 5);
    expect(log[0].at - lit).toBeGreaterThanOrEqual(VOLLEY_WIND - 1e-6);
    expect(posed(m, g.now, 0)).toBe(-1);
  });

  it('step into a gap between the spokes, or out of reach, and the spines miss', () => {
    for (const out of [
      // a step to the side at its flank: well between two spokes
      (g: Game, m: Monster) => [m.x + 1.2, m.y + 1.0],
      // back out of reach
      (g: Game, m: Monster) => [m.x + VOLLEY_LEN + 0.4, m.y],
    ]) {
      const { g, m } = setup(URCHIN, 1.5, 8);
      const log = strikes(g);
      until(g, () => m.volley !== undefined, VOLLEY_FIRST + 0.2, 0.02, pin(g, g.p.x, g.p.y));
      const [px, py] = out(g, m);
      expect(onSpoke(g, px, py)).toBe(false);
      until(g, () => m.volley === undefined, VOLLEY_WIND + 1, 0.02, pin(g, px, py));
      expect(log.length).toBe(0);
    }
  });

  it('every third volley a second set, turned into the gaps, looses a moment later: the gap is hit, a spent spoke is safe', () => {
    const third = (step: (g: Game, m: Monster) => void) => {
      const { g, m } = setup(URCHIN, 1.5, 8);
      const log = strikes(g);
      // two ordinary volleys first (out of reach, so nothing lands)
      for (let i = 0; i < VOLLEY_ECHO_EVERY - 1; i++) {
        until(g, () => m.volley !== undefined, VOLLEY_CD + 2, 0.02, pin(g, m.x + 1.5, m.y));
        expect(m.volley!.echo).toBeUndefined();
        until(g, () => m.volley === undefined, VOLLEY_WIND + 1, 0.02, pin(g, m.x + VOLLEY_LEN + 1, m.y));
      }
      log.length = 0;
      until(g, () => m.volley !== undefined, VOLLEY_CD + 2, 0.02, pin(g, m.x + 1.5, m.y));
      const V = m.volley!;
      expect(V.echo?.length).toBe(SPINE_N);
      expect(V.echoOff! - V.off).toBeCloseTo(VOLLEY_ECHO, 5);
      // the echo spokes sit in the gaps: a quarter turn's half off the first set
      for (const E of V.echo!) {
        const near = Math.min(...V.spokes.map((L) => Math.acos(Math.max(-1, Math.min(1, E.ux * L.ux + E.uy * L.uy)))));
        expect(near).toBeCloseTo(Math.PI / SPINE_N, 3);
      }
      // shown dim from the start, filling only once the first set has flown
      expect(echoFill(g.now, m)).toBe(0);
      expect(volleyLanes(m).length).toBe(SPINE_N * 2);
      step(g, m);
      return { log, V };
    };
    // stand in a gap the whole time: the first set misses, the echo strikes (after its own wait)
    const a = third((g, m) => {
      const V = m.volley!;
      const gx = m.x + Math.cos(Math.atan2(V.spokes[0].uy, V.spokes[0].ux) + Math.PI / SPINE_N) * 1.5;
      const gy = m.y + Math.sin(Math.atan2(V.spokes[0].uy, V.spokes[0].ux) + Math.PI / SPINE_N) * 1.5;
      until(g, () => m.volley === undefined, VOLLEY_WIND + VOLLEY_ECHO + 1, 0.02, pin(g, gx, gy));
    });
    expect(a.log.length).toBe(1);
    expect(a.log[0].at).toBeGreaterThanOrEqual(a.V.echoOff! - 1e-6);
    // in the gap, then onto a spent spoke of the first set once its spines have flown: untouched
    const b = third((g, m) => {
      const V = m.volley!;
      const a0 = Math.atan2(V.spokes[0].uy, V.spokes[0].ux);
      const gap = pin(g, m.x + Math.cos(a0 + Math.PI / SPINE_N) * 1.5, m.y + Math.sin(a0 + Math.PI / SPINE_N) * 1.5);
      until(g, () => g.now >= V.off + VOLLEY_LEN / SPINE_SPEED + 0.05, VOLLEY_WIND + 1, 0.02, gap);
      expect(echoFill(g.now, m)).toBeGreaterThan(0);
      until(g, () => m.volley === undefined, VOLLEY_ECHO + 1, 0.02, pin(g, m.x + Math.cos(a0) * 1.5, m.y + Math.sin(a0) * 1.5));
    });
    expect(b.log.length).toBe(0);
  });

  it('it only curls up with its quarry close, never at a quarry in town, and its spines stop at a rock', () => {
    const { g, m, x, y } = setup(URCHIN, VOLLEY_RANGE + 1.5, 8);
    // far: it closes in first (no volley until within VOLLEY_RANGE)
    tick(g, VOLLEY_FIRST + 0.3, 0.02, pin(g, x + VOLLEY_RANGE + 1.5, y));
    if (m.volley) expect(Math.hypot(g.p.x - m.x, g.p.y - m.y)).toBeLessThanOrEqual(VOLLEY_RANGE + 0.1);
    // a rock right north of it: that spoke is cut short
    const g2 = game();
    const [x2, y2] = wildSpot(g2);
    const w = g2.world as World;
    w.solid[w.idx(Math.floor(x2), Math.floor(y2) - 2)] = 1;
    g2.p.x = x2 + 1.5;
    g2.p.y = y2;
    g2.p.hp = 1e9;
    g2.quietGround = () => false;
    const u = spawnRealm2(g2, URCHIN, x2, y2, 8);
    u.target = 'player';
    until(g2, () => u.volley !== undefined, VOLLEY_FIRST + 0.2, 0.02, pin(g2, x2 + 1.5, y2));
    expect(Math.min(...u.volley!.spokes.map((L) => L.len))).toBeLessThan(2);
    // quarry in town: no volley
    const g3 = game();
    const r = spawnRealm2(g3, URCHIN, g3.p.x + 0.5, g3.p.y + 0.5, 8);
    r.target = 'player';
    g3.p.hp = 1e9;
    tick(g3, VOLLEY_FIRST + 1);
    expect(r.volley).toBeUndefined();
  });

  it('adventurers step off a spoke they notice', () => {
    const { g, m } = setup(URCHIN, 1.5, 8);
    until(g, () => m.volley !== undefined, VOLLEY_FIRST + 0.2, 0.02, pin(g, g.p.x, g.p.y));
    const L = m.volley!.spokes[1];
    const a = g.s.agents[0];
    a.online = true;
    a.hp = 1e9;
    a.x = L.x0 + L.ux * 2;
    a.y = L.y0 + L.uy * 2;
    expect(onSpoke(g, a.x, a.y)).toBe(true);
    for (let i = 0; i < 25; i++) sidestep(g, a, 4, 0.02, 1);
    expect(onSpoke(g, a.x, a.y)).toBe(false);
  });

  it('a spine is a fair blow for its band, never a one-shot; even both sets of a third volley stay well short', () => {
    const g = game();
    const u = MONSTER[URCHIN];
    for (let L = u.band![0]; L <= u.band![1]; L += 2) {
      g.p.xp.combat = xpForLevel(L);
      g.recalc();
      const hit = monsterStats(L, u).dmg * SPINE_MUL;
      expect(hit / g.stats.maxHp, `Lv ${L}`).toBeGreaterThan(0.08);
      expect(hit / g.stats.maxHp, `Lv ${L}`).toBeLessThan(0.3);
      expect((2 * hit) / g.stats.maxHp, `Lv ${L}`).toBeLessThan(0.6);
    }
    // the spokes are narrow: at arm's length there is a real gap between two of them
    const gapAt = (d: number) => 2 * d * Math.sin(Math.PI / SPINE_N) - 2 * SPINE_HALF;
    expect(gapAt(1.2)).toBeGreaterThan(1);
  });
});

/** Old Clatterjack with the player `dx` tiles east, his first wave already drumming. */
function drumming(dx = 2) {
  const s = setup(CRAB, dx);
  const hold = pin(s.g, s.g.p.x, s.g.p.y);
  until(s.g, () => s.m.surge !== undefined, SURGE_FIRST + 0.2, 0.02, hold);
  return s;
}

describe('Realm 2.0: Old Clatterjack drums up the Breaker', () => {
  it('spawns as a regional elite: named, at band top +2, elite spoils, no rolled affixes', () => {
    const { g, m } = setup(CRAB, 2);
    expect(m.name).toBe('Old Clatterjack');
    expect(m.def.name).toBe('Tide Crab');
    expect(m.level).toBe(14);
    expect(m.elite?.mods).toEqual([]);
    expect(m.size).toBeGreaterThan(MONSTER[URCHIN].size!);
    const loot = g.loot.length;
    g.hitMonster(m, 1e9, 'player');
    expect(m.dead).toBe(true);
    expect(g.chat.some((c) => c.text.includes('Old Clatterjack'))).toBe(true);
    expect(g.loot.length).toBeGreaterThan(loot + 2);
  });

  it('he braces and drums while the band lights from his quarry\'s side, then the wave sweeps it: struck once, after', () => {
    const { g, m } = drumming();
    const log = strikes(g);
    const W = m.surge!;
    const lit = g.now;
    expect(hazardMonsters(g)).toContain(m);
    // rolling from the player's side through him: the player stands in its way, the lee is on his far side
    expect(W.ux).toBeLessThan(-0.99);
    expect(inSurgePath(g, g.p.x, g.p.y)).toBe(true);
    expect(inLee(W, m.x - 1, m.y)).toBe(true);
    expect(inLee(W, m.x + 1, m.y)).toBe(false);
    expect(W.back).toBeUndefined();
    expect(surgeFill(g.now, m)).toBeLessThan(0.1);
    expect(posed(m, g.now, 0)).toBeGreaterThanOrEqual(2);
    // drumming: no step, no swing, nothing yet
    const hp = g.p.hp;
    const at = [m.x, m.y];
    const hold = pin(g, g.p.x, g.p.y);
    tick(g, SURGE_WIND * 0.9, 0.02, hold);
    expect([m.x, m.y]).toEqual(at);
    expect(g.p.hp).toBe(hp);
    expect(surgeFill(g.now, m)).toBeGreaterThan(0.8);
    until(g, () => m.surge === undefined, SURGE_WIND * 0.2 + (W.to - W.from) / SURGE_SPEED + 0.2, 0.02, hold);
    expect(log.length).toBe(1);
    expect(log[0].ref).toBe('player');
    // the first wave of a fight is the gentler one
    expect(log[0].dmg).toBeCloseTo(m.dmg * SURGE_FIRST_MUL, 5);
    expect(SURGE_FIRST_MUL).toBeLessThan(SURGE_MUL);
    expect(log[0].at - lit).toBeGreaterThanOrEqual(SURGE_WIND - 1e-6);
    // he stood braced the whole time
    expect([m.x, m.y]).toEqual(at);
    expect(posed(m, g.now, 0)).toBe(-1);
  });

  it('the lee behind his shell stays dry, and so does the ground well clear to the side', () => {
    for (const spot of [(m: Monster) => [m.x - 1, m.y + 0.3], (m: Monster) => [m.x + 1.5, m.y + SURGE_HALF + 0.6]]) {
      const { g, m } = drumming();
      const log = strikes(g);
      const [px, py] = spot(m);
      expect(inSurgePath(g, px, py)).toBe(false);
      until(g, () => m.surge === undefined, SURGE_WIND + 3, 0.02, pin(g, px, py));
      expect(log.length).toBe(0);
    }
    // the lee is reachable: from where the player stood, a short walk round him
    const { m } = drumming();
    const W = m.surge!;
    expect(Math.hypot(m.x - SURGE_LEE_LEN * 0.4 - (m.x + 2), 0)).toBeLessThan(SURGE_WIND * 4.4 * 0.7);
    expect(W.lee).toBeGreaterThan(0.8);
  });

  it('every third wave washes back the other way: change sides into the new lee, or be caught by the backwash', () => {
    const third = (spot2: ((m: Monster) => number[]) | null) => {
      const { g, m } = setup(CRAB, 2);
      const log = strikes(g);
      const lee = () => pin(g, m.x - 1, m.y);
      for (let i = 0; i < SURGE_WASH_EVERY - 1; i++) {
        until(g, () => m.surge !== undefined, SURGE_CD + SURGE_FIRST + 1, 0.02, pin(g, m.x + 2, m.y));
        expect(m.surge!.back).toBeUndefined();
        until(g, () => m.surge === undefined, SURGE_WIND + 3, 0.02, lee());
      }
      expect(log.length).toBe(0);
      until(g, () => m.surge !== undefined, SURGE_CD + 1, 0.02, pin(g, m.x + 2, m.y));
      const W = m.surge!;
      const B = W.back!;
      expect(B).toBeTruthy();
      expect(B.ux).toBeCloseTo(-W.ux, 5);
      expect(B.off).toBeGreaterThan(W.off + (W.to - W.from) / SURGE_SPEED);
      // its lee is on the near side: where the player came from
      expect(inLee(B, m.x + 1, m.y)).toBe(true);
      expect(inLee(B, m.x - 1, m.y)).toBe(false);
      // into the first lee; once that water is spent, maybe over to the other side
      const first = pin(g, m.x - 1, m.y);
      until(g, () => m.surge === B, SURGE_WIND + 3, 0.02, first);
      expect(m.surge!.wash).toBe(true);
      // the backwash's band starts empty and gathers over its own wait
      expect(surgeFill(g.now, m)).toBeLessThan(0.1);
      tick(g, SURGE_WASH_GAP * 0.5, 0.02, first);
      expect(surgeFill(g.now, m)).toBeGreaterThan(0.3);
      expect(surgeFill(g.now, m)).toBeLessThan(0.7);
      expect(posed(m, g.now, 0)).toBe(2);
      until(g, () => m.surge === undefined, 4, 0.02, spot2 ? pin(g, spot2(m)[0], spot2(m)[1]) : first);
      return log;
    };
    // stay put in the first lee: the backwash catches you
    const stay = third(null);
    expect(stay.length).toBe(1);
    // repeats hit full: the backwash of a third wave
    expect(stay[0].dmg).toBeCloseTo(stay[0].m.dmg * SURGE_MUL, 5);
    // change sides as soon as the first wave is spent: dry both times
    expect(third((m) => [m.x + 1, m.y]).length).toBe(0);
  });

  it('adventurers make for his lee when they notice the wave coming', () => {
    const { g, m } = drumming();
    const a = g.s.agents[0];
    a.online = true;
    a.hp = 1e9;
    a.x = m.x + 1.5;
    a.y = m.y + 0.4;
    const W = m.surge!;
    expect(inSurgePath(g, a.x, a.y)).toBe(true);
    for (let i = 0; i < 60 && !inLee(W, a.x, a.y); i++) sidestep(g, a, 4, 0.02, 1);
    expect(inLee(W, a.x, a.y)).toBe(true);
  });

  it('a new fight starts his count afresh; and his wave is heavy for his band, never a one-shot', () => {
    const { g, m } = drumming();
    until(g, () => m.surge === undefined, SURGE_WIND + 3, 0.02, pin(g, m.x - 1, m.y));
    expect(m.surges).toBe(1);
    m.target = null;
    tick(g, 0.1, 0.02, pin(g, m.x + 40, m.y));
    expect(m.surges).toBeUndefined();
    expect(m.surgeAt).toBeUndefined();
    const c = MONSTER[CRAB];
    for (const L of [12, 14, 16]) {
      g.p.xp.combat = xpForLevel(L);
      g.recalc();
      const hit = monsterStats(14, c).dmg * SURGE_MUL;
      expect(hit / g.stats.maxHp, `Lv ${L}`).toBeGreaterThan(0.1);
      expect(hit / g.stats.maxHp, `Lv ${L}`).toBeLessThan(L >= 14 ? 0.4 : 0.5);
    }
    // the backwash's reach: SURGE_PAST beyond him on either side (the lee is inside it)
    expect(SURGE_LEE_LEN).toBeLessThan(SURGE_PAST);
  });
});
