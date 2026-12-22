// Realm 2.0, Map 2.0 R1.4 (docs/design/map2.md §5, §6, §9, §11 budgets): the chunk store of the big world. Every
// generation chunk (chunk.ts `realm2Chunk`) lives here as a bit-packed record, made lazily on first ask:
//  - tile kind and decor in one byte, look and the solid bit in another, the district labels through a palette (0, 1,
//    2, 4 or 8 bits a tile: most chunks hold one or two districts), a walk bitset under the realm's runtime mask, nodes
//    packed in 4 bytes and spawners in 8 (R1.3's content; its sites as text, its few warrens and camps as they are), and the
//    pathfinding portals once a path asks for them (pathfind.ts). Record sizes: scripts/realm2warm.ts (budget 20 kB);
//  - a byte budget (the client's LRU; the server keeps every chunk, ~13 MB) evicts the least recently used records
//    that are not awake; an evicted chunk is made again on its next ask, byte for byte the same (the chunk is pure);
//  - the **awake set** (the interest set: chunks near players and full-detail adventurers) is never evicted. Node
//    and spawner runtime state (charges, respawn, users; alive, nextAt) lives only while a record holds live objects:
//    `sleep` drops them, so a chunk wakes full (map2 §9);
//  - the **runtime mask** (map2 §2.7): a tile of an unwoven land is not walkable (the haze turns walkers back, and no
//    path goes through an unwoven land's threshold). Records rebuild their walk bits lazily when the woven set changes.
//  - `warmUp`: the optional boot warm-up (labels, records, portals), with a progress log, for the server.
// Exact maths only (tests/realm2big.test.ts scans this file).
import { NODE_DEFS } from '../../data/items';
import { MONSTERS, REALM2_MONSTERS } from '../../data/monsters';
import { T, type GatherNode, type Warren } from '../world';
import { CHUNK, DECOR_KINDS, LOOKS, chunkLabels, clearChunkLabels, realm2Chunk } from './chunk';
import { REGIONAL_RESPAWN, type RealmCamp, type RealmSite, type RealmSpawner, type SpawnerKind } from './content';
import type { RealmPlan } from './plan';

const CC = CHUNK * CHUNK;
/** Chunks on the realm's side (2048 / 64). */
export const CN = 32;

if (LOOKS.length > 32 || DECOR_KINDS.length > 16) throw new Error('chunk record packing: looks <= 32, decor kinds <= 16');
if (NODE_DEFS.length > 255) throw new Error('chunk record packing: node defs <= 255');
const DEF_INDEX = new Map(NODE_DEFS.map((d, i) => [d.id, i]));
/** Every monster kind a spawner can hold (solo's and the server realm's), by index. */
const MON_LIST = [...MONSTERS, ...REALM2_MONSTERS];
if (MON_LIST.length > 65535) throw new Error('chunk record packing: monster kinds <= 65535');
const MON_INDEX = new Map(MON_LIST.map((d, i) => [d.id, i]));
const SPAWN_KINDS: readonly SpawnerKind[] = ['common', 'signature', 'nest', 'hurler', 'elite'];

/** Estimated bytes of one live GatherNode object (V8: header, 7 fields, no out-of-line storage). */
export const NODE_OBJ_BYTES = 72;
/** Estimated bytes of one live spawner object (11 fields). */
export const SPAWNER_OBJ_BYTES = 104;
/** Estimated bytes of the content kept as objects: a warren, a camp. */
const WARREN_BYTES = 56;
const CAMP_BYTES = 72;

/** The pathfinding data of one chunk (pathfind.ts builds it): its portals and the costs between them. */
export interface ChunkNav {
  /** The runtime mask it was built under. */
  sig: number;
  /** Portals: local tile index (y * 64 + x). */
  tile: Uint16Array;
  /** First portal of each side (0 north, 1 east, 2 south, 3 west) and the end: `side[4]` = portal count. */
  side: Uint16Array;
  /** Cost between portals i and j inside the chunk (1 a step, 1.414 a diagonal) in 1/16 tiles, `dist[i * n + j]`; 65535: none. */
  dist: Uint16Array;
}

