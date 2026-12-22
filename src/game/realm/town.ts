// The hand-drawn towns on the realm's map (docs/design/town/layout.md §3, §5): what a tile of a plan is, what lies
// inside a town, and the road join: the realm's roads, laid before anyone thinks of a town, are cut outside its edge,
// led to a gate and on along its streets. Read by the plan (plan.ts), and by whatever asks the ground of a town.
// Pure and DOM-free, **exact maths only** (as plan.ts: a test scans this file): a page and the server join alike.
import { TOWN_PLANS } from '../../data/towns';
import type { Edge, Ground, TownPlan, XY } from '../../data/towns/types';
import { CROFT_H, CROFT_W } from '../world';
import { CROFT_AT, CROFT_HUB } from './croftsite';
import type { HubInfo, RealmCore, RouteEdge } from './plan';

// ---------------------------------------------------------------------------------------------------------- the grid
/** A tile's code: under CELL_EDGE the index of its ground here (0: the land's own), then what blocks the way. */
export const GROUNDS: readonly Ground[] = ['own', 'grass', 'yard', 'earth', 'gravel', 'cobble', 'sett', 'steps', 'bed', 'gutter', 'plank', 'water'];
export const EDGES: readonly Edge[] = ['wall', 'hedge', 'stakes', 'bank', 'drystone'];
/** The town's edge: CELL_EDGE + the index in EDGES. */
export const CELL_EDGE = 32;
/** A solid prop. */
export const CELL_PROP = 48;
/** A building: CELL_PLOT + the index in `plan.plots`. */
export const CELL_PLOT = 64;
const WATER = GROUNDS.indexOf('water');
/** Does a tile of this code block the way? (Of `own` ground the land decides.) */
export const cellBlocks = (code: number): boolean => code >= CELL_EDGE || code === WATER;

export interface Town {
  readonly plan: TownPlan;
  /** The code of the tile at an offset from the hub's middle; 0 (the land's own ground) off the grid. */
  cell(dx: number, dy: number): number;
  /** The ground of that tile (an index into GROUNDS): under a solid prop, which hides its own in the grid, the nearest there is. */
  ground(dx: number, dy: number): number;
  /** The outline's bounds: x0, y0, x1, y1. */
  readonly box: readonly [number, number, number, number];
}

const TOWNS = new Map<string, Town>();

/** The town drawn for a hub, if it has one. */
export function townOf(hubId: string): Town | undefined {
  const had = TOWNS.get(hubId);
  const plan = Object.hasOwn(TOWN_PLANS, hubId) ? TOWN_PLANS[hubId] : undefined;
  if (had || !plan) return had;
  const [ox, oy] = plan.origin;
  const w = plan.rows[0].length;
  const h = plan.rows.length;
  const codes = new Map<string, number>([['*', CELL_PROP]]);
  for (const [ch, g] of Object.entries(plan.legend)) codes.set(ch, typeof g === 'string' ? GROUNDS.indexOf(g) : CELL_EDGE + EDGES.indexOf(g.edge));
  plan.plots.forEach((p, i) => codes.set(p.key, CELL_PLOT + i));
  const grid = new Uint8Array(w * h);
  plan.rows.forEach((row, j) => {
    for (let i = 0; i < w; i++) grid[j * w + i] = codes.get(row[i]) ?? 0;
  });
  const under = grid.slice();
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      if (grid[j * w + i] !== CELL_PROP) continue;
      // (ring by ring, row by row; a prop stands on paving or a yard, never on the land's own ground)
      ring: for (let q = 1; q < 6; q++)
        for (let y = Math.max(0, j - q); y <= Math.min(h - 1, j + q); y++)
          for (let x = Math.max(0, i - q); x <= Math.min(w - 1, i + q); x++) {
            const c = grid[y * w + x];
            if (!c || cellBlocks(c)) continue;
            under[j * w + i] = c;
            break ring;
          }
    }
  const xs = plan.outline.map((p) => p[0]);
  const ys = plan.outline.map((p) => p[1]);
  const read = (a: Uint8Array, dx: number, dy: number) => {
    const i = dx - ox;
    const j = dy - oy;
    return i < 0 || j < 0 || i >= w || j >= h ? 0 : a[j * w + i];
  };
  const t: Town = {
    plan,
    box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
    cell: (dx, dy) => read(grid, dx, dy),
    ground: (dx, dy) => read(under, dx, dy),
  };
  TOWNS.set(hubId, t);
  return t;
}

