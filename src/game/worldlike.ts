// Realm 2.0 R1.0 (docs/design/map2.md §8, §10): the read side of a world, the part the game, the sim and the renderer
// ask of the map. Today's solo `World` (world.ts) implements it; the big chunked world (R1.4, `BigWorld`) will too.
// Types only: no code, so world.ts can import it without a cycle. The ZONES / zoneAt audit: docs/design/r1-audit.md.
import type { RNG } from '../core/rng';
import type { TownPlan } from '../data/towns/types';
import type { MarkerGate } from './goalmarker';
import type { GameState } from './state';
import type { Camp, CroftSite, Decor, GatherNode, HiddenSite, LandmarkSite, OutpostSite, PlaceSite, Spawner, Station, T, Warren } from './world';

/** A level band: the lowest and highest monster level of the ground (solo: its zone's ZONES min/max). */
export type Band = readonly [lo: number, hi: number];

export interface WorldLike {
  readonly seed: number;
  /** Size in tiles (solo: MAP_W x MAP_H). */
  readonly mapW: number;
  readonly mapH: number;
  inBounds(x: number, y: number): boolean;
  /** The tile kind; outside the map, deep water. */
  tile(x: number, y: number): T;
  walkable(x: number, y: number): boolean;
  /**
   * The family: which monsters, nodes, herbs and ground (solo: the zone index, 0 the town; 4 outside the map).
   * Realm 2.0 keeps the meaning (a region's family) and moves difficulty to `bandAt` and identity to `regionAt`.
   */
  zoneAt(x: number, y: number): number;
  /** The difficulty band of the ground (solo: its zone's level range; Realm 2.0: its district's sub-band). */
  bandAt(x: number, y: number): Band;
  /** The place's identity, an index into the realm's regions (solo: the zone index, the zones being the regions). */
  regionAt(x: number, y: number): number;
  /** Ground no monster fights on (towns, outposts, the croft; Realm 2.0: every hub). */
  safeAt(x: number, y: number): boolean;
  /** The level the ground feels like, inside its band (spawns and AI). */
  dangerAt(x: number, y: number): number;
  /** A* over walkable tiles, 8-connected without corner cutting: tile centres after the start, null when not found. */
  findPath(sx: number, sy: number, tx: number, ty: number, maxIter?: number): [number, number][] | null;
  /** The walkable tile next to (x, y) nearest to (fromX, fromY), to approach something solid. */
  approachTile(x: number, y: number, fromX: number, fromY: number): [number, number] | null;
  /** The gathering node on tile (x, y), if any. */
  nodeOn(x: number, y: number): GatherNode | undefined;
  /** Gathering nodes with x0 <= x < x1 and y0 <= y < y1, in world order. */
  nodesIn(x0: number, y0: number, x1: number, y1: number): GatherNode[];
  /** Spawners with x0 <= x < x1 and y0 <= y < y1, in world order. */
  spawnersIn(x0: number, y0: number, x1: number, y1: number): Spawner[];
}

/**
 * The world `Game` plays on (R1.5): `WorldLike` plus the map's furniture as lists, the shape today's game code reads.
 * Solo's `World` (and every Hollow Stair floor) fills them from world gen; a chunked realm (realm/harness.ts) fills
 * `nodes` and `spawners` from its awake chunks and leaves the solo-only furniture empty (no croft, outposts, places,
 * rings or ruins until R1.9 brings them in), so the solo features built on them simply find nothing there. The solo
 * map's flat arrays (`tiles`, `solid`, `zone`, `reach`, `nodeAt`) are not part of it: code that needs them is solo-only
 * and reaches them through `soloMap` (world.ts).
 */
