import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { Game } from '../src/game/game';
import { WORLD_SEED, exportSave, newGame } from '../src/game/save';
import { DAWN, campRuntime, campSites, pitchCamp, seatPos, type RoadCamp } from '../src/game/roadcamps';
import { RUMOUR_ACTIVE, RUMOUR_CROWD, RUMOUR_REF, TRADE_AFTER, campTrade, followRumour, gatherTales, rumourAct, rumourRuntime, rumourWalkers } from '../src/game/camptales';
import { travelPurpose } from '../src/game/travel';
import { xpForLevel } from '../src/data/skills';
import { DAY_CYCLE_MS } from '../src/render/daylight';
import type { AgentState } from '../src/game/state';

const BASE = 1_797_000_000_000 - (1_797_000_000_000 % DAY_CYCLE_MS);
const at = (phase: number) => BASE + phase * DAY_CYCLE_MS;

function game() {
  const g = new Game(newGame('Tester', WORLD_SEED), WORLD_SEED);
  const clock = { ms: at(0.63) };
  g.wallClock = () => clock.ms;
  g.s.time = 5000;
  return { g, clock };
}

function isolate(g: Game, n: number): AgentState[] {
  const keep = g.s.agents.slice(0, n);
  for (const a of g.s.agents) {
    a.toggleAt = g.now + 1e9;
    a.quitAt = Infinity;
    a.online = keep.includes(a);
    a.deeds = [];
  }
  g.s.nextAgentAt = Infinity;
  for (const a of keep) {
    (g.sim as any).runtime(a);
    a.xp.combat = xpForLevel(30);
    (g.sim as any).restat(a);
    a.hp = g.sim.stats(a).maxHp;
    a.task = { kind: 'idle', until: g.now + 1e6 };
    a.bag = {};
    const art = g.sim.rt.get(a.id)!;
    art.path = [];
    art.target = null;
  }
  g.monsters.length = 0;
  for (const sp of g.world.spawners) sp.nextAt = Infinity;
  g.s.rift.opensAt = Infinity;
  g.s.rift.active = false;
  return keep;
}

function staged(g: Game, i: number, members: AgentState[]): RoadCamp {
  const c = pitchCamp(g, i, members, true)!;
  for (const a of members) [a.x, a.y] = seatPos(c, c.seats.get(a.id)!);
  c.lit = g.now;
  c.raidAt = Infinity;
  return c;
}

const run = (g: Game, seconds: number, fps = 10) => {
  for (let i = 0; i < seconds * fps; i++) g.update(1 / fps);
};

/** Open a rift on walkable ground some way from the camp, in the camp's zone. */
function riftNear(g: Game, c: RoadCamp) {
  let t: [number, number] | null = null;
  for (let k = 0; k < 16 && !t; k++) {
    const a = (k / 16) * Math.PI * 2;
    t = g.world.randomTileInZone(new RNG(7 + k), c.zone, { x: Math.floor(c.x + Math.cos(a) * 18), y: Math.floor(c.y + Math.sin(a) * 18), rad: 3 });
    if (t && !g.world.findPath(c.x, c.y, t[0], t[1], 6000)) t = null;
  }
  if (!t) throw new Error('no rift spot');
  Object.assign(g.s.rift, { active: true, x: t[0] + 0.5, y: t[1] + 0.5, zone: c.zone, bossName: 'Vexmaw', level: 1, opensAt: g.now - 5, closesAt: g.now + 5000 });
  (g.sim as any).riftBoss = g.spawnBoss(t[0] + 0.5, t[1] + 0.5, 1, 'Vexmaw', '#a040c0', '#ff80ff');
  return t;
}

