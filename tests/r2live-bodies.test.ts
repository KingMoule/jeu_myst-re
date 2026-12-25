// R2-live W2.1 and W3.1 (docs/design/r2-live.md §4): the bodies on the map.
import { describe, expect, it, vi } from 'vitest';
import { dist } from '../src/core/util';
import { MATERIALS } from '../src/data/items';
import { levelForXp, xpForLevel } from '../src/data/skills';
import { charOf } from '../src/game/actor';
import type { Game, Monster } from '../src/game/game';
import type { Folk } from '../src/game/realm/folk';
import { COMPANY, CROWD, LIVE_R, PLANS_PER_TICK, type Act, type Body } from '../src/game/realm/folkkit';
import type { AgentState } from '../src/game/state';
import { TOWN_X, TOWN_Y, type GatherNode } from '../src/game/world';
import { peopled, plain } from './r2live-kit';

const DT = 0.05;
/** The bodies' own private turns, asked for one at a time. */
type Turns = { errand(a: AgentState): Body; company(): void; way(): [number, number][]; place(): { at: [number, number]; yields: string } | null };
const turns = (f: Folk) => f as unknown as Turns;
/** `n` ticks of the bodies alone (the clock runs; nobody logs in or out, nothing else moves anyone). */
function run(g: Game, n: number, each?: () => void) {
  for (let i = 0; i < n; i++) {
    g.s.time += DT;
    g.sim.folk!.tick(DT);
    each?.();
  }
}
const walkableAt = (g: Game, x: number, y: number) => g.world.walkable(Math.floor(x), Math.floor(y));
const atHome = (g: Game, a: AgentState) => walkableAt(g, a.x, a.y) && g.world.inTown(a.x, a.y);
/** The player stands out at sea: nobody is near them. */
function alone(g: Game) {
  g.p.x = 40.5;
  g.p.y = 40.5;
}
/** These are online, the rest are not. */
function only(g: Game, list: readonly AgentState[]) {
  for (const a of g.s.agents) g.sim.setOnline(a, list.includes(a));
}
/** sim.ts abstractAct's fightW and craftW. */
const WEIGHTS: Record<AgentState['personality'], [number, number]> = { grinder: [0.75, 0.08], hunter: [0.6, 0.15], casual: [0.35, 0.08], merchant: [0.2, 0.25], crafter: [0.1, 0.55], gatherer: [0.1, 0.08] };

/** Nobody comes, goes or arrives of the Sim's own accord. */
function settle(g: Game) {
  for (const a of g.s.agents) {
    a.quitAt = 1e12;
    g.sim.schedule(a, g.now + 1e9);
  }
  g.s.nextAgentAt = 1e12;
}
/** The player stands about 20 tiles from a spot, out of harm's way, its ground awake. */
function visit(g: Game, x: number, y: number) {
  for (let dx = 20; dx < 40; dx++)
    if (walkableAt(g, x + dx, y)) {
      g.p.x = Math.floor(x + dx) + 0.5;
      g.p.y = Math.floor(y) + 0.5;
      break;
    }
  g.actor.rt.invuln = 1e12;
  for (let i = 0; i < 60; i++) g.update(DT);
}
/** `a` live and at work where they stand, for good. */
function atWork(g: Game, a: AgentState, act: 'fight' | 'gather', yields = ''): Body {
  const f = g.sim.folk as Folk;
  g.sim.setOnline(a, true);
  g.sim.grid.move(a);
  const b = f.body(a) ?? turns(f).errand(a);
  f.bodies.set(a.id, b);
  Object.assign(b, { act, phase: 'work', until: 1e12, way: [], x: a.x, y: a.y, live: true, yields, deaths: a.deaths, wait: 0, stuck: 0 });
  const rt = g.sim.runtimeOf(a);
  rt.path = [];
  rt.target = null;
  rt.node = null;
  a.hp = rt.stats.maxHp;
  return b;
}
/** An adventurer of this combat level. */
function raise(g: Game, a: AgentState, level: number) {
  a.xp.combat = xpForLevel(level);
  g.sim.rt.delete(a.id);
}
/** The things of a list, nearest to (x, y) first, those in a hub's yard left out. */
function outside<T extends { x: number; y: number }>(g: Game, list: T[], x: number, y: number): T[] {
  return list.filter((s) => !g.world.inTown(s.x, s.y) && !g.world.inTown(s.x + 24, s.y)).sort((p, q) => dist(x, y, p.x, p.y) - dist(x, y, q.x, q.y));
}
/** A fighter of level `level` among a low spawner's monsters, the player near enough to keep it awake. */
function hunt(n = 8, level = 12) {
  const g = peopled(n);
  const f = g.sim.folk as Folk;
  const { x, y } = f.w.startAt;
  const haunt = outside(g, f.w.big.spawnersIn(x - 200, y - 200, x + 200, y + 200), x, y).find((s) => s.level <= 6 && s.kind !== 'elite' && walkableAt(g, s.x, s.y))!;
  settle(g);
  only(g, []);
  visit(g, haunt.x, haunt.y);
  const a = g.s.agents[0];
  raise(g, a, level);
  a.x = haunt.x + 0.5;
  a.y = haunt.y + 0.5;
  const body = atWork(g, a, 'fight');
  return { g, f, a, body, rt: g.sim.runtimeOf(a), haunt };
}
/** `a` at a node out of town, after what it gives. */
function cutter(g: Game, a: AgentState, near: { x: number; y: number }): GatherNode {
  const f = g.sim.folk as Folk;
  const pine = outside(g, f.w.big.nodesIn(near.x - 60, near.y - 60, near.x + 60, near.y + 60), near.x, near.y).find((n) => n.def.id === 'tree_pine' && n.charges > 0 && f.w.approachTile(n.x, n.y, near.x, near.y))!;
  const [x, y] = f.w.approachTile(pine.x, pine.y, near.x, near.y)!;
  a.x = x + 0.5;
  a.y = y + 0.5;
  atWork(g, a, 'gather', pine.def.yields);
  return pine;
}

