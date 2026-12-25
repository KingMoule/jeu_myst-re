// Realm 2.0, Map 2.0 R1.2 (docs/design/map2.md §4.1 "Chunk pass", the border rule, exact maths; §9 stable ids): the
// playable tiles of the server realm, one 64 x 64 generation chunk at a time, on demand. `realm2Chunk(plan, cx, cy)`
// is a pure function of the plan's static core (seed, genVersion: geography, lands, roads, hubs) and (cx, cy): never
// of its neighbours, of the order chunks are made in, or of the realm's state (woven lands, built works, lit beacons:
// those are runtime masks over the same ground).
// Steps, in order (map2 §4.1; new steps go after the last one, on their own stream):
//  1. base terrain per tile: the land's look (RealmLands.landBiome over the geography's biome: reeds, bog, thicket,
//     salt flats, ash, cinders, slag, frost...) turned into a tile kind; the sea, lakes and rivers, deep in the open
//     sea, a river's channel and a lake's middle (a snow land's shallow lakes freeze); cinder pools of lava; the rock
//     of the sketch's barriers (the Fell, the Kilnback Ridges, the Scald, the Ravel) along the borders they hold, open
//     round each crossing;
//  2. roads: every tile within a road's width of its polyline (R1.1c) is road; over a river a bridge at a bridge
//     crossing, else a ford (shallows); a causeway over a lake; the ferry keeps its open water between two jetties;
//  3. hub stamps (a placeholder town footprint until R1.3's buildings): a paved yard inside a wobbly wall with four
//     gates and the roads let through, blocks of houses (whole or not at all), boardwalks over water; no wilds inside
//     the safe square;
//  4. decor by the land's look, from a density noise and `hash2(x, y)`;
//  5. connectivity repair: decor is cleared, 2+ tiles inside the border, until every walkable pocket that can be joined
//     touches a border portal or a road (islands and walled pockets stay as they are);
//  6. gathering nodes by the land's look and the district's band (tier), on reached ground 2+ tiles inside the border,
//     on the chunk's own stream; stable ids `chunkId * 256 + n` (map2 §9). R1.3: as many per 100 walkable tiles as the
//     solo world has per tier (x1.5 in the frontier lands, none in the sealed land; fishing by the reached shore), the
//     family's own herb one tier early now and then;
//  7+. R1.3's content (content.ts): hub stations, signposts, beacon and work sites, landmarks, crags, warrens, camps,
//     spawners, nests, hurlers and the regional elites.
// **The border rule**: steps 1-4 are pure per tile (`realm2TileAt` gives the same as the chunk, tile by tile), and
// steps 5+ never touch the 2-tile border ring, so two chunks agree on their shared edge without making each other.
// **Exact maths**: integer hashing (Math.imul via geoMix, shifts), + - * /, Math.floor, Math.sqrt, Math.abs, min/max;
// no sin, cos, hypot, pow, exp or log (a test scans this file): the same chunk in Node and every browser.
// R1.1d: a chunk's district labels (the plan's `districtAt`, ~15 ms a chunk on average and over 100 ms near borders and
// rivers) are computed once per process and cached (`chunkLabels`), so a chunk is made again cheaply.
import { RNG, hash2 } from '../../core/rng';
import { toEnd } from '../../core/util';
import { NODE_DEFS, type GatherNodeDef } from '../../data/items';
import { REALM2_CELLS, REALM2_REGIONS } from '../../data/realm2';
import { CROFT_H, CROFT_W, T, type GatherNode, type Warren } from '../world';
import { CROFT_AT, CROFT_HUB, stampCroft } from './croftsite';
import { EARLY_HERB, FRONTIER_NODES, REALM2_DENSITY, clearVerges, placeContent, tierOfBand, warmContent, type RealmCamp, type RealmSite, type RealmSpawner } from './content';
import { placeFirstHaunts } from './firsthaunts';
import { placeWildHaunts } from './wildhaunts';
import { settleWalks } from './firstwalks';
import { stampFirstLands } from './firstlands';
import { GEO_BIOMES, geoMix, type GeoBiome } from './geo';
import { LAND_BIOMES_EXTRA, type LandBiome } from './lands';
import type { RealmCore, RealmPlan, RouteEdge } from './plan';
import { CELL_EDGE, CELL_PROP, GROUNDS, insideTown, townOf, type Town } from './town';

/** Tiles on a generation chunk's side (map2 §2.1: one macro cell). */
export const CHUNK = 64;
const CN = REALM2_CELLS;
const CC = CHUNK * CHUNK;
/** The ring of tiles along a chunk's border that only steps 1-4 write (map2 §4.1). */
export const BORDER_RING = 2;

/** Every look a tile can wear, as stored in `RealmChunk.look` (append only: chunk bytes and goldens read the codes). */
export const LOOKS: readonly LandBiome[] = [...GEO_BIOMES, ...LAND_BIOMES_EXTRA];
const LOOK_INDEX = Object.fromEntries(LOOKS.map((b, i) => [b, i])) as Record<LandBiome, number>;
const L_SEA = LOOK_INDEX.sea;
const L_LAKE = LOOK_INDEX.lake;
const L_RIVER = LOOK_INDEX.river;

/**
 * Decor kinds of `RealmChunk.decor` (0: none; append only). The solid ones block the tile. `prop`: something solid of a
 * hand-drawn town stands there, a building, its wall or a prop (its plan says what, and the renderer draws it from
 * there: hence plain ground under it, not `T.WALL`, whose rock every view would raise): nothing ever clears it.
 */
export const DECOR_KINDS = ['', 'tree', 'pine', 'bush', 'rock', 'reed', 'deadtree', 'snowpine', 'flower', 'crystal', 'prop'] as const;
export type ChunkDecor = (typeof DECOR_KINDS)[number];
const D: Record<ChunkDecor, number> = Object.fromEntries(DECOR_KINDS.map((k, i) => [k, i])) as Record<ChunkDecor, number>;
const DECOR_SOLID = DECOR_KINDS.map((k) => k === 'tree' || k === 'pine' || k === 'rock' || k === 'deadtree' || k === 'snowpine' || k === 'prop');

