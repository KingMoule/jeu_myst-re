import type { Slot } from './items';
import type { MonsterDef } from './monsters';

/**
 * Monster lore (docs/design/monster-lore.md): the numbers of the hunter's notes, and their words. Pure data; the rules are
 * game/beastlore.ts. Ranks and their colour are the gathering lore's (data/lore.ts LORE_RANK_NAMES, LORE_COLOR).
 */

/**
 * Asleep (0) in release A, awake since release B, with the revised rows. An object, so that a test can change them (and must
 * put them back).
 */
export const BEAST_TUNING = {
  /** An adventurer's find is worth telling from a row at this chance or less. 0: nobody tells. */
  hearsay: 0.1,
  /** An elite's rows after the first: their chance times this. 0: today's rule (every row, sure, at twice its most). */
  eliteRow: 3,
};

/** Marks for each rank (index: rank), by how often a kind is met. */
export const BEAST_AT = {
  common: [0, 1, 15, 60, 200],
  /** Kinds with nothing left hidden at Seasoned (`QUICK_STUDY`). */
  quick: [0, 1, 15, 60, 100],
  camp: [0, 1, 8, 30, 100],
  named: [0, 1, 3, 8, 20],
} as const;
/** An elite of the kind, or a camp's leader (a named beast is 1: its scale is its own). */
export const ELITE_MARKS = 5;

/**
 * No row under RARE_ROW and nothing carried, **by release B's tables**: written down, not worked out, so that nobody falls
 * back a rank the day the rows change (a test of B1 holds the list to the rule).
 */
export const QUICK_STUDY: ReadonlySet<string> = new Set([
  'bramblekite', 'boar', 'mossweaver', 'wolf', 'toad',
  'stonebrow_ram', 'reedback_snapper', 'shingle_urchin', 'lampmoth', 'hollin_stag', 'ashrunner',
]);

export const beastAt = (def: MonsterDef): readonly number[] =>
  def.regional ? BEAST_AT.named : def.campOnly ? BEAST_AT.camp : QUICK_STUDY.has(def.id) ? BEAST_AT.quick : BEAST_AT.common;

/** A row under this chance stays dark at Seasoned, with a hint. */
export const RARE_ROW = 0.05;
/** A first drop is news (toast, sound) when it is worth this many of the kind's mean kill, coin and goods. */
export const FANFARE = 2;
/** `carry`: the chance on each paid elite able to hold it, and what each such elite since the last one adds
 *  (`realmElite`: a chunked realm, where one beast in 80 is an elite, not one in 25 or so). */
export const CARRY_ODDS = { elite: [0.01, 0.001], realmElite: [0.01, 0.01], named: [0.03, 0.01] } as const;

/** Practised: how often, in words. */
export const howOften = (chance: number): string => (chance >= 0.4 ? 'often' : chance >= 0.15 ? 'now and then' : chance >= RARE_ROW ? 'seldom' : 'rarely');

/** Seasoned: the odds, in words ("about 1 in 3"); never a percentage. */
export function oddsWords(chance: number): string {
  if (!(chance > 0)) return 'never';
  if (chance >= 0.85) return 'nearly every time';
  if (chance >= 0.6) return 'about 2 in 3';
  if (chance >= 0.45) return 'about 1 in 2';
  if (chance >= 0.37) return 'about 2 in 5';
  const n = 1 / chance;
  return `about 1 in ${n < 15 ? Math.round(n) : Math.round(n / 5) * 5}`;
}

/** The dark gear boxes: what a slot looks like before its piece is known. */
export const SLOT_SHAPE: Record<Slot, string> = { weapon: '⚔', offhand: '🛡', head: '⛑', chest: '🦺', legs: '👖', hands: '🧤', feet: '👢', ring: '💍', amulet: '📿' };

// ------------------------------------------------------------------ words (ticket A5)

