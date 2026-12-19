// Realm 2.0, Map 2.0 R1.3 (docs/design/map2.md §2.9, §2.11, §2.12, §4.1 "Chunk pass" steps 6+, §4.3, §9 stable ids):
// what stands and lives on a generation chunk's ground, after R1.2's terrain (chunk.ts steps 1-5) and gathering nodes
// (step 6, whose rates are REALM2_DENSITY.nodes here). Every step runs on the chunk's own stream (`RNG(hash(seed,
// chunk, step))`) or on no stream at all, after the steps before it, 2+ tiles inside the chunk's border (the border
// rule: the ring is steps 1-4 alone), on ground step 5 reached from a border portal or a road:
//  7. hub stations: the stamp's house blocks become the hub's stations (forge, hearth, factor...), each with its door;
//     the yard keeps the props (board, watchfire, well, ferry, field...). Placeholder buildings, no new tiles;
//  8. authored sites: band signposts by the forks and crossings of the route graph, the beacon sites of the Beacon Line
//     (a brazier), the threshold and crossing works at their crossings; ids are their authored ids;
//  9. landmarks per land (map2 §2.11): a stone ring, 2-4 ruin fields, 3-6 cairns at anchors the realm picks once for
//     the whole land (spread apart, off hubs and pockets), ids `<land>_<kind>_<n>`;
// 10. crags: fieldstone in the Brindle Vale, fenslate in the Mirefen (more gathering nodes, appended to step 6's);
// 11. warrens (trapping), tier by the district's band;
// 12. monster camps, a little above the ground around them;
// 13. spawners: the family's kinds by level (levelOffset against the level above the land's band floor, as map2 §4.3
//     says), a level that wanders through the district's band; a share of the land's signature monster where its band
//     fits (map2 §2.12);
// 14. nests: the family's nesting kinds; 15. hurlers on roomy ground (ash and snow lands);
// 16. the regional elites: one per land that has one, at an anchor in its deepest district.
// Densities per 100 walkable tiles follow the solo world's per tier (REALM2_DENSITY, measured on the solo seed;
// tests/realm2content.test.ts compares them live); nodes x1.5 in the frontier lands (past the Beacon Line at launch);
// the sealed land has terrain only. A solid piece (a crag, a standing stone, a pillar, a cairn, a brazier) only goes
// down where all 8 tiles round it are open, so it never cuts a path.
// Stable ids (map2 §9): nodes, spawners, warrens and camps `chunkId * 256 + n` in their own lists (later steps append);
// sites by authored or per-land ids.
// Exact maths only (no sin, cos, hypot, pow, exp, log, round: the scan in tests/realm2chunk.test.ts covers this file).
// This module imports only types from chunk.ts: chunk.ts calls `placeContent` with what it needs.
import { RNG } from '../../core/rng';
import { NODE_DEFS, type GatherNodeDef } from '../../data/items';
import { HURLER_HAUNTS, MONSTERS, NESTS, REALM2_MONSTERS, ZONES, type MonsterDef, type NestDef } from '../../data/monsters';
import { REALM2_BEACONS, REALM2_REGIONS, REALM2_WORKS, type RegionId } from '../../data/realm2';
import { T, type Camp, type Spawner } from '../world';
import { geoMix } from './geo';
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
/** Share of a land's ordinary spawners, where its signature monster's band fits, that are the signature kind. */
export const SIGNATURE_SHARE = 0.3;
/** Of a herb in a land a tier below its family's own herb, the share that is that herb (map2 §2.9: one tier early). */
export const EARLY_HERB = 0.1;

