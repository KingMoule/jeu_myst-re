/**
 * Homestead 1 (game/homestead.ts, World.croft): Thistledown Croft, a fenced plot just outside Brindlehollow that the
 * player claims and builds up over time. Structure ids, trophy ids and smoke recipes are content ids (saved in
 * `GameState.homestead`): never rename them once released.
 */

export const CROFT_NAME = 'Thistledown Croft';
/** Gold to buy the claim on the croft (a one-off sink). */
export const CLAIM_COST = 500;

export type HomeStructId = 'storehouse' | 'smokehouse' | 'cottage' | 'trophywall';

export interface StructLevel {
  /** What it is called at this level. */
  name: string;
  gold: number;
  mats: { id: string; qty: number }[];
  /** One line: what this level does. */
  does: string;
}

export interface StructDef {
  id: HomeStructId;
  icon: string;
  /** Where it stands in the croft: tiles from the fence's top-left corner (x, y) and its footprint (w, h). */
  slot: { x: number; y: number; w: number; h: number };
  blurb: string;
  levels: StructLevel[];
}

export const STRUCTS: StructDef[] = [
  {
    id: 'storehouse',
    icon: '📦',
    slot: { x: 1, y: 1, w: 2, h: 2 },
    blurb: 'Shelves and bins for materials, kept by kind. No stack limits like the Vault, and building here draws on it.',
    levels: [
      { name: 'Timber Shed', gold: 150, mats: [{ id: 'plank_pine', qty: 12 }, { id: 'bar_copper', qty: 4 }], does: 'Holds 8 kinds of materials.' },
      { name: 'Storehouse', gold: 900, mats: [{ id: 'plank_oak', qty: 16 }, { id: 'bar_iron', qty: 6 }], does: 'Holds 16 kinds of materials.' },
      { name: 'Great Barn', gold: 3000, mats: [{ id: 'plank_ash', qty: 20 }, { id: 'bar_cobalt', qty: 8 }], does: 'Holds 28 kinds of materials.' },
    ],
  },
  {
    id: 'cottage',
    icon: '🏡',
    slot: { x: 4, y: 1, w: 3, h: 2 },
    blurb: 'Somewhere to sit by your own fire. Rest heals faster inside the fence, and once a realm day the hearth sends you out with Homefire.',
    levels: [
      { name: 'Firepit and Lean-to', gold: 150, mats: [{ id: 'plank_pine', qty: 8 }, { id: 'bar_copper', qty: 2 }], does: 'Rest inside the fence heals twice as fast. Homefire once a realm day.' },
      { name: 'Log Cabin', gold: 900, mats: [{ id: 'plank_oak', qty: 16 }, { id: 'bar_iron', qty: 4 }, { id: 'hide', qty: 6 }], does: 'Rest inside the fence heals three times as fast.' },
      { name: 'Hearthstone Cottage', gold: 3000, mats: [{ id: 'plank_ash', qty: 24 }, { id: 'bar_cobalt', qty: 6 }], does: 'Rest inside the fence heals four times as fast.' },
    ],
  },
  {
    id: 'smokehouse',
    icon: '🔥',
    slot: { x: 6, y: 4, w: 2, h: 2 },
    blurb: 'Hang raw catches over a slow fire and walk away: they smoke one by one while you are gone, and wait on the rack.',
    levels: [
      { name: 'Drying Rack', gold: 150, mats: [{ id: 'plank_pine', qty: 10 }, { id: 'bar_copper', qty: 2 }, { id: 'hide', qty: 4 }], does: 'Smokes minnows and trout. Holds 20 portions, one every 2 minutes.' },
      { name: 'Smoke Shed', gold: 900, mats: [{ id: 'plank_oak', qty: 14 }, { id: 'bar_iron', qty: 4 }, { id: 'hide', qty: 8 }], does: 'Adds pike and mirevole haunch. Holds 40 portions, one every 90 seconds.' },
      { name: 'Smokehouse', gold: 3000, mats: [{ id: 'plank_ash', qty: 18 }, { id: 'bar_cobalt', qty: 6 }, { id: 'trap_emberpelt', qty: 2 }], does: 'Adds glowfin. Holds 80 portions, one a minute.' },
    ],
  },
  {
    id: 'trophywall',
    icon: '🦌',
    slot: { x: 1, y: 4, w: 2, h: 1 },
    blurb: 'Your deeds, nailed up where visitors can see them. Every trophy on it makes every lesson land a little easier (+1% XP each).',
    levels: [
      { name: 'Trophy Post', gold: 150, mats: [{ id: 'plank_pine', qty: 6 }, { id: 'hide', qty: 4 }], does: 'Mounts 3 trophies.' },
      { name: 'Trophy Wall', gold: 900, mats: [{ id: 'plank_oak', qty: 10 }, { id: 'bar_iron', qty: 2 }, { id: 'essence', qty: 4 }], does: 'Mounts 5 trophies.' },
      { name: 'Hall of Trophies', gold: 3000, mats: [{ id: 'plank_ash', qty: 14 }, { id: 'bar_cobalt', qty: 2 }, { id: 'cinder', qty: 3 }], does: 'Mounts 8 trophies.' },
      // Quests Q5: a fourth stage for the wall alone, so keepsakes have room beside the trophies
      { name: 'Keepsake Gallery', gold: 8000, mats: [{ id: 'plank_iron', qty: 12 }, { id: 'bar_star', qty: 3 }], does: 'Mounts 10 trophies and keepsakes.' },
    ],
  },
];
export const STRUCT: Record<HomeStructId, StructDef> = Object.fromEntries(STRUCTS.map((s) => [s.id, s])) as Record<HomeStructId, StructDef>;
/** The usual number of stages (the trophy wall alone has a fourth: `structMax`). */
export const STRUCT_MAX = 3;
/** A structure's last stage. */
export const structMax = (id: HomeStructId): number => STRUCT[id].levels.length;