/** The Beasts half of the Lore tab: its buttons, the intro (All), what an empty view says and a Seasoned page's last line. */
export const BEAST_TAB = {
  all: 'All',
  started: 'In progress',
  missing: 'Unfound',
  intro: 'Every beast you fell teaches you its kind. What it leaves is written down as you see it fall; the rest stays dark until you know it better. An elite teaches as much as five.',
  emptyStarted: 'No page under way. Fell something you have not met.',
  emptyMissing: 'Nothing dark on the pages you have opened.',
  /** No page at all. */
  emptyNotes: 'Your notes are empty. The first beast you fell opens a page.',
  seasonedAll: 'Nothing on this page is kept from you.',
  seasonedDark: 'What is still dark here, you have not seen fall.',
} as const;

/**
 * How a kind lives, in a line: something the player can go and see, true to game/behaviors.ts (a changed behaviour changes
 * its line), and more than its trick's hint says. The realm's own kinds may have theirs as `MonsterDef.lore` instead.
 */
export const HABITS: Record<string, string> = {
  // the Greenwood
  moss_slime: 'Starts no fights. Once struck, it leaves embers wherever it crawls, so mind the grass behind it.',
  bramblekite: 'Struts about on foot until somebody strikes it. Only then does it remember the wings.',
  boar: 'Minds its own business until struck. It runs only once: when it comes back, it has come to finish.',
  thicket_whelp: 'Fed by bandits, and fond of them. Strike the whelp, and its masters in the camp come too.',
  mossweaver: 'Fell it, and its webs blow away with it. Until then, the bite is worse for anyone standing in silk.',
  wolf: 'Its call carries seven strides and no farther. A wolf caught beyond that is only one wolf.',
  snagroot: 'Sleeps as a stump, and wakes when you brush past. Leave it alone and it goes back to being a stump.',
  bandit: 'About a third of a blow gets past his shield. In the breath after he swings, all of it does.',
  // the Mirefen
  toad: 'Stand well off, and it comes to you underground. Half beaten, it goes down there once more.',
  siltcoil: 'Keeps to wet ground and crawls slowly out of it. When its jaws close on nobody, it gulps silt.',
  lurker: 'Lies so low that only a dim shape shows. Strike the shape, and you spare yourself its best blow.',
  fen_leaper: 'Lands hard. If it lands on nobody, it sits there winded, and blows on it count for more.',
  mud_gulper: 'Half sunk in its wallow, it passes for mud. It lets you come within two strides before it objects.',
  fen_tender: 'Mends every beast in the camp but itself. It has not thought that through.',
  husk: 'Slow enough to walk away from. The trouble is that they walk together.',
  // the Ashen Reach
  imp: 'Stops five strides short of you and spits. It has no wish to learn what you are holding.',
  kindlehound: 'Bites, then dashes clean past you. That is no retreat: look at the ground under your feet.',
  ember_skulk: 'The quickest thing in its camp, and the only one to leave it when hurt. Give it a moment.',
  slagheaver: 'Out in the hills it lives alone, with open ground all round. It likes a clear throw.',
  cinder_mole: 'Never stays under for two breaths together. Watch the ground beside you, not the hole it left.',
  sootshell: 'No walker in the Reach is slower. Its smoke thins the moment it falls, so there is no rush.',
  golem: 'Sits half buried and as still as a wall. Walk away, and it plods home and sits down again.',
  raider: 'Sees you from farther off than the golems do, and comes more than halfway to meet you.',
  // the Whitewold
  wraith: 'Has six mendings in it and no more. Count them, if you have that kind of patience.',
  hoarwisp: 'For a breath after it bursts, neither half moves. Left with nobody to fight, both melt away.',
  troll: 'A slow walker and a long jumper. Standing seven strides away is not standing clear.',
  stalker: 'White on white, and then it is not. Nothing else in the Whitewold runs as fast.',
  drift_lurker: 'Digs into the snow around its lair. Only the opening blow is a bad one, so mind that one.',
  snowheaver: 'Holds quite still from the lift to the throw, and for a moment after. Use the moment.',
  rime_bulwark: 'Watches only whoever it is fighting. Bring a friend, and one of you will have its back.',
  // the realm's own (the others: MonsterDef.lore)
  stonebrow_ram: 'Backs up a few steps if you stand too close. It likes a proper run at things.',
  wat_coppersmile: 'Two calls for help a fight, and that is his lot. After those, the smile is all he has left.',
  shingle_urchin: 'Looses its spines four ways at once. Every third time, it turns and fills the gaps as well.',
  old_clatterjack: 'Every third wave he sends out comes back the other way, and the dry side changes with it.',
  hollin_stag: 'Lowers its head and then stands stock still. There is time to walk round to the quiet end.',
  hackthorn: 'Fights on with his thorns up, three breaths at a time. An arrow does not mind thorns.',
  reedback_snapper: 'The shell creaks one blow before it shuts. After that you are knocking on a door.',
  gristlejaw: 'Under the water nothing can touch him. Every third time he goes down, the ripples run wider.',
};

