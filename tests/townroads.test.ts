// The realm's roads through the gates of a hand-drawn town (docs/design/town/layout.md §5, ticket 1): on every seed they
// end on the arrival point over ground one walks on, nobody's way grows much, and nothing of the realm outside the
// chunks a road was moved in changes by it. The realm as it was is built beside it, from the same code without plans.
import { readFileSync } from 'fs';
import { describe, expect, it, vi } from 'vitest';
import { TOWN_PLANS } from '../src/data/towns';
import { realm2Chunk, type RealmChunk } from '../src/game/realm/chunk';
import { realm2Anchors } from '../src/game/realm/content';
import { BigWorld } from '../src/game/realm/bigworld';
import { RealmCore, realm2Plan, type RouteEdge } from '../src/game/realm/plan';
import { CELL_EDGE, CELL_PLOT, CELL_PROP, GROUNDS, cellBlocks, insideTown, townOf } from '../src/game/realm/town';

const LIVE = 1122;
const SEEDS = [LIVE, 2, 42, 1, 5];
const HUB = 'brindlehollow';
const plan = TOWN_PLANS[HUB];
const town = townOf(HUB)!;

// the same modules, loaded again in a world where no town was ever drawn
vi.resetModules();
vi.doMock('../src/data/towns', () => ({ TOWN_PLANS: {} }));
const old = {
  ...(await import('../src/game/realm/plan')),
  ...(await import('../src/game/realm/chunk')),
  ...(await import('../src/game/realm/content')),
};
vi.doUnmock('../src/data/towns');

const same = (a: RouteEdge, b: RouteEdge) => JSON.stringify(a.points) === JSON.stringify(b.points);
const steps = (e: RouteEdge) => e.points.slice(1).map((p, i) => Math.hypot(p[0] - e.points[i][0], p[1] - e.points[i][1]));
const name = (e: RouteEdge) => `${e.a} -> ${e.b}`;

const realms = SEEDS.map((seed) => {
  const now = realm2Plan(seed);
  const was = old.realm2Plan(seed);
  const hub = now.hub(HUB)!;
  const pairs = now.core.edges.map((e, i) => ({ e, was: was.core.edges[i] }));
  /** The chunks a moved road touches, where it was or where it is (its width counted). */
  const touched = new Set<number>();
  for (const p of pairs)
    if (!same(p.e, p.was))
      for (const [a, b] of [[p.e, p.was], [p.was, p.e]]) {
        const kept = new Set(b.points.map(String));
        a.points.forEach(([x, y], i) => {
          if (kept.has(String([x, y])) && kept.has(String(a.points[i + 1] ?? [x, y]))) return;
          const [x1, y1] = a.points[i + 1] ?? [x, y];
          for (let v = (Math.min(y, y1) - 3) >> 6; v <= (Math.max(y, y1) + 3) >> 6; v++) for (let u = (Math.min(x, x1) - 3) >> 6; u <= (Math.max(x, x1) + 3) >> 6; u++) touched.add(v * 32 + u);
        });
      }
  // and those the town's ground is laid in, or keeps wild things off (its outline and 3 tiles more, 2 round a starter)
  for (let y = -72; y < 72; y++) for (let x = -72; x < 72; x++) if (town.cell(x, y) || insideTown(town, x, y, 3)) touched.add(((hub.y + y) >> 6) * 32 + ((hub.x + x) >> 6));
  for (const { at } of plan.starters) for (const y of [-2, 2]) for (const x of [-2, 2]) touched.add(((hub.y + at[1] + y) >> 6) * 32 + ((hub.x + at[0] + x) >> 6));
  return { seed, now, was, hub, pairs, touched, moved: pairs.filter((p) => !same(p.e, p.was)) };
});

describe('the town on the map', () => {
  it('reads a tile as the plan draws it', () => {
    const [ox, oy] = plan.origin;
    plan.rows.forEach((row, j) =>
      [...row].forEach((ch, i) => {
        const c = town.cell(ox + i, oy + j);
        const g = plan.legend[ch];
        const plot = plan.plots.findIndex((p) => p.key === ch);
        const want = ch === '*' ? CELL_PROP : plot >= 0 ? CELL_PLOT + plot : typeof g === 'string' ? GROUNDS.indexOf(g) : CELL_EDGE;
        if (c !== want) expect(c, `${ox + i},${oy + j}`).toBe(want);
      }),
    );
    expect(town.cell(ox - 1, 0)).toBe(0);
    expect(town.cell(0, oy + plan.rows.length)).toBe(0);
    expect(cellBlocks(town.cell(...plan.arrive))).toBe(false);
    expect(townOf('hollin_cross')).toBeUndefined();
  });

  it('knows its inside, its edge and its safe ground', () => {
    expect(insideTown(town, 0, 0)).toBe(true);
    for (const g of plan.gates) {
      expect(insideTown(town, ...g.out), g.id).toBe(false);
      expect(insideTown(town, ...g.out, 12), g.id).toBe(true);
      expect(insideTown(town, ...g.at, 1.5), g.id).toBe(true);
    }
    const { now, hub } = realms[0];
    for (const [dx, dy] of [[0, 0], [63, -63], [-63, 63], [50, 0]]) expect(now.safeAt(hub.x + dx, hub.y + dy)).toBe(true);
    for (const [dx, dy] of [[64, 0], [0, -64], [70, 20]]) expect(now.safeAt(hub.x + dx, hub.y + dy)).toBe(false);
    expect([hub.musterX - hub.x, hub.musterY - hub.y]).toEqual(plan.muster);
  });
});

