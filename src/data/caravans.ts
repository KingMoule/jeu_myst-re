/** Trade caravans (game/caravans.ts): colours and the adventurers' chat lines (each said on a real caravan event). */

export const CARAVAN_COLOR = '#e8b86a';
export const CARAVAN_NAME = 'Trade Caravan';

/** The order the caravans' destination zones rotate through (wild zones; the far ones come round less often). */
export const CARAVAN_ROUTE = [1, 2, 1, 3, 2, 1, 4, 2, 3];

/** Drovers' coats (two walk beside the wagon). */
export const DROVERS = [
  { tunic: '#6a4a2a', hair: '#3a2a1a', skin: '#e0b48a' },
  { tunic: '#4a5a3a', hair: '#c8a060', skin: '#c99a70' },
];

export const CARAVAN_LINES = {
  /** An adventurer answering the muster ({zone}). */
  call: [
    'Caravan leaving for {zone}, need guards!',
    'Wagon\'s heading out to {zone}. Who\'s riding shotgun? I am.',
    'Guarding the caravan to {zone}, come along if you can swing a blade.',
    'Caravan to {zone} pays its guards. I\'m in.',
    'Ox is harnessed, {zone} bound. Escorts to the gate!',
  ],
  /** An escort when raiders fall on the wagon ({mobs}: the pack's name, plural). */
  ambush: ['{mobs} on the wagon! Protect the cargo!', 'Ambush! Keep them off the caravan!', 'Here they come, {mobs} from the brush!', 'Guards, to the wagon!'],
  /** An escort when the caravan rolls safely back ({zone}). */
  arrive: ['Caravan\'s home safe. Good work, all.', 'Made it back from {zone} with every crate.', 'Paid and fed. Best guard duty all week.', 'Not a crate lost. {zone} goods are in town.'],
  /** An escort (or bystander) when the wagon is plundered ({mobs}, {zone}). */
  plunder: ['We lost the caravan to {mobs}... grab what you can!', 'They tore the wagon apart in {zone}. Crates everywhere.', 'Caravan\'s gone. Should have brought more guards.', 'The {mobs} got the cargo. Next time we hold the line.'],
  /** A guard when the drovers turn a hard-pressed wagon back for town (Caravans 2). */
  turn: ['Drovers are turning back! Too many {mobs}.', 'Back to the gate! Keep them off the wheels!', 'We\'re not making {zone} today. Home, and keep together!'],
  /** A guard when the wagon unloads at Sallowmere Stockade's factor (Caravans 2). */
  stockade: ['Wagon\'s at {zone}. The factor\'s already counting crates.', 'Unloading at {zone}. Fen goods going on for the ride home.', 'Made the stockade. Half the job done.'],
  /** Caravans 4: a guard when the wagon unloads at Scorchwell's Factor's Counter ({zone}: Scorchwell; {mat}: what went on his shelves, or what came off). */
  scorch: ['Wagon\'s at {zone}. The factor\'s been waiting on that {mat}.', '{zone} at last. Unload the {mat} and let\'s not linger in the heat.', 'Made the redoubt. {mat} off, Reach goods on.'],
  /** Caravans 4: a guard when the wagon's axle cracks on the road and the drovers stop to mend it. */
  axle: ['Axle\'s cracked! Ring the wagon, they\'ll smell a stopped cart.', 'We\'re stuck till the drovers mend that axle. Stay close, all of you.', 'Wheel\'s down! Hold the ring!'],
  /** Caravans 4: a guard when the drovers have the wagon rolling again. */
  mended: ['Axle\'s mended. Rolling again!', 'Wheel\'s back on. Nobody touched the cargo.'],
};

/**
 * What a player is told about a caravan. S3.4c: each line is said as the player it concerns, or waits for their next join
 * (mail.ts `tellFor`); `away` is true when it happened without them. `what` is goods as "16 Mending Draught".
 */
export const CARAVAN_SAID = {
  // toasts: to everyone in the game, to its sponsor (`mine`), then to each player near the wagon
  muster: (where: string, mine = false) => `${mine ? 'Your' : 'A'} caravan musters at the gate, bound for ${where}.`,
  brush: 'The oxen balk: something moves in the brush ahead of the caravan!',
  raiders: (mobs: string) => `Raiders on the caravan! ${mobs} from the brush.`,
  axle: 'Cracked axle! Hold the ring round the wagon while the drovers mend it.',
  turn: 'The caravan turns back! Get it home.',
  crates: 'The caravan is lost! Its crates lie on the road.',
  // a guard's pay: the line, its toast, the rare find, and the line of one who was away
  paid: (gold: number, goods: string, share: number) => `The caravan master pays you ${gold}g${goods && ` and ${goods}`} for your guard (your share: ${Math.round(share * 100)}%).`,
  home: (gold: number, turned: boolean) => `${turned ? 'Caravan brought home!' : 'Caravan home safe!'} +${gold}g`,
  find: (item: string) => `...and presses a ${item} into your hands: "Found it in a crate nobody claimed."`,
  paidAway: (gold: number, share: number) => `While you were away, the caravan you guarded made it home: the master left you ${gold}g (your share: ${Math.round(share * 100)}%).`,
  // a sponsor's wagon
  delivered: (away: boolean, place: string, what: string, price: string, part: number) => `${yours(away)} reached ${place}: ${what} go up on the factor's book at ${price}. You get ${Math.round(part * 100)}% of each sale; unsold crates come back to your mailbox.`,
  reached: (place: string) => `Your cargo reached ${place}!`,
  returned: (away: boolean, place: string, what: string) => `${yours(away)} turned back short of ${place}: its ${what} are yours again (the drovers keep their fee).`,
  lost: (away: boolean, cargo: boolean) => `${yours(away)} was plundered${cargo ? ': its cargo and the fee are lost.' : ". The fee is lost, but your goods were already on the factor's book."}`,
  unsold: (place: string, what: string) => `While you were away, ${what} of your caravan's cargo found no buyer at ${place} and came back.`,
};
const yours = (away: boolean) => `${away ? 'While you were away, your' : 'Your'} caravan`;

/** Caravans 4: the Cracked Axle's ring (ground marks round the stopped wagon) is drawn with the ambush telegraph. */
export const AXLE_COLOR = '#ffb46a';

/** Caravans 2: how near (tiles) the wagon must be for its banner to show, and the colour of a telegraphed ambush. */
export const CARAVAN_HUD_RANGE = 45;
export const AMBUSH_COLOR = '#ff8a5a';

/** "Grey Wolf" -> "Grey Wolves", "Ash Golem" -> "Ash Golems" (for the chat). */
export function plural(name: string): string {
  if (/[^aeiou]y$/i.test(name)) return name.slice(0, -1) + 'ies';
  if (/(s|x|ch|sh)$/i.test(name)) return name + 'es';
  if (/[^f]f$/i.test(name)) return name.slice(0, -1) + 'ves';
  return name + 's';
}
