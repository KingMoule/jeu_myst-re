// Realm 2.0 R1.2 (docs/design/map2.md §4.1 chunk pass, §10 R1.2 "done"): chunk terrain. A chunk's bytes are the same
// whatever the order chunks are made in and whatever the realm's state; shared edges agree (the border rule: the
// 2-tile ring comes from the per-tile steps 1-4 alone); every road is walkable end to end; golden hashes of 16
// chunks; p95 <= 15 ms a chunk with the label cache warm (cold reported); exact maths. Also: the geography's chunk
// fields equal its tile lookups, the label cache (R1.1d), node ids, and the WorldLike adapter over lazy chunks.
import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { REALM2_REGIONS, REALM2_SEED, type RegionId } from '../src/data/realm2';
import { BORDER_RING, CHUNK, DECOR_KINDS, chunkHash, chunkLabels, chunkWalkable, clearChunkLabels, labelsCached, realm2Chunk, realm2TileAt, type RealmChunk } from '../src/game/realm/chunk';
import { RealmChunkWorld } from '../src/game/realm/chunkworld';
import { GEO_BIOMES } from '../src/game/realm/geo';
import { RealmPlan, realm2Plan } from '../src/game/realm/plan';
import { T } from '../src/game/world';
// timing budgets get slack on shared CI runners (main's deploy failed on noisy timings)
const CI_SLACK = process.env.CI ? 3 : 1;

const SEED = REALM2_SEED;
const plan = realm2Plan(SEED);
const ALL: RegionId[] = REALM2_REGIONS.map((r) => r.id);

/** 16 chunks: hubs (capital, starts), crossings (bridge, ferry, ford, pass, stair), barrier rock, coast, open sea, snow, slag, fen. */
// R1.3 re-pinned these: its node rates per tier and its content (solid pieces, glades) change the nodes and the solid
// and decor bytes; the terrain bytes (tiles, look, district) are R1.2's, pinned below.
const GOLDEN: [number, number, string][] = [
  [8, 15, '9fa430fd'],
  [8, 23, '40bbc5a7'],
  [26, 15, '8d15f51a'],
  [11, 15, '585473fb'],
  [12, 21, '0df4546e'],
  [15, 11, 'd1c9d43e'],
  [18, 12, '90748bc0'],
  [26, 11, '1d819e8e'],
  [19, 12, 'd248fd37'],
  [7, 6, 'f93808cb'],
  [19, 2, '67c0d886'],
  [22, 10, '9ab2fadc'],
  [18, 23, 'acdf63f1'],
  [1, 1, '98916dc5'],
  [24, 24, '4615e332'],
  [4, 18, '02266af6'],
];
// The realm's towns (before any realm was released) re-pinned the hub chunks (8,15 8,23 26,15 7,6 19,2 18,23) in both
// lists: a house block stands whole or not at all, and the yards' buildings block their tiles.
/** R1.2's terrain bytes of the same chunks (tiles, look, district), unchanged by R1.3's content. */
const TERRAIN = ['65daa6fb', 'bee246f7', '882a563f', '2b03987e', 'f7f95b0f', 'bf46d709', 'cc93b9ec', 'c956f0d6', '506f1f55', 'f7995cd0', '986f5b8d', 'a286c8bb', '0dcb3b47', 'f4eaedc5', '38e51bd5', '604bef43'];
const terrainHash = (c: RealmChunk) => {
  let h = 0x811c9dc5;
  for (const arr of [c.tiles, c.look, c.district]) for (let k = 0; k < arr.length; k++) h = Math.imul(h ^ arr[k], 16777619) >>> 0;
  return h.toString(16).padStart(8, '0');
};

