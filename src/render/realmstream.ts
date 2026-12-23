// Realm 2.0 R1.6 (docs/design/map2.md §6 "Client loading"): the browser's chunk stream for a chunked realm (the
// `?realm=big` dev harness). Generation moves off the frame: a worker (realmworker.ts) makes the chunks round the
// player, ahead of their motion and over the view, and the stream takes them into the world's chunk store a few a
// frame (an `adopt` is well under a millisecond). The harness's `follow` then makes no cold chunk itself
// (`coldPerTick` 0) but the player's own, should it ever be missing. Each chunk also yields a colour tile (one pixel a
// tile, realmlooks.ts), and the chunks still on their way a coarse one from the plan's looks: the minimap and the
// stand-ins of the 2D and 3D views draw from them.
// Loaded with the harness (main.ts imports it lazily): the solo bundle never carries it. Without workers (or if the
// worker fails) the harness keeps making a cold chunk a tick on the main thread, as before.
import type { PackedChunk } from '../game/realm/chunkstore';
import type { RealmGameWorld } from '../game/realm/harness';
import { colourTile, COARSE_PX, TILE_PX, type RealmTiles } from './realmlooks';
import type { RealmDawn } from './realmdawn';
import type { FromWorker, ToWorker } from './realmworker';

/** Chunks on the realm's side (realm/chunkstore.ts CN) and the chunk's side in tiles. */
const CN = 32;
const CH = 64;
/** Whole chunks asked of the worker at once (more would hold the queue's order while the player turns). */
const FULL_IN_FLIGHT = 2;
const COARSE_IN_FLIGHT = 8;
/** Milliseconds of adopting and painting colour tiles a frame (at least one is always taken). */
const FRAME_BUDGET = 3;
/** Chunks kept round the player: the harness's wake radius (80) and a margin. */
const NEAR = 96;
/** The prefetch: the ring round the point this far (tiles) ahead of the player's motion (map2 §6: one chunk ahead). */
const AHEAD = 64;
/** Colour tiles kept (most recent): the minimap's and the 3D stand-ins' windows hold well under this. */
const TILE_CAP = 360;
/** The client's chunk store budget (map2 §6: ~2 MB, ~100 chunks): the view's chunks at the widest zoom fit in it. */
const STORE_BYTES = 2 << 20;

interface Tile {
  c: HTMLCanvasElement;
  full: boolean;
}

export class RealmStream implements RealmTiles {
  rev = 0;
  /** Chunks adopted from the worker, and the worker's time on them (dev overlay, tests). */
  readonly stats = { adopted: 0, coarse: 0, workerMs: 0, planMs: 0, failed: false };
  private worker: Worker | null = null;
  private ready = false;
  private readonly inbox: FromWorker[] = [];
  private readonly fullOut = new Set<number>();
  private readonly coarseOut = new Set<number>();
  private readonly tiles = new Map<number, Tile>();
  /** The player's smoothed motion (tiles a second) and last spot. */
  private vx = 0;
  private vy = 0;
  private lx = NaN;
  private ly = NaN;
  /** The want lists, worked out again when the player's or the view's chunks change. */
  private wantKey = '';
  private wantFull: number[] = [];
  private wantCoarse: number[] = [];
  private frames = 0;

  /** `dawn`: goes on with the worker that made the page's first world (its plan is built). */
  constructor(private readonly world: RealmGameWorld, dawn?: RealmDawn) {
    const store = world.big.store;
    store.maxBytes = Math.max(store.maxBytes, STORE_BYTES);
    if (typeof Worker === 'undefined') return;
    const had = dawn?.leave();
    try {
      this.worker = had?.worker ?? new Worker(new URL('./realmworker.ts', import.meta.url), { type: 'module' });
    } catch {
      this.worker = null;
      return;
    }
    this.worker.onmessage = (e: MessageEvent<FromWorker>) => this.inbox.push(e.data);
    this.worker.onerror = () => this.fail();
    if (had) ((this.ready = true), this.inbox.push(...had.made));
    else this.send({ t: 'init', seed: world.big.config.seed });
    // the ring fills from the worker from now on (the boot made the first one on the main thread, behind its bar)
    world.coldPerTick = 0;
  }

  private send(m: ToWorker) {
    this.worker?.postMessage(m);
  }

  /** The worker broke: back to making cold chunks on the main thread (a tick at a time). */
  private fail() {
    this.stats.failed = true;
    this.worker?.terminate();
    this.worker = null;
    this.world.coldPerTick = 1;
  }

  /** The colour tile of chunk `id` (64 px, or 16 px while only the plan's looks are known), if any. */
  tile(id: number): HTMLCanvasElement | null {
    return this.tiles.get(id)?.c ?? null;
  }

