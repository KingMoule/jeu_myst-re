import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { Game } from '../src/game/game';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { migrate, newGame } from '../src/game/save';
import { levelForXp, xpForLevel } from '../src/data/skills';
import { MAT, MATERIALS } from '../src/data/items';
import { RECIPES } from '../src/data/recipes';
import { GOALS } from '../src/game/goals';
import { GOAL_TARGETS, avoidRects, currentGoal, edgePoint, findGoalTarget, type MarkerWorld } from '../src/game/goalmarker';
import { markerSpots } from '../src/game/places';
import { bannerRows } from '../src/render/props';
import { enterDelve, leaveDelve } from '../src/game/dungeon';
import { INV_SIZE, type AgentState } from '../src/game/state';
import { REALM_CAP } from '../src/game/sim';

const SEED = 1515;

// every realm here is fully pinned: parts of the sim read Math.random and the wall clock
beforeEach(() => {
  const rr = new RNG(15);
  vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
  vi.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
});
afterEach(() => vi.restoreAllMocks());

const fresh = (seed = SEED) => new Game(newGame('Wick', seed), seed);
const cult = (a: AgentState) => levelForXp(a.xp.cultivation);

function badNumbers(v: unknown, path = 's', out: string[] = [], seen = new Set<unknown>()): string[] {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) out.push(`${path}=${v}`);
  } else if (v && typeof v === 'object' && !seen.has(v)) {
    seen.add(v);
    for (const [k, x] of Object.entries(v)) badNumbers(x, `${path}.${k}`, out, seen);
  }
  return out;
}
/** Gold in the realm minus the ledger's net flow: constant unless gold appears or vanishes unrecorded. */
const drift = (g: Game) => {
  const L = ledgerTotals(g.s);
  return moneySupply(g.s) - (L.gin - L.gout);
};
function sane(g: Game) {
  expect(badNumbers(g.s)).toEqual([]);
  expect(g.p.gold).toBeGreaterThanOrEqual(-1e-6);
  expect(g.p.inv.length).toBe(INV_SIZE);
  for (const e of g.p.inv) if (e?.kind === 'mat') expect(e.qty, e.id).toBeGreaterThan(0);
  for (const a of g.s.agents) {
    expect(a.gold, a.name).toBeGreaterThanOrEqual(-1e-6);
    for (const [k, v] of Object.entries(a.bag)) {
      expect(MAT[k], k).toBeTruthy();
      expect(v, `${a.name} ${k}`).toBeGreaterThan(0);
      expect(Number.isInteger(v), `${a.name} ${k}=${v}`).toBe(true);
    }
  }
  const m = g.s.market;
  for (const o of m.orders) {
    expect(o.qty, `order ${o.id}`).toBeGreaterThan(0);
    expect(o.price, `order ${o.id}`).toBeGreaterThan(0);
    expect(MAT[o.mat]).toBeTruthy();
  }
  expect(new Set(m.orders.map((o) => o.id)).size).toBe(m.orders.length);
  for (const o of m.orders) expect(o.id).toBeLessThan(m.nextId);
  for (const [k, v] of Object.entries(m.mailbox.mats)) expect(v, `mailbox ${k}`).toBeGreaterThan(0);
  expect(m.mailbox.gold).toBeGreaterThanOrEqual(0);
  for (const mat of MATERIALS) {
    const bids = m.orders.filter((o) => o.mat === mat.id && o.side === 'buy');
    const asks = m.orders.filter((o) => o.mat === mat.id && o.side === 'sell');
    if (!bids.length || !asks.length) continue;
    const hi = Math.max(...bids.map((o) => o.price));
    const lo = Math.min(...asks.map((o) => o.price));
    if (hi >= lo) {
      const hb = bids.filter((o) => o.price >= lo).map((o) => o.owner);
      const la = asks.filter((o) => o.price <= hi).map((o) => o.owner);
      expect(hb.every((o) => la.every((x) => x === o)), `${mat.id} crossed ${hi} >= ${lo}`).toBe(true);
    }
  }
  expect(new Set(g.s.agents.map((a) => a.id)).size).toBe(g.s.agents.length);
  expect(new Set(g.s.agents.map((a) => a.name)).size).toBe(g.s.agents.length);
}
/** Forget every grower in the realm (as if the founding veterans had all retired). */
function noGrowers(g: Game) {
  for (const a of g.s.agents) if (cult(a) >= 45) a.xp.cultivation = xpForLevel(10);
}

