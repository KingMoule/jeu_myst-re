// Realm 2.0, Map 2.0 R1.4 (docs/design/map2.md §5, §8, §9): `BigWorld`, the server realm's world behind `WorldLike`.
// The ground is the chunk store (chunkstore.ts: lazy bit-packed records, a byte budget, the awake set, the runtime mask
// of unwoven lands); paths are hierarchical (pathfind.ts: L0 tiles for short trips, L1 chunk portals in a window,
// L2 the plan's open roads for long trips), refined lazily leg by leg (`planPath`) or all at once (`findPath`).
// `buildRealmWorld(realm2Realm())` (realm.ts) builds one once this module is imported (the server and the dev harness
// import it; the solo browser bundle never does). Nodes and spawners (R1.3's chunk content) come from the store,
// their runtime state held while their chunk is awake.
// Exact maths only (tests/realm2big.test.ts scans this file).
import { REALM2_SEED, type RegionId } from '../../data/realm2';
import { ZONES } from '../../data/monsters';
import { registerRealmWorld, type RealmConfig, type RealmPop } from '../realm';
import { T, type GatherNode, type Warren } from '../world';
import type { Band, WorldLike } from '../worldlike';
import { CHUNK, LOOKS, type RealmChunk } from './chunk';
import { realm2LevelAt, type RealmCamp, type RealmSite, type RealmSpawner } from './content';
import { CN, ChunkStore, recDistrict, recNodeIndex, recSites, recWalk, type ChunkRecord, type WarmUpOptions, type WarmUpReport } from './chunkstore';
import { RealmPlan, NO_BAND, REALM2_GEN_VERSION } from './plan';
import { RoadNet, buildNav, chunkWindow, l1Pieces, l1Search, octile, refineAll, tileAStar, type AbstractPath, type Path, type Rect, type RoadRoute } from './pathfind';

/** Trips this short (octile tiles, chunks at most one apart) try L0 first. */
const L0_REACH = 48;
/** Chunks apart (Chebyshev) that L1 serves in one window; farther trips take the roads (L2). */
export const L1_REACH = 6;
/** Road waypoints are refined this many tiles apart (a way over tiles strays from the straight line between two by a fifth of it). */
const ROAD_STRIDE = 12;
/** A trip past L0's reach between two places this near a road keeps to the road, unless it is this much longer. */
const ROAD_BESIDE = 8;
const ROAD_BEND = 1.6;
/** A walk of fewer steps than this goes straight where the player points, camp or no camp. */
export const FAR_WALK = 40;
/** Open route nodes tried to join the roads at each end of a long trip. */
const ROAD_JOIN = 4;

/** A traveller's path keeps this many tiles from a camp's banner: past its members' stroll (3) and their sight (5-6). */
export const CAMP_BERTH = 9;
/** Search window and expansions of a way round a camp. */
const BERTH_MARGIN = 20;
const BERTH_ITER = 5000;

/** The server realm's population rules (population2.md §11; R2 tunes them). */
const REALM2_POP: RealmPop = {
  // population2.md §5 and §11 (R2.1): 16,000 at most, 1,600 at launch, stays of 10-60 days (the sim runs on a chunked
  // realm from R2.3 on; until then these numbers only shape the scale path's bench on the solo map)
  cap: 16000,
  p0: 1600,
  life: [10, 60],
  lod: { on: true, live: 64, liveOut: 80, near: 128, nearOut: 144, liveCap: 1200, nearCap: 4000, nearStep: 15, farStep: 120 },
  pace: { on: true, leadMin: 3, leadMax: 12 },
  // docs/design/realm-purse.md: what gatherers and crafters saved up had nothing to go to
  homes: { purse: 2000, tries: 6, kinds: 3, price: 0.6, over: 1.15, share: 0.02, qty: 200, cellar: true, every: 4 * 3600, part: 0.4, first: 5000, least: 100 },
};

