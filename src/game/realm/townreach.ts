// How far the town's errands reach (docs/design/town/people.md §8, slice B2): where a kind of beast is thick enough for a
// tally, and the outposts a parcel can go to. Read from the plan once at the boot, beside the grounds and the haunts
// (townview.ts `readLands` hands its spawners over, ticket B2-3), and told in the snapshot only: `TownWire.hunts`, `.posts`.
// Server and tests only, as townview.ts: it reads the realm's plan. Written with the skeleton, tested in tests/townreach.test.ts.
import type { HuntRow, PostRow } from '../townkit';
import type { PlannedTown } from '../worldlike';
import type { BigWorld } from './bigworld';

/** A spawner of an open land, pockets and named beasts left out. */
export interface Lair {
  id: string;
  level: number;
  x: number;
  y: number;
  /** Its district (an index of `plan.districts()`). */
  d: number;
}

/** So many of a kind, all of a level's reach, make a district a hunt. */
export const HUNT_MIN = 8;
/** What a tally of level `lv` counts: beasts from `lv - HUNT_UNDER` up, looked for up to `lv + HUNT_OVER`. */
export const HUNT_UNDER = 5;
export const HUNT_OVER = 1;
const LEVELS = 99;

/**
 * By kind, the districts to hunt it in, nearest by road first: each with the tally levels it serves. A district that is the
 * nearest for no level is left out, so a kind has a handful of rows.
 */
export function huntsFrom(lairs: readonly Lair[], road: (x: number, y: number) => number, nameOf: (d: number) => string): Record<string, HuntRow[]> {
  const held = new Map<string, Map<number, Lair[]>>();
  for (const l of lairs) {
    let kinds = held.get(l.id);
    if (!kinds) held.set(l.id, (kinds = new Map()));
    const list = kinds.get(l.d);
    if (list) list.push(l);
    else kinds.set(l.d, [l]);
  }
  const out: Record<string, HuntRow[]> = {};
  for (const id of [...held.keys()].sort()) {
    const rows: HuntRow[] = [];
    for (const [d, list] of held.get(id)!) {
      let from = 0;
      let to = 0;
      for (let lv = 1; lv <= LEVELS; lv++) {
        let n = 0;
        for (const l of list) if (l.level >= lv - HUNT_UNDER && l.level <= lv + HUNT_OVER) n++;
        if (n >= HUNT_MIN) (from ||= lv), (to = lv);
        else if (from) break;
      }
      if (!from) continue;
      // (the nearest of the strongest half: where the pin leads there is something to count)
      const mid = [...list].sort((a, b) => a.level - b.level)[list.length >> 1].level;
      let at: Lair | undefined;
      let best = Infinity;
      for (const l of list) {
        const r = l.level >= mid ? road(l.x, l.y) : Infinity;
        if (r < best) (best = r), (at = l);
      }
      if (at) rows.push([nameOf(d), at.x, at.y, from, to, Math.round(best)]);
    }
    rows.sort((a, b) => a[5] - b[5] || a[2] - b[2] || a[1] - b[1]);
    const kept = new Set<HuntRow>();
    for (let lv = 1; lv <= LEVELS; lv++) {
      const near = rows.find((r) => r[3] <= lv && lv <= r[4]);
      if (near) kept.add(near);
    }
    // (a district named as the row before's is left '': the wire stays light, and nobody says a hunt's district)
    if (kept.size) out[id] = rows.filter((r) => kept.has(r)).map((r, i, all): HuntRow => (i && all[i - 1][0] === r[0] ? ['', r[1], r[2], r[3], r[4], r[5]] : r));
  }
  return out;
}

/**
 * The open hubs a parcel may go to, nearest by road first: [hub, name, where its board stands, tiles by road, the highest
 * floor level of the lands the road goes through].
 */
export function postsFrom(big: BigWorld, town: PlannedTown): PostRow[] {
  const { plan } = big;
  const from = plan.node(town.plan.hub);
  const districts = plan.districts();
  const out: PostRow[] = [];
  if (!from) return out;
  for (const h of plan.hubs()) {
    const to = h.woven && h.id !== town.plan.hub ? plan.node(h.id) : undefined;
    const way = to && big.roads.route(from.index, to.index);
    if (!way) continue;
    let len = 0;
    let lv = 1;
    for (const { points } of way.legs)
      for (let i = 1; i < points.length; i++) {
        const [ax, ay] = points[i - 1];
        const dx = points[i][0] - ax;
        const dy = points[i][1] - ay;
        const d = Math.hypot(dx, dy);
        len += d;
        for (let q = 0; q < d; q += 4) {
          const land = districts[plan.districtAt(ax + (dx * q) / d, ay + (dy * q) / d)];
          if (land) lv = Math.max(lv, land.band[0]);
        }
      }
    out.push([h.id, h.name, h.musterX, h.musterY, Math.round(len), lv]);
  }
  return out.sort((a, b) => a[4] - b[4]);
}
