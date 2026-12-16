import { afterEach, describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, exportSave, importSave, newGame } from '../src/game/save';
import { T, TOWN_R, TOWN_X, TOWN_Y, World } from '../src/game/world';
import {
  BOND_MEAL,
  BOND_ROAD,
  CAMP_MAX,
  CAMP_REST_MUL,
  CHANCE,
  COARSE_CAMP_EVERY,
  COLD_FOR,
  DAWN,
  PITCH_FROM,
  PITCH_UNTIL,
  ROADCAMP_REF,
  SEATS,
  SETTLE,
  SITE_SPACING,
  campNight,
  campPose,
  campRestMul,
  campRuntime,
  campSites,
  coldRings,
  pitchCamp,
  pitchTime,
  roadCampCoarse,
  roadCampDoing,
  roadCampTick,
  roadCamps,
  seatPos,
  walkRoad,
  type RoadCamp,
} from '../src/game/roadcamps';
import { OUTPOST_REF, REST_MUL, STAY_LEVEL, outpostRoute, outpostRuntime, outpostSimTick } from '../src/game/outpost';
import { AID_REF } from '../src/game/allies';
import { travelRuntime } from '../src/game/travel';
import { adjustBond, affinity } from '../src/game/bonds';
import { activityText } from '../src/game/profile';
import { countMat } from '../src/game/inventory';
import { xpForLevel } from '../src/data/skills';
import { MONSTER } from '../src/data/monsters';
import { CAMP_LINES, CROFT_ROAD, STOCKADE_ROAD } from '../src/data/roadcamps';
import { DAY_CYCLE_MS, dayPhase } from '../src/render/daylight';
import { LIE_ROWS, SIT_ROWS, campfireRows, ringRows } from '../src/render/roadcamps';
import type { AgentState } from '../src/game/state';

const SEEDS = [WORLD_SEED, 4242, 3141, 7, 123456, 31337];
/** Wall-clock times (ms) at a given phase of the day (render/daylight.ts). */
const BASE = 1_797_000_000_000 - (1_797_000_000_000 % DAY_CYCLE_MS);
const at = (phase: number) => BASE + phase * DAY_CYCLE_MS;
const DUSK = at(0.63);
const NOON = at(0.3);
const DEFAULTS = { ...CHANCE };
afterEach(() => Object.assign(CHANCE, DEFAULTS));

function game(clock: { ms: number }, seed = WORLD_SEED) {
  const g = new Game(newGame('Tester', seed), seed);
  g.wallClock = () => clock.ms;
  g.s.time = 100; // a fire lit at 0 reads as unlit
  return g;
}

/** The first `n` adventurers, online for good (their sim runtime made). */
function pick(g: Game, n: number): AgentState[] {
  const out = g.s.agents.slice(0, n);
  for (const a of out) {
    a.online = true;
    a.toggleAt = g.now + 1e9;
    a.quitAt = Infinity;
    (g.sim as any).runtime(a);
  }
  return out;
}

/** Only these adventurers stay in the realm (online, strong enough), nothing respawns and no monster roams. */
function isolate(g: Game, keep: AgentState[], level = 30) {
  for (const a of g.s.agents) {
    a.toggleAt = g.now + 1e9;
    a.online = keep.includes(a);
  }
  g.s.nextAgentAt = Infinity;
  for (const a of keep) {
    a.xp.combat = xpForLevel(level);
    (g.sim as any).restat(a);
    a.hp = g.sim.stats(a).maxHp;
    a.task = { kind: 'idle', until: g.now + 1e6 };
    const art = g.sim.rt.get(a.id)!;
    art.path = [];
    art.target = null;
  }
  g.monsters.length = 0;
  for (const sp of g.world.spawners) sp.nextAt = Infinity;
  g.s.rift.opensAt = Infinity;
}

/** A lit camp at site `i`, its members on their bedrolls. */
function staged(g: Game, i: number, members: AgentState[]): RoadCamp {
  const c = pitchCamp(g, i, members, true)!;
  for (const a of members) [a.x, a.y] = seatPos(c, c.seats.get(a.id)!);
  c.lit = g.now;
  c.raidAt = Infinity;
  return c;
}

