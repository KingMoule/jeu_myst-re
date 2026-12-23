/**
 * Scale 4 (phase 0): crowd level of detail, in both views (pure rules, unit-tested in tests/crowdlod.test.ts; the
 * renderer applies them). A full realm puts hundreds of adventurers online; the plaza must stay readable and cheap:
 * - Names: an ordinary adventurer's tag (not the player, a partymate, the hovered or a pinned one) shows only within
 *   TAG_RADIUS tiles of the player, and at most CROWD_CAP of them per frame, nearest first. The rest ease out.
 * - Bodies: an ordinary adventurer further than BODY_LOD tiles is drawn plainer (no held weapon or tool, no work
 *   chips or ripples): at that distance the details are a pixel or two, and each costs instances.
 */

import type { LabelSpace } from './labelspace';

/** Tiles from the player beyond which an ordinary adventurer wears no name tag. */
export const TAG_RADIUS = 16;
/** The most ordinary adventurers' names drawn in one frame (the nearest ones). */
export const CROWD_CAP = 24;
/** Tiles from the player beyond which an ordinary adventurer is drawn plainer. */
export const BODY_LOD = 18;

/** May an ordinary adventurer `d` tiles away wear a tag at all? `keep`: partymate, hovered or pinned (always). */
export function crowdTagged(d: number, keep: boolean): boolean {
  return keep || d <= TAG_RADIUS;
}

/**
 * The most ordinary adventurers' names on a screen of w x h px in a drawn town (docs/design/town/ui.md §3): 8 on a
 * phone, CROWD_CAP on a desktop.
 */
export function crowdCap(w: number, h: number): number {
  return Math.max(6, Math.min(CROWD_CAP, Math.round((w * h) / 40000)));
}

/**
 * Does a label still fit the frame's crowd budget? Labels come most important first (flushLabels sorts them);
 * `crowd`: an ordinary adventurer's name, `shown`: how many of those already took a place this frame.
 */
export function crowdRoom(crowd: boolean, shown: number, cap = CROWD_CAP): boolean {
  return !crowd || shown < cap;
}

/** A name tag's priority (lower goes first; the distance in tiles is added): a partymate's, then a resident's. */
export const PARTY_PRIO = -150;
export const RESIDENT_PRIO = -120;
/** A resident's name, pale sage: not an ordinary adventurer's colour, so no cap and no dimming. */
export const RESIDENT_NAME = '#c4d6b0';

/**
 * Does an adventurer's name carry its second line (level, trade)? In a drawn town from zoom 3 on, under that only a
 * partymate's or the hovered one's (`keep`); elsewhere past zoom 2.2.
 */
export function secondLine(town: boolean, zoom: number, keep: boolean): boolean {
  return town ? keep || zoom >= 3 : zoom > 2.2;
}

/**
 * May a tag take its place: its name of width `w` with its baseline at (sx, sy), and with `two` its second line under
 * it, and `gap` px free round it? Books it if so. A `prio` under -900 (the player) always may; under -300 (the hovered) may lie over badges.
 */
export function takePlace(placed: LabelSpace, sx: number, sy: number, w: number, lh: number, two: boolean, prio: number, crowd: boolean, shown: number, cap: number, gap = 0): boolean {
  const x0 = sx - w / 2 - 2;
  const x1 = sx + w / 2 + 2;
  const y0 = sy - lh;
  const y1 = sy + (two ? lh : 0) + 3;
  const free = prio < -900 || (crowdRoom(crowd, shown, cap) && placed.fits(x0 - gap, y0 - gap / 2, x1 + gap, y1 + gap / 2, prio < -300));
  if (free) placed.reserve(x0, y0, x1, y1);
  return free;
}

/** May a second line of width `w` go under a name already placed at (sx, sy)? Books it if so. */
export function takeLine(placed: LabelSpace, sx: number, sy: number, w: number, lh: number): boolean {
  const x0 = sx - w / 2 - 2;
  const x1 = sx + w / 2 + 2;
  const y0 = sy + 3;
  const y1 = sy + lh + 3;
  if (!placed.fits(x0, y0, x1, y1)) return false;
  placed.reserve(x0, y0, x1, y1);
  return true;
}

/** A level line that lost its room stays away this long (s): in a walking crowd it would blink. */
export const LINE_REST = 1.5;
/** Until when a level line stays away: `shown`, its opacity as it is refused; `until`, what it was told before. */
export function lineRest(fits: boolean, shown: number, until: number, t: number): number {
  return !fits && shown > 0.3 ? t + LINE_REST : until;
}

/** Is an adventurer `d` tiles away drawn plainer? Never a partymate or the hovered one (`keep`). */
export function plainBody(d: number, keep: boolean): boolean {
  return !keep && d > BODY_LOD;
}

/**
 * Which of these labels a frame draws, by the crowd rules alone (overlaps aside): sorted by `prio` (lower first),
 * the same order and rules as the renderer's label pass. For tests and tools.
 */
export function pickLabels<T extends { prio: number; d: number; crowd: boolean }>(list: T[]): T[] {
  const out: T[] = [];
  let shown = 0;
  for (const l of [...list].sort((a, b) => a.prio - b.prio)) {
    if (l.crowd && !crowdTagged(l.d, false)) continue;
    if (!crowdRoom(l.crowd, shown)) continue;
    if (l.crowd) shown++;
    out.push(l);
  }
  return out;
}
