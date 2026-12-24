// What can be read in Brindlehollow (docs/design/town/voice.md §5, ui.md §6): 22 texts, and four places that hold nothing
// but names once a quest of quests2.md is claimed. Data only. Loaded with src/ui/towncard.ts by a realm's page alone: no
// module of the solo game may import this file but for its types. Ids are content ids once released: add, never rename.
import type { Station } from '../game/world';
import type { XY } from './towns/types';

export type CardId =
  | 'broken_axle' | 'first_winter_stone' | 'well' | 'fingerpost' | 'fire_board' | 'wardens_notice' | 'toll_token' | 'toll_plate'
  | 'lamp_slate' | 'green_lamp' | 'pot_slate'
  | 'bridge_sign' | 'kindling_sign' | 'fell_sign' | 'forge_sign' | 'records_sign' | 'tannery_fence' | 'quiet_sign' | 'runestone_chalk'
  | 'garden_gatepost' | 'long_wait_bench' | 'osgood_shutter'
  | 'market_sign' | 'alembic_jar' | 'vault_step' | 'bell_frame'
  | 'anvil_blocks' | 'stall_snare' | 'oddment_shelf';

/**
 * Where it stands in the plan (src/data/towns/brindlehollow.ts). Offsets are the plan's.
 * - `prop`: that solid prop; `up`: rows of ground its picture covers behind it (a click there is on it too).
 * - `gate` + `sign`: the board on one post of a gate, `sign` its foot as the kit draws it. `gate` alone: the walled-up one, whole.
 * - `lamp`: an index of `plan.lamps`.
 * - `plot`: a house that is no service, its roof included (a click on it reads instead of walking to its door). `up`: a
 *   building without a door, which no click knows: its rect and so many rows behind it.
 * - `door`: on a service's building. The click stays the service's; the words are reached from a line in its window.
 * - `spot`: a point of the ground, a tile round it.
 */
export type CardSpot =
  | { prop: string; up: number }
  | { gate: string; sign?: XY }
  | { lamp: number }
  | { plot: string; up?: number }
  | { door: Station['id']; plot: string }
  | { spot: XY };

/** A line as it is cut, painted or chalked there; `seen`: what one sees instead, in plain words. */
export type CardLine = string | { seen: string };
export interface CardSide {
  /** 120 characters a side at most (`names` apart). Slots: {names} (who gave to the pot today), {lamps}. */
  lines: readonly CardLine[];
  /** The stone's: set in columns between the first line and the others. */
  names?: readonly string[];
}

export interface TownCardDef {
  /** The card's title, and the first words of the hover: `The well · click to read`. */
  title: string;
  /** The sub-title. */
  place: string;
  /** The button in a service's window, on the fingerpost's list and in the menu. */
  act: string;
  /** Null: stands nowhere in the plan yet, so nobody can open it. */
  at: CardSpot | null;
  /** None: this place has only names. */
  sides: readonly CardSide[];
  /** The button to side two. */
  more?: 'Turn it over' | 'Look closer';
  /** The names page: whose claims (a quest of quests2.md), and the line cut over them. */
  thanks?: { quest: string; head: string };
  /** A clue of the five mysteries: never a name, and no word when one stands beside it (whoever looks, finds). */
  mystery?: true;
}

