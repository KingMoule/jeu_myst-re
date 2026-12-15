import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { MAT } from '../src/data/items';
import { MONSTER } from '../src/data/monsters';
import { xpForLevel } from '../src/data/skills';
import { enterDelve, leaveDelve } from '../src/game/dungeon';
import { Game, type Monster } from '../src/game/game';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { RESCUE_GAP, RESCUE_REF, hunterRuntime, huntersTick, riftRally } from '../src/game/hunters';
import { migrate, newGame } from '../src/game/save';
import { INV_SIZE, type AgentState } from '../src/game/state';
import { TOWN_X, TOWN_Y } from '../src/game/world';
import { knockCurve, strike } from '../src/render/renderer';

// QA20: rescues that end badly (death, town, the Hollow Stair, a rescuer logging off), saves taken mid-rescue,
// rift rallies with nobody around, long wounded realms and the catch-up after a rescue.
const SEED = 2020;

const mockRandom = (seed: number) => {
  const rr = new RNG(seed);
  vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
};
beforeEach(() => {
  mockRandom(20);
  vi.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
});
afterEach(() => vi.restoreAllMocks());

const drift = (g: Game) => {
  const L = ledgerTotals(g.s);
  return moneySupply(g.s) - (L.gin - L.gout);
};

function badNumbers(v: unknown, path = 's', acc: string[] = [], seen = new Set<unknown>()): string[] {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) acc.push(`${path}=${v}`);
  } else if (v && typeof v === 'object' && !seen.has(v)) {
    seen.add(v);
    for (const [k, x] of Object.entries(v)) badNumbers(x, `${path}.${k}`, acc, seen);
  }
  return acc;
}
function sane(g: Game) {
  expect(badNumbers(g.s)).toEqual([]);
  expect(g.p.gold).toBeGreaterThanOrEqual(-1e-6);
  expect(g.p.inv.length).toBe(INV_SIZE);
  for (const a of g.s.agents) {
    expect(a.gold, a.name).toBeGreaterThanOrEqual(-1e-6);
    expect(Number.isFinite(a.hp), a.name).toBe(true);
    expect(g.world.walkable(Math.floor(a.x), Math.floor(a.y)), `${a.name} on walkable ground`).toBe(true);
    for (const [k, v] of Object.entries(a.bag)) {
      expect(MAT[k], k).toBeTruthy();
      expect(v, `${a.name} ${k}`).toBeGreaterThan(0);
    }
  }
  for (const m of g.monsters) expect(Number.isFinite(m.x) && Number.isFinite(m.y) && Number.isFinite(m.hp), m.def.id).toBe(true);
}

/** A player in zone 1 with every adventurer offline, and a fixed sim RNG. */
function setup() {
  const g = new Game(newGame('Odile', SEED), SEED);
  g.monsters = [];
  g.invuln = 0;
  g.sim.r = new RNG(11);
  const c = g.world.camps.find((k) => k.zone === 1)!;
  const t = g.world.randomTileInZone(g.r, 1, { x: c.x, y: c.y, rad: 12 })!;
  g.p.x = t[0] + 0.5;
  g.p.y = t[1] + 0.5;
  for (const a of g.s.agents) {
    a.online = false;
    a.toggleAt = 1e12;
  }
  return g;
}

function hero(g: Game, i = 0, dx = 4): AgentState {
  const a = g.s.agents[i];
  a.online = true;
  a.toggleAt = 1e12;
  a.personality = 'hunter';
  a.xp.combat = xpForLevel(30);
  a.x = g.p.x + dx;
  a.y = g.p.y;
  a.task = { kind: 'gather', until: g.now + 1e6 };
  (a.bonds ??= {}).player = 40;
  g.sim.rt.delete(a.id);
  a.hp = g.sim.stats(a).maxHp;
  return a;
}

const wolf = () => MONSTER['wolf'] ?? Object.values(MONSTER).find((d) => d.zone === 1 && !d.campOnly)!;
function inTrouble(g: Game): Monster {
  const m = g.spawnLoose(wolf(), 3, g.p.x + 1, g.p.y);
  m.target = 'player';
  g.p.hp = g.stats.maxHp * 0.2;
  g.lastHurt = g.now;
  return m;
}