const run = (g: Game, seconds: number, until?: () => boolean, fps = 20) => {
  for (let i = 0; i < seconds * fps; i++) {
    g.update(1 / fps);
    if (until?.()) return true;
  }
  return false;
};

describe('Adventurers × map 2: campsites', () => {
  for (const seed of SEEDS) {
    it(`seed ${seed}: campsites beside the roads, on open ground, clear of settlements, camps, places and haunts`, () => {
      const w = new World(seed);
      const all = campSites(w);
      // (the croft camp by the croft lane keeps rules of its own: tests/croftlane.test.ts)
      const sites = all.filter((s) => s.road !== CROFT_ROAD);
      expect(sites.length).toBeGreaterThanOrEqual(10);
      const near = (x: number, y: number, bx: number, by: number, bw: number, bh: number, m: number) => x >= bx - m && x < bx + bw + m && y >= by - m && y < by + bh + m;
      for (const s of sites) {
        const at = `${s.x},${s.y}`;
        expect(s.zone, at).toBeGreaterThanOrEqual(1);
        expect(w.zoneAt(s.x, s.y)).toBe(s.zone);
        expect(w.reach[w.idx(s.x, s.y)], at).toBe(1);
        // the fire's 3x3: open, walkable, off the road
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            expect(w.walkable(s.x + dx, s.y + dy), at).toBe(true);
            expect([T.ROAD, T.BRIDGE, T.ICE]).not.toContain(w.tile(s.x + dx, s.y + dy));
          }
        // the bedrolls lie on walkable ground
        for (let k = 0; k < SEATS.length; k++) {
          const [sx, sy] = seatPos({ x: s.x + 0.5, y: s.y + 0.5 }, k);
          expect(w.walkable(Math.floor(sx), Math.floor(sy)), `${at} seat ${k}`).toBe(true);
        }
        // a road close by
        let road = false;
        for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) if ([T.ROAD, T.BRIDGE].includes(w.tile(s.x + dx, s.y + dy))) road = true;
        expect(road, at).toBe(true);
        expect(Math.hypot(s.x - TOWN_X, s.y - TOWN_Y)).toBeGreaterThanOrEqual(TOWN_R + 9);
        for (const o of sites) if (o !== s) expect(Math.hypot(o.x - s.x, o.y - s.y)).toBeGreaterThanOrEqual(SITE_SPACING);
        for (const sp of w.spawners) expect(Math.hypot(sp.x - s.x, sp.y - s.y), `${at} spawner`).toBeGreaterThanOrEqual(w.zoneAt(sp.x, sp.y) === s.zone ? 5 : 10);
        for (const c of w.camps) expect(Math.hypot(c.x - s.x, c.y - s.y)).toBeGreaterThanOrEqual(12);
        for (const p of w.places) expect(Math.hypot(p.x - s.x, p.y - s.y)).toBeGreaterThanOrEqual(8);
        for (const p of [...w.rings, ...w.ruins]) expect(Math.hypot(p.x - s.x, p.y - s.y)).toBeGreaterThanOrEqual(7);
        const o = w.outpost!;
        expect(near(s.x, s.y, o.bx, o.by, o.w, o.h, 6)).toBe(false);
        if (w.croft) expect(near(s.x, s.y, w.croft.bx, w.croft.by, w.croft.w, w.croft.h, 6)).toBe(false);
        for (const st of w.stations) expect(near(s.x, s.y, st.bx, st.by, st.w, st.h, 6), `${at} ${st.id}`).toBe(false);
        for (const n of w.nodes) expect(Math.max(Math.abs(n.x - s.x), Math.abs(n.y - s.y))).toBeGreaterThanOrEqual(2);
        for (const d of w.decor) if (Math.abs(d.x - s.x) <= 1 && d.y - s.y >= -1 && d.y - s.y <= 0) throw new Error(`${d.kind} on the bedrolls at ${at}`);
        expect(s.road.startsWith('the ')).toBe(true);
      }
      // deterministic, and the same for every copy of the world
      expect(JSON.stringify(campSites(new World(seed)))).toBe(JSON.stringify(all));
    });
  }

  it('the live realm has a campsite on the stockade road, named for it', () => {
    const w = new World(WORLD_SEED);
    const route = outpostRoute(w)!;
    const s = campSites(w).find((x) => x.road === STOCKADE_ROAD)!;
    expect(s).toBeTruthy();
    expect(route.path.some(([x, y]) => Math.max(Math.abs(x - s.x), Math.abs(y - s.y)) <= 4)).toBe(true);
  });

  it('night follows the wall-clock day: pitched from dusk until late, struck at dawn', () => {
    expect(campNight(at(0.3))).toBe(false);
    expect(campNight(at(PITCH_FROM + 0.01))).toBe(true);
    expect(pitchTime(at(PITCH_FROM + 0.01))).toBe(true);
    expect(pitchTime(at(PITCH_UNTIL + 0.01))).toBe(false);
    expect(campNight(at(PITCH_UNTIL + 0.01))).toBe(true);
    expect(campNight(at(DAWN + 0.01))).toBe(false);
    expect(dayPhase(DUSK)).toBeCloseTo(0.63, 5);
  });
});

