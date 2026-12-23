// Realm 2.0, Map 2.0 R1.2 (docs/design/map2.md §5, §8): the read side of the server realm as a `WorldLike`, over lazy
// generation chunks (chunk.ts). A chunk is made the first time a tile of it is asked for and kept (the server keeps
// every one: ~20 kB each, ~20 MB for the realm; the client's LRU is R1.6). Its nodes and spawners (R1.3) keep their
// runtime state here.
// Not wired into the server runtime yet (R1.4's BigWorld takes this over with the chunk store, portals and the
// hierarchical pathfinding; R1.5 runs a Game on it behind a dev flag).
// Exact maths only (the scan in tests/realm2chunk.test.ts covers this file).
import { T, type GatherNode, type Spawner } from '../world';
import type { Band, WorldLike } from '../worldlike';
import { CHUNK, chunkWalkable, realm2Chunk, type RealmChunk } from './chunk';
import { realm2LevelAt } from './content';
import { NO_BAND, type RealmPlan } from './plan';

const CN = 32;

export class RealmChunkWorld implements WorldLike {
  readonly seed: number;
  readonly mapW = CN * CHUNK;
  readonly mapH = CN * CHUNK;
  private readonly chunks = new Map<number, RealmChunk>();
  private readonly nodeMaps = new Map<number, Map<number, GatherNode>>();

  constructor(readonly plan: RealmPlan) {
    this.seed = plan.seed;
  }

  /** The chunk (cx, cy), made on first ask. */
  chunk(cx: number, cy: number): RealmChunk {
    const id = cy * CN + cx;
    let c = this.chunks.get(id);
    if (!c) {
      c = realm2Chunk(this.plan, cx, cy);
      this.chunks.set(id, c);
    }
    return c;
  }

  /** How many chunks are in memory. */
  get generated(): number {
    return this.chunks.size;
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.mapW && y < this.mapH;
  }

  private at(x: number, y: number): [RealmChunk, number, number] | null {
    x = Math.floor(x);
    y = Math.floor(y);
    if (!this.inBounds(x, y)) return null;
    const cx = x >> 6;
    const cy = y >> 6;
    return [this.chunk(cx, cy), x - cx * CHUNK, y - cy * CHUNK];
  }

  tile(x: number, y: number): T {
    const a = this.at(x, y);
    return a ? (a[0].tiles[a[2] * CHUNK + a[1]] as T) : T.DEEP;
  }

  walkable(x: number, y: number): boolean {
    const a = this.at(x, y);
    return !!a && chunkWalkable(a[0], a[1], a[2]);
  }

  private district(x: number, y: number): number {
    const a = this.at(x, y);
    return a ? a[0].district[a[2] * CHUNK + a[1]] - 1 : -1;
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

  /** The stamp of a woven hub (the realm's state: an unwoven land's hub is not safe yet). */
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

  /**
   * L0: plain A* over the tiles (World.findPath's rules: 8-connected, no corner cutting, `maxIter` expansions), the
   * chunks on its way made as it goes. TODO(R1.4): portals per chunk (L1) and the route graph (L2) for long trips.
   */
  findPath(sx: number, sy: number, tx: number, ty: number, maxIter = 8000): [number, number][] | null {
    sx = Math.floor(sx);
    sy = Math.floor(sy);
    tx = Math.floor(tx);
    ty = Math.floor(ty);
    if (!this.walkable(tx, ty)) return null;
    if (sx === tx && sy === ty) return [];
    const W = this.mapW;
    const start = sy * W + sx;
    const goal = ty * W + tx;
    const g = new Map<number, number>();
    const came = new Map<number, number>();
    const heap: [number, number][] = [];
    const push = (f: number, i: number) => {
      heap.push([f, i]);
      let c = heap.length - 1;
      while (c > 0) {
        const p = (c - 1) >> 1;
        if (heap[p][0] <= heap[c][0]) break;
        [heap[p], heap[c]] = [heap[c], heap[p]];
        c = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        let c = 0;
        for (;;) {
          const l = c * 2 + 1;
          const rr = l + 1;
          let m = c;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (rr < heap.length && heap[rr][0] < heap[m][0]) m = rr;
          if (m === c) break;
          [heap[m], heap[c]] = [heap[c], heap[m]];
          c = m;
        }
      }
      return top;
    };
    const h = (i: number) => {
      const dx = Math.abs((i % W) - tx);
      const dy = Math.abs(((i / W) | 0) - ty);
      return Math.max(dx, dy) + 0.414 * Math.min(dx, dy);
    };
    g.set(start, 0);
    push(h(start), start);
    let iter = 0;
    while (heap.length && iter++ < maxIter) {
      const [, cur] = pop();
      if (cur === goal) {
        const path: [number, number][] = [];
        for (let c = cur; c !== start; c = came.get(c)!) path.push([c % W, (c / W) | 0]);
        return path.reverse();
      }
      const cx = cur % W;
      const cy = (cur / W) | 0;
      const cg = g.get(cur)!;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = cx + dx;
          const ny = cy + dy;
          if (!this.walkable(nx, ny)) continue;
          if (dx && dy && (!this.walkable(cx + dx, cy) || !this.walkable(cx, cy + dy))) continue;
          const ni = ny * W + nx;
          const ng = cg + (dx && dy ? 1.414 : 1);
          const old = g.get(ni);
          if (old !== undefined && old <= ng) continue;
          g.set(ni, ng);
          came.set(ni, cur);
          push(ng + h(ni), ni);
        }
    }
    return null;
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

  nodeOn(x: number, y: number): GatherNode | undefined {
    const a = this.at(x, y);
    if (!a) return undefined;
    const c = a[0];
    let m = this.nodeMaps.get(c.id);
    if (!m) {
      m = new Map(c.nodes.map((n) => [(n.y - c.cy * CHUNK) * CHUNK + n.x - c.cx * CHUNK, n]));
      this.nodeMaps.set(c.id, m);
    }
    return m.get(a[2] * CHUNK + a[1]);
  }

  nodesIn(x0: number, y0: number, x1: number, y1: number): GatherNode[] {
    const out: GatherNode[] = [];
    const c0 = Math.max(0, Math.floor(x0 / CHUNK));
    const c1 = Math.min(CN - 1, Math.floor((x1 - 1) / CHUNK));
    const d0 = Math.max(0, Math.floor(y0 / CHUNK));
    const d1 = Math.min(CN - 1, Math.floor((y1 - 1) / CHUNK));
    for (let cy = d0; cy <= d1; cy++)
      for (let cx = c0; cx <= c1; cx++) for (const n of this.chunk(cx, cy).nodes) if (n.x >= x0 && n.x < x1 && n.y >= y0 && n.y < y1) out.push(n);
    return out;
  }

  /** R1.3: the spawners (content.ts: family kinds, nests, hurlers, signature monsters, regional elites) in a rect. */
  spawnersIn(x0: number, y0: number, x1: number, y1: number): Spawner[] {
    const out: Spawner[] = [];
    const c0 = Math.max(0, Math.floor(x0 / CHUNK));
    const c1 = Math.min(CN - 1, Math.floor((x1 - 1) / CHUNK));
    const d0 = Math.max(0, Math.floor(y0 / CHUNK));
    const d1 = Math.min(CN - 1, Math.floor((y1 - 1) / CHUNK));
    for (let cy = d0; cy <= d1; cy++)
      for (let cx = c0; cx <= c1; cx++) for (const s of this.chunk(cx, cy).spawners) if (s.x >= x0 && s.x < x1 && s.y >= y0 && s.y < y1) out.push(s);
    return out;
  }
}
