// Realm 2.0, Map 2.0 R1.4 (docs/design/map2.md §5): hierarchical pathfinding over the chunk store (chunkstore.ts).
//  - L0: plain A* over tiles (World.findPath's rules: 8-connected, no corner cutting, a step 1, a diagonal 1.414), in a
//    tile window with a `maxIter` budget: short trips, monsters, and the refinement of every longer path, one leg at a
//    time inside one chunk.
//  - L1: HPA-style portals. A chunk's portals sit on its edges: every run of tiles walkable on both sides of a shared
//    edge, split into pieces of at most 16 tiles, gives one portal pair (the piece's middle tile on each side, one
//    step apart). The cost between two portals of a chunk is an exact Dijkstra inside the chunk, built once and kept
//    in the record (`ChunkNav`). A query adds its start and goal (a Dijkstra each in their own chunk) and runs A* over
//    the portals of a window of chunks (7 x 7 by design, p95 <= 2 ms, <= 3,000 expansions).
//  - L2: the plan's route graph (hubs, crossings, district centres, pockets, beacon sites) over open edges only (an
//    unwoven land's thresholds close its edges), refined lazily leg by leg along the road polylines.
//  - The runtime mask (an unwoven land's tiles are not walkable) lives in the records' walk bits, so L0 and L1 never
//    cross a closed threshold either.
// Deterministic (no randomness, ties broken by insertion order) and exact maths only (tests/realm2big.test.ts scans).
import { CHUNK } from './chunk';
import { CN, recWalk, type ChunkNav, type ChunkRecord, type ChunkStore } from './chunkstore';
import type { RealmPlan, RouteEdge } from './plan';

const CC = CHUNK * CHUNK;
/** Cost of a diagonal step (World.findPath's). */
export const DIAG = 1.414;
/** Longest run of edge tiles one portal stands for (map2 §5). */
export const PORTAL_SPAN = 16;
/** Portal-to-portal costs are kept in 1/16 tiles (Uint16); NAV_NONE: no way inside the chunk. */
export const NAV_UNIT = 16;
export const NAV_NONE = 65535;
/** Portals a chunk can hold in a key (chunkId * KEY + portal). */
const KEY = 512;

export type Path = [number, number][];

/** Octile distance with World.findPath's weights (admissible and consistent for its step costs). */
export function octile(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax > bx ? ax - bx : bx - ax;
  const dy = ay > by ? ay - by : by - ay;
  return dx > dy ? dx + (DIAG - 1) * dy : dy + (DIAG - 1) * dx;
}

/** The cost of a tile path from (sx, sy): 1 a step, 1.414 a diagonal. */
export function pathCost(sx: number, sy: number, path: readonly (readonly [number, number])[]): number {
  let c = 0;
  let px = sx;
  let py = sy;
  for (const [x, y] of path) {
    c += x !== px && y !== py ? DIAG : 1;
    px = x;
    py = y;
  }
  return c;
}

// ---------------------------------------------------------------------------------------------------------- heap
/** A binary min-heap of (key, value) with typed storage; ties pop in no promised order but deterministically. */
export class MinHeap {
  private k = new Float64Array(256);
  private v = new Int32Array(256);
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
    let c = this.size++;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (this.k[p] <= key) break;
      this.k[c] = this.k[p];
      this.v[c] = this.v[p];
      c = p;
    }
    this.k[c] = key;
    this.v[c] = val;
  }

  /** The smallest key (the heap must not be empty). */
  topKey(): number {
    return this.k[0];
  }

  pop(): number {
    const top = this.v[0];
    const n = --this.size;
    if (n > 0) {
      const key = this.k[n];
      const val = this.v[n];
      let c = 0;
      for (;;) {
        const l = c * 2 + 1;
        if (l >= n) break;
        const r = l + 1;
        const m = r < n && this.k[r] < this.k[l] ? r : l;
        if (this.k[m] >= key) break;
        this.k[c] = this.k[m];
        this.v[c] = this.v[m];
        c = m;
      }
      this.k[c] = key;
      this.v[c] = val;
    }
    return top;
  }
}

const DX8 = [1, -1, 0, 0, 1, 1, -1, -1];
const DY8 = [0, 0, 1, -1, 1, -1, 1, -1];

