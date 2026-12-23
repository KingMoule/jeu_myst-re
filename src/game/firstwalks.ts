// The first walks (data/firstwalks.ts): how the woods keep off them. One set of rules for the solo Greenwood
// (world.ts step 31) and the shared realm's chunks (realm/chunk.ts, its last step): a camp or a hunting haunt too near
// goes a little farther off, whole, with its number, its kind and its level; nothing is taken away.
// Exact maths only (tests/realm2chunk.test.ts scans this file).
import { RAGS_EACH, RAG_FROM, RAG_GAP, RAG_ROUND, WALK_ROOM, type FirstWalks } from '../data/firstwalks';

interface At {
  x: number;
  y: number;
}
interface Haunt extends At {
  def: { id: string; aggro: number; regional?: unknown };
  level: number;
}

/** Is (dx, dy), tiles from the town's middle, within `room.foot` of a foot or `room.way` of a way? */
export function onWalk(walks: FirstWalks, dx: number, dy: number, room: { foot: number; way: number }): boolean {
  for (const { at } of walks.feet) {
    const x = dx - at[0];
    const y = dy - at[1];
    if (x * x + y * y < room.foot * room.foot) return true;
  }
  for (const [x1, y1, x2, y2] of walks.ways) {
    const vx = x2 - x1;
    const vy = y2 - y1;
    const t = Math.min(1, Math.max(0, ((dx - x1) * vx + (dy - y1) * vy) / (vx * vx + vy * vy)));
    const x = dx - x1 - vx * t;
    const y = dy - y1 - vy * t;
    if (x * x + y * y < room.way * room.way) return true;
  }
  return false;
}

export interface WalkGround<S extends Haunt, C extends At> {
  walks: FirstWalks;
  /** The town's middle. */
  town: At;
  /** The haunts that may change places, in their order. */
  spawners: S[];
  camps: C[];
  /** May this camp (as it stood) move to (x, y)? The world's own rules, all but the walks'. */
  campOk: (c: C, x: number, y: number) => boolean;
  /** May this hunter move to (x, y), where the land has room for one more? (Else it changes places.) */
  moveOk?: (hunter: S, x: number, y: number) => boolean;
  /** May these two haunts change places (the same land)? */
  swapOk: (hunter: S, mild: S) => boolean;
  /** The level a tile's ground gives whatever lives there, where it has one of its own (else a haunt keeps its level). */
  levelAt?: (s: S) => number | null;
  ragOk: (x: number, y: number) => boolean;
  /** How far a camp or a haunt may go. */
  reach: number;
}

/** The nearest tile to `a` that `ok` takes, within `reach`; ties by row. */
function nearest(a: At, reach: number, ok: (x: number, y: number) => boolean): At | null {
  let best: At | null = null;
  let bd = reach * reach + 1;
  for (let y = a.y - reach; y <= a.y + reach; y++)
    for (let x = a.x - reach; x <= a.x + reach; x++) {
      const d = (x - a.x) * (x - a.x) + (y - a.y) * (y - a.y);
      if (d < bd && ok(x, y)) (bd = d), (best = { x, y });
    }
  return best;
}

/**
 * Clears the walks. A camp too near moves to the nearest ground that takes it. So does a hunting haunt where there is
 * room; elsewhere it changes places with the nearest haunt off the walks of a kind that only hits back (so every spot
 * keeps a haunt, and every rule of spacing holds as it did). Returns where the rags stand: between each foot and the nearest of what hunts round it.
 */
export function clearWalks<S extends Haunt, C extends At>(g: WalkGround<S, C>): At[] {
  const { walks, town } = g;
  const near = (a: At, room: { foot: number; way: number }) => onWalk(walks, a.x - town.x, a.y - town.y, room);
  const dd = (a: At, b: At) => (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y);
  const swap = (a: S, b: S) => {
    const { x, y } = a;
    a.x = b.x;
    a.y = b.y;
    b.x = x;
    b.y = y;
    for (const o of [a, b]) o.level = g.levelAt?.(o) ?? o.level;
  };
  for (const c of g.camps) {
    if (!near(c, walks.camp)) continue;
    const ok = (x: number, y: number) => !near({ x, y }, walks.camp) && g.campOk(c, x, y);
    // (no nearer the town than it was, if there is such ground)
    const to = nearest(c, g.reach, (x, y) => dd({ x, y }, town) >= dd(c, town) && ok(x, y)) ?? nearest(c, g.reach, ok);
    if (to) (c.x = to.x), (c.y = to.y); // (else it stays: a seed nobody plays)
  }
  // (the nearest to a foot first: where there are few to change places with, they get the choice)
  const byFoot = (a: At) => Math.min(...walks.feet.map(({ at }) => dd(a, { x: town.x + at[0], y: town.y + at[1] })));
  for (const s of g.spawners.filter((h) => h.def.aggro > 0 && !h.def.regional && near(h, walks.hunter)).sort((a, b) => byFoot(a) - byFoot(b))) {
    const free = g.moveOk && nearest(s, g.reach, (x, y) => !near({ x, y }, walks.hunter) && g.moveOk!(s, x, y));
    if (free) {
      s.x = free.x;
      s.y = free.y;
      s.level = g.levelAt?.(s) ?? s.level;
      continue;
    }
    let mild: S | null = null;
    let bd = g.reach * g.reach;
    for (const q of g.spawners) if (q.def.aggro === 0 && !q.def.regional && dd(s, q) < bd && !near(q, walks.hunter) && g.swapOk(s, q)) (bd = dd(s, q)), (mild = q);
    if (mild) swap(s, mild);
  }
  // what one tries a first blade on, at the foot itself
  const byWalk = { foot: walks.slimes, way: 0 };
  for (const s of g.spawners) {
    if (s.def.id !== 'boar' || !near(s, byWalk)) continue;
    let slime: S | null = null;
    let bd = g.reach * g.reach;
    for (const q of g.spawners) if (q.def.id === 'moss_slime' && dd(s, q) < bd && !near(q, byWalk) && g.swapOk(s, q)) (bd = dd(s, q)), (slime = q);
    if (slime) swap(s, slime);
  }
  for (const s of g.spawners) if (s.def.aggro === 0 && !s.def.regional && near(s, { foot: WALK_ROOM.young, way: 0 }) && (g.levelAt?.(s) ?? null) === null) s.level = Math.min(s.level, walks.young);
  const rags: At[] = [];
  const dens: At[] = [...g.camps, ...g.spawners.filter((s) => s.def.aggro > 0)];
  for (const { at } of walks.feet) {
    const foot = { x: town.x + at[0], y: town.y + at[1] };
    let left = RAGS_EACH;
    // (the nearest first; ties by their order: the sort is stable)
    for (const d of dens.filter((a) => dd(a, foot) < RAG_ROUND * RAG_ROUND).sort((a, b) => dd(a, foot) - dd(b, foot))) {
      if (!left) break;
      const off = Math.sqrt(dd(d, foot));
      const k = Math.min(RAG_FROM, Math.max(0, off - 5)) / off;
      const want = { x: Math.floor(d.x + (foot.x - d.x) * k + 0.5), y: Math.floor(d.y + (foot.y - d.y) * k + 0.5) };
      if (rags.some((r) => dd(r, want) < RAG_GAP * RAG_GAP)) continue;
      const spot = nearest(want, 3, g.ragOk);
      if (spot) rags.push(spot), left--;
    }
  }
  return rags;
}
