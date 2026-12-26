// Quests, phase 2 text (Q9 part 1; docs/design/quests.md §3c): the four season rites and the week's riddle templates.
// Pure data. The runtime (the notices on the Contract Board, the schedule, the solves, the Chronicle) is Q8's; nothing
// here is offered or run until it lands. Ids are content ids: never rename them once released.
import type { DayPart } from '../render/daylight';
import type { Reward, StepDef } from './quests';

/** The season a rite belongs to (SEASONS ids, data/seasons.ts). */
export type SeasonKey = 'sapwake' | 'cinderwane' | 'greyrun' | 'stillwhite';

/**
 * A season rite (`rq_season`): one 3-step errand a season, repeatable once per season. Steps use the same act kinds,
 * `holding`, `when` and near-miss lines as a quest's. `thread` is the season whose flourish (seasons.ts) the rite's
 * keepsake counts toward. Rites are open to every level (band: the book's whole range), so their places are the
 * Greenwood's own and every step has an `any` branch: gather it or buy it.
 */
export interface RiteDef {
  id: string;
  season: SeasonKey;
  title: string;
  /** Where the notice is read ("Posted on the Contract Board ..."). */
  found: string;
  /** The notice's riddle line: one small rhyme-free puzzle, phrased so a place, a thing and an hour can be worked out. */
  clue: string;
  /** Unlocked as with a riddle's nudges: 20 and 60 minutes of play with the rite open; the second names a thing outright. */
  nudges: [string, string];
  steps: StepDef[];
  reward: Reward & { thread: SeasonKey };
  journal: string;
}

