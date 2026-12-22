// How an adventurer's body walks where a hand-drawn town stands (docs/design/town/layout.md): in and out by its open
// gates, round it or through it when it lies across their way, and along its paving inside. No search per walk: a field
// of costs per anchor (the gates, the meeting spots, the services' doors) is read off the plan once, and a walk goes
// down them. The plan alone decides (town.ts `cell`), so it is the same on every seed. Pure, DOM-free, exact maths.
import type { Ground } from '../../data/towns/types';
import { GROUNDS, cellBlocks, insideTown, type Town } from './town';

type Pt = [number, number];
const DI = [1, -1, 0, 0, 1, 1, -1, -1];
const DJ = [0, 0, 1, -1, 1, -1, 1, -1];
/** What a tile costs to cross, straight and aslant: paving, and what is soft underfoot (somebody's yard). */
const PAVED = [20, 28] as const;
const SOFT = [30, 42] as const;
const SOFT_GROUND: readonly number[] = (['grass', 'yard', 'bed', 'gutter'] as const satisfies readonly Ground[]).map((g) => GROUNDS.indexOf(g));
const FAR = 0xffff;
/** The posts of the way round stand this far outside the outline; a leg between two of them keeps this clear of it. */
const POST_OUT = 5;
const POST_CLEAR = 1.5;
/** ...and one from or to a spot outside this much, or as much as the spot itself has (the wall is a tile thick). */
const SPOT_CLEAR = 1.2;
/** A leg inside is this long at most (a live body's path is sought from one point to the next). */
const LEG = 16;

const span = (ax: number, ay: number, bx: number, by: number) => Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));

export class TownWays {
  private readonly x0: number;
  private readonly y0: number;
  private readonly w: number;
  private readonly h: number;
  /** 0: no way; 1: paving; 2: soft. */
  private readonly ground: Uint8Array;
  /** Per anchor (the open gates first), what the way to it costs from each tile. */
  private readonly fields: Uint16Array[] = [];
  /** Where one walks outside: the gates' `out` points, then the posts round the town. */
  private readonly nodes: Pt[] = [];
  private readonly gates: Pt[] = [];
  /** Between two nodes: the length of the way, and the next node on it. */
  private readonly len: Float64Array;
  private readonly next: Int16Array;
  /** The last walk's tiles (indexes into the window), kept from one to the next. */
  private readonly walked: number[] = [];
  private readonly back: number[] = [];
  private readonly mark: Int32Array;

  constructor(private readonly t: Town) {
    const { plan, box } = t;
    this.x0 = Math.floor(box[0]) - 2;
    this.y0 = Math.floor(box[1]) - 2;
    this.w = Math.ceil(box[2]) + 3 - this.x0;
    this.h = Math.ceil(box[3]) + 3 - this.y0;
    this.ground = new Uint8Array(this.w * this.h);
    this.mark = new Int32Array(this.w * this.h).fill(-1);
    for (let j = 0; j < this.h; j++)
      for (let i = 0; i < this.w; i++) {
        const c = t.cell(this.x0 + i, this.y0 + j);
        if (c && !cellBlocks(c) && insideTown(t, this.x0 + i, this.y0 + j, 1)) this.ground[j * this.w + i] = SOFT_GROUND.includes(c) ? 2 : 1;
      }
    for (const g of plan.gates)
      if (!g.shut) {
        this.gates.push([g.at[0], g.at[1]]);
        this.nodes.push([g.out[0], g.out[1]]);
      }
    const anchors: (readonly [number, number])[] = [...this.gates, ...Object.values(plan.meet)];
    for (const p of plan.plots) if (p.service && p.door) anchors.push(p.door);
    for (const a of anchors) this.fields.push(this.field(this.tile(a[0], a[1])));
    this.posts();
    const n = this.nodes.length;
    this.len = new Float64Array(n * n).fill(Infinity);
    this.next = new Int16Array(n * n).fill(-1);
    this.join();
  }