describe('Adventurers × map 4: tales that send adventurers', () => {
  it('at dawn, campers who heard of a rift set off to see it, visibly, and arrive', () => {
    const { g, clock } = game();
    const on = isolate(g, 4);
    const c = staged(g, 0, on);
    riftNear(g, c);
    c.tale = gatherTales(g, c.x, c.y).find((t) => t.kind === 'rift');
    expect(c.tale).toBeTruthy();
    rumourRuntime(g).r.chance = () => true;
    const before = exportSave(g.s).length;
    expect(before).toBeGreaterThan(0);
    clock.ms = at(DAWN + 0.01);
    run(g, 2);
    expect(campRuntime(g).struck).toBe(1);
    const went = on.filter((a) => a.task.ref === RUMOUR_REF);
    expect(went.length).toBeGreaterThan(0);
    expect(rumourWalkers(g)).toBe(went.length);
    for (const a of went) expect(travelPurpose(g, a.id)).toMatch(/^Following a fireside rumour to a rift in /);
    // they walk there and find it still open
    run(g, 90);
    expect(g.chat.some((m) => went.some((a) => a.name === m.from) && /a rift/i.test(m.text))).toBe(true);
    expect(rumourRuntime(g).arrived).toBeGreaterThan(0);
    const arrived = went.filter((a) => (a.deeds ?? []).some((d) => d.text.startsWith('Followed a fireside rumour to a rift')));
    expect(arrived.length).toBeGreaterThan(0);
    expect(rumourWalkers(g)).toBeLessThan(went.length);
  });

  it('no rumour, no walk; a rift gone before dawn sends nobody', () => {
    const { g } = game();
    const on = isolate(g, 3);
    const c = staged(g, 0, on);
    riftNear(g, c);
    c.tale = gatherTales(g, c.x, c.y).find((t) => t.kind === 'rift');
    g.s.rift.active = false;
    rumourRuntime(g).r.chance = () => true;
    // (no other news; a quiet-night spot may still draw someone, but never toward the closed rift)
    followRumour(g, c, on);
    for (const a of on) if (a.task.ref === RUMOUR_REF) expect(travelPurpose(g, a.id)).not.toContain('a rift');
  });

  it('a crowd per rumour and the realm-wide count are capped', () => {
    const { g } = game();
    const on = isolate(g, 14);
    const c = staged(g, 0, on.slice(0, 4));
    riftNear(g, c);
    c.tale = gatherTales(g, c.x, c.y).find((t) => t.kind === 'rift')!;
    const rt = rumourRuntime(g);
    rt.r.chance = () => true;
    rt.crowd.set(c.tale.key, RUMOUR_CROWD - 1);
    expect(followRumour(g, c, on.slice(0, 4))).toBe(1);
    // realm-wide: fill the walkers up to the cap with others already on a rumour walk
    rt.crowd.clear();
    const busy = on.slice(4, 4 + RUMOUR_ACTIVE);
    rt.walkers.clear();
    for (const a of busy) {
      a.task = { kind: 'idle', ref: RUMOUR_REF, until: g.now + 900, tx: Math.floor(a.x), ty: Math.floor(a.y) };
      rt.walkers.set(a.id, { key: 'x', kind: 'place', label: 'x', zone: 'x' });
    }
    expect(followRumour(g, c, on.slice(0, 4))).toBe(0);
    // ...until they go on to something else
    for (const a of busy) a.task = { kind: 'idle', until: 0 };
    expect(followRumour(g, c, on.slice(0, 4))).toBeGreaterThan(0);
  });

  it('a price spike sends campers who carry the good back to sell it', () => {
    const { g } = game();
    const on = isolate(g, 3);
    const c = staged(g, 0, on);
    const snap = (t: number, p: number) => ({ t, supply: 0, faucet: 0, sink: 0, index: 1, prices: { log_pine: p, ore_copper: 5 } });
    g.s.history = { snaps: [snap(1, 4), snap(2, 4), snap(3, 5), snap(4, 9)], nextAt: 0, lastIn: 0, lastOut: 0 };
    on[0].bag.log_pine = 6;
    on[1].bag.log_pine = 1;
    c.tale = gatherTales(g, c.x, c.y).find((t) => t.kind === 'market');
    rumourRuntime(g).r.chance = () => true;
    expect(followRumour(g, c, on)).toBe(1);
    expect(on[0].task.kind).toBe('trade');
    expect(on[1].task.kind).not.toBe('trade');
  });

  it('a walker whose runtime is gone (a reload) goes back to their own chores', () => {
    const { g } = game();
    const [a] = isolate(g, 1);
    a.task = { kind: 'idle', ref: RUMOUR_REF, until: g.now + 500, tx: 10, ty: 10 };
    rumourAct(g, a);
    expect(a.task.ref).toBeUndefined();
  });
});

describe('Adventurers × map 4: trading at the fire', () => {
  it('two campers strike a bargain at the middle of their beliefs; gold only changes hands', () => {
    const { g } = game();
    const [s, b] = isolate(g, 2);
    s.bag = { ore_copper: 10 };
    s.beliefs.ore_copper = 5;
    b.beliefs.ore_copper = 10;
    b.gold = 1000;
    s.gold = 50;
    const c = staged(g, 0, [s, b]);
    rumourRuntime(g).r.chance = () => true;
    const gold = s.gold + b.gold;
    run(g, TRADE_AFTER + 2);
    expect(c.traded).toBe(true);
    expect(rumourRuntime(g).trades).toBe(1);
    expect(s.bag.ore_copper).toBe(5);
    expect(b.bag.ore_copper).toBe(5);
    expect(s.gold).toBe(50 + 5 * 8);
    expect(s.gold + b.gold).toBeCloseTo(gold, 0); // (the buyer may eat a copper's worth on the bedroll)
    // beliefs learn from the deal (the buyer a little lower, the seller a little higher)
    expect(b.beliefs.ore_copper).toBeLessThan(10);
    expect(s.beliefs.ore_copper).toBeGreaterThan(5);
    // once per camp
    run(g, 5);
    expect(rumourRuntime(g).trades).toBe(1);
  });

  it('no deal when beliefs agree, the purse is empty, or the realm is quiet', () => {
    const { g } = game();
    const [s, b] = isolate(g, 2);
    s.bag = { ore_copper: 10 };
    s.beliefs.ore_copper = 9;
    b.beliefs.ore_copper = 10;
    b.gold = 1000;
    rumourRuntime(g).r.chance = () => true;
    expect(campTrade(g, [s, b])).toBeNull();
    b.beliefs.ore_copper = 20;
    b.gold = 3;
    expect(campTrade(g, [s, b])).toBeNull();
    b.gold = 1000;
    (g.sim as any).quiet = true;
    expect(campTrade(g, [s, b])).toBeNull();
    (g.sim as any).quiet = false;
    expect(campTrade(g, [s, b])?.q).toBe(5);
    expect(campSites(g.world).length).toBeGreaterThan(0);
  });
});
