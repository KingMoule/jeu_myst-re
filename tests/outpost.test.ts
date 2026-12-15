import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, exportSave, importSave, migrate, newGame } from '../src/game/save';
import { MAP_H, MAP_W, OUTPOST_H, OUTPOST_W, STAKE_POST_L, STAKE_POST_R, STAKE_SIDE, T, TOWN_X, TOWN_Y, World } from '../src/game/world';
import {
  COARSE_VISIT_EVERY,
  HAUNT_RANGE,
  OUTPOST_REF,
  REST_MUL,
  STAY_LEVEL,
  ensureOutpost,
  fireFront,
  outpostCoarse,
  outpostDoing,
  outpostFound,
  outpostHaunts,
  outpostRoute,
  outpostRuntime,
  outpostSeen,
  outpostSimTick,
  outpostTally,
  outpostTick,
  outpostTrade,
  respawnPoint,
  restMul,
} from '../src/game/outpost';
import { OUTPOST_ID, OUTPOST_LINES, OUTPOST_LORE, OUTPOST_NAME } from '../src/data/outpost';
import { GOALS, GOAL_ORDER } from '../src/game/goals';
import { findGoalTarget } from '../src/game/goalmarker';
import { markerSpots } from '../src/game/places';
import { xpForLevel } from '../src/data/skills';
import { activityText } from '../src/game/profile';
import { lintelRows, stakeRows } from '../src/render/outpost';
import type { AgentState } from '../src/game/state';

const SEEDS = [WORLD_SEED, 4242, 3141, 7, 123456, 31337];
const game = (seed = WORLD_SEED) => new Game(newGame('Tester', seed), seed);

/** Tiles reachable from the town square by orthogonal steps. */
function flood(w: World): Uint8Array {
  const seen = new Uint8Array(MAP_W * MAP_H);
  const q = [TOWN_Y * MAP_W + TOWN_X];
  seen[q[0]] = 1;
  while (q.length) {
    const i = q.pop()!;
    const x = i % MAP_W;
    const y = (i / MAP_W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = (y + dy) * MAP_W + x + dx;
      if (!w.walkable(x + dx, y + dy) || seen[ni]) continue;
      seen[ni] = 1;
      q.push(ni);
    }
  }
  return seen;
}

