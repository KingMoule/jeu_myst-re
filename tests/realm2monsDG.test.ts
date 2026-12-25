import { describe, expect, it } from 'vitest';
import { BEHAVIOR_HINTS, MONSTER, MONSTERS, REALM2_MONSTERS, monsterStats } from '../src/data/monsters';
import { REALM2_SEED } from '../src/data/realm2';
import { xpForLevel } from '../src/data/skills';
import {
  BANNER_FIRST, BANNER_FOOT, BANNER_GUARD, BANNER_LIFE, BANNER_R, BANNER_REEL, BANNER_TEAR, BANNER_WIND,
  DUST_DRIFT, DUST_FIRST, DUST_LIGHT, DUST_MUL, DUST_R, DUST_SLOW, DUST_TIME, DUST_WIND,
  RING_FIRST, RING_FIRST_MUL, RING_MUL, RING_R, RING_R_TIGHT, RING_RUN, RING_WIND,
  THRUM_FIRST, THRUM_FIRST_MUL, THRUM_GAP, THRUM_MUL, THRUM_R, THRUM_SPEED, THRUM_THROW, THRUM_TWICE_EVERY, THRUM_WIND,
  RING_OVER, WINDED_MUL, aimRing, behaviorTakenMul, dustWindup, hazardMonsters, holdOff, inFireRing, inPulse, moveMul, plantWindup, ringPoint, sidestep, thrumWindup, underBanner, winded,
} from '../src/game/behaviors';
import { Game, type Monster } from '../src/game/game';
import { realm2Anchors } from '../src/game/realm/content';
import { realm2Chunk } from '../src/game/realm/chunk';
import { realm2Plan } from '../src/game/realm/plan';
import { monsterExtra } from '../src/game/realm/wire';
import { realm2Kinds, realm2Level, spawnRealm2 } from '../src/game/regionals';
import { newGame, saveJson } from '../src/game/save';
import { T, World } from '../src/game/world';
import { HOVERING } from '../src/render/groundshade';
import { drawHazards, posed, pulseShape } from '../src/render/hazards';
import { MOTH_ROWS, NEWT_ROWS, SALAMANDER_ROWS, WARLORD_ROWS } from '../src/render/sprites';

// Realm 2.0's content lane, lands D and G (docs/design/map2.md §2.12): the Lampmoth (Dust Ring) and Thrumgill (Drum
// Pulse) of the Mirefen, the Ashrunner (Ring of Fire) and Ashbanner Vell (Ash Banner) of the Ashen Reach. Region-tagged
// kinds the solo game never meets.

const SEED = 5151;
const MOTH = 'lampmoth';
const NEWT = 'thrumgill';
const RUNNER = 'ashrunner';
const VELL = 'ashbanner_vell';