/** Storehouse: kinds of materials held, by level (index = level). Each kind holds up to STORE_STACK. */
export const STORE_KINDS = [0, 8, 16, 28];
export const STORE_STACK = 9999;

/** Smokehouse: portions the rack holds and seconds (real time) per portion, by level (index = level). */
export const RACK_SIZE = [0, 20, 40, 80];
export const RACK_SECS = [0, 120, 90, 60];
/** Smokehouse Cooking xp: this share of the Hearth recipe's xp per portion, granted when it is taken down. */
export const SMOKE_XP = 0.5;

/** What the rack smokes: `per` raw goods make one portion of `out`. `cook`: the Cooking level it needs; `lvl`: the smokehouse's. */
export interface SmokeRecipe {
  raw: string;
  per: number;
  out: string;
  cook: number;
  lvl: number;
}
export const SMOKE_RECIPES: SmokeRecipe[] = [
  { raw: 'fish_minnow', per: 1, out: 'food_minnow', cook: 1, lvl: 1 },
  { raw: 'fish_trout', per: 1, out: 'food_trout', cook: 15, lvl: 1 },
  { raw: 'fish_pike', per: 1, out: 'food_pike', cook: 30, lvl: 2 },
  { raw: 'trap_mirevole', per: 2, out: 'food_fenjerky', cook: 22, lvl: 2 },
  { raw: 'fish_glow', per: 1, out: 'food_glow', cook: 45, lvl: 3 },
];
export const SMOKE_BY_RAW: Record<string, SmokeRecipe> = Object.fromEntries(SMOKE_RECIPES.map((r) => [r.raw, r]));
export const SMOKE_BY_OUT: Record<string, SmokeRecipe> = Object.fromEntries(SMOKE_RECIPES.map((r) => [r.out, r]));

/** Rest out of combat inside the fence heals this many times faster, by cottage level (index = level). */
export const REST_MULS = [1, 2, 3, 4];

/** Homefire: the cottage's daily boon, by homestead level (the sum of its structures' levels). */
export const HOMEFIRE: { from: number; boon: string }[] = [
  { from: 1, boon: 'boon_home1' },
  { from: 5, boon: 'boon_home2' },
  { from: 9, boon: 'boon_home3' },
];

/** Trophy wall: trophies (and keepsakes) mounted, by level (index = level), and the XP each one on the wall gives (percent). */
export const TROPHY_SLOTS = [0, 3, 5, 8, 10];
export const TROPHY_XP = 1;