describe('QA15: homesteader arrivals', () => {
  it('arrivals refill the growers up to a few, then stop; homesteaders are field hands with a story', () => {
    const g = fresh();
    noGrowers(g);
    const homesteaders: AgentState[] = [];
    for (let i = 0; i < 80; i++) {
      const before = g.s.agents.filter((a) => cult(a) >= 45).length;
      const a = g.sim.newcomer();
      expect(g.s.agents).toContain(a);
      if (cult(a) >= 45) {
        // only while fewer than three can raise Frostgourd
        expect(before).toBeLessThan(3);
        homesteaders.push(a);
      }
      // keep the realm under its cap so arrivals keep coming
      if (g.s.agents.length > 85) (g.sim as any).removeAgent(g.s.agents.find((x) => cult(x) < 45 && x !== a)!);
    }
    expect(homesteaders.length).toBe(3);
    for (const a of homesteaders) {
      expect(['gatherer', 'casual']).toContain(a.personality);
      expect(cult(a)).toBeLessThanOrEqual(53);
      expect(a.deeds?.some((d) => d.text.includes('outlying farms'))).toBe(true);
      // green at everything else: a fresh combat level, a modest kitchen
      expect(levelForXp(a.xp.combat)).toBeLessThan(5);
      expect(levelForXp(a.xp.cooking)).toBeLessThanOrEqual(20);
    }
    sane(g);
  });

  it('a live homesteader arrival is announced as a grower; ordinary ones as first-timers', () => {
    const g = fresh();
    noGrowers(g);
    let grower = 0;
    let plain = 0;
    for (let i = 0; i < 40 && (grower === 0 || plain === 0); i++) {
      g.s.nextAgentAt = g.now - 1;
      const n = g.s.agents.length;
      g.sim.update(0.25);
      g.s.time += 0.25;
      if (g.s.agents.length <= n) continue;
      const a = g.s.agents[g.s.agents.length - 1];
      const msg = g.chat.filter((m) => m.text.startsWith(a.name)).pop();
      expect(msg, a.name).toBeTruthy();
      if (cult(a) >= 45) (grower++, expect(msg!.text).toContain('outlying farms'));
      else (plain++, expect(msg!.text).toContain('for the first time'));
      expect(a.online).toBe(true);
      expect(a.toggleAt).toBeGreaterThan(g.now);
    }
    expect(grower).toBeGreaterThan(0);
    expect(plain).toBeGreaterThan(0);
  });
});

