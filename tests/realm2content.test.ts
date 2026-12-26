// Realm 2.0 R1.3 (docs/design/map2.md §2.9, §2.11, §2.12, §4.1 steps 6+, §9, §10 R1.3 "done"): chunk content. Over
// every chunk of the realm: densities per 100 walkable tiles within 20% of the solo world's per tier (nodes x1.5 in
// the frontier lands), every node, spawner, warren, camp and site reachable from a border portal or a road, solid
// pieces that cut no path, stable ids, every anchor placed; the pathfinder to the capital's stations, the elites and
// the stone rings; the same content in any order and realm state; content goldens of 16 chunks.
import { describe, expect, it, vi } from 'vitest';
import { REALM2_MONSTERS } from '../src/data/monsters';
import { REALM2_HUBS, REALM2_REGIONS, REALM2_SEED, type RegionId } from '../src/data/realm2';
import { WORLD_SEED } from '../src/game/realm';
import { CHUNK, chunkWalkable, clearChunkLabels, realm2Chunk, type RealmChunk } from '../src/game/realm/chunk';
import { RealmChunkWorld } from '../src/game/realm/chunkworld';
import { HERD_MAX, VERGE, contentHash, realm2Anchors, signatureFits } from '../src/game/realm/content';
import { croftSolid, realmCroft } from '../src/game/realm/croftsite';
import { realm2Density, soloDensity, type DensityRow } from '../src/game/realm/density';
import { RealmPlan, realm2Plan } from '../src/game/realm/plan';
import { insideTown, townOf } from '../src/game/realm/town';
import { T, World } from '../src/game/world';

const plan = realm2Plan(REALM2_SEED);
const ALL: RegionId[] = REALM2_REGIONS.map((r) => r.id);
const all: RealmChunk[] = [];
for (let cy = 0; cy < 32; cy++) for (let cx = 0; cx < 32; cx++) all.push(realm2Chunk(plan, cx, cy));

/**
 * Content goldens of R1.2's 16 chunks (hubs, crossings, rock, coast, sea, snow, slag, fen). Re-pinned for the gate
 * content (vNEXT): passive herds of 2 (was 3: 18,12 19,12 22,10 24,24 26,11 26,15), A's ram in the district past the
 * capital's (3-6, a 2+ level fit: 11,15), Old Clatterjack's anchor by C's start road (26,15). Re-pinned for R1.9
 * (vNEXT), new steps 17-20 only: the Gull Caves' lair camp and site (26,15), the Heronford's guard camp (15,11), the
 * Cinder Notch's guard camp (18,12), no monster in calm Stillwater Hollow's disc (19,2). Re-pinned for land B's
 * signature (vNEXT): the Reedback Snapper now prowls B's fen (4,18), nothing else moved. Re-pinned for the realm's towns
 * (vNEXT): the hubs' own sites only (8,15 8,23 26,15 7,6 19,2 18,23). Re-pinned for the verges (vNEXT, clearVerges): the
 * attacking kinds' haunts within VERGE tiles of a road are gone and the rest numbered anew (13 chunks); nothing moved.
 * Re-pinned for Brindlehollow's drawn town (docs/design/town/layout.md §5, ticket 4): 8,15 alone, its stations, homes,
 * props and lamps come from the plan. Once more for the plan's own carts, oaks, moved lamps and beginners' nodes.
 * Re-pinned for lands D and G's pairs (vNEXT): a share of their haunts are now the Lampmoth's (12,21 18,23) and the
 * Ashrunner's (15,11 18,12 19,12); every haunt, node and site stands where it stood.
 * Re-pinned for Kilncraft's opening: 8,15 alone, the house of plot axle_3 is the Kiln (tests/kilntown.test.ts lays both side by side).
 * Re-pinned for the wild beasts (docs/design/wild2.md §3): a share of land C's haunts are now the Whinhare's (18,12 19,12
 * 22,10), of H's the Cairnback's (26,11); nothing moved. The two small places stand in none of these chunks.
 * Re-pinned for the Slagyoke (same page, Release 2): one haunt of land G's changes its kind (15,11); nothing moved.
 */