export type TrophyId = 'tusk' | 'riftshard' | 'horn' | 'pelts' | 'keystone' | 'banner' | 'relic' | 'virtue' | 'skulls';
export interface TrophyDef {
  id: TrophyId;
  name: string;
  icon: string;
  /** How it is earned (shown on the wall's list). */
  how: string;
}
/** In the order they are hung (the first earned fill the wall first). */
export const TROPHIES: TrophyDef[] = [
  { id: 'tusk', name: "Old Rootgrubber's Tusk", icon: '🐗', how: 'Beat Old Rootgrubber in his wallow.' },
  { id: 'riftshard', name: 'Rift Shard', icon: '🌀', how: 'Help bring down a Rift guardian.' },
  { id: 'horn', name: 'Colossus Horn', icon: '📯', how: 'Share in a colossus kill.' },
  { id: 'banner', name: 'Torn Camp Banner', icon: '🚩', how: 'Clear 3 monster camps.' },
  { id: 'pelts', name: 'Elite Pelts', icon: '🐺', how: 'Slay 10 elite monsters.' },
  { id: 'keystone', name: 'Stair Keystone', icon: '🗝️', how: 'Reach depth 10 of the Hollow Stair.' },
  { id: 'relic', name: 'Gilded Find', icon: '💎', how: 'Find an Epic (or better) piece of gear.' },
  { id: 'virtue', name: 'Carved Virtue', icon: '🧿', how: 'Reach Talismanry 10.' },
  { id: 'skulls', name: 'A Thousand Notches', icon: '💀', how: 'Defeat 1,000 monsters.' },
];

/**
 * Keepsakes (Quests Q5): pieces a quest's reward gives (Reward.keepsake), hung on the trophy wall like trophies (+1% xp
 * each while mounted). Earned once the quest is claimed. Ids are content ids (saved in `HomesteadSave.wall`).
 */
export interface KeepsakeDef {
  id: string;
  name: string;
  icon: string;
  /** The quest whose reward it is. */
  quest: string;
  /** How it is earned (shown on the wall's list). */
  how: string;
}
export const KEEPSAKES: KeepsakeDef[] = [
  { id: 'ks_palisade_nail', name: 'Palisade Nail', icon: '🔩', quest: 'q_palisade', how: 'Finish the quest "Stakes Against the Silt".' },
  { id: 'ks_ring_pebble', name: 'Ringstone Pebble', icon: '🌕', quest: 'q_ring_company', how: 'Finish the quest "Company for the Stones".' },
  { id: 'ks_mason_chisel', name: "Mason's Tally Chisel", icon: '🧱', quest: 'q_masons_debt', how: 'Finish the quest "The Mason\'s Debt".' },
  { id: 'ks_kiln_letter', name: 'Sooted Kiln Letter', icon: '📜', quest: 'q_kiln_letters', how: 'Finish the quest "Letters for the Kiln".' },
  { id: 'ks_cordial_vial', name: 'Emptied Cordial Vial', icon: '⚗', quest: 'q_borrowed_beat', how: 'Finish the quest "A Borrowed Heartbeat".' },
  { id: 'ks_lintel_rubbing', name: 'Lintel Rubbing', icon: '🚪', quest: 'q_door_below', how: 'Finish the quest "The Door Below the Door".' },
  { id: 'ks_table_card', name: 'Place Card', icon: '🍯', quest: 'q_laid_table', how: 'Finish the quest "A Table Laid for Strangers".' },
  { id: 'ks_green_glass', name: 'Green Glass', icon: '🟢', quest: 'q_light_kept', how: 'Finish the quest "A Light Kept".' },
  { id: 'ks_old_hinge', name: 'Old Hinge', icon: '🔗', quest: 'q_gate_sticks', how: 'Finish the quest "The Gate That Sticks".' },
  { id: 'ks_spare_hook', name: 'A Twenty-Fourth Hook', icon: '☕', quest: 'q_twenty_three', how: 'Finish the quest "Twenty-Three".' },
  { id: 'ks_fourth_rubbing', name: 'The Fourth Rubbing', icon: '📃', quest: 'q_three_answers', how: 'Finish the quest "What the Stones Ask".' },
  { id: 'ks_closed_line', name: 'A Closed Line', icon: '📒', quest: 'q_left_over', how: 'Finish the quest "Nothing Left Over".' },
  { id: 'ks_small_clapper', name: 'The First Clapper', icon: '🔔', quest: 'q_truer_note', how: 'Finish the quest "A Truer Note".' },
  { id: 'ks_tibs_pencil', name: "Tib's Pencil", icon: '✏️', quest: 'q_tibs_list', how: 'Finish the quest "Tib\'s List".' },
  { id: 'ks_horn_button', name: 'The Sixth Button', icon: '🔘', quest: 'q_button_short', how: 'Finish the quest "One Button Short".' },
  { id: 'ks_stoppered_hum', name: 'The Stoppered Hum', icon: '🍶', quest: 'q_not_even_the_smell', how: 'Finish the quest "Not Even the Smell".' },
  { id: 'ks_far_lamp', name: 'The Other Light', icon: '🕯️', quest: 'q_light_past_the_wall', how: 'Finish the quest "A Light Past the Wall".' },
  { id: 'ks_second_spoon', name: 'Second Spoon', icon: '🥄', quest: 'q_nobodys_supper', how: 'Finish the quest "Nobody\'s Supper".' },
  { id: 'ks_blank_label', name: 'Blank Shelf Label', icon: '🏷️', quest: 'q_one_too_many', how: 'Finish the quest "One Too Many".' },
  { id: 'ks_bag_strap', name: "Tib's Spare Strap", icon: '🎗️', quest: 'q_next_boots', how: 'Finish the quest "The Next Pair of Boots".' },
  { id: 'ks_card_of_signs', name: 'Card of Signs', icon: '🗂️', quest: 'q_three_lights', how: 'Finish the quest "Three Lights".' },
  { id: 'ks_struck_mark', name: 'A Struck-Out Mark', icon: '❎', quest: 'q_one_gold_down', how: 'Finish the quest "Down, One Gold".' },
];
export const KEEPSAKE: Record<string, KeepsakeDef> = Object.fromEntries(KEEPSAKES.map((k) => [k.id, k]));
/** Something that hangs on the wall: a trophy or a keepsake. */
export interface WallPiece {
  id: string;
  name: string;
  icon: string;
  how: string;
}