// ---------------------------------------------------------------------------------------------------------- L0
/** A tile window (x0 <= x < x1, y0 <= y < y1). */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Search buffers over a window, grown on demand and reused (a generation stamp clears them). */
class Grid {
  g = new Float64Array(0);
  came = new Int32Array(0);
  seen = new Uint32Array(0);
  gen = 0;
  readonly heap = new MinHeap();

  begin(n: number): void {
    if (this.g.length < n) {
      this.g = new Float64Array(n);
      this.came = new Int32Array(n);
      this.seen = new Uint32Array(n);
      this.gen = 0;
    }
    if (++this.gen === 0xffffffff) {
      this.seen.fill(0);
      this.gen = 1;
    }
    this.heap.clear();
  }
}

const big = new Grid();
const local = new Grid();

/** What a tile search reports besides its path. */
export interface SearchStats {
  expanded: number;
}

/**
 * L0: A* over tiles inside `rect` (World.findPath's rules), at most `maxIter` expansions. `walk(x, y)` is the walk
 * test; the start itself need not be walkable. Tiles after the start, [] when start = goal, null when not found.
 */
export function tileAStar(walk: (x: number, y: number) => boolean, sx: number, sy: number, tx: number, ty: number, rect: Rect, maxIter = 8000, stats?: SearchStats): Path | null {
  if (sx === tx && sy === ty) return [];
  const W = rect.x1 - rect.x0;
  const H = rect.y1 - rect.y0;
  if (sx < rect.x0 || sy < rect.y0 || sx >= rect.x1 || sy >= rect.y1 || tx < rect.x0 || ty < rect.y0 || tx >= rect.x1 || ty >= rect.y1) return null;
  if (!walk(tx, ty)) return null;
  const s = big;
  s.begin(W * H);
  const { g, came, seen, heap } = s;
  const gen = s.gen;
  const start = (sy - rect.y0) * W + (sx - rect.x0);
  const goal = (ty - rect.y0) * W + (tx - rect.x0);
  g[start] = 0;
  came[start] = -1;
  seen[start] = gen;
  heap.push(octile(sx, sy, tx, ty), start);
  let iter = 0;
  while (heap.size && iter++ < maxIter) {
    const f = heap.topKey();
    const cur = heap.pop();
    const cx = (cur % W) + rect.x0;
    const cy = ((cur / W) | 0) + rect.y0;
    const cg = g[cur];
    if (f - octile(cx, cy, tx, ty) > cg + 1e-4) continue; // a stale entry
    if (cur === goal) {
      if (stats) stats.expanded = iter;
      const path: Path = [];
      for (let c = cur; c !== start; c = came[c]) path.push([(c % W) + rect.x0, ((c / W) | 0) + rect.y0]);
      return path.reverse();
    }
    for (let d = 0; d < 8; d++) {
      const dx = DX8[d];
      const dy = DY8[d];
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < rect.x0 || ny < rect.y0 || nx >= rect.x1 || ny >= rect.y1) continue;
      if (!walk(nx, ny)) continue;
      if (dx && dy && (!walk(cx + dx, cy) || !walk(cx, cy + dy))) continue;
      const ni = cur + dy * W + dx;
      const ng = cg + (dx && dy ? DIAG : 1);
      if (seen[ni] === gen && g[ni] <= ng) continue;
      seen[ni] = gen;
      g[ni] = ng;
      came[ni] = cur;
      heap.push(ng + octile(nx, ny, tx, ty), ni);
    }
  }
  if (stats) stats.expanded = iter;
  return null;
}

// ---------------------------------------------------------------------------------------------------------- in-chunk
// In-chunk searches run on a padded copy of the chunk's walk bits (66 x 66, a blocked frame), so no step needs a bounds
// test; padded index p = (j + 1) * 66 + i + 1 for local tile (i, j).
const PW = CHUNK + 2;
const PN = PW * PW;
const P8 = [1, -1, PW, -PW, PW + 1, -PW + 1, PW - 1, -PW - 1];
/** The orthogonal neighbours a diagonal step needs (no corner cutting): x part, y part. */
const P8X = [0, 0, 0, 0, 1, 1, -1, -1];
const P8Y = [0, 0, 0, 0, PW, -PW, PW, -PW];
const pad = new Uint8Array(PN);
let padRec: ChunkRecord | null = null;
let padSig = -1;

/** Local tile index to padded index and back. */
function kp(k: number): number {
  return k + 2 * (k >> 6) + PW + 1;
}
function pk(p: number): number {
  return p - PW - 1 - 2 * (((p / PW) | 0) - 1);
}