describe('Outpost 1: the stockade in the world', () => {
  for (const seed of SEEDS) {
    it(`seed ${seed}: a palisade out in the fen, a road to its gate, cutting no path and crowding nothing`, () => {
      const w = new World(seed);
      const o = w.outpost!;
      expect(o, 'an outpost').toBeTruthy();
      expect(o.id).toBe(OUTPOST_ID);
      expect([o.w, o.h]).toEqual([OUTPOST_W, OUTPOST_H]);
      const d = Math.hypot(o.bx + o.w / 2 - TOWN_X, o.by + o.h / 2 - TOWN_Y);
      expect(d).toBeGreaterThanOrEqual(44);
      expect(d).toBeLessThanOrEqual(74);
      for (let y = o.by; y < o.by + o.h; y++) for (let x = o.bx; x < o.bx + o.w; x++) expect([2, 3]).toContain(w.zoneAt(x, y));
      if (seed === WORLD_SEED) expect(w.zoneAt(o.bx + 7, o.by + 5)).toBe(2);
      // the ring of stakes, the gate gap in the south wall between its two posts
      const stakes = new Map(w.decor.filter((x) => x.kind === 'stake').map((x) => [w.idx(x.x, x.y), x.v ?? 0]));
      for (let y = o.by; y < o.by + o.h; y++)
        for (let x = o.bx; x < o.bx + o.w; x++) {
          const edge = x === o.bx || y === o.by || x === o.bx + o.w - 1 || y === o.by + o.h - 1;
          const gate = y === o.gy && Math.abs(x - o.gx) <= 1;
          expect(stakes.has(w.idx(x, y)), `${x},${y}`).toBe(edge && !gate);
          if (edge && !gate) expect(w.walkable(x, y)).toBe(false);
          if (gate) expect(w.walkable(x, y)).toBe(true);
          expect(w.inOutpost(x + 0.5, y + 0.5)).toBe(true);
          expect(w.safeAt(x + 0.5, y + 0.5)).toBe(true);
        }
      expect(stakes.get(w.idx(o.gx - 2, o.gy))).toBe(STAKE_POST_L);
      expect(stakes.get(w.idx(o.gx + 2, o.gy))).toBe(STAKE_POST_R);
      expect(stakes.get(w.idx(o.bx, o.by + 3))! >= STAKE_SIDE).toBe(true);
      expect(w.inOutpost(o.bx - 0.5, o.by + 3)).toBe(false);
      expect(w.safeAt(o.bx - 3, o.by + 3)).toBe(false);
      expect(w.walkable(o.fx, o.fy)).toBe(false);
      expect(w.decor.some((x) => x.kind === 'watchfire' && x.x === o.fx && x.y === o.fy)).toBe(true);
      expect(w.decor.filter((x) => x.kind === 'lamp' && x.y === o.gy + 1 && Math.abs(x.x - o.gx) === 2).length).toBe(2);
      // the three houses inside, their doors open and reached from town, as are the gate, the yard and the fire
      const reach = flood(w);
      const homes = w.stations.filter((s) => s.site === 'outpost');
      expect(homes.map((s) => s.id).sort()).toEqual(['hearth', 'market', 'vendor']);
      for (const s of homes) {
        expect(s.bx >= o.bx + 1 && s.bx + s.w <= o.bx + o.w - 1 && s.by >= o.by + 1).toBe(true);
        expect(reach[w.idx(s.x, s.y)], `${s.id} door`).toBe(1);
        for (let y = s.by; y < s.by + s.h; y++) for (let x = s.bx; x < s.bx + s.w; x++) expect(w.walkable(x, y)).toBe(false);
      }
      expect(reach[w.idx(o.gx, o.gy)]).toBe(1);
      expect(reach[w.idx(o.fx, o.fy + 1)]).toBe(1);
      // the town's stations come first (world.station() and the guided goals keep pointing into town)
      for (const id of ['market', 'vendor', 'hearth'] as const) expect(w.station(id).site).toBeUndefined();
      // cutting no path: take its stakes, houses and fire away and nothing more is reached than with them
      const bare = new World(seed);
      for (let y = o.by; y < o.by + o.h; y++) for (let x = o.bx; x < o.bx + o.w; x++) if (!bare.nodeAt.has(bare.idx(x, y))) bare.solid[bare.idx(x, y)] = 0;
      const open = flood(bare);
      let cut = 0;
      for (let i = 0; i < reach.length; i++) {
        const x = i % MAP_W;
        const y = (i / MAP_W) | 0;
        if (open[i] && !reach[i] && !(x >= o.bx && x < o.bx + o.w && y >= o.by && y < o.by + o.h && !w.walkable(x, y))) cut++;
      }
      expect(cut).toBe(0);
      // a road from town to the gate: the route keeps to roads but for a short spur
      const route = outpostRoute(w)!;
      expect(route).toBeTruthy();
      const end = route.path[route.path.length - 1];
      expect(end).toEqual([o.fx, o.fy + 2]);
      expect(route.path.some(([x, y]) => Math.abs(x - o.gx) <= 1 && y === o.gy)).toBe(true);
      const off = route.path.filter(([x, y]) => w.tile(x, y) !== T.ROAD && w.tile(x, y) !== T.BRIDGE).length;
      expect(off).toBeLessThanOrEqual(6);
      // crowding nothing: places, rings, ruins, warrens, camps, haunts, landmarks and other buildings keep clear
      const near = (x: number, y: number, m: number) => x >= o.bx - m && x < o.bx + o.w + m && y >= o.by - m && y < o.by + o.h + m;
      for (const p of [...w.places, ...w.rings, ...w.ruins]) expect(near(p.x, p.y, 4)).toBe(false);
      for (const wr of w.warrens) expect(near(wr.x, wr.y, 3)).toBe(false);
      for (const sp of w.spawners) expect(near(sp.x, sp.y, 3), `spawner ${sp.x},${sp.y}`).toBe(false);
      for (const c of w.camps) expect(Math.hypot(c.x - o.bx - o.w / 2, c.y - o.by - o.h / 2)).toBeGreaterThanOrEqual(18);
      for (const x of w.decor) if (x.kind === 'signpost' || x.kind === 'menhir' || x.kind === 'pillar') expect(near(x.x, x.y, 1)).toBe(false);
      for (const s of w.stations) if (!s.site) expect(s.bx < o.bx + o.w + 3 && o.bx - 3 < s.bx + s.w && s.by < o.by + o.h + 3 && o.by - 3 < s.by + s.h).toBe(false);
      // haunts stay on open ground of their zone, apart
      for (const sp of w.spawners) {
        expect(w.walkable(sp.x, sp.y)).toBe(true);
        expect(w.nodeAt.has(w.idx(sp.x, sp.y))).toBe(false);
      }
    });
  }

  it('is deterministic, and each world owns its copy', () => {
    const a = new World(4242);
    const b = new World(4242);
    expect(a.outpost).toEqual(b.outpost);
    expect(a.spawners.map((s) => [s.x, s.y])).toEqual(b.spawners.map((s) => [s.x, s.y]));
    a.outpost!.bx = -1;
    expect(new World(4242).outpost!.bx).not.toBe(-1);
  });

  it('sprites have even rows (no sheared pixels)', () => {
    for (let v = 0; v < 10; v++) expect(new Set(stakeRows(v).map((r) => r.length)).size, `stake ${v}`).toBe(1);
    expect(new Set(lintelRows().map((r) => r.length)).size).toBe(1);
  });
});

