import { RNG, fbm, hash2 } from '../core/rng';
import { NODE_DEFS, type GatherNodeDef } from '../data/items';
import { HURLER_HAUNTS, MONSTERS, NESTS, ZONES, type MonsterDef, type NestDef } from '../data/monsters';
import type { StationId } from '../data/recipes';
import { TRAP_TIERS } from '../data/trapping';
import { HIDDEN, PLACES, hiddenSpot, placeZone, type PlaceKind } from '../data/places';
import { CROFT_NAME, STRUCTS } from '../data/homestead';
import { OUTPOST_ID, SCORCH_HOUSES, SCORCH_ID } from '../data/outpost';
import { SOLO_WALKS, WALK_ROOM } from '../data/firstwalks';
import { clearWalks } from './firstwalks';
import type { Band, GameWorld } from './worldlike';

export const MAP_W = 200;
export const MAP_H = 200;
export const TOWN_X = 100;
/** Tiles a grove place (world gen step 28) keeps off the roads and bridges. */
const GROVE_ROAD = 4;
export const TOWN_Y = 100;
export const TOWN_R = 11;

export const enum T {
  GRASS = 0,
  ROAD = 1,
  WATER = 2,
  DEEP = 3,
  SAND = 4,
  SWAMP = 5,
  ASH = 6,
  SNOW = 7,
  FLOOR = 8,
  WALL = 9,
  BRIDGE = 10,
  DARKGRASS = 11,
  ICE = 12,
  LAVA = 13,
}

export interface GatherNode {
  idx: number;
  def: GatherNodeDef;
  x: number;
  y: number;
  charges: number;
  respawnAt: number; // world time when it refills, 0 if available
  /** Who is currently working it (player id = 'player' or agent id). */
  users: number;
  /** A water off the beaten way (world gen step 32): the adventurers and the caravans do not know it, the player may find it. */
  quiet?: true;
}

export interface Spawner {
  idx: number;
  def: MonsterDef;
  x: number;
  y: number;
  level: number;
  max: number;
  alive: number;
  nextAt: number;
  /** Seconds before a slain monster of it comes back (a Realm 2.0 regional elite, map2 §2.12 "~30 min"); default 20-45. */
  respawn?: number;
}

/** A landmark site: its centre tile (open ground) and its zone. */
export interface LandmarkSite {
  x: number;
  y: number;
  z: number;
  /** Realm 2.0: the site's own id (a land's `A_ruin_2`): saves key a ruin's search by it, not by its index. */
  key?: string;
}

/** A place (places.ts): a small spot with a story; `id` is its content id (data/places.ts). */
export interface PlaceSite {
  id: string;
  x: number;
  y: number;
  /**
   * Realm 2.0 (R1.9): a repeated site of the big map standing as a place (id `realm.<site id>`): the solo place it looks
   * and acts like (a land's cairn as the Wayfarer's Cairn, a beacon site as the Old Beacon's brazier), its own name.
   */
  as?: string;
  name?: string;
  /** Realm 2.0: a realm prop whose mechanics are the realm's (a beacon site, a threshold or crossing work): a click shows its state. */
  realm?: 'beacon' | 'threshold' | 'work';
}

/**
 * Quests Q4: a hidden thing (data/places.ts HIDDEN) by its host place's piece: it stands on no tile (the ground stays
 * open), and only a player whose quest step searches for it sees it (game/places.ts hiddenSought).
 */
export interface HiddenSite {
  id: string;
  x: number;
  y: number;
  /** The place it lies by (none on a Hollow Stair floor: Quests Q9, data/places.ts DELVE_HIDDEN). */
  host?: string;
}

/** A monster camp site (see camps.ts): a small group and a leader holding a patch of wild ground. */
export interface Camp {
  i: number;
  x: number;
  y: number;
  zone: number;
  level: number;
}

/** A warren in the wilds where a snare can be set (Trapping). Tier = the zone it sits in. */
export interface Warren {
  i: number;
  x: number;
  y: number;
  tier: number;
}

export interface Station {
  id: StationId | 'market' | 'vendor' | 'board' | 'portal' | 'vault' | 'contracts' | 'runestone' | 'field' | 'guildhall' | 'homestead' | 'house' | ScorchStationId;
  name: string;
  x: number; // tile coords of the interaction point
  y: number;
  w: number;
  h: number;
  bx: number; // building origin
  by: number;
  /** Set on the buildings of an outpost out in the wilds (outpost.ts): same kind of station, its own look. Scorchwell's
   * (Outpost 2, data/outpost.ts) are stations of their own (ScorchStationId). */
  site?: 'outpost' | 'scorchwell';
  /** In a planned town (worldlike.ts `towns`): the plot or prop it is. The renderer draws it from the plan, not as a house of its own. */
  plot?: string;
}

/** Scorchwell Redoubt's buildings (Outpost 2, data/outpost.ts SCORCH_HOUSES): content ids, never renamed. */
export type ScorchStationId = 'scorch_factor' | 'scorch_board' | 'scorch_qm' | 'scorch_well';

/**
 * The outpost (game/outpost.ts): a palisaded camp out in the Mirefen. (bx, by, w, h) is the palisade's rectangle, stakes
 * included; the gate is a gap in its south wall around (gx, gy); the watchfire burns at (fx, fy).
 */
export interface OutpostSite {
  id: string;
  bx: number;
  by: number;
  w: number;
  h: number;
  gx: number;
  gy: number;
  fx: number;
  fy: number;
}

/**
 * Thistledown Croft (game/homestead.ts): the player's homestead plot just outside town. (bx, by, w, h) is the fence's
 * rectangle; the gate is a gap in its south wall, CROFT_GATE tiles either side of (gx, gy). The structures' slots are
 * data/homestead.ts STRUCTS[].slot (relative to bx, by): always solid, whether built, staked out or overgrown.
 */
export interface CroftSite {
  bx: number;
  by: number;
  w: number;
  h: number;
  gx: number;
  gy: number;
}
export const CROFT_W = 9;
export const CROFT_H = 7;
/** Tiles of Greenwood kept all round the croft (no outer zone that close). */
export const CROFT_MARGIN = 10;
export const CROFT_GATE = 1;
/** The longest croft lane (tiles) from the gate to a road. */
export const CROFT_LANE_MAX = 40;

/** The outpost's palisade (stakes included) and the half-width of its gate (a 3-tile gap in the south wall). */
export const OUTPOST_W = 15;
export const OUTPOST_H = 11;
const OUTPOST_GATE = 1;
/** The longest spur of new road from the gate to a road out of town. */
const SPUR_MAX = 24;

/** An outpost's ground plan (World.placeOutpost): houses inside the walls relative to the palisade's corner. */
type StockadeLayout = { gx: number; gy: number; fx: number; fy: number; houses: { id: Station['id']; name: string; bx: number; by: number; w: number; h: number }[] };
type StockadeSpec = {
  id: string;
  site: 'outpost' | 'scorchwell';
  /** Tried in turn: the zones its ground may lie in, its centre's distance band from town, strict = no other zone's haunts near. */
  passes: readonly (readonly [readonly number[], number, number, boolean])[];
  houses: readonly { id: Station['id']; name: string; dx: number; dy: number; w: number; h: number }[];
  /** What burns in the yard at (fx, fy). */
  fire: 'watchfire' | 'firebowl';
  /** Stone-footed walls (STAKE_STONE) instead of the fen's willow stakes. */
  stone: boolean;
  /** Tiles kept between its walls and another outpost's. */
  apart: number;
  /** How many water or lava tiles of its ground (walls and the ring round them) it may cover over with ash (0: none). */
  fill: number;
  /** How many tiles of its ground may lie in a neighbouring zone (where the zones' edges wind; 0: none). */
  stray: number;
  /** Tiles (Chebyshev) kept between a place and its walls (6) or, past 6, its yard and its spur (the places stand that far off roads). */
  placeGap: number;
  /** The longest spur of new road from its gate to a road out of town. */
  spur: number;
};
/** Outpost 1 (step 16): Sallowmere Stockade, out in the Mirefen. */
const SALLOW_SPEC: StockadeSpec = {
  id: OUTPOST_ID,
  site: 'outpost',
  passes: [[[2], 48, 64, true], [[2], 48, 64, false], [[2, 3], 44, 74, false]],
  houses: [
    { id: 'market', name: "Factor's Post", dx: 1, dy: 1, w: 4, h: 3 },
    { id: 'vendor', name: "Sutler's Stall", dx: 6, dy: 1, w: 3, h: 2 },
    { id: 'hearth', name: 'Cookhouse', dx: 10, dy: 1, w: 3, h: 2 },
  ],
  fire: 'watchfire',
  stone: false,
  apart: 0,
  fill: 0,
  stray: 0,
  placeGap: 6,
  spur: SPUR_MAX,
};
/** Outpost 2 (step 26): Scorchwell Redoubt, out in the Ashen Reach (zone 3: 66-86 tiles out, warped). */
const SCORCH_SPEC: StockadeSpec = {
  id: SCORCH_ID,
  site: 'scorchwell',
  passes: [[[3], 70, 82, true], [[3], 68, 84, false], [[3], 66, 88, false]],
  houses: SCORCH_HOUSES,
  fire: 'firebowl',
  stone: true,
  apart: 24,
  fill: 40,
  stray: 60,
  placeGap: 13,
  // (the ash's roads are few: its spur may run longer)
  spur: 40,
};

export type Decor = {
  x: number;
  y: number;
  kind: 'tree' | 'pine' | 'bush' | 'rock' | 'reed' | 'deadtree' | 'snowpine' | 'flower' | 'crystal' | 'lamp' | 'banner' | 'signpost' | 'menhir' | 'pillar' | 'stake' | 'watchfire' | 'firebowl' | 'rag' | PlaceKind;
  /** A small per-piece variant (landmark stones and pillars come in a few shapes; see STAKE_* for the palisade). */
  v?: number;
};

/** A palisade stake's variant: bits 0-1 pick the logs' heights, STAKE_SIDE marks a wall running north-south, and the
 * two taller posts framing the gate are STAKE_POST_L / STAKE_POST_R. */
export const STAKE_SIDE = 4;
export const STAKE_POST_L = 8;
export const STAKE_POST_R = 9;
/** Added to a stake's variant on Scorchwell's wall (Outpost 2): dressed stone below, charred timber above. */
export const STAKE_STONE = 16;

/** The beginner nodes every world has right outside town (world gen step 6; nothing later moves them). */
const STARTER_NODES: [string, number, number][] = [
  ['tree_pine', TOWN_X - 15, TOWN_Y - 5],
  ['tree_pine', TOWN_X - 16, TOWN_Y + 3],
  ['tree_pine', TOWN_X + 15, TOWN_Y + 6],
  ['rock_copper', TOWN_X + 16, TOWN_Y - 4],
  ['rock_copper', TOWN_X + 5, TOWN_Y + 16],
  ['rock_copper', TOWN_X - 4, TOWN_Y - 16],
];

/** Generated worlds by seed (templates only, never handed out). */
const WORLD_CACHE = new Map<number, World>();

/** Monsters 5.2: a wild hurler's haunt is open ground this many tiles all round (World.placeOuterNests). */
export const HURLER_ROOM = 3;

/**
 * The solo map behind a game world (the solo world, a Hollow Stair floor), or null on a chunked realm (R1.5): the
 * features built on the solo map's flat arrays and fixed layout (caravan roads, road camps, the croft lane...) guard
 * with it.
 */
export function soloMap(w: GameWorld): World | null {
  return w instanceof World ? w : null;
}

/** Each zone's level band (WorldLike.bandAt), shared tuples so the lookup allocates nothing. */
const ZONE_BANDS: readonly Band[] = ZONES.map((z) => [z.minLevel, z.maxLevel] as const);

/** Today's solo world: the WorldLike reads below, the furniture lists of GameWorld, plus the flat arrays only solo
 * code uses (reached through `soloMap`). A chunked realm's GameWorld is realm/harness.ts. */
export class World implements GameWorld {
  tiles = new Uint8Array(MAP_W * MAP_H);
  solid = new Uint8Array(MAP_W * MAP_H);
  zone = new Uint8Array(MAP_W * MAP_H);
  reach = new Uint8Array(MAP_W * MAP_H);
  nodes: GatherNode[] = [];
  spawners: Spawner[] = [];
  stations: Station[] = [];
  decor: Decor[] = [];
  /** node index by tile for click lookup */
  nodeAt = new Map<number, GatherNode>();
  /** Trapping warrens and their lookup by tile. */
  warrens: Warren[] = [];
  warrenAt = new Map<number, Warren>();
  /** Monster camps (camps.ts); none in a Hollow Stair floor. */
  camps: Camp[] = [];
  /** Landmark sites (ruins.ts): the centres of the standing-stone rings and of the broken-pillar ruins. */
  rings: LandmarkSite[] = [];
  ruins: LandmarkSite[] = [];
  /** Places (places.ts): the Greenwood's near town, then the outer zones'; one per PLACES entry that found room. */
  places: PlaceSite[] = [];
  /** Quests Q4: hidden things by their host places (world gen step 29); not places, nobody but a quest sees them. */
  hidden: HiddenSite[] = [];
  /** The outpost out in the Mirefen (outpost.ts), or null when no ground suited it. */
  outpost: OutpostSite | null = null;
  /** Every outpost that found ground (world gen steps 16 and 26): Sallowmere (also `outpost`), then Scorchwell. */
  outposts: OutpostSite[] = [];
  /** Thistledown Croft, the player's homestead plot (homestead.ts), or null when no ground suited it. */
  croft: CroftSite | null = null;
  /** The croft lane (world gen step 23): its road tiles (indices): the way from the road to the gate, then its apron and verge. */
  croftLane: number[] = [];
  /** The later outposts' road (world gen step 26): Scorchwell's spur and its trodden yard (tile indices). Road camps
   * (roadcamps.ts) leave it out like the croft lane, so the realm's campsites stay where they were before it. */
  outpostRoads: number[] = [];

  constructor(public seed: number) {
    const tpl = WORLD_CACHE.get(seed);
    if (tpl) this.copyFrom(tpl);
    else {
      this.generate();
      // keep a pristine template: later worlds with the same seed copy it instead of regenerating (pure, deterministic)
      const t = Object.create(World.prototype) as World;
      t.seed = seed;
      t.copyFrom(this);
      WORLD_CACHE.set(seed, t);
    }
  }

  /** Deep-copy everything generation produced; nodes and spawners carry runtime state, so each world owns its own. */
  private copyFrom(o: World) {
    this.tiles = o.tiles.slice();
    this.solid = o.solid.slice();
    this.zone = o.zone.slice();
    this.reach = o.reach.slice();
    this.nodes = o.nodes.map((n) => ({ ...n }));
    this.nodeAt = new Map();
    const byNode = new Map(o.nodes.map((n, i) => [n, this.nodes[i]]));
    for (const [k, n] of o.nodeAt) this.nodeAt.set(k, byNode.get(n) ?? { ...n });
    this.spawners = o.spawners.map((sp) => ({ ...sp }));
    this.stations = o.stations.map((st) => ({ ...st }));
    this.decor = o.decor.map((d) => ({ ...d }));
    this.warrens = o.warrens.map((w) => ({ ...w }));
    const byWarren = new Map(o.warrens.map((w, i) => [w, this.warrens[i]]));
    this.warrenAt = new Map();
    for (const [k, w] of o.warrenAt) this.warrenAt.set(k, byWarren.get(w) ?? { ...w });
    this.camps = (o.camps ?? []).map((c) => ({ ...c }));
    this.rings = (o.rings ?? []).map((c) => ({ ...c }));
    this.ruins = (o.ruins ?? []).map((c) => ({ ...c }));
    this.places = (o.places ?? []).map((c) => ({ ...c }));
    this.hidden = (o.hidden ?? []).map((c) => ({ ...c }));
    this.outposts = (o.outposts ?? []).map((c) => ({ ...c }));
    this.outpost = o.outpost ? (this.outposts.find((c) => c.id === o.outpost!.id) ?? { ...o.outpost }) : null;
    this.croft = o.croft ? { ...o.croft } : null;
    this.croftLane = (o.croftLane ?? []).slice();
    this.outpostRoads = (o.outpostRoads ?? []).slice();
  }

  get mapW() {
    return MAP_W;
  }
  get mapH() {
    return MAP_H;
  }
  idx(x: number, y: number) {
    return y * MAP_W + x;
  }
  inBounds(x: number, y: number) {
    return x >= 0 && y >= 0 && x < MAP_W && y < MAP_H;
  }
  tile(x: number, y: number): T {
    return this.inBounds(x, y) ? (this.tiles[this.idx(x, y)] as T) : T.DEEP;
  }
  walkable(x: number, y: number): boolean {
    if (!this.inBounds(x, y)) return false;
    const i = this.idx(x, y);
    if (this.solid[i]) return false;
    const t = this.tiles[i];
    return t !== T.WATER && t !== T.DEEP && t !== T.WALL && t !== T.LAVA;
  }
  zoneAt(x: number, y: number): number {
    x = Math.floor(x);
    y = Math.floor(y);
    return this.inBounds(x, y) ? this.zone[this.idx(x, y)] : 4;
  }
  /** Solo: the zone's level range (the zones are the bands). */
  bandAt(x: number, y: number): Band {
    return ZONE_BANDS[this.zoneAt(x, y)];
  }
  /** Solo: the zone (the zones are the regions). */
  regionAt(x: number, y: number): number {
    return this.zoneAt(x, y);
  }
  nodeOn(x: number, y: number): GatherNode | undefined {
    return this.inBounds(x, y) ? this.nodeAt.get(this.idx(x, y)) : undefined;
  }
  nodesIn(x0: number, y0: number, x1: number, y1: number): GatherNode[] {
    return this.nodes.filter((n) => n.x >= x0 && n.x < x1 && n.y >= y0 && n.y < y1);
  }
  spawnersIn(x0: number, y0: number, x1: number, y1: number): Spawner[] {
    return this.spawners.filter((s) => s.x >= x0 && s.x < x1 && s.y >= y0 && s.y < y1);
  }
  inTown(x: number, y: number): boolean {
    return Math.abs(x - TOWN_X) <= TOWN_R && Math.abs(y - TOWN_Y) <= TOWN_R;
  }
  /** Inside the outpost's palisade (its stakes and gate included)? Floors below ground have none. */
  inOutpost(x: number, y: number): boolean {
    const o = this.outpost;
    return !!o && x >= o.bx && x < o.bx + o.w && y >= o.by && y < o.by + o.h;
  }
  /** Inside Thistledown Croft's fence (the fence included)? Floors below ground have none. */
  inCroft(x: number, y: number): boolean {
    const c = this.croft;
    return !!c && x >= c.bx && x < c.bx + c.w && y >= c.by && y < c.by + c.h;
  }
  /** The outpost (any of them: Sallowmere, Scorchwell) whose walls (x, y) is inside, or null. Floors below ground have none. */
  outpostAt(x: number, y: number): OutpostSite | null {
    // (a Hollow Stair floor has none)
    for (const o of this.outposts ?? []) if (x >= o.bx && x < o.bx + o.w && y >= o.by && y < o.by + o.h) return o;
    return null;
  }
  /** Ground no monster fights on: the town, the outposts and the croft (they break off a chase there). */
  safeAt(x: number, y: number): boolean {
    return this.inTown(x, y) || this.inOutpost(x, y) || this.inCroft(x, y) || !!this.outpostAt(x, y);
  }
  /** Level that a location "feels" like: used for spawns and AI. */
  dangerAt(x: number, y: number): number {
    const z = ZONES[this.zoneAt(x, y)];
    const d = Math.hypot(x - TOWN_X, y - TOWN_Y);
    const t = Math.min(1, Math.max(0, (d - 12) / 90));
    return Math.round(z.minLevel + (z.maxLevel - z.minLevel) * ((t * 4) % 1));
  }