/** Fill the padded walk grid of a record (kept while the same record and mask are asked again). */
function padFor(r: ChunkRecord): Uint8Array {
  if (padRec === r && padSig === r.maskSig) return pad;
  pad.fill(0);
  for (let k = 0; k < CC; k++) if (recWalk(r, k)) pad[kp(k)] = 1;
  padRec = r;
  padSig = r.maskSig;
  return pad;
}

const DONE = new Uint8Array(PN);
const WANT = new Uint8Array(PN);

/**
 * Dijkstra inside one chunk from local tile k0 until every target (local tiles, from index `from`) is settled or the
 * chunk is exhausted. Costs stay in `local.g` at padded indices (valid where `local.seen === gen`). Returns gen.
 */
function chunkDijkstra(r: ChunkRecord, k0: number, targets: ArrayLike<number>, from = 0): number {
  const w = padFor(r);
  const s = local;
  s.begin(PN);
  const { g, seen, heap } = s;
  const gen = s.gen;
  DONE.fill(0);
  let left = 0;
  for (let t = from; t < targets.length; t++) {
    const p = kp(targets[t]);
    if (!WANT[p]) {
      WANT[p] = 1;
      left++;
    }
  }
  const p0 = kp(k0);
  g[p0] = 0;
  seen[p0] = gen;
  heap.push(0, p0);
  while (heap.size && left > 0) {
    const f = heap.topKey();
    const p = heap.pop();
    if (DONE[p] || f > g[p]) continue;
    DONE[p] = 1;
    if (WANT[p]) {
      WANT[p] = 0;
      left--;
    }
    const gp = g[p];
    for (let d = 0; d < 8; d++) {
      const q = p + P8[d];
      if (!w[q]) continue;
      if (d >= 4 && (!w[p + P8X[d]] || !w[p + P8Y[d]])) continue;
      const ng = gp + (d >= 4 ? DIAG : 1);
      if (seen[q] === gen && g[q] <= ng) continue;
      seen[q] = gen;
      g[q] = ng;
      heap.push(ng, q);
    }
  }
  // leave WANT clean for the next search
  for (let t = from; t < targets.length; t++) WANT[kp(targets[t])] = 0;
  return gen;
}

/** The cost Dijkstra found to local tile k (Infinity if not reached). */
function reached(gen: number, k: number): number {
  const p = kp(k);
  return local.seen[p] === gen ? local.g[p] : Infinity;
}

/**
 * A* on a padded walk grid `w` (`pw` wide, a blocked frame round it) between padded indices p0 and p1 (World.findPath's
 * rules): padded indices after p0, or null.
 */
function padAStar(w: Uint8Array, pw: number, p0: number, p1: number): number[] | null {
  if (p0 === p1) return [];
  const s = local;
  s.begin(w.length);
  const { g, came, seen, heap } = s;
  const gen = s.gen;
  const off = [1, -1, pw, -pw, pw + 1, -pw + 1, pw - 1, -pw - 1];
  const offY = [0, 0, 0, 0, pw, -pw, pw, -pw];
  const ti = p1 % pw;
  const tj = (p1 / pw) | 0;
  const h = (p: number) => octile(p % pw, (p / pw) | 0, ti, tj);
  g[p0] = 0;
  came[p0] = -1;
  seen[p0] = gen;
  heap.push(h(p0), p0);
  while (heap.size) {
    const f = heap.topKey();
    const p = heap.pop();
    if (f - h(p) > g[p] + 1e-6) continue;
    if (p === p1) {
      const out: number[] = [];
      for (let c = p; c !== p0; c = came[c]) out.push(c);
      return out.reverse();
    }
    const gp = g[p];
    for (let d = 0; d < 8; d++) {
      const q = p + off[d];
      if (!w[q]) continue;
      if (d >= 4 && (!w[p + P8X[d]] || !w[p + offY[d]])) continue;
      const ng = gp + (d >= 4 ? DIAG : 1);
      if (seen[q] === gen && g[q] <= ng) continue;
      seen[q] = gen;
      g[q] = ng;
      came[q] = p;
      heap.push(ng + h(q), q);
    }
  }
  return null;
}

/** A* inside one chunk between two local tiles: local tiles after k0, or null. */
function chunkAStar(r: ChunkRecord, k0: number, k1: number): number[] | null {
  const out = padAStar(padFor(r), PW, kp(k0), kp(k1));
  return out && out.map(pk);
}