  /**
   * Push the points a walk from a to b (offsets from the hub's middle) needs between the two, (ox, oy) added: none when
   * the straight line will do, or when the plan knows no way.
   */
  lead(ax: number, ay: number, bx: number, by: number, ox: number, oy: number, out: Pt[]): void {
    const { box } = this.t;
    if (Math.max(ax, bx) < box[0] || Math.min(ax, bx) > box[2] || Math.max(ay, by) < box[1] || Math.min(ay, by) > box[3]) return;
    const a = this.within(ax, ay);
    const b = this.within(bx, by);
    if (a >= 0 && b >= 0) return void this.streets(a, b, ox, oy, out);
    const ca = a < 0 ? this.room(ax, ay) : 0;
    const cb = b < 0 ? this.room(bx, by) : 0;
    if (a < 0 && b < 0 && !this.crosses(ax, ay, bx, by, Math.min(ca, cb))) return;
    // the nodes it goes by: from i (seen from a, or a gate a comes to inside) to j
    const n = this.nodes.length;
    let best = Infinity;
    let from = -1;
    let to = -1;
    for (let i = 0; i < n; i++) {
      const head = this.reach(a, ax, ay, i, ca);
      if (head >= best) continue;
      for (let j = 0; j < n; j++) {
        const mid = head + this.len[i * n + j];
        if (mid >= best) continue;
        const all = mid + this.reach(b, bx, by, j, cb);
        if (all < best) (best = all), (from = i), (to = j);
      }
    }
    if (from < 0) return;
    if (a >= 0) this.toGate(a, from, false, ox, oy, out);
    out.push([this.nodes[from][0] + ox, this.nodes[from][1] + oy]);
    for (let i = from; i !== to; ) {
      const k = this.next[i * n + to];
      if (this.through(i, k)) {
        const at = this.gates[i];
        out.push([at[0] + ox, at[1] + oy]);
        this.streets(this.tile(at[0], at[1]), this.tile(this.gates[k][0], this.gates[k][1]), ox, oy, out);
        out.push([this.gates[k][0] + ox, this.gates[k][1] + oy]);
      }
      out.push([this.nodes[k][0] + ox, this.nodes[k][1] + oy]);
      i = k;
    }
    if (b >= 0) this.toGate(b, to, true, ox, oy, out);
  }

  /** Is (x, y) in the town, or so near its outline that a road's point there is the town's to lay? */
  near(x: number, y: number): boolean {
    return insideTown(this.t, x, y, POST_OUT);
  }

  // ------------------------------------------------------------------------------------------------- inside
  private tile(x: number, y: number): number {
    const i = Math.floor(x) - this.x0;
    const j = Math.floor(y) - this.y0;
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i;
  }

  /** The tile a spot in the town sets out from (the nearest open one, 3 away at most), -1 outside it. */
  private within(x: number, y: number): number {
    const k = this.tile(x, y);
    if (k < 0 || !insideTown(this.t, Math.floor(x), Math.floor(y))) return -1;
    if (this.ground[k]) return k;
    for (let r = 1; r <= 3; r++)
      for (let j = -r; j <= r; j++)
        for (let i = -r; i <= r; i++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
          const v = this.tile(x + i, y + j);
          if (v >= 0 && this.ground[v]) return v;
        }
    return -1;
  }

  /** The step from tile k in direction d (never across a corner): the tile, or -1. */
  private step(k: number, d: number): number {
    const i = (k % this.w) + DI[d];
    const j = ((k / this.w) | 0) + DJ[d];
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return -1;
    const v = j * this.w + i;
    if (!this.ground[v] || (d > 3 && (!this.ground[k + DI[d]] || !this.ground[k + DJ[d] * this.w]))) return -1;
    return v;
  }

  private cost(k: number, slant: boolean): number {
    return (this.ground[k] === 2 ? SOFT : PAVED)[slant ? 1 : 0];
  }

  private field(from: number): Uint16Array {
    const f = new Uint16Array(this.w * this.h).fill(FAR);
    if (from < 0) return f;
    // (a ring of buckets, one a cost: the dearest step is SOFT's slant)
    const ring: number[][] = Array.from({ length: SOFT[1] + 1 }, () => []);
    f[from] = 0;
    ring[0].push(from);
    for (let c = 0, left = 1; left > 0; c++) {
      const list = ring[c % ring.length];
      for (const k of list) {
        left--;
        if (f[k] !== c) continue;
        for (let d = 0; d < 8; d++) {
          const v = this.step(k, d);
          // (a way is walked towards the anchor: the tile stepped onto is k)
          const n = c + this.cost(k, d > 3);
          if (v < 0 || n >= f[v]) continue;
          f[v] = n;
          ring[n % ring.length].push(v);
          left++;
        }
      }
      list.length = 0;
    }
    return f;
  }