/** The grid of the geography (geo.ts): a node every G tiles. */
const G = 8;
/** Half-widths (tiles) of the carved roads: a road or crossing three tiles wide, a trail two. */
const ROAD_HW = 1.3;
const TRAIL_HW = 0.95;
/** Water this near (tiles) a crossing on one of its roads takes that crossing's kind (a bridge's deck, the ferry). */
const CROSS_R = 40;
/** The ferry's jetties reach this far (tiles) out from dry land; the open water between stays water. */
const JETTY = 3;
/** Barrier rock: the band (grid nodes, bilinear) along a barrier border that turns to rock, and the gap round crossings. */
const BAR_T = 0.72;
const BAR_GAP = 2;
/** How far (tiles) the rock's edge wanders from the grid's band. */
const BAR_WARP = 14;
/** The barrier field's cap (grid nodes): far from every barrier border. */
const BAR_FAR = 6;
/** Above this field value no warp can bring a tile under the rock's threshold (the field moves <= 1 per G tiles a way). */
const BAR_SKIP = BAR_T + 0.11 + (2 * 0.75 * BAR_WARP) / G + 0.05;
const GN = 2048 / G + 1;

/** One generation chunk: its tiles row by row (index `y * 64 + x` in chunk coordinates). About 20 kB. */
export interface RealmChunk {
  cx: number;
  cy: number;
  /** cy * 32 + cx (population2 `chunkOf`). */
  id: number;
  /** Tile kinds (world.ts T). */
  tiles: Uint8Array;
  /** 1: something solid stands on the tile (decor, a node). */
  solid: Uint8Array;
  /** The ground's look (index into LOOKS): the art's finer key under the tile kind. */
  look: Uint8Array;
  /** Decor (index into DECOR_KINDS). */
  decor: Uint8Array;
  /** District + 1 (index into the plan's districts), 0 on open sea: the cached labels (R1.1d). */
  district: Uint8Array;
  /** Gathering nodes, ids `id * 256 + n` (step 6, then step 10's crags). */
  nodes: GatherNode[];
  /** R1.3 content (content.ts): monster spawners, ids `id * 256 + n`. */
  spawners: RealmSpawner[];
  /** Trapping warrens, ids `id * 256 + n`. */
  warrens: Warren[];
  /** Monster camps, ids `id * 256 + n`. */
  camps: RealmCamp[];
  /** Hub stations and props, signposts, beacon and work sites, landmarks (authored or per-land ids). */
  sites: RealmSite[];
}

// ---------------------------------------------------------------------------------------------------------- maths
/** 0..1 value noise on a unit lattice keyed by s (smoothstep, exact maths). */
function vnoise(x: number, y: number, s: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const tx = x - i;
  const ty = y - j;
  const ux = tx * tx * (3 - 2 * tx);
  const uy = ty * ty * (3 - 2 * ty);
  const a = geoMix(geoMix(s, i), j) / 4294967296;
  const b = geoMix(geoMix(s, i + 1), j) / 4294967296;
  const c = geoMix(geoMix(s, i), j + 1) / 4294967296;
  const d = geoMix(geoMix(s, i + 1), j + 1) / 4294967296;
  const p = a + (b - a) * ux;
  const q = c + (d - c) * ux;
  return p + (q - p) * uy;
}

/** Squared distance from (px, py) to the segment a-b. */
function segD2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = ax + dx * t - px;
  const qy = ay + dy * t - py;
  return qx * qx + qy * qy;
}

// ---------------------------------------------------------------------------------------------------------- per core
interface EdgeInfo {
  hw2: number;
  /** The crossing at one of its ends, if any: its kind and place. */
  cross: '' | 'bridge' | 'ferry' | 'other';
  crossX: number;
  crossY: number;
}

interface HubStamp {
  x: number;
  y: number;
  safe: number;
  /** Wall radius, inner yard (no houses within), house cell size, gate half-width. */
  wallR: number;
  innerR: number;
  cell: number;
  gate: number;
  seed: number;
  /** The capital's cells roll for a gap; the small hubs keep every block that fits. */
  gaps: boolean;
  /** Per house cell asked for: does its block stand (houseStands)? */
  blocks: Map<number, boolean>;
  /** Its hand-drawn plan, if it has one: the grid is the ground and nothing above but x, y and safe is read. */
  town?: Town;
  /** Over the safe square: 1 where nothing wild is rolled (the town, TOWN_REACH tiles round it, the starters' spots, the crofts' plot). */
  tame?: Uint8Array;
}

/** No wild node or den within this many tiles of a town's outline. */
const TOWN_REACH = 3;
/** Nor within this many of a starter's spot: it finds its place free, with a clear tile all round. */
const STARTER_REACH = 1;
/** The tile kind each ground of a town is laid with (GROUNDS' order; `own`, the first, is the land's). */
const TOWN_TILE: readonly T[] = GROUNDS.map((g) => {
  switch (g) {
    case 'own':
    case 'grass':
    case 'yard':
    case 'bed':
      return T.GRASS;
    case 'earth':
      return T.ROAD;
    case 'plank':
      return T.BRIDGE;
    case 'water':
      return T.WATER;
    default:
      return T.FLOOR;
  }
});

/** What every chunk of one core shares, built once: road buckets, the barrier field, hub stamps, the label cache. */
interface ChunkCore {
  seed: number;
  edges: EdgeInfo[];
  /** Per chunk: road segments reaching it, `edge * 65536 + segment`. */
  roads: number[][];
  /** Barrier field on the geography grid: 0 on a barrier border, nodes away from it beyond, BAR_FAR at most. */
  bar: Float32Array;
  /** The same before the gaps round crossings open (it moves at most 1 a node: BAR_SKIP's bound). */
  barRaw: Float32Array;
  hubs: HubStamp[];
  /** District labels per chunk (R1.1d), filled on demand. */
  labels: Map<number, Uint8Array>;
  /** District -> region, family, band (copied from the plan). */
  dRegion: Int16Array;
  dFamily: Uint8Array;
  dBand: [number, number][];
  /** District -> gathering nodes per 100 walkable tiles (R1.3: the solo rate of its tier, x1.5 past the line, 0 sealed). */
  dNodeRate: Float32Array;
}

const CORES = new WeakMap<RealmCore, ChunkCore>();

function chunkCore(plan: RealmPlan): ChunkCore {
  return CORES.get(plan.core) ?? toEnd(chunkCoreSteps(plan));
}

