// Realm 2.0, Map 2.0 R1.3 (docs/design/map2.md §2.9, §2.11, §2.12, §4.1 "Chunk pass" steps 6+, §4.3, §9 stable ids):
// what stands and lives on a generation chunk's ground, after R1.2's terrain (chunk.ts steps 1-5) and gathering nodes
// (step 6, whose rates are REALM2_DENSITY.nodes here). Every step runs on the chunk's own stream (`RNG(hash(seed,
// chunk, step))`) or on no stream at all, after the steps before it, 2+ tiles inside the chunk's border (the border
// rule: the ring is steps 1-4 alone), on ground step 5 reached from a border portal or a road:
//  7. hub stations: the stamp's house blocks become the hub's stations (forge, hearth, factor...), each with its door;
//     the boards, runestones, field and any house without a block stand in the yard; the other blocks are the
//     townsfolk's houses; lamps, banners and trees along the streets;
//     the yard keeps the props (watchfire, well, ferry...). No new tiles;
//     a hub with a drawn town (town.ts) takes its stations, homes, props and lamps from the plan instead, and no
//     signpost or work stands in it or 3 tiles round it; after step 16 its starter nodes stand outside its gates;
//  8. authored sites: band signposts by the forks and crossings of the route graph, the beacon sites of the Beacon Line
//     (a brazier), the threshold and crossing works at their crossings; ids are their authored ids;
//  9. landmarks per land (map2 §2.11): a stone ring, 2-4 ruin fields, 3-6 cairns at anchors the realm picks once for
//     the whole land (spread apart, off hubs and pockets), ids `<land>_<kind>_<n>`;
// 10. crags: fieldstone in the Brindle Vale, fenslate in the Mirefen (more gathering nodes, appended to step 6's);
// 11. warrens (trapping), tier by the district's band;
// 12. monster camps, a little above the ground around them;
// 13. spawners: the family's kinds by level (levelOffset against the level above the land's band floor, as map2 §4.3
//     says), a level that wanders through the district's band; a share of the land's signature monster where its band
//     fits the district's by 2+ levels (map2 §2.12; the gate walk meets them by the start roads); passive herds of 2;
// 14. nests: the family's nesting kinds; 15. hurlers on roomy ground (ash and snow lands);
// 16. the regional elites: one per land that has one, at an anchor seen from a main road (26-34 tiles out) in its
//     land's higher districts; back ~30 min after a death (REGIONAL_RESPAWN).
// R1.9 (map2 §2.3, §2.4, §2.11, §4.3, §10 R1.9), after the steps above (their ground first, nothing above moves):
// 17. the unique places (REALM2_PLACES): each solo place once, in its land, at its id (a piece in a small glade);
// 18. the pockets' hearts: the Hollow Stair's entrance (an open glade), a lair (a camp at the pocket's band top, its
//     family's kind) in the dangerous ones, Stillwater Hollow's warm heart with rare herbs (no monster haunts the calm
//     hollow: steps 12-15 skip it);
// 19. the world bosses' lairs (REALM2_LAIRS): a clearing in their land's deepest district, where each wakes;
// 20. the guards of the guarded crossings (REALM2_GUARDS): a camp on the given side, at the crossing's guard band.
// Quests Q4, after them (nothing above moves):
// 21. the hidden things (data/places.ts HIDDEN, the Sunk Chest): each at the foot of its host place's piece, on its
//     glade's open ground (no stream, no piece: it stands on no tile), a site of kind 'hidden' under its own id.
// Densities per 100 walkable tiles follow the solo world's per tier (REALM2_DENSITY, measured on the solo seed;
// tests/realm2content.test.ts compares them live); nodes x1.5 in the frontier lands (past the Beacon Line at launch);
// the sealed land has terrain only. A solid piece (a crag, a standing stone, a pillar, a cairn, a brazier) only goes
// down where all 8 tiles round it are open, so it never cuts a path.
// Stable ids (map2 §9): nodes, spawners, warrens and camps `chunkId * 256 + n` in their own lists (later steps append);
// sites by authored or per-land ids.
// Exact maths only (no sin, cos, hypot, pow, exp, log, round: the scan in tests/realm2chunk.test.ts covers this file).
// This module imports only types from chunk.ts: chunk.ts calls `placeContent` with what it needs.
import { RNG } from '../../core/rng';
import { toEnd } from '../../core/util';
import { NODE_DEFS, type GatherNodeDef } from '../../data/items';
import { HURLER_HAUNTS, MONSTERS, NESTS, REALM2_MONSTERS, ZONES, type MonsterDef, type NestDef } from '../../data/monsters';
import { REALM2_BEACONS, REALM2_CROSSINGS, REALM2_GUARDS, REALM2_LAIRS, REALM2_PLACES, REALM2_POCKETS, REALM2_REGIONS, REALM2_WORKS, type RealmPlaceDef, type RegionId } from '../../data/realm2';
import { HIDDEN, hiddenSpot } from '../../data/places';
import type { Rect, XY } from '../../data/towns/types';
import { T, type Camp, type Decor, type Spawner } from '../world';
import { geoMix } from './geo';
import { insideTown, townOf, type Town } from './town';
import type { BaseTile, RealmChunk } from './chunk';
import type { RealmCore, RealmPlan } from './plan';

const CH = 64;
const CC = CH * CH;
const RING = 2;

/**
 * Densities per 100 walkable tiles by node tier (index 1-4), measured on the solo world (seed 1337: zones 1-4 are tiers
 * 1-4; nodes are its trees, veins and herbs; spawners its ordinary haunts with the gentle ring by the walls).
 */
export const REALM2_DENSITY = {
  nodes: [0, 3.295, 1.889, 1.736, 0.755],
  spawners: [0, 1.626, 0.721, 0.692, 0.323],
  nests: [0, 0.417, 0.087, 0.092, 0.043],
  hurlers: [0, 0, 0, 0.077, 0.036],
  warrens: [0, 0.176, 0.087, 0.092, 0.043],
  camps: [0, 0.066, 0.043, 0.046, 0.022],
} as const;
/** Gathering nodes past the Beacon Line (the frontier lands) (map2 §2.6 reward tilt). */
export const FRONTIER_NODES = 1.5;
/** Crags (Stonewright) per 100 walkable tiles of the lands that have them (map2 §2.9), as in the solo Greenwood and Mirefen. */
export const REALM2_CRAGS: Partial<Record<RegionId, { node: string; rate: number }>> = {
  A: { node: 'crag_field', rate: 0.242 },
  D: { node: 'crag_slate', rate: 0.202 },
};
/** A regional elite comes back this many seconds after its death (map2 §2.12 "respawns ~30 min"), not the spawner pace. */
export const REGIONAL_RESPAWN = 1800;
/** An attacking kind's haunt keeps this many tiles off every road (clearVerges). */
export const VERGE = 4;
/** Share of a land's ordinary spawners, where its signature monster's band fits, that are the signature kind. */
export const SIGNATURE_SHARE = 0.3;
/** ...and in a district that opens below its band (where the start roads leave their start districts): a sighting, not a herd. */
export const SIGNATURE_EDGE_SHARE = 0.2;
/** A passive kind's spawner (boars, deer...) holds this many on the big map (the solo world's hold 3). */
export const HERD_MAX = 2;
/** Does a signature monster's band fit a district's (2+ levels in common)? */
export function signatureFits(d: readonly [number, number], sig: readonly [number, number]): boolean {
  return Math.min(d[1], sig[1]) - Math.max(d[0], sig[0]) >= 1;
}
/** Rare herbs round Stillwater Hollow's heart (map2 §2.3 "rare herbs grow"): this many, a tier above its band's. */
export const CALM_HERBS = 5;
/** Of a herb in a land a tier below its family's own herb, the share that is that herb (map2 §2.9: one tier early). */
export const EARLY_HERB = 0.1;

export type SiteKind =
  | 'station' | 'prop' | 'donation' | 'house' | 'decor' | 'signpost' | 'beacon' | 'threshold' | 'work' | 'ring' | 'ruin' | 'cairn'
  // R1.9: a unique place (ref: its PLACES id), the Hollow Stair's entrance, a pocket's or world boss's lair (ref: the
  // pocket or the boss), Stillwater Hollow's calm heart, a crossing's guard camp (ref: the crossing)
  | 'place' | 'stair' | 'lair' | 'calm' | 'guard'
  // Quests Q4: a hidden thing by its host place (ref: the host's PLACES id); only a quest step searching for it sees it
  | 'hidden';

/** A site on a chunk: a hub's station or prop, a signpost, a beacon, a work, a landmark. */
export interface RealmSite {
  /** Authored (`brindlehollow_forge`, `sign_<route node>`, a beacon or work id) or per land (`A_ring_1`). */
  id: string;
  kind: SiteKind;
  /** Its spot (a station's door; a landmark's centre). */
  x: number;
  y: number;
  /** The land (index into the plan's regions), -1 if none. */
  region: number;
  /** What it stands for: the station's service, the route node a signpost names, the hub of a station. */
  ref?: string;
  hub?: string;
  /** A station's building (bx, by, w, h). */
  rect?: readonly [number, number, number, number];
  /** A home of a drawn town: its plot's id in the plan. */
  plot?: string;
  /** Its solid pieces (standing stones, pillars, a cairn, a brazier). */
  pieces?: [number, number][];
}

export type SpawnerKind = 'common' | 'signature' | 'nest' | 'hurler' | 'elite';

/** A spawner of the server realm: today's Spawner, plus its land and what it is. */
export interface RealmSpawner extends Spawner {
  region: number;
  kind: SpawnerKind;
  /** A regional elite's authored id (its kind's id). */
  key?: string;
}

/** A monster camp of the server realm (camps.ts reads `zone` as the family). */
export interface RealmCamp extends Camp {
  region: number;
  /** R1.9: a pocket's lair or a crossing's guard: its site's id (`old_quarry_lair`, `heronford_guard`). */
  key?: string;
}

/** What chunk.ts hands the content steps. */
export interface ContentCtx {
  plan: RealmPlan;
  seed: number;
  c: RealmChunk;
  /** Step 5's reach (walkable ground joined to a border portal or a road). */
  reach: Uint8Array;
  /** Road bits per tile (step 2). */
  roads: Uint8Array;
  /** 1: open wild ground nodes and haunts count on (reached, walkable, in a district, outside every hub's wall). */
  area: Uint8Array;
  /** Steps 1-4 of one tile (for the stations' check of the hub stamps). */
  tileAt: (x: number, y: number) => BaseTile;
  /** Does a road cross the tile (a hub's yard hides its paving)? */
  onRoad: (x: number, y: number) => boolean;
}

