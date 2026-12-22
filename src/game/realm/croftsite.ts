// S3.5b (docs/design/server-s3.md "Build plan S3.5b" §1): the one plot of ground every player's croft stands on in the shared
// realm: in the capital's safe yard, just outside its south wall. Its fence and the four structure slots block their tiles whatever
// a player has built there, so the ground is the same for everyone (walking, prediction, the adventurers' paths).
import { STRUCTS } from '../../data/homestead';
import { REALM_OPEN } from '../../data/realmclosed';
import { CROFT_GATE, CROFT_H, CROFT_W, T, type CroftSite } from '../world';
import type { ContentCtx } from './content';
import type { RealmPlan } from './plan';

export const CROFT_HUB = 'brindlehollow';
/** The fence's north-west corner, from the hub's middle: open ground, all of it (and a tile round it) in one chunk. */
export const CROFT_AT = { x: 9, y: 36 } as const;
const CH = 64;

/** The plot on this realm's map, or null while it is closed (or the realm has no such hub). */
export function realmCroft(plan: RealmPlan): CroftSite | null {
  const hub = REALM_OPEN.croft ? plan.hub(CROFT_HUB) : null;
  if (!hub) return null;
  const bx = hub.x + CROFT_AT.x;
  const by = hub.y + CROFT_AT.y;
  return { bx, by, w: CROFT_W, h: CROFT_H, gx: bx + (CROFT_W >> 1), gy: by + CROFT_H - 1 };
}

/** Does something of the croft stand on this tile (its fence, a structure's slot)? */
export function croftSolid(c: CroftSite, x: number, y: number): boolean {
  const i = x - c.bx;
  const j = y - c.by;
  if (i < 0 || j < 0 || i >= c.w || j >= c.h) return false;
  if (j === c.h - 1 && Math.abs(x - c.gx) <= CROFT_GATE) return false;
  if (i === 0 || j === 0 || i === c.w - 1 || j === c.h - 1) return true;
  return STRUCTS.some(({ slot: s }) => i >= s.x && i < s.x + s.w && j >= s.y && j < s.y + s.h);
}

/**
 * The last step of a chunk's content: the plot, if it is this chunk's. No stream, and nothing else of the chunk moves but the
 * plot's own trees (cleared) and gathering nodes (each to the nearest open ground beyond it, under its own id).
 */
export function stampCroft(ctx: Pick<ContentCtx, 'plan' | 'c' | 'reach' | 'roads'>): void {
  const { c, reach, roads } = ctx;
  const p = realmCroft(ctx.plan);
  if (!p || p.bx >> 6 !== c.cx || p.by >> 6 !== c.cy) return;
  const x0 = c.cx * CH;
  const y0 = c.cy * CH;
  const plot = (x: number, y: number) => x >= p.bx - 1 && x <= p.bx + p.w && y >= p.by - 1 && y <= p.by + p.h;
  const nodeAt = new Set(c.nodes.map((n) => (n.y - y0) * CH + n.x - x0));
  const free = (i: number, j: number) => {
    const k = j * CH + i;
    const t = c.tiles[k];
    return i > 2 && j > 2 && i < CH - 3 && j < CH - 3 && !plot(x0 + i, y0 + j) && !c.solid[k] && !roads[k] && reach[k] === 1 && !nodeAt.has(k) && t !== T.WATER && t !== T.DEEP && t !== T.WALL && t !== T.LAVA && t !== T.ROAD && t !== T.BRIDGE;
  };
  for (const n of c.nodes) {
    if (!plot(n.x, n.y)) continue;
    const i0 = n.x - x0;
    const j0 = n.y - y0;
    const was = c.solid[j0 * CH + i0];
    ring: for (let r = 1; r < CH; r++)
      for (let j = j0 - r; j <= j0 + r; j++)
        for (let i = i0 - r; i <= i0 + r; i++) {
          if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r || !free(i, j)) continue;
          n.x = x0 + i;
          n.y = y0 + j;
          nodeAt.add(j * CH + i);
          c.solid[j * CH + i] = was;
          c.decor[j * CH + i] = 0;
          break ring;
        }
  }
  for (let y = p.by - 1; y <= p.by + p.h; y++)
    for (let x = p.bx - 1; x <= p.bx + p.w; x++) {
      const k = (y - y0) * CH + x - x0;
      c.decor[k] = 0;
      c.solid[k] = croftSolid(p, x, y) ? 1 : 0;
      reach[k] = c.solid[k] ? 0 : 1;
    }
}