/** What every chunk of the realm shares, a few milliseconds at a time (`warmChunks`), or all at once on the first ask. */
function* chunkCoreSteps(plan: RealmPlan): Generator<void, ChunkCore> {
  const core = plan.core;
  const seed = plan.seed;
  // roads, bucketed by chunk
  const roads: number[][] = [];
  for (let c = 0; c < CN * CN; c++) roads.push([]);
  const edges: EdgeInfo[] = core.edges.map((e: RouteEdge) => {
    const hw = e.kind === 'trail' ? TRAIL_HW : ROAD_HW;
    const ends = [core.nodes[e.ai], core.nodes[e.bi]].filter((n) => n.kind === 'crossing');
    const cr = ends[0];
    const cross: EdgeInfo['cross'] = !cr ? '' : e.kind === 'bridge' ? 'bridge' : e.kind === 'ferry' ? 'ferry' : 'other';
    return {
      hw2: hw * hw,
      cross,
      crossX: cr ? cr.x : 0,
      crossY: cr ? cr.y : 0,
    };
  });
  core.edges.forEach((e, ei) => {
    const r = Math.sqrt(edges[ei].hw2) + 1;
    for (let s = 0; s + 1 < e.points.length; s++) {
      const [ax, ay] = e.points[s];
      const [bx, by] = e.points[s + 1];
      const c0 = Math.max(0, Math.floor((Math.min(ax, bx) - r) / CHUNK));
      const c1 = Math.min(CN - 1, Math.floor((Math.max(ax, bx) + r) / CHUNK));
      const d0 = Math.max(0, Math.floor((Math.min(ay, by) - r) / CHUNK));
      const d1 = Math.min(CN - 1, Math.floor((Math.max(ay, by) + r) / CHUNK));
      for (let cy = d0; cy <= d1; cy++) for (let cx = c0; cx <= c1; cx++) roads[cy * CN + cx].push(ei * 65536 + s);
    }
  });
  yield;
  // the barrier field: grid nodes on a border the sketch puts a ridge, a scarp or the chasm on, spread two nodes out;
  // nodes round every crossing stay open (the pass, the stair, the ladder, the bridge's ends)
  const ln = plan.lands.landNode;
  const bar = new Float32Array(GN * GN).fill(BAR_FAR);
  const q: number[] = [];
  for (let k = 0; k < GN * GN; k++) {
    const a = ln[k];
    if (a < 0) continue;
    const i = k % GN;
    const j = (k / GN) | 0;
    for (let dj = -1; dj <= 1 && bar[k] > 0; dj++)
      for (let di = -1; di <= 1; di++) {
        const ii = i + di;
        const jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= GN || jj >= GN) continue;
        const b = ln[jj * GN + ii];
        if (b < 0 || b === a) continue;
        const f = plan.borderFeature(a, b);
        if (f === 'crest' || f === 'cliff' || f === 'gorge' || f === 'apart') {
          bar[k] = 0;
          q.push(k);
          break;
        }
      }
  }
  yield;
  for (let h = 0; h < q.length; h++) {
    const u = q[h];
    const i = u % GN;
    const j = (u / GN) | 0;
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        const ii = i + di;
        const jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= GN || jj >= GN) continue;
        const v = jj * GN + ii;
        if (bar[v] > bar[u] + 1) {
          bar[v] = bar[u] + 1;
          q.push(v);
        }
      }
  }
  // (before the gaps open: a field that moves at most 1 a node, for the skip test)
  const barRaw = bar.slice();
  for (const n of core.nodes) {
    if (n.kind !== 'crossing') continue;
    const ci = Math.floor(n.x / G + 0.5);
    const cj = Math.floor(n.y / G + 0.5);
    for (let dj = -BAR_GAP; dj <= BAR_GAP; dj++)
      for (let di = -BAR_GAP; di <= BAR_GAP; di++) {
        const ii = ci + di;
        const jj = cj + dj;
        if (ii >= 0 && jj >= 0 && ii < GN && jj < GN) bar[jj * GN + ii] = BAR_FAR;
      }
  }
  yield;
  const hubs: HubStamp[] = core.hubs.map((h, i) => {
    const capital = h.kind === 'capital';
    const small = h.kind === 'outpost';
    const town = townOf(h.id);
    let tame: Uint8Array | undefined;
    if (town) {
      const w = 2 * h.safe;
      tame = new Uint8Array(w * w);
      for (let j = 0; j < w; j++) for (let k = 0; k < w; k++) if (insideTown(town, k - h.safe, j - h.safe, TOWN_REACH)) tame[j * w + k] = 1;
      for (const { at } of town.plan.starters) for (let j = -STARTER_REACH; j <= STARTER_REACH; j++) for (let k = -STARTER_REACH; k <= STARTER_REACH; k++) tame[(at[1] + j + h.safe) * w + at[0] + k + h.safe] = 1;
      // (the plot's nodes would only be pushed off it, against the town or a starter)
      if (h.id === CROFT_HUB) for (let j = -1; j <= CROFT_H; j++) for (let k = -1; k <= CROFT_W; k++) tame[(CROFT_AT.y + j + h.safe) * w + CROFT_AT.x + k + h.safe] = 1;
    }
    return {
      town,
      tame,
      x: h.x,
      y: h.y,
      safe: h.safe,
      wallR: capital ? 34 : small ? 9 : 12,
      innerR: capital ? 9 : small ? 4 : 5,
      cell: capital ? 8 : 6,
      gate: capital ? 2 : 1,
      seed: geoMix(seed, 7700 + i),
      gaps: capital,
      blocks: new Map(),
    };
  });
  const ds = core.districts;
  const out: ChunkCore = {
    seed,
    edges,
    roads,
    bar,
    barRaw,
    hubs,
    labels: new Map(),
    dRegion: Int16Array.from(ds.map((d) => d.region)),
    dFamily: Uint8Array.from(ds.map((d) => REALM2_REGIONS[d.region].family)),
    dBand: ds.map((d) => [d.band[0], d.band[1]]),
    dNodeRate: Float32Array.from(ds.map((d) => {
      const role = REALM2_REGIONS[d.region].role;
      return role === 'sealed' ? 0 : REALM2_DENSITY.nodes[tierOfBand(d.band[0])] * (role === 'frontier' ? FRONTIER_NODES : 1);
    })),
  };
  if (ds.length > 254) throw new Error('chunk labels hold at most 254 districts');
  CORES.set(plan.core, out);
  return out;
}

// ---------------------------------------------------------------------------------------------------------- labels
/**
 * R1.1d: the district labels of a chunk (district + 1, 0 on open sea), computed with the plan's `districtAt` on the
 * first ask and cached for the process (the server keeps every chunk's: 4 kB each, 4 MB for the realm).
 */
export function chunkLabels(plan: RealmPlan, cx: number, cy: number): Uint8Array {
  const cc = chunkCore(plan);
  const id = cy * CN + cx;
  const hit = cc.labels.get(id);
  if (hit) return hit;
  const lab = new Uint8Array(CC);
  const x0 = cx * CHUNK;
  const y0 = cy * CHUNK;
  for (let j = 0; j < CHUNK; j++) for (let i = 0; i < CHUNK; i++) lab[j * CHUNK + i] = plan.districtAt(x0 + i, y0 + j) + 1;
  cc.labels.set(id, lab);
  return lab;
}