// ---------------------------------------------------------------------------------------------------------- helpers
/** 0..1 value noise on a unit lattice keyed by s (the same as chunk.ts's, exact maths). */
function vnoise(x: number, y: number, s: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const tx = x - i;
  const ty = y - j;
  const ux = tx * tx * (3 - 2 * tx);
  const uy = ty * ty * (3 - 2 * ty);
  const a = geoMix(geoMix(s, i), j) / 4294967296;
  const b = geoMix(geoMix(s, i + 1), j) / 4294967296;
  const c = geoMix(geoMix(s, i), j + 1) / 4294967296;
  const d = geoMix(geoMix(s, i + 1), j + 1) / 4294967296;
  const p = a + (b - a) * ux;
  const q = c + (d - c) * ux;
  return p + (q - p) * uy;
}

/** A band's node tier (today's tiers: T1 1-14, T2 13-28, T3 27-44, T4 43-62; the sealed land's T5+ reads as 4). */
export function tierOfBand(lo: number): number {
  return lo < 13 ? 1 : lo < 27 ? 2 : lo < 43 ? 3 : 4;
}

/**
 * The level the ground has at (x, y) inside a band: a slow noise wanders it from floor to top through a district (no
 * radial term: the band rises along the roads from district to district, map2 §2.5).
 */
export function realm2LevelAt(seed: number, lo: number, hi: number, x: number, y: number): number {
  if (hi <= lo) return lo;
  let t = vnoise(x / 52, y / 52, seed + 911) * 0.75 + vnoise(x / 17, y / 17, seed + 912) * 0.25;
  t = (t - 0.22) / 0.56;
  t = t < 0 ? 0 : t > 0.999 ? 0.999 : t;
  return lo + Math.floor(t * (hi - lo + 1));
}

const isWet = (t: number) => t === T.WATER || t === T.DEEP;
const isRoad = (t: number) => t === T.ROAD || t === T.BRIDGE;

// ---------------------------------------------------------------------------------------------------------- per core
interface Anchor {
  id: string;
  kind: SiteKind;
  x: number;
  y: number;
  region: number;
  ref?: string;
}

interface StationPlan {
  id: string;
  kind: 'station' | 'prop' | 'donation' | 'house' | 'decor';
  hub: string;
  ref: string;
  x: number;
  y: number;
  region: number;
  rect?: [number, number, number, number];
  plot?: string;
  /** The tiles it blocks (a building in the yard; a block's own tiles are wall already). */
  pieces?: [number, number][];
}

/** R1.9's anchors (steps 17-20). */
interface ExtraAnchor extends Anchor {
  /** A unique place's def; `own`: it stands at its own spot (`at`), where no road need cross the chunk. */
  place?: RealmPlaceDef;
  own?: true;
  /** A pocket's district (hearts). */
  d?: number;
  /** A camp's level (lairs and guards). */
  level?: number;
}

interface EliteAnchor {
  def: MonsterDef;
  x: number;
  y: number;
  region: number;
}

interface RegionKit {
  id: RegionId;
  family: number;
  lo: number;
  role: string;
  /** The family's ordinary kinds, in levelOffset order. */
  kinds: MonsterDef[];
  signature?: MonsterDef;
  nests: { nest: NestDef; def: MonsterDef }[];
  hurler?: { nest: NestDef; def: MonsterDef };
  crag?: GatherNodeDef;
  craRate: number;
}

/** What every chunk of one core shares: anchors bucketed by chunk, the hubs' station layouts, the lands' kits. */
interface ContentCore {
  /** Per chunk: authored sites (signposts, beacons, works), then landmarks. */
  sites: Anchor[][];
  /** Per chunk: the hubs' stations and props (laid out on the first chunk that asks, from the stamps' tiles). */
  stations: StationPlan[][] | null;
  elites: EliteAnchor[][];
  /** Per chunk: R1.9's places, pocket hearts, world-boss lairs and guards (steps 17-20). */
  extras: ExtraAnchor[][];
  /** Per district: 1 in a calm pocket (no monster haunts it). */
  calm: Uint8Array;
  kits: RegionKit[];
  /** Per district: tier, frontier flag, region. */
  dTier: Uint8Array;
  hubs: { x: number; y: number; safe: number }[];
}

const CORES = new WeakMap<RealmCore, ContentCore>();

/** Push an anchor into its chunk's list. */
function bucket<A extends { x: number; y: number }>(list: A[][], a: A): void {
  list[(a.y >> 6) * 32 + (a.x >> 6)].push(a);
}

/** Step 7's layout: every hub's stations by chunk, made once from the stamps' tiles. */
function stationsOf(plan: RealmPlan, cc: ContentCore, ctx: Pick<ContentCtx, 'tileAt' | 'onRoad'>): StationPlan[][] {
  if (cc.stations) return cc.stations;
  const out: StationPlan[][] = [];
  for (let k = 0; k < 32 * 32; k++) out.push([]);
  plan.core.hubs.forEach((_, hi) => {
    for (const s of hubStations(plan, hi, ctx)) bucket(out, s);
  });
  cc.stations = out;
  return out;
}

/**
 * The anchors the realm picks once (map2 §2.11, §2.12): signposts, beacon and work sites, each land's landmarks, its
 * regional elite. A chunk puts each one in its own on the nearest ground that suits it (or none: tests count them).
 */
export function realm2Anchors(plan: RealmPlan): { id: string; kind: SiteKind | 'elite'; x: number; y: number; region: number }[] {
  const cc = contentCore(plan);
  return [
    ...cc.sites.flat().map((a) => ({ id: a.id, kind: a.kind, x: a.x, y: a.y, region: a.region })),
    ...cc.elites.flat().map((e) => ({ id: e.def.id, kind: 'elite' as const, x: e.x, y: e.y, region: e.region })),
    ...cc.extras.flat().map((a) => ({ id: a.id, kind: a.kind, x: a.x, y: a.y, region: a.region })),
  ];
}

/** Props that stand in a hub's yard rather than in a house. */
const PROPS = new Set(['watchfire', 'well', 'ferry', 'jetty', 'croft']);

/** A hub stamp's geometry, as chunk.ts step 3 lays it (house cells of `cell` tiles round a yard of radius innerR). */
function stampGeometry(kind: string): { wallR: number; innerR: number; cell: number } {
  const capital = kind === 'capital';
  const small = kind === 'outpost';
  return { wallR: capital ? 34 : small ? 9 : 12, innerR: capital ? 9 : small ? 4 : 5, cell: capital ? 8 : 6 };
}

const walkTile = (b: BaseTile) => {
  const t = b.tile;
  return t !== T.WATER && t !== T.DEEP && t !== T.WALL && t !== T.LAVA && !SOLID_DECOR[b.decor] && b.decor !== TOWN_PROP;
};
/** A drawn town's solid prop (chunk.ts DECOR_KINDS): in the way like the rest, but no glade ever clears it. */
const TOWN_PROP = 10;
/** Solid decor codes a glade may clear (chunk.ts DECOR_KINDS: tree, pine, rock, deadtree, snowpine). */
const SOLID_DECOR = [false, true, true, false, true, false, true, true, false, false];

/** Services that stand in the open yard, their footprint [w, h] and whether it blocks the way (a field is walked on). */
const YARD_STATIONS: Record<string, readonly [number, number, boolean]> = {
  board: [2, 1, true],
  ledger: [2, 1, true],
  runestone: [4, 2, true],
  field: [6, 2, false],
};

/**
 * The capital's plan (offsets of a building's top-left corner from its middle): the block a service takes (the Trading
 * Post in the north-west, the Forge in the north-east... as the goals tell it), and the spots of what stands in the
 * open. A block that is not there on a seed, or a spot a road crosses, gives way to the nearest one that does.
 */
const CAPITAL_BLOCKS: Record<string, readonly [number, number]> = {
  market: [-15, -7],
  forge: [9, -7],
  workbench: [9, 9],
  alembic: [9, -15],
  bank: [-15, -15],
  guild_hall: [-15, -23],
  lodge: [-23, -15],
  tannery: [9, -23],
  mason_yard: [17, -7],
};
const CAPITAL_YARD: Record<string, readonly [number, number, number, number]> = {
  board: [5, -6, 2, 1],
  ledger: [-7, -6, 2, 1],
  vendor: [5, 4, 4, 3],
  hearth: [-8, 13, 5, 3],
  runestone: [4, -13, 4, 2],
  field: [-9, -13, 6, 2],
};
/** The capital's street furniture: lamps along the two streets, banners at the square's corners, trees by its houses. */
const CAPITAL_DECOR: readonly (readonly [Decor['kind'], number, number])[] = [
  ['lamp', -4, -4], ['lamp', 4, -4], ['lamp', 4, 3], ['lamp', -4, 9], ['lamp', 4, 10],
  ['lamp', -4, -10], ['lamp', 3, -16], ['lamp', -4, -20], ['lamp', 4, 19], ['lamp', -4, 20],
  ['lamp', -12, -2], ['lamp', 12, -3], ['lamp', 14, 5], ['lamp', -22, -4], ['lamp', 24, -3], ['lamp', -14, 5],
  ['banner', -5, -5], ['banner', 8, -5], ['banner', -4, -26], ['banner', 4, -26], ['banner', -4, 26], ['banner', 4, 26],
  ['tree', -9, -8], ['tree', 7, -9], ['tree', 7, 10], ['tree', -9, 18], ['tree', -21, -6], ['tree', 16, 14],
  ['bush', -8, -4], ['bush', 9, 4], ['flower', 9, 6], ['flower', -5, -8], ['bush', 16, -8], ['flower', 7, -8],
];
/** Where the small hubs look first for a house, their board, their watchfire. */
const SMALL_HOUSES: readonly (readonly [number, number])[] = [[-6, -6], [3, 4], [3, -6], [-6, 4]];
const SMALL_LAMPS: readonly (readonly [number, number])[] = [[-3, -3], [3, -3], [3, 3], [-3, 3]];

/**
 * Step 7's layout of a hub with a drawn town: each service at its plot's door or its prop's stand (the croft at its
 * gate), a house behind every other door, the other props and the lamps. No pieces: the plan's ground blocks already.
 * A `rect` may reach into the next chunk: the site lives in its door's.
 */
function townStations(plan: RealmPlan, hi: number, town: Town): StationPlan[] {
  const h = plan.core.hubs[hi];
  const { plots, props, gates, lamps } = town.plan;
  const rectOf = ([x, y, w, hh]: Rect): [number, number, number, number] => [h.x + x, h.y + y, w, hh];
  const at = (id: string, kind: StationPlan['kind'], ref: string, [x, y]: XY | Rect): StationPlan => ({ id: `${h.id}_${id}`, kind, hub: h.id, ref, x: h.x + x, y: h.y + y, region: h.region });
  const out: StationPlan[] = [];
  for (const s of h.stations) {
    const plot = plots.find((p) => p.service === s);
    const prop = props.find((p) => p.service === s);
    const door = plot?.door ?? prop?.stand;
    const rect = plot?.rect ?? prop?.rect;
    const gate = s === 'croft' ? gates.find((g) => g.id === 'croft') : undefined;
    if (door && rect) out.push({ ...at(s, 'station', s, door), rect: rectOf(rect) });
    else if (gate) out.push(at(s, 'prop', s, gate.at));
  }
  for (const p of plots) if (p.door && !p.service) out.push({ ...at(`house_${p.id}`, 'house', 'house', p.door), rect: rectOf(p.rect), plot: p.id });
  // (a tree is decor, as the renderer draws one; a gate's leaf only blocks its ground: it is no place)
  for (const p of props) if (!p.service && p.kind !== 'leaf') out.push(at(p.id, p.kind === 'tree' ? 'decor' : 'prop', p.kind, p.rect));
  lamps.forEach((l, n) => out.push(at(`decor_${n}`, 'decor', 'lamp', l)));
  return out;
}

