// Quests (docs/design/quests.md §2): pure data. The runner is game/quests.ts; the adventurers' own guild quests are
// another thing (guilds.ts). Quest ids are content ids: immutable once released (they are saved in PlayerState.quests).
import type { SkillId } from './skills';
import type { Slot } from './items';
import type { GoalTargetSpec } from '../game/goalmarker';
import type { DayPart } from '../render/daylight';

/**
 * What the player does, reported by a one-line hook where they already do it (Game.act). The player's alone.
 * Every kind has its hook (Q1a, Q1b); `extra` says more about some of them (ACT_EXTRA).
 */
export type ActKind =
  | 'kill' | 'camp' | 'boss' | 'gather' | 'craft' | 'cook' | 'brew' | 'eat' | 'quaff' | 'use' | 'search' | 'lay'
  | 'delve' | 'buy' | 'sell' | 'contract' | 'caravan' | 'give' | 'plant' | 'harvest' | 'enchant' | 'carve' | 'party';

/**
 * An act's id and `extra`, by kind (a step's Cond matches the id, and the extra when it names one):
 * - kill: the monster kind (MonsterDef id); extra 'elite', 'leader' or 'regional'.
 * - camp: `camp_<zone>` (the camp kind, CAMP_KINDS). boss: the colossus (WORLD_BOSSES id); extra 'top' for a top-3 share.
 * - gather: the material got (a node's yield, a snare's catch). craft / cook / brew / carve: the material or gear base
 *   made (n = how many; carve: a talisman from the Trophy Lodge, extra 'recarve' for a re-carve).
 * - eat (food) / quaff (a draught or a tonic): the material. plant: the seed; harvest: the crop's material (n = how many).
 * - use: the place id or the station id ('roadcamp': resting or trading at a lit road camp's fire with campers by it).
 * - search: 'ruin' (old-realm ruins; extra the site's key) or a hidden thing's id (Q4: the Sunk Chest).
 * - lay: the block laid on a work (n = blocks; extra the work id). delve: the floor's biome def id (each floor of the
 *   Hollow Stair entered; extra the depth). enchant: the operation ('temper', 'reforge', 'inscribe', 'ascend'; extra
 *   the dearest mote spent). caravan: where it went ('far', 'stockade', 'scorchwell'), only for a trip brought home.
 * - buy / sell: the material (or gear base) and how many; extra where: 'book' (the Trading Post's order book, here or
 *   at the stockade), 'factor' (a factor's own price board), 'barter' (a camper at a road camp), 'vendor' (the General
 *   Goods vendor). A Cond without `extra` never counts the vendor (§2: book trades only).
 * - contract: what was handed in; extra 'request', 'gear', 'grand' (the week's grand contract, once complete) or 'need'
 *   (an adventurer's Need filled on the board).
 * - give: the material (or gear base) given and how many; extra who to: an adventurer's id, a stand-in (STAND_INS key)
 *   or 'gathering'. In a Cond, `extra: 'role'` means the adventurer who holds the step's role.
 * - party: 'join' (the player joins or forms a party), 'mate' (an adventurer joins the player's party; extra their id),
 *   'roadcamp' (resting at a lit road camp's fire with a partymate by it).
 */
export const campActId = (zone: number) => `camp_${zone}`;

/** A step's goal: an act counter (`extra`: see ActKind's notes), a state check, or any of several (many paths). */
export type Cond =
  | { act: ActKind; id?: string; n: number; extra?: string }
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
  /** The words in the clue that point at it ("a green thing from the water's edge"); the lint finds them there. */
  via?: string;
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
  /**
   * A step whose goal needs something not built yet: 'q4' (the Sunk Chest). The text lint skips only these, and says
   * so. Remove the flag when it lands. (Q1b's acts and roles are live: no step waits on them.)
   */
  hook?: 'q4'[];
  /** A role step (§3b): an adventurer plays a part, always with a stand-in (RoleDef). */
  role?: RoleDef;
}

/**
 * A role (docs/design/quests.md §3b): `{key}` in the step's text names a real adventurer the runner picks, and the
 * goal's branch with `extra: 'role'` is done for (or with) them. The goal always has another branch done for the
 * stand-in (`extra: standIn`), so the step never stalls: while no adventurer fits, the stand-in holds the role, the
 * card reads `alone`, and that branch is the one open (while an adventurer holds it, only theirs is).
 * - The pick hashes the realm seed, the quest, its accept time and the step over the adventurers who fit, sorted by
 *   id (no rng). Fit: online, in the quest's band (a little either side), able to pay for what they ask; `like`
 *   adventurers first.
 * - A give role posts a real Need on the Contract Board for the branch's goods (needs.ts, reserved for the player:
 *   adventurers leave it). Filling it is the give.
 * - Held for the whole step: if the adventurer leaves the realm or dies, or is away (offline, in a rift) for
 *   ROLE_AWAY seconds, another who fits takes it; if none does, the stand-in.
 */
