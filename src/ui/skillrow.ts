// Skills panel rows: how far each skill is from its next level, readable without hovering (phones have no hover).
import { fmtDuration } from '../core/util';
import { SKILLS, SKILL_BY_ID, levelProgress, type SkillDef, type SkillId } from '../data/skills';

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

/** The words on a skill's bar: "0 / 83 xp to level 2" (an empty bar says what fills it), or the cap. */
export function skillBarWords(lp: LevelProgressLike, fmt: (n: number) => string): string {
  if (!lp.need) return 'Highest level';
  return `${fmt(lp.cur > 0 ? lp.cur : 0)} / ${fmt(lp.need)} xp to level ${lp.level + 1}`;
}

/** The progress line of a skill's tooltip: exact xp and what is left, or the cap. */
export function skillXpLine(lp: LevelProgressLike, fmt: (n: number) => string): string {
  if (!lp.need) return 'Highest level reached.';
  return `${fmt(lp.cur)} / ${fmt(lp.need)} xp · <b>${fmt(lp.need - lp.cur)}</b> to level ${lp.level + 1}`;
}

// ---- polish-ui1 §5: XP per hour in the skill tooltips (docs/design/polish-ui1.md "Build plan" §5) ----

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
  private samples: { t: number; xp: Record<string, number> }[] = [];
  /** Feeds the current XP of every skill at time t (cheap to call every HUD refresh: keeps one sample per stepS). */
  sample(xp: Readonly<Record<string, number>>, t: number): void {
    const s = this.samples;
    const last = s[s.length - 1];
    if (last) {
      if (t < last.t) s.length = 0;
      else if (t - last.t > this.gapS) s.length = 0;
      else if (t - last.t < this.stepS) return;
    }
    s.push({ t, xp: { ...xp } });
    while (s.length > 1 && t - s[0].t > this.windowS) s.shift();
  }
  /** XP per hour for one skill over the kept samples; 0 under 60 s of history, without gain, or when stale. */
  perHour(skill: string, t: number): number {
    const s = this.samples;
    if (s.length < 2) return 0;
    const first = s[0];
    const last = s[s.length - 1];
    if (t - last.t > this.gapS) return 0;
    const span = last.t - first.t;
    if (span < 60) return 0;
    const gain = (last.xp[skill] ?? 0) - (first.xp[skill] ?? 0);
    return gain > 0 ? (gain / span) * 3600 : 0;
  }
}

/** The tooltip line: '' without a rate, else "1,240 xp/h lately · next level in about 12m 30s" (no ETA at the cap). */
export function xpRateLine(perHour: number, left: number, fmt: (n: number) => string): string {
  if (!(Number.isFinite(perHour) && perHour > 0)) return '';
  if (left > 0) return `${fmt(perHour)} xp/h lately · next level in about ${fmtDuration((left / perHour) * 3600)}`;
  return `${fmt(perHour)} xp/h lately`;
}

// ---- Polish: UI 2: a tap on a skill row pins it to the health frame (saved in settings.hudSkill) ----

/** The pin as saved: null (follow the last skill trained) when absent or not a skill this version knows. */
export function savedPin(raw: unknown): SkillId | null {
  return typeof raw === 'string' && Object.hasOwn(SKILL_BY_ID, raw) ? (raw as SkillId) : null;
}

/** The skill the health frame's XP bar follows: the pinned one, else the last skill trained. */
export function hudSkill(pinned: string | null, last: string): string {
  return pinned ?? last;
}

/** A tap on a skill row: pins that skill, or unpins it when it is already the pinned one. */
export function togglePin(pinned: string | null, id: string): string | null {
  return pinned === id ? null : id;
}

// ---- look 2 (docs/design/look2-ui.md, ticket A6): the rows by section, and when the how-to stands open ----

export interface SkillSection {
  kind: SkillDef['kind'];
  title: string;
  rows: { def: SkillDef; level: number; pct: number; label: string }[];
}
const SECTIONS: readonly [SkillDef['kind'], string][] = [['combat', 'Fighting'], ['gathering', 'Gathering'], ['crafting', 'Crafting']];

/** The panel's rows: fighting, gathering, crafting, each in the order of the skills' list. */
export function skillSections(xp: Readonly<Record<SkillId, number>>): SkillSection[] {
  return SECTIONS.map(([kind, title]) => ({
    kind,
    title,
    rows: SKILLS.filter((def) => def.kind === kind).map((def) => {
      const lp = levelProgress(xp[def.id]);
      return { def, level: lp.level, pct: lp.pct, label: skillPctLabel(lp) };
    }),
  }));
}

/** The how-to stands open while the total level is under this, unless the player has folded or opened it. */
const HOWTO_UNDER = 40;
export const howtoOpen = (total: number, chosen?: boolean): boolean => chosen ?? total < HOWTO_UNDER;