/** Open ground in the Greenwood, its trees and rocks cleared (each game has its own copy of the world). */
function wildSpot(g: Game, hw = 7, hh = 5): [number, number] {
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

function setup(id: string, dx = 1.2) {
  const g = new Game(newGame('T', SEED), SEED);
  g.monsters = [];
  g.invuln = 0;
  for (const a of g.s.agents) a.online = false;
  const [x, y] = wildSpot(g);
  g.p.x = x + dx;
  g.p.y = y;
  g.p.hp = 1e9;
  g.p.xp.combat = xpForLevel(60);
  g.quietGround = () => false;
  const m = spawnRealm2(g, id, x, y);
  m.target = 'player';
  m.hp = m.maxHp = 1e7;
  // the blows of its trick (its ordinary swings do not go through monsterStrike)
  const log: number[] = [];
  const strike = g.monsterStrike.bind(g);
  g.monsterStrike = (mm, ref, dmg, melee = true) => {
    log.push(dmg / mm.dmg);
    strike(mm, ref, dmg, melee);
  };
  return { g, m, x, y, log };
}

function tick(g: Game, secs: number, each?: () => void, dt = 0.02) {
  for (let t = 0; t < secs - 1e-9; t += dt) {
    g.s.time += dt;
    each?.();
    g.updateMonsters(dt);
  }
}
/** Tick until `on` (at most 40 s). */
function until(g: Game, on: () => boolean, each?: () => void) {
  for (let k = 0; k < 2000 && !on(); k++) tick(g, 0.02, each);
  expect(on()).toBe(true);
}

describe("Realm 2.0: lands D and G's pairs (data)", () => {
  it('region-tagged, in their bands, each with a trick no other kind has, a hint and a lore line; solo never meets them', () => {
    for (const [id, region, band, level] of [[MOTH, 'D', [16, 28], 22], [NEWT, 'D', [30, 30], 30], [RUNNER, 'G', [30, 44], 37], [VELL, 'G', [46, 46], 46]] as const) {
      const d = MONSTER[id];
      expect(d.realm).toBe('realm2');
      expect(d.region).toBe(region);
      expect(d.band).toEqual(band);
      expect(realm2Level(d)).toBe(level);
      expect(MONSTERS.some((m) => m.id === id)).toBe(false);
      expect([...MONSTERS, ...REALM2_MONSTERS].filter((m) => m.behavior === d.behavior).map((m) => m.id)).toEqual([id]);
      expect(BEHAVIOR_HINTS[d.behavior!].length).toBeGreaterThan(20);
      expect(d.lore!.length).toBeGreaterThan(20);
      expect(d.lore!.length).toBeLessThan(90);
    }
    expect(realm2Kinds('D').map((d) => d.id)).toEqual([MOTH, NEWT]);
    expect(realm2Kinds('G').map((d) => d.id)).toEqual([RUNNER, VELL]);
    // appended: earlier Realm 2.0 ids keep their places (chunk records index this list)
    expect(REALM2_MONSTERS.map((d) => d.id).slice(8, 12)).toEqual([MOTH, NEWT, RUNNER, VELL]);
    const { m } = setup(VELL);
    expect(m.name).toBe('Ashbanner Vell');
    expect(m.elite?.mods).toEqual([]);
  });

  it('every trick is a fair blow for its level, never a one-shot', () => {
    const g = new Game(newGame('T', SEED), SEED);
    for (const [id, level, mul] of [[MOTH, 22, DUST_MUL], [NEWT, 30, THRUM_MUL], [RUNNER, 37, RING_MUL]] as const) {
      g.p.xp.combat = xpForLevel(level);
      g.recalc();
      const share = (monsterStats(level, MONSTER[id]).dmg * mul) / g.stats.maxHp;
      expect(share, id).toBeGreaterThan(0.05);
      expect(share, id).toBeLessThan(0.5);
    }
  });
});

describe('Realm 2.0: the Lampmoth (Dust Ring)', () => {
  it('told first: it drifts back for DUST_WIND; standing still, its quarry is dusted: struck, and slowed for a while', () => {
    const { g, m, log } = setup(MOTH);
    tick(g, DUST_FIRST + 0.05);
    expect(m.dustOff).toBeDefined();
    expect(hazardMonsters(g)).toContain(m);
    const d0 = Math.hypot(m.x - g.p.x, m.y - g.p.y);
    tick(g, DUST_WIND / 2);
    expect(dustWindup(g.now, m)).toBeGreaterThan(0.3);
    expect(log).toEqual([]);
    tick(g, DUST_WIND / 2);
    expect(Math.hypot(m.x - g.p.x, m.y - g.p.y) - d0).toBeCloseTo(DUST_DRIFT * DUST_WIND, 0);
    expect(log.length).toBe(1);
    expect(log[0]).toBeCloseTo(DUST_MUL, 5);
    expect(moveMul(g, 'player', g.p.x, g.p.y)).toBe(DUST_SLOW);
    expect(moveMul(g, 'someone', g.p.x, g.p.y)).toBe(1);
    tick(g, DUST_TIME);
    expect(moveMul(g, 'player', g.p.x, g.p.y)).toBe(1);
  });

  it('two answers: keep up under its lamp, or get out of the ring', () => {
    for (const off of [DUST_LIGHT * 0.6, DUST_R + 0.2]) {
      const { g, m, log } = setup(MOTH);
      tick(g, DUST_FIRST + 0.05);
      tick(g, DUST_WIND, () => {
        g.p.x = m.x + off;
        g.p.y = m.y;
      });
      expect(m.dustOff).toBeUndefined();
      expect(log).toEqual([]);
      expect(moveMul(g, 'player', g.p.x, g.p.y)).toBe(1);
    }
  });

  it('slain, its dust blows off', () => {
    const { g, m } = setup(MOTH);
    tick(g, DUST_FIRST + DUST_WIND + 0.1);
    expect(moveMul(g, 'player', g.p.x, g.p.y)).toBe(DUST_SLOW);
    g.hitMonster(m, 1e9, 'player');
    g.s.time += 0.02;
    expect(moveMul(g, 'player', g.p.x, g.p.y)).toBe(1);
  });
});

describe('Realm 2.0: Thrumgill (Drum Pulse)', () => {
  it('its throat swells, then the pulse rolls out: struck once and thrown back; the first of a fight is gentler', () => {
    const { g, m, log } = setup(NEWT);
    tick(g, THRUM_FIRST + 0.05);
    expect(m.thrum).toBeDefined();
    expect(inPulse(g.world, m.thrum!, g.p.x, g.p.y)).toBe(true);
    tick(g, THRUM_WIND - 0.1);
    expect(thrumWindup(g.now, m)).toBeGreaterThan(0.9);
    expect(log).toEqual([]);
    const x0 = g.p.x;
    tick(g, 0.1 + THRUM_R / THRUM_SPEED + 0.05);
    expect(m.thrum).toBeUndefined();
    expect(log.length).toBe(1);
    expect(log[0]).toBeCloseTo(THRUM_FIRST_MUL, 5);
    expect(g.p.x - x0).toBeCloseTo(THRUM_THROW, 1);
  });

  it('the answer: something solid between stops it (its reach is drawn with the notch); so does being clear of it', () => {
    const { g, m, x, y, log } = setup(NEWT, 3);
    const w = g.world as World;
    const [tx, ty] = [Math.floor(x) + 2, Math.floor(y)];
    w.solid[w.idx(tx, ty)] = 1;
    m.homeX = x;
    // (held on its spot until it swells, so the trunk stays between)
    until(g, () => !!m.thrum, () => ((m.x = x), (m.y = y)));
    g.p.x = x + 3;
    g.p.y = y;
    expect(inPulse(w, m.thrum!, g.p.x, g.p.y)).toBe(false);
    expect(holdOff(g, m, g.p.x, g.p.y)).toBe(true);
    const shape = pulseShape(g, m.thrum!);
    expect(shape[0]).toBeLessThan(2);
    expect(shape[36]).toBe(THRUM_R);
    tick(g, THRUM_WIND + 1);
    expect(m.thrum).toBeUndefined();
    expect(log).toEqual([]);
    expect(inPulse(w, { x, y, off: 0, wind: 1, at: 0, hit: [] }, x - THRUM_R - 0.1, y)).toBe(false);
  });

  it('water is no shelter', () => {
    const { g, x, y } = setup(NEWT, 3);
    const w = g.world as World;
    w.tiles[w.idx(Math.floor(x) + 2, Math.floor(y))] = T.WATER;
    expect(inPulse(w, { x, y, off: 0, wind: 1, at: 0, hit: [] }, x + 3, y)).toBe(true);
  });

  it('every third pulse of a fight sounds twice', () => {
    const { g, m, x, y, log } = setup(NEWT);
    const pin = () => {
      g.p.x = x + 1.2;
      g.p.y = y;
      m.x = x;
      m.y = y;
    };
    const hits: number[] = [];
    for (let n = 1; n <= THRUM_TWICE_EVERY; n++) {
      until(g, () => !!m.thrum, pin);
      expect(!!m.thrum!.again).toBe(n === THRUM_TWICE_EVERY);
      const was = log.length;
      until(g, () => !m.thrum, pin);
      hits.push(log.length - was);
    }
    expect(hits).toEqual([1, 1, 2]);
    expect(log[1]).toBeCloseTo(THRUM_MUL, 5);
    expect(THRUM_GAP).toBeGreaterThan(1);
  });
});

describe('Realm 2.0: the Ashrunner (Ring of Fire)', () => {
  it('the whole circle shows, it runs it, and what is inside burns when it closes; the first of a fight is gentler', () => {
    const { g, m, log } = setup(RUNNER);
    const [px, py] = [g.p.x, g.p.y];
    tick(g, RING_FIRST + 0.05);
    expect(m.ring).toMatchObject({ x: px, y: py, r: RING_R });
    expect(inFireRing(g, px, py)).toBe(true);
    expect(holdOff(g, m, px, py)).toBe(true);
    tick(g, RING_WIND + RING_RUN / 2);
    expect(Math.hypot(m.x - px, m.y - py)).toBeCloseTo(RING_R, 3);
    expect(log).toEqual([]);
    tick(g, RING_RUN / 2 + 0.05);
    expect(m.ring).toBeUndefined();
    expect(log.length).toBe(1);
    expect(log[0]).toBeCloseTo(RING_FIRST_MUL, 5);
  });

  it('get out before it closes and it burns nobody', () => {
    const { g, m, log } = setup(RUNNER);
    tick(g, RING_FIRST + 0.05);
    const R = m.ring!;
    // (out on the side it has already passed)
    tick(g, RING_WIND + RING_RUN / 2);
    const [x, y] = ringPoint({ ...R, r: R.r + 0.5 }, 0.2);
    g.p.x = x;
    g.p.y = y;
    tick(g, RING_RUN / 2 + 0.05);
    expect(m.ring).toBeUndefined();
    expect(winded(g, m)).toBe(false);
    expect(log).toEqual([]);
  });

  it('stand in its way and it trips: no fire, and it lies winded (blows land harder)', () => {
    const { g, m, log } = setup(RUNNER);
    tick(g, RING_FIRST + 0.05);
    [g.p.x, g.p.y] = ringPoint(m.ring!, 0.5);
    tick(g, RING_WIND + RING_RUN / 2 + 0.05);
    expect(m.ring).toBeUndefined();
    expect(winded(g, m)).toBe(true);
    expect(behaviorTakenMul(g, m, 'player')).toBe(WINDED_MUL);
    const at = [m.x, m.y];
    tick(g, 1);
    expect([m.x, m.y]).toEqual(at);
    expect(log).toEqual([]);
  });

  it('no room for a circle, no ring; its quarry gone, the fire dies down', () => {
    const { g, m, x, y } = setup(RUNNER);
    const w = g.world as World;
    const at = (k: number) => w.idx(Math.floor(x) + 3, Math.floor(y) + k);
    // a trunk or two on the line are no bother; a wall across it is
    w.solid[at(0)] = 1;
    expect(aimRing(g, m, g.p.x, g.p.y)).not.toBeNull();
    for (let k = -4; k <= 4; k++) w.tiles[at(k)] = T.WALL;
    expect(aimRing(g, m, g.p.x, g.p.y)).toBeNull();
    tick(g, RING_FIRST + 1);
    expect(m.ring).toBeUndefined();
    const b = setup(RUNNER);
    tick(b.g, RING_FIRST + 0.3);
    expect(b.m.ring).toBeDefined();
    b.m.target = null;
    tick(b.g, 0.05);
    expect(b.m.ring).toBeUndefined();
    expect(b.log).toEqual([]);
  });
});

describe('Realm 2.0: Ashbanner Vell (Ash Banner)', () => {
  const planted = () => {
    const s = setup(VELL);
    tick(s.g, BANNER_FIRST + 0.05);
    return s;
  };
  it('she plants it at her back; while it stands, blows on her and on her raiders near it land for half', () => {
    const { g, m } = planted();
    const B = m.banner!;
    expect(plantWindup(g.now, m)).toBeGreaterThanOrEqual(0);
    expect(underBanner(g, m)).toBe(false);
    expect(B.x).toBeLessThan(m.x - 1.5);
    tick(g, BANNER_WIND);
    expect(behaviorTakenMul(g, m, 'player')).toBe(BANNER_GUARD);
    const kin = g.spawnLoose(MONSTER.raider, 40, B.x + 1, B.y);
    const other = g.spawnLoose(MONSTER.golem, 40, B.x + 1, B.y);
    expect(behaviorTakenMul(g, kin, 'player')).toBe(BANNER_GUARD);
    expect(behaviorTakenMul(g, other, 'player')).toBe(1);
    // drawn out from under it, she is any warlord
    m.x = B.x + BANNER_R + 0.1;
    expect(behaviorTakenMul(g, m, 'player')).toBe(1);
  });

  it('stand at its foot and it comes down (a gauge that does not slip back): she reels', () => {
    const { g, m } = planted();
    const B = { ...m.banner! };
    tick(g, BANNER_WIND);
    g.p.x = B.x + BANNER_FOOT * 0.5;
    g.p.y = B.y;
    tick(g, BANNER_TEAR / 2);
    expect(m.banner!.torn).toBeCloseTo(0.5, 1);
    expect(holdOff(g, m, g.p.x, g.p.y)).toBe(true);
    g.p.x = B.x + 3;
    tick(g, 0.5);
    expect(m.banner!.torn).toBeCloseTo(0.5, 1);
    g.p.x = B.x;
    tick(g, BANNER_TEAR / 2 + 0.1);
    expect(m.banner).toBeUndefined();
    expect(winded(g, m)).toBe(true);
    expect(behaviorTakenMul(g, m, 'player')).toBe(WINDED_MUL);
    tick(g, BANNER_REEL + 0.1);
    expect(winded(g, m)).toBe(false);
  });

  it('left alone it burns out in time; the fight over, it is gone at once', () => {
    const { g, m, x, y } = planted();
    const pin = () => {
      g.p.x = x + 1.2;
      g.p.y = y;
    };
    tick(g, BANNER_WIND + BANNER_LIFE + 0.1, pin);
    expect(m.banner).toBeUndefined();
    const b = planted();
    b.m.target = null;
    tick(b.g, 0.05);
    expect(b.m.banner).toBeUndefined();
    expect(hazardMonsters(b.g)).not.toContain(b.m);
  });
});

describe("Realm 2.0: adventurers read lands D and G's tricks", () => {
  /** Someone at (dx, 0) from it, wits about them, stepping by `sidestep` alone from when its trick is told. */
  const reads = (id: string, told: (m: Monster) => boolean, dx: number, secs: number) => {
    const s = setup(id);
    until(s.g, () => told(s.m));
    const who = { id: 'wit', x: s.m.x + dx, y: s.m.y };
    const seen = { trip: false };
    tick(s.g, secs, () => {
      sidestep(s.g, who, 4, 0.02, 1);
    });
    return { ...s, who, seen };
  };
  it('they keep up with a lamp close by, run from one that is not, leave a pulse and a circle, and go to a banner', () => {
    const near = reads(MOTH, (m) => !!m.dustOff, 1.3, DUST_WIND - 0.1);
    expect(Math.hypot(near.who.x - near.m.x, near.who.y - near.m.y)).toBeLessThan(DUST_LIGHT);
    const far = reads(MOTH, (m) => !!m.dustOff, 2.5, DUST_WIND - 0.1);
    expect(Math.hypot(far.who.x - far.m.x, far.who.y - far.m.y)).toBeGreaterThan(DUST_R);
    const p = reads(NEWT, (m) => !!m.thrum, 1.3, THRUM_WIND - 0.1);
    expect(inPulse(p.g.world, p.m.thrum!, p.who.x, p.who.y)).toBe(false);
    const r = reads(RUNNER, (m) => !!m.ring, -1, RING_WIND + RING_RUN - 0.3);
    if (r.m.ring) expect(Math.hypot(r.who.x - r.m.ring.x, r.who.y - r.m.ring.y)).toBeGreaterThan(r.m.ring.r);
    const b = reads(VELL, (m) => !!m.banner && plantWindup(1e9, m) < 0 && m.banner.up < 1e9, 1, BANNER_WIND + 1.2);
    expect(Math.hypot(b.who.x - b.m.banner!.x, b.who.y - b.m.banner!.y)).toBeLessThan(BANNER_FOOT);
  });
});

describe('Realm 2.0: the wire and the save, mid-trick', () => {
  it('the page gets the state it draws, as plain JSON; a save carries none of it', () => {
    for (const [id, secs, key] of [[MOTH, DUST_FIRST + 0.1, 'dustOff'], [NEWT, THRUM_FIRST + 0.1, 'thrum'], [RUNNER, RING_FIRST + 0.1, 'ring'], [VELL, BANNER_FIRST + 0.1, 'banner']] as const) {
      const { g, m } = setup(id);
      tick(g, secs);
      const ex = monsterExtra(m)!;
      expect(Object.keys(ex)).toContain(key);
      expect(JSON.parse(JSON.stringify(ex))).toEqual(ex);
      expect(saveJson(g.s)).not.toMatch(/dustOff|"thrum"|"ring":\{"x"|"torn"/);
    }
  });
});

describe("Realm 2.0: lands D and G's pairs wear their own shapes", () => {
  it('well-formed pixel art, every frame its own, and the poses follow the tricks', () => {
    for (const [frames, n] of [[MOTH_ROWS, 3], [NEWT_ROWS, 4], [SALAMANDER_ROWS, 4], [WARLORD_ROWS, 3]] as const) {
      expect(frames.length).toBe(n);
      for (const rows of frames) {
        expect(rows.length).toBe(frames[0].length);
        for (const r of rows) expect(r).toMatch(/^[.cCaeHnlws]{16}$/);
        expect(rows.join('').replace(/\./g, '').length).toBeGreaterThan(50);
      }
      expect(new Set(frames.map((f) => f.join(''))).size).toBe(n);
    }
    expect(HOVERING.has(MONSTER[MOTH].shape)).toBe(true);
    for (const [id, secs, pose] of [[MOTH, DUST_FIRST + 0.1, 2], [NEWT, THRUM_FIRST + 0.1, 2], [NEWT, THRUM_FIRST + THRUM_WIND + 0.2, 3], [RUNNER, RING_FIRST + 0.1, 2], [VELL, BANNER_FIRST + 0.1, 2]] as const) {
      const { g, m } = setup(id);
      expect(posed(m, g.now, 0)).toBe(-1);
      tick(g, secs);
      expect(posed(m, g.now, 0), id).toBe(pose);
    }
  });
});

describe("Realm 2.0: lands D and G's marks on the ground", () => {
  it('as the ground lies: in classic 2D, seen straight from above, a circle is round and its runner on the line', () => {
    const { g, m } = setup(RUNNER);
    tick(g, RING_FIRST + 0.1);
    const R = m.ring!;
    const rounds: number[][] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (o, k: string) => (k in o ? o[k] : (...a: number[]) => void (k === 'ellipse' && rounds.push(a))),
      set: (o, k: string, v) => ((o[k] = v), true),
    }) as unknown as CanvasRenderingContext2D;
    // (classic 2D's host: flat marks squashed to 0.46 of their height)
    drawHazards(g, ctx, 32, 0, [m], { toScreen: (x, y) => [x * 32, y * 32], ry: (_x, _y, _sy, r) => r * 32 * 0.46, inView: () => true });
    expect(rounds.length).toBeGreaterThan(0);
    for (const [, , rx, ry] of rounds) {
      expect(rx).toBeCloseTo(R.r * 32);
      expect(ry).toBeCloseTo(rx);
    }
  });

  it('drawn all through a fight, on finite spots and sizes', () => {
    for (const id of [MOTH, NEWT, RUNNER, VELL]) {
      const { g, m } = setup(id);
      let calls = 0;
      let bad = 0;
      const ctx = new Proxy({} as Record<string, unknown>, {
        get: (o, k: string) =>
          k in o ? o[k] : (...a: unknown[]) => {
            calls++;
            for (const v of a) if (typeof v === 'number' && !Number.isFinite(v)) bad++;
            if (k === 'ellipse' && ((a[2] as number) < 0 || (a[3] as number) < 0)) bad++;
          },
        set: (o, k: string, v) => ((o[k] = v), true),
      }) as unknown as CanvasRenderingContext2D;
      const host = { toScreen: (x: number, y: number): [number, number] => [x * 32, y * 32], ry: (_x: number, _y: number, _sy: number, r: number) => r * 24, inView: () => true };
      let marks = 0;
      for (let k = 0; k < 60 * 20; k++) {
        tick(g, 0.05, undefined, 0.05);
        const was = calls;
        drawHazards(g, ctx, 32, k * 0.05, hazardMonsters(g), host);
        if (calls > was + 4) marks++;
        posed(m, g.now, k * 0.05);
      }
      expect(bad, id).toBe(0);
      expect(marks, id).toBeGreaterThan(100);
      expect([m.x, m.y, g.p.x, g.p.y].every(Number.isFinite), id).toBe(true);
    }
  });
});