describe('Outpost 1: the player', () => {
  it('pinned when seen, found when walked into; the goal follows', () => {
    const g = game();
    const o = g.world.outpost!;
    expect(outpostSeen(g)).toBe(false);
    g.p.x = o.gx + 0.5;
    g.p.y = o.gy + 5.5;
    outpostTick(g, true);
    expect(outpostSeen(g)).toBe(true);
    expect(outpostFound(g)).toBe(false);
    g.p.x = o.fx + 0.5;
    g.p.y = o.fy + 1.5;
    outpostTick(g, true);
    expect(outpostFound(g)).toBe(true);
    expect(g.chat.some((m) => m.text === OUTPOST_LORE)).toBe(true);
    // the goal: after the Mirefen one, pointing at the gate
    const goal = GOALS.find((x) => x.id === 'outpost')!;
    expect(goal.requires).toBe('mire');
    const order = GOAL_ORDER.map((x) => x.id);
    expect(order.indexOf('outpost')).toBeGreaterThan(order.indexOf('mire'));
    expect(order.indexOf('outpost')).toBeLessThan(order.indexOf('rift'));
    expect(goal.check(g)).toBe(true);
    expect(goal.check(game())).toBe(false);
    const t = findGoalTarget('outpost', { px: TOWN_X, py: TOWN_Y, nodes: [], stations: g.world.stations, monsters: [], spots: markerSpots(g.world) })!;
    expect(t.label).toBe(OUTPOST_NAME);
    expect([t.x, t.y]).toEqual([o.gx + 0.5, o.gy + 0.5]);
  });

  it('its stations work there (no Vault out here); rest by the fire heals faster', () => {
    const g = game();
    const o = g.world.outpost!;
    const vendor = g.world.stations.find((s) => s.site === 'outpost' && s.id === 'vendor')!;
    g.p.x = vendor.x + 0.5;
    g.p.y = vendor.y + 0.5;
    expect(g.nearStation('vendor')).toBe(true);
    expect(g.nearStation('market', 6)).toBe(true);
    expect(g.vaultInReach()).toBe(false);
    expect(restMul(g)).toBe(1);
    const [fx, fy] = fireFront(o);
    g.p.x = fx;
    g.p.y = fy;
    expect(restMul(g)).toBe(REST_MUL);
    g.recalc();
    g.lastHurt = -999;
    g.p.hp = 1;
    g.update(1);
    const fireHeal = g.p.hp - 1;
    g.p.x = o.gx + 0.5;
    g.p.y = o.gy + 6.5;
    g.p.hp = 1;
    g.update(1);
    expect(fireHeal).toBeGreaterThan((g.p.hp - 1) * 1.5);
  });

  it('monsters give up the chase at its stakes', () => {
    const g = game();
    const o = g.world.outpost!;
    g.p.x = o.fx + 0.5;
    g.p.y = o.fy + 1.5;
    const sp = g.world.spawners.reduce((a, b) => (Math.hypot(b.x - o.gx, b.y - o.gy) < Math.hypot(a.x - o.gx, a.y - o.gy) ? b : a));
    const m = g.spawnLoose(sp.def, sp.level, o.gx + 0.5, o.gy + 1.5);
    m.target = 'player';
    g.invuln = 0;
    g.updateMonsters(0.1);
    expect(m.target).toBeNull();
  });

  it('a fall in the wilds wakes you by its fire once found, if nearer than town', () => {
    const g = game();
    const o = g.world.outpost!;
    g.p.x = o.gx + 0.5;
    g.p.y = o.gy + 4.5;
    expect(respawnPoint(g).where).toBe('Brindlehollow');
    ensureOutpost(g.s).found.push(OUTPOST_ID);
    g.playerDie('a test');
    expect([g.p.x, g.p.y]).toEqual(fireFront(o));
    expect(g.chat.some((m) => m.text.includes(`woke up in the watchfire of ${OUTPOST_NAME}`) || m.text.includes(OUTPOST_NAME))).toBe(true);
    // nearer town: town
    g.p.x = TOWN_X + 15.5;
    g.p.y = TOWN_Y + 0.5;
    g.playerDie('a test');
    expect([g.p.x, g.p.y]).toEqual([TOWN_X + 0.5, TOWN_Y + 0.5]);
  });
});

