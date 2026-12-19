// Skills panel rows: how far each skill is from its next level, readable without hovering (phones have no hover).

export interface LevelProgressLike {
  level: number;
  cur: number;
  need: number;
  pct: number;
}

/** The small dim label beside a skill's level: "max" at the cap, "" for an untouched level (no noise on a fresh
 * character), else the whole percent toward the next level (never "100%" before the level actually comes). */
export function skillPctLabel(lp: LevelProgressLike): string {
  if (!lp.need) return 'max';
  if (!(lp.cur > 0) || !Number.isFinite(lp.pct)) return '';
  return `${Math.max(0, Math.min(99, Math.floor(lp.pct * 100)))}%`;
}

/** The progress line of a skill's tooltip: exact xp and what is left, or the cap. */
export function skillXpLine(lp: LevelProgressLike, fmt: (n: number) => string): string {
  if (!lp.need) return 'Highest level reached.';
  return `${fmt(lp.cur)} / ${fmt(lp.need)} xp · <b>${fmt(lp.need - lp.cur)}</b> to level ${lp.level + 1}`;
}
