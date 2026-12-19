// Quests (docs/design/quests.md §2): pure data. The runner is game/quests.ts; the adventurers' own guild quests are
// another thing (guilds.ts). Quest ids are content ids: immutable once released (they are saved in PlayerState.quests).
import type { SkillId } from './skills';
import type { GoalTargetSpec } from '../game/goalmarker';
import type { DayPart } from '../render/daylight';

/**
 * What the player does, reported by a one-line hook where they already do it (Game.act). The player's alone.
 * Q1a hooks: kill, camp, gather (nodes and snares), craft, cook, brew, harvest, use (a place, a station, a lit road
 * camp's fire with campers). The rest arrive with Q1b.
 */
export type ActKind =
  | 'kill' | 'camp' | 'boss' | 'gather' | 'craft' | 'cook' | 'brew' | 'eat' | 'quaff' | 'use' | 'search' | 'lay'
  | 'delve' | 'buy' | 'sell' | 'contract' | 'caravan' | 'give' | 'plant' | 'harvest' | 'enchant' | 'carve' | 'party';

/**
 * An act's id, by kind: kill = the monster kind (MonsterDef id; `extra` is 'elite', 'leader' or 'regional');
 * camp = `camp_<zone>` (the camp kind, CAMP_KINDS); gather = the material got (a node's yield, a snare's catch);
 * craft / cook / brew = the material or gear base made (n = how many); harvest = the crop's material (n = how many);
 * use = the place id or the station id ('roadcamp' for a lit road camp's fire with campers by it).
 */
export const campActId = (zone: number) => `camp_${zone}`;

/** A step's goal: an act counter, a state check, or any of several (many paths). */
export type Cond =
  | { act: ActKind; id?: string; n: number }
  | { have: string; n: number }
  | { level: [SkillId, number] }
  | { depth: number }
  | { found: string }
  | { any: Cond[] };

/** The system a step belongs to: its icon shows while the step is still ahead (the road ahead without spoilers). */
export type SysIcon =
  | 'trapping' | 'field' | 'hearth' | 'contracts' | 'camp' | 'party' | 'logging' | 'workbench' | 'adventurers'
  | 'market' | 'place' | 'crag' | 'yard' | 'hones' | 'elites' | 'works' | 'alembic' | 'caravans' | 'worldboss'
  | 'dungeon' | 'enchanting' | 'fishing' | 'mining' | 'forge' | 'combat' | 'talismans';

export const SYS_ICON: Record<SysIcon, string> = {
  trapping: '🐾', field: '🌱', hearth: '🍲', contracts: '📜', camp: '⛺', party: '🤝', logging: '🪓', workbench: '🔧',
  adventurers: '🧑', market: '⚖', place: '🗺', crag: '⛰', yard: '🧱', hones: '🗡', elites: '💀', works: '🏛',
  alembic: '⚗', caravans: '🛒', worldboss: '🐉', dungeon: '🕳', enchanting: '✨', fishing: '🎣', mining: '⛏',
  forge: '🔨', combat: '⚔', talismans: '🦴',
};

/** Who gives the quest (where it starts: Q2 shows "Found at ..."). */
export type Giver = { place: string } | { station: string } | { factor: string } | { tale: true } | { board: true };

/** A fact a riddle's clue encodes, of a kind the game shows (the lint in tests/questtext.test.ts reads them). */
export interface Fact {
  kind: 'place' | 'part' | 'season' | 'moon' | 'item';
  /** The display name as the game shows it ("Wayfarer's Cairn", "Dusk", an item's tooltip name). */
  v: string;
}