describe('Outpost 1: adventurers', () => {
  const ready = () => {
    const g = game();
    g.sim.catchUp(1800);
    const on = g.s.agents.filter((a) => a.online);
    for (const a of on) {
      a.task = { kind: 'idle', until: g.now + 9999 };
      g.sim.rt.get(a.id)!.path = [];
      a.x = TOWN_X + 0.5;
      a.y = TOWN_Y + 0.5;
    }
    return { g, on };
  };

  it('a mid-level adventurer idling in town walks the road out, arrives, rests and is based there a while', () => {
    const { g, on } = ready();
    for (const a of on) a.xp.combat = xpForLevel(a === on[0] ? STAY_LEVEL + 3 : 1);
    const rt = outpostRuntime(g);
    rt.nextSendAt = 0;
    outpostSimTick(g);
    expect(rt.sent).toBe(1);
    const a = on[0];
    expect(a.task.ref).toBe(OUTPOST_REF);
    expect(activityText(g, a)).toContain('On the road to');
    const tally = outpostTally(g);
    const o = g.world.outpost!;
    for (let i = 0; i < 20 * 240 && rt.arrivals === 0; i++) {
      rt.nextSendAt = g.now + 999; // only this one
      a.online = true;
      a.hp = Math.max(a.hp, 1);
      g.update(1 / 20);
    }
    expect(rt.arrivals).toBe(1);
    expect(g.world.inOutpost(a.x, a.y)).toBe(true);
    expect(outpostTally(g)).toBeGreaterThanOrEqual(tally + 1);
    expect(activityText(g, a)).toContain('Resting at');
    // based: they hunt the haunts about the stockade
    const sps = g.world.spawners.filter(() => true);
    const near = outpostHaunts(g, a, sps)!;
    expect(near.length).toBeGreaterThan(0);
    const [cx, cy] = [o.bx + o.w / 2, o.by + o.h / 2];
    for (const s of near) expect(Math.hypot(s.x - cx, s.y - cy)).toBeLessThanOrEqual(HAUNT_RANGE);
    expect(outpostHaunts(g, on[1], sps)).toBeNull();
    // a heavy bag: off to the factor, then the yard
    a.bag.ore_copper = 60;
    expect(outpostTrade(g, a)).toBe(true);
    expect(a.task).toMatchObject({ kind: 'trade', ref: OUTPOST_REF });
    const trades = rt.trades;
    for (let i = 0; i < 20 * 30 && rt.trades === trades; i++) g.update(1 / 20);
    expect(rt.trades).toBe(trades + 1);
    // the stay over: home along the road
    for (const st of rt.stays.values()) st.base = g.now - 1;
    expect(outpostTrade(g, a)).toBe(true);
    expect(rt.homes).toBe(1);
    expect(outpostDoing(g, a)).toContain('home');
    for (let i = 0; i < 20 * 240 && !g.world.inTown(a.x, a.y); i++) {
      a.online = true;
      a.hp = Math.max(a.hp, 1);
      g.update(1 / 20);
    }
    expect(g.world.inTown(a.x, a.y)).toBe(true);
    // lines only from those real events
    const all = Object.values(OUTPOST_LINES).flat();
    const said = g.chat.filter((m) => all.some((l) => m.text.startsWith(l.split('{')[0]) && l.split('{')[0].length > 6));
    expect(said.length).toBeLessThanOrEqual(4);
  });

  it('nobody low-level is sent; anyone close by trades there instead of walking to town; far off, town', () => {
    const { g, on } = ready();
    for (const a of on) a.xp.combat = xpForLevel(STAY_LEVEL - 4);
    const rt = outpostRuntime(g);
    rt.nextSendAt = 0;
    outpostSimTick(g);
    expect(rt.sent).toBe(0);
    const o = g.world.outpost!;
    const a: AgentState = on[0];
    a.x = o.gx + 0.5;
    a.y = o.gy + 6.5;
    expect(outpostTrade(g, a)).toBe(true);
    expect(a.task.ref).toBe(OUTPOST_REF);
    a.x = TOWN_X + 20.5;
    a.y = TOWN_Y + 0.5;
    a.task = { kind: 'idle', until: 0 };
    expect(outpostTrade(g, a)).toBe(false);
  });

  it('nobody sets off while the realm is quiet; offline the visits keep being counted', () => {
    const g = game();
    const before = outpostTally(g);
    outpostCoarse(g, COARSE_VISIT_EVERY * 4);
    expect(outpostTally(g)).toBe(before + 4);
    const h = game(77);
    const rt = outpostRuntime(h);
    h.sim.catchUp(3600);
    expect(rt.sent).toBe(0);
    expect(outpostTally(h)).toBeGreaterThanOrEqual(10);
  });
});

describe('Outpost 1: saves', () => {
  it('old saves load without it; damaged entries are repaired; a round trip keeps it', () => {
    const s = JSON.parse(JSON.stringify(newGame('Old', WORLD_SEED)));
    delete s.outpost;
    expect(migrate(JSON.parse(JSON.stringify(s))).outpost).toBeUndefined();
    s.outpost = { seen: [OUTPOST_ID, 'nope', OUTPOST_ID, 4], found: 'x', tally: -3 };
    const m = migrate(s);
    expect(m.outpost).toEqual({ seen: [OUTPOST_ID], found: [], tally: 0 });
    const g = new Game(m, WORLD_SEED);
    expect(outpostSeen(g)).toBe(true);
    ensureOutpost(g.s).found.push(OUTPOST_ID);
    g.s.outpost!.tally = 42;
    const back = importSave(exportSave(g.s));
    expect(back.outpost).toEqual({ seen: [OUTPOST_ID], found: [OUTPOST_ID], tally: 42 });
    const g2 = new Game(back, WORLD_SEED);
    expect(outpostFound(g2)).toBe(true);
    expect(outpostTally(g2)).toBe(42);
  });
});