const GOLDEN: [number, number, string][] = [
  [8, 15, '1f9ecc45'],
  [8, 23, 'ecee93d0'],
  [26, 15, '1dad4b0d'],
  [11, 15, '595e5a35'],
  [12, 21, '302fd699'],
  [15, 11, 'd4f58a73'],
  [18, 12, '9db4e07b'],
  [26, 11, '42cedb06'],
  [19, 12, 'b5dc8b91'],
  [7, 6, '79f155af'],
  [19, 2, 'a4b53240'],
  [22, 10, '5110ad0d'],
  [18, 23, '5ff22efd'],
  [1, 1, '811c9dc5'],
  [24, 24, '27852956'],
  [4, 18, '0b165c83'],
];

/** Tiles of a chunk reached from its border portals and its roads (4-steps, the final walkability). */
function reached(c: RealmChunk): Uint8Array {
  const reach = new Uint8Array(CHUNK * CHUNK);
  const q: number[] = [];
  for (let k = 0; k < CHUNK * CHUNK; k++) {
    const i = k % CHUNK;
    const j = (k / CHUNK) | 0;
    const edge = i === 0 || j === 0 || i === CHUNK - 1 || j === CHUNK - 1;
    if ((edge || c.tiles[k] === T.ROAD || c.tiles[k] === T.BRIDGE) && chunkWalkable(c, i, j)) ((reach[k] = 1), q.push(k));
  }
  for (let h = 0; h < q.length; h++) {
    const i = q[h] % CHUNK;
    const j = (q[h] / CHUNK) | 0;
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const ii = i + di;
      const jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= CHUNK || jj >= CHUNK) continue;
      const v = jj * CHUNK + ii;
      if (!reach[v] && chunkWalkable(c, ii, jj)) ((reach[v] = 1), q.push(v));
    }
  }
  return reach;
}