describe('QA15: eaten food and starter kits', () => {
  it('pies and roasts are eaten offline, bags never go negative, and the books balance', () => {
    const g = fresh();
    const d0 = drift(g);
    // stock every adventurer with a handful of pies and roasts
    for (const a of g.s.agents) {
      a.bag.food_harvestpie = 3;
      a.bag.food_gourdfeast = 2;
    }
    const held0 = g.s.agents.reduce((s, a) => s + (a.bag.food_harvestpie ?? 0) + (a.bag.food_gourdfeast ?? 0), 0);
    g.sim.catchUp(86400, { maxSeconds: 86400, step: 1800 });
    sane(g);
    expect(Math.abs(drift(g) - d0)).toBeLessThan(1);
    // some were eaten (pies by fighters and field hands, roasts before cold fights)
    const held = g.s.agents.reduce((s, a) => s + (a.bag.food_harvestpie ?? 0) + (a.bag.food_gourdfeast ?? 0), 0);
    const listed = g.s.market.orders.filter((o) => o.side === 'sell' && (o.mat === 'food_harvestpie' || o.mat === 'food_gourdfeast')).reduce((s, o) => s + o.qty, 0);
    expect(held + listed).toBeLessThan(held0);
  }, 40000);

  it('a newcomer with coin shops for a starter kit; a week later they no longer do', () => {
    const g = fresh();
    const a = g.sim.addAgent(1);
    a.personality = 'gatherer';
    a.online = true;
    a.gold = 60;
    a.bag = {};
    const owned = (id: string) => (a.bag[id] ?? 0) + g.s.market.orders.filter((o) => o.owner === a.id && o.side === 'buy' && o.mat === id).reduce((s, o) => s + o.qty, 0);
    const g0 = a.gold;
    g.sim.tradeAtPost(a);
    expect(owned('pot_heal_1') + owned('food_rootstew'), 'starter kit wanted').toBeGreaterThan(0);
    // never spends (or escrows) more than they hold
    expect(a.gold).toBeGreaterThanOrEqual(0);
    expect(a.gold).toBeLessThanOrEqual(g0);
    sane(g);

    const b = g.sim.addAgent(1);
    b.personality = 'gatherer';
    b.online = true;
    b.gold = 60;
    b.bag = {};
    b.joined = g.now - 7 * 86400;
    g.sim.tradeAtPost(b);
    const ownedB = (id: string) => (b.bag[id] ?? 0) + g.s.market.orders.filter((o) => o.owner === b.id && o.side === 'buy' && o.mat === id).reduce((s, o) => s + o.qty, 0);
    expect(ownedB('pot_heal_1')).toBe(0);
    // an old save may lack the join date: no kit, no NaN
    const c = g.sim.addAgent(1);
    c.online = true;
    (c as any).joined = undefined;
    g.sim.tradeAtPost(c);
    sane(g);
  });

  it('enchanters bid for radiant motes; cooks mostly skip a crop dish that sells at a loss, not one that pays', () => {
    const g = fresh();
    const e = g.sim.addAgent(1);
    e.personality = 'crafter';
    e.online = true;
    e.xp.enchanting = xpForLevel(32);
    e.gold = 5000;
    e.bag = {};
    g.sim.tradeAtPost(e);
    const radiant = (e.bag.mote_radiant ?? 0) + g.s.market.orders.filter((o) => o.owner === e.id && o.mat === 'mote_radiant' && o.side === 'buy').reduce((s, o) => s + o.qty, 0);
    expect(radiant).toBeGreaterThanOrEqual(1);
    sane(g);

    const pie = RECIPES.find((r) => r.id === 'cook_harvestpie')!;
    const lossDish = (r: typeof pie) => (g.sim as any).lossDish(r) as boolean;
    // no history yet: base values say the pie pays (52 vs 42 in crops), so it is never skipped
    let skips = 0;
    for (let i = 0; i < 200; i++) skips += lossDish(pie) ? 1 : 0;
    expect(skips).toBe(0);
    // non-crop and non-cooking recipes are never touched
    for (const r of RECIPES.filter((r) => r.skill !== 'cooking').slice(0, 20)) expect(lossDish(r)).toBe(false);
    // the pie trades for 20 while its crops cost 60: most cooks skip it, some still bake for the practice
    const m = g.s.market;
    m.history.food_harvestpie = [{ t: g.now, p: 20, q: 5 } as any];
    m.history.crop_moonbarley = [{ t: g.now, p: 20, q: 5 } as any];
    m.history.crop_hearthroot = [{ t: g.now, p: 10, q: 5 } as any];
    skips = 0;
    for (let i = 0; i < 400; i++) skips += lossDish(pie) ? 1 : 0;
    expect(skips).toBeGreaterThan(240);
    expect(skips).toBeLessThan(360);
  });
});

