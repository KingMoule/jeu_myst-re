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

// ---- polish-ui1 §5: XP per hour in the skill tooltips (docs/design/polish-ui1.md "Build plan" §5) ----
// SKELETON: signatures only; the swarm ticket polish-ui1-W1.3 writes the bodies (behaviour in the plan).

/**
 * Recent XP per hour per skill, from samples of the player's XP taken on the game clock (`g.now`, seconds).
 * One sample per `stepS`; samples older than `windowS` drop off; a gap over `gapS` (a pause, a hidden tab, a return
 * from offline) or the clock going back (a new game) starts the history over.
 */
export class XpRate {
  constructor(
    readonly windowS = 600,
    readonly stepS = 10,
    readonly gapS = 60,
  ) {}
  /** Feeds the current XP of every skill at time t (cheap to call every HUD refresh: keeps one sample per stepS). */
  sample(xp: Readonly<Record<string, number>>, t: number): void {
    void xp;
    void t;
  }
  /** XP per hour for one skill over the kept samples; 0 under 60 s of history, without gain, or when stale. */
  perHour(skill: string, t: number): number {
    void skill;
    void t;
    return 0;
  }
}

/** The tooltip line: '' without a rate, else "1,240 xp/h lately · next level in about 12m 30s" (no ETA at the cap). */
export function xpRateLine(perHour: number, left: number, fmt: (n: number) => string): string {
  void perHour;
  void left;
  void fmt;
  return '';
}