export const RITES: RiteDef[] = [
  {
    id: 'rt_sapwake',
    season: 'sapwake',
    title: 'The Sapwake Rite',
    found: 'Posted on the Contract Board in the Sapwake',
    clue: 'Bring the bees a little light when the trunks run loud.',
    nudges: [
      'The woods hum when the sap runs. Bees keep a split oak in the woods outside Brindlehollow, and a candle is a little light.',
      'Gather 3 Sapgold Beads, brew a Sapwake Tonic, then take comb at the Bee Tree with a Tallow Taper in your pack.',
    ],
    steps: [
      {
        text: 'Gather 3 Sapgold Beads while the woods are loud, or buy them.',
        sys: 'logging',
        goal: { any: [{ act: 'gather', id: 'sn_sapgold', n: 3 }, { act: 'buy', id: 'sn_sapgold', n: 3, extra: 'book' }] },
        mark: 'none',
      },
      {
        text: 'Brew a Sapwake Tonic at the Alembic, or buy one.',
        sys: 'alembic',
        goal: { any: [{ act: 'brew', id: 'pot_sn_sap', n: 1 }, { act: 'buy', id: 'pot_sn_sap', n: 1, extra: 'book' }] },
        mark: { station: 'alembic' },
      },
      {
        text: 'Take comb at the Bee Tree with a Tallow Taper in your pack.',
        sys: 'place',
        goal: { act: 'use', id: 'gw_beetree', n: 1 },
        where: { site: 'gw_beetree', r: 4 },
        holding: [{ id: 'gift_taper', qty: 1 }],
        take: true,
        miss: {
          items: 'The bees hum and do not let you near. They want a little light first: a Tallow Taper.',
          place: 'The comb you want is at the Bee Tree, the split oak in the woods outside Brindlehollow.',
        },
        mark: { spot: 'gw_beetree' },
      },
    ],
    reward: { gold: 160, thread: 'sapwake' },
    journal: 'The bees took the taper like a gift and let you have the comb. The woods hum a little warmer, and the Sapwake knows your hands.',
  },
  {
    id: 'rt_cinderwane',
    season: 'cinderwane',
    title: 'The Cinderwane Rite',
    found: 'Posted on the Contract Board in the Cinderwane',
    clue: 'Give the road a coal\'s worth of warmth, when the sky goes red.',
    nudges: [
      'The hills are warm and the road has its own marker, where travellers leave stones. The red sky is the dusk on your dial.',
      'Gather 3 Kilnglass Shards, brew a Kilnheart Draught, then leave a Kilnglass Shard at the Wayfarer\'s Cairn at Dusk.',
    ],
    steps: [
      {
        text: 'Gather 3 Kilnglass Shards while the hills are warm, or buy them.',
        sys: 'mining',
        goal: { any: [{ act: 'gather', id: 'sn_kilnglass', n: 3 }, { act: 'buy', id: 'sn_kilnglass', n: 3, extra: 'book' }] },
        mark: 'none',
      },
      {
        text: 'Brew a Kilnheart Draught at the Alembic, or buy one.',
        sys: 'alembic',
        goal: { any: [{ act: 'brew', id: 'pot_sn_kiln', n: 1 }, { act: 'buy', id: 'pot_sn_kiln', n: 1, extra: 'book' }] },
        mark: { station: 'alembic' },
      },
      {
        text: 'At Dusk, leave a Kilnglass Shard on the Wayfarer\'s Cairn.',
        sys: 'place',
        goal: { act: 'use', id: 'gw_cairn', n: 1 },
        when: { part: ['Dusk'] },
        where: { site: 'gw_cairn', r: 4 },
        holding: [{ id: 'sn_kilnglass', qty: 1 }],
        take: true,
        miss: {
          time: 'The stones are only warm from the day. The shard waits for the red sky.',
          items: 'The cairn has a gap in its top stones, shaped for something warm. A Kilnglass Shard, perhaps.',
          place: 'The road\'s stones are at the Wayfarer\'s Cairn, by the road outside Brindlehollow.',
        },
        mark: { spot: 'gw_cairn' },
      },
    ],
    reward: { gold: 160, thread: 'cinderwane' },
    journal: 'The shard sat among the cairn\'s stones and held its warmth into the night. Travellers on that road will find it there, and wonder who was kind.',
  },
  {
    id: 'rt_greyrun',
    season: 'greyrun',
    title: 'The Greyrun Rite',
    found: 'Posted on the Contract Board in the Greyrun',
    clue: 'Show the mist one of its own pearls from the top of the world, when the day is new.',
    nudges: [
      'The mist fills the valleys, and only one place in the woods outside Brindlehollow stands above it. The day is new at Dawn.',
      'Gather 3 Mistpearls, brew a Greyrun Veil, then show a Mistpearl from the Old Lookout at Dawn.',
    ],
    steps: [
      {
        text: 'Gather 3 Mistpearls while the mist lies low, or buy them.',
        sys: 'fishing',
        goal: { any: [{ act: 'gather', id: 'sn_mistpearl', n: 3 }, { act: 'buy', id: 'sn_mistpearl', n: 3, extra: 'book' }] },
        mark: 'none',
      },
      {
        text: 'Brew a Greyrun Veil at the Alembic, or buy one.',
        sys: 'alembic',
        goal: { any: [{ act: 'brew', id: 'pot_sn_mist', n: 1 }, { act: 'buy', id: 'pot_sn_mist', n: 1, extra: 'book' }] },
        mark: { station: 'alembic' },
      },
      {
        text: 'At Dawn, climb the Old Lookout with a Mistpearl in your pack.',
        sys: 'place',
        goal: { act: 'use', id: 'gw_lookout', n: 1 },
        when: { part: ['Dawn'] },
        where: { site: 'gw_lookout', r: 4 },
        holding: [{ id: 'sn_mistpearl', qty: 1 }],
        take: true,
        miss: {
          time: 'The mist lies thick and shows you nothing. It lifts a little when the day is new.',
          items: 'From up here the mist looks back at you, waiting. It would like one of its own pearls.',
          place: 'The highest point in the woods outside Brindlehollow is the Old Lookout. Climb it.',
        },
        mark: { spot: 'gw_lookout' },
      },
    ],
    reward: { gold: 160, thread: 'greyrun' },
    journal: 'You held the pearl up where the mist could see it, and for a moment the valleys went quiet. It takes the pearl back, they say, a little at a time.',
  },
  {
    id: 'rt_stillwhite',
    season: 'stillwhite',
    title: 'The Stillwhite Rite',
    found: 'Posted on the Contract Board in the Stillwhite',
    clue: 'Lay a bloom where the hollow keeps its secrets, when the town\'s windows are lit.',
    nudges: [
      'Frost keeps the old things still. A rotten stump in the woods outside Brindlehollow has something wedged inside, and the lit windows mean Night.',
      'Gather 3 Frostcap Blooms, brew a Stillwhite Cordial, then lay a Frostcap Bloom in the Hollow Stump at Night.',
    ],
    steps: [
      {
        text: 'Gather 3 Frostcap Blooms while the frost is still, or buy them.',
        sys: 'field',
        goal: { any: [{ act: 'gather', id: 'sn_frostcap', n: 3 }, { act: 'buy', id: 'sn_frostcap', n: 3, extra: 'book' }] },
        mark: 'none',
      },
      {
        text: 'Brew a Stillwhite Cordial at the Alembic, or buy one.',
        sys: 'alembic',
        goal: { any: [{ act: 'brew', id: 'pot_sn_frost', n: 1 }, { act: 'buy', id: 'pot_sn_frost', n: 1, extra: 'book' }] },
        mark: { station: 'alembic' },
      },
      {
        text: 'At Night, lay a Frostcap Bloom in the Hollow Stump.',
        sys: 'place',
        goal: { act: 'use', id: 'gw_cache', n: 1 },
        when: { part: ['Night'] },
        where: { site: 'gw_cache', r: 4 },
        holding: [{ id: 'sn_frostcap', qty: 1 }],
        take: true,
        miss: {
          time: 'The stump is a dark lump in a bright day. The frost keeps its hollows for the night.',
          items: 'The hollow wants a gift of its own kind: a Frostcap Bloom, kept cold.',
          place: 'The hollow you want is the Hollow Stump, in the woods outside Brindlehollow.',
        },
        mark: { spot: 'gw_cache' },
      },
    ],
    reward: { gold: 160, thread: 'stillwhite' },
    journal: 'The bloom lay in the stump all night without wilting. By morning the hollow was white to the rim, and quite empty of secrets.',
  },
];
export const RITE: Record<string, RiteDef> = Object.fromEntries(RITES.map((r) => [r.id, r]));
export const RITE_BY_SEASON: Record<SeasonKey, RiteDef> = Object.fromEntries(RITES.map((r) => [r.season, r])) as Record<SeasonKey, RiteDef>;