/**
 * Step 7's layout of one hub. Its house blocks (checked tile by tile) take its services; a service left without a block
 * gets a small house in the yard, and the boards, the runestones and the field stand there in the open: on paved
 * ground off the streets and roads, a clear tile all round (so nothing closes a way), whole inside one chunk's ring.
 * The blocks no service took are the townsfolk's houses. Lamps, banners and trees come last.
 */
function hubStations(plan: RealmPlan, hi: number, ctx: Pick<ContentCtx, 'tileAt' | 'onRoad'>): StationPlan[] {
  const { tileAt, onRoad } = ctx;
  const h = plan.core.hubs[hi];
  const town = townOf(h.id);
  if (town) return townStations(plan, hi, town);
  const g = stampGeometry(h.kind);
  const capital = h.kind === 'capital';
  const cells: { cx: number; cy: number; mr: number }[] = [];
  const c0 = Math.floor((1024 - g.wallR) / g.cell);
  const c1 = Math.floor((1024 + g.wallR) / g.cell);
  for (let cy = c0; cy <= c1; cy++)
    for (let cx = c0; cx <= c1; cx++) {
      const mx = cx * g.cell + g.cell / 2 - 1024;
      const my = cy * g.cell + g.cell / 2 - 1024;
      const mr = Math.sqrt(mx * mx + my * my);
      if (mr <= g.innerR || mr >= g.wallR - 3) continue;
      cells.push({ cx, cy, mr });
    }
  cells.sort((a, b) => a.mr - b.mr || a.cy - b.cy || a.cx - b.cx);
  const houses: { rect: [number, number, number, number]; door: [number, number] }[] = [];
  /** Tiles taken: buildings, their doorsteps, what stands in the yard. */
  const taken = new Set<number>();
  const take = (x: number, y: number, w: number, hh: number) => {
    for (let j = 0; j < hh; j++) for (let i = 0; i < w; i++) taken.add((y + j) * 2048 + x + i);
  };
  for (const cl of cells) {
    const bx = h.x + cl.cx * g.cell + 1 - 1024;
    const by = h.y + cl.cy * g.cell + 1 - 1024;
    const w = g.cell - 3;
    const hh = g.cell - 4;
    let ok = true;
    for (let j = 0; j < hh && ok; j++) for (let i = 0; i < w && ok; i++) if (tileAt(bx + i, by + j).tile !== T.WALL) ok = false;
    const dx = bx + (w >> 1);
    const dy = by + hh;
    if (!ok || !walkTile(tileAt(dx, dy)) || !walkTile(tileAt(dx, dy + 1))) continue;
    houses.push({ rect: [bx, by, w, hh], door: [dx, dy] });
    take(bx, by, w, hh + 2);
  }
  const street = capital ? 3 : 1;
  /** Is the w x hh footprint at (bx, by) free: paved, off the streets and roads, clear all round, inside one chunk's ring? */
  const open = (bx: number, by: number, w: number, hh: number) => {
    if (bx >> 6 !== (bx + w - 1) >> 6 || by >> 6 !== (by + hh) >> 6) return false;
    if ((bx & 63) < RING + 1 || ((bx + w - 1) & 63) > CH - RING - 2 || (by & 63) < RING + 1 || ((by + hh) & 63) > CH - RING - 2) return false;
    for (let y = by - 1; y <= by + hh + 1; y++)
      for (let x = bx - 1; x <= bx + w; x++) {
        if (taken.has(y * 2048 + x) || tileAt(x, y).tile !== T.FLOOR) return false;
        if (x < bx || x >= bx + w || y < by || y >= by + hh) continue;
        if (Math.abs(x - h.x) <= street || Math.abs(y - h.y) <= street || onRoad(x, y)) return false;
      }
    return true;
  };
  /** The free footprint nearest the wanted offset (by rings, row by row), taken. */
  const yardSpot = (ox: number, oy: number, w: number, hh: number, R: number): [number, number] | null => {
    for (let r = 0; r <= R; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !open(h.x + ox + dx, h.y + oy + dy, w, hh)) continue;
          take(h.x + ox + dx, h.y + oy + dy, w, hh + 1);
          return [h.x + ox + dx, h.y + oy + dy];
        }
    return null;
  };
  const tilesOf = (bx: number, by: number, w: number, hh: number) => {
    const out: [number, number][] = [];
    for (let y = by; y < by + hh; y++) for (let x = bx; x < bx + w; x++) out.push([x, y]);
    return out;
  };
  const yard: [number, number][] = [];
  for (const [ox, oy] of [
    [0, -3],
    [-3, 0],
    [3, 0],
    [0, 3],
    [-3, -3],
    [3, -3],
    [-3, 3],
    [3, 3],
    [-2, -5],
    [2, -5],
    [-5, 2],
    [5, 2],
  ]) {
    if (walkTile(tileAt(h.x + ox, h.y + oy))) yard.push([h.x + ox, h.y + oy]);
  }
  const out: StationPlan[] = [];
  const services = [...h.stations, ...(h.donation ? ['donation'] : [])];
  const region = h.region;
  const idOf = (s: string) => (s === 'donation' ? h.donation! : `${h.id}_${s}`);
  const inHouse = (s: string) => !PROPS.has(s) && !YARD_STATIONS[s] && s !== 'donation';
  // the services' blocks: the capital's by its plan, then any service left by the nearest block to the middle
  const blockOf = new Map<string, (typeof houses)[number]>();
  const freeHouses = houses.slice();
  if (capital)
    for (const s of services) {
      const at = CAPITAL_BLOCKS[s];
      const k = at ? freeHouses.findIndex((q) => q.rect[0] === h.x + at[0] && q.rect[1] === h.y + at[1]) : -1;
      if (k >= 0) blockOf.set(s, freeHouses.splice(k, 1)[0]);
    }
  let yn = 0;
  let hn = 0;
  for (const s of services) {
    const id = idOf(s);
    const inYard = YARD_STATIONS[s];
    const plot = capital ? CAPITAL_YARD[s] : undefined;
    // a yard house where the plan wants one, else a block, else a yard house wherever there is room
    if (inHouse(s) && !plot && !blockOf.has(s) && freeHouses.length) blockOf.set(s, freeHouses.shift()!);
    const b = blockOf.get(s);
    if (b) {
      out.push({ id, kind: 'station', hub: h.id, ref: s, x: b.door[0], y: b.door[1], region, rect: b.rect });
      continue;
    }
    if (inYard || inHouse(s)) {
      const w = plot?.[2] ?? inYard?.[0] ?? 3;
      const hh = plot?.[3] ?? inYard?.[1] ?? 2;
      const want = plot ?? (inYard ? [3, -4] : SMALL_HOUSES[hn++ % SMALL_HOUSES.length]);
      const at = yardSpot(want[0], want[1], w, hh, capital ? 12 : 9);
      if (at) {
        // (a field is tended from its first column, as on the solo map)
        const door: [number, number] = [at[0] + (s === 'field' ? 1 : w >> 1), at[1] + hh];
        const solid = inYard?.[2] ?? true;
        out.push({ id, kind: 'station', hub: h.id, ref: s, x: door[0], y: door[1], region, rect: [at[0], at[1], w, hh], ...(solid ? { pieces: tilesOf(at[0], at[1], w, hh) } : {}) });
        continue;
      }
    }
    if (s === 'watchfire') {
      const at = yardSpot(-3, 3, 1, 1, 9);
      if (at) {
        out.push({ id, kind: 'prop', hub: h.id, ref: s, x: at[0], y: at[1], region, pieces: [at] });
        continue;
      }
    }
    if (yn < yard.length) {
      const [x, y] = yard[yn++];
      out.push({ id, kind: s === 'donation' ? 'donation' : 'prop', hub: h.id, ref: s, x, y, region });
    }
  }
  freeHouses.forEach((q, n) => out.push({ id: `${h.id}_house_${n}`, kind: 'house', hub: h.id, ref: 'house', x: q.door[0], y: q.door[1], region, rect: q.rect }));
  // what lights and greens the streets: walked through like the solo town's, but for the trees
  const decor = capital ? CAPITAL_DECOR : SMALL_LAMPS.map(([x, y]) => ['lamp', x, y] as const);
  decor.forEach(([kind, ox, oy], n) => {
    const x = h.x + ox;
    const y = h.y + oy;
    if (kind === 'tree') {
      if (open(x, y, 1, 1)) (take(x, y, 1, 1), out.push({ id: `${h.id}_decor_${n}`, kind: 'decor', hub: h.id, ref: kind, x, y, region, pieces: [[x, y]] }));
    } else if (!taken.has(y * 2048 + x) && tileAt(x, y).tile === T.FLOOR && !onRoad(x, y)) (take(x, y, 1, 1), out.push({ id: `${h.id}_decor_${n}`, kind: 'decor', hub: h.id, ref: kind, x, y, region }));
  });
  return out;
}

/**
 * The start roads (map2 §7, §10 "Gate"): the edges of each start land's road from its entry hub to its nearest T2 hub
 * by travel cost, over every edge whatever is woven (the content never depends on the realm's state).
 */
function startRoads(plan: RealmPlan): Set<number> {
  const out = new Set<number>();
  const t2 = plan.core.hubs.filter((h) => tierOfBand(h.band[0]) === 2);
  for (const r of REALM2_REGIONS) {
    if (r.role !== 'start') continue;
    let best: { edge: { index: number }; cost: number }[] | null = null;
    let cost = Infinity;
    for (const h of t2) {
      const legs = plan.routeBetween(r.entry, h.id, true);
      if (!legs) continue;
      let c = 0;
      for (const l of legs) c += l.cost;
      if (c < cost) ((cost = c), (best = legs));
    }
    for (const l of best ?? []) out.add(l.edge.index);
  }
  return out;
}

/** A regional elite's anchor: this far from the nearest main road (tiles; seen from it, map2 §2.12 "~40 tiles"). */
export const ELITE_ROAD = [26, 34] as const;
/** ...and never nearer than this to any road or trail. */
export const ELITE_OFF_ROAD = 16;
/** The anchors' candidate grid: every 4th tile (from 2), 512 a side. */
const EG = 4;
const EGN = 2048 / EG;

