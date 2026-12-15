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