/** The server realm's config (map2 §9: 2048 x 2048 in 64-tile chunks, genVersion 1). */
export function realm2Realm(seed = REALM2_SEED, id = 'realm2'): RealmConfig {
  return { id, plan: 'realm2', seed, genVersion: REALM2_GEN_VERSION, mapW: CN * CHUNK, mapH: CN * CHUNK, chunk: CHUNK, zones: ZONES, pop: REALM2_POP };
}

/** A path planned but refined lazily, piece by piece (`next`), or all at once (`rest`). */
export class PathPlan {
  private i = 0;
  failed = false;

  constructor(
    /** 0 tiles, 1 portals, 2 roads. */
    readonly level: 0 | 1 | 2,
    private readonly pieces: (() => Path | null)[],
    /** Estimated cost in tiles of flat ground (exact for L0 and L1). */
    readonly cost: number,
  ) {}

  get done(): boolean {
    return this.failed || this.i >= this.pieces.length;
  }

  /** The next refined piece of the path (tiles in order), null when done or when a piece cannot be refined. */
  next(): Path | null {
    if (this.done) return null;
    const p = this.pieces[this.i++]();
    if (!p) this.failed = true;
    return p;
  }

  /** The same plan, each piece passed through `f` as it is refined (in order). */
  map(f: (p: Path) => Path): PathPlan {
    return new PathPlan(
      this.level,
      this.pieces.map((q) => () => {
        const p = q();
        return p && f(p);
      }),
      this.cost,
    );
  }

  /** Every remaining piece, refined and joined; null if one fails. */
  rest(): Path | null {
    const out: Path = [];
    while (!this.done) {
      const p = this.next();
      if (!p) return null;
      for (const t of p) out.push(t);
    }
    return this.failed ? null : out;
  }
}

/** Query counters (the server's per-tick path budget and the tests read them). */
export interface PathCounters {
  l0: number;
  l1: number;
  l2: number;
  failed: number;
}

const inBerth = (c: { x: number; y: number }, x: number, y: number) => (x - c.x) * (x - c.x) + (y - c.y) * (y - c.y) < CAMP_BERTH * CAMP_BERTH;

export class BigWorld implements WorldLike {
  readonly seed: number;
  readonly mapW = CN * CHUNK;
  readonly mapH = CN * CHUNK;
  readonly store: ChunkStore;
  readonly roads: RoadNet;
  readonly counters: PathCounters = { l0: 0, l1: 0, l2: 0, failed: 0 };

  constructor(
    readonly plan: RealmPlan,
    readonly config: RealmConfig = realm2Realm(plan.seed),
    opts: { maxBytes?: number } = {},
  ) {
    this.seed = plan.seed;
    this.store = new ChunkStore(plan, opts.maxBytes ?? Infinity);
    this.store.navBuilder = (r) => buildNav(this.store, r);
    this.roads = new RoadNet(plan);
  }

  // ------------------------------------------------------------------ realm state (the runtime mask)
  /** Weave a land in: its tiles turn walkable and its roads open. */
  weave(region: RegionId): void {
    this.plan.weave(region);
    this.store.syncMask();
  }

  setWoven(regions: Iterable<RegionId>): void {
    this.plan.setWoven(regions);
    this.store.syncMask();
  }

  /** A work is built (a crossing work opens its crossing; a threshold work weaves its land). */
  build(work: string): void {
    this.plan.build(work);
    this.store.syncMask();
  }

  // ------------------------------------------------------------------ chunks
  /** The awake set: chunks within `radius` tiles of any of the points (the interest set), kept and never evicted. */
  wakeAround(points: Iterable<readonly [number, number]>, radius: number): number[] {
    const ids = new Set<number>();
    for (const [x, y] of points) {
      const c0 = Math.max(0, Math.floor((x - radius) / CHUNK));
      const c1 = Math.min(CN - 1, Math.floor((x + radius) / CHUNK));
      const d0 = Math.max(0, Math.floor((y - radius) / CHUNK));
      const d1 = Math.min(CN - 1, Math.floor((y + radius) / CHUNK));
      for (let cy = d0; cy <= d1; cy++) for (let cx = c0; cx <= c1; cx++) ids.add(cy * CN + cx);
    }
    const out = [...ids].sort((a, b) => a - b);
    this.store.setAwake(out);
    return out;
  }

