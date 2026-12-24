import { describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { BEHAVIOR_HINTS, CAMP_KINDS, HURLER_HAUNTS, MONSTER, MONSTERS, NESTS, REALM2_MONSTERS, monsterStats } from '../src/data/monsters';
import { xpForLevel } from '../src/data/skills';
import {
  CHARGE_BACK,
  CHARGE_CD,
  CHARGE_FAST,
  CHARGE_FIRST,
  CHARGE_MUL,
  CHARGE_PAST,
  CHARGE_SPEED,
  CHARGE_STUN,
  CHARGE_WIND,
  HURL_HALF,
  RALLY_AT,
  RALLY_BACK,
  RALLY_BREAK,
  RALLY_DIST,
  RALLY_LEVEL,
  RALLY_MELT,
  RALLY_N,
  RALLY_RETRY_AT,
  RALLY_STAGGER,
  RALLY_TRIES,
  RALLY_WIND,
  WINDED_MUL,
  behaviorTakenMul,
  callBreak,
  hazardMonsters,
  holdOff,
  inChargeLine,
  laneDist,
  sidestep,
  winded,
} from '../src/game/behaviors';
import { stairGuests } from '../src/game/dungeon';
import { Game, type Monster, type Ref } from '../src/game/game';
import { realm2Kinds, realm2Level, spawnRealm2 } from '../src/game/regionals';
import { newGame, WORLD_SEED } from '../src/game/save';
import { T, World } from '../src/game/world';
import { BREAK_RED, CALL_GOLD, callColor, callFill, chargeFill, posed } from '../src/render/hazards';
import { CAPTAIN_ROWS, RAM_ROWS } from '../src/render/sprites';

// Realm 2.0's content lane, land A (docs/design/map2.md §2.12): the Stonebrow Ram (Headlong) and Wat Coppersmile
// (Rally Horn). Region-tagged kinds the solo game never meets.

const SEED = 5151;
const RAM = 'stonebrow_ram';
const WAT = 'wat_coppersmile';
/** Land A's band (map2 §2.3): the capital's land, 1-12; its regional elite roams at the band's top +2. */
const A_BAND = [1, 12] as const;

const game = () => {
  const g = new Game(newGame('T', SEED), SEED);
  g.monsters = [];
  g.invuln = 0;
  for (const a of g.s.agents) a.online = false;
  return g;
};

/**
 * A glade in the Greenwood for a scenario: open ground (no water, wall or town) round a spot, its trees and rocks
 * cleared (each game has its own copy of the world).
 */
function wildSpot(g: Game, hw = 8, hh = 4): [number, number] {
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

/** The blows behaviours land through monsterStrike (a charge; ordinary bites go straight to hurtPlayer). */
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

describe('Realm 2.0, land A: the pair (data)', () => {
  it('two new kinds, region-tagged to land A, levelled to its band, with their tricks, hints, drops and looks', () => {
    // (land A's pair first; later lands' pairs follow in their own tests)
    expect(REALM2_MONSTERS.map((d) => d.id).slice(0, 2)).toEqual([RAM, WAT]);
    expect(realm2Kinds('A').map((d) => d.id)).toEqual([RAM, WAT]);
    for (const d of realm2Kinds('A')) {
      expect(MONSTER[d.id]).toBe(d);
      expect(d.realm).toBe('realm2');
      expect(d.region).toBe('A');
      expect(d.zone).toBe(1); // the forest family (land A's ground)
      expect(BEHAVIOR_HINTS[d.behavior!].length).toBeGreaterThan(10);
      for (const dr of d.drops) expect(MAT[dr.id], dr.id).toBeTruthy();
    }
    const ram = MONSTER[RAM];
    expect(ram.name).toBe('Stonebrow Ram');
    expect(ram.behavior).toBe('charge');
    expect(ram.regional).toBeUndefined();
    expect(ram.band![0]).toBeGreaterThanOrEqual(A_BAND[0]);
    expect(ram.band![1]).toBe(A_BAND[1]);
    const wat = MONSTER[WAT];
    expect(wat.regional?.title).toBe('Wat Coppersmile');
    expect(wat.behavior).toBe('rally');
    expect(MONSTER[wat.rally!].id).toBe('bandit');
    // band top + 2 (map2 §2.12)
    expect(wat.band).toEqual([A_BAND[1] + 2, A_BAND[1] + 2]);
    expect(realm2Level(wat)).toBe(14);
    expect(realm2Level(ram)).toBeGreaterThanOrEqual(ram.band![0]);
    expect(realm2Level(ram)).toBeLessThanOrEqual(ram.band![1]);
  });

  it('the solo game never meets them: not in MONSTERS nor any pool, spawner lists unchanged, a solo game spawns none', () => {
    const ids = REALM2_MONSTERS.map((d) => d.id);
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
    // a live solo game, a few seconds in: none of them anywhere
    const g = new Game(newGame('Solo', 7), 7);
    for (let i = 0; i < 120; i++) g.update(1 / 30);
    expect(g.monsters.some((m) => m.def.realm)).toBe(false);
    expect(() => spawnRealm2(g, 'wolf', g.p.x, g.p.y)).toThrow();
  });

  it('their sprites are well-formed pixel art: a ram with its pawing frames, a captain with his horn raised', () => {
    const ok = /^[.cCaeHnlws]+$/;
    for (const [frames, n] of [[RAM_ROWS, 4], [CAPTAIN_ROWS, 3]] as const) {
      expect(frames.length).toBe(n);
      for (const rows of frames) {
        expect(rows[0].length).toBe(16);
        for (const r of rows) {
          expect(r.length).toBe(16);
          expect(r).toMatch(ok);
        }
        expect(rows.join('').replace(/\./g, '').length).toBeGreaterThan(60);
      }
      // every frame is its own
      expect(new Set(frames.map((f) => f.join(''))).size).toBe(n);
    }
    // the captain has eyes, the horn (accent) and the copper grin; the ram its curled stone horn and groove
    expect(CAPTAIN_ROWS[0].join('')).toContain('e');
    expect(RAM_ROWS[2].join('')).toMatch(/w/);
  });
});

describe('Realm 2.0: the Stonebrow Ram charges (Headlong)', () => {
  it('paws while a line marks its path (the telegraph), then runs it and strikes whoever is still in it, once', () => {
    const { g, m, x } = setup(RAM, 3, 10);
    const log = strikes(g);
    until(g, () => m.charge !== undefined, CHARGE_FIRST + 0.2);
    const lit = g.now;
    const L = m.charge!;
    expect(inChargeLine(g, g.p.x, g.p.y)).toBe(true);
    expect(hazardMonsters(g)).toContain(m);
    // it opens with a charge from about where it stood (a step or two in): through its quarry's spot and CHARGE_PAST on
    expect(L.x0 - x).toBeLessThan(1.5);
    expect(Math.abs(L.len - (Math.hypot(g.p.x - L.x0, g.p.y - L.y0) + CHARGE_PAST))).toBeLessThanOrEqual(0.25);
    expect(L.len).toBeGreaterThan(CHARGE_PAST + 1);
    expect(L.wall).toBe(false);
    expect(chargeFill(g.now, m)).toBeLessThan(0.1);
    expect(posed(m, g.now, 0)).toBeGreaterThanOrEqual(2);
    // pawing: it holds still, nothing has struck yet, the line fills
    tick(g, CHARGE_WIND * 0.9);
    expect(m.x).toBe(L.x0);
    expect(log.length).toBe(0);
    expect(chargeFill(g.now, m)).toBeGreaterThan(0.8);
    until(g, () => m.charge === undefined, CHARGE_WIND * 0.2 + L.len / CHARGE_SPEED + 0.2);
    expect(log.length).toBe(1);
    expect(log[0].ref).toBe('player');
    expect(log[0].dmg).toBeCloseTo(m.dmg * CHARGE_MUL, 5);
    // the blow came only after the whole wind-up
    expect(log[0].at - lit).toBeGreaterThanOrEqual(CHARGE_WIND - 1e-6);
    // it ran clean past its quarry, to the line's end, and pulled up in the open (not stunned)
    expect(m.x - L.x0).toBeCloseTo(L.len, 1);
    expect(winded(g, m)).toBe(false);
    expect(posed(m, g.now, 0)).toBe(-1);
  });

  it('step aside while it paws and it runs past on nothing', () => {
    const { g, m } = setup(RAM, 3, 10);
    const log = strikes(g);
    until(g, () => m.charge !== undefined, CHARGE_FIRST + 0.2);
    // half its wind-up is plenty to walk out of the line (4.4 tiles/s; the line is ~1.1 tiles wide)
    tick(g, CHARGE_WIND * 0.5, 0.02, () => g.moveEntity(g.p, 0, 2.6 * 0.02));
    expect(inChargeLine(g, g.p.x, g.p.y)).toBe(false);
    until(g, () => m.charge === undefined, CHARGE_WIND + 2);
    expect(log.length).toBe(0);
  });

  it('too close for a run, it backs up first (no swing), then paws: the line still runs through its quarry', () => {
    const { g, m } = setup(RAM, 0.9, 10);
    const hp = g.p.hp;
    until(g, () => m.chargeBack !== undefined, CHARGE_FIRST + 0.2);
    const d0 = Math.hypot(g.p.x - m.x, g.p.y - m.y);
    until(g, () => m.charge !== undefined, CHARGE_BACK + 0.2);
    expect(Math.hypot(g.p.x - m.x, g.p.y - m.y)).toBeGreaterThan(d0 + 1);
    expect(g.p.hp).toBe(hp);
    expect(inChargeLine(g, g.p.x, g.p.y)).toBe(true);
  });

  it('every third charge of a fight runs faster, after the same pawing', () => {
    const { g, m } = setup(RAM, 3, 10);
    const runs: { fast: boolean; wind: number; speed: number }[] = [];
    for (let i = 0; i < 3; i++) {
      until(g, () => m.charge !== undefined, CHARGE_CD + 3);
      const L = m.charge!;
      const lit = g.now;
      until(g, () => g.now >= L.off, CHARGE_WIND + 0.1);
      const wind = L.off - lit;
      tick(g, 0.1);
      runs.push({ fast: !!L.fast, wind, speed: L.at / (g.now - L.off) });
      until(g, () => m.charge === undefined, 3);
    }
    expect(runs.map((r) => r.fast)).toEqual([false, false, true]);
    for (const r of runs) expect(r.wind).toBeCloseTo(CHARGE_WIND, 1);
    expect(runs[0].speed).toBeCloseTo(CHARGE_SPEED, 1);
    expect(runs[2].speed / runs[0].speed).toBeCloseTo(CHARGE_FAST, 2);
  });

  it('a line that ends on a rock ends in a crash: it stands stunned, blows land harder, then it shakes it off', () => {
    const { g, m, x, y } = setup(RAM, 3, 10);
    // a boulder two tiles past the player, square across the line
    const w = g.world as World;
    const rx = Math.floor(x + 5);
    for (const ry of [Math.floor(y) - 1, Math.floor(y), Math.floor(y) + 1]) w.solid[w.idx(rx, ry)] = 1;
    expect(w.walkable(rx, Math.floor(y))).toBe(false);
    const log = strikes(g);
    until(g, () => m.charge !== undefined, CHARGE_FIRST + 0.2);
    const L = m.charge!;
    expect(L.wall).toBe(true);
    expect(L.len).toBeLessThan(5);
    expect(x + L.len).toBeLessThan(rx);
    // the player steps aside; the ram runs headlong into the rock
    tick(g, 0.6, 0.02, () => g.moveEntity(g.p, 0, 2.6 * 0.02));
    until(g, () => m.charge === undefined, CHARGE_WIND + 2);
    expect(log.length).toBe(0);
    expect(winded(g, m)).toBe(true);
    expect(behaviorTakenMul(g, m, 'player')).toBe(WINDED_MUL);
    // stunned: no step and no swing, even with the player right beside it
    g.p.x = m.x - 0.9;
    g.p.y = m.y;
    const hp = g.p.hp;
    const at = [m.x, m.y];
    tick(g, CHARGE_STUN - 0.3);
    expect([m.x, m.y]).toEqual(at);
    expect(g.p.hp).toBe(hp);
    tick(g, 0.5);
    expect(winded(g, m)).toBe(false);
  });

  it('never charges into town, and adventurers step out of a line they notice (and hold off out of it)', () => {
    const { g, m } = setup(RAM, 3, 10);
    until(g, () => m.charge !== undefined, CHARGE_FIRST + 0.2);
    const L = m.charge!;
    const a = g.s.agents[0];
    a.online = true;
    a.hp = 1e9;
    a.x = L.x0 + L.ux * 2;
    a.y = L.y0 + L.uy * 2;
    expect(laneDist(L, a.x, a.y)).toBeLessThan(HURL_HALF);
    for (let i = 0; i < 25; i++) sidestep(g, a, 4, 0.02, 1);
    expect(laneDist(L, a.x, a.y)).toBeGreaterThan(HURL_HALF);
    // out of the line, a fighter lets it come rather than walk back in
    expect(holdOff(g, m, a.x, a.y)).toBe(true);
    // quarry in town: no line
    const g2 = game();
    const r = spawnRealm2(g2, RAM, g2.p.x + 0.5, g2.p.y + 0.5, 10);
    r.target = 'player';
    g2.p.hp = 1e9;
    tick(g2, CHARGE_FIRST + 1);
    expect(r.charge).toBeUndefined();
  });

  it('its charge is a heavy blow for its band, never a one-shot: a fifth to a third of a bare fighter of its level', () => {
    const g = game();
    const ram = MONSTER[RAM];
    for (let L = ram.band![0]; L <= ram.band![1]; L += 2) {
      g.p.xp.combat = xpForLevel(L);
      g.recalc();
      const hit = monsterStats(L, ram).dmg * CHARGE_MUL;
      expect(hit / g.stats.maxHp, `Lv ${L}`).toBeGreaterThan(0.15);
      expect(hit / g.stats.maxHp, `Lv ${L}`).toBeLessThan(0.35);
    }
  });
});

/** Wat at half health, his horn already sounding. */
function calling() {
  const { g, m } = setup(WAT, 1.4);
  m.hp = m.maxHp * (RALLY_AT - 0.01);
  until(g, () => m.rallyOff !== undefined, 0.2);
  return { g, m };
}

describe('Realm 2.0: Wat Coppersmile sounds the Rally Horn', () => {
  it('spawns as a regional elite: named, at band top +2, elite spoils, no rolled affixes', () => {
    const { g, m } = setup(WAT, 1.4);
    expect(m.name).toBe('Wat Coppersmile');
    expect(m.def.name).toBe('Hedge Captain');
    expect(m.level).toBe(14);
    expect(m.elite?.mods).toEqual([]);
    expect(m.xp).toBeGreaterThan(monsterStats(14, m.def).xp * 3);
    // slain: the elite announcement names him, and his spoils fall
    const loot = g.loot.length;
    g.hitMonster(m, 1e9, 'player');
    expect(m.dead).toBe(true);
    expect(g.chat.some((c) => c.text.includes('Wat Coppersmile'))).toBe(true);
    expect(g.loot.length).toBeGreaterThan(loot + 2);
  });

  it('at half health he backs off and calls (gold rings, two spots marked); unbroken, two Hedge Bandits come running', () => {
    const { g, m } = setup(WAT, 1.4);
    tick(g, 0.5);
    expect(m.rallyOff).toBeUndefined();
    m.hp = m.maxHp * (RALLY_AT - 0.01);
    until(g, () => m.rallyOff !== undefined, 0.2);
    expect(hazardMonsters(g)).toContain(m);
    expect(posed(m, g.now, 0)).toBe(2);
    const spots = m.rallySpots!;
    expect(spots.length).toBe(RALLY_N);
    for (const s of spots) {
      expect(g.world.walkable(Math.floor(s.x), Math.floor(s.y))).toBe(true);
      expect(g.world.safeAt(s.x, s.y)).toBe(false);
      expect(Math.hypot(s.x - m.x, s.y - m.y)).toBeGreaterThan(RALLY_DIST - 1);
    }
    const d0 = Math.hypot(g.p.x - m.x, g.p.y - m.y);
    tick(g, RALLY_BACK + 0.05);
    expect(Math.hypot(g.p.x - m.x, g.p.y - m.y)).toBeGreaterThan(d0 + 0.5);
    // no swing while he blows
    g.p.x = m.x + 1;
    g.p.y = m.y;
    const hp = g.p.hp;
    expect(callFill(g.now, m)).toBeGreaterThan(0.2);
    until(g, () => m.rallyOff === undefined, RALLY_WIND);
    expect(g.p.hp).toBe(hp);
    const kin = g.monsters.filter((k) => k.summoned);
    expect(kin.length).toBe(RALLY_N);
    for (const k of kin) {
      expect(k.def.id).toBe('bandit');
      expect(k.level).toBe(14 + RALLY_LEVEL);
      expect(k.target).toBe('player');
      // (from the marked spots: they take their first step as they come)
      expect(spots.some((s) => Math.hypot(s.x - k.x, s.y - k.y) < 0.2)).toBe(true);
    }
    // once a fight: lower still, he calls no more
    m.hp = m.maxHp * 0.2;
    tick(g, 3);
    expect(m.rallyOff).toBeUndefined();
    expect(g.monsters.filter((k) => k.summoned).length).toBe(RALLY_N);
  });

  it('chip blows do not break the call: the gauge fills a little, the rings barely redden, and his men still come', () => {
    const { g, m } = calling();
    tick(g, RALLY_WIND * 0.3);
    g.hitMonster(m, 1, 'player');
    g.hitMonster(m, 1, 'player');
    expect(m.rallyOff).not.toBeUndefined();
    expect(callBreak(m)).toBeGreaterThan(0);
    expect(callBreak(m)).toBeLessThan(0.1);
    until(g, () => m.rallyOff === undefined, RALLY_WIND);
    expect(g.monsters.filter((k) => k.summoned).length).toBe(RALLY_N);
    expect(m.rallied).toBe(true);
    // the tell: gold at rest, red at the break
    expect(callColor(0)).toBe(CALL_GOLD);
    expect(callColor(1)).toBe(BREAK_RED);
  });

  it('one big blow breaks the call: nobody comes, he reels a moment, and his kin have not come (no rallied)', () => {
    const { g, m } = calling();
    tick(g, RALLY_WIND * 0.5);
    g.hitMonster(m, m.maxHp * RALLY_BREAK * 1.5, 'player');
    expect(m.rallyOff).toBeUndefined();
    expect(m.atkTimer).toBeGreaterThan(RALLY_STAGGER - 0.05);
    expect(m.rallied).toBeFalsy();
    tick(g, RALLY_WIND + 1);
    expect(g.monsters.some((k) => k.summoned)).toBe(false);
  });

  it('blows that add up to the threshold break it too, the gauge filling as they land', () => {
    const { g, m } = calling();
    let n = 0;
    let last = 0;
    while (m.rallyOff !== undefined && n < 20) {
      g.hitMonster(m, m.maxHp * RALLY_BREAK * 0.3, 'player');
      n++;
      if (m.rallyOff !== undefined) {
        expect(callBreak(m)).toBeGreaterThan(last);
        expect(callBreak(m)).toBeLessThan(1);
        last = callBreak(m);
      }
    }
    expect(m.rallyOff).toBeUndefined();
    expect(n).toBeGreaterThanOrEqual(3);
    expect(n).toBeLessThanOrEqual(5);
  });

  it('broken, he tries once more under a quarter of his health, after his stagger; never more than two calls a fight', () => {
    const { g, m } = calling();
    g.hitMonster(m, m.maxHp * 0.1, 'player');
    expect(m.rallyOff).toBeUndefined();
    // above a quarter: no second call
    expect(m.hp / m.maxHp).toBeGreaterThan(RALLY_RETRY_AT);
    tick(g, RALLY_STAGGER + 1);
    expect(m.rallyOff).toBeUndefined();
    // under a quarter: not before the stagger is over
    m.hp = m.maxHp * (RALLY_RETRY_AT - 0.01);
    expect(m.rallyTries).toBe(1);
    until(g, () => m.rallyOff !== undefined, 0.2);
    expect(m.rallyTries).toBe(2);
    // break it again, right away: the retry waits out the stagger...
    g.hitMonster(m, m.maxHp * RALLY_BREAK * 1.2, 'player');
    expect(m.rallyOff).toBeUndefined();
    // ...and there is no third: lower still, for a long while, he calls no more
    m.hp = m.maxHp * 0.1;
    let calls = 0;
    tick(g, 10, 0.02, () => {
      if (m.rallyOff !== undefined) calls++;
    });
    expect(calls).toBe(0);
    expect(m.rallyTries).toBe(RALLY_TRIES);
    expect(g.monsters.some((k) => k.summoned)).toBe(false);
  });

  it('a retry waits out the stagger even when he is already deep under a quarter', () => {
    const { g, m } = calling();
    m.hp = m.maxHp * 0.2;
    g.hitMonster(m, m.maxHp * RALLY_BREAK * 1.2, 'player');
    expect(m.rallyOff).toBeUndefined();
    tick(g, RALLY_STAGGER * 0.8);
    expect(m.rallyOff).toBeUndefined();
    until(g, () => m.rallyOff !== undefined, RALLY_STAGGER * 0.2 + 0.2);
  });

  it('back home and mended, a new fight gives him his calls again', () => {
    const { g, m } = calling();
    g.hitMonster(m, m.maxHp * 0.1, 'player');
    m.hp = m.maxHp * 0.2;
    until(g, () => m.rallyOff !== undefined, RALLY_STAGGER + 0.3);
    g.hitMonster(m, m.maxHp * RALLY_BREAK * 1.2, 'player');
    expect(m.rallyTries).toBe(RALLY_TRIES);
    m.target = null;
    m.hp = m.maxHp;
    tick(g, 0.1);
    expect(m.rallyTries).toBeUndefined();
    expect(m.rallied).toBeFalsy();
  });

  it('the bandits that answered slip away once nobody is left to fight, leaving nothing', () => {
    const { g, m } = setup(WAT, 1.4);
    m.hp = m.maxHp * (RALLY_AT - 0.01);
    until(g, () => m.rallyOff !== undefined, 0.2);
    until(g, () => m.rallyOff === undefined, RALLY_WIND + 0.1);
    const kin = g.monsters.filter((k) => k.summoned);
    expect(kin.length).toBe(RALLY_N);
    // the player leaves for good
    g.p.x += 60;
    for (const k of [m, ...kin]) k.target = null;
    const loot = g.loot.length;
    tick(g, RALLY_MELT + 0.5);
    for (const k of kin) expect(k.dead).toBe(true);
    expect(g.loot.length).toBe(loot);
    expect(m.dead).toBe(false);
  });

  it('adventurers break his call too (a blow big enough does)', () => {
    const { g, m } = setup(WAT, 1.4);
    const a = g.s.agents[0];
    a.online = true;
    a.hp = 1e9;
    a.x = m.x - 1;
    a.y = m.y;
    m.hp = m.maxHp * (RALLY_AT - 0.01);
    until(g, () => m.rallyOff !== undefined, 0.2);
    g.hitMonster(m, 5, a.id);
    expect(m.rallyOff).not.toBeUndefined();
    g.hitMonster(m, m.maxHp * RALLY_BREAK * 1.5, a.id);
    expect(m.rallyOff).toBeUndefined();
  });
});