  private putTile(id: number, rgba: Uint8ClampedArray, px: number, full: boolean) {
    const had = this.tiles.get(id);
    if (had?.full && !full) return;
    const c = had && had.c.width === px ? had.c : document.createElement('canvas');
    c.width = c.height = px;
    c.getContext('2d')!.putImageData(new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, px, px), 0, 0);
    this.tiles.delete(id);
    this.tiles.set(id, { c, full });
    if (this.tiles.size > TILE_CAP) this.tiles.delete(this.tiles.keys().next().value!);
    this.rev++;
  }

  /**
   * A frame: take in what the worker made (within FRAME_BUDGET ms), give chunks already in memory their colour tile,
   * and ask for the chunks round the player, ahead of their motion and over the view (`view`: x0, y0, x1, y1 in tiles;
   * `mini`: the minimap's window, coarse tiles only).
   */
  pump(px: number, py: number, dt: number, view: readonly [number, number, number, number], mini?: readonly [number, number, number, number]): void {
    const t0 = performance.now();
    const store = this.world.big.store;
    // take in finished chunks and tiles
    while (this.inbox.length) {
      if (performance.now() - t0 > FRAME_BUDGET && this.inbox.length < 8) break;
      const m = this.inbox.shift()!;
      if (m.t === 'ready') {
        this.ready = true;
        this.stats.planMs = m.ms;
      } else if (m.t === 'full') {
        this.fullOut.delete(m.id);
        store.adopt(m.p as PackedChunk);
        this.stats.adopted++;
        this.stats.workerMs += m.ms;
        this.putTile(m.id, m.rgba, TILE_PX, true);
      } else if (m.t === 'coarse') {
        this.coarseOut.delete(m.id);
        this.stats.coarse++;
        this.putTile(m.id, m.rgba, COARSE_PX, false);
      } else if (m.t === 'error') {
        console.error(`realm stream: chunk ${m.id}: ${m.msg}`);
        this.fail();
        return;
      }
    }
    // the player's motion, smoothed (a far jump is a jump, not a speed)
    if (dt > 0 && Number.isFinite(this.lx)) {
      const mx = (px - this.lx) / dt;
      const my = (py - this.ly) / dt;
      const k = Math.min(1, dt * 4);
      if (Math.abs(mx) + Math.abs(my) < 60) ((this.vx += (mx - this.vx) * k), (this.vy += (my - this.vy) * k));
      else this.vx = this.vy = 0;
    }
    this.lx = px;
    this.ly = py;
    this.plan(px, py, view, mini);
    // colour tiles of chunks the main thread made (the boot's ring), within the budget
    for (const id of this.wantFull) {
      if (performance.now() - t0 > FRAME_BUDGET) break;
      if (this.tiles.get(id)?.full || !store.has(id)) continue;
      const r = store.rec(id);
      this.putTile(id, colourTile(r.td, r.ls), TILE_PX, true);
    }
    if (!this.worker || !this.ready) return;
    for (const id of this.wantFull) {
      if (this.fullOut.size >= FULL_IN_FLIGHT) break;
      if (store.has(id) || this.fullOut.has(id)) continue;
      this.fullOut.add(id);
      this.send({ t: 'full', id });
    }
    for (const id of this.wantCoarse) {
      if (this.coarseOut.size >= COARSE_IN_FLIGHT) break;
      if (this.tiles.has(id) || store.has(id) || this.coarseOut.has(id)) continue;
      this.coarseOut.add(id);
      this.send({ t: 'coarse', id });
    }
  }

  /** Work out what to ask for: the chunks near the player and ahead of them, then the view's, nearest first. */
  private plan(px: number, py: number, view: readonly [number, number, number, number], mini?: readonly [number, number, number, number]) {
    const sp = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
    const moving = sp > 1;
    const ax = moving ? px + (this.vx / sp) * AHEAD : px;
    const ay = moving ? py + (this.vy / sp) * AHEAD : py;
    const c = (v: number) => Math.max(0, Math.min(CN - 1, Math.floor(v / CH)));
    const key = `${c(px)},${c(py)},${c(ax)},${c(ay)},${c(view[0])},${c(view[1])},${c(view[2])},${c(view[3])},${mini ? `${c(mini[0])},${c(mini[1])}` : ''}`;
    // worked out again every half second anyway: chunks evicted from the store come back
    if (key === this.wantKey && ++this.frames % 30 !== 0) return;
    this.wantKey = key;
    const want = new Map<number, number>();
    const add = (x0: number, y0: number, x1: number, y1: number, bias: number) => {
      for (let cy = c(y0); cy <= c(y1); cy++)
        for (let cx = c(x0); cx <= c(x1); cx++) {
          const id = cy * CN + cx;
          const dx = (cx + 0.5) * CH - ax;
          const dy = (cy + 0.5) * CH - ay;
          const d = Math.sqrt(dx * dx + dy * dy) + bias;
          const had = want.get(id);
          if (had === undefined || d < had) want.set(id, d);
        }
    };
    add(px - NEAR, py - NEAR, px + NEAR, py + NEAR, -1000);
    if (moving) add(ax - NEAR + 16, ay - NEAR + 16, ax + NEAR - 16, ay + NEAR - 16, -500);
    add(view[0] - 2, view[1] - 2, view[2] + 2, view[3] + 2, 0);
    this.wantFull = [...want.entries()].sort((a, b) => a[1] - b[1]).map((e) => e[0]);
    const coarse = new Map(want);
    if (mini) add(mini[0], mini[1], mini[2], mini[3], 200);
    for (const [id, d] of want) if (!coarse.has(id)) coarse.set(id, d);
    this.wantCoarse = [...coarse.entries()].sort((a, b) => a[1] - b[1]).map((e) => e[0]);
  }

  /** Stop the worker (the page leaves the realm). */
  dispose() {
    this.worker?.terminate();
    this.worker = null;
  }
}
