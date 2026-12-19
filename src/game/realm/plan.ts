// Realm 2.0, Map 2.0 R1.1 (docs/design/map2.md §2, §4.1, §5 L2, §8): the macro pass. `RealmPlan` turns the sketch
// (data/realm2.ts) and a seed into regions with warped borders, districts with sub-bands in road order, the river
// polyline and the route graph (L2) with `open` edges. Pure and deterministic: the same seed gives the same plan in
// Node and every browser. **Exact maths only**: integer hashing (Math.imul, shifts), + - * /, Math.floor, Math.sqrt
// and the repo's value noise; no sin/cos/hypot/pow/exp (a test scans this file). Lookups are pure per tile, so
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
/** Land-to-land borders wander up to this many tiles (map2 §4.1). */
export const WARP_MAX = 160;
/** No band: open sea. */
export const NO_BAND: Band = Object.freeze([0, 0]) as unknown as Band;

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
/** Amplitude samples every AMP_STEP tiles, bilinear in between (minus AMP_STEP, so it stays a lower bound). */
const AMP_STEP = 8;
const AMP_N = S / AMP_STEP + 1;
/** Calm radii (tiles): no warp within them (map2 §4.1: 2 cells of a hub, 1 of a crossing). */
const HUB_CALM = 2 * C;
const CROSS_CALM = C;
const POCKET_PAD = 16;
const BEACON_CALM = 32;
const NOISE = 1 / 256;
const RIVER_JITTER = 20;
const SITE_JITTER = 16;
const ROAD_JITTER = 16;
/** A hub is a district site of its own when no other site is this close (cells, Chebyshev). */
const HUB_SITE_GAP = 3;