/** Visits: realm-wide seconds between two adventurers setting off for the croft (live play only). */
export const VISIT_GAP: [number, number] = [150, 360];

/** Adventurers' lines on real visits ({p} the player, {s} a structure, {food} smoked food, {t} a trophy, {n} a count). */
export const HOME_LINES: Record<'storehouse' | 'smokehouse' | 'cottage' | 'trophywall' | 'shelf' | 'plain' | 'gift' | 'garden', string[]> = {
  storehouse: [
    "Stopped by {p}'s croft. That {s} is better built than half the houses in town.",
    "{p}, your {s} smells of fresh-cut timber. I didn't touch anything. Much.",
    "Had a look round {p}'s {s}. Someone is planning for a long winter.",
  ],
  smokehouse: [
    "Something smells wonderful out at {p}'s croft. {food}, if my nose is right.",
    "{p}'s rack is hung with {food}. I counted. I did not take one. Probably.",
    "Walked past {p}'s {s}. The smoke follows you all the way back to town.",
  ],
  cottage: [
    "Warmed my hands at {p}'s hearth. Felt like home for a minute.",
    "{p} has a proper {s} at Thistledown now. The croft looks lived-in.",
    "Sat by {p}'s fire a while. Best seat outside the walls.",
  ],
  trophywall: [
    "Is that a {t} on {p}'s wall? I'm impressed, and a little scared.",
    "Counted {n} trophies on {p}'s wall. I need to get out more.",
    "{p}'s {s} has a {t} on it. Stories in every nail.",
  ],
  // the curio shelf under the trophy wall (lore.ts): {c} a curio on it, {n} how many
  shelf: [
    "{p} has a {c} on the shelf under the trophies. I have looked for one of those for a year.",
    "Counted {n} curios on {p}'s shelf. The {c} is my favourite. Don't tell the others.",
    "Is that a real {c} at {p}'s croft? The collector in town would weep.",
  ],
  plain: [
    "Walked out to Thistledown Croft. {p} picked a quiet spot.",
    "Nice plot, {p}. You can hear the whole Greenwood from your fence.",
  ],
  garden: [
    "{p}'s beds are coming up {crop}. Neat rows, too. Someone weeds.",
    'Saw {crop} sprouting at Thistledown. {p} has the knack for it.',
  ],
  gift: [
    'Left a little something in your storehouse, {p}. Call it rent.',
    "Dropped some spare {mat} in your storehouse, {p}. Don't mention it.",
  ],
};

/** What a hovered adventurer is up to on a visit (profile, hover tag). */
export const HOME_DOING = 'Visiting a friend at Thistledown Croft';
/** Adventurers × map 6: a visitor on the way back to town. */
export const LANE_DOING = 'Walking home down the croft lane';
/** Adventurers × map 7: a camp guest at the gate stall on the way home, and a grower's round up the lane. */
export const STALL_STOP_DOING = "Looking over the gate stall at Thistledown";
export const ROUND_DOING = 'Walking the croft lane on a grower\'s round';
export const ROUND_BACK_DOING = 'Back down the croft lane to the Tilled Field';
/**
 * Lines on real moments of those walks: a stall guest who found the produce dearer than they reckon it worth ({p} the
 * player, {crop}, {price}); a grower who looked over a bed really growing at the croft ({p}, {crop}).
 */
