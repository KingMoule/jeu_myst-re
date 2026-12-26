// Quests (docs/design/quests.md §2): pure data. The runner is game/quests.ts; the adventurers' own guild quests are
// another thing (guilds.ts). Quest ids are content ids: immutable once released (they are saved in PlayerState.quests).
import type { SkillId } from './skills';
import type { Slot } from './items';
import type { GoalTargetSpec } from '../game/goalmarker';
import type { DayPart } from '../render/daylight';
import type { MarkId, PersonId } from './townsfolk';
import { TOWN_QUESTS } from './questtown';
import { LAND_QUESTS } from './questlands';
import { WEB_QUESTS } from './questweb';
import { QUEST_ITEMS } from './questitems';
import { VALE_QUESTS } from './questvale';
import { VALE2_QUESTS } from './questvale2';
import { FAR_QUESTS } from './questfar';
import { whenKiln } from './kilnopen';
import { REALM_OPEN } from './realmclosed';
import { QUEST_ITEMS_2 } from './questitems2';
import { WILD_QUESTS } from './questwild';

/**
 * What the player does, reported by a one-line hook where they already do it (Game.act). The player's alone.
 * Every kind has its hook (Q1a, Q1b); `extra` says more about some of them (ACT_EXTRA).
 */
export type ActKind =
  | 'kill' | 'camp' | 'boss' | 'gather' | 'craft' | 'cook' | 'brew' | 'eat' | 'quaff' | 'use' | 'search' | 'lay'
  | 'delve' | 'buy' | 'sell' | 'contract' | 'caravan' | 'give' | 'plant' | 'harvest' | 'enchant' | 'carve' | 'party'
  | 'raid' | 'rift' | 'talk' | 'haul';

/**
 * An act's id and `extra`, by kind (a step's Cond matches the id, and the extra when it names one):
 * - kill: the monster kind (MonsterDef id); extra 'elite', 'leader' or 'regional'.
 * - camp: `camp_<zone>` (the camp kind, CAMP_KINDS). boss: the colossus (WORLD_BOSSES id); extra 'top' for a top-3 share.
 * - gather: the material got (a node's yield, a snare's catch). craft / cook / brew / carve: the material or gear base
 *   made (n = how many; a kiln's batch of ten: extra 'true'; carve: a talisman from the Trophy Lodge, extra 'recarve' for a re-carve).
 * - eat (food) / quaff (a draught or a tonic): the material. plant: the seed (extra 'pot': sown in a seedpot); harvest: the crop's material (n = how many).
 * - use: the place id or the station id ('roadcamp': resting or trading at a lit road camp's fire with campers by it;
 *   'ring': standing within a ring of standing stones wearing a talisman, only while a step asks for it: ruins.ts); a land's
 *   act has its own extra (what its handler's `run` returns: firstlands.ts `landAct`), as 'sung' at the Answering Reeds, 'out', 'back' and 'taper' at the Toll-Keeper's Hut, and 'swap' and 'taper' at the Lost-and-Found Thorn.
 * - search: 'ruin' (old-realm ruins; extra the site's key) or a hidden thing's id (Q4: the Sunk Chest; Q9: the loose
 *   flagstone on its Hollow Stair floor).
 * - lay: the block laid on a work (n = blocks; extra the work id). delve: the floor's biome def id (each floor of the
 *   Hollow Stair entered; extra the depth). enchant: the operation ('temper', 'reforge', 'inscribe', 'ascend'; extra
 *   the dearest mote spent). caravan: where it went ('far', 'stockade', 'scorchwell'), only for a trip brought home.
 * - buy / sell: the material (or gear base) and how many; extra where: 'book' (the Trading Post's order book, here or
 *   at the stockade), 'factor' (a factor's own price board), 'barter' (a camper at a road camp), 'stall' (a guest at the
 *   croft's gate stall), 'vendor' (the General Goods vendor). A Cond without `extra` never counts the vendor (§2: book trades only).
 * - contract: what was handed in; extra 'request', 'gear', 'grand' (the week's grand contract, once complete) or 'need'
 *   (an adventurer's Need filled on the board).
 * - give: the material (or gear base) given and how many; extra who to: an adventurer's id, a stand-in (STAND_INS key)
 *   or 'gathering'. In a Cond, `extra: 'role'` means the adventurer who holds the step's role.
 * - party: 'join' (the player joins or forms a party), 'mate' (an adventurer joins the player's party; extra their id),
 *   'roadcamp' (resting at a lit road camp's fire with a partymate by it).
 * - raid: a warren defended, for each player with a fair share of the raiders (raids.ts); no id, no extra.
 * - rift: a Rift guardian brought down, for each player with a share of it (sim.ts onRiftBossKilled); no id, no extra.
 *   `use` 'ruin': a click within reach of any old-realm ruins, searched today or not (ruins.ts RUIN_ACT).
 *   `use` of a first land (game/firstlands.ts): extra, which of its acts: `load` (the gauge), `stone` and `lift` (the weir),
 *   `clean3` and `clean6` (the sack: that many clean swings in a row), `pull` and `seed` (the rows); none for the others.
 * - talk (docs/design/town/people.md §8): a resident spoken to about a quest, on their card, standing by their person
 *   (quests.ts `talkTo`, never sent by merely opening the card): a PersonId; extra the answer picked (Choice.id), if any.
 * - haul: a parcel or a return bag brought to its hub (parcels.ts): the hub's id.
 */
export const campActId = (zone: number) => `camp_${zone}`;

/**
 * A step's goal: an act counter (`extra`: see ActKind's notes; `from`: a `delve` counts only at that depth or deeper), a
 * state check, or any of several (many paths).
 */
export type Cond =
  | { act: ActKind; id?: string; n: number; extra?: string; from?: number }
  | { have: string; n: number }
  | { level: [SkillId, number] }
  /** The player's lore of a beast has this rank or a higher one (data/beastlore.ts: 1 Acquainted to 4 Steeped). */
  | { lore: [string, number] }
  | { depth: number }
  | { found: string }
  | { any: Cond[] };

/** The system a step belongs to: its icon shows while the step is still ahead (the road ahead without spoilers). */
export type SysIcon =
  | 'trapping' | 'field' | 'hearth' | 'contracts' | 'camp' | 'party' | 'logging' | 'workbench' | 'adventurers'
  | 'market' | 'place' | 'crag' | 'yard' | 'hones' | 'elites' | 'works' | 'alembic' | 'caravans' | 'worldboss'
  | 'dungeon' | 'enchanting' | 'fishing' | 'mining' | 'forge' | 'combat' | 'talismans' | 'tannery'
  | 'ruins' | 'rift' | 'factor' | 'croft' | 'kiln' | 'herbs';