/**
 * What the first chunk made in this thread needs (0.1-0.2 s at once), a few milliseconds a step: the browser takes it
 * behind its loading bar. Its worker makes the chunks, but one it must make itself (a far jump, a site's) comes in play.
 */
export function* warmChunks(plan: RealmPlan): Generator<void> {
  if (!CORES.has(plan.core)) yield* chunkCoreSteps(plan);
  yield* warmContent(plan);
}

/** Are a chunk's labels cached already (a warm chunk)? */
export function labelsCached(plan: RealmPlan, cx: number, cy: number): boolean {
  return chunkCore(plan).labels.has(cy * CN + cx);
}

/** Drop the cached labels (tests and timings of cold chunks). */
export function clearChunkLabels(plan: RealmPlan): void {
  chunkCore(plan).labels.clear();
}

// ---------------------------------------------------------------------------------------------------------- steps 1-4
/** The tile kind a look wears (step 1), before water, barriers, roads and hubs; `n` a 0..1 ground noise. */
function groundOf(look: LandBiome, n: number, x: number, y: number, seed: number): T {
  switch (look) {
    case 'beach':
    case 'dunes':
    case 'saltflat':
      return T.SAND;
    case 'marsh':
    case 'bog':
      return n > 0.72 ? T.DARKGRASS : T.SWAMP;
    case 'reeds':
      return n > 0.55 ? T.SWAMP : T.GRASS;
    case 'meadow':
    case 'steppe':
    case 'scrub':
      return n > 0.62 ? T.DARKGRASS : T.GRASS;
    case 'heath':
      return n > 0.45 ? T.DARKGRASS : T.GRASS;
    case 'woods':
    case 'forest':
    case 'thicket':
    case 'pinewood':
    case 'moor':
      return n > 0.3 ? T.DARKGRASS : T.GRASS;
    case 'tundra':
      return n > 0.5 ? T.SNOW : T.GRASS;
    case 'snow':
      return n > 0.66 ? T.ICE : T.SNOW;
    case 'frost':
      return T.SNOW;
    case 'cinder':
      return vnoise(x / 5, y / 5, seed + 31) > 0.84 && n > 0.45 ? T.LAVA : T.ASH;
    case 'rock':
    case 'ash':
    case 'slag':
      return T.ASH;
    default:
      return T.GRASS;
  }
}

/**
 * Decor of a look (step 4): a solo-like density noise picks thick ground, the tile's hash picks the kind. The heath's
 * birches and the wetlands' willows (`WOODS` in render/plants.ts dresses a tree by its land) stand where a boulder or a
 * dead tree would: solid for solid, so the ground anyone can walk is the same with them as before them.
 */
function decorOf(look: LandBiome, dens: number, h: number): number {
  switch (look) {
    case 'forest':
      return dens > 0.46 && h < 0.42 ? (h < 0.26 ? D.tree : D.pine) : h > 0.975 ? D.flower : h > 0.95 ? D.bush : 0;
    case 'thicket':
      return dens > 0.38 && h < 0.5 ? (h < 0.32 ? D.tree : D.bush) : h > 0.94 ? D.bush : 0;
    case 'woods':
      return dens > 0.56 && h < 0.36 ? (h < 0.24 ? D.tree : D.pine) : h > 0.97 ? D.flower : h > 0.955 ? D.bush : 0;
    case 'pinewood':
      return dens > 0.48 && h < 0.4 ? D.pine : h > 0.97 ? D.bush : 0;
    case 'meadow':
    case 'steppe':
      return dens > 0.74 && h < 0.2 ? D.tree : h > 0.975 ? D.flower : h > 0.962 ? D.bush : 0;
    case 'scrub':
      return dens > 0.6 && h < 0.22 ? D.bush : h > 0.985 ? D.rock : 0;
    case 'heath':
      return dens > 0.62 && h < 0.18 ? D.bush : h > 0.988 ? D.tree : h > 0.98 ? D.rock : h > 0.97 ? D.flower : 0;
    case 'moor':
      return dens > 0.7 && h < 0.12 ? (h < 0.04 ? D.tree : D.rock) : h > 0.975 ? D.bush : 0;
    case 'tundra':
      return dens > 0.7 && h < 0.12 ? D.snowpine : h > 0.98 ? D.rock : 0;
    case 'rock':
      return dens > 0.45 && h < 0.3 ? D.rock : 0;
    case 'snow':
      return dens > 0.6 && h < 0.25 ? (h < 0.15 ? D.snowpine : D.rock) : h > 0.985 ? D.crystal : 0;
    case 'frost':
      return dens > 0.52 && h < 0.3 ? D.snowpine : h > 0.985 ? D.crystal : 0;
    case 'marsh':
      return dens > 0.5 && h < 0.4 ? (h < 0.035 ? D.tree : h < 0.06 ? D.deadtree : D.reed) : h > 0.97 ? D.reed : 0;
    case 'reeds':
      return dens > 0.4 && h < 0.55 ? D.reed : h > 0.995 ? D.tree : h > 0.99 ? D.deadtree : 0;
    case 'bog':
      return dens > 0.55 && h < 0.3 ? (h < 0.05 ? D.tree : h < 0.12 ? D.deadtree : D.reed) : h > 0.97 ? D.reed : 0;
    case 'beach':
    case 'dunes':
      return h > 0.992 ? D.rock : h > 0.985 ? D.reed : 0;
    case 'saltflat':
      return h > 0.99 ? D.crystal : 0;
    case 'ash':
      return dens > 0.6 && h < 0.25 ? (h < 0.12 ? D.deadtree : D.rock) : h > 0.985 ? D.crystal : 0;
    case 'cinder':
      return dens > 0.55 && h < 0.22 ? D.rock : h > 0.975 ? D.crystal : 0;
    case 'slag':
      return dens > 0.42 && h < 0.3 ? D.rock : 0;
    default:
      return 0;
  }
}

/** Road bits of a tile (step 2): covered by a road, by a bridge crossing's road near it, by the ferry's, by another. */
const R_ANY = 1;
const R_BRIDGE = 2;
const R_FERRY = 4;
const R_OTHER = 8;

/** The bits one road segment (`code`, see ChunkCore.roads) gives tile (x, y), 0 when it lies beyond the road's width. */
function segBits(cc: ChunkCore, plan: RealmPlan, code: number, x: number, y: number): number {
  const ei = Math.floor(code / 65536);
  const s = code % 65536;
  const info = cc.edges[ei];
  const p = plan.core.edges[ei].points;
  if (segD2(x, y, p[s][0], p[s][1], p[s + 1][0], p[s + 1][1]) > info.hw2) return 0;
  const near = info.cross && Math.abs(x - info.crossX) <= CROSS_R && Math.abs(y - info.crossY) <= CROSS_R;
  return R_ANY | (near && info.cross === 'bridge' ? R_BRIDGE : near && info.cross === 'ferry' ? R_FERRY : R_OTHER);
}

