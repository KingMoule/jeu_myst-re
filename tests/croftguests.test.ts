import { afterEach, describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, newGame } from '../src/game/save';
import { TOWN_X, TOWN_Y } from '../src/game/world';
import { LANE_DOING, ROUND_BACK_DOING, ROUND_DOING, STALL_LINES, STALL_STOP_DOING, STRUCT } from '../src/data/homestead';
import { CHANCE, CROFT_RAID_RANGE, RAID_RANGE, ROADCAMP_REF, campRuntime, croftCampSite, roadCamps } from '../src/game/roadcamps';
import { CROFTWALK_REF, ROUND, croftWalkCoarse, croftWalkDoing, croftWalkRuntime, growerRound, stallStand } from '../src/game/croftguests';
import { HOME_REF, build, claimCroft, homeRuntime, homeVisitAct, stockStall } from '../src/game/homestead';
import { croftRoute } from '../src/game/croftlane';
import { addMat } from '../src/game/inventory';
import { xpForLevel } from '../src/data/skills';
import { DAY_CYCLE_MS } from '../src/render/daylight';
import { activityText } from '../src/game/profile';
import type { AgentState } from '../src/game/state';

const BASE = 1_797_000_000_000 - (1_797_000_000_000 % DAY_CYCLE_MS);
const at = (phase: number) => BASE + phase * DAY_CYCLE_MS;
const DEFAULTS = { ...CHANCE };
const ROUND0 = { ...ROUND };
afterEach(() => {
  Object.assign(CHANCE, DEFAULTS);
  Object.assign(ROUND, ROUND0);
});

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
  for (const a of g.s.agents) {
    a.online = false;
    a.toggleAt = g.now + 1e9;
  }
  g.s.nextAgentAt = Infinity;
  g.monsters.length = 0;
  for (const sp of g.world.spawners) sp.nextAt = Infinity;
  g.s.rift.opensAt = Infinity;
  // no visitors walking out on their own
  homeRuntime(g).nextAt = Infinity;
  return g;
}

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

describe('Adventurers × map 7: a croft camp guest stops at the gate stall', () => {
  it('scenario: at dawn the camp guest walks to the stall, buys, and walks home down the lane', () => {
    const clock = { ms: at(0.63) };
    const g = croftGame(clock);
    const w = g.world;
    expect(croftCampSite(w)).toBeGreaterThanOrEqual(0);
    // a basket of hearthroot on the stall, cheap against the guest's belief
    addMat(g.p.inv, 'crop_hearthroot', 20);
    expect(stockStall(g, 'crop_hearthroot', 20, 2)).toBe(20);
    CHANCE.croft = 1;
    const c = w.croft!;
    const a = friend(g, 0);
    a.gold = 5000;
    a.beliefs.crop_hearthroot = 40;
    a.x = c.bx + 4.5;
    a.y = c.by + 4.5;
    a.task = { kind: 'idle', ref: HOME_REF, until: g.now + 0.5 };
    homeRuntime(g).done.add(a.id);
    homeVisitAct(g, a);
    expect(a.task.ref).toBe(ROADCAMP_REF);
    const camp = roadCamps(g)[0];
    expect(run(g, 40, () => camp.lit > 0)).toBe(true);
    // dawn: the fire is struck and the guest is off to the stall
    clock.ms = at(0.96);
    const gold0 = g.p.gold;
    expect(run(g, 3, () => a.task.ref === CROFTWALK_REF)).toBe(true);
    expect(roadCamps(g).length).toBe(0);
    expect(croftWalkRuntime(g).stops).toBe(1);
    expect(activityText(g, a)).toBe(STALL_STOP_DOING);
    const s = stallStand(g)!;
    const queue = (g.sim as any).replyQueue as { from: string; text: string }[];
    const q0 = queue.length;
    // the guest stands at the stall and buys from it (a real sale: the player is paid from the guest's purse)
    expect(run(g, 40, () => croftWalkRuntime(g).sales > 0)).toBe(true);
    expect(Math.floor(a.x)).toBe(s[0]);
    expect(Math.floor(a.y)).toBe(s[1]);
    expect(g.s.homestead!.sold!.n).toBeGreaterThan(0);
    expect(g.p.gold).toBeGreaterThan(gold0);
    expect(a.bag.crop_hearthroot).toBeGreaterThan(0);
    const said = queue.slice(q0).filter((m) => m.from === a.name);
    expect(said.length).toBeLessThanOrEqual(1);
    if (said.length) expect(STALL_LINES.some((t) => t.split('{')[0] === said[0].text.slice(0, t.split('{')[0].length))).toBe(true);
    // a short look, then home down the lane to the town square
    const lane = new Set(w.croftLane);
    const trod = new Set<number>();
    expect(run(g, 15, () => activityText(g, a) === LANE_DOING)).toBe(true);
    const home = run(g, 90, () => {
      trod.add(w.idx(Math.floor(a.x), Math.floor(a.y)));
      return a.task.ref !== CROFTWALK_REF;
    });
    expect(home).toBe(true);
    expect([...trod].some((i) => lane.has(i))).toBe(true);
    expect(w.inTown(a.x, a.y)).toBe(true);
    expect(croftRoute(w)!.from).toEqual([Math.floor(a.x), Math.floor(a.y)]);
  });

  it('the croft camp only draws raiders homed close by', () => {
    expect(CROFT_RAID_RANGE).toBeLessThan(RAID_RANGE);
  });
});