export const SYS_ICON: Record<SysIcon, string> = {
  trapping: '🐾', field: '🌱', hearth: '🍲', contracts: '📜', camp: '⛺', party: '🤝', logging: '🪓', workbench: '🔧',
  adventurers: '🧑', market: '⚖', place: '🗺', crag: '⛰', yard: '🧱', hones: '🗡', elites: '💀', works: '🏛',
  alembic: '⚗', caravans: '🛒', worldboss: '🐉', dungeon: '🕳', enchanting: '✨', fishing: '🎣', mining: '⛏',
  forge: '🔨', combat: '⚔', talismans: '🦴', tannery: '🧵',
  ruins: '🏺', rift: '🌀', factor: '💰', croft: '🏡', kiln: '🔥', herbs: '🌿',
};

/** Who gives the quest (where it starts: Q2 shows "Found at ..."). */
/** `person`: a resident of the starting town (people.md §9): offered only in a realm where they live, or, with a `station`, at that station where nobody does. */
export type Giver = { place: string } | { station: string } | { factor: string } | { tale: true } | { board: true } | { person: PersonId; station?: string };

/** A fact a riddle's clue encodes, of a kind the game shows (the lint in tests/questtext.test.ts reads them). */
export interface Fact {
  /** `who`: a resident, by the name on their card. */
  kind: 'place' | 'part' | 'season' | 'moon' | 'item' | 'who';
  /** The display name as the game shows it ("Wayfarer's Cairn", "Dusk", an item's tooltip name). */
  v: string;
  /** The words in the clue that point at it ("a green thing from the water's edge"); the lint finds them there. */
  via?: string;
}

/**
 * An answer a `talk` step offers on the card (people.md §9): a button each. The one the goal's branch names as `extra` is
 * right, and is offered at that branch's person; one no branch names is a wrong answer, offered at every person of the step
 * and met with `miss.answer`: nothing is lost by it.
 */
export interface Choice {
  id: string;
  label: string;
  /** Remembered with the player once the quest is done (`QuestSave.ch`), for `needs.choice`. */
  keep?: true;
  /** With `keep`: it may still be picked after the quest is done with another answer. */
  later?: true;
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
  /** Goods the words advise and the goal does not ask for: the step is done without them. The card tells them apart from a need. */
  advised?: { id: string; qty: number }[];
  /** Near-miss lines (right place, wrong time or goods): a guess is never met with silence. On a `craft` or `plant` step with an `extra`, `some` is for the thing made or sown without it, which also opens the first hint. */
  miss?: { time?: string; place?: string; items?: string; some?: string; answer?: string };
  /** A `talk` step's answers. */
  choices?: Choice[];
  /** A `give` to a keeper: the goods go into this mark of the town (or the common pot), with the player's name; what it cannot take the keeper holds, and says so. */
  into?: MarkId | 'pot';
  mark?: GoalTargetSpec | 'zone' | 'none';
  /** Told where the player stands, once the step is done (the journal tells it again at the claim). */
  said?: string;
  /**
   * What `said` told is a clue for the step after it: it stays on this step's row of the card once done, and a `use` that
   * the next step answers with a miss, within its hours, tells it again. What was seen, never what it asks for.
   */
  seen?: true;
  /**
   * Q11 H11: a guess at a wrong place is answered. On a step that asks for a `use` at a named place: a `use` of any
   * other named place, with every good of `holding` (if any) in the bags, says `miss.place` (quests.ts `strayWord`). Set only
   * where `miss.place` was written to be read anywhere; chapters 1 and 2 keep their silence.
   * On a `talk` step: whom to ask is the riddle. Every resident's card offers to be asked, none carries a scroll, and
   * the wrong one answers with `miss.place`.
   */
  guess?: true;
  /**
   * A step whose goal needs something not built yet: a code word for the ticket that builds it (Q4's Sunk Chest and Q9's
   * flagstone and stone rings have landed: none is flagged today). The text lint skips only these, and says so. Remove
   * the flag when it lands.
   */
  hook?: string[];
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
  /**
   * Q11c: the holder eats what they are given, where they stand (quests.ts `roleServed`): no walk to the stockade, and
   * the lines `eatPost`, `eatThanks` and `eaten` of ROLE_LINES in place of `post`, `thanks` and `used`.
   */
  eats?: true;
}

/**
 * The stand-ins: townsfolk who take a role's part when no adventurer can (and take a step's goods when it gives to
 * them by name). Handing them over is deliberate: standing at their station with the goods, the Questbook's "Hand
 * over" button (op `questHandOver`); opening the station only says what they wait for.
 */