/** Road bits of one tile: every segment reaching its chunk, OR-ed (order free). */
function roadBits(cc: ChunkCore, plan: RealmPlan, codes: readonly number[], x: number, y: number): number {
  let bits = 0;
  for (const code of codes) bits |= segBits(cc, plan, code, x, y);
  return bits;
}

/** Does a road lie on the tile (its paving hidden under a hub's yard or not)? */
const onRoad = (cc: ChunkCore, plan: RealmPlan, x: number, y: number): boolean => roadBits(cc, plan, cc.roads[Math.floor(y / CHUNK) * CN + Math.floor(x / CHUNK)], x, y) !== 0;

/** Road bits of a whole chunk: each segment walks only the tiles within its width (the same bits as roadBits). */
function chunkRoadBits(cc: ChunkCore, plan: RealmPlan, codes: readonly number[], x0: number, y0: number): Uint8Array {
  const out = new Uint8Array(CC);
  for (const code of codes) {
    const ei = Math.floor(code / 65536);
    const s = code % 65536;
    const p = plan.core.edges[ei].points;
    const r = Math.sqrt(cc.edges[ei].hw2) + 1;
    const i0 = Math.max(0, Math.floor(Math.min(p[s][0], p[s + 1][0]) - r) - x0);
    const i1 = Math.min(CHUNK - 1, Math.floor(Math.max(p[s][0], p[s + 1][0]) + r) - x0);
    const j0 = Math.max(0, Math.floor(Math.min(p[s][1], p[s + 1][1]) - r) - y0);
    const j1 = Math.min(CHUNK - 1, Math.floor(Math.max(p[s][1], p[s + 1][1]) + r) - y0);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) out[j * CHUNK + i] |= segBits(cc, plan, code, x0 + i, y0 + j);
  }
  return out;
}

/** A barrier field read bilinearly at a tile. */
function barAt(b: Float32Array, x: number, y: number): number {
  const fx = x / G;
  const fy = y / G;
  const i = Math.max(0, Math.min(GN - 2, Math.floor(fx)));
  const j = Math.max(0, Math.min(GN - 2, Math.floor(fy)));
  const tx = fx - i;
  const ty = fy - j;
  const k = j * GN + i;
  const p = b[k] + (b[k + 1] - b[k]) * tx;
  const q = b[k + GN] + (b[k + GN + 1] - b[k + GN]) * tx;
  return p + (q - p) * ty;
}

/** Inside a hub's safe square? (the stamp's ground, no wilds). */
function hubAt(cc: ChunkCore, x: number, y: number): HubStamp | null {
  for (const h of cc.hubs) if (Math.abs(x - h.x) < h.safe && Math.abs(y - h.y) < h.safe) return h;
  return null;
}

/** Inside a hub's wall (and the 2 tiles round it; a drawn town's `tame` ground)? The open ground between the wall and the safe square's edge is wild. */
function hubWallAt(cc: ChunkCore, x: number, y: number): boolean {
  for (const h of cc.hubs) {
    const dx = x - h.x;
    const dy = y - h.y;
    if (h.tame) {
      if (dx >= -h.safe && dy >= -h.safe && dx < h.safe && dy < h.safe && h.tame[(dy + h.safe) * 2 * h.safe + dx + h.safe]) return true;
      continue;
    }
    const r = h.wallR + 3;
    if (dx * dx + dy * dy < r * r) return true;
  }
  return false;
}

/** How far out a tile lies in a hub, as its wobbly wall reads it. */
const hubR = (h: HubStamp, dx: number, dy: number, x: number, y: number) => Math.sqrt(dx * dx + dy * dy) + 2.4 * (vnoise(x / 7, y / 7, h.seed) - 0.5);

/**
 * Does the house block of a hub's cell (cxh, cyh) stand? All of it or none: a block that a street, a road, water or
 * the hub's wall would cut is left out (a sliver of a house is no house), and so is one the capital's roll leaves as a gap. Pure:
 * read from the plan's static core, kept per cell.
 */
function houseStands(cc: ChunkCore, plan: RealmPlan, h: HubStamp, cxh: number, cyh: number): boolean {
  const key = cxh * 4099 + cyh;
  const had = h.blocks.get(key);
  if (had !== undefined) return had;
  const mx = cxh * h.cell + h.cell / 2 - 1024;
  const my = cyh * h.cell + h.cell / 2 - 1024;
  const mr = Math.sqrt(mx * mx + my * my);
  let ok = mr > h.innerR && mr < h.wallR - 3 && (!h.gaps || geoMix(h.seed, key) / 4294967296 < 0.62);
  for (let iy = 1; iy < h.cell - 3 && ok; iy++)
    for (let ix = 1; ix < h.cell - 2 && ok; ix++) {
      const dx = cxh * h.cell + ix - 1024;
      const dy = cyh * h.cell + iy - 1024;
      const x = h.x + dx;
      const y = h.y + dy;
      if (Math.abs(dx) <= h.gate + 1 || Math.abs(dy) <= h.gate + 1 || hubR(h, dx, dy, x, y) >= h.wallR) ok = false;
      else if (onRoad(cc, plan, x, y)) ok = false;
      else {
        const b = plan.geo.biomeAt(x, y);
        if (b === 'sea' || b === 'lake' || b === 'river') ok = false;
      }
    }
  h.blocks.set(key, ok);
  return ok;
}

/** A tile after steps 1-4: kind, look, decor. */
export interface BaseTile {
  tile: T;
  look: number;
  decor: number;
}

/**
 * Steps 1-4 on one tile from its pure inputs (the geography's biome code and deep hint, its district label): the
 * chunk and `realm2TileAt` both call it, so a chunk's tiles are the per-tile function's.
 */