describe('Adventurers × map 2: a night on the road', () => {
  it('a walker on the stockade road stops at dusk, lights a fire, sleeps, and walks on at dawn leaving a cold ring', () => {
    const clock = { ms: DUSK };
    const g = game(clock);
    const sites = campSites(g.world);
    const i = sites.findIndex((s) => s.road === STOCKADE_ROAD);
    const s = sites[i];
    const [a] = pick(g, 1);
    isolate(g, [a]);
    // on the road out, a few steps from the campsite
    const route = outpostRoute(g.world)!;
    let best = route.path[0];
    for (const p of route.path) if (Math.hypot(p[0] - s.x, p[1] - s.y) < Math.hypot(best[0] - s.x, best[1] - s.y)) best = p;
    a.x = best[0] + 0.5;
    a.y = best[1] + 0.5;
    const o = g.world.outpost!;
    outpostRuntime(g).stays.set(a.id, { phase: 'out', base: 0 });
    a.task = { kind: 'idle', ref: OUTPOST_REF, until: g.now + 900, tx: o.fx, ty: o.fy };
    expect(walkRoad(g, a, false)).toBe(true);
    CHANCE.solo = 1;
    expect(run(g, 5, () => roadCamps(g).length > 0)).toBe(true);
    const c = roadCamps(g)[0];
    expect(c.site).toBe(i);
    expect(c.members).toEqual([a.id]);
    expect(a.task).toMatchObject({ kind: 'idle', ref: ROADCAMP_REF, tx: i });
    expect(activityText(g, a)).toBe(`Making camp on ${STOCKADE_ROAD}`);
    // they reach their bedroll: the fire is lit and they sit by it
    expect(run(g, 30, () => !!campPose(g, a))).toBe(true);
    expect(c.lit).toBeGreaterThan(0);
    expect(campPose(g, a)!.kind).toBe('sit');
    expect(activityText(g, a)).toBe(`Camping on ${STOCKADE_ROAD}`);
    // the night goes on: their task never runs out while the fire burns
    run(g, SETTLE + 5);
    expect(a.task.ref).toBe(ROADCAMP_REF);
    // dawn: the fire goes out, a cold ring stays, and they walk on to the stockade along the road
    clock.ms = at(DAWN + 0.01);
    run(g, 1.5);
    expect(roadCamps(g).length).toBe(0);
    expect(coldRings(g).map((r) => r.site)).toEqual([s]);
    expect(a.task.ref).toBe(OUTPOST_REF);
    expect(outpostRuntime(g).stays.get(a.id)?.phase).toBe('out');
    const path = g.sim.rt.get(a.id)!.path;
    expect(path[path.length - 1]).toEqual(route.path[route.path.length - 1]);
    expect(a.deeds?.some((d) => d.text === `Camped alone on ${STOCKADE_ROAD}.`)).toBe(true);
    expect(campRuntime(g).struck).toBe(1);
    // the ring fades after a while
    g.s.time += COLD_FOR + 1;
    run(g, 1.1);
    expect(coldRings(g)).toEqual([]);
  });

  it('companions sleep around the fire (the first keeps watch), others passing by join a burning fire, up to four', () => {
    const clock = { ms: DUSK };
    const g = game(clock);
    const on = pick(g, 6);
    isolate(g, on);
    const site = campSites(g.world)[0];
    const c = staged(g, 0, on.slice(0, 3));
    g.s.time += SETTLE + 1;
    const poses = on.slice(0, 3).map((a) => campPose(g, a)?.kind);
    expect(poses).toEqual(['sit', 'sit', 'lie']);
    expect(roadCampDoing(g, on[2])).toContain('Asleep by a fire on');
    // feet to the fire: those east of it face west
    const east = on.slice(0, 3).find((a) => a.x > c.x)!;
    expect(campPose(g, east)!.face).toBe(-1);
    // two more walk by on a trip: only one fits
    CHANCE.join = 1;
    const rt = campRuntime(g);
    for (const b of on.slice(3, 5)) {
      b.x = site.x + 4.5;
      b.y = site.y + 0.5;
      b.task = { kind: 'fight', until: g.now + 900 };
      g.sim.rt.get(b.id)!.path = Array.from({ length: 20 }, (_, k) => [site.x + 5 + k, site.y] as [number, number]);
    }
    // a lone trip of their own (travel.ts) under way
    const trips = travelRuntime(g).trips;
    trips.set(on[3].id, { zone: site.zone, zoneName: 'x', what: '', text: 'x', kind: 'fight', ref: undefined, since: g.now, dx: site.x + 25, dy: site.y });
    roadCampTick(g, 1);
    expect(c.members.length).toBe(4);
    expect(c.members).toContain(on[3].id);
    expect(rt.joined).toBe(1);
    expect(trips.has(on[3].id)).toBe(false);
    expect(c.members.length).toBeLessThanOrEqual(CAMP_MAX);
  });

  it('a hunting party out in the wilds at dusk may make camp together', () => {
    const clock = { ms: DUSK };
    const g = game(clock);
    const on = pick(g, 3);
    isolate(g, on);
    const site = campSites(g.world)[2];
    on.forEach((a, k) => ((a.x = site.x + 3 + k * 0.5), (a.y = site.y + 2.5), (a.task = { kind: 'fight', until: g.now + 900 })));
    const p = g.sim.parties.form(on)!;
    expect(p).toBeTruthy();
    p.focus = null;
    p.goal = 'hunt';
    CHANCE.party = 1;
    roadCampTick(g, 1);
    const c = roadCamps(g)[0];
    expect(c?.site).toBe(2);
    expect(c.members.sort()).toEqual(on.map((a) => a.id).sort());
    expect(g.sim.parties.partyOf(on[0].id)).toBeNull();
    expect(run(g, 20, () => on.every((a) => !!campPose(g, a)))).toBe(true);
  });

  it('by day, and late in the night, nobody makes camp', () => {
    for (const ms of [NOON, at(PITCH_UNTIL + 0.02)]) {
      const clock = { ms };
      const g = game(clock);
      const on = pick(g, 3);
      isolate(g, on);
      const site = campSites(g.world)[2];
      on.forEach((a, k) => ((a.x = site.x + 3 + k * 0.5), (a.y = site.y + 2.5), (a.task = { kind: 'fight', until: g.now + 900 })));
      g.sim.parties.form(on);
      CHANCE.party = 1;
      roadCampTick(g, 1);
      expect(roadCamps(g).length).toBe(0);
    }
  });
});