function untilRescue(g: Game, a: AgentState, max = 80) {
  for (let i = 0; i < max && a.task.ref !== RESCUE_REF; i++) {
    g.s.time += 1;
    g.lastHurt = g.now;
    huntersTick(g, 1);
  }
  expect(a.task.ref).toBe(RESCUE_REF);
}

/** A rescue under way, with the rescuer already at the player's side. */
function engagedRescue(g: Game) {
  const a = hero(g);
  const m = inTrouble(g);
  untilRescue(g, a);
  // at the player's side (on their own, walkable tile)
  a.x = g.p.x;
  a.y = g.p.y;
  g.s.time += 1;
  huntersTick(g, 1);
  return { a, m };
}

const deedCount = (a: AgentState) => (a.deeds ?? []).filter((d) => d.text.startsWith('Came to')).length;

// ---------------------------------------------------------------------------------------------------------------
describe('QA20: rescues that end badly', () => {
  it('the player dies mid-rescue: no "saved" credit, no bond, no deed; the rescuer goes back to their chores', () => {
    const g = setup();
    const { a } = engagedRescue(g);
    const bond = a.bonds!.player;
    // a killing blow: playerDie respawns the player in town at full health right away
    g.invuln = 0;
    g.hurtPlayer(1e9, 3, 'a wolf');
    expect(g.p.stats.deaths).toBe(1);
    expect(g.p.hp).toBeGreaterThan(0);
    g.s.time += 1;
    huntersTick(g, 1);
    expect(a.task.ref).toBeUndefined();
    expect(hunterRuntime(g).rescues.size).toBe(0);
    // before the fix the rescue counted as a success (attackers lost their target, player "standing")
    expect(hunterRuntime(g).saved).toBe(0);
    expect(a.bonds!.player).toBe(bond);
    expect(deedCount(a)).toBe(0);
  });

  it('the player reaches town mid-rescue: the rescue ends quietly without credit, and no rescue starts in town', () => {
    const g = setup();
    const { a, m } = engagedRescue(g);
    const bond = a.bonds!.player;
    g.p.x = TOWN_X + 0.5;
    g.p.y = TOWN_Y + 0.5;
    expect(g.world.zoneAt(g.p.x, g.p.y)).toBe(0);
    g.s.time += 1;
    huntersTick(g, 1);
    expect(a.task.ref).toBeUndefined();
    expect(hunterRuntime(g).saved).toBe(0);
    expect(a.bonds!.player).toBe(bond);
    // wounded in town with an attacker beside them: nobody is called
    m.x = g.p.x + 1;
    m.y = g.p.y;
    g.p.hp = g.stats.maxHp * 0.1;
    a.task = { kind: 'gather', until: g.now + 1e6 };
    g.s.time += RESCUE_GAP + 1;
    for (let i = 0; i < 30; i++) {
      g.s.time += 1;
      g.lastHurt = g.now;
      huntersTick(g, 1);
    }
    expect(a.task.ref).toBeUndefined();
  });

  it('the player goes down the Hollow Stair mid-rescue: the rescue ends, nobody is called while below', () => {
    const g = setup();
    const { a } = engagedRescue(g);
    enterDelve(g, 1, 2020);
    expect(g.delve).toBeTruthy();
    for (let i = 0; i < 20; i++) g.update(0.1);
    expect(a.task.ref).toBeUndefined();
    expect(hunterRuntime(g).saved).toBe(0);
    // wounded below: no rescue from the overworld
    a.task = { kind: 'gather', until: g.now + 1e6 };
    g.s.time += RESCUE_GAP + 1;
    for (let i = 0; i < 30; i++) {
      g.s.time += 1;
      g.p.hp = g.stats.maxHp * 0.1;
      g.lastHurt = g.now;
      huntersTick(g, 1);
    }
    expect(a.task.ref).toBeUndefined();
    leaveDelve(g);
    expect(g.delve).toBeNull();
    sane(g);
  });

  it('the rescuer logs off mid-rescue: dropped from the runtime, no credit; logging back in resets the task', () => {
    const g = setup();
    const { a } = engagedRescue(g);
    a.toggleAt = g.now;
    g.sim.update(0.01);
    expect(a.online).toBe(false);
    g.s.time += 1;
    huntersTick(g, 1);
    expect(hunterRuntime(g).rescues.size).toBe(0);
    expect(hunterRuntime(g).saved).toBe(0);
    a.toggleAt = g.now;
    g.sim.update(0.01);
    expect(a.online).toBe(true);
    expect(a.task.ref).toBeUndefined();
    expect(hunterRuntime(g).rescues.size).toBe(0);
  });

  it('a successful rescue still credits the rescuer (the fix only filters bad endings)', () => {
    const g = setup();
    const { a, m } = engagedRescue(g);
    const bond = a.bonds!.player;
    m.dead = true;
    m.hp = 0;
    g.s.time += 1;
    huntersTick(g, 1);
    expect(hunterRuntime(g).saved).toBe(1);
    expect(a.bonds!.player).toBeGreaterThan(bond);
    expect(deedCount(a)).toBe(1);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('QA20: saves and catch-up around rescues', () => {
  it('a save taken mid-rescue loads back identically; the first tick frees the rescuer and the next save is clean', () => {
    const g = setup();
    const { a } = engagedRescue(g);
    const raw = JSON.stringify(g.s);
    const h = new Game(migrate(JSON.parse(raw)), SEED);
    const diff: string[] = [];
    const walk = (x: any, y: any, path: string) => {
      if (diff.length > 5) return;
      if (x && y && typeof x === 'object' && typeof y === 'object') {
        for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk(x[k], y[k], path + '.' + k);
      } else if (JSON.stringify(x) !== JSON.stringify(y)) diff.push(`${path}: ${JSON.stringify(x)?.slice(0, 80)} -> ${JSON.stringify(y)?.slice(0, 80)}`);
    };
    walk(JSON.parse(raw), JSON.parse(JSON.stringify(h.s)), 's');
    expect(diff).toEqual([]);
    expect(JSON.stringify(h.s)).toBe(raw);
    const b = h.s.agents.find((x) => x.id === a.id)!;
    expect(b.task.ref).toBe(RESCUE_REF);
    h.update(0.05);
    // freed (the same tick may already have sent them off on something else, e.g. a stroll to the stockade)
    expect(b.task.ref).not.toBe(RESCUE_REF);
    expect(hunterRuntime(h).rescues.size).toBe(0);
    const again = JSON.stringify(h.s);
    expect(JSON.stringify(new Game(migrate(JSON.parse(again)), SEED).s)).toBe(again);
    sane(h);
  });

  it('an offline catch-up taken mid-rescue leaves every adventurer idle in town and the realm sane', () => {
    const g = setup();
    engagedRescue(g);
    const d0 = drift(g);
    g.sim.catchUp(3 * 3600);
    for (const a of g.s.agents) expect(a.task.ref, a.name).toBeUndefined();
    g.s.time += 1;
    huntersTick(g, 1);
    expect(hunterRuntime(g).rescues.size).toBe(0);
    expect(hunterRuntime(g).saved).toBe(0);
    expect(Math.abs(drift(g) - d0)).toBeLessThan(1e-3);
    sane(g);
  }, 30000);
});

// ---------------------------------------------------------------------------------------------------------------
describe('QA20: rift rallies', () => {
  it('nobody near, nobody online or a quiet realm: the rally answers 0 and touches nobody', () => {
    const g = setup();
    g.s.rift.closesAt = g.now + 480;
    const before = JSON.stringify(g.s.agents.map((a) => a.task));
    expect(riftRally(g, g.p.x, g.p.y, 10, 1)).toBe(0);
    // online and able, but the rift is beyond the rally range
    const a = hero(g, 0, 0);
    for (let k = 0; k < 10; k++) expect(riftRally(g, g.p.x + 100, g.p.y, 10, 1)).toBe(0);
    expect(a.task.kind).toBe('gather');
    // a quiet realm (catch-up) never rallies
    (g.sim as any).quiet = true;
    for (let k = 0; k < 10; k++) expect(riftRally(g, g.p.x, g.p.y, 10, 1)).toBe(0);
    (g.sim as any).quiet = false;
    // far too weak for the rift
    a.x = g.p.x;
    a.y = g.p.y;
    a.xp.combat = 0;
    g.sim.rt.delete(a.id);
    for (let k = 0; k < 10; k++) expect(riftRally(g, g.p.x, g.p.y, 40, 1)).toBe(0);
    expect(a.task.kind).toBe('gather');
    // everyone else untouched
    expect(JSON.stringify(g.s.agents.slice(1).map((x) => x.task))).toBe(JSON.stringify(JSON.parse(before).slice(1)));
  });

  it('a rift opening with nobody online falls back gracefully; its closing frees ralliers', () => {
    const g = setup();
    g.s.rift.active = false;
    g.s.rift.opensAt = g.now;
    g.sim.update(0.01);
    expect(g.s.rift.active).toBe(true);
    expect(Number.isFinite(g.s.rift.closesAt)).toBe(true);
    // a rallied adventurer is freed when the rift collapses
    const a = hero(g);
    a.x = g.s.rift.x;
    a.y = g.s.rift.y;
    a.task = { kind: 'rift', until: g.s.rift.closesAt };
    g.s.time = g.s.rift.closesAt + 1;
    g.sim.update(0.01);
    expect(g.s.rift.active).toBe(false);
    expect(a.task.kind).not.toBe('rift');
    sane(g);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('QA20: long realms', () => {
  it('half an hour with a player hounded in the wilds: no NaN, no negative gold, no stuck rescuers', () => {
    const g = new Game(newGame('Odile', SEED), SEED);
    const c = g.world.camps.find((k) => k.zone === 1)!;
    const t = g.world.randomTileInZone(g.r, 1, { x: c.x, y: c.y, rad: 12 })!;
    const d0 = drift(g);
    let rescues = 0;
    for (let i = 0; i < 1800 * 4; i++) {
      if (i % 400 === 0) {
        // the player keeps wandering back into trouble
        g.p.x = t[0] + 0.5;
        g.p.y = t[1] + 0.5;
        g.invuln = 0;
        const m = g.spawnLoose(wolf(), 3, g.p.x + 1, g.p.y);
        m.target = 'player';
        g.p.hp = Math.max(1, g.stats.maxHp * 0.25);
        g.lastHurt = g.now;
      }
      g.update(0.25);
      const rt = hunterRuntime(g);
      rescues = Math.max(rescues, rt.saved + rt.rescues.size);
      // a rescuer is always tracked by the runtime, and the runtime never holds more than a couple at once
      for (const a of g.s.agents) if (a.task.ref === RESCUE_REF && a.online) expect(rt.rescues.has(a.id), a.name).toBe(true);
      expect(rt.rescues.size).toBeLessThanOrEqual(2);
    }
    for (const a of g.s.agents) if (a.online) expect(Number.isFinite(a.task.until), a.name).toBe(true);
    expect(Math.abs(drift(g) - d0)).toBeLessThan(1e-3);
    sane(g);
  }, 60000);
});

// ---------------------------------------------------------------------------------------------------------------
describe('QA20: knockback helpers', () => {
  it('knockCurve and strike stay finite and at rest on bad input', () => {
    for (const since of [NaN, -1, Infinity, -Infinity]) {
      expect(knockCurve(since, 1)).toEqual([0, false]);
      expect(strike(since)).toBe(0);
    }
    expect(knockCurve(0.1, NaN)).toEqual([0, false]);
    expect(knockCurve(0.1, 0)).toEqual([0, false]);
    // a crit: out, held, back to rest; never past its reach
    let held = false;
    for (let s = 0; s < 1; s += 0.005) {
      const [d, f] = knockCurve(s, 1);
      expect(d).toBeGreaterThanOrEqual(0);
      expect(d).toBeLessThanOrEqual(0.2 + 1e-9);
      held ||= f;
    }
    expect(held).toBe(true);
    expect(knockCurve(1, 1)).toEqual([0, false]);
    expect(knockCurve(0.05, 0.5)[1]).toBe(false); // a normal blow never freezes
  });
});