describe('Adventurers × map 7: growers walk the croft lane', () => {
  it('scenario: a grower goes up the lane to the gate, looks over the beds, and back down to the field', () => {
    const g = croftGame({ ms: at(0.3) });
    const w = g.world;
    const a = friend(g, 1);
    a.xp.cultivation = xpForLevel(20);
    ROUND.chance = 1;
    expect(growerRound(g, a, 200)).toBe(true);
    expect(a.task.ref).toBe(CROFTWALK_REF);
    expect(activityText(g, a)).toBe(ROUND_DOING);
    // the way out passes the lane's last steps to the gate
    const route = croftRoute(w)!;
    const key = (p: [number, number]) => p.join(',');
    const keys = new Set(g.sim.rt.get(a.id)!.path.map(key));
    for (const p of route.path.slice(-3)) expect(keys.has(key(p)), `path passes ${p}`).toBe(true);
    const lane = new Set(w.croftLane);
    const out = new Set<number>();
    const s = stallStand(g)!;
    expect(run(g, 90, () => {
      out.add(w.idx(Math.floor(a.x), Math.floor(a.y)));
      return Math.floor(a.x) === s[0] && Math.floor(a.y) === s[1];
    })).toBe(true);
    expect([...out].some((i) => lane.has(i))).toBe(true);
    // back down the lane, then the field shift
    expect(run(g, 20, () => activityText(g, a) === ROUND_BACK_DOING)).toBe(true);
    const back = new Set<number>();
    const done = run(g, 90, () => {
      back.add(w.idx(Math.floor(a.x), Math.floor(a.y)));
      return a.task.ref !== CROFTWALK_REF;
    });
    expect(done).toBe(true);
    expect([...back].some((i) => lane.has(i))).toBe(true);
    expect(a.task.kind).toBe('farm');
    expect(croftWalkRuntime(g).rounds).toBe(1);
  });

  it('at most ROUND.max growers on the lane at once', () => {
    const g = croftGame({ ms: at(0.3) });
    ROUND.chance = 1;
    const ok = [0, 1, 2].map((k) => growerRound(g, friend(g, k), 100));
    expect(ok).toEqual([true, true, false]);
  });

  it('offline and on load the walkers are released (growers to their field shift)', () => {
    const g = croftGame({ ms: at(0.3) });
    ROUND.chance = 1;
    const a = friend(g, 0);
    expect(growerRound(g, a, 100)).toBe(true);
    croftWalkCoarse(g);
    expect(a.task.kind).toBe('farm');
    expect(a.task.ref).toBeUndefined();
    expect(croftWalkDoing(g, a)).toBeNull();
    // a save made mid-walk
    const g2 = croftGame({ ms: at(0.3) });
    const b = g2.s.agents[0];
    b.task = { kind: 'idle', ref: CROFTWALK_REF, until: g2.now + 100 };
    croftWalkRuntime(g2);
    expect(b.task.ref).toBeUndefined();
    // the coarse catch-up runs with the lane in it
    g.sim.catchUp(3600);
    expect(campRuntime(g).camps.length).toBe(0);
  });
});