describe("Realm 2.0: lands D and G's pairs stand in their lands", () => {
  it('each signature haunts its own land only, each elite is anchored in its own; an Ashrunner mostly has room to run', () => {
    const plan = realm2Plan(REALM2_SEED);
    const regions = plan.regions();
    const ds = plan.districts();
    const anchors = realm2Anchors(plan).filter((a) => a.kind === 'elite');
    for (const [sig, elite, land] of [[MOTH, NEWT, 'D'], [RUNNER, VELL, 'G']] as const) {
      const ri = regions.findIndex((r) => r.id === land);
      const a = anchors.filter((q) => q.id === elite);
      expect(a.length).toBe(1);
      expect(plan.regionAt(a[0].x, a[0].y)).toBe(ri);
      let seen = 0;
      let room = 0;
      for (let cy = 0; cy < 32; cy++)
        for (let cx = 0; cx < 32; cx++) {
          const d = plan.districtAt(cx * 64 + 32, cy * 64 + 32);
          if (d < 0 || ds[d].region !== ri) continue;
          const c = realm2Chunk(plan, cx, cy);
          const cost = (x: number, y: number) => {
            const i = Math.floor(x) - cx * 64;
            const j = Math.floor(y) - cy * 64;
            if (i < 0 || j < 0 || i > 63 || j > 63) return 0;
            const t = c.tiles[j * 64 + i];
            return t === T.WATER || t === T.DEEP || t === T.WALL || t === T.LAVA ? 99 : c.solid[j * 64 + i];
          };
          for (const s of c.spawners) {
            if (s.def.id !== sig) continue;
            seen++;
            expect(s.kind).toBe('signature');
            expect(s.region).toBe(ri);
            if ([RING_R, RING_R_TIGHT].some((r) => Array.from({ length: 24 }, (_, k) => (k / 12) * Math.PI).reduce((n, q) => n + cost(s.x + 0.5 + Math.cos(q) * r, s.y + 0.5 + Math.sin(q) * r), 0) <= RING_OVER)) room++;
          }
        }
      console.log(`${sig}: ${seen} haunts, room for a circle at ${room}; ${elite} at ${a[0].x},${a[0].y}`);
      expect(seen).toBeGreaterThan(20);
      if (sig === RUNNER) expect(room / seen).toBeGreaterThan(0.7);
    }
  }, 60_000);
});
