// Realm 2.0, Map 2.0 R1.1c (docs/design/map2.md §2, §4.1, §5 L2, §8): the macro plan, wired onto the geography
// (geo.ts, R1.1a) and the lands found in it (lands.ts, R1.1b). Nothing here draws the world: the ground, the lands,
// their districts, hubs, crossings and pockets all come from those two passes; this file adds what the realm runs on:
//  - the public lookups population2 and the chunk pass (R1.2) ask per tile: `regionAt`, `districtAt`, `bandAt`,
//    `familyAt`, `safeAt`, the geography (`elevationAt`, `waterAt`, `biomeAt`...), `chunkOf`, `cellAt`;
//  - the L2 route graph (hubs, crossings, district centres, pockets, beacon sites) and its roads. A road is an A* over
//    the 8-tile geography grid, kept to its own land: it may leave it only within ZONE nodes of a crossing at one of its
//    ends (so roads cross barriers, and land borders, only at the lands' crossings), meets a river only at a crossing
//    or where the river runs narrow enough to ford, never climbs a step steeper than SLOPE_CAP, and prefers valley
//    floors, river banks and the low saddles of passes (relative height costs, banks are cheap, a slow seeded cost
//    field bends it through open ground). The grid path is rounded off (corner cutting) and given a small seeded
//    wander, so no road runs ruler-straight. Travel costs come from road length, climb and fords;
//  - bands: each district's authored band in its land's road order (lands.ts orders districts by ground cost from the
//    land's entry): no radial term anywhere;
//  - realm state: woven lands, built works, lit beacons (saved by the realm, not here).
// The static part (geography, lands, roads: one build per seed and genVersion) is memoised in-process
// (`realm2Core`, `warmRealm2`): every `RealmPlan` over the same seed shares it and only carries its own state.
// Pure and deterministic: the same seed gives the same plan in Node and every browser. **Exact maths only**: integer
// hashing (Math.imul, shifts), + - * /, Math.floor, Math.round, Math.sqrt, Math.abs, min/max; no sin, cos, hypot,
// pow, exp or log (a test scans this file). The solo game never builds a plan.
import {
  HUB_KIT,
  REALM2_BEACONS,
  REALM2_CELL,
  REALM2_CELLS,
  REALM2_CROSSINGS,
  REALM2_HUBS,
  REALM2_REGIONS,
  REALM2_SIZE,
  REALM2_WORKS,
  type CrossingDef,
  type Family,
  type HubKind,
  type RegionId,
  type RegionRole,
  type ResidentDef,
  type RouteKind,
  type WorkDef,
} from '../../data/realm2';
import type { RealmConfig } from '../realm';
import type { Band } from '../worldlike';
import { geoMix, RealmGeo, type GeoBiome, type GeoCourse, type GeoLake, type GeoRange, type GeoRiver, type GeoWater } from './geo';
import { REALM2_TOPOLOGY, realm2Lands, sketchRegion, RealmLands, type LandBiome, type SketchFeature } from './lands';
import { FIRST_HAUNTS } from '../../data/firstlands';
import { FIRST_HUB, STAIR_POCKET, firstWild, stairWild, type Wild } from './firsthaunts';
import { insideTown, joinRoads, townOf, type Town } from './town';

/** What the plan needs of a realm config (server-s1 §10: `{ plan: 'realm2', mapW: 2048, mapH: 2048, chunk: 64 }`). */
export type PlanConfig = Pick<RealmConfig, 'seed' | 'mapW' | 'mapH' | 'chunk' | 'genVersion'>;

/** The generation this file builds (map2 §4.1: a terrain change after launch bumps it, with a relocation rule). */
export const REALM2_GEN_VERSION = 1;
/** Walking speed in tiles per second (map2 §2.1), the default for `travelTime`. */
export const WALK_SPEED = 4.4;
/** No band: open sea. */
export const NO_BAND: Band = Object.freeze([0, 0]) as unknown as Band;

export type Water = GeoWater;
export type Biome = LandBiome;

const C = REALM2_CELL;
const N = REALM2_CELLS;
const S = REALM2_SIZE;
const LN = REALM2_REGIONS.length;
/** The geography grid (geo.ts): a node every G tiles. */
const G = 8;
const GN = S / G + 1;
const GNN = GN * GN;
const DI = [1, -1, 0, 0, 1, 1, -1, -1];
const DJ = [0, 0, 1, -1, 1, -1, 1, -1];
const DL = [G, G, G, G, G * 1.4142135623730951, G * 1.4142135623730951, G * 1.4142135623730951, G * 1.4142135623730951];

// ---------------------------------------------------------------------------------------------------------- roads
/** Nodes (Chebyshev) round a crossing where a road may use any land the crossing joins, and the water it spans. */
const ZONE = 3;
/** A river narrower than this (half-width, tiles) may be forded; a wider one only at a crossing. */
export const FORD_W = 4.5;
/** Water within this many tiles of a river's edge marks a node as river (no 8-step can jump a river). */
const RIVER_REACH = 6;
/** River banks: nodes within this many tiles beyond the river mask are cheap to walk (a road along a river). */
const BANK_REACH = 18;
/**
 * The steepest grid step a road takes (height per tile; steps between land nodes: p50 0.0009, p90 0.0054, p99 0.0147):
 * roads never climb the steepest hundredth of the ground; most stay far under it (the slope cost).
 */
export const SLOPE_CAP = 0.015;
/** Route nodes (district centres, beacon sites) stand where no step to a neighbour is steeper than this. */
const STAND_SLOPE = 0.0075;
/** Step cost per tile: 1 + noise + (slope / S_REF)² x SLOPE_W + relative height x VALLEY_W + near a border - bank. */
const S_REF = 0.004;
const SLOPE_W = 3;
const NOISE_W = 0.8;
const VALLEY_W = 9;
const BANK_BONUS = 0.2;
const BORDER_W = [2.5, 1.2, 0.5];
/** Each step in a river's bed or on its edge (on top of the ford), so a road fords straight over, never wades along. */
const WADE_W = 4;
/** One-off cost of a ford (tiles), so roads ford rarely. */
const FORD_COST = 70;
/** Inside a pocket's disc a road costs this much more per tile (trails to the pocket end at its centre). */
const POCKET_W = 3;
/** On a node another road already takes, the step costs this share (roads join and share their way). */
const REUSE = 0.45;
/** The A* heuristic's weight: under the cheapest step factor (REUSE x (1 - BANK_BONUS)), so it stays admissible. */
const H_W = 0.36;
/** The road's wander: a displacement field of the ground, octaves of (amplitude tiles, feature size tiles). */
const WANDER: readonly (readonly [number, number])[] = [
  [6, 70],
  [3.2, 26],
  [1.4, 12],
];
/**
 * ...and a sway: each axis swings from side to side as the other runs (SWAY tiles, a swing every SWAY_L tiles, the two
 * periods apart so diagonals never cancel out, their phases drifting slowly), so a road running any way keeps turning
 * a little: none stays within a tile of a straight line for long.
 */
const SWAY = 1.6;
const SWAY_L = [34, 23];
/** Travel cost (tiles of flat road) per unit of height climbed / descended, per ford, per ferry boarding. */
const CLIMB_UP = 600;
const CLIMB_DOWN = 200;
const FORD_TIME = 12;
const FERRY_TIME = 90;

/** 32-bit integer mix (exact on every engine). */
export function mix(a: number, b: number): number {
  return geoMix(a, b);
}

const hash01 = (i: number, j: number, s: number) => geoMix(geoMix(i * 374761393 + s, j * 668265263), 1442695041) / 4294967296;
/** A smooth wave between -1 and 1 with period 1 (smoothstep half-swings). */
function swing(u: number): number {
  let t = u - Math.floor(u);
  t = t < 0.5 ? 2 * t : 2 - 2 * t;
  return 2 * t * t * (3 - 2 * t) - 1;
}

/** 0..1 value noise on a unit lattice (smoothstep between corners). */
function vnoise(x: number, y: number, s: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const tx = x - i;
  const ty = y - j;
  const ux = tx * tx * (3 - 2 * tx);
  const uy = ty * ty * (3 - 2 * ty);
  const a = hash01(i, j, s) + (hash01(i + 1, j, s) - hash01(i, j, s)) * ux;
  const b = hash01(i, j + 1, s) + (hash01(i + 1, j + 1, s) - hash01(i, j + 1, s)) * ux;
  return a + (b - a) * uy;
}

class Heap {
  private k = new Float64Array(1 << 12);
  private v = new Int32Array(1 << 12);
  size = 0;
  clear(): void {
    this.size = 0;
  }
  push(key: number, val: number): void {
    if (this.size === this.k.length) {
      const k = new Float64Array(this.size * 2);
      const v = new Int32Array(this.size * 2);
      k.set(this.k);
      v.set(this.v);
      this.k = k;
      this.v = v;
    }
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.k[p] < key || (this.k[p] === key && this.v[p] <= val)) break;
      this.k[i] = this.k[p];
      this.v[i] = this.v[p];
      i = p;
    }
    this.k[i] = key;
    this.v[i] = val;
  }
  pop(): number {
    const top = this.v[0];
    const n = --this.size;
    const key = this.k[n];
    const val = this.v[n];
    let i = 0;
    for (;;) {
      const l = 2 * i + 1;
      if (l >= n) break;
      let m = l;
      if (l + 1 < n && (this.k[l + 1] < this.k[l] || (this.k[l + 1] === this.k[l] && this.v[l + 1] < this.v[l]))) m = l + 1;
      if (this.k[m] > key || (this.k[m] === key && this.v[m] >= val)) break;
      this.k[i] = this.k[m];
      this.v[i] = this.v[m];
      i = m;
    }
    this.k[i] = key;
    this.v[i] = val;
    return top;
  }
}

