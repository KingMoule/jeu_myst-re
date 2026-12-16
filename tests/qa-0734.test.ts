import { afterEach, describe, expect, it } from 'vitest';
import { MONSTER } from '../src/data/monsters';
import { Game } from '../src/game/game';
import { WORLD_SEED, migrate, newGame } from '../src/game/save';
import { CHANCE, campRuntime, roadCamps } from '../src/game/roadcamps';
import { CROFTWALK_REF, ROUND, croftWalkCoarse, croftWalkRuntime, growerRound } from '../src/game/croftguests';
import { HOME_REF, build, claimCroft } from '../src/game/homestead';
import { STRUCT } from '../src/data/homestead';
import { addMat } from '../src/game/inventory';
import { xpForLevel } from '../src/data/skills';
import { HURLER_ROOM, TOWN_X, TOWN_Y, World } from '../src/game/world';
import { applyElite } from '../src/game/elites';
import { hurlLanes, hurling } from '../src/game/behaviors';
import { DAY_CYCLE_MS } from '../src/render/daylight';

const BASE = 1_797_000_000_000 - (1_797_000_000_000 % DAY_CYCLE_MS);
const DEFAULTS = { ...CHANCE };
const ROUND0 = { ...ROUND };
afterEach(() => {
  Object.assign(CHANCE, DEFAULTS);
  Object.assign(ROUND, ROUND0);
});

/** A tester with a built croft cottage, the realm left alive (adventurers online). */
function liveCroft(seed = WORLD_SEED) {
  const clock = { ms: BASE + 0.4 * DAY_CYCLE_MS };
  const g = new Game(newGame('Tester', seed), seed);
  g.wallClock = () => clock.ms;
  g.s.time = 100;
  g.p.gold = 50_000;
  const c = g.world.croft!;
  g.p.x = c.bx + 4.5;
  g.p.y = c.by + 4.5;
  g.path = [];
  claimCroft(g);
  for (const m of STRUCT.cottage.levels[0].mats) addMat(g.p.inv, m.id, m.qty);
  build(g, 'cottage');
  g.p.hp = 1e9;
  return { g, clock };
}

const digest = (g: Game) =>
  JSON.stringify({
    t: Math.round(g.s.time),
    ag: g.s.agents.map((a) => [a.id, a.online, Math.round(a.x * 10), Math.round(a.y * 10), a.task.kind, a.task.ref ?? '', Math.round(a.gold)]),
    gold: g.p.gold,
  });

describe('QA 0734: croft systems over long simulations', () => {
  it('a 20 minute live run near the croft throws nothing and leaves no stuck walkers', () => {
    const { g } = liveCroft();
    ROUND.chance = 1;
    CHANCE.croft = 1;
    const errs: unknown[] = [];
    for (let i = 0; i < 20 * 60 * 10; i++) {
      try {
        g.update(0.1);
      } catch (e) {
        errs.push(e);
        break;
      }
      g.p.hp = 1e9;
    }
    expect(errs).toEqual([]);
    // any walker still marked is tracked and its task has not outlived its time-box by much
    const rt = croftWalkRuntime(g);
    for (const a of g.s.agents) {
      if (a.task.ref !== CROFTWALK_REF) continue;
      expect(rt.walks.has(a.id)).toBe(true);
      expect(a.task.until - g.now).toBeLessThanOrEqual(260);
    }
    for (const a of g.s.agents) {
      expect(Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.gold)).toBe(true);
      expect(g.world.walkable(Math.floor(a.x), Math.floor(a.y))).toBe(true);
    }
  }, 120_000);

  it('is deterministic: two identical games stay identical through croft walks', () => {
    const run = () => {
      ROUND.chance = 1;
      const { g } = liveCroft();
      for (let i = 0; i < 6 * 60 * 10; i++) {
        g.update(0.1);
        g.p.hp = 1e9;
      }
      return digest(g);
    };
    expect(run()).toBe(run());
  }, 120_000);

  it('a save made mid-walk round-trips: nobody keeps a croftwalk task, agents survive migrate()', () => {
    const { g } = liveCroft();
    ROUND.chance = 1;
    const a = g.s.agents.filter((x) => x.task.ref === undefined)[0];
    a.online = true;
    a.xp.cultivation = xpForLevel(20);
    a.x = TOWN_X + 0.5;
    a.y = TOWN_Y + 0.5;
    g.sim.rt.get(a.id) ?? (g.sim as any).runtime(a);
    expect(growerRound(g, a, 200)).toBe(true);
    for (let i = 0; i < 50; i++) g.update(0.1);
    expect(a.task.ref).toBe(CROFTWALK_REF);
    const s2 = migrate(JSON.parse(JSON.stringify(g.s)));
    const g2 = new Game(s2, WORLD_SEED);
    g2.wallClock = g.wallClock;
    croftWalkRuntime(g2);
    expect(g2.s.agents.some((x) => x.task.ref === CROFTWALK_REF)).toBe(false);
    for (let i = 0; i < 600; i++) g2.update(0.1);
    expect(g2.s.agents.some((x) => x.task.ref === CROFTWALK_REF)).toBe(false);
  }, 60_000);

  it('a walker whose session ends mid-lane, then returns, ends up on a normal task', () => {
    const { g } = liveCroft();
    ROUND.chance = 1;
    for (const a of g.s.agents) (a.online = false), (a.toggleAt = g.now + 1e9);
    g.s.nextAgentAt = Infinity;
    const a = g.s.agents.filter((x) => x.task.ref === undefined)[0];
    a.online = true;
    a.quitAt = Infinity;
    a.xp.cultivation = xpForLevel(20);
    (g.sim as any).runtime(a);
    expect(growerRound(g, a, 200)).toBe(true);
    for (let i = 0; i < 30; i++) g.update(0.1);
    a.online = false;
    for (let i = 0; i < 100; i++) g.update(0.1);
    a.online = true;
    for (let i = 0; i < 300 * 10; i++) g.update(0.1);
    expect(a.task.ref).not.toBe(CROFTWALK_REF);
    expect(Number.isFinite(a.x)).toBe(true);
  }, 60_000);

  it('offline catch-up with walkers, camps and visitors in flight stays sane', () => {
    const { g } = liveCroft();
    ROUND.chance = 1;
    CHANCE.croft = 1;
    for (let i = 0; i < 3 * 60 * 10; i++) g.update(0.1);
    // force a couple of walkers regardless of luck
    for (const a of g.s.agents.filter((x) => x.online && !x.task.ref).slice(0, 2)) {
      a.xp.cultivation = xpForLevel(20);
      growerRound(g, a, 120);
    }
    g.sim.catchUp(8 * 3600, { step: 600 });
    expect(g.s.agents.some((x) => x.task.ref === CROFTWALK_REF)).toBe(false);
    expect(croftWalkRuntime(g).walks.size).toBe(0);
    expect(campRuntime(g).camps.length).toBe(0);
    expect(roadCamps(g).length).toBe(0);
    for (const a of g.s.agents) {
      expect(Number.isFinite(a.gold) && Number.isFinite(a.hp)).toBe(true);
      expect(a.task.ref === HOME_REF).toBe(false);
    }
    expect(Number.isFinite(g.p.gold)).toBe(true);
    // and the game still runs afterwards
    for (let i = 0; i < 300; i++) g.update(0.1);
    croftWalkCoarse(g);
  }, 120_000);
});

