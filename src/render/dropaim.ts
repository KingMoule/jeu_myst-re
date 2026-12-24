/**
 * A drop is clicked where its picture is drawn. In the 3D view the picture stands a little before the drop's own spot and
 * rises over the ground behind it, so in a tight heap the spot nearest the ground under the pointer (shares.ts `lootAt`)
 * was often a neighbour's. Here: the picture under the pointer, the one in front first. Pure; Renderer.aim asks, for the
 * click, the tap and the hover alike.
 */
import { MAT } from '../data/items';
import type { GroundLoot } from '../game/game';
import { itemColor } from '../game/sets';
import type { ToScreen } from './bossaim';
import { DROP_SCALE, dropSprite } from './dropsprite';
import { lootSprite } from './sprites';
import { columnsOf } from './three/voxel';

/** A drop's picture and its size (the bag for what has none); null for coins, which are two painted discs. */
export function dropPicture(l: GroundLoot): { spr: HTMLCanvasElement; k: number } | null {
  if (!l.entry && l.gold) return null;
  const spr = dropSprite(l.entry);
  if (spr) return { spr, k: DROP_SCALE };
  return { spr: lootSprite(l.entry?.kind === 'item' ? itemColor(l.entry.item) : l.entry ? MAT[l.entry.id].color : '#ffd700'), k: 1 };
}

/** How far before its spot a drop's picture stands in the 3D view (tiles). */
export const DROP_FORE = 0.3;
/** Drops farther than this from the ground under the pointer have no picture there (tiles). */
const NEAR = 1.6;
/** The coins' discs (Renderer: at the spot, and a smaller one beside it): x, y, radius in tiles. */
const COINS = [[0, 0, 0.1], [0.12, 0.04, 0.08]] as const;

const columns = new WeakMap<HTMLCanvasElement, ReturnType<typeof columnsOf>>();
function solid(spr: HTMLCanvasElement) {
  let c = columns.get(spr);
  if (!c) columns.set(spr, (c = columnsOf(spr)));
  return c;
}
/** Half the depth of the deepest model (voxel.ts, no options), in pixels. */
const DEEPEST = 6;

/** Where the line of sight through (sx, sy) first meets the model of a drop's picture, as its place in depth (world y); null: it does not. */
function meets(l: GroundLoot, spr: HTMLCanvasElement, k: number, sx: number, sy: number, toScreen: ToScreen): number | null {
  const { w, h, base, half } = solid(spr), px = k / 16, tall = base * px;
  for (let z = DEEPEST; z >= -DEEPEST; z -= 0.5) {
    const y = l.y + DROP_FORE + z * px, [fx, fy] = toScreen(l.x, y), [tx, ty] = toScreen(l.x, y, tall), up = (fy - sy) / (fy - ty);
    if (up < 0 || up >= 1) continue;
    const wide = (toScreen(l.x + 1, y)[0] - fx) * (1 - up) + (toScreen(l.x + 1, y, tall)[0] - tx) * up;
    const cx = Math.floor((sx - fx - (tx - fx) * up) / (wide * px) + w / 2), cy = Math.ceil(base * (1 - up)) - 1;
    if (cy < h && half(cx, cy) >= Math.abs(z) && half(cx, cy)) return y;
  }
  return null;
}

/** The drop of `all` whose picture is seen at the screen point (sx, sy), the ground there being (wx, wy). Null: none, the ground decides. */
export function dropUnder(all: Iterable<GroundLoot>, wx: number, wy: number, sx: number, sy: number, toScreen: ToScreen, three: boolean): GroundLoot | null {
  let best: GroundLoot | null = null, front = -Infinity;
  for (const l of all) {
    if (Math.abs(l.x - wx) > NEAR || Math.abs(l.y - wy) > NEAR) continue;
    const pic = dropPicture(l);
    let at: number | null = null;
    if (!pic) {
      // (painted over all the models)
      const [x, y] = toScreen(l.x, l.y), s = toScreen(l.x + 1, l.y)[0] - x;
      if (COINS.some(([cx, cy, r]) => Math.hypot(sx - x - cx * s, sy - y - cy * s) <= r * s)) at = Infinity;
    } else if (three) at = meets(l, pic.spr, pic.k, sx, sy, toScreen);
    else {
      const { w, h, half } = solid(pic.spr);
      if (half(Math.floor(((wx - l.x) * 16) / pic.k + w / 2), Math.floor(((wy - l.y) * 16) / pic.k + h / 2))) at = Infinity;
    }
    // (of two at one depth, and always in 2D: the later drawn lies over the earlier)
    if (at !== null && at >= front) ((best = l), (front = at));
  }
  return best;
}
