/** Lines for adventurers setting out across the realm and coming back (game/travel.ts). Each follows a real trip. */
export const TRAVEL_LINES = {
  /** A small group sets off together ({c}: the companions, {what}: "to hunt Grey Wolves"). */
  depart: [
    '{c}, last chance to stay home. No? Then on to {zone}.', 'Off {what}, and {c} is coming too. Watch out, {zone}.', 'Me, {c}, and all my good socks. To {zone}!', 'Off to {zone} {what}. {c}, keep up!',
    'Road to {zone} it is, with {c} along.',
    'Setting out for {zone} {what}. Good company today: {c}.',
    'Heading to {zone} with {c}. Wish us luck.',
  ],
  /** A companion answering the one who leads ({l}). */
  join: ['Coming, {l}. Not so fast, {l}.', 'You know the way, {l}? Good. One of us should.', 'After you, {l}. I insist.', 'Right behind you, {l}.', 'Coming! Save some for me, {l}.', 'Lead the way, {l}.', 'Wait up, {l}!'],
  /** A lone adventurer setting out. */
  solo: ['Me, my boots and {zone}. Going {what}.', 'Off to {zone} {what}. If I am not back, I found a good spot.', 'To {zone}, then. Going {what}, and not hurrying.', 'Nobody wants to come to {zone}? Fine. Going {what} alone.', 'Going to {zone} {what}. I have packed twice. I have forgotten something.', 'Somebody has to go to {zone} {what}. Today it is me.', 'Off to {zone} {what}. Back before dark, maybe.', 'Anyone else heading to {zone}? Going {what}.', 'Long walk to {zone} ahead. Going {what}.'],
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

/** Lines for adventurers at the old-realm ruins and the stone rings (game/ruinwalks.ts). Each follows a real errand. */
export const RUIN_LINES = {
  /** A day's search turned up ordinary goods ({qty} {mat}). */
  search: [
    'Poked around the old ruins in {zone}. {qty} {mat} under the rubble, not bad.',
    'Those pillars in {zone} still hide a thing or two. Found {qty} {mat}.',
    'Searched the ruins in {zone}. Dusty work, {qty} {mat} for it.',
  ],
  /** The rare find ({item}). */
  relic: [
    'Found a {item} in the ruins out in {zone}. The carving is still sharp!',
    'No way, a {item}. Those ruins in {zone} were worth the walk.',
    'Turned over a fallen lintel in {zone} and there it was: a {item}.',
  ],
  /** Someone ({who}) had been there first today. */
  beaten: [
    'Walked all the way to the ruins in {zone} and {who} already picked them over. Tomorrow then.',
    'The ruins in {zone} are turned over already. {who} beat me to it.',
  ],
  /** Standing within the stones on a full-moon night, alone or beside {other}. */
  vigil: ['Standing in the stones in {zone}. The moon is huge tonight.', 'Keeping vigil out in {zone}. You can hear the stones hum.', 'Full moon. Out at the ring in {zone} till it sets.'],
  vigilWith: ['Keeping vigil in {zone} with {other}. Quiet night.', '{other} and I are out at the stones in {zone}. Come stand with us.'],
};