describe('Adventurers × map 2: walking the stockade road together', () => {
  it('friends idling in town go along with someone setting off, keep together on the road and part at the gate', () => {
    const clock = { ms: NOON };
    const g = game(clock);
    const on = pick(g, 3);
    isolate(g, on, STAY_LEVEL + 4);
    for (const a of on) {
      a.x = TOWN_X + 0.5;
      a.y = TOWN_Y + 0.5;
      for (const b of on) if (b !== a) adjustBond(a, b.id, 40);
    }
    const before = new Map(on.map((a) => [a.id, on.filter((b) => b !== a).map((b) => affinity(a, b.id))]));
    const ort = outpostRuntime(g);
    ort.nextSendAt = 0;
    outpostSimTick(g);
    expect(ort.sent).toBe(1);
    const lead = on.find((a) => a.task.ref === OUTPOST_REF)!;
    CHANCE.walk = 1;
    roadCampTick(g, 1);
    const rt = campRuntime(g);
    expect(rt.groupsFormed).toBe(1);
    expect(ort.sent).toBe(3);
    const crew = on.filter((a) => a !== lead);
    for (const c of crew) {
      expect(c.task.ref).toBe(OUTPOST_REF);
      expect(ort.stays.get(c.id)?.phase).toBe('out');
      expect(activityText(g, c)).toContain(`with ${lead.name}`);
    }
    expect(activityText(g, lead)).toContain(' and ');
    // the column: nobody runs far ahead of the leader, nobody is left far behind
    let worst = 0;
    const arrived = run(
      g,
      240,
      () => {
        ort.nextSendAt = g.now + 999;
        for (const c of crew) if (g.sim.rt.get(lead.id)!.path.length > 3) worst = Math.max(worst, Math.hypot(c.x - lead.x, c.y - lead.y));
        return rt.groupsArrived > 0;
      },
      10,
    );
    expect(arrived).toBe(true);
    expect(g.world.inOutpost(lead.x, lead.y)).toBe(true);
    expect(worst).toBeLessThan(12);
    expect(rt.groups.size).toBe(0);
    for (const c of crew) {
      expect(affinity(c, lead.id)).toBeGreaterThanOrEqual(before.get(c.id)![on.filter((b) => b !== c).indexOf(lead)] + BOND_ROAD);
      expect(c.deeds?.some((d) => d.text.includes(`with ${lead.name}`))).toBe(true);
    }
    expect(lead.deeds?.some((d) => d.text.startsWith('Led '))).toBe(true);
  });

  it('a guest heading home from the stockade takes friends based there along', () => {
    const clock = { ms: NOON };
    const g = game(clock);
    const on = pick(g, 2);
    isolate(g, on, STAY_LEVEL + 4);
    const o = g.world.outpost!;
    const ort = outpostRuntime(g);
    for (const a of on) {
      a.x = o.fx + 0.5;
      a.y = o.fy + 2.5;
      ort.stays.set(a.id, { phase: 'rest', base: g.now + 999 });
      for (const b of on) if (b !== a) adjustBond(a, b.id, 40);
    }
    const [lead, mate] = on;
    expect(walkRoad(g, lead, true)).toBe(true);
    ort.stays.get(lead.id)!.phase = 'home';
    lead.task = { kind: 'idle', ref: OUTPOST_REF, until: g.now + 600 };
    CHANCE.walk = 1;
    roadCampTick(g, 1);
    expect(ort.stays.get(mate.id)?.phase).toBe('home');
    expect(mate.task.ref).toBe(OUTPOST_REF);
    expect(activityText(g, mate)).toContain('On the road home from');
    expect(run(g, 240, () => campRuntime(g).groupsArrived > 0, 10)).toBe(true);
    expect(g.world.inTown(lead.x, lead.y)).toBe(true);
  });
});