export const STALL_DEAR_LINES = [
  "{crop} at {price}g on {p}'s gate stall. Dearer than I'd pay, but it looked good.",
  "Had a look at {p}'s stall on my way down the lane. {price}g for {crop}? Next time, maybe.",
];
export const STALL_EMPTY_LINES = ["Stopped by {p}'s gate stall after the night out. Bare boards today, nothing laid out."];
export const ROUND_LINES = [
  "Walked up the croft lane to see {p}'s beds. The {crop} is coming on well.",
  "{p} has {crop} in at Thistledown. Had a look over the fence on my way to the field.",
];

/** Said (system chat) when the claim is bought. */
export const CLAIM_LORE =
  "Thistledown Croft is yours: a fenced square of thistle and bramble that someone once meant to farm. The claim-stake comes up, the brambles come down, and the ground waits for whatever you build on it.";

// ------------------------------------------------------------------ Homestead 2: the kitchen garden and the gate stall

/**
 * Garden beds in the croft's yard (tiles from the fence's top-left corner): the old rows "someone once meant to farm",
 * tilled again once the claim is bought. Walkable ground (the crops stand in them). Index = bed id (saved): add only.
 */
export const GARDEN_BEDS: { x: number; y: number }[] = [
  { x: 1, y: 3 },
  { x: 2, y: 3 },
  { x: 1, y: 5 },
  { x: 2, y: 5 },
];

/** The gate stall: how much produce it holds, and how near the gate (tiles) an adventurer passes to take a look. */
export const STALL_MAX = 60;
export const STALL_REACH = 14;
/** S3.5b: the same on the shared realm's map (from the croft's gate to the streets inside the capital's south wall). */
export const STALL_REACH_REALM = 48;
/** Live: realm seconds between two looks at the stall by whoever is passing. */
export const STALL_GAP: [number, number] = [20, 45];
/** Offline: one passer-by's look per this many world seconds. */
export const STALL_COARSE_EVERY = 900;

/** A passer-by's lines on a real purchase at the stall ({p} the player, {crop} the produce, {n} how many, {price}). */
export const STALL_LINES = [
  "Picked up {n} {crop} at {p}'s gate on the way past. {price}g each, fresh out of the ground.",
  "{p}'s gate stall had {crop} going for {price}g. Cheaper than walking to the Trading Post.",
  'Left my coin in the box at Thistledown for {n} {crop}. Honest trade, {p}.',
  "{n} {crop} from {p}'s gate, {price}g each. Nobody there but the box, so I thanked the box.",
  'Stopped at the gate for a look. Left with {n} {crop}. {p} knows how to stack a shelf.',
];

/**
 * Homestead 3: the beehive, a straw skep on a stand in the yard beside the garden (tiles from the fence's top-left).
 * Set up once (a sink); the bees fill one comb per HIVE_SECS of real time (offline too), each sown garden bed makes
 * them HIVE_BLOOM faster, and they stop when HIVE_CAP combs wait. Taken for Cultivation xp, sometimes with wax.
 */
export const HIVE_SPOT = { x: 3, y: 5 };
export const HIVE_COST = { gold: 250, mats: [{ id: 'plank_pine', qty: 8 }, { id: 'herb_dawnpetal', qty: 6 }] };
/** Cultivation level to set the hive up. */
export const HIVE_LEVEL = 8;
export const HIVE_SECS = 600;
export const HIVE_BLOOM = 0.25;
export const HIVE_CAP = 12;
/** Cultivation xp per comb taken, and the chance each comb also gives a lump of beeswax. */
export const HIVE_XP = 30;
export const HIVE_WAX = 0.35;
/** The goods the gate stall takes besides the crops (Homestead 5: the coop's feathers too). */
export const STALL_EXTRA = ['honeycomb', 'croft_egg', 'hen_feather'];