  /** The tiles from k down a field to its anchor, both ends. */
  private down(f: Uint16Array, k: number, out: number[]): void {
    out.length = 0;
    out.push(k);
    while (f[k]) {
      let to = -1;
      for (let d = 0; d < 8 && to < 0; d++) {
        const v = this.step(k, d);
        if (v >= 0 && f[v] + this.cost(v, d > 3) === f[k]) to = v;
      }
      if (to < 0) return;
      out.push((k = to));
    }
  }

  /** The points between two tiles of the town: by the anchor that costs least, cut short where the two ways meet. */
  private streets(a: number, b: number, ox: number, oy: number, out: Pt[]): void {
    if (a === b) return;
    let best: Uint16Array | null = null;
    let bc = 2 * FAR;
    for (const f of this.fields) if (f[a] < FAR && f[b] < FAR && f[a] + f[b] < bc) (bc = f[a] + f[b]), (best = f);
    if (!best) return;
    const { walked, back, mark } = this;
    this.down(best, a, walked);
    this.down(best, b, back);
    for (let i = 0; i < walked.length; i++) mark[walked[i]] = i;
    let j = 0;
    while (j < back.length - 1 && mark[back[j]] < 0) j++;
    const i = mark[back[j]];
    for (const k of walked) mark[k] = -1;
    walked.length = i + 1;
    while (j-- > 0) walked.push(back[j]);
    this.points(ox, oy, out);
  }

  /** From tile k to gate g's middle (`back`: from the gate to the tile), the gate's own point included. */
  private toGate(k: number, g: number, back: boolean, ox: number, oy: number, out: Pt[]): void {
    const at: Pt = [this.gates[g][0] + ox, this.gates[g][1] + oy];
    this.down(this.fields[g], k, this.walked);
    if (back) this.walked.reverse();
    if (back) out.push(at);
    this.points(ox, oy, out);
    if (!back) out.push(at);
  }

  /** `walked` as few points (its ends left out), each in plain sight of the one before. */
  private points(ox: number, oy: number, out: Pt[]): void {
    const { walked } = this;
    for (let i = 0; i < walked.length - 1; ) {
      let j = Math.min(walked.length - 1, i + LEG);
      while (j > i + 1 && !this.sees(i, j)) j--;
      if (j === walked.length - 1) return;
      out.push([this.x0 + (walked[j] % this.w) + ox, this.y0 + ((walked[j] / this.w) | 0) + oy]);
      i = j;
    }
  }

  /** Is the straight line between two tiles walked open, and no dearer than the way between them? */
  private sees(i: number, j: number): boolean {
    const { walked, w } = this;
    let most = 0;
    for (let k = i + 1; k <= j; k++) {
      const d = Math.abs(walked[k] - walked[k - 1]);
      most += this.cost(walked[k], d !== 1 && d !== w);
    }
    const a = walked[i];
    const ax = a % w;
    const ay = (a / w) | 0;
    const dx = (walked[j] % w) - ax;
    const dy = ((walked[j] / w) | 0) - ay;
    const m = Math.max(Math.abs(dx), Math.abs(dy));
    const each = Math.sqrt(dx * dx + dy * dy) / m;
    let sum = 0;
    let px = ax;
    let py = ay;
    for (let s = 1; s <= m; s++) {
      const x = Math.floor(ax + (dx * s) / m + 0.5);
      const y = Math.floor(ay + (dy * s) / m + 0.5);
      const k = y * w + x;
      if (!this.ground[k] || (x !== px && y !== py && (!this.ground[py * w + x] || !this.ground[y * w + px]))) return false;
      sum += this.cost(k, false) * each;
      px = x;
      py = y;
    }
    return sum <= most * 1.05 + 1;
  }