/** One generation chunk in the store. */
export interface ChunkRecord {
  readonly id: number;
  readonly cx: number;
  readonly cy: number;
  /** Tile kind (low 4 bits) and decor (high 4 bits). */
  readonly td: Uint8Array;
  /** Look (low 5 bits) and solid (bit 7). */
  readonly ls: Uint8Array;
  /** District + 1 by palette: `dpal[code]`, the codes `dbits` bits a tile (0 when the chunk has one district: no codes). */
  readonly dpal: Uint8Array;
  readonly dbits: number;
  readonly dk: Uint8Array;
  /** Walkable under the runtime mask, one bit a tile. */
  readonly walk: Uint8Array;
  /** Lands with tiles in the chunk (bit per region index). */
  readonly regionBits: number;
  /** The mask signature `walk` was built under. */
  maskSig: number;
  /** Nodes: def index, local x, local y, starting charges (4 bytes each; ids `id * 256 + n`). */
  readonly nodePack: Uint8Array;
  /** Live nodes (runtime state) while held; null when asleep (made full on the next node query). */
  nodes: GatherNode[] | null;
  /** Spawners: kind index (2 bytes), local x, local y, level, max, region, spawner kind (8 bytes each; ids `id * 256 + n`). */
  readonly spawnPack: Uint8Array;
  /** Live spawners (runtime state) while held; null when asleep. */
  spawners: RealmSpawner[] | null;
  /** R1.3's warrens and camps, as the chunk made them (a few a chunk, no runtime state). */
  readonly warrens: Warren[];
  readonly camps: RealmCamp[];
  /** Its sites as text (`recSites` reads them: a town's chunk holds 70, asked for only when the awake ring moves). */
  readonly sitePack: string;
  nav: ChunkNav | null;
  /** Last use (the LRU clock). */
  stamp: number;
}

/** Tile kinds a walker can never stand on (world.ts walkable). */
const BLOCK = new Uint8Array(16);
BLOCK[T.WATER] = BLOCK[T.DEEP] = BLOCK[T.WALL] = BLOCK[T.LAVA] = 1;

/** Bytes of a chunk's record: packed tiles, labels, walk bits, nodes and spawners, the content objects, portals. */
export function recordBytes(r: ChunkRecord): number {
  let b = r.td.byteLength + r.ls.byteLength + r.dpal.byteLength + r.dk.byteLength + r.walk.byteLength + r.nodePack.byteLength + r.spawnPack.byteLength;
  b += r.warrens.length * WARREN_BYTES + r.camps.length * CAMP_BYTES + r.sitePack.length;
  if (r.nav) b += r.nav.tile.byteLength + r.nav.side.byteLength + r.nav.dist.byteLength;
  return b + 128; // the record object and its fields
}

/** Bytes of a record's live objects (the runtime state of an awake chunk): nodes and spawners. */
export function liveBytes(r: ChunkRecord): number {
  return (r.nodes ? r.nodes.length * NODE_OBJ_BYTES : 0) + (r.spawners ? r.spawners.length * SPAWNER_OBJ_BYTES : 0);
}

export interface WarmUpOptions {
  /** Also make every chunk's record (default true), and its portals (default false). */
  records?: boolean;
  portals?: boolean;
  /** Progress lines (default none). */
  log?: (line: string) => void;
  /** Only these chunks (ids cy * 32 + cx), in this order (default every chunk, row by row). */
  ids?: Iterable<number>;
  /** Log every this many chunks (default 128). */
  every?: number;
  /**
   * Drop chunk.ts's district label cache afterwards (4 kB a chunk): default when the store keeps every chunk (no byte
   * budget), as nothing is made again; with a budget the cache stays, so an evicted chunk is made again warm.
   */
  dropLabels?: boolean;
}

export interface WarmUpReport {
  chunks: number;
  ms: number;
  bytes: number;
}

export class ChunkStore {
  private readonly recs = new Map<number, ChunkRecord>();
  private readonly awakeSet = new Set<number>();
  private clock = 0;
  private bytesNow = 0;
  /** Woven lands as a bit set (the runtime mask's key). */
  private woven = 0;
  private sig = 0;
  /** Builds a chunk's portals (pathfind.ts sets it; the store only keeps and drops them). */
  navBuilder: ((rec: ChunkRecord) => ChunkNav) | null = null;
  // a one-record memo for tile reads
  private lastId = -1;
  private last: ChunkRecord | null = null;
  /** Records made (and made again after eviction) since the store began. */
  made = 0;
  evicted = 0;

  constructor(
    readonly plan: RealmPlan,
    /** The byte budget of records that are not awake (Infinity: keep every chunk, the server). */
    public maxBytes = Infinity,
  ) {
    this.syncMask();
  }

  // ------------------------------------------------------------------ the runtime mask
  /** The woven set as bits, read from the plan (realm state). */
  private wovenBits(): number {
    let b = 0;
    for (const r of this.plan.regions()) if (r.woven) b |= 1 << r.index;
    return b;
  }