function baseTile(cc: ChunkCore, plan: RealmPlan, bits: number, x: number, y: number, geoB: number, deep: boolean, label: number, out: BaseTile): void {
  const seed = cc.seed;
  const gb = GEO_BIOMES[geoB];
  const region = label > 0 ? cc.dRegion[label - 1] : -1;
  const look: LandBiome = gb === 'sea' || gb === 'lake' || gb === 'river' ? gb : plan.lands.landBiome(region, gb, x, y);
  const li = LOOK_INDEX[look];
  const n = vnoise(x / 9, y / 9, seed + 13);
  let t: T;
  // 1. the ground, water, barrier rock
  if (li === L_SEA) t = deep ? T.DEEP : T.WATER;
  else if (li === L_LAKE) t = deep ? T.DEEP : region >= 0 && cc.dFamily[label - 1] === 4 ? T.ICE : T.WATER;
  else if (li === L_RIVER) t = deep ? T.DEEP : T.WATER;
  else {
    t = groundOf(look, n, x, y, seed);
    // the rock's edge is read at a wandering point, so it never follows the grid (the owner's "no ruled lines")
    if (barAt(cc.barRaw, x, y) < BAR_SKIP) {
      const wx = x + BAR_WARP * (vnoise(x / 15, y / 15, seed + 43) + 0.5 * vnoise(x / 5, y / 5, seed + 45) - 0.75);
      const wy = y + BAR_WARP * (vnoise(x / 15, y / 15, seed + 44) + 0.5 * vnoise(x / 5, y / 5, seed + 46) - 0.75);
      if (barAt(cc.bar, wx, wy) < BAR_T + 0.22 * (vnoise(x / 6, y / 6, seed + 41) - 0.5)) t = T.WALL;
    }
  }
  const wet = t === T.WATER || t === T.DEEP || (t === T.ICE && li === L_LAKE);
  // 2. roads
  let road = false;
  if (bits) {
    road = true;
    if (!wet) t = T.ROAD;
    else if (bits & R_BRIDGE || li === L_LAKE) t = T.BRIDGE;
    else if (bits & R_FERRY && !(bits & R_OTHER)) {
      // the ferry: jetties from the banks, open water between
      let jetty = false;
      for (let d = 1; d <= JETTY && !jetty; d++)
        if (!plan.geo.waterAt(x + d, y) || !plan.geo.waterAt(x - d, y) || !plan.geo.waterAt(x, y + d) || !plan.geo.waterAt(x, y - d)) jetty = true;
      if (jetty) t = T.BRIDGE;
      else road = false;
    } else t = T.SAND; // a ford: the road's shallows (a spit at sea)
  }
  // 3. hub stamps
  const h = hubAt(cc, x, y);
  let decor = 0;
  if (h?.town) {
    // a drawn town: its grid, whatever the land and the roads say; its `own` ground is the land's, roads and all
    const cell = h.town.cell(x - h.x, y - h.y);
    if (cell >= CELL_EDGE && cell !== CELL_PROP) (t = T.GRASS), (decor = D.prop);
    else if (cell) {
      const laid = TOWN_TILE[h.town.ground(x - h.x, y - h.y)];
      if (!wet) t = laid;
      else if (laid !== T.WATER) t = T.BRIDGE; // (water the plan draws stays whatever water the land has there)
      if (cell === CELL_PROP) decor = D.prop;
    } else if (t === T.WALL) t = groundOf(look, n, x, y, seed);
  } else if (h) {
    const dx = x - h.x;
    const dy = y - h.y;
    const r = hubR(h, dx, dy, x, y);
    const gate = (dx <= h.gate && dx >= -h.gate) || (dy <= h.gate && dy >= -h.gate);
    if (r < h.wallR) {
      t = wet ? T.BRIDGE : T.FLOOR;
      // blocks of houses round the yard, off the main streets
      const ux = dx + 1024;
      const uy = dy + 1024;
      const cxh = Math.floor(ux / h.cell);
      const cyh = Math.floor(uy / h.cell);
      const ix = ux - cxh * h.cell;
      const iy = uy - cyh * h.cell;
      if (!wet && !road && ix >= 1 && ix < h.cell - 2 && iy >= 1 && iy < h.cell - 3 && houseStands(cc, plan, h, cxh, cyh)) t = T.WALL;
    } else if (r < h.wallR + 1.3) {
      if (!wet && !gate && !road) t = T.WALL;
    } else if (t === T.WALL && !road) t = groundOf(look, n, x, y, seed); // no barrier rock on a hub's ground
  }
  // 4. decor on open wild ground
  else if (!road && (t === T.GRASS || t === T.DARKGRASS || t === T.SWAMP || t === T.SAND || t === T.ASH || t === T.SNOW))
    decor = decorOf(look, vnoise(x / 7, y / 7, seed + 300) * 0.65 + vnoise(x / 3, y / 3, seed + 301) * 0.35, hash2(x, y, seed + 5));
  out.tile = t;
  out.look = li;
  out.decor = decor;
}

/** Steps 1-4 of one tile, tile by tile (slow: for tests of the border rule and spot checks). */
export function realm2TileAt(plan: RealmPlan, x: number, y: number): BaseTile {
  const cc = chunkCore(plan);
  const cx = Math.floor(x / CHUNK);
  const cy = Math.floor(y / CHUNK);
  const codes = cx >= 0 && cy >= 0 && cx < CN && cy < CN ? cc.roads[cy * CN + cx] : [];
  const out: BaseTile = { tile: T.DEEP, look: 0, decor: 0 };
  const b = plan.geo.biomeAt(x, y) as GeoBiome;
  baseTile(cc, plan, roadBits(cc, plan, codes, x, y), x, y, GEO_BIOMES.indexOf(b), plan.geo.deepAt(x, y), plan.districtAt(x, y) + 1, out);
  return out;
}

// ---------------------------------------------------------------------------------------------------------- steps 5-6
const DX4 = [1, -1, 0, 0];
const DY4 = [0, 0, 1, -1];

function walk(tiles: Uint8Array, solid: Uint8Array, k: number): boolean {
  const t = tiles[k];
  return !solid[k] && t !== T.WATER && t !== T.DEEP && t !== T.WALL && t !== T.LAVA;
}