describe('Adventurers × map 2: the player at the fire', () => {
  it('resting by a lit road camp heals faster than in the open, slower than by the stockade watchfire', () => {
    const clock = { ms: DUSK };
    const g = game(clock);
    const on = pick(g, 2);
    isolate(g, on);
    const c = staged(g, 0, on);
    expect(CAMP_REST_MUL).toBeGreaterThan(1);
    expect(CAMP_REST_MUL).toBeLessThan(REST_MUL);
    g.p.x = c.x;
    g.p.y = c.y + 1;
    expect(campRestMul(g)).toBe(CAMP_REST_MUL);
    g.lastHurt = -99;
    const max = g.stats.maxHp;
    g.p.hp = 1;
    run(g, 1);
    const atFire = g.p.hp - 1;
    g.p.x = c.x + 8;
    expect(campRestMul(g)).toBe(1);
    g.p.hp = 1;
    run(g, 1);
    const open = g.p.hp - 1;
    expect(atFire).toBeGreaterThan(open * 1.3);
    expect(g.p.hp).toBeLessThanOrEqual(max);
    // an unlit camp gives nothing
    g.p.x = c.x;
    c.lit = 0;
    expect(campRestMul(g)).toBe(1);
  });

  it('a camper who knows the player greets them by name, and one shares a cooked meal from their own bag', () => {
    const clock = { ms: DUSK };
    const g = game(clock);
    const on = pick(g, 2);
    isolate(g, on);
    const [friend, stranger] = on;
    adjustBond(friend, 'player', 20);
    friend.bag = { food_trout: 3, ore_copper: 4 };
    stranger.bag = { food_minnow: 9 };
    const c = staged(g, 0, on);
    const warm = affinity(friend, 'player');
    g.p.x = c.x;
    g.p.y = c.y + 1.2;
    g.lastHurt = -99;
    run(g, 9);
    const rt = campRuntime(g);
    expect(rt.greets).toBe(1);
    expect(g.chat.some((m) => m.from === friend.name && m.text.includes('Tester'))).toBe(true);
    // the warmest with a meal shares it: a transfer from their bag to the player's
    expect(rt.meals).toBe(1);
    expect(friend.bag.food_trout).toBe(2);
    expect(stranger.bag.food_minnow).toBe(9);
    expect(countMat(g.p.inv, 'food_trout')).toBe(1);
    expect(affinity(friend, 'player')).toBe(warm + BOND_MEAL);
    expect(g.chat.some((m) => m.text.includes(`${friend.name} shared a`))).toBe(true);
    // once per camp
    run(g, 10);
    expect(rt.meals).toBe(1);
    expect(rt.greets).toBe(1);
  });

  it('strangers at a fire do not greet the player', () => {
    const clock = { ms: DUSK };
    const g = game(clock);
    const on = pick(g, 2);
    isolate(g, on);
    for (const a of on) a.bonds = {};
    const c = staged(g, 0, on);
    g.p.x = c.x;
    g.p.y = c.y + 3;
    run(g, 3);
    expect(c.greeted).toBe(true);
    expect(campRuntime(g).greets).toBe(0);
  });
});

