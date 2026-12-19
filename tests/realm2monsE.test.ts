import { describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { BEHAVIOR_HINTS, CAMP_KINDS, HURLER_HAUNTS, MONSTER, MONSTERS, NESTS, REALM2_MONSTERS, monsterStats } from '../src/data/monsters';
import { xpForLevel } from '../src/data/skills';
import {
  SWEEP_ARC,
  SWEEP_CD,
  SWEEP_FIRST,
  SWEEP_MUL,
  SWEEP_RANGE,
  SWEEP_WIND,
  THORN_COAT,
  THORN_FIRST,
  THORN_GAP,
  THORN_MUL,
  THORN_REACH,
  THORN_WIND,
  hazardMonsters,
  holdOff,
  inArc,
  inSweepArc,
  sidestep,
  sweepRadius,
  thornCoat,
} from '../src/game/behaviors';
import { stairGuests } from '../src/game/dungeon';
import { Game, type Monster, type Ref } from '../src/game/game';
import { realm2Kinds, realm2Level, spawnRealm2 } from '../src/game/regionals';
import { newGame, WORLD_SEED } from '../src/game/save';
import { T, World } from '../src/game/world';
import { posed, sweepFill, thornFill } from '../src/render/hazards';
import { BEAR_ROWS, STAG_ROWS } from '../src/render/sprites';

// Realm 2.0's content lane, land E, Briarholt (docs/design/map2.md §2.12): the Hollin Stag (Antler Sweep) and
// Hackthorn the briar bear (Thorn Coat). Region-tagged kinds the solo game never meets.

const SEED = 5151;
const STAG = 'hollin_stag';
const BEAR = 'hackthorn';
/** Land E's band (map2 §2.3): a T2 land, 13-28; its regional elite roams at the band's top +2. */
const E_BAND = [13, 28] as const;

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

describe('Realm 2.0, land E: the pair (data)', () => {
  it('two new kinds, region-tagged to land E, levelled to its band, with their tricks, hints, drops and looks', () => {
    expect(realm2Kinds('E').map((d) => d.id)).toEqual([STAG, BEAR]);
    for (const d of realm2Kinds('E')) {
      expect(MONSTER[d.id]).toBe(d);
      expect(d.realm).toBe('realm2');
      expect(d.zone).toBe(2); // the second band's family
      expect(BEHAVIOR_HINTS[d.behavior!].length).toBeGreaterThan(10);
      for (const dr of d.drops) expect(MAT[dr.id], dr.id).toBeTruthy();
    }
    const ids = [...MONSTERS, ...REALM2_MONSTERS].map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    const s = MONSTER[STAG];
    expect(s.name).toBe('Hollin Stag');
    expect(s.behavior).toBe('sweep');
    expect(s.regional).toBeUndefined();
    expect(s.band![0]).toBeGreaterThanOrEqual(E_BAND[0]);
    expect(s.band![1]).toBe(E_BAND[1]);
    const b = MONSTER[BEAR];
    expect(b.regional?.title).toBe('Hackthorn');
    expect(b.behavior).toBe('thorns');
    expect(b.band).toEqual([E_BAND[1] + 2, E_BAND[1] + 2]);
    expect(realm2Level(b)).toBe(30);
    expect(realm2Level(s)).toBeGreaterThanOrEqual(s.band![0]);
    expect(realm2Level(s)).toBeLessThanOrEqual(s.band![1]);
  });

  it('the solo game never meets them: not in MONSTERS nor any pool, spawner lists unchanged, a solo game spawns none', () => {
    const ids = realm2Kinds('E').map((d) => d.id);
    expect(MONSTERS.some((d) => d.realm || ids.includes(d.id))).toBe(false);
    for (const k of CAMP_KINDS) for (const id of [...k.members, k.leader, k.alt?.id ?? '']) expect(ids).not.toContain(id);
    for (const n of [...NESTS, ...HURLER_HAUNTS]) expect(ids).not.toContain(n.id);
    for (let depth = 1; depth <= 24; depth++) for (const d of stairGuests(depth)) expect(d.realm).toBeUndefined();
    const sig = (seed: number) => {
      const w = new World(seed);
      for (const s of w.spawners) expect(s.def.realm).toBeUndefined();
      const str = JSON.stringify(w.spawners.map((s) => [s.def.id, s.x, s.y, s.level, s.max]));
      let h = 2166136261;
      for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
      return `${w.spawners.length}:${(h >>> 0).toString(16)}`;
    };
    expect(sig(WORLD_SEED)).toBe('261:722229a5');
    expect(sig(4242)).toBe('261:1f8b3d0e');
    const g = new Game(newGame('Solo', 7), 7);
    for (let i = 0; i < 120; i++) g.update(1 / 30);
    expect(g.monsters.some((m) => m.def.realm)).toBe(false);
  });

  it('their sprites are well-formed pixel art: a stag head down then flung up, a bear bristling', () => {
    const ok = /^[.cCaeHnlws]+$/;
    for (const frames of [STAG_ROWS, BEAR_ROWS]) {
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
    const top = (rows: string[], ch: string) => rows.findIndex((r) => r.includes(ch));
    const count = (rows: string[], ch: string) => rows.join('').split(ch).length - 1;
    // the stag's antlers come down in front when it lowers its head; the bear's thorns multiply as it bristles
    expect(top(STAG_ROWS[2], 'a')).toBeGreaterThan(top(STAG_ROWS[0], 'a'));
    expect(count(BEAR_ROWS[2], 'a')).toBeGreaterThan(count(BEAR_ROWS[0], 'a'));
    expect(count(BEAR_ROWS[3], 'a')).toBeGreaterThan(count(BEAR_ROWS[2], 'a'));
  });
});

/** The Hollin Stag with the player `dx` tiles east, its first sweep already lit. */
function lowered(dx = 1.5) {
  const s = setup(STAG, dx, 20);
  until(s.g, () => s.m.sweep !== undefined, SWEEP_FIRST + 0.3, 0.02, pin(s.g, s.g.p.x, s.g.p.y));
  return s;
}

describe('Realm 2.0: the Hollin Stag sweeps its antlers (Antler Sweep)', () => {
  it('head down while an arc lights in front (centred on its quarry), then it sweeps: struck once, after the wind-up', () => {
    const { g, m } = lowered();
    const log = strikes(g);
    const lit = g.now;
    const S = m.sweep!;
    expect(hazardMonsters(g)).toContain(m);
    expect(S.half * 2).toBeCloseTo(SWEEP_ARC, 5);
    expect(S.r).toBeCloseTo(sweepRadius(m), 5);
    expect(inSweepArc(g, g.p.x, g.p.y)).toBe(true);
    expect(Math.cos(S.a)).toBeGreaterThan(0.99); // the player is due east
    expect(posed(m, g.now, 0)).toBe(2);
    expect(sweepFill(g.now, m)).toBeLessThan(0.1);
    const hold = pin(g, g.p.x, g.p.y);
    const at = [m.x, m.y];
    tick(g, SWEEP_WIND * 0.9, 0.02, hold);
    expect([m.x, m.y]).toEqual(at); // it holds still, no swing
    expect(log.length).toBe(0);
    expect(sweepFill(g.now, m)).toBeGreaterThan(0.8);
    until(g, () => m.sweep === undefined, SWEEP_WIND, 0.02, hold);
    expect(log.length).toBe(1);
    expect(log[0].ref).toBe('player');
    expect(log[0].dmg).toBeCloseTo(m.dmg * SWEEP_MUL, 5);
    expect(log[0].at - lit).toBeGreaterThanOrEqual(SWEEP_WIND - 1e-6);
    expect(posed(m, g.now, 0)).toBe(-1);
    expect(m.sweepAt! - g.now).toBeGreaterThan(SWEEP_CD - 0.5);
  });

  it('behind it, to the far side of the arc, or out of reach: the sweep misses', () => {
    for (const out of [
      (m: Monster) => [m.x - 1.2, m.y],
      (m: Monster) => [m.x + 0.2, m.y - 1.6],
      (m: Monster) => [m.x + sweepRadius(m) + 0.5, m.y],
    ]) {
      const { g, m } = lowered();
      const log = strikes(g);
      const [px, py] = out(m);
      expect(inArc(m.sweep!, px, py)).toBe(false);
      until(g, () => m.sweep === undefined, SWEEP_WIND + 1, 0.02, pin(g, px, py));
      expect(log.length).toBe(0);
    }
  });

  it('it only lowers its head with its quarry close, and never at a quarry in town', () => {
    const { g, m, x, y } = setup(STAG, SWEEP_RANGE + 3, 20);
    tick(g, SWEEP_FIRST + 0.3, 0.02, pin(g, x + SWEEP_RANGE + 3, y));
    if (m.sweep) expect(Math.hypot(g.p.x - m.x, g.p.y - m.y)).toBeLessThanOrEqual(SWEEP_RANGE + 0.1);
    const g3 = game();
    const r = spawnRealm2(g3, STAG, g3.p.x + 0.5, g3.p.y + 0.5, 20);
    r.target = 'player';
    g3.p.hp = 1e9;
    tick(g3, SWEEP_FIRST + 1);
    expect(r.sweep).toBeUndefined();
  });

  it('adventurers round behind it when they notice the arc; fighters out of it hold off', () => {
    const { g, m } = lowered();
    const a = g.s.agents[0];
    a.online = true;
    a.hp = 1e9;
    a.x = m.x + 1.2;
    a.y = m.y + 0.3;
    expect(inSweepArc(g, a.x, a.y)).toBe(true);
    for (let i = 0; i < 60 && inArc(m.sweep!, a.x, a.y); i++) sidestep(g, a, 4, 0.02, 1);
    expect(inArc(m.sweep!, a.x, a.y)).toBe(false);
    expect(holdOff(g, m, m.x - 3, m.y)).toBe(true);
  });

  it('a sweep is a fair blow for its band, never a one-shot', () => {
    const g = game();
    const s = MONSTER[STAG];
    for (let L = s.band![0]; L <= s.band![1]; L += 3) {
      g.p.xp.combat = xpForLevel(L);
      g.recalc();
      const hit = monsterStats(L, s).dmg * SWEEP_MUL;
      expect(hit / g.stats.maxHp, `Lv ${L}`).toBeGreaterThan(0.08);
      expect(hit / g.stats.maxHp, `Lv ${L}`).toBeLessThan(0.35);
    }
  });
});

describe('Realm 2.0: Hackthorn grows his Thorn Coat', () => {
  it('spawns as a regional elite: named, at band top +2, elite spoils, no rolled affixes', () => {
    const { g, m } = setup(BEAR, 2);
    expect(m.name).toBe('Hackthorn');
    expect(m.def.name).toBe('Briar Bear');
    expect(m.level).toBe(30);
    expect(m.elite?.mods).toEqual([]);
    expect(m.size).toBeGreaterThan(MONSTER[STAG].size!);
    const loot = g.loot.length;
    g.hitMonster(m, 1e9, 'player');
    expect(m.dead).toBe(true);
    expect(g.chat.some((c) => c.text.includes('Hackthorn'))).toBe(true);
    expect(g.loot.length).toBeGreaterThan(loot + 2);
  });

  it('bristles (a flash), then while his coat is up a close blow pricks back; a far one or a blow after it falls does not', () => {
    const { g, m } = setup(BEAR, 1.2);
    const log = strikes(g);
    const hold = pin(g, g.p.x, g.p.y);
    until(g, () => m.thornOff !== undefined, THORN_FIRST + 0.3, 0.02, hold);
    expect(hazardMonsters(g)).toContain(m);
    expect(thornCoat(g.now, m)).toBe(false);
    expect(thornFill(g.now, m)).toBeLessThan(0.1);
    expect(posed(m, g.now, 0)).toBeGreaterThanOrEqual(2);
    // a blow while he bristles is not pricked yet
    g.hitMonster(m, 1, 'player');
    expect(log.filter((l) => l.dmg === m.dmg * THORN_MUL).length).toBe(0);
    tick(g, THORN_WIND + 0.05, 0.02, hold);
    expect(thornCoat(g.now, m)).toBe(true);
    expect(thornFill(g.now, m)).toBe(1);
    expect(posed(m, g.now, 0)).toBe(3);
    const pricks = () => log.filter((l) => l.ref === 'player' && Math.abs(l.dmg - m.dmg * THORN_MUL) < 1e-6).length;
    g.hitMonster(m, 1, 'player');
    expect(pricks()).toBe(1);
    // twice in a breath: pricked once (THORN_GAP)
    g.hitMonster(m, 1, 'player');
    expect(pricks()).toBe(1);
    tick(g, THORN_GAP + 0.02, 0.02, hold);
    g.hitMonster(m, 1, 'player');
    expect(pricks()).toBe(2);
    // from afar: never pricked
    g.p.x = m.x + THORN_REACH + 1;
    tick(g, THORN_GAP + 0.02, 0.02, pin(g, m.x + THORN_REACH + 1, m.y));
    g.hitMonster(m, 1, 'player');
    expect(pricks()).toBe(2);
    // the coat falls after THORN_COAT; then close blows are safe again
    until(g, () => !thornCoat(g.now, m), THORN_COAT + 0.2, 0.02, pin(g, m.x + 1.2, m.y));
    g.p.x = m.x + 1.2;
    g.hitMonster(m, 1, 'player');
    expect(pricks()).toBe(2);
    expect(m.thornUntil).toBeUndefined();
  });

  it('adventurers back off a coat they notice; fighters hold off while it is up; a new fight starts afresh', () => {
    const { g, m } = setup(BEAR, 1.2);
    until(g, () => m.thornOff !== undefined, THORN_FIRST + 0.3, 0.02, pin(g, g.p.x, g.p.y));
    const a = g.s.agents[0];
    a.online = true;
    a.hp = 1e9;
    a.x = m.x - 1;
    a.y = m.y;
    for (let i = 0; i < 60 && Math.hypot(a.x - m.x, a.y - m.y) < THORN_REACH; i++) sidestep(g, a, 4, 0.02, 1);
    expect(Math.hypot(a.x - m.x, a.y - m.y)).toBeGreaterThanOrEqual(THORN_REACH);
    expect(holdOff(g, m, m.x + 3, m.y)).toBe(true);
    m.target = null;
    tick(g, 0.1, 0.02, pin(g, m.x + 40, m.y));
    expect(m.thornUntil).toBeUndefined();
    expect(m.thornAt).toBeUndefined();
  });

  it('a prick stings but is no answer to a fight: well under a bite for his band', () => {
    const g = game();
    const b = MONSTER[BEAR];
    for (const L of [28, 30, 32]) {
      g.p.xp.combat = xpForLevel(L);
      g.recalc();
      const prick = monsterStats(30, b).dmg * THORN_MUL;
      expect(prick / g.stats.maxHp, `Lv ${L}`).toBeGreaterThan(0.04);
      expect(prick / g.stats.maxHp, `Lv ${L}`).toBeLessThan(0.25);
    }
  });
});