export interface RoleDef {
  key: string;
  /** Who stands in when no adventurer fits (a STAND_INS key). */
  standIn: string;
  /** The step's text while the stand-in holds the role (no `{key}` in it). */
  alone: string;
  /** What the role's Need is for, in the holder's words ("the stockade's new walk"). */
  why: string;
  /** Adventurers picked first when any fit: makers (crafters, merchants, masons) or fighters. */
  like?: 'maker' | 'fighter';
}

/**
 * The stand-ins: townsfolk who take a role's part when no adventurer can (and take a step's goods when it gives to
 * them by name). Handing them over is deliberate: standing at their station with the goods, the Questbook's "Hand
 * over" button (op `questHandOver`); opening the station only says what they wait for.
 */
export interface StandIn {
  /** As the text says it ("the factor"). */
  name: string;
  /** Their station (World.stations id) and, for an outpost's building, its site. */
  station: string;
  site?: 'outpost' | 'scorchwell';
}
export const STAND_INS: Record<string, StandIn> = {
  factor: { name: 'the factor', station: 'market', site: 'outpost' },
};
/** A role holder away this long (world seconds: offline, or in a rift) gives the role up to another. */
export const ROLE_AWAY = 600;
/**
 * A role holder's words, said only on real events: the Need posted, the goods given (a whisper to the player), the
 * goods put to use where they were wanted. {p} the player, {goods} what and how many ("8 Oak Planks"), {why}
 * RoleDef.why, {at} the board, {o} the stockade.
 */
export const ROLE_LINES = {
  post: [
    'Pinned a Need at {at}: {goods} for {why}. Fair pay, and I am in a hurry.',
    'Anyone carrying {goods}? My Need is up at {at}, for {why}.',
  ],
  thanks: [
    'Thank you, {p}. {goods}, just what {why} wanted. I will carry them out myself.',
    '{p}, you came through. Every one of them goes straight into {why}.',
  ],
  used: [
    '{goods} laid into {why} at {o}. {p} brought them, if anyone asks.',
    'Done at {o}: {why} stands on what {p} brought.',
  ],
};

/**
 * A reward chest's roll (game/questrewards.ts; docs/design/quests.md §3b "Rewards"). One piece of gear, rolled as an
 * upgrade: for the slot that needs it most (or one of `slots`), of the player's weapon family and armour type, at the
 * top of the band, never below the rarity already worn there, rerolled once if it would be the worn piece again.
 */
export interface ChestSpec {
  /** A small chest (the first pages): a plain rare-floor roll, no chase item. */
  small?: true;
  /** Only these slots (R2: an amulet or a ring). */
  slots?: Slot[];
  /** The chase item: a unique (data/uniques.ts) this chest may hold instead, at `odds` plus the shared pity. */
  chase?: string;
  /** Base odds of the chase item (0.03 = 3%). */
  odds?: number;
}

