// The Hearth's yard at supper (docs/design/town/people.md §8): what stands where on each of the three evenings, and which
// tiles that leaves to whom. One place for both sides: the picture draws these things (render/supper.ts), and the realm's
// adventurers sit beside them and stand in none of them (realm/folk.ts). DOM-free, pure; the look is `supperLook`'s.
//
// All of it stands in one row of tiles, the one south of the yard's meeting tile: the rows on both sides of it are free, a
// bench at their edge, and those are the seats. Move a thing and the seats move with it.
import type { SupperWire } from './townkit';

export type Look = SupperWire['look'];
/** Tiles from the yard's meeting tile (its middle across, its upper edge down) to a thing's middle. */
type At = readonly [number, number];

/** How many of each an evening has, and the lanterns on a string. */
export const EVENINGS: readonly { tables: number; strings: number; lanterns: number }[] = [{ tables: 1, strings: 0, lanterns: 0 }, { tables: 2, strings: 1, lanterns: 4 }, { tables: 3, strings: 2, lanterns: 6 }];
/** The tables' middles: an evening has the first ones. */
export const TABLES: readonly At[] = [[0.7, 1.5], [-6.9, 1.5], [-11, 1.5]];
/** The pot, and nearer the one small table on a thin evening; the keg, on a full one. */
const POT: At = [-3.9, 1.55], POT_THIN: At = [-1.8, 1.55];
export const KEG: At = [-1.7, 1.55];
export const potAt = (look: Look): At => (look ? POT : POT_THIN);
/** A table's length, long or (on a thin evening) short; its benches from its middle, north and south; or its two stools, to each side. */
export const LONG = 44 / 16, SHORT = 22 / 16;
export const BENCHES = [-0.48, 0.52] as const, STOOL = 1.05;

/** What stands on the ground: its middle as an `At`, its width and depth in tiles. */
export interface YardThing {
  x: number;
  y: number;
  w: number;
  d: number;
}
export function yardThings(look: Look): YardThing[] {
  const out: YardThing[] = [];
  for (const [x, y] of TABLES.slice(0, EVENINGS[look].tables)) {
    out.push({ x, y, w: look ? LONG : SHORT, d: 0.625 });
    if (look) for (const b of BENCHES) out.push({ x, y: y + b, w: LONG - 0.25, d: 0.3 });
    else for (const s of [-STOOL, STOOL]) out.push({ x: x + s, y: y + 0.1, w: 0.5, d: 0.5 });
  }
  const [x, y] = potAt(look);
  out.push({ x, y, w: 1.125, d: 0.875 });
  if (look === 2) out.push({ x: KEG[0], y: KEG[1], w: 0.875, d: 0.625 });
  return out;
}

/** Half a body, in tiles: this near a thing one who stands in the middle of a tile is in it. */
const BODY = 0.25;
/** The inn's fenced garden (render/three/kit/dress.ts), south of the first table: its fence and crates stand there on any day. */
const GARDEN: readonly [number, number][] = [[0, 2], [1, 2], [2, 2]];
/** The tiles nobody can stand on while a thing is there, from the meeting tile; the garden's with them. */
export function yardTiles(look: Look): [number, number][] {
  const out = new Map<string, [number, number]>(GARDEN.map(([x, y]) => [`${x},${y}`, [x, y]]));
  for (const t of yardThings(look))
    for (let y = Math.floor(t.y - 2); y <= t.y + 2; y++)
      for (let x = Math.floor(t.x - 3); x <= t.x + 3; x++) if (Math.abs(x - t.x) < t.w / 2 + BODY && Math.abs(y + 0.5 - t.y) < t.d / 2 + BODY) out.set(`${x},${y}`, [x, y]);
  return [...out.values()];
}

/** A place at a table, a tile from the meeting tile; `face`: where the table's middle is, left (-1) or right (1). */
export interface YardSeat {
  x: number;
  y: number;
  face: -1 | 1;
}
/** The places of an evening: along both sides of its tables, on the nearest row of tiles with none of the furniture in it. */
export function yardSeats(look: Look): YardSeat[] {
  const shut = new Set(yardTiles(look).map(([x, y]) => `${x},${y}`));
  const out: YardSeat[] = [];
  for (const [tx, ty] of TABLES.slice(0, EVENINGS[look].tables))
    for (const row of [Math.floor(ty) - 1, Math.floor(ty) + 1])
      for (let x = Math.ceil(tx - LONG / 2); x <= tx + LONG / 2; x++) if (!shut.has(`${x},${row}`)) out.push({ x, y: row, face: x > tx ? -1 : 1 });
  return out;
}