/** Is an offset inside the town's outline, or within `margin` tiles of it? */
export function insideTown(t: Town, dx: number, dy: number, margin = 0): boolean {
  const [x0, y0, x1, y1] = t.box;
  if (dx < x0 - margin || dy < y0 - margin || dx > x1 + margin || dy > y1 + margin) return false;
  const o = t.plan.outline;
  let inside = false;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    const [ax, ay] = o[i];
    const [bx, by] = o[j];
    if (by > dy !== ay > dy && dx < ((bx - ax) * (dy - ay)) / (by - ay) + ax) inside = !inside;
    if (margin > 0 && segD2(dx, dy, ax, ay, bx, by) <= margin * margin) return true;
  }
  return inside;
}

/** The square of the distance from a point to a segment. */
function segD2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let u = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  u = u < 0 ? 0 : u > 1 ? 1 : u;
  const x = ax + dx * u - px;
  const y = ay + dy * u - py;
  return x * x + y * y;
}

// ---------------------------------------------------------------------------------------------------------- the ways
type Pt = readonly [number, number];
const DI = [1, -1, 0, 0, 1, 1, -1, -1];
const DJ = [0, 0, 1, -1, 1, -1, 1, -1];
/** A road's points are this many steps apart at most (plan.ts lays them ~3 tiles apart). */
const STEP = 3;
/** The dearest tile a price may ask (the search's ring of buckets is made for it). */
const DEAREST = 12;
const RING = 2 * 14 * DEAREST + 1;

/**
 * Least-cost ways over a window of tiles, eight ways, never across a corner. `price`: whole, `least` to DEAREST a tile,
 * 0 where the way is closed. Costs are whole numbers (10 straight, 14 aslant), so ties fall the same on every engine.
 */
class Ways {
  private readonly prices: Int8Array;
  constructor(
    private readonly x0: number,
    private readonly y0: number,
    private readonly w: number,
    private readonly h: number,
    private readonly least: number,
    private readonly price: (x: number, y: number) => number,
  ) {
    this.prices = new Int8Array(w * h).fill(-1);
  }

  private at(x: number, y: number): number {
    const i = x - this.x0;
    const j = y - this.y0;
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return 0;
    const k = j * this.w + i;
    return this.prices[k] >= 0 ? this.prices[k] : (this.prices[k] = this.price(x, y));
  }

  /** The cheapest way from a tile (open or not) to the nearest of `goals`: which goal, and its points. */
  find(from: Pt, goals: readonly Pt[]): { goal: number; points: Pt[] } | null {
    const { x0, y0, w, h } = this;
    const cost = new Int32Array(w * h).fill(0x7fffffff);
    const prev = new Int32Array(w * h).fill(-1);
    const id = ([x, y]: Pt) => (x < x0 || y < y0 || x >= x0 + w || y >= y0 + h ? -1 : (y - y0) * w + x - x0);
    const want = goals.map(id);
    const start = id(from);
    if (start < 0) return null;
    // A*: what is left to the nearest goal costs this at least
    const rest = (x: number, y: number) => {
      let m = 0x7fffffff;
      for (const [gx, gy] of goals) {
        const dx = Math.abs(gx - x);
        const dy = Math.abs(gy - y);
        m = Math.min(m, dx > dy ? 10 * dx + 4 * dy : 10 * dy + 4 * dx);
      }
      return m * this.least;
    };
    const ring: number[][] = [];
    for (let i = 0; i < RING; i++) ring.push([]);
    const done = new Uint8Array(w * h);
    cost[start] = 0;
    let left = 1;
    let f = rest(from[0], from[1]);
    ring[f % RING].push(start);
    for (; left > 0; f++) {
      const list = ring[f % RING];
      for (const u of list) {
        left--;
        if (done[u]) continue;
        done[u] = 1;
        const c = cost[u];
        const g = want.indexOf(u);
        if (g >= 0) {
          const path: Pt[] = [];
          for (let k = u; k >= 0; k = prev[k]) path.push([x0 + (k % w), y0 + ((k / w) | 0)]);
          path.reverse();
          return { goal: g, points: this.straighten(path, path.map((p) => cost[id(p)])) };
        }
        const x = x0 + (u % w);
        const y = y0 + ((u / w) | 0);
        for (let d = 0; d < 8; d++) {
          const p = this.at(x + DI[d], y + DJ[d]);
          if (!p || (d > 3 && (!this.at(x + DI[d], y) || !this.at(x, y + DJ[d])))) continue;
          const n = c + p * (d > 3 ? 14 : 10);
          const v = u + DJ[d] * w + DI[d];
          if (n >= cost[v]) continue;
          cost[v] = n;
          prev[v] = u;
          ring[(n + rest(x + DI[d], y + DJ[d])) % RING].push(v);
          left++;
        }
      }
      list.length = 0;
    }
    return null;
  }