  // ------------------------------------------------------------------------------------------------- outside
  /** Is anything of the outline within `clear` of the straight line (0: does it cross it)? */
  private crosses(ax: number, ay: number, bx: number, by: number, clear: number): boolean {
    const o = this.t.plan.outline;
    for (let i = 0; i < o.length; i++) {
      const [px, py] = o[i];
      const [qx, qy] = o[(i + 1) % o.length];
      const s = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
      const u = (bx - ax) * (qy - ay) - (by - ay) * (qx - ax);
      const v = (qx - px) * (ay - py) - (qy - py) * (ax - px);
      const z = (qx - px) * (by - py) - (qy - py) * (bx - px);
      if (s > 0 !== u > 0 && v > 0 !== z > 0) return true;
      if (clear && (off(px, py, ax, ay, bx, by) < clear || off(ax, ay, px, py, qx, qy) < clear || off(bx, by, px, py, qx, qy) < clear)) return true;
    }
    return false;
  }

  /** How clear of the outline a leg from this spot can keep: SPOT_CLEAR, less for one that stands nearer to it. */
  private room(x: number, y: number): number {
    const o = this.t.plan.outline;
    let d = SPOT_CLEAR;
    for (let i = 0; i < o.length; i++) {
      const q = o[(i + 1) % o.length];
      d = Math.min(d, off(x, y, o[i][0], o[i][1], q[0], q[1]) * 0.99);
    }
    return d;
  }

  /** The length of the way between a spot (`k`: its tile, inside; -1: outside) and node i, Infinity where it has none. */
  private reach(k: number, x: number, y: number, i: number, clear: number): number {
    const [nx, ny] = this.nodes[i];
    if (k < 0) return this.crosses(x, y, nx, ny, clear) ? Infinity : span(x, y, nx, ny);
    if (i >= this.gates.length || this.fields[i][k] === FAR) return Infinity;
    return this.fields[i][k] / PAVED[0] + span(this.gates[i][0], this.gates[i][1], nx, ny);
  }

  /** Does the way from node i to the next, k, lead through the town? */
  private through(i: number, k: number): boolean {
    return i < this.gates.length && k < this.gates.length && this.crosses(this.nodes[i][0], this.nodes[i][1], this.nodes[k][0], this.nodes[k][1], POST_CLEAR);
  }

  /** Posts round the town: the corners of the outline's convex hull, POST_OUT further from its middle. */
  private posts(): void {
    const { outline, arrive } = this.t.plan;
    const turn = (a: readonly number[], b: readonly number[], c: readonly number[]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const pts = [...outline].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const half = (list: typeof pts) => {
      const h: typeof pts = [];
      for (const p of list) {
        while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop();
        h.push(p);
      }
      return h.slice(0, -1);
    };
    for (const [x, y] of [...half(pts), ...half([...pts].reverse())]) {
      const d = span(arrive[0], arrive[1], x, y);
      const p: Pt = [x + ((x - arrive[0]) / d) * POST_OUT, y + ((y - arrive[1]) / d) * POST_OUT];
      const last = this.nodes[this.nodes.length - 1];
      if (this.nodes.length === this.gates.length || span(last[0], last[1], p[0], p[1]) > POST_OUT) this.nodes.push(p);
    }
  }

  /** Every way between two nodes: straight where the town is not in it, through it from gate to gate, or by others. */
  private join(): void {
    const { nodes, len, next, gates, fields } = this;
    const n = nodes.length;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const [ax, ay] = nodes[i];
        const [bx, by] = nodes[j];
        let d = Infinity;
        if (i === j) d = 0;
        else if (!this.crosses(ax, ay, bx, by, POST_CLEAR)) d = span(ax, ay, bx, by);
        else if (i < gates.length && j < gates.length) {
          const c = fields[j][this.tile(gates[i][0], gates[i][1])];
          if (c < FAR) d = c / PAVED[0] + span(ax, ay, gates[i][0], gates[i][1]) + span(bx, by, gates[j][0], gates[j][1]);
        }
        len[i * n + j] = d;
        next[i * n + j] = d < Infinity ? j : -1;
      }
    for (let k = 0; k < n; k++)
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          const d = len[i * n + k] + len[k * n + j];
          if (d >= len[i * n + j]) continue;
          len[i * n + j] = d;
          next[i * n + j] = next[i * n + k];
        }
  }
}

/** The distance from a point to a segment. */
function off(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l = dx * dx + dy * dy;
  const u = l > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return span(px, py, ax + dx * u, ay + dy * u);
}

const WAYS = new WeakMap<Town, TownWays>();
/** A town's ways, read off its plan once. */
export function townWays(t: Town): TownWays {
  let w = WAYS.get(t);
  if (!w) WAYS.set(t, (w = new TownWays(t)));
  return w;
}