describe('QA15: goal marker', () => {
  const world = (over: Partial<MarkerWorld> = {}): MarkerWorld => ({ px: 0, py: 0, nodes: [], stations: [], monsters: [], ...over });

  it('walks the whole goal chain to the end; every mapped goal is reachable and the end has no marker', () => {
    const g = fresh();
    const done: string[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < GOALS.length + 2; i++) {
      const cur = currentGoal(done);
      if (!cur) break;
      expect(done).not.toContain(cur.id);
      if (cur.requires) expect(done).toContain(cur.requires);
      seen.add(cur.id);
      const tgt = findGoalTarget(cur.id, { px: g.p.x, py: g.p.y, nodes: g.world.nodes, stations: g.world.stations, monsters: g.monsters, spots: markerSpots(g.world) });
      if (GOAL_TARGETS[cur.id]) {
        expect(tgt, cur.id).not.toBeNull();
        expect(Number.isFinite(tgt!.dist) && tgt!.dist >= 0).toBe(true);
      } else expect(tgt).toBeNull();
      done.push(cur.id);
    }
    expect(currentGoal(done)).toBeUndefined();
    expect(done.length).toBe(GOALS.length);
    for (const id of Object.keys(GOAL_TARGETS)) expect(seen.has(id), id).toBe(true);
    expect(findGoalTarget(undefined, world())).toBeNull();
    expect(findGoalTarget('no_such_goal', world())).toBeNull();
    // a save with goals done out of order (or unknown ids from a newer build) still resolves
    expect(currentGoal(['zzz', 'slime'])?.id).toBe('chop');
  });

  it('is null in an empty or hostile world and never points at bosses, elites or the dead', () => {
    for (const id of Object.keys(GOAL_TARGETS)) expect(findGoalTarget(id, world()), id).toBeNull();
    const mon = (o: object) => ({ x: 3, y: 4, dead: false, boss: false, level: 1, name: 'Slime', ...o });
    expect(findGoalTarget('slime', world({ monsters: [mon({ dead: true }), mon({ boss: true }), mon({ elite: { tier: 1 } })] }))).toBeNull();
    const t = findGoalTarget('slime', world({ monsters: [mon({ boss: true, x: 1, y: 0 }), mon({})] }))!;
    expect(t.dist).toBeCloseTo(5);
    // only depleted nodes: still points at the nearest
    const node = (x: number, charges: number) => ({ x, y: 0, charges, def: { id: 'tree_pine' } });
    expect(findGoalTarget('chop', world({ nodes: [node(30, 0), node(5, 0)] }))!.x).toBe(5.5);
    // a station goal with its station missing (a world without it): null, not a crash
    expect(findGoalTarget('smelt', world({ stations: [{ id: 'market', name: 'Post', x: 1, y: 1 }] }))).toBeNull();
  });

  it('edge arrows stay on the padded screen and clear of HUD panels for any direction', () => {
    const r = new RNG(77);
    const W = 800, H = 600, PAD = 24;
    const rects = [{ x: 0, y: 0, w: 220, h: 90 }, { x: 600, y: 520, w: 200, h: 80 }];
    for (let i = 0; i < 500; i++) {
      // the centre may sit off screen (camera clamps at the world edge)
      const cx = r.range(-100, W + 100), cy = r.range(-100, H + 100);
      const a = r.range(0, Math.PI * 2);
      const p = edgePoint(cx, cy, Math.cos(a) * r.range(0.01, 900), Math.sin(a) * r.range(0.01, 900), W, H, PAD)!;
      expect(p).not.toBeNull();
      expect(Number.isFinite(p[0]) && Number.isFinite(p[1])).toBe(true);
      expect(p[0]).toBeGreaterThanOrEqual(PAD - 1e-6);
      expect(p[0]).toBeLessThanOrEqual(W - PAD + 1e-6);
      expect(p[1]).toBeGreaterThanOrEqual(PAD - 1e-6);
      expect(p[1]).toBeLessThanOrEqual(H - PAD + 1e-6);
      const [x, y] = avoidRects(W / 2, H / 2, p[0], p[1], rects, 8);
      expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
      const inside = rects.some((q) => x > q.x - 8 && x < q.x + q.w + 8 && y > q.y - 8 && y < q.y + q.h + 8);
      expect(inside, `${x},${y}`).toBe(false);
    }
    expect(edgePoint(10, 10, 0, 0, W, H, PAD)).toBeNull();
    expect(avoidRects(5, 5, 5, 5, [], 4)).toEqual([5, 5]);
  });
});