/**
 * Step 16's anchors for the lands' regional elites (map2 §2.12: unique, at band top + 2, "visible from ~40 tiles"):
 * dry ground in one of its land's higher districts (a district or pocket whose band reaches within 2 of the elite's
 * level, or of the land's top), 26-34 tiles from a main road (it wanders 5 more at most; marks show from 40) and 16+
 * from any road or trail, so a walker on that road sees its mark well before it can notice them. Of those spots: one
 * by a start road first (the gate walk's "elite seen before it is in range"), then by the most walked road (the
 * lowest band floor), then the nearest to 30 tiles out, then a hash. Candidates: a 4-tile grid, 6+ tiles inside its
 * chunk, off the hubs; the roads stamp their distances onto it (of the roads through the nearest point, roads share
 * their first miles: a start road among them, the lowest band floor). Per land index: its anchor, or none.
 */
function* eliteAnchors(plan: RealmPlan, starts: Set<number>): Generator<void, Map<number, { x: number; y: number }>> {
  const core = plan.core;
  const N = EGN * EGN;
  const dMain = new Float64Array(N).fill(Infinity);
  const dAny = new Float64Array(N).fill(Infinity);
  const onStart = new Uint8Array(N);
  const lo = new Uint8Array(N);
  const reach = ELITE_ROAD[1];
  for (const e of core.edges) {
    if (e.index % 8 === 7) yield;
    const main = e.kind !== 'trail';
    const st = starts.has(e.index) ? 1 : 0;
    const blo = e.band[0];
    const r = main ? reach : ELITE_OFF_ROAD;
    for (const [x, y] of e.points) {
      const g0 = Math.max(0, Math.ceil((x - r - 2) / EG));
      const g1 = Math.min(EGN - 1, Math.floor((x + r - 2) / EG));
      const h0 = Math.max(0, Math.ceil((y - r - 2) / EG));
      const h1 = Math.min(EGN - 1, Math.floor((y + r - 2) / EG));
      for (let gy = h0; gy <= h1; gy++)
        for (let gx = g0; gx <= g1; gx++) {
          const dx = gx * EG + 2 - x;
          const dy = gy * EG + 2 - y;
          const q = dx * dx + dy * dy;
          const k = gy * EGN + gx;
          if (q < dAny[k]) dAny[k] = q;
          if (!main) continue;
          if (q < dMain[k]) ((dMain[k] = q), (onStart[k] = st), (lo[k] = blo));
          else if (q === dMain[k]) ((onStart[k] = Math.max(onStart[k], st)), (lo[k] = Math.min(lo[k], blo)));
        }
    }
  }
  // per district: the land whose elite may stand there (-1: none)
  const forD = new Int16Array(core.districts.length).fill(-1);
  const lands: number[] = [];
  REALM2_REGIONS.forEach((r, ri) => {
    const def = REALM2_MONSTERS.find((m) => m.region === r.id && m.regional);
    if (!def) return;
    lands.push(ri);
    const ds = core.regions[ri].districts;
    let top = 0;
    for (const di of ds) top = Math.max(top, core.districts[di].band[1]);
    const floor = Math.min(def.band ? def.band[1] : top, top) - 2;
    for (const di of ds) if (core.districts[di].band[1] >= floor) forD[di] = ri;
  });
  const hubs = core.hubs;
  const best = new Map<number, { x: number; y: number; k: number[] }>();
  const [lo2, hi2] = [ELITE_ROAD[0] * ELITE_ROAD[0], ELITE_ROAD[1] * ELITE_ROAD[1]];
  const off2 = ELITE_OFF_ROAD * ELITE_OFF_ROAD;
  for (let k = 0; k < N; k++) {
    if (k % (N >> 4) === 0) yield;
    const q = dMain[k];
    if (q < lo2 || q > hi2 || dAny[k] < off2) continue;
    const x = (k % EGN) * EG + 2;
    const y = ((k / EGN) | 0) * EG + 2;
    const lx = x & 63;
    const ly = y & 63;
    if (lx < 6 || ly < 6 || lx > 58 || ly > 58) continue;
    const d = plan.districtAt(x, y);
    const ri = d < 0 ? -1 : forD[d];
    if (ri < 0 || plan.geo.waterAt(x, y)) continue;
    if (hubs.some((h) => Math.abs(x - h.x) < h.safe + 24 && Math.abs(y - h.y) < h.safe + 24)) continue;
    const key = [1 - onStart[k], lo[k], Math.abs(q - 30 * 30), geoMix(geoMix(plan.seed, 0xe117 + ri), y * 2048 + x)];
    const b = best.get(ri);
    let better = !b;
    if (b)
      for (let i = 0; i < 4; i++)
        if (key[i] !== b.k[i]) {
          better = key[i] < b.k[i];
          break;
        }
    if (better) best.set(ri, { x, y, k: key });
  }
  const out = new Map<number, { x: number; y: number }>();
  for (const ri of lands) {
    const b = best.get(ri);
    if (b) out.set(ri, { x: b.x, y: b.y });
  }
  return out;
}

/**
 * R1.9's anchors (steps 17-20), picked once for the realm after the landmarks and the elites:
 *  - the unique places (REALM2_PLACES), in list order: dry ground of the place's land (no pocket, off the hubs, in a
 *    chunk a road crosses: the chunk step stands it on ground joined to that road, so it is reachable), within
 *    its ring of its hub or of an earlier place, in a district whose band reaches its level, by water for a boat;
 *    24+ tiles from the other places (5 from a near place's parent's others) and 16 from the landmarks and elites;
 *    of those the lowest hash; the ring widens (x1.5, x2) when nothing fits;
 *  - each pocket's heart at its middle (its route node, where its trail ends);
 *  - each world boss's lair at the middle of its land's deepest district (highest band, then latest in road order);
 *  - each guard camp on its crossing's road into the given land, `dist` tiles out.
 */
function extraAnchors(
  plan: RealmPlan,
  pts: readonly { x: number; y: number; d: number; h: number }[][],
  sites: readonly Anchor[][],
  elites: readonly EliteAnchor[][],
  nearHub: (x: number, y: number, m: number) => boolean,
): ExtraAnchor[] {
  const core = plan.core;
  const seed = plan.seed;
  const out: ExtraAnchor[] = [];
  const regionOf = (id: RegionId) => REALM2_REGIONS.findIndex((r) => r.id === id);
  const avoid = [...sites.flat().filter((a) => a.kind === 'ring' || a.kind === 'ruin' || a.kind === 'cairn'), ...elites.flat()];
  const d2 = (a: { x: number; y: number }, x: number, y: number) => (a.x - x) * (a.x - x) + (a.y - y) * (a.y - y);
  const placed = new Map<string, ExtraAnchor>();
  // the chunks a road crosses (the steps stand R1.9's sites on ground joined to one of its roads)
  const roadChunk = new Uint8Array(32 * 32);
  for (const e of core.edges) for (const [x, y] of e.points) roadChunk[(y >> 6) * 32 + (x >> 6)] = 1;
  const roaded = (x: number, y: number) => roadChunk[(y >> 6) * 32 + (x >> 6)] === 1;
  const shoreAt = (x: number, y: number) => {
    for (const r of [3, 6])
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) if (plan.geo.waterAt(x + dx * r, y + dy * r)) return true;
    return false;
  };
  REALM2_PLACES.forEach((def, pi) => {
    const ri = regionOf(def.land);
    const parent = def.from.place ? placed.get(def.from.place) : undefined;
    const hub = def.from.hub ? core.hubs.find((h) => h.id === def.from.hub) : undefined;
    const o = parent ?? hub;
    if (ri < 0 || !o) return;
    const [r0, r1] = def.from.ring;
    // candidates: a near place's on a 4-tile grid round its parent; the others on the landmarks' 16-tile grid of the land
    let cand: { x: number; y: number; d: number }[];
    if (parent) {
      cand = [];
      for (let y = parent.y - r1 * 2; y <= parent.y + r1 * 2; y += 4)
        for (let x = parent.x - r1 * 2; x <= parent.x + r1 * 2; x += 4) {
          const lx = x & 63;
          const ly = y & 63;
          if (lx < 6 || ly < 6 || lx > 57 || ly > 57) continue;
          const d = plan.districtAt(x, y);
          if (d < 0 || core.districts[d].region !== ri || core.districts[d].pocket || plan.geo.waterAt(x, y) || nearHub(x, y, 24) || !roaded(x, y)) continue;
          cand.push({ x, y, d });
        }
    } else cand = pts[ri].filter((p) => roaded(p.x, p.y));
    const ok = (p: { x: number; y: number; d: number }, m: number) => {
      const q = d2(o, p.x, p.y);
      if (q < r0 * r0 || q > r1 * r1 * m * m) return false;
      const band = core.districts[p.d].band;
      if (def.level !== undefined && (band[0] > def.level || band[1] < def.level)) return false;
      if (def.shore && !shoreAt(p.x, p.y)) return false;
      for (const a of placed.values()) {
        // (a near place keeps 5 tiles from its siblings, its parent's ring from its parent; the rest keep 24 apart)
        const kin = !!parent && (a === parent || a.place?.from.place === def.from.place);
        if (!kin && d2(a, p.x, p.y) < 24 * 24) return false;
        if (kin && a !== parent && d2(a, p.x, p.y) < 5 * 5) return false;
      }
      if (avoid.some((a) => d2(a, p.x, p.y) < (parent ? 8 * 8 : 16 * 16))) return false;
      return true;
    };
    let best: { x: number; y: number; h: number } | null = null;
    for (const m of [1, 1.5, 2]) {
      for (const p of cand) {
        if (!ok(p, m)) continue;
        const h = geoMix(geoMix(seed, 0x9ace + pi), p.y * 2048 + p.x);
        if (!best || h < best.h) best = { x: p.x, y: p.y, h };
      }
      if (best) break;
    }
    if (!best) return;
    const a: ExtraAnchor = { id: def.id, kind: 'place', x: best.x, y: best.y, region: ri, ref: def.id, place: def };
    placed.set(def.id, a);
    out.push(a);
  });
  // a place with a spot of its own (`at`): the others were picked as if it stood where its ring put it, so none moves
  for (const a of out) {
    const at = a.place?.at;
    const hub = at && core.hubs.find((h) => h.id === a.place!.from.hub);
    if (!at || !hub) continue;
    const x = hub.x + at[0];
    const y = hub.y + at[1];
    const d = plan.districtAt(x, y);
    if (d < 0 || core.districts[d].region !== a.region || core.districts[d].pocket || plan.geo.waterAt(x, y)) continue;
    if (out.some((b) => b !== a && d2(b, x, y) < 24 * 24) || avoid.some((b) => d2(b, x, y) < 8 * 8)) continue;
    a.x = x;
    a.y = y;
    a.own = true;
  }
  // the pockets' hearts
  for (const d of core.districts) {
    if (!d.pocket) continue;
    const def = REALM2_POCKETS.find((p) => p.id === d.id);
    if (!def) continue;
    const [x, y] = d.centre;
    if (def.heart === 'stair') out.push({ id: def.id, kind: 'stair', x, y, region: d.region, ref: def.id, d: d.index });
    else if (def.heart === 'calm') out.push({ id: def.id, kind: 'calm', x, y, region: d.region, ref: def.id, d: d.index });
    else out.push({ id: `${def.id}_lair`, kind: 'lair', x, y, region: d.region, ref: def.id, d: d.index, level: def.band[1] });
  }
  // the world bosses' lairs
  for (const l of REALM2_LAIRS) {
    const ri = regionOf(l.land);
    if (ri < 0) continue;
    let deep: (typeof core.districts)[number] | null = null;
    for (const di of core.regions[ri].districts) {
      const d = core.districts[di];
      if (d.pocket) continue;
      if (!deep || d.band[1] > deep.band[1] || (d.band[1] === deep.band[1] && d.order > deep.order)) deep = d;
    }
    if (deep) out.push({ id: `${l.boss}_lair`, kind: 'lair', x: deep.centre[0], y: deep.centre[1], region: ri, ref: l.boss, d: deep.index });
  }
  // the guards of the guarded crossings: along the crossing's road into the land
  for (const gd of REALM2_GUARDS) {
    const ri = regionOf(gd.land);
    const ni = core.nodeIndex.get(gd.crossing);
    const cr = REALM2_CROSSINGS.find((c) => c.id === gd.crossing);
    if (ri < 0 || ni === undefined || !cr?.guard) continue;
    let at: readonly [number, number] | null = null;
    for (const e of core.edges) {
      if ((e.ai !== ni && e.bi !== ni) || core.nodes[e.ai === ni ? e.bi : e.ai].region !== ri) continue;
      const pts2 = e.ai === ni ? e.points : [...e.points].reverse();
      const [cx, cy] = pts2[0];
      at = pts2[pts2.length - 1];
      for (const p of pts2)
        if ((p[0] - cx) * (p[0] - cx) + (p[1] - cy) * (p[1] - cy) >= gd.dist * gd.dist) {
          at = p;
          break;
        }
      break;
    }
    if (at) out.push({ id: `${gd.crossing}_guard`, kind: 'guard', x: at[0], y: at[1], region: ri, ref: gd.crossing, level: cr.guard.band[0] });
  }
  return out;
}