export interface GameWorld extends WorldLike {
  /** Gathering nodes (a chunked realm: the awake ones, by `idx`). */
  readonly nodes: GatherNode[];
  /** Monster spawners, indexed by `idx` (a chunked realm: every one woken this session, sleeping ones dormant). */
  readonly spawners: Spawner[];
  readonly stations: Station[];
  readonly decor: Decor[];
  readonly warrens: Warren[];
  readonly warrenAt: Map<number, Warren>;
  readonly camps: Camp[];
  readonly rings: LandmarkSite[];
  readonly ruins: LandmarkSite[];
  readonly places: PlaceSite[];
  /** Quests Q4: hidden things by their host places (a Hollow Stair floor: those of its depth, Q9 DELVE_HIDDEN). */
  readonly hidden?: HiddenSite[];
  readonly outpost: OutpostSite | null;
  readonly outposts: OutpostSite[];
  readonly croft: CroftSite | null;
  readonly croftLane: number[];
  readonly outpostRoads: number[];
  /** A tile's key in the furniture's lookups (`warrenAt`): y * mapW + x. */
  idx(x: number, y: number): number;
  /** Inside the start town (a chunked realm: a hub's safe yard). */
  inTown(x: number, y: number): boolean;
  inOutpost(x: number, y: number): boolean;
  inCroft(x: number, y: number): boolean;
  outpostAt(x: number, y: number): OutpostSite | null;
  /** A random reachable walkable tile of family `z` (near a point when given), for spawns and wandering. */
  randomTileInZone(r: RNG, z: number, near?: { x: number; y: number; rad: number }): [number, number] | null;
  /** The station with this id (undefined at runtime where the map has none, as today for a missing one). */
  station(id: Station['id']): Station;
  plotTile(i: number): [number, number] | null;
  /** A chunked realm only: its start hub, where the player arrives and wakes after a fall (solo: the town, TOWN_X). */
  readonly startAt?: { x: number; y: number; where: string };
  /**
   * A chunked realm only: where a player who fell at (x, y) wakes, by the explored mask of `who` (their own
   * `PlayerWorld`): the nearest town they know, the start hub if none. Only that town's waking tile is read.
   */
  wakeAt?(x: number, y: number, who: Pick<GameState, 'realm2'>): { x: number; y: number; where: string };
  /** A chunked realm only: the name of the ground at (x, y) for the HUD (a hub, else its land); solo uses ZONES. */
  placeName?(x: number, y: number): string;
  /** A chunked realm only: is the ground at (x, y) in memory (reading it makes nothing)? The minimap paints only that. */
  ready?(x: number, y: number): boolean;
  /** A chunked realm only (R1.6): the ground's look, an index into realm/chunk.ts LOOKS (render/realmlooks.ts colours it). */
  lookAt?(x: number, y: number): number;
  /** A chunked realm only: the decor kind on the tile ('' none), read from its chunk (the awake ring's `decor` is not). */
  decorAt?(x: number, y: number): string;
  /** A chunked realm only: ground of a land not yet woven in (the renderers veil it in the threshold haze). */
  hazeAt?(x: number, y: number): boolean;
  /** A chunked realm only: bumped when the furniture lists change (the renderers re-bin decor and houses). */
  readonly layoutRev?: number;
  /** A chunked realm only: the hubs with a hand-drawn plan (src/data/towns). Their ground, houses, walls and props are drawn from it. */
  readonly towns?: readonly PlannedTown[];
  /** With `towns`: their gates, and whether a point is inside their walls (`inTown` counts the safe ground outside too). The goal arrow reads them. */
  readonly gates?: readonly MarkerGate[];
  inWalls?(x: number, y: number): boolean;
  /** The realm's hubs: houses that are no station (drawn like one, id 'house'). */
  readonly houses?: readonly Station[];
  /**
   * A chunked realm only: keep the chunks round (x, y) awake (called by `Game` every tick). Returns the spawners
   * that just woke (to fill) and those that fell asleep (their monsters leave), or null when nothing changed.
   */
  follow?(x: number, y: number, perTick?: number): { woke: number[]; slept: number[]; campsSlept?: number[] } | null;
  /** Ground by the first walks (data/firstwalks.ts): no spawn there is rolled a named beast. */
  calmAt?(x: number, y: number): boolean;
  /** A chunked realm only: the camps of the awake chunks (camps.ts fills and keeps only these; `camps` holds them all). */
  awakeCamps?(): readonly Camp[];
  /** A chunked realm only (dev): the road guide, its signposts and goal pin (realm/guide.ts). */
  readonly guide?: RealmGuide;
  /** A chunked realm only (R1.9): the Hollow Stair's entrance tile (dungeon.ts delveEntrance; solo: by the town's gate). */
  readonly delveAt?: readonly [number, number];
  /** A chunked realm only (R1.9): what a realm prop (PlaceSite.realm: a beacon site, a work) is and its state, to show. */
  siteInfo?(site: PlaceSite): RealmSiteInfo | null;
  /** A chunked realm only (R1.9): where a world boss wakes (its lair in its land), by its def id. */
  lairOf?(boss: string): { x: number; y: number } | null;
  /**
   * A chunked realm only (Q10b): where the place `id` (data/places.ts) stands, its chunk awake or not; null: this realm
   * has none. Its anchor, close by and free to ask; `exact`: its own tile (its chunk is made on the first ask).
   */
  placeSpot?(id: string, exact?: boolean): { x: number; y: number } | null;
  /**
   * A chunked realm only: does a station or a place `id` stand somewhere in its open lands, its chunk awake or not? By the
   * realm's plan, free to ask (`stations` and `places` hold only what woke). What decides about far things asks this.
   */
  siteOpen?(id: string): boolean;
  /**
   * A chunked realm only: the station `id` nearest to (x, y) among the open hubs, awake or not: its own tile once its hub
   * has been met, until then its hub's middle. Null: no open hub has one.
   */
  stationNear?(id: string, x: number, y: number): { id: string; name: string; x: number; y: number } | null;
  /**
   * A chunked realm only: `zoneAt` by the plan, -1 in a land still closed. For looks all over the map (the 'zone' marker's
   * search): `zoneAt` makes the tile's chunk, seconds of work over the whole realm.
   */
  farZoneAt?(x: number, y: number): number;
  /** A chunked realm only: the name of the land at (x, y), a town's yard or not, by the plan; '' at sea. */
  landAt?(x: number, y: number): string;
  /** A chunked realm only: its open lands of these zones, with the levels they are for (by the plan). */
  landsOf?(zones: readonly number[]): { name: string; band: readonly [number, number] }[];
  /**
   * A chunked realm only: the nearest lair of a kind of monster of one land, as far as it is known; at most one sleeping
   * chunk is read a call, so the first asks may say null or a farther one.
   */
  hauntNear?(kind: string, x: number, y: number): { x: number; y: number } | null;
}