  private generate() {
    const r = new RNG(this.seed);
    const S = this.seed;
    // 1. zones + base terrain
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        const i = this.idx(x, y);
        const dx = x - TOWN_X;
        const dy = y - TOWN_Y;
        const warp = (fbm(x / 22, y / 22, S + 7, 3) - 0.5) * 22;
        const d = Math.hypot(dx, dy) + warp;
        let z = d < 16 ? 1 : d < 44 ? 1 : d < 66 ? 2 : d < 86 ? 3 : 4;
        if (this.inTownRect(x, y)) z = 0;
        this.zone[i] = z;
        const n = fbm(x / 9, y / 9, S + 13, 4);
        let t: T;
        switch (z) {
          case 0:
            t = T.FLOOR;
            break;
          case 1:
            t = n > 0.58 ? T.DARKGRASS : T.GRASS;
            break;
          case 2:
            t = n > 0.55 ? T.SWAMP : n < 0.33 ? T.DARKGRASS : T.SWAMP;
            break;
          case 3:
            t = T.ASH;
            break;
          default:
            t = n > 0.62 ? T.ICE : T.SNOW;
        }
        // water bodies
        const w = fbm(x / 14, y / 14, S + 99, 4);
        if (z !== 0 && w < 0.3) t = w < 0.24 ? T.DEEP : T.WATER;
        else if (z !== 0 && w < 0.325 && z !== 4 && z !== 3) t = T.SAND;
        if (z === 3 && fbm(x / 6, y / 6, S + 55, 3) > 0.74) t = T.LAVA;
        if (z === 4 && t === T.WATER) t = T.ICE;
        this.tiles[i] = t;
        // map edge
        if (x < 2 || y < 2 || x >= MAP_W - 2 || y >= MAP_H - 2) this.tiles[i] = T.DEEP;
      }
    }
    // 2. roads in 8 directions out of town (wobbly)
    const dirs = 8;
    for (let k = 0; k < dirs; k++) {
      const a = (k / dirs) * Math.PI * 2 + r.range(-0.15, 0.15);
      let x = TOWN_X;
      let y = TOWN_Y;
      let ang = a;
      const len = k % 2 === 0 ? 95 : r.int(45, 80);
      for (let s = 0; s < len; s++) {
        ang += (hash2(k, s, S) - 0.5) * 0.25;
        ang = a + Math.max(-0.5, Math.min(0.5, ang - a));
        x += Math.cos(ang);
        y += Math.sin(ang);
        for (let oy = 0; oy <= 1; oy++)
          for (let ox = 0; ox <= 1; ox++) {
            const tx = Math.round(x) + ox;
            const ty = Math.round(y) + oy;
            if (!this.inBounds(tx, ty) || tx < 3 || ty < 3 || tx > MAP_W - 4 || ty > MAP_H - 4) continue;
            const i = this.idx(tx, ty);
            if (this.zone[i] === 0) continue;
            const t = this.tiles[i];
            this.tiles[i] = t === T.WATER || t === T.DEEP || t === T.LAVA ? T.BRIDGE : T.ROAD;
          }
      }
    }
    // 3. town
    this.buildTown();
    // 4. decor obstacles
    for (let y = 3; y < MAP_H - 3; y++) {
      for (let x = 3; x < MAP_W - 3; x++) {
        const i = this.idx(x, y);
        const t = this.tiles[i];
        if (this.zone[i] === 0 || t === T.ROAD || t === T.BRIDGE) continue;
        if (!this.walkable(x, y)) continue;
        if (Math.hypot(x - TOWN_X, y - TOWN_Y) < TOWN_R + 4) continue;
        const dens = fbm(x / 7, y / 7, S + 300, 3);
        const h = hash2(x, y, S + 5);
        const z = this.zone[i];
        if (dens > 0.6 && h < 0.35) {
          const kind: Decor['kind'] = z === 1 ? (h < 0.18 ? 'tree' : 'pine') : z === 2 ? (h < 0.2 ? 'deadtree' : 'reed') : z === 3 ? (h < 0.2 ? 'rock' : 'deadtree') : h < 0.2 ? 'snowpine' : 'rock';
          this.decor.push({ x, y, kind });
          if (kind !== 'reed') this.solid[i] = 1;
        } else if (h > 0.985) {
          const kind: Decor['kind'] = z === 1 ? 'flower' : z === 2 ? 'reed' : z === 3 ? 'crystal' : 'crystal';
          this.decor.push({ x, y, kind });
        } else if (z === 1 && h > 0.96) this.decor.push({ x, y, kind: 'bush' });
      }
    }
    // 5. reachability
    this.floodReach();
    // 6. gather nodes
    this.placeNodes(r);
    // 7. spawners
    this.placeSpawners(r);
    // 8. herb patches (own RNG stream so the rest of the world stays as it was)
    this.placeHerbs(new RNG((this.seed ^ 0x4e7b51) >>> 0));
    // 9. the Tilled Field (cultivation), on open ground just outside the walls
    this.placeField();
    // 10. trapping warrens (own RNG stream, placed last so nothing above moves)
    this.placeWarrens(new RNG((this.seed ^ 0x7a3c91) >>> 0));
    // 11. the Guild Hall, on open ground just outside the walls (placed last: nothing above moves)
    this.placeGuildHall();
    // 12. monster camps (own RNG stream, placed last so nothing above moves)
    this.placeCamps(new RNG((this.seed ^ 0x5c4a7e) >>> 0));
    // 13. landmarks: signposts at road forks, standing-stone circles, ruined pillars (placed last, open ground only)
    this.placeLandmarks(new RNG((this.seed ^ 0x2b9e13) >>> 0));
    // 14. places: four in the Greenwood near town (a lookout, a cairn, a hollow stump, a den), then the outer zones'
    // landmarks (a drowned shrine and a skiff, a banked forge, a sleeper in the snow and his pages); own stream
    this.placePlaces(new RNG((this.seed ^ 0x61d0c5) >>> 0));
    // 15. the Trophy Lodge (talismanry), on open ground just outside the west gate (placed last: nothing above moves)
    this.placeLodge();
    // 16. the outpost: a palisaded camp out in the Mirefen, a short spur off a road from town (no RNG; placed last)
    this.placeOutpost();
    // 17. Thistledown Croft, the player's homestead plot, on open ground just outside the walls (no RNG; placed last)
    this.placeCroft();
    // 18. the Tannery (leatherwork), outside the north wall, by water if it can (no RNG; placed last: nothing above moves)
    this.placeTannery();
    // 19. Monsters 6: the haunts of the Greenwood's nesting kinds (own RNG stream, placed last: nothing above moves)
    this.placeNests(new RNG((this.seed ^ 0x6e57a1) >>> 0));
    // 20. First hours 4: the late landmarks (the Old Beacon, the Windharp), on their own stream, placed last: nothing
    // above moves, and they keep clear of all of it (the road campsites, the stockade, the croft, the haunts)
    this.placeLatePlaces(new RNG((this.seed ^ 0x4f3b2d) >>> 0));
    // 21. Monsters 7: the haunts of the outer zones' nesting kinds (own RNG stream, placed last: nothing above moves)
    this.placeOuterNests(new RNG((this.seed ^ 0x3d71c9) >>> 0));
    // 22. First hours 5: the last landmarks (the Stilt Lantern), by step 20's rules on their own stream: nothing moves
    this.placeLatePlaces(new RNG((this.seed ^ 0x2e9a57) >>> 0), true);
    // 23. Adventurers × map 6: the croft lane, a trodden way from the croft's gate to the nearest road out of town
    // (no RNG; placed last: it only repaints open ground, so nothing above moves and no path changes)
    this.placeCroftLane();
    // 24. Monsters 5.2: lone hurlers out in the open wilds, by step 21's rules on their own stream (placed last:
    // nothing above moves, no tile changes)
    this.placeOuterNests(new RNG((this.seed ^ 0x7b1e55) >>> 0), HURLER_HAUNTS, (m) => m.behavior === 'hurl');
    // 25. Stonewright: crags in the Greenwood (fieldstone) and the Mirefen (fenslate), own RNG stream, placed last:
    // nothing above moves, and each solid crag keeps every path linked
    this.placeCrags(new RNG((this.seed ^ 0x5a17c3) >>> 0));
    // 26. Outpost 2: Scorchwell Redoubt, a walled camp out in the Ashen Reach at the end of its own road spur, by step
    // 16's rules (no RNG; placed last: nothing above moves but the few haunts at its walls, which step a little off)
    this.placeOutpost(SCORCH_SPEC);
    // 27. Stonewright 2: the Mason's Yard, on open ground just outside the east gate, by the Trophy Lodge's rules (no
    // RNG; placed last: nothing above moves)
    // (the east is thick with haunts: the yard settles for less room from them before it settles for another side)
    const yard = (haunt: number, maxD = 12) => this.placeHouseOut('yard', "Mason's Yard", TOWN_X + TOWN_R + 5, TOWN_Y - 7, haunt, maxD, 6);
    if (!yard(3) && !yard(2) && !yard(1) && !yard(2, 24) && !yard(1, 24)) yard(1, Infinity);
    // 28. First hours 6: the grove places (the Bee Tree), by what grows around them rather than by distance from town,
    // with the late places' clearances, on their own stream (placed last: nothing above moves)
    this.placeGrovePlaces(new RNG((this.seed ^ 0x6b33e1) >>> 0));
    // 29. Quests Q4: the hidden things (the Sunk Chest), each at the foot of its host place (no RNG; placed last: it
    // stands on no tile, so nothing above moves, no path changes, and nothing that walks the places meets it)
    this.placeHidden();
    // 30. The Keeping Pool: the later grove places, by step 28's rules on their own stream (last: nothing above moves)
    this.placeGrovePlaces(new RNG((this.seed ^ 0x1d94b7) >>> 0), 30);
    // 31. The first walks: what hunts keeps off the foot of the three places the first goals name, and red rags stand
    // where the open ground ends (no RNG; placed last: only a few haunts and one camp move, each with its number)
    this.settleWalks();
    // 32. The quiet run: a Trout Run by the road over the Mirefen's lake, where the dice of step 6 left the map without
    // one (own RNG stream, placed last: one node on a water tile, so nothing above moves)
    this.placeQuietRun(new RNG((this.seed ^ 0x72a0e5) >>> 0));
  }

  /**
   * Step 32. The spot is chosen by hand for the live map, not searched for: whoever fishes stands still, and at the
   * nearer waters what follows them along the road and the haunts by the bank wear them down; here they are left alone.
   */
  private placeQuietRun(r: RNG) {
    const def = NODE_DEFS.find((n) => n.id === 'fish_trout')!;
    const [x, y] = [39, 93];
    if (this.nodes.some((n) => n.def === def || Math.hypot(n.x - x, n.y - y) < 3)) return;
    if (this.zoneAt(x, y) !== def.tier || this.tile(x, y) !== T.WATER || !this.hasReachableNeighbor(x, y)) return;
    const node: GatherNode = { idx: this.nodes.length, def, x, y, charges: r.int(def.charges[0], def.charges[1]), respawnAt: 0, users: 0, quiet: true };
    this.nodes.push(node);
    this.nodeAt.set(this.idx(x, y), node);
  }

  /**
   * Step 29: each hidden thing on the first open tile round its host's piece (HIDDEN_AT): walkable, reached from town,
   * in the host's zone, off the roads, nodes, warrens, stations and walls. No host or no room: it is simply absent.
   */
  private placeHidden() {
    for (const def of HIDDEN) {
      const host = this.places.find((p) => p.id === def.host);
      if (!host) continue;
      const z = this.zoneAt(host.x, host.y);
      const spot = hiddenSpot(host.x, host.y, (x, y) => {
        if (!this.inBounds(x, y) || !this.walkable(x, y)) return false;
        const i = this.idx(x, y);
        const t = this.tiles[i];
        if (!this.reach[i] || this.zone[i] !== z || t === T.ROAD || t === T.BRIDGE || this.nodeAt.has(i) || this.warrenAt.has(i)) return false;
        if (this.inTown(x, y) || this.inOutpost(x, y) || this.inCroft(x, y) || this.outpostAt(x, y)) return false;
        return !this.stations.some((s) => x >= s.bx && x < s.bx + s.w && y >= s.by && y <= s.by + s.h);
      });
      if (spot) this.hidden.push({ id: def.id, x: spot[0], y: spot[1], host: def.host });
    }
  }

  /** A road or bridge tile within `r` (Chebyshev) of (x, y)? Crags keep off the roadsides, where the campsites are. */
  private nearRoad(x: number, y: number, r: number) {
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const t = this.tile(x + dx, y + dy);
        if (t === T.ROAD || t === T.BRIDGE) return true;
      }
    return false;
  }

  /** Stonewright crags: open, reachable ground of their zone, clear of what stands there; never cut a path. */
  private placeCrags(r: RNG) {
    const want = [0, 16, 14];
    for (let z = 1; z <= 2; z++) {
      const def = NODE_DEFS.find((n) => n.skill === 'stonewright' && n.tier === z);
      if (!def) continue;
      let placed = 0;
      for (let k = 0; k < 12000 && placed < want[z]; k++) {
        const x = r.int(6, MAP_W - 7);
        const y = r.int(6, MAP_H - 7);
        if (!this.placeOk(x, y, z) || this.inCroft(x, y)) continue;
        if (this.places.some((pl) => Math.abs(pl.x - x) <= 3 && Math.abs(pl.y - y) <= 3)) continue;
        if ([...this.rings, ...this.ruins].some((o) => Math.abs(o.x - x) <= 3 && Math.abs(o.y - y) <= 3)) continue;
        // and off the haunts' open ground (a hurler's lane keeps its room to step out)
        if (this.spawners.some((sp) => sp.def.behavior === 'hurl' && Math.abs(sp.x - x) <= HURLER_ROOM + 1 && Math.abs(sp.y - y) <= HURLER_ROOM + 1)) continue;
        if (this.nearRoad(x, y, 5) || !this.keepsLinked(x, y)) continue;
        const i = this.idx(x, y);
        this.decor = this.decor.filter((d) => !(d.x === x && d.y === y));
        const node: GatherNode = { idx: this.nodes.length, def, x, y, charges: r.int(def.charges[0], def.charges[1]), respawnAt: 0, users: 0 };
        this.nodes.push(node);
        this.nodeAt.set(i, node);
        this.solid[i] = 1;
        placed++;
      }
    }
  }

  /**
   * The croft lane: a way (4-steps, at most CROFT_LANE_MAX) from just outside Thistledown Croft's gate to the roads
   * (or the town's gate), joining them where the whole walk from the town square is shortest, over open, reachable ground of the wilds (no water, bridge, ice, node, haunt, signpost or town
   * tile), kept 3+ tiles off the places, the stone rings and the pillars, running straight where it can. Its tiles become road (loose flowers and bushes on them are trodden away);
   * the gate's apron (the 3 tiles in front of the gap) is road too, and the lane runs two wide where it can. Walkability is unchanged. Empty when no road is near.
   */
  private placeCroftLane() {
    const c = this.croft;
    if (!c) return;
    const haunt = new Set(this.spawners.map((s) => this.idx(s.x, s.y)));
    // (a signpost may stand by the lane's foot, as by any road; stone rings, pillars and places keep their ground)
    const signs = new Set(this.decor.filter((d) => d.kind === 'signpost').map((d) => this.idx(d.x, d.y)));
    const stones = this.decor.filter((d) => d.kind === 'menhir' || d.kind === 'pillar');
    const keepOff = [...stones.map((d) => ({ x: d.x, y: d.y })), ...this.places.map((p) => ({ x: p.x, y: p.y }))];
    const open = (x: number, y: number) => {
      if (!this.inBounds(x, y) || this.inTownRect(x, y) || this.inCroft(x, y)) return false;
      const i = this.idx(x, y);
      const t = this.tiles[i];
      if (this.zone[i] < 1 || !this.reach[i] || !this.walkable(x, y) || t === T.ICE || this.nodeAt.has(i) || haunt.has(i) || signs.has(i)) return false;
      return !keepOff.some((q) => Math.abs(q.x - x) <= 3 && Math.abs(q.y - y) <= 3);
    };
    const gy = c.gy + 1;
    if (!open(c.gx, gy)) return;
    const isRoad = (x: number, y: number) => {
      const t = this.tiles[this.idx(x, y)];
      return (t === T.ROAD || t === T.BRIDGE) && this.walkable(x, y) && !this.inTownRect(x, y);
    };
    // steps from the town square along the roads and the town's own ground (-1: not on that network)
    const way = new Int32Array(MAP_W * MAP_H).fill(-1);
    const onNet = (x: number, y: number) => {
      const i = this.idx(x, y);
      const t = this.tiles[i];
      return this.walkable(x, y) && (t === T.ROAD || t === T.BRIDGE || this.zone[i] === 0);
    };
    {
      const q = [this.idx(TOWN_X, TOWN_Y)];
      way[q[0]] = 0;
      for (let h = 0; h < q.length; h++) {
        const i = q[h];
        const x = i % MAP_W;
        const y = (i / MAP_W) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx;
          const ny = y + dy;
          if (!this.inBounds(nx, ny) || way[this.idx(nx, ny)] >= 0 || !onNet(nx, ny)) continue;
          way[this.idx(nx, ny)] = way[i] + 1;
          q.push(this.idx(nx, ny));
        }
      }
    }
    // the lane joins the network where the whole walk from town is shortest, a lane step weighing LANE_W road steps;
    // states (tile, heading): a step costs 1, a turn 0.4 more (the lane runs straight where it can)
    const LANE_W = 2;
    const DIRS: [number, number][] = [[0, 1], [1, 0], [-1, 0], [0, -1]];
    const cost = new Map<number, number>();
    const prev = new Map<number, number>();
    const heap: [number, number][] = [];
    const push = (f: number, k: number) => {
      heap.push([f, k]);
      for (let c2 = heap.length - 1; c2 > 0; ) {
        const p = (c2 - 1) >> 1;
        if (heap[p][0] < heap[c2][0] || (heap[p][0] === heap[c2][0] && heap[p][1] <= heap[c2][1])) break;
        [heap[p], heap[c2]] = [heap[c2], heap[p]];
        c2 = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        for (let c2 = 0; ; ) {
          const l = c2 * 2 + 1;
          let m = c2;
          for (const k of [l, l + 1]) if (k < heap.length && (heap[k][0] < heap[m][0] || (heap[k][0] === heap[m][0] && heap[k][1] < heap[m][1]))) m = k;
          if (m === c2) break;
          [heap[m], heap[c2]] = [heap[c2], heap[m]];
          c2 = m;
        }
      }
      return top;
    };
    const k0 = this.idx(c.gx, gy) * 4;
    cost.set(k0, 0);
    push(0, k0);
    let end = -1;
    let best = Infinity;
    while (heap.length) {
      const [f, k] = pop();
      if (f * LANE_W >= best) break;
      if (f > (cost.get(k) ?? Infinity) || f > CROFT_LANE_MAX) continue;
      const i = k >> 2;
      const x = i % MAP_W;
      const y = (i / MAP_W) | 0;
      if (way[i] >= 0) {
        // on the network: a way home; the lane stops here
        if (f * LANE_W + way[i] < best) (best = f * LANE_W + way[i]), (end = k);
        continue;
      }
      for (let d = 0; d < 4; d++) {
        const nx = x + DIRS[d][0];
        const ny = y + DIRS[d][1];
        if (!this.inBounds(nx, ny) || (way[this.idx(nx, ny)] < 0 && !open(nx, ny))) continue;
        const nk = this.idx(nx, ny) * 4 + d;
        const nf = f + 1 + (k !== k0 && (k & 3) !== d ? 0.4 : 0);
        if (nf >= (cost.get(nk) ?? Infinity)) continue;
        cost.set(nk, nf);
        prev.set(nk, k);
        push(nf, nk);
      }
    }
    if (end < 0) return;
    // (from the tile by the road up to the gate)
    const lane: number[] = [];
    for (let k = prev.get(end); k !== undefined; k = prev.get(k)) lane.push(k >> 2);
    // the apron before the gate
    for (let dx = -CROFT_GATE; dx <= CROFT_GATE; dx++) {
      const i = this.idx(c.gx + dx, gy);
      if (dx && !lane.includes(i) && open(c.gx + dx, gy)) lane.push(i);
    }
    // two tiles wide where the ground beside it is open, like the roads out of town
    for (let k = 0, n = lane.length; k + 1 < n; k++) {
      const a = lane[k];
      const b = lane[k + 1];
      const x = a % MAP_W;
      const y = (a / MAP_W) | 0;
      const [wx, wy] = Math.abs(a - b) === 1 ? [x, y + 1] : [x + 1, y];
      const j = this.idx(wx, wy);
      if (!lane.includes(j) && !isRoad(wx, wy) && open(wx, wy)) lane.push(j);
    }
    const on = new Set(lane);
    for (const i of lane) this.tiles[i] = T.ROAD;
    this.decor = this.decor.filter((d) => !on.has(this.idx(d.x, d.y)));
    this.croftLane = lane;
  }

  /**
   * Monsters 7: haunts for the nesting kinds of the Mirefen, the Ashen Reach and the Whitewold (NESTS entries whose
   * kind lives there), appended to the spawners like step 19's: on open, reachable ground of the zone, at a level its
   * distance from town gives on that zone's own scale (placeSpawners' rings), within the kind's band; off the roads,
   * 4+ tiles from any haunt (8+ from one of its own kind), and clear of what came before: stations, the stockade (well
   * clear: its quiet ground), the croft, places (the late landmarks too), camps, warrens, landmarks, gathering nodes
   * and every spot a road camp could be pitched (road camps stay put). A siltcoil keeps to the water's edge.
   * Monsters 5.2 (step 24): `list` and `kind` place the wild hurlers the same way, on roomy ground only (open all
   * round for HURLER_ROOM tiles, so a lane always leaves room to step out of it).
   */
  private placeOuterNests(r: RNG, list: NestDef[] = NESTS, kind: (m: MonsterDef) => boolean = (m) => !!m.nests) {
    const ring: Record<number, [number, number]> = { 2: [42, 68], 3: [64, 88], 4: [84, 125] };
    const nearRect = (x: number, y: number, bx: number, by: number, bw: number, bh: number, m: number) => x >= bx - m && x < bx + bw + m && y >= by - m && y < by + bh + m;
    const near = (x: number, y: number, R: number, hit: (t: T) => boolean) => {
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) if (hit(this.tile(x + dx, y + dy))) return true;
      return false;
    };
    const road = (t: T) => t === T.ROAD || t === T.BRIDGE;
    const water = (t: T) => t === T.WATER || t === T.DEEP;
    // the road-camp sites as they stand before this step (one pass for every zone)
    const sites = this.campSites();
    const clear = new Map<number, Uint8Array>();
    const roomy = (x: number, y: number) => {
      for (let dy = -HURLER_ROOM; dy <= HURLER_ROOM; dy++)
        for (let dx = -HURLER_ROOM; dx <= HURLER_ROOM; dx++) {
          const t = this.tile(x + dx, y + dy);
          if (!this.walkable(x + dx, y + dy) || water(t) || t === T.LAVA) return false;
        }
      return true;
    };
    for (const nest of list) {
      const def = MONSTERS.find((m) => m.id === nest.id && kind(m) && m.zone >= 2);
      if (!def || !ring[def.zone]) continue;
      const z = def.zone;
      const zd = ZONES[z];
      const [r0, r1] = ring[z];
      let noNest = clear.get(z);
      if (!noNest) clear.set(z, (noNest = this.campClearance(z, sites)));
      const ok = (x: number, y: number) => {
        if (!this.inBounds(x, y)) return false;
        const i = this.idx(x, y);
        if (this.zone[i] !== z || !this.reach[i] || !this.walkable(x, y) || this.safeAt(x, y) || noNest[i]) return false;
        if (near(x, y, 2, road)) return false;
        if (this.spawners.some((s) => (Math.abs(s.x - x) < 4 && Math.abs(s.y - y) < 4) || (s.def === def && Math.hypot(s.x - x, s.y - y) < 8))) return false;
        if (this.nodes.some((n) => Math.abs(n.x - x) <= 1 && Math.abs(n.y - y) <= 1)) return false;
        if (this.warrens.some((w) => Math.abs(w.x - x) <= 4 && Math.abs(w.y - y) <= 4)) return false;
        if (this.camps.some((c) => Math.hypot(c.x - x, c.y - y) < 10)) return false;
        if (this.places.some((p) => Math.hypot(p.x - x, p.y - y) < 8)) return false;
        if ([...this.rings, ...this.ruins].some((p) => Math.hypot(p.x - x, p.y - y) < 6)) return false;
        if (this.stations.some((st) => nearRect(x, y, st.bx, st.by, st.w, st.h, 5))) return false;
        const o = this.outpost;
        if (o && nearRect(x, y, o.bx, o.by, o.w, o.h, 12)) return false;
        const c = this.croft;
        return !(c && nearRect(x, y, c.bx, c.by, c.w, c.h, 5));
      };
      let placed = 0;
      for (let k = 0; k < 8000 && placed < nest.n; k++) {
        const x = r.int(4, MAP_W - 5);
        const y = r.int(4, MAP_H - 5);
        if (!ok(x, y)) continue;
        if (def.behavior === 'drag' && !near(x, y, 3, water)) continue;
        if (def.behavior === 'hurl' && !roomy(x, y)) continue;
        const t = Math.min(1, Math.max(0, (Math.hypot(x - TOWN_X, y - TOWN_Y) - r0) / (r1 - r0)));
        const level = Math.max(1, Math.min(zd.maxLevel, Math.round(zd.minLevel + (zd.maxLevel - zd.minLevel) * t + r.range(-1.5, 1.5))));
        if (level < nest.lo || level > nest.hi) continue;
        this.spawners.push({ idx: this.spawners.length, def, x, y, level, max: nest.max, alive: 0, nextAt: 0 });
        placed++;
      }
    }
  }

  /**
   * Monsters 6: haunts for the kinds that nest (data/monsters.ts NESTS), appended to the spawners. Each lies on open,
   * reachable ground of its zone at a level the distance from town gives (the same scale as the ordinary haunts), off
   * the roads, 5+ tiles from any other haunt and well clear of what the earlier steps built: the stations, the stockade
   * and the croft, the places, camps, warrens, landmarks, gathering nodes and the Hollow Stair's dig site. A passive
   * kind may take a few spots in the gentle ring just outside the walls. Placing nothing is fine (other seeds).
   */
  /**
   * Monsters 6 (placeNests): the tiles of zone `z` closer to a possible road-camp site than findSites allows a haunt
   * (5 tiles from a site in zone `z`, 10 from one in another zone), marked 1. `sites`: campSites(), if already known.
   */
  private campClearance(z: number, sites = this.campSites()): Uint8Array {
    const N = MAP_W * MAP_H;
    const out = new Uint8Array(N);
    for (const { x, y, z: sz } of sites) {
      const R = sz === z ? 5 : 10;
      for (let dy = -R; dy <= R; dy++)
        for (let dx = -R; dx <= R; dx++)
          if (Math.hypot(dx, dy) < R + 0.01 && this.inBounds(x + dx, y + dy) && this.zone[this.idx(x + dx, y + dy)] === z) out[this.idx(x + dx, y + dy)] = 1;
    }
    return out;
  }

  /**
   * Every spot a road camp could be pitched on as the world stands: the ground and landmark checks of
   * game/roadcamps.ts findSites (open, off-road ground within 4 tiles of a road, out of town, clear of decor, nodes,
   * haunts, warrens, camps, places and buildings), all but its spacing between sites. Row by row; `z` its zone.
   */
  private campSites(): { x: number; y: number; z: number }[] {
    const N = MAP_W * MAP_H;
    const near = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (this.tiles[i] !== T.ROAD && this.tiles[i] !== T.BRIDGE) continue;
      const rx = i % MAP_W;
      const ry = (i / MAP_W) | 0;
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) if (this.inBounds(rx + dx, ry + dy)) near[this.idx(rx + dx, ry + dy)] = 1;
    }
    const decor = new Map<number, string>();
    for (const d of this.decor) decor.set(this.idx(d.x, d.y), d.kind);
    const cheb = (ax: number, ay: number, bx: number, by: number) => Math.max(Math.abs(ax - bx), Math.abs(ay - by));
    const nearRect = (x: number, y: number, bx: number, by: number, bw: number, bh: number, m: number) => x >= bx - m && x < bx + bw + m && y >= by - m && y < by + bh + m;
    const offRoad = (t: number) => t !== T.ROAD && t !== T.BRIDGE && t !== T.ICE;
    const site = (x: number, y: number, sz: number) => {
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const j = this.idx(x + dx, y + dy);
          if (!this.walkable(x + dx, y + dy) || this.zone[j] === 0 || !offRoad(this.tiles[j])) return false;
        }
      for (let dy = -3; dy <= 3; dy++)
        for (let dx = -3; dx <= 3; dx++) {
          const k = decor.get(this.idx(x + dx, y + dy));
          if (k && ((Math.abs(dx) <= 1 && dy >= -1 && dy <= 0) || k === 'signpost' || k === 'menhir' || k === 'pillar' || k === 'stake' || k === 'watchfire')) return false;
        }
      if (this.nodes.some((n) => cheb(n.x, n.y, x, y) <= 1)) return false;
      if (this.spawners.some((sp) => Math.hypot(sp.x - x, sp.y - y) < (this.zoneAt(sp.x, sp.y) === sz ? 5 : 10))) return false;
      if (this.warrens.some((wr) => cheb(wr.x, wr.y, x, y) <= 4)) return false;
      if (this.camps.some((cp) => Math.hypot(cp.x - x, cp.y - y) < 12)) return false;
      if (this.places.some((p) => Math.hypot(p.x - x, p.y - y) < 8)) return false;
      if ([...this.rings, ...this.ruins].some((p) => Math.hypot(p.x - x, p.y - y) < 7)) return false;
      if (this.stations.some((st) => nearRect(x, y, st.bx, st.by, st.w, st.h, 6))) return false;
      const o = this.outpost;
      if (o && nearRect(x, y, o.bx, o.by, o.w, o.h, 6)) return false;
      const cr = this.croft;
      return !(cr && nearRect(x, y, cr.bx, cr.by, cr.w, cr.h, 6));
    };
    const out: { x: number; y: number; z: number }[] = [];
    for (let y = 6; y < MAP_H - 6; y++)
      for (let x = 6; x < MAP_W - 6; x++) {
        const i = this.idx(x, y);
        const sz = this.zone[i];
        if (sz < 1 || !near[i] || !this.reach[i] || Math.hypot(x - TOWN_X, y - TOWN_Y) < TOWN_R + 9 || !site(x, y, sz)) continue;
        out.push({ x, y, z: sz });
      }
    return out;
  }

  private placeNests(r: RNG) {
    const z = 1;
    const zd = ZONES[z];
    const [r0, r1] = [TOWN_R + 3, 46];
    const stairX = TOWN_X + TOWN_R + 6;
    const stairY = TOWN_Y + 4;
    const nearRect = (x: number, y: number, bx: number, by: number, bw: number, bh: number, m: number) => x >= bx - m && x < bx + bw + m && y >= by - m && y < by + bh + m;
    const roadNear = (x: number, y: number) => {
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const t = this.tile(x + dx, y + dy);
          if (t === T.ROAD || t === T.BRIDGE) return true;
        }
      return false;
    };
    // every spot a road camp could be pitched on: the ground and landmark checks of game/roadcamps.ts findSites (open,
    // off-road ground within 4 tiles of a road, out of town, clear of decor, nodes, haunts, warrens, camps, places and
    // buildings), all but its spacing between sites. A haunt keeps 5 tiles from those of its zone and 10 from the
    // others', so the campsites the realm already has stay exactly where they are (tests/roadcamps.test.ts guards it)
    const noNest = this.campClearance(z);
    const ok = (x: number, y: number, minD: number) => {
      if (!this.inBounds(x, y)) return false;
      const i = this.idx(x, y);
      if (this.zone[i] !== z || !this.reach[i] || !this.walkable(x, y) || this.safeAt(x, y)) return false;
      if (Math.hypot(x - TOWN_X, y - TOWN_Y) < minD || Math.hypot(x - stairX, y - stairY) < 8 || roadNear(x, y)) return false;
      // (the wood near town is full of haunts already: a nest squeezes in 4 tiles from the next one)
      if (this.spawners.some((s) => Math.abs(s.x - x) < 4 && Math.abs(s.y - y) < 4)) return false;
      if (this.nodes.some((n) => Math.abs(n.x - x) <= 1 && Math.abs(n.y - y) <= 1)) return false;
      if (this.warrens.some((w) => Math.abs(w.x - x) <= 4 && Math.abs(w.y - y) <= 4)) return false;
      if (this.camps.some((c) => Math.hypot(c.x - x, c.y - y) < 10)) return false;
      if (this.places.some((p) => Math.hypot(p.x - x, p.y - y) < 7)) return false;
      if ([...this.rings, ...this.ruins].some((p) => Math.hypot(p.x - x, p.y - y) < 6)) return false;
      if (this.stations.some((st) => nearRect(x, y, st.bx, st.by, st.w, st.h, 5))) return false;
      const o = this.outpost;
      if (o && nearRect(x, y, o.bx, o.by, o.w, o.h, 6)) return false;
      const c = this.croft;
      if (c && nearRect(x, y, c.bx, c.by, c.w, c.h, 5)) return false;
      return !noNest[i];
    };
    const levelAt = (d: number) => {
      const t = Math.min(1, Math.max(0, (d - r0) / (r1 - r0)));
      return Math.max(1, Math.min(zd.maxLevel, Math.round(zd.minLevel + (zd.maxLevel - zd.minLevel) * t + r.range(-1.5, 1.5))));
    };
    for (const nest of NESTS) {
      const def = MONSTERS.find((m) => m.id === nest.id && m.nests && m.zone === z);
      if (!def) continue;
      let placed = 0;
      // a few in the gentle ring just outside the walls (passive kinds only), the rest out in the wood
      for (let k = 0, near = 0; k < 3000 && near < (def.aggro === 0 ? nest.near ?? 0 : 0); k++) {
        const a = r.range(0, Math.PI * 2);
        const d = r.range(TOWN_R + 5, TOWN_R + 12);
        const x = Math.round(TOWN_X + Math.cos(a) * d);
        const y = Math.round(TOWN_Y + Math.sin(a) * d);
        if (!ok(x, y, TOWN_R + 5)) continue;
        this.spawners.push({ idx: this.spawners.length, def, x, y, level: Math.max(1, Math.min(nest.lo, levelAt(d))), max: nest.max, alive: 0, nextAt: 0 });
        near++;
        placed++;
      }
      for (let k = 0; k < 8000 && placed < nest.n; k++) {
        const x = r.int(4, MAP_W - 5);
        const y = r.int(4, MAP_H - 5);
        if (!ok(x, y, TOWN_R + 10)) continue;
        const level = levelAt(Math.hypot(x - TOWN_X, y - TOWN_Y));
        if (level < nest.lo || level > nest.hi) continue;
        this.spawners.push({ idx: this.spawners.length, def, x, y, level, max: nest.max, alive: 0, nextAt: 0 });
        placed++;
      }
    }
  }

  /**
   * The Tannery: a 4x3 house where hides are cured into leather. Tanning stinks, so it stands outside the walls, north
   * of the town, close to water when there is any (the tanner rinses the hides): the open patch of Greenwood nearest a
   * spot off the north wall's west half (the Tilled Field keeps the east half), a few tiles' grace for water. Like the
   * Trophy Lodge it keeps clear of warrens, landmarks, the other buildings (the croft and the stockade too), the places,
   * camps and the Hollow Stair's dig site, and monster haunts keep a few tiles off (fewer if the north is crowded); a
   * two-row front yard keeps its door well off the town wall and the other buildings. Its
   * ground and the ring around it are cleared of trees and bushes (a gathering node may stand in the ring, never under
   * it or at the door), and it is only built where it cuts no path (`blockKeepsLinked`). If the north has no room,
   * the nearest such patch anywhere around the town. Solid; entered from below. Deterministic, no RNG.
   */
  private placeTannery() {
    const W = 4;
    const H = 3;
    const decorAt = new Set(this.decor.map((d) => this.idx(d.x, d.y)));
    const landmark = new Set(this.decor.filter((d) => d.kind === 'signpost' || d.kind === 'menhir' || d.kind === 'pillar').map((d) => this.idx(d.x, d.y)));
    // the Hollow Stair's dig site (dungeon.ts delveEntrance searches around it)
    const sx = TOWN_X + TOWN_R + 6;
    const sy = TOWN_Y + 4;
    const ok = (bx: number, by: number, haunt: number) => {
      const dx = bx + Math.floor(W / 2);
      const dy = by + H;
      for (let y = by - 1; y <= by + H; y++)
        for (let x = bx - 1; x <= bx + W; x++) {
          if (!this.inBounds(x, y) || this.inTownRect(x, y)) return false;
          const i = this.idx(x, y);
          const t = this.tiles[i];
          const inside = y >= by && y < by + H && x >= bx && x < bx + W;
          if (this.zone[i] !== 1) return false;
          if (t === T.WATER || t === T.DEEP || t === T.LAVA || t === T.WALL || t === T.BRIDGE || t === T.ICE || t === T.SAND) return false;
          if (inside && t === T.ROAD) return false;
          // trees and bushes can be cleared; warrens and landmark pieces can't; a node may stand beside it
          if (landmark.has(i) || this.warrenAt.has(i)) return false;
          if (this.nodeAt.has(i)) {
            if (inside || (x === dx && y === dy)) return false;
            continue;
          }
          if ((!this.reach[i] || this.solid[i]) && !decorAt.has(i)) return false;
          if (this.inCroft(x, y) || this.inOutpost(x, y)) return false;
          if (this.stations.some((s) => x >= s.bx - 1 && x <= s.bx + s.w && y >= s.by - 1 && y <= s.by + s.h)) return false;
        }
      // a front yard: two more rows below the ring, open ground off the town's walls (the door never faces a wall)
      for (let y = by + H + 1; y <= by + H + 2; y++)
        for (let x = bx - 1; x <= bx + W; x++) {
          if (!this.inBounds(x, y) || this.inTownRect(x, y)) return false;
          const t = this.tiles[this.idx(x, y)];
          if (t === T.WALL || t === T.LAVA || ((t === T.WATER || t === T.DEEP) && x === dx)) return false;
          if (this.inCroft(x, y) || this.stations.some((o) => x >= o.bx && x < o.bx + o.w && y >= o.by && y < o.by + o.h)) return false;
        }
      // a croft's fence a step away would crowd the door
      const c = this.croft;
      if (c && bx - 2 < c.bx + c.w && bx + W + 2 > c.bx && by - 2 < c.by + c.h && by + H + 2 > c.by) return false;
      // monsters keep their distance: a haunt at the door would make the vats a battlefield
      if (this.spawners.some((sp) => sp.x >= bx - haunt && sp.x < bx + W + haunt && sp.y >= by - haunt && sp.y < by + H + haunt)) return false;
      if (this.camps.some((cp) => Math.hypot(cp.x - bx, cp.y - by) < 12)) return false;
      if (this.places.some((pl) => Math.hypot(pl.x - (bx + W / 2), pl.y - (by + H / 2)) < 9)) return false;
      if (Math.abs(bx + W / 2 - sx) <= 9 && Math.abs(by + H / 2 - sy) <= 9) return false;
      if ([...this.rings, ...this.ruins].some((r) => Math.hypot(r.x - bx, r.y - by) < 8)) return false;
      return this.blockKeepsLinked(bx, by, W, H);
    };
    /** Water within 7 tiles of the door (the tanner rinses the hides). */
    const wet = (bx: number, by: number) => {
      const dx = bx + Math.floor(W / 2);
      const dy = by + H;
      for (let y = dy - 7; y <= dy + 7; y++)
        for (let x = dx - 7; x <= dx + 7; x++) {
          const t = this.tile(x, y);
          if ((t === T.WATER || t === T.DEEP) && Math.hypot(x - dx, y - dy) <= 7) return true;
        }
      return false;
    };
    const tx = TOWN_X - 6;
    const ty = TOWN_Y - TOWN_R - 5;
    const score = (bx: number, by: number) => Math.hypot(bx + W / 2 - tx, by + H / 2 - ty) - (wet(bx, by) ? 6 : 0);
    const north: [number, number, number][] = [];
    for (let by = TOWN_Y - TOWN_R - 16; by <= TOWN_Y - TOWN_R - H - 1; by++)
      for (let bx = TOWN_X - TOWN_R - 8; bx <= TOWN_X + TOWN_R + 4; bx++) north.push([bx, by, score(bx, by)]);
    north.sort((p, q) => p[2] - q[2]);
    let c: [number, number, number] | undefined;
    for (const haunt of [3, 2, 1]) c ??= north.find(([bx, by]) => ok(bx, by, haunt));
    if (!c) {
      const all: [number, number, number][] = [];
      for (let by = TOWN_Y - TOWN_R - 16; by <= TOWN_Y + TOWN_R + 12; by++)
        for (let bx = TOWN_X - TOWN_R - 16; bx <= TOWN_X + TOWN_R + 12; bx++) all.push([bx, by, Math.hypot(bx + W / 2 - tx, by + H / 2 - ty)]);
      all.sort((p, q) => p[2] - q[2]);
      for (const haunt of [3, 2]) c ??= all.find(([bx, by]) => ok(bx, by, haunt));
    }
    if (!c) return;
    const [bx, by] = c;
    this.decor = this.decor.filter((d) => !(d.x >= bx - 1 && d.x <= bx + W && d.y >= by - 1 && d.y <= by + H));
    for (let y = by - 1; y <= by + H; y++)
      for (let x = bx - 1; x <= bx + W; x++) {
        const i = this.idx(x, y);
        const inside = y >= by && y < by + H && x >= bx && x < bx + W;
        if (inside) this.solid[i] = 1;
        else if (!this.nodeAt.has(i)) ((this.solid[i] = 0), (this.reach[i] = 1));
      }
    this.stations.push({ id: 'tannery', name: 'Tannery', bx, by, w: W, h: H, x: bx + Math.floor(W / 2), y: by + H });
  }

  /**
   * Would a solid W x H block at (bx, by), with the ring around it cleared of trees (gathering nodes stay), cut no path?
   * Every tile open after it, in its ring and the band around that, must link to the others within a few tiles, and
   * one of them must already be reachable: any route that crossed the block's ground steps around it, and its door
   * (in the ring) is reachable.
   */
  private blockKeepsLinked(bx: number, by: number, W: number, H: number) {
    const R = 6;
    const inRect = (x: number, y: number, m: number) => x >= bx - m && x < bx + W + m && y >= by - m && y < by + H + m;
    const open = (x: number, y: number) => {
      if (!this.inBounds(x, y) || inRect(x, y, 0)) return false;
      if (inRect(x, y, 1)) return !this.nodeAt.has(this.idx(x, y));
      return this.walkable(x, y);
    };
    const frame: number[] = [];
    for (let y = by - 2; y < by + H + 2; y++) for (let x = bx - 2; x < bx + W + 2; x++) if (open(x, y)) frame.push(this.idx(x, y));
    if (!frame.length || !frame.some((i) => this.reach[i] && !this.solid[i])) return false;
    const seen = new Set<number>([frame[0]]);
    const q = [frame[0]];
    while (q.length) {
      const i = q.pop()!;
      const cx = i % MAP_W;
      const cy = (i / MAP_W) | 0;
      for (const [ddx, ddy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + ddx;
        const ny = cy + ddy;
        if (!inRect(nx, ny, R) || !open(nx, ny)) continue;
        const ni = this.idx(nx, ny);
        if (seen.has(ni)) continue;
        seen.add(ni);
        q.push(ni);
      }
    }
    return frame.every((i) => seen.has(i));
  }


  /**
   * Thistledown Croft (homestead.ts): a 9x7 fenced plot in the Greenwood a short walk outside the walls. Its ground and
   * the ring around it are open ground (no water, ice, lava or bridge; no road under the fence; trees and bushes are
   * cleared), clear of warrens, landmarks, the other stations, the places, camps and the Hollow Stair's dig site. The
   * gathering nodes and monster haunts it would sit on (or crowd) move a few tiles out, like the outpost's (the starter
   * nodes by the walls never move). The fence and the structures' slots are solid, the gate (3 tiles in the south fence)
   * open, and the ring around it cleared, so it cuts no path. Candidates are scored (near town, few things to move) and
   * the best whose moves all find room wins. Deterministic, no RNG.
   */
  private placeCroft() {
    const W = CROFT_W;
    const H = CROFT_H;
    const decorAt = new Set(this.decor.map((d) => this.idx(d.x, d.y)));
    const landmarks = this.decor.filter((d) => d.kind === 'signpost' || d.kind === 'menhir' || d.kind === 'pillar');
    const landmark = new Set(landmarks.map((d) => this.idx(d.x, d.y)));
    const starter = new Set(STARTER_NODES.map(([, x, y]) => this.idx(x, y)));
    const gx = W >> 1;
    // the Hollow Stair's dig site (dungeon.ts delveEntrance searches around it)
    const sx = TOWN_X + TOWN_R + 6;
    const sy = TOWN_Y + 4;
    /** In the rect grown by `m` tiles. */
    const near = (bx: number, by: number, x: number, y: number, m: number) => x >= bx - m && x < bx + W + m && y >= by - m && y < by + H + m;
    // well inside the Greenwood: no tile of the outer zones within CROFT_MARGIN (prefix sums over the map)
    const PW = MAP_W + 1;
    const pre = new Int32Array(PW * (MAP_H + 1));
    for (let y = 0; y < MAP_H; y++)
      for (let x = 0; x < MAP_W; x++) pre[(y + 1) * PW + x + 1] = pre[y * PW + x + 1] + pre[(y + 1) * PW + x] - pre[y * PW + x] + (this.zone[this.idx(x, y)] >= 2 ? 1 : 0);
    const outer = (x0: number, y0: number, x1: number, y1: number) => {
      x0 = Math.max(0, x0);
      y0 = Math.max(0, y0);
      x1 = Math.min(MAP_W - 1, x1);
      y1 = Math.min(MAP_H - 1, y1);
      return pre[(y1 + 1) * PW + x1 + 1] - pre[y0 * PW + x1 + 1] - pre[(y1 + 1) * PW + x0] + pre[y0 * PW + x0];
    };
    const ok = (bx: number, by: number, margin: number) => {
      if (bx < 6 || by < 6 || bx + W > MAP_W - 6 || by + H > MAP_H - 6) return false;
      if (outer(bx - margin, by - margin, bx + W - 1 + margin, by + H - 1 + margin) > 0) return false;
      // the way in: open, reachable ground in front of the gate
      for (let dx = -CROFT_GATE; dx <= CROFT_GATE; dx++) {
        const i = this.idx(bx + gx + dx, by + H + 1);
        if (!this.reach[i] || !this.walkable(bx + gx + dx, by + H + 1) || this.nodeAt.has(i)) return false;
      }
      for (let y = by - 1; y <= by + H; y++)
        for (let x = bx - 1; x <= bx + W; x++) {
          if (this.inTownRect(x, y)) return false;
          const i = this.idx(x, y);
          const t = this.tiles[i];
          const inside = y >= by && y < by + H && x >= bx && x < bx + W;
          if (this.zone[i] !== 1) return false;
          if (t === T.WATER || t === T.DEEP || t === T.LAVA || t === T.WALL || t === T.BRIDGE || t === T.ICE) return false;
          if (inside && t === T.ROAD) return false;
          // trees, bushes and gathering nodes can be cleared or moved; landmark pieces and starter nodes can't
          if (landmark.has(i) || starter.has(i) || (inside && this.warrenAt.has(i))) return false;
          if ((!this.reach[i] || this.solid[i]) && !decorAt.has(i) && !this.nodeAt.has(i)) return false;
          if (this.stations.some((s) => x >= s.bx - 2 && x <= s.bx + s.w + 1 && y >= s.by - 2 && y <= s.by + s.h + 1)) return false;
        }
      // landmarks keep a tile of their own around the fence (two in front of the gate)
      if (landmarks.some((d) => d.x >= bx - 1 && d.x <= bx + W && d.y >= by - 1 && d.y <= by + H + 1)) return false;
      const cx = bx + W / 2;
      const cy = by + H / 2;
      if (this.camps.some((c) => Math.hypot(c.x - cx, c.y - cy) < 12)) return false;
      if (this.places.some((p) => Math.hypot(p.x - cx, p.y - cy) < 9)) return false;
      if (Math.abs(cx - sx) <= 11 && Math.abs(cy - sy) <= 10) return false;
      return ![...this.rings, ...this.ruins].some((c) => Math.hypot(c.x - cx, c.y - cy) < 9);
    };
    const nodesIn = (bx: number, by: number) => this.nodes.filter((n) => n.def.skill !== 'fishing' && near(bx, by, n.x, n.y, 1));
    const hauntsIn = (bx: number, by: number) => this.spawners.filter((s) => near(bx, by, s.x, s.y, 3));
    /** Where each node and haunt in the way goes: the nearest fitting tile out of the way, or null if one has none. */
    const movesOf = (bx: number, by: number) => {
      const nodes: [GatherNode, number, number][] = [];
      const haunts: [Spawner, number, number][] = [];
      const taken = new Set<number>();
      const free = (x: number, y: number, clear: number, solid: boolean) => {
        if (!this.inBounds(x, y) || near(bx, by, x, y, clear)) return false;
        const i = this.idx(x, y);
        const t = this.tiles[i];
        if (this.zone[i] !== 1 || !this.reach[i] || !this.walkable(x, y) || t === T.ROAD || t === T.BRIDGE) return false;
        if (this.nodeAt.has(i) || this.warrenAt.has(i) || landmark.has(i) || taken.has(i) || this.inTownRect(x, y)) return false;
        if (Math.hypot(x - TOWN_X, y - TOWN_Y) < TOWN_R + 3 || (Math.abs(x - sx) <= 8 && Math.abs(y - sy) <= 8)) return false;
        if (this.stations.some((s) => x >= s.bx - 1 && x <= s.bx + s.w && y >= s.by - 1 && y <= s.by + s.h)) return false;
        if (landmarks.some((d) => Math.abs(d.x - x) <= 1 && Math.abs(d.y - y) <= 1) || this.camps.some((c) => c.x === x && c.y === y)) return false;
        // a solid node never cuts a path, and keeps its spacing from the others
        if (solid && (!this.keepsLinked(x, y) || this.nodes.some((n) => Math.abs(n.x - x) < 2 && Math.abs(n.y - y) < 2) || [...taken].some((k) => Math.abs((k % MAP_W) - x) < 2 && Math.abs(((k / MAP_W) | 0) - y) < 2))) return false;
        return true;
      };
      const nearestFree = (x0: number, y0: number, clear: number, solid: boolean, extra: (x: number, y: number) => boolean): [number, number] | null => {
        for (let r = 1; r <= 12; r++)
          for (let dy = -r; dy <= r; dy++)
            for (let dx = -r; dx <= r; dx++) {
              if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
              if (free(x0 + dx, y0 + dy, clear, solid) && extra(x0 + dx, y0 + dy)) return [x0 + dx, y0 + dy];
            }
        return null;
      };
      for (const n of nodesIn(bx, by)) {
        const to = nearestFree(n.x, n.y, 2, true, () => true);
        if (!to) return null;
        taken.add(this.idx(to[0], to[1]));
        nodes.push([n, to[0], to[1]]);
      }
      const mine = hauntsIn(bx, by);
      for (const s of mine) {
        // 4+ tiles from any other haunt (the ones staying, and the ones already moved)
        const apart = (x: number, y: number) =>
          !this.spawners.some((o) => !mine.includes(o) && Math.abs(o.x - x) <= 4 && Math.abs(o.y - y) <= 4) && !haunts.some(([, mx, my]) => Math.abs(mx - x) <= 4 && Math.abs(my - y) <= 4);
        const to = nearestFree(s.x, s.y, 4, false, apart);
        if (!to) return null;
        taken.add(this.idx(to[0], to[1]));
        haunts.push([s, to[0], to[1]]);
      }
      return { nodes, haunts };
    };
    // deep in the Greenwood if the land allows, else nearer its edge
    for (const margin of [CROFT_MARGIN, CROFT_MARGIN >> 1, 0]) {
      const cands: { bx: number; by: number; score: number }[] = [];
      for (let by = TOWN_Y - 40; by <= TOWN_Y + 40; by++)
        for (let bx = TOWN_X - 40; bx <= TOWN_X + 40; bx++) {
          if (!ok(bx, by, margin)) continue;
          const d = Math.hypot(bx + W / 2 - TOWN_X, by + H / 2 - TOWN_Y);
          cands.push({ bx, by, score: d + nodesIn(bx, by).length * 3 + hauntsIn(bx, by).length * 4 });
        }
      cands.sort((a, b) => a.score - b.score || a.by - b.by || a.bx - b.bx);
      for (const c of cands.slice(0, 40)) {
        const moves = movesOf(c.bx, c.by);
        if (!moves) continue;
        this.buildCroft(c.bx, c.by, moves.nodes, moves.haunts);
        return;
      }
    }
  }

  private buildCroft(bx: number, by: number, nodes: [GatherNode, number, number][], haunts: [Spawner, number, number][]) {
    const W = CROFT_W;
    const H = CROFT_H;
    const gx = W >> 1;
    for (const [n, x, y] of nodes) {
      this.nodeAt.delete(this.idx(n.x, n.y));
      n.x = x;
      n.y = y;
      const i = this.idx(x, y);
      this.nodeAt.set(i, n);
      this.solid[i] = 1;
      this.decor = this.decor.filter((d) => !(d.x === x && d.y === y));
    }
    for (const [s, x, y] of haunts) ((s.x = x), (s.y = y));
    this.decor = this.decor.filter((d) => !(d.x >= bx - 1 && d.x <= bx + W && d.y >= by - 1 && d.y <= by + H));
    const slot = new Set<number>();
    for (const st of STRUCTS) for (let y = 0; y < st.slot.h; y++) for (let x = 0; x < st.slot.w; x++) slot.add(this.idx(bx + st.slot.x + x, by + st.slot.y + y));
    for (let y = by - 1; y <= by + H; y++)
      for (let x = bx - 1; x <= bx + W; x++) {
        const i = this.idx(x, y);
        const inside = y >= by && y < by + H && x >= bx && x < bx + W;
        if (!inside) {
          this.solid[i] = 0;
          this.reach[i] = 1;
          continue;
        }
        this.tiles[i] = T.GRASS;
        const fence = (x === bx || y === by || x === bx + W - 1 || y === by + H - 1) && !(y === by + H - 1 && Math.abs(x - (bx + gx)) <= CROFT_GATE);
        const shut = fence || slot.has(i);
        this.solid[i] = shut ? 1 : 0;
        this.reach[i] = shut ? 0 : 1;
      }
    this.croft = { bx, by, w: W, h: H, gx: bx + gx, gy: by + H - 1 };
    // the interaction point: the middle of the yard, by the path up to the cottage
    this.stations.push({ id: 'homestead', name: CROFT_NAME, bx, by, w: W, h: H, x: bx + gx, y: by + 4 });
  }


  /**
   * The outpost (outpost.ts): a 15x11 palisade out in the Mirefen, its centre 48-64 tiles from town (failing that, 44-74
   * out where the marsh meets the Ashen Reach), its gate in the south wall a spur of new road from a road out of town. All the ground it stands on and around is open marsh (no water,
   * lava, bridge or road under it; trees and reeds are cleared), clear of the stations, landmarks, places, warrens,
   * spawners and camps; gather nodes may stay in its yard. It is only built where it cuts no path: every tile reachable
   * before stays reachable. Inside: trodden earth, three small houses along the north wall (a Factor's Post, a sutler,
   * a cookhouse), a watchfire in the yard; two lamps outside the gate. Candidates are scored (short spur, few monsters
   * about, the middle of the band) and the best that keeps the paths wins. Deterministic, no RNG.
   * Outpost 2 (step 26) runs the same search from its own spec (SCORCH_SPEC): out in the Ashen Reach, stone-footed
   * walls, a beacon brazier for the watchfire, a few hot pools or lava tiles covered over with ash, a few tiles of a
   * neighbouring zone allowed at its edge, a longer spur, and its yard and spur kept the places' distance from roads.
   */
  private placeOutpost(spec: StockadeSpec = SALLOW_SPEC) {
    const W = OUTPOST_W;
    const H = OUTPOST_H;
    const lay = (bx: number, by: number): StockadeLayout => {
      const gx = bx + (W >> 1);
      return {
        gx,
        gy: by + H - 1,
        fx: gx,
        fy: by + 6,
        houses: spec.houses.map((h) => ({ id: h.id, name: h.name, bx: bx + h.dx, by: by + h.dy, w: h.w, h: h.h })),
      };
    };
    // (another outpost already standing keeps its own country: the stakes stay `spec.apart` tiles off its walls)
    const others = this.outposts.slice();
    /** The tiles the stockade makes solid: its stakes (the gate gap left open), the houses, the watchfire. */
    const blockedOf = (bx: number, by: number) => {
      const L = lay(bx, by);
      const out = new Set<number>();
      for (let y = by; y < by + H; y++)
        for (let x = bx; x < bx + W; x++) {
          const edge = x === bx || y === by || x === bx + W - 1 || y === by + H - 1;
          if (edge && !(y === L.gy && Math.abs(x - L.gx) <= OUTPOST_GATE)) out.add(this.idx(x, y));
        }
      for (const h of L.houses) for (let y = h.by; y < h.by + h.h; y++) for (let x = h.bx; x < h.bx + h.w; x++) out.add(this.idx(x, y));
      out.add(this.idx(L.fx, L.fy));
      return out;
    };
    const decorAt = new Set(this.decor.map((d) => this.idx(d.x, d.y)));
    const landmark = this.decor.filter((d) => d.kind === 'signpost' || d.kind === 'menhir' || d.kind === 'pillar');
    const sites = [...this.rings, ...this.ruins, ...this.places];
    const bad = (t: number) => t === T.WATER || t === T.DEEP || t === T.LAVA || t === T.WALL || t === T.BRIDGE || t === T.ICE;
    const siteAt = [...sites, ...landmark];
    const near = (bx: number, by: number, px: number, py: number, m: number) => px >= bx - m && px < bx + W + m && py >= by - m && py < by + H + m;
    // first out in the Mirefen proper; failing that (a crowded or drowned marsh), where it meets the Ashen Reach
    let zoneOk = (z: number): boolean => z === 2;
    // (the ash is pocked with hot pools and lava: an outpost with `spec.fill` may cover a few of them over, see buildOutpost)
    let fills = 0;
    let strays = 0;
    const ok = (bx: number, by: number) => {
      fills = 0;
      strays = 0;
      // (its yard's middle always lies in its own zone)
      if (spec.stray && !zoneOk(this.zone[this.idx(bx + (W >> 1), by + (H >> 1))])) return false;
      if (bx < 5 || by < 5 || bx + W > MAP_W - 5 || by + H > MAP_H - 5) return false;
      for (let y = by - 1; y <= by + H; y++)
        for (let x = bx - 1; x <= bx + W; x++) {
          const i = this.idx(x, y);
          const t = this.tiles[i];
          if (!zoneOk(this.zone[i]) && (!spec.stray || this.zone[i] === 0 || ++strays > spec.stray)) return false;
          if (spec.fill && (t === T.WATER || t === T.LAVA)) {
            if (++fills > spec.fill) return false;
            continue;
          }
          if (bad(t)) return false;
          if (t === T.ROAD && x >= bx && x < bx + W && y >= by && y < by + H) return false;
          // open marsh: a tree or a reed bed can be cleared, a node or a landmark cannot; never a pocket cut off from town
          if (this.solid[i] && !decorAt.has(i) && !this.nodeAt.has(i)) return false;
          if (!this.reach[i] && !decorAt.has(i) && !this.nodeAt.has(i)) return false;
          if (this.warrenAt.has(i)) return false;
        }
      if (this.warrens.some((w) => near(bx, by, w.x, w.y, 3))) return false;
      // (no Stonewright crag, step 25, on its ground or by its walls: it stands clear of them)
      if (spec.stone && this.nodes.some((n) => n.def.skill === 'stonewright' && near(bx, by, n.x, n.y, 2))) return false;
      if (this.camps.some((c) => Math.hypot(c.x - (bx + W / 2), c.y - (by + H / 2)) < 18)) return false;
      // the places (step 14) keep their own ground: 6+ tiles from the stakes (Scorchwell's trodden yard: farther, as from a road)
      if (sites.some((p) => near(bx, by, p.x, p.y, spec.placeGap)) || landmark.some((d) => near(bx, by, d.x, d.y, 2))) return false;
      if (this.stations.some((s) => s.bx < bx + W + 3 && bx - 3 < s.bx + s.w && s.by < by + H + 3 && by - 3 < s.by + s.h)) return false;
      if (others.some((o) => o.bx < bx + W + spec.apart && bx - spec.apart < o.bx + o.w && o.by < by + H + spec.apart && by - spec.apart < o.by + o.h)) return false;
      // a gather node may stay in the yard, but not under a stake, a house, the watchfire, or in a doorway or the gate
      const L = lay(bx, by);
      const keep = blockedOf(bx, by);
      for (let dx = -OUTPOST_GATE; dx <= OUTPOST_GATE; dx++) keep.add(this.idx(L.gx + dx, L.gy)).add(this.idx(L.gx + dx, L.gy - 1));
      keep.add(this.idx(L.fx, L.fy + 1));
      for (const h of L.houses) keep.add(this.idx(h.bx + (h.w >> 1), h.by + h.h));
      for (const i of keep) if (this.nodeAt.has(i)) return false;
      for (let dx = -OUTPOST_GATE - 1; dx <= OUTPOST_GATE + 1; dx++) if (this.nodeAt.has(this.idx(L.gx + dx, L.gy + 1))) return false;
      return true;
    };
    /** The spur: the shortest way (4-steps, at most spec.spur) from just outside the gate to a road, over open ground. */
    const spurOf = (bx: number, by: number): number[] | null => {
      const L = lay(bx, by);
      const start = this.idx(L.gx, L.gy + 1);
      const prev = new Map<number, number>([[start, -1]]);
      let ring = [start];
      for (let d = 0; d <= spec.spur && ring.length; d++) {
        const next: number[] = [];
        for (const i of ring) {
          const x = i % MAP_W;
          const y = (i / MAP_W) | 0;
          if (this.tiles[i] === T.ROAD || this.tiles[i] === T.BRIDGE) {
            const out: number[] = [];
            for (let k = prev.get(i)!; k >= 0; k = prev.get(k)!) out.push(k);
            return out;
          }
          for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) {
            const nx = x + dx;
            const ny = y + dy;
            const ni = this.idx(nx, ny);
            // (around the lamps that flank the gate)
            if (prev.has(ni) || near(bx, by, nx, ny, 0) || !this.walkable(nx, ny) || (ny === L.gy + 1 && Math.abs(nx - L.gx) === OUTPOST_GATE + 1)) continue;
            // (and the new road keeps 3+ tiles off a place or a landmark; later outposts' roads keep the places' distance from roads)
            if (siteAt.some((q) => Math.abs(q.x - nx) <= 3 && Math.abs(q.y - ny) <= 3)) continue;
            if (spec.placeGap > 6 && this.places.some((q) => Math.abs(q.x - nx) < spec.placeGap && Math.abs(q.y - ny) < spec.placeGap)) continue;
            prev.set(ni, i);
            next.push(ni);
          }
        }
        ring = next;
      }
      return null;
    };
    const candidates = (d0: number, d1: number, strict: boolean) => {
      const cands: { bx: number; by: number; score: number; spur: number[] }[] = [];
      for (let by = 5; by + H <= MAP_H - 5; by++)
        for (let bx = 5; bx + W <= MAP_W - 5; bx++) {
          const d = Math.hypot(bx + W / 2 - TOWN_X, by + H / 2 - TOWN_Y);
          if (d < d0 || d > d1 || !ok(bx, by)) continue;
          const spur = spurOf(bx, by);
          if (!spur) continue;
          // monsters about: the haunts at its foot move off a little (below), fewer is better
          // (a harder zone's haunts at the gate are worse: a guest of the fen should not meet the ash's monsters there)
          let foes = 0;
          let strange = false;
          for (const s of this.spawners) {
            if (!near(bx, by, s.x, s.y, 8)) continue;
            const other = !zoneOk(this.zone[this.idx(s.x, s.y)]);
            foes += (near(bx, by, s.x, s.y, 3) ? 3 : 1) * (other ? 4 : 1);
            strange ||= other;
          }
          if (strange && strict) continue;
          cands.push({ bx, by, spur, score: spur.length * 2 + foes * 2 + Math.abs(d - (d0 + d1) / 2) * 0.5 + fills + strays * 0.5 });
        }
      cands.sort((a, b) => a.score - b.score || a.by - b.by || a.bx - b.bx);
      return cands;
    };
    const landmarkAt = new Set([...landmark.map((d) => this.idx(d.x, d.y)), ...sites.map((p) => this.idx(p.x, p.y))]);
    /**
     * The spawners within 3 tiles of the palisade, each moved to the nearest open tile of its zone 4+ tiles out (same
     * monsters, same level; 4+ tiles from any other haunt, off nodes, warrens, camps and landmarks). Null if one has
     * nowhere to go.
     */
    const movesOf = (bx: number, by: number): [Spawner, number, number][] | null => {
      const out: [Spawner, number, number][] = [];
      const taken = (x: number, y: number) =>
        this.spawners.some((s) => !near(bx, by, s.x, s.y, 3) && Math.abs(s.x - x) <= 4 && Math.abs(s.y - y) <= 4) || out.some(([, mx, my]) => Math.abs(mx - x) <= 4 && Math.abs(my - y) <= 4);
      for (const s of this.spawners) {
        if (!near(bx, by, s.x, s.y, 3)) continue;
        const z = this.zone[this.idx(s.x, s.y)];
        let to: [number, number] | null = null;
        for (let r = 1; r <= 14 && !to; r++)
          for (let dy = -r; dy <= r && !to; dy++)
            for (let dx = -r; dx <= r && !to; dx++) {
              if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
              const x = s.x + dx;
              const y = s.y + dy;
              if (!this.inBounds(x, y) || near(bx, by, x, y, 3)) continue;
              const i = this.idx(x, y);
              if (this.zone[i] !== z || !this.reach[i] || !this.walkable(x, y) || this.nodeAt.has(i) || this.warrenAt.has(i) || landmarkAt.has(i)) continue;
              if (this.camps.some((c) => c.x === x && c.y === y) || taken(x, y)) continue;
              to = [x, y];
            }
        if (!to) return null;
        out.push([s, to[0], to[1]]);
      }
      return out;
    };
    // reachable now, from the town square (4-steps, as paths go without cutting corners)
    const flood = (open: (i: number) => boolean) => {
      const seen = new Uint8Array(MAP_W * MAP_H);
      const s = this.idx(TOWN_X, TOWN_Y);
      const q = [s];
      seen[s] = 1;
      while (q.length) {
        const i = q.pop()!;
        const x = i % MAP_W;
        const y = (i / MAP_W) | 0;
        for (const ni of [i + 1, i - 1, i + MAP_W, i - MAP_W]) {
          const nx = ni % MAP_W;
          const ny = (ni / MAP_W) | 0;
          if (Math.abs(nx - x) + Math.abs(ny - y) !== 1 || !this.inBounds(nx, ny) || seen[ni] || !open(ni)) continue;
          seen[ni] = 1;
          q.push(ni);
        }
      }
      return seen;
    };
    const before = flood((i) => this.walkable(i % MAP_W, (i / MAP_W) | 0));
    for (const [zs, d0, d1, strict] of spec.passes) {
      zoneOk = (z) => (zs as readonly number[]).includes(z);
      for (const c of candidates(d0, d1, strict).slice(0, 40)) {
        const { bx, by } = c;
        const blocked = blockedOf(bx, by);
        // what it clears (its ground and the ring around it) is open ground once it stands
        const after = flood((i) => {
          if (blocked.has(i)) return false;
          const x = i % MAP_W;
          const y = (i / MAP_W) | 0;
          if (near(bx, by, x, y, 1) && !this.nodeAt.has(i)) return true;
          return this.walkable(x, y);
        });
        const L = lay(bx, by);
        if (!after[this.idx(L.fx, L.fy + 1)]) continue;
        let cut = false;
        for (let i = 0; i < before.length && !cut; i++) if (before[i] && !after[i] && !blocked.has(i)) cut = true;
        if (cut) continue;
        const moves = movesOf(bx, by);
        if (!moves) continue;
        for (const [s, x, y] of moves) ((s.x = x), (s.y = y));
        this.buildOutpost(bx, by, L, blocked, c.spur, spec);
        return;
      }
    }
  }

  private buildOutpost(bx: number, by: number, L: StockadeLayout, blocked: Set<number>, spur: number[], spec: StockadeSpec) {
    const W = OUTPOST_W;
    const H = OUTPOST_H;
    this.decor = this.decor.filter((d) => !(d.x >= bx - 1 && d.x <= bx + W && d.y >= by - 1 && d.y <= by + H));
    for (let y = by - 1; y <= by + H; y++)
      for (let x = bx - 1; x <= bx + W; x++) {
        const i = this.idx(x, y);
        if (this.nodeAt.has(i)) continue;
        // (the pools it covers over: ash, or the zone's own ground)
        if (spec.fill && (this.tiles[i] === T.WATER || this.tiles[i] === T.LAVA)) this.tiles[i] = T.ASH;
        // trodden earth inside the palisade
        if (x >= bx && x < bx + W && y >= by && y < by + H) {
          this.tiles[i] = T.ROAD;
          if (spec.id !== OUTPOST_ID) this.outpostRoads.push(i);
        }
        if (blocked.has(i)) {
          this.solid[i] = 1;
          this.reach[i] = 0;
        } else {
          this.solid[i] = 0;
          this.reach[i] = 1;
        }
      }
    // the spur out to the road
    for (const i of spur) {
      if (spec.id !== OUTPOST_ID && this.tiles[i] !== T.ROAD && this.tiles[i] !== T.BRIDGE && !this.nodeAt.has(i)) this.outpostRoads.push(i);
      if (this.tiles[i] !== T.BRIDGE && !this.nodeAt.has(i)) this.tiles[i] = T.ROAD;
      this.reach[i] = 1;
    }
    // the palisade: stakes all round, two taller posts framing the gate
    for (let y = by; y < by + H; y++)
      for (let x = bx; x < bx + W; x++) {
        if (!blocked.has(this.idx(x, y)) || !(x === bx || y === by || x === bx + W - 1 || y === by + H - 1)) continue;
        const side = (x === bx || x === bx + W - 1) && y !== by && y !== by + H - 1;
        const look = Math.floor(hash2(x, y, this.seed + 71) * 4);
        const v = y === L.gy && x === L.gx - OUTPOST_GATE - 1 ? STAKE_POST_L : y === L.gy && x === L.gx + OUTPOST_GATE + 1 ? STAKE_POST_R : look + (side ? STAKE_SIDE : 0);
        this.decor.push({ x, y, kind: 'stake', v: v + (spec.stone ? STAKE_STONE : 0) });
      }
    this.decor.push({ x: L.fx, y: L.fy, kind: spec.fire });
    // the lamps outside the gate, lit after dusk like the town's
    this.decor.push({ x: L.gx - OUTPOST_GATE - 1, y: L.gy + 1, kind: 'lamp' }, { x: L.gx + OUTPOST_GATE + 1, y: L.gy + 1, kind: 'lamp' });
    for (const h of L.houses) this.stations.push({ id: h.id, name: h.name, bx: h.bx, by: h.by, w: h.w, h: h.h, x: h.bx + (h.w >> 1), y: h.by + h.h, site: spec.site });
    const site: OutpostSite = { id: spec.id, bx, by, w: W, h: H, gx: L.gx, gy: L.gy, fx: L.fx, fy: L.fy };
    this.outposts.push(site);
    if (spec.id === OUTPOST_ID) this.outpost = site;
  }

  /**
   * The Trophy Lodge: a 4x3 house where trophies are carved into talismans. Hides are cured there, so it stands
   * outside the walls, by the west gate: the nearest open patch of the Greenwood that is clear of nodes, warrens,
   * landmarks, the Greenwood places, the Hollow Stair's ground and the monsters' haunts (a wider search around the
   * town if the west is crowded). Solid; entered from below.
   */
  private placeLodge() {
    this.placeHouseOut('lodge', 'Trophy Lodge', TOWN_X - TOWN_R - 5, TOWN_Y - 4);
  }

  /**
   * A house of the wilds just outside the walls (the Trophy Lodge's rules, placeLodge): the nearest open 4x3 patch of the
   * Greenwood to (tx, ty) by them. Solid; entered from below. Nothing happens when no patch fits.
   */
  private placeHouseOut(id: 'lodge' | 'yard', name: string, tx: number, ty: number, haunt = 3, maxD = Infinity, room = 9): boolean {
    const W = 4;
    const H = 3;
    const decorAt = new Set(this.decor.map((d) => this.idx(d.x, d.y)));
    const landmark = new Set(this.decor.filter((d) => d.kind === 'signpost' || d.kind === 'menhir' || d.kind === 'pillar').map((d) => this.idx(d.x, d.y)));
    const door = (bx: number, by: number) => {
      const x = bx + Math.floor(W / 2);
      const y = by + H;
      if (!this.inBounds(x, y)) return false;
      const i = this.idx(x, y);
      return !!this.reach[i] && this.walkable(x, y) && !this.nodeAt.has(i) && !this.warrenAt.has(i);
    };
    const ok = (bx: number, by: number) => {
      if (!door(bx, by)) return false;
      for (let y = by - 1; y <= by + H; y++)
        for (let x = bx - 1; x <= bx + W; x++) {
          if (!this.inBounds(x, y) || this.inTownRect(x, y)) return false;
          const i = this.idx(x, y);
          const t = this.tiles[i];
          const inside = y >= by && y < by + H && x >= bx && x < bx + W;
          if (this.zone[i] !== 1) return false;
          if (t === T.WATER || t === T.DEEP || t === T.LAVA || t === T.WALL || t === T.BRIDGE || t === T.ICE || t === T.SAND) return false;
          if (inside && t === T.ROAD) return false;
          // trees and bushes can be cleared; nodes, warrens and landmark pieces can't
          if (landmark.has(i) || this.nodeAt.has(i) || this.warrenAt.has(i)) return false;
          if ((!this.reach[i] || this.solid[i]) && !decorAt.has(i)) return false;
          if (this.stations.some((s) => x >= s.bx - 1 && x <= s.bx + s.w && y >= s.by - 1 && y <= s.by + s.h)) return false;
        }
      // monsters keep their distance: a spawner or a camp at the door would make the bench a battlefield
      if (this.spawners.some((s) => s.x >= bx - haunt && s.x <= bx + W + haunt - 1 && s.y >= by - haunt && s.y <= by + H + haunt - 1)) return false;
      if (this.camps.some((c) => Math.hypot(c.x - bx, c.y - by) < 12)) return false;
      // the Greenwood places near town (a lookout, a cairn, a stump, a den) and the Hollow Stair's dig site keep their ground
      if (this.places.some((p) => Math.hypot(p.x - (bx + W / 2), p.y - (by + H / 2)) < room)) return false;
      if (Math.abs(bx + W / 2 - (TOWN_X + TOWN_R + 6)) <= room && Math.abs(by + H / 2 - (TOWN_Y + 4)) <= room) return false;
      return ![...this.rings, ...this.ruins].some((c) => Math.hypot(c.x - bx, c.y - by) < 8);
    };
    const cands: [number, number, number][] = [];
    for (let by = TOWN_Y - TOWN_R - 14; by <= TOWN_Y + TOWN_R + 12; by++)
      for (let bx = TOWN_X - TOWN_R - 16; bx <= TOWN_X + TOWN_R + 12; bx++) cands.push([bx, by, Math.hypot(bx + W / 2 - tx, by + H / 2 - ty)]);
    cands.sort((a, b) => a[2] - b[2]);
    const c = cands.find(([bx, by, d]) => d <= maxD && ok(bx, by));
    if (!c) return false;
    const [bx, by] = c;
    this.decor = this.decor.filter((d) => !(d.x >= bx - 1 && d.x <= bx + W && d.y >= by - 1 && d.y <= by + H));
    for (let y = by - 1; y <= by + H; y++)
      for (let x = bx - 1; x <= bx + W; x++) {
        const i = this.idx(x, y);
        const inside = y >= by && y < by + H && x >= bx && x < bx + W;
        if (inside) this.solid[i] = 1;
        else ((this.solid[i] = 0), (this.reach[i] = 1));
      }
    this.stations.push({ id, name, bx, by, w: W, h: H, x: bx + Math.floor(W / 2), y: by + H });
    return true;
  }

  /** Is (x, y) open ground for a landmark piece: walkable, reachable, in zone `z`, off the roads and clear of the rest? */
  private landmarkOk(x: number, y: number, z: number, clear: number) {
    if (x < 4 || y < 4 || x > MAP_W - 5 || y > MAP_H - 5) return false;
    const i = this.idx(x, y);
    const t = this.tiles[i];
    if (this.zone[i] !== z || !this.reach[i] || !this.walkable(x, y)) return false;
    if (t === T.ROAD || t === T.BRIDGE || t === T.ICE || t === T.SAND) return false;
    if (Math.hypot(x - TOWN_X, y - TOWN_Y) < TOWN_R + 10) return false;
    const near = (px: number, py: number) => Math.abs(px - x) <= clear && Math.abs(py - y) <= clear;
    if (this.nodes.some((n) => near(n.x, n.y)) || this.spawners.some((sp) => near(sp.x, sp.y))) return false;
    if (this.camps.some((c) => near(c.x, c.y)) || this.warrens.some((w) => near(w.x, w.y))) return false;
    if (this.stations.some((st) => Math.abs(st.x - x) < clear + 6 && Math.abs(st.y - y) < clear + 6)) return false;
    return !this.decor.some((d) => Math.abs(d.x - x) <= 1 && Math.abs(d.y - y) <= 1 && (d.kind === 'signpost' || d.kind === 'menhir' || d.kind === 'pillar'));
  }

  /** Every tile of the square of radius `r` around (x, y) is open walkable ground (a solid piece never cuts a path). */
  private openAround(x: number, y: number, r: number) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (!this.walkable(x + dx, y + dy)) return false;
    return true;
  }

  /**
   * Would making (x, y) solid keep its open orthogonal neighbours linked to each other within a few tiles? If so, no
   * path anywhere is cut by it (any route through the tile can step around).
   */
  private keepsLinked(x: number, y: number) {
    const R = 4;
    const nb: number[] = [];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (this.walkable(x + dx, y + dy)) nb.push(this.idx(x + dx, y + dy));
    if (nb.length <= 1) return true;
    const seen = new Set<number>([nb[0]]);
    const q = [nb[0]];
    const blocked = this.idx(x, y);
    while (q.length) {
      const i = q.pop()!;
      const cx = i % MAP_W;
      const cy = (i / MAP_W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (Math.abs(nx - x) > R || Math.abs(ny - y) > R || !this.walkable(nx, ny)) continue;
        const ni = this.idx(nx, ny);
        if (ni === blocked || seen.has(ni)) continue;
        seen.add(ni);
        q.push(ni);
      }
    }
    return nb.every((i) => seen.has(i));
  }

  private placeLandmarks(r: RNG) {
    // signposts where roads fork, outside the walls, well apart
    const signs: { x: number; y: number }[] = [];
    const road = (x: number, y: number) => this.inBounds(x, y) && this.tiles[this.idx(x, y)] === T.ROAD;
    for (let y = 4; y < MAP_H - 4; y++)
      for (let x = 4; x < MAP_W - 4; x++) {
        if (!road(x, y) || Math.hypot(x - TOWN_X, y - TOWN_Y) < TOWN_R + 6) continue;
        const arms = +road(x + 1, y) + +road(x - 1, y) + +road(x, y + 1) + +road(x, y - 1);
        if (arms < 3 || signs.some((s) => Math.hypot(s.x - x, s.y - y) < 12)) continue;
        for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
          const sx = x + dx;
          const sy = y + dy;
          const i = this.idx(sx, sy);
          if (road(sx, sy) || this.tiles[i] === T.BRIDGE || !this.walkable(sx, sy) || this.zone[i] === 0 || this.decor.some((d) => d.x === sx && d.y === sy)) continue;
          // never on a herb patch, a spawner, a camp, a warren or a station's ground
          if (this.nodeAt.has(i) || this.spawners.some((p) => p.x === sx && p.y === sy) || this.camps.some((c) => c.x === sx && c.y === sy)) continue;
          if (this.warrens.some((p) => p.x === sx && p.y === sy) || this.stations.some((st) => sx >= st.bx - 1 && sx <= st.bx + st.w && sy >= st.by - 1 && sy <= st.by + st.h + 1)) continue;
          this.decor.push({ x: sx, y: sy, kind: 'signpost', v: dx < 0 ? 1 : 0 });
          signs.push({ x, y });
          break;
        }
      }
    // a piece only goes down if the open tiles around it stay linked to each other close by (it never cuts a path)
    const solidify = (x: number, y: number) => {
      const i = this.idx(x, y);
      if (!this.keepsLinked(x, y)) return false;
      this.solid[i] = 1;
      this.reach[i] = 0;
      return true;
    };
    // a ring of standing stones in each wild zone (two in the wide first ring)
    for (let z = 1; z <= 4; z++) {
      const want = z === 1 ? 2 : 1;
      let placed = 0;
      for (let k = 0; k < 4000 && placed < want; k++) {
        const x = r.int(8, MAP_W - 9);
        const y = r.int(8, MAP_H - 9);
        if (!this.landmarkOk(x, y, z, 5) || !this.openAround(x, y, 3)) continue;
        if (this.decor.some((d) => d.kind === 'menhir' && Math.hypot(d.x - x, d.y - y) < 30)) continue;
        // the ring's open ground must be all one zone, off the roads
        let ok = true;
        for (let dy = -3; dy <= 3 && ok; dy++) for (let dx = -3; dx <= 3 && ok; dx++) ok = this.landmarkOk(x + dx, y + dy, z, 0) || (dx === 0 && dy === 0);
        if (!ok) continue;
        const n = 6;
        const a0 = r.range(0, Math.PI);
        for (let s = 0; s < n; s++) {
          const a = a0 + (s / n) * Math.PI * 2;
          const sx = Math.round(x + Math.cos(a) * 2.6);
          const sy = Math.round(y + Math.sin(a) * 2.6);
          if (this.solid[this.idx(sx, sy)] || !solidify(sx, sy)) continue;
          this.decor.push({ x: sx, y: sy, kind: 'menhir', v: r.int(0, 2) });
        }
        this.rings.push({ x, y, z });
        placed++;
      }
    }
    // ruins of an older realm in the marsh and the ashlands: a few broken pillars
    for (const z of [2, 3]) {
      let placed = 0;
      for (let k = 0; k < 4000 && placed < 2; k++) {
        const x = r.int(8, MAP_W - 9);
        const y = r.int(8, MAP_H - 9);
        if (!this.landmarkOk(x, y, z, 4) || !this.openAround(x, y, 2)) continue;
        if (this.decor.some((d) => (d.kind === 'pillar' || d.kind === 'menhir') && Math.hypot(d.x - x, d.y - y) < 24)) continue;
        const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
        for (let ci = 0; ci < corners.length; ci++) {
          const [dx, dy] = corners[ci];
          if (ci > 0 && r.chance(0.25)) continue; // some have fallen away entirely
          if (!this.openAround(x + dx, y + dy, 1) || this.decor.some((d) => d.x === x + dx && d.y === y + dy)) continue;
          if (!solidify(x + dx, y + dy)) continue;
          this.decor.push({ x: x + dx, y: y + dy, kind: 'pillar', v: r.int(0, 2) });
        }
        this.ruins.push({ x, y, z });
        placed++;
      }
    }
  }

  /** Step 31 (data/firstwalks.ts SOLO_WALKS; the rules: firstwalks.ts). Haunts of one land change places, so the road's campsites stay where they were; no camp moves. */
  private settleWalks() {
    // (another seed's places stand elsewhere: the same rules, round them)
    const at = (id: string) => this.places.find((p) => p.id === id);
    const walks = { ...SOLO_WALKS, feet: SOLO_WALKS.feet.filter((f) => at(f.id)).map((f) => ({ id: f.id, at: [at(f.id)!.x - TOWN_X, at(f.id)!.y - TOWN_Y] as const })) };
    const camped = this.campSites();
    const near = (list: readonly { x: number; y: number }[], x: number, y: number, r: number) => list.some((a) => Math.hypot(a.x - x, a.y - y) < r);
    const rags = clearWalks({
      walks,
      town: { x: TOWN_X, y: TOWN_Y },
      spawners: this.spawners.filter((s) => s.def.behavior !== 'hurl'),
      camps: this.camps,
      reach: 40,
      campOk: () => false,
      // (no nearer the town, nor by another place; a nest keeps 10 tiles off a camp; the deep wood's snagroots stay there)
      swapOk: (s, q) => q.def.id !== 'snagroot' && Math.hypot(q.x - TOWN_X, q.y - TOWN_Y) >= Math.hypot(s.x - TOWN_X, s.y - TOWN_Y) && !near(this.places, q.x, q.y, 9)
        && !((s.def.nests || q.def.nests) && (near(this.camps, q.x, q.y, 10) || near(this.camps, s.x, s.y, 10))) && s.def.zone === q.def.zone && this.zone[this.idx(s.x, s.y)] === this.zone[this.idx(q.x, q.y)],
      ragOk: (x, y) => !!this.reach[this.idx(x, y)] && this.openAround(x, y, 1) && !this.nearRoad(x, y, 1) && !near(this.nodes, x, y, 1.5) && !near(this.decor, x, y, 1.5) && !near(this.spawners, x, y, 2) && !near(this.camps, x, y, 5) && !near(this.places, x, y, 3) && !(this.croft && Math.hypot(this.croft.gx - x, this.croft.gy - y) < 14) && !near(camped, x, y, 4.5),
    });
    for (const { x, y } of rags) this.decor.push({ x, y, kind: 'rag' });
  }

  /** No named beast rises at the foot of the first places (Game.spawnMonster). */
  calmAt(x: number, y: number): boolean {
    return (this.places ?? []).some((p) => SOLO_WALKS.feet.some((f) => f.id === p.id) && Math.hypot(p.x - x, p.y - y) < WALK_ROOM.named.foot);
  }

  /** Open ground for a place: walkable ground of zone `z` with room around it, clear of what else stands there. */
  private placeOk(x: number, y: number, z = 1) {
    if (x < 6 || y < 6 || x > MAP_W - 7 || y > MAP_H - 7) return false;
    const i = this.idx(x, y);
    const t = this.tiles[i];
    if (this.zone[i] !== z || !this.reach[i] || !this.walkable(x, y)) return false;
    if (t === T.ROAD || t === T.BRIDGE || t === T.SAND || t === T.ICE) return false;
    if (Math.hypot(x - TOWN_X, y - TOWN_Y) < TOWN_R + 4 || !this.openAround(x, y, 1)) return false;
    const within = (px: number, py: number, r: number) => Math.abs(px - x) <= r && Math.abs(py - y) <= r;
    if (this.decor.some((d) => within(d.x, d.y, d.kind === 'signpost' || d.kind === 'menhir' || d.kind === 'pillar' ? 3 : 1))) return false;
    if (this.nodes.some((n) => within(n.x, n.y, 2)) || this.spawners.some((sp) => within(sp.x, sp.y, 2))) return false;
    if (this.warrens.some((w) => within(w.x, w.y, 3)) || this.camps.some((c) => within(c.x, c.y, 6))) return false;
    return !this.stations.some((st) => x >= st.bx - 4 && x <= st.bx + st.w + 3 && y >= st.by - 4 && y <= st.by + st.h + 4);
  }

  /**
   * Greenwood places: each PLACES entry on open ground of the first wild zone, within its distance band from town,
   * spread around the walls (each first tries its own quarter, turned by the seed), clear of nodes, spawners, warrens,
   * camps, stations, landmarks and the Hollow Stair's mouth. Its piece is solid, so it only goes where no path is cut.
   */
  private placePlaces(r: RNG) {
    const turn = r.range(0, Math.PI * 2);
    const green = PLACES.filter((p) => placeZone(p) === 1 && !p.grove);
    const n = green.length;
    // keep clear of the ground where the Hollow Stair entrance is dug (dungeon.ts searches around this spot)
    const sx = TOWN_X + TOWN_R + 6;
    const sy = TOWN_Y + 4;
    const road = (x: number, y: number, rad: number) => {
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) if (this.tile(x + dx, y + dy) === T.ROAD) return true;
      return false;
    };
    for (let pi = 0; pi < n; pi++) {
      const def = green[pi];
      for (let k = 0; k < 4000; k++) {
        const a = k < 2500 ? turn + ((pi + r.next()) / n) * Math.PI * 2 : r.range(0, Math.PI * 2);
        const d = r.range(def.ring[0], def.ring[1]);
        const x = Math.round(TOWN_X + Math.cos(a) * d);
        const y = Math.round(TOWN_Y + Math.sin(a) * d);
        if (Math.abs(x - sx) <= 7 && Math.abs(y - sy) <= 7) continue;
        if (!this.placeOk(x, y) || this.places.some((p) => Math.hypot(p.x - x, p.y - y) < 14)) continue;
        if (def.road && !road(x, y, def.road)) continue;
        if (!this.keepsLinked(x, y)) continue;
        const i = this.idx(x, y);
        this.solid[i] = 1;
        this.reach[i] = 0;
        this.decor.push({ x, y, kind: def.kind });
        this.places.push({ id: def.id, x, y });
        break;
      }
    }
    // First hours 3: the outer zones' landmarks (the same stream, after the Greenwood's, so those stay where they were)
    this.placeWildPlaces(r, road);
  }

  /**
   * The outer zones' places: each on open ground of its own zone, within its distance band from town (or from the
   * place it belongs to: a sleeper's pages lie around him), well clear of the roads out of town (other settlements
   * and travellers keep to those), of camps, the old ruins and the stone rings. A boat keeps to the water's edge.
   * The piece is solid, so it only goes where no path is cut.
   */
  private placeWildPlaces(r: RNG, road: (x: number, y: number, rad: number) => boolean) {
    const water = (x: number, y: number, rad: number) => {
      for (let dy = -rad; dy <= rad; dy++)
        for (let dx = -rad; dx <= rad; dx++) {
          const t = this.tile(x + dx, y + dy);
          if (t === T.WATER || t === T.DEEP) return true;
        }
      return false;
    };
    for (const def of PLACES) {
      const z = placeZone(def);
      if (z === 1 || def.late || def.last) continue;
      const anchor = def.near ? this.places.find((p) => p.id === def.near) : undefined;
      if (def.near && !anchor) continue;
      const ox = anchor ? anchor.x : TOWN_X;
      const oy = anchor ? anchor.y : TOWN_Y;
      for (let k = 0; k < 6000; k++) {
        const a = r.range(0, Math.PI * 2);
        const d = r.range(def.ring[0], def.ring[1]);
        const x = Math.round(ox + Math.cos(a) * d);
        const y = Math.round(oy + Math.sin(a) * d);
        if (!this.placeOk(x, y, z) || road(x, y, 5)) continue;
        // a sleeper's pages lie a few strides apart; the zones' landmarks keep well apart from each other
        if (this.places.some((p) => Math.hypot(p.x - x, p.y - y) < (anchor ? 5 : 20))) continue;
        if (this.camps.some((c) => Math.hypot(c.x - x, c.y - y) < 9)) continue;
        if ([...this.rings, ...this.ruins].some((c) => Math.hypot(c.x - x, c.y - y) < 8)) continue;
        if (this.spawners.some((sp) => Math.abs(sp.x - x) <= 3 && Math.abs(sp.y - y) <= 3)) continue;
        // the boat wants water close by (relaxed late on, so a dry seed still gets its skiff)
        if (def.water && k < 4500 && !water(x, y, def.water)) continue;
        if (!this.keepsLinked(x, y)) continue;
        const i = this.idx(x, y);
        this.solid[i] = 1;
        this.reach[i] = 0;
        this.decor.push({ x, y, kind: def.kind });
        this.places.push({ id: def.id, x, y });
        break;
      }
    }
  }

  /**
   * First hours 4 (step 20): the late places, each on open ground of its own zone within its distance band from town.
   * Placed after everything else, so they move nothing; they keep clear of it instead: LATE_ROAD tiles from any road
   * or bridge (every spot a road camp could be pitched on lies within 4 of a road and keeps 8 from a place, so the
   * realm's campsites stay where they are), the other places, camps, the old ruins and the stone rings, the haunts
   * (the Greenwood's nests too), the stockade, the croft and the stations. The piece is solid and cuts no path.
   * Finding no room is fine (other seeds): the place is simply absent.
   */
  private placeLatePlaces(r: RNG, last = false) {
    const LATE_ROAD = 12;
    const roadNear = (x: number, y: number) => {
      for (let dy = -LATE_ROAD; dy <= LATE_ROAD; dy++)
        for (let dx = -LATE_ROAD; dx <= LATE_ROAD; dx++) {
          const t = this.tile(x + dx, y + dy);
          if (t === T.ROAD || t === T.BRIDGE) return true;
        }
      return false;
    };
    const nearRect = (x: number, y: number, bx: number, by: number, bw: number, bh: number, m: number) => x >= bx - m && x < bx + bw + m && y >= by - m && y < by + bh + m;
    for (const def of PLACES) {
      if (last ? !def.last : !def.late) continue;
      const z = placeZone(def);
      for (let k = 0; k < 8000; k++) {
        const a = r.range(0, Math.PI * 2);
        const d = r.range(def.ring[0], def.ring[1]);
        const x = Math.round(TOWN_X + Math.cos(a) * d);
        const y = Math.round(TOWN_Y + Math.sin(a) * d);
        // (not hard against the map's edge, where the view runs out)
        if (x < 10 || y < 10 || x > MAP_W - 11 || y > MAP_H - 11) continue;
        if (!this.placeOk(x, y, z) || !this.openAround(x, y, 2)) continue;
        if (this.places.some((p) => Math.hypot(p.x - x, p.y - y) < 20)) continue;
        if (this.camps.some((c) => Math.hypot(c.x - x, c.y - y) < 10)) continue;
        if ([...this.rings, ...this.ruins].some((c) => Math.hypot(c.x - x, c.y - y) < 9)) continue;
        if (this.spawners.some((sp) => Math.hypot(sp.x - x, sp.y - y) < 6)) continue;
        const o = this.outpost;
        const c = this.croft;
        if ((o && nearRect(x, y, o.bx, o.by, o.w, o.h, 8)) || (c && nearRect(x, y, c.bx, c.by, c.w, c.h, 8))) continue;
        if (roadNear(x, y) || !this.keepsLinked(x, y)) continue;
        const i = this.idx(x, y);
        this.solid[i] = 1;
        this.reach[i] = 0;
        this.decor.push({ x, y, kind: def.kind });
        this.places.push({ id: def.id, x, y });
        break;
      }
    }
  }

  /**
   * First hours 6 (step 28): each `grove` place on open ground of its zone, with a node of its kind close by (not
   * hard against it). No distance band from town: the zone's open ground and what grows on it decide, so any region
   * with that node can host one. The late places' clearances, but closer to the roads (a road campsite near one may
   * move: campsites are not saved).
   */
  private placeGrovePlaces(r: RNG, step = 28) {
    for (const def of PLACES) {
      if (!def.grove || (def.grove.step ?? 28) !== step) continue;
      const z = placeZone(def);
      const [lo, hi] = def.grove.r;
      const trees = this.nodes.filter((n) => n.def.id === def.grove!.node && this.zoneAt(n.x, n.y) === z);
      if (!trees.length) continue;
      // (relaxed late on: farther from the trees, closer to the roads and the other places, so a crowded seed still has one)
      for (let k = 0; k < 9000; k++) {
        const loose = k >= 6000;
        const t = trees[Math.floor(r.next() * trees.length)];
        const reach = loose ? hi * 2 : hi;
        const x = t.x + Math.round(r.range(-reach, reach));
        const y = t.y + Math.round(r.range(-reach, reach));
        const d = Math.hypot(x - t.x, y - t.y);
        if (d < lo || d > reach) continue;
        // (in the woods, roads are never far: a grove place keeps GROVE_ROAD tiles off them, and 14 from the other places)
        // (step 30's keep the late places' 12: every road campsite stays)
        if (this.lateSpotOk(x, y, z, step === 30 ? 12 : loose ? 2 : GROVE_ROAD, loose ? 10 : 14)) {
          this.settlePlace(def.id, def.kind, x, y);
          break;
        }
      }
    }
  }

  /** The late places' ground rules (step 20): open, off the roads, clear of the other places, camps, sites and walls. */
  private lateSpotOk(x: number, y: number, z: number, LATE_ROAD = 12, gap = 20) {
    if (x < 10 || y < 10 || x > MAP_W - 11 || y > MAP_H - 11) return false;
    if (!this.placeOk(x, y, z) || !this.openAround(x, y, 2)) return false;
    if (this.places.some((p) => Math.hypot(p.x - x, p.y - y) < gap)) return false;
    if (this.camps.some((c) => Math.hypot(c.x - x, c.y - y) < 10)) return false;
    if ([...this.rings, ...this.ruins].some((c) => Math.hypot(c.x - x, c.y - y) < 9)) return false;
    if (this.spawners.some((sp) => Math.hypot(sp.x - x, sp.y - y) < 6)) return false;
    const near = (b: { bx: number; by: number; w: number; h: number } | null | undefined, m: number) => !!b && x >= b.bx - m && x < b.bx + b.w + m && y >= b.by - m && y < b.by + b.h + m;
    if (this.outposts.some((o) => near(o, 8)) || near(this.croft, 8)) return false;
    for (let dy = -LATE_ROAD; dy <= LATE_ROAD; dy++)
      for (let dx = -LATE_ROAD; dx <= LATE_ROAD; dx++) {
        const t = this.tile(x + dx, y + dy);
        if (t === T.ROAD || t === T.BRIDGE) return false;
      }
    return this.keepsLinked(x, y);
  }

  /** Stand a place's solid piece at (x, y). */
  private settlePlace(id: string, kind: PlaceKind, x: number, y: number) {
    const i = this.idx(x, y);
    this.solid[i] = 1;
    this.reach[i] = 0;
    this.decor.push({ x, y, kind });
    this.places.push({ id, x, y });
  }

  /** A few camp sites per wild zone, on open reachable ground well apart from each other and the town. */
  private placeCamps(r: RNG) {
    const PER_ZONE = 3;
    for (let z = 1; z <= 4; z++) {
      const zd = ZONES[z];
      let placed = 0;
      for (let k = 0; k < 6000 && placed < PER_ZONE; k++) {
        const x = r.int(6, MAP_W - 7);
        const y = r.int(6, MAP_H - 7);
        const i = this.idx(x, y);
        if (this.zone[i] !== z || !this.reach[i] || !this.walkable(x, y)) continue;
        if (Math.hypot(x - TOWN_X, y - TOWN_Y) < TOWN_R + 16) continue;
        let open = 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (this.walkable(x + dx, y + dy) && this.zone[this.idx(x + dx, y + dy)] === z) open++;
        if (open < 20) continue;
        if (this.camps.some((c) => Math.hypot(c.x - x, c.y - y) < 22)) continue;
        if (this.nodes.some((n) => Math.abs(n.x - x) < 4 && Math.abs(n.y - y) < 4)) continue;
        if (this.warrens.some((w) => Math.abs(w.x - x) < 5 && Math.abs(w.y - y) < 5)) continue;
        if (this.stations.some((st) => Math.abs(st.x - x) < 8 && Math.abs(st.y - y) < 8)) continue;
        // as tough as the ordinary camps around it, a little more
        let near = -1;
        let nd = Infinity;
        for (const sp of this.spawners) {
          if (this.zoneAt(sp.x, sp.y) !== z) continue;
          const d = Math.hypot(sp.x - x, sp.y - y);
          if (d < nd) (nd = d), (near = sp.level);
        }
        const level = Math.max(zd.minLevel, Math.min(zd.maxLevel, (near < 0 ? Math.round((zd.minLevel + zd.maxLevel) / 2) : near) + 2));
        this.camps.push({ i: this.camps.length, x, y, zone: z, level });
        placed++;
      }
    }
  }

  /** Nearest open 5x4 patch outside the walls for the Guild Hall. Solid; entered from below. */
  private placeGuildHall() {
    const W = 5;
    const H = 4;
    const decorAt = new Set(this.decor.map((d) => this.idx(d.x, d.y)));
    /** The doorstep: a free tile under the hall's middle (or just beside it). */
    const door = (bx: number, by: number) => [bx + 2, bx + 1, bx + 3].find((ex) => this.inBounds(ex, by + H) && this.reach[this.idx(ex, by + H)] && this.walkable(ex, by + H) && !this.nodeAt.has(this.idx(ex, by + H)));
    // keep clear of the ground where the Hollow Stair entrance is dug (dungeon.ts searches around this spot)
    const sx = TOWN_X + TOWN_R + 6;
    const sy = TOWN_Y + 4;
    const ok = (bx: number, by: number) => {
      if (door(bx, by) == null) return false;
      if (bx - 1 <= sx + 5 && bx + W >= sx - 5 && by - 1 <= sy + 5 && by + H >= sy - 5) return false;
      for (let y = by - 1; y <= by + H; y++)
        for (let x = bx - 1; x <= bx + W; x++) {
          if (!this.inBounds(x, y) || this.inTownRect(x, y)) return false;
          const i = this.idx(x, y);
          const t = this.tiles[i];
          const inside = y >= by && y < by + H && x >= bx && x < bx + W;
          if (t === T.WATER || t === T.DEEP || t === T.LAVA || t === T.WALL || t === T.BRIDGE || t === T.ICE) return false;
          if (inside && t === T.ROAD) return false;
          if (!this.reach[i] && !decorAt.has(i) && !this.nodeAt.has(i)) return false;
          // gathering nodes and warrens may sit beside the hall, never under it
          if (inside && (this.nodeAt.has(i) || this.warrenAt.has(i))) return false;
          if (this.solid[i] && !decorAt.has(i) && !this.nodeAt.has(i)) return false;
          if (this.spawners.some((s) => Math.abs(s.x - x) <= 2 && Math.abs(s.y - y) <= 2)) return false;
          if (this.stations.some((s) => x >= s.bx - 1 && x <= s.bx + s.w && y >= s.by - 1 && y <= s.by + s.h)) return false;
        }
      return true;
    };
    const tx = TOWN_X;
    const ty = TOWN_Y;
    const cands: [number, number, number][] = [];
    for (let by = TOWN_Y - TOWN_R - 14; by <= TOWN_Y + TOWN_R + 12; by++)
      for (let bx = TOWN_X - TOWN_R - 16; bx <= TOWN_X + TOWN_R + 12; bx++) cands.push([bx, by, Math.hypot(bx + W / 2 - tx, by + H / 2 - ty)]);
    cands.sort((a, b) => a[2] - b[2]);
    const c = cands.find(([bx, by]) => ok(bx, by));
    if (!c) return;
    const [bx, by] = c;
    this.decor = this.decor.filter((d) => !(d.x >= bx - 1 && d.x <= bx + W && d.y >= by - 1 && d.y <= by + H));
    for (let y = by - 1; y <= by + H; y++)
      for (let x = bx - 1; x <= bx + W; x++) {
        const i = this.idx(x, y);
        const inside = y >= by && y < by + H && x >= bx && x < bx + W;
        if (inside) this.solid[i] = 1;
        else if (!this.nodeAt.has(i)) ((this.solid[i] = 0), (this.reach[i] = 1));
      }
    this.stations.push({ id: 'guildhall', name: 'Guild Hall', bx, by, w: W, h: H, x: door(bx, by)!, y: by + H });
  }

  /** Can a warren sit on this tile? Open, reachable ground of zone `z`, clear of nodes, camps, the field and roads. */
  private warrenOk(x: number, y: number, z: number) {
    if (!this.inBounds(x, y)) return false;
    const i = this.idx(x, y);
    const t = this.tiles[i];
    if (this.zone[i] !== z || !this.reach[i] || !this.walkable(x, y) || t === T.ROAD || t === T.BRIDGE || t === T.ICE || t === T.SAND) return false;
    if (Math.hypot(x - TOWN_X, y - TOWN_Y) < TOWN_R + 4) return false;
    if (this.nodeAt.has(i) || this.nodes.some((n) => Math.abs(n.x - x) < 2 && Math.abs(n.y - y) < 2)) return false;
    if (this.spawners.some((s) => Math.abs(s.x - x) < 3 && Math.abs(s.y - y) < 3)) return false;
    if (this.stations.some((s) => x >= s.bx - 1 && x <= s.bx + s.w && y >= s.by - 1 && y <= s.by + s.h)) return false;
    return !this.warrens.some((w) => Math.hypot(w.x - x, w.y - y) < 9);
  }

  private addWarren(x: number, y: number, tier: number) {
    const i = this.idx(x, y);
    this.decor = this.decor.filter((d) => !(d.x === x && d.y === y));
    const w: Warren = { i: this.warrens.length, x, y, tier };
    this.warrens.push(w);
    this.warrenAt.set(i, w);
  }

  /** A handful of warrens per zone (the zone's own critter), plus two beginner warrens close to the walls. */
  private placeWarrens(r: RNG) {
    for (const [sx, sy] of [
      [TOWN_X - 16, TOWN_Y - 10],
      [TOWN_X + 17, TOWN_Y + 10],
    ])
      for (let k = 0; k < 80; k++) {
        const x = sx + r.int(-4, 4);
        const y = sy + r.int(-4, 4);
        if (!this.warrenOk(x, y, 1)) continue;
        this.addWarren(x, y, 1);
        break;
      }
    const want = [0, 6, 6, 6, 6];
    for (const t of TRAP_TIERS) {
      let placed = 0;
      for (let k = 0; k < 6000 && placed < want[t.zone]; k++) {
        const x = r.int(4, MAP_W - 5);
        const y = r.int(4, MAP_H - 5);
        if (!this.warrenOk(x, y, t.zone)) continue;
        this.addWarren(x, y, t.tier);
        placed++;
      }
    }
  }

  /** Find the nearest open 6x2 patch of grass outside the north wall for the Tilled Field (walkable, never solid). */
  private placeField() {
    const W = 6;
    const H = 2;
    const decorAt = new Set(this.decor.map((d) => this.idx(d.x, d.y)));
    const ok = (bx: number, by: number, camp: number) => {
      // the spot where you stand to tend it must already be reachable
      const si = this.idx(bx + 1, by + H);
      if (!this.inBounds(bx + 1, by + H) || !this.reach[si] || !this.walkable(bx + 1, by + H)) return false;
      for (let y = by - 1; y <= by + H; y++)
        for (let x = bx - 1; x <= bx + W; x++) {
          if (!this.inBounds(x, y) || this.inTownRect(x, y)) return false;
          const i = this.idx(x, y);
          const t = this.tiles[i];
          if (this.zone[i] !== 1 || (t !== T.GRASS && t !== T.DARKGRASS)) return false;
          // trees and bushes can be cleared; gathering nodes and monster camps can't
          if (this.solid[i] && !decorAt.has(i)) return false;
          if (this.nodeAt.has(i) || this.nodes.some((n) => Math.abs(n.x - x) <= 1 && Math.abs(n.y - y) <= 1)) return false;
          if (this.spawners.some((s) => Math.abs(s.x - x) <= camp && Math.abs(s.y - y) <= camp)) return false;
        }
      return true;
    };
    const cands: [number, number, number][] = [];
    for (let by = TOWN_Y - TOWN_R - 16; by <= TOWN_Y + TOWN_R + 14; by++)
      for (let bx = TOWN_X - TOWN_R - 18; bx <= TOWN_X + TOWN_R + 12; bx++) cands.push([bx, by, Math.hypot(bx + W / 2 - (TOWN_X + 6), by + 1 - (TOWN_Y - TOWN_R - 4))]);
    cands.sort((a, b) => a[2] - b[2]);
    // prefer a spot away from monster camps (wandering beasts steal clicks), but stay close to the walls
    let c: [number, number, number] | undefined;
    for (const camp of [4, 3, 2]) if (!c) c = cands.find(([bx, by]) => Math.hypot(bx + W / 2 - TOWN_X, by + 1 - TOWN_Y) < 24 && ok(bx, by, camp));
    c ??= cands.find(([bx, by]) => ok(bx, by, 1));
    if (!c) return;
    const [bx, by] = c;
    const inRect = (x: number, y: number) => x >= bx - 1 && x <= bx + W && y >= by - 1 && y <= by + H;
    this.decor = this.decor.filter((d) => !inRect(d.x, d.y));
    const cleared: number[] = [];
    for (let y = by - 1; y <= by + H; y++)
      for (let x = bx - 1; x <= bx + W; x++) {
        const i = this.idx(x, y);
        if (y >= by && y < by + H && x >= bx && x < bx + W) this.tiles[i] = T.GRASS;
        this.solid[i] = 0;
        if (!this.reach[i]) cleared.push(i);
      }
    // newly opened tiles join the reachable area
    for (let pass = 0; pass < 12 && cleared.length; pass++)
      for (let k = cleared.length - 1; k >= 0; k--) {
        const i = cleared[k];
        if (this.hasReachableNeighbor(i % MAP_W, (i / MAP_W) | 0)) {
          this.reach[i] = 1;
          cleared.splice(k, 1);
        }
      }
    this.stations.push({ id: 'field', name: 'Tilled Field', bx, by, w: W, h: H, x: bx + 1, y: by + H });
  }

  /** Tile of plot `i` on the Tilled Field (player plots are the 3 left columns, 2 rows). */
  plotTile(i: number): [number, number] | null {
    const f = this.stations.find((s) => s.id === 'field');
    if (!f) return null;
    return [f.bx + (i % 3), f.by + Math.floor(i / 3)];
  }

  private inTownRect(x: number, y: number) {
    return Math.abs(x - TOWN_X) <= TOWN_R && Math.abs(y - TOWN_Y) <= TOWN_R;
  }

  private buildTown() {
    for (let y = TOWN_Y - TOWN_R; y <= TOWN_Y + TOWN_R; y++)
      for (let x = TOWN_X - TOWN_R; x <= TOWN_X + TOWN_R; x++) {
        const edge = Math.abs(x - TOWN_X) === TOWN_R || Math.abs(y - TOWN_Y) === TOWN_R;
        const gate = (Math.abs(x - TOWN_X) <= 1 || Math.abs(y - TOWN_Y) <= 1) && edge;
        this.tiles[this.idx(x, y)] = edge && !gate ? T.WALL : T.FLOOR;
        const cross = Math.abs(x - TOWN_X) <= 1 || Math.abs(y - TOWN_Y) <= 1;
        if (cross && !edge) this.tiles[this.idx(x, y)] = T.ROAD;
      }
    const b = (id: Station['id'], name: string, bx: number, by: number, w: number, h: number) => {
      for (let y = by; y < by + h; y++) for (let x = bx; x < bx + w; x++) this.solid[this.idx(x, y)] = 1;
      // interaction point: tile just below the building's middle
      this.stations.push({ id, name, bx, by, w, h, x: bx + Math.floor(w / 2), y: by + h });
    };
    b('market', 'Trading Post', TOWN_X - 9, TOWN_Y - 9, 6, 4);
    b('forge', 'Forge', TOWN_X + 4, TOWN_Y - 9, 5, 4);
    b('hearth', 'Hearth', TOWN_X - 9, TOWN_Y + 4, 5, 3);
    b('workbench', 'Workbench', TOWN_X + 4, TOWN_Y + 4, 5, 3);
    b('vendor', 'General Goods', TOWN_X - 9, TOWN_Y - 3, 3, 2);
    b('board', 'Realm Ledger', TOWN_X + 6, TOWN_Y - 3, 2, 1);
    b('vault', 'Vault', TOWN_X - 5, TOWN_Y - 3, 3, 2);
    b('contracts', 'Contract Board', TOWN_X + 6, TOWN_Y + 2, 2, 1);
    b('alembic', 'Alembic', TOWN_X + 4, TOWN_Y + 8, 4, 2);
    b('runestone', 'Runestone Circle', TOWN_X - 8, TOWN_Y + 8, 4, 2);
    this.decor.push({ x: TOWN_X - 2, y: TOWN_Y - 2, kind: 'lamp' }, { x: TOWN_X + 2, y: TOWN_Y + 2, kind: 'lamp' }, { x: TOWN_X + 2, y: TOWN_Y - 2, kind: 'lamp' }, { x: TOWN_X - 2, y: TOWN_Y + 2, kind: 'lamp' });
    this.decor.push({ x: TOWN_X - 1, y: TOWN_Y - TOWN_R + 1, kind: 'banner' }, { x: TOWN_X + 1, y: TOWN_Y - TOWN_R + 1, kind: 'banner' });
  }

  private floodReach() {
    const q: number[] = [this.idx(TOWN_X, TOWN_Y)];
    this.reach[q[0]] = 1;
    while (q.length) {
      const i = q.pop()!;
      const x = i % MAP_W;
      const y = (i / MAP_W) | 0;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = x + dx;
        const ny = y + dy;
        if (!this.walkable(nx, ny)) continue;
        const ni = this.idx(nx, ny);
        if (this.reach[ni]) continue;
        this.reach[ni] = 1;
        q.push(ni);
      }
    }
  }

  /** True if a reachable walkable tile is orthogonally adjacent. */
  private hasReachableNeighbor(x: number, y: number) {
    return [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ].some(([dx, dy]) => this.inBounds(x + dx, y + dy) && this.reach[this.idx(x + dx, y + dy)]);
  }

  private placeNodes(r: RNG) {
    const tries = 9000;
    const byZone: Record<number, number> = {};
    const cap = [0, 120, 110, 95, 90];
    for (let k = 0; k < tries; k++) {
      const x = r.int(4, MAP_W - 5);
      const y = r.int(4, MAP_H - 5);
      const i = this.idx(x, y);
      const z = this.zone[i];
      if (z === 0 || (byZone[z] ?? 0) >= cap[z]) continue;
      const t = this.tiles[i];
      // tier: mostly zone tier, sometimes one lower
      const tier = Math.max(1, z - (r.chance(0.25) ? 1 : 0));
      let def: GatherNodeDef | undefined;
      if (t === T.WATER || t === T.ICE) {
        if (!this.hasReachableNeighbor(x, y)) continue;
        if (t === T.ICE && this.reach[i]) continue;
        def = NODE_DEFS.find((n) => n.skill === 'fishing' && n.tier === tier);
      } else {
        if (!this.reach[i] || this.solid[i] || t === T.ROAD || t === T.BRIDGE) continue;
        if (Math.hypot(x - TOWN_X, y - TOWN_Y) < TOWN_R + 3) continue;
        const skill = r.chance(0.55) ? 'logging' : 'mining';
        def = NODE_DEFS.find((n) => n.skill === skill && n.tier === tier);
      }
      if (!def) continue;
      // spacing
      if (this.nodes.some((n) => Math.abs(n.x - x) < 3 && Math.abs(n.y - y) < 3)) continue;
      const node: GatherNode = { idx: this.nodes.length, def, x, y, charges: r.int(def.charges[0], def.charges[1]), respawnAt: 0, users: 0 };
      this.nodes.push(node);
      this.nodeAt.set(i, node);
      if (def.skill !== 'fishing') {
        this.solid[i] = 1;
        // keep it reachable from at least one side
      }
      byZone[z] = (byZone[z] ?? 0) + 1;
    }
    // Guarantee beginner nodes right outside town
    for (const [id, x, y] of STARTER_NODES) this.forceNode(id, x, y);
    // a starter pond
    for (let y = TOWN_Y + 14; y <= TOWN_Y + 17; y++)
      for (let x = TOWN_X - 17; x <= TOWN_X - 12; x++) {
        const i = this.idx(x, y);
        this.tiles[i] = (x === TOWN_X - 17 || x === TOWN_X - 12 || y === TOWN_Y + 17) && false ? T.SAND : T.WATER;
        this.solid[i] = 0;
        this.reach[i] = 0;
      }
    this.forceNode('fish_minnow', TOWN_X - 14, TOWN_Y + 14);
    this.forceNode('fish_minnow', TOWN_X - 12, TOWN_Y + 16);
  }

  private forceNode(id: string, x: number, y: number) {
    const def = NODE_DEFS.find((n) => n.id === id)!;
    const i = this.idx(x, y);
    if (this.nodeAt.has(i)) return;
    if (def.skill !== 'fishing') {
      this.tiles[i] = T.GRASS;
      this.solid[i] = 1;
      // clear surroundings so it is reachable
      for (const [dx, dy] of [
        [0, 1],
        [1, 0],
        [-1, 0],
        [0, -1],
      ]) {
        const j = this.idx(x + dx, y + dy);
        if (!this.nodeAt.has(j)) {
          this.solid[j] = 0;
          if (this.tiles[j] === T.WATER || this.tiles[j] === T.DEEP) this.tiles[j] = T.GRASS;
          this.reach[j] = 1;
        }
      }
    }
    this.decor = this.decor.filter((d) => !(Math.abs(d.x - x) <= 1 && Math.abs(d.y - y) <= 1));
    const node: GatherNode = { idx: this.nodes.length, def, x, y, charges: def.charges[1], respawnAt: 0, users: 0 };
    this.nodes.push(node);
    this.nodeAt.set(i, node);
  }

  /** Can a (non-solid) herb patch grow on this tile? */
  private herbOk(x: number, y: number, z: number) {
    if (!this.inBounds(x, y)) return false;
    const i = this.idx(x, y);
    const t = this.tiles[i];
    if (this.zone[i] !== z || !this.reach[i] || !this.walkable(x, y) || t === T.ROAD || t === T.BRIDGE || t === T.ICE) return false;
    if (Math.hypot(x - TOWN_X, y - TOWN_Y) < TOWN_R + 3) return false;
    if (this.spawners.some((s) => s.x === x && s.y === y)) return false;
    return !this.nodes.some((n) => Math.abs(n.x - x) < 3 && Math.abs(n.y - y) < 3);
  }

  private addHerb(def: GatherNodeDef, x: number, y: number, r: RNG) {
    const i = this.idx(x, y);
    this.decor = this.decor.filter((d) => !(d.x === x && d.y === y));
    const node: GatherNode = { idx: this.nodes.length, def, x, y, charges: r.int(def.charges[0], def.charges[1]), respawnAt: 0, users: 0 };
    this.nodes.push(node);
    this.nodeAt.set(i, node);
  }

  /** Herbs grow on open ground in every zone (one herb per tier). They never block paths. */
  private placeHerbs(r: RNG) {
    const herbs = NODE_DEFS.filter((n) => n.skill === 'herbalism');
    const want = [0, 24, 22, 20, 20];
    for (let z = 1; z <= 4; z++) {
      let placed = 0;
      for (let k = 0; k < 12000 && placed < want[z]; k++) {
        const x = r.int(4, MAP_W - 5);
        const y = r.int(4, MAP_H - 5);
        if (!this.herbOk(x, y, z)) continue;
        // the zone's own herb, sometimes the one below; always at least a few of the zone's own
        const tier = Math.max(1, z - (placed >= 6 && r.chance(0.25) ? 1 : 0));
        const def = herbs.find((h) => h.tier === tier);
        if (!def) continue;
        this.addHerb(def, x, y, r);
        placed++;
      }
    }
    // a couple of beginner patches right outside the walls
    const starts: [number, number][] = [
      [TOWN_X + 14, TOWN_Y - 13],
      [TOWN_X - 13, TOWN_Y - 14],
      [TOWN_X + 13, TOWN_Y + 14],
    ];
    for (const [sx, sy] of starts) {
      for (let k = 0; k < 60; k++) {
        const x = sx + r.int(-3, 3);
        const y = sy + r.int(-3, 3);
        if (!this.herbOk(x, y, 1)) continue;
        this.addHerb(herbs[0], x, y, r);
        break;
      }
    }
  }

  private placeSpawners(r: RNG) {
    const counts = [0, 60, 50, 45, 45];
    const ring: [number, number][] = [
      [0, 0],
      [TOWN_R + 3, 46],
      [42, 68],
      [64, 88],
      [84, 125],
    ];
    const add = (z: number, x: number, y: number, d: number) => {
      const zd = ZONES[z];
      // (the kinds that nest have haunts of their own: placeNests, step 19)
      const defs = MONSTERS.filter((m) => m.zone === z && !m.campOnly && !m.nests);
      const [r0, r1] = ring[z];
      const t = Math.min(1, Math.max(0, (d - r0) / (r1 - r0)));
      const level = Math.max(1, Math.min(zd.maxLevel, Math.round(zd.minLevel + (zd.maxLevel - zd.minLevel) * t + r.range(-1.5, 1.5))));
      const fit = defs.filter((m) => m.levelOffset <= level - zd.minLevel + 1);
      const def = fit.length ? fit[Math.max(0, fit.length - 1 - (r.chance(0.35) ? 1 : 0))] : defs[0];
      this.spawners.push({ idx: this.spawners.length, def, x, y, level, max: def.aggro === 0 ? 3 : r.int(1, 3), alive: 0, nextAt: 0 });
    };
    const ok = (x: number, y: number, z: number, minD: number) => {
      const i = this.idx(x, y);
      if (this.zone[i] !== z || !this.reach[i] || this.solid[i]) return false;
      if (Math.hypot(x - TOWN_X, y - TOWN_Y) < minD) return false;
      return !this.spawners.some((s) => Math.abs(s.x - x) < 5 && Math.abs(s.y - y) < 5);
    };
    // a gentle ring of easy monsters right outside the walls
    for (let k = 0, n = 0; k < 3000 && n < 14; k++) {
      const a = r.range(0, Math.PI * 2);
      const d = r.range(TOWN_R + 4, TOWN_R + 12);
      const x = Math.round(TOWN_X + Math.cos(a) * d);
      const y = Math.round(TOWN_Y + Math.sin(a) * d);
      if (!ok(x, y, 1, TOWN_R + 4)) continue;
      add(1, x, y, d);
      n++;
    }
    for (let z = 1; z <= 4; z++) {
      let placed = 0;
      for (let k = 0; k < 8000 && placed < counts[z]; k++) {
        const x = r.int(4, MAP_W - 5);
        const y = r.int(4, MAP_H - 5);
        if (!ok(x, y, z, TOWN_R + 7)) continue;
        add(z, x, y, Math.hypot(x - TOWN_X, y - TOWN_Y));
        placed++;
      }
    }
  }

  /** Nearest walkable tile next to (x,y) (used to approach solid things). */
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
      const d = Math.hypot(nx - fromX, ny - fromY) + (dx && dy ? 0.3 : 0);
      if (d < bd) {
        bd = d;
        best = [nx, ny];
      }
    }
    return best;
  }

  /** A* on 8-connected grid without corner cutting. Returns list of tile centers (excluding start). */
  findPath(sx: number, sy: number, tx: number, ty: number, maxIter = 8000): [number, number][] | null {
    sx = Math.floor(sx);
    sy = Math.floor(sy);
    if (!this.walkable(tx, ty)) return null;
    if (sx === tx && sy === ty) return [];
    const W = MAP_W;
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
      const x = i % W;
      const y = (i / W) | 0;
      const dx = Math.abs(x - tx);
      const dy = Math.abs(y - ty);
      return Math.max(dx, dy) + 0.414 * Math.min(dx, dy);
    };
    g.set(start, 0);
    push(h(start), start);
    let iter = 0;
    while (heap.length && iter++ < maxIter) {
      const [, cur] = pop();
      if (cur === goal) {
        const path: [number, number][] = [];
        let c = cur;
        while (c !== start) {
          path.push([c % W, (c / W) | 0]);
          c = came.get(c)!;
        }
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

  /** Random reachable walkable tile within a zone (for AI wandering). */
  randomTileInZone(r: RNG, z: number, near?: { x: number; y: number; rad: number }): [number, number] | null {
    for (let k = 0; k < 400; k++) {
      const x = near ? Math.round(near.x + r.range(-near.rad, near.rad)) : r.int(3, MAP_W - 4);
      const y = near ? Math.round(near.y + r.range(-near.rad, near.rad)) : r.int(3, MAP_H - 4);
      if (!this.inBounds(x, y)) continue;
      const i = this.idx(x, y);
      if (this.zone[i] === z && this.reach[i] && this.walkable(x, y)) return [x, y];
    }
    return null;
  }

  station(id: Station['id']): Station {
    return this.stations.find((s) => s.id === id)!;
  }
}