function contentCore(plan: RealmPlan): ContentCore {
  return CORES.get(plan.core) ?? toEnd(contentCoreSteps(plan));
}

/** The anchors and kits every chunk's content reads, a few milliseconds a step (chunk.ts `warmChunks`). */
export function* warmContent(plan: RealmPlan): Generator<void> {
  if (!CORES.has(plan.core)) yield* contentCoreSteps(plan);
}

function* contentCoreSteps(plan: RealmPlan): Generator<void, ContentCore> {
  const core = plan.core;
  const seed = plan.seed;
  const N = 32;
  const sites: Anchor[][] = [];
  const elites: EliteAnchor[][] = [];
  for (let k = 0; k < N * N; k++) {
    sites.push([]);
    elites.push([]);
  }
  const hubs = core.hubs.map((h) => ({ x: h.x, y: h.y, safe: h.safe }));
  const nearHub = (x: number, y: number, m: number) => hubs.some((h) => Math.abs(x - h.x) < h.safe + m && Math.abs(y - h.y) < h.safe + m);
  // the lands' kits
  const kits: RegionKit[] = REALM2_REGIONS.map((r) => {
    const fam = r.family;
    const crag = REALM2_CRAGS[r.id];
    const hurl = HURLER_HAUNTS.map((n) => ({ nest: n, def: MONSTERS.find((m) => m.id === n.id)! })).find((x) => x.def && x.def.zone === fam);
    return {
      id: r.id,
      family: fam,
      lo: r.band[0],
      role: r.role,
      kinds: MONSTERS.filter((m) => m.zone === fam && !m.campOnly && !m.nests).sort((a, b) => a.levelOffset - b.levelOffset),
      signature: REALM2_MONSTERS.find((m) => m.region === r.id && !m.regional && !m.wild),
      nests: NESTS.map((n) => ({ nest: n, def: MONSTERS.find((m) => m.id === n.id)! })).filter((x) => x.def && x.def.zone === fam),
      hurler: hurl,
      crag: crag ? NODE_DEFS.find((d) => d.id === crag.node) : undefined,
      craRate: crag ? crag.rate : 0,
    };
  });
  const dTier = Uint8Array.from(core.districts.map((d) => tierOfBand(d.band[0])));
  // 8. authored sites: signposts (forks of the route graph and its crossings), beacons, works at crossings
  core.nodes.forEach((n, i) => {
    if (n.kind === 'crossing' || (n.kind === 'district' && core.adj[i].length >= 3))
      bucket(sites, { id: `sign_${n.id}`, kind: 'signpost', x: n.x, y: n.y, region: n.region, ref: n.id });
  });
  for (const b of REALM2_BEACONS) {
    const n = core.nodes[core.nodeIndex.get(b.id)!];
    bucket(sites, { id: b.id, kind: 'beacon', x: n.x, y: n.y, region: n.region, ref: b.id });
  }
  for (const w of REALM2_WORKS) {
    const ni = core.nodeIndex.get(w.at);
    if (ni === undefined || core.nodes[ni].kind !== 'crossing') continue;
    const n = core.nodes[ni];
    bucket(sites, { id: w.id, kind: w.kind === 'threshold' ? 'threshold' : 'work', x: n.x, y: n.y, region: n.region, ref: w.at });
  }
  yield;
  const eliteAt = yield* eliteAnchors(plan, startRoads(plan));
  // 9. landmark anchors: a coarse grid of dry ground in each land (not a pocket, off the hubs, well inside a chunk)
  const pts: { x: number; y: number; d: number; h: number }[][] = REALM2_REGIONS.map(() => []);
  for (let y = 8; y < 2048; y += 16) {
    if (y % 256 === 8) yield;
    for (let x = 8; x < 2048; x += 16) {
      const lx = x & 63;
      const ly = y & 63;
      if (lx < 12 || ly < 12 || lx > 52 || ly > 52) continue;
      const d = plan.districtAt(x, y);
      if (d < 0) continue;
      const di = core.districts[d];
      if (di.pocket || plan.geo.waterAt(x, y) || nearHub(x, y, 24)) continue;
      pts[di.region].push({ x, y, d, h: geoMix(geoMix(seed, 0x1a0d), y * 2048 + x) });
    }
  }
  yield;
  REALM2_REGIONS.forEach((r, ri) => {
    if (r.role === 'sealed') return;
    const hq = geoMix(seed, 500 + ri);
    const want: SiteKind[] = ['ring'];
    for (let k = 0; k < 2 + (hq % 3); k++) want.push('ruin');
    for (let k = 0; k < 3 + ((hq >>> 4) % 4); k++) want.push('cairn');
    const cand = [...pts[ri]].sort((a, b) => a.h - b.h);
    const chosen: { x: number; y: number }[] = [];
    const count: Record<string, number> = {};
    for (const gap of [128, 80, 48]) {
      for (const p of cand) {
        if (chosen.length >= want.length) break;
        if (chosen.some((q) => (q.x - p.x) * (q.x - p.x) + (q.y - p.y) * (q.y - p.y) < gap * gap)) continue;
        const kind = want[chosen.length];
        count[kind] = (count[kind] ?? 0) + 1;
        chosen.push(p);
        bucket(sites, { id: `${r.id}_${kind}_${count[kind]}`, kind, x: p.x, y: p.y, region: ri });
      }
    }
    // 16. the land's regional elite: a visible anchor (map2 §2.12 "visible from ~40 tiles"), see eliteAnchor
    const elite = REALM2_MONSTERS.find((m) => m.region === r.id && m.regional);
    if (!elite) return;
    const pick = eliteAt.get(ri);
    if (pick) bucket(elites, { def: elite, x: pick.x, y: pick.y, region: ri });
  });
  yield;
  const extras: ExtraAnchor[][] = [];
  for (let k = 0; k < N * N; k++) extras.push([]);
  for (const a of extraAnchors(plan, pts, sites, elites, nearHub)) bucket(extras, a);
  const calm = Uint8Array.from(core.districts.map((d) => (d.pocket && REALM2_POCKETS.find((p) => p.id === d.id)?.heart === 'calm' ? 1 : 0)));
  const out: ContentCore = { sites, stations: null, elites, extras, calm, kits, dTier, hubs };
  CORES.set(plan.core, out);
  return out;
}

// ---------------------------------------------------------------------------------------------------------- the steps
const DX8 = [1, -1, 0, 0, 1, 1, -1, -1];
const DY8 = [0, 0, 1, -1, 1, -1, 1, -1];
/** Standing stones of a ring round its centre. */
const RING_STONES: [number, number][] = [
  [3, 0],
  [2, 2],
  [-1, 3],
  [-3, 0],
  [-2, -2],
  [1, -3],
];
const PILLARS: [number, number][] = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];

