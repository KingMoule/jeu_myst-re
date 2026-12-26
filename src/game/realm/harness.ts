// Realm 2.0 R1.5 (docs/design/map2.md §10): the dev harness. `?realm=big` (hidden, dev only) runs the solo `Game` on
// the server realm's organic map: a `BigWorld` (bigworld.ts) behind the `GameWorld` the game reads (worldlike.ts).
// The furniture lists come from the awake chunks round the player (`follow`, called by Game every tick): their nodes,
// their spawners (R1.3's kinds and levels; copies with session-stable indices, since monsters keep their spawner's
// index), their decor and the hubs' stations. What the solo map alone has (the croft, the outposts, warrens) stays
// empty, so the solo features built on them find nothing here.
// R1.9 (map2 §10): the realm's places come in through the solo systems. The unique places (lookout, wallow, shrine,
// sleeper...) are `places` under their solo ids; a land's cairns stand as the Wayfarer's Cairn (`realm.A_cairn_2`); the
// stone rings and old-realm ruins are `rings` and `ruins` (searches keyed by their ids); the beacon sites and the works
// are realm props (`PlaceSite.realm`, a click reads their state: siteInfo); the Hollow Stair's mouth is `delveAt`; the
// world bosses' lairs answer `lairOf`; pocket lairs and crossing guards are camps like the others.
// The gate walk (map2 §10 "Gate"): R1.3's monster camps run through camps.ts (copies with session-stable indices, like
// the spawners: `awakeCamps` are the ones it fills and keeps; a sleeping chunk's camp empties and comes back full), its
// signposts stand as decor and speak through the road guide (guide.ts), which also holds the dev goal pin.
// The browser loads this module lazily (main.ts), so the solo bundle never carries the realm2 code.
// The save is in memory only (`memoryOnly`, save.ts): the harness never writes the player's solo save.
import type { RNG } from '../../core/rng';
import { MAT } from '../../data/items';
import { FIRST_LAND } from '../../data/firstlands';
import { LAND } from '../../data/lands';
import { PLACE, REALM_PLACE_PREFIX, placeDef } from '../../data/places';
import { firstLandChunk } from './firstlands';
import { CROFT_NAME } from '../../data/homestead';
import { MONSTER } from '../../data/monsters';
import { REALM2_BEACONS, REALM2_REGIONS, REALM2_WORKS } from '../../data/realm2';
import { pageGoals } from '../goalmarker';
import { registerGameWorld, type RealmConfig } from '../realm';
import { memoryOnly, newGame } from '../save';
import type { GameState } from '../state';
import type { Camp, CroftSite, Decor, GatherNode, HiddenSite, LandmarkSite, OutpostSite, PlaceSite, Spawner, Station, T, Warren } from '../world';
import type { MarkerGate } from '../goalmarker';
import type { Band, GameWorld, GuideSign, PlannedTown, RealmSiteInfo } from '../worldlike';
import { BigWorld, realm2Realm } from './bigworld';
import { CHUNK, DECOR_KINDS, warmChunks } from './chunk';
import { realm2Anchors, signatureFits, tierOfBand, type RealmSite } from './content';
import { geoMix } from './geo';
import { CN, recSites, type PackedChunk } from './chunkstore';
import { CROFT_HUB, realmCroft } from './croftsite';
import { calmGround } from './firstwalks';
import { exploredMask, isExplored } from './explored';
import { Guide } from './guide';
import { RealmPlan, adoptCore, realm2Plan, type HubInfo } from './plan';
import { insideTown, townOf } from './town';

export { adoptCore, realm2Plan, warmChunks };

/** The hub the harness starts at (map2 §7: the capital). */
export const HARNESS_START = 'brindlehollow';
/** Chunks within this many tiles of the player stay awake (their monsters live, their nodes refill). */
export const WAKE_RADIUS = 80;
/** Cold chunks generated per tick while the awake ring fills (~55 ms each; R1.6 moves this off the frame). */
export const WAKE_PER_TICK = 1;
/** The byte budget of sleeping chunks kept in memory (the client's LRU, map2 §6: ~49 chunks). */
export const HARNESS_BYTES = 1 << 20;

/** A hub service (R1.3's station sites) as today's station id and house name (the solo UI's stations). */
const STATION_OF: Record<string, readonly [Station['id'], string]> = {
  forge: ['forge', 'Forge'],
  workbench: ['workbench', 'Workbench'],
  hearth: ['hearth', 'Hearth'],
  alembic: ['alembic', 'Alembic'],
  market: ['market', 'Trading Post'],
  bank: ['vault', 'Vault'],
  guild_hall: ['guildhall', 'Guild Hall'],
  lodge: ['lodge', 'Trophy Lodge'],
  tannery: ['tannery', 'Tannery'],
  mason_yard: ['yard', "Mason's Yard"],
  kiln: ['kiln', 'Kiln'],
  vendor: ['vendor', 'General Goods'],
  board: ['contracts', 'Contract Board'],
  ledger: ['board', 'Realm Ledger'],
  runestone: ['runestone', 'Runestone Circle'],
  field: ['field', 'Tilled Field'],
  // the outlying hubs' counters: the same book and the same goods as the capital's
  factor: ['market', "Factor's Post"],
  quartermaster: ['vendor', 'Quartermaster'],
};

const HOUSE: readonly [Station['id'], string] = ['house', ''];

/** Services of a drawn town that are drawn as in any hub: a board, a ring of stones and a field have no house to vary. */
const OWN_LOOK = new Set(['ledger', 'runestone', 'field']);
/** What a service or a home of a drawn town is in its plan: the plot's id, or the prop's. */
function plotOf(s: RealmSite): string | undefined {
  const plan = s.plot || !s.hub || !s.ref || OWN_LOOK.has(s.ref) ? undefined : townOf(s.hub)?.plan;
  return s.plot ?? (plan?.plots.find((p) => p.service === s.ref) ?? plan?.props.find((p) => p.service === s.ref))?.id;
}