/** Step 5: flood from the border portals and the roads; clear decor (2+ tiles in) to join what can be joined. */
function repair(tiles: Uint8Array, solid: Uint8Array, decor: Uint8Array, roads: Uint8Array): Uint8Array {
  const reach = new Uint8Array(CC);
  const q = new Int32Array(CC);
  let qh = 0;
  let qt = 0;
  const flood = () => {
    while (qh < qt) {
      const k = q[qh++];
      const i = k % CHUNK;
      const j = (k / CHUNK) | 0;
      for (let d = 0; d < 4; d++) {
        const ii = i + DX4[d];
        const jj = j + DY4[d];
        if (ii < 0 || jj < 0 || ii >= CHUNK || jj >= CHUNK) continue;
        const v = jj * CHUNK + ii;
        if (reach[v] || !walk(tiles, solid, v)) continue;
        reach[v] = 1;
        q[qt++] = v;
      }
    }
  };
  for (let k = 0; k < CC; k++) {
    const i = k % CHUNK;
    const j = (k / CHUNK) | 0;
    const edge = i === 0 || j === 0 || i === CHUNK - 1 || j === CHUNK - 1;
    if ((edge || roads[k]) && walk(tiles, solid, k)) {
      reach[k] = 1;
      q[qt++] = k;
    }
  }
  flood();
  // 0-1 search from the reached ground: walkable steps cost 0, clearable decor (2+ tiles inside) 1
  const clearable = (k: number) => {
    const i = k % CHUNK;
    const j = (k / CHUNK) | 0;
    if (i < BORDER_RING || j < BORDER_RING || i >= CHUNK - BORDER_RING || j >= CHUNK - BORDER_RING) return false;
    const t = tiles[k];
    return solid[k] === 1 && DECOR_SOLID[decor[k]] && decor[k] !== D.prop && t !== T.WATER && t !== T.DEEP && t !== T.WALL && t !== T.LAVA;
  };
  let pending = false;
  for (let k = 0; k < CC && !pending; k++) if (!reach[k] && walk(tiles, solid, k)) pending = true;
  if (!pending) return reach;
  const dist = new Int32Array(CC).fill(-1);
  const par = new Int32Array(CC).fill(-1);
  const dq = new Int32Array(CC * 2);
  let head = CC;
  let tail = CC;
  for (let k = 0; k < CC; k++) if (reach[k]) ((dist[k] = 0), (dq[tail++] = k));
  while (head < tail) {
    const u = dq[head++];
    const i = u % CHUNK;
    const j = (u / CHUNK) | 0;
    for (let d = 0; d < 4; d++) {
      const ii = i + DX4[d];
      const jj = j + DY4[d];
      if (ii < 0 || jj < 0 || ii >= CHUNK || jj >= CHUNK) continue;
      const v = jj * CHUNK + ii;
      const w = walk(tiles, solid, v) ? 0 : clearable(v) ? 1 : -1;
      if (w < 0) continue;
      const nd = dist[u] + w;
      if (dist[v] >= 0 && dist[v] <= nd) continue;
      dist[v] = nd;
      par[v] = u;
      if (w === 0) dq[--head] = v;
      else dq[tail++] = v;
    }
  }
  for (let k = 0; k < CC; k++) {
    if (reach[k] || !walk(tiles, solid, k) || dist[k] < 0) continue;
    for (let v = k; v >= 0 && !reach[v]; v = par[v])
      if (solid[v]) {
        solid[v] = 0;
        decor[v] = 0;
      }
    reach[k] = 1;
    qh = 0;
    qt = 0;
    q[qt++] = k;
    for (let v = par[k]; v >= 0 && !reach[v]; v = par[v]) ((reach[v] = 1), (q[qt++] = v));
    flood();
  }
  return reach;
}

/** The skill a look favours (map2 §2.9): forests logging and herbs, ash and ridges mining, fens and coasts fishing. */
function skillOf(look: LandBiome, h: number): 'logging' | 'mining' | 'herbalism' {
  let lg = 0.45;
  let mn = 0.35;
  switch (look) {
    case 'forest':
    case 'woods':
    case 'thicket':
    case 'pinewood':
      lg = 0.68;
      mn = 0.14;
      break;
    case 'rock':
    case 'ash':
    case 'cinder':
    case 'slag':
      lg = 0.12;
      mn = 0.72;
      break;
    case 'marsh':
    case 'bog':
    case 'reeds':
      lg = 0.3;
      mn = 0.15;
      break;
    case 'snow':
    case 'frost':
    case 'tundra':
      lg = 0.4;
      mn = 0.42;
      break;
    case 'beach':
    case 'dunes':
    case 'saltflat':
      lg = 0.12;
      mn = 0.5;
      break;
  }
  return h < lg ? 'logging' : h < lg + mn ? 'mining' : 'herbalism';
}

/** A band's node tier (today's tiers: T1 1-14, T2 13-28, T3 27-44, T4 43-62). */
export function bandTier(lo: number): number {
  return tierOfBand(lo);
}

const DEF_BY: Map<string, GatherNodeDef> = new Map(NODE_DEFS.map((d) => [`${d.skill}:${d.tier}`, d]));
/** Fishing nodes per shallow shore tile next to reached ground. */
const FISH_RATE = 0.05;

/**
 * Step 6: gathering nodes on the chunk's own stream. Land nodes: a want drawn from the district rates summed over the
 * open wild ground (`area`), tiles drawn by rate; fishing: from the reached shore.
 */
