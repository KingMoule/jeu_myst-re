/** Lines for adventurers setting out across the realm and coming back (game/travel.ts). Each follows a real trip. */
export const TRAVEL_LINES = {
  /** A small group sets off together ({c}: the companions, {what}: "to hunt Grey Wolves"). */
  depart: [
    'Off to {zone} {what}. {c}, keep up!',
    'Road to {zone} it is, with {c} along.',
    'Setting out for {zone} {what}. Good company today: {c}.',
    'Heading to {zone} with {c}. Wish us luck.',
  ],
  /** A companion answering the one who leads ({l}). */
  join: ['Right behind you, {l}.', 'Coming! Save some for me, {l}.', 'Lead the way, {l}.', 'Wait up, {l}!'],
  /** A lone adventurer setting out. */
  solo: ['Off to {zone} {what}. Back before dark, maybe.', 'Anyone else heading to {zone}? Going {what}.', 'Long walk to {zone} ahead. Going {what}.'],
  /** A group reaching the ground it set out for. */
  arrive: ['Made it to {zone}. Spread out, {c}.', 'Here we are, {c}. {zone}, as promised.', 'That was a walk. {zone} at last.'],
  /** Back in town from the wilds with full bags. */
  back: ['Made it back from {zone} with {qty} {mat}.', 'Back from {zone}, bags heavy with {mat}.', 'Home again. {qty} {mat} to sell, anyone buying?'],
};

/** What a gathering trip is for, by skill. */
export const GATHER_PURPOSE: Record<string, string> = {
  logging: 'to cut timber',
  mining: 'to mine ore',
  fishing: 'to fish',
  herbalism: 'to pick herbs',
};