describe('QA15: props and the realm', () => {
  it('banner rows: any frame number wraps cleanly; every frame stays in bounds', () => {
    const base = [0, 1, 2, 3].map((f) => bannerRows(f).join('\n'));
    for (const f of [0, 1, 2, 3]) {
      const rows = bannerRows(f);
      expect(rows.every((r) => r.length === rows[0].length)).toBe(true);
      expect(rows.join('')).toMatch(/^[.qytrRh]+$/);
    }
    // bannerSprite wraps its frame before calling bannerRows; the rows of wrapped frames match
    const wrap = (n: number) => ((n % 4) + 4) % 4;
    for (const n of [-5, -1, 4, 7, 1001]) expect(bannerRows(wrap(n)).join('\n')).toBe(base[wrap(n)]);
  });

  it('a fresh first session, save/load/save is byte-identical, and two runs of one seed agree', () => {
    const run = () => {
      const rr = new RNG(15);
      vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
      const g = fresh();
      const pine = g.world.nodes.filter((n) => n.def.id === 'tree_pine');
      for (let s = 0; s < 600; s++) {
        if (!g.action && !g.path.length && !g.p.goalsDone.includes('chop')) {
          const n = pine.filter((n) => n.charges > 0).sort((a, b) => Math.hypot(a.x - g.p.x, a.y - g.p.y) - Math.hypot(b.x - g.p.x, b.y - g.p.y))[0];
          if (n) g.startGather(n);
        }
        for (let i = 0; i < 4; i++) g.update(0.25);
      }
      return g;
    };
    const g = run();
    expect(g.p.goalsDone).toContain('chop');
    sane(g);
    const a = JSON.stringify(g.s);
    const g2 = new Game(migrate(JSON.parse(a)), SEED);
    expect(JSON.stringify(g2.s)).toBe(a);
    // item uids come from a process-wide counter (unique, not seeded): everything else must match
    const noUid = (t: string) => t.replace(/"uid":"[^"]*"/g, '"uid":""');
    const b = run();
    expect(noUid(JSON.stringify(b.s))).toBe(noUid(a));
  }, 40000);

  it('three days away: catch-up keeps every number finite, books balanced, and the realm populated', () => {
    const g = fresh();
    const d0 = drift(g);
    const gold0 = g.p.gold;
    for (let d = 0; d < 3; d++) {
      g.sim.catchUp(86400, { maxSeconds: 86400, step: 2400 });
      sane(g);
      expect(Math.abs(drift(g) - d0), `day ${d}`).toBeLessThan(1);
    }
    expect(g.p.gold).toBe(gold0);
    expect(g.s.agents.length).toBeGreaterThan(20);
    expect(g.s.agents.length).toBeLessThanOrEqual(REALM_CAP);
    // after the catch-up everyone stands somewhere walkable in town, idle, at full health
    for (const a of g.s.agents) {
      expect(g.world.walkable(Math.floor(a.x), Math.floor(a.y)), a.name).toBe(true);
      expect(a.task.kind).toBe('idle');
    }
    const g2 = new Game(migrate(JSON.parse(JSON.stringify(g.s))), SEED);
    expect(JSON.stringify(g2.s)).toBe(JSON.stringify(g.s));
  }, 50000);

  it('a live quarter hour of frequent arrivals: newcomers shop, the books balance, nothing goes negative', () => {
    const g = fresh();
    noGrowers(g);
    const d0 = drift(g);
    const n0 = g.s.agents.length;
    for (let s = 0; s < 900; s++) {
      if (s % 45 === 0) g.s.nextAgentAt = g.now - 1;
      for (let i = 0; i < 4; i++) g.update(0.25);
    }
    expect(g.s.agents.length).toBeGreaterThan(n0);
    sane(g);
    expect(Math.abs(drift(g) - d0)).toBeLessThan(1);
  }, 40000);

  it('catch-up from below the Hollow Stair works on the overworld and returns the player below', () => {
    const g = fresh();
    g.p.xp.combat = xpForLevel(20);
    const d0 = drift(g);
    enterDelve(g);
    expect(g.delve).toBeTruthy();
    g.sim.catchUp(6 * 3600, { step: 1200 });
    expect(g.delve).toBeTruthy();
    leaveDelve(g);
    sane(g);
    expect(Math.abs(drift(g) - d0)).toBeLessThan(1);
    const a = JSON.stringify(g.s);
    expect(JSON.stringify(new Game(migrate(JSON.parse(a)), SEED).s)).toBe(a);
  }, 30000);
});
