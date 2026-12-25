// Realm 2.0 R1.2 (docs/design/map2.md §4.1 chunk pass, §10 R1.2 "done"): chunk terrain. A chunk's bytes are the same
// whatever the order chunks are made in and whatever the realm's state; shared edges agree (the border rule: the
// 2-tile ring comes from the per-tile steps 1-4 alone); every road is walkable end to end; golden hashes of 16
// chunks; p95 <= 15 ms a chunk with the label cache warm (cold reported); exact maths. Also: the geography's chunk
// fields equal its tile lookups, the label cache (R1.1d), node ids, and the WorldLike adapter over lazy chunks.
import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { REALM2_REGIONS, REALM2_SEED, type RegionId } from '../src/data/realm2';
import { BORDER_RING, CHUNK, DECOR_KINDS, LOOKS, chunkHash, chunkLabels, chunkWalkable, clearChunkLabels, labelsCached, realm2Chunk, realm2TileAt, type RealmChunk } from '../src/game/realm/chunk';
import { RealmChunkWorld } from '../src/game/realm/chunkworld';
import { GEO_BIOMES } from '../src/game/realm/geo';
import { RealmPlan, realm2Plan } from '../src/game/realm/plan';
import { cellBlocks, insideTown, townOf } from '../src/game/realm/town';
import { T } from '../src/game/world';
// timing budgets get slack on shared CI runners (main's deploy failed on noisy timings)
const CI_SLACK = process.env.CI ? 3 : 1;

const SEED = REALM2_SEED;
const plan = realm2Plan(SEED);
const ALL: RegionId[] = REALM2_REGIONS.map((r) => r.id);