// ---------------------------------------------------------------------------------------------------------- types
export interface RegionInfo {
  index: number;
  id: RegionId;
  name: string;
  family: Family;
  band: Band;
  role: RegionRole;
  woven: boolean;
  /** Opening order (map2 §2.7): 0 woven at launch, n the n-th to open; sealed lands carry their seal's order 0. */
  order: number;
  notBefore: number;
  thresholds: readonly string[];
  hubs: readonly string[];
  /** Lands reached over a land border or a crossing. */
  neighbours: readonly RegionId[];
  /** Its districts' indices, road order first, then pockets. */
  districts: readonly number[];
}

export interface DistrictInfo {
  index: number;
  /** `<region><n>` in road order (A1 by the entry), or the pocket's id. */
  id: string;
  region: number;
  band: Band;
  /** Its place in its land's road order (0 by the entry); pockets: -1. */
  order: number;
  pocket: boolean;
  name?: string;
  /** A dry tile inside the district near its middle (a pocket: its disc's middle, or the dry ground nearest it): its route node. */
  centre: readonly [number, number];
  /** Area in tiles (grid estimate; a pocket's disc). */
  areaTiles: number;
}

export interface HubInfo {
  id: string;
  name: string;
  kind: HubKind;
  start: boolean;
  x: number;
  y: number;
  region: number;
  district: number;
  band: Band;
  stations: readonly string[];
  /** Half the stamp: the safe square is |dx|, |dy| < safe (a town with a plan: see its `safe`). */
  safe: number;
  woven: boolean;
  musterX: number;
  musterY: number;
  residents: readonly ResidentDef[];
  donation?: string;
}

export type RouteNodeKind = 'hub' | 'crossing' | 'district' | 'pocket' | 'beacon';

export interface RouteNode {
  index: number;
  id: string;
  kind: RouteNodeKind;
  x: number;
  y: number;
  /** Its land (-1 for a crossing, see `joins`). */
  region: number;
  /** A crossing's lands. */
  joins: readonly number[];
  /** Its district's band; null for a crossing. */
  band: Band | null;
  open: boolean;
}

/** Where a road fords a river away from any crossing. */
export interface RoadFord {
  x: number;
  y: number;
  /** The river's half-width there (tiles, under FORD_W). */
  width: number;
}

export interface RouteEdge {
  index: number;
  /** Node ids. */
  a: string;
  b: string;
  ai: number;
  bi: number;
  kind: RouteKind;
  /** Road length in tiles. */
  len: number;
  /** Travel cost in tiles of flat road: length, plus the climb, fords and a ferry's boarding. */
  cost: number;
  /** The band faced on it: the higher end's, or the crossing's guard. */
  band: Band;
  /** A dangerous shortcut (map2 §2.5). */
  shortcut: boolean;
  /** The crossing at one end, if exactly one end is a crossing (a crossing-to-crossing road carries none). */
  crossing?: string;
  open: boolean;
  /** The road from a to b, whole tiles. */
  points: readonly (readonly [number, number])[];
  /** Distance from `a` at each point. */
  cum: readonly number[];
  /** Rivers forded on the way (not counting the crossings at its ends). */
  fords: readonly RoadFord[];
  /**
   * 0: laid under every rule; > 0: the rules it had to bend: 1 no slope cap at the crest of a pass (within its crossing's
   * zone), 2 a wide river forded, 3 slopes to 1.5 times the cap, 4 a featureless border to a neighbouring land, 5 anything.
   */
  relax: number;
}

/** One edge of a route, walked from `from` to `to`. */
export interface RouteLeg {
  edge: RouteEdge;
  from: string;
  to: string;
  len: number;
  /** Travel cost (tiles of flat road). */
  cost: number;
  kind: RouteKind;
  /** Walked b -> a. */
  reversed: boolean;
}

export interface BeaconInfo {
  id: string;
  name: string;
  x: number;
  y: number;
  region: number;
  after: string | null;
  /** A root of the line right now. */
  root: boolean;
  lit: boolean;
  /** Lit and chained to a lit root. */
  linked: boolean;
}

export interface WorkInfo {
  def: WorkDef;
  built: boolean;
  /** It can take goods now. */
  available: boolean;
}

/** A generation chunk (64 x 64 tiles) as the world has it. */
export interface CellInfo {
  /** 'sea': no land in it; 'barrier': a barrier border (river, ridge, cliff or chasm between lands) runs through it. */
  kind: 'land' | 'sea' | 'barrier';
  barrier: '' | 'river' | 'ridge' | 'cliff' | 'chasm';
  /** The land holding most of it (-1 at sea). */
  region: number;
  /** That land's letter, '~' at sea. */
  ch: string;
}

/** What a cold build cost (milliseconds) and whether this plan found it cached. */
export interface PlanTimings {
  geoMs: number;
  landsMs: number;
  roadsMs: number;
  totalMs: number;
  cached: boolean;
  /** Of roadsMs: leading the roads through the towns' gates (town.ts), and the roads that found no gate ("a -> b"). */
  joinMs: number;
  unjoined: readonly string[];
}

// ---------------------------------------------------------------------------------------------------------- the core
/** The feature between two lands (REALM2_TOPOLOGY), 'apart' when the sketch never lets them meet. */
const PAIR_FEATURE: (SketchFeature | 'apart')[] = new Array(LN * LN).fill('apart');
const REGION_INDEX = new Map<string, number>(REALM2_REGIONS.map((r, i) => [r.id, i]));
for (const t of REALM2_TOPOLOGY) {
  const a = REGION_INDEX.get(t.a)!;
  const b = REGION_INDEX.get(t.b)!;
  PAIR_FEATURE[a * LN + b] = PAIR_FEATURE[b * LN + a] = t.feature;
}
const BARRIER_NAME: Record<SketchFeature, CellInfo['barrier']> = { none: '', river: 'river', crest: 'ridge', cliff: 'cliff', gorge: 'chasm' };

interface Zone {
  node: number;
  /** Bit per land the crossing joins. */
  joins: number;
}

interface CrossingRt {
  def: CrossingDef;
  node: number;
  joins: number[];
  x: number;
  y: number;
  /** One foot per land joined: the nearest dry node of that land. */
  feet: number[];
}

/** The static plan of one seed and genVersion: built once, shared by every RealmPlan over it. */
export class RealmCore {
  readonly seed: number;
  readonly genVersion: number;
  readonly geo: RealmGeo;
  readonly lands: RealmLands;
  readonly timings: PlanTimings;
  readonly regions: RegionInfo[] = [];
  readonly districts: DistrictInfo[] = [];
  readonly hubs: HubInfo[] = [];
  readonly nodes: RouteNode[] = [];
  readonly edges: RouteEdge[] = [];
  readonly adj: number[][] = [];
  readonly nodeIndex = new Map<string, number>();
  readonly crossings: CrossingRt[] = [];
  /** Pocket discs (district index, centre, radius²). */
  readonly pockets: { d: number; x: number; y: number; r2: number }[] = [];
  /** Per grid node: the district every tile lookup in its square returns, -1 when it must be asked tile by tile. */
  readonly uniform = new Int16Array(GNN);
  /** Per generation chunk. */
  readonly cells: CellInfo[] = [];
  /** Roads per rule bent (index = relax level). */
  readonly relaxed = [0, 0, 0, 0, 0, 0];

  // road grid fields
  private readonly ln: Int8Array;
  private readonly el: Float64Array;
  private readonly pass = new Uint8Array(GNN);
  private readonly rw = new Float32Array(GNN);
  private readonly bank = new Uint8Array(GNN);
  private readonly lakeN = new Uint8Array(GNN);
  private readonly rel = new Float32Array(GNN);
  private readonly nz = new Float32Array(GNN);
  private readonly bord = new Int8Array(GNN);
  /** Nodes a road already runs over: later roads take them cheaply, so roads meet and share their way. */
  private readonly used = new Uint8Array(GNN);
  /** Nodes inside a pocket's disc (dangerous ground a road keeps out of). */
  private readonly pocketN = new Uint8Array(GNN);
  // A* scratch
  private readonly gS = new Float64Array(GNN).fill(Infinity);
  private readonly prev = new Int32Array(GNN).fill(-1);
  private readonly closed = new Uint8Array(GNN);
  private readonly touched: number[] = [];
  private readonly heap = new Heap();

  /** `told`: hears how far the build is (0..1), a few times on the way. */
  constructor(seed: number, genVersion: number, told?: (done: number) => void) {
    if (genVersion !== REALM2_GEN_VERSION) throw new Error(`realm2 genVersion ${genVersion} is not built by this code (${REALM2_GEN_VERSION})`);
    const t0 = performance.now();
    this.seed = seed >>> 0;
    this.genVersion = genVersion;
    this.lands = realm2Lands(this.seed, undefined, told && ((k) => told(0.8 * k)));
    this.geo = this.lands.geo;
    const t1 = performance.now();
    this.ln = this.lands.landNode;
    this.el = this.geo.grid.elevation;
    this.buildRegions();
    this.buildDistricts();
    this.buildUniform();
    this.buildHubs();
    told?.(0.88);
    this.roadFields();
    told?.(0.94);
    this.buildRoutes();
    const tj = performance.now();
    const unjoined = joinRoads(this);
    const joinMs = performance.now() - tj;
    this.buildCells();
    const t2 = performance.now();
    const fresh = t1 - t0 > 50;
    this.timings = {
      geoMs: fresh ? this.geo.buildMs : 0,
      landsMs: fresh ? this.lands.buildMs : 0,
      roadsMs: t2 - t1,
      totalMs: t2 - t0,
      cached: false,
      joinMs,
      unjoined,
    };
  }

  // ------------------------------------------------------------------------------------------------ lands, districts
  private buildRegions(): void {
    const sites = this.lands.lands();
    REALM2_REGIONS.forEach((def, i) => {
      // lands over a border now; lands over a crossing join in buildRoutes
      const neigh = new Set<RegionId>(sites[i].neighbours);
      this.regions.push({
        index: i,
        id: def.id,
        name: def.name,
        family: def.family,
        band: def.band,
        role: def.role,
        woven: false,
        order: def.seal?.order ?? 0,
        notBefore: def.seal?.notBefore ?? 0,
        thresholds: def.seal?.thresholds ?? [],
        hubs: [],
        neighbours: [...neigh].sort(),
        districts: [],
      });
    });
  }