  /** The tiles of the straight line between two tiles (both ends) when it costs no more than `most`, else null. */
  private line(a: Pt, b: Pt, most: number): Pt[] | null {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const m = Math.max(Math.abs(dx), Math.abs(dy));
    const each = (10 * Math.sqrt(dx * dx + dy * dy)) / m;
    const out: Pt[] = [a];
    let sum = 0;
    for (let s = 1; s <= m; s++) {
      const x = Math.round(a[0] + (dx * s) / m);
      const y = Math.round(a[1] + (dy * s) / m);
      const [px, py] = out[s - 1];
      const p = this.at(x, y);
      if (!p || (x !== px && y !== py && (!this.at(x, py) || !this.at(px, y)))) return null;
      sum += p * each;
      if (sum > most) return null;
      out.push([x, y]);
    }
    return out;
  }

  /** A way tile by tile as a road's points: straight wherever that costs no more, a point every STEP tiles. */
  private straighten(path: Pt[], cost: number[]): Pt[] {
    const out: Pt[] = [path[0]];
    for (let i = 0; i + 1 < path.length; ) {
      let j = Math.min(path.length - 1, i + 40);
      let run: Pt[] | null = null;
      // (a slant costs 14 here and 14.14 there: hence the hair more)
      for (; j > i + 1 && !run; j--) run = this.line(path[i], path[j], (cost[j] - cost[i]) * 1.03 + 1);
      if (run) j++;
      else run = [path[i], path[i + 1]];
      for (let s = STEP; s < run.length - 1; s += STEP) out.push(run[s]);
      out.push(path[j]);
      i = j;
    }
    return out;
  }
}

// ---------------------------------------------------------------------------------------------------------- the join
/** A road is cut where it comes this near the outline (tiles)... */
const CUT = 6;
/** ...and its new way to a gate keeps this far from it. A road that only passes by, further out than this, is left. */
const CLEAR = 2;
/** The window round the outline the new ways are sought in: a cut lies CUT and one step of a road out at most. */
const ROOM = 24;
/** A tile of natural water costs a new way as much as this many dry ones. */
const WET = 4;
/** Streets narrower than CART are no way for a road; it keeps to the middle of the others, of a BROAD one by choice. */
const CART = 2.5;
const BROAD = 4;

/**
 * Lead the realm's roads through the towns' gates (layout.md §5, ticket 1). Called once, when a core has laid all its
 * roads: nothing the join does can bend a road elsewhere. Every road that meets a town with a plan is cut outside it,
 * taken over open ground to the nearest open gate, and from there down the streets to `arrive` (the hub's route node),
 * or to another gate if it only passes through. A district whose middle lies in the town has its route node at `arrive`.
 * Returns the roads no gate could be found for ("a -> b"); they keep the points they had.
 */
export function joinRoads(core: RealmCore): string[] {
  const unjoined: string[] = [];
  for (const h of core.hubs) {
    const t = townOf(h.id);
    if (t) joinTown(core, h, t, unjoined);
  }
  return unjoined;
}