/** The chunks within the wake radius of any of the points, nearest (to its nearest point) first. */
function ringOf(points: readonly (readonly [number, number])[]): number[] {
  const best = new Map<number, number>();
  for (const [x, y] of points) {
    const c0 = Math.max(0, Math.floor((x - WAKE_RADIUS) / CHUNK));
    const c1 = Math.min(CN - 1, Math.floor((x + WAKE_RADIUS) / CHUNK));
    const d0 = Math.max(0, Math.floor((y - WAKE_RADIUS) / CHUNK));
    const d1 = Math.min(CN - 1, Math.floor((y + WAKE_RADIUS) / CHUNK));
    for (let cy = d0; cy <= d1; cy++)
      for (let cx = c0; cx <= c1; cx++) {
        const dx = (cx + 0.5) * CHUNK - x;
        const dy = (cy + 0.5) * CHUNK - y;
        const id = cy * CN + cx;
        const d = dx * dx + dy * dy;
        const had = best.get(id);
        if (had === undefined || d < had) best.set(id, d);
      }
  }
  return [...best].sort((a, b) => a[1] - b[1] || a[0] - b[0]).map((e) => e[0]);
}

/** What woke and fell asleep in one `follow` (spawner indices into `spawners`). */
export interface WakeChange {
  woke: number[];
  slept: number[];
  /** Camp indices (into `camps`) whose chunk fell asleep: their members leave (camps.ts sleepCamps). */
  campsSlept: number[];
}

/** The chunks a kind of one land may have lairs in: those that touch a district of its land within its band. */
function hauntChunks(plan: RealmPlan, kind: string): { x0: number; y0: number; at: { x: number; y: number }[] | null }[] {
  const def = MONSTER[kind];
  const region = REALM2_REGIONS.findIndex((r) => r.id === def?.region);
  if (region < 0 || !def.band) return [];
  const suits = plan.districts().map((d) => d.region === region && signatureFits(d.band, def.band!));
  const out: { x0: number; y0: number; at: { x: number; y: number }[] | null }[] = [];
  for (let y0 = 0; y0 < plan.mapH; y0 += CHUNK)
    for (let x0 = 0; x0 < plan.mapW; x0 += CHUNK) {
      let touches = false;
      for (let b = 8; b < CHUNK && !touches; b += 16) for (let a = 8; a < CHUNK && !touches; a += 16) touches = suits[plan.districtAt(x0 + a, y0 + b)] ?? false;
      if (touches) out.push({ x0, y0, at: null });
    }
  return out;
}

export class RealmGameWorld implements GameWorld {
  readonly seed: number;
  readonly mapW: number;
  readonly mapH: number;
  readonly nodes: GatherNode[] = [];
  readonly spawners: Spawner[] = [];
  /** The hubs' stations met so far, the start hub's first (what looks for "the" Forge finds the capital's). */
  readonly stations: Station[] = [];
  /** The townsfolk's houses met so far: drawn like the stations, no service, no name, never clicked. */
  readonly houses: Station[] = [];
  readonly decor: Decor[] = [];
  readonly warrens: Warren[] = [];
  readonly warrenAt = new Map<number, Warren>();
  readonly camps: Camp[] = [];
  /** The stone rings and ruins woken this session (session-stable indices; a search is keyed by the site's id). */
  readonly rings: LandmarkSite[] = [];
  readonly ruins: LandmarkSite[] = [];
  /** The places of the awake chunks (rebuilt as the ring moves, like the nodes). */
  readonly places: PlaceSite[] = [];
  /** Quests Q4: the hidden things of the awake chunks (by their host places; rebuilt with the places). */
  readonly hidden: HiddenSite[] = [];
  readonly outpost: OutpostSite | null = null;
  readonly outposts: OutpostSite[] = [];
  /** S3.5b: the plot of ground everyone's croft stands on (null while crofts are closed on the realm; no lane to it yet). */
  readonly croft: CroftSite | null = null;
  readonly croftLane: number[] = [];
  readonly outpostRoads: number[] = [];
  readonly startAt: { x: number; y: number; where: string };
  layoutRev = 0;
  /** The hubs with a hand-drawn plan, where they stand, and all their gates. */
  readonly towns: readonly PlannedTown[];
  readonly gates: readonly MarkerGate[];
  /** The road guide (dev): signposts of the awake chunks and the goal pin. */
  readonly guide: Guide;
  /** The awake chunks (ids), and the spawner indices each holds. */
  private readonly awakeNow = new Map<number, number[]>();
  /** The camp indices (into `camps`) each awake chunk holds, and the awake camps in chunk order. */
  private readonly awakeCampsOf = new Map<number, number[]>();
  private awakeCampList: Camp[] = [];
  /** A realm camp's id (chunk * 256 + n) -> its index in `camps`. */
  private readonly campIndex = new Map<number, number>();
  /** A realm spawner's id (chunk * 256 + n) -> its index in `spawners`. */
  private readonly spawnerIndex = new Map<number, number>();
  /** Spawners (indices) of a regional elite slain before its chunk fell asleep -> when it comes back (game time). */
  private readonly awayUntil = new Map<number, number>();
  private readonly stationSites = new Set<string>();
  /** The hub of each hub station met, for `stationNear`. */
  private readonly stationHub = new Map<string, Station>();
  /** How many of `stations` are the start hub's. */
  private homeStations = 0;
  /** Rings and ruins already listed (by site id). */
  private readonly landmarkSites = new Set<string>();
  private stairAt: [number, number] | null = null;
  /** The chunks under the points the last `follow` settled for (null while the ring is still filling). */
  private settledAt: string | null = null;
  /**
   * Cold chunks `follow` makes a tick by default (WAKE_PER_TICK). R1.6: the browser's chunk stream (render/realmstream.ts)
   * sets 0, so the ring fills as its worker delivers chunks off the frame (the player's own chunk is still made at
   * once if it is missing).
   */
  coldPerTick = WAKE_PER_TICK;
  /**
   * S2.1 (the server): the points the awake ring follows (every player's position), instead of the one `follow` is
   * called with. Unset in the browser harness.
   */
  interest?: () => readonly (readonly [number, number])[];
  /**
   * S2.1: timers restored from the realm's save, keyed by the realm's own ids (chunk * 256 + n), applied when the
   * spawner or camp is first copied this session: a regional elite's return (game time), a camp held until (game time).
   */
  readonly restoredElites = new Map<number, number>();
  readonly restoredCamps = new Map<number, number>();
  /** Called when a restored camp timer meets its camp's copy (index into `camps`): the server writes it in the state. */
  onCampTimer?: (k: number, until: number) => void;

