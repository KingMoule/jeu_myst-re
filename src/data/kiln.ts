/**
 * Kilncraft (docs/design/skills-next.md §3): the wares, what burns, the colours of a fire, and who uses a ware up. Pure
 * numbers. The fire itself: game/kilnfire.ts; the player's acts: game/kiln.ts; the goods: items.ts KILN_MATS; the rows
 * that take a ware: recipes.ts KILN_RECIPES.
 */
import { BOOK_WARES } from './itembook';
import { KILN_MATS } from './items';
import { whenMore } from './kilnopen';

/** The colours a ware can want, and the two that none does. */
export type ColourId = 'dull' | 'cherry' | 'orange' | 'straw' | 'white';
/** Heat of each colour a ware may want, both ends included, in degrees (0-100). They overlap (kilnfire.ts says who wins). */
export const COLOURS: Readonly<Record<'cherry' | 'orange' | 'straw', readonly [low: number, high: number]>> = {
  cherry: [40, 62],
  orange: [56, 76],
  straw: [72, 88],
};

export interface Ware {
  /** The good it becomes (KILN_MATS). */
  id: string;
  /** Kilncraft level to set it. */
  level: number;
  /** What goes in for one batch (KILN_BATCH pieces), taken at once and given back by *Clear the kiln*. */
  clay: readonly { id: string; qty: number }[];
  colour: 'cherry' | 'orange' | 'straw';
  /** Seconds it must spend in its colour. */
  hold: number;
  /** For each piece drawn. */
  xp: number;
  /** Pine logs to bank a batch. */
  bank: number;
}

const ALL_WARES: Ware[] = [
  { id: 'ware_flask', level: 1, clay: [{ id: 'clay_red', qty: 8 }], colour: 'cherry', hold: 40, xp: 20, bank: 4 },
  { id: 'ware_crock', level: 4, clay: [{ id: 'clay_red', qty: 16 }], colour: 'cherry', hold: 40, xp: 30, bank: 4 },
  { id: 'ware_crucible', level: 7, clay: [{ id: 'clay_red', qty: 12 }], colour: 'orange', hold: 50, xp: 38, bank: 6 },
  { id: 'ware_flask_glazed', level: 16, clay: [{ id: 'clay_blue', qty: 8 }, { id: 'resin_pine', qty: 4 }], colour: 'orange', hold: 50, xp: 76, bank: 6 },
  { id: 'ware_crucible_blue', level: 22, clay: [{ id: 'clay_blue', qty: 16 }], colour: 'straw', hold: 60, xp: 88, bank: 8 },
  ...whenMore<Ware>([
    { id: 'ware_sinker', level: 5, clay: [{ id: 'clay_red', qty: 8 }], colour: 'cherry', hold: 40, xp: 25, bank: 4 },
    { id: 'ware_seedpot', level: 10, clay: [{ id: 'clay_red', qty: 16 }], colour: 'orange', hold: 50, xp: 44, bank: 6 },
    { id: 'ware_crock_stone', level: 19, clay: [{ id: 'clay_blue', qty: 16 }], colour: 'orange', hold: 50, xp: 82, bank: 6 },
  ]),
  ...BOOK_WARES,
];
/** By level: the order of the Kiln's shelf. */
export const WARES: readonly Ware[] = ALL_WARES.sort((a, b) => a.level - b.level);
export const WARE: Readonly<Record<string, Ware>> = Object.fromEntries(WARES.map((w) => [w.id, w]));

export interface Fuel {
  /** The log. */
  id: string;
  /** Thirds of a degree it adds in each second it burns (the kiln loses 3 thirds in the same second). */
  add: number;
  secs: number;
}
/** `KilnSave.f` is the place in this list plus one (1 pine, 2 oak, 3 pitchwood): never reorder, only add. */
export const FUELS: readonly Fuel[] = [
  { id: 'log_pine', add: 8, secs: 6 },
  { id: 'log_oak', add: 12, secs: 6 },
  { id: 'log_pitch', add: 5, secs: 18 },
];