const pair = new Uint8Array((2 * CHUNK + 2) * (CHUNK + 2));

/**
 * A* over two neighbouring chunks (a 128 x 64 or 64 x 128 window) between two world tiles: world tiles after the
 * start, or null. The refinement's lookahead (see `l1Pieces`).
 */
function pairAStar(a: ChunkRecord, b: ChunkRecord, sx: number, sy: number, tx: number, ty: number): Path | null {
  const ox = Math.min(a.cx, b.cx) * CHUNK;
  const oy = Math.min(a.cy, b.cy) * CHUNK;
  const W = (Math.abs(a.cx - b.cx) + 1) * CHUNK;
  const H = (Math.abs(a.cy - b.cy) + 1) * CHUNK;
  const pw = W + 2;
  const w = pair.subarray(0, pw * (H + 2));
  w.fill(0);
  for (const r of [a, b]) {
    const bx = r.cx * CHUNK - ox + 1;
    const by = r.cy * CHUNK - oy + 1;
    for (let k = 0; k < CC; k++) if (recWalk(r, k)) w[(by + (k >> 6)) * pw + bx + (k & 63)] = 1;
  }
  const out = padAStar(w, pw, (sy - oy + 1) * pw + sx - ox + 1, (ty - oy + 1) * pw + tx - ox + 1);
  return out && out.map((p) => [(p % pw) - 1 + ox, ((p / pw) | 0) - 1 + oy]);
}

/** Connected parts of a chunk's walkable tiles (4-connected, which is 8-connected without corner cutting): 0 blocked. */
function components(r: ChunkRecord): Uint16Array {
  const comp = new Uint16Array(CC);
  const q = new Int32Array(CC);
  let next = 0;
  for (let k0 = 0; k0 < CC; k0++) {
    if (comp[k0] || !recWalk(r, k0)) continue;
    comp[k0] = ++next;
    let qh = 0;
    let qt = 0;
    q[qt++] = k0;
    while (qh < qt) {
      const k = q[qh++];
      const i = k & 63;
      if (i < CHUNK - 1 && !comp[k + 1] && recWalk(r, k + 1)) (comp[k + 1] = next), (q[qt++] = k + 1);
      if (i > 0 && !comp[k - 1] && recWalk(r, k - 1)) (comp[k - 1] = next), (q[qt++] = k - 1);
      if (k + CHUNK < CC && !comp[k + CHUNK] && recWalk(r, k + CHUNK)) (comp[k + CHUNK] = next), (q[qt++] = k + CHUNK);
      if (k >= CHUNK && !comp[k - CHUNK] && recWalk(r, k - CHUNK)) (comp[k - CHUNK] = next), (q[qt++] = k - CHUNK);
    }
  }
  return comp;
}

// ---------------------------------------------------------------------------------------------------------- portals
/** Side d of a chunk: 0 north, 1 east, 2 south, 3 west; the neighbour's offset and the local tile at offset t. */
const SIDE_DX = [0, 1, 0, -1];
const SIDE_DY = [-1, 0, 1, 0];
function sideTile(side: number, t: number): number {
  switch (side) {
    case 0:
      return t;
    case 1:
      return t * CHUNK + CHUNK - 1;
    case 2:
      return (CHUNK - 1) * CHUNK + t;
    default:
      return t * CHUNK;
  }
}

/**
 * The portal offsets along a shared edge, ascending. A crossing is an offset walkable on both sides; crossings join a
 * group while the group spans fewer than 16 tiles and they link the same connected part on each side (so a group's
 * crossings are interchangeable for reachability, a few steps apart for cost); each group's portal is its crossing
 * nearest its middle. The same on both chunks of the edge (the same bits and parts, read from either side).
 */
function edgeOffsets(a: ChunkRecord, ca: Uint16Array, side: number, b: ChunkRecord, cb: Uint16Array): number[] {
  const opp = (side + 2) & 3;
  const out: number[] = [];
  let group: number[] = [];
  let pa = 0;
  let pb = 0;
  const flush = () => {
    if (!group.length) return;
    const mid = (group[0] + group[group.length - 1]) / 2;
    let best = group[0];
    for (const t of group) if (Math.abs(t - mid) < Math.abs(best - mid)) best = t;
    out.push(best);
    group = [];
  };
  for (let t = 0; t < CHUNK; t++) {
    const ka = sideTile(side, t);
    const kb = sideTile(opp, t);
    if (!recWalk(a, ka) || !recWalk(b, kb)) continue;
    if (group.length && (ca[ka] !== pa || cb[kb] !== pb || t - group[0] >= PORTAL_SPAN)) flush();
    if (!group.length) {
      pa = ca[ka];
      pb = cb[kb];
    }
    group.push(t);
  }
  flush();
  return out;
}