  constructor(
    readonly big: BigWorld,
    private readonly start = HARNESS_START,
  ) {
    this.seed = big.seed;
    pageGoals.realm = true;
    this.mapW = big.mapW;
    this.mapH = big.mapH;
    const hub = big.plan.hub(start);
    if (!hub) throw new Error(`no hub '${start}' in the realm's plan`);
    this.towns = big.plan.hubs().flatMap((h) => { const t = townOf(h.id); return t ? [{ plan: t.plan, x: h.x, y: h.y }] : []; });
    this.gates = this.towns.flatMap((t) => t.plan.gates.map((g): MarkerGate => ({ x: t.x + g.at[0], y: t.y + g.at[1], out: [t.x + g.out[0], t.y + g.out[1]], ...(g.shut ? { shut: true } : {}) })));
    // the walkable tile nearest the hub's middle, or where a drawn town has newcomers arrive (ring by ring)
    const [ax, ay] = townOf(hub.id)?.plan.arrive ?? [0, 0];
    let at: [number, number] = [hub.musterX, hub.musterY];
    ring: for (let r = 0; r < hub.safe; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !big.walkable(hub.x + ax + dx, hub.y + ay + dy)) continue;
          at = [hub.x + ax + dx, hub.y + ay + dy];
          break ring;
        }
    this.startAt = { x: at[0] + 0.5, y: at[1] + 0.5, where: hub.name };
    this.guide = new Guide(big, start);
    const c = start === CROFT_HUB ? realmCroft(big.plan) : null;
    if (c) {
      this.croft = c;
      this.stations.push({ id: 'homestead', name: CROFT_NAME, bx: c.bx, by: c.by, w: c.w, h: c.h, x: c.gx, y: c.by + 4 });
      this.homeStations++;
    }
  }

  // ------------------------------------------------------------------ WorldLike (the big world's)
  inBounds(x: number, y: number): boolean {
    return this.big.inBounds(x, y);
  }
  tile(x: number, y: number): T {
    return this.big.tile(x, y);
  }
  walkable(x: number, y: number): boolean {
    return this.big.walkable(x, y);
  }
  zoneAt(x: number, y: number): number {
    return this.big.zoneAt(x, y);
  }
  bandAt(x: number, y: number): Band {
    return this.big.bandAt(x, y);
  }
  regionAt(x: number, y: number): number {
    return this.big.regionAt(x, y);
  }
  safeAt(x: number, y: number): boolean {
    return this.big.safeAt(x, y);
  }
  calmAt(x: number, y: number): boolean {
    return calmGround(this.big.plan, x, y);
  }

  dangerAt(x: number, y: number): number {
    return this.big.dangerAt(x, y);
  }
  findPath(sx: number, sy: number, tx: number, ty: number, maxIter?: number): [number, number][] | null {
    return this.big.findPath(sx, sy, tx, ty, maxIter);
  }
  approachTile(x: number, y: number, fromX: number, fromY: number): [number, number] | null {
    return this.big.approachTile(x, y, fromX, fromY);
  }
  nodeOn(x: number, y: number): GatherNode | undefined {
    return this.big.nodeOn(x, y);
  }
  nodesIn(x0: number, y0: number, x1: number, y1: number): GatherNode[] {
    return this.big.nodesIn(x0, y0, x1, y1);
  }
  /** The awake spawners in a rect (the game's copies, the ones its monsters count on). */
  spawnersIn(x0: number, y0: number, x1: number, y1: number): Spawner[] {
    const out: Spawner[] = [];
    for (const list of this.awakeNow.values())
      for (const k of list) {
        const s = this.spawners[k];
        if (s.x >= x0 && s.x < x1 && s.y >= y0 && s.y < y1) out.push(s);
      }
    return out;
  }

  // ------------------------------------------------------------------ GameWorld furniture
  idx(x: number, y: number): number {
    return y * this.mapW + x;
  }
  /** The hubs' safe yards are the towns of the big world. */
  inTown(x: number, y: number): boolean {
    return this.big.safeAt(x, y);
  }
  /** Inside the walls of a drawn town (its safe ground reaches further out: `inTown`). */
  inWalls(x: number, y: number): boolean {
    for (const p of this.towns) if (insideTown(townOf(p.plan.hub)!, x - p.x - 0.5, y - p.y - 0.5)) return true;
    return false;
  }
  inOutpost(): boolean {
    return false;
  }
  inCroft(x: number, y: number): boolean {
    const c = this.croft;
    return !!c && x >= c.bx && x < c.bx + c.w && y >= c.by && y < c.by + c.h;
  }
  outpostAt(): OutpostSite | null {
    return null;
  }
  /** A walkable tile of family `z` near a point (the big world has no whole-map pick). */
  randomTileInZone(r: RNG, z: number, near?: { x: number; y: number; rad: number }): [number, number] | null {
    if (!near) return null;
    for (let k = 0; k < 400; k++) {
      const x = Math.round(near.x + r.range(-near.rad, near.rad));
      const y = Math.round(near.y + r.range(-near.rad, near.rad));
      if (this.big.walkable(x, y) && this.big.zoneAt(x, y) === z && !this.big.safeAt(x, y)) return [x, y];
    }
    return null;
  }
  /** The camps of the awake chunks (camps.ts fills and respawns only these). */
  awakeCamps(): readonly Camp[] {
    return this.awakeCampList;
  }
  station(id: Station['id']): Station {
    return this.stations.find((s) => s.id === id)!;
  }
  /** Tile of plot `i` on the start hub's Tilled Field (the solo field's layout: the 3 left columns, 2 rows). */
  plotTile(i: number): [number, number] | null {
    const f = this.stations.find((s) => s.id === 'field');
    return f ? [f.bx + (i % 3), f.by + Math.floor(i / 3)] : null;
  }
  /** Is the tile's chunk in memory (no read here makes one)? */
  ready(x: number, y: number): boolean {
    if (!this.big.inBounds(x, y)) return true;
    return this.big.store.has((Math.floor(y) >> 6) * CN + (Math.floor(x) >> 6));
  }
  /** The ground's look (index into chunk.ts LOOKS; the renderers' colours by land), -1 off the map. */
  lookAt(x: number, y: number): number {
    return this.big.lookAt(x, y);
  }
  /** The decor kind standing on the tile (chunk.ts DECOR_KINDS; '' none): the 3D contact shade and grass read it. */
  decorAt(x: number, y: number): string {
    if (!this.big.inBounds(x, y)) return '';
    const r = this.big.store.rec((Math.floor(y) >> 6) * CN + (Math.floor(x) >> 6));
    return DECOR_KINDS[r.td[(Math.floor(y) & (CHUNK - 1)) * CHUNK + (Math.floor(x) & (CHUNK - 1))] >> 4];
  }
  /** Ground of a land not yet woven in (the threshold haze over it). */
  hazeAt(x: number, y: number): boolean {
    const r = this.big.regionAt(x, y);
    return r >= 0 && !this.big.plan.regions()[r].woven;
  }
  /** A hub's name inside its yard, else the land's. */
  placeName(x: number, y: number): string {
    const plan = this.big.plan;
    if (plan.safeAt(x, y)) {
      const h = plan.nearestHub(x, y, true);
      if (h) return h.name;
    }
    const r = this.big.regionAt(x, y);
    return r < 0 ? 'Open water' : plan.regionName(r);
  }

  // ------------------------------------------------------------------ waking
  /**
   * Where a fallen player wakes (crowds.md §3 "Its fire"): of the start hub and the woven hubs whose muster tile's
   * chunk is in `who`'s explored mask, the nearest in a straight line. Chosen by the plan alone: only the chosen
   * town's waking tile is read, and its chunk made.
   */
  wakeAt(x: number, y: number, who: Pick<GameState, 'realm2'>): { x: number; y: number; where: string } {
    const seen = exploredMask(who);
    const far = (h: HubInfo) => (h.musterX - x) ** 2 + (h.musterY - y) ** 2;
    let best = this.big.plan.hub(this.start)!;
    for (const h of this.big.plan.hubs())
      if (h.woven && isExplored(seen, (h.musterY >> 6) * CN + (h.musterX >> 6)) && far(h) < far(best)) best = h;
    const at = this.wakingTile(best);
    return at ? { x: at[0] + 0.5, y: at[1] + 0.5, where: best.name } : this.startAt;
  }

  /**
   * The walkable tile of a hub's safe ground (a drawn town: within its walls) nearest where one wakes there, ring by
   * ring: a drawn town's arrival point, else the muster point.
   */
  private wakingTile(h: HubInfo): [number, number] | null {
    const town = townOf(h.id);
    const [ax, ay] = town ? [h.x + town.plan.arrive[0], h.y + town.plan.arrive[1]] : [h.musterX, h.musterY];
    for (let r = 0; r < h.safe; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const [tx, ty] = [ax + dx, ay + dy];
          if (this.big.walkable(tx, ty) && this.big.safeAt(tx, ty) && (!town || insideTown(town, tx - h.x, ty - h.y))) return [tx, ty];
        }
    return null;
  }

  // ------------------------------------------------------------------ R1.9: the realm's places
  /** The Hollow Stair's mouth in its pocket (its chunk is made on the first ask). */
  get delveAt(): readonly [number, number] | undefined {
    if (this.stairAt) return this.stairAt;
    const s = this.siteById('hollow_stair');
    if (s) this.stairAt = [s.x, s.y];
    return this.stairAt ?? undefined;
  }

  /** A world boss's lair (`<boss>_lair`), its chunk made on the first ask. */
  lairOf(boss: string): { x: number; y: number } | null {
    const s = this.siteById(`${boss}_lair`);
    return s ? { x: s.x, y: s.y } : null;
  }

  /** Q10b: where a place stands, its chunk awake or not (`exact`: its own tile, its chunk made on the first ask). */
  placeSpot(id: string, exact = false): { x: number; y: number } | null {
    if (FIRST_LAND[id]) return this.landSpot(id);
    const a = PLACE[id] || LAND[id] ? realmAnchor(this.big.plan, id) : undefined;
    if (!a) return null;
    const s = exact ? this.siteById(id) : null;
    return s ? { x: s.x, y: s.y } : { x: a.x, y: a.y };
  }

  /** By the plan alone: no chunk is made or woken. */
  siteOpen(id: string): boolean {
    const plan = this.big.plan;
    // (a land not looked at yet is taken to stand; one found to have no ground is not)
    if (FIRST_LAND[id]) return !!firstLandChunk(plan, id) && this.landSpots.get(id) !== null;
    const a = PLACE[id] || LAND[id] ? realmAnchor(plan, id) : undefined;
    if (a) return plan.isWoven(a.region);
    if (id === 'homestead') return !!this.croft;
    for (const h of plan.hubs()) if (h.woven && hubHas(h, id)) return true;
    return false;
  }

  stationNear(id: string, x: number, y: number): { id: string; name: string; x: number; y: number } | null {
    if (id === 'homestead') return this.stations.find((s) => s.id === id) ?? null;
    let best: { id: string; name: string; x: number; y: number } | null = null;
    let bd = Infinity;
    for (const h of this.big.plan.hubs()) {
      const st = h.woven ? hubHas(h, id) : undefined;
      if (!st) continue;
      const at = this.stationHub.get(`${h.id} ${id}`) ?? drawnStation(h, id, st[1]) ?? { id, name: st[1], x: h.musterX, y: h.musterY };
      const d = (at.x - x) ** 2 + (at.y - y) ** 2;
      if (d < bd) ((bd = d), (best = at));
    }
    return best;
  }

  /** By the plan alone: no chunk is made or woken. */
  farZoneAt(x: number, y: number): number {
    const plan = this.big.plan;
    const r = plan.regionAt(x, y);
    return r < 0 ? 0 : plan.isWoven(r) ? plan.regions()[r].family : -1;
  }

  landAt(x: number, y: number): string {
    const r = this.big.regionAt(x, y);
    return r < 0 ? '' : this.big.plan.regionName(r);
  }

  landsOf(zones: readonly number[]): { name: string; band: readonly [number, number] }[] {
    return this.big.plan.regions().filter((r) => r.woven && zones.includes(r.family)).map((r) => ({ name: r.name, band: r.band }));
  }

  /** By kind: the chunks its lairs may be in, and the lairs of those read so far. */
  private readonly haunts = new Map<string, { x0: number; y0: number; at: { x: number; y: number }[] | null }[]>();
  hauntNear(kind: string, x: number, y: number): { x: number; y: number } | null {
    let list = this.haunts.get(kind);
    if (!list) this.haunts.set(kind, (list = hauntChunks(this.big.plan, kind)));
    const far = (c: { x0: number; y0: number }) => Math.hypot(Math.max(c.x0 - x, 0, x - c.x0 - CHUNK), Math.max(c.y0 - y, 0, y - c.y0 - CHUNK));
    let best: { x: number; y: number } | null = null;
    let bd = Infinity;
    for (const c of list)
      for (const s of c.at ?? []) {
        const d = Math.hypot(s.x - x, s.y - y);
        if (d < bd) ((bd = d), (best = s));
      }
    // the nearest chunk not read yet, if it could hold a nearer one
    let next: (typeof list)[number] | null = null;
    let nd = bd;
    for (const c of list) {
      if (c.at) continue;
      const d = far(c);
      if (d < nd) ((nd = d), (next = c));
    }
    if (!next) return best;
    next.at = this.big.spawnersIn(next.x0, next.y0, next.x0 + CHUNK, next.y0 + CHUNK).filter((s) => s.def.id === kind).map((s) => ({ x: s.x, y: s.y }));
    for (const s of next.at) {
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < bd) ((bd = d), (best = s));
    }
    return best;
  }

  /**
   * A first land's own tile, or null where this seed has no ground for it. Whether it stands is its chunk's to say: that
   * chunk, by the first town, is made on the first ask, and the answer kept.
   */
  private readonly landSpots = new Map<string, { x: number; y: number } | null>();
  private landSpot(id: string): { x: number; y: number } | null {
    let at = this.landSpots.get(id);
    if (at === undefined) {
      const ch = firstLandChunk(this.big.plan, id);
      const s = ch && recSites(this.big.store.rec(ch[1] * CN + ch[0])).find((x) => x.id === id);
      this.landSpots.set(id, (at = s ? { x: s.x, y: s.y } : null));
    }
    return at;
  }

  /** A site by id: its anchor's chunk (a site stands in its anchor's chunk). */
  private siteById(id: string): RealmSite | null {
    const a = realmAnchor(this.big.plan, id);
    if (!a) return null;
    const rec = this.big.store.rec((a.y >> 6) * CN + (a.x >> 6));
    return recSites(rec).find((s) => s.id === id) ?? null;
  }

  /** A realm prop's state (map2 R1.9: beacon sites and works show their state; their mechanics are the realm's). */
  siteInfo(site: PlaceSite): RealmSiteInfo | null {
    const id = site.id.slice(REALM_PLACE_PREFIX.length);
    const plan = this.big.plan;
    if (site.realm === 'beacon') {
      const b = plan.line().find((l) => l.id === id);
      if (!b) return null;
      const def = REALM2_BEACONS.find((d) => d.id === id);
      const before = def?.after ? REALM2_BEACONS.find((d) => d.id === def.after)?.name : undefined;
      const state = b.linked ? 'Lit and linked: the Beacon Line holds here' : b.lit ? 'Lit, but cut off: the beacon before it is dark' : 'Cold. No fire burns in the brazier';
      const lines = [state, b.root ? 'The root of the Beacon Line: the chain climbs from here.' : `A link of the Beacon Line, after ${before ?? 'another site'}.`];
      if (!b.lit) lines.push('It will want fuel and many hands to light.');
      return { name: cap(b.name), lines, color: b.lit ? '#ffb060' : '#cfc6b0', lit: b.lit };
    }
    const w = plan.works().find((x) => x.def.id === id);
    if (!w) return null;
    const def = w.def;
    const goods = def.goods.map((g) => `${g.qty} ${MAT[g.id]?.name ?? g.id}`).join(', ');
    const land = (r: string) => REALM2_REGIONS.find((x) => x.id === r)?.name ?? r;
    const lines: string[] = [];
    if (w.built) lines.push(def.weaves ? `Built: ${land(def.weaves)} is woven in.` : 'Built.');
    else if (def.weaves) lines.push(w.available ? `${land(def.weaves)} lies in the haze beyond. The works may begin` : `${land(def.weaves)} lies in the haze beyond. Its turn has not come`);
    else lines.push(w.available ? 'The works may begin here' : def.after ? `Not before ${land(def.after)} is woven in` : 'Not yet');
    if (!w.built) {
      if (goods) lines.push(`The crews will need ${goods}${def.gold ? ` and ${def.gold} gold` : ''}.`);
      if (def.deed) lines.push(`And a deed: ${def.deed}.`);
    }
    return { name: def.name, lines, color: w.built ? '#e8d8a8' : '#cfc6b0' };
  }

  // ------------------------------------------------------------------ the awake ring
  /**
   * Keep the ring round (x, y) awake: chunks already made join at once, cold ones `perTick` at a time (all of them
   * with `perTick` Infinity, the boot). Null when nothing changed. With `interest` set (the server, S2.1), the ring is
   * the union of the rings round its points instead, and (x, y) is ignored.
   */
  follow(x: number, y: number, perTick = this.coldPerTick): WakeChange | null {
    return this.followPoints(this.interest ? this.interest() : [[x, y]], perTick);
  }

  /** `follow` for a set of points (S2.1: every player's position; none: every chunk falls asleep). */
  followPoints(points: readonly (readonly [number, number])[], perTick = this.coldPerTick): WakeChange | null {
    const heres = new Set<number>();
    for (const [x, y] of points) if (this.big.inBounds(Math.floor(x), Math.floor(y))) heres.add((Math.floor(y) >> 6) * CN + (Math.floor(x) >> 6));
    const key = [...heres].sort((a, b) => a - b).join(',');
    if (key === this.settledAt) return null;
    const store = this.big.store;
    const want = ringOf(points);
    const next: number[] = [];
    let made = 0;
    let filling = false;
    for (const id of want) {
      if (store.has(id)) next.push(id);
      else if (made < perTick || heres.has(id)) {
        store.rec(id);
        made++;
        next.push(id);
      } else filling = true;
    }
    this.settledAt = filling ? null : key;
    const nextSet = new Set(next);
    let same = nextSet.size === this.awakeNow.size;
    if (same) for (const id of next) if (!this.awakeNow.has(id)) same = false;
    if (same) return null;
    store.setAwake(next);
    const change: WakeChange = { woke: [], slept: [], campsSlept: [] };
    for (const [id, list] of this.awakeNow) {
      if (nextSet.has(id)) continue;
      for (const k of this.awakeCampsOf.get(id) ?? []) change.campsSlept.push(k);
      this.awakeCampsOf.delete(id);
      for (const k of list) {
        const s = this.spawners[k];
        // a regional elite slain lately keeps its time away through the chunk's sleep (map2 §2.12 "~30 min")
        if (s.respawn && s.alive < s.max && Number.isFinite(s.nextAt)) this.awayUntil.set(k, s.nextAt);
        s.alive = 0;
        s.nextAt = Infinity; // dormant: its monsters leave, none respawn until the chunk wakes again
        change.slept.push(k);
      }
      this.awakeNow.delete(id);
    }
    for (const id of next) {
      if (this.awakeNow.has(id)) continue;
      const rec = store.rec(id);
      const list: number[] = [];
      for (const rs of store.spawners(rec)) {
        let k = this.spawnerIndex.get(rs.idx);
        if (k === undefined) {
          k = this.spawners.length;
          this.spawnerIndex.set(rs.idx, k);
          const back = rs.respawn ? this.eliteBack(rs.idx) : undefined;
          this.spawners.push({ idx: k, def: rs.def, x: rs.x, y: rs.y, level: rs.level, max: rs.max, alive: 0, nextAt: back ?? 0, ...(rs.respawn ? { respawn: rs.respawn } : {}) });
        } else {
          this.spawners[k].alive = 0;
          this.spawners[k].nextAt = this.awayUntil.get(k) ?? 0;
          this.awayUntil.delete(k);
        }
        list.push(k);
        change.woke.push(k);
      }
      this.awakeNow.set(id, list);
      const camps: number[] = [];
      for (const rc of rec.camps) {
        let k = this.campIndex.get(rc.i);
        if (k === undefined) {
          k = this.camps.length;
          this.campIndex.set(rc.i, k);
          this.camps.push({ i: k, x: rc.x, y: rc.y, zone: rc.zone, level: rc.level });
          const until = this.restoredCamps.get(rc.i);
          if (until !== undefined) {
            this.restoredCamps.delete(rc.i);
            this.onCampTimer?.(k, until);
          }
        }
        camps.push(k);
      }
      this.awakeCampsOf.set(id, camps);
      for (const s of recSites(rec)) {
        const st = s.kind === 'house' ? HOUSE : s.kind === 'station' && s.ref ? STATION_OF[s.ref] : undefined;
        if (!st || !s.rect || this.stationSites.has(s.id)) continue;
        this.stationSites.add(s.id);
        const [bx, by, w, h] = s.rect;
        const plot = plotOf(s);
        const site: Station = { id: st[0], name: st[1], x: s.x, y: s.y, bx, by, w, h, ...(plot ? { plot } : {}) };
        if (s.kind === 'station') this.stationHub.set(`${s.hub} ${site.id}`, site);
        if (s.kind === 'house') this.houses.push(site);
        else if (s.hub === this.start) this.stations.splice(this.homeStations++, 0, site);
        else this.stations.push(site);
      }
    }
    // the nodes, decor, camps and signposts of the awake chunks, chunk by chunk (in id order: the same lists whatever
    // the walk)
    this.nodes.length = 0;
    this.decor.length = 0;
    this.places.length = 0;
    this.hidden.length = 0;
    this.awakeCampList = [];
    const signs: GuideSign[] = [];
    for (const id of [...this.awakeNow.keys()].sort((a, b) => a - b)) {
      const rec = store.rec(id);
      for (const n of store.nodes(rec)) this.nodes.push(n);
      for (const k of this.awakeCampsOf.get(id) ?? []) this.awakeCampList.push(this.camps[k]);
      for (const s of recSites(rec))
        if (s.kind === 'signpost') {
          signs.push(this.guide.sign(s));
          this.decor.push({ x: s.x, y: s.y, kind: 'signpost' });
        } else this.siteFurniture(s);
      const ox = rec.cx * CHUNK;
      const oy = rec.cy * CHUNK;
      for (let k = 0; k < CHUNK * CHUNK; k++) {
        const d = rec.td[k] >> 4;
        // (what stands in a drawn town is drawn from its plan)
        if (d && DECOR_KINDS[d] !== 'prop') this.decor.push({ x: ox + (k & (CHUNK - 1)), y: oy + ((k / CHUNK) | 0), kind: DECOR_KINDS[d] as Decor['kind'] });
      }
    }
    this.guide.signs = signs;
    this.layoutRev++;
    return change;
  }

  /**
   * R1.9: a site of an awake chunk as the solo systems' furniture: a place (and its piece as decor), a ring or a ruin
   * (listed once, their stones and pillars as decor), a beacon site or a work as a realm prop; a hub's lamps, banners,
   * trees and watchfire as decor.
   */
  private siteFurniture(s: RealmSite): void {
    const v = (x: number, y: number) => geoMix(geoMix(this.seed, 0x5701e), y * 2048 + x) % 3;
    const piece = !!s.pieces?.length;
    switch (s.kind) {
      case 'decor':
        this.decor.push({ x: s.x, y: s.y, kind: s.ref as Decor['kind'] });
        return;
      case 'prop':
        if (s.ref === 'watchfire' && piece) this.decor.push({ x: s.x, y: s.y, kind: 'watchfire' });
        return;
      case 'place': {
        const def = placeDef({ id: s.ref ?? s.id });
        if (!def || !piece) return;
        this.places.push({ id: def.id, x: s.x, y: s.y });
        this.decor.push({ x: s.x, y: s.y, kind: def.kind });
        return;
      }
      case 'hidden':
        // Quests Q4: no piece, no decor (it stands on no tile); only a quest step searching for it shows it
        if (s.ref) this.hidden.push({ id: s.id, x: s.x, y: s.y, host: s.ref });
        return;
      case 'cairn':
        if (!piece) return;
        this.places.push({ id: REALM_PLACE_PREFIX + s.id, x: s.x, y: s.y, as: 'gw_cairn', name: `${this.big.plan.regionName(s.region)} Cairn` });
        this.decor.push({ x: s.x, y: s.y, kind: 'cairn' });
        return;
      case 'beacon': {
        if (!piece) return;
        const name = REALM2_BEACONS.find((b) => b.id === s.id)?.name ?? 'A beacon';
        this.places.push({ id: REALM_PLACE_PREFIX + s.id, x: s.x, y: s.y, as: 'ar_beacon', name: cap(name), realm: 'beacon' });
        this.decor.push({ x: s.x, y: s.y, kind: 'beacon' });
        return;
      }
      case 'threshold':
      case 'work': {
        const name = REALM2_WORKS.find((w) => w.id === s.id)?.name ?? 'A work';
        this.places.push({ id: REALM_PLACE_PREFIX + s.id, x: s.x, y: s.y, name, realm: s.kind });
        this.decor.push({ x: s.x, y: s.y, kind: 'banner' });
        return;
      }
      case 'ring':
      case 'ruin': {
        if (!this.landmarkSites.has(s.id)) {
          this.landmarkSites.add(s.id);
          const plan = this.big.plan;
          // a ring keeps its land's family (the solo rings' zone); a ruin's finds follow its district's tier
          const z = s.kind === 'ring' ? plan.familyAt(s.x, s.y) : Math.max(1, Math.min(4, tierOf(plan.bandAt(s.x, s.y)[0])));
          (s.kind === 'ring' ? this.rings : this.ruins).push({ x: s.x, y: s.y, z, key: s.id });
        }
        for (const [px, py] of s.pieces ?? []) this.decor.push({ x: px, y: py, kind: s.kind === 'ring' ? 'menhir' : 'pillar', v: v(px, py) });
        return;
      }
    }
  }

  /**
   * When the elite of haunt `rid` comes back, by the realm's save (then forgotten there). It is found by its place, the
   * chunk: the number in the chunk is the map's of the day it was saved, and a new map counts its haunts anew. A chunk
   * of two elites goes by the number first.
   */
  private eliteBack(rid: number): number | undefined {
    let key: number | undefined = this.restoredElites.has(rid) ? rid : undefined;
    if (key === undefined) for (const k of this.restoredElites.keys()) if (k >> 8 === rid >> 8) key = k;
    const back = key === undefined ? undefined : this.restoredElites.get(key);
    if (key !== undefined) this.restoredElites.delete(key);
    return back;
  }

  /**
   * S2.1: the timers worth saving, keyed by the realm's own ids (chunk * 256 + n), in id order: regional elites still
   * away and camps still held (`held`: the state's camp timers, by index into `camps`), as game times after `now`.
   * Timers restored but not yet met by a woken chunk carry over as they are.
   */
  savedTimers(held: Readonly<Record<string, number>> | undefined, now: number): { elites: [number, number][]; camps: [number, number][] } {
    const elites = new Map<number, number>();
    for (const [rid, t] of this.restoredElites) if (t > now) elites.set(rid, t);
    for (const [rid, k] of this.spawnerIndex) {
      const s = this.spawners[k];
      if (!s.respawn) continue;
      const t = this.awayUntil.get(k) ?? (s.alive < s.max ? s.nextAt : 0);
      if (Number.isFinite(t) && t > now) elites.set(rid, t);
    }
    const camps = new Map<number, number>();
    for (const [rid, t] of this.restoredCamps) if (t > now) camps.set(rid, t);
    for (const [rid, k] of this.campIndex) {
      const t = held?.[k];
      if (t !== undefined && Number.isFinite(t) && t > now) camps.set(rid, t);
    }
    const sorted = (m: Map<number, number>) => [...m].sort((a, b) => a[0] - b[0]);
    return { elites: sorted(elites), camps: sorted(camps) };
  }

  /** The awake chunk ids (tests, the dev overlay). */
  awakeChunks(): number[] {
    return [...this.awakeNow.keys()].sort((a, b) => a - b);
  }
}

