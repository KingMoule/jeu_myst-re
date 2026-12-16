import { afterEach, describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, newGame } from '../src/game/save';
import { CROFT_LANE_MAX, MAP_W, T, TOWN_X, TOWN_Y, World } from '../src/game/world';
import { STRUCT, LANE_DOING } from '../src/data/homestead';
import { CAMP_LINES, CROFT_ROAD } from '../src/data/roadcamps';
import { HOME_REF, build, claimCroft, homeDoing, homeRuntime, homeVisitAct, homesteadSimTick } from '../src/game/homestead';
import { CHANCE, CROFT_SITE_NEAR, ROADCAMP_REF, SEATS, SITE_SPACING, campRuntime, campSites, croftCampSite, roadCamps, seatPos } from '../src/game/roadcamps';
import { croftRoute } from '../src/game/croftlane';
import { outpostRoute } from '../src/game/outpost';
import { addMat } from '../src/game/inventory';
import { xpForLevel } from '../src/data/skills';
import { DAY_CYCLE_MS } from '../src/render/daylight';
import type { AgentState } from '../src/game/state';

const SEEDS = [WORLD_SEED, 4242, 3141, 7, 123456, 31337];
const BASE = 1_797_000_000_000 - (1_797_000_000_000 % DAY_CYCLE_MS);
const at = (phase: number) => BASE + phase * DAY_CYCLE_MS;
const DUSK = at(0.63);
const NOON = at(0.3);
const DEFAULTS = { ...CHANCE };
afterEach(() => Object.assign(CHANCE, DEFAULTS));

const xy = (i: number): [number, number] => [i % MAP_W, (i / MAP_W) | 0];
const isRoad = (w: World, x: number, y: number) => w.tile(x, y) === T.ROAD || w.tile(x, y) === T.BRIDGE;

/**
 * The realm's campsites on WORLD_SEED before the croft lane (v0.147): the lane must not move one of them (cold rings,
 * tales and barter key on the site's index).
 */
const SITES_1337: [number, number][] = [
  [131, 92], [6, 77], [193, 74], [152, 130], [119, 169], [149, 116], [53, 72], [43, 86], [117, 151], [111, 181],
  [160, 79], [145, 75], [102, 47], [77, 126], [27, 81], [110, 16], [101, 135], [51, 100], [50, 137], [118, 85],
];

