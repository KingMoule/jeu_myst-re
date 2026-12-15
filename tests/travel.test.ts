import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { xpForLevel } from '../src/data/skills';
import { Game } from '../src/game/game';
import { activityText } from '../src/game/profile';
import { exportSave, importSave, newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { TRAVEL_REF, travelPurpose, travelRuntime, travelTick, tripOf } from '../src/game/travel';

const SEED = 4404;

function setup() {
  const g = new Game(newGame('Tess', SEED), SEED);
  g.monsters = [];
  g.sim.r = new RNG(11);
  for (const a of g.s.agents) {
    a.online = false;
    a.toggleAt = 1e12;
  }
  return g;
}

function adv(g: Game, i: number, level: number, x: number, y: number, personality: AgentState['personality'] = 'casual'): AgentState {
  const a = g.s.agents[i];
  a.online = true;
  a.toggleAt = 1e12;
  a.quitAt = 1e12;
  a.personality = personality;
  a.xp.combat = xpForLevel(level);
  a.x = x + 0.5;
  a.y = y + 0.5;
  a.task = { kind: 'idle', until: g.now + 1e6 };
  a.bonds = {};
  g.sim.rt.delete(a.id);
  a.hp = g.sim.stats(a).maxHp;
  return a;
}

function tick(g: Game, n: number) {
  for (let i = 0; i < n; i++) {
    g.s.time += 1;
    travelTick(g, 1);
  }
}

/** A leader and a friend standing in town; the leader sets out for a far hunting ground. */
function party() {
  const g = setup();
  const t = g.world.randomTileInZone(new RNG(3), 0)!;
  const lead = adv(g, 0, 30, t[0], t[1]);
  const pal = adv(g, 1, 30, t[0], t[1]);
  lead.bonds = { [pal.id]: 40 };
  pal.bonds = { [lead.id]: 40 };
  const rt = travelRuntime(g);
  rt.r.chance = () => true; // always willing, for the test
  const far = g.world.spawners.filter((s) => g.world.zoneAt(s.x, s.y) === 2).sort((a, b) => Math.hypot(a.x - t[0], a.y - t[1]) - Math.hypot(b.x - t[0], b.y - t[1]))[0];
  lead.task = { kind: 'fight', until: g.now + 600 };
  expect(g.sim.walk(lead, far.x, far.y)).toBe(true);
  expect(g.sim.rt.get(lead.id)!.path.length).toBeGreaterThan(16);
  return { g, lead, pal, rt };
}

describe('Adventurers travel with a purpose', () => {
  it('a long walk into another zone gets a purpose, and a nearby friend sets off with them', () => {
    const { g, lead, pal, rt } = party();
    tick(g, 2);
    const trip = tripOf(g, lead.id)!;
    expect(trip).toBeTruthy();
    expect(trip.crew).toEqual([pal.id]);
    expect(travelPurpose(g, lead.id)).toMatch(/^Heading to .+ to hunt .+ with /);
    expect(activityText(g, lead)).toBe(travelPurpose(g, lead.id));
    expect(pal.task.ref).toBe(TRAVEL_REF);
    expect(pal.task.kind).toBe('fight');
    expect(activityText(g, pal)).toContain(lead.name);
    expect(g.sim.rt.get(pal.id)!.path.length || tripOf(g, pal.id)!.hold!.length).toBeGreaterThan(10);
    expect(rt.groups).toBe(1);
    // they walk as a loose column: the companion never runs far ahead
    for (let i = 0; i < 200; i++) {
      g.s.time += 0.1;
      g.update(0.1);
      if (!tripOf(g, lead.id)) break;
      lead.hp = g.sim.stats(lead).maxHp;
      pal.hp = g.sim.stats(pal).maxHp;
    }
    expect(Number.isFinite(pal.x)).toBe(true);
    if (tripOf(g, pal.id)) expect(Math.hypot(pal.x - lead.x, pal.y - lead.y)).toBeLessThan(12);
  });

  it('arriving together warms the bond and is remembered; the purpose clears', () => {
    const { g, lead, pal, rt } = party();
    tick(g, 2);
    const trip = tripOf(g, lead.id)!;
    const before = pal.bonds![lead.id];
    lead.x = trip.dx + 0.5;
    lead.y = trip.dy + 0.5;
    g.sim.rt.get(lead.id)!.path = [];
    tick(g, 1);
    expect(travelPurpose(g, lead.id)).toBeNull();
    expect(travelPurpose(g, pal.id)).toBeNull();
    expect(pal.task.ref).toBeUndefined();
    expect(pal.bonds![lead.id]).toBeGreaterThan(before);
    expect(rt.arrived).toBe(1);
    expect(lead.deeds!.at(-1)!.text).toContain(pal.name);
    expect(pal.deeds!.at(-1)!.text).toContain('Travelled to');
  });

  it('changing their mind ends the trip and frees the companions', () => {
    const { g, lead, pal, rt } = party();
    tick(g, 2);
    expect(pal.task.ref).toBe(TRAVEL_REF);
    lead.task = { kind: 'craft', until: g.now + 100 };
    tick(g, 1);
    expect(rt.trips.size).toBe(0);
    expect(pal.task.ref).toBeUndefined();
    expect(rt.arrived).toBe(0);
  });

  it('rivals and strangers do not come along', () => {
    const { g, lead, pal, rt } = party();
    pal.bonds = { [lead.id]: -50 };
    tick(g, 2);
    expect(tripOf(g, lead.id)).toBeTruthy();
    expect(tripOf(g, lead.id)!.crew).toBeUndefined();
    expect(pal.task.ref).toBeUndefined();
    expect(rt.groups).toBe(0);
  });

  it('a save made mid-trip loads cleanly and the companion goes back to their own chores', () => {
    const { g, lead, pal } = party();
    tick(g, 2);
    expect(pal.task.ref).toBe(TRAVEL_REF);
    const s = importSave(exportSave(g.s));
    const g2 = new Game(s, SEED);
    const p2 = g2.s.agents.find((a) => a.id === pal.id)!;
    travelTick(g2, 1);
    expect(p2.task.ref).toBeUndefined();
    expect(tripOf(g2, lead.id)).toBeUndefined();
    for (let i = 0; i < 50; i++) g2.update(0.1);
    expect(Number.isFinite(p2.x)).toBe(true);
  });

  it('offline catch-up counts escorts and aid coarsely, with bonds and deeds', () => {
    const g = new Game(newGame('Tess', SEED), SEED);
    const rt = travelRuntime(g);
    g.sim.catchUp(6 * 3600);
    expect(rt.coarseEscorts + rt.coarseAids).toBeGreaterThan(5);
    // modest: about one of each per 15 minutes at most
    expect(rt.coarseEscorts).toBeLessThanOrEqual(30);
    expect(rt.coarseAids).toBeLessThanOrEqual(30);
    const deeds = g.s.agents.flatMap((a) => a.deeds ?? []).map((d) => d.text);
    expect(deeds.some((t) => /^Walked .+ out into /.test(t) || /aid in /.test(t))).toBe(true);
    for (const a of g.s.agents) for (const v of Object.values(a.bonds ?? {})) expect(Number.isFinite(v)).toBe(true);
  });

  it('runs headless with many adventurers without errors', () => {
    const g = setup();
    for (let i = 0; i < 30; i++) adv(g, i, 3 + i * 2, 100 + (i % 6), 100 + Math.floor(i / 6), i % 2 ? 'hunter' : 'casual');
    const t = g.world.randomTileInZone(new RNG(5), 0)!;
    for (const a of g.s.agents.slice(0, 30)) (a.x = t[0] + 0.5), (a.y = t[1] + 0.5);
    for (let i = 0; i < 1500; i++) g.update(0.1);
    for (const a of g.s.agents) {
      expect(Number.isFinite(a.hp)).toBe(true);
      expect(Number.isFinite(a.x)).toBe(true);
    }
  });
});