/** The content steps 7-16 of one chunk (see the file header). Mutates the chunk: its lists, and `solid`/`decor` under solid pieces. */
export function placeContent(ctx: ContentCtx): void {
  const { plan, c, reach, roads, area } = ctx;
  const cc = contentCore(plan);
  const seed = ctx.seed;
  const core = plan.core;
  const { tiles, solid, decor, district } = c;
  const x0 = c.cx * CH;
  const y0 = c.cy * CH;
  const stream = (step: number) => new RNG(geoMix(geoMix(seed, c.id), step));
  const walk = (k: number) => !solid[k] && tiles[k] !== T.WATER && tiles[k] !== T.DEEP && tiles[k] !== T.WALL && tiles[k] !== T.LAVA;
  const inner = (i: number, j: number, m = RING) => i >= m && j >= m && i < CH - m && j < CH - m;
  const roadAt = (k: number) => roads[k] !== 0 || isRoad(tiles[k]);
  // roads grown by 2 and by 5 (haunts and crags keep off the roadsides)
  const grow = (r: number) => {
    const out = new Uint8Array(CC);
    for (let k = 0; k < CC; k++) {
      if (!roadAt(k)) continue;
      const i = k % CH;
      const j = (k / CH) | 0;
      for (let dj = -r; dj <= r; dj++)
        for (let di = -r; di <= r; di++) {
          const ii = i + di;
          const jj = j + dj;
          if (ii >= 0 && jj >= 0 && ii < CH && jj < CH) out[jj * CH + ii] = 1;
        }
    }
    return out;
  };
  const road2 = grow(2);
  const road5 = grow(5);
  const nodeAt = new Uint8Array(CC);
  for (const n of c.nodes) nodeAt[(n.y - y0) * CH + n.x - x0] = 1;
  const kitOf = (k: number) => cc.kits[core.districts[district[k] - 1].region];
  const bandOf = (k: number) => core.districts[district[k] - 1].band;
  const tierOf = (k: number) => cc.dTier[district[k] - 1];
  const live = (k: number) => district[k] > 0 && kitOf(k).role !== 'sealed';
  const nearHub = (x: number, y: number, m: number) => cc.hubs.some((h) => Math.abs(x - h.x) < h.safe + m && Math.abs(y - h.y) < h.safe + m);
  const near = <A extends { x: number; y: number }>(list: readonly A[], x: number, y: number, r: number) => list.some((p) => Math.abs(p.x - x) < r && Math.abs(p.y - y) < r);
  const nearE = <A extends { x: number; y: number }>(list: readonly A[], x: number, y: number, r: number) => list.some((p) => (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y) < r * r);
  /** Every tile of the square of radius r round (i, j) walkable (and in the chunk). */
  const openAround = (i: number, j: number, r: number) => {
    for (let dj = -r; dj <= r; dj++)
      for (let di = -r; di <= r; di++) {
        const ii = i + di;
        const jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= CH || jj >= CH || !walk(jj * CH + ii)) return false;
      }
    return true;
  };
  /** Stand a solid piece on (i, j) if it is open, inside the ring and its 8 neighbours are open (it cuts no path). */
  const stand = (i: number, j: number) => {
    if (!inner(i, j, RING + 1)) return false;
    const k = j * CH + i;
    if (!walk(k) || roadAt(k) || nodeAt[k] || !reach[k]) return false;
    for (let d = 0; d < 8; d++) if (!walk((j + DY8[d]) * CH + i + DX8[d])) return false;
    solid[k] = 1;
    decor[k] = 0;
    return true;
  };
  /**
   * Can the square of radius r round (i, j) be a glade: inside the ring by a tile, no water, rock, lava, road or ice in
   * it, its middle free (trees and boulders may stand in it: a glade clears them; gathering nodes stay)?
   */
  const gladeOk = (i: number, j: number, r: number) => {
    if (!inner(i - r, j - r, RING + 1) || !inner(i + r, j + r, RING + 1) || nodeAt[j * CH + i]) return false;
    for (let dj = -r; dj <= r; dj++)
      for (let di = -r; di <= r; di++) {
        const k = (j + dj) * CH + i + di;
        const t = tiles[k];
        if (t === T.WATER || t === T.DEEP || t === T.WALL || t === T.LAVA || t === T.ICE || roadAt(k)) return false;
        if (solid[k] && !SOLID_DECOR[decor[k]] && !nodeAt[k]) return false;
      }
    return true;
  };
  /** Could a piece stand on (i, j) once the glade of radius r round (gi, gj) is cleared (stand's rule, dry run)? */
  const standable = (i: number, j: number, gi: number, gj: number, r: number) => {
    if (!inner(i, j, RING + 1)) return false;
    const open = (ii: number, jj: number) => {
      const k = jj * CH + ii;
      const t = tiles[k];
      if (t === T.WATER || t === T.DEEP || t === T.WALL || t === T.LAVA) return false;
      if (!solid[k]) return true;
      return Math.abs(ii - gi) <= r && Math.abs(jj - gj) <= r && !nodeAt[k] && SOLID_DECOR[decor[k]];
    };
    const k = j * CH + i;
    if (!open(i, j) || roadAt(k) || nodeAt[k]) return false;
    for (let d = 0; d < 8; d++) if (!open(i + DX8[d], j + DY8[d])) return false;
    return true;
  };
  /** How many of a landmark's pieces could stand at (i, j) (dry run). */
  const pieceCount = (kind: SiteKind, i: number, j: number, r: number) => {
    const list = kind === 'ring' ? RING_STONES : kind === 'ruin' ? PILLARS : [[0, 0] as [number, number]];
    let n = 0;
    for (const [dx, dy] of list) if (standable(i + dx, j + dy, i, j, r)) n++;
    return n;
  };
  /** Clear a glade (its trees and boulders): every tile of it is then open, and joined to its reached middle. */
  const glade = (i: number, j: number, r: number) => {
    for (let dj = -r; dj <= r; dj++)
      for (let di = -r; di <= r; di++) {
        const k = (j + dj) * CH + i + di;
        if (solid[k]) ((solid[k] = 0), (decor[k] = 0));
        reach[k] = 1;
        if (district[k]) area[k] = 1;
      }
  };
  const used: { x: number; y: number }[] = [];
  const free = (x: number, y: number, r: number) => !near(used, x, y, r);
  /** The first tile (by rings of growing radius round (ax, ay), row by row) inside this chunk that passes `ok`. */
  const spiral = (ax: number, ay: number, R: number, ok: (i: number, j: number, k: number) => boolean): [number, number] | null => {
    const ai = ax - x0;
    const aj = ay - y0;
    for (let r = 0; r <= R; r++)
      for (let dj = -r; dj <= r; dj++)
        for (let di = -r; di <= r; di++) {
          if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
          const i = ai + di;
          const j = aj + dj;
          if (!inner(i, j)) continue;
          if (ok(i, j, j * CH + i)) return [i, j];
        }
    return null;
  };
  const id = c.id;

  // 7. hub stations (no stream): their doors and yard spots, as the core laid them out
  for (const s of stationsOf(plan, cc, ctx)[id]) {
    c.sites.push({ id: s.id, kind: s.kind, x: s.x, y: s.y, region: s.region, ref: s.ref, hub: s.hub, ...(s.rect ? { rect: s.rect } : {}), ...(s.plot ? { plot: s.plot } : {}), ...(s.pieces && !s.rect ? { pieces: s.pieces } : {}) });
    // (a building's tiles follow from its rect: its record does not list them)
    for (const [px, py] of s.pieces ?? []) solid[(py - y0) * CH + px - x0] = 1;
    used.push({ x: s.x, y: s.y });
  }

  // 8-9. authored sites and landmarks (stream 8 for the stones' looks: none so far, kept for later pieces)
  const roadside = (i: number, j: number, k: number) => {
    if (!walk(k) || roadAt(k) || nodeAt[k] || !reach[k] || !free(x0 + i, y0 + j, 2)) return false;
    for (let d = 0; d < 8; d++) {
      const ii = i + DX8[d];
      const jj = j + DY8[d];
      if (ii >= 0 && jj >= 0 && ii < CH && jj < CH && roadAt(jj * CH + ii)) return true;
    }
    return false;
  };
  for (const a of cc.sites[id]) {
    let spot: [number, number] | null = null;
    const pieces: [number, number][] = [];
    const sameLand = (k: number) => district[k] > 0 && core.districts[district[k] - 1].region === a.region;
    if (a.kind === 'signpost' || a.kind === 'threshold' || a.kind === 'work') spot = spiral(a.x, a.y, 14, roadside);
    else if (a.kind === 'beacon') {
      // a brazier in a small clearing by its road
      spot = spiral(a.x, a.y, 16, (i, j, k) => area[k] === 1 && !road2[k] && gladeOk(i, j, 2) && free(x0 + i, y0 + j, 4) && standable(i, j, i, j, 2));
      if (spot) glade(spot[0], spot[1], 2);
      if (spot && stand(spot[0], spot[1])) pieces.push([x0 + spot[0], y0 + spot[1]]);
    } else {
      // a landmark: a glade on its land's reached ground, off the roads, clear of what stands there
      const r = a.kind === 'ring' ? 4 : a.kind === 'ruin' ? 2 : 1;
      const need = a.kind === 'ring' ? 5 : a.kind === 'ruin' ? 3 : 1;
      spot = spiral(a.x, a.y, 20, (i, j, k) => area[k] === 1 && sameLand(k) && !road2[k] && gladeOk(i, j, r) && free(x0 + i, y0 + j, r + 4) && pieceCount(a.kind, i, j, r) >= need);
      if (spot) {
        const [si, sj] = spot;
        glade(si, sj, r);
        if (a.kind === 'ring') {
          for (const [dx, dy] of RING_STONES) if (stand(si + dx, sj + dy)) pieces.push([x0 + si + dx, y0 + sj + dy]);
        } else if (a.kind === 'ruin') {
          const rr = stream(900 + c.sites.length);
          PILLARS.forEach(([dx, dy], pi) => {
            if (pi > 0 && rr.next() < 0.25) return; // some have fallen away entirely
            if (stand(si + dx, sj + dy)) pieces.push([x0 + si + dx, y0 + sj + dy]);
          });
        } else if (stand(si, sj)) pieces.push([x0 + si, y0 + sj]);
      }
    }
    if (!spot) continue;
    const x = x0 + spot[0];
    const y = y0 + spot[1];
    // (a roadside in a drawn town, or 3 tiles round it, is no place for a signpost or a work)
    if (core.hubs.some((h) => { const town = townOf(h.id); return !!town && insideTown(town, x - h.x, y - h.y, 3); })) continue;
    c.sites.push({ id: a.id, kind: a.kind, x, y, region: a.region, ...(a.ref ? { ref: a.ref } : {}), ...(pieces.length ? { pieces } : {}) });
    used.push({ x, y });
  }

  // haunts keep out of the hubs' safe squares (and 6 tiles round them)
  const safe = new Uint8Array(CC);
  for (const h of cc.hubs) {
    const m = h.safe + 6;
    if (h.x + m <= x0 || h.x - m >= x0 + CH || h.y + m <= y0 || h.y - m >= y0 + CH) continue;
    for (let j = 0; j < CH; j++) for (let i = 0; i < CH; i++) if (Math.abs(x0 + i - h.x) < m && Math.abs(y0 + j - h.y) < m) safe[j * CH + i] = 1;
  }
  /**
   * A density layer: per-tile weights (per 100 tiles) summed over each district's open wild ground in the chunk give
   * that district's want (its fraction rolled); candidates are its tiles inside the ring that suit the kind at all
   * (`spot`, static), drawn by weight, then `place` checks what earlier pieces stand round them. Ground a kind can never
   * take (a hub's safe square, a crowded rocky slope) sends its share to the rest of the district's ground in the
   * chunk, as the solo world's whole-map draws do; a tier never takes another's share.
   */
  const layer = (r: RNG, w: (k: number) => number, spot: (i: number, j: number, k: number) => boolean, place: (i: number, j: number, k: number, r: RNG) => boolean, tryMul = 14) => {
    const sums = new Map<number, { sum: number; wmax: number; cand: number[] }>();
    for (let k = 0; k < CC; k++) {
      if (!area[k]) continue;
      const v = w(k);
      if (v <= 0) continue;
      let g = sums.get(district[k]);
      if (!g) sums.set(district[k], (g = { sum: 0, wmax: 0, cand: [] }));
      g.sum += v;
      if (v > g.wmax) g.wmax = v;
      const i = k % CH;
      const j = (k / CH) | 0;
      if (inner(i, j) && spot(i, j, k)) g.cand.push(k);
    }
    let placed = 0;
    for (const lab of [...sums.keys()].sort((a, b) => a - b)) {
      const { sum, wmax, cand } = sums.get(lab)!;
      const want = Math.floor(sum / 100 + r.next());
      if (!want || !cand.length) continue;
      let got = 0;
      for (let n = 0, tries = Math.max(want * tryMul, 200); n < tries && got < want; n++) {
        const k = cand[Math.floor(r.next() * cand.length)];
        const roll = r.next();
        if (roll * wmax >= w(k)) continue;
        if (place(k % CH, (k / CH) | 0, k, r)) got++;
      }
      placed += got;
    }
    return placed;
  };
  const dens = (key: keyof typeof REALM2_DENSITY) => (k: number) => (live(k) ? REALM2_DENSITY[key][tierOf(k)] : 0);
  // (R1.9: no monster haunts a calm pocket, Stillwater Hollow: no camp, spawner, nest or hurler there)
  const haunted = (k: number) => live(k) && !cc.calm[district[k] - 1];
  const densH = (key: keyof typeof REALM2_DENSITY) => (k: number) => (haunted(k) ? REALM2_DENSITY[key][tierOf(k)] : 0);
  const wild = (_i: number, _j: number, k: number) => !safe[k] && !roadAt(k);

  // 10. crags, appended to the nodes (fieldstone in A, fenslate in D)
  layer(
    stream(10),
    (k) => (live(k) ? kitOf(k).craRate : 0),
    (i, j, k) => !road5[k] && openAround(i, j, 1),
    (i, j, k, r) => {
      const def = kitOf(k).crag;
      if (!def || road5[k] || !free(x0 + i, y0 + j, 4)) return false;
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) if (nodeAt[(j + dj) * CH + i + di]) return false;
      if (!stand(i, j)) return false;
      nodeAt[k] = 1;
      c.nodes.push({ idx: id * 256 + c.nodes.length, def, x: x0 + i, y: y0 + j, charges: r.int(def.charges[0], def.charges[1]), respawnAt: 0, users: 0 });
      return true;
    },
  );

  // 11. warrens
  layer(stream(11), dens('warrens'), (_i, _j, k) => !roadAt(k) && tiles[k] !== T.ICE && tiles[k] !== T.SAND, (i, j, k) => {
    const t = tiles[k];
    const x = x0 + i;
    const y = y0 + j;
    if (roadAt(k) || t === T.ICE || t === T.SAND || nodeAt[k] || !free(x, y, 3) || nearE(c.warrens, x, y, 9)) return false;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (inner(i + di, j + dj, 0) && nodeAt[(j + dj) * CH + i + di]) return false;
    c.warrens.push({ i: id * 256 + c.warrens.length, x, y, tier: Math.min(4, tierOf(k)) });
    return true;
  }, 40);

  // 12. camps: roomy open ground well inside the chunk, off the roads and the hubs, a little above the ground round them
  // open ground counted by squares: a summed-area table of the walkable tiles (no piece stands after this point)
  const S = CH + 1;
  const sat = new Int32Array(S * S);
  for (let j = 0; j < CH; j++)
    for (let i = 0, row = 0; i < CH; i++) {
      row += walk(j * CH + i) ? 1 : 0;
      sat[(j + 1) * S + i + 1] = sat[j * S + i + 1] + row;
    }
  /** At least `min` walkable tiles in the square of radius r round (i, j) (clipped to the chunk). */
  const roomy = (i: number, j: number, r: number, min: number) => {
    const a = Math.max(0, i - r);
    const b = Math.max(0, j - r);
    const e = Math.min(CH, i + r + 1);
    const f = Math.min(CH, j + r + 1);
    return sat[f * S + e] - sat[b * S + e] - sat[f * S + a] + sat[b * S + a] >= min;
  };
  layer(stream(12), densH('camps'), (i, j, k) => !safe[k] && inner(i, j, 8) && !road2[k] && roomy(i, j, 2, 20), (i, j, k) => {
    const x = x0 + i;
    const y = y0 + j;
    if (!inner(i, j, 8) || road2[k] || nearHub(x, y, 16) || !free(x, y, 8) || nearE(c.camps, x, y, 22) || near(c.warrens, x, y, 5)) return false;
    let open = 0;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) if (walk((j + dj) * CH + i + di) && area[(j + dj) * CH + i + di]) open++;
    if (open < 20) return false;
    for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) if (nodeAt[(j + dj) * CH + i + di]) return false;
    const [lo, hi] = bandOf(k);
    const level = Math.min(hi, realm2LevelAt(seed, lo, hi, x, y) + 2);
    const kit = kitOf(k);
    c.camps.push({ i: id * 256 + c.camps.length, x, y, zone: kit.family, level, region: core.districts[district[k] - 1].region });
    return true;
  }, 200);

  // 13. spawners: the family's kinds by level; the land's signature monster where its band fits
  const haunt = (x: number, y: number, r: number) => near(c.spawners, x, y, r);
  const spawnLevel = (k: number, x: number, y: number, r: RNG) => {
    const [lo, hi] = bandOf(k);
    const v = realm2LevelAt(seed, lo, hi, x, y) + r.int(-1, 1);
    return v < lo ? lo : v > hi ? hi : v;
  };
  layer(stream(13), densH('spawners'), wild, (i, j, k, r) => {
    const x = x0 + i;
    const y = y0 + j;
    if (roadAt(k) || nodeAt[k] || nearHub(x, y, 6) || haunt(x, y, 5) || !free(x, y, 4) || nearE(c.camps, x, y, 8)) return false;
    const kit = kitOf(k);
    let level = spawnLevel(k, x, y, r);
    const rel = level - kit.lo;
    const fit = kit.kinds.filter((m) => m.levelOffset <= rel + 1);
    let def = fit.length ? fit[Math.max(0, fit.length - 1 - (r.chance(0.35) ? 1 : 0))] : kit.kinds[0];
    let kind: SpawnerKind = 'common';
    const sig = kit.signature;
    const sigRoll = r.next();
    // (where its band fits the district's by 2+ levels, at a level of both: so the districts the start roads cross out
    // of a hub's start district meet it, while a start district (1-4 against 4-12) keeps today's kinds)
    if (sig && sig.band && signatureFits(bandOf(k), sig.band) && sigRoll < (bandOf(k)[0] >= sig.band[0] ? SIGNATURE_SHARE : SIGNATURE_EDGE_SHARE)) {
      def = sig;
      kind = 'signature';
      level = level < sig.band[0] ? sig.band[0] : level > sig.band[1] ? sig.band[1] : level;
    }
    if (!def) return false;
    // (a herd of the passive kinds is a pair on the big map: three a spawner crowded the roads' screens)
    const max = def.aggro === 0 ? HERD_MAX : r.int(1, 3);
    c.spawners.push({ idx: id * 256 + c.spawners.length, def, x, y, level, max, alive: 0, nextAt: 0, region: core.districts[district[k] - 1].region, kind });
    return true;
  }, 30);

  // 14. nests: the family's nesting kinds at the levels they keep (their NESTS range, on the land's scale)
  const nestOk = (i: number, j: number, k: number) => {
    const x = x0 + i;
    const y = y0 + j;
    if (road2[k] || nearHub(x, y, 8) || haunt(x, y, 4) || !free(x, y, 6) || nearE(c.camps, x, y, 10) || near(c.warrens, x, y, 5)) return false;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (nodeAt[(j + dj) * CH + i + di]) return false;
    return true;
  };
  const waterNear = (i: number, j: number, R: number) => {
    for (let dj = -R; dj <= R; dj++)
      for (let di = -R; di <= R; di++) if (inner(i + di, j + dj, 0) && (isWet(tiles[(j + dj) * CH + i + di]) || tiles[(j + dj) * CH + i + di] === T.SWAMP)) return true;
    return false;
  };
  // (a land whose only nesting kinds drag their prey into the water nests at the water's edge, or in the bog's mud)
  const nestSpot = (i: number, j: number, k: number) => {
    const kit = kitOf(k);
    if (safe[k] || road2[k] || !kit.nests.length) return false;
    return !kit.nests.every((n) => n.def.behavior === 'drag') || waterNear(i, j, 3);
  };
  layer(stream(14), densH('nests'), nestSpot, (i, j, k, r) => {
    if (!nestOk(i, j, k)) return false;
    const kit = kitOf(k);
    if (!kit.nests.length) return false;
    const x = x0 + i;
    const y = y0 + j;
    const level = spawnLevel(k, x, y, r);
    const rel = level - kit.lo + ZONES[kit.family].minLevel;
    // the kinds whose range holds this level, else the nearest range
    let pool = kit.nests.filter((n) => rel >= n.nest.lo && rel <= n.nest.hi);
    if (!pool.length) {
      const gap = (n: { nest: NestDef }) => (rel < n.nest.lo ? n.nest.lo - rel : rel - n.nest.hi);
      const g = Math.min(...kit.nests.map(gap));
      pool = kit.nests.filter((n) => gap(n) === g);
    }
    const pick = pool[Math.floor(r.next() * pool.length)];
    if (pick.def.behavior === 'drag' && !waterNear(i, j, 3)) return false;
    if (c.spawners.some((s) => s.def === pick.def && (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y) < 36)) return false;
    c.spawners.push({ idx: id * 256 + c.spawners.length, def: pick.def, x, y, level, max: pick.nest.max, alive: 0, nextAt: 0, region: core.districts[district[k] - 1].region, kind: 'nest' });
    return true;
  }, 80);

  // 15. hurlers: roomy ground in the ash and snow lands
  layer(stream(15), (k) => (haunted(k) && kitOf(k).hurler ? REALM2_DENSITY.hurlers[tierOf(k)] : 0), (i, j, k) => !safe[k] && !road2[k] && inner(i, j, 5) && roomy(i, j, 3, 49), (i, j, k, r) => {
    const h = kitOf(k).hurler;
    if (!h || !inner(i, j, 5) || !nestOk(i, j, k)) return false;
    for (let dj = -3; dj <= 3; dj++)
      for (let di = -3; di <= 3; di++) {
        const v = (j + dj) * CH + i + di;
        if (!walk(v) || tiles[v] === T.LAVA) return false;
      }
    const x = x0 + i;
    const y = y0 + j;
    c.spawners.push({ idx: id * 256 + c.spawners.length, def: h.def, x, y, level: spawnLevel(k, x, y, r), max: h.nest.max, alive: 0, nextAt: 0, region: core.districts[district[k] - 1].region, kind: 'hurler' });
    return true;
  }, 150);

  // 16. the regional elites (no stream): their land's anchor, the nearest open wild ground of their district's land
  for (const e of cc.elites[id]) {
    const spot = spiral(e.x, e.y, 30, (i, j, k) => area[k] === 1 && !roadAt(k) && !nodeAt[k] && core.districts[district[k] - 1].region === e.region && !haunt(x0 + i, y0 + j, 3) && free(x0 + i, y0 + j, 10) && openAround(i, j, 1));
    if (!spot) continue;
    const def = e.def;
    c.spawners.push({
      idx: id * 256 + c.spawners.length,
      def,
      x: x0 + spot[0],
      y: y0 + spot[1],
      level: def.band ? def.band[1] : 1,
      max: 1,
      alive: 0,
      nextAt: 0,
      region: e.region,
      kind: 'elite',
      key: def.id,
      respawn: REGIONAL_RESPAWN,
    });
  }

  // the drawn towns' starters (no stream): nodes that always stand outside a gate, where the seed's ground lets them
  for (const h of core.hubs)
    for (const s of townOf(h.id)?.plan.starters ?? []) {
      const i = h.x + s.at[0] - x0;
      const j = h.y + s.at[1] - y0;
      const k = j * CH + i;
      if (!inner(i, j) || roadAt(k) || nodeAt[k] || c.nodes.length >= 255) continue;
      const def = NODE_DEFS.find((d) => d.id === s.node)!;
      // a shoal in water beside a reached bank, a herb on open land; a tree, a vein or a crag blocks, so it cuts no path
      if (def.skill === 'fishing') {
        if (tiles[k] !== T.WATER || ![k - 1, k + 1, k - CH, k + CH].some((b) => reach[b])) continue;
      } else if (def.skill === 'herbalism' ? !walk(k) : !stand(i, j)) continue;
      nodeAt[k] = 1;
      c.nodes.push({ idx: id * 256 + c.nodes.length, def, x: x0 + i, y: y0 + j, charges: def.charges[1], respawnAt: 0, users: 0 });
    }

  // 17-20 (R1.9, no stream: the anchors decide): the unique places, the pockets' hearts, the lairs, the guards
  const extra = cc.extras[id];
  if (!extra.length) return;
  // ground joined to this chunk's roads (4-steps): the roads are walkable end to end, so a site on it is reachable
  // from every hub once its land is woven (step 5's reach joins a border too, which may be an islet's)
  const byRoad = new Uint8Array(CC);
  const q: number[] = [];
  for (let k = 0; k < CC; k++) if (roadAt(k) && walk(k)) ((byRoad[k] = 1), q.push(k));
  for (let h = 0; h < q.length; h++) {
    const k = q[h];
    const i = k % CH;
    const j = (k / CH) | 0;
    for (let d = 0; d < 4; d++) {
      const ii = i + DX8[d];
      const jj = j + DY8[d];
      const v = jj * CH + ii;
      if (ii < 0 || jj < 0 || ii >= CH || jj >= CH || byRoad[v] || !walk(v)) continue;
      byRoad[v] = 1;
      q.push(v);
    }
  }
  const inPocket = (k: number) => core.districts[district[k] - 1].pocket;
  /** Open ground for a camp: 20+ walkable tiles of the 5x5 round (i, j), no node within 3, off other camps and haunts. */
  const campGround = (i: number, j: number, k: number) => {
    const x = x0 + i;
    const y = y0 + j;
    if (area[k] !== 1 || !byRoad[k] || !inner(i, j, 6) || road2[k] || !walk(k) || !free(x, y, 6) || nearE(c.camps, x, y, 12) || haunt(x, y, 3) || near(c.warrens, x, y, 4)) return false;
    let open = 0;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) if (walk((j + dj) * CH + i + di) && area[(j + dj) * CH + i + di]) open++;
    if (open < 20) return false;
    for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) if (nodeAt[(j + dj) * CH + i + di]) return false;
    return true;
  };
  for (const a of extra) {
    const sameLand = (k: number) => district[k] > 0 && core.districts[district[k] - 1].region === a.region;
    let spot: [number, number] | null = null;
    const pieces: [number, number][] = [];
    if (a.kind === 'place') {
      // 17. a unique place: its piece in a small glade of its land, off the roads, haunts and camps (by water: a boat)
      const def = a.place!;
      const wet = (i: number, j: number) => {
        for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) if (inner(i + di, j + dj, 0) && isWet(tiles[(j + dj) * CH + i + di])) return true;
        return false;
      };
      const grove = (i: number, j: number) => c.nodes.some((n) => n.def.id === def.grove && Math.abs(n.x - x0 - i) <= 6 && Math.abs(n.y - y0 - j) <= 6);
      const ok = (strict: boolean) => (i: number, j: number, k: number) =>
        area[k] === 1 && (a.own ? reach[k] : byRoad[k]) === 1 && sameLand(k) && !inPocket(k) && !road2[k] && gladeOk(i, j, 1) && free(x0 + i, y0 + j, 5) && !haunt(x0 + i, y0 + j, 4) && !nearE(c.camps, x0 + i, y0 + j, 10) && standable(i, j, i, j, 1) && (!def.shore || wet(i, j)) && (!strict || !def.grove || grove(i, j));
      spot = spiral(a.x, a.y, 24, ok(true)) ?? (def.grove ? spiral(a.x, a.y, 24, ok(false)) : null);
      if (spot) {
        glade(spot[0], spot[1], 1);
        if (stand(spot[0], spot[1])) pieces.push([x0 + spot[0], y0 + spot[1]]);
        else spot = null;
      }
    } else if (a.kind === 'stair' || a.kind === 'calm') {
      // 18. the Hollow Stair's mouth (an open 5x5 glade: the stairwell and its two stones) or the calm hollow's heart
      spot = spiral(a.x, a.y, 24, (i, j, k) => area[k] === 1 && byRoad[k] === 1 && district[k] - 1 === a.d && !road2[k] && gladeOk(i, j, 2) && free(x0 + i, y0 + j, 6) && !haunt(x0 + i, y0 + j, 5) && !nearE(c.camps, x0 + i, y0 + j, 12));
      if (spot) glade(spot[0], spot[1], 2);
      if (spot && a.kind === 'calm') {
        // rare herbs round it: the family's herb a tier above the hollow's band (map2 §2.3 "rare herbs grow")
        const band = core.districts[a.d!].band;
        const tier = Math.min(4, tierOfBand(band[0]) + 1);
        const herb = NODE_DEFS.find((d) => d.skill === 'herbalism' && d.tier === tier);
        const r = stream(18);
        for (let n = 0, got = 0; herb && n < 200 && got < CALM_HERBS && c.nodes.length < 255; n++) {
          const i = spot[0] + r.int(-9, 9);
          const j = spot[1] + r.int(-9, 9);
          const k = j * CH + i;
          if (!inner(i, j) || area[k] !== 1 || district[k] - 1 !== a.d || !walk(k) || roadAt(k) || nodeAt[k] || (Math.abs(i - spot[0]) <= 2 && Math.abs(j - spot[1]) <= 2)) continue;
          nodeAt[k] = 1;
          c.nodes.push({ idx: id * 256 + c.nodes.length, def: herb, x: x0 + i, y: y0 + j, charges: r.int(herb.charges[0], herb.charges[1]), respawnAt: 0, users: 0 });
          got++;
        }
      }
    } else if (a.kind === 'lair' && a.level === undefined) {
      // 19. a world boss's lair: a wide clearing of its land, off the roads, where it wakes
      spot = spiral(a.x, a.y, 28, (i, j, k) => area[k] === 1 && byRoad[k] === 1 && sameLand(k) && !inPocket(k) && !road2[k] && gladeOk(i, j, 3) && free(x0 + i, y0 + j, 8) && !haunt(x0 + i, y0 + j, 5) && !nearE(c.camps, x0 + i, y0 + j, 12));
      if (spot) glade(spot[0], spot[1], 3);
    } else {
      // 18. a pocket's lair, 20. a crossing's guard: a camp (its land's family, at the pocket's band top or the guard's band)
      const inD = (k: number) => (a.d !== undefined ? district[k] - 1 === a.d : sameLand(k));
      spot = spiral(a.x, a.y, 24, (i, j, k) => inD(k) && campGround(i, j, k));
      if (spot) c.camps.push({ i: id * 256 + c.camps.length, x: x0 + spot[0], y: y0 + spot[1], zone: cc.kits[a.region].family, level: a.level!, region: a.region, key: a.id });
    }
    if (!spot) continue;
    const x = x0 + spot[0];
    const y = y0 + spot[1];
    c.sites.push({ id: a.id, kind: a.kind, x, y, region: a.region, ...(a.ref ? { ref: a.ref } : {}), ...(pieces.length ? { pieces } : {}) });
    used.push({ x, y });
  }

  // 21 (Quests Q4, no stream): the hidden things at the foot of their host place, on its glade's open ground
  for (const def of HIDDEN) {
    const host = c.sites.find((s) => s.kind === 'place' && s.id === def.host && s.pieces?.length);
    if (!host) continue;
    const spot = hiddenSpot(host.x, host.y, (x, y) => {
      const i = x - x0;
      const j = y - y0;
      const k = j * CH + i;
      return inner(i, j, RING + 1) && walk(k) && reach[k] === 1 && !roadAt(k) && !nodeAt[k] && district[k] > 0;
    });
    if (spot) c.sites.push({ id: def.id, kind: 'hidden', x: spot[0], y: spot[1], region: host.region, ref: def.host });
  }
}