/** Build a chunk's portals and the costs between them (the store's `navBuilder`). */
export function buildNav(store: ChunkStore, r: ChunkRecord): ChunkNav {
  const tiles: number[] = [];
  const side = new Uint16Array(5);
  const nbs = [0, 1, 2, 3].map((s) => store.get(r.cx + SIDE_DX[s], r.cy + SIDE_DY[s]));
  const cr = components(r);
  for (let s = 0; s < 4; s++) {
    side[s] = tiles.length;
    const nb = nbs[s];
    if (!nb) continue;
    for (const t of edgeOffsets(r, cr, s, nb, components(nb))) tiles.push(sideTile(s, t));
  }
  side[4] = tiles.length;
  const n = tiles.length;
  if (n >= KEY) throw new Error(`chunk ${r.cx},${r.cy}: ${n} portals (at most ${KEY - 1})`);
  const dist = new Uint16Array(n * n).fill(NAV_NONE);
  for (let i = 0; i < n; i++) {
    dist[i * n + i] = 0;
    if (i === n - 1) break;
    // only portals of the same part can be reached
    const same: number[] = [];
    for (let j = i + 1; j < n; j++) if (cr[tiles[j]] === cr[tiles[i]]) same.push(tiles[j]);
    if (!same.length) continue;
    const gen = chunkDijkstra(r, tiles[i], same);
    for (let j = i + 1; j < n; j++) {
      const d = reached(gen, tiles[j]);
      if (d < Infinity) dist[i * n + j] = dist[j * n + i] = Math.min(NAV_NONE - 1, Math.floor(d * NAV_UNIT + 0.5));
    }
  }
  return { sig: store.maskSig, tile: Uint16Array.from(tiles), side, dist };
}

// ---------------------------------------------------------------------------------------------------------- L1
/** A chunk window (cx0 <= cx <= cx1, cy0 <= cy <= cy1). */
export interface ChunkWin {
  cx0: number;
  cy0: number;
  cx1: number;
  cy1: number;
}

/** The window of chunks round two tiles, `margin` chunks wider on every side (clamped to the realm). */
export function chunkWindow(sx: number, sy: number, tx: number, ty: number, margin: number): ChunkWin {
  const a = Math.min(sx, tx) >> 6;
  const b = Math.max(sx, tx) >> 6;
  const c = Math.min(sy, ty) >> 6;
  const d = Math.max(sy, ty) >> 6;
  return { cx0: Math.max(0, a - margin), cx1: Math.min(CN - 1, b + margin), cy0: Math.max(0, c - margin), cy1: Math.min(CN - 1, d + margin) };
}

const START = CN * CN * KEY;
const GOAL = START + 1;

/** An abstract L1 path: the tiles it passes through (start, portals, goal) and its exact cost. */
export interface AbstractPath {
  sx: number;
  sy: number;
  /** Abstract steps after the start: world tiles, each reached from the previous one inside one chunk or by one step. */
  steps: [number, number][];
  cost: number;
  expanded: number;
}

export interface L1Options {
  win: ChunkWin;
  /** Abstract expansions allowed (default 3,000 by design; a failed search returns null). */
  maxExpand?: number;
}

