// Realm 2.0 R1.4 (docs/design/map2.md §5, §10 R1.4 "done"): BigWorld and its pathfinding. 1,000 random queries in four
// 7 x 7-chunk windows (the capital, the Sallowrun crossings, the Cinder Notch, the causeway to the unwoven Wrackline):
// L1 finds exactly what plain A* over the same window finds, at <= 1.15x its cost, p95 <= 2 ms warm; hub-to-hub L2
// times; no path or walkable tile in an unwoven land, nor an open road through its threshold; <= 20 kB a chunk; the
// same paths whatever the order chunks are made in or evicted; exact maths.
import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { REALM2_REGIONS, REALM2_SEED, type RegionId } from '../src/data/realm2';
import { buildRealmWorld, buildWorld } from '../src/game/realm';
import { BigWorld, realm2Realm } from '../src/game/realm/bigworld';
import { CHUNK, realm2Chunk } from '../src/game/realm/chunk';
import { liveBytes, recordBytes } from '../src/game/realm/chunkstore';
import { RealmChunkWorld } from '../src/game/realm/chunkworld';
import { l1Search, pathCost, refineAll, tileAStar, type ChunkWin, type Path } from '../src/game/realm/pathfind';
import { RealmPlan, realm2Plan } from '../src/game/realm/plan';
import type { WorldLike } from '../src/game/worldlike';
// timing budgets get slack on shared CI runners (main's deploy failed on noisy timings)
const CI_SLACK = process.env.CI ? 3 : 1;

const plan = realm2Plan(REALM2_SEED);
const ALL: RegionId[] = REALM2_REGIONS.map((r) => r.id);
const allPlan = () => new RealmPlan({ seed: REALM2_SEED, mapW: 2048, mapH: 2048, chunk: 64, genVersion: plan.genVersion }, { woven: ALL });

/** Windows (cx0, cy0; 7 x 7 chunks): the capital, the river crossings, the Cinder Notch, the causeway to F (unwoven). */
const WINDOWS: [string, number, number][] = [
  ['capital', 5, 12],
  ['crossings', 9, 17],
  ['notch', 13, 8],
  ['causeway', 16, 22],
];

const p95 = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length * 0.95)];

/** A tile path from (sx, sy) is legal: 8-connected steps, every tile walkable, no corner cut. */
function legal(w: WorldLike, sx: number, sy: number, path: Path): string | null {
  let px = sx;
  let py = sy;
  for (const [x, y] of path) {
    const dx = x - px;
    const dy = y - py;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1 || (!dx && !dy)) return `jump ${px},${py} -> ${x},${y}`;
    if (!w.walkable(x, y)) return `blocked ${x},${y}`;
    if (dx && dy && (!w.walkable(px + dx, py) || !w.walkable(px, py + dy))) return `corner ${px},${py} -> ${x},${y}`;
    px = x;
    py = y;
  }
  return null;
}

