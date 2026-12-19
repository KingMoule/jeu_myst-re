// Realm 2.0 R1.0 (docs/design/map2.md §8, §10): the read side of a world, the part the game, the sim and the renderer
// ask of the map. Today's solo `World` (world.ts) implements it; the big chunked world (R1.4, `BigWorld`) will too.
// Types only: no code, so world.ts can import it without a cycle. The ZONES / zoneAt audit: docs/design/r1-audit.md.
import type { GatherNode, Spawner, T } from './world';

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
