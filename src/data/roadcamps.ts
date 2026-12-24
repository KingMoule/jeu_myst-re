/**
 * Road camps (game/roadcamps.ts): adventurers on a long road make camp beside it for the night, and friends walk the
 * stockade road together. Every line follows a real event of the sim.
 */
import { OUTPOST_NAME, OUTPOST_SHORT } from './outpost';

/** What adventurers call the road through each wild zone (index = zone), and the stockade's own road. */
export const ROAD_NAME = ['the town road', 'the wood road', 'the fen road', 'the ash road', 'the snow road'];
export const STOCKADE_ROAD = `the ${OUTPOST_SHORT} road`;
/** Adventurers × map 6: the lane from the road out of town up to Thistledown Croft's gate. */
export const CROFT_ROAD = 'the croft lane';

/** The badge over a lit road camp's fire when the player is close. */
export const CAMP_BADGE = 'Road camp';
export const CAMP_COLOR = '#ffc27a';

/** Said (system chat) the first time the player rests by a road camp's fire. */
export const CAMP_REST_NOTE = "You warm your hands at the road camp's fire: you heal faster while you rest here.";
/** System note when a camper shares food with the player ({a}: the camper, {food}). */
export const CAMP_MEAL_NOTE = '{a} shared a {food} with you by the fire.';

export const CAMP_LINES = {
  /** A group stops for the night beside the road ({road}). */
  pitch: [
    "Light's going. We camp off {road} tonight.",
    'Too dark to walk on. Fire by {road}, everyone.',
    'Making camp beside {road}. Somebody find dry wood.',
    "Night's on us. We stop here, off {road}.",
  ],
  /** Someone alone stops for the night. */
  solo: [
    'Not walking {road} in the dark. Camping here till dawn.',
    'Fire, bedroll, {road} at my back. Good enough till morning.',
    "Too far to make it before dark. I'll sleep beside {road}.",
  ],
  /** A visitor leaving the player's croft at dusk camps by its lane instead of walking back ({p}, {road}). */
  croft: [
    "Too dark to walk back to town. I'll sleep by {road} and wave to {p} in the morning.",
    "Night's coming down. A fire by {road} will do, close to {p}'s gate.",
    "{p}'s croft looks snug from out here. I'll camp off {road} tonight.",
  ],
  /** A walker joins a camp already burning ({c}: someone at it). */
  join: [
    'Saw your fire from {road}, {c}. Room for one more?',
    "{c}! Mind if I share your fire? It's a long road.",
    'Smelled the smoke from {road}. Evening, {c}.',
  ],
  /** A camper greets a player they know, who walks up to the fire ({p}). */
  greet: [
    "Evening, {p}! Pull up a stone, the fire's warm.",
    "{p}! Come sit, there's room by the fire.",
    'Look who walked out of the dark. Sit down, {p}.',
    "{p}, you're out late. Warm yourself a while.",
  ],
  /** A camper hands the player a meal from their own bag ({p}, {food}). */
  meal: [
    'Here, {p}, have a {food}. We have plenty.',
    'Take a {food}, {p}. Cold nights need a full belly.',
    "{p}, eat. This {food} won't keep till morning anyway.",
  ],
  /** A monster goes for the camp at night ({mob}). */
  raid: ['Leave the soup! {mob}!', '{amob}! In the light! Up, all of you!', 'That was not the wind. {mob}! Up!', 'Up! {amob} at the fire!', 'On your feet, {amob} out of the dark!', "Something's at the camp. {mob}! Up, up!"],
  /** The camp saw it off ({mob}, {road}). */
  held: ["That's seen off. Back to the fire.", 'One less {mob} on {road}. Who has the watch?', "The fire drew it in. Sleep, I'll watch."],
  /** The player fought beside them ({p}, {mob}). */
  thanks: ['Thanks for the blade, {p}. Stay by the fire a while.', '{p} saw that {mob} off with us. Good timing!', "Wouldn't have liked that {mob} alone. Thanks, {p}."],
  /** Dawn: the fire is put out and they walk on ({road}). */
  dawn: ["Dawn. Kick dirt on the fire, we walk on.", 'Light at last. On along {road} again.', "Morning. Fire's out, bedrolls up, let's go."],
  /** Friends set off down the stockade road together ({c}: the companions, {o}: the stockade). */
  together: [
    'Off to {o} with {c}. The fen road is better walked in company.',
    'Walking out to {o} together, {c} and me.',
    '{c}, with me. We go to {o}.',
  ],
  /** Friends walk home from the stockade together. */
  homeward: ['Back up the road to town from {o}, with {c}.', 'Walking home from {o} with {c}. Enough fen for a while.'],
};

/** What a camper or a road companion is doing (profile, hover tag). */
export const CAMP_DOING = {
  making: 'Making camp on {road}',
  camp: 'Camping on {road}',
  sleep: 'Asleep by a fire on {road}',
  fight: 'Defending a camp on {road}',
  out: `On the road to ${OUTPOST_NAME} with {c}`,
  home: `On the road home from ${OUTPOST_SHORT} with {c}`,
};
