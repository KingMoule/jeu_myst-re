/**
 * Scale 4 (phase 0): crowd level of detail, in both views (pure rules, unit-tested in tests/crowdlod.test.ts; the
 * renderer applies them). A full realm puts hundreds of adventurers online; the plaza must stay readable and cheap:
 * - Names: an ordinary adventurer's tag (not the player, a partymate, the hovered or a pinned one) shows only within
 *   TAG_RADIUS tiles of the player, and at most CROWD_CAP of them per frame, nearest first. The rest ease out.
 * - Bodies: an ordinary adventurer further than BODY_LOD tiles is drawn plainer (no held weapon or tool, no work
 *   chips or ripples): at that distance the details are a pixel or two, and each costs instances.
 */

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
 * Does a label still fit the frame's crowd budget? Labels come most important first (flushLabels sorts them);
 * `crowd`: an ordinary adventurer's name, `shown`: how many of those already took a place this frame.
 */
export function crowdRoom(crowd: boolean, shown: number): boolean {
  return !crowd || shown < CROWD_CAP;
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
