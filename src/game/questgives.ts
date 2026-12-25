import { KEEPSAKE } from '../data/homestead';
import { SKILL_BY_ID, type SkillId } from '../data/skills';
import type { Reward } from '../data/quests';
import { taughtName } from '../data/recipes';
import type { Game } from './game';
import { chaseOdds, chestSpec, owedUniques } from './questrewards';
import { defOf } from './quests';

/**
 * What a quest's card says of its reward, in words: the one source of the Questbook's card and of the quest's page in the
 * Marchbook, so that neither tells more than the other. DOM-free; reads only.
 */
export interface RewardPart {
  id: string;
  /** The picture of its cell on the card. */
  pic: string;
  words: string;
  /** The trade its xp goes to. */
  skill?: SkillId;
}

/**
 * A reward as short parts ("150g", "400 Cooking xp", "the title Good Company", "a reward chest"). A chest that may
 * hold a unique says that it may, never which or how likely; one that pays what is owed, while any unique is (`owed`: how many).
 */
export function rewardParts(r: Reward, owed = 0): RewardPart[] {
  const out: RewardPart[] = [];
  if (r.gold) out.push({ id: 'gold', pic: '💰', words: `${r.gold}g` });
  for (const x of r.xp ?? []) out.push({ id: `xp.${x.skill}`, pic: SKILL_BY_ID[x.skill]?.icon ?? '✦', words: `${x.n} ${SKILL_BY_ID[x.skill]?.name ?? x.skill} xp`, skill: x.skill });
  const chest = chestSpec(r.chest);
  if (chest) {
    const unique = chaseOdds(chest, 0, owed) > 0;
    out.push({ id: 'chest', pic: '🎁', words: chest.small ? 'a small reward chest' : unique ? `a reward chest (it may hold a unique${chest.owed ? ' owed to you' : ''})` : 'a reward chest' });
  }
  if (r.keepsake) out.push({ id: 'keepsake', pic: KEEPSAKE[r.keepsake]?.icon ?? '🎁', words: `the keepsake ${KEEPSAKE[r.keepsake]?.name ?? r.keepsake}` });
  if (r.teaches) out.push({ id: 'teaches', pic: '📜', words: `Teaches: ${taughtName(r.teaches)}` });
  if (r.title) out.push({ id: 'title', pic: '✦', words: `the title ${r.title}` });
  return out;
}
export const rewardBits = (r: Reward, owed = 0): string[] => rewardParts(r, owed).map((p) => p.words);

/** A unique owed to the player: its name, and its lore line under it. */
export interface OwedLine {
  id: string;
  name: string;
  lore: string;
}
export const owedLines = (g: Game): OwedLine[] => owedUniques(g).map((u) => ({ id: u.id, name: u.name, lore: u.lore }));
/** Over the uniques a chest may pay, and in their place when none is owed. */
export const OWED_SAY = { some: 'The chest may hold one of these:', none: 'Nothing is owed to you now, so the chest holds a piece of gear rolled for your level.' } as const;

/** The reward on the card of quest `id`. `owed`: what its chest may pay, until the quest is done; null when it pays none of that. */
export function rewardOf(g: Game, id: string, done: boolean, all: () => OwedLine[] = () => owedLines(g)): { parts: RewardPart[]; owed: OwedLine[] | null } {
  const r = defOf(g, id)!.reward;
  const owed = !done && chestSpec(r.chest)?.owed ? all() : null;
  return { parts: rewardParts(r, owed?.length), owed };
}