// ---------------------------------------------------------------- the week's riddle (`rq_week`): authored templates

/**
 * A place the week's riddle may use, with how the clue points at it and what it may ask for. Only places the realm has
 * are used (the runner drops any whose id is missing). `via` phrases begin with a lowercase word and read after
 * "Bring X ..." ("where wayfarers leave a stone for the road"). Every phrase must point at ONE thing and never spell
 * out its plain name (the fairness lint, tests/questrites.test.ts).
 */
export interface RiddleSite {
  /** A PLACE id (data/places.ts). */
  place: string;
  /** Combat levels it suits. */
  band: [number, number];
  via: string[];
  /** Said in nudge 1, in place of the name ("a road marker in the woods outside Brindlehollow"). */
  hint: string;
  /** What it may ask for. */
  items: { item: string; via: string[]; hint: string }[];
  /** The first week it may be drawn in. Every row added after the first release needs one, a week still to come. */
  since?: number;
}

export const RIDDLE_SITES: RiddleSite[] = [
  {
    place: 'gw_cairn',
    band: [6, 24],
    via: ['where wayfarers leave a stone for the road', 'at the heap of stones by the woodland road'],
    hint: 'a road marker in the woods outside Brindlehollow, where travellers lay a stone',
    items: [
      { item: 'herb_dawnpetal', via: ['a flower that wakes with the day', 'a bloom the first light opens'], hint: 'a herb from the meadows' },
      { item: 'hide', via: ['the skin of a thing that lost a fight', 'a hide with the wolf still in it'], hint: 'a drop from the beasts of the woods outside Brindlehollow' },
      { item: 'log_pine', via: ['a length of pale forest timber', 'a log of the tree that grows everywhere'], hint: 'felled with an axe' },
    ],
  },
  {
    place: 'gw_beetree',
    band: [6, 30],
    via: ['to the split oak where the wild bees hum', 'where the bees keep their comb'],
    hint: 'a hollow tree in the woods outside Brindlehollow, full of bees',
    items: [
      { item: 'gift_taper', via: ['a little light made of tallow', 'a slow flame rolled around a wick'], hint: 'something to light the way' },
      { item: 'beeswax', via: ['what the bees seal their cells with', 'a pale wax with a honey smell'], hint: 'it comes from a hive' },
    ],
  },
  {
    place: 'mf_shrine',
    band: [16, 34],
    via: ['where the reeds close over an old basin', 'to the basin the drowned one keeps'],
    hint: 'a shrine in the Mirefen, choked with reeds',
    items: [
      { item: 'herb_mirewort', via: ['a bitter leaf from the water\'s edge', 'something green that grows with wet feet'], hint: 'a herb of the marsh' },
      { item: 'essence', via: ['the dark a Lurker leaves behind', 'a smudge of shadow in a bottle'], hint: 'a drop from the fen\'s lurkers' },
    ],
  },
  {
    place: 'ar_forge',
    band: [28, 44],
    via: ['where the fire has never gone out', 'to the embers on the Reach'],
    hint: 'a forge in the Ashen Reach that nobody lit',
    items: [
      { item: 'bar_cobalt', via: ['a blue-grey metal drawn from the veins under the ash', 'a bar as cold as a lake in winter'], hint: 'smelted from a blue ore' },
      { item: 'cinder', via: ['a coal that is still warm', 'something the fires left behind'], hint: 'a drop from the Reach\'s burning things' },
    ],
  },
  {
    place: 'ar_beacon',
    band: [30, 46],
    via: ['beneath the cold signal on the ridge', 'at the beacon choked with ash'],
    hint: 'a signal beacon on a ridge in the Ashen Reach',
    items: [
      { item: 'log_ash', via: ['a pale wood from the burnt hills', 'timber that remembers fire'], hint: 'felled in the Reach' },
      { item: 'cinder', via: ['a coal that is still warm', 'a spark waiting for a wick'], hint: 'a drop from the Reach\'s burning things' },
    ],
  },
  {
    place: 'ww_harp',
    band: [44, 62],
    via: ['where snapped strings rattle in the wind', 'on the bare ridge where the wind plays'],
    hint: 'a harp on a ridge in the Whitewold',
    items: [
      { item: 'hide', via: ['what a herder twists into a string', 'a hide the cold has not ruined'], hint: 'a drop from beasts' },
      { item: 'frost_shard', via: ['a splinter of the sharpest cold', 'ice that does not melt in the hand'], hint: 'a drop from the Whitewold\'s frozen things' },
    ],
  },
  {
    place: 'mf_lantern',
    band: [14, 34],
    via: ['under the dark lantern on its stilts', 'where a lamp hangs over the silt'],
    hint: 'a lantern on stilts in the Mirefen',
    items: [
      { item: 'herb_mirewort', via: ['a bitter leaf from the reeds', 'a green thing that drinks the fen'], hint: 'a herb of the marsh' },
      { item: 'pot_heal_2', via: ['a draught that closes a wound', 'medicine in a small bottle'], hint: 'brewed from the marsh herb' },
    ],
  },
  // The middle levels' rows: stone, snares, the field and the kitchen.
  {
    place: 'gw_lookout',
    band: [14, 30],
    via: ['to the top of the longest ladder in the woods', 'up where the whole forest lies below you'],
    hint: 'a high watch platform in the woods outside Brindlehollow',
    items: [
      { item: 'blk_slate', via: ['a dark slab that rings when you set it down', 'marsh stone cut true enough to build on'], hint: 'dressed at the Mason\'s Yard from the dark stone of the Mirefen crags' },
      { item: 'st_fieldstone', via: ['a grey lump with the lichen still on it', 'a chip of whatever the ram last ran into'], hint: 'prised off a woodland crag, or left by a ram' },
    ],
    since: 3,
  },
  {
    place: 'gw_cache',
    band: [14, 30],
    via: ['to the dead tree where a poacher hid his sack', 'where a felled tree left an empty cup of wood'],
    hint: 'what is left of a felled tree in the woods outside Brindlehollow, empty inside',
    items: [
      { item: 'crop_moonbarley', via: ['a pale grain that ripens on clear nights', 'an ear of grain the moon looks after'], hint: 'grown from seed in a Tilled Field' },
      { item: 'trap_mirevole', via: ['dark meat that smells of peat', 'lean meat from a snare set in the marsh'], hint: 'caught in a snare in the Mirefen' },
    ],
    since: 3,
  },
  {
    place: 'mf_skiff',
    band: [18, 36],
    via: ['to the boat that waits for a man who never came back', 'where bare boards float with nobody to row them'],
    hint: 'a small boat left on the water in the Mirefen',
    items: [
      { item: 'food_harvestpie', via: ['a supper of roots and pale grain under a crust', 'half a field baked under one golden lid'], hint: 'baked at the Hearth from two crops' },
      { item: 'log_oak', via: ['timber from the tree that drops acorns', 'a log a marsh stag carried off on its antlers'], hint: 'felled in the Mirefen, or taken from a stag' },
    ],
    since: 3,
  },
  {
    place: 'mf_pool',
    band: [28, 44],
    via: ['where a rope goes down into black peat water', 'to the still water that gives back what it is lent'],
    hint: 'a black pool in the Mirefen with a rope hung over it',
    items: [
      { item: 'trap_emberpelt', via: ['a red fur that stays warm for days', 'a coat that singes careless fingers'], hint: 'caught in a snare in the Ashen Reach' },
      { item: 'crop_cinderpepper', via: ['a red pod best picked with gloves', 'a fruit you eat once and regret'], hint: 'grown from seed in a Tilled Field' },
    ],
    since: 3,
  },
];