/** Trading Post notices of real stall sales ({p} the player, {who} the buyer, {crop}, {n}, {gold}). */
export const POST_LINES = {
  soldout: [
    "Word at the post: {p}'s gate stall at Thistledown is sold out of {crop}. {who} took the last {n}.",
    "Notice pinned at the post: no more {crop} at Thistledown Croft today. {who} cleared the basket.",
  ],
  big: [
    '{who} came back from Thistledown with {n} {crop} from the gate stall. {p} has a good thing going out there.',
    "Talk at the post: {who} paid {p}'s honesty box {gold}g for {crop} rather than queue at the counter.",
  ],
  away: ["While you were away, passers-by bought {n} {crop} at your gate stall (+{gold}g in the honesty box)."],
};
/** After POST_LINES.away: those sales counted for a quest's step ({quest} its title, {have} of {need}). */
export const POST_AWAY_QUEST = 'Those sales count toward "{quest}": {have} of {need}.';
/** Live: realm seconds between two post notices about the stall, and the sale size that earns one. */
export const POST_GAP = 240;
export const POST_BIG = 5;

/** A friend who stays the night by the hearth: their lines on settling in and in the morning ({p} the player). */
export const GUEST_LINES = {
  night: ["It's dark already. Mind if I roll out my blanket by your fire, {p}?", "Too late to walk back to town. I'll sleep by the hearth at {p}'s croft."],
  morning: ['Slept like a log at Thistledown. Thanks for the fire, {p}.', "Up with the bees at {p}'s croft. Best night's sleep I've had all season."],
};
export const GUEST_DOING = 'Staying the night at Thistledown Croft';
/** A visitor's lines about the beehive ({p} the player, {n} combs waiting). */
export const HIVE_VISIT_LINES = ["Kept well back from {p}'s beehive. They were busy, and so was I.", "{p}'s bees have {n} combs filled out at Thistledown. The whole yard smells of honey."];

/**
 * Homestead 4: the hen coop, a little plank house on legs in the yard's top-right corner, behind the smokehouse (tiles
 * from the fence's top-left). Built once (a sink); the hens lay one egg per COOP_SECS of real time (offline too), each
 * sown garden bed makes them COOP_PECK faster (they scratch for grubs between the rows), and they stop when COOP_CAP
 * eggs wait in the straw. Collected for Cultivation xp.
 */
export const COOP_SPOT = { x: 7, y: 2 };
export const COOP_COST = { gold: 320, mats: [{ id: 'plank_pine', qty: 10 }, { id: 'crop_hearthroot', qty: 8 }] };
/** Cultivation level to build the coop. */
export const COOP_LEVEL = 10;
export const COOP_SECS = 480;
export const COOP_PECK = 0.2;
export const COOP_CAP = 10;
/** Cultivation xp per egg collected. */
export const COOP_XP = 24;
/** A visitor's lines about the coop ({p} the player, {n} eggs waiting). */
export const COOP_VISIT_LINES = ["One of {p}'s hens followed me round the whole yard. I think she wanted my bootlaces.", "{n} eggs in the straw of {p}'s coop and nobody to fetch them. I left them be, honest."];

/**
 * Adventurers × map 8: a grower's seed-for-produce swap at the gate stall ({p} the player, {q} seeds of {seed} given,
 * {n} of the stall's {crop} taken). Said on the swap itself.
 */
/** A grower sowing seed they saved into the commons rows ({crop}, {seed}). Adventurers × map 9. */
export const SEED_SOW_LINES = [
  '{seed} from my own rows, back into the ground. Go on, {crop}, do your grandmother proud.',
  'One row of {seed}, saved, dried and sown by me. If the {crop} fails I know who to shout at.',
  'Put a row of my own saved {seed} in the commons today. Better {crop} than the bought kind.',
  'Sowed the {seed} I kept back. Let us see what the {crop} makes of it.',
  'Saved seed in, a row of {crop} on the way. Kept one back for the croft stall.',
];
export const SEED_SWAP_LINES = [
  "Left {q} {seed} in {p}'s storehouse for {n} {crop} off the gate stall. Seed I saved from the commons rows.",
  "Swapped {q} {seed} for {n} {crop} at {p}'s stall. No coin, just a fair handful each way.",
  "{p}'s stall had {crop} and I had {seed} to spare. {q} for {n}, square.",
];
/** A guest at the gate stall offering to trade with the player standing by ({p}, {mat} the thing they carry most of). */
export const STALL_BARTER_OFFER_LINES = [
  "{p}, while you're at the gate: I've {mat} in my pack if you want to trade.",
  "Got some {mat} to spare, {p}. Fancy a trade over the stall?",
];
/** Barter at the gate stall (game/campbarter.ts, site STALL_SITE): the guest's word after a trade with the player. */
export const STALL_BARTER_SOLD_LINES = [
  "Sold {p} {q} {mat} over the gate stall, {gold}g. Lighter walk down the lane.",
  "{q} {mat} to {p} at the croft gate for {gold}g. Good morning's trade.",
];
export const STALL_BARTER_BOUGHT_LINES = [
  "Took {q} {mat} off {p} at the gate stall for {gold}g. Saves me the walk to the post.",
  "{p} had {mat} going at the croft gate. {q} for {gold}g, fair enough.",
];