describe('QA 0734: wild hurlers', () => {
  it('a player walking into a wild hurler zone and fighting an elite throws nothing; split lanes stay finite', () => {
    const g = new Game(newGame('T', WORLD_SEED), WORLD_SEED);
    for (const a of g.s.agents) a.online = false;
    const w = g.world;
    const open = (x: number, y: number) => {
      for (let dy = -HURLER_ROOM; dy <= HURLER_ROOM; dy++) for (let dx = -HURLER_ROOM; dx <= HURLER_ROOM; dx++) if (!w.walkable(x + dx, y + dy) || w.safeAt(x + dx, y + dy)) return false;
      return true;
    };
    const sp = w.spawners.find((s) => s.def.behavior === 'hurl' && s.def.id === 'slagheaver' && open(s.x, s.y))!;
    expect(sp).toBeTruthy();
    g.monsters.length = 0;
    const wild = g.spawnLoose(MONSTER.slagheaver, 36, sp.x + 0.5, sp.y + 0.5);
    applyElite(wild, ['hardened'], 'Test the Unbroken');
    wild.target = 'player';
    g.p.x = wild.x + 3;
    g.p.y = wild.y;
    g.p.hp = 1e9;
    let heaved = false;
    for (let i = 0; i < 20 * 30; i++) {
      g.update(1 / 30);
      g.p.hp = 1e9;
      if (hurling(wild)) {
        heaved = true;
        for (const l of hurlLanes(wild)) {
          expect(Number.isFinite(l.ux) && Number.isFinite(l.uy)).toBe(true);
          expect(Math.hypot(l.ux, l.uy)).toBeCloseTo(1, 5);
        }
      }
    }
    expect(heaved).toBe(true);
  });

  it('hurler haunts are the same on every load of a seed (determinism) and never overlap walls', () => {
    const a = new World(WORLD_SEED);
    const b = new World(WORLD_SEED);
    const key = (w: World) => w.spawners.filter((s) => s.def.behavior === 'hurl').map((s) => `${s.def.id}@${s.x},${s.y}L${s.level}`).join('|');
    expect(key(a)).toBe(key(b));
    expect(key(a).length).toBeGreaterThan(0);
    for (const s of a.spawners) expect(a.walkable(s.x, s.y)).toBe(true);
    expect(MONSTER.slagheaver.behavior).toBe('hurl');
  });

  it('an old save (no wild hurlers yet recorded) loads and a day of offline catch-up works in their zones', () => {
    const g = new Game(newGame('T', WORLD_SEED), WORLD_SEED);
    const g2 = new Game(migrate(JSON.parse(JSON.stringify(g.s))), WORLD_SEED);
    g2.sim.catchUp(24 * 3600, { step: 600 });
    for (let i = 0; i < 300; i++) g2.update(0.1);
    expect(g2.monsters.filter((m) => m.def.behavior === 'hurl').length).toBeGreaterThan(0);
  }, 120_000);
});