  /** The boot warm-up (labels, records, optionally portals) with a progress log. */
  warmUp(opts?: WarmUpOptions): WarmUpReport {
    return this.store.warmUp(opts);
  }

  /** Chunk (cx, cy) unpacked (renderers, colour tiles, tests): tiles, solid, look, decor, district, live nodes. */
  chunkView(cx: number, cy: number): RealmChunk | null {
    const r = this.store.get(cx, cy);
    if (!r) return null;
    const n = CHUNK * CHUNK;
    const tiles = new Uint8Array(n);
    const solid = new Uint8Array(n);
    const look = new Uint8Array(n);
    const decor = new Uint8Array(n);
    const district = new Uint8Array(n);
    for (let k = 0; k < n; k++) {
      district[k] = recDistrict(r, k);
      tiles[k] = r.td[k] & 15;
      decor[k] = r.td[k] >> 4;
      look[k] = r.ls[k] & 31;
      solid[k] = r.ls[k] >> 7;
    }
    return { cx, cy, id: r.id, tiles, solid, look, decor, district, nodes: this.store.nodes(r), spawners: this.store.spawners(r), warrens: r.warrens, camps: r.camps, sites: recSites(r) };
  }

  /** The look (index into chunk.ts LOOKS) of a tile; -1 off the map. */
  lookAt(x: number, y: number): number {
    const a = this.at(x, y);
    return a ? a[0].ls[a[1]] & 31 : -1;
  }

  /** The look's name. */
  lookName(x: number, y: number): string {
    const l = this.lookAt(x, y);
    return l < 0 ? 'sea' : LOOKS[l];
  }

