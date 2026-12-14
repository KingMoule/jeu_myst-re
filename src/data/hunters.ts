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