  private near(k: number, x: number, y: number): number {
    const dx = (k % GN) * G - x;
    const dy = ((k / GN) | 0) * G - y;
    return dx * dx + dy * dy;
  }

  private inPocketDisc(x: number, y: number, pad: number): boolean {
    for (const p of this.lands.pockets()) {
      const r = p.radius + pad;
      if ((x - p.x) * (x - p.x) + (y - p.y) * (y - p.y) < r * r) return true;
    }
    return false;
  }

  /** Dry, inland, mainland, gentle ground a node can stand a route node on (no step to a neighbour over the slope cap). */
  private dry(k: number): boolean {
    const g = this.geo.grid;
    if (!(g.land[k] > 6 && g.river[k] < 0 && g.lake[k] < 0 && this.lands.mainland[k] === 1)) return false;
    const i = k % GN;
    const j = (k / GN) | 0;
    for (let d = 0; d < 8; d++) {
      const ii = i + DI[d];
      const jj = j + DJ[d];
      if (ii < 0 || jj < 0 || ii >= GN || jj >= GN) continue;
      const de = this.el[jj * GN + ii] - this.el[k];
      if ((de < 0 ? -de : de) / DL[d] > STAND_SLOPE) return false;
    }
    return true;
  }

  private buildDistricts(): void {
    const dn = this.lands.districtNode;
    const ds = this.lands.districts();
    // candidates per district: dry nodes off every pocket disc, nearest its centroid first; the first whose tile
    // lookup agrees is its centre
    const cand: number[][] = ds.map(() => []);
    for (let k = 0; k < GNN; k++) if (dn[k] >= 0 && this.geo.grid.land[k] > 0 && this.dry(k)) cand[dn[k]].push(k);
    for (const d of ds) {
      const r = REGION_INDEX.get(d.land)!;
      const list = cand[d.index].filter((k) => !this.inPocketDisc((k % GN) * G, ((k / GN) | 0) * G, 12));
      list.sort((a, b) => this.near(a, d.x, d.y) - this.near(b, d.x, d.y) || a - b);
      let at = list[0] ?? cand[d.index][0] ?? this.nodeNear(d.x, d.y);
      for (let i = 0; i < Math.min(40, list.length); i++) {
        const k = list[i];
        if (this.lands.districtAt((k % GN) * G, ((k / GN) | 0) * G) === d.index) {
          at = k;
          break;
        }
      }
      this.districts.push({
        index: d.index,
        id: d.id,
        region: r,
        band: d.band as Band,
        order: d.order,
        pocket: false,
        centre: [(at % GN) * G, ((at / GN) | 0) * G],
        areaTiles: d.area,
      });
      (this.regions[r].districts as number[]).push(d.index);
    }
    for (const p of this.lands.pockets()) {
      const r = REGION_INDEX.get(p.land)!;
      const index = this.districts.length;
      // its route node: the disc's middle, or the dry node nearest it within half the radius (a hollow round a tarn)
      let centre: [number, number] = [p.x, p.y];
      if (this.geo.waterAt(p.x, p.y)) {
        let bd = Infinity;
        const reach = Math.ceil(p.radius / 2 / G);
        const c = this.nodeNear(p.x, p.y);
        for (let dj = -reach; dj <= reach; dj++)
          for (let di = -reach; di <= reach; di++) {
            const x = ((c % GN) + di) * G;
            const y = (((c / GN) | 0) + dj) * G;
            const e = (x - p.x) * (x - p.x) + (y - p.y) * (y - p.y);
            if (e < bd && !this.geo.waterAt(x, y) && !this.geo.waterAt(x + 4, y) && !this.geo.waterAt(x - 4, y) && !this.geo.waterAt(x, y + 4) && !this.geo.waterAt(x, y - 4)) (bd = e), (centre = [x, y]);
          }
      }
      this.districts.push({ index, id: p.id, region: r, band: p.band as Band, order: -1, pocket: true, name: p.name, centre, areaTiles: Math.floor(p.radius * p.radius * 3.14159) });
      (this.regions[r].districts as number[]).push(index);
      this.pockets.push({ d: index, x: p.x, y: p.y, r2: p.radius * p.radius });
    }
  }

  /** A grid square is uniform when every node a tile lookup in it can reach (its wander: two nodes) has one district. */
  private buildUniform(): void {
    const dn = this.lands.districtNode;
    const hu = new Int16Array(GNN);
    const cl = (v: number) => (v < 0 ? 0 : v > GN - 1 ? GN - 1 : v);
    for (let j = 0; j < GN; j++)
      for (let i = 0; i < GN; i++) {
        const a = dn[j * GN + cl(i - 2)];
        let u = a;
        for (let di = -1; di <= 3 && u >= 0; di++) if (dn[j * GN + cl(i + di)] !== a) u = -1;
        hu[j * GN + i] = u;
      }
    for (let j = 0; j < GN; j++)
      for (let i = 0; i < GN; i++) {
        const a = hu[cl(j - 2) * GN + i];
        let u = a;
        for (let dj = -1; dj <= 3 && u >= 0; dj++) if (hu[cl(j + dj) * GN + i] !== a) u = -1;
        this.uniform[j * GN + i] = u;
      }
  }

  private nodeNear(x: number, y: number): number {
    const i = Math.max(0, Math.min(GN - 1, Math.round(x / G)));
    const j = Math.max(0, Math.min(GN - 1, Math.round(y / G)));
    return j * GN + i;
  }

  /** The regular district of a tile (lands.ts), with the uniform-square shortcut; -1 at sea. */
  regularDistrictAt(x: number, y: number): number {
    if (!this.geo.isLand(x, y)) return -1;
    const i = Math.max(0, Math.min(GN - 2, Math.floor(x / G)));
    const j = Math.max(0, Math.min(GN - 2, Math.floor(y / G)));
    const u = this.uniform[j * GN + i];
    return u >= 0 ? u : this.lands.districtAt(x, y);
  }

  private buildHubs(): void {
    for (const def of REALM2_HUBS) {
      const site = this.lands.hubs().find((h) => h.id === def.id)!;
      const region = REGION_INDEX.get(site.land)!;
      let district = this.regularDistrictAt(site.x, site.y);
      if (district < 0 || this.districts[district].region !== region) district = this.nearestDistrict(region, site.x, site.y);
      const half = def.size >> 1;
      const muster = townOf(def.id)?.plan.muster ?? [0, half - 4];
      this.hubs.push({
        id: def.id,
        name: def.name,
        kind: def.kind,
        start: !!def.start,
        x: site.x,
        y: site.y,
        region,
        district,
        band: this.districts[district].band,
        stations: def.kind === 'capital' ? def.services : [...def.services, ...HUB_KIT.filter((k) => !def.services.includes(k))],
        safe: half,
        woven: false,
        musterX: site.x + muster[0],
        musterY: site.y + muster[1],
        residents: def.residents,
        donation: def.donation,
      });
      (this.regions[region].hubs as string[]).push(def.id);
    }
  }

  /** The regular district of land r whose centre is nearest (x, y). */
  private nearestDistrict(r: number, x: number, y: number): number {
    let best = -1;
    let bd = Infinity;
    for (const d of this.districts) {
      if (d.region !== r || d.pocket) continue;
      const e = (d.centre[0] - x) * (d.centre[0] - x) + (d.centre[1] - y) * (d.centre[1] - y);
      if (e < bd) (bd = e), (best = d.index);
    }
    return best;
  }

  /** The regular district of land r a road should meet near (x, y): the one under it, else the nearest. */
  private attachDistrict(r: number, x: number, y: number): number {
    const d = this.regularDistrictAt(x, y);
    if (d >= 0 && this.districts[d].region === r) return d;
    return this.nearestDistrict(r, x, y);
  }