describe('realm2 chunk content (R1.3)', () => {
  it('densities per 100 walkable tiles within 20% of the solo world per tier (nodes x1.5 past the line; hurlers 25%: none by the roads)', () => {
    const solo = soloDensity(new World(WORLD_SEED));
    const r2 = realm2Density(plan, all);
    const lines: string[] = [];
    const check = (label: string, got: DensityRow, want: DensityRow, keys: (keyof DensityRow)[], mul: Partial<Record<keyof DensityRow, number>> = {}) => {
      for (const k of keys) {
        const w = want[k] * (mul[k] ?? 1);
        const ratio = got[k] / w;
        lines.push(`${label} ${k}: ${got[k].toFixed(3)} vs ${w.toFixed(3)} (x${ratio.toFixed(2)})`);
        expect(ratio, `${label} ${k}`).toBeGreaterThanOrEqual(k === 'hurlers' ? 0.75 : 0.8);
        expect(ratio, `${label} ${k}`).toBeLessThanOrEqual(1.2);
      }
    };
    for (let t = 1; t <= 4; t++) {
      expect(r2.tiers[t].area, `tier ${t} area`).toBeGreaterThan(100000);
      const keys: (keyof DensityRow)[] = ['nodes', 'spawners', 'nests', 'warrens', 'camps'];
      if (t >= 3) keys.push('hurlers');
      check(`tier ${t}`, r2.tiers[t], solo[t], keys);
    }
    // the frontier lands (the Kilnback Ridges, the Unwatched): nodes x1.5, haunts as their tier's
    for (const t of [3, 4]) {
      expect(r2.frontier[t].area).toBeGreaterThan(40000);
      check(`frontier ${t}`, r2.frontier[t], solo[t], ['nodes', 'spawners', 'warrens'], { nodes: 1.5 });
    }
    // crags: fieldstone in the Brindle Vale, fenslate in the Mirefen, as the solo Greenwood and Mirefen
    const crag = (id: RegionId) => {
      const l = r2.lands[ALL.indexOf(id)];
      return (l.crags * 100) / l.area;
    };
    expect(crag('A') / solo[1].crags).toBeGreaterThan(0.8);
    expect(crag('A') / solo[1].crags).toBeLessThan(1.2);
    expect(crag('D') / solo[2].crags).toBeGreaterThan(0.8);
    expect(crag('D') / solo[2].crags).toBeLessThan(1.2);
    // the sealed land has terrain only
    expect(r2.lands[ALL.indexOf('M')].nodes + r2.lands[ALL.indexOf('M')].spawners).toBe(0);
    console.log(`R1.3 densities:\n  ${lines.join('\n  ')}`);
  });

  it('every node, spawner, warren, camp and site is reachable from a border portal or a road; solid pieces cut no path', () => {
    let pieces = 0;
    const croft = realmCroft(plan);
    for (const c of all) {
      const reach = reached(c);
      const x0 = c.cx * CHUNK;
      const y0 = c.cy * CHUNK;
      const at = (x: number, y: number) => (y - y0) * CHUNK + x - x0;
      const nextTo = (x: number, y: number) => [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].some(([dx, dy]) => x - x0 + dx >= 0 && y - y0 + dy >= 0 && x - x0 + dx < CHUNK && y - y0 + dy < CHUNK && reach[at(x + dx, y + dy)] === 1);
      const where = `chunk ${c.cx},${c.cy}`;
      for (const n of c.nodes) {
        const ok = n.def.skill === 'herbalism' ? reach[at(n.x, n.y)] === 1 : nextTo(n.x, n.y);
        expect(ok, `${where} node ${n.def.id} at ${n.x},${n.y}`).toBe(true);
      }
      for (const s of c.spawners) expect(reach[at(s.x, s.y)], `${where} spawner ${s.def.id} at ${s.x},${s.y}`).toBe(1);
      for (const w of c.warrens) expect(reach[at(w.x, w.y)], `${where} warren at ${w.x},${w.y}`).toBe(1);
      for (const cp of c.camps) expect(reach[at(cp.x, cp.y)], `${where} camp at ${cp.x},${cp.y}`).toBe(1);
      for (const s of c.sites) {
        const solid = c.solid[at(s.x, s.y)] === 1;
        expect(solid ? nextTo(s.x, s.y) : reach[at(s.x, s.y)] === 1, `${where} site ${s.id} at ${s.x},${s.y}`).toBe(true);
      }
      // (a building's own tiles stand side by side: its ring is what must stay open)
      const own = new Map<number, string>();
      for (const s of c.sites) if (s.kind === 'station' && s.rect) for (let j = 0; j < s.rect[3]; j++) for (let i = 0; i < s.rect[2]; i++) if (c.solid[at(s.rect[0] + i, s.rect[1] + j)]) own.set(at(s.rect[0] + i, s.rect[1] + j), s.id);
      // (so do the three tiles of the Toll-Keeper's Hut, realm/firstlands.ts)
      for (const s of c.sites) if (s.id === 'fl_hut') for (const a of [-1, 0, 1]) own.set(at(s.x + a, s.y), s.id);
      // (S3.5b: so do the croft's fence and slots; its gate and yard: tests/server-s35b-homes.test.ts)
      if (croft) for (let j = 0; j < CHUNK; j++) for (let i = 0; i < CHUNK; i++) if (croftSolid(croft, x0 + i, y0 + j)) own.set(at(x0 + i, y0 + j), 'croft');
      // every solid tile that is not decor (a node, a stone, a pillar, a cairn, a brazier) has all 8 neighbours open
      for (let j = 0; j < CHUNK; j++)
        for (let i = 0; i < CHUNK; i++) {
          const k = j * CHUNK + i;
          if (!c.solid[k] || c.decor[k]) continue;
          pieces++;
          for (let dj = -1; dj <= 1; dj++)
            for (let di = -1; di <= 1; di++) {
              if (!di && !dj) continue;
              if (own.has(k) && own.get((j + dj) * CHUNK + i + di) === own.get(k)) continue;
              expect(chunkWalkable(c, i + di, j + dj), `${where} piece at ${x0 + i},${y0 + j} hems in ${x0 + i + di},${y0 + j + dj}`).toBe(true);
            }
        }
    }
    expect(pieces).toBeGreaterThan(10000);
  }, 120000);

  it('ids are stable: chunk-based numbers per list, authored or per-land site ids, unique realm-wide', () => {
    const siteIds = new Set<string>();
    const elites: string[] = [];
    for (const c of all) {
      c.nodes.forEach((n, i) => expect(n.idx).toBe(c.id * 256 + i));
      c.spawners.forEach((s, i) => expect(s.idx).toBe(c.id * 256 + i));
      c.warrens.forEach((w, i) => expect(w.i).toBe(c.id * 256 + i));
      c.camps.forEach((cp, i) => expect(cp.i).toBe(c.id * 256 + i));
      expect(Math.max(c.nodes.length, c.spawners.length, c.warrens.length, c.camps.length)).toBeLessThanOrEqual(256);
      for (const s of c.sites) {
        expect(siteIds.has(s.id), s.id).toBe(false);
        siteIds.add(s.id);
        // inside the chunk's ring
        const i = s.x - c.cx * CHUNK;
        const j = s.y - c.cy * CHUNK;
        expect(i >= 0 && j >= 0 && i < CHUNK && j < CHUNK, s.id).toBe(true);
      }
      for (const s of c.spawners) if (s.kind === 'elite') elites.push(s.key!);
    }
    // every anchor the realm picked found its ground, under its id
    const anchors = realm2Anchors(plan);
    const missing = anchors.filter((a) => (a.kind === 'elite' ? !elites.includes(a.id) : !siteIds.has(a.id))).map((a) => a.id);
    expect(missing).toEqual([]);
    for (const a of anchors) if (['ring', 'ruin', 'cairn'].includes(a.kind)) expect(a.id).toMatch(/^[A-M]_(ring|ruin|cairn)_\d+$/);
    // one regional elite per land that has one, a ring per land but the sealed one, 2-4 ruins, 3-6 cairns
    expect([...elites].sort()).toEqual(REALM2_MONSTERS.filter((m) => m.regional).map((m) => m.id).sort());
    for (const r of REALM2_REGIONS) {
      const n = (k: string) => [...siteIds].filter((id) => id.startsWith(`${r.id}_${k}_`)).length;
      if (r.role === 'sealed') expect(n('ring') + n('ruin') + n('cairn')).toBe(0);
      else {
        expect(n('ring'), r.id).toBe(1);
        expect(n('ruin'), r.id).toBeGreaterThanOrEqual(2);
        expect(n('ruin'), r.id).toBeLessThanOrEqual(4);
        expect(n('cairn'), r.id).toBeGreaterThanOrEqual(3);
        expect(n('cairn'), r.id).toBeLessThanOrEqual(6);
      }
    }
    // every hub's stations and props, a signpost at every fork and crossing, every beacon site, every work at a crossing
    for (const h of plan.hubs()) for (const st of h.stations) expect(siteIds.has(`${h.id}_${st}`), `${h.id}_${st}`).toBe(true);
    for (const b of plan.line()) expect(siteIds.has(b.id), b.id).toBe(true);
    expect([...siteIds].filter((id) => id.startsWith('sign_')).length).toBeGreaterThanOrEqual(40);
  });

  it('spawners: family kinds by level within their band, signature monsters in their land and band, elites at band top + 2', () => {
    const regions = plan.regions();
    let sig = 0;
    for (const c of all)
      for (const s of c.spawners) {
        const d = plan.districts()[plan.districtAt(s.x, s.y)];
        expect(s.region).toBe(d.region);
        const r = regions[d.region];
        if (s.kind === 'elite') {
          expect(s.def.regional).toBeTruthy();
          expect(s.def.region).toBe(r.id);
          expect(s.level).toBe(s.def.band![1]);
          continue;
        }
        // (the first town's hunting grounds and the Hollow Stair have levels of their own: tests/firstlands.test.ts)
        const wild = plan.wildAt(s.x, s.y);
        const band = wild?.band ?? d.band;
        expect(s.level, `${s.def.id} at ${s.x},${s.y}`).toBeGreaterThanOrEqual(Math.min(band[0], s.def.band?.[1] ?? 99));
        expect(s.level).toBeLessThanOrEqual(band[1]);
        if (s.kind === 'signature') {
          sig++;
          expect(s.def.region).toBe(r.id);
          // (its band fits the district's by 2+ levels; at a level of both)
          if (!wild) expect(signatureFits(d.band, s.def.band!), `${s.def.id} in ${d.band}`).toBe(true);
          expect(s.level).toBeGreaterThanOrEqual(s.def.band![0]);
          expect(s.level).toBeLessThanOrEqual(s.def.band![1]);
        } else {
          expect(s.def.realm).toBeUndefined();
          expect(s.def.zone).toBe(r.family);
        }
        expect(plan.hubs().some((h) => Math.abs(s.x - h.x) < h.safe && Math.abs(s.y - h.y) < h.safe), `haunt in a hub ${s.x},${s.y}`).toBe(false);
      }
    expect(sig).toBeGreaterThan(200);
  });

  it('regional elites stand where a main road sees them (26-34 tiles off it, 16+ off any road), in their land\'s higher districts; herds of 2', () => {
    const main = plan.core.edges.filter((e) => e.kind !== 'trail').flatMap((e) => e.points);
    const any = plan.core.edges.flatMap((e) => e.points);
    const dist = (pts: readonly (readonly [number, number])[], x: number, y: number) => {
      let b = Infinity;
      for (const [px, py] of pts) b = Math.min(b, (px - x) * (px - x) + (py - y) * (py - y));
      return Math.sqrt(b);
    };
    const anchors = realm2Anchors(plan).filter((a) => a.kind === 'elite');
    expect(anchors.length).toBe(REALM2_MONSTERS.filter((m) => m.regional).length);
    for (const a of anchors) {
      const dm = dist(main, a.x, a.y);
      expect(dm, `${a.id} from a main road`).toBeGreaterThanOrEqual(26);
      expect(dm, `${a.id} from a main road`).toBeLessThanOrEqual(34);
      expect(dist(any, a.x, a.y), `${a.id} off every road`).toBeGreaterThanOrEqual(16);
      // its spawner (the open ground nearest the anchor) still within sight of that road (marks show from 40)
      const sp = all.flatMap((c) => c.spawners).find((s) => s.kind === 'elite' && s.key === a.id)!;
      expect(dist(main, sp.x, sp.y), `${a.id}'s spawner`).toBeLessThanOrEqual(36);
      expect(dist(any, sp.x, sp.y), `${a.id}'s spawner`).toBeGreaterThanOrEqual(12);
      // a higher district of its land: its band reaches within 2 of the elite's level (or of the land's top)
      const d = plan.districts()[plan.districtAt(sp.x, sp.y)];
      expect(d.region).toBe(a.region);
      const lv = sp.level;
      const top = Math.max(...plan.districts().filter((o) => o.region === a.region).map((o) => o.band[1]));
      expect(d.band[1], `${a.id} in ${d.band}`).toBeGreaterThanOrEqual(Math.min(lv, top) - 2);
    }
    // the passive kinds' herds are pairs on the big map
    for (const c of all) for (const s of c.spawners) if (s.kind === 'common' && s.def.aggro === 0) expect(s.max).toBe(HERD_MAX);
  });

  it('the verges: no kind that attacks on sight haunts a road, across chunk borders too; the wild past them keeps its hunters', () => {
    const w = new RealmChunkWorld(plan);
    const road = (x: number, y: number) => w.inBounds(x, y) && (w.tile(x, y) === T.ROAD || w.tile(x, y) === T.BRIDGE);
    const near = (x: number, y: number, r: number) => {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (road(x + dx, y + dy)) return true;
      return false;
    };
    let hunters = 0;
    let beside = 0;
    for (const c of all)
      for (const s of c.spawners) {
        if (s.kind === 'elite' || s.def.aggro === 0) continue;
        hunters++;
        if (near(s.x, s.y, VERGE)) expect.fail(`${s.def.id} at ${s.x},${s.y}`);
        if (near(s.x, s.y, VERGE + 6)) beside++;
      }
    expect(hunters).toBeGreaterThan(10000);
    expect(beside).toBeGreaterThan(hunters * 0.04); // (a step off the road is as wild as ever)
    console.log(`verges: ${hunters} hunters' haunts, ${beside} within ${VERGE + 6} tiles of a road`);
  });

  it('the pathfinder: the capital stations from its square, the elites and the stone rings from a road', () => {
    const w = new RealmChunkWorld(plan);
    const cap = plan.hub('brindlehollow')!;
    const def = REALM2_HUBS.find((h) => h.id === 'brindlehollow')!;
    const st = all.flatMap((c) => c.sites).filter((s) => s.hub === 'brindlehollow');
    // (the croft has no building in the drawn town: a prop at its gate)
    const served = st.filter((s) => s.kind === 'station' || s.ref === 'croft');
    expect(served.map((s) => s.ref).sort()).toEqual([...def.services].sort());
    expect(st.filter((s) => s.kind === 'station' && s.rect).length).toBe(def.services.length - 1);
    // (the town's other props are solid things, not places one walks to)
    for (const s of [...served, ...st.filter((o) => o.kind === 'house')]) {
      const path = w.findPath(cap.x, cap.y, s.x, s.y, 20000);
      expect(path, `${s.id} at ${s.x},${s.y}`).not.toBeNull();
    }
    const targets = [
      ...all.flatMap((c) => c.spawners.filter((s) => s.kind === 'elite').map((s) => ({ id: s.key!, x: s.x, y: s.y }))),
      ...all.flatMap((c) => c.sites.filter((s) => s.kind === 'ring').map((s) => ({ id: s.id, x: s.x, y: s.y }))),
    ];
    expect(targets.length).toBeGreaterThanOrEqual(15);
    for (const t of targets) {
      // the nearest road tile within 160 tiles
      let best: [number, number] | null = null;
      let bd = Infinity;
      for (let y = t.y - 160; y <= t.y + 160; y += 2)
        for (let x = t.x - 160; x <= t.x + 160; x += 2) {
          const tl = w.tile(x, y);
          if (tl !== T.ROAD || !w.walkable(x, y)) continue;
          const d = (x - t.x) * (x - t.x) + (y - t.y) * (y - t.y);
          if (d < bd) ((bd = d), (best = [x, y]));
        }
      expect(best, `a road near ${t.id}`).not.toBeNull();
      const path = w.findPath(best![0], best![1], t.x, t.y, 400000);
      expect(path, `${t.id} at ${t.x},${t.y} from ${best}`).not.toBeNull();
    }
  }, 120000);

  it('the same content in any order, cold or warm, whatever the realm state; goldens of 16 chunks', () => {
    const fwd = GOLDEN.map(([cx, cy]) => contentHash(all[cy * 32 + cx]));
    const other = new RealmPlan({ seed: REALM2_SEED, mapW: 2048, mapH: 2048, chunk: 64, genVersion: 1 }, { woven: ALL, built: ['scald_ladder'], lit: ['old_beacon', 'notch_beacon'] });
    clearChunkLabels(other);
    const rev = [...GOLDEN].reverse().map(([cx, cy]) => contentHash(realm2Chunk(other, cx, cy)));
    expect(rev.reverse()).toEqual(fwd);
    expect(GOLDEN.map(([cx, cy], i) => `${cx},${cy}:${fwd[i]}`)).toEqual(GOLDEN.map(([cx, cy, h]) => `${cx},${cy}:${h}`));
    // a chunk made again on its own is the same
    for (const [cx, cy] of GOLDEN.slice(0, 4)) expect(contentHash(realm2Chunk(plan, cx, cy))).toBe(contentHash(all[cy * 32 + cx]));
  });
});