describe('R2-live: bodies', () => {
  it('home is always walkable ground of the capital', () => {
    const g = peopled(5);
    const f = g.sim.folk as Folk;
    for (let i = 0; i < 200; i++) {
      const [x, y] = f.home(g.s.agents[0]);
      expect(g.world.walkable(Math.floor(x), Math.floor(y))).toBe(true);
      expect(g.world.inTown(x, y)).toBe(true);
    }
  });
  it('before anyone comes in they are already out on their errands, not in one crowd in the square', () => {
    const g = peopled(160);
    const on = g.sim.online();
    const f = g.sim.folk as Folk;
    expect(on.length).toBeGreaterThan(40);
    expect(on.every((a) => f.body(a) && !f.live(a))).toBe(true);
    const away = on.filter((a) => !g.world.inTown(a.x, a.y)).length;
    expect(away / on.length).toBeGreaterThan(0.4);
    // and not all on the same clock
    expect(new Set(on.map((a) => Math.round(f.body(a)!.until))).size).toBeGreaterThan(on.length / 3);
  });

  it('crafters at one bench do not stand on one tile', () => {
    const g = peopled(40);
    const f = turns(g.sim.folk as Folk);
    const a = g.s.agents[0];
    a.personality = 'crafter';
    const spots = new Set<string>();
    let n = 0;
    for (let i = 0; i < 400; i++) {
      const b = f.errand(a);
      if (b.act !== 'craft') continue;
      n++;
      expect(walkableAt(g, b.x, b.y)).toBe(true);
      expect(g.world.inTown(b.x, b.y)).toBe(true);
      spots.add(`${b.x},${b.y}`);
    }
    expect(n).toBeGreaterThan(100);
    // (the bench is the one of what they would make, so one adventurer goes to one or two of them)
    expect(spots.size).toBeGreaterThan(20);
  });

  it('nobody is sent to a tile where somebody stands or is going, nor onto a door, while there is room', () => {
    const g = peopled(320);
    const f = g.sim.folk as Folk;
    const doors = new Set(g.world.stations.map((s) => `${s.x + 0.5},${s.y + 0.5}`));
    const at = () => [...f.bodies.values()].filter((b) => b.act === 'craft' || b.act === 'trade').map((b) => `${b.x},${b.y}`);
    let most = 0;
    for (let round = 0; round < 4; round++) {
      for (const a of g.sim.online()) turns(f).errand(a);
      const on = at();
      most = Math.max(most, on.length);
      expect(new Set(on).size).toBe(on.length);
      expect(on.filter((s) => doors.has(s))).toEqual([]);
    }
    expect(most).toBeGreaterThan(20);
  });

  it('W2.1: acts are drawn with the coarse step\'s own weights: 4000 errands per personality, each share within 3 points', () => {
    const g = peopled(5);
    const f = g.sim.folk as Folk;
    // what is counted is the draw itself: every errand is given its place, and no way is laid (neither draws a roll of
    // the act)
    vi.spyOn(turns(f), 'place').mockReturnValue({ at: [g.p.x, g.p.y], yields: '' });
    vi.spyOn(turns(f), 'way').mockReturnValue([]);
    const a = g.s.agents[0];
    for (const [p, [fw, cw]] of Object.entries(WEIGHTS) as [AgentState['personality'], [number, number]][]) {
      a.personality = p;
      for (const before of [undefined, 'fight'] as const) {
        const n: Record<Act, number> = { fight: 0, gather: 0, craft: 0, trade: 0, idle: 0 };
        for (let i = 0; i < 4000; i++) {
          f.bodies.delete(a.id);
          if (before) f.bodies.set(a.id, { ...turns(f).errand(a), act: before });
          n[turns(f).errand(a).act]++;
        }
        const trade = before ? 0.35 : 0;
        const rest = (1 - trade) * 0.92;
        const want: Record<Act, number> = { trade, idle: (1 - trade) * 0.08, fight: rest * fw, craft: rest * cw, gather: rest * (1 - fw - cw) };
        for (const act of Object.keys(want) as Act[]) expect(Math.abs(n[act] / 4000 - want[act]), `${p} after ${before}: ${act}`).toBeLessThan(0.03);
      }
    }
  });
  it('W3.1: over 7680 fresh errands on the real map the place is found for the errand: the shares hold, few are idle', () => {
    const g = peopled(320);
    const f = g.sim.folk as Folk;
    vi.spyOn(turns(f), 'way').mockReturnValue([]);
    const list = g.s.agents.slice(0, 320);
    expect(list.length).toBe(320);
    const seen = new Map<AgentState['personality'], Record<Act, number> & { all: number }>();
    const ask = (people: AgentState[]) => {
      for (const a of people) {
        f.bodies.delete(a.id);
        const b = turns(f).errand(a);
        let n = seen.get(a.personality);
        if (!n) seen.set(a.personality, (n = { all: 0, fight: 0, gather: 0, craft: 0, trade: 0, idle: 0 }));
        n[b.act]++;
        n.all++;
        if (b.act === 'gather') expect(b.yields).not.toBe('');
      }
    };
    for (let k = 0; k < 24; k++) ask(list);
    expect([...seen.values()].reduce((t, n) => t + n.all, 0)).toBe(7680);
    expect(seen.size).toBe(Object.keys(WEIGHTS).length);
    // (at least 1400 errands for the rarest personality too, however few of them this realm has: an 8 % roll stays well under 10 % then)
    for (const [p, n] of seen) while (n.all < 1400) ask(list.filter((a) => a.personality === p));
    const share = (p: AgentState['personality'], act: Act) => seen.get(p)![act] / seen.get(p)!.all;
    process.stdout.write(`shares ${[...seen].map(([p, n]) => `${p} f${((100 * n.fight) / n.all).toFixed(1)} c${((100 * n.craft) / n.all).toFixed(1)} g${((100 * n.gather) / n.all).toFixed(1)} i${((100 * n.idle) / n.all).toFixed(1)}`).join(' | ')}\n`);
    expect(Math.abs(share('gatherer', 'gather') - 0.92 * (1 - 0.1 - 0.08))).toBeLessThan(0.04);
    expect(Math.abs(share('grinder', 'fight') - 0.92 * 0.75)).toBeLessThan(0.04);
    expect(Math.abs(share('crafter', 'craft') - 0.92 * 0.55)).toBeLessThan(0.04);
    for (const p of seen.keys()) expect(share(p, 'idle'), p).toBeLessThan(0.1);
  }, 180_000); // (a large sample, some 35 s: it is about shares, not speed)

  it('W3.1: traders each choose their own ground within 5 of the market\'s door', () => {
    const g = peopled(5);
    const f = g.sim.folk as Folk;
    vi.spyOn(turns(f), 'way').mockReturnValue([]);
    const h = f.w.big.plan.hubs().find((h) => h.woven && h.kind === 'capital')!;
    const door = f.w.big.sitesIn(h.x - h.safe, h.y - h.safe, h.x + h.safe, h.y + h.safe).find((s) => s.ref === 'market')!;
    const a = g.s.agents[0];
    const spots = new Set<string>();
    for (let i = 0; i < 600; i++) {
      f.bodies.delete(a.id);
      f.bodies.set(a.id, { ...turns(f).errand(a), act: 'fight' });
      const b = turns(f).errand(a);
      if (b.act !== 'trade') continue;
      expect(walkableAt(g, b.x, b.y)).toBe(true);
      expect(Math.max(Math.abs(Math.floor(b.x) - door.x), Math.abs(Math.floor(b.y) - door.y))).toBeLessThanOrEqual(5);
      spots.add(`${b.x},${b.y}`);
    }
    expect(spots.size).toBeGreaterThan(10);
  });

  it('W3.1: one who walks up to the market within a player\'s hearing trades there, once', () => {
    const g = peopled(5);
    const f = g.sim.folk as Folk;
    const a = g.s.agents[0];
    only(g, [a]);
    plain(a);
    [a.x, a.y] = f.home(a);
    g.sim.grid.move(a);
    run(g, 20);
    f.bodies.set(a.id, { ...f.body(a)!, act: 'fight' });
    let b = turns(f).errand(a);
    for (let i = 0; i < 200 && b.act !== 'trade'; i++) {
      f.bodies.set(a.id, { ...b, act: 'fight' });
      b = turns(f).errand(a);
    }
    expect(b.act).toBe('trade');
    b.live = true;
    const trade = vi.spyOn(g.sim, 'tradeAtPost');
    const [mx, my] = [b.x, b.y];
    run(g, 800, () => {
      if (f.body(a) === b) b.until = 1e12;
    });
    expect(b.phase).toBe('work');
    expect(dist(a.x, a.y, mx, my)).toBeLessThan(0.5);
    expect(trade).toHaveBeenCalledTimes(1);
    // nobody trades by arriving elsewhere, nor out of every player's hearing
    const arrive = (act: Act, live: boolean) => {
      f.bodies.set(a.id, { ...b, act, live, phase: 'go', way: [[a.x, a.y]], until: 1e12, deaths: a.deaths });
      g.p.x = live ? a.x + 3 : 40.5;
      g.p.y = live ? a.y : 40.5;
      run(g, 40);
      expect(f.body(a)!.phase).toBe('work');
    };
    arrive('craft', true);
    arrive('idle', true);
    arrive('trade', false);
    expect(trade).toHaveBeenCalledTimes(1);
  });

  it('W2.1: a far body follows its way at 4 tiles/s, one step a second, without asking the map for a path', () => {
    const g = peopled(6);
    const f = g.sim.folk as Folk;
    const a = g.s.agents[0];
    alone(g);
    only(g, [a]);
    run(g, 20);
    const b = f.body(a)!;
    Object.assign(b, { phase: 'go', way: [[a.x + 40, a.y]] });
    const paths = vi.spyOn(f.w.big, 'findPathLocal');
    const long = vi.spyOn(f.w.big, 'findPath');
    const x0 = a.x;
    const steps: number[] = [];
    let was = a.x;
    run(g, 100, () => {
      if (a.x !== was) steps.push(a.x - was);
      was = a.x;
    });
    expect(steps.length).toBe(5);
    for (const d of steps) expect(d).toBeCloseTo(4, 6);
    expect(a.x - x0).toBeCloseTo(20, 6);
    expect(f.live(a)).toBe(false);
    expect(paths).not.toHaveBeenCalled();
    expect(long).not.toHaveBeenCalled();
  });
  it('W2.1: a far body that comes within LIVE_R stands on walkable ground from then on, moves at most its pace x dt a tick, and never through a wall', () => {
    const g = peopled(60);
    const f = g.sim.folk as Folk;
    const list = g.s.agents.slice(0, 40);
    only(g, list);
    const px = g.p.x;
    const py = g.p.y;
    alone(g);
    run(g, 20);
    // one of them left standing in a wall, out of sight
    // (a gatherer: one who hunts goes to its beast as it turns live)
    const stuck = list.find((a) => f.body(a)?.act === 'gather')!;
    let wall: [number, number] | undefined;
    for (let r = 1; r < 20 && !wall; r++)
      for (let dy = -r; dy <= r && !wall; dy++) for (let dx = -r; dx <= r && !wall; dx++) if (!walkableAt(g, px + dx, py + dy)) wall = [Math.floor(px + dx) + 0.5, Math.floor(py + dy) + 0.5];
    [stuck.x, stuck.y] = wall!;
    Object.assign(f.body(stuck)!, { phase: 'work', until: 1e12 });
    g.p.x = px;
    g.p.y = py;
    const was = new Map<AgentState, { x: number; y: number; live: boolean }>();
    const note = () => {
      for (const a of list) was.set(a, { x: a.x, y: a.y, live: f.live(a) });
    };
    note();
    let walked = 0;
    let bad = 0;
    run(g, 6000, () => {
      for (const a of list) {
        const o = was.get(a)!;
        if (!f.live(a)) continue;
        if (!walkableAt(g, a.x, a.y)) bad++;
        // (the tick they turn live they are set on the nearest ground, out of sight)
        if (!o.live) continue;
        const d = dist(o.x, o.y, a.x, a.y);
        if (d > 4 * (1 + g.sim.stats(a).moveSpeed / 100) * DT + 1e-9) bad++;
        walked += d;
        for (let k = 1; k < 8; k++) if (!walkableAt(g, o.x + ((a.x - o.x) * k) / 8, o.y + ((a.y - o.y) * k) / 8)) bad++;
      }
      note();
    });
    expect(f.live(stuck)).toBe(true);
    expect(walked).toBeGreaterThan(500);
    expect(bad).toBe(0);
  });
  it('W2.1: with nobody in the realm no body is live and no path is planned; the coarse steps go on', () => {
    const g = peopled(20);
    const f = g.sim.folk as Folk;
    g.restKeeper({ ...g.s.player });
    f.w.interest = () => [];
    g.update(DT);
    const paths = vi.spyOn(f.w.big, 'findPathLocal');
    const lives = () => JSON.stringify(g.s.agents.map((a) => [a.xp, a.gold, a.bag]));
    const before = lives();
    let live = 0;
    for (let i = 0; i < 3000; i++) {
      g.update(DT);
      for (const a of g.sim.online()) if (f.live(a)) live++;
    }
    expect(f.bodies.size).toBeGreaterThan(0);
    expect(live).toBe(0);
    expect(paths).not.toHaveBeenCalled();
    expect(lives()).not.toBe(before);
  });
  it('W2.1: never more than PLANS_PER_TICK paths a tick, 100 bodies about one player included', () => {
    const g = peopled(120);
    const f = g.sim.folk as Folk;
    const list = g.s.agents.slice(0, 100);
    only(g, list);
    for (const a of list) {
      [a.x, a.y] = f.home(a);
      g.sim.grid.move(a);
    }
    const paths = vi.spyOn(f.w.big, 'findPathLocal');
    let most = 0;
    let live = 0;
    run(g, 600, () => {
      most = Math.max(most, paths.mock.calls.length);
      paths.mockClear();
      live = Math.max(live, list.filter((a) => f.live(a)).length);
    });
    expect(live).toBeGreaterThanOrEqual(100);
    expect(most).toBe(PLANS_PER_TICK);
  });
  it('W2.1: a body that cannot reach its spot tries three times, then takes another errand (walled in: it stays where it is, no throw)', () => {
    const g = peopled(6);
    const f = g.sim.folk as Folk;
    const a = g.s.agents[0];
    only(g, [a]);
    [a.x, a.y] = f.home(a);
    g.sim.grid.move(a);
    const errors = vi.fn();
    g.sim.onFolkError = errors;
    run(g, 20);
    expect(f.live(a)).toBe(true);
    // walls all round the tile they stand on
    const x = Math.floor(a.x);
    const y = Math.floor(a.y);
    const open = f.w.big.walkable.bind(f.w.big);
    vi.spyOn(f.w.big, 'walkable').mockImplementation((tx, ty) => {
      const d = Math.max(Math.abs(Math.floor(tx) - x), Math.abs(Math.floor(ty) - y));
      return d !== 1 && open(tx, ty);
    });
    // (nor does the map know a way round, which the third try asks for)
    const round = vi.spyOn(f.w, 'findPath').mockReturnValue(null);
    g.sim.runtimeOf(a).path = [];
    a.x = x + 0.5;
    a.y = y + 0.5;
    const b = f.body(a)!;
    Object.assign(b, { phase: 'go', way: [[x + 30.5, y + 0.5]], wait: 0, stuck: 0 });
    const paths = vi.spyOn(f.w.big, 'findPathLocal');
    const at: number[] = [];
    let tick = 0;
    run(g, 200, () => {
      tick++;
      if (f.body(a) === b) while (at.length < paths.mock.calls.length) at.push(tick);
    });
    // (the third failure is in the tick that takes the new errand)
    expect(f.body(a)).not.toBe(b);
    expect(b.stuck).toBe(3);
    expect(at.length).toBe(2);
    expect(round).toHaveBeenCalled();
    expect(at[1] - at[0]).toBeGreaterThanOrEqual(2 / DT);
    expect([a.x, a.y]).toEqual([x + 0.5, y + 0.5]);
    expect(errors).not.toHaveBeenCalled();
  });
  it('W2.1: company: a player alone on ground of level 5 has COMPANY adventurers about within 6 minutes; never more than CROWD sent; none within 3 levels too weak', () => {
    const g = peopled(120);
    const f = g.sim.folk as Folk;
    only(g, g.s.agents);
    const plan = f.w.big.plan;
    const ground = (lo: number) =>
      plan
        .districts()
        .filter((d) => !d.pocket && plan.regions()[d.region].woven && d.band[0] === lo && !g.world.inTown(d.centre[0], d.centre[1]))
        .sort((p, q) => dist(g.p.x, g.p.y, p.centre[0], p.centre[1]) - dist(g.p.x, g.p.y, q.centre[0], q.centre[1]))[0];
    const stand = (lo: number) => {
      const d = ground(lo);
      g.p.x = d.centre[0] + 0.5;
      g.p.y = d.centre[1] + 0.5;
      return d.band;
    };
    const cl = (a: AgentState) => levelForXp(a.xp.combat);
    const near = (x: number, y: number) => Math.abs(x - g.p.x) <= LIVE_R && Math.abs(y - g.p.y) <= LIVE_R;
    /** Everyone rests where they are, for good: only company moves anyone. */
    const rest = () => {
      for (const a of g.s.agents) {
        const b = f.body(a)!;
        Object.assign(b, { act: 'idle', phase: 'work', until: 1e12, way: [], x: a.x, y: a.y, live: false });
      }
    };
    const home = [g.p.x, g.p.y] as const; // (the start, in town)
    stand(4); // 4 to 8: level 5 ground
    run(g, 20);
    for (const a of g.s.agents) f.bodies.delete(a.id);
    for (const a of g.s.agents) turns(f).errand(a);
    rest();
    const about = () => g.s.agents.filter((a) => near(a.x, a.y)).length;
    expect(about()).toBeLessThan(COMPANY);
    let best = 0;
    run(g, 360 / DT, () => (best = Math.max(best, about())));
    expect(best).toBeGreaterThanOrEqual(COMPANY);

    // higher ground, asked again and again before anyone arrives
    const band = stand(13);
    // (nobody there to begin with: who is out, and where, follows the local hour, and five would be company enough)
    const [tx, ty] = home;
    for (const a of g.s.agents) if (near(a.x, a.y)) [a.x, a.y] = [tx, ty];
    rest();
    const there = new Set(g.s.agents.filter((a) => near(a.x, a.y)));
    expect(there.size).toBe(0);
    for (let i = 0; i < 60; i++) turns(f).company();
    const sent = g.s.agents.filter((a) => !there.has(a) && near(f.body(a)!.x, f.body(a)!.y));
    expect(sent.length + there.size).toBe(CROWD);
    for (const a of sent) {
      expect(cl(a)).toBeGreaterThanOrEqual(band[0] - 4);
      expect(cl(a)).toBeLessThanOrEqual(band[1] + 8);
      const b = f.body(a)!;
      expect(dist(g.p.x, g.p.y, b.x, b.y)).toBeGreaterThan(16);
      expect(dist(g.p.x, g.p.y, b.x, b.y)).toBeLessThan(64);
      if (b.act === 'fight') {
        const at = f.w.big.spawnersIn(b.x - 5, b.y - 5, b.x + 5, b.y + 5);
        expect(at.some((s) => s.level <= cl(a) + 1 && s.kind !== 'elite')).toBe(true);
      } else expect(b.act).toBe('gather');
    }
  });
  it('W2.1: who logs out has no body; who logs in stands at home; a death brings a new errand from home', () => {
    const g = peopled(8);
    const f = g.sim.folk as Folk;
    const a = g.s.agents[0];
    only(g, [a]);
    run(g, 20);
    expect(f.body(a)).toBeDefined();
    a.x += 300;
    g.sim.setOnline(a, false);
    run(g, 11 / DT);
    expect(f.body(a)).toBeUndefined();
    // their session comes due: the Sim logs them in
    a.quitAt = Infinity;
    g.sim.schedule(a, g.now);
    g.s.time += 1;
    g.sim.update(DT);
    expect(a.online).toBe(true);
    expect(atHome(g, a)).toBe(true);
    // a death far from home (a coarse one moves nobody)
    only(g, [a]);
    alone(g);
    run(g, 20);
    const b = f.body(a)!;
    a.x += 300;
    a.deaths++;
    run(g, 20);
    expect(f.body(a)).not.toBe(b);
    expect(f.body(a)!.deaths).toBe(a.deaths);
    // (home is a tile of the town, another one each time it is asked)
    expect(atHome(g, a)).toBe(true);
  });
  it('W2.1: a body that throws is dropped, logged once, sent home; the rest of the tick runs', () => {
    const g = peopled(30);
    const f = g.sim.folk as Folk;
    only(g, g.s.agents);
    const a = g.s.agents[0];
    run(g, 20);
    Object.defineProperty(a, 'personality', {
      get() {
        throw new Error('boom');
      },
    });
    const errors = vi.fn();
    g.sim.onFolkError = errors;
    a.x += 300;
    f.bodies.delete(a.id);
    for (const o of g.s.agents) if (o !== a) f.bodies.delete(o.id);
    // (the 21st online has their turn after the first one's, in the same tick)
    const after = g.sim.online()[20];
    let sameTick: boolean | undefined;
    run(g, 100, () => {
      if (errors.mock.calls.length) sameTick ??= f.body(after) !== undefined;
    });
    expect(sameTick).toBe(true);
    expect(errors).toHaveBeenCalledTimes(1);
    expect(errors.mock.calls[0][0]).toBe('body');
    expect(f.body(a)).toBeUndefined();
    expect(atHome(g, a)).toBe(true);
    expect(f.bodies.size).toBe(g.s.agents.length - 1);
  });
  it('W3.1: a chase asks for its path out of the tick\'s few: refused, it looks for none and keeps its foe', () => {
    const { g, f, a, rt } = hunt();
    for (let i = 0; i < 100 && !rt.target; i++) run(g, 1);
    const m = rt.target!;
    // (out of a bow's reach too)
    a.x = m.x + rt.stats.range + 4;
    a.y = m.y;
    const paths = vi.spyOn(f.w.big, 'findPath');
    let asked = 0;
    for (let i = 0; i < 40; i++) {
      rt.path = [];
      g.sim.liveFight(a, rt, m, DT, () => (asked++, false));
    }
    expect(asked).toBe(40);
    expect(paths).not.toHaveBeenCalled();
    expect(rt.target).toBe(m);
  });
  it('W3.1: a live fighter strikes a real monster, its death pays them once (kills +1, xp, gold in the ledger), and the coarse step pays nothing meanwhile', () => {
    const { g, f, a, rt } = hunt();
    for (let i = 0; i < 100 && !rt.target; i++) run(g, 1);
    const m = rt.target!;
    expect(g.monsters).toContain(m);
    expect(f.working(a)).toBe(true);
    // the coarse step, meanwhile: its upkeep and trade, no act
    const sim = g.sim as unknown as { coarseStep(a: AgentState, step: number): void; abstractAct(): void };
    const coarse = vi.spyOn(sim, 'abstractAct');
    const before = [a.kills, a.xp.combat];
    for (let i = 0; i < 5; i++) sim.coarseStep(a, 120);
    expect(coarse).not.toHaveBeenCalled();
    expect([a.kills, a.xp.combat]).toEqual(before);
    const gold = () => g.s.ledger.goldIn['monster gold'] ?? 0;
    // (what it dropped may be sold in the same blow: the ledger has that too, under its own name)
    const sold = () => g.s.ledger.goldIn.vendor ?? 0;
    let paid: { kills: number; xp: number; purse: number; ledger: number; sold: number } | undefined;
    let was = { kills: a.kills, xp: a.xp.combat, purse: a.gold, ledger: gold(), sold: sold() };
    for (let i = 0; i < 4000 && !paid; i++) {
      was = { kills: a.kills, xp: a.xp.combat, purse: a.gold, ledger: gold(), sold: sold() };
      run(g, 1);
      if (m.dead) paid = { kills: a.kills - was.kills, xp: a.xp.combat - was.xp, purse: a.gold - was.purse, ledger: gold() - was.ledger, sold: sold() - was.sold };
    }
    expect(paid!.kills).toBe(1);
    expect(paid!.xp).toBeGreaterThan(0);
    expect(paid!.ledger).toBeCloseTo(m.gold * g.sim.guilds.goldMult(a.id), 6);
    expect(paid!.ledger).toBeGreaterThan(0);
    expect(paid!.purse).toBeCloseTo(paid!.ledger + paid!.sold, 6);
    // their work over, the next coarse step books only the time that was not paid by blows
    f.bodies.get(a.id)!.phase = 'go';
    const worked = (f as unknown as { done: WeakMap<AgentState, number> }).done.get(a)!;
    expect(worked).toBeGreaterThan(0);
    coarse.mockImplementation(() => {});
    sim.coarseStep(a, 120);
    sim.coarseStep(a, 120);
    expect(coarse.mock.calls.map((c) => (c as unknown[])[1])).toEqual([Math.max(0, 120 - worked), 120].filter(Boolean));
    f.bodies.get(a.id)!.phase = 'work';
    // and nothing more for that one
    const after = [a.kills, a.gold];
    g.monsters = [];
    run(g, 100);
    expect([a.kills, a.gold]).toEqual(after);
    expect(rt.target).toBeNull();
  });
  it('W3.1: they leave a player\'s fight alone: never a monster a player struck or that is after one, nor any within 5 tiles of a player; no boss, no elite', () => {
    const { g, a, body, rt } = hunt();
    const like = g.monsters.find((m) => !m.boss && !m.elite)!;
    const make = (over: Partial<Monster>): Monster => ({ ...like, x: a.x + 3, y: a.y, level: 2, hp: 1e9, maxHp: 1e9, dead: false, target: null, contrib: new Map(), boss: false, elite: undefined, ...over });
    const px = g.p.x;
    const py = g.p.y;
    const me = g.actor.ref;
    const look = (m: Monster) => {
      g.monsters = [m];
      rt.target = null;
      rt.path = [];
      body.wait = 0;
      a.x = body.x;
      a.y = body.y;
      run(g, 2);
      return rt.target;
    };
    const plain = make({});
    expect(look(plain)).toBe(plain);
    expect(look(make({ contrib: new Map([[me, 1]]) }))).toBeNull();
    expect(look(make({ target: me }))).toBeNull();
    expect(look(make({ target: 'a9999' }))).toBeNull();
    expect(look(make({ boss: true }))).toBeNull();
    expect(look(make({ elite: {} as Monster['elite'] }))).toBeNull();
    expect(look(make({ level: levelForXp(a.xp.combat) + 3 }))).toBeNull();
    expect(look(make({ x: a.x + 11 }))).toBeNull();
    const by = make({});
    [g.p.x, g.p.y] = [by.x + 4, by.y];
    expect(look(by)).toBeNull();
    [g.p.x, g.p.y] = [px, py];
    // a player strikes the one in hand: it is theirs from then on, and it forgets the adventurer
    for (const theirs of [(m: Monster) => m.contrib.set(me, 1), (m: Monster) => (m.target = me)]) {
      const m = make({});
      expect(look(m)).toBe(m);
      run(g, 100);
      expect(m.hp).toBeLessThan(1e9);
      m.target = a.id;
      theirs(m);
      const hp = m.hp;
      run(g, 100);
      expect(rt.target).toBeNull();
      expect(m.hp).toBe(hp);
      expect(m.target).not.toBe(a.id);
    }
  });
  it('W3.1: a live gatherer empties a real node (charges fall, it comes back on its timer), never the node a player is working', () => {
    const g = peopled(8);
    const f = g.sim.folk as Folk;
    const { x, y } = f.w.startAt;
    settle(g);
    only(g, []);
    visit(g, x + 60, y + 60);
    const a = g.s.agents[0];
    cutter(g, a, { x: g.p.x, y: g.p.y });
    const rt = g.sim.runtimeOf(a);
    for (let i = 0; i < 400 && !rt.node; i++) run(g, 1);
    const n = rt.node!;
    const charges = n.charges;
    const bag = a.bag[n.def.yields] ?? 0;
    expect(charges).toBeGreaterThan(0);
    for (let i = 0; i < 4000 && n.charges > 0; i++) run(g, 1);
    expect(n.charges).toBe(0);
    expect((a.bag[n.def.yields] ?? 0) - bag).toBeGreaterThanOrEqual(charges);
    expect(n.respawnAt).toBeGreaterThan(g.now);
    for (let i = 0; i < 3000 && n.charges <= 0; i++) g.update(DT);
    expect(n.charges).toBeGreaterThan(0);
    // the player takes the one in hand
    for (let i = 0; i < 2000 && !rt.node; i++) run(g, 1);
    const theirs = rt.node!;
    const left = theirs.charges;
    g.actor.rt.action = { type: 'gather', node: theirs, timer: 0 };
    let touched = 0;
    run(g, 1200, () => {
      if (rt.node === theirs) touched++;
    });
    expect(touched).toBe(0);
    expect(theirs.charges).toBe(left);
  });
  it('W3.1: low on health they eat, or go home; a death takes a tenth of their purse and wakes them at home, never on the solo map\'s town', () => {
    const { g, f, a, body, rt } = hunt();
    const food = MATERIALS.find((m) => m.heal)!.id;
    a.bag = { [food]: 1 };
    a.hp = rt.stats.maxHp * 0.3;
    run(g, 1);
    expect(a.bag[food]).toBeUndefined();
    expect(a.hp).toBeGreaterThan(rt.stats.maxHp * 0.3 + 1);
    expect(f.body(a)).toBe(body);
    // nothing left to eat: to the market
    a.hp = rt.stats.maxHp * 0.2;
    run(g, 1);
    expect(f.body(a)!.act).toBe('trade');
    expect(g.world.inTown(f.body(a)!.x, f.body(a)!.y)).toBe(true);
    expect(f.working(a)).toBe(false);
    // and a death
    raise(g, a, 1);
    a.x = body.x;
    a.y = body.y;
    atWork(g, a, 'fight');
    a.gold = 1000;
    const lost = () => g.s.ledger.goldOut.death ?? 0;
    const was = [a.deaths, lost()];
    const foe = g.monsters[0];
    for (let i = 0; i < 100 && a.deaths === was[0]; i++) g.sim.hurtAgent(a.id, 1e9, foe);
    expect(a.deaths).toBe(was[0] + 1);
    expect(a.gold).toBe(900);
    expect(lost()).toBe(was[1] + 100);
    expect(atHome(g, a)).toBe(true);
    expect(dist(a.x, a.y, TOWN_X, TOWN_Y)).toBeGreaterThan(100);
    run(g, 20);
    expect(f.body(a)!.deaths).toBe(a.deaths);
    expect(g.sim.runtimeOf(a).target).toBeNull();
  });
  it('W3.1: no adventurer stands on a sleeping chunk with a live target; a chunk that sleeps frees its targets and nodes', () => {
    const { g, f, a, rt, haunt } = hunt();
    const c = g.s.agents[1];
    cutter(g, c, haunt);
    const rc = g.sim.runtimeOf(c);
    for (let i = 0; i < 600 && !(rt.target && rc.node); i++) run(g, 1);
    expect(rt.target).not.toBeNull();
    expect(rc.node).not.toBeNull();
    g.p.x += 600;
    g.update(DT);
    const store = f.w.big.store;
    expect(store.awake(Math.floor(c.y / 64) * 32 + Math.floor(c.x / 64))).toBe(false);
    // (one of the two at least has not had its turn yet: still live, and empty-handed all the same)
    expect(f.live(a) || f.live(c)).toBe(true);
    expect([rt.target, rc.target, rc.node]).toEqual([null, null, null]);
    for (let i = 0; i < 100; i++) {
      g.update(DT);
      expect([rt.target, rc.node]).toEqual([null, null]);
    }
  });
  it('W3.1: soak: 4 players, 60 adventurers, 20 minutes: no error, every agent finite (x, y, hp, gold), nobody live in a wall', () => {
    const g = peopled(60);
    const f = g.sim.folk as Folk;
    const { x, y } = f.w.startAt;
    // (the server keeps every chunk; the harness's byte budget would make them over and over)
    f.w.big.store.maxBytes = Infinity;
    const plan = f.w.big.plan;
    // one player by the capital, three out in the lands about it
    const lands = plan
      .districts()
      .filter((d) => !d.pocket && plan.regions()[d.region].woven && dist(x, y, d.centre[0], d.centre[1]) > 150)
      .sort((p, q) => dist(x, y, p.centre[0], p.centre[1]) - dist(x, y, q.centre[0], q.centre[1]))
      .slice(0, 3);
    lands.forEach((d, i) => {
      const ch = structuredClone(g.s.player);
      [ch.x, ch.y] = [d.centre[0] + 0.5, d.centre[1] + 0.5];
      g.addActor(`p${i + 2}`, `p:${i + 2}`, ch).rt.invuln = 1e12;
    });
    g.actor.rt.invuln = 1e12;
    f.w.interest = () => g.roster.map((p) => [charOf(g, p).x, charOf(g, p).y] as [number, number]);
    const errors = vi.fn();
    g.sim.onFolkError = errors;
    let kills = 0;
    let gathered = 0;
    const killed = g.sim.onAgentKill.bind(g.sim);
    vi.spyOn(g.sim, 'onAgentKill').mockImplementation((id, m) => {
      const a = g.sim.byId(id);
      if (a && f.working(a)) kills++;
      killed(id, m);
    });
    const gather = g.sim.liveGather.bind(g.sim);
    vi.spyOn(g.sim, 'liveGather').mockImplementation((a, rt, dt) => {
      const n = rt.node!;
      const had = a.bag[n.def.yields] ?? 0;
      gather(a, rt, dt);
      if ((a.bag[n.def.yields] ?? 0) > had) gathered++;
    });
    let bad = 0;
    for (let i = 0; i < 12000; i++) {
      g.update(0.1);
      if (i % 20) continue;
      for (const a of g.s.agents) {
        if (![a.x, a.y, a.hp, a.gold].every(Number.isFinite)) bad++;
        if (a.online && f.live(a) && !walkableAt(g, a.x, a.y)) bad++;
      }
    }
    process.stdout.write(`soak kills ${kills} gathered ${gathered}\n`);
    expect(errors).not.toHaveBeenCalled();
    expect(bad).toBe(0);
    expect(kills).toBeGreaterThan(0);
    expect(gathered).toBeGreaterThan(0);
  }, 180_000);
});
