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
  "Sallowmere Stockade: the reed-cutters raised a ring of sharpened willow trunks here, where the marsh gives way to the ash, and nobody has let the watchfire go out since. The factor sends orders up to Brindlehollow's Trading Post with the supply carts; the sutler sells what keeps you walking, and buys what you can't carry.";

/** The toast that goes with it: what the place is for. */
export const OUTPOST_TIP = 'Rest by the watchfire to heal fast. Fall in the wilds nearer here than town and you wake by its fire.';

/** Adventurers' lines (only on real events: a departure down the road, an arrival, a trade at the factor, a walk home). */
export const OUTPOST_LINES: Record<'depart' | 'arrive' | 'trade' | 'home', string[]> = {
  depart: [
    'Off down the south road to {o}. Anyone want anything from the factor?',
    'Heading out to {o}. The fen road is quieter than it looks, right?',
    'Walking out to {o} for a few days of hunting.',
    'Packing for {o}. The sutler there still owes me a story.',
  ],
  arrive: [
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