/** What a dark box says at Seasoned, by good or unique: never a word of its name. True on every beast that may leave it. */
export const DROP_HINTS: Record<string, string> = {
  // hides, feathers, what it was made of
  hide: 'Take it off with care, and a tanner will thank you.',
  kite_pinion: 'Made for the air, and it has not given up on the idea.',
  weaver_silk: 'Spun, not sewn, and sticky until somebody boils it.',
  coil_skin: 'Last season\'s coat, banded olive and yellow. It still grips.',
  soot_scute: 'A plate off its own back, with the chimney still in it.',
  essence: 'A faint glow, left where something stopped. It has no business still shining.',
  cinder: 'Carry this in a tin, not in a pocket. Nobody has told it the fire is out.',
  frost_shard: 'Set it by the hearth and come back tomorrow. It will not have changed.',
  mote_bright: 'One speck of light, with opinions. It hums when you close your hand on it.',
  // small game
  trap_quill: 'Somebody small and prickly left these behind in a hurry.',
  trap_mirevole: 'Lean, dark and smelling of peat. It had whiskers once.',
  trap_emberpelt: 'Soft, red and still warm. It belonged to something sly.',
  trap_rimedown: 'Let go of it and it drifts upward. It used to keep a hoot warm.',
  // plants and seeds
  herb_dawnpetal: 'The first flower anybody learns to pick. Two of them make a tonic.',
  herb_mirewort: 'Bitter as a bad neighbour, and it drinks the damp out of the air.',
  herb_emberthistle: 'Pick it with gloves on, or pick it only once. The prickles glow.',
  herb_rimebell: 'Small, blue and in flower. It rings when the wind is cold enough.',
  seed_hearthroot: 'Not much to look at. Push them into a tilled row and look again later.',
  seed_moonbarley: 'Grain kept back for sowing, as pale as what hangs over the field at night.',
  seed_cinderpepper: 'Sow these well away from anything you would like to eat in peace.',
  crop_cinderpepper: 'Red, small and sorry for nobody. Keep your fingers out of your eyes.',
  log_pine: 'Sap on your hands for the rest of the day, and a good smell on the fire.',
  log_oak: 'Slow to grow and heavy to carry. A joiner would look at it twice.',
  log_iron: 'It was swinging this. Better axes than yours have gone blunt on it.',
  // stone and metal
  st_fieldstone: 'Chips of whatever it last ran into. That is still standing.',
  ore_copper: 'Green at the edges, orange at heart. Every smith began with it.',
  ore_iron: 'Heavy, and streaked with rust that it came by honestly.',
  ore_cobalt: 'Blue as evening. Hold it to your ear, and it hums.',
  ore_star: 'It fell a very long way to get here, and kept its shine.',
  bar_iron: 'Somebody had been to the forge already. They were on the way home with this.',
  bar_cobalt: 'Squared, blue and cold. By now it was meant to be a blade.',
  bar_star: 'What fell from the sky, after a smith had a word with it.',
  // fish, suppers and what was in the pockets
  fish_minnow: 'Barely a mouthful, and something got to it before you did.',
  fish_trout: 'Speckled, slippery and quite fresh, considering.',
  fish_pike: 'Swallowed whole, and it went down biting.',
  fish_glow: 'Dinner, and the only lamp for miles.',
  food_minnow: 'Somebody\'s lunch, on a stick, hardly touched.',
  food_pike: 'Supper, with the lid still on. What is in there used to bite.',
  pot_heal_3: 'Red, stoppered and saved for a bad day. This was the day.',
  leather_barktan: 'The soaking and scraping are done. It smells of the woods, mostly.',
  leather_smoke: 'Hung over ashwood until it gave in. It never quite cooled down.',
  snare_braided: 'Cord and a stake, knotted by someone who liked supper to come to him.',
  // the uniques a kind may carry
  u_old_wren: 'Their owner never hurried a root. The fingers still know how it is done.',
  u_hearthstride: 'Whoever laced these up was late for supper, and ran.',
  u_grieving_lantern: 'A small flame on a chain. It leans toward whatever has just died.',
  u_mournspike: 'Forged for a funeral, and it has been keeping time since.',
  u_bramblecoat: 'Someone wore it into the briars, and the briars kept it.',
  u_pale_sliver: 'Cold light, bent to fit a finger. It shines on those who are nearly gone.',
  u_whisperwillow: 'Strung so softly that each arrow seems to have another behind it.',
  u_undertooth: 'Drawn from a mouth that waits under the water, and it still means to close.',
  u_cairnward: 'Stone upon stone, borne on the arm by somebody who would not fall.',
  u_tallow_crown: 'He ruled by candlelight until it ran down over his ears. The gold stayed put.',
};