describe('realm2 BigWorld (R1.4)', () => {
  it('buildRealmWorld builds a BigWorld behind WorldLike; solo is untouched', () => {
    const cfg = realm2Realm();
    expect(() => buildWorld(cfg)).toThrow(/buildRealmWorld/);
    const w = buildRealmWorld(cfg);
    expect(w).toBeInstanceOf(BigWorld);
    expect([w.mapW, w.mapH]).toEqual([2048, 2048]);
    const h = plan.hub('brindlehollow')!;
    expect(w.walkable(h.x, h.y)).toBe(true);
    expect(w.safeAt(h.x, h.y)).toBe(true);
    expect(w.regionAt(h.x, h.y)).toBe(plan.regionAt(h.x, h.y));
    expect(w.bandAt(h.x, h.y)).toEqual(plan.bandAt(h.x, h.y));
    expect(w.zoneAt(h.x, h.y)).toBe(plan.regions()[h.region].family);
    expect(w.tile(-1, 5)).toBe(3); // deep water off the map
    // R1.3's content through the store: the same spawners, warrens, camps and sites as the chunks give, and the same level
    const ref = new RealmChunkWorld(plan);
    const [x0, y0, x1, y1] = [h.x - 400, h.y - 300, h.x + 400, h.y + 300];
    const sp = w.spawnersIn(x0, y0, x1, y1);
    expect(sp.length).toBeGreaterThan(40);
    expect(sp).toEqual(ref.spawnersIn(x0, y0, x1, y1));
    const big = w as BigWorld;
    expect(big.warrensIn(x0, y0, x1, y1).length).toBeGreaterThan(0);
    expect(big.sitesIn(h.x - 64, h.y - 64, h.x + 64, h.y + 64).some((x) => x.kind === 'station')).toBe(true);
    for (const [x, y] of [[h.x + 100, h.y + 37], [h.x - 220, h.y + 140], [h.x + 333, h.y - 250]]) expect(w.dangerAt(x, y)).toBe(ref.dangerAt(x, y));
    const ns = w.nodesIn(h.x - 128, h.y - 128, h.x + 128, h.y + 128);
    expect(ns.length).toBeGreaterThan(50);
    for (const n of ns.slice(0, 30)) expect(w.nodeOn(n.x, n.y)).toBe(n);
    expect(w.approachTile(ns[0].x, ns[0].y, h.x, h.y)).not.toBeNull();
  });

  it('records are bit-packed: the same tiles, labels, nodes and content as the chunk, <= 20 kB with portals', () => {
    const w = new BigWorld(plan);
    const sizes: number[] = [];
    const awake: number[] = [];
    for (const [cx, cy] of [
      [8, 15],
      [12, 21],
      [16, 11],
      [19, 25],
      [1, 1],
      [26, 15],
    ]) {
      const v = w.chunkView(cx, cy)!;
      const raw = new BigWorld(plan).chunkView(cx, cy)!;
      expect(v.tiles).toEqual(raw.tiles);
      // the packed record is the chunk itself
      const c = realm2Chunk(plan, cx, cy);
      expect(v.tiles).toEqual(c.tiles);
      expect(v.solid).toEqual(c.solid);
      expect(v.look).toEqual(c.look);
      expect(v.decor).toEqual(c.decor);
      expect(v.district).toEqual(c.district);
      expect(v.nodes).toEqual(c.nodes);
      expect(v.spawners).toEqual(c.spawners);
      expect(v.warrens).toEqual(c.warrens);
      expect(v.camps).toEqual(c.camps);
      expect(v.sites).toEqual(c.sites);
      const r = w.store.get(cx, cy)!;
      w.store.nav(r);
      sizes.push(recordBytes(r));
      awake.push(recordBytes(r) + liveBytes(r));
    }
    console.log(`R1.4 record bytes (with portals): ${sizes.join(', ')}; awake with live nodes and spawners: ${awake.join(', ')}`);
    for (const b of sizes) expect(b).toBeLessThanOrEqual(20 * 1024);
  });

  it('1,000 random queries in 7x7 windows: same reachability as plain A*, cost <= 1.15x, L1 p95 <= 2 ms', () => {
    const w = new BigWorld(plan);
    const rng = new RNG(4141);
    const l1ms: number[] = [];
    const refineMs: number[] = [];
    const ratios: number[] = [];
    const abstract: number[] = [];
    let found = 0;
    let none = 0;
    let maxExp = 0;
    for (const [name, cx0, cy0] of WINDOWS) {
      const win: ChunkWin = { cx0, cy0, cx1: cx0 + 6, cy1: cy0 + 6 };
      const rect = { x0: cx0 * CHUNK, y0: cy0 * CHUNK, x1: (cx0 + 7) * CHUNK, y1: (cy0 + 7) * CHUNK };
      // warm the window's portals (the server's state after its boot warm-up); plain A* reads a flat copy of the window
      for (let cy = cy0; cy <= cy0 + 6; cy++) for (let cx = cx0; cx <= cx0 + 6; cx++) w.store.nav(w.store.get(cx, cy)!);
      const grid = new Uint8Array(448 * 448);
      for (let y = 0; y < 448; y++) for (let x = 0; x < 448; x++) grid[y * 448 + x] = w.walkable(rect.x0 + x, rect.y0 + y) ? 1 : 0;
      const walk = (x: number, y: number) => grid[(y - rect.y0) * 448 + x - rect.x0] === 1;
      for (let q = 0; q < 250; q++) {
        let sx: number, sy: number, tx: number, ty: number;
        do {
          sx = rect.x0 + rng.int(0, 447);
          sy = rect.y0 + rng.int(0, 447);
        } while (!w.walkable(sx, sy));
        do {
          tx = rect.x0 + rng.int(0, 447);
          ty = rect.y0 + rng.int(0, 447);
        } while (!w.walkable(tx, ty));
        const plain = tileAStar(walk, sx, sy, tx, ty, rect, Infinity);
        let t = performance.now();
        const a = l1Search(w.store, sx, sy, tx, ty, { win });
        l1ms.push(performance.now() - t);
        expect(!!a, `${name} ${sx},${sy} -> ${tx},${ty}`).toBe(!!plain);
        if (!a || !plain) {
          none++;
          continue;
        }
        found++;
        maxExp = Math.max(maxExp, a.expanded);
        t = performance.now();
        const steps = refineAll(w.store, a)!;
        refineMs.push(performance.now() - t);
        expect(legal(w, sx, sy, steps), `${name} ${sx},${sy} -> ${tx},${ty}`).toBeNull();
        expect(steps[steps.length - 1]).toEqual([tx, ty]);
        const cost = pathCost(sx, sy, steps);
        const best = pathCost(sx, sy, plain);
        ratios.push(cost / best);
        abstract.push(a.cost / best);
      }
    }
    // every record the queries touched (portals built): <= 20 kB; awake with live objects reported
    let maxBytes = 0;
    let maxAwake = 0;
    for (const r of w.store.records()) {
      w.store.nodes(r);
      w.store.spawners(r);
      maxBytes = Math.max(maxBytes, recordBytes(r));
      maxAwake = Math.max(maxAwake, recordBytes(r) + liveBytes(r));
    }
    expect(maxBytes).toBeLessThanOrEqual(20 * 1024);
    const mean = ratios.reduce((s, r) => s + r, 0) / ratios.length;
    console.log(
      `R1.4 L1: ${found} found, ${none} unreachable; L1 p95 ${p95(l1ms).toFixed(2)} ms max ${Math.max(...l1ms).toFixed(2)}, ` +
        `refine p95 ${p95(refineMs).toFixed(2)} ms; cost ratio mean ${mean.toFixed(4)} max ${Math.max(...ratios).toFixed(4)} (portal tiles pinned: max ${Math.max(...abstract).toFixed(4)}); max expansions ${maxExp}; ${w.store.size} records, max ${maxBytes} bytes (${maxAwake} awake)`,
    );
    expect(found + none).toBe(1000);
    expect(Math.max(...ratios)).toBeLessThanOrEqual(1.15);
    expect(maxExp).toBeLessThanOrEqual(3000);
    expect(p95(l1ms)).toBeLessThanOrEqual(2 * CI_SLACK);
  }, 120000);

  it('hub to hub: L2 on open roads in well under 0.2 ms, and a long walk refines into a legal path', () => {
    const w = new BigWorld(plan);
    const hubs = plan.hubs().filter((h) => h.woven);
    const ms: number[] = [];
    const times: string[] = [];
    for (const a of hubs)
      for (const b of hubs) {
        if (a === b) continue;
        // the fastest of five runs: a pause of a busy machine is not the planner's cost
        let r = null as ReturnType<typeof w.roadBetween>;
        let best = Infinity;
        for (let k = 0; k < 5; k++) {
          const t = performance.now();
          r = w.roadBetween(a.id, b.id);
          best = Math.min(best, performance.now() - t);
        }
        ms.push(best);
        expect(r, `${a.id} -> ${b.id}`).not.toBeNull();
        for (const leg of r!.legs) expect(leg.edge.open).toBe(true);
        if (a.id === 'brindlehollow') times.push(`${b.id} ${(r!.cost / 4.4 / 60).toFixed(1)} min`);
      }
    console.log(`R1.4 L2: ${ms.length} hub pairs, p95 ${p95(ms).toFixed(3)} ms, max ${Math.max(...ms).toFixed(3)}; from the capital: ${times.join(', ')}`);
    expect(p95(ms)).toBeLessThan(0.2 * CI_SLACK);
    // a long walk across the realm (capital to the eastern start), planned on the roads then refined lazily
    const a = plan.hub('brindlehollow')!;
    const b = plan.hub('gullwick')!;
    let t = performance.now();
    const pp = w.planPath(a.x, a.y, b.x, b.y)!;
    const planMs = performance.now() - t;
    expect(pp.level).toBe(2);
    t = performance.now();
    const first = pp.next()!;
    const firstMs = performance.now() - t;
    expect(first.length).toBeGreaterThan(0);
    const rest = pp.rest()!;
    const path = [...first, ...rest];
    expect(legal(w, a.x, a.y, path)).toBeNull();
    expect(path[path.length - 1]).toEqual([b.x, b.y]);
    console.log(`R1.4 capital -> Gullwick: plan ${planMs.toFixed(1)} ms, first piece ${firstMs.toFixed(2)} ms, ${path.length} tiles, cost ${pathCost(a.x, a.y, path).toFixed(0)} (roads ${pp.cost.toFixed(0)})`);
    // findPath gives the same walk at once
    expect(w.findPath(a.x, a.y, b.x, b.y)).toEqual(path);
  }, 60000);

  it('no path through an unwoven land: its tiles are not walkable and its thresholds close, until it is woven', () => {
    const w = new BigWorld(plan);
    const open = new BigWorld(allPlan());
    const unwoven = plan.regions().filter((r) => !r.woven);
    expect(unwoven.map((r) => r.id)).toContain('F');
    let checked = 0;
    for (const n of plan.routes().nodes) {
      if (n.kind !== 'crossing' || !n.joins.some((r) => !plan.isWoven(r)) || !n.joins.some((r) => plan.isWoven(r))) continue;
      // a woven tile and an unwoven tile near the threshold, walkable once all is woven, joined there
      let from: [number, number] | null = null;
      let to: [number, number] | null = null;
      for (let r = 4; r < 64 && (!from || !to); r += 4)
        for (let k = 0; k < 32 && (!from || !to); k++) {
          const x = n.x + Math.floor((r * [1, 1, 0, -1, -1, -1, 0, 1][k % 8]) / (k < 8 ? 1 : 2));
          const y = n.y + Math.floor((r * [0, 1, 1, 1, 0, -1, -1, -1][k % 8]) / (k < 8 ? 1 : 2));
          if (!open.walkable(x, y)) continue;
          const reg = plan.regionAt(x, y);
          if (reg < 0) continue;
          if (plan.isWoven(reg)) from ??= [x, y];
          else to ??= [x, y];
        }
      if (!from || !to) continue;
      expect(w.walkable(to[0], to[1]), `${n.id} ${to}`).toBe(false);
      expect(w.findPath(from[0], from[1], to[0], to[1]), n.id).toBeNull();
      expect(open.findPath(from[0], from[1], to[0], to[1]), `${n.id} woven`).not.toBeNull();
      checked++;
    }
    console.log(`R1.4 thresholds checked: ${checked}`);
    expect(checked).toBeGreaterThanOrEqual(4);
    // the roads: no open road into an unwoven land, and none through one
    for (const r of unwoven) for (const h of r.hubs) expect(w.roadBetween('brindlehollow', h), h).toBeNull();
    const cap = plan.hub('brindlehollow')!;
    for (const h of plan.hubs().filter((x) => x.woven)) {
      const route = w.roadBetween(cap.id, h.id)!;
      for (const leg of route.legs) for (const [x, y] of leg.points) expect(plan.isWoven(Math.max(0, plan.regionAt(x, y))) || plan.regionAt(x, y) < 0).toBe(true);
    }
    // weaving a land opens it: the mask follows the realm state
    const live = new BigWorld(new RealmPlan({ seed: REALM2_SEED, mapW: 2048, mapH: 2048, chunk: 64, genVersion: plan.genVersion }));
    const c = plan.routes().nodes.find((x) => x.id === 'causeway')!;
    let fTile: [number, number] | null = null;
    for (let d = 2; d < 64 && !fTile; d++) for (const [x, y] of [[c.x + d, c.y], [c.x, c.y + d], [c.x - d, c.y], [c.x, c.y - d]] as const) if (!fTile && open.walkable(x, y) && plan.regions()[plan.regionAt(x, y)]?.id === 'F') fTile = [x, y];
    expect(fTile).not.toBeNull();
    expect(live.walkable(fTile![0], fTile![1])).toBe(false);
    live.weave('F');
    expect(live.walkable(fTile![0], fTile![1])).toBe(true);
    expect(live.roadBetween('brindlehollow', plan.regions().find((r) => r.id === 'F')!.hubs[0])).not.toBeNull();
  }, 60000);

  it('deterministic: the same paths whatever the order chunks are made in, and under a tight byte budget', () => {
    const rng = new RNG(77);
    const qs: [number, number, number, number][] = [];
    const a = new BigWorld(plan);
    const x0 = 9 * CHUNK;
    const y0 = 17 * CHUNK;
    while (qs.length < 24) {
      const q: [number, number, number, number] = [x0 + rng.int(0, 447), y0 + rng.int(0, 447), x0 + rng.int(0, 447), y0 + rng.int(0, 447)];
      if (a.walkable(q[0], q[1]) && a.walkable(q[2], q[3])) qs.push(q);
    }
    const ref = qs.map((q) => a.findPath(...q));
    // another world: chunks made in reverse order first, then a budget of ~60 records (evictions on the way)
    const b = new BigWorld(plan, undefined, { maxBytes: 60 * 16 * 1024 });
    for (let cy = 25; cy >= 15; cy--) for (let cx = 17; cx >= 7; cx--) b.store.get(cx, cy);
    expect(b.store.evicted).toBeGreaterThan(0);
    expect(b.store.bytes).toBeLessThanOrEqual(60 * 16 * 1024 + 20 * 1024);
    expect(qs.map((q) => b.findPath(...q))).toEqual(ref);
    expect(ref.filter((p) => p).length).toBeGreaterThan(18);
  }, 60000);

  it('the awake set keeps chunks and node state; sleeping chunks wake full; the warm-up logs progress', () => {
    const w = new BigWorld(plan, undefined, { maxBytes: 8 * 16 * 1024 });
    const h = plan.hub('brindlehollow')!;
    const awake = w.wakeAround([[h.x, h.y]], 160);
    expect(awake.length).toBeGreaterThanOrEqual(16);
    const n = w.nodesIn(h.x - 64, h.y - 64, h.x + 64, h.y + 64)[0];
    n.charges = 0;
    n.respawnAt = 99;
    const sp = w.spawnersIn(h.x - 160, h.y - 160, h.x + 160, h.y + 160)[0];
    sp.alive = 2;
    sp.nextAt = 50;
    for (let cx = 0; cx < 12; cx++) w.store.get(cx, 2); // push the budget: awake chunks stay
    for (const id of awake) expect(w.store.has(id)).toBe(true);
    expect(w.nodeOn(n.x, n.y)).toBe(n);
    w.wakeAround([], 0); // everyone left: the chunk sleeps and wakes full
    const again = w.nodeOn(n.x, n.y)!;
    expect(again).not.toBe(n);
    expect(again.respawnAt).toBe(0);
    expect(again.idx).toBe(n.idx);
    const sp2 = w.spawnersIn(sp.x, sp.y, sp.x + 1, sp.y + 1)[0];
    expect(sp2).not.toBe(sp);
    expect([sp2.idx, sp2.alive, sp2.nextAt]).toEqual([sp.idx, 0, 0]);
    const lines: string[] = [];
    const rep = new BigWorld(plan).warmUp({ ids: [0, 1, 2, 3, 33, 34], portals: true, log: (l) => lines.push(l), every: 3, dropLabels: false });
    expect(rep.chunks).toBe(6);
    expect(lines.length).toBe(2);
    expect(lines[1]).toMatch(/6\/6 chunks/);
  }, 60000);

  it('big-world code uses exact maths only', () => {
    for (const f of ['src/game/realm/chunkstore.ts', 'src/game/realm/pathfind.ts', 'src/game/realm/bigworld.ts']) {
      const src = readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      expect(src, f).not.toMatch(/Math\.(sin|cos|tan|asin|acos|atan2?|hypot|pow|exp|expm1|log\w*|cbrt|random|round)\b/);
      expect(src, f).not.toMatch(/\*\*/);
      expect(src, f).not.toMatch(/Date\.now/);
    }
  });
});