export interface Reward {
  gold?: number;
  xp?: { skill: SkillId; n: number }[];
  /** A title the player may wear (profile, party greetings). */
  title?: string;
  /** One rolled piece of gear, shown as "reward chest" (the code word `waycache` is never shown). `true`: a full chest. */
  chest?: true | ChestSpec;
  /** A keepsake for the croft's trophy wall: a KEEPSAKES id (data/homestead.ts). */
  keepsake?: string;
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
  /** Where it starts, as the card says it ("Found at the Old Lookout"). Every quest in QUESTS has one. */
  found?: string;
  /** The zones (ZONES ids) it plays in: the card names them, and a riddle's marker shows only these. */
  zones?: number[];
  /** One-line plain glosses for jargon the quest's text uses ("Camp: a monster hideout. ..."). */
  gloss?: string[];
  /** The giver's ask (chains) or the riddle itself. */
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


/**
 * Chapter 1 (Q3 text). Ids are content ids: never rename them once released.
 *   q_bread_bristles  C4  chain, the book's first page (Brindlehollow, Greenwood)
 *   q_red_hour        R1  riddle (Greenwood)
 *   q_drowned_asks    R2  riddle (Mirefen)
 *   q_palisade        C1  chain (Mirefen, Sallowmere Stockade)
 * The fairness lint is tests/questtext.test.ts: read its rules before you write a clue.
 */
export const QUESTS: QuestDef[] = [
  {
    id: 'q_bread_bristles',
    kind: 'chain',
    title: 'Bread and Bristles',
    giver: { station: 'hearth' },
    found: 'Found at the Hearth in Brindlehollow',
    zones: [0, 1],
    band: [8, 14],
    offerAt: 1,
    needs: { goals: [BOOK_GOAL] },
    sites: ['field', 'hearth', 'contracts'],
    gloss: [
      'Camp: a monster hideout. Beat its camp leader to clear it.',
      'Reward chest: a chest with one piece of gear, rolled for your level.',
    ],
    clue: 'The cook at the Hearth keeps a list. Quills for the basting brushes, roots for the pot, a favour for the Contract Board, a hideout cleared before supper, and a seat at a fire that is not your own.',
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
    reward: { gold: 150, xp: [{ skill: 'cooking', n: 400 }], chest: { small: true }, title: 'Good Company' },
    journal: 'Quills for the brushes, roots for the pot, a board notice, a camp cleared, and a fire shared. Brindlehollow knows your face now.',
  },
  {
    id: 'q_red_hour',
    kind: 'riddle',
    title: 'The Red Hour',
    giver: { place: 'gw_lookout' },
    found: 'Found at the Old Lookout',
    zones: [1],
    band: [6, 14],
    needs: { goals: ['cairn'] },
    sites: ['gw_cairn'],
    gloss: ['Reward chest: a chest with one piece of gear, rolled for your level.'],
    clue: 'Cut into the lookout\'s rail: "Wayfarers leave a stone for the road. Leave yours again when the red sky closes the day, not in the plain light of day, and the road will remember your name."',
    nudges: [
      'The stones are laid on a road, by travellers, one a day, and an earlier stone does not matter. The dial on your screen has a name for the red hour between Day and Night.',
      'The Wayfarer\'s Cairn, at Dusk. Lay your stone as the sky goes red. It counts even if you laid one earlier today.',
    ],
    facts: [
      { kind: 'place', v: "Wayfarer's Cairn", via: 'Wayfarers leave a stone' },
      { kind: 'part', v: 'Dusk', via: 'the red sky closes the day' },
    ],
    steps: [
      {
        text: 'Answer the lookout\'s rail.',
        sys: 'place',
        goal: { act: 'use', id: 'gw_cairn', n: 1 },
        when: { part: ['Dusk'] },
        where: { site: 'gw_cairn', r: 4 },
        miss: {
          time: 'The stones are only grey. Not in the plain light of day.',
          place: 'A fine stone, but the road only remembers the one laid on its own cairn.',
        },
        mark: 'zone',
      },
    ],
    reward: { gold: 80, chest: { small: true }, title: 'Roadfriend' },
    journal: 'You laid your stone as the sky went red, and the cairn took it like a name. Travellers on the Greenwood road call you Roadfriend now.',
  },
  {
    id: 'q_drowned_asks',
    kind: 'riddle',
    title: 'What the Drowned One Asks',
    giver: { place: 'mf_shrine' },
    found: 'Found at the Drowned Shrine',
    zones: [2],
    band: [16, 26],
    needs: { goals: ['mire'] },
    sites: ['mf_shrine'],
    gloss: ['Reward chest: a chest with one piece of gear, rolled for your level.'],
    clue: 'Under the reeds, the basin holds a line of old script: "Bring me a green thing from the water\'s edge, a silver thing with teeth from the deepest pool, and a handful of the dark the Lurkers leave behind. Come when night has fallen and the town\'s windows are lit."',
    nudges: [
      'The water\'s edge grows a bitter herb. The fishing spot called Deep Pool gives a fish that is all teeth. The dark is the residue a Bog Lurker leaves when it falls.',
      'Mirewort, Raw Pike and Dim Essence, one of each, carried to the Drowned Shrine at Night. The Trading Post sells what you cannot gather.',
    ],
    facts: [
      { kind: 'item', v: 'Mirewort', via: 'a green thing from the water\'s edge' },
      { kind: 'item', v: 'Raw Pike', via: 'a silver thing with teeth from the deepest pool' },
      { kind: 'item', v: 'Dim Essence', via: 'the dark the Lurkers leave behind' },
      { kind: 'part', v: 'Night', via: 'night has fallen and the town\'s windows are lit' },
    ],
    steps: [
      {
        text: 'Answer the shrine\'s request.',
        sys: 'place',
        goal: { act: 'use', id: 'mf_shrine', n: 1 },
        when: { part: ['Night'] },
        where: { site: 'mf_shrine', r: 4 },
        holding: [
          { id: 'herb_mirewort', qty: 1 },
          { id: 'fish_pike', qty: 1 },
          { id: 'essence', qty: 1 },
        ],
        take: true,
        miss: {
          time: 'The bell hangs dull and silent. Whatever listens here keeps to the dark.',
          items: 'The reeds lean closer and the basin stays empty. It asked for three things, and you carry none of them.',
          some: 'The basin takes what you bring, then waits. It asked for more than this.',
          place: 'Nothing answers out here. The shrine\'s basin is the place to ask.',
        },
        mark: 'zone',
      },
    ],
    reward: { gold: 260, chest: { slots: ['amulet', 'ring'], chase: 'u_grieving_lantern', odds: 0.03 } },
    journal: 'A leaf, a fish and a handful of dark, laid in the basin after sundown. The water took them without a ripple, and left something on the stones for you.',
  },
  {
    id: 'q_palisade',
    kind: 'chain',
    title: 'Stakes Against the Silt',
    giver: { factor: 'outpost' },
    found: "Found at the Factor's Post, Sallowmere Stockade",
    zones: [2],
    band: [14, 24],
    needs: { goals: ['outpost'] },
    sites: ['workbench', 'mf_lantern'],
    gloss: [
      'Camp: a monster hideout. Beat its camp leader to clear it.',
      'Need: something an adventurer is short of, posted on the Contract Board.',
      'Reward chest: a chest with one piece of gear, rolled for your level.',
    ],
    clue: 'The factor at Sallowmere wants the palisade restaked before the wet season: oak for the posts, planks for the walk, a steady hand to carry them, a hideout cleared upwind and medicine for the cutters. After that, says the factor, ask the Stilt Lantern.',
    steps: [
      { text: 'Fell 12 Oak Logs.', sys: 'logging', goal: { act: 'gather', id: 'log_oak', n: 12 }, mark: { node: 'tree_oak' } },
      { text: 'Saw 8 Oak Planks at the Workbench.', sys: 'workbench', goal: { act: 'craft', id: 'plank_oak', n: 8 }, mark: { station: 'workbench' } },
      {
        text: 'Give 8 Oak Planks to {builder}, who has posted a Need for them on the Contract Board.',
        sys: 'adventurers',
        goal: { any: [{ act: 'give', id: 'plank_oak', n: 8, extra: 'role' }, { act: 'give', id: 'plank_oak', n: 8, extra: 'factor' }] },
        role: {
          key: 'builder',
          standIn: 'factor',
          alone: "Give 8 Oak Planks to the factor at the Factor's Post in Sallowmere Stockade.",
          why: "the stockade's new walk",
          like: 'maker',
        },
        mark: 'zone',
      },
      { text: 'Clear the Gulper Wallow in the Mirefen.', sys: 'camp', goal: { act: 'camp', id: campActId(2), n: 1 }, mark: 'zone' },
      {
        text: 'Hand 3 Mending Draughts to the factor, brewed or bought at the Trading Post.',
        sys: 'market',
        goal: { act: 'give', id: 'pot_heal_2', n: 3, extra: 'factor' },
        mark: 'zone',
      },
      {
        text: 'Open what the mud swallowed under the Stilt Lantern, after dark.',
        sys: 'place',
        goal: { act: 'search', id: 'mf_sunkchest', n: 1 },
        when: { part: ['Night'] },
        where: { site: 'mf_lantern', r: 6 },
        miss: {
          time: 'Only dark mud under the stilts. What sank here shows itself after sundown.',
          place: 'Wrong mud. The chest sank under the Stilt Lantern\'s own stilts.',
        },
        mark: { spot: 'mf_lantern' },
      },
    ],
    reward: { gold: 450, chest: { chase: 'u_bramblecoat', odds: 0.03 }, keepsake: 'ks_palisade_nail', title: 'Stakewright' },
    journal: 'New oak stakes stand in the silt, a hideout is cold, the cutters have their medicine, and the factor owes you a favour. The chest under the lantern held the first nail of the old palisade.',
  },
];

export const QUEST: Record<string, QuestDef> = Object.fromEntries(QUESTS.map((q) => [q.id, q]));