  // ------------------------------------------------------------------------------------------------ road grid fields
  private roadFields(): void {
    const g = this.geo.grid;
    // rivers: nodes within RIVER_REACH of the water carry its half-width; banks a little further
    const bankD = new Float32Array(GNN).fill(Infinity);
    for (const r of this.geo.rivers()) {
      for (let s = 0; s + 1 < r.points.length; s++) {
        const [x0, y0] = r.points[s];
        const [x1, y1] = r.points[s + 1];
        const w = r.width[s] > r.width[s + 1] ? r.width[s] : r.width[s + 1];
        const reach = w + RIVER_REACH + BANK_REACH;
        const i0 = Math.max(0, Math.floor((Math.min(x0, x1) - reach) / G));
        const i1 = Math.min(GN - 1, Math.ceil((Math.max(x0, x1) + reach) / G));
        const j0 = Math.max(0, Math.floor((Math.min(y0, y1) - reach) / G));
        const j1 = Math.min(GN - 1, Math.ceil((Math.max(y0, y1) + reach) / G));
        const dx = x1 - x0;
        const dy = y1 - y0;
        const l2 = dx * dx + dy * dy;
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const px = i * G;
            const py = j * G;
            let t = l2 > 0 ? ((px - x0) * dx + (py - y0) * dy) / l2 : 0;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const qx = x0 + dx * t - px;
            const qy = y0 + dy * t - py;
            const d = Math.sqrt(qx * qx + qy * qy);
            const k = j * GN + i;
            const ww = r.width[s] + (r.width[s + 1] - r.width[s]) * t;
            if (d <= ww + RIVER_REACH) {
              if (ww > this.rw[k]) this.rw[k] = ww;
            } else if (d - ww < bankD[k]) bankD[k] = d - ww;
          }
      }
    }
    for (let k = 0; k < GNN; k++) {
      if (this.rw[k] === 0 && bankD[k] <= RIVER_REACH + BANK_REACH) this.bank[k] = 1;
    }
    // lakes: a node is wet when its tile, or a tile half-way to a neighbour, lies under a lake
    for (let k = 0; k < GNN; k++) {
      const i = k % GN;
      const j = (k / GN) | 0;
      let near = g.lake[k] >= 0;
      for (let d = 0; d < 8 && !near; d++) {
        const ii = i + DI[d];
        const jj = j + DJ[d];
        if (ii >= 0 && jj >= 0 && ii < GN && jj < GN && g.lake[jj * GN + ii] >= 0) near = true;
      }
      if (!near) continue;
      const x = i * G;
      const y = j * G;
      const geo = this.geo;
      if (geo.lakeAt(x, y) >= 0 || geo.lakeAt(x + 4, y) >= 0 || geo.lakeAt(x - 4, y) >= 0 || geo.lakeAt(x, y + 4) >= 0 || geo.lakeAt(x, y - 4) >= 0) this.lakeN[k] = 1;
    }
    // the shore frays at the tile level: a node near it passes only if the tiles round it are land too
    for (let k = 0; k < GNN; k++) {
      if (g.land[k] <= 3 || this.lakeN[k]) continue;
      const x = (k % GN) * G;
      const y = ((k / GN) | 0) * G;
      const geo = this.geo;
      if (g.land[k] < 40 && !(geo.isLand(x, y) && geo.isLand(x + 5, y) && geo.isLand(x - 5, y) && geo.isLand(x, y + 5) && geo.isLand(x, y - 5))) continue;
      this.pass[k] = 1;
    }
    // relative height: above the mean of the 9 x 9 nodes round it (spurs and slopes dear, valley floors and saddles cheap)
    const sat = new Float64Array((GN + 1) * (GN + 1));
    for (let j = 0; j < GN; j++)
      for (let i = 0; i < GN; i++) {
        const e = g.land[j * GN + i] > 0 ? this.el[j * GN + i] : 0;
        sat[(j + 1) * (GN + 1) + i + 1] = e + sat[j * (GN + 1) + i + 1] + sat[(j + 1) * (GN + 1) + i] - sat[j * (GN + 1) + i];
      }
    for (let j = 0; j < GN; j++)
      for (let i = 0; i < GN; i++) {
        const i0 = Math.max(0, i - 4);
        const i1 = Math.min(GN, i + 5);
        const j0 = Math.max(0, j - 4);
        const j1 = Math.min(GN, j + 5);
        const m = (sat[j1 * (GN + 1) + i1] - sat[j0 * (GN + 1) + i1] - sat[j1 * (GN + 1) + i0] + sat[j0 * (GN + 1) + i0]) / ((i1 - i0) * (j1 - j0));
        const r = this.el[j * GN + i] - m;
        this.rel[j * GN + i] = r > 0 ? r : 0;
        // a slow field that bends roads through open ground (about 100 and 35 tiles)
        const s = mix(this.seed, 7101);
        this.nz[j * GN + i] = 0.7 * vnoise(i / 12, j / 12, s) + 0.3 * vnoise(i / 4.5, j / 4.5, s + 1);
      }
    for (let k = 0; k < GNN; k++) if (this.inPocketDisc((k % GN) * G, ((k / GN) | 0) * G, 4)) this.pocketN[k] = 1;
    // distance (nodes) to another land, up to 3
    this.bord.fill(3);
    const q: number[] = [];
    for (let k = 0; k < GNN; k++) {
      const a = this.ln[k];
      if (a < 0) continue;
      const i = k % GN;
      for (let d = 0; d < 8; d++) {
        const ii = i + DI[d];
        const jj = ((k / GN) | 0) + DJ[d];
        if (ii < 0 || jj < 0 || ii >= GN || jj >= GN) continue;
        const b = this.ln[jj * GN + ii];
        if (b >= 0 && b !== a) {
          this.bord[k] = 0;
          q.push(k);
          break;
        }
      }
    }
    for (let h = 0; h < q.length; h++) {
      const u = q[h];
      if (this.bord[u] >= 2) continue;
      const i = u % GN;
      for (let d = 0; d < 8; d++) {
        const ii = i + DI[d];
        const jj = ((u / GN) | 0) + DJ[d];
        if (ii < 0 || jj < 0 || ii >= GN || jj >= GN) continue;
        const v = jj * GN + ii;
        if (this.bord[v] > this.bord[u] + 1) {
          this.bord[v] = this.bord[u] + 1;
          q.push(v);
        }
      }
    }
  }

  private inZone(z: Zone | null, k: number): boolean {
    if (!z) return false;
    const di = (k % GN) - (z.node % GN);
    const dj = ((k / GN) | 0) - ((z.node / GN) | 0);
    if (di > ZONE || di < -ZONE || dj > ZONE || dj < -ZONE) return false;
    const l = this.ln[k];
    return l < 0 ? this.geo.grid.land[k] > -24 : (z.joins & (1 << l)) !== 0;
  }

  /**
   * A road from node s to node t, kept to land `home` (and the zones of crossings at its ends), as grid nodes; null if
   * none at this relax level (see RouteEdge.relax).
   */
  private search(s: number, t: number, home: number, za: Zone | null, zb: Zone | null, relax: number): number[] | null {
    const g = this.gS;
    for (const k of this.touched) (g[k] = Infinity), (this.prev[k] = -1), (this.closed[k] = 0);
    this.touched.length = 0;
    const heap = this.heap;
    heap.clear();
    const tx = (t % GN) * G;
    const ty = ((t / GN) | 0) * G;
    const h = (k: number) => {
      const dx = (k % GN) * G - tx;
      const dy = ((k / GN) | 0) * G - ty;
      return H_W * Math.sqrt(dx * dx + dy * dy);
    };
    const cap = relax >= 3 ? 1.5 * SLOPE_CAP : SLOPE_CAP;
    g[s] = 0;
    this.touched.push(s);
    heap.push(h(s), s);
    while (heap.size) {
      const u = heap.pop();
      if (this.closed[u]) continue;
      this.closed[u] = 1;
      if (u === t) break;
      const ui = u % GN;
      const uj = (u / GN) | 0;
      for (let d = 0; d < 8; d++) {
        const i = ui + DI[d];
        const j = uj + DJ[d];
        if (i < 0 || j < 0 || i >= GN || j >= GN) continue;
        const v = j * GN + i;
        if (this.closed[v]) continue;
        const zone = v === t || this.inZone(za, v) || this.inZone(zb, v);
        let f = 1 + NOISE_W * this.nz[v];
        if (!zone) {
          if (!this.pass[v]) continue;
          const l = this.ln[v];
          if (l !== home) {
            if (relax < 4 || l < 0) continue;
            if (relax < 5 && PAIR_FEATURE[home * LN + l] !== 'none') continue;
            f += 6;
          }
          if (this.rw[v] > FORD_W && relax < 2) continue;
          if (this.rw[v] > 0) f += WADE_W;
          f += BORDER_W[this.bord[v]] ?? 0;
        }
        const L = DL[d];
        const de = this.el[v] - this.el[u];
        const sl = (de < 0 ? -de : de) / L;
        if (sl > cap && !(zone && relax >= 1)) continue;
        const q = sl / S_REF;
        f += SLOPE_W * q * q + VALLEY_W * this.rel[v];
        if (this.bank[v]) f -= BANK_BONUS;
        if (this.pocketN[v] && !zone) f += POCKET_W;
        if (this.used[v]) f *= REUSE;
        let c = L * f;
        if (!zone && this.rw[v] > 0 && this.rw[u] === 0) c += FORD_COST;
        const ng = g[u] + c;
        if (ng < g[v]) {
          if (g[v] === Infinity) this.touched.push(v);
          g[v] = ng;
          this.prev[v] = u;
          heap.push(ng + h(v), v);
        }
      }
    }
    if (g[t] === Infinity) return null;
    const path: number[] = [];
    for (let k = t; k >= 0; k = this.prev[k]) path.push(k);
    return path.reverse();
  }

  /** The road between two route nodes, as whole tiles: grid A*, rounded off, a seeded wander away from its ends. */
  private road(a: RouteNode, b: RouteNode, home: number, za: Zone | null, zb: Zone | null): { points: [number, number][]; relax: number } {
    const s = this.nodeNear(a.x, a.y);
    const t = this.nodeNear(b.x, b.y);
    let path: number[] | null = null;
    let relax = 0;
    for (; relax <= 5 && !path; relax++) path = this.search(s, t, home, za, zb, relax);
    relax--;
    if (!path) throw new Error(`no road from ${a.id} to ${b.id}`);
    this.relaxed[relax]++;
    for (const k of path) this.used[k] = 1;
    // the grid path with the exact ends, corner-cut three times (ends kept)
    let pts: [number, number][] = path.map((k) => [(k % GN) * G, ((k / GN) | 0) * G]);
    pts[0] = [a.x, a.y];
    pts[pts.length - 1] = [b.x, b.y];
    if (pts.length === 1) pts.push([b.x, b.y]);
    for (let it = 0; it < 3; it++) {
      const np: [number, number][] = [pts[0]];
      for (let i = 0; i + 1 < pts.length; i++) {
        const [p, q] = [pts[i], pts[i + 1]];
        if (i > 0) np.push([(3 * p[0] + q[0]) / 4, (3 * p[1] + q[1]) / 4]);
        if (i + 2 < pts.length) np.push([(p[0] + 3 * q[0]) / 4, (p[1] + 3 * q[1]) / 4]);
      }
      np.push(pts[pts.length - 1]);
      pts = np;
    }
    // resampled every ~3 tiles
    const cum = [0];
    for (let i = 1; i < pts.length; i++) {
      const dx = pts[i][0] - pts[i - 1][0];
      const dy = pts[i][1] - pts[i - 1][1];
      cum.push(cum[i - 1] + Math.sqrt(dx * dx + dy * dy));
    }
    const total = cum[cum.length - 1];
    const n = Math.max(1, Math.round(total / 3));
    const res: [number, number][] = [];
    let seg = 0;
    for (let k = 0; k <= n; k++) {
      const d = (total * k) / n;
      while (seg + 2 < cum.length && cum[seg + 1] < d) seg++;
      const l = cum[seg + 1] - cum[seg];
      const u = l > 0 ? (d - cum[seg]) / l : 0;
      res.push([pts[seg][0] + (pts[seg + 1][0] - pts[seg][0]) * u, pts[seg][1] + (pts[seg + 1][1] - pts[seg][1]) * u]);
    }
    // the wander: a displacement field of the ground (seeded octaves and a sway, the same for every road, so roads
    // sharing a way stay one road), fading in over 20 tiles from each end; halved, then dropped, where it would leave the road's
    // ground or step into water
    const sw = mix(this.seed, 9001);
    const out: [number, number][] = [];
    for (let k = 0; k <= n; k++) {
      const [x, y] = res[k];
      const d = (total * k) / n;
      const fade = Math.min(1, d / 20, (total - d) / 20);
      let ox = 0;
      let oy = 0;
      if (fade > 0 && k > 0 && k < n) {
        let mx = 0;
        let my = 0;
        for (let o = 0; o < WANDER.length; o++) {
          const [amp, wl] = WANDER[o];
          mx += amp * (2 * vnoise(x / wl, y / wl, sw + 2 * o) - 1);
          my += amp * (2 * vnoise(x / wl, y / wl, sw + 2 * o + 1) - 1);
        }
        // calmer on steep ground, where a step aside would climb (the sway is too small to matter)
        const calm = 1 - this.geo.slopeAt(x, y) / SLOPE_CAP;
        const f = calm < 0.3 ? 0.3 : calm;
        mx = mx * f + SWAY * swing(y / SWAY_L[0] + 4 * vnoise(x / 150, y / 150, sw + 11));
        my = my * f + SWAY * swing(x / SWAY_L[1] + 4 * vnoise(x / 150, y / 150, sw + 12));
        const wet = this.geo.riverAt(x, y) >= 0;
        for (let tries = 0; tries < 2; tries++, mx *= 0.5, my *= 0.5) {
          const cx = x + mx * fade;
          const cy = y + my * fade;
          if (this.zoneOrHome(this.nodeNear(cx, cy), home, za, zb) && this.geo.riverAt(cx, cy) >= 0 === wet && this.geo.lakeAt(cx, cy) < 0 && this.geo.isLand(cx, cy) === this.geo.isLand(x, y)) {
            ox = cx - x;
            oy = cy - y;
            break;
          }
        }
      }
      const p: [number, number] = [Math.round(x + ox), Math.round(y + oy)];
      const last = out[out.length - 1];
      if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
    }
    out[0] = [a.x, a.y];
    if (out.length === 1) out.push([b.x, b.y]);
    else out[out.length - 1] = [b.x, b.y];
    return { points: out, relax };
  }

  private zoneOrHome(k: number, home: number, za: Zone | null, zb: Zone | null): boolean {
    return this.ln[k] === home || this.inZone(za, k) || this.inZone(zb, k);
  }

  // ------------------------------------------------------------------------------------------------ the route graph
  private addNode(id: string, kind: RouteNodeKind, x: number, y: number, region: number, joins: number[], band: Band | null): number {
    if (this.nodeIndex.has(id)) throw new Error(`duplicate route node ${id}`);
    const index = this.nodes.length;
    this.nodes.push({ index, id, kind, x, y, region, joins, band, open: false });
    this.nodeIndex.set(id, index);
    this.adj.push([]);
    return index;
  }

  private zoneOf(n: RouteNode): Zone | null {
    if (n.kind !== 'crossing') return null;
    let joins = 0;
    for (const j of n.joins) joins |= 1 << j;
    return { node: this.nodeNear(n.x, n.y), joins };
  }

  /** A road edge in land `home` (its crossing ends may reach into the lands they join). */
  private addEdge(ai: number, bi: number, kind: RouteKind, home: number, cross?: CrossingDef): void {
    const a = this.nodes[ai];
    const b = this.nodes[bi];
    const index = this.edges.length;
    const { points, relax } = this.road(a, b, home, this.zoneOf(a), this.zoneOf(b));
    const bands = [a.band, b.band].filter((x): x is Band => !!x);
    let band: Band = bands.reduce((m, x) => (x[0] > m[0] ? x : m), bands[0] ?? NO_BAND);
    if (cross?.guard && cross.guard.band[0] > band[0]) band = cross.guard.band;
    this.edges.push({ index, a: a.id, b: b.id, ai, bi, kind, band, shortcut: !!cross?.shortcut, crossing: cross?.id, open: false, relax, ...this.measure(a, b, kind, points) });
    this.adj[ai].push(index);
    this.adj[bi].push(index);
  }

  /** Lay an edge anew along other points (town.ts): its length, cost and fords follow. */
  relay(e: RouteEdge, points: RouteEdge['points']): void {
    Object.assign(e, this.measure(this.nodes[e.ai], this.nodes[e.bi], e.kind, points));
  }

  /** What an edge along these points measures and costs. */
  private measure(a: RouteNode, b: RouteNode, kind: RouteKind, points: RouteEdge['points']): Pick<RouteEdge, 'points' | 'cum' | 'len' | 'cost' | 'fords'> {
    const cum = [0];
    let up = 0;
    let down = 0;
    let prevE = this.bilEl(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) {
      const dx = points[i][0] - points[i - 1][0];
      const dy = points[i][1] - points[i - 1][1];
      cum.push(cum[i - 1] + Math.sqrt(dx * dx + dy * dy));
      const e = this.bilEl(points[i][0], points[i][1]);
      if (e > prevE) up += e - prevE;
      else down += prevE - e;
      prevE = e;
    }
    const fords = this.fordsOn(points, [a, b].filter((n) => n.kind === 'crossing'));
    const len = cum[cum.length - 1];
    const cost = len + CLIMB_UP * up + CLIMB_DOWN * down + FORD_TIME * fords.length + (kind === 'ferry' ? FERRY_TIME / 2 : 0);
    return { points, cum, len, cost, fords };
  }

  /** The land (index) of the geography node nearest a tile, -1 at sea. */
  landNear(x: number, y: number): number {
    return this.ln[this.nodeNear(x, y)];
  }

  /** Grid elevation read bilinearly (no tile detail: road climbs and slopes). */
  bilEl(x: number, y: number): number {
    let u = x / G;
    let v = y / G;
    u = u < 0 ? 0 : u > GN - 1 ? GN - 1 : u;
    v = v < 0 ? 0 : v > GN - 1 ? GN - 1 : v;
    const i = Math.min(GN - 2, Math.floor(u));
    const j = Math.min(GN - 2, Math.floor(v));
    const fx = u - i;
    const fy = v - j;
    const k = j * GN + i;
    const e = this.el;
    const p = e[k] + (e[k + 1] - e[k]) * fx;
    const q = e[k + GN] + (e[k + GN + 1] - e[k + GN]) * fx;
    return p + (q - p) * fy;
  }

  /** Height above the mean of the ground round it (9 x 9 grid nodes, 0 in hollows and valley floors), bilinear. */
  relativeHeight(x: number, y: number): number {
    let u = x / G;
    let v = y / G;
    u = u < 0 ? 0 : u > GN - 1 ? GN - 1 : u;
    v = v < 0 ? 0 : v > GN - 1 ? GN - 1 : v;
    const i = Math.min(GN - 2, Math.floor(u));
    const j = Math.min(GN - 2, Math.floor(v));
    const fx = u - i;
    const fy = v - j;
    const k = j * GN + i;
    const r = this.rel;
    const p = r[k] + (r[k + 1] - r[k]) * fx;
    const q = r[k + GN] + (r[k + GN + 1] - r[k + GN]) * fx;
    return p + (q - p) * fy;
  }

  /** The rivers a road wets its feet in away from its crossings: one ford per run of river tiles. */
  private fordsOn(points: readonly (readonly [number, number])[], crossings: RouteNode[]): RoadFord[] {
    const out: RoadFord[] = [];
    const reach = (ZONE + 1) * G;
    let run: [number, number, number][] = [];
    const flush = () => {
      if (!run.length) return;
      const [x, y, r] = run[run.length >> 1];
      out.push({ x, y, width: this.riverWidth(r, x, y) });
      run = [];
    };
    for (let i = 0; i + 1 < points.length; i++) {
      const [x0, y0] = points[i];
      const [x1, y1] = points[i + 1];
      const m = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
      for (let s = 0; s < m; s++) {
        const x = Math.round(x0 + ((x1 - x0) * s) / m);
        const y = Math.round(y0 + ((y1 - y0) * s) / m);
        const r = this.geo.riverAt(x, y);
        const nearCross = crossings.some((c) => Math.abs(c.x - x) <= reach && Math.abs(c.y - y) <= reach);
        if (r >= 0 && !nearCross) run.push([x, y, r]);
        else flush();
      }
    }
    flush();
    return out;
  }

  /** A river's half-width at its point nearest (x, y). */
  riverWidth(r: number, x: number, y: number): number {
    const rv = this.geo.rivers()[r];
    let best = Infinity;
    let w = 0;
    for (let i = 0; i < rv.points.length; i++) {
      const dx = rv.points[i][0] - x;
      const dy = rv.points[i][1] - y;
      const d = dx * dx + dy * dy;
      if (d < best) (best = d), (w = rv.width[i]);
    }
    return w;
  }

  /** Does land r hold a node within `reach` nodes (Chebyshev) of node k? */
  private landWithin(k: number, r: number, reach: number): boolean {
    const i0 = k % GN;
    const j0 = (k / GN) | 0;
    for (let j = Math.max(0, j0 - reach); j <= Math.min(GN - 1, j0 + reach); j++)
      for (let i = Math.max(0, i0 - reach); i <= Math.min(GN - 1, i0 + reach); i++) if (this.ln[j * GN + i] === r) return true;
    return false;
  }

  /** A dry node of land r near (x, y) for a route node (the nearest within reach, scored by `score` when given). */
  private standNear(r: number, x: number, y: number, score?: (k: number) => number): number {
    let best = -1;
    let bs = Infinity;
    for (let k = 0; k < GNN; k++) {
      if (this.ln[k] !== r || !this.dry(k) || this.rw[k] > 0 || this.lakeN[k]) continue;
      const kx = (k % GN) * G;
      const ky = ((k / GN) | 0) * G;
      if (this.inPocketDisc(kx, ky, 8)) continue;
      if (this.hubs.some((h) => Math.abs(h.x - kx) < h.safe + 8 && Math.abs(h.y - ky) < h.safe + 8)) continue;
      const s = (score ? score(k) : 0) + this.near(k, x, y) / (200 * 200);
      if (s < bs) (bs = s), (best = k);
    }
    return best;
  }

  private buildRoutes(): void {
    for (const h of this.hubs) this.addNode(h.id, 'hub', h.x, h.y, h.region, [], h.band);
    for (const c of this.lands.crossings()) {
      const def = REALM2_CROSSINGS.find((d) => d.id === c.id)!;
      // the lands it joins on the ground: of the sketch's, those within reach of it (a three-way mark may meet two)
      const at = this.nodeNear(c.x, c.y);
      const joins = c.joins.map((j) => REGION_INDEX.get(j)!).filter((j) => this.landWithin(at, j, ZONE + 1));
      if (joins.length < 2) throw new Error(`crossing ${c.id} joins fewer than two lands on the ground`);
      const node = this.addNode(def.id, 'crossing', Math.round(c.x), Math.round(c.y), -1, joins, null);
      const feet = joins.map((j) => {
        let best = -1;
        let bd = Infinity;
        for (let k = 0; k < GNN; k++) {
          if (this.ln[k] !== j || !this.pass[k] || this.rw[k] > 0) continue;
          const d = this.near(k, c.x, c.y);
          if (d < bd) (bd = d), (best = k);
        }
        return best;
      });
      this.crossings.push({ def, node, joins, x: Math.round(c.x), y: Math.round(c.y), feet });
      for (const a of joins) {
        const set = new Set(this.regions[a].neighbours);
        for (const b of joins) if (b !== a) set.add(REALM2_REGIONS[b].id);
        this.regions[a].neighbours = [...set].sort();
      }
    }
    for (const d of this.districts) this.addNode(d.id, d.pocket ? 'pocket' : 'district', d.centre[0], d.centre[1], d.region, [], d.band);
    const beaconDistrict: number[] = [];
    for (const b of REALM2_BEACONS) {
      const r = sketchRegion(b.at[0], b.at[1]);
      if (r < 0) throw new Error(`beacon ${b.id} is not on a land of the sketch`);
      const [tx, ty] = this.lands.sketchToWorld(b.at[0] + 0.5, b.at[1] + 0.5);
      // a beacon wants a height: the nearest rise of its land
      const k = this.standNear(r, tx, ty, (q) => -2.5 * this.el[q]);
      const x = (k % GN) * G;
      const y = ((k / GN) | 0) * G;
      const d = this.attachDistrict(r, x, y);
      beaconDistrict.push(d);
      this.addNode(b.id, 'beacon', x, y, r, [], this.districts[d].band);
    }
    const dn = (d: number) => this.nodeIndex.get(this.districts[d].id)!;
    // 0. main roads: in each land, a spanning tree (shortest first) over its hubs, and a road from every crossing into
    // it to its nearest hub (a crossing is a road's end, never a junction: a closed one cuts nothing). A land without a
    // hub is crossed by its district roads (1) from the crossings' feet (3).
    REALM2_REGIONS.forEach((_, r) => {
      const hubs = this.hubs.filter((h) => h.region === r).map((h) => this.nodeIndex.get(h.id)!);
      if (!hubs.length) return;
      const d2 = (a: number, b: number) => {
        const dx = this.nodes[a].x - this.nodes[b].x;
        const dy = this.nodes[a].y - this.nodes[b].y;
        return dx * dx + dy * dy;
      };
      const inTree = [hubs[0]];
      while (inTree.length < hubs.length) {
        let best: [number, number] | null = null;
        let bestD = Infinity;
        for (const a of inTree)
          for (const b of hubs) {
            if (inTree.includes(b)) continue;
            const e = d2(a, b);
            if (e < bestD) (bestD = e), (best = [a, b]);
          }
        inTree.push(best![1]);
        this.addEdge(best![0], best![1], 'road', r);
      }
      for (const cr of this.crossings) {
        if (!cr.joins.includes(r)) continue;
        let hub = hubs[0];
        for (const h of hubs) if (d2(cr.node, h) < d2(cr.node, hub)) hub = h;
        this.addEdge(hub, cr.node, cr.def.kind, r, cr.def);
      }
    });
    // 1. each land's roads: every district joins the nearest one before it in road order
    REALM2_REGIONS.forEach((_, r) => {
      const ds = this.regions[r].districts.filter((d) => !this.districts[d].pocket);
      for (let k = 1; k < ds.length; k++) {
        const [x, y] = this.districts[ds[k]].centre;
        let best = 0;
        let bestD = Infinity;
        for (let j = 0; j < k; j++) {
          const [ox, oy] = this.districts[ds[j]].centre;
          const e = (x - ox) * (x - ox) + (y - oy) * (y - oy);
          if (e < bestD) (bestD = e), (best = j);
        }
        this.addEdge(dn(ds[best]), dn(ds[k]), 'road', r);
      }
    });
    // 2. hubs to their district; 3. crossings and land roads to the district at their foot on each side
    for (const h of this.hubs) this.addEdge(this.nodeIndex.get(h.id)!, dn(h.district), 'road', h.region);
    for (const cr of this.crossings)
      cr.joins.forEach((j, i) => {
        const f = cr.feet[i];
        const [fx, fy] = f >= 0 ? [(f % GN) * G, ((f / GN) | 0) * G] : [cr.x, cr.y];
        this.addEdge(cr.node, dn(this.attachDistrict(j, fx, fy)), cr.def.kind, j, cr.def);
      });
    // 4. pockets to the district under them; 5. beacon sites to theirs
    for (const d of this.districts)
      if (d.pocket) {
        const host = this.attachDistrict(d.region, d.centre[0], d.centre[1]);
        this.addEdge(dn(host), dn(d.index), 'trail', d.region);
      }
    REALM2_BEACONS.forEach((b, i) => {
      const n = this.nodeIndex.get(b.id)!;
      this.addEdge(dn(beaconDistrict[i]), n, 'trail', this.nodes[n].region);
    });
  }

  // ------------------------------------------------------------------------------------------------ chunks
  private buildCells(): void {
    const per = C / G;
    for (let cy = 0; cy < N; cy++)
      for (let cx = 0; cx < N; cx++) {
        const count = new Int32Array(LN);
        let barrier: CellInfo['barrier'] = '';
        for (let j = cy * per; j <= (cy + 1) * per && j < GN; j++)
          for (let i = cx * per; i <= (cx + 1) * per && i < GN; i++) {
            const k = j * GN + i;
            const a = this.ln[k];
            if (a < 0 || this.geo.grid.land[k] <= 0) continue;
            count[a]++;
            for (const v of [i + 1 < GN ? k + 1 : -1, j + 1 < GN ? k + GN : -1]) {
              if (v < 0) continue;
              const b = this.ln[v];
              if (b < 0 || b === a) continue;
              const f = PAIR_FEATURE[a * LN + b];
              if (f !== 'none' && !barrier) barrier = f === 'apart' ? 'ridge' : BARRIER_NAME[f];
            }
          }
        let region = -1;
        for (let r = 0; r < LN; r++) if (count[r] > 0 && (region < 0 || count[r] > count[region])) region = r;
        this.cells.push({
          kind: region < 0 ? 'sea' : barrier ? 'barrier' : 'land',
          barrier,
          region,
          ch: region < 0 ? '~' : REALM2_REGIONS[region].id,
        });
      }
  }
}