  /** Re-read the plan's woven lands; true if the mask changed (records rebuild their walk bits lazily). */
  syncMask(): boolean {
    const b = this.wovenBits();
    if (b === this.woven && this.sig) return false;
    this.woven = b;
    this.sig++;
    // portals hang on the walk bits of a chunk and its neighbours: drop them all (a land opens a few times a month)
    for (const r of this.recs.values()) this.dropNav(r);
    return true;
  }

  /** The current mask signature. */
  get maskSig(): number {
    return this.sig;
  }

  private buildWalk(r: ChunkRecord): void {
    const w = r.walk;
    w.fill(0);
    const ds = this.plan.districts();
    const woven = this.woven;
    for (let k = 0; k < CC; k++) {
      if (BLOCK[r.td[k] & 15] || r.ls[k] & 128) continue;
      const d = recDistrict(r, k);
      if (d && !((woven >> ds[d - 1].region) & 1)) continue;
      w[k >> 3] |= 1 << (k & 7);
    }
    r.maskSig = this.sig;
  }

  // ------------------------------------------------------------------ records
  /** The record of chunk (cx, cy), made on first ask (chunks outside the realm: null). */
  get(cx: number, cy: number): ChunkRecord | null {
    if (cx < 0 || cy < 0 || cx >= CN || cy >= CN) return null;
    return this.rec(cy * CN + cx);
  }

  /** The record of chunk `id` (cy * 32 + cx), made on first ask, walk bits current. */
  rec(id: number): ChunkRecord {
    let r = id === this.lastId ? this.last : this.recs.get(id);
    if (!r) r = this.make(id);
    else if (r.maskSig !== this.sig) this.buildWalk(r);
    r.stamp = ++this.clock;
    this.lastId = id;
    this.last = r;
    return r;
  }

  /** Is chunk `id` in memory? */
  has(id: number): boolean {
    return this.recs.has(id);
  }

  private make(id: number): ChunkRecord {
    return this.adopt(packChunk(this.plan, id));
  }

  /**
   * Take in a chunk packed elsewhere (R1.6: the client's chunk worker, which builds its own plan from the realm's
   * config): the same record `make` builds, byte for byte (the packing is one function). A chunk already held is kept
   * as it is (its live state stays).
   */
  adopt(p: PackedChunk): ChunkRecord {
    const had = this.recs.get(p.id);
    if (had) return had;
    const r: ChunkRecord = { ...p, walk: new Uint8Array(CC / 8), maskSig: 0, nodes: null, spawners: null, nav: null, stamp: ++this.clock };
    this.buildWalk(r);
    this.recs.set(p.id, r);
    this.made++;
    this.bytesNow += recordBytes(r);
    this.trim(p.id);
    return r;
  }

  /** Evict the least recently used records that are not awake until the budget holds (never `keep`). */
  private trim(keep: number): void {
    if (this.bytesNow <= this.maxBytes) return;
    const order = [...this.recs.values()].filter((r) => r.id !== keep && !this.awakeSet.has(r.id)).sort((a, b) => a.stamp - b.stamp);
    for (const r of order) {
      if (this.bytesNow <= this.maxBytes) break;
      this.evict(r.id);
    }
  }

  private evict(id: number): void {
    const r = this.recs.get(id);
    if (!r) return;
    this.bytesNow -= recordBytes(r) + liveBytes(r);
    this.recs.delete(id);
    if (this.lastId === id) (this.lastId = -1), (this.last = null);
    this.evicted++;
  }

  /** Bytes held by every record now. */
  get bytes(): number {
    return this.bytesNow;
  }

  /** Records in memory. */
  get size(): number {
    return this.recs.size;
  }

  records(): IterableIterator<ChunkRecord> {
    return this.recs.values();
  }

  // ------------------------------------------------------------------ the awake set
  /** Keep these chunks awake (never evicted); chunks leaving the set fall asleep (their node state dropped). */
  setAwake(ids: Iterable<number>): void {
    const next = new Set(ids);
    for (const id of this.awakeSet) if (!next.has(id)) this.sleep(id);
    this.awakeSet.clear();
    for (const id of next) {
      this.awakeSet.add(id);
      this.rec(id);
    }
  }

  /** Is chunk `id` awake? */
  awake(id: number): boolean {
    return this.awakeSet.has(id);
  }

  /** The awake chunks. */
  awakeIds(): number[] {
    return [...this.awakeSet];
  }

  /** Drop a chunk's live nodes and spawners (it wakes full on the next query). */
  sleep(id: number): void {
    const r = this.recs.get(id);
    if (!r) return;
    this.bytesNow -= liveBytes(r);
    r.nodes = null;
    r.spawners = null;
  }