/** A planned town where it stands: the plan's offsets count from the hub's middle tile (x, y). */
export interface PlannedTown {
  readonly plan: TownPlan;
  readonly x: number;
  readonly y: number;
}

/** A realm prop's state, as a hover badge and a click show it. */
export interface RealmSiteInfo {
  name: string;
  /** The first line is the hover's; all are said on a click. */
  lines: readonly string[];
  color: string;
  /** A beacon site: burning (the realm keeps it lit). */
  lit?: boolean;
}

/** A signpost of a chunked realm: where it stands and what it says (its place, then the hubs each way, with bands). */
export interface GuideSign {
  id: string;
  x: number;
  y: number;
  title: string;
  lines: readonly string[];
}

/** The goal pin of a chunked realm: a target hub or a ground, where to aim along the road, and how far it is by road. */
export interface GuidePin {
  /** The hub's id; '' for a ground. */
  hub: string;
  /** It leads to a ground (`setGround`): (x, y) is that point. */
  ground?: true;
  name: string;
  band: Band;
  /** The hub's middle. */
  x: number;
  y: number;
  /** A point a little way ahead along the road (the arrow's aim). */
  aimX: number;
  aimY: number;
  /** Tiles left by road (L2 from the nearest road node, plus the walk to the road). */
  dist: number;
  /** In the hub's yard. */
  arrived: boolean;
}

/** A spot of the map the road guide can lead to (world tiles), and the level of the ground there. */
export interface GroundTarget {
  x: number;
  y: number;
  name: string;
  band: Band;
}

/** A chunked realm's road guide (dev): the awake signposts and the goal pin, refreshed by `update`. */
export interface RealmGuide {
  readonly signs: readonly GuideSign[];
  readonly pin: GuidePin | null;
  /** Point the pin at another hub (by id); false if there is none, or no open road to it. */
  setTarget(hub: string | null): boolean;
  /**
   * Point the pin at a spot of the map (a resident's "Pin the way"), in place of the hub's, which is kept and comes back
   * when the ground is taken off (null) or reached (6 tiles). Ticket P6 (docs/design/town/people.md).
   */
  setGround?(at: GroundTarget | null): void;
  /** Tiles left by road from (px, py) to a spot of the map, as its pin would count them; null: no road leads there. Kept until the player has moved a few tiles. */
  tilesTo?(x: number, y: number, px: number, py: number): number | null;
  update(px: number, py: number, now: number): void;
}