describe('the capital from its drawn plan', () => {
  const HUB = 'brindlehollow';
  const town = townOf(HUB)!;
  const SEEDS = [REALM2_SEED, 2, 42, 1, 5];
  /** The chunks within 2 of the hub's: the town and its starters lie in them. */
  const realms = new Map(
    SEEDS.map((seed) => {
      const p = seed === REALM2_SEED ? plan : realm2Plan(seed);
      const hub = p.hub(HUB)!;
      const chunks: RealmChunk[] = [];
      for (let cy = (hub.y >> 6) - 2; cy <= (hub.y >> 6) + 2; cy++) for (let cx = (hub.x >> 6) - 2; cx <= (hub.x >> 6) + 2; cx++) chunks.push(realm2Chunk(p, cx, cy));
      return [seed, { hub, chunks }] as const;
    }),
  );

  it('houses every door no service took, each once, under its plot', () => {
    const { chunks } = realms.get(REALM2_SEED)!;
    const sites = chunks.flatMap((c) => c.sites).filter((s) => s.hub === HUB);
    expect(new Set(sites.map((s) => s.id)).size).toBe(sites.length);
    const houses = sites.filter((s) => s.kind === 'house');
    expect(houses.length).toBe(28);
    expect(houses.map((s) => s.plot).sort()).toEqual(town.plan.plots.filter((p) => p.door && !p.service).map((p) => p.id).sort());
    expect(sites.filter((s) => s.kind === 'decor' && s.ref === 'lamp').length).toBe(town.plan.lamps.length);
    expect(sites.filter((s) => s.kind === 'decor' && s.ref === 'tree').length).toBe(town.plan.props.filter((p) => p.kind === 'tree').length);
    expect(sites.filter((s) => s.pieces)).toEqual([]);
  });

  it('keeps nodes, dens, camps, haunts and signposts out of the town and 3 tiles round it', () => {
    for (const seed of [REALM2_SEED, 42, 1]) {
      const { hub, chunks } = realms.get(seed)!;
      for (const c of chunks)
        for (const q of [...c.nodes, ...c.warrens, ...c.camps, ...c.spawners, ...c.sites.filter((s) => !s.hub)])
          expect(insideTown(town, q.x - hub.x, q.y - hub.y, 3), `seed ${seed}: ${q.x - hub.x},${q.y - hub.y}`).toBe(false);
    }
  });

  it('stands its starters outside the gates, full: all on the live seed, 45 or more on others', () => {
    for (const seed of SEEDS) {
      const { hub, chunks } = realms.get(seed)!;
      const stood = town.plan.starters.filter((q) =>
        chunks.some((c) =>
          c.nodes.some((n) => {
            if (n.x !== hub.x + q.at[0] || n.y !== hub.y + q.at[1] || n.def.id !== q.node) return false;
            expect(n.charges).toBe(n.def.charges[1]);
            // (a tree, a vein and a crag stand in the way; a shoal lies in water, the others on land)
            const k = (n.y - c.cy * CHUNK) * CHUNK + n.x - c.cx * CHUNK;
            const water = n.def.skill === 'fishing';
            expect(c.solid[k], `${n.def.id} at ${q.at}`).toBe(water || n.def.skill === 'herbalism' ? 0 : 1);
            expect(c.tiles[k] === T.WATER, `${n.def.id} at ${q.at}`).toBe(water);
            return true;
          }),
        ),
      );
      if (seed === REALM2_SEED) expect(stood.length).toBe(town.plan.starters.length);
      else expect(stood.length, `seed ${seed}`).toBeGreaterThanOrEqual(45);
    }
  });

  it('leaves a chunk without a site or starter of the town its sites, nodes and ids', async () => {
    // the same modules, loaded again in a world where no town was ever drawn (as tests/townroads.test.ts does)
    vi.resetModules();
    vi.doMock('../src/data/towns', () => ({ TOWN_PLANS: {} }));
    const old = { ...(await import('../src/game/realm/plan')), ...(await import('../src/game/realm/chunk')) };
    vi.doUnmock('../src/data/towns');
    const was = old.realm2Plan(REALM2_SEED);
    const { hub, chunks } = realms.get(REALM2_SEED)!;
    const kept = (c: RealmChunk) => ({ sites: c.sites, nodes: c.nodes });
    let n = 0;
    for (const c of chunks) {
      const starter = town.plan.starters.some((q) => (hub.x + q.at[0]) >> 6 === c.cx && (hub.y + q.at[1]) >> 6 === c.cy);
      if (starter || c.sites.some((s) => s.hub === HUB)) continue;
      const before = old.realm2Chunk(was, c.cx, c.cy) as RealmChunk;
      // (where the plan lays its ground, the chunk rolls its nodes anew on it)
      if (c.tiles.some((t, k) => t !== before.tiles[k])) continue;
      n++;
      expect(kept(c), `chunk ${c.cx},${c.cy}`).toEqual(kept(before));
    }
    expect(n).toBeGreaterThan(18);
  });
});