export interface StepDef {
  /** The objective line. */
  text: string;
  sys: SysIcon;
  goal: Cond;
  /** When the goal counts (the wall-clock day part; the season and the moon are bonus or `any` only, §3a rule 2). */
  when?: { part?: DayPart[]; season?: string; fullMoon?: true };
  /** Where the player must stand when the goal fires: by a place or station (within r tiles), or in a zone (Realm 2.0
   * lands come with the first quest written for them). */
  where?: { site?: string; zone?: number; r?: number };
  /** Goods checked when the goal fires (and taken with `take`). */
  holding?: { id: string; qty: number }[];
  take?: true;
  /** Near-miss lines (right place, wrong time or goods): a guess is never met with silence. */
  miss?: { time?: string; place?: string; items?: string; some?: string };
  mark?: GoalTargetSpec | 'zone' | 'none';
}

export interface Reward {
  gold?: number;
  xp?: { skill: SkillId; n: number }[];
  /** A title the player may wear (profile, party greetings). */
  title?: string;
}

export interface QuestDef {
  id: string;
  kind: 'riddle' | 'chain' | 'rite';
  title: string;
  giver: Giver;
  /** Combat levels it is written for ("Level 8-14"); offered from band[0] - 3 unless `offerAt` says otherwise. */
  band: [number, number];
  /** The Combat level it is offered from (the book's first page is offered as soon as the book opens). */
  offerAt?: number;
  needs?: { quests?: string[]; goals?: string[]; skill?: [SkillId, number] };
  /** Place or station ids it uses: not offered in a realm that lacks one of them. */
  sites?: string[];
  clue?: string;
  nudges?: [string, string];
  facts?: Fact[];
  steps: StepDef[];
  reward: Reward;
  /** The epilogue for the Journal tab. */
  journal: string;
}

/** The guided goal that opens the Questbook. */
export const BOOK_GOAL = 'gear';
/** At most this many quests run at once. */
export const MAX_ACTIVE = 8;
/** Minutes of play with a riddle running before its first and second nudge. */
export const NUDGE_AT = [20 * 60, 60 * 60] as const;
/** The book's one-time welcome page. */
export const QUEST_WELCOME = 'The guided goals carry on in the goal bar. Quests are extra roads; take them when you like.';

// Draft text (Q3: the narrative designer writes the final words and the lint).
export const QUESTS: QuestDef[] = [
  {
    id: 'q_bread_bristles',
    kind: 'chain',
    title: 'Bread and Bristles',
    giver: { station: 'hearth' },
    band: [8, 14],
    offerAt: 1,
    needs: { goals: [BOOK_GOAL] },
    sites: ['field', 'hearth', 'contracts'],
    steps: [
      { text: 'Bring 4 Thistlehog Quills from your snares.', sys: 'trapping', goal: { act: 'gather', id: 'trap_quill', n: 4 }, mark: { spot: 'warren' } },
      { text: 'Harvest 3 Hearthroot from the Tilled Field.', sys: 'field', goal: { act: 'harvest', id: 'crop_hearthroot', n: 3 }, mark: { station: 'field' } },
      { text: 'Simmer 2 Hearthroot Stews at the Hearth.', sys: 'hearth', goal: { act: 'cook', id: 'food_rootstew', n: 2 }, mark: { station: 'hearth' } },
      { text: 'Fill one request on the Contract Board.', sys: 'contracts', goal: { act: 'contract', n: 1 }, mark: { station: 'contracts' } },
      { text: 'Clear the Briar Hideout in the Greenwood.', sys: 'camp', goal: { act: 'camp', id: campActId(1), n: 1 }, mark: 'zone' },
      {
        text: 'Sit at a lit road camp with a partymate, or with any adventurer sitting up there.',
        sys: 'party',
        goal: { any: [{ act: 'party', id: 'roadcamp', n: 1 }, { act: 'use', id: 'roadcamp', n: 1 }] },
        mark: 'none',
      },
    ],
    reward: { gold: 150, xp: [{ skill: 'cooking', n: 400 }], title: 'Good Company' },
    journal: 'Quills for the brushes, roots for the pot, a board notice, a camp cleared, and a fire shared. Brindlehollow knows your face now.',
  },
];

export const QUEST: Record<string, QuestDef> = Object.fromEntries(QUESTS.map((q) => [q.id, q]));