  /** The chunk's live spawners, made full (none alive, none due) from the packed ones when it held none. */
  spawners(r: ChunkRecord): RealmSpawner[] {
    if (r.spawners) return r.spawners;
    const out: RealmSpawner[] = [];
    const p = r.spawnPack;
    for (let i = 0; i * 8 < p.length; i++) {
      const o = i * 8;
      const def = MON_LIST[p[o] | (p[o + 1] << 8)];
      const kind = SPAWN_KINDS[p[o + 7]];
      const s: RealmSpawner = { idx: r.id * 256 + i, def, x: r.cx * CHUNK + p[o + 2], y: r.cy * CHUNK + p[o + 3], level: p[o + 4], max: p[o + 5], alive: 0, nextAt: 0, region: p[o + 6], kind };
      if (kind === 'elite') ((s.key = def.id), (s.respawn = REGIONAL_RESPAWN));
      out.push(s);
    }
    r.spawners = out;
    if (this.recs.get(r.id) === r) this.bytesNow += out.length * SPAWNER_OBJ_BYTES;
    return out;
  }

  // ------------------------------------------------------------------ nodes
  /** The chunk's live nodes, made full from the packed ones when it held none. */
  nodes(r: ChunkRecord): GatherNode[] {
    if (r.nodes) return r.nodes;
    const out: GatherNode[] = [];
    const p = r.nodePack;
    for (let i = 0; i * 4 < p.length; i++) {
      const n: GatherNode = {
        idx: r.id * 256 + i,
        def: NODE_DEFS[p[i * 4]],
        x: r.cx * CHUNK + p[i * 4 + 1],
        y: r.cy * CHUNK + p[i * 4 + 2],
        charges: p[i * 4 + 3],
        respawnAt: 0,
        users: 0,
      };
      out.push(n);
    }
    r.nodes = out;
    if (this.recs.get(r.id) === r) this.bytesNow += out.length * NODE_OBJ_BYTES;
    return out;
  }

  // ------------------------------------------------------------------ portals
  /** The chunk's portals under the current mask, built on first ask. */
  nav(r: ChunkRecord): ChunkNav {
    if (r.maskSig !== this.sig) this.buildWalk(r);
    if (r.nav && r.nav.sig === this.sig) return r.nav;
    this.dropNav(r);
    if (!this.navBuilder) throw new Error('chunk store: no portal builder');
    const nav = this.navBuilder(r);
    r.nav = nav;
    if (this.recs.get(r.id) === r) this.bytesNow += nav.tile.byteLength + nav.side.byteLength + nav.dist.byteLength;
    return nav;
  }

  private dropNav(r: ChunkRecord): void {
    if (!r.nav) return;
    if (this.recs.get(r.id) === r) this.bytesNow -= r.nav.tile.byteLength + r.nav.side.byteLength + r.nav.dist.byteLength;
    r.nav = null;
  }

  // ------------------------------------------------------------------ boot warm-up
  /**
   * The server's boot warm-up: every chunk's district labels (the cold cost of a chunk), its record and, optionally,
   * its portals, row by row, logging progress. With a byte budget, records past it are evicted as usual (labels stay).
   */
  warmUp(opts: WarmUpOptions = {}): WarmUpReport {
    const t0 = performance.now();
    const every = opts.every ?? 128;
    const records = opts.records ?? true;
    const ids = opts.ids ? [...opts.ids] : Array.from({ length: CN * CN }, (_, i) => i);
    let n = 0;
    for (const id of ids) {
      const cx = id % CN;
      const cy = (id / CN) | 0;
      if (records || opts.portals) {
        const r = this.rec(id);
        if (opts.portals) this.nav(r);
      } else chunkLabels(this.plan, cx, cy);
      n++;
      if (opts.log && (n % every === 0 || n === ids.length))
        opts.log(`realm2 warm-up: ${n}/${ids.length} chunks, ${Math.floor(performance.now() - t0)} ms, ${Math.floor(this.bytesNow / 1024)} kB`);
    }
    if (opts.dropLabels ?? (records && this.maxBytes === Infinity)) clearChunkLabels(this.plan);
    return { chunks: n, ms: performance.now() - t0, bytes: this.bytesNow };
  }
}

/** A chunk's record before the runtime mask (no walk bits, no live state): what `packChunk` makes and `adopt` takes. */
export type PackedChunk = Pick<ChunkRecord, 'id' | 'cx' | 'cy' | 'td' | 'ls' | 'dpal' | 'dbits' | 'dk' | 'regionBits' | 'nodePack' | 'spawnPack' | 'warrens' | 'camps' | 'sitePack'>;