// The builder types `sides` from voice.md §5, exactly, `cut` for a string and `seen` for { seen }, one entry a sentence or a
// "/" of the table; the comment on a row says how its sides are made. Done already, as patterns: the first three, forge_sign.
export const TOWN_CARDS: Readonly<Record<CardId, TownCardDef>> = {
  broken_axle: {
    title: 'The Broken Axle', place: 'Well Square', act: 'Read the Broken Axle', at: { prop: 'broken_axle', up: 3 }, more: 'Look closer',
    sides: [
      { lines: ['THE AXLE. IT BROKE.', 'WE STAYED.'] },
      { lines: [{ seen: "Notches up one side, each with a child's name. The top one says" }, 'STOP GROWING, NED.'] },
    ],
  },
  first_winter_stone: {
    title: 'The First Winter Stone', place: 'Well Square', act: 'Read the First Winter Stone', at: { prop: 'first_winter_stone', up: 1 }, more: 'Turn it over', mystery: true,
    sides: [
      {
        lines: ['TWENTY-TWO CAME DOWN THE ROAD.'],
        names: [
          'Aldith Toll', 'Bram Toll', 'Wilmot Thrupp', 'Ede Thrupp', 'Hob Tilling', 'Jennet Tilling', 'Old Marrow', 'Cass Harrow', 'Perrin Harrow', 'Gib Osgood', 'Maud Osgood',
          'Sim Barker', 'Annis Pell', 'Rafe Pell', 'Dickon Stott', 'Lettice Stott', 'Joan Plumb', 'Tam Stroud', 'Ibbot Stagg', 'Emmot Lanner', 'Hew Ault', 'and a baby, not yet named',
        ],
      },
      { lines: [{ seen: 'Low down, smaller, in another hand:' }, 'AND ONE WHO WAS HERE.'] },
    ],
  },
  well: {
    title: 'The well', place: 'Well Square', act: 'Read the well', at: { prop: 'well', up: 1 }, more: 'Look closer',
    sides: [
      { lines: ['One bucket each.', 'Then one for whoever is behind you.'] },
      { lines: [{ seen: 'The rim is ours. Below it the stones are dark, squared, and fit without mortar.' }] },
    ],
  },
  // one: cut (ASK ANYONE. ...). two: seen
  fingerpost: {
    title: 'The fingerpost', place: 'Well Square', act: 'Read what is carved up the post', at: { prop: 'fingerpost', up: 1 }, more: 'Look closer',
    sides: [
      { lines: ['ASK ANYONE. FAILING THAT, ASK ME.'] },
      { lines: [{ seen: 'One arm has been sawn off short. It pointed east, by Stair Street.' }] },
    ],
    thanks: { quest: 'q_no_name', head: 'READ TO KIT BY' },
  },
  // one: cut, the order first, then the streets in columns, as the stone's names
  fire_board: { title: 'The fire-watch board', place: 'Bridge Gate', act: 'Read the fire-watch board', at: { plot: 'bridge_tower', up: 1 }, sides: [{ lines: ['SHOUT THE COLOUR, NOT THE STREET.'], names: ['Wagon Row, red', 'Tailboard Lane, plum', 'Quiet Street, ochre', 'Linen Lane, moss', 'Nosebag Lane, straw', 'Axle Street, tawny', 'Candle Row, bone'] }] },
  // one: cut, two lines. two: seen (Under it, three hands:), then cut, a line a hand
  wardens_notice: {
    title: "A wardens' notice", place: 'Bridge Gate', act: "Read the wardens' notice", at: { plot: 'bridge_gatehouse' }, more: 'Look closer',
    sides: [
      { lines: ['NO TOLL IS TAKEN ON THE BRIDGE ROAD.', 'IF SOMEBODY TOOK YOURS, TELL US HOW HE SMILED.'] },
      { lines: [{ seen: 'Under it, three hands:' }, 'Wide.', 'Shiny.', 'Copper, the lot of them.'] },
    ],
    thanks: { quest: 'q_tibs_list', head: "TIB'S LIST. SEEN BY" },
  },
  // one: cut. two: cut, then seen (And a grin, ...). A thing one carries: the quest `q_gate_sticks` gives nothing to hold yet
  toll_token: { title: 'A bent toll-token', place: 'From the bandits', act: 'Read the toll-token', at: null, more: 'Turn it over',
    sides: [
      { lines: ['PAID.'] },
      { lines: ['PAID AGAIN.', { seen: 'And a grin, scratched in, every tooth filled with copper.' }] },
    ] },
  // one: cut, two lines. two: seen (A keeper's tally:), then cut, two lines
  toll_plate: { title: 'The toll plate', place: 'Stair Gate', act: 'Read the toll plate', at: { gate: 'stair' }, more: 'Look closer', mystery: true,
    sides: [
      { lines: ['DOWN, ONE GOLD.', 'UP, FREE.'] },
      { lines: [{ seen: "A keeper's tally:" }, 'DOWN 31.', 'UP 32.'] },
    ] },
  // one: cut, with {lamps}. two: seen (Beneath, written and rubbed out more than once:), then cut (and one.)
  lamp_slate: { title: "Wynna's slate", place: 'The Lamp-House', act: "Read Wynna's slate", at: { plot: 'lamp_house' }, more: 'Look closer',
    sides: [
      { lines: ['LAMPS IN MY CARE: {lamps}.'] },
      { lines: [{ seen: 'Beneath, written and rubbed out more than once:' }, 'and one.'] },
    ] },
  // one: seen, two lines. two: seen (Scratched in the tin:), then cut
  green_lamp: { title: 'The green lamp', place: 'Tailboard Lane', act: 'Look at the green lamp', at: { lamp: 33 }, more: 'Look closer', mystery: true,
    sides: [
      { lines: [{ seen: 'No ladder mark on the post.' }, { seen: 'Two dried leaves beneath.' }] },
      { lines: [{ seen: 'Scratched in the tin:' }, 'HESK MADE ME.'] },
    ] },
  // one: cut, IN THE POT TODAY, WITH THANKS: / {names}. (towncard.ts swaps in IN THE POT TODAY: / a spoon. when nobody gave)
  pot_slate: {
    title: 'The pot slate', place: 'The Hearth', act: 'Read the pot slate', at: { door: 'hearth', plot: 'hearth' },
    sides: [{ lines: ['IN THE POT TODAY, WITH THANKS:', '{names}.'] }],
    thanks: { quest: 'q_twenty_three', head: 'SET A PLACE' },
  },
  // one: cut, the inside. two: cut, the outside
  bridge_sign: { title: 'The sign at Bridge Gate', place: 'Axle Street', act: 'Read the sign', at: { gate: 'bridge', sign: [49.6, -1.5] }, more: 'Turn it over',
    sides: [
      { lines: ['COME BACK THE SAME WAY.'] },
      { lines: ["IN THE COLD, DON'T KNOCK."] },
    ] },
  // cut, two lines
  kindling_sign: { title: 'The sign at Kindling Gate', place: 'Nosebag Lane', act: 'Read the sign', at: { gate: 'kindling', sign: [-34.8, -24] },
    sides: [{ lines: ['WHAT YOU CARRY IS YOURS.', 'WHAT YOU CART, WE COUNT.'] }] },
  // cut, two lines
  fell_sign: { title: 'The sign at Fell Gate', place: 'Fell Lane', act: 'Read the sign', at: { gate: 'fell', sign: [11, -34.5] },
    sides: [{ lines: ['THE FELL, AS THE CROW GOES.', 'NOT A CROW? BRIDGE GATE.'] }] },
  forge_sign: {
    title: 'The sign on the Forge door', place: 'Bell Yard', act: 'Read the sign on the door', at: { door: 'forge', plot: 'forge' },
    sides: [{ lines: ['IF IT IS HOT', 'IT IS NOT YOURS YET.'] }],
  },
  // cut, two lines
  records_sign: {
    title: 'The sign at the Hall of Records', place: 'Highside', act: 'Read the sign', at: { plot: 'hall_of_records' },
    sides: [{ lines: ['RUBBINGS BOUGHT.', 'Not from here.'] }],
    thanks: { quest: 'q_three_answers', head: 'ASKED, AND ANSWERED' },
  },
  // cut, two lines, two hands
  tannery_fence: { title: 'The Tannery fence', place: "Sawyers' Way", act: 'Read the fence', at: { door: 'tannery', plot: 'tannery' },
    sides: [{ lines: ['YOU GET USED TO IT.', 'You do not.'] }] },
  // cut, two lines. (on the lamp-post before Dorcas's end of the street: no sign of its own is drawn)
  quiet_sign: { title: 'A sign in Quiet Street', place: 'On the lamp-post', act: 'Read the sign', at: { lamp: 28 },
    sides: [{ lines: ['Hush, please.', 'The baker is asleep.'] }] },
  // cut, two lines
  runestone_chalk: { title: 'Chalk on the paving', place: 'Runestone Circle', act: 'Read the chalk', at: { door: 'runestone', plot: 'runestone' },
    sides: [{ lines: ['Shoes, please.', 'V.A.'] }] },
  // cut, two lines. (where the garden's fence has its gap)
  garden_gatepost: { title: 'A gatepost', place: "Nobody's Garden", act: 'Read the gatepost', at: { spot: [6.9, 19.1] },
    sides: [{ lines: ['Take a bean.', 'Leave a bean.'] }] },
  // cut. No bench stands on the Long Wait
  long_wait_bench: { title: 'A bench', place: 'The Long Wait', act: 'Read the bench', at: null,
    sides: [{ lines: ['He said an hour.'] }] },
  // cut, four lines (LOST: ... / FOUND: ... / SAME CAT. / LEAVE HER BE.)
  osgood_shutter: { title: "Osgood's shutter", place: 'Slack Footpath', act: 'Read the shutter', at: { plot: 'osgoods_stores' },
    sides: [{ lines: ['LOST: one cat, grey.', 'FOUND: one cat, grey.', 'SAME CAT.', 'LEAVE HER BE.'] }] },

  // only names: nothing to read, no hover and no line in a window before the first claim
  market_sign: { title: "The Trading Post's sign", place: 'Cartmarket', act: 'Read the names on the sign', at: { door: 'market', plot: 'trading_post' }, sides: [], thanks: { quest: 'q_fair_day', head: 'DEALT FAIR, START TO END' } },
  alembic_jar: { title: 'A jar in the window', place: 'The Alembic', act: 'Read the label on the jar', at: { door: 'alembic', plot: 'alembic' }, sides: [], thanks: { quest: 'q_old_patient', head: 'THREE DRESSINGS, APPLIED BY' } },
  vault_step: { title: "The Vault's step", place: 'Nosebag Lane', act: 'Read the names on the step', at: { door: 'vault', plot: 'vault' }, sides: [], thanks: { quest: 'q_left_over', head: 'NOTHING LEFT OVER. CHECKED TWICE.' } },
  bell_frame: { title: "The bell's frame", place: 'Bell Yard', act: "Read the bell's frame", at: { prop: 'bell', up: 1 }, sides: [], thanks: { quest: 'q_truer_note', head: 'LENT AN EAR' } },
  // (quests5.md §5: a door's second card)
  anvil_blocks: { title: 'The blocks under the anvil', place: 'Bell Yard', act: 'Read the names on the blocks', at: { door: 'forge', plot: 'forge' }, sides: [], thanks: { quest: 'q_listen_first', head: 'IT STANDS LEVEL, THANKS TO' } },
  stall_snare: { title: 'A snare on a nail', place: 'Cartmarket', act: 'Read the tag on the snare', at: { door: 'market', plot: 'trading_post' }, sides: [], thanks: { quest: 'q_priced_to_go', head: 'NOT FOR SALE. MADE BY' } },
  oddment_shelf: { title: 'The odd shelf', place: 'Nosebag Lane', act: 'Read the label on the odd shelf', at: { door: 'vault', plot: 'vault' }, sides: [], thanks: { quest: 'q_one_too_many', head: 'THE TWELFTH, BROUGHT BY' } },
};
export const CARD_IDS = Object.keys(TOWN_CARDS) as CardId[];
