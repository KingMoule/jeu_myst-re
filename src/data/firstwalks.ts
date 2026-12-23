// The first walks (docs/design/first-lands.md §2d): where the first goals send a character of Combat 1 or 2, and what
// that asks of the woods there. Data only; every spot is tiles from the town's middle (x east, y south).

export interface FirstWalks {
  /** The places the goals name, where one stands a while and looks round. */
  feet: readonly { id: string; at: readonly [number, number] }[];
  /** The ways between them, by the arrow. */
  ways: readonly (readonly [x1: number, y1: number, x2: number, y2: number])[];
  /** How far (tiles) a camp keeps from a foot and a way: its own stroll 3 tiles from their banner and see 5 or 6. */
  camp: { foot: number; way: number };
  /** And a hunting haunt: it strays 3 and sees 5. */
  hunter: { foot: number; way: number };
  /** This near a foot (tiles) a boar, which bolts and is chased a long way, gives its place to a slime, which stands. */
  slimes: number;
  /** The young beasts at a foot are this level at most. */
  young: number;
}

/** The shared realm (its live seed): out by the Bridge Gate to the Lookout, on to the cairn and the sack, and home. */
export const REALM_WALKS: FirstWalks = {
  feet: [
    { id: 'gw_lookout', at: [91, 57] },
    { id: 'gw_cairn', at: [75, -16] },
    { id: 'gw_cache', at: [83, -87] },
  ],
  ways: [
    [34, 0, 91, 57],
    [34, 0, 75, -16],
    [91, 57, 75, -16],
    [75, -16, 83, -87],
    // (home from the sack by the one gap in the wood)
    [83, -87, 58, -80],
    [58, -80, 43, -65],
    [43, -65, 34, 0],
  ],
  camp: { foot: 18, way: 11 },
  hunter: { foot: 13, way: 9 },
  slimes: 8,
  young: 3,
};
/** The solo Greenwood: three places a few steps from the walls. */
export const SOLO_WALKS: FirstWalks = {
  feet: [
    { id: 'gw_lookout', at: [5, 22] },
    { id: 'gw_cairn', at: [21, -7] },
    { id: 'gw_cache', at: [20, 15] },
  ],
  ways: [],
  camp: { foot: 11, way: 0 }, // (the one by the sack stands 11.7 off: it keeps its ground, and the road's campsites theirs)
  hunter: { foot: 12, way: 0 },
  slimes: 0,
  young: 4,
};

/** And, in both worlds (tiles): */
export const WALK_ROOM = {
  /** No named beast (a rolled elite, which hunts whatever its kind does) rises this near. */
  named: { foot: 18, way: 11 },
  /** The young beasts: haunts of the kinds that only hit back, this near a foot. */
  young: 10,
} as const;

/** A red rag on a stake, where the open ground ends: this far from the den it warns of (and 5 from the foot), and this far apart. */
export const RAG_FROM = 8;
export const RAG_GAP = 9;
/** At most this many round a foot, for the nearest dens within this many tiles of it. */
export const RAGS_EACH = 3;
export const RAG_ROUND = 28;
/** What it says to whoever stands within RAG_NEAR tiles of it: the title, then the beasts past it. */
export const RAG_NEAR = 5;
export const RAG_TITLE = 'A red rag on a stake';
export const ragLine = (what: string, lo: number, hi: number) => `Past here: ${what}, Lv ${lo === hi ? lo : `${lo}-${hi}`}`;