/**
 * Make chunk `id` (cy * 32 + cx) and pack it (the record's bytes, plain data and typed arrays: it crosses to and from a
 * worker as it is). Pure: a function of the plan's static core and the id.
 */
export function packChunk(plan: RealmPlan, id: number): PackedChunk {
  const cx = id % CN;
  const cy = (id / CN) | 0;
  const c = realm2Chunk(plan, cx, cy);
  const td = new Uint8Array(CC);
  const ls = new Uint8Array(CC);
  const ds = plan.districts();
  let regionBits = 0;
  const district = c.district;
  const pal: number[] = [];
  const slot = new Int16Array(256).fill(-1);
  for (let k = 0; k < CC; k++) {
    td[k] = c.tiles[k] | (c.decor[k] << 4);
    ls[k] = c.look[k] | (c.solid[k] ? 128 : 0);
    const d = district[k];
    if (slot[d] < 0) {
      slot[d] = pal.length;
      pal.push(d);
      if (d) regionBits |= 1 << ds[d - 1].region;
    }
  }
  const dbits = pal.length === 1 ? 0 : pal.length <= 2 ? 1 : pal.length <= 4 ? 2 : pal.length <= 16 ? 4 : 8;
  const dk = new Uint8Array((CC * dbits) / 8);
  if (dbits) for (let k = 0; k < CC; k++) dk[(k * dbits) >> 3] |= slot[district[k]] << ((k * dbits) & 7);
  const nodePack = new Uint8Array(c.nodes.length * 4);
  if (c.nodes.length > 256 || c.spawners.length > 256) throw new Error(`chunk ${cx},${cy}: over 256 nodes or spawners`);
  c.nodes.forEach((n, i) => {
    const d = DEF_INDEX.get(n.def.id);
    if (d === undefined || n.charges > 255) throw new Error(`chunk record packing: node ${n.def.id}`);
    nodePack[i * 4] = d;
    nodePack[i * 4 + 1] = n.x - cx * CHUNK;
    nodePack[i * 4 + 2] = n.y - cy * CHUNK;
    nodePack[i * 4 + 3] = n.charges;
  });
  const spawnPack = new Uint8Array(c.spawners.length * 8);
  c.spawners.forEach((s, i) => {
    const m = MON_INDEX.get(s.def.id);
    const kind = SPAWN_KINDS.indexOf(s.kind);
    if (m === undefined || kind < 0 || s.level > 255 || s.max > 255 || s.region < 0 || s.region > 255 || s.alive || s.nextAt || (s.key !== undefined && s.key !== s.def.id) || (kind === 4) !== (s.key !== undefined))
      throw new Error(`chunk record packing: spawner ${s.idx}`);
    const o = i * 8;
    spawnPack[o] = m & 255;
    spawnPack[o + 1] = m >> 8;
    spawnPack[o + 2] = s.x - cx * CHUNK;
    spawnPack[o + 3] = s.y - cy * CHUNK;
    spawnPack[o + 4] = s.level;
    spawnPack[o + 5] = s.max;
    spawnPack[o + 6] = s.region;
    spawnPack[o + 7] = kind;
  });
  return { id, cx, cy, td, ls, dpal: Uint8Array.from(pal), dbits, dk, regionBits, nodePack, spawnPack, warrens: c.warrens, camps: c.camps, sitePack: c.sites.length ? JSON.stringify(c.sites) : '' };
}

/** A record's sites, as the chunk made them (read anew on each ask). */
export function recSites(r: Pick<ChunkRecord, 'sitePack'>): RealmSite[] {
  return r.sitePack ? (JSON.parse(r.sitePack) as RealmSite[]) : [];
}

/** Tile kind of a record's local tile k. */
export function recTile(r: ChunkRecord, k: number): T {
  return (r.td[k] & 15) as T;
}

/** District + 1 (0 open sea) of local tile k. */
export function recDistrict(r: ChunkRecord, k: number): number {
  const b = r.dbits;
  return b ? r.dpal[(r.dk[(k * b) >> 3] >> ((k * b) & 7)) & ((1 << b) - 1)] : r.dpal[0];
}

/** The index of the node standing on local tile k in the record's nodes, -1 if none. */
export function recNodeIndex(r: ChunkRecord, k: number): number {
  const i = k & 63;
  const j = k >> 6;
  const p = r.nodePack;
  for (let n = 0; n * 4 < p.length; n++) if (p[n * 4 + 1] === i && p[n * 4 + 2] === j) return n;
  return -1;
}

/** Walkable (runtime mask included) at local tile k. */
export function recWalk(r: ChunkRecord, k: number): boolean {
  return ((r.walk[k >> 3] >> (k & 7)) & 1) === 1;
}