  // ------------------------------------------------------------------ WorldLike: tiles
  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.mapW && y < this.mapH;
  }

  private at(x: number, y: number): [ReturnType<ChunkStore['rec']>, number] | null {
    x = Math.floor(x);
    y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.mapW || y >= this.mapH) return null;
    const cx = x >> 6;
    const cy = y >> 6;
    return [this.store.rec(cy * CN + cx), (y - cy * CHUNK) * CHUNK + x - cx * CHUNK];
  }

  tile(x: number, y: number): T {
    const a = this.at(x, y);
    return a ? ((a[0].td[a[1]] & 15) as T) : T.DEEP;
  }

  /** Walkable ground of a woven land (an unwoven land's haze turns walkers back). */
  walkable(x: number, y: number): boolean {
    // (as `at`, without its pair: every step of every beast asks twice)
    x = Math.floor(x);
    y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.mapW || y >= this.mapH) return false;
    const cx = x >> 6;
    const cy = y >> 6;
    return recWalk(this.store.rec(cy * CN + cx), (y - cy * CHUNK) * CHUNK + x - cx * CHUNK);
  }

  private district(x: number, y: number): number {
    const a = this.at(x, y);
    return a ? recDistrict(a[0], a[1]) - 1 : -1;
  }

  /** The family of the tile's land (1 forest, 2 fen, 3 ash, 4 snow); 0 on open sea and off the map. */
  zoneAt(x: number, y: number): number {
    const r = this.regionAt(x, y);
    return r < 0 ? 0 : this.plan.regions()[r].family;
  }

  bandAt(x: number, y: number): Band {
    const d = this.district(x, y);
    return d < 0 ? NO_BAND : (this.plan.wildAt(x, y, d)?.band ?? this.plan.districts()[d].band);
  }

  /** The land (index into the plan's regions), -1 on open sea. */
  regionAt(x: number, y: number): number {
    const d = this.district(x, y);
    return d < 0 ? -1 : this.plan.districts()[d].region;
  }

  safeAt(x: number, y: number): boolean {
    return this.plan.safeAt(x, y);
  }

  /** The level the ground has in its district's band (R1.3: the level the spawners there take, content.ts). */
  dangerAt(x: number, y: number): number {
    const d = this.district(x, y);
    const wild = this.plan.wildAt(x, y, d);
    if (wild) return wild.level;
    const b = d < 0 ? NO_BAND : this.plan.districts()[d].band;
    return realm2LevelAt(this.seed, b[0], b[1], Math.floor(x), Math.floor(y));
  }

  // ------------------------------------------------------------------ WorldLike: paths
  /**
   * A path (World.findPath's contract: tiles after the start, [] when there, null when not found), hierarchical:
   * L0 for short trips (`maxIter` expansions), L1 portals within ~7 x 7 chunks, L2 roads beyond; refined in full.
   * Never through an unwoven land.
   */
  findPath(sx: number, sy: number, tx: number, ty: number, maxIter = 8000): [number, number][] | null {
    const plan = this.planPath(sx, sy, tx, ty, maxIter);
    if (!plan) return null;
    const p = plan.rest();
    if (!p) this.counters.failed++;
    return p;
  }

  /** L0 only (monsters; map2 §5): A* over tiles in a window round the two ends, `maxIter` expansions. */
  findPathLocal(sx: number, sy: number, tx: number, ty: number, maxIter = 8000, margin = 24): [number, number][] | null {
    sx = Math.floor(sx);
    sy = Math.floor(sy);
    tx = Math.floor(tx);
    ty = Math.floor(ty);
    this.counters.l0++;
    return tileAStar(this.walkFn, sx, sy, tx, ty, this.rectAround(sx, sy, tx, ty, margin), maxIter);
  }

  private readonly walkFn = (x: number, y: number) => this.walkable(x, y);

  private rectAround(sx: number, sy: number, tx: number, ty: number, margin: number): Rect {
    return {
      x0: Math.max(0, Math.min(sx, tx) - margin),
      y0: Math.max(0, Math.min(sy, ty) - margin),
      x1: Math.min(this.mapW, Math.max(sx, tx) + margin + 1),
      y1: Math.min(this.mapH, Math.max(sy, ty) + margin + 1),
    };
  }

  /**
   * Plan a path without refining it (null when none is found): refine it with `next()` as the walker goes. It gives the
   * camps on the way a wide berth (`roundCamps`): a far click is a journey, not an attack. Never at any price: the road
   * and the ways round camps together add no more than ROAD_BEND allows over the distance; past that it goes through.
   */
  planPath(sx: number, sy: number, tx: number, ty: number, maxIter = 8000): PathPlan | null {
    const plan = this.planWay(sx, sy, tx, ty, maxIter);
    if (!plan || plan.done || (!plan.level && plan.cost < FAR_WALK)) return plan;
    const reach = octile(Math.floor(sx), Math.floor(sy), Math.floor(tx), Math.floor(ty));
    // (the steps the ways round may still add: a road that bends has used some of them)
    const room = (ROAD_BEND - 1) * reach;
    const bent = plan.level === 2 && plan.cost > reach && plan.cost <= ROAD_BEND * reach ? plan.cost - reach : 0;
    const spend = { left: room - bent };
    let at: [number, number] = [Math.floor(sx), Math.floor(sy)];
    const spare = (c: { x: number; y: number }) => !inBerth(c, sx, sy) && !inBerth(c, tx, ty);
    return plan.map((p) => {
      const out = this.roundCamps(at, p, spare, spend);
      if (p.length) at = p[p.length - 1];
      return out;
    });
  }

  /**
   * `p` (from the tile `at`) led round every camp it would pass within CAMP_BERTH of and that `spare` names (never the
   * one the walker sets out from or goes to). Where no way round is found close by, or it costs more steps than
   * `spend.left` (each is taken off it), it goes through as before.
   */
  private roundCamps(at: [number, number], p: Path, spare: (c: { x: number; y: number }) => boolean, spend: { left: number }): Path {
    if (!p.length) return p;
    let [x0, y0] = at;
    let [x1, y1] = at;
    for (const [x, y] of p) {
      if (x < x0) x0 = x;
      else if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      else if (y > y1) y1 = y;
    }
    const pad = CAMP_BERTH + BERTH_MARGIN;
    const near = this.campsIn(x0 - pad, y0 - pad, x1 + pad + 1, y1 + pad + 1).filter(spare);
    const held = (x: number, y: number) => near.some((c) => inBerth(c, x, y));
    if (!p.some(([x, y]) => held(x, y))) return p;
    const free = (x: number, y: number) => this.walkable(x, y) && !held(x, y);
    const out: Path = [];
    for (let i = 0; i < p.length; i++) {
      if (!held(p[i][0], p[i][1])) {
        out.push(p[i]);
        continue;
      }
      let j = i;
      while (j < p.length && held(p[j][0], p[j][1])) j++;
      const [fx, fy] = i ? p[i - 1] : at;
      const round = j < p.length ? tileAStar(free, fx, fy, p[j][0], p[j][1], this.rectAround(fx, fy, p[j][0], p[j][1], BERTH_MARGIN), BERTH_ITER) : null;
      const more = round ? round.length - (j - i + 1) : 0;
      if (round && more <= spend.left) {
        out.push(...round);
        spend.left -= Math.max(0, more);
      } else for (let k = i; k <= j && k < p.length; k++) out.push(p[k]);
      i = j;
    }
    return out;
  }

  private planWay(sx: number, sy: number, tx: number, ty: number, maxIter: number): PathPlan | null {
    sx = Math.floor(sx);
    sy = Math.floor(sy);
    tx = Math.floor(tx);
    ty = Math.floor(ty);
    this.store.syncMask();
    if (!this.inBounds(sx, sy) || !this.walkable(tx, ty)) return null;
    if (sx === tx && sy === ty) return new PathPlan(0, [], 0);
    const dc = Math.max(Math.abs((sx >> 6) - (tx >> 6)), Math.abs((sy >> 6) - (ty >> 6)));
    if (dc <= 1 && octile(sx, sy, tx, ty) <= L0_REACH) {
      const p = this.findPathLocal(sx, sy, tx, ty, maxIter);
      if (p) return new PathPlan(0, [() => p], p.length);
    }
    if (dc <= L1_REACH) {
      const r = this.byRoad(sx, sy, tx, ty);
      if (r) return r;
      const a = this.l1(sx, sy, tx, ty);
      if (a) return this.l1Plan(a);
    }
    return this.roadPlan(sx, sy, tx, ty);
  }

  /** L1 between two tiles in the window round them (one chunk of margin). */
  l1(sx: number, sy: number, tx: number, ty: number, maxExpand?: number): AbstractPath | null {
    this.counters.l1++;
    return l1Search(this.store, sx, sy, tx, ty, { win: chunkWindow(sx, sy, tx, ty, 1), maxExpand });
  }

  private l1Pieces(a: AbstractPath): (() => Path | null)[] {
    return l1Pieces(this.store, a);
  }

  private l1Plan(a: AbstractPath): PathPlan {
    return new PathPlan(1, this.l1Pieces(a), a.cost);
  }

  /** L2: join the open roads near each end (by L1), take the quickest open road between, refine it lazily. */
  roadPlan(sx: number, sy: number, tx: number, ty: number): PathPlan | null {
    this.counters.l2++;
    const nodes = this.plan.routes().nodes;
    const join = (x: number, y: number, out: boolean): [number, AbstractPath] | null => {
      for (const n of this.roads.nearestOpen(x, y, ROAD_JOIN)) {
        const nd = nodes[n];
        if (Math.max(Math.abs((x >> 6) - (nd.x >> 6)), Math.abs((y >> 6) - (nd.y >> 6))) > L1_REACH) continue;
        if (!this.walkable(out ? x : nd.x, out ? y : nd.y)) continue;
        const a = out ? this.l1(nd.x, nd.y, x, y) : this.l1(x, y, nd.x, nd.y);
        if (a) return [n, a];
      }
      return null;
    };
    const head = join(sx, sy, false);
    if (!head) return null;
    const tail = join(tx, ty, true);
    if (!tail) return null;
    const route: RoadRoute | null = head[0] === tail[0] ? { legs: [], cost: 0 } : this.roads.route(head[0], tail[0]);
    if (!route) return null;
    const pieces = this.l1Pieces(head[1]);
    let px = nodes[head[0]].x;
    let py = nodes[head[0]].y;
    for (const leg of route.legs) [px, py] = this.follow(leg.points, px, py, pieces);
    pieces.push(...this.l1Pieces(tail[1]));
    return new PathPlan(2, pieces, head[1].cost + route.cost + tail[1].cost);
  }

  /** From beside a road to beside a road, neither far apart: along it (no short cut over the wild inside its bends). */
  private byRoad(sx: number, sy: number, tx: number, ty: number): PathPlan | null {
    const r = this.roads.along(sx, sy, tx, ty, ROAD_BESIDE, ROAD_BEND * octile(sx, sy, tx, ty));
    if (!r) return null;
    // (its length with the steps to it and from it)
    const pts: (readonly [number, number])[] = [[sx, sy], ...r.points, [tx, ty]];
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += octile(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
    if (len > ROAD_BEND * octile(sx, sy, tx, ty)) return null;
    this.counters.l2++;
    const pieces: (() => Path | null)[] = [];
    this.follow(pts, sx, sy, pieces);
    return new PathPlan(2, pieces, len);
  }

  /**
   * The steps along a road's `pts` from (px, py), a waypoint every ROAD_STRIDE tiles of it: close enough that the way
   * between two stays on the paving. Each looks at its ground only when it is walked: one that cannot be stood on, or
   * in a camp's berth, is passed over. Returns the road's end.
   */
  private follow(pts: readonly (readonly [number, number])[], px: number, py: number, pieces: (() => Path | null)[]): [number, number] {
    let x = px;
    let y = py;
    const step = (nx: number, ny: number, end: boolean) =>
      pieces.push(() => {
        if (!end && (!this.walkable(nx, ny) || this.campsIn(nx - CAMP_BERTH, ny - CAMP_BERTH, nx + CAMP_BERTH + 1, ny + CAMP_BERTH + 1).some((c) => inBerth(c, nx, ny)))) return [];
        const p = this.roadStep(x, y, nx, ny);
        [x, y] = [nx, ny];
        return p;
      });
    let gone = 0;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1];
      const [bx, by] = pts[i];
      const len = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
      for (let d = ROAD_STRIDE - gone; d < len; d += ROAD_STRIDE) step(Math.floor(ax + ((bx - ax) * d) / len + 0.5), Math.floor(ay + ((by - ay) * d) / len + 0.5), false);
      gone = (gone + len) % ROAD_STRIDE;
    }
    const end = pts[pts.length - 1];
    step(end[0], end[1], true);
    return [end[0], end[1]];
  }

  /** One road waypoint to the next: L0 near the road, else L1. */
  private roadStep(fx: number, fy: number, x: number, y: number): Path | null {
    if (fx === x && fy === y) return [];
    const p = tileAStar(this.walkFn, fx, fy, x, y, this.rectAround(fx, fy, x, y, 16), 6000);
    if (p) return p;
    const a = this.l1(fx, fy, x, y);
    if (!a) return null;
    return refineAll(this.store, a);
  }

  /** The quickest open road between two route nodes by id (hubs, crossings...): L2 alone, no tiles. */
  roadBetween(a: string, b: string, ferries = false): RoadRoute | null {
    const na = this.plan.node(a);
    const nb = this.plan.node(b);
    if (!na || !nb) return null;
    return this.roads.route(na.index, nb.index, ferries);
  }

  approachTile(x: number, y: number, fromX: number, fromY: number): [number, number] | null {
    let best: [number, number] | null = null;
    let bd = Infinity;
    for (const [dx, dy] of [
      [0, 1],
      [1, 0],
      [-1, 0],
      [0, -1],
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ]) {
      const nx = x + dx;
      const ny = y + dy;
      if (!this.walkable(nx, ny)) continue;
      const d = Math.sqrt((nx - fromX) * (nx - fromX) + (ny - fromY) * (ny - fromY)) + (dx && dy ? 0.3 : 0);
      if (d < bd) {
        bd = d;
        best = [nx, ny];
      }
    }
    return best;
  }

  // ------------------------------------------------------------------ WorldLike: nodes and spawners
  nodeOn(x: number, y: number): GatherNode | undefined {
    const a = this.at(x, y);
    if (!a) return undefined;
    const i = recNodeIndex(a[0], a[1]);
    return i < 0 ? undefined : this.store.nodes(a[0])[i];
  }

  nodesIn(x0: number, y0: number, x1: number, y1: number): GatherNode[] {
    const out: GatherNode[] = [];
    for (const r of this.recordsIn(x0, y0, x1, y1)) for (const n of this.store.nodes(r)) if (n.x >= x0 && n.x < x1 && n.y >= y0 && n.y < y1) out.push(n);
    return out;
  }

  /** R1.3's spawners (family kinds, signature monsters, nests, hurlers, regional elites) in a rect, live while awake. */
  spawnersIn(x0: number, y0: number, x1: number, y1: number): RealmSpawner[] {
    const out: RealmSpawner[] = [];
    for (const r of this.recordsIn(x0, y0, x1, y1)) for (const sp of this.store.spawners(r)) if (sp.x >= x0 && sp.x < x1 && sp.y >= y0 && sp.y < y1) out.push(sp);
    return out;
  }

  /** R1.3's warrens, camps and sites in a rect. */
  warrensIn(x0: number, y0: number, x1: number, y1: number): Warren[] {
    return this.contentIn(x0, y0, x1, y1, (r) => r.warrens);
  }

  campsIn(x0: number, y0: number, x1: number, y1: number): RealmCamp[] {
    return this.contentIn(x0, y0, x1, y1, (r) => r.camps);
  }

  sitesIn(x0: number, y0: number, x1: number, y1: number): RealmSite[] {
    return this.contentIn(x0, y0, x1, y1, recSites);
  }

  private contentIn<E extends { x: number; y: number }>(x0: number, y0: number, x1: number, y1: number, list: (r: ChunkRecord) => readonly E[]): E[] {
    const out: E[] = [];
    for (const r of this.recordsIn(x0, y0, x1, y1)) for (const e of list(r)) if (e.x >= x0 && e.x < x1 && e.y >= y0 && e.y < y1) out.push(e);
    return out;
  }

  /** The records of the chunks a rect touches, row by row. */
  private recordsIn(x0: number, y0: number, x1: number, y1: number): ChunkRecord[] {
    const out: ChunkRecord[] = [];
    const c0 = Math.max(0, Math.floor(x0 / CHUNK));
    const c1 = Math.min(CN - 1, Math.floor((x1 - 1) / CHUNK));
    const d0 = Math.max(0, Math.floor(y0 / CHUNK));
    const d1 = Math.min(CN - 1, Math.floor((y1 - 1) / CHUNK));
    for (let cy = d0; cy <= d1; cy++) for (let cx = c0; cx <= c1; cx++) out.push(this.store.get(cx, cy)!);
    return out;
  }
}

registerRealmWorld('realm2', (cfg) => {
  if (cfg.mapW !== CN * CHUNK || cfg.mapH !== CN * CHUNK || cfg.chunk !== CHUNK) throw new Error(`a realm2 world is ${CN * CHUNK} x ${CN * CHUNK} in ${CHUNK}-tile chunks`);
  return new BigWorld(new RealmPlan({ seed: cfg.seed, mapW: cfg.mapW, mapH: cfg.mapH, chunk: cfg.chunk, genVersion: cfg.genVersion }), cfg);
});