/** 32-bit integer mix (exact on every engine). */
export function mix(a: number, b: number): number {
  let h = Math.imul(a ^ 0x2545f491, 0x9e3779b1) ^ Math.imul((b + 0x6d2b79f5) | 0, 0x85ebca77);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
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

export interface CellInfo {
  kind: 'land' | 'sea' | 'barrier';
  /** The barrier's family. */
  barrier: (typeof FAMS)[number];
  /** A barrier's run: 'v' (west and east sides) or 'h' (north and south). */
  axis: 'v' | 'h' | '';
  /** The sketch region of a land cell (-1 otherwise). */
  region: number;
  ch: string;
}

interface Anchor {
  x: number;
  y: number;
  r: number;
}

interface CrossingRt {
  def: CrossingDef;
  node: number;
  joins: number[];
  /** Side cells, one per land joined. */
  sides: { cell: number; region: number }[];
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
  /** Milliseconds the macro pass took (map2 budget < 100 ms). */
  readonly buildMs: number;

  // cells
  private readonly kind = new Uint8Array(N * N);
  private readonly fam = new Uint8Array(N * N);
  /** 1 vertical (west/east sides), 2 horizontal (north/south). */
  private readonly axis = new Uint8Array(N * N);
  private readonly cellRegion = new Int8Array(N * N).fill(-1);
  /** The nearest land cell's region, for barrier ends with no side land. */
  private readonly fallback = new Int8Array(N * N).fill(-1);
  /** Land cell indices (in the 8 around a sea cell) whose rect is nearest to a sea tile. */
  private readonly seaLand: number[][] = [];
  private readonly rects: number[][] = [];
  private readonly points: number[][] = [];
  private readonly anchors: Anchor[] = [];
  private readonly amp = new Int16Array(AMP_N * AMP_N);
  private readonly nx: number;
  private readonly ny: number;

  // the river
  private readonly riverPts: [number, number][] = [];
  /** Per sketch row: indices of river segments touching it. */
  private readonly riverRow: number[][] = [];

  // regions and districts
  private readonly regionsInfo: RegionInfo[] = [];
  private readonly regionIndex = new Map<string, number>();
  private readonly districtsInfo: DistrictInfo[] = [];
  /** Per region: regular district sites (road order) and their district indices. */
  private readonly siteX: number[][] = [];
  private readonly siteY: number[][] = [];
  private readonly siteD: number[][] = [];
  private readonly pocketsOf: { x: number; y: number; r2: number; d: number }[][] = [];
  private readonly entryCell: number[] = [];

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
    this.nx = mix(this.seed, 11);
    this.ny = mix(this.seed, 12);
    this.parseSketch();
    this.traceRiver();
    this.placeRegions();
    this.placeAnchors();
    this.buildAmplitude();
    this.placeDistricts();
    this.measureDistricts();
    this.placeHubs();
    this.buildRoutes();
    if (state?.woven) for (const id of state.woven) this.woven.add(this.regionOf(id));
    else for (const r of REALM2_REGIONS) if (!r.seal) this.woven.add(this.regionOf(r.id));
    for (const w of state?.built ?? []) this.built.add(w);
    for (const b of state?.lit ?? []) this.lit.add(b);
    this.refresh();
    this.buildMs = performance.now() - t0;
  }

  // ------------------------------------------------------------------ sketch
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
        const r = this.cellRegion[n];
        if (n < 0 || this.kind[n] !== LAND || r < 0) continue;
        counts.set(r, (counts.get(r) ?? 0) + 1);
        if (best < 0 || counts.get(r)! > counts.get(best)!) best = r;
      }
      if (best < 0) throw new Error(`marker at ${c % N},${(c / N) | 0} has no land around it`);
      this.cellRegion[c] = best;
    }
    // barrier runs: vertical if the same barrier goes on north or south, else horizontal
    for (let c = 0; c < N * N; c++) {
      if (this.kind[c] !== BAR) continue;
      const [n, w, e, s] = this.around4(c);
      const same = (o: number) => o >= 0 && this.kind[o] === BAR && this.fam[o] === this.fam[c];
      this.axis[c] = same(n) || same(s) ? 1 : same(w) || same(e) ? 2 : 1;
    }
    // nearest land, multi-source BFS in cell order (ends of barriers with no land beside them)
    const q: number[] = [];
    for (let c = 0; c < N * N; c++) if (this.kind[c] === LAND) (this.fallback[c] = this.cellRegion[c]), q.push(c);
    for (let i = 0; i < q.length; i++)
      for (const n of this.around4(q[i]))
        if (n >= 0 && this.fallback[n] < 0) {
          this.fallback[n] = this.fallback[q[i]];
          q.push(n);
        }
    // sea cells: the land cells around them
    for (let c = 0; c < N * N; c++) {
      const list: number[] = [];
      if (this.kind[c] === SEA)
        for (const n of this.around8(c)) if (n >= 0 && this.kind[n] === LAND) list.push(n);
      this.seaLand.push(list);
    }
  }

  /** N, W, E, S neighbours (-1 off the sketch). */
  private around4(c: number): number[] {
    const cx = c % N;
    const cy = (c / N) | 0;
    return [cy > 0 ? c - N : -1, cx > 0 ? c - 1 : -1, cx < N - 1 ? c + 1 : -1, cy < N - 1 ? c + N : -1];
  }

  private around8(c: number): number[] {
    const cx = c % N;
    const cy = (c / N) | 0;
    const out: number[] = [];
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const x = cx + dx;
        const y = cy + dy;
        out.push(x >= 0 && y >= 0 && x < N && y < N ? y * N + x : -1);
      }
    return out;
  }

  // ------------------------------------------------------------------ the river
  private traceRiver(): void {
    const cells: number[] = [];
    for (let c = 0; c < N * N; c++) if (this.kind[c] === BAR && this.fam[c] === RIVER) cells.push(c);
    cells.sort((a, b) => a - b);
    const r = new RNG(mix(this.seed, 21));
    for (let i = 0; i < cells.length; i++) {
      const cx = cells[i] % N;
      const cy = (cells[i] / N) | 0;
      if (i > 0) {
        const px = cells[i - 1] % N;
        const py = (cells[i - 1] / N) | 0;
        if (py !== cy - 1 || Math.abs(px - cx) > 1) throw new Error('the river must run one cell per row, north to south');
        if (px !== cx) this.riverPts.push([Math.max(px, cx) * C, cy * C]);
      }
      const vx = cx * C + C / 2 + r.int(-RIVER_JITTER, RIVER_JITTER);
      if (i === 0) this.riverPts.push([vx, cy * C]);
      this.riverPts.push([vx, cy * C + C / 2]);
      if (i === cells.length - 1) this.riverPts.push([vx, cy * C + C]);
    }
    for (let row = 0; row < N; row++) this.riverRow.push([]);
    for (let i = 0; i + 1 < this.riverPts.length; i++) {
      const y0 = this.riverPts[i][1];
      const y1 = this.riverPts[i + 1][1];
      for (let row = Math.floor(y0 / C); row <= Math.min(N - 1, Math.floor((y1 - 1) / C)); row++) this.riverRow[row].push(i);
    }
  }

  /** Is (x, y) west of the river? Exact integer side test on the polyline. */
  private riverWest(x: number, y: number): boolean {
    const segs = this.riverRow[Math.floor(y / C)];
    for (let k = 0; k < segs.length; k++) {
      const [x0, y0] = this.riverPts[segs[k]];
      const [x1, y1] = this.riverPts[segs[k] + 1];
      if (y < y0 || (y >= y1 && k < segs.length - 1)) continue;
      return (x1 - x0) * (y - y0) - (y1 - y0) * (x - x0) > 0;
    }
    return x < this.riverPts[0][0];
  }

  /** The river's polyline, north to south (tile coordinates). */
  river(): readonly (readonly [number, number])[] {
    return this.riverPts;
  }

  // ------------------------------------------------------------------ regions
  private placeRegions(): void {
    const neigh: Set<RegionId>[] = REALM2_REGIONS.map(() => new Set<RegionId>());
    for (let c = 0; c < N * N; c++) {
      if (this.kind[c] !== LAND) continue;
      for (const n of this.around4(c))
        if (n >= 0 && this.kind[n] === LAND && this.cellRegion[n] !== this.cellRegion[c]) neigh[this.cellRegion[c]].add(REALM2_REGIONS[this.cellRegion[n]].id);
    }
    // crossings: barrier ones read their lands from the sketch, land roads from their two cells
    REALM2_CROSSINGS.forEach((def) => {
      const at = def.at[1] * N + def.at[0];
      const sides: { cell: number; region: number }[] = [];
      if (def.to) {
        const to = def.to[1] * N + def.to[0];
        if (this.kind[at] !== LAND || this.kind[to] !== LAND || Math.abs(def.at[0] - def.to[0]) + Math.abs(def.at[1] - def.to[1]) !== 1)
          throw new Error(`land road ${def.id} must join two neighbouring land cells`);
        sides.push({ cell: at, region: this.cellRegion[at] }, { cell: to, region: this.cellRegion[to] });
      } else {
        const k = REALM2_SKETCH[def.at[1]][def.at[0]];
        if (k !== '+' && k !== 'x') throw new Error(`crossing ${def.id} is not on a + or x`);
        for (const n of this.around4(at)) if (n >= 0 && this.kind[n] === LAND) sides.push({ cell: n, region: this.cellRegion[n] });
      }
      const joins = [...new Set(sides.map((s) => s.region))];
      if (joins.length < 2) throw new Error(`crossing ${def.id} joins fewer than two lands`);
      for (const a of joins) for (const b of joins) if (a !== b) neigh[a].add(REALM2_REGIONS[b].id);
      this.crossingsRt.push({ def, node: -1, joins, sides });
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

  private regionOf(id: string): number {
    const i = this.regionIndex.get(id);
    if (i === undefined) throw new Error(`no region ${id}`);
    return i;
  }

  // ------------------------------------------------------------------ warp amplitude
  private cellOfMark(mark: string): number {
    for (let cy = 0; cy < N; cy++) {
      const cx = REALM2_SKETCH[cy].indexOf(mark);
      if (cx >= 0) return cy * N + cx;
    }
    throw new Error(`no '${mark}' in the sketch`);
  }

  private centreOf(c: number): [number, number] {
    return [(c % N) * C + C / 2, ((c / N) | 0) * C + C / 2];
  }

  /** Where a crossing's node stands: on the river line for river crossings, mid-border for land roads. */
  private crossingPos(cr: CrossingRt): [number, number] {
    const { def } = cr;
    if (def.to) {
      const [ax, ay] = def.at;
      const [bx, by] = def.to;
      return ax === bx ? [ax * C + C / 2, Math.max(ay, by) * C] : [Math.max(ax, bx) * C, ay * C + C / 2];
    }
    const c = def.at[1] * N + def.at[0];
    const [x, y] = this.centreOf(c);
    if (this.fam[c] === RIVER) {
      const v = this.riverPts.find((p) => p[1] === y);
      if (v) return [v[0], y];
    }
    return [x, y];
  }

  private placeAnchors(): void {
    for (const h of REALM2_HUBS) {
      const [x, y] = this.centreOf(this.cellOfMark(h.mark));
      this.anchors.push({ x, y, r: HUB_CALM });
    }
    for (const cr of this.crossingsRt) {
      const [x, y] = this.crossingPos(cr);
      this.anchors.push({ x, y, r: CROSS_CALM });
    }
    for (const p of REALM2_POCKETS) {
      const [x, y] = this.centreOf(this.cellOfMark(p.mark));
      this.anchors.push({ x, y, r: p.radius + POCKET_PAD });
    }
    for (const b of REALM2_BEACONS) {
      const [x, y] = this.centreOf(b.at[1] * N + b.at[0]);
      this.anchors.push({ x, y, r: BEACON_CALM });
    }
    // per cell: the non-land cells and anchors near enough to limit the warp anywhere in it
    for (let c = 0; c < N * N; c++) {
      const cx = c % N;
      const cy = (c / N) | 0;
      const rects: number[] = [];
      for (let dy = -3; dy <= 3; dy++)
        for (let dx = -3; dx <= 3; dx++) {
          const x = cx + dx;
          const y = cy + dy;
          if (x < 0 || y < 0 || x >= N || y >= N) continue;
          if (this.kind[y * N + x] !== LAND) rects.push(y * N + x);
        }
      const pts: number[] = [];
      this.anchors.forEach((a, i) => {
        const gx = Math.max(cx * C - a.x, 0, a.x - (cx * C + C - 1));
        const gy = Math.max(cy * C - a.y, 0, a.y - (cy * C + C - 1));
        if (Math.max(gx, gy) - a.r < WARP_MAX) pts.push(i);
      });
      this.rects.push(rects);
      this.points.push(pts);
    }
  }

  /** The largest warp at a sample point: below the Chebyshev distance to every non-land cell and calm anchor. */
  private ampSample(x: number, y: number): number {
    const c = Math.min(N - 1, Math.floor(y / C)) * N + Math.min(N - 1, Math.floor(x / C));
    let a = WARP_MAX;
    for (const rc of this.rects[c]) {
      const x0 = (rc % N) * C;
      const y0 = ((rc / N) | 0) * C;
      const d = Math.max(x0 - x, 0, x - (x0 + C - 1), y0 - y, y - (y0 + C - 1)) - 1;
      if (d < a) a = d;
    }
    for (const i of this.points[c]) {
      const p = this.anchors[i];
      const d = Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) - p.r;
      if (d < a) a = d;
    }
    return a < 0 ? 0 : a;
  }

  private buildAmplitude(): void {
    for (let j = 0; j < AMP_N; j++) for (let i = 0; i < AMP_N; i++) this.amp[j * AMP_N + i] = this.ampSample(i * AMP_STEP, j * AMP_STEP);
  }

  /**
   * The warp allowed at a tile: bilinear between samples, minus one step. The amplitude is 1-Lipschitz (a min of
   * distances), so this never exceeds the exact bound: a warped read never reaches a barrier, the sea or a calm spot.
   */
  private ampAt(x: number, y: number): number {
    const i = x >> 3;
    const j = y >> 3;
    const fx = x & 7;
    const fy = y & 7;
    const k = j * AMP_N + i;
    const v =
      this.amp[k] * (8 - fx) * (8 - fy) + this.amp[k + 1] * fx * (8 - fy) + this.amp[k + AMP_N] * (8 - fx) * fy + this.amp[k + AMP_N + 1] * fx * fy;
    const a = (v >> 6) - AMP_STEP;
    return a > 0 ? a : 0;
  }

  // ------------------------------------------------------------------ lookups
  /** Region and district of a tile (memoised for the last tile). */
  private locate(x: number, y: number): void {
    if (x === this.mx && y === this.my) return;
    this.mx = x;
    this.my = y;
    if (x < 0 || y < 0 || x >= S || y >= S) {
      this.mRegion = this.mDistrict = -1;
      return;
    }
    const c = (y >> 6) * N + (x >> 6);
    let px = x;
    let py = y;
    let r: number;
    const k = this.kind[c];
    if (k === LAND) {
      const a = this.ampAt(x, y);
      if (a === 0) r = this.cellRegion[c];
      else {
        let fx = (fbm(x * NOISE, y * NOISE, this.nx, 3) - 0.5) * 4;
        let fy = (fbm(x * NOISE, y * NOISE, this.ny, 3) - 0.5) * 4;
        fx = fx < -1 ? -1 : fx > 1 ? 1 : fx;
        fy = fy < -1 ? -1 : fy > 1 ? 1 : fy;
        px = x + Math.floor(fx * a);
        py = y + Math.floor(fy * a);
        r = this.cellRegion[(py >> 6) * N + (px >> 6)];
      }
    } else if (k === BAR) r = this.barrierRegion(c, x, y, 0);
    else r = this.seaRegion(c, x, y);
    this.mRegion = r;
    this.mDistrict = r < 0 ? -1 : this.districtIn(r, x, y, px, py);
  }

  private barrierRegion(c: number, x: number, y: number, depth: number): number {
    const cx = c % N;
    const cy = (c / N) | 0;
    let n: number;
    if (this.axis[c] === 1) {
      const west = this.fam[c] === RIVER ? this.riverWest(x, y) : x < cx * C + C / 2;
      n = west ? (cx > 0 ? c - 1 : -1) : cx < N - 1 ? c + 1 : -1;
    } else n = y < cy * C + C / 2 ? (cy > 0 ? c - N : -1) : cy < N - 1 ? c + N : -1;
    if (n >= 0 && this.kind[n] === LAND) return this.cellRegion[n];
    if (n >= 0 && this.kind[n] === BAR && depth === 0 && this.axis[n] !== this.axis[c]) {
      const r = this.barrierRegion(n, x, y, 1);
      if (r >= 0) return r;
    }
    return this.fallback[c];
  }

  private seaRegion(c: number, x: number, y: number): number {
    let best = -1;
    let bestD = Infinity;
    for (const n of this.seaLand[c]) {
      const x0 = (n % N) * C;
      const y0 = ((n / N) | 0) * C;
      const d = Math.max(x0 - x, 0, x - (x0 + C - 1), y0 - y, y - (y0 + C - 1));
      if (d < bestD) (bestD = d), (best = this.cellRegion[n]);
    }
    return best;
  }

  /** The district of region r at tile (x, y) read at (px, py): a pocket's disc first, else the nearest site. */
  private districtIn(r: number, x: number, y: number, px: number, py: number): number {
    const pk = this.pocketsOf[r];
    if (pk)
      for (const p of pk) {
        const dx = x - p.x;
        const dy = y - p.y;
        if (dx * dx + dy * dy <= p.r2) return p.d;
      }
    return this.nearestSite(r, px, py);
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

  /** Ground no monster fights on: the stamp of every woven hub. */
  safeAt(x: number, y: number): boolean {
    for (const h of this.hubsInfo) if (h.woven && Math.abs(x - h.x) < h.safe && Math.abs(y - h.y) < h.safe) return true;
    return false;
  }

  /** The generation chunk of a tile (population2 `chunkOf`). */
  chunkOf(x: number, y: number): number {
    return (y >> 6) * N + (x >> 6);
  }

  /** The sketch cell under a tile, for terrain (R1.2). */
  cellAt(x: number, y: number): CellInfo {
    const cx = Math.min(N - 1, Math.max(0, x >> 6));
    const cy = Math.min(N - 1, Math.max(0, y >> 6));
    const c = cy * N + cx;
    return {
      kind: this.kind[c] === LAND ? 'land' : this.kind[c] === SEA ? 'sea' : 'barrier',
      barrier: FAMS[this.fam[c]],
      axis: this.kind[c] === BAR ? (this.axis[c] === 1 ? 'v' : 'h') : '',
      region: this.kind[c] === LAND ? this.cellRegion[c] : -1,
      ch: REALM2_SKETCH[cy][cx],
    };
  }

  // ------------------------------------------------------------------ districts
  private placeDistricts(): void {
    const pocketCells = new Set(REALM2_POCKETS.map((p) => this.cellOfMark(p.mark)));
    REALM2_REGIONS.forEach((def, r) => {
      // the entry: a start hub's cell, or the land cell a crossing or land road opens onto
      const hub = REALM2_HUBS.find((h) => h.id === def.entry);
      const cr = this.crossingsRt.find((x) => x.def.id === def.entry);
      let entry = -1;
      let ex = 0;
      let ey = 0;
      if (hub) {
        entry = this.cellOfMark(hub.mark);
        [ex, ey] = this.centreOf(entry);
      } else if (cr) {
        const side = cr.sides.find((s) => s.region === r);
        if (!side) throw new Error(`${def.entry} does not open onto ${def.id}`);
        entry = side.cell;
        [ex, ey] = this.centreOf(entry);
      } else throw new Error(`region ${def.id}: entry ${def.entry} is neither a hub nor a crossing`);
      if (this.cellRegion[entry] !== r) throw new Error(`region ${def.id}: its entry lies in another land`);
      this.entryCell.push(entry);
      // road distance proxy: BFS over the land's cells from the entry
      const dist = new Int32Array(N * N).fill(-1);
      const q = [entry];
      dist[entry] = 0;
      for (let i = 0; i < q.length; i++)
        for (const n of this.around4(q[i]))
          if (n >= 0 && dist[n] < 0 && this.kind[n] === LAND && this.cellRegion[n] === r) {
            dist[n] = dist[q[i]] + 1;
            q.push(n);
          }
      // sites: the entry, then farthest-point picks over the land's cells (seeded tie-breaks), then road order
      const rng = new RNG(mix(this.seed, 100 + r));
      const cand = q.filter((c) => c !== entry && !pocketCells.has(c)).sort((a, b) => a - b);
      const chosen = [entry];
      const want = def.districts.length;
      if (cand.length + 1 < want) throw new Error(`region ${def.id} is too small for ${want} districts`);
      // a hub anchors a district of its own unless another site is within HUB_SITE_GAP cells
      for (const h of REALM2_HUBS) {
        const c = this.cellOfMark(h.mark);
        if (chosen.length >= want || this.cellRegion[c] !== r || chosen.includes(c)) continue;
        if (chosen.every((o) => Math.max(Math.abs((c % N) - (o % N)), Math.abs(((c / N) | 0) - ((o / N) | 0))) >= HUB_SITE_GAP)) chosen.push(c);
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
      const rest = chosen.slice(1).sort((a, b) => dist[a] - dist[b] || a - b);
      const order = [entry, ...rest];
      const sx: number[] = [];
      const sy: number[] = [];
      const sd: number[] = [];
      const regionDistricts: number[] = [];
      order.forEach((c, k) => {
        let [x, y] = this.centreOf(c);
        if (k === 0) [x, y] = [ex, ey];
        else if (!REALM2_HUBS.some((h) => this.cellOfMark(h.mark) === c)) {
          x += rng.int(-SITE_JITTER, SITE_JITTER);
          y += rng.int(-SITE_JITTER, SITE_JITTER);
        }
        const index = this.districtsInfo.length;
        this.districtsInfo.push({ index, id: `${def.id}${k + 1}`, region: r, band: def.districts[k], order: k, pocket: false, centre: [x, y], areaTiles: 0 });
        sx.push(x);
        sy.push(y);
        sd.push(index);
        regionDistricts.push(index);
      });
      this.siteX.push(sx);
      this.siteY.push(sy);
      this.siteD.push(sd);
      (this.regionsInfo[r].districts as number[]).push(...regionDistricts);
      this.pocketsOf.push([]);
    });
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
    const G = S / 16;
    const at = new Int16Array(G * G);
    for (let j = 0; j < G; j++)
      for (let i = 0; i < G; i++) {
        const x = i * 16 + 8;
        const y = j * 16 + 8;
        const d = this.districtAt(x, y);
        at[j * G + i] = d;
        if (d < 0) continue;
        cnt[d]++;
        sx[d] += x;
        sy[d] += y;
      }
    const best = new Float64Array(n).fill(Infinity);
    const centre: ([number, number] | null)[] = new Array(n).fill(null);
    for (let j = 0; j < G; j++)
      for (let i = 0; i < G; i++) {
        const d = at[j * G + i];
        if (d < 0 || !cnt[d]) continue;
        const x = i * 16 + 8;
        const y = j * 16 + 8;
        const dx = x - sx[d] / cnt[d];
        const dy = y - sy[d] / cnt[d];
        const e = dx * dx + dy * dy;
        if (e < best[d]) (best[d] = e), (centre[d] = [x, y]);
      }
    for (const d of this.districtsInfo) {
      d.areaTiles = cnt[d.index] * 256;
      if (!d.pocket && centre[d.index]) d.centre = centre[d.index]!;
    }
  }

  // ------------------------------------------------------------------ hubs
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
    for (const h of this.hubsInfo) this.addNode(h.id, 'hub', h.x, h.y, h.region, [], h.band);
    for (const cr of this.crossingsRt) {
      const [x, y] = this.crossingPos(cr);
      cr.node = this.addNode(cr.def.id, 'crossing', x, y, -1, cr.joins, null);
    }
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
    // 2. hubs to their district
    for (const h of this.hubsInfo) this.addEdge(this.nodeIndex.get(h.id)!, dn(h.district), 'road', new Set([h.region]));
    // 3. crossings and land roads to the district on each side
    for (const cr of this.crossingsRt)
      for (const s of cr.sides) {
        const [x, y] = this.centreOf(s.cell);
        this.addEdge(cr.node, dn(this.attachDistrict(s.region, x, y)), cr.def.kind, new Set([s.region]), cr.def);
      }
    // 4. pockets to the district around them; 5. beacon sites to theirs
    for (const d of this.districtsInfo)
      if (d.pocket) this.addEdge(dn(this.nearestSite(d.region, d.centre[0], d.centre[1])), dn(d.index), 'trail', new Set([d.region]));
    REALM2_BEACONS.forEach((b, i) => this.addEdge(dn(beaconDistrict[i]), this.nodeIndex.get(b.id)!, 'trail', new Set([this.nodes[this.nodeIndex.get(b.id)!].region])));
  }

  /** A road edge; `cheap`: the lands its road should keep to (others cost 4x). */
  private addEdge(ai: number, bi: number, kind: RouteKind, cheap: Set<number>, cross?: CrossingDef): void {
    const a = this.nodes[ai];
    const b = this.nodes[bi];
    const index = this.edges.length;
    const path = this.cellPath(this.cellIndexAt(a.x, a.y), this.cellIndexAt(b.x, b.y), cheap);
    if (!path) throw new Error(`no road from ${a.id} to ${b.id}`);
    const rng = new RNG(mix(this.seed, 1000 + index));
    const points: [number, number][] = [[a.x, a.y]];
    for (let i = 1; i < path.length - 1; i++) {
      const [x, y] = this.centreOf(path[i]);
      points.push([x + rng.int(-ROAD_JITTER, ROAD_JITTER), y + rng.int(-ROAD_JITTER, ROAD_JITTER)]);
    }
    points.push([b.x, b.y]);
    const cum = [0];
    for (let i = 1; i < points.length; i++) {
      const dx = points[i][0] - points[i - 1][0];
      const dy = points[i][1] - points[i - 1][1];
      cum.push(cum[i - 1] + Math.sqrt(dx * dx + dy * dy));
    }
    const bands = [a.band, b.band].filter((x): x is Band => !!x);
    let band: Band = bands.reduce((m, x) => (x[0] > m[0] ? x : m), bands[0] ?? NO_BAND);
    if (cross?.guard && cross.guard.band[0] > band[0]) band = cross.guard.band;
    this.edges.push({
      index,
      a: a.id,
      b: b.id,
      ai,
      bi,
      kind,
      len: cum[cum.length - 1],
      band,
      shortcut: !!cross?.shortcut,
      crossing: cross?.id,
      open: false,
      points,
      cum,
    });
    this.adj[ai].push(index);
    this.adj[bi].push(index);
  }

  private cellIndexAt(x: number, y: number): number {
    return Math.min(N - 1, y >> 6) * N + Math.min(N - 1, x >> 6);
  }

  /**
   * A* over sketch cells: land only (the ends may be barrier cells, left and entered orthogonally), 8-way without
   * cutting corners, cells outside the edge's own lands cost 4x. Roads never cross a barrier except at a crossing node.
   */
  private cellPath(from: number, to: number, cheap: Set<number>): number[] | null {
    if (from === to) return [from];
    const g = new Float64Array(N * N).fill(Infinity);
    const prev = new Int32Array(N * N).fill(-1);
    const closed = new Uint8Array(N * N);
    const open = (c: number) => c === from || c === to || this.kind[c] === LAND;
    const heap: number[] = [];
    const f = new Float64Array(N * N);
    const push = (c: number) => {
      heap.push(c);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (f[heap[p]] < f[heap[i]] || (f[heap[p]] === f[heap[i]] && heap[p] < heap[i])) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = 2 * i + 1;
          const r = l + 1;
          let m = i;
          const less = (a: number, b: number) => f[heap[a]] < f[heap[b]] || (f[heap[a]] === f[heap[b]] && heap[a] < heap[b]);
          if (l < heap.length && less(l, m)) m = l;
          if (r < heap.length && less(r, m)) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    const tx = to % N;
    const ty = (to / N) | 0;
    const h = (c: number) => {
      const dx = Math.abs((c % N) - tx);
      const dy = Math.abs(((c / N) | 0) - ty);
      return 10 * Math.max(dx, dy) + 4 * Math.min(dx, dy);
    };
    g[from] = 0;
    f[from] = h(from);
    push(from);
    while (heap.length) {
      const c = pop();
      if (closed[c]) continue;
      closed[c] = 1;
      if (c === to) break;
      const cx = c % N;
      const cy = (c / N) | 0;
      const endsHere = this.kind[c] !== LAND;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const x = cx + dx;
          const y = cy + dy;
          if (x < 0 || y < 0 || x >= N || y >= N) continue;
          const n = y * N + x;
          if (!open(n) || closed[n]) continue;
          if (dx && dy) {
            // diagonals only between land, with both corners land
            if (endsHere || this.kind[n] !== LAND || this.kind[cy * N + x] !== LAND || this.kind[y * N + cx] !== LAND) continue;
          }
          if (this.kind[n] !== LAND && n !== to) continue;
          let step = dx && dy ? 14 : 10;
          if (this.kind[n] === LAND && !cheap.has(this.cellRegion[n])) step *= 4;
          const ng = g[c] + step;
          if (ng < g[n]) {
            g[n] = ng;
            prev[n] = c;
            f[n] = ng + h(n);
            push(n);
          }
        }
    }
    if (!closed[to]) return null;
    const path = [to];
    while (path[path.length - 1] !== from) path.push(prev[path[path.length - 1]]);
    return path.reverse();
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
