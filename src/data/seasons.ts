import type { MonsterShape } from './monsters';
import type { SkillId } from './skills';

/**
 * Seasons of the realm: a fixed rotation driven by world time (see game/seasons.ts).
 * IDs (season ids, seasonal materials and recipes) are immutable once released — add, don't rename.
 */
export interface SeasonDef {
  id: string;
  name: string;
  icon: string;
  color: string;
  flavor: string;
  /** Gathering skill that yields more this season. */
  skill: SkillId;
  /** Chance per gather action of one extra unit (player and adventurers). */
  yieldBonus: number;
  /** Chance per gather action of the boosted skill to also turn up the seasonal material. */
  matChance: number;
  /** Monster family that runs restless: tougher, but richer in xp and gold. */
  family: MonsterShape;
  familyName: string;
  /** Seasonal material, found only while this season lasts. */
  mat: string;
  /** Goods the townsfolk crave this season: adventurers raise their price beliefs when it turns. */
  demand: string[];
  /** Adventurer lines when the season turns ({season}, {mat}, {skill}, {family}). */
  lines: string[];
}

export const SEASON_HP_MUL = 1.25;
export const SEASON_REWARD_MUL = 1.35;
export const SEASON_DEMAND_MUL = 1.12;
export const SEASON_GLUT_MUL = 0.92;

export const SEASONS: SeasonDef[] = [
  {
    id: 'sapwake',
    name: 'The Sapwake',
    icon: '🌱',
    color: '#8fdc6a',
    flavor: 'Sap runs loud in every trunk and the woods hum like a hive.',
    skill: 'logging',
    yieldBonus: 0.3,
    matChance: 0.02,
    family: 'beast',
    familyName: 'Beasts',
    mat: 'sn_sapgold',
    demand: ['plank_oak', 'hide'],
    lines: [
      'Sapwake! Every tree out there is dripping gold. Grab an axe.',
      'The woods are humming again. {family} are hungry too, mind the wolves.',
      'Who is buying {mat}? I plan to fell half the forest this season.',
      'Smell that? {season}. Best logging of the year.',
    ],
  },
  {
    id: 'cinderwane',
    name: 'The Cinderwane',
    icon: '🔥',
    color: '#ff8a4a',
    flavor: 'Old fires breathe under the hills; veins of ore split open on their own.',
    skill: 'mining',
    yieldBonus: 0.3,
    matChance: 0.02,
    family: 'golem',
    familyName: 'Golems',
    mat: 'sn_kilnglass',
    demand: ['food_trout', 'pot_heal_2'],
    lines: [
      'The hills are warm again. Cinderwane, everyone, pickaxes out.',
      'Heard the golems wake angry in {season}. Bring food.',
      'Found {mat} last time this came round. Going back for more.',
      'Forges will be busy. Ore is about to get cheap.',
    ],
  },
  {
    id: 'greyrun',
    name: 'The Greyrun',
    icon: '🌫',
    color: '#a8c4d8',
    flavor: 'A low mist walks the rivers, and the fish follow it upstream.',
    skill: 'fishing',
    yieldBonus: 0.3,
    matChance: 0.02,
    family: 'wraith',
    familyName: 'Wraiths',
    mat: 'sn_mistpearl',
    demand: ['bar_iron', 'essence'],
    lines: [
      'Mist on the water. The Greyrun is here, the fish are practically jumping.',
      'Wraiths get bold in this fog. Stay close to the shore.',
      'If anyone pulls up a {mat}, I am buying.',
      '{season} again? My rod has been waiting all year.',
    ],
  },
  {
    id: 'stillwhite',
    name: 'The Stillwhite',
    icon: '❄',
    color: '#cfe8ff',
    flavor: 'Frost settles without wind, and pale blossoms open only in the cold.',
    skill: 'herbalism',
    yieldBonus: 0.3,
    matChance: 0.02,
    family: 'humanoid',
    familyName: 'Raiders and brigands',
    mat: 'sn_frostcap',
    demand: ['food_pike', 'log_oak'],
    lines: [
      'Stillwhite. Frostcaps are blooming, herb pickers get moving.',
      'Bandits come down from the hills when it freezes. Watch the roads.',
      'Paying well for {mat}, the alembics need them.',
      'Quiet frost, loud markets. I love {season}.',
    ],
  },
];

export const SEASON: Record<string, SeasonDef> = Object.fromEntries(SEASONS.map((s) => [s.id, s]));
