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
  /** The seasonal tonic brewed from `mat` (adventurers seek it while the season lasts). */
  tonic: string;
  /** The festival that opens each turn of this season (see game/seasons.ts). */
  fest: FestivalDef;
}

/** A short communal festival at the start of a season: everyone offers the season's harvest toward a shared goal. */
export interface FestivalDef {
  name: string;
  /** What the offering is for (shown on the board). */
  purpose: string;
  /** Name of the keepsake given to the player when the offering is met. */
  keepsake: string;
  /** Adventurer lines when they make an offering ({qty}, {mat}, {fest}). */
  offerLines: string[];
  /** The cosmetic a keepsake can be woven into (see game/seasons.ts flourishes; drawn by the renderer by season id). */
  flourish: { name: string; desc: string };
}

/**
 * S3.5a: what a giver is told as a festival whose goal was met closes: in the realm's line while they are alone in the game, on
 * a line of their own when they are not, and as they join when it closed without them.
 */
export const FEST_SAID = {
  thanked: (keepsake: string, tonic: string) => `You receive a ${keepsake} and two ${tonic}s — weave it into a flourish (Realm, R).`,
  thankedAway: (fest: string, keepsake: string, tonic: string) => `${fest} met its goal while you were away: the town kept a ${keepsake} and two ${tonic}s for you.`,
  /** The toasts of a season's turn, its festival's opening and the goal met. */
  begins: (def: SeasonDef) => `${def.icon} ${def.name} begins`,
  opens: (def: SeasonDef) => `${def.icon} Festival: ${def.fest.name}`,
  met: (def: SeasonDef) => `${def.icon} ${def.fest.name}: offering complete`,
  /** How the Chronicle's stories of a giver thanked and of the most generous hand start. */
  thanksStory: 'Thanks — ',
  toastedStory: 'Toasted — ',
};
/** Adventurer reactions to festival generosity. Only ever said on a real offering or festival close. */
export const FEST_LINES = {
  /** Someone saw the player give a lot. {p} = player, {fest}. */
  thankPlayer: [
    'did {p} just stack all that on the {fest} pile? legend',
    'that is a proper offering, {p}. the town will remember',
    'saw what you gave, {p}. respect',
    '{p} carrying {fest} on their back, look at that',
    'ok {p}, now I feel cheap. adding more',
  ],
  /** Someone noticed another adventurer give a lot. {f} = giver, {fest}. */
  thankAgent: ['generous of you {f}', 'nice offering {f}!', '{f} going all in for {fest}', 'good on you {f}'],
  /** At the close, the most generous giver is toasted. {f} = name, {fest}. */
  toast: ['a toast to {f}, the most generous hand at {fest}!', 'three cheers for {f}. {fest} owes you', '{f} gave the most this year. drinks are on me'],
};

export const SEASON_HP_MUL = 1.25;
/** Restless monsters: xp bonus. */
export const SEASON_REWARD_MUL = 1.35;
/** Restless monsters: gold bonus (kept small, a full xp-sized bonus inflated the realm's gold by ~12%). */
export const SEASON_GOLD_MUL = 1.06;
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
    tonic: 'pot_sn_sap',
    fest: {
      name: 'The Tapping',
      purpose: 'Sap and timber stacked at the town well, to raise the new Sapwake pole.',
      keepsake: 'Sapwake Garland',
      flourish: { name: 'Garland Crown', desc: 'A ring of sap-gold leaves that turns slowly above your head.' },
      offerLines: [
        'Hung {qty} {mat} on the {fest} pile. The pole will stand this year.',
        'There, {qty} {mat} for {fest}. Smells like spring already.',
        'Dropped off {qty} {mat}. Who is carving the pole?',
        '{qty} {mat} on the pile. My shoulders have given enough too.',
        'Brought {qty} {mat} for {fest}. Sticky, but it counts.',
        'That pile grows. {qty} {mat} of it is mine.',
        '{qty} {mat}, carried all the way to the well. Somebody clap.',
        'For the pole: {qty} {mat}. Make it a tall one.',
        'I had {qty} {mat} to spare. Now {fest} has them.',
        '{qty} {mat} for the pole. My gran would have brought more.',
      ],
    },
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
    tonic: 'pot_sn_kiln',
    fest: {
      name: 'The Banking of Coals',
      purpose: 'Ore and stone heaped into the town kiln, so it burns through the Cinderwane.',
      keepsake: 'Kiln-Ash Token',
      flourish: { name: 'Kiln Embers', desc: 'Warm motes of kiln-ash that drift up around you and never burn.' },
      offerLines: [
        '{qty} {mat} into the kiln for {fest}. Keep it warm, smiths.',
        'Gave {qty} {mat} to the coals. That is my share.',
        'Kiln is hungry! Fed it {qty} {mat}.',
        '{qty} {mat} for the kiln. My eyebrows went for free.',
        'That is {qty} {mat} to keep the town warm.',
        'Put in {qty} {mat}. The kiln said something. I think it was thanks.',
        '{qty} {mat} for {fest}. Heavy to carry, light to give.',
        'Stand back, {qty} {mat} going in.',
        '{fest}: my {qty} {mat} are in there, somewhere, glowing.',
      ],
    },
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
    tonic: 'pot_sn_mist',
    fest: {
      name: 'The Lantern Wake',
      purpose: 'Fish and pearls set on reed rafts with lanterns, floated down the Greyrun mist.',
      keepsake: 'Reed Lantern',
      flourish: { name: 'Reed Lantern', desc: 'A small reed lantern that floats at your shoulder and sways as you walk.' },
      offerLines: [
        'Floated {qty} {mat} down the river for {fest}. Pretty sight.',
        '{qty} {mat} on the rafts. May the mist go easy on us.',
        'Put {qty} {mat} on a lantern raft. Your turn.',
        'There they go: {qty} {mat} and one small light.',
        '{qty} {mat} for the rafts. I waved. Nobody saw. Good.',
        'Sent {qty} {mat} down the water. It looked back once.',
        'For {fest}: {qty} {mat}. The mist can have those.',
        'My raft leans, but it carries {qty} {mat}.',
        '{qty} {mat} on the water for {fest}. Quietest gift of the year.',
      ],
    },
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
    tonic: 'pot_sn_frost',
    fest: {
      name: 'The Quiet Weaving',
      purpose: 'Herbs woven into frost-wreaths for every door in town, to keep the long cold gentle.',
      keepsake: 'Frost Wreath',
      flourish: { name: 'Frost Halo', desc: 'Quiet flakes that circle you and settle on nothing.' },
      offerLines: [
        'Wove {qty} {mat} into the {fest} wreaths. Fingers are numb.',
        '{qty} {mat} for the wreaths. The south gate still needs one.',
        'Gave {qty} {mat} to {fest}. Smells like snow and sage.',
        '{qty} {mat} for the wreaths. I can feel one of my thumbs again.',
        'Gave {qty} {mat}. Somebody else do the tying, mine come out square.',
        '{qty} {mat} for {fest}. It looks less cold already.',
        'There: {qty} {mat}, frost and all.',
        '{qty} {mat} woven in. That crooked bit is my bit.',
        'My share for {fest}: {qty} {mat}, and a sniffle.',
      ],
    },
  },
];

export const SEASON: Record<string, SeasonDef> = Object.fromEntries(SEASONS.map((s) => [s.id, s]));
