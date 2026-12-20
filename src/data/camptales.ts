/**
 * Camp tales (game/camptales.ts): by a lit road camp's fire, someone still awake tells the player a rumour. Every tale
 * is drawn from something that really happened in the realm (a deed, a world boss kill, an open rift, the post's
 * prices) or from a real spot on the map. {dir} is "to the north-east" or the like, {far} "not far" / "a fair walk".
 */
export const TALE_LINES = {
  /** An open rift ({zone}, {boss}, {dir}, {far}). */
  rift: [
    "Heard there's a rift torn open in {zone}, {far} {dir}. {boss} waits on the other side of it.",
    'A rift opened in {zone} today. {boss} is behind it, they say. {far} {dir}, if you have the nerve.',
  ],
  /** A world boss fell ({who}, {boss}, {zone}). */
  wboss: [
    '{who} and the others brought {boss} down in {zone}. The ground still shakes there, I swear.',
    "Did you hear? {boss} fell in {zone}. {who} struck hardest, or so {who} tells it.",
  ],
  /** An adventurer slew an elite ({who}, {mob}). */
  elite: ['{who} slew the elite {mob}. Walked back into town like it was nothing.', "They say {who} put down {mob}. I'd have run."],
  /** A monster camp was cleared ({who}, {camp}, {zone}, {dir}, {far}). */
  camp: [
    "{who} cleared out the {camp} in {zone}, {far} {dir}. It won't stay empty long. They never do.",
    'The {camp} in {zone} got cleared, {who} leading. Whatever crawls back in will be guarding a fresh cache.',
  ],
  /** A caravan was plundered ({who}, {mob}, {zone}). */
  plunder: ['The caravan got plundered by {mob} out in {zone}. {who} was lucky to walk home.', "Lost a whole wagon to {mob} in {zone}. {who} won't talk about it."],
  /** A caravan came home ({who}, {zone}). */
  convoy: ['{who} walked a caravan all the way to {zone} and back. Not a crate missing.', 'The wagon made {zone} and back, {who} riding guard. The post will be full tomorrow.'],
  /** A relic came out of the ruins ({who}, {relic}, {zone}, {dir}, {far}). */
  relic: [
    '{who} dug a {relic} out of the old stones in {zone}, {far} {dir}. There might be more down there.',
    "Old-realm stones in {zone} still give things up. {who} found a {relic}. {far} {dir}, I'll mark it for you.",
  ],
  /** Another camp held its fire against a monster ({who}, {mob}, {road}). */
  held: ['A {mob} went for a fire on {road} the other night. {who} and the rest saw it off.', "Keep a blade by your bedroll. A {mob} came at {who}'s fire on {road}."],
  /** A rare find ({who}, {item}, {mob}). */
  find: ['{who} pulled [{item}] off a {mob}. Some folk have all the luck.', 'Word is {who} found [{item}] on a {mob}. Drinks are on {who}, then.'],
  /** Someone fell ({who}, {mob}). */
  /** Someone answered the week's riddle on the Contract Board ({who}); the telling gives a running riddle a hint. */
  riddle: [
    "{who} answered the week's riddle, they say. Wouldn't tell me where, only that the clue means every word it says.",
    "Did you hear? {who} solved the board's riddle this week. Read it slowly, {who} told me. It's a place, an hour and a thing.",
  ],
  fell: ['Poor {who} fell to a {mob}. Mind yourself out there.', '{who} met a {mob} and came off worse. Walk carefully.'],
  /** A price spike on the post ({mat}, {now}, {was}). */
  market: ["{mat} is fetching {now}g on the post. It was {was}g not long ago. Someone's buying it all up.", 'If you have {mat}, sell. {now}g a piece now, up from {was}g.'],
  /** No news: a real spot nearby (ruins or a stone ring) ({site}, {dir}, {far}). */
  place: ["Quiet days. There are {site} {far} {dir} of here, if you're bored. I'll mark them for you.", 'Nothing new on the road. Ever seen the {site} {dir}? {far}. Worth a look.'],
};

/** System note when a tale marks a spot on the player's map ({a}: the teller, {label}). */
export const TALE_PIN_NOTE = "{a}'s tale: you mark {label} on your map.";
export const TALE_COLOR = '#e8d29a';
/** The minimap label of a tale's mark (full map). */
export const TALE_PIN_PREFIX = 'Rumour: ';

/**
 * Adventurers × map 4: tales that send adventurers (game/camptales.ts). At dawn, campers who heard a rumour by the
 * fire may set off to see for themselves; lines are said only on a real departure or arrival.
 */
export const RUMOUR_LINES = {
  /** Setting off at dawn ({label}, {zone}). */
  go: [
    "Can't stop thinking about {label} in {zone}. I'm going to see it for myself.",
    'Fireside talk or not, I want a look at {label}. {zone}, here I come.',
    'Slept on it. Off to {label} in {zone} before anyone else gets there.',
  ],
  /** Arrived and it was true ({label}). */
  true: ['It was true. {label}, right where they said.', "Well, the tale didn't lie. Here's {label}."],
  /** Arrived and it is over ({label}). */
  gone: ['Walked all the way to {label} for nothing. Gone already.', 'Nothing left at {label}. Should have left before dawn.'],
  /** A price spike sends someone back to town to sell ({mat}). */
  sell: ['Heard {mat} is dear on the post. I have a bag of it. Back to town.', '{mat} up on the post, they said by the fire. Time to sell.'],
};

/** The purpose shown on hover / on the profile while walking after a rumour ({label}, {zone}). */
export const RUMOUR_DOING = 'Following a fireside rumour to {label} in {zone}';

/** Two campers strike a bargain by the fire ({b}: buyer, {s}: seller, {q}, {mat}, {gold}). */
export const FIRE_TRADE_LINES = [
  'Fine, {q} {mat} for {gold}g. Only because the fire is warm, {s}.',
  "{s}, I'll take {q} {mat} off your hands. {gold}g, and not a copper more.",
  'Deal. {q} {mat} for {gold}g. Cheaper than the post, {s}.',
];

/**
 * Campfire barter (game/campbarter.ts): a camper's word after the player bought from them ({mat}, {q}, {gold}, {p} the
 * player) or sold to them. Said once per camper per fire, on the trade itself.
 */
export const BARTER_SOLD_LINES = [
  'Sold {p} {q} {mat} by the fire, {gold}g. Lighter pack for the road.',
  '{q} {mat} to {p} for {gold}g. Good trade, warm hands.',
  '{p} bought {q} {mat} off me at the fire. {gold}g in my purse for the morning.',
];
export const BARTER_BOUGHT_LINES = [
  'Took {q} {mat} off {p} at the fire for {gold}g. Saves me the walk to the post.',
  '{p} had {mat} to spare. {q} for {gold}g, fair by firelight.',
  'Bought {q} {mat} from {p} by the fire, {gold}g. Just what I was short of.',
];