/** "the Old Beacon" -> "The Old Beacon" (a name at the head of a badge). */
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const tierOf = tierOfBand;

/**
 * Services the plan gives a hub whose yard has no room for them (content.ts hubStations tries the ground): not on the map.
 * tests/realmfar.test.ts holds this list to what every hub really has.
 */
const NO_ROOM = new Set(['sallowmere field']);

/** The station `id` (a solo id) among a hub's services, if it stands there: its id and name. */
function hubHas(h: { id: string; stations: readonly string[] }, id: string): readonly [Station['id'], string] | undefined {
  for (const s of h.stations) if (STATION_OF[s]?.[0] === id && !NO_ROOM.has(`${h.id} ${s}`)) return STATION_OF[s];
  return undefined;
}

/** Where a hub with a drawn town keeps a station, by its plan: the tile content.ts gives it, before its chunk is met. */
function drawnStation(h: { id: string; x: number; y: number; stations: readonly string[] }, id: string, name: string): { id: string; name: string; x: number; y: number } | null {
  const plan = townOf(h.id)?.plan;
  if (!plan) return null;
  for (const s of h.stations) {
    if (STATION_OF[s]?.[0] !== id) continue;
    const at = plan.plots.find((p) => p.service === s)?.door ?? plan.props.find((p) => p.service === s)?.stand;
    if (at) return { id, name, x: h.x + at[0], y: h.y + at[1] };
  }
  return null;
}