/**
 * An adventurer tells of a find on a beast. Slots: {item}, {mob}. Never a count, never "ever": nothing counts it. No "a"
 * before a slot (Ash Golem), and no "it" for the item, which may be plural (Thistlehog Quills).
 */
export const BEAST_LINES: string[] = [
  '{item}, off that {mob}. I nearly walked right past.',
  'Turn your {mob} over before you leave. Mine had {item}.',
  'The {mob} was carrying {item}. I have decided not to ask.',
  'Check under the {mob}, people. {item}, just lying there.',
  'My {mob} came with {item}. I call that manners.',
  'Didn\'t expect much from that {mob}. Got {item}.',
  'Worth the trouble: {item}, courtesy of the {mob}.',
  'I was only passing. The {mob} disagreed, and now I have {item}.',
  'Writing this down before I forget: {mob}, {item}.',
  'Good news, the {mob} is dead. Better news, {item}.',
  'If anyone asks where I got {item}, it was the {mob}. Honest.',
  'Look what the {mob} left me: {item}.',
];

/**
 * What each kind shed before v0.229.0 gave it goods of its own (kind:goods): an older save's kills say nothing of the newer rows, so
 * `adoptBeasts` credits these alone. Frozen; a kind that is not here has the rows it always had.
 */
export const SHED_BEFORE: ReadonlyMap<string, readonly string[]> = new Map(
  `
  moss_slime:essence boar:hide wolf:hide bandit:hide thicket_whelp:hide bramblekite:kite_pinion mossweaver:weaver_silk
  snagroot:log_pine,log_oak toad:hide lurker:essence husk:essence mud_gulper:hide,essence fen_leaper:essence siltcoil:coil_skin,essence
  fen_tender:essence imp:cinder golem:cinder raider:cinder ember_skulk:cinder kindlehound:cinder slagheaver:cinder sootshell:soot_scute,cinder
  cinder_mole:cinder,hide wraith:frost_shard troll:frost_shard stalker:frost_shard,hide drift_lurker:frost_shard,hide
  snowheaver:frost_shard,hide hoarwisp:frost_shard rime_bulwark:frost_shard stonebrow_ram:hide shingle_urchin:fish_minnow,essence
  hollin_stag:hide,essence reedback_snapper:fish_minnow,hide lampmoth:essence,weaver_silk ashrunner:cinder,hide`
    .trim()
    .split(/\s+/)
    .map((x) => x.split(':'))
    .map(([kind, goods]) => [kind, goods.split(',')]),
);
