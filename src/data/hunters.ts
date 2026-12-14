/** Lines for adventurers coming to the player's aid and answering a rift's call (game/hunters.ts). */
export const HUNTER_LINES = {
  /** Running to a player in trouble. {p} player, {mob} the attacker. */
  help: ['Hang on, {p}!', '{p}, I see you, coming!', 'Hold on {p}, I have that {mob}!', 'Leave {p} alone, you overgrown {mob}!', 'Keep swinging {p}, I am right there!'],
  /** The attackers are down and the player lived. */
  saved: ['All clear. Stay safe out there, {p}.', 'That was close, {p}. Eat something!', 'Got your back, {p}. Anytime.', 'Phew. Watch your health bar, {p}.'],
  /** The player fell before the rescuer could turn it around. */
  late: ['Too late... sorry, {p}.', 'Ah, {p}! I was almost there.', 'Rest easy, {p}. I will finish this {mob}.'],
  /** Dropping a chore to answer a fresh rift. {what} what they were doing, {zone} the rift's zone. */
  rally: ['Dropping the {what}, heading for the rift in {zone}!', 'Rift in {zone}? Forget the {what}, I am going.', 'Leaving my {what} for later. Rift time.', 'On my way to {zone}, save me a hit on that thing.'],
  /** A second rallier chiming in after the first. {f} the first one. */
  follow: ['Right behind you, {f}.', 'Wait for me {f}!', 'Same, see you there {f}.'],
};

/** What an adventurer was doing, as {what} in the rally lines. */
export const TASK_WHAT: Record<string, string> = {
  gather: 'gathering',
  fight: 'hunt',
  trap: 'trap lines',
  idle: 'stroll',
  farm: 'field work',
};

/** Lines for adventurers helping each other out in the wilds (game/allies.ts). {w} the one helped, {h} the helper. */
export const ALLY_LINES = {
  /** Running to a fellow adventurer in trouble. {mob} the attacker. */
  aid: ['{w}, hold on, I am coming!', 'Hang in there {w}, I have that {mob}!', 'Back off from {w}, {mob}!', 'Two blades are better than one, {w}. Incoming!'],
  /** The one helped, once the fight is won. */
  thanks: ['Thanks {h}, that {mob} nearly had me.', 'I owe you one, {h}.', '{h}, you showed up right on time.', 'Saved my hide, {h}. Drinks on me in Brindlehollow.'],
  /** The helper, once the fight is won. */
  clear: ['All clear, {w}. Patch yourself up.', 'Easy now, {w}. Bring more food next time.', 'Anytime, {w}.'],
  /** The one in trouble fell anyway. */
  late: ['Ah, {w}... I was nearly there.', 'Sorry {w}, too slow. I will see this {mob} off.'],
  /** A seasoned hand offering to walk a newcomer out. {zone} where they are headed. */
  escort: ['{w}, heading into {zone} at your level? I will walk with you a while.', 'Hey {w}, mind some company out to {zone}?', '{w}, stick close. {zone} bites back.', 'Going your way, {w}. Let us keep each other alive.'],
  /** The newcomer answering. */
  escortReply: ['Thanks {h}, much appreciated!', 'Oh, gladly. Lead on, {h}.', 'Yes please, {h}. Last time I got eaten.'],
  /** The escort parting ways. */
  escortDone: ['You will be fine from here, {w}. Good hunting!', 'This is where I leave you, {w}. Stay sharp.', 'Off you go, {w}. Do not pull more than you can handle.'],
};