/** A site's anchor (R1.9's and R1.3's: the chunk it stands in) and its land, by id. */
const ANCHORS = new WeakMap<RealmPlan, Map<string, { x: number; y: number; region: number }>>();
function realmAnchor(plan: RealmPlan, id: string): { x: number; y: number; region: number } | undefined {
  let m = ANCHORS.get(plan);
  if (!m) ANCHORS.set(plan, (m = new Map(realm2Anchors(plan).map((a) => [a.id, { x: a.x, y: a.y, region: a.region }]))));
  return m.get(id);
}

/** The harness's realm config: the server realm's (realm2, seed 1122). */
export function harnessRealm(): RealmConfig {
  return realm2Realm();
}

/**
 * The chunked world of a realm2 config, with the client's byte budget (S2.2: in the server realm's state, `state`).
 * `made`: chunks made elsewhere (`bootChunks`); the world makes here what it reads and is not among them.
 */
export function buildHarnessWorld(cfg: RealmConfig, start = HARNESS_START, state?: ConstructorParameters<typeof RealmPlan>[1], made: readonly PackedChunk[] = []): RealmGameWorld {
  const plan = new RealmPlan({ seed: cfg.seed, mapW: cfg.mapW, mapH: cfg.mapH, chunk: cfg.chunk, genVersion: cfg.genVersion }, state);
  const big = new BigWorld(plan, cfg, { maxBytes: HARNESS_BYTES });
  for (const p of made) big.store.adopt(p);
  return new RealmGameWorld(big, start);
}