/** L1: A* over the portals of a chunk window between two tiles (the goal walkable). Null when not found. */
export function l1Search(store: ChunkStore, sx: number, sy: number, tx: number, ty: number, opts: L1Options): AbstractPath | null {
  const { win } = opts;
  const maxExpand = opts.maxExpand ?? 3000;
  const scx = sx >> 6;
  const scy = sy >> 6;
  const tcx = tx >> 6;
  const tcy = ty >> 6;
  const inWin = (cx: number, cy: number) => cx >= win.cx0 && cx <= win.cx1 && cy >= win.cy0 && cy <= win.cy1;
  if (!inWin(scx, scy) || !inWin(tcx, tcy)) return null;
  const sRec = store.get(scx, scy)!;
  const tRec = store.get(tcx, tcy)!;
  const sK = (sy - scy * CHUNK) * CHUNK + sx - scx * CHUNK;
  const tK = (ty - tcy * CHUNK) * CHUNK + tx - tcx * CHUNK;
  if (!recWalk(tRec, tK)) return null;
  if (sx === tx && sy === ty) return { sx, sy, steps: [], cost: 0, expanded: 0 };
  const sNav = store.nav(sRec);
  const tNav = store.nav(tRec);
  // the start's and the goal's costs to their chunks' portals (and to each other when they share a chunk)
  const same = sRec.id === tRec.id;
  const sTargets = same ? [...sNav.tile, tK] : [...sNav.tile];
  let gen = chunkDijkstra(sRec, sK, sTargets);
  const sCost = new Float64Array(sNav.tile.length);
  for (let i = 0; i < sCost.length; i++) sCost[i] = reached(gen, sNav.tile[i]);
  const direct = same ? reached(gen, tK) : Infinity;
  gen = chunkDijkstra(tRec, tK, tNav.tile);
  const tCost = new Float64Array(tNav.tile.length);
  for (let i = 0; i < tCost.length; i++) tCost[i] = reached(gen, tNav.tile[i]);

  const g = new Map<number, number>();
  const came = new Map<number, number>();
  const closed = new Set<number>();
  const heap = new MinHeap();
  const xy = (key: number): [number, number] => {
    if (key === START) return [sx, sy];
    if (key === GOAL) return [tx, ty];
    const id = Math.floor(key / KEY);
    const nav = store.nav(store.rec(id));
    const k = nav.tile[key % KEY];
    return [(id % CN) * CHUNK + (k % CHUNK), ((id / CN) | 0) * CHUNK + ((k / CHUNK) | 0)];
  };
  const relax = (from: number, to: number, cost: number, toX: number, toY: number) => {
    const ng = g.get(from)! + cost;
    const old = g.get(to);
    if (old !== undefined && old <= ng) return;
    g.set(to, ng);
    came.set(to, from);
    heap.push(ng + octile(toX, toY, tx, ty), to);
  };
  g.set(START, 0);
  heap.push(octile(sx, sy, tx, ty), START);
  let expanded = 0;
  while (heap.size) {
    const u = heap.pop();
    if (closed.has(u)) continue;
    closed.add(u);
    if (u === GOAL) {
      const steps: [number, number][] = [];
      for (let c = u; c !== START; c = came.get(c)!) steps.push(xy(c));
      return { sx, sy, steps: steps.reverse(), cost: g.get(GOAL)!, expanded };
    }
    if (++expanded > maxExpand) return null;
    if (u === START) {
      const base = sRec.id * KEY;
      for (let i = 0; i < sCost.length; i++) if (sCost[i] < Infinity) {
        const k = sNav.tile[i];
        relax(START, base + i, sCost[i], scx * CHUNK + (k % CHUNK), scy * CHUNK + ((k / CHUNK) | 0));
      }
      if (direct < Infinity) relax(START, GOAL, direct, tx, ty);
      continue;
    }
    const id = Math.floor(u / KEY);
    const i = u % KEY;
    const rec = store.rec(id);
    const nav = store.nav(rec);
    const n = nav.tile.length;
    const cx = id % CN;
    const cy = (id / CN) | 0;
    // across the chunk
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const dq = nav.dist[i * n + j];
      if (dq === NAV_NONE) continue;
      const d = dq / NAV_UNIT;
      const k = nav.tile[j];
      relax(u, id * KEY + j, d, cx * CHUNK + (k % CHUNK), cy * CHUNK + ((k / CHUNK) | 0));
    }
    // to the goal
    if (id === tRec.id && tCost[i] < Infinity) relax(u, GOAL, tCost[i], tx, ty);
    // over the edge, one step to the twin portal
    let s = 0;
    while (i >= nav.side[s + 1]) s++;
    const ncx = cx + SIDE_DX[s];
    const ncy = cy + SIDE_DY[s];
    if (!inWin(ncx, ncy)) continue;
    const nid = ncy * CN + ncx;
    const nNav = store.nav(store.rec(nid));
    const opp = (s + 2) & 3;
    const rank = i - nav.side[s];
    if (nNav.side[opp + 1] - nNav.side[opp] !== nav.side[s + 1] - nav.side[s]) throw new Error(`portals disagree on the edge ${cx},${cy} side ${s}`);
    const j = nNav.side[opp] + rank;
    const k = nNav.tile[j];
    relax(u, nid * KEY + j, 1, ncx * CHUNK + (k % CHUNK), ncy * CHUNK + ((k / CHUNK) | 0));
  }
  return null;
}