// ------------------------------------------------------------------ Homestead 5: feathers, croft upgrades, decorations

/**
 * The coop's by-product: for every FEATHER_EGGS eggs laid, the hens leave a Hen Feather in the straw (over real time,
 * offline too, with the eggs: none while the straw is full), no more than FEATHER_CAP waiting. Taken with the eggs.
 */
export const FEATHER_EGGS = 2;
export const FEATHER_CAP = 12;

/**
 * Croft upgrades: built once each, in place, a real gold and material sink. Ids are saved (`HomesteadSave.up`): add,
 * never rename. `spot`: where it stands, in tiles from the fence's top-left corner (a walkable yard tile).
 */
export type UpgradeId = 'henrun' | 'cistern' | 'shadecover';
export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  icon: string;
  blurb: string;
  /** One line: what it does. */
  does: string;
  gold: number;
  mats: { id: string; qty: number }[];
  /** Cultivation level it needs. */
  level: number;
  /** What must stand at the croft first. */
  needs?: 'coop';
  spot: { x: number; y: number };
}
export const UPGRADES: UpgradeDef[] = [
  {
    id: 'henrun',
    name: 'Hen Run',
    icon: '🐓',
    blurb: 'A wattle run beside the coop, and three more hens tempted in to fill it.',
    does: 'The hens lay half again as fast, and the straw holds 16 eggs.',
    gold: 1200,
    mats: [{ id: 'plank_oak', qty: 14 }, { id: 'bar_iron', qty: 3 }, { id: 'crop_hearthroot', qty: 12 }],
    level: 15,
    needs: 'coop',
    spot: { x: 7, y: 3 },
  },
  {
    id: 'cistern',
    name: 'Rain Cistern',
    icon: '💧',
    blurb: 'A dressed-stone cistern in the nook between the shed and the cottage, catching the rain off both roofs for the beds.',
    does: 'Beds sown from now on ripen a quarter sooner.',
    gold: 1500,
    mats: [{ id: 'blk_field', qty: 12 }, { id: 'bar_iron', qty: 4 }, { id: 'plank_oak', qty: 6 }],
    level: 12,
    spot: { x: 3, y: 1 },
  },
  {
    // ML3 Undercroft cuttings: L5 (the Hollow Stair's warden splinters) meets L9 (the croft garden)
    id: 'shadecover',
    name: 'Shade Cover',
    icon: '🍄',
    blurb: 'Ashwood hoops over the garden beds, hung with sacking and a warden splinter at each corner to call the dark in.',
    does: 'The garden beds are shaded: cuttings from the deep Hollow Stair will take in them.',
    gold: 2500,
    mats: [{ id: 'plank_ash', qty: 10 }, { id: 'warden_shard', qty: 4 }],
    level: 25,
    spot: { x: 3, y: 3 },
  },
];
export const UPGRADE: Record<UpgradeId, UpgradeDef> = Object.fromEntries(UPGRADES.map((u) => [u.id, u])) as Record<UpgradeId, UpgradeDef>;
/** Hen Run: eggs come this many times as fast, and the straw holds this many. */
export const HENRUN_RATE = 1.5;
export const HENRUN_CAP = 16;
/** Rain Cistern: a bed sown with it starts this share of the way grown (it ripens that much sooner). */
export const CISTERN_HEAD = 0.25;

/**
 * Decorations: small things the player builds on the croft's decoration spots (DECOR_PADS) for gold and goods (sinks).
 * Each kind brings charm (kinds count once however many stand): friends call more often, passers-by stop at the gate
 * stall more readily. Ids are saved (`HomesteadSave.decor`): add, never rename.
 */