/**
 * The chunks a page's first world reads before its first frame: where one arrives in the start hub and the ring round the
 * character (`at`; none yet: the hub's middle, as `harnessState` has it). And the Hollow Stair's (`stairChunk`), which the
 * grass asks for.
 */
export function bootChunks(cfg: RealmConfig, at?: { x: number; y: number }, start = HARNESS_START): number[] {
  const plan = realm2Plan(cfg.seed);
  const hub = plan.hub(start)!;
  const [ax, ay] = townOf(hub.id)?.plan.arrive ?? [0, 0];
  const id = (x: number, y: number) => (y >> 6) * CN + (x >> 6);
  return [...new Set([id(hub.x + ax, hub.y + ay), ...ringOf([at ? [at.x, at.y] : [hub.x + 0.5, hub.y + 0.5]])])];
}
export function stairChunk(cfg: RealmConfig): number[] {
  const at = realm2Anchors(realm2Plan(cfg.seed)).find((a) => a.id === 'hollow_stair');
  return at ? [(at.y >> 6) * CN + (at.x >> 6)] : [];
}

registerGameWorld('realm2', (cfg) => buildHarnessWorld(cfg));

/**
 * A fresh in-memory save for the harness: a new character standing at the start hub's muster point, never written
 * to the browser's save (`memoryOnly`). `seed` pins the character's starting roll (tests).
 */
export function harnessState(name = 'Wayfarer', seed?: number, start = HARNESS_START): GameState {
  const s = newGame(name, seed);
  memoryOnly(s);
  // the start hub's middle (the plan alone knows it, its core shared with the world's: no chunk is made here); the
  // Game moves the player to the world's `startAt` if a house stands there
  const hub = realm2Plan(harnessRealm().seed).hub(start)!;
  s.player.x = hub.x + 0.5;
  s.player.y = hub.y + 0.5;
  return s;
}