describe('roads through the gates', () => {
  for (const { seed, now, was, hub, pairs, moved } of realms)
    it(`seed ${seed}: every road finds a gate and ends on the arrival point, over ground one walks on`, () => {
      expect(now.core.timings.unjoined).toEqual([]);
      expect(moved.length).toBeGreaterThan(4);
      const longest = Math.max(...pairs.flatMap((p) => steps(p.was)));
      const at = (n: number) => now.core.nodes[n];
      for (const { e, was: w } of pairs) {
        const [a, b] = [at(e.ai), at(e.bi)];
        expect([e.points[0], e.points[e.points.length - 1]], name(e)).toEqual([[a.x, a.y], [b.x, b.y]]);
        for (const n of [a, b]) if (n.id === HUB || insideTown(town, n.x - hub.x, n.y - hub.y, 2)) expect([n.x - hub.x, n.y - hub.y], n.id).toEqual(plan.arrive);
        let len = 0;
        steps(e).forEach((s, i) => {
          len += s;
          expect(e.cum[i + 1]).toBeCloseTo(len, 6);
        });
        expect(e.len).toBeCloseTo(len, 6);
        expect(e.cost, name(e)).toBeGreaterThanOrEqual(e.len);
        expect(Math.max(0, ...steps(e)), name(e)).toBeLessThanOrEqual(longest);
        expect(e.len - w.len, name(e)).toBeLessThanOrEqual(40);
        for (const [i, [x, y]] of e.points.entries()) {
          const [dx, dy] = [x - hub.x, y - hub.y];
          expect(Number.isInteger(x) && Number.isInteger(y)).toBe(true);
          if (cellBlocks(town.cell(dx, dy))) expect.fail(`${name(e)} walks into something at ${dx},${dy}`);
          // it crosses the wall in a gate only
          const q = e.points[i + 1];
          if (q && insideTown(town, dx, dy) !== insideTown(town, q[0] - hub.x, q[1] - hub.y))
            expect(plan.gates.some((g) => !g.shut && Math.abs(g.at[0] - dx) <= 4 && Math.abs(g.at[1] - dy) <= 4), `${name(e)} at ${dx},${dy}`).toBe(true);
        }
      }
      // the graph itself is what it was: nodes, bands, crossings; what no road was moved on is untouched
      expect(now.core.edges.map((e) => [e.a, e.b, e.kind, e.band, e.relax, e.crossing])).toEqual(was.core.edges.map((e) => [e.a, e.b, e.kind, e.band, e.relax, e.crossing]));
      for (const { e, was: w } of pairs) if (same(e, w)) expect([e.cum, e.cost, e.fords]).toEqual([w.cum, w.cost, w.fords]);
      // a second core lays them alike
      if (seed === LIVE) expect(new RealmCore(seed, 1).edges).toEqual(now.core.edges);
    });

  it('on the live seed each road takes the gate that looks its way', () => {
    const { now, hub } = realms[0];
    const gates = (a: string, b: string) => {
      const e = now.core.edges.find((q) => q.a === a && q.b === b)!;
      return e.points.flatMap(([x, y]) => plan.gates.filter((g) => g.at[0] === x - hub.x && g.at[1] === y - hub.y).map((g) => g.id));
    };
    for (const to of ['brindle_bridge', 'old_span', 'fellstair']) expect(gates(HUB, to), to).toEqual(['bridge']);
    expect(gates(HUB, 'levels_road')).toEqual(['levels']);
    expect(gates(HUB, 'A1')).toEqual(['kindling']);
    // those that only pass through
    expect(gates('A1', 'A2')).toEqual(['kindling', 'bridge']);
    expect(gates('A1', 'hollow_stair')).toEqual(['kindling', 'bridge']);
    expect(gates('levels_road', 'A1')).toEqual(['levels', 'kindling']);
  });

  it('on the live seed the first town past the Vale is still Hollin Cross, by a way no longer than it was', () => {
    const { now, was } = realms[0];
    const cost = (p: Pick<typeof now, 'routeBetween'>, to: string) => (p.routeBetween(HUB, to) ?? []).reduce((n, l) => n + l.cost, 0);
    const t2 = now.hubs().filter((h) => h.woven && h.band[0] >= 13 && h.band[0] <= 26 && now.routeBetween(HUB, h.id));
    expect([...t2].sort((a, b) => cost(now, a.id) - cost(now, b.id))[0].id).toBe('hollin_cross');
    expect(cost(now, 'hollin_cross')).toBeLessThanOrEqual(cost(was as unknown as typeof now, 'hollin_cross') * 1.02);
  });

  it('takes less than 10 ms, once a core', () => {
    const ms = [0, 1, 2].map(() => new RealmCore(LIVE, 1).timings.joinMs);
    console.log(`road join: ${ms.map((x) => x.toFixed(1)).join(', ')} ms (first of the process ${realms[0].now.core.timings.joinMs.toFixed(1)})`);
    expect(Math.min(...ms)).toBeLessThan(process.env.CI ? 30 : 10);
  });

  it('is laid in exact maths only', () => {
    const src = readFileSync('src/game/realm/town.ts', 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(src).not.toMatch(/Math\.(sin|cos|tan|asin|acos|atan2?|hypot|pow|exp|expm1|log\w*|cbrt|random)\b|\*\*|Date\.now/);
  });
});

describe('the rest of the realm', () => {
  // (the hub's own houses and lamps are numbered over the whole stamp: ticket 4 lays them from the plan)
  const wild = (c: RealmChunk) => ({ ...c, sites: c.sites.filter((s) => s.hub !== HUB) });
  for (const { seed, now, was, hub, touched } of realms)
    it(`seed ${seed}: chunks neither the town nor a moved road touches keep every tile, node, site, camp and den`, () => {
      // what is picked once for the whole realm: only a signpost whose fork now stands on the arrival point
      const inTown = new Set(now.core.nodes.filter((n) => n.id !== HUB && n.x === hub.x && n.y === hub.y).map((n) => `sign_${n.id}`));
      expect(realm2Anchors(now).filter((a) => !inTown.has(a.id))).toEqual(old.realm2Anchors(was).filter((a) => !inTown.has(a.id)));
      if (seed === LIVE) expect(inTown.size).toBe(0);
      const [hx, hy] = [hub.x >> 6, hub.y >> 6];
      let n = 0;
      for (let cy = hy - 3; cy <= hy + 3; cy++)
        for (let cx = hx - 3; cx <= hx + 3; cx++) {
          if (touched.has(cy * 32 + cx)) continue;
          n++;
          expect(wild(realm2Chunk(now, cx, cy)), `chunk ${cx},${cy}`).toEqual(wild(old.realm2Chunk(was, cx, cy) as RealmChunk));
        }
      expect(n).toBeGreaterThan(38);
      // every other hub stands as it did, houses and all
      for (const h of now.hubs()) if (h.id !== HUB) expect(realm2Chunk(now, h.x >> 6, h.y >> 6), h.id).toEqual(old.realm2Chunk(was, h.x >> 6, h.y >> 6));
    }, 60000);

  it('whoever was on a stretch of road that is gone is a few steps from the new one', () => {
    // a restart keeps where each stands and nothing else of a walk (folk.ts `Body`: runtime only), so every spot of
    // the old roads must lead on: to ground that walks, and from there to the arrival point
    const { now, hub, moved } = realms[0];
    const big = new BigWorld(now);
    const spots = new Map<string, readonly [number, number]>();
    for (const p of moved) for (const q of p.was.points) if (Math.max(Math.abs(q[0] - hub.x), Math.abs(q[1] - hub.y)) < 72) spots.set(String(q), q);
    expect(spots.size).toBeGreaterThan(60);
    const roads = moved.flatMap((p) => p.e.points);
    for (const [x, y] of spots.values()) {
      let at: [number, number] | null = null;
      for (let r = 0; r <= 6 && !at; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (!at && big.walkable(x + i, y + j)) at = [x + i, y + j];
      expect(at, `${x - hub.x},${y - hub.y}`).not.toBeNull();
      expect(big.findPath(at![0], at![1], hub.x, hub.y), `${x - hub.x},${y - hub.y}`).not.toBeNull();
      expect(Math.min(...roads.map((q) => Math.hypot(q[0] - x, q[1] - y)))).toBeLessThan(20);
    }
  });
});