describe('Adventurers × map 2: night raids', () => {
  it('a monster that goes for a camp wakes it, someone close by comes to help, and the fire holds', () => {
    const clock = { ms: DUSK };
    const g = game(clock);
    const on = pick(g, 3);
    isolate(g, on);
    const [a, b, helper] = on;
    const c = staged(g, 1, [a, b]);
    // a passer-by hunting close to the camp
    helper.x = c.x + 9;
    helper.y = c.y;
    helper.task = { kind: 'fight', until: g.now + 900 };
    const wolf = g.spawnLoose(MONSTER.wolf, 8, c.x + 6, c.y + 1);
    CHANCE.raid = 1;
    c.raidAt = g.now;
    roadCampTick(g, 1);
    expect(typeof wolf.target).toBe('string');
    expect([a.id, b.id]).toContain(wolf.target);
    // the camp wakes the moment it comes for them
    expect(run(g, 3, () => a.task.kind === 'fight' && b.task.kind === 'fight')).toBe(true);
    expect(a.task.ref).toBe(ROADCAMP_REF);
    expect(roadCampDoing(g, a)).toContain('Defending a camp');
    expect(helper.task.ref).toBe(AID_REF);
    expect(g.chat.length + (g.sim as any).replyQueue.length).toBeGreaterThan(0);
    expect(run(g, 40, () => wolf.dead)).toBe(true);
    run(g, 3);
    const rt = campRuntime(g);
    expect(rt.raids).toBe(1);
    expect(rt.held).toBe(1);
    for (const x of [a, b]) {
      expect(x.deeds?.some((d) => d.text.startsWith('Held a roadside fire'))).toBe(true);
      expect(x.task).toMatchObject({ kind: 'idle', ref: ROADCAMP_REF });
    }
    // back on their bedrolls
    expect(run(g, 20, () => !!campPose(g, a) && !!campPose(g, b))).toBe(true);
  });

  it('campers who saw a raider off with the player thank them', () => {
    const clock = { ms: DUSK };
    const g = game(clock);
    const on = pick(g, 2);
    isolate(g, on);
    const c = staged(g, 1, on);
    const wolf = g.spawnLoose(MONSTER.wolf, 8, c.x + 3, c.y);
    wolf.target = on[0].id;
    g.p.x = c.x + 2;
    g.p.y = c.y;
    g.invuln = 1e9;
    roadCampTick(g, 1);
    wolf.contrib.set('player', 5);
    const warm = affinity(on[0], 'player');
    expect(run(g, 40, () => wolf.dead)).toBe(true);
    run(g, 4);
    expect(affinity(on[0], 'player')).toBeGreaterThan(warm);
    expect(g.chat.some((m) => on.some((a) => a.name === m.from) && m.text.includes('Tester'))).toBe(true);
  });
});

