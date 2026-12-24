// The first walks on the shared realm's ground (data/firstwalks.ts REALM_WALKS, game/firstwalks.ts the rules): the very
// last step of a chunk, without a stream. A camp or a haunt that moves stays in its chunk and its district, so its
// number, its timers and its level hold; the rags stand on open ground and block nothing.
// Exact maths only (tests/realm2chunk.test.ts scans this file).
import { REALM_WALKS, WALK_ROOM } from '../../data/firstwalks';
import { clearWalks, onWalk } from '../firstwalks';
import { T } from '../world';
import type { ContentCtx } from './content';
import { FIRST_HUB } from './firsthaunts';
import type { RealmPlan } from './plan';

const CH = 64;
/** Tiles from the town's middle past which no walk goes: a chunk farther off is left alone at once. */
const FAR = 150;

/** Does no named beast rise at (x, y)? */
export function calmGround(plan: RealmPlan, x: number, y: number): boolean {
  const hub = plan.hub(FIRST_HUB);
  return !!hub && onWalk(REALM_WALKS, x - hub.x, y - hub.y, WALK_ROOM.named);
}

export function settleWalks(ctx: Pick<ContentCtx, 'plan' | 'c' | 'reach' | 'roads' | 'area' | 'onRoad'>): void {
  const { plan, c, reach, roads, area } = ctx;
  const hub = plan.hub(FIRST_HUB);
  const x0 = c.cx * CH;
  const y0 = c.cy * CH;
  if (!hub || x0 > hub.x + FAR || x0 + CH < hub.x - FAR || y0 > hub.y + FAR || y0 + CH < hub.y - FAR) return;
  const nodeAt = new Set(c.nodes.map((n) => (n.y - y0) * CH + n.x - x0));
  const open = (k: number) => {
    const t = c.tiles[k];
    return !c.solid[k] && t !== T.WATER && t !== T.DEEP && t !== T.WALL && t !== T.LAVA;
  };
  const near = (list: readonly { x: number; y: number }[], but: unknown, x: number, y: number, r: number) => list.some((a) => a !== but && (a.x - x) * (a.x - x) + (a.y - y) * (a.y - y) < r * r);
  const at = (x: number, y: number) => (y - y0) * CH + x - x0;
  /** Open wild ground, `edge` tiles inside the chunk, off the roads by `road`, with no node within `node`. */
  const ground = (x: number, y: number, edge: number, road: number, node: number): boolean => {
    const i = x - x0;
    const j = y - y0;
    if (i < edge || j < edge || i >= CH - edge || j >= CH - edge) return false;
    const k = j * CH + i;
    if (!area[k] || !reach[k] || !open(k)) return false;
    for (let b = -node; b <= node; b++) for (let a = -node; a <= node; a++) if (nodeAt.has(k + b * CH + a)) return false;
    for (let b = -road; b <= road; b++)
      for (let a = -road; a <= road; a++) {
        const inside = i + a >= 0 && j + b >= 0 && i + a < CH && j + b < CH;
        if (inside ? roads[k + b * CH + a] : ctx.onRoad(x + a, y + b)) return false;
      }
    return true;
  };
  // (no ground whose kinds or levels are set by hand: RealmPlan.wildAt)
  const land = (o: { x: number; y: number }) => (plan.wildAt(o.x, o.y, c.district[at(o.x, o.y)] - 1) ? -1 : c.district[at(o.x, o.y)]);
  const alike = (a: { x: number; y: number }, b: { x: number; y: number }) => land(b) >= 0 && c.district[at(a.x, a.y)] === c.district[at(b.x, b.y)];
  const rags = clearWalks({
    walks: REALM_WALKS,
    town: hub,
    spawners: c.spawners.filter((s) => s.kind === 'common' || s.kind === 'nest'),
    camps: c.camps.filter((a) => !a.key),
    reach: 48,
    campOk: (a, x, y) => {
      if (!ground(x, y, 6, 2, 2) || !alike(a, { x, y })) return false;
      let free = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (open(at(x + dx, y + dy))) free++;
      return free >= 20 && !near(c.camps, a, x, y, 14) && !near(c.warrens, null, x, y, 4) && !near(c.sites, null, x, y, 10) && !near(c.spawners, null, x, y, 3);
    },
    // (in the first lands nothing common hunts; but the Hollow Stair's rim comes within seven tiles of the Lookout: there
    // the rim's hunters go farther in, and take the level of their ground)
    moveOk: (s, x, y) => ground(x, y, 1, 4, 0) && c.district[at(s.x, s.y)] === c.district[at(x, y)] && !near(c.spawners, s, x, y, 4) && !near(c.camps, null, x, y, 8) && !near(c.warrens, null, x, y, 3) && !near(c.sites, null, x, y, 4),
    swapOk: (a, b) => land(a) >= 0 && land(a) === land(b),
    levelAt: (s) => plan.wildAt(s.x, s.y, c.district[at(s.x, s.y)] - 1)?.level ?? null,
    ragOk: (x, y) => ground(x, y, 3, 1, 1) && !near(c.sites, null, x, y, 3) && !near(c.spawners, null, x, y, 2) && !near(c.camps, null, x, y, 5),
  });
  rags.forEach((r, n) => c.sites.push({ id: `rag_${c.id}_${n}`, kind: 'decor', x: r.x, y: r.y, region: hub.region, ref: 'rag' }));
}