const cores = new Map<string, RealmCore>();

/** The static plan of a seed and genVersion: built on the first call, memoised in-process after (a few kept). */
export function realm2Core(seed: number, genVersion = REALM2_GEN_VERSION, told?: (done: number) => void): RealmCore {
  return cores.get(`${seed >>> 0}:${genVersion}`) ?? keepCore(new RealmCore(seed, genVersion, told));
}

function keepCore(core: RealmCore): RealmCore {
  cores.set(`${core.seed}:${core.genVersion}`, core);
  if (cores.size > 3) cores.delete(cores.keys().next().value as string);
  return core;
}

/** A core as plain data (postMessage carries it): its fields, those of its lands and of its geography. */
export interface PackedCore {
  core: object;
  lands: object;
  geo: object;
}

/** What only the building itself writes on: left out of a packed core, made empty again if one is ever built upon. */
const WORK_CORE = ['gS', 'prev', 'closed', 'touched', 'heap'];
const WORK_LANDS = ['heap', 'scratch', 'sysScratch'];
const without = (o: object, keys: readonly string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

/** The browser builds the plan once, in its chunk worker (render/realmworker.ts), and hands it to the page: this end. */
export function packCore(c: RealmCore): PackedCore {
  return { core: without(c, [...WORK_CORE, 'geo', 'lands']), lands: without(c.lands, [...WORK_LANDS, 'geo']), geo: { ...c.geo } };
}

/** ...and that one: the very core that was packed (tests/realm2dawn.test.ts holds every field to it), kept like one built here. */
export function adoptCore(p: PackedCore): RealmCore {
  const geo: RealmGeo = Object.assign(Object.create(RealmGeo.prototype), p.geo);
  const lands: RealmLands = Object.assign(Object.create(RealmLands.prototype), p.lands, { geo });
  const core: RealmCore = Object.assign(Object.create(RealmCore.prototype), p.core, { geo, lands });
  // (the crossings point at their definitions, not at copies of them)
  for (const c of core.crossings) c.def = REALM2_CROSSINGS.find((d) => d.id === c.def.id)!;
  return keepCore(core);
}

/**
 * Build the realm's plan once (the server at boot, before it takes players) and say what it cost: the geography, the
 * lands and the roads of a cold build, or `cached` when it was already built in this process.
 */
export function warmRealm2(seed: number, genVersion = REALM2_GEN_VERSION): PlanTimings {
  const had = cores.has(`${seed >>> 0}:${genVersion}`);
  const t0 = performance.now();
  const core = realm2Core(seed, genVersion);
  return had ? { geoMs: 0, landsMs: 0, roadsMs: 0, totalMs: performance.now() - t0, cached: true, joinMs: 0, unjoined: core.timings.unjoined } : core.timings;
}

/** A plan on this seed (default size, chunk and genVersion) over the shared core, with its own realm state. */
export function realm2Plan(seed: number): RealmPlan {
  return new RealmPlan({ seed, mapW: S, mapH: S, chunk: C, genVersion: REALM2_GEN_VERSION });
}

// ---------------------------------------------------------------------------------------------------------- the plan
export class RealmPlan {
  readonly seed: number;
  readonly genVersion: number;
  readonly mapW = S;
  readonly mapH = S;
  readonly core: RealmCore;
  readonly geo: RealmGeo;
  readonly lands: RealmLands;
  /** Milliseconds this plan took (the core's cold build when it was built for it, else just the copy). */
  readonly buildMs: number;
  readonly timings: PlanTimings;

  private readonly regionsInfo: RegionInfo[];
  private readonly districtsInfo: readonly DistrictInfo[];
  private readonly hubsInfo: HubInfo[];
  /** Per hub: its drawn plan, if it has one. */
  private readonly towns: readonly (Town | undefined)[];
  private readonly nodes: RouteNode[];
  private readonly edges: RouteEdge[];

  // realm state (saved by the realm, not the plan): woven lands, built works, lit beacons
  private readonly woven = new Set<number>();
  private readonly built = new Set<string>();
  private readonly lit = new Set<string>();

  // a one-tile memo: bandAt after districtAt on the same tile is free
  private mx = NaN;
  private my = NaN;
  private mDistrict = -1;

  /** The first town's middle and its land, the Hollow Stair's disc: where `wildAt` has a say. */
  private readonly first: { x: number; y: number; region: number } | null;
  private readonly stair: { d: number; x: number; y: number } | null;

  constructor(cfg: PlanConfig, state?: { woven?: Iterable<RegionId>; built?: Iterable<string>; lit?: Iterable<string> }) {
    if (cfg.mapW !== S || cfg.mapH !== S || cfg.chunk !== C) throw new Error(`a realm2 plan is ${S}x${S} in ${C}-tile chunks`);
    const t0 = performance.now();
    this.seed = cfg.seed >>> 0;
    this.genVersion = cfg.genVersion;
    const had = cores.has(`${this.seed}:${cfg.genVersion}`);
    this.core = realm2Core(this.seed, cfg.genVersion);
    this.geo = this.core.geo;
    this.lands = this.core.lands;
    this.regionsInfo = this.core.regions.map((r) => ({ ...r }));
    this.districtsInfo = this.core.districts;
    this.hubsInfo = this.core.hubs.map((h) => ({ ...h }));
    this.towns = this.hubsInfo.map((h) => townOf(h.id));
    const fh = this.hubsInfo.find((h) => h.id === FIRST_HUB);
    this.first = fh ? { x: fh.x, y: fh.y, region: fh.region } : null;
    this.stair = this.core.pockets.find((p) => this.districtsInfo[p.d].id === STAIR_POCKET) ?? null;
    this.nodes = this.core.nodes.map((n) => ({ ...n }));
    this.edges = this.core.edges.map((e) => ({ ...e }));
    if (state?.woven) for (const id of state.woven) this.woven.add(this.regionOf(id));
    else for (const r of REALM2_REGIONS) if (!r.seal) this.woven.add(this.regionOf(r.id));
    for (const w of state?.built ?? []) this.built.add(w);
    for (const b of state?.lit ?? []) this.lit.add(b);
    this.refresh();
    this.buildMs = performance.now() - t0;
    this.timings = had ? { geoMs: 0, landsMs: 0, roadsMs: 0, totalMs: this.buildMs, cached: true, joinMs: 0, unjoined: this.core.timings.unjoined } : this.core.timings;
  }

  private regionOf(id: string): number {
    const i = REGION_INDEX.get(id);
    if (i === undefined) throw new Error(`no region ${id}`);
    return i;
  }

  // ------------------------------------------------------------------ tile lookups
  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < S && y < S;
  }

  private locate(x: number, y: number): void {
    if (x === this.mx && y === this.my) return;
    this.mx = x;
    this.my = y;
    if (!this.inBounds(x, y)) {
      this.mDistrict = -1;
      return;
    }
    let d = this.core.regularDistrictAt(x, y);
    if (d >= 0)
      for (const p of this.core.pockets)
        if ((x - p.x) * (x - p.x) + (y - p.y) * (y - p.y) < p.r2) {
          d = p.d;
          break;
        }
    this.mDistrict = d;
  }

  /** The land a tile belongs to (index into `regions()`), -1 for open sea. */
  regionAt(x: number, y: number): number {
    this.locate(x, y);
    return this.mDistrict < 0 ? -1 : this.districtsInfo[this.mDistrict].region;
  }

  /** The district of a tile (index into `districts()`; a pocket inside its disc), -1 for open sea. */
  districtAt(x: number, y: number): number {
    this.locate(x, y);
    return this.mDistrict;
  }

  /** The district's sub-band (a pocket's own band inside its disc); NO_BAND on open sea. */
  bandAt(x: number, y: number): Band {
    this.locate(x, y);
    return this.mDistrict < 0 ? NO_BAND : this.districtsInfo[this.mDistrict].band;
  }

  /**
   * The ground's own level and band where the first town's haunts are set by hand or the Hollow Stair grades them
   * (firsthaunts.ts), else null: the district's band speaks. One truth: the haunts take it (chunk.ts), the worlds'
   * `bandAt` and `dangerAt`, the HUD, the maps and the signs read it. `d`: the tile's district, when it is known.
   */
  wildAt(x: number, y: number, d = this.districtAt(Math.floor(x), Math.floor(y))): Wild | null {
    if (d < 0) return null;
    x = Math.floor(x);
    y = Math.floor(y);
    if (this.stair && d === this.stair.d) return stairWild(x - this.stair.x, y - this.stair.y);
    const f = this.first;
    return f && !this.districtsInfo[d].pocket && this.districtsInfo[d].region === f.region ? firstWild(x - f.x, y - f.y) : null;
  }

  /** The first town's hunting grounds (their middles) and their levels, for the realm map. */
  firstGrounds(): { x: number; y: number; band: Band }[] {
    const f = this.first;
    if (!f || !this.regionsInfo[f.region].woven) return [];
    return FIRST_HAUNTS.map((r) => ({ x: f.x + r.at[0], y: f.y + r.at[1], band: r.levels })).filter((g) => this.wildAt(g.x, g.y));
  }

  /** The band shown for a tile: `wildAt`'s, else its district's. */
  groundBandAt(x: number, y: number): Band {
    x = Math.floor(x);
    y = Math.floor(y);
    return this.wildAt(x, y)?.band ?? this.bandAt(x, y);
  }

  /** The family (today's zone key, 1-4) of the tile's land: monsters, nodes, herbs and ground (WorldLike.zoneAt). */
  familyAt(x: number, y: number): number {
    const r = this.regionAt(x, y);
    return r < 0 ? 0 : this.regionsInfo[r].family;
  }

  /** Ground no monster fights on: the stamp of every woven hub, or what a town's plan says of itself. */
  safeAt(x: number, y: number): boolean {
    for (let i = 0; i < this.hubsInfo.length; i++) {
      const h = this.hubsInfo[i];
      if (!h.woven) continue;
      const t = this.towns[i];
      if ((!t || t.plan.safe.square) && Math.abs(x - h.x) < h.safe && Math.abs(y - h.y) < h.safe) return true;
      if (t && insideTown(t, x - h.x, y - h.y, t.plan.safe.outline)) return true;
    }
    return false;
  }

  /** The generation chunk of a tile (population2 `chunkOf`). */
  chunkOf(x: number, y: number): number {
    return (y >> 6) * N + (x >> 6);
  }

  /** The generation chunk under a tile as the world has it: sea, land, or crossed by a barrier border; its main land. */
  cellAt(x: number, y: number): CellInfo {
    const cx = Math.min(N - 1, Math.max(0, x >> 6));
    const cy = Math.min(N - 1, Math.max(0, y >> 6));
    return this.core.cells[cy * N + cx];
  }

  /** Is the border between two lands a barrier (a river, ridge, cliff or chasm between them, or lands kept apart)? */
  barrierBetween(a: number, b: number): boolean {
    return a >= 0 && b >= 0 && a !== b && PAIR_FEATURE[a * LN + b] !== 'none';
  }

  /** The sketch's feature between two lands ('apart' when they should never meet). */
  borderFeature(a: number, b: number): SketchFeature | 'apart' {
    return PAIR_FEATURE[a * LN + b];
  }

  // the geography (geo.ts) and the lands' looks (lands.ts)
  /** How far inland a tile is (tiles, roughly): <= 0 is sea. */
  landnessAt(x: number, y: number): number {
    return this.geo.landnessAt(x, y);
  }
  /** Height of the ground, 0 at sea level, about 1 on the highest peaks. */
  elevationAt(x: number, y: number): number {
    return this.geo.elevationAt(x, y);
  }
  /** Open water on a tile: the sea, a lake or a river ('' on dry land). */
  waterAt(x: number, y: number): Water {
    return this.geo.waterAt(x, y);
  }
  /** The ground's look: water, or the geography's biome as the tile's land wears it. */
  biomeAt(x: number, y: number): Biome {
    const b: GeoBiome = this.geo.biomeAt(x, y);
    if (b === 'sea' || b === 'lake' || b === 'river') return b;
    return this.lands.landBiome(this.regionAt(x, y), b, x, y);
  }
  moistureAt(x: number, y: number): number {
    return this.geo.moistureAt(x, y);
  }
  temperatureAt(x: number, y: number): number {
    return this.geo.temperatureAt(x, y);
  }
  heatAt(x: number, y: number): number {
    return this.geo.heatAt(x, y);
  }
  slopeAt(x: number, y: number): number {
    return this.geo.slopeAt(x, y);
  }
  coastDistanceAt(x: number, y: number): number {
    return this.geo.coastDistanceAt(x, y);
  }
  /** The river (index into `rivers()`) or lake (into `lakes()`) over a tile, -1 if none. */
  riverAt(x: number, y: number): number {
    return this.geo.riverAt(x, y);
  }
  lakeAt(x: number, y: number): number {
    return this.geo.lakeAt(x, y);
  }
  rivers(): readonly GeoRiver[] {
    return this.geo.rivers();
  }
  lakes(): readonly GeoLake[] {
    return this.geo.lakes();
  }
  ranges(): readonly GeoRange[] {
    return this.geo.ranges();
  }
  mainRiver(): GeoCourse | null {
    return this.geo.mainRiver();
  }

  // ------------------------------------------------------------------ realm state
  private crossingOpen(n: RouteNode): boolean {
    const def = REALM2_CROSSINGS.find((c) => c.id === n.id)!;
    return n.joins.every((r) => this.woven.has(r)) && (!def.work || this.built.has(def.work));
  }

  private refresh(): void {
    for (const r of this.regionsInfo) r.woven = this.woven.has(r.index);
    for (const h of this.hubsInfo) h.woven = this.woven.has(h.region);
    for (const n of this.nodes) n.open = n.kind === 'crossing' ? this.crossingOpen(n) : this.woven.has(n.region);
    for (const e of this.edges) e.open = this.nodes[e.ai].open && this.nodes[e.bi].open;
  }

  isWoven(region: RegionId | number): boolean {
    return this.woven.has(typeof region === 'number' ? region : this.regionOf(region));
  }

  /** Weave a land in (its threshold work done or a realm event): its hubs, roads and crossings open. */
  weave(region: RegionId): void {
    this.woven.add(this.regionOf(region));
    this.refresh();
  }

  /** Replace the woven set (a realm's saved state). */
  setWoven(regions: Iterable<RegionId>): void {
    this.woven.clear();
    for (const r of regions) this.woven.add(this.regionOf(r));
    this.refresh();
  }

  /** A work is finished: a crossing work opens its crossing, a threshold work weaves its land. */
  build(work: string): void {
    const def = REALM2_WORKS.find((w) => w.id === work);
    if (!def) throw new Error(`no work ${work}`);
    this.built.add(work);
    if (def.weaves) this.woven.add(this.regionOf(def.weaves));
    this.refresh();
  }

  /** The realm state to save (S2.1: the server's `realms/<id>/state`), in a stable order: woven lands, built works,
   * lit beacons. A plan made with it (`new RealmPlan(cfg, state)`) is in the same state. */
  state(): { woven: RegionId[]; built: string[]; lit: string[] } {
    return {
      woven: this.regionsInfo.filter((r) => this.woven.has(r.index)).map((r) => r.id),
      built: [...this.built].sort(),
      lit: [...this.lit].sort(),
    };
  }

  setLit(beacon: string, on: boolean): void {
    if (!REALM2_BEACONS.some((b) => b.id === beacon)) throw new Error(`no beacon ${beacon}`);
    if (on) this.lit.add(beacon);
    else this.lit.delete(beacon);
  }

  // ------------------------------------------------------------------ the interface population2 asks (map2 §8)
  regions(): readonly RegionInfo[] {
    return this.regionsInfo;
  }

  regionName(index: number): string {
    return this.regionsInfo[index]?.name ?? 'the open sea';
  }

  districts(region?: RegionId | number): readonly DistrictInfo[] {
    if (region === undefined) return this.districtsInfo;
    const r = typeof region === 'number' ? region : this.regionOf(region);
    return this.regionsInfo[r].districts.map((d) => this.districtsInfo[d]);
  }

  hubs(): readonly HubInfo[] {
    return this.hubsInfo;
  }

  /** The start hubs of woven lands (the start picker's cards). */
  startHubs(): readonly HubInfo[] {
    return this.hubsInfo.filter((h) => h.start && h.woven);
  }

  hub(id: string): HubInfo | undefined {
    return this.hubsInfo.find((h) => h.id === id);
  }

  /** The nearest woven hub (any hub with `any`), by straight distance. */
  nearestHub(x: number, y: number, any = false): HubInfo | null {
    let best: HubInfo | null = null;
    let bestD = Infinity;
    for (const h of this.hubsInfo) {
      if (!any && !h.woven) continue;
      const d = (x - h.x) * (x - h.x) + (y - h.y) * (y - h.y);
      if (d < bestD) (bestD = d), (best = h);
    }
    return best;
  }

  /** Woven lands whose band holds a level (or meets a band), best centred first; the nearest bands when none does. */
  regionsForBand(band: number | Band): readonly RegionInfo[] {
    const [lo, hi] = typeof band === 'number' ? [band, band] : band;
    const mid = (lo + hi) / 2;
    const live = this.regionsInfo.filter((r) => r.woven && r.role !== 'sealed');
    const gap = (r: RegionInfo) => Math.max(r.band[0] - hi, lo - r.band[1], 0);
    const g = Math.min(...live.map(gap));
    return live
      .filter((r) => gap(r) === g)
      .sort((a, b) => Math.abs((a.band[0] + a.band[1]) / 2 - mid) - Math.abs((b.band[0] + b.band[1]) / 2 - mid) || a.index - b.index);
  }

  /** The L2 route graph: nodes (hubs, crossings, districts, pockets, beacon sites) and road edges with `open`. */
  routes(): { nodes: readonly RouteNode[]; edges: readonly RouteEdge[] } {
    return { nodes: this.nodes, edges: this.edges };
  }

  node(id: string): RouteNode | undefined {
    const i = this.core.nodeIndex.get(id);
    return i === undefined ? undefined : this.nodes[i];
  }

  /** The quickest road from node a to node b over open edges (all edges with `all`), by travel cost: its legs, or null. */
  routeBetween(a: string, b: string, all = false): RouteLeg[] | null {
    const ai = this.core.nodeIndex.get(a);
    const bi = this.core.nodeIndex.get(b);
    if (ai === undefined || bi === undefined) return null;
    const n = this.nodes.length;
    const dist = new Float64Array(n).fill(Infinity);
    const via = new Int32Array(n).fill(-1);
    const done = new Uint8Array(n);
    dist[ai] = 0;
    for (;;) {
      let u = -1;
      for (let i = 0; i < n; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
      if (u < 0 || u === bi) break;
      done[u] = 1;
      for (const ei of this.core.adj[u]) {
        const e = this.edges[ei];
        if (!all && !e.open) continue;
        const v = e.ai === u ? e.bi : e.ai;
        if (dist[u] + e.cost < dist[v]) (dist[v] = dist[u] + e.cost), (via[v] = ei);
      }
    }
    if (dist[bi] === Infinity) return null;
    const legs: RouteLeg[] = [];
    let v = bi;
    while (v !== ai) {
      const e = this.edges[via[v]];
      const reversed = e.ai === v;
      const u = reversed ? e.bi : e.ai;
      legs.push({ edge: e, from: this.nodes[u].id, to: this.nodes[v].id, len: e.len, cost: e.cost, kind: e.kind, reversed });
      v = u;
    }
    return legs.reverse();
  }

  /** The point `dist` tiles along a leg from its start (clamped to the leg). */
  pointAlong(leg: RouteLeg, dist: number): [number, number] {
    const e = leg.edge;
    let d = leg.reversed ? e.len - dist : dist;
    d = d < 0 ? 0 : d > e.len ? e.len : d;
    const cum = e.cum;
    let lo = 0;
    let hi = cum.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (cum[m] <= d) lo = m;
      else hi = m;
    }
    const seg = cum[hi] - cum[lo];
    const t = seg > 0 ? (d - cum[lo]) / seg : 0;
    const [x0, y0] = e.points[lo];
    const [x1, y1] = e.points[hi];
    return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
  }

  /** Seconds of road from node a to node b at `speed` tiles/s, climbs and fords included (Infinity with no open road). */
  travelTime(a: string, b: string, speed = WALK_SPEED): number {
    const legs = this.routeBetween(a, b);
    if (!legs) return Infinity;
    let cost = 0;
    for (const l of legs) cost += l.cost;
    return cost / speed;
  }

  /** The Beacon Line: sites, their chain, lit and linked (map2 §2.6). */
  line(): BeaconInfo[] {
    const byId = new Map(REALM2_BEACONS.map((b) => [b.id, b]));
    const linked = new Map<string, boolean>();
    const isRoot = (id: string) => {
      const b = byId.get(id)!;
      return !b.after && (!b.rootWhen || this.isWoven(b.rootWhen));
    };
    const link = (id: string, depth: number): boolean => {
      if (linked.has(id)) return linked.get(id)!;
      const b = byId.get(id)!;
      const ok = depth < 64 && this.lit.has(id) && (isRoot(id) || (!!b.after && link(b.after, depth + 1)));
      linked.set(id, ok);
      return ok;
    };
    return REALM2_BEACONS.map((b) => {
      const n = this.nodes[this.core.nodeIndex.get(b.id)!];
      return { id: b.id, name: b.name, x: n.x, y: n.y, region: n.region, after: b.after ?? null, root: isRoot(b.id), lit: this.lit.has(b.id), linked: link(b.id, 0) };
    });
  }

  /** Threshold works, crossing works and donation slots, with what can take goods now. */
  works(): WorkInfo[] {
    const nextOrder = Math.min(...this.regionsInfo.filter((r) => !r.woven && r.order > 0).map((r) => r.order));
    return REALM2_WORKS.map((def) => {
      const built = this.built.has(def.id);
      let available: boolean;
      if (def.weaves) {
        const r = this.regionsInfo[this.regionOf(def.weaves)];
        available = !built && !r.woven && r.order === nextOrder;
      } else available = !built && (!def.after || this.isWoven(def.after));
      return { def, built, available };
    });
  }
}