describe('Adventurers × map 2: quiet realm, offline, saves, looks', () => {
  it('a quiet realm pitches nothing and says nothing', () => {
    const clock = { ms: DUSK };
    const g = game(clock);
    const on = pick(g, 3);
    isolate(g, on);
    const site = campSites(g.world)[2];
    on.forEach((a, k) => ((a.x = site.x + 3 + k * 0.5), (a.y = site.y + 2.5), (a.task = { kind: 'fight', until: g.now + 900 })));
    g.sim.parties.form(on);
    CHANCE.party = 1;
    (g.sim as any).quiet = true;
    roadCampTick(g, 1);
    expect(roadCamps(g).length).toBe(0);
    expect((g.sim as any).replyQueue.length).toBe(0);
  });

  it('offline, camps end and the realm\'s nights out are counted coarsely, cheaply, without a line', () => {
    const clock = { ms: DUSK };
    const g = game(clock);
    const on = pick(g, 2);
    staged(g, 0, on);
    const chat = g.chat.length;
    const t = performance.now();
    g.sim.catchUp(12 * 3600);
    expect(performance.now() - t).toBeLessThan(20000);
    expect(roadCamps(g).length).toBe(0);
    expect(g.s.agents.some((a) => a.task.ref === ROADCAMP_REF)).toBe(false);
    const rt = campRuntime(g);
    expect(rt.coarseCamps).toBeGreaterThanOrEqual(Math.floor((12 * 3600) / COARSE_CAMP_EVERY) - 8);
    expect(g.s.agents.some((a) => a.deeds?.some((d) => d.text.startsWith('Camped ')))).toBe(true);
    const lines = Object.values(CAMP_LINES).flat();
    expect(g.chat.slice(chat).some((m) => lines.some((l) => m.text === l))).toBe(false);
    // the coarse step on its own: a handful of picks, nothing more
    const t2 = performance.now();
    for (let k = 0; k < 200; k++) roadCampCoarse(g, COARSE_CAMP_EVERY);
    expect(performance.now() - t2).toBeLessThan(200);
  });

  it('nothing new is saved: a save made mid-camp loads with the campers back about their day', () => {
    const clock = { ms: DUSK };
    const g = game(clock);
    const on = pick(g, 3);
    staged(g, 0, on);
    expect(on.every((a) => a.task.ref === ROADCAMP_REF)).toBe(true);
    const back = importSave(exportSave(g.s));
    const g2 = new Game(back, back.seed);
    g2.wallClock = () => clock.ms;
    expect(roadCamps(g2).length).toBe(0);
    g2.update(0.05);
    expect(g2.s.agents.some((a) => a.task.ref === ROADCAMP_REF)).toBe(false);
    // the only trace of the camp in the save is the campers' own task
    expect(JSON.stringify(g.s).split(`"${ROADCAMP_REF}"`).length - 1).toBe(on.length);
  });

  it('campfire, cold ring and the campers\' poses are well-formed pixel art', () => {
    for (const f of [0, 1]) {
      const rows = campfireRows(f);
      expect(new Set(rows.map((r) => r.length)).size).toBe(1);
    }
    expect(campfireRows(0).length).toBe(campfireRows(1).length);
    for (const k of ['laid', 'cold'] as const) expect(new Set(ringRows(k).map((r) => r.length)).size).toBe(1);
    expect(new Set(SIT_ROWS.map((r) => r.length))).toEqual(new Set([16]));
    expect(new Set(LIE_ROWS.map((r) => r.length))).toEqual(new Set([16]));
    // sitting is shorter than standing (14 rows), lying shorter still
    expect(SIT_ROWS.length).toBeLessThan(14);
    expect(LIE_ROWS.length).toBeLessThan(SIT_ROWS.length);
  });
});
