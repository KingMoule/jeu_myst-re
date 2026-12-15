/**
 * Greenwood places (game/places.ts): a few small spots near Brindlehollow that reward a walk off the road. Ids are
 * content ids (saved in `GameState.places`): never rename one once released, add new ones instead.
 */
import type { MonsterDef } from './monsters';

/** The decor piece standing at a place (drawn by render/places.ts). */
export type PlaceKind = 'lookout' | 'cairn' | 'stump' | 'den';

export interface PlaceDef {
  id: string;
  kind: PlaceKind;
  name: string;
  /** Distance band from the town centre, in tiles. */
  ring: [number, number];
  /** Must stand within this many tiles of a road (the cairn keeps to the roadside). */
  road?: number;
  /** What the hover badge says while the place still has something to give, and once it is spent. */
  hint: string;
  spent?: string;
}

export const PLACES: PlaceDef[] = [
  { id: 'gw_lookout', kind: 'lookout', name: 'The Old Lookout', ring: [18, 25], hint: 'Click to climb and look out over the Greenwood' },
  { id: 'gw_cairn', kind: 'cairn', name: "Wayfarer's Cairn", ring: [15, 24], road: 3, hint: 'Click to lay a stone (once a day)', spent: 'Your stone is laid today' },
  { id: 'gw_cache', kind: 'stump', name: 'Hollow Stump', ring: [18, 25], hint: 'Something is wedged inside. Click to search', spent: 'Empty now' },
  { id: 'gw_den', kind: 'den', name: "Rootgrubber's Wallow", ring: [23, 31], hint: 'Something big is snoring in there. Click to wake it', spent: 'Flattened bracken and grey bristles: empty now' },
];

export const PLACE: Record<string, PlaceDef> = Object.fromEntries(PLACES.map((p) => [p.id, p]));

/** Lines said (system chat) when the player first finds each place. */
export const PLACE_LORE: Record<string, string> = {
  gw_lookout:
    'The Old Lookout: a watch platform from Brindlehollow\'s first winters. Its ladder has been patched more times than anyone remembers, and someone has carved "STILL STANDING" into the top rail.',
  gw_cairn:
    "Wayfarer's Cairn: travellers leaving Brindlehollow add a stone for a safe road. The bottom stones are carved in a looping script nobody in town can read.",
  gw_cache: 'Someone stuffed a sack into this hollow stump and never came back for it. A poacher, by the look of the snare cord.',
  gw_den: 'With a last grunt Old Rootgrubber sinks into the bracken. The wallow is quiet, and the Greenwood feels a little bigger.',
};

/** The cache's contents (a one-off per character): a push toward the Tilled Field and the warrens. */
export const CACHE_GOLD = 25;
export const CACHE_GOODS: { id: string; qty: number }[] = [
  { id: 'seed_hearthroot', qty: 5 },
  { id: 'snare_braided', qty: 1 },
  { id: 'bait_rootmash', qty: 2 },
];

/** Old Rootgrubber: a huge grey boar that sleeps in the wallow until someone wakes it (one-off per character). */
export const ROOTGRUBBER: MonsterDef = {
  id: 'gw_rootgrubber',
  name: 'Old Rootgrubber',
  shape: 'beast',
  color: '#8d8a80',
  accent: '#efe6c8',
  zone: 1,
  levelOffset: 0,
  hpMul: 2.4,
  dmgMul: 1.15,
  speed: 2.2,
  aggro: 9,
  drops: [{ id: 'hide', chance: 1, min: 3, max: 4 }],
  size: 1.5,
};
export const ROOTGRUBBER_LEVEL = 7;
/** Gold and the gear piece's item level when it falls (on top of the ordinary kill rewards). */
export const ROOTGRUBBER_GOLD = 30;
export const ROOTGRUBBER_ILVL = 8;

/** The lookout's view: real things seen from the top ({dir}: a compass word). */
export const LOOKOUT_VIEW = {
  rift: 'Rift light flickers far to the {dir}.',
  boss: '{boss} stirs somewhere to the {dir}.',
  camp: 'Smoke rises over the {camp} to the {dir}.',
  den: 'Something big has flattened the bracken to the {dir}.',
  cache: 'Down to the {dir}, a sack is wedged in a hollow stump.',
  cairn: 'By the road to the {dir}, a cairn of stones.',
  crowd: '{n} adventurers are out in the Greenwood.',
  calm: 'The Greenwood is quiet. Wind in the pines, and the town smoke behind you.',
};

/** Adventurers stopping at a place: each line follows a real visit. */
export const PLACE_LINES: Record<string, string[]> = {
  gw_cairn: [
    "Laid a stone on the Wayfarer's Cairn. Safe roads, all.",
    '{n} stones on the cairn now. I counted. Twice.',
    'Stopped at the cairn on my way out. Old habit.',
    'Added my stone. The carved ones at the bottom still make no sense to me.',
  ],
  gw_lookout: [
    'Climbed the old lookout. You can see the Mirefen haze from up there.',
    'That lookout ladder creaks worse every week.',
    'Nice view from the old lookout. Quiet out there today.',
  ],
};
/** What an adventurer on a visit is up to (profile, hover). */
export const PLACE_VISIT: Record<string, string> = {
  gw_cairn: "Laying a stone on the Wayfarer's Cairn",
  gw_lookout: 'Climbing the Old Lookout',
};
/** Said from the lookout when there is something real to see. */
export const LOOKOUT_LINES = {
  rift: ['From the old lookout: rift light to the {dir}. Anyone going?', 'Saw a rift glowing to the {dir} from the lookout. Big one.'],
  camp: ['Smoke over the {camp} again, seen from the lookout.', 'The {camp} is still held. You can see their fire from the lookout.'],
};

/** The cairn's daily gift (BOONS id in data/items.ts). */
export const CAIRN_BOON = 'boon_cairn';