export type SiteKind = 'station' | 'prop' | 'donation' | 'signpost' | 'beacon' | 'threshold' | 'work' | 'ring' | 'ruin' | 'cairn';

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
  kind: 'station' | 'prop' | 'donation';
  hub: string;
  ref: string;
  x: number;
  y: number;
  region: number;
  rect?: [number, number, number, number];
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
function stationsOf(plan: RealmPlan, cc: ContentCore, tileAt: (x: number, y: number) => BaseTile): StationPlan[][] {
  if (cc.stations) return cc.stations;
  const out: StationPlan[][] = [];
  for (let k = 0; k < 32 * 32; k++) out.push([]);
  plan.core.hubs.forEach((_, hi) => {
    for (const s of hubStations(plan, hi, tileAt)) bucket(out, s);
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
  return [...cc.sites.flat().map((a) => ({ id: a.id, kind: a.kind, x: a.x, y: a.y, region: a.region })), ...cc.elites.flat().map((e) => ({ id: e.def.id, kind: 'elite' as const, x: e.x, y: e.y, region: e.region }))];
}

/** Props that stand in a hub's yard rather than in a house. */
const PROPS = new Set(['board', 'watchfire', 'well', 'ferry', 'jetty', 'field', 'croft']);

/** A hub stamp's geometry, as chunk.ts step 3 lays it (house cells of `cell` tiles round a yard of radius innerR). */
function stampGeometry(kind: string): { wallR: number; innerR: number; cell: number } {
  const capital = kind === 'capital';
  const small = kind === 'outpost';
  return { wallR: capital ? 34 : small ? 9 : 12, innerR: capital ? 9 : small ? 4 : 5, cell: capital ? 8 : 6 };
}

const walkTile = (b: BaseTile) => {
  const t = b.tile;
  return t !== T.WATER && t !== T.DEEP && t !== T.WALL && t !== T.LAVA && !SOLID_DECOR[b.decor];
};
/** Solid decor codes (chunk.ts DECOR_KINDS: tree, pine, rock, deadtree, snowpine). */
const SOLID_DECOR = [false, true, true, false, true, false, true, true, false, false];

/** Station layout of one hub: its house blocks (checked tile by tile) take its stations, the yard its props. */
function hubStations(plan: RealmPlan, hi: number, tileAt: (x: number, y: number) => BaseTile): StationPlan[] {
  const h = plan.core.hubs[hi];
  const g = stampGeometry(h.kind);
  const hseed = geoMix(plan.seed, 7700 + hi);
  const cells: { cx: number; cy: number; mr: number }[] = [];
  const c0 = Math.floor((1024 - g.wallR) / g.cell);
  const c1 = Math.floor((1024 + g.wallR) / g.cell);
  for (let cy = c0; cy <= c1; cy++)
    for (let cx = c0; cx <= c1; cx++) {
      const mx = cx * g.cell + g.cell / 2 - 1024;
      const my = cy * g.cell + g.cell / 2 - 1024;
      const mr = Math.sqrt(mx * mx + my * my);
      if (mr <= g.innerR || mr >= g.wallR - 3 || geoMix(hseed, cx * 4099 + cy) / 4294967296 >= 0.62) continue;
      cells.push({ cx, cy, mr });
    }
  cells.sort((a, b) => a.mr - b.mr || a.cy - b.cy || a.cx - b.cx);
  const houses: { rect: [number, number, number, number]; door: [number, number] }[] = [];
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
  }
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
  let hn = 0;
  let yn = 0;
  for (const s of services) {
    const prop = PROPS.has(s);
    const kind: StationPlan['kind'] = s === 'donation' ? 'donation' : prop ? 'prop' : 'station';
    const id = s === 'donation' ? h.donation! : `${h.id}_${s}`;
    if (!prop && s !== 'donation' && hn < houses.length) {
      const hs = houses[hn++];
      out.push({ id, kind, hub: h.id, ref: s, x: hs.door[0], y: hs.door[1], region: h.region, rect: hs.rect });
    } else if (yn < yard.length) {
      const [x, y] = yard[yn++];
      out.push({ id, kind: kind === 'station' ? 'prop' : kind, hub: h.id, ref: s, x, y, region: h.region });
    }
  }
  return out;
}

function contentCore(plan: RealmPlan): ContentCore {
  const hit = CORES.get(plan.core);
  if (hit) return hit;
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
      signature: REALM2_MONSTERS.find((m) => m.region === r.id && !m.regional),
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
  // 9. landmark anchors: a coarse grid of dry ground in each land (not a pocket, off the hubs, well inside a chunk)
  const pts: { x: number; y: number; d: number; h: number }[][] = REALM2_REGIONS.map(() => []);
  for (let y = 8; y < 2048; y += 16)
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
    // 16. the land's regional elite: in its deepest district (not a pocket), at the grid point nearest that district's centre
    const elite = REALM2_MONSTERS.find((m) => m.region === r.id && m.regional);
    if (!elite) return;
    let best = -1;
    for (const di of core.regions[ri].districts) {
      const d = core.districts[di];
      if (d.pocket) continue;
      if (best < 0 || d.band[1] > core.districts[best].band[1] || (d.band[1] === core.districts[best].band[1] && d.order > core.districts[best].order)) best = di;
    }
    if (best < 0) return;
    const [ccx, ccy] = core.districts[best].centre;
    let pick: { x: number; y: number } | null = null;
    let bd = Infinity;
    for (const p of pts[ri]) {
      if (p.d !== best) continue;
      const dd = (p.x - ccx) * (p.x - ccx) + (p.y - ccy) * (p.y - ccy);
      if (dd < bd) ((bd = dd), (pick = p));
    }
    if (pick) bucket(elites, { def: elite, x: pick.x, y: pick.y, region: ri });
  });
  const out: ContentCore = { sites, stations: null, elites, kits, dTier, hubs };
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
  for (const s of stationsOf(plan, cc, ctx.tileAt)[id]) {
    c.sites.push({ id: s.id, kind: s.kind, x: s.x, y: s.y, region: s.region, ref: s.ref, hub: s.hub, ...(s.rect ? { rect: s.rect } : {}) });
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
  layer(stream(12), dens('camps'), (i, j, k) => !safe[k] && inner(i, j, 8) && !road2[k] && roomy(i, j, 2, 20), (i, j, k) => {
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
  layer(stream(13), dens('spawners'), wild, (i, j, k, r) => {
    const x = x0 + i;
    const y = y0 + j;
    if (roadAt(k) || nodeAt[k] || nearHub(x, y, 6) || haunt(x, y, 5) || !free(x, y, 4) || nearE(c.camps, x, y, 8)) return false;
    const kit = kitOf(k);
    const level = spawnLevel(k, x, y, r);
    const rel = level - kit.lo;
    const fit = kit.kinds.filter((m) => m.levelOffset <= rel + 1);
    let def = fit.length ? fit[Math.max(0, fit.length - 1 - (r.chance(0.35) ? 1 : 0))] : kit.kinds[0];
    let kind: SpawnerKind = 'common';
    const sig = kit.signature;
    const sigRoll = r.next();
    // (never in a district that opens below its band: the start districts round a hub keep today's kinds)
    if (sig && sig.band && bandOf(k)[0] >= sig.band[0] && level <= sig.band[1] && sigRoll < SIGNATURE_SHARE) {
      def = sig;
      kind = 'signature';
    }
    if (!def) return false;
    const max = def.aggro === 0 ? 3 : r.int(1, 3);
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
  layer(stream(14), dens('nests'), nestSpot, (i, j, k, r) => {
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
  layer(stream(15), (k) => (live(k) && kitOf(k).hurler ? REALM2_DENSITY.hurlers[tierOf(k)] : 0), (i, j, k) => !safe[k] && !road2[k] && inner(i, j, 5) && roomy(i, j, 3, 49), (i, j, k, r) => {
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
    });
  }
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