/**
 * The verges: no haunt of a kind that attacks on sight (nor a nest of one) within VERGE tiles of a road, in the chunk or
 * out of it. Whoever keeps to the road meets the odd hunter who strayed, not each one on the way; a step off it is as
 * wild as ever. Run once everything stands (the haunts left out still kept the other pieces off their ground), so
 * nothing else of the map moves. Herds (aggro 0) and the regional elites stay.
 */
export function clearVerges(ctx: Pick<ContentCtx, 'c' | 'roads' | 'onRoad'>): void {
  const { c, roads, onRoad } = ctx;
  const byRoad = (x: number, y: number) => {
    for (let dy = -VERGE; dy <= VERGE; dy++)
      for (let dx = -VERGE; dx <= VERGE; dx++) {
        const i = x + dx - c.cx * CH;
        const j = y + dy - c.cy * CH;
        if (i >= 0 && j >= 0 && i < CH && j < CH ? roads[j * CH + i] : onRoad(x + dx, y + dy)) return true;
      }
    return false;
  };
  c.spawners = c.spawners.filter((s) => s.kind === 'elite' || s.def.aggro === 0 || !byRoad(s.x, s.y));
  c.spawners.forEach((s, n) => (s.idx = c.id * 256 + n));
}

/** FNV-1a over a chunk's content (spawners, warrens, camps, sites): goldens and determinism. */
export function contentHash(c: RealmChunk): string {
  let h = 0x811c9dc5;
  const add = (v: number) => {
    h = Math.imul(h ^ (v & 0xff), 16777619) >>> 0;
  };
  const num = (v: number) => {
    add(v);
    add(v >> 8);
    add(v >> 16);
  };
  const str = (s: string) => {
    for (const ch of s) add(ch.charCodeAt(0));
    add(0);
  };
  for (const s of c.spawners) {
    str(s.def.id);
    str(s.kind);
    num(s.idx);
    num(s.x);
    num(s.y);
    add(s.level);
    add(s.max);
  }
  for (const w of c.warrens) (num(w.i), num(w.x), num(w.y), add(w.tier));
  for (const cp of c.camps) (num(cp.i), num(cp.x), num(cp.y), add(cp.zone), add(cp.level));
  for (const s of c.sites) {
    str(s.id);
    str(s.kind);
    num(s.x);
    num(s.y);
    for (const [px, py] of s.pieces ?? []) (num(px), num(py));
  }
  return h.toString(16).padStart(8, '0');
}