export interface DecorDef {
  id: string;
  name: string;
  icon: string;
  blurb: string;
  gold: number;
  mats: { id: string; qty: number }[];
  charm: number;
  /** What a visitor or a passer-by says about it ({p} the player, {d} its name). */
  lines: string[];
}
export const DECORS: DecorDef[] = [
  {
    id: 'tub',
    name: 'Dawnpetal Tub',
    icon: '🌼',
    blurb: 'Half an old barrel filled with loam and planted thick with dawnpetals.',
    gold: 90,
    mats: [{ id: 'plank_pine', qty: 4 }, { id: 'herb_dawnpetal', qty: 6 }],
    charm: 1,
    lines: ["{p}'s {d} is in full bloom. They all opened when I walked past. I'll take that personally.", 'Someone at Thistledown planted a {d}. Small thing, but the whole yard looks kinder for it.'],
  },
  {
    id: 'warden',
    name: 'Rag Warden',
    icon: '🌾',
    blurb: 'A scarecrow of sacking on a split pole, a crest of hen feathers stuck in its hat.',
    gold: 160,
    mats: [{ id: 'plank_pine', qty: 6 }, { id: 'hide', qty: 3 }, { id: 'hen_feather', qty: 6 }],
    charm: 2,
    lines: ["Nearly said good morning to {p}'s {d}. The feathers in its hat had me fooled.", "The crows give {p}'s croft a wide berth now. That {d} has a look about it."],
  },
  {
    id: 'whirligig',
    name: 'Feather Whirligig',
    icon: '🍃',
    blurb: 'A spinner on a tall pole, its four vanes fletched with hen feathers. It turns at the faintest breeze.',
    gold: 140,
    mats: [{ id: 'plank_pine', qty: 3 }, { id: 'bar_copper', qty: 2 }, { id: 'hen_feather', qty: 8 }],
    charm: 2,
    lines: ["You can tell which way the wind blows from the lane: {p}'s {d} never stops turning.", "Stood watching {p}'s {d} spin for longer than I'd like to admit."],
  },
  {
    id: 'lantern',
    name: 'Waxlight Post',
    icon: '🏮',
    blurb: 'An iron lantern on an oak post, a beeswax candle in it that burns clean all night.',
    gold: 260,
    mats: [{ id: 'plank_oak', qty: 4 }, { id: 'bar_iron', qty: 2 }, { id: 'beeswax', qty: 4 }],
    charm: 2,
    lines: ["{p} keeps a {d} lit at Thistledown. Good to see a light on the lane after dark.", "That {d} at {p}'s croft smells of honey when the candle's lit. Clever."],
  },
  {
    id: 'basin',
    name: 'Wren Basin',
    icon: '🐦',
    blurb: 'A dressed-stone bowl on a pedestal, kept full of rainwater. The wrens queue for it.',
    gold: 320,
    mats: [{ id: 'blk_field', qty: 6 }, { id: 'bar_copper', qty: 1 }],
    charm: 3,
    lines: ["Three wrens in {p}'s {d} at once, splashing like they'd paid for it.", "Stopped by {p}'s {d} for a drink. The birds looked offended."],
  },
];
export const DECOR: Record<string, DecorDef> = Object.fromEntries(DECORS.map((d) => [d.id, d]));
/**
 * The croft's decoration spots (tiles from the fence's top-left corner; walkable ground the visitors keep off). Index =
 * spot id (saved): add only. The last stands outside the fence, beside the gate, where everyone on the lane sees it.
 */
export const DECOR_PADS: { x: number; y: number; name: string }[] = [
  { x: 5, y: 3, name: 'by the cottage door' },
  { x: 3, y: 4, name: 'by the trophy wall' },
  { x: 5, y: 5, name: 'inside the gate' },
  { x: 2, y: 7, name: 'outside the gate' },
];
/** Charm: each point makes friends call this much more often (the realm's coarse visits too) and the stall's passers-by this much likelier to stop. */
export const CHARM_VISIT = 0.07;
export const CHARM_STALL = 0.03;
/** Live: realm seconds between two passers-by looking the decorations over, and how near the gate (tiles) they pass. */
export const ADMIRE_GAP: [number, number] = [70, 160];
export const ADMIRE_REACH = 9;
/** Offline: one passer-by stops to admire per this many world seconds (counted, told on return). */
export const ADMIRE_COARSE_EVERY = 1800;
export const ADMIRE_AWAY = 'While you were away, passers-by on the lane stopped {n} time{s} to admire the croft.';
/** Said (system chat) when a decoration is set up ({d} its name, {where} the spot). */
export const DECOR_PLACED = 'You set up the {d} {where} at Thistledown Croft.';
