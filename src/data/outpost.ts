/**
 * The outpost out in the Mirefen (game/outpost.ts, World.outpost). Its id is a content id (saved in
 * `GameState.outpost`): never rename it once released.
 */

export const OUTPOST_ID = 'sallowmere';
export const OUTPOST_NAME = 'Sallowmere Stockade';
/** How chat lines and the full map's small label name it. */
export const OUTPOST_SHORT = 'Sallowmere';

/** Said (system chat) when the player first walks in through the gate. */
export const OUTPOST_LORE =
  "Sallowmere Stockade: the reed-cutters raised a ring of sharpened willow trunks here, out on the open fen, and nobody has let the watchfire go out since. The factor sends orders up to Brindlehollow's Trading Post with the supply carts; the sutler sells what keeps you walking, and buys what you can't carry.";

/** The toast that goes with it: what the place is for. */
export const OUTPOST_TIP = 'Rest by the watchfire to heal fast. Fall in the wilds nearer here than town and you wake by its fire.';

/** Adventurers' lines (only on real events: a departure down the road, an arrival, a trade at the factor, a walk home). */
export const OUTPOST_LINES: Record<'depart' | 'arrive' | 'trade' | 'home', string[]> = {
  depart: [
    '{o} again. My feet know the way. My feet do not like the way.',
    'Down to {o}. If the fen keeps a boot, it can keep it.',
    'Off to {o}. I am taking the good blanket this time.',
    'Off down the south road to {o}. Anyone want anything from the factor?',
    'Heading out to {o}. The fen road is quieter than it looks, right?',
    'Walking out to {o} for a few days of hunting.',
    'Packing for {o}. The sutler there still owes me a story.',
  ],
  arrive: [
    '{o}, dry side of the stakes. That is the side I wanted.',
    'I can see the fire at {o}. I can smell what is on it. I am running.',
    'Here. {o}. Nobody talk to me until I am sitting down.',
    'Made it to {o}. That fire is a welcome sight.',
    'At {o}. The fen road was kind today.',
    'Inside the stakes at {o}. Boots off, kettle on.',
    '{o}! Someone tell the cook I want whatever smells like that.',
  ],
  trade: [
    "Sold my {mat} to the factor at {o}. Saves a long walk.",
    'The factor at {o} took my {mat}. The carts can haul it to town.',
    "Cleared my bags at {o}'s factor. Back into the reeds.",
  ],
  home: [
    'Leaving {o} for Brindlehollow. Bags full, feet tired.',
    'Back up the road to town from {o}.',
    'Done at {o} for now. Heading home along the road.',
  ],
};

/** What a hovered adventurer is up to, while at or on their way to the outpost (profile, hover tag). */
export const OUTPOST_DOING = {
  out: `On the road to ${OUTPOST_NAME}`,
  rest: `Resting at ${OUTPOST_NAME}`,
  trade: `Trading at ${OUTPOST_SHORT}'s factor`,
  home: `On the road home from ${OUTPOST_SHORT}`,
};

/**
 * Outpost 2: Scorchwell Redoubt, a walled camp round a hot spring out in the Ashen Reach (World.outposts, world gen
 * step 26). Its id and its stations' ids are content ids: never rename them once released.
 */
export const SCORCH_ID = 'scorchwell';
export const SCORCH_NAME = 'Scorchwell Redoubt';
export const SCORCH_SHORT = 'Scorchwell';

/**
 * Its buildings, relative to the wall's north-west corner (the wall is the same 15x11 as Sallowmere's, gate in the
 * south wall, the beacon brazier in the yard at the gate's column, row 6): the Factor's Counter and the Quartermaster
 * along the north wall with the Notice Board between them, the Steaming Well in the yard west of the brazier.
 */
export const SCORCH_HOUSES: readonly { id: 'scorch_factor' | 'scorch_board' | 'scorch_qm' | 'scorch_well'; name: string; dx: number; dy: number; w: number; h: number }[] = [
  { id: 'scorch_factor', name: "Factor's Counter", dx: 1, dy: 1, w: 4, h: 3 },
  { id: 'scorch_board', name: 'Notice Board', dx: 6, dy: 2, w: 3, h: 1 },
  { id: 'scorch_qm', name: 'Quartermaster', dx: 10, dy: 1, w: 4, h: 3 },
  { id: 'scorch_well', name: 'Steaming Well', dx: 3, dy: 6, w: 2, h: 2 },
];

/** Both outposts, in world gen order. */
export const OUTPOSTS: readonly { id: string; name: string; short: string }[] = [
  { id: OUTPOST_ID, name: OUTPOST_NAME, short: OUTPOST_SHORT },
  { id: SCORCH_ID, name: SCORCH_NAME, short: SCORCH_SHORT },
];