/**
 * The refinement of an L1 path, as pieces to run in order (lazily: one piece per chunk crossed). The abstract path
 * visits chunks c0, c1, ..., cm; piece k walks from where the last piece stopped (in ck) towards the exit of c(k+1)
 * (its portal on, or the goal) by A* over ck and c(k+1) together, and keeps the walk up to its last step into c(k+1):
 * the crossing is chosen with a chunk of lookahead instead of being pinned to the portal's tile, so portals cost
 * little detour. The rest of that walk stays inside c(k+1) to its exit, so the next piece always finds a way.
 */
export function l1Pieces(store: ChunkStore, a: AbstractPath): (() => Path | null)[] {
  const visits: { c: number; x: number; y: number }[] = [{ c: (a.sy >> 6) * CN + (a.sx >> 6), x: a.sx, y: a.sy }];
  for (const [x, y] of a.steps) {
    const c = (y >> 6) * CN + (x >> 6);
    const v = visits[visits.length - 1];
    if (c === v.c) (v.x = x), (v.y = y);
    else visits.push({ c, x, y });
  }
  if (!a.steps.length) return [];
  let cx = a.sx;
  let cy = a.sy;
  if (visits.length === 1) {
    const v = visits[0];
    return [
      () => {
        const r = store.rec(v.c);
        const ox = r.cx * CHUNK;
        const oy = r.cy * CHUNK;
        const out = chunkAStar(r, (cy - oy) * CHUNK + cx - ox, (v.y - oy) * CHUNK + v.x - ox);
        return out && out.map((k) => [ox + (k & 63), oy + (k >> 6)]);
      },
    ];
  }
  const pieces: (() => Path | null)[] = [];
  for (let k = 0; k + 1 < visits.length; k++) {
    const last = k + 2 === visits.length;
    pieces.push(() => {
      const ra = store.rec(visits[k].c);
      const rb = store.rec(visits[k + 1].c);
      const p = pairAStar(ra, rb, cx, cy, visits[k + 1].x, visits[k + 1].y);
      if (!p) return null;
      let end = p.length;
      if (!last) {
        // keep the walk up to its last step into the next chunk
        const inB = (t: [number, number]) => t[0] >> 6 === rb.cx && t[1] >> 6 === rb.cy;
        end = p.length - 1;
        while (end > 0 && inB(p[end - 1])) end--;
        end++;
      }
      const out = p.slice(0, end);
      if (out.length) [cx, cy] = out[out.length - 1];
      return out;
    });
  }
  return pieces;
}

