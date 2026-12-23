/**
 * What a signpost at a road fork says when hovered: the way back to town and the way out to the next, harder zone.
 * Pure (world + tile in, text out) so it can be tested without a canvas.
 */
import type { GameWorld } from '../game/worldlike';
import { ZONES } from '../data/monsters';
import { TOWN_X, TOWN_Y } from '../game/world';
import type { WorldLike } from '../game/worldlike';

const ARROWS = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];

/** The screen arrow for a world direction (x east, y south). */
export function arrowFor(dx: number, dy: number): string {
  const a = Math.atan2(dy, dx);
  return ARROWS[(((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8)];
}

/** The signpost's two lines: [toward town, outward] (outward is empty in the last zone). */
export function signpostWays(w: WorldLike, x: number, y: number): [string, string] {
  const dx = TOWN_X - x;
  const dy = TOWN_Y - y;
  const home = `${arrowFor(dx, dy)} ${ZONES[0].name}`;
  const z = w.zoneAt(x, y);
  const next = ZONES[z + 1];
  if (!next || z + 1 > 4) return [home, `Here: ${ZONES[z].name}`];
  return [home, `${arrowFor(-dx, -dy)} ${next.name} · Lv ${next.minLevel}–${next.maxLevel}`];
}

// TODO(R1.3): signposts become chunk features of the big world (World.decor is solo-only)
const signs = new WeakMap<GameWorld, Set<number>>();
/** Is there a signpost on tile (x, y)? (A per-world index, built once.) `spot`: where a post is drawn (kiln.ts `postSpot`). */
export function signpostAt(w: GameWorld, x: number, y: number, spot?: (w: GameWorld, x: number, y: number) => readonly [number, number]): boolean {
  let s = signs.get(w);
  if (!s) {
    s = new Set();
    for (const d of w.decor)
      if (d.kind === 'signpost') {
        const [px, py] = spot ? spot(w, d.x, d.y) : [d.x, d.y];
        s.add(py * 100000 + px);
      }
    signs.set(w, s);
  }
  return s.has(y * 100000 + x);
}