/** Said (toast) at one of Scorchwell's stations while its trade is not open yet: the redoubt is still settling in. */
export const SCORCH_SHUT: Record<'scorch_factor' | 'scorch_board' | 'scorch_qm' | 'scorch_well', string> = {
  scorch_factor: 'The factor is still prising open crates. No trading today.',
  scorch_board: 'The board is bare: a few rusty nails, nothing pinned yet.',
  scorch_qm: "The Quartermaster's shelves are empty. The first wagon hasn't come.",
  scorch_well: 'Steam curls off the spring. The water is too hot to touch for now.',
};

/** Said (system chat) when the player first walks in through Scorchwell's gate. */
export const SCORCH_LORE =
  "Scorchwell Redoubt: the ash-cutters built their wall of fieldstone and charred timber round the one spring in the Reach that never freezes and never quite boils. Its factor keeps his own ledger: what the Reach gives is cheap here, what the road brings is dear, and every crate bought or sold tips his prices a little.";

/** The toast that goes with it. */
export const SCORCH_TIP = "Its Factor's Counter keeps its own prices. Rest by the Steaming Well to heal fast; fall nearer here than town and you wake by its brazier.";

/** Said (toast) at the Steaming Well. */
export const SCORCH_WELL_TIP = 'The steam soaks into sore muscles. Out of a fight, you heal twice as fast by the well.';

/**
 * The Factor's Counter (game/factor.ts): the goods it trades on its own price board, quoted from the town's going
 * price times its own multiplier. Ash goods (what the Reach gives) cheap, town goods (what the road brings) dear.
 * Material ids: content ids.
 */
export const SCORCH_ASH_GOODS: readonly string[] = ['cinder', 'log_ash', 'ore_cobalt', 'crop_cinderpepper', 'soot_scute', 'herb_emberthistle'];
export const SCORCH_TOWN_GOODS: readonly string[] = [
  'food_minnow', 'food_trout', 'food_pike', 'food_hearthbake', 'food_rootstew', 'food_harvestpie', 'food_fenjerky', 'food_honeycake',
  'pot_heal_1', 'pot_heal_2', 'pot_heal_3',
  'bait_rootmash', 'bait_pepperlure', 'snare_braided', 'snare_sinew', 'hone_field', 'hone_slate',
];

/** The factor's words at the counter. */
export const FACTOR_SAYS = {
  greet: '"Reach goods come cheap here, town goods come dear. Every crate across this counter tips my board a little."',
  broke: "The factor can't pay for that today.",
};

/**
 * Haulers (game/haulers.ts): adventurers who walk the road between Brindlehollow and Scorchwell, carrying road goods
 * out to the factor and Reach goods back. Lines only on real events: a departure with a real cargo or errand, a real
 * purchase or sale at the counter (the numbers are the trade's), a lane the factor's board has really dried up, the
 * walk home. {o}: Scorchwell; {n} units; {mat} a good; {price} what was paid or got a unit; {town} the town's price.
 */
export const HAUL_LINES: Record<'depart' | 'bought' | 'sold' | 'dry' | 'home', string[]> = {
  depart: [
    'Off to {o} with a pack of {mat}. The factor out there pays road prices.',
    'Walking the ash road to {o}. Back with whatever the factor has going cheap.',
    'Hauling to {o} today. If the wagon can do it, so can my back.',
  ],
  bought: [
    '{n} {mat} at {o} for {price} apiece. Town pays {town}.',
    "Loaded {n} {mat} off {o}'s factor at {price} each. Now the long walk.",
    "The factor at {o} let {n} {mat} go for {price}. Brindlehollow won't be so kind.",
  ],
  sold: [
    'Sold {n} {mat} to the factor at {o}, {price} apiece. The road pays.',
    "{o}'s factor took my {mat}: {n} of them at {price} each.",
  ],
  dry: [
    "{o}'s factor is swimming in {mat}. Not worth the walk today.",
    "Checked {o}'s board: {mat} has been hauled flat. Someone beat me to it.",
  ],
  home: [
    'Back from {o} with {n} {mat}. Off to the Trading Post.',
    'Made it home from {o}. {n} {mat} for the town book.',
  ],
};

/** What a hovered hauler is up to (profile, hover tag). {mat}: the cargo. */
export const HAUL_DOING = {
  out: `Hauling to ${SCORCH_SHORT}`,
  outWith: 'Hauling {mat} to ' + SCORCH_SHORT,
  home: 'Hauling {mat} to Brindlehollow',
  trade: `Trading at ${SCORCH_SHORT}'s factor`,
};