describe('Adventurers × map 6: the croft lane in the world', () => {
  for (const seed of SEEDS) {
    it(`seed ${seed}: a road from the gate to a road out of town, walkable, deterministic`, () => {
      const w = new World(seed);
      const c = w.croft!;
      expect(c).toBeTruthy();
      expect(w.croftLane.length).toBeGreaterThan(0);
      expect(w.croftLane.length).toBeLessThanOrEqual(CROFT_LANE_MAX * 2 + 3);
      for (const i of w.croftLane) {
        const [x, y] = xy(i);
        expect(w.tiles[i], `lane tile ${x},${y}`).toBe(T.ROAD);
        expect(w.walkable(x, y)).toBe(true);
        expect(w.inCroft(x, y)).toBe(false);
        expect(w.nodeAt.has(i)).toBe(false);
      }
      // the apron before the gate is lane
      expect(w.croftLane).toContain(w.idx(c.gx, c.gy + 1));
      // the lane's first tile sits by a road that is not the lane, or the town's gate (it joins the network)
      const lane = new Set(w.croftLane);
      const [fx, fy] = xy(w.croftLane[0]);
      const net = (x: number, y: number) => w.walkable(x, y) && (isRoad(w, x, y) || w.zoneAt(x, y) === 0) && !lane.has(w.idx(x, y));
      const joins = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => net(fx + dx, fy + dy));
      expect(joins).toBe(true);
      // same seed, same lane
      expect(new World(seed).croftLane).toEqual(w.croftLane);
      // the pathfinder reaches the gate from the town square, and the croft route runs on the roads the last stretch
      expect(w.findPath(TOWN_X, TOWN_Y, c.gx, c.gy + 1)).not.toBeNull();
      const r = croftRoute(w)!;
      expect(r).toBeTruthy();
      expect(r.path[r.path.length - 1]).toEqual([c.gx, c.gy + 1]);
      const outside = r.path.filter(([x, y]) => w.zoneAt(x, y) > 0);
      expect(outside.filter(([x, y]) => isRoad(w, x, y)).length / outside.length).toBeGreaterThan(0.8);
    });

    it(`seed ${seed}: the croft camp sits by the lane, reachable, after the realm's other campsites`, () => {
      const w = new World(seed);
      const sites = campSites(w);
      const i = croftCampSite(w);
      if (i < 0) return; // (no room by this lane: the realm's other sites are all it has)
      expect(i).toBe(sites.length - 1);
      const s = sites[i];
      expect(s.road).toBe(CROFT_ROAD);
      expect(sites.filter((x) => x.road === CROFT_ROAD).length).toBe(1);
      expect(w.findPath(TOWN_X, TOWN_Y, s.x, s.y)).not.toBeNull();
      expect(w.inTown(s.x, s.y)).toBe(false);
      const c = w.croft!;
      expect(s.x < c.bx - 3 || s.x >= c.bx + c.w + 3 || s.y < c.by - 3 || s.y >= c.by + c.h + 3).toBe(true);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) expect(w.walkable(s.x + dx, s.y + dy) && !isRoad(w, s.x + dx, s.y + dy)).toBe(true);
      expect(w.spawners.every((sp) => Math.hypot(sp.x - s.x, sp.y - s.y) >= 3)).toBe(true);
      // the bedrolls lie on walkable ground, clear of anything standing
      for (let k = 0; k < SEATS.length; k++) {
        const [sx, sy] = seatPos({ x: s.x + 0.5, y: s.y + 0.5 }, k);
        expect(w.walkable(Math.floor(sx), Math.floor(sy))).toBe(true);
      }
      for (const d of w.decor) if (Math.abs(d.x - s.x) <= 1 && d.y - s.y >= -1 && d.y - s.y <= 0) throw new Error(`${d.kind} on the bedrolls`);
      for (const o of sites.slice(0, -1)) expect(Math.hypot(o.x - s.x, o.y - s.y)).toBeGreaterThanOrEqual(SITE_SPACING / 2);
      // within reach of the lane or the road at the croft's gate
      let near = Infinity;
      for (let y = s.y - 6; y <= s.y + 6; y++) for (let x = s.x - 6; x <= s.x + 6; x++) if (isRoad(w, x, y)) near = Math.min(near, Math.max(Math.abs(x - s.x), Math.abs(y - s.y)));
      expect(near).toBeGreaterThanOrEqual(CROFT_SITE_NEAR[0]);
      expect(near).toBeLessThanOrEqual(CROFT_SITE_NEAR[1]);
    });
  }

  it('the realm keeps its other campsites and the stockade road where they were', () => {
    const w = new World(WORLD_SEED);
    const sites = campSites(w);
    expect(sites.slice(0, SITES_1337.length).map((s) => [s.x, s.y])).toEqual(SITES_1337);
    expect(croftCampSite(w)).toBe(SITES_1337.length);
    // the stockade's road does not take the lane
    const lane = new Set(w.croftLane);
    expect((outpostRoute(w)?.path ?? []).some(([x, y]) => lane.has(w.idx(x, y)))).toBe(false);
  });
});

// ------------------------------------------------------------------ visitors on the lane

function croftGame(clock: { ms: number }) {
  const g = new Game(newGame('Tester', WORLD_SEED), WORLD_SEED);
  g.wallClock = () => clock.ms;
  g.s.time = 100;
  g.p.gold = 50_000;
  const c = g.world.croft!;
  g.p.x = c.bx + 4.5;
  g.p.y = c.by + 4.5;
  g.path = [];
  claimCroft(g);
  for (const l of STRUCT.cottage.levels.slice(0, 1)) for (const m of l.mats) addMat(g.p.inv, m.id, m.qty);
  build(g, 'cottage');
  // a still realm: nobody else about, no monsters, no rifts
  for (const a of g.s.agents) {
    a.online = false;
    a.toggleAt = g.now + 1e9;
  }
  g.s.nextAgentAt = Infinity;
  g.monsters.length = 0;
  for (const sp of g.world.spawners) sp.nextAt = Infinity;
  g.s.rift.opensAt = Infinity;
  return g;
}

/** An adventurer idling on the town square, fond of the player. */
function friend(g: Game, k: number): AgentState {
  const a = g.s.agents.filter((x) => x.task.ref === undefined)[k];
  a.online = true;
  a.quitAt = Infinity;
  a.toggleAt = g.now + 1e9;
  a.xp.combat = xpForLevel(30);
  (g.sim as any).runtime(a);
  (g.sim as any).restat(a);
  a.hp = g.sim.stats(a).maxHp;
  a.x = TOWN_X + 0.5;
  a.y = TOWN_Y + 0.5;
  a.task = { kind: 'idle', until: g.now + 999 };
  a.bonds = { player: 60 };
  g.sim.rt.get(a.id)!.path = [];
  return a;
}

const run = (g: Game, seconds: number, until?: () => boolean, fps = 20) => {
  for (let i = 0; i < seconds * fps; i++) {
    g.update(1 / fps);
    if (until?.()) return true;
  }
  return false;
};

