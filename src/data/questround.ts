/** The Long Round (docs/design/quests3.md §2 Q6, words in quests3b-text.md §2): each week one road and one hand. Pure data. */
import type { SkillId } from './skills';
import type { StepDef } from './quests';

export interface RoundRow {
  /** Content id (hashed by the week's draw): never rename one once released. */
  id: string;
  /** Short name ("This week: Rime Lair, then Scorchwell"), 18 characters at most. */
  label: string;
  /** Its sentence in the card's clue. */
  clue: string;
  gloss: string[];
  steps: StepDef[];
  journal: string;
  /** The first week it may be drawn in. Every row added after the first release needs one, a week still to come. */
  since?: number;
}
export interface RoundRoad extends RoundRow {
  /** The skill the round's xp goes to. */
  skill: SkillId;
}

export const ROUND = {
  title: 'The Long Round',
  found: 'Posted on the Contract Board, new each week',
  lead: 'One long road, one good turn.',
  gloss: 'Reward chest: a chest with one piece of gear, rolled for your level.',
  tail: 'The board has another round ready. It always does.',
};

export const ROUND_ROADS: RoundRoad[] = [];

export const ROUND_HANDS: RoundRow[] = [];