/** Refine a whole abstract path into tiles (after the start). */
export function refineAll(store: ChunkStore, a: AbstractPath): Path | null {
  const out: Path = [];
  for (const piece of l1Pieces(store, a)) {
    const p = piece();
    if (!p) return null;
    for (const t of p) out.push(t);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------- L2
/** One road leg of an L2 route, walked from `from` to `to`: its polyline in walking order. */
export interface RoadLeg {
  edge: RouteEdge;
  from: number;
  to: number;
  points: (readonly [number, number])[];
}

export interface RoadRoute {
  legs: RoadLeg[];
  /** Travel cost (tiles of flat road, climbs and fords included). */
  cost: number;
}

/** A place on a road: past its point `i`, `at` tiles from its start. */
interface RoadSpot {
  e: RouteEdge;
  i: number;
  at: number;
}

/** L2: the route graph over open edges (the plan's realm state), Dijkstra with a heap; ferries only when asked. */
export class RoadNet {
  private readonly heap = new MinHeap();
  private dist = new Float64Array(0);
  private via = new Int32Array(0);
  private done = new Uint8Array(0);

  constructor(readonly plan: RealmPlan) {}

  /** The quickest open road from route node a to route node b (indices into `plan.routes().nodes`), or null. */
  route(a: number, b: number, ferries = false): RoadRoute | null {
    const { nodes, edges } = this.plan.routes();
    const adj = this.plan.core.adj;
    const n = nodes.length;
    if (this.dist.length < n) {
      this.dist = new Float64Array(n);
      this.via = new Int32Array(n);
      this.done = new Uint8Array(n);
    }
    const { dist, via, done, heap } = this;
    dist.fill(Infinity, 0, n);
    via.fill(-1, 0, n);
    done.fill(0, 0, n);
    heap.clear();
    dist[a] = 0;
    heap.push(0, a);
    while (heap.size) {
      const u = heap.pop();
      if (done[u]) continue;
      done[u] = 1;
      if (u === b) break;
      for (const ei of adj[u]) {
        const e = edges[ei];
        if (!e.open || (!ferries && e.kind === 'ferry')) continue;
        const v = e.ai === u ? e.bi : e.ai;
        const nd = dist[u] + e.cost;
        if (nd < dist[v]) {
          dist[v] = nd;
          via[v] = ei;
          heap.push(nd, v);
        }
      }
    }
    if (dist[b] === Infinity) return null;
    const legs: RoadLeg[] = [];
    let v = b;
    while (v !== a) {
      const e = edges[via[v]];
      const rev = e.ai === v;
      const u = rev ? e.bi : e.ai;
      legs.push({ edge: e, from: u, to: v, points: rev ? [...e.points].reverse() : [...e.points] });
      v = u;
    }
    return { legs: legs.reverse(), cost: dist[b] };
  }

  /** Each open road within `reach` of a tile (roads share their paving near a fork), and the place on it nearest the tile. */
  private spots(x: number, y: number, reach: number): RoadSpot[] {
    const out: RoadSpot[] = [];
    for (const e of this.plan.routes().edges) {
      if (!e.open || e.kind === 'ferry') continue;
      let best: RoadSpot | null = null;
      let bd = reach * reach;
      for (let i = 0; i + 1 < e.points.length; i++) {
        const [ax, ay] = e.points[i];
        const [bx, by] = e.points[i + 1];
        if (Math.min(ax, bx) - reach > x || Math.max(ax, bx) + reach < x || Math.min(ay, by) - reach > y || Math.max(ay, by) + reach < y) continue;
        const l2 = (bx - ax) * (bx - ax) + (by - ay) * (by - ay);
        const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l2)) : 0;
        const dx = ax + t * (bx - ax) - x;
        const dy = ay + t * (by - ay) - y;
        const d = dx * dx + dy * dy;
        if (d <= bd) ((bd = d), (best = { e, i, at: e.cum[i] + t * Math.sqrt(l2) }));
      }
      if (best) out.push(best);
    }
    return out;
  }

  /**
   * The shortest road from beside one tile to beside another, when both lie within `reach` of open roads and it is no
   * longer than `most`: its points between the two in walking order (none if they share a stretch), and its length.
   */
  along(sx: number, sy: number, tx: number, ty: number, reach: number, most = Infinity): { points: (readonly [number, number])[]; len: number } | null {
    const from = this.spots(sx, sy, reach);
    const to = from.length ? this.spots(tx, ty, reach) : [];
    let best: { points: (readonly [number, number])[]; len: number } | null = null;
    const better = (len: number) => len <= most && (!best || len < best.len);
    for (const a of from)
      for (const b of to) {
        if (a.e === b.e) {
          const len = Math.abs(a.at - b.at);
          if (better(len)) best = { points: a.i <= b.i ? a.e.points.slice(a.i + 1, b.i + 1) : a.e.points.slice(b.i + 1, a.i + 1).reverse(), len };
          continue;
        }
        // (from either end of the one road to either end of the other)
        for (const fromB of [false, true])
          for (const toB of [false, true]) {
            const ends = (fromB ? a.e.len - a.at : a.at) + (toB ? b.e.len - b.at : b.at);
            if (!better(ends)) continue;
            const r = this.route(fromB ? a.e.bi : a.e.ai, toB ? b.e.bi : b.e.ai);
            const len = r ? ends + r.legs.reduce((n, l) => n + l.edge.len, 0) : Infinity;
            if (!r || !better(len)) continue;
            const head = fromB ? a.e.points.slice(a.i + 1) : a.e.points.slice(0, a.i + 1).reverse();
            const tail = toB ? b.e.points.slice(b.i + 1).reverse() : b.e.points.slice(0, b.i + 1);
            best = { points: [...head, ...r.legs.flatMap((l) => l.points), ...tail], len };
          }
      }
    return best;
  }

  /** Open route nodes nearest a tile (straight distance), at most `k`. */
  nearestOpen(x: number, y: number, k: number): number[] {
    const { nodes } = this.plan.routes();
    return nodes
      .filter((n) => n.open)
      .map((n) => [n.index, octile(x, y, n.x, n.y)] as const)
      .sort((p, q) => p[1] - q[1] || p[0] - q[0])
      .slice(0, k)
      .map((p) => p[0]);
  }
}