describe('realm2 chunks: the chunk pass (R1.2)', () => {
  it('the geography fills a chunk with exactly its tile lookups', () => {
    for (const [cx, cy] of [
      [11, 15],
      [12, 21],
      [26, 15],
    ]) {
      const f = plan.geo.chunkFields(cx, cy);
      for (let j = 0; j < CHUNK; j++)
        for (let i = 0; i < CHUNK; i++) {
          const x = cx * CHUNK + i;
          const y = cy * CHUNK + j;
          const k = j * CHUNK + i;
          expect(GEO_BIOMES[f.biome[k]], `${x},${y}`).toBe(plan.geo.biomeAt(x, y));
          if ((i * 7 + j) % 5 === 0) expect(f.deep[k] === 1, `deep ${x},${y}`).toBe(plan.geo.deepAt(x, y));
        }
    }
  });

  it('labels are computed once and cached (R1.1d), and equal the plan districts', () => {
    const lab = chunkLabels(plan, 11, 15);
    expect(labelsCached(plan, 11, 15)).toBe(true);
    expect(chunkLabels(plan, 11, 15)).toBe(lab);
    for (let k = 0; k < CHUNK * CHUNK; k += 37) expect(lab[k] - 1).toBe(plan.districtAt(11 * CHUNK + (k % CHUNK), 15 * CHUNK + Math.floor(k / CHUNK)));
  });

  it('golden hashes of 16 chunks; the same bytes in any order, cold or warm, whatever the realm state', () => {
    const fwd = GOLDEN.map(([cx, cy]) => chunkHash(realm2Chunk(plan, cx, cy)));
    // another plan over the same core, every land woven, works built, beacons lit; labels dropped; reverse order
    const other = new RealmPlan({ seed: SEED, mapW: 2048, mapH: 2048, chunk: 64, genVersion: 1 }, { woven: ALL, built: ['scald_ladder'], lit: ['old_beacon'] });
    clearChunkLabels(other);
    const rev = [...GOLDEN].reverse().map(([cx, cy]) => chunkHash(realm2Chunk(other, cx, cy)));
    expect(rev.reverse()).toEqual(fwd);
    const got = GOLDEN.map(([cx, cy], i) => `${cx},${cy}:${fwd[i]}`);
    const want = GOLDEN.map(([cx, cy, h]) => `${cx},${cy}:${h}`);
    expect(got).toEqual(want);
    expect(GOLDEN.map(([cx, cy]) => terrainHash(realm2Chunk(plan, cx, cy)))).toEqual(TERRAIN);
  });

  it('the border rule: the 2-tile ring of a chunk is the per-tile steps 1-4, so shared edges agree', () => {
    const solid = DECOR_KINDS.map((k) => k === 'tree' || k === 'pine' || k === 'rock' || k === 'deadtree' || k === 'snowpine');
    const pairs: [number, number, number, number][] = [
      [11, 15, 12, 15],
      [18, 12, 18, 13],
      [8, 15, 9, 15],
      [12, 21, 12, 22],
    ];
    const check = (c: RealmChunk, i: number, j: number, ring: boolean) => {
      const x = c.cx * CHUNK + i;
      const y = c.cy * CHUNK + j;
      const k = j * CHUNK + i;
      const b = realm2TileAt(plan, x, y);
      expect(c.tiles[k], `tile ${x},${y}`).toBe(b.tile);
      expect(c.look[k], `look ${x},${y}`).toBe(b.look);
      if (ring) {
        expect(c.decor[k], `decor ${x},${y}`).toBe(b.decor);
        expect(c.solid[k], `solid ${x},${y}`).toBe(solid[b.decor] ? 1 : 0);
      }
    };
    for (const [ax, ay, bx, by] of pairs) {
      const a = realm2Chunk(plan, ax, ay);
      const b = realm2Chunk(plan, bx, by);
      for (const c of [a, b])
        for (let j = 0; j < CHUNK; j++)
          for (let i = 0; i < CHUNK; i++) {
            const ring = i < BORDER_RING || j < BORDER_RING || i >= CHUNK - BORDER_RING || j >= CHUNK - BORDER_RING;
            // the whole ring, and a sample inside (steps 1-4 in a batch are the per-tile function)
            if (ring || (i * 13 + j * 7) % 23 === 0) check(c, i, j, ring);
          }
      // the shared edge: portals (walkable on both sides) seen from either chunk are the same
      const east = bx === ax + 1;
      const portals = (from: RealmChunk, side: number) => {
        const out: number[] = [];
        for (let s = 0; s < CHUNK; s++) if (east ? chunkWalkable(from, side, s) : chunkWalkable(from, s, side)) out.push(s);
        return out;
      };
      const pa = portals(a, CHUNK - 1);
      const pb = portals(b, 0);
      const both = pa.filter((s) => pb.includes(s));
      // seen from b alone, a's edge is the per-tile function: the same portals
      const paPure = [];
      for (let s = 0; s < CHUNK; s++) {
        const t = east ? realm2TileAt(plan, ax * CHUNK + CHUNK - 1, ay * CHUNK + s) : realm2TileAt(plan, ax * CHUNK + s, ay * CHUNK + CHUNK - 1);
        const w = !solid[t.decor] && t.tile !== T.WATER && t.tile !== T.DEEP && t.tile !== T.WALL && t.tile !== T.LAVA;
        if (w) paPure.push(s);
      }
      expect(paPure).toEqual(pa);
      expect(both.length, `${ax},${ay} -> ${bx},${by}`).toBeGreaterThan(0);
    }
  });

  it('every road is walkable end to end (all routes sampled), and every hub stands on walkable ground', () => {
    const w = new RealmChunkWorld(plan);
    const { nodes, edges } = plan.routes();
    let samples = 0;
    let ferryWater = 0;
    for (const e of edges) {
      const cross = [nodes[e.ai], nodes[e.bi]].find((n) => n.kind === 'crossing');
      let px = -1;
      let py = -1;
      for (let s = 0; s + 1 < e.points.length; s++) {
        const [ax, ay] = e.points[s];
        const [bx, by] = e.points[s + 1];
        const m = Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 2 + 1;
        for (let q = 0; q <= m; q++) {
          const x = Math.floor(ax + ((bx - ax) * q) / m + 0.5);
          const y = Math.floor(ay + ((by - ay) * q) / m + 0.5);
          if (x === px && y === py) continue;
          samples++;
          if (!w.walkable(x, y)) {
            // only the ferry's open water between its jetties
            const t = w.tile(x, y);
            const ok = e.kind === 'ferry' && cross && (t === T.WATER || t === T.DEEP) && Math.abs(x - cross.x) <= 40 && Math.abs(y - cross.y) <= 40;
            expect(ok, `${e.a}-${e.b} (${e.kind}) at ${x},${y}: tile ${t}`).toBe(true);
            ferryWater++;
          } else if (px >= 0 && x !== px && y !== py && w.walkable(px, py)) {
            // a diagonal step along the road never cuts a corner
            expect(w.walkable(px, y) || w.walkable(x, py), `${e.a}-${e.b} corner at ${x},${y}`).toBe(true);
          }
          px = x;
          py = y;
        }
      }
    }
    expect(samples).toBeGreaterThan(30000);
    expect(ferryWater).toBeLessThan(200);
    for (const h of plan.hubs()) expect(w.walkable(h.x, h.y), h.id).toBe(true);
  }, 120000);

  it('nodes: stable ids, inside the ring, on their ground; decor never on roads', () => {
    for (const [cx, cy] of GOLDEN.slice(0, 8)) {
      const c = realm2Chunk(plan, cx, cy);
      const ids = new Set<number>();
      c.nodes.forEach((n, i) => {
        expect(n.idx).toBe(c.id * 256 + i);
        ids.add(n.idx);
        const i0 = n.x - cx * CHUNK;
        const j0 = n.y - cy * CHUNK;
        expect(i0).toBeGreaterThanOrEqual(BORDER_RING);
        expect(j0).toBeGreaterThanOrEqual(BORDER_RING);
        expect(i0).toBeLessThan(CHUNK - BORDER_RING);
        expect(j0).toBeLessThan(CHUNK - BORDER_RING);
        const t = c.tiles[j0 * CHUNK + i0];
        if (n.def.skill === 'fishing') expect(t).toBe(T.WATER);
        else expect([T.ROAD, T.BRIDGE, T.FLOOR, T.WATER, T.DEEP, T.WALL, T.LAVA]).not.toContain(t);
        // (R1.3: nodes may grow on the hub's ground outside its wall, as the solo world's starter nodes do)
        const wallR = (k: string) => (k === 'capital' ? 34 : k === 'outpost' ? 9 : 12) + 3;
        expect(plan.hubs().some((h) => (n.x - h.x) * (n.x - h.x) + (n.y - h.y) * (n.y - h.y) < wallR(h.kind) * wallR(h.kind)), `node in a hub ${n.x},${n.y}`).toBe(false);
      });
      expect(ids.size).toBe(c.nodes.length);
      for (let k = 0; k < CHUNK * CHUNK; k++) if (c.tiles[k] === T.ROAD || c.tiles[k] === T.BRIDGE) expect(c.decor[k]).toBe(0);
    }
    // the land's ground and band pick the kinds: the capital's chunks carry tier 1 wood and copper
    const cap = realm2Chunk(plan, 8, 14);
    expect(cap.nodes.some((n) => n.def.id === 'tree_pine')).toBe(true);
  });

  it('p95 <= 15 ms a chunk with the label cache warm (cold reported)', () => {
    const list: [number, number][] = [];
    for (let k = 0; k < 40; k++) list.push([3 + ((k * 13) % 26), 3 + ((k * 7 + (k >> 3)) % 26)]);
    const p = realm2Plan(SEED);
    clearChunkLabels(p);
    const cold: number[] = [];
    for (const [cx, cy] of list) {
      const t = performance.now();
      realm2Chunk(p, cx, cy);
      cold.push(performance.now() - t);
    }
    const warm: number[] = [];
    for (const [cx, cy] of list) {
      let best = Infinity;
      for (let r = 0; r < 4; r++) {
        const t = performance.now();
        realm2Chunk(p, cx, cy);
        best = Math.min(best, performance.now() - t);
      }
      warm.push(best);
    }
    const p95 = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length * 0.95)];
    console.log(`R1.2 chunk timings (ms): cold p95 ${p95(cold).toFixed(1)} max ${Math.max(...cold).toFixed(1)}, warm p95 ${p95(warm).toFixed(1)} max ${Math.max(...warm).toFixed(1)}`);
    expect(p95(warm)).toBeLessThanOrEqual(15 * CI_SLACK);
  }, 60000);

  it('the WorldLike adapter reads lazy chunks', () => {
    const w = new RealmChunkWorld(plan);
    expect(w.generated).toBe(0);
    const h = plan.hub('brindlehollow')!;
    expect(w.walkable(h.x, h.y)).toBe(true);
    expect(w.safeAt(h.x, h.y)).toBe(true);
    expect(w.regionAt(h.x, h.y)).toBe(plan.regionAt(h.x, h.y));
    expect(w.zoneAt(h.x, h.y)).toBe(plan.regions()[h.region].family);
    expect(w.bandAt(h.x, h.y)).toEqual(plan.bandAt(h.x, h.y));
    expect(w.regionAt(40, 40)).toBe(-1);
    expect(w.tile(-5, 3)).toBe(T.DEEP);
    expect(w.generated).toBe(2);
    // nodes by tile and by rect
    const ns = w.nodesIn(h.x - 128, h.y - 128, h.x + 128, h.y + 128);
    expect(ns.length).toBeGreaterThan(50);
    for (const n of ns.slice(0, 20)) expect(w.nodeOn(n.x, n.y)).toBe(n);
    // a walk out of the capital along its road, across a chunk border
    const e = plan.routes().edges.find((x) => x.a === 'brindlehollow' || x.b === 'brindlehollow')!;
    const [tx, ty] = e.points[Math.min(e.points.length - 1, 30)];
    const path = w.findPath(h.x, h.y, tx, ty);
    expect(path, `to ${tx},${ty}`).not.toBeNull();
    for (const [x, y] of path!) expect(w.walkable(x, y)).toBe(true);
    // R1.3: spawners by rect, out of the chunks' content
    const sp = w.spawnersIn(h.x - 128, h.y - 128, h.x + 128, h.y + 128);
    expect(sp.length).toBeGreaterThan(50);
    for (const s of sp) expect(Math.abs(s.x - h.x) <= 128 && Math.abs(s.y - h.y) <= 128).toBe(true);
    expect(w.dangerAt(sp[0].x, sp[0].y)).toBeGreaterThanOrEqual(w.bandAt(sp[0].x, sp[0].y)[0]);
  });

  it('chunk code uses exact maths only', () => {
    for (const f of ['src/game/realm/chunk.ts', 'src/game/realm/content.ts', 'src/game/realm/chunkworld.ts', 'src/game/realm/geo.ts']) {
      const src = readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      expect(src, f).not.toMatch(/Math\.(sin|cos|tan|asin|acos|atan2?|hypot|pow|exp|expm1|log\w*|cbrt|random|round)\b/);
      expect(src, f).not.toMatch(/\*\*/);
      expect(src, f).not.toMatch(/Date\.now/);
    }
  });
});
