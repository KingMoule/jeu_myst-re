// Realm 2.0, Map 2.0 R1.1 (docs/design/map2.md §2, §4.1, §5 L2, §8): the macro pass. `RealmPlan` turns the sketch
// (data/realm2.ts) and a seed into an organic world: geography first (a coast with bays and capes, long meandering
// ridgelines, the Sallowrun running downhill from the northern heights to the sea, tributaries and lakes from real
// drainage, biomes by height and moisture), then lands and districts whose borders follow that geography (rivers,
// ridgelines, coasts, streams, forest edges; no grid lines, nothing concentric: bands follow road order), then the
// route graph (L2) with roads that follow the ground and `open` edges. The sketch only says roughly where each land
// sits. Pure and deterministic: the same seed gives the same plan in Node and every browser. **Exact maths only**:
// integer hashing (Math.imul, shifts), + - * /, Math.floor, Math.sqrt and the repo's value noise; no sin, cos, hypot,
// pow or exp (a test scans this file). Tile lookups are pure (grid fields read bilinearly plus seeded detail), so
// chunks (R1.2) can ask any tile in any order. The solo game never builds a plan.
import { fbm, RNG } from '../../core/rng';
import {
  HUB_KIT,
  REALM2_BEACONS,
  REALM2_CELL,
  REALM2_CELLS,
  REALM2_CROSSINGS,
  REALM2_HUBS,
  REALM2_POCKETS,
  REALM2_REGIONS,
  REALM2_RELIEF,
  REALM2_SIZE,
  REALM2_SKETCH,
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

/** What the plan needs of a realm config (server-s1 §10: `{ plan: 'realm2', mapW: 2048, mapH: 2048, chunk: 64 }`). */
export type PlanConfig = Pick<RealmConfig, 'seed' | 'mapW' | 'mapH' | 'chunk' | 'genVersion'>;

/** Walking speed in tiles per second (map2 §2.1), the default for `travelTime`. */
export const WALK_SPEED = 4.4;
/** No band: open sea. */
export const NO_BAND: Band = Object.freeze([0, 0]) as unknown as Band;

export type Water = '' | 'sea' | 'lake' | 'river' | 'stream';
export type Biome = Exclude<Water, ''> | 'beach' | 'marsh' | 'meadow' | 'woods' | 'forest' | 'heath' | 'ashland' | 'emberwood' | 'moor' | 'snow' | 'rock' | 'chasm';

const C = REALM2_CELL;
const N = REALM2_CELLS;
const S = REALM2_SIZE;
const LAND = 0;
const SEA = 1;
const BAR = 2;
const RIVER = 1;
const RIDGE = 2;
const CLIFF = 3;
const CHASM = 4;
const FAMS = ['', 'river', 'ridge', 'cliff', 'chasm'] as const;
/** The geography grid: a node every G tiles (fields are read bilinearly between nodes). */
const G = 16;
const GN = S / G + 1;
const GNN = GN * GN;
/** The road grid: a node every RG tiles (A* for the roads). */
const RG = 32;
const RN = S / RG + 1;
const RNN = RN * RN;
const DI = [1, -1, 0, 0, 1, 1, -1, -1];
const DJ = [0, 0, 1, -1, 1, -1, 1, -1];
const DL = [1, 1, 1, 1, 1.4142135623730951, 1.4142135623730951, 1.4142135623730951, 1.4142135623730951];
/** Streams start where this many geography nodes drain through (~10,000 tiles of catchment). */
const STREAM_ACC = 40;
/** Lakes: depressions at least this deep (height units) over at least LAKE_MIN nodes. */
const LAKE_DEPTH = 0.004;
const LAKE_MIN = 3;
const LAKE_CAP = 0.03;
const RIVER_VALLEY = 140;
/**
 * The sketch is bent as a whole before anything is drawn from it: a smooth displacement (up to WARP_A tiles, features
 * WARP_L wide, fading near the map edge) small enough to stay one-to-one, so every line, land and seed bends together
 * and nothing swaps sides.
 */
const WARP_A = 190;
const WARP_L = 1000;

/** 32-bit integer mix (exact on every engine). */
export function mix(a: number, b: number): number {
  let h = Math.imul(a ^ 0x2545f491, 0x9e3779b1) ^ Math.imul((b + 0x6d2b79f5) | 0, 0x85ebca77);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
}

const smooth01 = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const orient = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
/** Do segments ab and cd meet (touching counts)? Exact on integer coordinates. */
function segMeet(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): boolean {
  const d1 = orient(cx, cy, dx, dy, ax, ay);
  const d2 = orient(cx, cy, dx, dy, bx, by);
  if ((d1 > 0 && d2 > 0) || (d1 < 0 && d2 < 0)) return false;
  const d3 = orient(ax, ay, bx, by, cx, cy);
  const d4 = orient(ax, ay, bx, by, dx, dy);
  if ((d3 > 0 && d4 > 0) || (d3 < 0 && d4 < 0)) return false;
  if (d1 === 0 && d2 === 0 && d3 === 0 && d4 === 0)
    return Math.max(ax, bx) >= Math.min(cx, dx) && Math.max(cx, dx) >= Math.min(ax, bx) && Math.max(ay, by) >= Math.min(cy, dy) && Math.max(cy, dy) >= Math.min(ay, by);
  return true;
}

class Heap {
  private readonly a: number[] = [];
  constructor(private readonly key: Float64Array) {}
  get size(): number {
    return this.a.length;
  }
  private less(i: number, j: number): boolean {
    const ki = this.key[this.a[i]];
    const kj = this.key[this.a[j]];
    return ki < kj || (ki === kj && this.a[i] < this.a[j]);
  }
  push(n: number): void {
    const a = this.a;
    a.push(n);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(i, p)) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop(): number {
    const a = this.a;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        let m = i;
        if (l < a.length && this.less(l, m)) m = l;
        if (l + 1 < a.length && this.less(l + 1, m)) m = l + 1;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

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
  /** A tile inside the district near its middle (the pocket's centre for a pocket). */
  centre: readonly [number, number];
  /** Sampled area (every 16th tile). */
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
  /** Half the stamp: the safe square is |dx|, |dy| < safe. */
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
  /** The band faced on it: the higher end's, or the crossing's guard. */
  band: Band;
  /** A dangerous shortcut (map2 §2.5). */
  shortcut: boolean;
  /** The crossing at one end, if exactly one end is a crossing (a crossing-to-crossing road carries none). */
  crossing?: string;
  open: boolean;
  /** The road from a to b, tile coordinates. */
  points: readonly (readonly [number, number])[];
  /** Distance from `a` at each point. */
  cum: readonly number[];
}

/** One edge of a route, walked from `from` to `to`. */
export interface RouteLeg {
  edge: RouteEdge;
  from: string;
  to: string;
  len: number;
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

/** A barrier line: the Sallowrun, a ridgeline, the Scald's cliff or the Ravel. */
export interface BarrierLine {
  kind: 'river' | 'ridge' | 'cliff' | 'chasm';
  points: readonly (readonly [number, number])[];
  /** Crossing points on it (bridges, fords, passes, the ladder). */
  passes: readonly (readonly [number, number])[];
}

/** A stream: a tributary traced from real drainage, source to mouth. */
export interface Stream {
  points: readonly (readonly [number, number])[];
  /** Water half-width at each point (tiles). */
  width: readonly number[];
}

export interface CellInfo {
  kind: 'land' | 'sea' | 'barrier';
  barrier: (typeof FAMS)[number];
  /** The sketch region of a land cell (-1 otherwise). */
  region: number;
  ch: string;
}

interface Line {
  kind: BarrierLine['kind'];
  pts: [number, number][];
  cum: number[];
  h: number;
  w: number;
  passes: [number, number][];
}

interface CrossingRt {
  def: CrossingDef;
  node: number;
  joins: number[];
  /** Side cells, one per land joined, with the foot of the crossing on that side. */
  sides: { cell: number; region: number; px: number; py: number }[];
  x: number;
  y: number;
}

/** Build the realm 2.0 plan on this seed (default size and chunk). */
export function realm2Plan(seed: number): RealmPlan {
  return new RealmPlan({ seed, mapW: S, mapH: S, chunk: C, genVersion: 1 });
}

export class RealmPlan {
  readonly seed: number;
  readonly genVersion: number;
  readonly mapW = S;
  readonly mapH = S;
  /** Milliseconds the macro pass took. */
  readonly buildMs: number;

  // the sketch (a coarse guide)
  private readonly kind = new Uint8Array(N * N);
  private readonly fam = new Uint8Array(N * N);
  private readonly cellRegion = new Int8Array(N * N).fill(-1);
  private readonly fallback = new Int8Array(N * N).fill(-1);
  private readonly regionIndex = new Map<string, number>();

  // barrier lines and their segments per sketch cell
  private readonly lines: Line[] = [];
  private readonly cellSegs: number[][] = [];
  /** Per sketch cell: barrier segments whose box (plus 2 tiles) meets it, for crossing tests. */
  private readonly cellCut: number[][] = [];
  private readonly ld = new Float64Array(8);
  private readonly ls = new Float64Array(8);

  // geography fields on the G grid
  private readonly landN = new Float64Array(GNN);
  private readonly el = new Float64Array(GNN);
  private readonly rockN = new Float64Array(GNN);
  private readonly moist = new Float64Array(GNN);
  private readonly lakeSurf = new Float64Array(GNN).fill(-9);
  private readonly acc = new Float64Array(GNN);
  private readonly stream = new Uint8Array(GNN);
  /** Streams widened by a node: a border front has to step on it to cross. */
  private readonly sband = new Uint8Array(GNN);
  private readonly lbl = new Int16Array(GNN).fill(-1);
  private readonly dlbl = new Int16Array(GNN).fill(-1);
  private readonly blk = new Uint8Array(GNN);
  private readonly streamsList: Stream[] = [];
  /** Per sketch cell: stream segments near it (stream index << 16 | segment). */
  private readonly cellStreams: number[][] = [];
  private readonly sl: number;
  private readonly se: number;
  private readonly sj: number;
  private readonly sw1: number;
  private readonly sw2: number;
  /** Line vertices made from sketch cells: cell -> [line, vertex on the map, vertex in sketch space]. */
  /** Land cells a barrier line runs into and stops: their land is seeded there, so it fills round the line's end. */
  private readonly endCells: number[] = [];
  private readonly cellVertex = new Map<number, { line: number; at: [number, number]; raw: [number, number] }>();

  // regions and districts
  private readonly regionsInfo: RegionInfo[] = [];
  private readonly districtsInfo: DistrictInfo[] = [];
  private readonly siteX: number[][] = [];
  private readonly siteY: number[][] = [];
  private readonly siteD: number[][] = [];
  private readonly pocketsOf: { x: number; y: number; r2: number; d: number }[][] = [];

  // hubs, crossings, beacons, routes
  private readonly hubsInfo: HubInfo[] = [];
  private readonly crossingsRt: CrossingRt[] = [];
  private readonly nodes: RouteNode[] = [];
  private readonly nodeIndex = new Map<string, number>();
  private readonly edges: RouteEdge[] = [];
  private readonly adj: number[][] = [];

  // realm state (saved by the realm, not the plan): woven lands, built works, lit beacons
  private readonly woven = new Set<number>();
  private readonly built = new Set<string>();
  private readonly lit = new Set<string>();

  // a one-tile memo: bandAt after districtAt on the same tile is free
  private mx = -1;
  private my = -1;
  private mRegion = -1;
  private mDistrict = -1;

  constructor(cfg: PlanConfig, state?: { woven?: Iterable<RegionId>; built?: Iterable<string>; lit?: Iterable<string> }) {
    if (cfg.mapW !== S || cfg.mapH !== S || cfg.chunk !== C) throw new Error(`a realm2 plan is ${S}x${S} in ${C}-tile chunks`);
    const t0 = performance.now();
    this.seed = cfg.seed >>> 0;
    this.genVersion = cfg.genVersion;
    this.sl = mix(this.seed, 31);
    this.se = mix(this.seed, 32);
    this.sj = mix(this.seed, 33);
    this.sw1 = mix(this.seed, 50);
    this.sw2 = mix(this.seed, 51);
    this.parseSketch();
    this.traceRiver();
    this.traceBarriers();
    this.indexLines();
    this.placeCrossings();
    this.shapeLand();
    this.drain();
    this.claimRegions();
    this.placeDistricts();
    this.measureDistricts();
    this.placeHubs();
    this.placeGates();
    this.buildRoutes();
    if (state?.woven) for (const id of state.woven) this.woven.add(this.regionOf(id));
    else for (const r of REALM2_REGIONS) if (!r.seal) this.woven.add(this.regionOf(r.id));
    for (const w of state?.built ?? []) this.built.add(w);
    for (const b of state?.lit ?? []) this.lit.add(b);
    this.refresh();
    this.buildMs = performance.now() - t0;
  }

  // ------------------------------------------------------------------ the sketch
  private parseSketch(): void {
    if (REALM2_SKETCH.length !== N || REALM2_SKETCH.some((row) => row.length !== N)) throw new Error('realm2 sketch must be 32x32');
    const ch = (cx: number, cy: number) => (cx < 0 || cy < 0 || cx >= N || cy >= N ? '~' : REALM2_SKETCH[cy][cx]);
    const famOf = (c: string) => (c === '=' ? RIVER : c === '^' ? RIDGE : c === '!' ? CLIFF : c === '#' ? CHASM : 0);
    const markers = new Set<string>(['*', ...REALM2_HUBS.map((h) => h.mark), ...REALM2_POCKETS.map((p) => p.mark)]);
    REALM2_REGIONS.forEach((r, i) => this.regionIndex.set(r.id, i));
    for (let cy = 0; cy < N; cy++)
      for (let cx = 0; cx < N; cx++) {
        const c = cy * N + cx;
        const k = ch(cx, cy);
        if (k === '~') this.kind[c] = SEA;
        else if (famOf(k)) {
          this.kind[c] = BAR;
          this.fam[c] = famOf(k);
        } else if (k === '+' || k === 'x') {
          this.kind[c] = BAR;
          this.fam[c] = famOf(ch(cx, cy - 1)) || famOf(ch(cx, cy + 1)) || famOf(ch(cx - 1, cy)) || famOf(ch(cx + 1, cy));
          if (!this.fam[c]) throw new Error(`crossing at ${cx},${cy} is on no barrier`);
        } else if (this.regionIndex.has(k)) {
          this.kind[c] = LAND;
          this.cellRegion[c] = this.regionIndex.get(k)!;
        } else if (markers.has(k)) this.kind[c] = LAND;
        else throw new Error(`unknown sketch mark '${k}' at ${cx},${cy}`);
      }
    // markers: the region of most of their four land neighbours (first counted wins a tie: N, W, E, S)
    for (let c = 0; c < N * N; c++) {
      if (this.kind[c] !== LAND || this.cellRegion[c] >= 0) continue;
      const counts = new Map<number, number>();
      let best = -1;
      for (const n of this.around4(c)) {
        if (n < 0 || this.kind[n] !== LAND || this.cellRegion[n] < 0) continue;
        const r = this.cellRegion[n];
        counts.set(r, (counts.get(r) ?? 0) + 1);
        if (best < 0 || counts.get(r)! > counts.get(best)!) best = r;
      }
      if (best < 0) throw new Error(`marker at ${c % N},${(c / N) | 0} has no land around it`);
      this.cellRegion[c] = best;
    }
    const q: number[] = [];
    for (let c = 0; c < N * N; c++) if (this.kind[c] === LAND) (this.fallback[c] = this.cellRegion[c]), q.push(c);
    for (let i = 0; i < q.length; i++)
      for (const n of this.around4(q[i]))
        if (n >= 0 && this.fallback[n] < 0) {
          this.fallback[n] = this.fallback[q[i]];
          q.push(n);
        }
    const neigh: Set<RegionId>[] = REALM2_REGIONS.map(() => new Set<RegionId>());
    for (let c = 0; c < N * N; c++) {
      if (this.kind[c] !== LAND) continue;
      for (const n of this.around4(c))
        if (n >= 0 && this.kind[n] === LAND && this.cellRegion[n] !== this.cellRegion[c]) neigh[this.cellRegion[c]].add(REALM2_REGIONS[this.cellRegion[n]].id);
    }
    REALM2_CROSSINGS.forEach((def) => {
      const at = def.at[1] * N + def.at[0];
      const sides: { cell: number; region: number; px: number; py: number }[] = [];
      if (def.to) {
        const to = def.to[1] * N + def.to[0];
        if (this.kind[at] !== LAND || this.kind[to] !== LAND || Math.abs(def.at[0] - def.to[0]) + Math.abs(def.at[1] - def.to[1]) !== 1)
          throw new Error(`land road ${def.id} must join two neighbouring land cells`);
        sides.push({ cell: at, region: this.cellRegion[at], px: 0, py: 0 }, { cell: to, region: this.cellRegion[to], px: 0, py: 0 });
      } else {
        const k = REALM2_SKETCH[def.at[1]][def.at[0]];
        if (k !== '+' && k !== 'x') throw new Error(`crossing ${def.id} is not on a + or x`);
        for (const n of this.around4(at)) if (n >= 0 && this.kind[n] === LAND) sides.push({ cell: n, region: this.cellRegion[n], px: 0, py: 0 });
      }
      const joins = [...new Set(sides.map((s) => s.region))];
      if (joins.length < 2) throw new Error(`crossing ${def.id} joins fewer than two lands`);
      for (const a of joins) for (const b of joins) if (a !== b) neigh[a].add(REALM2_REGIONS[b].id);
      this.crossingsRt.push({ def, node: -1, joins, sides, x: 0, y: 0 });
    });
    REALM2_REGIONS.forEach((def, i) => {
      this.regionsInfo.push({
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
        neighbours: [...neigh[i]].sort(),
        districts: [],
      });
    });
  }

  /** N, W, E, S neighbours (-1 off the sketch). */
  private around4(c: number): number[] {
    const cx = c % N;
    const cy = (c / N) | 0;
    return [cy > 0 ? c - N : -1, cx > 0 ? c - 1 : -1, cx < N - 1 ? c + 1 : -1, cy < N - 1 ? c + N : -1];
  }

  private regionOf(id: string): number {
    const i = this.regionIndex.get(id);
    if (i === undefined) throw new Error(`no region ${id}`);
    return i;
  }

  private cellOfMark(mark: string): number {
    for (let cy = 0; cy < N; cy++) {
      const cx = REALM2_SKETCH[cy].indexOf(mark);
      if (cx >= 0) return cy * N + cx;
    }
    throw new Error(`no '${mark}' in the sketch`);
  }

  /** A sketch cell's middle in sketch space (before the bend). */
  private rawCentre(c: number): [number, number] {
    return [(c % N) * C + C / 2, ((c / N) | 0) * C + C / 2];
  }

  /** A sketch cell's middle on the map. */
  private centreOf(c: number): [number, number] {
    const [x, y] = this.rawCentre(c);
    return this.fwd(x, y);
  }

  private disp(x: number, y: number): [number, number] {
    const f = smooth01((Math.min(x, y, S - x, S - y) - 40) / 260);
    if (f <= 0) return [0, 0];
    return [(fbm(x / WARP_L, y / WARP_L, this.sw1, 2) - 0.5) * 2 * WARP_A * f, (fbm(x / WARP_L, y / WARP_L, this.sw2, 2) - 0.5) * 2 * WARP_A * f];
  }

  /** Sketch space to the map (whole tiles). */
  private fwd(x: number, y: number): [number, number] {
    const [dx, dy] = this.disp(x, y);
    return [Math.floor(x + dx + 0.5), Math.floor(y + dy + 0.5)];
  }

  /** The map to sketch space (fixed-point inverse of the bend). */
  private inv(x: number, y: number): [number, number] {
    let qx = x;
    let qy = y;
    for (let i = 0; i < 5; i++) {
      const [dx, dy] = this.disp(qx, qy);
      qx = x - dx;
      qy = y - dy;
    }
    return [qx, qy];
  }

  /** Bilinear read of a per-sketch-cell value between cell centres. */
  private cellField(f: ArrayLike<number>, x: number, y: number): number {
    let u = (x - C / 2) / C;
    let v = (y - C / 2) / C;
    u = u < 0 ? 0 : u > N - 1 ? N - 1 : u;
    v = v < 0 ? 0 : v > N - 1 ? N - 1 : v;
    const i = Math.min(N - 2, Math.floor(u));
    const j = Math.min(N - 2, Math.floor(v));
    const fx = u - i;
    const fy = v - j;
    const k = j * N + i;
    const a = f[k] + (f[k + 1] - f[k]) * fx;
    const b = f[k + N] + (f[k + N + 1] - f[k + N]) * fx;
    return a + (b - a) * fy;
  }

  // ------------------------------------------------------------------ barrier lines
  /** The Sallowrun: from its source in the northern heights down its valley to the southern sea, meandering. */
  private traceRiver(): void {
    const rows = new Map<number, number>();
    for (let c = 0; c < N * N; c++) if (this.kind[c] === BAR && this.fam[c] === RIVER) rows.set((c / N) | 0, c % N);
    const r0 = Math.min(...rows.keys());
    const r1 = Math.max(...rows.keys());
    for (let r = r0; r <= r1; r++) if (!rows.has(r)) throw new Error('the river must run one cell per row');
    const sR = mix(this.seed, 21);
    const pts: [number, number][] = [];
    // it rises two cells in from the northern sea; the spur walls the heights above its source
    const top = Math.min(r1, r0 + 2);
    for (let y = top * C + C / 2; y <= S; y += 32) {
      const u = (y - C / 2) / C;
      const r = Math.min(r1, Math.floor(u));
      const nx = rows.get(Math.min(r1, r + 1))!;
      const t = r >= r1 ? 0 : u - r;
      const base = (rows.get(r)! + (nx - rows.get(r)!) * t) * C + C / 2;
      const m = (fbm(y / 260, 0.37, sR, 3) - 0.5) * 2 * 50 + (fbm(y / 70, 5.1, sR + 7, 2) - 0.5) * 2 * 14;
      pts.push([Math.floor(base + m), y]);
    }
    const world = pts.map(([x, y]) => this.fwd(x, y));
    for (let r = top; r <= r1; r++) this.cellVertex.set(r * N + rows.get(r)!, { line: 0, at: world[(r - top) * 2], raw: pts[(r - top) * 2] });
    this.lines.push(this.makeLine('river', world, 0, 0));
    // the spur: a short ridge from the source north to the sea closes the heights between the two banks
    const [sx, sy] = pts[0];
    const spur: [number, number][] = [];
    for (let y = sy; y >= 0; y -= 32) spur.push([sx + Math.floor((fbm(y / 90, 9.3, sR + 3, 2) - 0.5) * 24), y]);
    spur[0] = [sx, sy];
    this.lines.push(this.makeLine('ridge', spur.map(([x, y]) => this.fwd(x, y)), 0.5, 56));
  }

  /** Ridgelines, the Scald and the Ravel: each run of sketch cells becomes one long meandering line, sealed at its ends. */
  private traceBarriers(): void {
    const seen = new Uint8Array(N * N);
    const trims: [number, boolean, boolean][] = [];
    for (let c0 = 0; c0 < N * N; c0++) {
      const f = this.fam[c0];
      if (this.kind[c0] !== BAR || f === RIVER || seen[c0]) continue;
      // the component, then an end, then a walk
      const comp: number[] = [];
      const q = [c0];
      seen[c0] = 1;
      while (q.length) {
        const c = q.pop()!;
        comp.push(c);
        for (const n of this.around4(c)) if (n >= 0 && !seen[n] && this.kind[n] === BAR && this.fam[n] === f) (seen[n] = 1), q.push(n);
      }
      const inComp = new Set(comp);
      const deg = (c: number) => this.around4(c).filter((n) => inComp.has(n)).length;
      let start = comp.reduce((m, c) => (deg(c) <= 1 && c < m ? c : m), Infinity);
      if (start === Infinity) start = Math.min(...comp);
      const path = [start];
      const used = new Set([start]);
      for (;;) {
        const last = path[path.length - 1];
        const next = this.around4(last).filter((n) => inComp.has(n) && !used.has(n));
        if (!next.length) break;
        path.push(next[0]);
        used.add(next[0]);
      }
      // vertices every 32 tiles, extended past the ends: through the sea to the map edge, into the barrier it meets
      // (trimmed just past that line below), or half a cell into open land
      const pts: [number, number][] = [];
      const dirAt = (a: number, b: number): [number, number] => [(b % N) - (a % N), ((b / N) | 0) - ((a / N) | 0)];
      const extend = (end: number, d: [number, number]): { pts: [number, number][]; trim: boolean } => {
        const out: [number, number][] = [];
        const ex = (end % N) + d[0];
        const ey = ((end / N) | 0) + d[1];
        const nb = ex >= 0 && ey >= 0 && ex < N && ey < N ? ey * N + ex : -1;
        const [x0, y0] = this.rawCentre(end);
        let len = C / 2 + 24;
        if (nb >= 0 && this.kind[nb] === LAND) this.endCells.push(nb);
        if (nb < 0 || this.kind[nb] === SEA) len = d[0] > 0 ? S - x0 : d[0] < 0 ? x0 : d[1] > 0 ? S - y0 : y0;
        else if (this.kind[nb] === BAR) len = this.fam[nb] === RIVER ? C + 64 : C + 32;
        for (let k = 32; k < len; k += 32) out.push([x0 + d[0] * k, y0 + d[1] * k]);
        out.push([x0 + d[0] * len, y0 + d[1] * len]);
        return { pts: out, trim: nb >= 0 && this.kind[nb] === BAR };
      };
      const d0: [number, number] = path.length > 1 ? dirAt(path[1], path[0]) : this.fam[c0] === RIDGE ? [-1, 0] : [0, -1];
      const e0 = extend(path[0], d0);
      pts.push(...e0.pts.reverse());
      for (let i = 0; i < path.length; i++) {
        const [x, y] = this.rawCentre(path[i]);
        pts.push([x, y]);
        if (i + 1 < path.length) {
          const [x1, y1] = this.rawCentre(path[i + 1]);
          pts.push([(x + x1) / 2, (y + y1) / 2]);
        }
      }
      const d1: [number, number] = path.length > 1 ? dirAt(path[path.length - 2], path[path.length - 1]) : [-d0[0], -d0[1]];
      const e1 = extend(path[path.length - 1], d1);
      pts.push(...e1.pts);
      // meander across the line: a broad bend and a small wiggle; small beside a one-cell strip of land or another
      // barrier (the Kilnback Ridges' two walls), broad elsewhere (hearts and hubs keep a cell clear of barriers)
      const s = mix(this.seed, 40 + c0);
      const tight = path.some((c) => {
        const horiz = path.length > 1 ? Math.abs(dirAt(path[0], path[1])[0]) === 1 : f === RIDGE;
        const cx = c % N;
        const cy = (c / N) | 0;
        for (const sgn of [-1, 1]) {
          const [nx, ny] = horiz ? [cx, cy + sgn] : [cx + sgn, cy];
          const [bx, by] = horiz ? [cx, cy + 2 * sgn] : [cx + 2 * sgn, cy];
          if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
          const n = ny * N + nx;
          if (this.kind[n] === BAR && !inComp.has(n)) return true;
          const beyond = bx < 0 || by < 0 || bx >= N || by >= N ? SEA : this.kind[by * N + bx];
          if (this.kind[n] === LAND && beyond === BAR) return true;
        }
        return false;
      });
      // tight lines share one meander along their axis, so a strip between two of them bends without narrowing
      const sT = mix(this.seed, 45);
      const out: [number, number][] = pts.map(([x, y], i) => {
        const a = pts[Math.max(0, i - 1)];
        const b = pts[Math.min(pts.length - 1, i + 1)];
        const horiz = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]);
        const o = tight
          ? Math.floor((fbm((horiz ? x : y) / 260, horiz ? 0.5 : 9.5, sT, 3) - 0.5) * 2 * 28 + (fbm(x / 50, y / 50, s + 5, 2) - 0.5) * 2 * 4)
          : Math.floor((fbm(x / 210, y / 210, s, 3) - 0.5) * 2 * 36 + (fbm(x / 50, y / 50, s + 5, 2) - 0.5) * 2 * 18);
        return horiz ? [x, y + o] : [x + o, y];
      });
      const world = out.map(([x, y]) => this.fwd(x, y));
      path.forEach((c, i) => this.cellVertex.set(c, { line: this.lines.length, at: world[e0.pts.length + 2 * i], raw: out[e0.pts.length + 2 * i] }));
      const ln =
        f === RIDGE
          ? this.makeLine('ridge', world, comp.length > 12 ? 0.55 : 0.45, comp.length > 12 ? 52 : 62)
          : f === CLIFF
            ? this.makeLine('cliff', world, 0.32, 26)
            : this.makeLine('chasm', world, 0.45, 18);
      trims.push([this.lines.length, e0.trim, e1.trim]);
      this.lines.push(ln);
    }
    for (const [li, t0, t1] of trims) {
      const ln = this.lines[li];
      if (t1) ln.pts = this.trimEnd(ln.pts, li);
      if (t0) ln.pts = this.trimEnd(ln.pts.reverse(), li).reverse();
      const fresh = this.makeLine(ln.kind, ln.pts, ln.h, ln.w);
      ln.cum = fresh.cum;
    }
  }

  /** Cut a line just past the first other line its last stretch meets (six tiles on, so it still crosses it). */
  private trimEnd(pts: [number, number][], self: number): [number, number][] {
    for (let i = Math.max(0, pts.length - 8); i + 1 < pts.length; i++) {
      const [px, py] = pts[i];
      const [qx, qy] = pts[i + 1];
      let best = 2;
      this.lines.forEach((o, oi) => {
        if (oi === self) return;
        for (let k = 0; k + 1 < o.pts.length; k++) {
          const [cx, cy] = o.pts[k];
          const [dx, dy] = o.pts[k + 1];
          const den = (qx - px) * (dy - cy) - (qy - py) * (dx - cx);
          if (den === 0) continue;
          const t = ((cx - px) * (dy - cy) - (cy - py) * (dx - cx)) / den;
          const u = ((cx - px) * (qy - py) - (cy - py) * (qx - px)) / den;
          if (t >= 0 && t <= 1 && u >= 0 && u <= 1 && t < best) best = t;
        }
      });
      if (best > 1) continue;
      const lx = qx - px;
      const ly = qy - py;
      const l = Math.sqrt(lx * lx + ly * ly);
      const k = l > 0 ? best + 6 / l : 1;
      return [...pts.slice(0, i + 1), [Math.floor(px + lx * k + 0.5), Math.floor(py + ly * k + 0.5)]];
    }
    return pts;
  }

  private makeLine(kind: Line['kind'], pts: [number, number][], h: number, w: number): Line {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) {
      const dx = pts[i][0] - pts[i - 1][0];
      const dy = pts[i][1] - pts[i - 1][1];
      cum.push(cum[i - 1] + Math.sqrt(dx * dx + dy * dy));
    }
    return { kind, pts, cum, h, w, passes: [] };
  }

  private indexLines(): void {
    for (let c = 0; c < N * N; c++) this.cellSegs.push([]), this.cellCut.push([]);
    const put = (into: number[][], e: number, x0: number, y0: number, x1: number, y1: number, reach: number) => {
      const cx0 = Math.max(0, Math.floor((Math.min(x0, x1) - reach) / C));
      const cx1 = Math.min(N - 1, Math.floor((Math.max(x0, x1) + reach) / C));
      const cy0 = Math.max(0, Math.floor((Math.min(y0, y1) - reach) / C));
      const cy1 = Math.min(N - 1, Math.floor((Math.max(y0, y1) + reach) / C));
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) into[cy * N + cx].push(e);
    };
    this.lines.forEach((ln, li) => {
      const reach = ln.kind === 'river' ? RIVER_VALLEY + 8 : Math.ceil(ln.w * 1.75) + 8;
      for (let si = 0; si + 1 < ln.pts.length; si++) {
        const [x0, y0] = ln.pts[si];
        const [x1, y1] = ln.pts[si + 1];
        put(this.cellSegs, (li << 16) | si, x0, y0, x1, y1, reach);
        put(this.cellCut, (li << 16) | si, x0, y0, x1, y1, 2);
      }
    });
  }

  /** Distances (and the arclength along it) from (x, y) to every barrier line near it, into ld / ls. */
  private lineDistances(x: number, y: number): void {
    this.ld.fill(Infinity);
    const cx = Math.min(N - 1, Math.max(0, Math.floor(x / C)));
    const cy = Math.min(N - 1, Math.max(0, Math.floor(y / C)));
    for (const e of this.cellSegs[cy * N + cx]) {
      const li = e >> 16;
      const si = e & 0xffff;
      const ln = this.lines[li];
      const [x0, y0] = ln.pts[si];
      const [x1, y1] = ln.pts[si + 1];
      const dx = x1 - x0;
      const dy = y1 - y0;
      const l2 = dx * dx + dy * dy;
      let t = l2 > 0 ? ((x - x0) * dx + (y - y0) * dy) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = x0 + dx * t - x;
      const py = y0 + dy * t - y;
      const d = Math.sqrt(px * px + py * py);
      if (d < this.ld[li]) {
        this.ld[li] = d;
        this.ls[li] = ln.cum[si] + (ln.cum[si + 1] - ln.cum[si]) * t;
      }
    }
  }

  /** Does the segment meet a barrier line (touching counts)? (ex, ey), (fx, fy): crossing points it may start or end on. */
  crossesBarrier(x0: number, y0: number, x1: number, y1: number, ex = -1, ey = -1, fx = -1, fy = -1): boolean {
    const ca = Math.max(0, Math.floor(Math.min(x0, x1) / C));
    const cb = Math.min(N - 1, Math.floor(Math.max(x0, x1) / C));
    const ra = Math.max(0, Math.floor(Math.min(y0, y1) / C));
    const rb = Math.min(N - 1, Math.floor(Math.max(y0, y1) / C));
    for (let cy = ra; cy <= rb; cy++)
      for (let cx = ca; cx <= cb; cx++)
        for (const e of this.cellCut[cy * N + cx]) {
          const ln = this.lines[e >> 16];
          const si = e & 0xffff;
          const [ax, ay] = ln.pts[si];
          const [bx, by] = ln.pts[si + 1];
          if (ex >= 0 && ((ax === ex && ay === ey) || (bx === ex && by === ey))) continue;
          if (fx >= 0 && ((ax === fx && ay === fy) || (bx === fx && by === fy))) continue;
          if (segMeet(x0, y0, x1, y1, ax, ay, bx, by)) return true;
        }
    return false;
  }

  /**
   * Barrier crossings sit on their line's vertex for the crossing cell; each side's foot is 56 tiles off it toward the
   * side cell, measured in sketch space and bent like the rest, so it is on the right bank whatever the meanders do.
   */
  private placeCrossings(): void {
    for (const cr of this.crossingsRt) {
      const at = cr.def.at[1] * N + cr.def.at[0];
      if (cr.def.to) {
        for (const sd of cr.sides) [sd.px, sd.py] = this.centreOf(sd.cell);
        continue;
      }
      const v = this.cellVertex.get(at);
      if (!v) throw new Error(`crossing ${cr.def.id} has no barrier line under it`);
      [cr.x, cr.y] = v.at;
      this.lines[v.line].passes.push(v.at);
      for (const sd of cr.sides) {
        const dx = (sd.cell % N) - (at % N);
        const dy = ((sd.cell / N) | 0) - ((at / N) | 0);
        [sd.px, sd.py] = this.fwd(v.raw[0] + dx * 56, v.raw[1] + dy * 56);
      }
    }
  }

  // ------------------------------------------------------------------ land, height, water
  private gx(n: number): number {
    return (n % GN) * G;
  }

  private gy(n: number): number {
    return ((n / GN) | 0) * G;
  }

  /** Bilinear read of a G-grid field at a tile. */
  private bil(f: Float64Array, x: number, y: number): number {
    x = x < 0 ? 0 : x > S - 1 ? S - 1 : x;
    y = y < 0 ? 0 : y > S - 1 ? S - 1 : y;
    const i = x >> 4;
    const j = y >> 4;
    const fx = (x & 15) / 16;
    const fy = (y & 15) / 16;
    const k = j * GN + i;
    const a = f[k] + (f[k + 1] - f[k]) * fx;
    const b = f[k + GN] + (f[k + GN + 1] - f[k + GN]) * fx;
    return a + (b - a) * fy;
  }

  /** Anchors the coast must keep dry and lakes must spare: hubs, pockets, crossings, beacon sites. */
  private anchors(): { x: number; y: number; r: number }[] {
    const out: { x: number; y: number; r: number }[] = [];
    for (const h of REALM2_HUBS) {
      const [x, y] = this.centreOf(this.cellOfMark(h.mark));
      out.push({ x, y, r: (h.size >> 1) + 40 });
    }
    for (const p of REALM2_POCKETS) {
      const [x, y] = this.centreOf(this.cellOfMark(p.mark));
      out.push({ x, y, r: p.radius + 28 });
    }
    for (const cr of this.crossingsRt) {
      if (cr.def.to) {
        const [ax, ay] = this.centreOf(cr.sides[0].cell);
        const [bx, by] = this.centreOf(cr.sides[1].cell);
        out.push({ x: (ax + bx) / 2, y: (ay + by) / 2, r: 48 });
      } else out.push({ x: cr.x, y: cr.y, r: 56 });
    }
    for (const b of REALM2_BEACONS) {
      const [x, y] = this.centreOf(b.at[1] * N + b.at[0]);
      out.push({ x, y, r: 28 });
    }
    return out;
  }

  /** Inlets: mouths on the sketch's coast (sea cell to land cell), well apart and far from every place. */
  private inlets(anchors: { x: number; y: number; r: number }[]): { x: number; y: number; dx: number; dy: number; len: number; w: number; k: number }[] {
    const rng = new RNG(mix(this.seed, 60));
    const cand: [number, number, number, number][] = [];
    for (let c = 0; c < N * N; c++) {
      if (this.kind[c] !== SEA) continue;
      const cx = c % N;
      const cy = (c / N) | 0;
      for (const [ddx, ddy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const lx = cx + ddx;
        const ly = cy + ddy;
        if (lx < 0 || ly < 0 || lx >= N || ly >= N || this.kind[ly * N + lx] !== LAND) continue;
        cand.push([cx * C + C / 2 + (ddx * C) / 2, cy * C + C / 2 + (ddy * C) / 2, ddx, ddy]);
      }
    }
    for (let i = cand.length - 1; i > 0; i--) {
      const j = rng.int(0, i);
      [cand[i], cand[j]] = [cand[j], cand[i]];
    }
    const out: { x: number; y: number; dx: number; dy: number; len: number; w: number; k: number }[] = [];
    for (const [rx, ry, ddx, ddy] of cand) {
      if (out.length >= 5) break;
      const [x, y] = this.fwd(rx, ry);
      if (anchors.some((a) => (a.x - x) * (a.x - x) + (a.y - y) * (a.y - y) < (a.r + 190) * (a.r + 190))) continue;
      if (out.some((f) => (f.x - x) * (f.x - x) + (f.y - y) * (f.y - y) < 520 * 520)) continue;
      const [ix, iy] = this.fwd(rx + ddx * 64, ry + ddy * 64);
      const l = Math.sqrt((ix - x) * (ix - x) + (iy - y) * (iy - y)) || 1;
      out.push({ x, y, dx: (ix - x) / l, dy: (iy - y) / l, len: 220 + rng.next() * 160, w: 80 + rng.next() * 60, k: out.length * 3.7 });
    }
    return out;
  }

  /**
   * The coast, then the height of the land. The coast is the signed distance to the sketch's sea broken by broad and
   * small noise (bays and capes); the noise is held to 60-80% of the local width of land (or sea) so a strip of land never
   * breaks and a strait never closes. Height: the land's relief rising from the coast, hills, ridged highlands, the
   * barrier ridgelines (dipping at their passes), the Ravel's gorge, and the Sallowrun's valley carved down to a bed
   * that only falls from source to mouth.
   */
  private shapeLand(): void {
    const base = new Float64Array(N * N);
    const high = new Float64Array(N * N);
    const wet = new Float64Array(N * N);
    for (let c = 0; c < N * N; c++) {
      const r = this.kind[c] === LAND ? this.cellRegion[c] : this.fallback[c];
      const [b, h, w] = REALM2_RELIEF[REALM2_REGIONS[r].id];
      base[c] = b;
      high[c] = h;
      wet[c] = w;
    }
    // the relief guides change over a few cells, not at a cell's edge (no scarps along the sketch's lines)
    for (const f of [base, high, wet])
      for (let it = 0; it < 2; it++) {
        const t = new Float64Array(N * N);
        for (let c = 0; c < N * N; c++) {
          const cx = c % N;
          const cy = (c / N) | 0;
          let sum = 0;
          let k = 0;
          for (let j = Math.max(0, cy - 2); j <= Math.min(N - 1, cy + 2); j++)
            for (let i = Math.max(0, cx - 2); i <= Math.min(N - 1, cx + 2); i++) (sum += f[j * N + i]), k++;
          t[c] = sum / k;
        }
        f.set(t);
      }
    // sketch-space positions of the grid nodes (the bend undone)
    const ux = new Float64Array(GNN);
    const uy = new Float64Array(GNN);
    for (let n = 0; n < GNN; n++) [ux[n], uy[n]] = this.inv(this.gx(n), this.gy(n));
    // 1. signed distance to the sketch coast (+ inland, - at sea), here and through the coast's own broad swirl
    const sdAt = (x: number, y: number): number => {
      const cx = Math.min(N - 1, Math.max(0, Math.floor(x / C)));
      const cy = Math.min(N - 1, Math.max(0, Math.floor(y / C)));
      const sea = this.kind[cy * N + cx] === SEA;
      let d = 4 * C;
      for (let j = Math.max(0, cy - 4); j <= Math.min(N - 1, cy + 4); j++)
        for (let i = Math.max(0, cx - 4); i <= Math.min(N - 1, cx + 4); i++) {
          if ((this.kind[j * N + i] === SEA) === sea) continue;
          const ex = Math.max(i * C - x, 0, x - (i * C + C));
          const ey = Math.max(j * C - y, 0, y - (j * C + C));
          const e = Math.sqrt(ex * ex + ey * ey);
          if (e < d) d = e;
        }
      return sea ? -d : d;
    };
    const sd = new Float64Array(GNN);
    const sdw = new Float64Array(GNN);
    const sc = mix(this.seed, 34);
    for (let n = 0; n < GNN; n++) {
      sd[n] = sdAt(ux[n], uy[n]);
      const x = this.gx(n);
      const y = this.gy(n);
      sdw[n] = sdAt(ux[n] + (fbm(x / 900, y / 900, sc + 20, 2) - 0.5) * 2 * 240, uy[n] + (fbm(x / 900, y / 900, sc + 21, 2) - 0.5) * 2 * 240);
    }
    // 2. local width: the deepest land (sea) within 22 nodes
    const boxMax = (f: Float64Array): Float64Array => {
      const t = new Float64Array(GNN);
      const o = new Float64Array(GNN);
      for (let j = 0; j < GN; j++)
        for (let i = 0; i < GN; i++) {
          let m = 0;
          for (let k = Math.max(0, i - 22); k <= Math.min(GN - 1, i + 22); k++) m = Math.max(m, f[j * GN + k]);
          t[j * GN + i] = m;
        }
      for (let j = 0; j < GN; j++)
        for (let i = 0; i < GN; i++) {
          let m = 0;
          for (let k = Math.max(0, j - 22); k <= Math.min(GN - 1, j + 22); k++) m = Math.max(m, t[k * GN + i]);
          o[j * GN + i] = m;
        }
      return o;
    };
    const tl = boxMax(sd.map((v) => (v > 0 ? v : 0)));
    const ts = boxMax(sd.map((v) => (v < 0 ? -v : 0)));
    // 3. the coast, with a few long inlets (firths up a valley) cut in from the outer sea, away from every place
    const anchors = this.anchors();
    const inlets = this.inlets(anchors);
    for (let n = 0; n < GNN; n++) {
      const x = this.gx(n);
      const y = this.gy(n);
      // the frame of the map draws the coast in a little (more at the corners): an island, not a square
      const ex = Math.min(x, S - x);
      const ey = Math.min(y, S - y);
      const frame = (ex < 330 ? (330 - ex) * 0.42 : 0) + (ey < 330 ? (330 - ey) * 0.42 : 0);
      let nz = sdw[n] - sd[n] + (fbm(x / 600, y / 600, sc, 4) - 0.5) * 2 * 220 + (fbm(x / 110, y / 110, sc + 9, 3) - 0.5) * 2 * 64 - frame;
      // places keep their ground: bays ease off near them (no round islands of land around a hub)
      let keep = 1;
      let floor = -Infinity;
      for (const a of anchors) {
        const dx = x - a.x;
        const dy = y - a.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        keep = Math.min(keep, smooth01((d - a.r) / 200));
        floor = Math.max(floor, a.r + 8 - d);
      }
      if (nz < 0) nz *= keep;
      for (const f of inlets) {
        const px = x - f.x;
        const py = y - f.y;
        const a = px * f.dx + py * f.dy;
        if (a < -64 || a > f.len) continue;
        const half = f.w * (1 - (a > 0 ? a : 0) / f.len) + 2;
        const c = px * f.dy - py * f.dx + (fbm(a / 160, f.k, sc + 30, 2) - 0.5) * 2 * 70 * (a > 0 ? a / f.len : 0);
        const q = c / half;
        const t = -50 + 170 * q * q;
        if (t - sd[n] < nz) nz = t - sd[n];
      }
      nz = nz < -0.8 * tl[n] ? -0.8 * tl[n] : nz > 0.6 * ts[n] ? 0.6 * ts[n] : nz;
      const edge = Math.min(x, y, S - x, S - y);
      const land = Math.max(sd[n] + nz - (edge < 130 ? (130 - edge) * 1.2 : 0), floor);
      this.landN[n] = Math.min(land, edge - 40);
    }
    // 4. height and moisture before the river
    const sh = mix(this.seed, 35);
    const sm = mix(this.seed, 36);
    const sr = mix(this.seed, 37);
    const sw = mix(this.seed, 38);
    const rd = new Float64Array(GNN).fill(Infinity);
    const rs = new Float64Array(GNN);
    for (let n = 0; n < GNN; n++) {
      const x = this.gx(n);
      const y = this.gy(n);
      const land = this.landN[n];
      if (land <= 0) {
        this.el[n] = -0.1;
        continue;
      }
      const coastF = smooth01(land / 320);
      let e = this.cellField(base, ux[n], uy[n]) * (0.3 + 0.7 * coastF) + (fbm(x / 210, y / 210, sh, 4) - 0.5) * 0.28;
      let r = fbm(x / 300, y / 300, sm, 4);
      r = 1 - Math.abs(2 * r - 1);
      e += this.cellField(high, ux[n], uy[n]) * 0.42 * r * r * r * coastF;
      this.lineDistances(x, y);
      let rock = 0;
      for (let li = 1; li < this.lines.length; li++) {
        const ln = this.lines[li];
        const d = this.ld[li];
        const along = fbm(this.ls[li] / 260, li * 7.3, sr + 50, 2);
        const w = ln.w * (0.65 + 0.7 * along) * (0.8 + 0.45 * fbm(x / 45, y / 45, sr + 60, 2));
        if (d >= w) continue;
        let k = 1 - smooth01(d / w);
        if (ln.kind === 'chasm') {
          e -= ln.h * k;
          continue;
        }
        for (const [px, py] of ln.passes) {
          const qx = x - px;
          const qy = y - py;
          k *= 0.3 + 0.7 * smooth01(Math.sqrt(qx * qx + qy * qy) / 96);
        }
        const peak = 1 - Math.abs(2 * fbm(x / 70, y / 70, sr + li, 2) - 1);
        e += ln.h * k * (0.45 + 0.35 * along + 0.45 * peak);
        if (k > rock) rock = k;
      }
      e = Math.max(e, 0.004 + 0.02 * coastF);
      this.el[n] = e;
      this.rockN[n] = rock;
      this.moist[n] = 0.5 * fbm(x / 260, y / 260, sw, 3) + 0.32 * this.cellField(wet, ux[n], uy[n]);
      rd[n] = this.ld[0];
      rs[n] = this.ls[0];
    }
    // 5. the Sallowrun's bed: a gentle fall from source to mouth, never above the ground it runs over, never rising
    const rv = this.lines[0];
    const bed: number[] = [];
    const total = rv.cum[rv.cum.length - 1];
    for (let i = 0; i < rv.pts.length; i++) {
      const [x, y] = rv.pts[i];
      const ground = this.bil(this.landN, x, y) > 0 ? this.bil(this.el, x, y) : 0.002;
      const b = Math.min(0.5 - (0.48 * rv.cum[i]) / total, ground, i ? bed[i - 1] : 1);
      bed.push(b);
    }
    const bedAt = (sv: number) => {
      let lo = 0;
      let hi = rv.cum.length - 1;
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (rv.cum[m] <= sv) lo = m;
        else hi = m;
      }
      const seg = rv.cum[hi] - rv.cum[lo];
      const t = seg > 0 ? (sv - rv.cum[lo]) / seg : 0;
      return bed[lo] + (bed[hi] - bed[lo]) * (t < 0 ? 0 : t > 1 ? 1 : t);
    };
    for (let n = 0; n < GNN; n++) {
      if (rd[n] >= RIVER_VALLEY) continue;
      const b = bedAt(rs[n]);
      this.el[n] = b + (this.el[n] - b) * smooth01(rd[n] / RIVER_VALLEY);
    }
  }

  /**
   * Drainage on the G grid: a priority flood from the sea fills basins (lakes where they are deep and wide enough),
   * every land node drains to the one it was reached from, flow is accumulated, and streams are traced from their
   * sources down to the sea, a lake or the Sallowrun.
   */
  private drain(): void {
    const fill = new Float64Array(GNN);
    const down = new Int32Array(GNN).fill(-1);
    const done = new Uint8Array(GNN);
    const order: number[] = [];
    const heap = new Heap(fill);
    for (let n = 0; n < GNN; n++)
      if (this.landN[n] <= 0) {
        fill[n] = this.el[n];
        done[n] = 1;
        heap.push(n);
      }
    while (heap.size) {
      const c = heap.pop();
      if (this.landN[c] > 0) order.push(c);
      const ci = c % GN;
      const cj = (c / GN) | 0;
      for (let d = 0; d < 8; d++) {
        const i = ci + DI[d];
        const j = cj + DJ[d];
        if (i < 0 || j < 0 || i >= GN || j >= GN) continue;
        const n = j * GN + i;
        if (done[n]) continue;
        done[n] = 1;
        fill[n] = Math.max(this.el[n], fill[c] + 1e-6);
        down[n] = c;
        heap.push(n);
      }
    }
    // lakes: deep enough, wide enough, away from hubs and crossings
    const anchors = this.anchors();
    const lake = new Uint8Array(GNN);
    const seen = new Uint8Array(GNN);
    for (const n0 of order) {
      if (seen[n0] || fill[n0] - this.el[n0] <= LAKE_DEPTH) continue;
      const comp: number[] = [];
      const q = [n0];
      seen[n0] = 1;
      while (q.length) {
        const c = q.pop()!;
        comp.push(c);
        for (let d = 0; d < 8; d++) {
          const i = (c % GN) + DI[d];
          const j = ((c / GN) | 0) + DJ[d];
          if (i < 0 || j < 0 || i >= GN || j >= GN) continue;
          const n = j * GN + i;
          if (!seen[n] && this.landN[n] > 0 && fill[n] - this.el[n] > LAKE_DEPTH) (seen[n] = 1), q.push(n);
        }
      }
      if (comp.length < LAKE_MIN) continue;
      const near = comp.some((c) => anchors.some((a) => Math.abs(this.gx(c) - a.x) < a.r + 16 && Math.abs(this.gy(c) - a.y) < a.r + 16));
      if (near) continue;
      // the basin's spill height, but a lake no deeper than LAKE_CAP (wide shallow basins keep dry shores and fens)
      let surf = 0;
      let bottom = Infinity;
      for (const c of comp) (surf = Math.max(surf, fill[c])), (bottom = Math.min(bottom, this.el[c]));
      surf = Math.min(surf, bottom + LAKE_CAP);
      for (const c of comp) {
        lake[c] = this.el[c] < surf ? 1 : 0;
        this.lakeSurf[c] = surf;
        for (let d = 0; d < 8; d++) {
          const i = (c % GN) + DI[d];
          const j = ((c / GN) | 0) + DJ[d];
          if (i >= 0 && j >= 0 && i < GN && j < GN && this.lakeSurf[j * GN + i] < surf) this.lakeSurf[j * GN + i] = surf;
        }
      }
    }
    // flow
    for (const n of order) this.acc[n] = 1;
    for (let k = order.length - 1; k >= 0; k--) {
      const n = order[k];
      if (down[n] >= 0 && this.landN[down[n]] > 0) this.acc[down[n]] += this.acc[n];
    }
    const nearMain = (n: number) => {
      this.lineDistances(this.gx(n), this.gy(n));
      return this.ld[0] < 28;
    };
    const big = new Uint8Array(GNN);
    for (const n of order) if (this.acc[n] >= STREAM_ACC && !lake[n] && !nearMain(n)) big[n] = 1;
    const feeds = new Uint8Array(GNN);
    for (const n of order) if (big[n] && down[n] >= 0) feeds[down[n]] = 1;
    const taken = new Uint8Array(GNN);
    for (const src of order) {
      if (!big[src] || feeds[src]) continue;
      const path: number[] = [];
      let n = src;
      for (;;) {
        path.push(n);
        if (taken[n] || this.landN[n] <= 0 || lake[n] || !big[n]) break;
        taken[n] = 1;
        this.stream[n] = 1;
        const nx = down[n];
        if (nx < 0) break;
        n = nx;
      }
      if (path.length < 4) continue;
      // smooth the 8-way path twice, keeping its ends
      let pts = path.map((p): [number, number] => [this.gx(p), this.gy(p)]);
      let w = path.map((p) => 1.5 + Math.min(3, this.acc[p] / 160));
      for (let it = 0; it < 2; it++) {
        const np: [number, number][] = [pts[0]];
        const nw = [w[0]];
        for (let i = 0; i + 1 < pts.length; i++) {
          const [a, b] = [pts[i], pts[i + 1]];
          if (i > 0) np.push([(3 * a[0] + b[0]) / 4, (3 * a[1] + b[1]) / 4]), nw.push(w[i]);
          if (i + 2 < pts.length) np.push([(a[0] + 3 * b[0]) / 4, (a[1] + 3 * b[1]) / 4]), nw.push(w[i + 1]);
        }
        np.push(pts[pts.length - 1]);
        nw.push(w[w.length - 1]);
        pts = np;
        w = nw;
      }
      this.streamsList.push({ points: pts.map(([x, y]) => [Math.floor(x + 0.5), Math.floor(y + 0.5)] as [number, number]), width: w });
    }
    for (let c = 0; c < N * N; c++) this.cellStreams.push([]);
    this.streamsList.forEach((st, k) => {
      for (let i = 0; i + 1 < st.points.length; i++) {
        const [x0, y0] = st.points[i];
        const [x1, y1] = st.points[i + 1];
        const cx0 = Math.max(0, Math.floor((Math.min(x0, x1) - 8) / C));
        const cx1 = Math.min(N - 1, Math.floor((Math.max(x0, x1) + 8) / C));
        const cy0 = Math.max(0, Math.floor((Math.min(y0, y1) - 8) / C));
        const cy1 = Math.min(N - 1, Math.floor((Math.max(y0, y1) + 8) / C));
        for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) this.cellStreams[cy * N + cx].push((k << 16) | i);
      }
    });
    for (let n = 0; n < GNN; n++)
      if (this.stream[n])
        for (let d = 0; d < 4; d++) {
          const i = (n % GN) + DI[d];
          const j = ((n / GN) | 0) + DJ[d];
          if (i >= 0 && j >= 0 && i < GN && j < GN) this.sband[j * GN + i] = 1;
        }
    for (let n = 0; n < GNN; n++) if (this.stream[n]) this.sband[n] = 1;
    // moisture: wet ground near water, two box blurs
    for (let n = 0; n < GNN; n++) if (this.landN[n] > 0) this.moist[n] += 0.3 * Math.min(1, this.acc[n] / 60) + (lake[n] ? 0.4 : 0);
    const tmp = new Float64Array(GNN);
    for (let it = 0; it < 2; it++) {
      for (let n = 0; n < GNN; n++) {
        const i = n % GN;
        const j = (n / GN) | 0;
        let s = 0;
        let k = 0;
        for (let dj = -1; dj <= 1; dj++)
          for (let di = -1; di <= 1; di++) {
            const a = i + di;
            const b = j + dj;
            if (a < 0 || b < 0 || a >= GN || b >= GN || this.landN[b * GN + a] <= 0) continue;
            s += this.moist[b * GN + a];
            k++;
          }
        tmp[n] = k ? s / k : this.moist[n];
      }
      this.moist.set(tmp);
    }
  }

  // ------------------------------------------------------------------ lands with natural borders
  /**
   * Cost of a step between neighbouring G nodes for the land and district claims: climbing (crests), streams, lakes and
   * a change of moisture (forest edges) are dear, so fronts stall on them and borders settle there.
   */
  private stepCost(a: number, b: number, d: number, nz: Float64Array): number {
    const s = this.sband[b] ? 9 : 0;
    const l = this.lakeSurf[b] > this.el[b] ? 5 : 0;
    return DL[d] * (0.3 + 1.4 * nz[b] + 110 * Math.abs(this.el[a] - this.el[b]) + s + l + 14 * Math.abs(this.moist[a] - this.moist[b]));
  }

  /** Is the G edge n -> d blocked by a barrier (or the sea)? Cached in blk (bit set: blocked, bit 0x80 per node: known). */
  private blocked(n: number, d: number): boolean {
    const i = (n % GN) + DI[d];
    const j = ((n / GN) | 0) + DJ[d];
    if (i < 0 || j < 0 || i >= GN || j >= GN) return true;
    const m = j * GN + i;
    if (this.landN[m] <= 0) return true;
    return (this.blk[n] & (1 << d)) !== 0;
  }

  private computeBlocks(): void {
    for (let n = 0; n < GNN; n++) {
      if (this.landN[n] <= 0) continue;
      const x = this.gx(n);
      const y = this.gy(n);
      let any = false;
      for (let cy = Math.max(0, (y - G) >> 6); cy <= Math.min(N - 1, (y + G) >> 6) && !any; cy++)
        for (let cx = Math.max(0, (x - G) >> 6); cx <= Math.min(N - 1, (x + G) >> 6) && !any; cx++) any = this.cellCut[cy * N + cx].length > 0;
      if (!any) continue;
      for (let d = 0; d < 8; d++) {
        const i = (n % GN) + DI[d];
        const j = ((n / GN) | 0) + DJ[d];
        if (i < 0 || j < 0 || i >= GN || j >= GN) continue;
        if (this.crossesBarrier(x, y, i * G, j * G)) this.blk[n] |= 1 << d;
      }
    }
  }

  /** Multi-source Dijkstra on the G grid; `same`: only walk between nodes with the same value there. */
  private claim(sources: [number, number][], out: Int16Array, cost: Float64Array, nz: Float64Array, same?: Int16Array): void {
    cost.fill(Infinity);
    const heap = new Heap(cost);
    for (const [n, l] of sources) {
      if (cost[n] === 0) continue;
      cost[n] = 0;
      out[n] = l;
      heap.push(n);
    }
    const done = new Uint8Array(GNN);
    while (heap.size) {
      const c = heap.pop();
      if (done[c]) continue;
      done[c] = 1;
      for (let d = 0; d < 8; d++) {
        if (this.blocked(c, d)) continue;
        const m = c + DJ[d] * GN + DI[d];
        if (same && same[m] !== same[c]) continue;
        const k = cost[c] + this.stepCost(c, m, d, nz);
        if (k < cost[m]) {
          cost[m] = k;
          out[m] = out[c];
          heap.push(m);
        }
      }
    }
  }

  private nodeAt(x: number, y: number): number {
    return Math.floor(y / G + 0.5) * GN + Math.floor(x / G + 0.5);
  }

  private claimRegions(): void {
    this.computeBlocks();
    const sn = mix(this.seed, 39);
    const nz = new Float64Array(GNN);
    for (let n = 0; n < GNN; n++) nz[n] = fbm(this.gx(n) / 300, this.gy(n) / 300, sn, 3);
    const src: [number, number][] = [];
    const taken = new Set<number>();
    const add = (n: number, r: number, fx: number, fy: number) => {
      if (n < 0 || n >= GNN || taken.has(n) || this.landN[n] <= 0) return;
      if (this.crossesBarrier(fx, fy, this.gx(n), this.gy(n))) return;
      taken.add(n);
      src.push([n, r]);
    };
    const area = (x: number, y: number, half: number, r: number) => {
      for (let j = Math.ceil((y - half) / G); j <= Math.floor((y + half) / G); j++)
        for (let i = Math.ceil((x - half) / G); i <= Math.floor((x + half) / G); i++) if (i >= 0 && j >= 0 && i < GN && j < GN) add(j * GN + i, r, x, y);
    };
    for (const h of REALM2_HUBS) {
      const c = this.cellOfMark(h.mark);
      const [x, y] = this.centreOf(c);
      area(x, y, (h.size >> 1) + 32, this.cellRegion[c]);
    }
    for (const p of REALM2_POCKETS) {
      const c = this.cellOfMark(p.mark);
      const [x, y] = this.centreOf(c);
      area(x, y, p.radius + 16, this.cellRegion[c]);
    }
    for (const cr of this.crossingsRt) for (const s of cr.sides) area(s.px, s.py, 16, s.region);
    for (const c of this.endCells) {
      const [x, y] = this.centreOf(c);
      area(x, y, 24, this.cellRegion[c]);
    }
    for (const b of REALM2_BEACONS) {
      const c = b.at[1] * N + b.at[0];
      const [x, y] = this.centreOf(c);
      area(x, y, 16, this.cellRegion[c]);
    }
    // the heart of each land: sketch cells with no other land and no barrier around them
    for (let c = 0; c < N * N; c++) {
      if (this.kind[c] !== LAND) continue;
      const cx = c % N;
      const cy = (c / N) | 0;
      let inner = true;
      for (let dy = -1; dy <= 1 && inner; dy++)
        for (let dx = -1; dx <= 1 && inner; dx++) {
          const x = cx + dx;
          const y = cy + dy;
          if (x < 0 || y < 0 || x >= N || y >= N) continue;
          const o = y * N + x;
          if (this.kind[o] === BAR || (this.kind[o] === LAND && this.cellRegion[o] !== this.cellRegion[c])) inner = false;
        }
      if (!inner) continue;
      const [x, y] = this.centreOf(c);
      add(this.nodeAt(x, y), this.cellRegion[c], x, y);
    }
    const cost = new Float64Array(GNN);
    this.claim(src, this.lbl, cost, nz);
    // land no claim reached (islands, slivers between barriers): the sketch's land under it
    for (let n = 0; n < GNN; n++) {
      if (this.landN[n] <= 0 || this.lbl[n] >= 0) continue;
      const c = Math.min(N - 1, this.gy(n) >> 6) * N + Math.min(N - 1, this.gx(n) >> 6);
      this.lbl[n] = this.kind[c] === LAND ? this.cellRegion[c] : this.fallback[c];
    }
    this.nz = nz;
  }

  private nz = new Float64Array(0);

  // ------------------------------------------------------------------ tile lookups
  /** Region and district of a tile (memoised for the last tile). */
  private locate(x: number, y: number): void {
    if (x === this.mx && y === this.my) return;
    this.mx = x;
    this.my = y;
    if (x < 0 || y < 0 || x >= S || y >= S || this.landnessAt(x, y) <= 0) {
      this.mRegion = this.mDistrict = -1;
      return;
    }
    // a little jitter so borders between grid nodes wander like the ground does
    let px = x + Math.floor((fbm(x / 40, y / 40, this.sj, 2) - 0.5) * 26);
    let py = y + Math.floor((fbm(x / 40, y / 40, this.sj + 1, 2) - 0.5) * 26);
    px = px < 0 ? 0 : px > S - 1 ? S - 1 : px;
    py = py < 0 ? 0 : py > S - 1 ? S - 1 : py;
    if (this.crossesBarrier(x, y, px, py)) (px = x), (py = y);
    // the four grid nodes around, weighted bilinearly (borders run smooth between nodes), none across a barrier
    const i = Math.min(GN - 2, px >> 4);
    const j = Math.min(GN - 2, py >> 4);
    const fx = (px - i * G) / G;
    const fy = (py - j * G) / G;
    const lab = this.qLab;
    const wt = this.qW;
    const node = this.qN;
    let m = 0;
    for (let k = 0; k < 4; k++) {
      const n = (j + (k >> 1)) * GN + i + (k & 1);
      if (this.lbl[n] < 0 || this.crossesBarrier(x, y, this.gx(n), this.gy(n))) continue;
      node[m] = n;
      lab[m] = this.lbl[n];
      wt[m] = (k & 1 ? fx : 1 - fx) * (k >> 1 ? fy : 1 - fy) + 1e-9;
      m++;
    }
    let r = -1;
    if (m) r = this.pick(lab, wt, m);
    else {
      // the ring around: the nearest labelled node not across a barrier
      let bestD = Infinity;
      const ci = x >> 4;
      const cj = y >> 4;
      for (let jj = cj - 2; jj <= cj + 3; jj++)
        for (let ii = ci - 2; ii <= ci + 3; ii++) {
          if (ii < 0 || jj < 0 || ii >= GN || jj >= GN) continue;
          const n = jj * GN + ii;
          if (this.lbl[n] < 0) continue;
          const dx = ii * G - x;
          const dy = jj * G - y;
          const d = dx * dx + dy * dy;
          if (d < bestD && !this.crossesBarrier(x, y, ii * G, jj * G)) (bestD = d), (r = this.lbl[n]);
        }
    }
    if (r < 0) {
      this.mRegion = this.mDistrict = -1;
      return;
    }
    this.mRegion = r;
    let d = -1;
    const pk = this.pocketsOf[r];
    if (pk)
      for (const p of pk) {
        const dx = x - p.x;
        const dy = y - p.y;
        if (dx * dx + dy * dy <= p.r2) d = p.d;
      }
    if (d < 0) {
      let k = 0;
      for (let q = 0; q < m; q++) {
        const dd = this.dlbl[node[q]];
        if (lab[q] !== r || dd < 0 || this.districtsInfo[dd]?.region !== r) continue;
        lab[k] = dd;
        wt[k] = wt[q];
        k++;
      }
      d = k ? this.pick(lab, wt, k) : this.nearestSite(r, x, y);
    }
    this.mDistrict = d;
  }

  private readonly qLab = new Int32Array(4);
  private readonly qW = new Float64Array(4);
  private readonly qN = new Int32Array(4);

  /** The label with the most weight among the first m (ties: the lowest label). */
  private pick(lab: Int32Array, wt: Float64Array, m: number): number {
    let best = -1;
    let bestW = -1;
    for (let a = 0; a < m; a++) {
      let w = 0;
      for (let b = 0; b < m; b++) if (lab[b] === lab[a]) w += wt[b];
      if (w > bestW || (w === bestW && lab[a] < best)) (bestW = w), (best = lab[a]);
    }
    return best;
  }

  private nearestSite(r: number, x: number, y: number): number {
    const sx = this.siteX[r];
    const sy = this.siteY[r];
    if (!sx) return -1;
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < sx.length; i++) {
      const dx = x - sx[i];
      const dy = y - sy[i];
      const d = dx * dx + dy * dy;
      if (d < bestD) (bestD = d), (best = i);
    }
    return this.siteD[r][best];
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < S && y < S;
  }

  /** The land a tile belongs to (index into `regions()`), -1 for open sea. */
  regionAt(x: number, y: number): number {
    this.locate(x, y);
    return this.mRegion;
  }

  /** The district of a tile (index into `districts()`), -1 for open sea. */
  districtAt(x: number, y: number): number {
    this.locate(x, y);
    return this.mDistrict;
  }

  /** The district's sub-band (a pocket's own band inside its disc); NO_BAND on open sea. */
  bandAt(x: number, y: number): Band {
    this.locate(x, y);
    return this.mDistrict < 0 ? NO_BAND : this.districtsInfo[this.mDistrict].band;
  }

  /** The family (today's zone key, 1-4) of the tile's land: monsters, nodes, herbs and ground (WorldLike.zoneAt). */
  familyAt(x: number, y: number): number {
    this.locate(x, y);
    return this.mRegion < 0 ? 0 : this.regionsInfo[this.mRegion].family;
  }

  /** How far inland a tile is (tiles, roughly): <= 0 is sea. */
  landnessAt(x: number, y: number): number {
    return this.bil(this.landN, x, y) + (fbm(x / 40, y / 40, this.sl, 2) - 0.5) * 2 * 16;
  }

  /** Height of the ground, 0 at sea level, ~1 on the high ridges (grid read plus seeded detail). */
  elevationAt(x: number, y: number): number {
    return this.bil(this.el, x, y) + (fbm(x / 24, y / 24, this.se, 2) - 0.5) * 0.03;
  }

  /** Open water on a tile: the sea, a lake, the Sallowrun or a stream ('' on dry land). */
  waterAt(x: number, y: number): Water {
    if (this.landnessAt(x, y) <= 0) return 'sea';
    const c = Math.min(N - 1, Math.max(0, y >> 6)) * N + Math.min(N - 1, Math.max(0, x >> 6));
    if (this.cellSegs[c].length) {
      this.lineDistances(x, y);
      const main = this.lines[0];
      const w = 3 + (5 * this.ls[0]) / main.cum[main.cum.length - 1];
      if (this.ld[0] < w) return 'river';
    }
    for (const e of this.cellStreams[c]) {
      const st = this.streamsList[e >> 16];
      const i = e & 0xffff;
      const [x0, y0] = st.points[i];
      const [x1, y1] = st.points[i + 1];
      const dx = x1 - x0;
      const dy = y1 - y0;
      const l2 = dx * dx + dy * dy;
      let t = l2 > 0 ? ((x - x0) * dx + (y - y0) * dy) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = x0 + dx * t - x;
      const qy = y0 + dy * t - y;
      const w = st.width[i] + (st.width[i + 1] - st.width[i]) * t;
      if (qx * qx + qy * qy < w * w) return 'stream';
    }
    const i = Math.min(GN - 2, x >> 4);
    const j = Math.min(GN - 2, y >> 4);
    const k = j * GN + i;
    if (this.lakeSurf[k] > -1 && this.lakeSurf[k + 1] > -1 && this.lakeSurf[k + GN] > -1 && this.lakeSurf[k + GN + 1] > -1)
      if (this.bil(this.lakeSurf, x, y) > this.elevationAt(x, y) + 0.002) return 'lake';
    return '';
  }

  /** The ground's look: water, rock, or a biome of the land's family by height and moisture. */
  biomeAt(x: number, y: number): Biome {
    const w = this.waterAt(x, y);
    if (w) return w;
    const c = Math.min(N - 1, Math.max(0, y >> 6)) * N + Math.min(N - 1, Math.max(0, x >> 6));
    if (this.cellSegs[c].length) {
      this.lineDistances(x, y);
      for (let li = 0; li < this.lines.length; li++) if (this.lines[li].kind === 'chasm' && this.ld[li] < 9) return 'chasm';
    }
    if (this.bil(this.rockN, x, y) * (0.65 + 0.7 * fbm(x / 90, y / 90, this.se + 3, 2)) > 0.6) return 'rock';
    const e = this.elevationAt(x, y);
    const m = this.bil(this.moist, x, y);
    if (this.landnessAt(x, y) < 10 && e < 0.12) return 'beach';
    // the ground's family drifts across land borders (ragged edges of woods and moors), never over a barrier
    const jx = x + Math.floor((fbm(x / 70, y / 70, this.se + 5, 2) - 0.5) * 140);
    const jy = y + Math.floor((fbm(x / 70, y / 70, this.se + 6, 2) - 0.5) * 140);
    const own = this.familyAt(x, y);
    const near = this.inBounds(jx, jy) && !this.crossesBarrier(x, y, jx, jy) ? this.familyAt(jx, jy) : 0;
    switch (near || own) {
      case 2:
        return m > 0.55 && e < 0.26 ? 'marsh' : m > 0.5 ? 'woods' : 'meadow';
      case 3:
        return e > 0.72 ? 'rock' : m > 0.5 ? 'emberwood' : 'ashland';
      case 4:
        return e > 0.62 ? 'snow' : m > 0.55 ? 'forest' : 'moor';
      default:
        return e > 0.66 ? 'heath' : m > 0.58 ? 'forest' : m > 0.44 ? 'woods' : 'meadow';
    }
  }

  /** Ground no monster fights on: the stamp of every woven hub. */
  safeAt(x: number, y: number): boolean {
    for (const h of this.hubsInfo) if (h.woven && Math.abs(x - h.x) < h.safe && Math.abs(y - h.y) < h.safe) return true;
    return false;
  }

  /** The generation chunk of a tile (population2 `chunkOf`). */
  chunkOf(x: number, y: number): number {
    return (y >> 6) * N + (x >> 6);
  }

  /** The sketch cell under a tile (a coarse guide only). */
  cellAt(x: number, y: number): CellInfo {
    const cx = Math.min(N - 1, Math.max(0, x >> 6));
    const cy = Math.min(N - 1, Math.max(0, y >> 6));
    const c = cy * N + cx;
    return {
      kind: this.kind[c] === LAND ? 'land' : this.kind[c] === SEA ? 'sea' : 'barrier',
      barrier: FAMS[this.fam[c]],
      region: this.kind[c] === LAND ? this.cellRegion[c] : -1,
      ch: REALM2_SKETCH[cy][cx],
    };
  }

  /** The barrier lines: the Sallowrun first, then ridgelines, the Scald and the Ravel (for terrain and maps). */
  barriers(): BarrierLine[] {
    return this.lines.map((l) => ({ kind: l.kind, points: l.pts, passes: l.passes }));
  }

  /** The Sallowrun, source to mouth. */
  river(): readonly (readonly [number, number])[] {
    return this.lines[0].pts;
  }

  /** The tributary streams, source to mouth. */
  streams(): readonly Stream[] {
    return this.streamsList;
  }

  // ------------------------------------------------------------------ districts
  private placeDistricts(): void {
    const pocketCells = new Set(REALM2_POCKETS.map((p) => this.cellOfMark(p.mark)));
    const hubCells = new Set(REALM2_HUBS.map((h) => this.cellOfMark(h.mark)));
    const entries: [number, number][] = [];
    const sitesOf: number[][] = [];
    REALM2_REGIONS.forEach((def, r) => {
      const hub = REALM2_HUBS.find((h) => h.id === def.entry);
      const cr = this.crossingsRt.find((x) => x.def.id === def.entry);
      let entry: number;
      let foot: [number, number] | null = null;
      if (hub) entry = this.cellOfMark(hub.mark);
      else if (cr) {
        const side = cr.sides.find((s) => s.region === r);
        if (!side) throw new Error(`${def.entry} does not open onto ${def.id}`);
        entry = side.cell;
        foot = [side.px, side.py];
      } else throw new Error(`region ${def.id}: entry ${def.entry} is neither a hub nor a crossing`);
      // candidates: the land's sketch cells whose middle the land really holds
      const owned = (c: number) => {
        const [x, y] = this.centreOf(c);
        return this.lbl[this.nodeAt(x, y)] === r;
      };
      const cand: number[] = [];
      for (let c = 0; c < N * N; c++) if (this.kind[c] === LAND && this.cellRegion[c] === r && c !== entry && !pocketCells.has(c) && owned(c)) cand.push(c);
      const rng = new RNG(mix(this.seed, 100 + r));
      const chosen = [entry];
      const want = def.districts.length;
      if (cand.length + 1 < want) throw new Error(`region ${def.id} is too small for ${want} districts`);
      for (const h of REALM2_HUBS) {
        const c = this.cellOfMark(h.mark);
        if (chosen.length >= want || this.cellRegion[c] !== r || chosen.includes(c)) continue;
        if (chosen.every((o) => Math.max(Math.abs((c % N) - (o % N)), Math.abs(((c / N) | 0) - ((o / N) | 0))) >= 3)) chosen.push(c);
      }
      while (chosen.length < want) {
        let best = -1;
        let bestS = -1;
        for (const c of cand) {
          if (chosen.includes(c)) continue;
          let m = Infinity;
          for (const o of chosen) {
            const dx = (c % N) - (o % N);
            const dy = ((c / N) | 0) - ((o / N) | 0);
            m = Math.min(m, dx * dx + dy * dy);
          }
          const s = m * (1 + rng.next() * 0.3);
          if (s > bestS) (bestS = s), (best = c);
        }
        chosen.push(best);
      }
      // site nodes: the hub itself, else the cell's middle nudged a node or two
      const nodes = chosen.map((c) => {
        const [x, y] = c === entry && foot ? foot : this.centreOf(c);
        const n = this.nodeAt(x, y);
        if (hubCells.has(c) || c === entry) return n;
        const m = n + rng.int(-2, 2) * GN + rng.int(-2, 2);
        return this.lbl[m] === r ? m : n;
      });
      entries.push([nodes[0], r]);
      sitesOf.push(nodes);
    });
    // road order: the cost of the ground from each land's entry, inside the land
    const cost = new Float64Array(GNN);
    const tmp = new Int16Array(GNN).fill(-1);
    this.claim(entries, tmp, cost, this.nz, this.lbl);
    const allSites: [number, number][] = [];
    REALM2_REGIONS.forEach((def, r) => {
      const nodes = sitesOf[r];
      const order = [nodes[0], ...nodes.slice(1).sort((a, b) => cost[a] - cost[b] || a - b)];
      const sx: number[] = [];
      const sy: number[] = [];
      const sd: number[] = [];
      order.forEach((n, k) => {
        const x = this.gx(n);
        const y = this.gy(n);
        const index = this.districtsInfo.length;
        this.districtsInfo.push({ index, id: `${def.id}${k + 1}`, region: r, band: def.districts[k], order: k, pocket: false, centre: [x, y], areaTiles: 0 });
        sx.push(x);
        sy.push(y);
        sd.push(index);
        allSites.push([n, index]);
      });
      this.siteX.push(sx);
      this.siteY.push(sy);
      this.siteD.push(sd);
      (this.regionsInfo[r].districts as number[]).push(...sd);
      this.pocketsOf.push([]);
    });
    this.claim(allSites, this.dlbl, cost, this.nz, this.lbl);
    for (const p of REALM2_POCKETS) {
      const c = this.cellOfMark(p.mark);
      const r = this.cellRegion[c];
      const [x, y] = this.centreOf(c);
      const index = this.districtsInfo.length;
      this.districtsInfo.push({ index, id: p.id, region: r, band: p.band, order: -1, pocket: true, name: p.name, centre: [x, y], areaTiles: 0 });
      this.pocketsOf[r].push({ x, y, r2: p.radius * p.radius, d: index });
      (this.regionsInfo[r].districts as number[]).push(index);
    }
  }

  /** Areas and centres from a 16-tile sample grid; a regular district's centre is its sample nearest its centroid. */
  private measureDistricts(): void {
    const n = this.districtsInfo.length;
    const cnt = new Float64Array(n);
    const sx = new Float64Array(n);
    const sy = new Float64Array(n);
    const W = S / 16;
    const at = new Int16Array(W * W);
    for (let j = 0; j < W; j++)
      for (let i = 0; i < W; i++) {
        const x = i * 16 + 8;
        const y = j * 16 + 8;
        const d = this.landnessAt(x, y) > 0 ? this.districtAt(x, y) : -1;
        at[j * W + i] = d;
        if (d < 0) continue;
        cnt[d]++;
        sx[d] += x;
        sy[d] += y;
      }
    const best = new Float64Array(n).fill(Infinity);
    const centre: ([number, number] | null)[] = new Array(n).fill(null);
    for (let j = 0; j < W; j++)
      for (let i = 0; i < W; i++) {
        const d = at[j * W + i];
        if (d < 0 || !cnt[d]) continue;
        const x = i * 16 + 8;
        const y = j * 16 + 8;
        const dx = x - sx[d] / cnt[d];
        const dy = y - sy[d] / cnt[d];
        const e = dx * dx + dy * dy;
        if (e < best[d] && !this.waterAt(x, y)) (best[d] = e), (centre[d] = [x, y]);
      }
    for (const d of this.districtsInfo) {
      d.areaTiles = cnt[d.index] * 256;
      if (!d.pocket && centre[d.index]) d.centre = centre[d.index]!;
    }
  }

  // ------------------------------------------------------------------ hubs and land roads
  private placeHubs(): void {
    for (const def of REALM2_HUBS) {
      const c = this.cellOfMark(def.mark);
      const [x, y] = this.centreOf(c);
      const region = this.cellRegion[c];
      const district = this.districtAt(x, y);
      const half = def.size >> 1;
      const info: HubInfo = {
        id: def.id,
        name: def.name,
        kind: def.kind,
        start: !!def.start,
        x,
        y,
        region,
        district,
        band: this.districtsInfo[district].band,
        stations: def.kind === 'capital' ? def.services : [...def.services, ...HUB_KIT.filter((k) => !def.services.includes(k))],
        safe: half,
        woven: false,
        musterX: x,
        musterY: y + half - 4,
        residents: def.residents,
        donation: def.donation,
      };
      this.hubsInfo.push(info);
      (this.regionsInfo[region].hubs as string[]).push(def.id);
    }
  }

  /** A land road's gate stands where its two lands really meet, on the line between the two sketch cells. */
  private placeGates(): void {
    for (const cr of this.crossingsRt) {
      if (!cr.def.to) continue;
      const [ax, ay] = this.centreOf(cr.sides[0].cell);
      const [bx, by] = this.centreOf(cr.sides[1].cell);
      [cr.x, cr.y] = [(ax + bx) / 2, (ay + by) / 2];
      let prev = this.regionAt(ax, ay);
      for (let t = 2; t <= 64; t += 2) {
        const x = ax + ((bx - ax) * t) / 64;
        const y = ay + ((by - ay) * t) / 64;
        const r = this.regionAt(x, y);
        if (r !== prev && r === cr.sides[1].region) {
          [cr.x, cr.y] = [x, y];
          break;
        }
        prev = r;
      }
    }
  }

  // ------------------------------------------------------------------ the route graph (L2)
  private addNode(id: string, kind: RouteNodeKind, x: number, y: number, region: number, joins: number[], band: Band | null): number {
    if (this.nodeIndex.has(id)) throw new Error(`duplicate route node ${id}`);
    const index = this.nodes.length;
    this.nodes.push({ index, id, kind, x, y, region, joins, band, open: false });
    this.nodeIndex.set(id, index);
    this.adj.push([]);
    return index;
  }

  /** The regular district of land r a road should meet near (x, y). */
  private attachDistrict(r: number, x: number, y: number): number {
    const d = this.districtAt(x, y);
    if (d >= 0 && this.districtsInfo[d].region === r && !this.districtsInfo[d].pocket) return d;
    return this.nearestSite(r, x, y);
  }

  private buildRoutes(): void {
    this.prepareRoads();
    for (const h of this.hubsInfo) this.addNode(h.id, 'hub', h.x, h.y, h.region, [], h.band);
    for (const cr of this.crossingsRt) cr.node = this.addNode(cr.def.id, 'crossing', cr.x, cr.y, -1, cr.joins, null);
    for (const d of this.districtsInfo) this.addNode(d.id, d.pocket ? 'pocket' : 'district', d.centre[0], d.centre[1], d.region, [], d.band);
    const beaconDistrict: number[] = [];
    for (const b of REALM2_BEACONS) {
      const c = b.at[1] * N + b.at[0];
      if (this.kind[c] !== LAND) throw new Error(`beacon ${b.id} is not on land`);
      const [x, y] = this.centreOf(c);
      const d = this.attachDistrict(this.cellRegion[c], x, y);
      beaconDistrict.push(d);
      this.addNode(b.id, 'beacon', x, y, this.cellRegion[c], [], this.districtsInfo[d].band);
    }
    const dn = (d: number) => this.nodeIndex.get(this.districtsInfo[d].id)!;
    // 0. main roads: in each land, a spanning tree (shortest first) over its hubs and the crossings into it
    REALM2_REGIONS.forEach((_, r) => {
      const key = [
        ...this.hubsInfo.filter((h) => h.region === r).map((h) => this.nodeIndex.get(h.id)!),
        ...this.crossingsRt.filter((cr) => cr.joins.includes(r)).map((cr) => cr.node),
      ];
      const inTree = [key[0]];
      const d2 = (a: number, b: number) => {
        const dx = this.nodes[a].x - this.nodes[b].x;
        const dy = this.nodes[a].y - this.nodes[b].y;
        return dx * dx + dy * dy;
      };
      while (inTree.length < key.length) {
        let best: [number, number] | null = null;
        let bestD = Infinity;
        for (const a of inTree)
          for (const b of key) {
            if (inTree.includes(b)) continue;
            const e = d2(a, b);
            if (e < bestD) (bestD = e), (best = [a, b]);
          }
        const [a, b] = best!;
        inTree.push(b);
        // an edge with one crossing end is travelled as that crossing (bridge, ferry...); crossing to crossing is road
        const ends = this.crossingsRt.filter((x) => x.node === a || x.node === b);
        const cr = ends.length === 1 ? ends[0] : undefined;
        this.addEdge(a, b, cr ? cr.def.kind : 'road', new Set([r]), cr?.def);
      }
    });
    // 1. each land's roads: every district joins the nearest one before it in road order
    REALM2_REGIONS.forEach((_, r) => {
      const ds = this.siteD[r];
      for (let k = 1; k < ds.length; k++) {
        const [x, y] = this.districtsInfo[ds[k]].centre;
        let best = 0;
        let bestD = Infinity;
        for (let j = 0; j < k; j++) {
          const [ox, oy] = this.districtsInfo[ds[j]].centre;
          const e = (x - ox) * (x - ox) + (y - oy) * (y - oy);
          if (e < bestD) (bestD = e), (best = j);
        }
        this.addEdge(dn(ds[best]), dn(ds[k]), 'road', new Set([r]));
      }
    });
    // 2. hubs to their district; 3. crossings and land roads to the district on each side
    for (const h of this.hubsInfo) this.addEdge(this.nodeIndex.get(h.id)!, dn(h.district), 'road', new Set([h.region]));
    for (const cr of this.crossingsRt)
      for (const s of cr.sides) this.addEdge(cr.node, dn(this.attachDistrict(s.region, s.px, s.py)), cr.def.kind, new Set([s.region]), cr.def);
    // 4. pockets to the district around them; 5. beacon sites to theirs
    for (const d of this.districtsInfo)
      if (d.pocket) this.addEdge(dn(this.nearestSite(d.region, d.centre[0], d.centre[1])), dn(d.index), 'trail', new Set([d.region]));
    REALM2_BEACONS.forEach((b, i) => this.addEdge(dn(beaconDistrict[i]), this.nodeIndex.get(b.id)!, 'trail', new Set([this.nodes[this.nodeIndex.get(b.id)!].region])));
  }

  // road grid fields
  private rLand = new Uint8Array(RNN);
  private rEl = new Float64Array(RNN);
  private rWet = new Uint8Array(RNN);
  private rLbl = new Int16Array(RNN);
  private rBlk = new Int16Array(RNN).fill(-1);
  private rG = new Float64Array(RNN);
  private rF = new Float64Array(RNN);
  private rPrev = new Int32Array(RNN);
  private rClosed = new Uint8Array(RNN);

  private prepareRoads(): void {
    for (let j = 0; j < RN; j++)
      for (let i = 0; i < RN; i++) {
        const r = j * RN + i;
        const n = 2 * j * GN + 2 * i;
        const water = this.lakeSurf[n] > this.el[n];
        this.rLand[r] = this.landN[n] > 8 && !water ? 1 : 0;
        this.rEl[r] = this.el[n];
        this.rWet[r] = this.stream[n] ? 1 : 0;
        this.rLbl[r] = this.lbl[n];
      }
  }

  /** Is the road-grid move r -> d blocked by a barrier? Cached per node (bit d; -1 unknown). */
  private roadBlocked(r: number, d: number): boolean {
    if (this.rBlk[r] < 0) {
      let m = 0;
      const x = (r % RN) * RG;
      const y = ((r / RN) | 0) * RG;
      for (let k = 0; k < 8; k++) {
        const i = (r % RN) + DI[k];
        const j = ((r / RN) | 0) + DJ[k];
        if (i < 0 || j < 0 || i >= RN || j >= RN || this.crossesBarrier(x, y, i * RG, j * RG)) m |= 1 << k;
      }
      this.rBlk[r] = m;
    }
    return (this.rBlk[r] & (1 << d)) !== 0;
  }

  /** Road-grid nodes near (x, y) a road may start from: dry, in the wanted lands, not across a barrier. */
  private roadEnds(x: number, y: number, cheap: Set<number>, cross: boolean, strict: boolean): [number, number][] {
    const out: [number, number][] = [];
    for (let rad = 2; rad <= 4 && !out.length; rad += 2) {
      const ci = Math.floor(x / RG + 0.5);
      const cj = Math.floor(y / RG + 0.5);
      for (let j = cj - rad; j <= cj + rad; j++)
        for (let i = ci - rad; i <= ci + rad; i++) {
          if (i < 0 || j < 0 || i >= RN || j >= RN) continue;
          const r = j * RN + i;
          if (!this.rLand[r] || (strict && !cheap.has(this.rLbl[r]))) continue;
          if (this.crossesBarrier(x, y, i * RG, j * RG, cross ? x : -1, cross ? y : -1)) continue;
          const dx = i * RG - x;
          const dy = j * RG - y;
          out.push([r, Math.sqrt(dx * dx + dy * dy)]);
        }
    }
    return out;
  }

  /** A road over the ground from a to b: A* on the road grid (slope, streams, other lands cost), then smoothed. */
  private road(ax: number, ay: number, bx: number, by: number, cheap: Set<number>, aCross: boolean, bCross: boolean): [number, number][] {
    if ((ax - bx) * (ax - bx) + (ay - by) * (ay - by) < 48 * 48 && !this.crossesBarrier(ax, ay, bx, by, aCross ? ax : bCross ? bx : -1, aCross ? ay : bCross ? by : -1))
      return [
        [ax, ay],
        [bx, by],
      ];
    for (const strict of [true, false]) {
      const starts = this.roadEnds(ax, ay, cheap, aCross, strict);
      const goals = new Map(this.roadEnds(bx, by, cheap, bCross, strict));
      if (!starts.length || !goals.size) continue;
      this.rG.fill(Infinity);
      this.rClosed.fill(0);
      this.rPrev.fill(-1);
      const heap = new Heap(this.rF);
      const h = (r: number) => {
        const dx = (r % RN) * RG - bx;
        const dy = ((r / RN) | 0) * RG - by;
        const d = Math.sqrt(dx * dx + dy * dy) - 2 * RG;
        return d > 0 ? d : 0;
      };
      for (const [r, d] of starts) {
        this.rG[r] = d;
        this.rF[r] = d + h(r);
        heap.push(r);
      }
      let end = -1;
      while (heap.size) {
        const c = heap.pop();
        if (this.rClosed[c]) continue;
        this.rClosed[c] = 1;
        if (goals.has(c)) {
          end = c;
          break;
        }
        for (let d = 0; d < 8; d++) {
          const i = (c % RN) + DI[d];
          const j = ((c / RN) | 0) + DJ[d];
          if (i < 0 || j < 0 || i >= RN || j >= RN) continue;
          const m = j * RN + i;
          if (!this.rLand[m] || this.rClosed[m] || this.roadBlocked(c, d)) continue;
          const step = RG * DL[d] * (1 + 25 * Math.abs(this.rEl[m] - this.rEl[c]) + (this.rWet[m] ? 3 : 0) + (cheap.has(this.rLbl[m]) ? 0 : 2));
          const g = this.rG[c] + step;
          if (g < this.rG[m]) {
            this.rG[m] = g;
            this.rF[m] = g + h(m);
            this.rPrev[m] = c;
            heap.push(m);
          }
        }
      }
      if (end < 0) continue;
      const path: [number, number][] = [[bx, by]];
      for (let r = end; r >= 0; r = this.rPrev[r]) path.push([(r % RN) * RG, ((r / RN) | 0) * RG]);
      path.push([ax, ay]);
      path.reverse();
      // smooth twice (ends kept); keep the raw path if smoothing would touch a barrier
      let pts = path;
      for (let it = 0; it < 2; it++) {
        const np: [number, number][] = [pts[0]];
        for (let i = 0; i + 1 < pts.length; i++) {
          const [p, q] = [pts[i], pts[i + 1]];
          if (i > 0) np.push([Math.floor((3 * p[0] + q[0]) / 4 + 0.5), Math.floor((3 * p[1] + q[1]) / 4 + 0.5)]);
          if (i + 2 < pts.length) np.push([Math.floor((p[0] + 3 * q[0]) / 4 + 0.5), Math.floor((p[1] + 3 * q[1]) / 4 + 0.5)]);
        }
        np.push(pts[pts.length - 1]);
        pts = np;
      }
      const ok = (p: [number, number][]) =>
        p.every((q, i) => i === 0 || !this.crossesBarrier(p[i - 1][0], p[i - 1][1], q[0], q[1], aCross ? ax : bCross ? bx : -1, aCross ? ay : bCross ? by : -1) || (aCross && bCross));
      return ok(pts) ? pts : path;
    }
    throw new Error(`no road from ${ax},${ay} to ${bx},${by}`);
  }

  /** A road edge; `cheap`: the lands its road should keep to (others cost more). */
  private addEdge(ai: number, bi: number, kind: RouteKind, cheap: Set<number>, cross?: CrossingDef): void {
    const a = this.nodes[ai];
    const b = this.nodes[bi];
    const index = this.edges.length;
    const points = this.road(a.x, a.y, b.x, b.y, cheap, a.kind === 'crossing' && !this.crossingOf(a).def.to, b.kind === 'crossing' && !this.crossingOf(b).def.to);
    const cum = [0];
    for (let i = 1; i < points.length; i++) {
      const dx = points[i][0] - points[i - 1][0];
      const dy = points[i][1] - points[i - 1][1];
      cum.push(cum[i - 1] + Math.sqrt(dx * dx + dy * dy));
    }
    const bands = [a.band, b.band].filter((x): x is Band => !!x);
    let band: Band = bands.reduce((m, x) => (x[0] > m[0] ? x : m), bands[0] ?? NO_BAND);
    if (cross?.guard && cross.guard.band[0] > band[0]) band = cross.guard.band;
    this.edges.push({ index, a: a.id, b: b.id, ai, bi, kind, len: cum[cum.length - 1], band, shortcut: !!cross?.shortcut, crossing: cross?.id, open: false, points, cum });
    this.adj[ai].push(index);
    this.adj[bi].push(index);
  }

  private crossingOf(n: RouteNode): CrossingRt {
    return this.crossingsRt.find((cr) => cr.node === n.index)!;
  }

  // ------------------------------------------------------------------ realm state
  private crossingOpen(cr: CrossingRt): boolean {
    return cr.joins.every((r) => this.woven.has(r)) && (!cr.def.work || this.built.has(cr.def.work));
  }

  private refresh(): void {
    for (const r of this.regionsInfo) r.woven = this.woven.has(r.index);
    for (const h of this.hubsInfo) h.woven = this.woven.has(h.region);
    const crossOpen = new Map(this.crossingsRt.map((cr) => [cr.node, this.crossingOpen(cr)]));
    for (const n of this.nodes) n.open = n.kind === 'crossing' ? crossOpen.get(n.index)! : this.woven.has(n.region);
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
    const i = this.nodeIndex.get(id);
    return i === undefined ? undefined : this.nodes[i];
  }

  /** The shortest road from node a to node b over open edges (all edges with `all`): its legs, or null. */
  routeBetween(a: string, b: string, all = false): RouteLeg[] | null {
    const ai = this.nodeIndex.get(a);
    const bi = this.nodeIndex.get(b);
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
      for (const ei of this.adj[u]) {
        const e = this.edges[ei];
        if (!all && !e.open) continue;
        const v = e.ai === u ? e.bi : e.ai;
        if (dist[u] + e.len < dist[v]) (dist[v] = dist[u] + e.len), (via[v] = ei);
      }
    }
    if (dist[bi] === Infinity) return null;
    const legs: RouteLeg[] = [];
    let v = bi;
    while (v !== ai) {
      const e = this.edges[via[v]];
      const reversed = e.ai === v;
      const u = reversed ? e.bi : e.ai;
      legs.push({ edge: e, from: this.nodes[u].id, to: this.nodes[v].id, len: e.len, kind: e.kind, reversed });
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

  /** Seconds of road from node a to node b at `speed` tiles/s (Infinity when no open road joins them). */
  travelTime(a: string, b: string, speed = WALK_SPEED): number {
    const legs = this.routeBetween(a, b);
    if (!legs) return Infinity;
    let len = 0;
    for (const l of legs) len += l.len;
    return len / speed;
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
      const n = this.nodes[this.nodeIndex.get(b.id)!];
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
