import { cellBlocks, insideTown, type Town } from './realm/town';

/**
 * The ropes about the season's work (docs/design/works2.md 3.4): where each hand stands and which way it pulls. Pure, and asked by the crew
 * (raising.ts), the realm's residents (realm/townsfolk.ts) and both views, so nothing of it is ever sent.
 */

/** How far back a heave takes them, in tiles. */
export const HEAVE_BACK = 0.6;

/** A place on a rope: where they stand, which rope it is, and the way they pull (from the work outwards). */
export interface HaulSpot {
  x: number;
  y: number;
  rope: number;
  dx: number;
  dy: number;
}
/** The three pairs of ropes, west and east alike: the way each runs on the east side, the first that leaves the most places open. The last pair is manned only where the ground bars another. */
const WAYS: readonly (readonly (readonly [number, number])[])[] = [
  [[1, 0.12]],
  [[0.74, 0.67], [0.6, 0.8], [0.5, 0.87]],
  [[0.83, -0.56]],
];
/** [pair, tiles from the work], in the order they are taken. */
const PLACES: readonly (readonly [number, number])[] = [[0, 2], [0, 2.9], [1, 2.2], [1, 3.1], [0, 3.8], [1, 4], [2, 2.2], [2, 3.1]];

/** The places on the ropes about the work whose foot is on tile (ax, ay), in the order they are taken. `walkable`: of a tile. */
export function layRopes(ax: number, ay: number, walkable: (x: number, y: number) => boolean): HaulSpot[] {
  const open = (x: number, y: number) => walkable(Math.floor(x), Math.floor(y));
  /** The place `d` tiles out on the rope of `pair` on `side`, along `way`: null where it or the step back is barred. */
  const place = (pair: number, side: number, [ex, dy]: readonly [number, number], d: number): HaulSpot | null => {
    const dx = side * ex;
    const x = ax + 0.5 + dx * d;
    const y = ay + 0.5 + dy * d;
    return open(x, y) && open(x + dx * HEAVE_BACK, y + dy * HEAVE_BACK) ? { x, y, rope: pair * 2 + (side > 0 ? 1 : 0), dx, dy } : null;
  };
  const room = (pair: number, way: readonly [number, number]) => PLACES.reduce((n, [p, d]) => n + (p === pair ? [-1, 1].filter((side) => place(p, side, way, d)).length : 0), 0);
  const best = WAYS.map((ways, pair) => ways.reduce((a, b) => (room(pair, b) > room(pair, a) ? b : a)));
  return PLACES.flatMap(([pair, d]) => [-1, 1].flatMap((side) => place(pair, side, best[pair], d) ?? []));
}

// ------------------------------------------------------------------------------------------------ the realm's town
/** Realm: the site in the residents' town, from its centre (the Yard's door is at [20, -4]). */
export const TOWN_SITE = [20, 5] as const;

/** The residents (`TownBody.key`) who come to the ropes at Dusk: those who keep no shop. They have the first places, the adventurers those after. */
export const ROPE_HANDS: readonly string[] = ['gate_warden_1', 'gate_warden_2', 'courier', 'registrar'];

const LAID = new WeakMap<Town, HaulSpot[]>();
/** The town's ropes, from its centre (`town.x + x` on the map), read off its plan alone: a page and the server have the same, whatever ground either has in memory. */
export function townRopes(town: Town): readonly HaulSpot[] {
  let l = LAID.get(town);
  if (!l) {
    const open = (x: number, y: number) => {
      const c = town.cell(x, y);
      return c > 0 && !cellBlocks(c) && insideTown(town, x, y);
    };
    LAID.set(town, (l = layRopes(TOWN_SITE[0], TOWN_SITE[1], open)));
  }
  return l;
}

/** Where a resident stands while the town gathers at `gather` (from its centre), or null: not at the site, or not one of the hands. */
export function handSpot(town: Town, key: string, gather: readonly [number, number] | undefined): HaulSpot | null {
  if (!gather || gather[0] !== TOWN_SITE[0] || gather[1] !== TOWN_SITE[1]) return null;
  const k = ROPE_HANDS.indexOf(key);
  return k < 0 ? null : (townRopes(town)[k] ?? null);
}