/** How a day part is told in a clue (two phrasings each; the dial names the part). */
export const RIDDLE_PARTS: Record<DayPart, { via: string[]; hint: string }> = {
  Dawn: { via: ['when the day is new', 'as the first light touches the road'], hint: 'The hour the day begins.' },
  Day: { via: ['in the plain light of day', 'when the sun is high'], hint: 'The hour of full light.' },
  Dusk: { via: ['when the sky goes red', 'as the day closes'], hint: 'The red hour between Day and Night.' },
  Night: { via: ['when the town\'s windows are lit', 'after dark'], hint: 'The hour the town lights its windows.' },
};

/**
 * The frames a clue is built from: `{item}`, `{place}` and `{part}` take one `via` phrase each. The same slots come
 * back, with plain names, in nudge 2 (`riddleNudges`).
 */
export const RIDDLE_FRAMES: string[] = [
  'Bring {item} {place}, {part}.',
  'Come {part}, {place}, with {item} in hand.',
  'Take {item} {place}. Go {part}.',
  'Whoever brings {item} {place}, {part}, is remembered.',
];

/** Fill a frame (no rng: the runner picks the indexes by hash). */
export function riddleClue(frame: string, place: string, part: string, item: string): string {
  return frame.replace('{item}', item).replace('{place}', place).replace('{part}', part);
}

/** Nudge 1 (describes) and nudge 2 (names), from the picked template's hints and the plain names. */
export function riddleNudges(site: RiddleSite, itemIdx: number, part: DayPart, names: { place: string; item: string }): [string, string] {
  const it = site.items[itemIdx];
  return [
    `It is ${site.hint}. You need ${it.hint}. ${RIDDLE_PARTS[part].hint}`,
    `${names.item} to ${names.place} at ${part}.`,
  ];
}

/** Said by an adventurer the moment they answer the week's riddle (never the answer itself). */
export const RIDDLE_SOLVE_LINES: string[] = [
  "worked out the board's riddle this week. took me three readings and a long walk",
  'the week\'s riddle is answered. I will not say where, that would spoil it',
  'solved it! the board\'s riddle. every word in that clue was true',
];