function placeNodes(cc: ChunkCore, c: RealmChunk, reach: Uint8Array, roads: Uint8Array, area: Uint8Array): void {
  const r = new RNG(geoMix(geoMix(cc.seed, c.id), 6));
  const { tiles, solid, look, decor, district } = c;
  const taken = new Uint8Array(CC);
  const lo = BORDER_RING;
  const hi = CHUNK - BORDER_RING;
  let sum = 0;
  let wmax = 0;
  let shore = 0;
  for (let k = 0; k < CC; k++) {
    if (area[k]) {
      const w = cc.dNodeRate[district[k] - 1];
      sum += w;
      if (w > wmax) wmax = w;
    } else if (tiles[k] === T.WATER && district[k] && cc.dNodeRate[district[k] - 1] > 0) {
      const i = k % CHUNK;
      const j = (k / CHUNK) | 0;
      for (let d = 0; d < 4; d++) {
        const ii = i + DX4[d];
        const jj = j + DY4[d];
        if (ii >= 0 && jj >= 0 && ii < CHUNK && jj < CHUNK && reach[jj * CHUNK + ii]) {
          shore++;
          break;
        }
      }
    }
  }
  const x0 = c.cx * CHUNK;
  const y0 = c.cy * CHUNK;
  const add = (def: GatherNodeDef, i: number, j: number) => {
    const k = j * CHUNK + i;
    c.nodes.push({ idx: c.id * 256 + c.nodes.length, def, x: x0 + i, y: y0 + j, charges: r.int(def.charges[0], def.charges[1]), respawnAt: 0, users: 0 });
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) taken[(j + dj) * CHUNK + i + di] = 1;
    decor[k] = 0;
    solid[k] = def.skill === 'logging' || def.skill === 'mining' ? 1 : 0;
  };
  // land nodes: trees, veins and herbs by the ground's look, tier by the district's band
  const wantLand = Math.floor(sum / 100 + r.next());
  for (let n = 0, placed = 0; wmax > 0 && n < wantLand * 12 && placed < wantLand && c.nodes.length < 255; n++) {
    const i = r.int(lo, hi - 1);
    const j = r.int(lo, hi - 1);
    const k = j * CHUNK + i;
    const roll = r.next();
    const pick = r.next();
    const lowTier = r.next() < 0.25;
    const early = r.next() < EARLY_HERB;
    if (!area[k] || taken[k] || roads[k] || pick * wmax >= cc.dNodeRate[district[k] - 1]) continue;
    const t = tiles[k];
    if (t === T.ROAD || t === T.BRIDGE || t === T.FLOOR || t === T.ICE) continue;
    const band = cc.dBand[district[k] - 1];
    const top = bandTier(band[0]);
    let tier = Math.max(1, top - (lowTier ? 1 : 0));
    const skill = skillOf(LOOKS[look[k]], roll);
    if (skill !== 'herbalism') {
      // a solid node stands in open ground only, so it never closes a way
      let ok = true;
      for (let dj = -1; dj <= 1 && ok; dj++) for (let di = -1; di <= 1; di++) if (!walk(tiles, solid, (j + dj) * CHUNK + i + di)) ok = false;
      if (!ok) continue;
    } else {
      // the family's own herb (dawnpetal, mirewort, emberthistle, rimebell) one tier early now and then (map2 §2.9)
      const fam = cc.dFamily[district[k] - 1];
      if (early && fam === top + 1) tier = fam;
    }
    const def = DEF_BY.get(`${skill}:${tier}`);
    if (!def) continue;
    add(def, i, j);
    placed++;
  }
  // fishing from a reached bank
  const wantFish = Math.floor(shore * FISH_RATE + r.next());
  for (let n = 0, placed = 0; n < wantFish * 12 && placed < wantFish && c.nodes.length < 255; n++) {
    const i = r.int(lo, hi - 1);
    const j = r.int(lo, hi - 1);
    const k = j * CHUNK + i;
    const lowTier = r.next() < 0.25;
    const lab = district[k];
    if (!lab || taken[k] || roads[k] || tiles[k] !== T.WATER || cc.dNodeRate[lab - 1] <= 0 || hubWallAt(cc, x0 + i, y0 + j)) continue;
    let bank = false;
    for (let d = 0; d < 4; d++) if (reach[(j + DY4[d]) * CHUNK + i + DX4[d]]) bank = true;
    if (!bank) continue;
    const def = DEF_BY.get(`fishing:${Math.max(1, bandTier(cc.dBand[lab - 1][0]) - (lowTier ? 1 : 0))}`);
    if (!def) continue;
    add(def, i, j);
    placed++;
  }
}

// ---------------------------------------------------------------------------------------------------------- the chunk
/** Generate chunk (cx, cy) of a realm2 plan: steps 1-6, then R1.3's content steps 7-16 (see the file header). Pure: same core, same bytes. */
export function realm2Chunk(plan: RealmPlan, cx: number, cy: number): RealmChunk {
  if (cx < 0 || cy < 0 || cx >= CN || cy >= CN) throw new Error(`no chunk ${cx},${cy}`);
  const cc = chunkCore(plan);
  const id = cy * CN + cx;
  const district = chunkLabels(plan, cx, cy);
  const geo = plan.geo.chunkFields(cx, cy);
  const tiles = new Uint8Array(CC);
  const solid = new Uint8Array(CC);
  const look = new Uint8Array(CC);
  const decor = new Uint8Array(CC);
  const codes = cc.roads[id];
  const x0 = cx * CHUNK;
  const y0 = cy * CHUNK;
  const bits = chunkRoadBits(cc, plan, codes, x0, y0);
  const bt: BaseTile = { tile: T.DEEP, look: 0, decor: 0 };
  for (let j = 0; j < CHUNK; j++)
    for (let i = 0; i < CHUNK; i++) {
      const k = j * CHUNK + i;
      baseTile(cc, plan, bits[k], x0 + i, y0 + j, geo.biome[k], geo.deep[k] === 1, district[k], bt);
      tiles[k] = bt.tile;
      look[k] = bt.look;
      decor[k] = bt.decor;
      solid[k] = DECOR_SOLID[bt.decor] ? 1 : 0;
    }
  const chunk: RealmChunk = {
    cx,
    cy,
    id,
    tiles,
    solid,
    look,
    decor,
    district: district.slice(),
    nodes: [],
    spawners: [],
    warrens: [],
    camps: [],
    sites: [],
  };
  const reach = repair(tiles, solid, decor, bits);
  // the open wild ground nodes and haunts count on: reached, walkable, in a district, outside every hub's wall (the
  // ground round a wall, inside the hub's safe square, takes nodes and warrens; haunts keep out of the safe square)
  const area = new Uint8Array(CC);
  for (let k = 0; k < CC; k++) if (reach[k] && district[k] && walk(tiles, solid, k) && !hubWallAt(cc, x0 + (k % CHUNK), y0 + ((k / CHUNK) | 0))) area[k] = 1;
  placeNodes(cc, chunk, reach, bits, area);
  for (let k = 0; k < CC; k++) if (area[k] && !walk(tiles, solid, k)) area[k] = 0;
  const ctx = { plan, seed: cc.seed, c: chunk, reach, roads: bits, area, tileAt: (x: number, y: number) => realm2TileAt(plan, x, y), onRoad: (x: number, y: number) => x >= 0 && y >= 0 && x < CN * CHUNK && y < CN * CHUNK && onRoad(cc, plan, x, y) };
  placeContent(ctx);
  placeFirstHaunts(ctx);
  clearVerges(ctx);
  placeWildHaunts(ctx);
  stampCroft(ctx);
  stampFirstLands(ctx);
  settleWalks(ctx);
  return chunk;
}

/** Is a chunk tile walkable (the same rule as World.walkable)? */
export function chunkWalkable(c: RealmChunk, i: number, j: number): boolean {
  return walk(c.tiles, c.solid, j * CHUNK + i);
}

/** FNV-1a over a chunk's bytes and nodes (goldens, determinism, the S2 client/server check). */
export function chunkHash(c: RealmChunk): string {
  let h = 0x811c9dc5;
  const add = (v: number) => {
    h = Math.imul(h ^ (v & 0xff), 16777619) >>> 0;
  };
  for (const arr of [c.tiles, c.solid, c.look, c.decor, c.district]) for (let k = 0; k < arr.length; k++) add(arr[k]);
  for (const n of c.nodes) {
    for (const ch of n.def.id) add(ch.charCodeAt(0));
    add(n.x & 255);
    add(n.x >> 8);
    add(n.y & 255);
    add(n.y >> 8);
    add(n.charges);
    add(n.idx & 255);
    add((n.idx >> 8) & 255);
  }
  return h.toString(16).padStart(8, '0');
}