/** 16 chunks: hubs (capital, starts), crossings (bridge, ferry, ford, pass, stair), barrier rock, coast, open sea, snow, slag, fen. */
// R1.3 re-pinned these: its node rates per tier and its content (solid pieces, glades) change the nodes and the solid
// and decor bytes; the terrain bytes (tiles, look, district) are R1.2's, pinned below.
// The capital's chunk (8,15) again with town ticket 5: its houses and wall are plain ground with a solid `prop`, not T.WALL.
const GOLDEN: [number, number, string][] = [
  [8, 15, '158bc708'],
  [8, 23, '76b191d3'],
  [26, 15, '6efc4f1a'],
  [11, 15, '3150a1fa'],
  [12, 21, 'a037619d'],
  [15, 11, 'dae5e11f'],
  [18, 12, 'af5142f0'],
  [26, 11, '42d8f1fb'],
  [19, 12, '50ba0981'],
  [7, 6, 'f93808cb'],
  [19, 2, '67c0d886'],
  [22, 10, 'ff13d49e'],
  [18, 23, 'a8fab726'],
  [1, 1, '98916dc5'],
  [24, 24, '4615e332'],
  [4, 18, '02266af6'],
];
// The realm's towns (before any realm was released) re-pinned the hub chunks (8,15 8,23 26,15 7,6 19,2 18,23) in both
// lists: a house block stands whole or not at all, and the yards' buildings block their tiles.
// Brindlehollow's hand-drawn ground (docs/design/town/layout.md §5, ticket 3) re-pinned 8,15 alone in both lists: streets,
// buildings and props from the plan's grid. Its stations, homes and starters from the plan (ticket 4) re-pinned the first
// list's 8,15 once more: no station piece blocks a tile and the Croft Gate starters stand. TERRAIN's 8,15 is pinned again
// too, for the plan's revision merged after ticket 3's pin (narrower lanes, taller fronts); ticket 4 moves no terrain.
// Its first list's 8,15 again for the plan's carts and oaks (solid) and the beginners' nodes round its gates.
// The trees of the heath, the moor, the marsh, the bog and the reeds (decorOf) re-pinned ten of the first list: a tree
// stands only where a stone or a dead tree stood, so STANDS (what blocks a tile, and the nodes) was pinned before them.
/** What blocks a tile and the nodes of the same chunks, from before the trees. */
const STANDS = ['e5783895', 'f127d8da', '4832e44c', '27df7b04', 'd4e0421d', '1c04aa45', '54294109', 'e525dd06', '3c7e4269', 'fa438264', 'b7cdf678', '387c4f34', '6d643334', '743b78a5', '9ff607b0', 'd1704a36'];
const standsHash = (c: RealmChunk) => {
  let h = 0x811c9dc5;
  const nodes = JSON.stringify(c.nodes);
  for (let k = 0; k < c.solid.length; k++) h = Math.imul(h ^ c.solid[k], 16777619) >>> 0;
  for (let k = 0; k < nodes.length; k++) h = Math.imul(h ^ nodes.charCodeAt(k), 16777619) >>> 0;
  return h.toString(16).padStart(8, '0');
};
/** R1.2's terrain bytes of the same chunks (tiles, look, district), unchanged by R1.3's content. */
const TERRAIN = ['8ef57cd1', 'bee246f7', '882a563f', '2b03987e', 'f7f95b0f', 'bf46d709', 'cc93b9ec', 'c956f0d6', '506f1f55', 'f7995cd0', '986f5b8d', 'a286c8bb', '0dcb3b47', 'f4eaedc5', '38e51bd5', '604bef43'];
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
    expect(GOLDEN.map(([cx, cy]) => standsHash(realm2Chunk(plan, cx, cy)))).toEqual(STANDS);
  });

  it('every open ground that has a tree of its own grows it', () => {
    const grown = new Map<string, number>();
    for (const [cx, cy] of GOLDEN) {
      const c = realm2Chunk(plan, cx, cy);
      for (let k = 0; k < CHUNK * CHUNK; k++) if (DECOR_KINDS[c.decor[k]] === 'tree') grown.set(LOOKS[c.look[k]], (grown.get(LOOKS[c.look[k]]) ?? 0) + 1);
    }
    for (const look of ['heath', 'moor', 'marsh', 'bog', 'reeds']) expect(grown.get(look) ?? 0, look).toBeGreaterThan(0);
  });

  it('the border rule: the 2-tile ring of a chunk is the per-tile steps 1-4, so shared edges agree', () => {
    const solid = DECOR_KINDS.map((k) => k === 'tree' || k === 'pine' || k === 'rock' || k === 'deadtree' || k === 'snowpine' || k === 'prop');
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
        expect(plan.hubs().some((h) => (townOf(h.id) ? insideTown(townOf(h.id)!, n.x - h.x, n.y - h.y, 3) : (n.x - h.x) * (n.x - h.x) + (n.y - h.y) * (n.y - h.y) < wallR(h.kind) * wallR(h.kind))), `node in a hub ${n.x},${n.y}`).toBe(false);
      });
      expect(ids.size).toBe(c.nodes.length);
      for (let k = 0; k < CHUNK * CHUNK; k++) if (c.tiles[k] === T.ROAD || c.tiles[k] === T.BRIDGE) expect(['', 'prop']).toContain(DECOR_KINDS[c.decor[k]]);
    }
    // the land's ground and band pick the kinds: the capital's chunks carry tier 1 wood and copper
    const cap = realm2Chunk(plan, 8, 14);
    expect(cap.nodes.some((n) => n.def.id === 'tree_pine')).toBe(true);
  });

  // (a chunk's `solid` also holds its stations' pieces, laid by content.ts: what the ground itself blocks is read here)
  for (const seed of [SEED, 2, 42])
    it(`seed ${seed}: a drawn town's ground is its plan's, tile for tile, across the chunk lines`, () => {
      const p = realm2Plan(seed);
      const h = p.hub('brindlehollow')!;
      const town = townOf(h.id)!;
      const made = new Map<number, RealmChunk>();
      const roads = new Set<string>();
      for (const e of p.routes().edges)
        e.points.forEach(([x, y], i) => {
          const [x1, y1] = e.points[i + 1] ?? [x, y];
          if (Math.max(Math.abs(x - h.x), Math.abs(y - h.y)) < 90) for (let v = Math.min(y, y1) - 3; v <= Math.max(y, y1) + 3; v++) for (let u = Math.min(x, x1) - 3; u <= Math.max(x, x1) + 3; u++) roads.add(`${u},${v}`);
        });
      const bad: string[] = [];
      const seen = { marked: 0, planks: 0, props: 0 };
      for (let dy = -64; dy < 64; dy++)
        for (let dx = -64; dx < 64; dx++) {
          const [x, y] = [h.x + dx, h.y + dy];
          const id = (y >> 6) * 32 + (x >> 6);
          if (!made.has(id)) made.set(id, realm2Chunk(p, x >> 6, y >> 6));
          const c = made.get(id)!;
          const k = (y & 63) * CHUNK + (x & 63);
          const cell = town.cell(dx, dy);
          const [tile, decor] = [c.tiles[k], DECOR_KINDS[c.decor[k]]];
          const say = (what: string) => bad.push(`${dx},${dy} (cell ${cell}, tile ${tile}, decor ${decor}): ${what}`);
          // nothing is repaired in it, or cleared for a glade: the chunk is the per-tile ground
          const b = realm2TileAt(p, x, y);
          if (b.tile !== tile || (cell && b.decor !== c.decor[k])) say('not the per-tile ground');
          const wet = !!p.geo.waterAt(x, y);
          if (!cell) {
            if (tile === T.WALL) say('barrier rock');
            if (tile === T.BRIDGE && !roads.has(`${x},${y}`)) say('planks where the plan paves nothing');
            continue;
          }
          seen.marked++;
          const ground = tile === T.WALL || tile === T.WATER || tile === T.DEEP || tile === T.LAVA || decor === 'prop';
          if (ground !== cellBlocks(cell)) say('blocks or not');
          if (decor && decor !== 'prop') say('wild decor');
          if (decor === 'prop') {
            seen.props++;
            if (tile === T.WALL) say('a prop is no wall');
          }
          if (cellBlocks(cell) && !c.solid[k] && tile !== T.WALL) say('walked through');
          if (!cellBlocks(cell) && wet !== (tile === T.BRIDGE)) say('planks over water, and only there');
          if (tile === T.BRIDGE) seen.planks++;
        }
      expect(bad.slice(0, 12)).toEqual([]);
      expect(seen.marked).toBeGreaterThan(4300);
      expect(seen.props).toBeGreaterThan(40);
      if (seed === 2) expect(seen.planks).toBeGreaterThan(0);
      // nothing wild in it or 3 tiles round it, nor against a starter but the starter itself
      for (const c of made.values())
        for (const n of [...c.nodes, ...c.warrens, ...c.camps, ...c.spawners]) {
          const [dx, dy] = [n.x - h.x, n.y - h.y];
          if ('def' in n && town.plan.starters.some((q) => q.node === n.def.id && q.at[0] === dx && q.at[1] === dy)) continue;
          expect(insideTown(town, dx, dy, 3) || town.plan.starters.some((q) => Math.max(Math.abs(q.at[0] - dx), Math.abs(q.at[1] - dy)) <= 1), `${dx},${dy}`).toBe(false);
        }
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
    for (const f of ['src/game/realm/chunk.ts', 'src/game/realm/content.ts', 'src/game/realm/chunkworld.ts', 'src/game/realm/firsthaunts.ts', 'src/game/realm/firstlands.ts', 'src/game/realm/firstwalks.ts', 'src/game/firstwalks.ts', 'src/game/realm/geo.ts']) {
      const src = readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      expect(src, f).not.toMatch(/Math\.(sin|cos|tan|asin|acos|atan2?|hypot|pow|exp|expm1|log\w*|cbrt|random|round)\b/);
      expect(src, f).not.toMatch(/\*\*/);
      expect(src, f).not.toMatch(/Date\.now/);
    }
  });
});