describe('Adventurers × map 6: visitors walk the croft lane', () => {
  it('scenario: a friend walks out along the road and up the lane, visits, and walks home down it', () => {
    const clock = { ms: NOON };
    const g = croftGame(clock);
    const w = g.world;
    const a = friend(g, 0);
    const rt = homeRuntime(g);
    rt.nextAt = 0;
    homesteadSimTick(g);
    expect(a.task.ref).toBe(HOME_REF);
    // the path out takes the lane's way in, through the gate
    const route = croftRoute(w)!;
    const path = g.sim.rt.get(a.id)!.path;
    const key = (p: [number, number]) => p.join(',');
    const keys = new Set(path.map(key));
    for (const p of route.path.slice(-3)) expect(keys.has(key(p)), `path passes ${p}`).toBe(true);
    // walk it for real, noting the lane tiles trodden
    const lane = new Set(w.croftLane);
    const trod = new Set<number>();
    const arrived = run(g, 60, () => {
      trod.add(w.idx(Math.floor(a.x), Math.floor(a.y)));
      return rt.arrivals > 0;
    });
    expect(arrived).toBe(true);
    expect(g.s.homestead!.visits).toBe(1);
    expect([...trod].some((i) => lane.has(i))).toBe(true);
    expect(w.inCroft(a.x, a.y)).toBe(true);
    // time to go: home down the lane (said in the profile), the visit ends on the town square
    a.task.until = g.now + 1;
    const out = new Set<number>();
    const left = run(g, 3, () => rt.leaving.has(a.id));
    expect(left).toBe(true);
    expect(homeDoing(g, a)).toBe(LANE_DOING);
    const home = g.sim.rt.get(a.id)!.path;
    expect(home[home.length - 1]).toEqual(route.from);
    const done = run(g, 60, () => {
      out.add(w.idx(Math.floor(a.x), Math.floor(a.y)));
      return a.task.ref !== HOME_REF;
    });
    expect(done).toBe(true);
    expect([...out].some((i) => lane.has(i))).toBe(true);
    expect(w.inTown(a.x, a.y)).toBe(true);
    expect(rt.leaving.has(a.id)).toBe(false);
    // nobody camped at noon
    expect(roadCamps(g).length).toBe(0);
  });

  it('scenario: at dusk visitors leaving the croft make camp by the lane, and a second joins the fire', () => {
    const clock = { ms: DUSK };
    const g = croftGame(clock);
    const w = g.world;
    const site = croftCampSite(w);
    expect(site).toBeGreaterThanOrEqual(0);
    CHANCE.croft = 1;
    const c = w.croft!;
    const [a, b] = [friend(g, 0), friend(g, 1)];
    const rt = homeRuntime(g);
    for (const v of [a, b]) {
      v.x = c.bx + 4.5;
      v.y = c.by + 4.5;
      v.task = { kind: 'idle', ref: HOME_REF, until: g.now + (v === a ? 0.5 : 1e6) };
      rt.done.add(v.id);
    }
    const queue = (g.sim as any).replyQueue as { from: string; text: string }[];
    const q0 = queue.length;
    homeVisitAct(g, a);
    expect(a.task.ref).toBe(ROADCAMP_REF);
    const camp = roadCamps(g)[0];
    expect(camp.site).toBe(site);
    expect(camp.road).toBe(CROFT_ROAD);
    const said = queue.slice(q0).filter((m) => m.from === a.name);
    expect(said.length).toBe(1);
    expect(CAMP_LINES.croft.map((t) => t.replace('{p}', g.p.name).replace('{road}', CROFT_ROAD))).toContain(said[0].text);
    // the first one walks over and lights the fire
    const lit = run(g, 40, () => camp.lit > 0);
    expect(lit).toBe(true);
    // the second visitor joins it rather than light another
    b.task.until = g.now + 0.5;
    homeVisitAct(g, b);
    expect(b.task.ref).toBe(ROADCAMP_REF);
    expect(camp.members).toEqual([a.id, b.id]);
    expect(roadCamps(g).length).toBe(1);
    // asked once a night: a later leave walks home instead
    expect(campRuntime(g).asked.has(a.id)).toBe(true);
  });

  it('outside dusk nobody camps: the visitor walks home down the lane', () => {
    const clock = { ms: NOON };
    const g = croftGame(clock);
    CHANCE.croft = 1;
    const c = g.world.croft!;
    const a = friend(g, 0);
    const rt = homeRuntime(g);
    a.x = c.bx + 4.5;
    a.y = c.by + 4.5;
    a.task = { kind: 'idle', ref: HOME_REF, until: g.now + 0.5 };
    rt.done.add(a.id);
    homeVisitAct(g, a);
    expect(a.task.ref).toBe(HOME_REF);
    expect(rt.leaving.has(a.id)).toBe(true);
    expect(roadCamps(g).length).toBe(0);
  });
});