export interface StandIn {
  /** As the text says it ("the factor"). */
  name: string;
  /** Their station (World.stations id; '' for a wayside person) and, for an outpost's building, its site. */
  station: string;
  site?: 'outpost' | 'scorchwell';
  /** A resident: found by their person or their station in their own town (Game.nearSeat), nowhere else. */
  person?: PersonId;
}
export const STAND_INS: Record<string, StandIn> = {
  factor: { name: 'the factor', station: 'market', site: 'outpost' },
  cook: { name: 'the cook', station: 'hearth' },
  trader: { name: 'Sabeth', station: 'market', person: 'trader' },
  vault_clerk: { name: 'Linus', station: 'vault', person: 'vault_clerk' },
  apothecary: { name: 'Dorcas', station: 'alembic', person: 'apothecary' },
  smith: { name: 'Hilde', station: 'forge', person: 'smith' },
  gate_wardens: { name: 'the wardens', station: 'contracts', person: 'gate_wardens' },
  courier: { name: 'Kit', station: 'contracts', person: 'courier' },
  innkeeper: { name: 'Ressa', station: 'hearth', person: 'innkeeper' },
  registrar: { name: 'Pell', station: 'guildhall', person: 'registrar' },
  // (outside the walls: no station, the person alone)
  cutter: { name: 'Hessa', station: '', person: 'cutter' },
  weirkeeper: { name: 'Marten', station: '', person: 'weirkeeper' },
  sparrer: { name: 'Dunstan', station: '', person: 'sparrer' },
};
/** Who teaches a quest's recipe, and by which quest: "Dorcas teaches this: Clean Enough to Drink." */
export const taughtLine = (quest: string): string => {
  const { giver, title } = QUEST[quest];
  const who = ('person' in giver && STAND_INS[giver.person]?.name) || 'a quest';
  return `${who[0].toUpperCase()}${who.slice(1)} ${who === 'the wardens' ? 'teach' : 'teaches'} this: ${title}.`;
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
  /** A role that eats what it is given (RoleDef.eats): the Need posted, the thanks (a whisper), and the plate empty. */
  eatPost: [
    'Pinned a Need at {at}: {goods}, for {why}. I have the coin. What I do not have is an oven.',
    '{goods} wanted, for {why}. My Need is up at {at}, and I will not be fussy.',
    'My Need is up at {at}: {goods}, for {why}. I would bake them myself, but I have met my baking.',
  ],
  eatThanks: [
    '{goods}, {p}? Thank you. I had made my peace with bread and a cold corner.',
    'You are a good neighbour, {p}. {goods}, still sticky, and not one bite missing.',
    'Thank you, {p}. {goods}, and I had planned on nothing at all today.',
  ],
  eaten: [
    '{goods}, gone. {p} brought them, and I am not sorry.',
    'So that was {why}. Thank {p}, and mind the honey on my sleeve.',
    'If {p} asks, I ate slowly. {goods}, and I did not eat slowly.',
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
  /** The chase item by the worn weapon's base ('bow', 'staff'...): the family's own unique; `chase` is the default. */
  chaseBy?: Record<string, string>;
  /** Q11b: may hold a unique the player is owed (questrewards.ts `owedUniques`) instead; with nothing owed, a plain full chest. */
  owed?: true;
  /** Q11b: rolls at the player's own level instead of the band's (questrewards.ts `chestIlvl`). */
  follow?: true;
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
  /** A recipe it teaches: a QUEST_RECIPES id (data/recipes.ts) whose `quest` is this one. Nothing is saved but the quest's end. */
  teaches?: string;
}

export interface QuestDef {
  id: string;
  kind: 'riddle' | 'chain' | 'rite';
  title: string;
  giver: Giver;
  /** Combat levels it is written for ("Level 8-14"); offered from band[0] - 3 unless `offerAt` says otherwise. */
  band: [number, number];
  /**
   * Offered (by its person or place) before the Questbook opens: taking it opens the book, and no window. For the first
   * minutes' quests alone (docs/design/first-lands.md §4).
   */
  early?: true;
  /** The Combat level it is offered from (the book's first page is offered as soon as the book opens). */
  offerAt?: number;
  /** `skills`: levels asked for beside `skill`. `oneOf`: any one of these levels will do. `choice`: an answer kept from an earlier quest (Choice.keep). `croft` (Q11c): the player has a croft of their own (homestead.ts `croftOwner`): not offered where it is another's. */
  needs?: { quests?: string[]; goals?: string[]; skill?: [SkillId, number]; skills?: [SkillId, number][]; oneOf?: [SkillId, number][]; croft?: true; choice?: [quest: string, choice: string] };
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
/** Seconds of play with it running before the first and second nudge of a quest that has them (riddles; errands since Q11c). */
export const NUDGE_AT = [20 * 60, 60 * 60] as const;
/** The book's one-time welcome page. */
export const QUEST_WELCOME = 'The guided goals carry on in the goal bar. Quests are extra roads; take them when you like.';


/**
 * Chapter 1 (Q3 text). Ids are content ids: never rename them once released.
 *   q_bread_bristles  C4  chain, the book's first page (Brindlehollow, Greenwood)
 *   q_red_hour        R1  riddle (Greenwood)
 *   q_drowned_asks    R2  riddle (Mirefen)
 *   q_palisade        C1  chain (Mirefen, Sallowmere Stockade)
 * Chapter 2 (Q9): q_threefold R3, q_ring_company R4, q_sleepers_count R5, q_masons_debt C5, q_kiln_letters C2,
 * q_borrowed_beat C3. The rites and the riddle templates are data/questrites.ts.
 * Chapter 3 (Q11): q_smoke_first (chain), q_twice_lost (riddle), q_looping_hand (riddle), q_door_below (chain),
 * q_laid_table (chain).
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
    journal: 'Quills for the brushes, roots for the pot, a contract filled, a camp cleared, and a fire shared. Brindlehollow knows your face now.',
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
  // ---- Chapter 2 (Q9: part 1 the text and data; part 2 the loose flagstone and the stone rings' hook) ----
  {
    id: 'q_threefold',
    kind: 'riddle',
    title: 'The Threefold Edge',
    giver: { place: 'ar_forge' },
    found: 'Found at the Banked Forge',
    zones: [3],
    band: [30, 40],
    needs: { goals: ['embers'] },
    sites: ['ar_forge', 'forge'],
    gloss: ['Reward chest: a chest with one piece of gear, rolled for your level.'],
    clue: 'The embers shift and spell: "Copper for the heart, iron for the spine, cobalt for the edge. Quench all three where the fire has never gone out. Then finish what they began at a forge that belongs to the town."',
    nudges: [
      'Three bars, one of each metal, in the order of a body: heart, spine, edge. The cheapest is soft and red, the dearest is hard and blue.',
      'One Copper Bar, one Iron Bar and one Cobalt Bar, carried to the Banked Forge. After that, forge a sword or an axe at a town Forge.',
    ],
    facts: [
      { kind: 'item', v: 'Copper Bar', via: 'Copper for the heart' },
      { kind: 'item', v: 'Iron Bar', via: 'iron for the spine' },
      { kind: 'item', v: 'Cobalt Bar', via: 'cobalt for the edge' },
    ],
    steps: [
      {
        text: 'Answer the embers of the Banked Forge with three bars.',
        sys: 'place',
        goal: { act: 'use', id: 'ar_forge', n: 1 },
        where: { site: 'ar_forge', r: 4 },
        holding: [
          { id: 'bar_copper', qty: 1 },
          { id: 'bar_iron', qty: 1 },
          { id: 'bar_cobalt', qty: 1 },
        ],
        take: true,
        miss: {
          items: 'The embers sink and wait. They asked for three metals, and you carry none of them.',
          some: 'The coals take what you bring, then wait. They asked for three metals, one of each.',
          place: 'The embers that speak are the ones at the Banked Forge. These only glow.',
        },
        mark: 'zone',
      },
      {
        text: 'Forge a sword or an axe at a town Forge, cobalt for the edge.',
        sys: 'forge',
        goal: { any: [{ act: 'craft', id: 'sword', n: 1 }, { act: 'craft', id: 'axe', n: 1 }] },
        mark: { station: 'forge' },
      },
    ],
    reward: {
      gold: 520,
      chest: { slots: ['weapon'], chase: 'u_mournspike', chaseBy: { bow: 'u_whisperwillow', staff: 'u_cobaltbough' }, odds: 0.05 },
      title: 'Threefold Smith',
    },
    journal: 'Three metals went into the old embers and came out as one edge. The Banked Forge has not gone cold since, and a town forge now holds a blade with its voice in it.',
  },
  {
    id: 'q_ring_company',
    kind: 'riddle',
    title: 'Company for the Stones',
    giver: { tale: true },
    found: 'Found at a road camp fire, in a tale told there',
    zones: [1, 2, 3],
    band: [20, 40],
    needs: { goals: ['talisman'] },
    gloss: ['Reward chest: a chest with one piece of gear, rolled for your level.'],
    clue: 'A camper\'s tale: "The old rings get lonely. When the moon is up, stand in one wearing something you carved yourself from a beast you hunted."',
    nudges: [
      'The old rings are circles of standing stones, out in the wilds. A talisman is carved from a beast\'s trophy. The moon is brightest on its fullest night.',
      'Carve a talisman at the Trophy Lodge, wear it, and stand inside a stone ring at Night. A full moon doubles the Moonlit Vigil.',
    ],
    facts: [
      { kind: 'place', v: 'Trophy Lodge', via: 'something you carved yourself' },
      { kind: 'part', v: 'Night', via: 'When the moon is up' },
    ],
    steps: [
      {
        text: 'Carve a talisman at the Trophy Lodge from a beast you hunted.',
        sys: 'talismans',
        goal: { act: 'carve', n: 1 },
        mark: { station: 'lodge' },
      },
      {
        text: 'Wear it and stand inside an old stone ring after dark.',
        sys: 'place',
        goal: { act: 'use', id: 'ring', n: 1 },
        when: { part: ['Night'] },
        miss: {
          time: 'The stones stand grey and ordinary. They keep their company for the dark.',
          place: 'No ring here. The old stones stand in circles, out in the wilds.',
        },
        mark: 'zone',
      },
    ],
    reward: { gold: 380, chest: {}, keepsake: 'ks_ring_pebble', title: 'Ringkeeper' },
    journal: 'You stood among the old stones with a carved charm at your throat and the moon overhead. Something in the ring settled, and the stones felt less alone.',
  },
  {
    id: 'q_sleepers_count',
    kind: 'riddle',
    title: "The Sleeper's Count",
    giver: { place: 'ww_sleeper' },
    found: 'Found at the Sleeper in the Snow',
    zones: [4],
    band: [44, 56],
    needs: { goals: ['stair'] },
    sites: ['ww_sleeper', 'ww_page_a'],
    gloss: ['Reward chest: a chest with one piece of gear, rolled for your level.'],
    clue: 'In his coat, a letter: "I hid my brother\'s ring beneath the town, down the old stair. Count the floors so: the days I walked, times the dogs that came home."',
    nudges: [
      'The weighted pages around him count his days on the walk, and the dogs that came home. Multiply the two numbers: that is how far down to go.',
      'Four days, three dogs: floor 12 of the Hollow Stair. A loose flagstone lies on that floor, and the ring is under it.',
    ],
    facts: [
      { kind: 'place', v: 'A Weighted Page', via: 'the days I walked' },
      { kind: 'place', v: 'Hollow Stair', via: 'down the old stair' },
    ],
    steps: [
      {
        text: 'Go down the Hollow Stair as many floors as his count.',
        sys: 'dungeon',
        goal: { depth: 12 },
        mark: 'none',
      },
      {
        text: 'Search that floor for the loose flagstone.',
        sys: 'dungeon',
        goal: { act: 'search', id: 'dg_flagstone', n: 1 },
        miss: { place: 'Only sound stone here. The ring lies on the floor of his count, under a flagstone that moves.' },
        mark: 'none',
      },
    ],
    reward: { gold: 900, chest: { slots: ['ring'], chase: 'u_fenn_tally', odds: 0.1 }, title: 'Tally Keeper' },
    journal: "Four days, three dogs, twelve floors. Under a loose flagstone lay a brother's ring, and the Sleeper's count came out true. The snow lies lighter on him now.",
  },
  {
    id: 'q_masons_debt',
    kind: 'chain',
    title: "The Mason's Debt",
    giver: { station: 'yard' },
    found: "Found at the Mason's Yard",
    zones: [0, 2],
    band: [16, 30],
    needs: { goals: ['firstcourse'] },
    sites: ['yard', 'market'],
    gloss: [
      'Elite: a named monster with a special trait, tougher than its kin.',
      'Reward chest: a chest with one piece of gear, rolled for your level.',
    ],
    clue: 'The mason owes the stockade a debt in dressed slate. Cut it in the fen, dress it, sell a few, put a keen edge on something tough, and lay the rest. Then read the Waystone at dusk.',
    steps: [
      { text: 'Cut 10 Fenslate at a Fenslate Crag in the Mirefen.', sys: 'crag', goal: { act: 'gather', id: 'st_fenslate', n: 10 }, mark: { node: 'crag_slate' } },
      { text: "Dress 6 Slate Blocks at the Mason's Yard.", sys: 'yard', goal: { act: 'craft', id: 'blk_slate', n: 6 }, mark: { station: 'yard' } },
      { text: 'Sell 2 Slate Blocks on the Trading Post.', sys: 'market', goal: { act: 'sell', id: 'blk_slate', n: 2, extra: 'book' }, mark: { station: 'market' } },
      { text: "Fell an elite, ideally with a Slate Hone's edge on your blade.", sys: 'hones', goal: { act: 'kill', n: 1, extra: 'elite' }, mark: 'none' },
      { text: "Lay 4 Slate Blocks on the Fen Footing, from the Mason's Yard. Finished or not, it takes your stone.", sys: 'works', goal: { act: 'lay', id: 'blk_slate', n: 4 }, mark: { station: 'yard' } },
      {
        text: "At Dusk, read the plaque on the Brindle Waystone by the Mason's Yard.",
        sys: 'place',
        goal: { act: 'use', id: 'yard', n: 1 },
        when: { part: ['Dusk'] },
        where: { site: 'yard', r: 6 },
        miss: {
          time: 'The plaque is a grey smear in the daylight. Its cut letters show when the sky goes red.',
          place: "The Waystone's plaque is on the town road, by the Mason's Yard.",
        },
        mark: { station: 'yard' },
      },
    ],
    reward: { gold: 380, xp: [{ skill: 'stonewright', n: 600 }], chest: {}, keepsake: 'ks_mason_chisel', title: 'Slatehand' },
    journal: "The slate is cut, dressed, sold and laid, and the Waystone gave up its plaque at dusk: a mason's tally, with your name cut under the last line.",
  },
  {
    id: 'q_kiln_letters',
    kind: 'chain',
    title: 'Letters for the Kiln',
    giver: { factor: 'scorchwell' },
    found: "Found at the Factor's Counter, Scorchwell Redoubt",
    zones: [3],
    band: [30, 42],
    needs: { goals: ['beacon', 'caravan'] },
    sites: ['scorch_factor', 'ar_beacon'],
    gloss: [
      'Camp: a monster hideout. Beat its camp leader to clear it.',
      'Reward chest: a chest with one piece of gear, rolled for your level.',
    ],
    clue: "The factor at Scorchwell wants the kiln's letters answered: pepper for the tonic, a caravan walked home, a warlord's den cleared, and the Old Beacon tended at dusk with the tonics in hand.",
    steps: [
      { text: 'Harvest 4 Cinderpepper from a Tilled Field.', sys: 'field', goal: { act: 'harvest', id: 'crop_cinderpepper', n: 4 }, mark: { station: 'field' } },
      {
        text: 'Brew 2 Pepperfire Tonics at the Alembic, or buy them on the Trading Post.',
        sys: 'alembic',
        goal: { any: [{ act: 'brew', id: 'pot_pepperfire', n: 2 }, { act: 'buy', id: 'pot_pepperfire', n: 2, extra: 'book' }] },
        mark: { station: 'alembic' },
      },
      { text: 'Guard a trade caravan on its way and bring it home.', sys: 'caravans', goal: { act: 'caravan', n: 1 }, mark: 'none' },
      { text: 'Defeat the Ash Warlord of a Cinder Den in the Ashen Reach.', sys: 'camp', goal: { act: 'camp', id: campActId(3), n: 1 }, mark: 'zone' },
      {
        text: 'At Dusk, tend the Old Beacon with 2 Pepperfire Tonics in your pack.',
        sys: 'place',
        goal: { act: 'use', id: 'ar_beacon', n: 1 },
        when: { part: ['Dusk'] },
        where: { site: 'ar_beacon', r: 4 },
        holding: [{ id: 'pot_pepperfire', qty: 2 }],
        take: true,
        miss: {
          time: 'The beacon sits cold and grey. It wants the red light of dusk.',
          items: 'The beacon wants an offering of heat: two Pepperfire Tonics, in your pack.',
          place: 'The Old Beacon stands on its own ridge in the Ashen Reach. Tend it there.',
        },
        mark: { spot: 'ar_beacon' },
      },
    ],
    reward: { gold: 620, xp: [{ skill: 'alchemy', n: 800 }], chest: { chase: 'u_tallow_crown', odds: 0.05 }, keepsake: 'ks_kiln_letter', title: 'Kilnrunner' },
    journal: 'The peppers are brewed, the caravan is home, the warlord is quiet, and the beacon burned warm at dusk. Scorchwell has its letters answered, sealed with soot.',
  },
  {
    id: 'q_borrowed_beat',
    kind: 'chain',
    title: 'A Borrowed Heartbeat',
    giver: { station: 'alembic' },
    found: 'Found at the Alembic in Brindlehollow',
    zones: [0, 4],
    band: [46, 62],
    needs: { goals: ['heartbrew'] },
    sites: ['alembic', 'ww_harp'],
    gloss: ['Reward chest: a chest with one piece of gear, rolled for your level.'],
    clue: 'A note under the Alembic\'s rack: "A heart can be lent. Bring down something huge, brew the cordial, put it in kind hands, dive deep, strengthen what you wear, and listen at the harp when the day is new."',
    steps: [
      { text: 'Help bring down a colossus.', sys: 'worldboss', goal: { act: 'boss', n: 1 }, mark: 'none' },
      {
        text: 'Get a Heartbeat Cordial: brew one at the Alembic, or buy one.',
        sys: 'alembic',
        goal: { any: [{ act: 'brew', id: 'pot_heartbrew', n: 1 }, { act: 'buy', id: 'pot_heartbrew', n: 1, extra: 'book' }] },
        mark: { station: 'alembic' },
      },
      {
        text: 'Give a Heartbeat Cordial to the cook at the Hearth, for a friend laid up there.',
        sys: 'adventurers',
        goal: { act: 'give', id: 'pot_heartbrew', n: 1, extra: 'cook' },
        mark: { station: 'hearth' },
      },
      { text: 'Go down the Hollow Stair to depth 15.', sys: 'dungeon', goal: { depth: 15 }, mark: 'none' },
      {
        text: 'Strengthen a piece of gear with Radiant Motes at the Runestone Circle.',
        sys: 'enchanting',
        goal: { act: 'enchant', n: 1, extra: 'mote_radiant' },
        mark: { station: 'runestone' },
      },
      {
        text: 'Listen at the Windharp at Dawn. It plays kinder with company.',
        sys: 'place',
        goal: { act: 'use', id: 'ww_harp', n: 1 },
        when: { part: ['Dawn'] },
        where: { site: 'ww_harp', r: 4 },
        miss: {
          time: 'The strings hang slack and silent. The harp wakes when the day is new.',
          place: 'The Windharp stands on its bare ridge in the Whitewold. Listen there.',
        },
        mark: { spot: 'ww_harp' },
      },
    ],
    reward: { gold: 1100, xp: [{ skill: 'alchemy', n: 1500 }], chest: { chase: 'u_pale_sliver', odds: 0.1 }, keepsake: 'ks_cordial_vial', title: 'Kindly Hand' },
    journal: 'A heart was lent, a stair was walked, and the harp played something gentle at first light. Somewhere in town, a friend is back on their feet and does not know whom to thank.',
  },
  // ---- Chapter 3 (Q11; docs/design/quests3.md, words in quests3a-text.md) ----
  {
    id: 'q_smoke_first',
    kind: 'chain',
    title: 'Smoke First',
    giver: { place: 'gw_beetree' },
    found: 'Found at the Bee Tree',
    zones: [0, 1],
    band: [10, 18],
    needs: { goals: ['snare', 'tan'] },
    sites: ['gw_beetree', 'hearth', 'tannery'],
    gloss: [
      'Warren: a burrow out in the wilds where you set a snare. Raiders dig one up now and then.',
      'Road camp: a fire by the road where adventurers spend the night. Click the fire to trade.',
      'Reward chest: a chest with one piece of gear, rolled for your level.',
    ],
    clue: 'A honey-hunter cut SMOKE FIRST into this bark, and he knew why. Raiders had his snares, and old wax has cracked his pouch. Bait a line as he did, cure a hide, stitch something to wear, trade for news at a road fire, then bring his tree a patch.',
    steps: [
      {
        text: 'Make 2 Hearthroot Mash at the Hearth, or buy them on the Trading Post.',
        sys: 'hearth',
        goal: { any: [{ act: 'craft', id: 'bait_rootmash', n: 2 }, { act: 'buy', id: 'bait_rootmash', n: 2, extra: 'book' }] },
        mark: { station: 'hearth' },
      },
      {
        text: 'Snare 8 Thistlehog Quills, snare or buy a Silverspine Quill, or drive raiders off a warren.',
        sys: 'trapping',
        goal: {
          any: [
            { act: 'gather', id: 'trap_quill', n: 8 },
            { act: 'raid', n: 1 },
            { act: 'gather', id: 'trap_silverquill', n: 1 },
            { act: 'buy', id: 'trap_silverquill', n: 1, extra: 'book' },
          ],
        },
        mark: 'none',
      },
      { text: 'Cure 4 Barktan Leather at the Tannery.', sys: 'tannery', goal: { act: 'craft', id: 'leather_barktan', n: 4 }, mark: { station: 'tannery' } },
      {
        text: 'Stitch a leather hood or gloves at the Tannery. Keep one Barktan Leather for the tree.',
        sys: 'tannery',
        goal: { any: [{ act: 'craft', id: 'lth_hood', n: 1 }, { act: 'craft', id: 'lth_gloves', n: 1 }] },
        mark: { station: 'tannery' },
      },
      {
        text: 'After dusk, buy from or sell to a camper at the fire of a lit road camp.',
        sys: 'party',
        goal: { any: [{ act: 'sell', n: 1, extra: 'barter' }, { act: 'buy', n: 1, extra: 'barter' }] },
        mark: 'none',
      },
      {
        text: 'Bring a Barktan Leather to the Bee Tree. Smoke first: carry 3 Pine Logs, or be stung.',
        sys: 'place',
        goal: { act: 'use', id: 'gw_beetree', n: 1 },
        where: { site: 'gw_beetree', r: 4 },
        holding: [{ id: 'leather_barktan', qty: 1 }],
        take: true,
        advised: [{ id: 'log_pine', qty: 3 }], // (places.ts BEE_SMOKE)
        miss: {
          items: 'The old pouch still gapes at the seam. It wants a patch: one piece of Barktan Leather.',
        },
        mark: { spot: 'gw_beetree' },
      },
    ],
    reward: { gold: 180, xp: [{ skill: 'trapping', n: 300 }, { skill: 'leatherwork', n: 300 }], chest: { chase: 'u_old_wren', odds: 0.03 }, title: 'Smokehand' },
    journal: 'Mash for the line, bark for the hide, a trade by a road fire, and a patch on an old pouch. ASK ME HOW I KNOW, he cut under the rest. You could answer for him now.',
  },
  {
    id: 'q_twice_lost',
    kind: 'riddle',
    title: 'The Half-Cut Notch',
    giver: { place: 'mf_lantern' },
    found: 'Found at the Stilt Lantern',
    zones: [2],
    band: [18, 28],
    needs: { goals: ['ferryman', 'lantern'] },
    sites: ['mf_lantern', 'mf_skiff', 'mf_shrine'],
    gloss: ['Reward chest: a chest with one piece of gear, rolled for your level.'],
    clue: 'Scratched under the lamp, in a cramped hand: "The last notch is the ferryman\'s, and only half cut. When the day is new, bring his boat two leaves of what this lamp drinks, and a bite that keeps for ever. Then somebody can finish it."',
    nudges: [
      'The ferryman drew his boat up on the bank and never came back for it. The lamp burns a bitter marsh leaf, and the bite is smoked meat. The dial on your screen has a name for the hour after Night.',
      '2 Mirewort and a Fenland Jerky, to the Ferryman\'s Skiff at Dawn. What you cannot gather or smoke, the Trading Post sells.',
    ],
    facts: [
      { kind: 'place', v: "The Ferryman's Skiff", via: 'his boat' },
      { kind: 'item', v: 'Mirewort', via: 'what this lamp drinks' },
      { kind: 'item', v: 'Fenland Jerky', via: 'a bite that keeps for ever' },
      { kind: 'part', v: 'Dawn', via: 'When the day is new' },
    ],
    steps: [
      {
        text: 'Answer the scratches under the lamp.',
        sys: 'place',
        goal: { act: 'use', id: 'mf_skiff', n: 1 },
        when: { part: ['Dawn'] },
        where: { site: 'mf_skiff', r: 4 },
        guess: true,
        holding: [
          { id: 'herb_mirewort', qty: 2 },
          { id: 'food_fenjerky', qty: 1 },
        ],
        take: true,
        miss: {
          time: 'The boat lies heavy in the mud and nothing stirs. It is waiting for a new day.',
          items: 'The boat rocks once and lies still. The scratches ask for two leaves and a bite that keeps.',
          some: 'The boat leans toward the water, then settles. Something is still missing, or there is too little of it.',
          place: 'Nothing here answers. The last notch is the ferryman\'s, and the scratches ask for his boat.',
        },
        mark: 'zone',
      },
    ],
    reward: { gold: 280, chest: { slots: ['feet'], chase: 'u_hearthstride', odds: 0.05 }, title: "Ferryman's Friend" },
    journal: 'Two leaves and a bite, laid on bare boards as the day came up. Out in the fen the old bell rang twice, as it does for the lost, and Hesk\'s last notch is cut clean through.',
  },
  {
    id: 'q_looping_hand',
    kind: 'riddle',
    title: 'The Looping Hand',
    giver: { place: 'gw_cairn' },
    found: "Found at the Wayfarer's Cairn",
    zones: [2, 3],
    band: [28, 40],
    needs: { goals: ['cairn', 'embers'] },
    sites: ['gw_cairn'],
    gloss: ['Reward chest: a chest with one piece of gear, rolled for your level.'],
    clue: 'Archivist Pell\'s note, under a stone: "The cairn still beats me, but here is one old line in the same looping hand. \'We cut our names over every door. When the doors are down, bring a piece of one, its letters still sharp, to the pillars that will outlive us, as the day closes.\'"',
    nudges: [
      'An older realm raised pillars, not the standing stones, and a few still stand, broken, in the fen and in the ash. A piece of a doorway turns up beneath them now and then. The dial on your screen has a name for the hour after Day.',
      'A Graven Lintel-Shard, to any Old-realm ruins at Dusk. No shard yet? Search a ruin whenever one is fresh. With this riddle taken, the fourth search finds one at the latest.',
    ],
    facts: [
      { kind: 'item', v: 'Graven Lintel-Shard', via: 'a piece of one, its letters still sharp' },
      { kind: 'place', v: 'Old-realm ruins', via: 'the pillars that will outlive us' },
      { kind: 'part', v: 'Dusk', via: 'as the day closes' },
    ],
    steps: [
      {
        text: 'Answer the old line in Pell\'s note.',
        sys: 'place',
        goal: { act: 'use', id: 'ruin', n: 1 },
        when: { part: ['Dusk'] },
        guess: true,
        holding: [{ id: 'ruin_relic', qty: 1 }],
        take: true,
        miss: {
          time: 'The letters lie flat in this light, and the pillars keep quiet. The line names its hour: as the day closes.',
          items: 'The pillars wait. The line asks for a piece of a door, with the names still sharp on it.',
          place: 'Nothing here answers. The line asks for pillars, the ones that outlived the people who raised them.',
        },
        mark: 'zone',
      },
    ],
    reward: { gold: 460, chest: { slots: ['offhand'], chase: 'u_cairnward', odds: 0.05 }, title: 'Reader of Stones' },
    journal: 'You set a piece of a door down where the doors had stood, as the sky went red. The low light filled its letters one by one. Pell has filed the line, with your name in the margin.',
  },
  {
    id: 'q_door_below',
    kind: 'chain',
    title: 'The Door Below the Door',
    giver: { place: 'ar_forge' },
    found: 'Found at the Banked Forge',
    zones: [2, 3],
    band: [34, 46],
    needs: { goals: ['embers', 'stair', 'outpost'] },
    sites: ['ar_forge', 'forge', 'scorch_factor'],
    gloss: [
      'Ruins: Old-realm ruins stand in the Mirefen and the Ashen Reach. Each gives up one search a day.',
      'Factor: trades in Scorchwell Redoubt, in the Ashen Reach, and only in goods on the board there.',
      'Sigil: a key, broken at the Hollow Stair for one descent. If you fall, the next try needs a new one.',
      'Reward chest: a chest with one piece of gear, rolled for your level.',
    ],
    clue: 'The embers show Edda Coalhand selling a door. Not the wood of it: the way through. Find what is left of the frame, learn what the Reach pays for things, cut the key again, and walk where it opens. Then come back after dark and tell her fire what was behind it.',
    nudges: [
      'A Forge can set a piece of an old doorway into a key, so keep one if the ruins give it up. What the fire likes to be fed is carried by beasts in the same land as the fire, and its card says how it feels in the hand.',
      'The key is a Gloam Sigil. The fire wants 4 Cinder Cores, at Night: beasts of the Ashen Reach drop them, and the factor at Scorchwell sells them.',
    ],
    steps: [
      {
        text: 'Search 2 Old-realm ruins that nobody has picked over today.',
        sys: 'ruins',
        goal: { act: 'search', id: 'ruin', n: 2 },
        mark: 'zone',
      },
      {
        text: 'Sell 6 goods to the factor at the Factor\'s Counter in Scorchwell Redoubt.',
        sys: 'factor',
        goal: { act: 'sell', n: 6, extra: 'factor' },
        mark: { station: 'scorch_factor' },
      },
      {
        text: 'Carve a Gloam Sigil at the Forge, or buy one on the Trading Post.',
        sys: 'forge',
        goal: { any: [{ act: 'craft', id: 'sigil_gloam', n: 1 }, { act: 'buy', id: 'sigil_gloam', n: 1, extra: 'book' }] },
        mark: { station: 'forge' },
      },
      {
        text: 'Break it at the Hollow Stair, and walk 3 floors of the Gloamwell Deeps.',
        sys: 'dungeon',
        goal: { act: 'delve', id: 'gloamwell', n: 3 },
        mark: { spot: 'stair' },
      },
      {
        text: 'After dark, feed the Banked Forge 4 things the Reach\'s beasts leave behind, still warm.',
        sys: 'place',
        goal: { act: 'use', id: 'ar_forge', n: 1 },
        when: { part: ['Night'] },
        where: { site: 'ar_forge', r: 4 },
        holding: [{ id: 'cinder', qty: 4 }],
        take: true,
        miss: {
          time: 'The coals keep their pictures to themselves in this light. This story is one for after dark.',
          items: 'The coals lean toward your pack, then sink. They want four, and every one of them still warm.',
        },
        mark: { spot: 'ar_forge' },
      },
    ],
    reward: { gold: 720, xp: [{ skill: 'smithing', n: 1200 }], chest: { owed: true }, keepsake: 'ks_lintel_rubbing', title: 'Doorwright' },
    journal: 'The coals took all four, and the picture came back: Edda at her anvil, a stranger with a chipped key, and blue light on a stair going down. She never asked what was at the bottom. Now her fire knows.',
  },
  {
    id: 'q_laid_table',
    kind: 'chain',
    title: 'A Table Laid for Strangers',
    giver: { board: true },
    found: 'Found at the Contract Board',
    zones: [0, 1],
    band: [20, 32],
    needs: { goals: ['skep'], croft: true },
    sites: ['hearth', 'homestead'],
    gloss: [
      'Gate stall: at your croft. It holds one kind of goods at a time, sold to passers-by at your price.',
      'Gathering: a patron hosts one by the Contract Board now and then. The chat says when.',
      'Need: something an adventurer is short of, posted on the Contract Board.',
      'Reward chest: a chest with one piece of gear, rolled for your level.',
    ],
    clue: 'A notice in a neat hand: "Somebody once meant to lay a table at Thistledown for whoever came by, and never got past the brambles. You have. Grow it, bake it, sell the spare at the gate, do a neighbour a good turn, and keep a plate for whoever asks."',
    nudges: [
      'Bees fill their combs faster beside sown beds, and they carry on while you are away. Nobody stops at a gate for a price they would not pay in town. A neighbour is anyone with a Need on the board.',
      'A Honeycake takes 2 honeycombs and 1 Moonbarley. Price the stall a little under the Trading Post. With no gathering on, fill any Need on the Contract Board.',
    ],
    steps: [
      {
        text: 'Harvest 6 Moonbarley, from your croft\'s garden or the Tilled Field.',
        sys: 'field',
        goal: { act: 'harvest', id: 'crop_moonbarley', n: 6 },
        mark: { station: 'field' },
      },
      {
        text: 'Take 8 honeycombs from the hive at your croft. Bees work faster beside sown beds.',
        sys: 'croft',
        goal: { act: 'harvest', id: 'honeycomb', n: 8 },
        mark: { station: 'homestead' },
      },
      {
        text: 'Bake 4 Honeycakes at the Hearth: three to give, and one to see if they are any good.',
        sys: 'hearth',
        goal: { act: 'cook', id: 'food_honeycake', n: 4 },
        mark: { station: 'hearth' },
      },
      {
        text: 'Sell 4 crops, combs or eggs from the stall at your croft\'s gate.',
        sys: 'croft',
        goal: { act: 'sell', n: 4, extra: 'stall' },
        mark: { station: 'homestead' },
      },
      {
        text: 'Bring a gift to a patron\'s gathering, or fill an adventurer\'s Need on the Contract Board.',
        sys: 'contracts',
        goal: { any: [{ act: 'give', n: 1, extra: 'gathering' }, { act: 'contract', n: 1, extra: 'need' }] },
        mark: { station: 'contracts' },
      },
      {
        text: 'Share 3 Honeycakes with {guest}, whose Need is pinned to the Contract Board.',
        sys: 'adventurers',
        goal: { any: [{ act: 'give', id: 'food_honeycake', n: 3, extra: 'role' }, { act: 'give', id: 'food_honeycake', n: 3, extra: 'cook' }] },
        role: {
          key: 'guest',
          standIn: 'cook',
          alone: 'Share 3 Honeycakes with the cook at the Hearth, who feeds everybody and sits down last.',
          why: 'a supper in company',
          eats: true,
        },
        mark: { station: 'hearth' },
      },
    ],
    reward: {
      gold: 420,
      xp: [{ skill: 'cultivation', n: 700 }, { skill: 'cooking', n: 500 }],
      chest: true,
      keepsake: 'ks_table_card',
      title: 'Good Neighbour',
    },
    journal: 'Barley from the rows, honey from the hive, a coin box at the gate, and three cakes gone to whoever asked. Thistledown has its table now. The card still says "whoever comes by", and people do.',
  },
  // the town's residents' quests (data/questtown.ts), last
  ...TOWN_QUESTS,
  // the first lands' first night (data/questlands.ts, first-lands.md §4)
  ...LAND_QUESTS,
  // the three threads (data/questweb.ts): they need the Kiln
  ...whenKiln(WEB_QUESTS),
  // the two quests of the item book (data/questitems.ts, items2.md §2.6): they need the Kiln too
  ...whenKiln(QUEST_ITEMS),
  // round the walls (data/questvale.ts, quests5.md)
  ...VALE_QUESTS,
  ...whenKiln(VALE2_QUESTS),
  ...whenKiln(FAR_QUESTS),
  // the item book's second wave (data/questitems2.ts, items2.md §3.6)
  ...whenKiln(QUEST_ITEMS_2),
  // the wild between two towns (data/questwild.ts): last, so no quest changes its place
  ...whenKiln(WILD_QUESTS),
];

/**
 * Quests that cannot be finished on the server's realm yet (a chunked world): no warren to snare at, no road camp, no
 * stockade, stair, caravan, colossus or beacon fire there. Never offered there, and what waits on one opens without it.
 * Take an id out when its systems arrive (goals.ts REALM_CLOSED_GOALS goes with it): nothing is saved.
 */
export const REALM_CLOSED_QUESTS = new Set(['q_bread_bristles', 'q_smoke_first', 'q_palisade', 'q_sleepers_count', 'q_kiln_letters', 'q_borrowed_beat', 'q_door_below', 'q_breath_let_go']);

/** By id (no prototype: a damaged save's run named `constructor` is an unknown quest, not a crash). */
export const QUEST: Record<string, QuestDef> = Object.assign(Object.create(null), Object.fromEntries(QUESTS.map((q) => [q.id, q])));

/** What a quest says on the server's realm where its solo words name something that realm has not got yet; the rest is the quest's own. */
interface RealmWords {
  gloss?: string[];
  nudges?: [string, string];
  /** By step number. */
  steps?: Record<number, string>;
}
const REALM_WORDS: Record<string, RealmWords> = {
  // (the Knocking Stone stands on the realm only)
  q_listen_first: { steps: { 0: 'Have 8 Copper Ore. The Knocking Stone, out of Bridge Gate, raps back where the fullest vein is.' } },
  // (no Greenwood at the door there)
  q_slow_to_let_go: { steps: { 0: 'Fell 5 Snagroots (Lv 8-12), south beyond Levels Gate. Step out when one lifts its roots.' } },
  // (no patrons' gatherings there yet)
  q_laid_table: {
    gloss: [
      'Gate stall: at your croft. It holds one kind of goods at a time, sold to passers-by at your price.',
      'Need: something an adventurer is short of, posted on the Contract Board.',
      'Reward chest: a chest with one piece of gear, rolled for your level.',
    ],
    nudges: [
      'Bees fill their combs faster beside sown beds, and they carry on while you are away. Nobody stops at a gate for a price they would not pay in town. A neighbour is anyone with a Need on the board.',
      'A Honeycake takes 2 honeycombs and 1 Moonbarley. Price the stall a little under the Trading Post. Any Need on the Contract Board will do for the good turn.',
    ],
    steps: { 4: 'Fill an adventurer\'s Need on the Contract Board.' },
  },
  // (the realm has no land called the Greenwood: the places round Brindlehollow stand in Brindle Vale)
  q_feathers_opinion: {
    nudges: [
      'Bramblekites drop the feather: brown birds of the woods round Brindlehollow that leave you be until you strike. A hen\'s never wanted the air. One old place in those woods can be climbed. The dial on your screen names the hour before Day.',
      '1 Kite Pinion, up the Old Lookout, at Dawn. The lookout stands in Brindle Vale, a walk outside the walls of Brindlehollow.',
    ],
  },
  q_holds_water: {
    nudges: [
      'Flasks, sinkers and seedpots are all fired from Red Clay, at the Kiln. A slow fish never meets a line without weight. With pots in your bags, the Tilled Field offers to sow in them. Carters lay their stones by a road of Brindle Vale.',
      "At a Shallows choose the eel, a Clay Sinker in your bags. 4 Raw Bank Eels, 1 Hearthroot and 1 Hearth Crock make 5 dishes; an open pot makes 3. Leave 3 at the Wayfarer's Cairn in Brindle Vale, at Dusk or at Night.",
    ],
  },
  // (its nearest blue clay is not the fen's, but beside the trout east of the town)
  q_not_even_the_smell: {
    nudges: [
      'The patient is a split oak in Brindle Vale, and what hums in it can sting. Dorcas shuts her book when the sky goes red. One flask from the Kiln has a card that boasts about smells: read them all.',
      '1 Glazed Flask, to the Bee Tree, at Dusk or at Night. It is fired at Kilncraft 16 from 4 Pine Resin and 8 Blue Clay, dug beside a Trout Run in Briarholt, far east of Brindlehollow. 3 Pine Logs carried keep the bees asleep.',
    ],
  },
  q_held_to_straw: {
    nudges: [
      'Blue Clay is dug beside a Trout Run in Briarholt, far east of Brindlehollow. Once the fire is at straw, throw Pine or Pitchwood each time it starts to sink: Oak leaps past it. Bars and rivets come off the Forge.',
      'Hold straw to the ring: ten pieces is a true batch. A Blue Crucible pours 6 Iron Bars from 8 Iron Ore, so 3 pours do. A Rivet Pouch is 1 Iron Bar and 2 Rough Hide. Hand over 3, with 2 crucibles still in your bags.',
    ],
    steps: { 0: 'Hold 16 Blue Clay, dug beside a Trout Run in Briarholt, far east of Brindlehollow.' },
  },
  // (no Whitewold there yet: its goods lie in the Kilnback Ridges; and the Ashen Reach is mildest by its own hub)
  q_shell_side_out: {
    nudges: [
      'Something in the Ashen Reach carries its own chimney on its back: the youngest keep near Scorchwell Redoubt. Your Marchbook has a page for each beast you have felled. The card of its plates says what they brew.',
      'Practised is 15 marks in Sootshell lore. 2 Sootshell Scutes and 1 Emberthistle make 1 Emberhide Salve: brew 4, keep 3. Hand the wardens 3, with 2 Glazed Flasks in your bags, at Dusk: they are at the Levels Gate by then.',
    ],
  },
  q_cold_note: {
    nudges: [
      'Your journal keeps what became of the feather, and where you stood. The thing that rings is a flower: read the cards of the herbs from the coldest ground. The Kilnback Ridges grow it, and most days the Trading Post has one.',
      '1 Rimebell, up the Old Lookout, at Dusk.',
    ],
  },
  q_star_under_hammer: {
    nudges: [
      'Starmetal lies in the Kilnback Ridges, at Mining 45, and most days on the Trading Post. Whatever hits back has a name of its own, or a camp of its own: the mildest camps of the ash are near Scorchwell Redoubt.',
      'Hold 8 Starmetal Ore, smelt 4 Starmetal Bars and keep 2 for Hilde. Fell 1 elite or 1 camp leader in the Ashen Reach. Then hand Hilde the 2 bars. The other 2 are worth keeping.',
    ],
  },
  // (company there is asked for at the Bridge Gate, not a party; until it opens, only the hunt)
  q_light_past_the_wall: {
    steps: { 1: REALM_OPEN.party ? 'See that the road is safe: go out in company, or fell 3 elites or camp leaders.' : 'See that the road is safe: fell 3 elites or camp leaders.' },
  },
  // (no Whitewold there yet: Rimebell and star ore lie in the Kilnback Ridges, and the Banked Forge out of Scorchwell)
  q_enough_for_three: { steps: { 0: 'Have 12 Rimebell, from the coldest ground of the Kilnback Ridges: pick it (Herbalism 45) or buy it.' } },
  q_longer_wick: { steps: {
    0: 'Have 5 Starmetal Bars: smelted from the ore of the Kilnback Ridges, bought or already yours.', 2: 'Warm the 5 Starmetal Bars at the Banked Forge, out of Scorchwell Redoubt. You keep them.' } },
};
/** QUEST as the server's realm words it (quests.ts `defOf`): the same goals, sites and rewards. */
export const REALM_QUEST: Record<string, QuestDef> = Object.assign(
  Object.create(null),
  QUEST,
  Object.fromEntries(
    // (none for a quest that is not in: the kiln's, while its switch is off)
    Object.entries(REALM_WORDS).filter(([id]) => QUEST[id]).map(([id, w]) => {
      const q = QUEST[id];
      return [id, { ...q, gloss: w.gloss ?? q.gloss, nudges: w.nudges ?? q.nudges, steps: q.steps.map((st, i) => (w.steps?.[i] ? { ...st, text: w.steps[i] } : st)) }];
    }),
  ),
);