function joinTown(core: RealmCore, h: HubInfo, t: Town, unjoined: string[]): void {
  const { plan } = t;
  const world = (p: XY): Pt => [h.x + p[0], h.y + p[1]];
  const near = ([x, y]: Pt, m: number) => insideTown(t, x - h.x, y - h.y, m);
  const arrive = world(plan.arrive);
  const gates = plan.gates.filter((g) => !g.shut);
  const outs = gates.map((g) => world(g.out));
  const [bx0, by0, bx1, by1] = t.box;
  const ways = (room: number, least: number, price: (x: number, y: number) => number) => {
    const x0 = Math.floor(bx0) - room;
    const y0 = Math.floor(by0) - room;
    return new Ways(h.x + x0, h.y + y0, Math.ceil(bx1) + room - x0 + 1, Math.ceil(by1) + room - y0 + 1, least, price);
  };
  // outside: dry ground of the hub's own land (barriers run between lands only), clear of the croft and the ring round it
  const croft = h.id === CROFT_HUB;
  const open = ways(ROOM, 1, (x, y) => {
    const dx = x - h.x;
    const dy = y - h.y;
    if (insideTown(t, dx, dy, CLEAR)) return 0;
    if (croft && dx >= CROFT_AT.x - 2 && dy >= CROFT_AT.y - 2 && dx <= CROFT_AT.x + CROFT_W + 1 && dy <= CROFT_AT.y + CROFT_H + 1) return 0;
    const land = core.landNear(x, y);
    if (land >= 0 && land !== h.region) return 0;
    return core.geo.waterAt(x, y) ? WET : 1;
  });
  // inside: the paving, best down the middle of a street and clear of the walls. The squares have no middle line, so
  // the grid is searched rather than the lines
  const middle = new Map<number, number>();
  for (const s of plan.streets) {
    if (s.width < CART) continue;
    const p = s.width >= BROAD ? 2 : 3;
    for (let i = 0; i + 1 < s.line.length; i++) {
      const [ax, ay] = s.line[i];
      const [bx, by] = s.line[i + 1];
      for (let y = Math.floor(Math.min(ay, by)) - 1; y <= Math.max(ay, by) + 1; y++)
        for (let x = Math.floor(Math.min(ax, bx)) - 1; x <= Math.max(ax, bx) + 1; x++) if (segD2(x, y, ax, ay, bx, by) <= 1) middle.set(y * 4096 + x, Math.min(p, middle.get(y * 4096 + x) ?? p));
    }
  }
  const soft = new Set(['grass', 'yard', 'bed', 'gutter'].map((g) => GROUNDS.indexOf(g as Ground)));
  const streets = ways(2, 2, (x, y) => {
    const dx = x - h.x;
    const dy = y - h.y;
    const c = t.cell(dx, dy);
    if (cellBlocks(c) || !insideTown(t, dx, dy, 1)) return 0;
    let p = soft.has(c) ? 9 : middle.get(dy * 4096 + dx) ?? 3;
    for (let d = 0; d < 8; d++)
      if (cellBlocks(t.cell(dx + DI[d], dy + DJ[d]))) {
        p += 3;
        break;
      }
    return p;
  });

  /** From gate g's `out` through it to `arrive` (to = -1), or out of gate `to`: one way for all who take it. */
  const known = new Map<number, Pt[] | null>();
  const through = (g: number, to: number): Pt[] | null => {
    if (to >= 0 && to < g) return through(to, g)?.slice().reverse() ?? null;
    const key = g * 64 + to + 1;
    const had = known.get(key);
    if (had !== undefined) return had;
    const way = streets.find(world(gates[g].at), [to < 0 ? arrive : world(gates[to].at)]);
    const pts = way && [...lead(outs[g], world(gates[g].at)), ...way.points, ...(to < 0 ? [] : lead(world(gates[to].at), outs[to]))];
    known.set(key, pts);
    return pts;
  };
  /** From where a road comes near (its points from its far end) to the nearest gate. */
  const joins = new Map<number, { goal: number; points: Pt[] } | null>();
  const toGate = (points: readonly Pt[]): { cut: number; gate: number; points: Pt[] } | null => {
    const cut = Math.max(0, points.findIndex((p) => near(p, CUT)) - 1);
    const at = points[cut];
    const key = at[1] * 4096 + at[0];
    let way = joins.get(key);
    if (way === undefined) joins.set(key, (way = open.find(at, outs)));
    return way && { cut, gate: way.goal, points: [...points.slice(0, cut), ...way.points] };
  };

  for (const n of core.nodes) if (n.kind === 'district' && near([n.x, n.y], CLEAR)) [n.x, n.y] = arrive;
  const home = core.nodes.map((n) => n.x === arrive[0] && n.y === arrive[1]);
  const join = (e: RouteEdge): Pt[] | null => {
    if (home[e.ai] && home[e.bi]) return [arrive, arrive];
    const back = [...e.points].reverse();
    if (home[e.ai] || home[e.bi]) {
      const far = toGate(home[e.ai] ? back : e.points);
      const way = far && through(far.gate, -1);
      if (!way) return null;
      const pts = [...far.points, ...way];
      return home[e.ai] ? pts.reverse() : pts;
    }
    const a = toGate(e.points);
    const b = toGate(back);
    if (!a || !b) return null;
    const way = a.gate !== b.gate ? through(a.gate, b.gate) : [];
    if (!way) return null;
    if (way.length) return [...a.points, ...way, ...b.points.reverse()];
    // in and out by one gate: it goes round the town instead
    const round = open.find(e.points[a.cut], [back[b.cut]]);
    return round && [...e.points.slice(0, a.cut), ...round.points, ...back.slice(0, b.cut).reverse()];
  };
  for (const e of core.edges) {
    if (!home[e.ai] && !home[e.bi] && !e.points.some((p) => near(p, CLEAR))) continue;
    const pts = join(e);
    if (!pts) {
      unjoined.push(`${e.a} -> ${e.b}`);
      continue;
    }
    const tidy = pts.filter((p, i) => !i || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
    core.relay(e, tidy.length > 1 ? tidy : [arrive, arrive]);
  }
}

/** The points of the straight way between two tiles, STEP apart. */
function lead(a: Pt, b: Pt): Pt[] {
  const m = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
  const out: Pt[] = [a];
  for (let s = STEP; s < m; s += STEP) out.push([Math.round(a[0] + ((b[0] - a[0]) * s) / m), Math.round(a[1] + ((b[1] - a[1]) * s) / m)]);
  out.push(b);
  return out;
}