/** The logs carried, told in pine logs by the heat they hold (rounded down). `have`: how many of a log. */
export const inPine = (have: (id: string) => number): number => Math.floor(FUELS.reduce((sum, f) => sum + have(f.id) * f.add * f.secs, 0) / (FUELS[0].add * FUELS[0].secs));
/** What the first firing is asked to bring (goals.ts `fire`): a flask's clay, and logs for the coldest start with one to spare. */
export const FIRST_CLAY = 8;
export const FIRST_LOGS = 8;

/** Pieces of a batch, and of one fired true. */
export const KILN_BATCH = 8;
export const KILN_TRUE = 10;
/** Seconds outside the colour a true-fired ware may have had, from the first in it to the ring. */
export const TRUE_OFF = 10;
/** A banked batch is done after this many seconds. */
export const BANK_SECS = 240;
/** The log that banks a fire. */
export const BANK_LOG = 'log_pine';
/** After this many true firings of a ware, banking it gives KILN_TRUE too (at the xp of KILN_BATCH). */
export const TRUE_HANDS = 10;
/** Shelf places (banked batches that may stand at once): one, then `places` from Kilncraft `level`. */
export const BANK_PLACES: readonly { level: number; places: number }[] = [
  { level: 10, places: 2 },
  { level: 20, places: 3 },
  { level: 30, places: 4 },
  { level: 40, places: 5 },
  { level: 50, places: 6 },
  { level: 60, places: 8 },
];
export const bankSlots = (level: number): number => BANK_PLACES.reduce((n, s) => (level >= s.level ? s.places : n), 1);

/** Lumps a cut holds for each player, and the seconds after the last one dug until it is full again. */
export const CUT_HOLDS = 32;
export const CUT_REFILL = 300;
/**
 * The solo map's shoal in the pool west of Thistledown Croft, where the wood runs down to the Mirefen: blue clay, though
 * the ground is still the wood's. (The fen's own cut, at (37,100), lies among beasts of 25 and more; here a player of
 * Combat 12 comes and goes.) No water on the shared realm has this tile.
 */
export const BLUE_BANK = [70, 89] as const;
/** The two clays: xp and seconds a lump, and the Kilncraft level to dig it. */
export const CLAYS = {
  clay_red: { level: 1, xp: 10, time: 2.4 },
  clay_blue: { level: 15, xp: 26, time: 2.8 },
} as const;
export type ClayId = keyof typeof CLAYS;

/**
 * Who uses a ware up: the plain row (one of RECIPES) and the row that takes the ware too (one of KILN_RECIPES), eight in
 * and six out where four came. A ware is worth what it wins at the prices the realm really pays (about a third of worth,
 * tests/kilndata.test.ts), so an adventurer who pays its worth still gains.
 */
export const WARE_ROWS: readonly { ware: string; plain: string; row: string }[] = [
  { ware: 'ware_flask', plain: 'brew_heal_1', row: 'brew_flask_1' },
  { ware: 'ware_crock', plain: 'cook_rootmash', row: 'cook_crock_mash' },
  { ware: 'ware_crucible', plain: 'smelt_1', row: 'smelt_cru_1' },
  { ware: 'ware_flask_glazed', plain: 'brew_heal_2', row: 'brew_flask_2' },
  { ware: 'ware_crucible_blue', plain: 'smelt_2', row: 'smelt_cru_2' },
  ...whenMore([
    { ware: 'ware_crock', plain: 'cook_eel', row: 'cook_eelcrock' },
    { ware: 'ware_crock_stone', plain: 'cook_breambarley', row: 'cook_breamcrock' },
  ]),
];

/** A seedpot: the share of the growing time a seed sown in one has behind it, and the most any head start comes to. */
export const SEEDPOT_HEAD = 0.25;
export const HEAD_START_MOST = 0.75;
/** What one is worth to an adventurer on the commons rows: this many more of the crop (a quarter of a good row's). */
export const SEEDPOT_CROPS = 3;

export const KILN_IDS: readonly string[] = KILN_MATS.map((m) => m.id);
