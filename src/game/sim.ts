import { plural } from '../data/caravans';
import { AIM_WEAR, LATE_IDS } from '../data/aims';
import { BOOK_SHOP, BOOK_TALISMANS, ITEM, PATTERNS, type BookRow } from '../data/itembook';
import { SEEDPOT_CROPS } from '../data/kiln';
import { KILN_MORE, KILN_OPEN } from '../data/kilnopen';
import { agentAim, aimsAt, gearAim, gearHeld, GEAR_SKILLS, type Catch as Haul } from './aims';
import { agentFinds, agentPart, agentSpoils, bookSaid, farParts, ofCrew } from './bookdrops';
import { BOOK_DISHES, BOOK_HUNT_TONICS, bookBids, bookMind, bookWants, forget, notAsked, rowMemo, shutHere } from './bookfolk';
import { makePattern, patternPiece, patternValue } from './bookgear';
import { AIM_ROWS, aimBids, aimRow, aimWants, moreWants, OUTING_DISHES, wareFirst, wareOf, wareReady, wareRow, wareWants } from './kilnfolk';
import { STONE_IDS, STONE_TIERS, type StoneTier } from '../data/stonewright';
import { agentFit, agentLay, benefactorTick, benefactorWork, catchMul, regrowMul, roadMul, tierCatchMul } from './works';
import { BENEFACTOR_BANK, BENEFACTOR_CHANCE, BENEFACTOR_GOLD, WORKS } from '../data/works';
import { SEASONS } from '../data/seasons';
import { agentAttunePicks, agentGatherSet, applyAttuneSet, attuneSetHitMul, gatherTuning, nextTierFind } from './attune';
import { RNG, hash2 } from '../core/rng';
import { ELITE_CHANCE, ELITE_KILL_LINES, ELITE_LOOT, ELITE_MIN_LEVEL } from '../data/elites';
import { bindIds, dist } from '../core/util';
import { BASE, EVASION_CAP, MAT, MATERIALS, NODE_DEF, NODE_DEFS, RARITY_COLORS, RARITY_NAMES, type BuffStat, type GatherNodeDef, type Item, type Slot } from '../data/items';
import { CHAT, PERSONALITIES, WAREUSED, makeName, type Personality } from '../data/names';
import { FAR_DROP, FAR_LEVEL } from '../data/chattalk';
import { pickChatLine, type AnswerTone, type DeedCause, type PartyDeedCause, type PlayerCause, type PlayerTone } from '../data/chatbank';
import { bountyCall, bountyCoarse, holdBounty } from './questboard';
import { Chatter, HEARING, fillLine, goodsName, wareSaid } from './chatter';
import { BUY_BARGAIN, ChatDirector, ChatPace, PLAYER_QUIET, PLAYER_SIGHT, Prio, TRADE_DONE, type Exchange } from './chatdirector';
import { MONSTER, MONSTERS, NESTS, RIFT_BOSSES, ZONES, monsterStats, nestShare, type DropRow, type MonsterDef } from '../data/monsters';
import { BEAST_TUNING } from '../data/beastlore';
import { RECIPE, RECIPES, craftedIlvl, type Recipe } from '../data/recipes';
import { MAX_LEVEL, SKILLS, SKILL_BY_ID, levelForXp, xpForLevel, type SkillId } from '../data/skills';
import type { Act, FolkLink } from './realm/folkkit';
import type { BandLink } from './realm/bandkit';
import type { OwedKind } from './townkit';
import { CLOSED_TALK } from '../data/realmclosed';
import type { ChatMsg, Game, Monster, Ref } from './game';
import { itemPower, itemValue, makeItem, randomDrop, tierForIlvl, vendorPrice } from './loot';
import { itemColor, itemRarityName, rollSpecialDrop, type SpecialSource } from './sets';
import { avgPrice, placements, bestAsk, bestBid, bookDepth, buyListing, expireOrders, listItem, ordersBy, placeOrder, priceView, takeOrder, takeOrders } from './market';
import { restoreRiftBoss } from './shares';
import { applyTonics, computeStats, emptyXp, totalLevel, type AgentState, type Listing, type MarketState, type Stats } from './state';
import { TOWN_X, TOWN_Y, type GatherNode, type Station } from './world';
import { homeOrders, homeUses, homeVisit, shelfWants, type HomeWork } from './homes';
import { DEATH_WEAR, HIT_WEAR, KILL_WEAR, KIT_IDS, agentRepair, applyKit, kitFor, kitValue, ledgerKit, durability, isBroken, lowestDurFrac, maxDurability, wearAll, wearItem, wearRandom } from './repair';
import { agentKnowsRecipe, agentsTakeContracts, tickContracts } from './contracts';
import { needsTick } from './needs';
import { NEED_GATHER_PULL, lastWantNeed, needGatherWant } from './needgather';
import { rolesCaughtUp } from './quests';
import { RIDDLE_REF, noticesCatchUp, riddleWalkAct } from './notices';
import { whisperReply, whisperGossip } from './profile';
import { Parties } from './parties';
import { Guilds } from './guilds';
import { actorOf, charOf, isPlayerRef, refOf } from './actor';
import { tellSeller } from './mail';
import { affinity, Bonds, bondsEdited, dropDeadGoal, FRIEND, GRUDGE, fadeBonds } from './bonds';
import { Ties } from './ties';
import { SIGILS, agentSigilWants, delveCoarse, sigilCarveRecipe, sigilCarvedNews, sigilCarverNeeds, withOverworld } from './dungeon';
import { agentDisenchant, agentEnchant, agentWouldDisenchant } from './enchanting';
import { worldBossCall, worldBossCoarse } from './worldboss';
import { caravanCall, caravanCoarse } from './caravans';
import { raidCall, raidCoarse, raidedWarren, warrenScarce } from './raids';
import { CAMP_REF, campCall, campCoarse, flankSpot } from './camps';
import { SIDESTEP_WITS, SPLIT_GEAR, aloft, holdOff, moveMul, rootRadius, sidestep, type Catch } from './behaviors';
import { wildGoal, wildHold, wildLeave } from './wildbeasts';
import { huntersTick, riftRally } from './hunters';
import type { MadeTrade } from './tradewhy';
import { startTrip, travelCoarse, travelTick } from './travel';
import { PLACE_REF, placeVisitAct, placesCoarse, placesSimTick } from './places';
import { HAUL_REF, haulAct, haulCoarse, haulSimTick } from './haulers';
import { OUTPOST_REF, outpostCoarse, outpostHaunts, outpostSimTick, outpostTrade, outpostTradeAct, outpostVisitAct } from './outpost';
import { HOME_REF, homeVisitAct, homesteadCoarse, homesteadSimTick } from './homestead';
import { ROADCAMP_REF, roadCampAct, roadCampCoarse, roadCampTick } from './roadcamps';
import { CROFTWALK_REF, ROUND, croftWalkAct, croftWalkCoarse, growerRound, saveSeed, seedKeep, sowSaved } from './croftguests';
import { RUMOUR_REF, rumourAct } from './camptales';
import { BAIT, TRAP_TIER } from '../data/trapping';
import { agentOffer, currentSeason, festivalCoarse, seasonBrew, seasonCoarse, seasonRewardMul, seasonSkill, seasonSkillWeight, seasonTonicWant, seasonalGather } from './seasons';
import { WB_TROPHY } from '../data/worldbosses';
import { COLLECTOR_SHARE, CURIO_IDS, isCurio } from '../data/lore';
import { agentFieldFind, agentHarvest, cropLore, curioWants, warrenLore } from './lore';
import { STAIR_STEW, STAIR_TONIC, UNDERCROFT_IDS, cuttingWants, raiseCutting, savesForStair, tonicGlut } from './cuttings';
import { agentPickCrop, agentTendYield, bestCropFor } from './farming';
import { CROPS } from '../data/crops';
import { agentFillGranary, agentGranaryWant, ensureGranary, tickGranary } from './granary';
import { agentKitWant, agentTrapLine, agentTrapYield, bestTrapTierFor } from './trapping';
import { RECARVE_TROPHIES, makeTalisman, recarve, recarveBlock, recarveCost, talismanOf, virtueLabel } from './talismanry';
import { ELITE_FANG, FANG_CHANCE, HORN_DROP } from '../data/talismans';
import { grainLabel, leatherOf, makeLeather } from './leatherwork';
import { Merchants } from './merchants';
import { RUIN_REF, VIGIL_REF, relicWant, ruinWalkAct, ruinWalkCall } from './ruinwalks';
import { seenOnRoad } from './roundseen';
import { GATHER_REF, gatheringAct, gatheringCall, gatheringRecipe, gatheringWants, isGatheringGift, tickGatherings } from './gatherings';
import { RAISE_REF, raisingAct, raisingCall, raisingTick } from './raising';
import { seasonGive, seasonWorkTick, seasonXp } from './seasonwork';
import { GLUT_GEAR, vendorTake } from './vendorglut';
import { teleAgentCraft, teleAgentDeath, teleAgentKill, teleAgentXp, teleCaughtUp } from './telemetry';
import { AgentGrid } from './agentgrid';
import { spoilsWeight, scaleChance, type Got } from './shares';
import { SessionWheel } from './sessionwheel';

const TUNICS = ['#8b2e2e', '#2e5a8b', '#2e8b57', '#8b7a2e', '#5a2e8b', '#8b4a2e', '#2e7a8b', '#444444', '#b0b0b0', '#7a2e5a', '#c26a1b', '#1b6ac2'];
const HAIR = ['#2b1d0e', '#6b4423', '#c9a15a', '#e8e0c8', '#8b2e1b', '#222', '#555', '#a0522d'];
const SKIN = ['#f1c6a5', '#e0ac85', '#c68863', '#8d5a3b', '#5c3a24', '#f5d5b8'];

const FOODS = ['food_minnow', 'food_trout', 'food_pike', 'food_glow'];
/** Every gathering skill (data-driven: new gathering skills join automatically). */
// cultivation is tended on the Tilled Field (doFarm) and trapping is done at warrens (doTrap), not from nodes
export const GATHER_SKILLS: SkillId[] = SKILLS.filter((s) => s.kind === 'gathering' && s.id !== 'cultivation' && s.id !== 'trapping').map((s) => s.id);
/**
 * Stonewright: a few gatherers and crafters keep a small mason's interest (a fixed hash of their id, no rng drawn, so
 * old saves get theirs too), and anyone who has grown into the craft keeps it. They now and then cut stone at the crags
 * instead of their usual nodes; craftOnce dresses it into blocks and hones, and the bag sale puts the rest on the book.
 */
export const MASON_SKILLS: SkillId[] = [...GATHER_SKILLS, 'stonewright'];
export function isMason(a: AgentState): boolean {
  if (levelForXp(a.xp.stonewright ?? 0) >= 10) return true;
  if (a.personality !== 'gatherer' && a.personality !== 'crafter') return false;
  let h = 2166136261;
  for (let i = 0; i < a.id.length; i++) h = Math.imul(h ^ a.id.charCodeAt(i), 16777619);
  return (h >>> 0) % 4 === 1;
}
/** ML2: a kit is used in the field below this share of a piece's max (live), or below this on an offline step. */
const KIT_LIVE_BELOW = 0.5;
const KIT_COARSE_BELOW = 0.6;
/** R2-live: adventurers with a body mend at the smith's as they come into town, whatever is under the first; out of it only under the second. */
export const MEND_AT = 0.75;
const MEND_NET = 0.35;
/** A kit is worth using when its mending saves at least this share of its price in smith's gold (the walk is saved too). */
const KIT_WALK = 0.7;
/** The hones adventurers carry, best first. */
const HONES: string[] = MATERIALS.filter((m) => m.edge).sort((x, y) => y.edge!.value - x.edge!.value).map((m) => m.id);
/** Stonewright 2: the stone tier of each block (masonDressed). */
const STONE_BY_BLOCK = new Map<string, StoneTier>(STONE_TIERS.map((t) => [t.block, t]));
/** ML4: the planks and bars some work takes as fittings (fitterMade). */
const FITTING_MATS = new Set<string>(WORKS.flatMap((w) => (w.fitting ? [w.fitting.mat] : [])));
/** A mason's pull toward the crags, against their other gathering skills' (1 + level) weights. */
const MASON_PULL = 6;
/** Patterns' pieces the board holds beside the rest. */
const PATTERN_ROOM = 60;
const PATTERN_NAMES: ReadonlySet<string> = new Set([...PATTERNS, ...BOOK_TALISMANS].map((p) => p.name));
const BOOK_KITS = KIT_IDS.filter((id) => ITEM[id]);
/** Everything that heals when consumed, weakest first (food and draughts). */
const HEALS: string[] = MATERIALS.filter((m) => m.heal).sort((x, y) => x.heal! - y.heal!).map((m) => m.id);
const HEAL_POTIONS = ['pot_heal_1', 'pot_heal_2', 'pot_heal_3', 'pot_heal_4'];
/** Tonics agents like to drink before a task, by task kind. */
const TONIC_USE: Record<'fight' | 'gather', BuffStat[]> = { fight: ['dmgPct', 'armorPct', 'xpGain', 'ward', 'regen'], gather: ['gatherSpeed', 'xpGain'] };
/** Perf 4b: the tonics (materials with a buff), and those a gatherer drinks on the job (see abstractAct). */
const TONIC_MATS = new Set(Object.keys(MAT).filter((k) => MAT[k].buff));
const GATHER_TONICS = new Set([...TONIC_MATS].filter((k) => TONIC_USE.gather.includes(MAT[k].buff!.stat)));
/** The tonics a deep delver drinks on an ordinary hunt: the Undercroft tonic waits for the Stair (cuttings.ts). */
const HUNT_TONICS = new Set([...TONIC_MATS].filter((k) => k !== STAIR_TONIC));
/** The first material in the bag's key order that it holds and `set` names (Object.keys(bag).find, without a closure). */
function firstHeld(bag: Record<string, number>, set: Set<string>): string | undefined {
  const ks = Object.keys(bag);
  for (let i = 0; i < ks.length; i++) if (bag[ks[i]] > 0 && set.has(ks[i])) return ks[i];
  return undefined;
}

export interface Runtime {
  path: [number, number][];
  timer: number;
  think: number;
  target: Monster | null;
  /** The foe no way was found to, and until when none is looked for again. */
  noWay?: { m: Monster; until: number };
  node: GatherNode | null;
  stats: Stats;
  crafting: Recipe | null;
  craftLeft: number;
  /** A rare critter good pinned to the current trap line for luck (doTrap). */
  charm?: boolean;
  /** World time when a drunk tonic wears off (stats are recomputed then). */
  tonicUntil?: number;
  /** Active combat attunements (refreshed on restat). */
  attune?: Set<string>;
  /** Active gathering attunements, keyed by the gathering XP they were computed from. */
  gattune?: { key: number; set: Set<string> };
  /** Needs follow-up: the node a gather task was sent out for (their own inputs Need, needgather.ts); runtime only. */
  gatherFor?: GatherNodeDef | null;
  /** The Need that gather task is for (its id: one chat line per Need). */
  gatherNeed?: number;
  /** What they take at the node in hand (`Sim.haul`). */
  haul?: { def: GatherNodeDef; xp: number; errand: boolean; geared: number; what: Haul };
}

const lv = (a: AgentState, s: SkillId) => levelForXp(a.xp[s]);
/**
 * Perf 3f: is `x` inside level `l`'s xp band, where levelForXp(x) is exactly `l`? (The table rises strictly, the top
 * level has no ceiling; anything else, NaN included, answers false and takes the full search.)
 */
export const inLevelBand = (x: number, l: number) => x >= xpForLevel(l) && (l >= MAX_LEVEL || x < xpForLevel(l + 1));

/** Vendor floor price for a material (what the General Goods store pays). */
/** Perf 3d: a recipe's inputs at base value (recipes are static data). */
const RECIPE_BASE = new WeakMap<Recipe, number>();
function recipeBase(r: Recipe): number {
  let v = RECIPE_BASE.get(r);
  if (v === undefined) RECIPE_BASE.set(r, (v = r.inputs.reduce((s, i) => s + i.qty * MAT[i.id].baseValue, 0)));
  return v;
}
/** Seasonal finds and tonics (see tradeAtPost). */
const SEASONAL_GOODS = new Set(SEASONS.flatMap((d) => [d.mat, d.tonic]));
// (a curio's floor is what the collector at General Goods pays for it: nobody hands one over the counter for less)
const floorOf = (mat: string) => Math.max(1, isCurio(mat) ? Math.round(MAT[mat].baseValue * COLLECTOR_SHARE) : Math.floor(MAT[mat].baseValue * 0.35));
/** Perf 3e: worked out once per material (a sale asks several times); an unknown id goes the long way (and throws). */
const FLOOR = new Map(MATERIALS.map((m) => [m.id, floorOf(m.id)]));
export const vendorFloor = (mat: string) => FLOOR.get(mat) ?? floorOf(mat);
/** clampBelief's bounds per material, in MATERIALS order (perf 3: the belief drift visits every material). */
const BELIEF_LO = MATERIALS.map((m) => vendorFloor(m.id) * 0.95);
const BELIEF_HI = MATERIALS.map((m) => m.baseValue * 3);
/** Each material's position in MATERIALS, the one MAT resolves its id to (the last, should an id repeat). */
const MAT_INDEX = new Map(MATERIALS.map((m, i) => [m.id, i]));
/** Beliefs stay between the vendor floor and a sane ceiling. */
const clampBelief = (mat: string, v: number) => {
  // perf 3e: the precomputed bounds (one lookup; every trade moves two beliefs)
  const i = MAT_INDEX.get(mat);
  if (i === undefined) return Number.isFinite(v) ? Math.min(MAT[mat].baseValue * 3, Math.max(vendorFloor(mat) * 0.95, v)) : MAT[mat].baseValue;
  return Number.isFinite(v) ? Math.min(BELIEF_HI[i], Math.max(BELIEF_LO[i], v)) : MATERIALS[i].baseValue;
};
/** The belief drift's material list and which of them also heed the best bid (perf 3c: see market priceView). */
const MAT_IDS = MATERIALS.map((m) => m.id);
/**
 * Materials the sim's random picks and starting-belief rolls range over. Goods adventurers never come by (the
 * old-realm ruins' relic and what is brewed from it, ruins.ts) stay out, so adding them leaves every realm's sim streams as they were.
 */
// (Gathering 2's curios too: they come from harvests on their own stream, and only collectors bid for them, lore.ts)
// (Homestead 3's honey, wax and honeycake too: only the player's croft hive makes them, homestead.ts; Homestead 5's
// feathers and the draught steeped from them likewise come only from the croft's coop)
const NO_ROLL = new Set(['ruin_relic', 'pot_graven', ...CURIO_IDS, 'honeycomb', 'beeswax', 'food_honeycake', 'croft_egg', 'food_hearthbake', 'hen_feather', 'pot_featherlight', ...STONE_IDS, ...LATE_IDS]);
const ROLL_MATS = MATERIALS.filter((m) => !NO_ROLL.has(m.id));
/** A house's goods are spoken of from this many. */
const HOUSE_TELL = 5;
/** The realm hears of a house that became something more, wherever its owner is: at most one in so long (seconds). */
const HOUSE_NEWS = 1200;
/** Perf 4c: at most this many crafts of one material recipe per pick in the offline crafting loop. */
export const CRAFT_BATCH = 4;
/** How many times running the bag holds `rcp`'s inputs (1 when the recipe makes one of its own inputs). */
export function batchRoom(bag: Record<string, number>, rcp: Recipe): number {
  let k = Infinity;
  for (const i of rcp.inputs) {
    if (rcp.outMat && i.id === rcp.outMat.id) return 1;
    k = Math.min(k, Math.floor((bag[i.id] ?? 0) / i.qty));
  }
  return Math.max(1, k === Infinity ? 1 : k);
}

/** Inputs nobody can stock for (craftInputWants skips their recipes): NO_ROLL, but the masons' stone and the kiln's and the aims' goods are bought and sold. */
const NO_STOCK = new Set([...NO_ROLL].filter((id) => !STONE_IDS.includes(id) && !LATE_IDS.includes(id)));
/**
 * Goods a new adventurer starts with no rolled opinion of (believed at base value, the market's drift soon moves it):
 * the above, and what came after (Monsters 6's pinions, silk and salve; Talismanry 2's fang and horn; Monsters 7's skin and
 * scute), so the realm's starting rolls stay as they were.
 */
// (ML2's mending kits too: added after the realm began, they start at base value and draw nothing)
const NO_START_ROLL = new Set([...NO_ROLL, 'kite_pinion', 'weaver_silk', 'pot_webmend', 'champion_fang', 'tyrant_horn', 'coil_skin', 'soot_scute', ...KIT_IDS, ...UNDERCROFT_IDS]);
const MAT_SEASONAL = MATERIALS.map((m) => SEASONAL_GOODS.has(m.id));
/**
 * Every belief drifts a tenth of the way toward its market target (tradeAtPost). clampBelief is inlined with its bounds
 * precomputed (same result); perf 3e: a value that comes out the same (often one pinned at a bound) is not stored
 * again, sparing a hash-table write.
 */
function driftBeliefs(b: Record<string, number>, target: Float64Array) {
  for (let i = 0; i < MAT_IDS.length; i++) {
    const id = MAT_IDS[i];
    const old = b[id];
    const v = old * 0.9 + target[i] * 0.1;
    const nv = Number.isFinite(v) ? Math.min(BELIEF_HI[i], Math.max(BELIEF_LO[i], v)) : MATERIALS[i].baseValue;
    if (nv !== old) b[id] = nv;
  }
}
/** Seconds in the commons rows for each seedpot an adventurer sets there. */
const POT_SECS = 300;
/** The skills recipes use, and the patron-taught recipes (perf 3c: see knownRecipes). */
const RECIPE_SKILLS = [...new Set(RECIPES.map((r) => r.skill))];
const PATRON_RECIPES = RECIPES.filter((r) => r.patron);
/** Cooking recipes that turn crops into a dish (see lossDish). */
const CROP_DISHES = new Set(RECIPES.filter((r) => r.skill === 'cooking' && r.outMat && r.inputs.some((i) => CROPS.some((c) => c.id === i.id))));
/**
 * Per adventurer: the recipes their levels and patron standing allow, with the levels and standings it was built from
 * (`key`), each crafting level's xp band [lo, hi), `order` (the positions of `sorted` in `list`) and `check`, which of
 * pickRecipe's market checks apply to each listed recipe (CHECK_BAIT, CHECK_DISH, CHECK_TONIC).
 */
export interface KnownRecipes {
  key: number[];
  lo: number[];
  hi: number[];
  list: Recipe[];
  sorted: Recipe[];
  order: number[];
  check: Uint8Array;
  /** Perf 3f: positions in `list` of the gathering gift recipes (see isGatheringGift), and of the season's brew `sbFor`. */
  gifts: number[];
  sbFor?: Recipe;
  sbAt: number;
  /**
   * Perf 3f: the distinct input materials of the listed recipes (`mats`), and each listed recipe's inputs as positions
   * in it with their quantities (recipe i's are `inMat` / `inQty` from `inStart[i]` to `inStart[i + 1]`): a pick
   * reads each material from the bag once.
   */
  mats: string[];
  inStart: Int32Array;
  inMat: Int32Array;
  inQty: Float64Array;
  /** Gathering 3 (perf): each of `mats`' position in it (see pickRecipe's `again`). */
  matAt: Map<string, number>;
}
const knownCache = new WeakMap<AgentState, KnownRecipes>();
/** The last adventurer asked about and their entry (perf 3e: the offline crafting loop asks for one many times running). */
let lastKnownAgent: AgentState | undefined;
let lastKnown: KnownRecipes | undefined;
/** pickRecipe's checks a recipe needs: baitGlut (it makes bait), lossDish (a crop dish) and tonicGlut (the Undercroft tonic); the others pass all. */
const CHECK_BAIT = 1;
const CHECK_DISH = 2;
const CHECK_TONIC = 4;
/** pickRecipe's pass marks, by position in the known list (perf 3e: no closure, filter or sort per pick). */
let recipePass = new Uint8Array(RECIPES.length);
/** pickRecipe's bag quantities of the known recipes' input materials (perf 3f). */
let bagHas = new Float64Array(64);
/**
 * Gathering 3 (perf): whose bag `bagHas` was last read for (the adventurer and their known list), and the material recipe
 * they crafted since, if that is all that happened (the offline crafting loop: see pickRecipe's `again`).
 */
let bagHasOf: AgentState | undefined;
let bagHasK: KnownRecipes | undefined;
let craftedSince: Recipe | null = null;
/**
 * Perf 3e: an empty record kept by V8 as a hash table (see rebuildBeliefs). tradeAtPost's needs and price limits get a
 * different mix of material keys on every visit; an ordinary `{}` walks a new hidden-class transition for each key
 * (about twice as slow). Same keys, values and insertion order as `{}`.
 */
function hashRecord(): Record<string, number> {
  const o: Record<string, number> = { __: 0 };
  delete o.__;
  return o;
}
/**
 * Perf 3e: the board's listings older than an hour by seller, for one market instant (tradeAtPost's clean-up scanned
 * the whole board on every visit). Within an instant a stale listing can only leave the board and anything listed is
 * new, so one scan serves every visit, in board order; a visit re-checks that each is still listed.
 */
const staleBoard = new WeakMap<MarketState, { now: number; listings: Listing[]; by: Map<string, Listing[]> }>();
function staleListings(m: MarketState, now: number, seller: string): Listing[] | undefined {
  let c = staleBoard.get(m);
  if (!c || c.now !== now || c.listings !== m.listings) {
    const by = new Map<string, Listing[]>();
    for (const l of m.listings) {
      if (!(now - l.created > 3600)) continue;
      const x = by.get(l.seller);
      if (x) x.push(l);
      else by.set(l.seller, [l]);
    }
    staleBoard.set(m, (c = { now, listings: m.listings, by }));
  }
  return c.by.get(seller);
}
/**
 * Perf 3d: what gear shopping needs from a listed item, worked out once per listing (a listed item is not changed
 * while it sits on the market; relisting makes a new listing). Not saved.
 */
type ListingFacts = { item: Item; slot: Slot; si: number; minLvl: number; broken: boolean; power: number; wear: number };
const listingCache = new WeakMap<Listing, ListingFacts>();
function listingFacts(l: Listing): ListingFacts {
  let c = listingCache.get(l);
  if (!c || c.item !== l.item) {
    const it = l.item;
    const slot = BASE[it.base].slot;
    c = { item: it, slot, si: slotIndex(slot), minLvl: Math.max(1, it.ilvl - 4), broken: isBroken(it), power: itemPower(it), wear: 0.6 + 0.4 * (durability(it) / maxDurability(it)) };
    listingCache.set(l, c);
  }
  return c;
}
/**
 * Perf 3f: gear shopping's "power of what they wear" per slot, by slot number (`slotIndex`), valid for the visit whose
 * stamp it carries (no Map per visit).
 */
const SLOT_INDEX = new Map<string, number>();
function slotIndex(s: string): number {
  let i = SLOT_INDEX.get(s);
  if (i === undefined) SLOT_INDEX.set(s, (i = SLOT_INDEX.size));
  if (i >= wornPow.length) {
    const n = wornPow.length * 2;
    const p = new Float64Array(n);
    const st = new Uint32Array(n);
    p.set(wornPow);
    st.set(wornStamp);
    wornPow = p;
    wornStamp = st;
  }
  return i;
}
let wornPow = new Float64Array(16);
let wornStamp = new Uint32Array(16);
let wornVisit = 0;
/**
 * Perf 3f: gear shopping's view of the board by position, in flat arrays (every shopper walks the whole board; reading
 * the listing and its facts object at each position was the bulk of tradeAtPost's own time). A position is filled again
 * whenever it holds another listing than it was filled from. Listings are never changed in place (another price or item
 * is another listing, see Listing), so a position's seller, price and facts stay those of its listing. Sellers are
 * numbered (`sellerNum`: equal numbers for equal ids) so the "not their own" test compares numbers.
 */
const board = {
  at: [] as (Listing | undefined)[],
  slot: [] as Slot[],
  seller: new Int32Array(0),
  price: new Float64Array(0),
  minLvl: new Float64Array(0),
  broken: new Uint8Array(0),
  power: new Float64Array(0),
  wear: new Float64Array(0),
  si: new Int32Array(0),
};
const SELLER_NUM = new Map<string, number>();
function sellerNum(id: string): number {
  let n = SELLER_NUM.get(id);
  if (n === undefined) SELLER_NUM.set(id, (n = SELLER_NUM.size));
  return n;
}
function boardRoom(n: number) {
  const B = board;
  if (B.price.length >= n) return;
  const cap = Math.max(n, B.price.length * 2, 64);
  const grow = <T extends Float64Array | Int32Array | Uint8Array>(old: T, mk: (k: number) => T): T => {
    const x = mk(cap);
    x.set(old);
    return x;
  };
  B.seller = grow(B.seller, (k) => new Int32Array(k));
  B.price = grow(B.price, (k) => new Float64Array(k));
  B.minLvl = grow(B.minLvl, (k) => new Float64Array(k));
  B.broken = grow(B.broken, (k) => new Uint8Array(k));
  B.power = grow(B.power, (k) => new Float64Array(k));
  B.wear = grow(B.wear, (k) => new Float64Array(k));
  B.si = grow(B.si, (k) => new Int32Array(k));
}
/** Position i's listing left the board: the positions after it move up one, facts and all. */
function boardDrop(i: number) {
  const B = board;
  const n = B.at.length;
  B.at.splice(i, 1);
  B.slot.splice(i, 1);
  B.seller.copyWithin(i, i + 1, n);
  B.price.copyWithin(i, i + 1, n);
  B.minLvl.copyWithin(i, i + 1, n);
  B.broken.copyWithin(i, i + 1, n);
  B.power.copyWithin(i, i + 1, n);
  B.wear.copyWithin(i, i + 1, n);
  B.si.copyWithin(i, i + 1, n);
}
function boardFill(l: Listing, i: number) {
  const B = board;
  const f = listingFacts(l);
  B.at[i] = l;
  B.slot[i] = f.slot;
  B.seller[i] = sellerNum(l.seller);
  B.price[i] = l.price;
  B.minLvl[i] = f.minLvl;
  B.broken[i] = f.broken ? 1 : 0;
  B.power[i] = f.power;
  B.wear[i] = f.wear;
  B.si[i] = f.si;
}
/**
 * Perf 3d: a loaded save's beliefs come out of JSON.parse as a 121-property "fast" object, which V8 reads by key
 * about twice as slowly as the hash-table object a fresh adventurer gets. Rebuilding it by keyed stores (same keys,
 * same order, same values) gives the faster kind; the saved state is unchanged.
 */
function rebuildBeliefs(a: AgentState) {
  const b: Record<string, number> = { __: 0 };
  for (const k in a.beliefs) b[k] = a.beliefs[k];
  // deleting a property that is not the last one added turns the object into a hash table (V8)
  delete b.__;
  a.beliefs = b;
}
/**
 * The recipes an adventurer may craft (level reached and, for patron recipes, the secret earned), in RECIPES order, plus
 * the same list sorted best first. Perf 3c: rebuilt only when a crafting level or a patron secret changes. Shared
 * arrays: don't mutate them.
 */
export function knownRecipes(a: AgentState, again = false): KnownRecipes {
  const c = a === lastKnownAgent ? lastKnown : knownCache.get(a);
  // (Gathering 3, perf: `again`, the caller asked for this adventurer just before and has only crafted since, which
  // never moves a patron's standing (only contract hand-ins do, contracts.ts agentRep): the standings are not re-read)
  if (c && stillKnown(a, c, again && a === lastKnownAgent)) {
    lastKnownAgent = a;
    lastKnown = c;
    return c;
  }
  const key: number[] = [];
  for (const sk of RECIPE_SKILLS) key.push(lv(a, sk));
  for (const r of PATRON_RECIPES) key.push(agentKnowsRecipe(a, r) ? 1 : 0);
  const lvl: Partial<Record<SkillId, number>> = {};
  // (the aims' rows stand beside these, never in their place among the best few: kilnfolk.ts aimRow, aimBids)
  const list = RECIPES.filter((r) => (lvl[r.skill] ??= lv(a, r.skill)) >= r.level && agentKnowsRecipe(a, r) && !AIM_ROWS.has(r));
  // best first; a stable sort, so equal levels keep their RECIPES order
  const order = list.map((_, i) => i).sort((x, y) => list[y].level - list[x].level);
  const lo = RECIPE_SKILLS.map((_, i) => xpForLevel(key[i]));
  const hi = RECIPE_SKILLS.map((_, i) => (key[i] >= MAX_LEVEL ? Infinity : xpForLevel(key[i] + 1)));
  const check = Uint8Array.from(list, (r) => (r.outMat && BAIT[r.outMat.id] ? CHECK_BAIT : 0) | (CROP_DISHES.has(r) ? CHECK_DISH : 0) | (r.outMat?.id === STAIR_TONIC ? CHECK_TONIC : 0));
  const gifts: number[] = [];
  for (let i = 0; i < list.length; i++) if (isGatheringGift(list[i])) gifts.push(i);
  const mats: string[] = [];
  const matAt = new Map<string, number>();
  const inStart = new Int32Array(list.length + 1);
  const inMat: number[] = [];
  const inQty: number[] = [];
  for (let i = 0; i < list.length; i++) {
    inStart[i] = inMat.length;
    for (const x of list[i].inputs) {
      let j = matAt.get(x.id);
      if (j === undefined) matAt.set(x.id, (j = mats.push(x.id) - 1));
      inMat.push(j);
      inQty.push(x.qty);
    }
  }
  inStart[list.length] = inMat.length;
  const e: KnownRecipes = { key, lo, hi, list, sorted: order.map((i) => list[i]), order, check, gifts, sbAt: -1, mats, inStart, inMat: Int32Array.from(inMat), inQty: Float64Array.from(inQty), matAt };
  knownCache.set(a, e);
  lastKnownAgent = a;
  lastKnown = e;
  return e;
}
/**
 * Perf 3f: tradeAtPost's shortlist of recipes to stock inputs for, per crafting skill in order of first appearance in
 * the best-first known list: each skill's best two plus every recipe that makes a material, the season's brew put first
 * when they can brew it, each cut to four. It depends only on the sorted list (a new one whenever it changes) and the
 * brew, so it is kept with the list. Shared arrays: don't mutate them.
 */
interface StockPlan {
  sb: Recipe | undefined;
  brew: boolean;
  absent: ReadonlySet<string> | undefined;
  skills: SkillId[];
  lists: Recipe[][];
  /** Each listed recipe's stockInputs. */
  inputs: StockInputs[][];
}
/**
 * Perf 3f: a recipe's inputs as the shopping list prices them (static data): ids, quantities, the stock multiplier
 * outside the season's brew (10 for material recipes, 2 for their tier-5 inputs, 4 for gear), whether the input is
 * tier 5, its share of the inputs' base value, and that base value (`recipeBase`).
 */
interface StockInputs {
  base: number;
  ids: string[];
  qty: number[];
  mul: number[];
  tier5: boolean[];
  share: number[];
}
const STOCK_INPUTS = new WeakMap<Recipe, StockInputs>();
function stockInputs(r: Recipe): StockInputs {
  let c = STOCK_INPUTS.get(r);
  if (c) return c;
  const totalBase = recipeBase(r);
  c = { base: totalBase, ids: [], qty: [], mul: [], tier5: [], share: [] };
  for (const i of r.inputs) {
    c.ids.push(i.id);
    c.qty.push(i.qty);
    c.mul.push(r.outMat ? (MAT[i.id].tier >= 5 ? 2 : 10) : 4);
    c.tier5.push(MAT[i.id].tier >= 5);
    c.share.push((i.qty * MAT[i.id].baseValue) / totalBase);
  }
  STOCK_INPUTS.set(r, c);
  return c;
}
/**
 * A crafter's shopping list for their best recipes, skill by skill (tradeAtPost): how many of each input to keep, the
 * most the output's price lets them pay, and a hard cap for the season brew's rare inputs. Perf 3f: the per-skill
 * shortlist is cached (stockPlan) and each input's static numbers worked out once (stockInputs).
 */
export function craftInputWants(a: AgentState, m: MarketState, now: number, sb: Recipe | undefined, needs: Record<string, number>, maxPay: Record<string, number>, priceCap: Record<string, number>, absent?: ReadonlySet<string>) {
  const plan = stockPlan(knownRecipes(a).sorted, sb, !!sb && lv(a, sb.skill) >= sb.level, absent);
  for (let pi = 0; pi < plan.skills.length; pi++) {
    // only the crafts this agent actually practices
    if (lv(a, plan.skills[pi]) < 5 && a.personality !== 'crafter') continue;
    // (stone is dressed by the masons only: other crafters bidding for it left blocks worth less than their stone)
    if (plan.skills[pi] === 'stonewright' && !isMason(a)) continue;
    const list = plan.lists[pi];
    for (let ri = 0; ri < list.length; ri++) {
      const r = list[ri];
      const sf = plan.inputs[pi][ri];
      // what is this recipe's output worth? that caps what the inputs are worth to us
      const outVal = r.outMat ? avgPrice(m, r.outMat.id, now, 7200) * r.outMat.qty : sf.base * 1.8;
      for (let j = 0; j < sf.ids.length; j++) {
        const id = sf.ids[j];
        const qty = sf.qty[j];
        needs[id] = Math.max(needs[id] ?? 0, qty * (r === sb ? 4 : sf.mul[j]));
        const share = sf.share[j];
        maxPay[id] = Math.max(maxPay[id] ?? 0, (outVal * 0.8 * share) / qty);
        if (r === sb && sf.tier5[j]) priceCap[id] = (outVal * 0.8 * share) / qty;
      }
    }
  }
}
/** What is made for the hosts of gatherings (closed on a chunked realm). */
const GIFTS = RECIPES.flatMap((r) => (r.outMat?.id.startsWith('gift_') ? [r.outMat.id] : []));
const ABSENT = new Map<string, ReadonlySet<string>>();
/**
 * R2-live: what adventurers of a chunked realm cannot come by or have no use for while its rifts, world bosses, delves,
 * gatherings and other seasons are closed to them: they neither bid for it, make it, nor stock for what is made of it
 * (undefined: the solo game).
 * (Smiths still buy a few warden splinters to carve the sigils players take down the Stair: `sigilCarverNeeds`.)
 */
export function absentGoods(g: Game): ReadonlySet<string> | undefined {
  if (!g.chunked) return undefined;
  const now = currentSeason(g).def;
  let s = ABSENT.get(now.id);
  if (!s) ABSENT.set(now.id, (s = new Set([WB_TROPHY, 'pot_heartbrew', 'rift_ember', HORN_DROP.id, 'warden_shard', ...SIGILS.map((d) => d.id), ...GIFTS, ...SEASONS.flatMap((d) => (d === now ? [] : [d.mat, d.tonic]))])));
  return s;
}
const DEAD_WISHES = new Map<ReadonlySet<string>, ReadonlySet<string>>();
/**
 * What nobody saves up for (bonds.ts), as it cannot be had here: in the solo game what only the realm has (bookfolk.ts);
 * on the realm what is closed there and the goods of the other seasons (`absentGoods`). A season's good comes round again
 * after three seasons, nine days; a wish is given up after five, and nobody bids for the good meanwhile. So a wish that
 * outlives its season could not be met, and goes as the season turns; the next time round it may be wished for again.
 */
export function notToBeHad(g: Game): ReadonlySet<string> {
  const absent = absentGoods(g);
  if (!absent) return shutHere(false);
  let s = DEAD_WISHES.get(absent);
  if (!s) DEAD_WISHES.set(absent, (s = new Set([...absent, ...shutHere(true)])));
  return s;
}
const stockPlans = new WeakMap<Recipe[], StockPlan>();
function stockPlan(sorted: Recipe[], sb: Recipe | undefined, brew: boolean, absent?: ReadonlySet<string>): StockPlan {
  let p = stockPlans.get(sorted);
  if (p && p.sb === sb && p.brew === brew && p.absent === absent) return p;
  const bySkill = new Map<string, Recipe[]>();
  for (const r of sorted) {
    // a find nobody can stock for (the ruins' lintel-shard) does not crowd the shortlist (relicWant bids for it)
    if (r.inputs.some((i) => NO_STOCK.has(i.id) || absent?.has(i.id))) continue;
    const l = bySkill.get(r.skill) ?? [];
    if (l.length < 2 || r.outMat) l.push(r);
    bySkill.set(r.skill, l);
  }
  // the season's brew is worth stocking for, even for alchemists who have outgrown it (the tonic sells all season)
  if (sb && brew) {
    const l = bySkill.get(sb.skill) ?? [];
    if (!l.includes(sb)) l.unshift(sb);
    bySkill.set(sb.skill, l);
  }
  p = { sb, brew, absent, skills: [], lists: [], inputs: [] };
  for (const [skill, list] of bySkill) {
    const l = list.slice(0, 4);
    p.skills.push(skill as SkillId);
    p.lists.push(l);
    p.inputs.push(l.map(stockInputs));
  }
  stockPlans.set(sorted, p);
  return p;
}
/** Are the levels and standings a cached entry was built from unchanged (perf 3e: without building a new key)? */
function stillKnown(a: AgentState, c: KnownRecipes, levelsOnly = false): boolean {
  const n = RECIPE_SKILLS.length;
  for (let i = 0; i < n; i++) {
    const x = a.xp[RECIPE_SKILLS[i]];
    // inside the cached level's xp band the level is the same (cheaper than levelForXp's binary search)
    if (!(x >= c.lo[i] && x < c.hi[i]) && lv(a, RECIPE_SKILLS[i]) !== c.key[i]) return false;
  }
  if (levelsOnly) return true;
  for (let j = 0; j < PATRON_RECIPES.length; j++) if ((agentKnowsRecipe(a, PATRON_RECIPES[j]) ? 1 : 0) !== c.key[n + j]) return false;
  return true;
}
/** The chat line an adventurer caught by a nesting kind's trick says (Sim.caught; Monsters 6 and 7). */
const CAUGHT_CHAT: Record<Catch, keyof typeof CHAT> = { swoop: 'swooped', web: 'webbed', root: 'rooted', drag: 'dragged', smoke: 'smoked', split: 'splitwisp' };
/** Perf 3e: the monsters an offline fighter of a combat level picks from (static data, memoised per level). */
const ZONE_MONSTERS: (typeof MONSTERS)[] = [];
function zoneMonstersFor(cl: number): typeof MONSTERS {
  // (the kinds that nest are drawn on their own: nestKindsFor)
  return (ZONE_MONSTERS[cl] ??= MONSTERS.filter((m) => !m.campOnly && !m.nests && ZONES[m.zone].minLevel <= cl + 2));
}
/** Monsters 6: the nesting kinds of a zone an offline fighter at monster level `ml` may meet (static data, memoised). */
/** R2-live: a hunter of the realm chooses among so many of the last kinds their level may meet, by what they leave. */
const HUNT_CHOICE = 6;
const NEST_KINDS = new Map<string, (typeof MONSTERS)[number][]>();
function nestKindsFor(zone: number, ml: number): (typeof MONSTERS)[number][] {
  const k = zone + ':' + ml;
  let l = NEST_KINDS.get(k);
  if (!l) NEST_KINDS.set(k, (l = NESTS.filter((n) => MONSTER[n.id]?.zone === zone && n.lo <= ml).map((n) => MONSTER[n.id])));
  return l;
}
/** Perf 3e: the last node of a gathering skill a level allows, in NODE_DEFS order (memoised per skill and level). */
const BEST_NODE = new Map<SkillId, (typeof NODE_DEFS)[number][]>();
function bestNodeFor(s: SkillId, lvl: number): (typeof NODE_DEFS)[number] {
  let l = BEST_NODE.get(s);
  if (!l) BEST_NODE.set(s, (l = []));
  if (!(lvl in l)) {
    const defs = NODE_DEFS.filter((n) => n.skill === s && n.level <= lvl);
    l[lvl] = defs[defs.length - 1];
  }
  return l[lvl];
}
/** Profile memory size and the trade value that counts as a notable deed. */
const DEED_CAP = 8;
const BIG_TRADE = 400;
/** chat8: a gear listing sold between adventurers for this much is worth a line. */
const BIG_SALE = 120;
/** Cultivation level of a homesteader arrival: enough to raise Frostgourd. */
const HOMESTEAD_LEVEL = 45;
/** Adventurers in a brand new realm (Population 1: was 64). */
export const SEED_POPULATION = 84;
/** Most adventurers the realm holds; arrivals stop at this size (Population 1: was 90; Population 2: was 120; Population 3: was 132). */
export const REALM_CAP = 160;
/** Share of ordinary arrivals who are seasoned wanderers rather than fresh level-1 hands. */
export const WANDERER_CHANCE = 0.3;

/** Days an arrival counts as a newcomer who still shops for a starter kit. */
const NEWCOMER_DAYS = 3;
/** Food General Goods sells, and its price (perf 3f: a Map; every need at the post asks, mostly for something else). */
const VENDOR_FOOD = new Map<string, number>([
  ['food_minnow', 14],
  ['food_trout', 38],
  ...BOOK_SHOP.map((s) => [s.id, s.price] as const),
]);

/** chat7: an adventurer this fond of the player comments warmly (bonds.ts affinity). */
const FOND_OF_PLAYER = 10;
/** A partymate's acknowledgement when the player speaks to the party (N6). */
const PARTY_ACK = ['got it, {p}', 'ok {p}', 'heard you, {p}', 'sure thing', 'on it', 'right behind you, {p}', 'noted', 'aye'];

const NO_ONE: readonly AgentState[] = [];

export class Sim {
  r = new RNG((Date.now() ^ 0x5bd1e995) >>> 0);
  rt = new Map<string, Runtime>();
  private index = new Map<string, AgentState>();
  /** Names in use, with how many hold each (R2.1): a new name is checked against this, never against the realm. */
  private names = new Map<string, number>();
  /**
   * The scale path (Population 2.0 R2.1, population2.md §3 and §11): on with the realm's level of detail
   * (`RealmConfig.pop.lod.on`, the server's big realm). The online list, the session wheel and the grid below are kept
   * only there; the solo game (LOD off) keeps its plain scans, which also see a test's direct writes to `online` and
   * `toggleAt`. On the scale path every write goes through `setOnline` and `schedule`.
   */
  readonly scaled: boolean;
  /** The order adventurers joined the realm list in: scale-path lists keep it, so their picks match a scan's. */
  private order = new WeakMap<AgentState, number>();
  private nextOrder = 0;
  /**
   * Scale path: the online adventurers in realm order. Never changed in place (a caller may hold it): the log-ins and
   * log-outs since it was made (`onlOps`) are applied to a copy when it is next asked for.
   */
  private onl: AgentState[] = [];
  private onlOps: AgentState[] = [];
  /** Scale path: the session toggles by second (sessionwheel.ts). */
  readonly wheel = new SessionWheel();
  /** Scale path: the online adventurers on the S1 interest cells (agentgrid.ts). */
  readonly grid = new AgentGrid();
  /** R2-live: the bodies of a chunked realm's adventurers (realm/folk.ts `startFolk`); null in the solo game and on a page. */
  folk: FolkLink | null = null;
  /** Adventurers who go out with players (realm/band.ts, docs/design/realm-parties.md); null: solo, a page, or `REALM_OPEN.party` is off. */
  band: BandLink | null = null;
  /** R2-live: a page of the realm: the adventurers are the server's (`mirrorAgents`), told in short. Never on the server. */
  mirrored = false;
  /** R2-live: an error of an adventurer's or of a part of `realmUpdate`, once per place and message (the host logs it). */
  onFolkError: ((where: string, e: unknown) => void) | null = null;
  /** R2-live: when each part of `realmUpdate` that threw may run again (game time). */
  private partRest = new Map<string, number>();
  /** R2-live: the errors already told to `onFolkError` (place and message). */
  private folkSeen = new Set<string>();
  /** Scale path, T2 (R2.1: everyone online is T2 until R2.3's tiers): round-robin coarse steps, by realm order. */
  private farDue = 0;
  private farLast = -1;
  /** The chat director (N6): per-area and per-adventurer budgets, priorities, threads (runtime only). */
  director: ChatDirector;
  /** Recent chat templates, realm-wide (runtime only): the repetition guard of chatbank.ts. */
  private recentChat: string[] = [];
  private marketTick = 0;
  private replyQueue: { at: number; from: string; text: string; kind?: 'world' | 'whisper' | 'event' | 'party'; color?: string; to?: Ref; turn?: Exchange; answer?: boolean }[] = [];
  /** A realm's chat pace (chatdirector.ts), and whether the line now being said answers a player. */
  readonly pace = new ChatPace();
  private answering = false;
  private turnNow: Exchange | undefined;
  private lastLine = { at: -1, from: '', text: '', ok: true };
  private riftBoss: Monster | null = null;
  /** True during coarse catch-up: nobody "says" anything. */
  private quiet = false;
  /** The catch-up itself: nobody is there, whoever it is about. */
  private away = false;
  /** The realm catches up (nobody is there to hear), not one person's step taken in silence. */
  get isAway() {
    return this.away;
  }
  get isQuiet() {
    return this.quiet;
  }
  /** Runtime-only adventurer parties (see parties.ts). */
  parties: Parties;
  /** Persistent adventurer guilds (see guilds.ts). */
  guilds: Guilds;
  /** The talk no single event sets off, and the words of every other line (see chatter.ts). */
  chatter: Chatter;
  /** Friendships, rivalries and long-term goals (see bonds.ts). */
  bonds: Bonds;
  /** Rival challenges, friendly loans and contests with the player (see ties.ts). */
  ties: Ties;
  /** Callings drift and merchant market corners (see merchants.ts). */
  merchants: Merchants;

  constructor(private g: Game, seed?: number) {
    if (seed !== undefined) this.r = new RNG((seed ^ 0x5bd1e995) >>> 0);
    // chat9: purchase lines draw from their own rng (seeded from the sim's, read without a draw) so they never move it
    const chatR = new RNG((this.r.state ^ 0x2545f491) >>> 0);
    this.scaled = g.realm.pop.lod.on;
    this.bonds = new Bonds(g, this, this.r);
    const sim = this;
    this.director = new ChatDirector({
      get now() {
        return g.now;
      },
      get quiet() {
        return sim.quiet;
      },
      pick: (a) => this.r.pick(a),
      range: (a, b) => this.r.range(a, b),
      chance: (p) => this.r.chance(p),
      side: chatR,
      closed: g.chunked ? (text) => this.closedLine(text) : undefined,
      words: (pool, other) => (other && this.chatter.words.pick(pool, true)) || this.chatter.words.pick(other ?? pool),
      talk: (cause, a, b, vars) => this.chatter.thread(cause, a, b, vars, this.made ?? undefined),
      follow: (kind, a, after, turn, vars, not) => void this.chatter.follow(kind, a, after, turn, vars, not),
      queue: (from, text, delay, partyColor, turn) => {
        if (partyColor === undefined) this.queueLine(from, text, delay, 'world', undefined, turn);
        else if (!this.quiet && text) this.replyQueue.push({ at: g.now + delay, from, text, kind: 'party', color: partyColor, turn: this.counted(turn, delay) });
      },
    });
    this.chatter = new Chatter(g, chatR, () => this.online(), (id) => this.byId(id), (from, text, delay, turn) => this.queueLine(from, text, delay, 'world', undefined, turn));
    this.ties = new Ties(g, this, this.r);
    this.merchants = new Merchants(g, this, this.r);
    this.parties = new Parties(g, this, this.r);
    this.guilds = new Guilds(g, this, this.r);
    for (const a of g.s.agents) {
      this.index.set(a.id, a);
      this.enlist(a);
      rebuildBeliefs(a);
      dropDeadGoal(a, this.notToBeHad());
    }
    // (a chunked realm has no adventurers until R2: the dev harness, R1.5)
    if (!g.s.agents.length && !g.chunked) this.seedPopulation();
    if (!g.s.rift.opensAt) g.s.rift.opensAt = g.now + 240;
  }

  get agents() {
    return this.g.s.agents;
  }
  notToBeHad(): ReadonlySet<string> {
    return notToBeHad(this.g);
  }
  byId(id: string) {
    return this.index.get(id);
  }
  /** The online adventurers in realm order (on the scale path a shared list: read it, never change it). */
  online(): readonly AgentState[] {
    if (!this.scaled) return this.agents.filter((a) => a.online);
    if (this.onlOps.length) this.applyOnlineOps();
    return this.onl;
  }

  /** No temporary roster for the HUD or session checks on every simulation step. */
  onlineCount(): number {
    if (this.scaled) return this.online().length;
    let n = 0;
    for (const a of this.agents) if (a.online) n++;
    return n;
  }

  /**
   * The online adventurers simulated in full (T0), in realm order: everyone online in solo; on the scale path nobody
   * yet (R2.1: all are T2; R2.3's tiers fill it). The live-only systems (trips, rescues, aid, camp fights, parties)
   * look through these, so they never walk a realm of coarse adventurers.
   */
  live(): readonly AgentState[] {
    return this.scaled ? NO_ONE : this.online();
  }

  /** What a live-only system walks: the realm list in solo (the callers keep their own checks), else `live()`. */
  livePool(): readonly AgentState[] {
    return this.scaled ? this.live() : this.agents;
  }

  /** Scale path: bring the online list up to date (a copy; each change found by a binary search on realm order). */
  private applyOnlineOps() {
    const l = this.onl.slice();
    for (const a of this.onlOps) {
      const o = this.orderOf(a);
      let lo = 0;
      let hi = l.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (this.orderOf(l[mid]) < o) lo = mid + 1;
        else hi = mid;
      }
      const here = l[lo] === a;
      // (the op says what to check, not what changed: the agent's flag and the realm list now decide)
      const want = a.online && this.index.get(a.id) === a;
      if (want && !here) l.splice(lo, 0, a);
      else if (!want && here) l.splice(lo, 1);
    }
    this.onlOps.length = 0;
    this.onl = l;
  }

  /**
   * Up to `k` online adventurers for a realm-wide pick that need not see everyone (scale path, R2.1: a window of the
   * online list at a random place, so a per-adventurer pick never walks the realm). Solo: the online list itself, no
   * draw, so its picks are the full scan's.
   */
  someOnline(k = 48): readonly AgentState[] {
    const on = this.online();
    if (!this.scaled || on.length <= k) return on;
    const i = this.r.int(0, on.length - 1);
    return i + k <= on.length ? on.slice(i, i + k) : [...on.slice(i), ...on.slice(0, i + k - on.length)];
  }

  /** Log an adventurer in or out (every write of `online` in the sim goes through here: the scale path's indexes). */
  setOnline(a: AgentState, on: boolean) {
    // (what a body still owes a counter is booked before they go: realm/folk.ts)
    if (!on) {
      this.folk?.leave(a);
      this.band?.gone(a.id);
    }
    a.online = on;
    if (!this.scaled) return;
    this.onlOps.push(a);
    if (on) this.grid.put(a);
    else this.grid.remove(a);
  }

  /** Set an adventurer's next session toggle (every write of `toggleAt` goes through here: the session wheel). */
  schedule(a: AgentState, at: number) {
    a.toggleAt = at;
    if (this.scaled) this.wheel.file(a);
  }

  /** An adventurer's place in the realm's order (the order of `agents`): sort scale-path picks by it. */
  orderOf(a: AgentState): number {
    return this.order.get(a) ?? -1;
  }

  /** A new member of the realm list (loaded or added): their name, order and, on the scale path, wheel and cell. */
  private enlist(a: AgentState) {
    this.names.set(a.name, (this.names.get(a.name) ?? 0) + 1);
    this.order.set(a, this.nextOrder++);
    if (!this.scaled) return;
    this.wheel.file(a);
    if (a.online) {
      this.grid.put(a);
      this.onlOps.push(a);
    }
  }

  // ---------------------------------------------------------------- population
  private seedPopulation() {
    for (let i = 0; i < this.g.realm.pop.p0; i++) {
      const roll = this.r.next();
      const level = roll < 0.2 ? this.r.int(1, 8) : roll < 0.6 ? this.r.int(9, 28) : roll < 0.9 ? this.r.int(28, 48) : this.r.int(48, 68);
      this.addAgent(level, true);
    }
    if (!this.scaled) return;
    // the scale path (R2.1): a new big realm starts mid-wave, each adventurer online with the hour's share and partway
    // through their session or their time away, rather than everyone logging in over the first minutes
    const now = this.g.now;
    const share = this.onlineTarget();
    for (const a of this.agents) {
      if (this.r.chance(share)) {
        this.setOnline(a, true);
        this.schedule(a, now + a.sessionLen * this.r.range(0.05, 1));
      } else this.schedule(a, now + a.gapLen * this.r.range(0.05, 1));
    }
  }

  /** Is there room for one more arrival? Older, smaller realms simply fill up over time, one arrival at a time. */
  roomForArrival(): boolean {
    return this.agents.length < this.g.realm.pop.cap;
  }

  /** R2-live: a realm that began smaller than its host now asks for: it fills by arrivals, more of them seasoned. */
  private filling(): boolean {
    return !!this.folk && this.agents.length < this.g.realm.pop.p0;
  }

  /** The wild zones an adventurer of this combat level would head out to (never the town). */
  zonesFor(level: number): number[] {
    const out = ZONES.filter((z) => z.id > 0 && z.minLevel <= level + 2 && z.maxLevel >= level - 12).map((z) => z.id);
    if (out.length) return out;
    // past every zone's range: the deepest zone they can stand in
    return [ZONES.filter((z) => z.id > 0 && z.minLevel <= level + 2).pop()?.id ?? 1];
  }

  /**
   * Where a live arrival first appears: somewhere in a wild zone suited to their level, so new faces turn up all over
   * the realm rather than queueing at the gate. Fresh level-1 hands stay on the Greenwood paths near the walls.
   */
  placeArrival(a: AgentState) {
    // R2-live: on a chunked realm they arrive at home (the zone number is the solo map's: none here)
    if (this.folk) {
      [a.x, a.y] = this.folk.home(a);
      this.grid.move(a);
      return 0;
    }
    const cl = this.combatLevel(a);
    const z = this.r.pick(this.zonesFor(cl));
    const t = cl < 5 ? this.g.world.randomTileInZone(this.r, z, { x: TOWN_X, y: TOWN_Y, rad: 26 }) : this.g.world.randomTileInZone(this.r, z);
    if (t) {
      a.x = t[0] + 0.5;
      a.y = t[1] + 0.5;
    } else {
      a.x = TOWN_X;
      a.y = TOWN_Y + 3;
    }
    if (this.scaled) this.grid.move(a);
    return z;
  }

  addAgent(level: number, initial = false, goldMul = 1): AgentState {
    const r = this.r;
    const personality = r.weighted(PERSONALITIES, (p) => p.weight).id as Personality;
    const id = 'a' + this.g.s.agentCounter++;
    let name = makeName(() => r.next());
    while (this.names.has(name)) name = makeName(() => r.next());
    const xp = emptyXp();
    const focus: Record<Personality, SkillId[]> = {
      grinder: ['combat'],
      // hunters carve their own trophies into talismans (Trophy Lodge); artisans buy them in
      // ...and tan their hides at the Tannery (artisans stitch the leather into light gear)
      hunter: ['combat', 'cooking', 'trapping', 'talismanry', 'leatherwork'],
      gatherer: ['logging', 'mining', 'fishing', 'herbalism', 'cultivation', 'trapping'],
      crafter: ['smithing', 'woodcraft', 'cooking', 'alchemy', 'enchanting', 'talismanry', 'leatherwork'],
      merchant: ['fishing', 'cooking', 'herbalism', 'alchemy', 'enchanting'],
      casual: ['combat', 'fishing', 'cultivation'],
    };
    for (const s of SKILLS) {
      if (s.id === 'stonewright' || s.id === 'kilncraft') continue; // masons arrive with the works (Stonewright ticket 4): no roll, so streams stay
      const main = focus[personality].includes(s.id);
      const l = Math.max(1, Math.round(level * (main ? r.range(0.85, 1.1) : r.range(0.2, 0.7))));
      xp[s.id] = xpForLevel(l) + r.int(0, 50);
    }
    if (personality === 'gatherer' || personality === 'crafter') xp.combat = xpForLevel(Math.max(1, Math.round(level * r.range(0.4, 0.8))));
    const a: AgentState = {
      id,
      name,
      personality,
      look: { tunic: r.pick(TUNICS), hair: r.pick(HAIR), skin: r.pick(SKIN) },
      x: TOWN_X + r.range(-6, 6),
      y: TOWN_Y + r.range(-6, 6),
      hp: 100,
      gold: Math.round(20 + Math.pow(level, 1.8) * r.range(2, 8) * goldMul),
      xp,
      gear: {},
      bag: {},
      online: false,
      sessionLen: r.range(900, 5400),
      gapLen: r.range(1200, 9000),
      toggleAt: this.g.now + r.range(0, initial ? 1500 : 60),
      task: { kind: 'idle', until: 0 },
      beliefs: {},
      joined: this.g.now - (initial ? r.range(0, 86400 * 30) : 0),
      kills: 0,
      deaths: 0,
      lastChat: -999,
      bestDrop: 0,
      quitAt: this.g.now + r.range(86400 * this.g.realm.pop.life[0], 86400 * this.g.realm.pop.life[1]),
    };
    for (const m of MATERIALS) a.beliefs[m.id] = NO_START_ROLL.has(m.id) ? m.baseValue : m.baseValue * r.range(0.8, 1.25);
    rebuildBeliefs(a);
    // starting gear
    const cl = levelForXp(a.xp.combat);
    const slots: { base: string; s: Slot }[] = [
      { base: r.pick(['sword', 'axe', 'bow', 'staff']), s: 'weapon' },
      { base: 'helm', s: 'head' },
      { base: 'cuirass', s: 'chest' },
      { base: 'greaves', s: 'legs' },
      { base: 'gauntlets', s: 'hands' },
      { base: 'boots', s: 'feet' },
      { base: 'ring', s: 'ring' },
      { base: 'amulet', s: 'amulet' },
      { base: 'shield', s: 'offhand' },
    ];
    for (const sl of slots) {
      if (sl.s === 'offhand' && BASE[a.gear.weapon?.base ?? 'sword'].weapon !== 'sword') continue;
      if (!r.chance(cl < 5 ? 0.35 : 0.85)) continue;
      const ilvl = Math.max(1, cl - r.int(0, 5));
      const rr = r.next();
      const rarity = rr < 0.02 ? 3 : rr < 0.15 ? 2 : rr < 0.5 ? 1 : 0;
      const tier = sl.s === 'ring' || sl.s === 'amulet' ? 0 : tierForIlvl(ilvl);
      a.gear[sl.s] = makeItem(r, sl.base, tier, ilvl, rarity as 0 | 1 | 2 | 3);
    }
    a.hp = this.stats(a).maxHp;
    this.placeInTown(a, 6);
    if (!initial) this.g.ledger('in', 'new players', a.gold);
    this.agents.push(a);
    this.index.set(a.id, a);
    this.enlist(a);
    return a;
  }

  /**
   * New blood. Arrivals start fresh, so once the realm's old growers retire nobody can raise Frostgourd any more:
   * while fewer than a few adventurers can, an arrival may be a seasoned grower from the outlying farms (a field hand
   * who has worked the cold rows for years, green at everything else).
   */
  newcomer(): AgentState {
    const growers = this.agents.filter((x) => lv(x, 'cultivation') >= HOMESTEAD_LEVEL).length;
    // some arrivals are seasoned wanderers from beyond the map's edge: they bring their skills and a light purse
    // (most of their wealth stayed behind), so the higher zones keep seeing new faces too (once the farms are covered)
    if (growers >= 3 && this.r.chance(this.filling() ? 0.6 : WANDERER_CHANCE)) {
      const roll = this.r.next();
      const level = roll < 0.55 ? this.r.int(9, 28) : roll < 0.9 ? this.r.int(28, 46) : this.r.int(46, 62);
      const w = this.addAgent(level, false, 0.3);
      // the cold rows are a local craft: growers only ever come from the outlying farms (above)
      w.xp.cultivation = Math.min(w.xp.cultivation, xpForLevel(HOMESTEAD_LEVEL - 1));
      this.recordDeed(w, 'Crossed into the realm from distant lands.');
      return w;
    }
    const a = this.addAgent(1);
    if (growers >= 3 || !this.r.chance(0.3)) return a;
    a.personality = this.r.chance(0.7) ? 'gatherer' : 'casual';
    a.xp.cultivation = xpForLevel(this.r.int(HOMESTEAD_LEVEL, HOMESTEAD_LEVEL + 8)) + this.r.int(0, 50);
    for (const s of ['herbalism', 'cooking', 'fishing'] as SkillId[]) a.xp[s] = Math.max(a.xp[s], xpForLevel(this.r.int(8, 20)));
    this.recordDeed(a, 'Left the outlying farms to settle in the realm.');
    return a;
  }

  /** Put an agent somewhere random in town, on a walkable tile (not inside a building or wall). */
  private placeInTown(a: AgentState, rad: number) {
    if (this.folk) {
      [a.x, a.y] = this.folk.home(a);
      return this.grid.move(a);
    }
    for (let i = 0; i < 30; i++) {
      const x = TOWN_X + this.r.range(-rad, rad);
      const y = TOWN_Y + this.r.range(-rad, rad);
      if (this.g.world.walkable(Math.floor(x), Math.floor(y))) {
        a.x = x;
        a.y = y;
        if (this.scaled) this.grid.move(a);
        return;
      }
    }
    a.x = TOWN_X + 0.5;
    a.y = TOWN_Y + 0.5;
    if (this.scaled) this.grid.move(a);
  }

  private removeAgent(a: AgentState) {
    // their orders and listings vanish with them (their wealth leaves the realm)
    const m = this.g.s.market;
    let escrow = 0;
    for (const o of ordersBy(m, a.id)) {
      takeOrder(m, o);
      if (o.side === 'buy') escrow += o.price * o.qty;
    }
    m.listings = m.listings.filter((l) => l.seller !== a.id);
    this.g.ledger('out', 'players leaving', a.gold + escrow);
    this.g.s.agents.splice(this.g.s.agents.indexOf(a), 1);
    this.index.delete(a.id);
    this.rt.delete(a.id);
    const held = this.names.get(a.name) ?? 0;
    if (held > 1) this.names.set(a.name, held - 1);
    else this.names.delete(a.name);
    if (this.scaled) {
      this.wheel.remove(a);
      this.grid.remove(a);
      if (a.online) this.onlOps.push(a);
    }
    // nobody keeps a slot of their bounded opinion map for someone who left the realm
    for (const o of this.g.s.agents)
      if (o.bonds && a.id in o.bonds) {
        delete o.bonds[a.id];
        bondsEdited(o);
      }
    this.ties.onLeave(a);
  }

  private runtime(a: AgentState): Runtime {
    let r = this.rt.get(a.id);
    if (!r) {
      const st = computeStats(a.xp, a.gear);
      const attune = new Set(agentAttunePicks(a, st.weapon));
      r = { path: [], timer: 0, think: this.r.range(0, 1), target: null, node: null, stats: applyAttuneSet(st, attune), attune, crafting: null, craftLeft: 0 };
      this.rt.set(a.id, r);
    }
    return r;
  }
  combatLevel(a: AgentState) {
    return lv(a, 'combat');
  }
  stats(a: AgentState): Stats {
    return this.runtime(a).stats;
  }
  private restat(a: AgentState) {
    const st = computeStats(a.xp, a.gear);
    const rt = this.runtime(a);
    rt.attune = new Set(agentAttunePicks(a, st.weapon));
    rt.stats = applyAttuneSet(st, rt.attune);
  }

  /** How busy the realm is: varies with the player's real local time (read through the game's wall clock). */
  private onlineTarget(): number {
    const d = new Date(this.g.wallClock());
    const h = d.getHours() + d.getMinutes() / 60;
    // peak in the evening, trough early morning
    const wave = 0.5 + 0.5 * Math.cos(((h - 20) / 24) * Math.PI * 2);
    return 0.28 + wave * 0.32;
  }

  /**
   * Monsters 6: a Greenwood nester really caught an online adventurer (a dive, a web, roots: behaviors.ts); now and
   * then they say so (the usual chat pacing keeps it rare).
   */
  caught(id: string, m: Monster, how: Catch) {
    const a = this.byId(id);
    if (!a || !a.online || this.quiet || !this.r.chance(0.3)) return;
    this.chat(a, CAUGHT_CHAT[how], { mob: m.def.name });
  }

  // ---------------------------------------------------------------- chat
  private chat(a: AgentState, kind: keyof typeof CHAT, vars: Record<string, string | number> = {}, force = false, channel: 'world' | 'trade' = 'world', prio = force ? Prio.Rare : channel === 'trade' ? Prio.Need : Prio.Ambient) {
    if (this.quiet || !this.director.allow(a, prio, force, channel)) return;
    let text = this.chatLine(kind, a, vars);
    // R2-live: drawn again, at most 4 times, else not said (on the chat's own dice: how many lines a bank has, and what
    // they say, never moves the realm)
    for (let i = 0; i < 4 && this.closedLine(text); i++) text = this.chatLine(kind, a, vars, (l) => this.chatter.draw(l));
    if (!text || this.closedLine(text)) return;
    this.g.say(a.name, text, channel);
  }

  /** R2-live: does this line speak of what is closed on a chunked realm? Such a line is not said there. */
  private closedLine(text: string): boolean {
    return this.g.chunked && CLOSED_TALK.test(text);
  }

  private chatLine(kind: keyof typeof CHAT, a: AgentState, vars: Record<string, string | number>, pick = (l: string[]) => this.r.pick(l)): string {
    // (the sim's own draw stays; the words are the chat's: hour, place and what was said lately, on its own rng)
    const drawn = pickChatLine(kind, a.personality, pick, this.recentChat);
    return fillLine(this.chatter.template(kind, a) ?? drawn, vars);
  }

  /**
   * Queue a line said by an adventurer after a short delay (used by systems reacting to real events). S3.5a: `to`, a
   * whisper's player: said as them, and to nobody if they have left the game by then.
   */
  queueLine(from: string, text: string, delay: number, kind: 'world' | 'whisper' | 'event' = 'world', to?: Ref, turn?: Exchange) {
    if (this.quiet || !text) return;
    // (S3.6b: a whisper set off by a player is theirs)
    if (kind === 'whisper' && to === undefined && isPlayerRef(this.g.actor.ref)) to = this.g.actor.ref;
    this.replyQueue.push({ at: this.g.now + delay, from, text, kind, to, turn: this.counted(turn, delay) });
  }

  /** One more turn of an exchange is queued: the pace books them together. */
  private counted(x: Exchange | undefined, delay: number): Exchange | undefined {
    if (x) (x.after ??= []).push(delay);
    return x;
  }

  /** Remember a notable real event in the agent's short memory (shown on its profile). */
  recordDeed(a: AgentState, text: string) {
    const d = (a.deeds ??= []);
    d.push({ t: this.g.now, text });
    if (d.length > DEED_CAP) d.splice(0, d.length - DEED_CAP);
    this.guilds?.onDeed(a, text);
  }

  /** The player whispers an adventurer: a contextual reply arrives after a short delay. */
  whisper(a: AgentState, text: string) {
    const g = this.g;
    const out = { t: g.now, from: a.name, text, kind: 'whisper' as const, out: true };
    g.chat.push(out);
    if (g.chat.length > 200) g.chat.shift();
    g.emit('chat', out);
    if (!a.online) {
      g.system(`${a.name} is not online.`);
      return;
    }
    const now = g.now;
    this.bonds.onWhisper(a, text);
    this.replyQueue.push({ at: now + this.r.range(2, 6), from: a.name, text: whisperReply(g, a, text, this.r), kind: 'whisper', to: g.actor.ref });
    // sometimes the whisper becomes public gossip (driven by this real event)
    if (this.r.chance(0.2)) this.replyQueue.push({ at: now + this.r.range(15, 40), from: a.name, text: whisperGossip(g, a, this.r), kind: 'world' });
  }

  onPlayerChat(text: string) {
    if (this.folk) this.pace.hush(this.g.now);
    const t = text.toLowerCase();
    // N6: the player's partymates answer first, on the party channel (the player really spoke to them)
    const party = this.parties.playerParty;
    const mates: AgentState[] = [];
    if (party) for (const id of party.members) {
      const m = isPlayerRef(id) ? null : this.byId(id);
      if (m && m.online) mates.push(m);
    }
    const on = mates.length ? mates : this.online();
    if (!on.length) return;
    const kind = mates.length ? ('party' as const) : ('world' as const);
    const color = mates.length ? party!.color : undefined;
    const pickSome = (n: number) => {
      const c = [...on].sort(() => this.r.next() - 0.5).slice(0, n);
      return c;
    };
    const fill = (s: string) => s.split('{p}').join(this.g.p.name);
    const reply = (a: AgentState, delay: number, line: string) => {
      this.replyQueue.push({ at: this.g.now + delay, from: a.name, text: line, kind, color, answer: true });
      a.lastChat = Math.max(a.lastChat, this.g.now + delay);
    };
    if (/\b(hi|hey|hello|yo|sup|o\/|bonjour|salut)\b/.test(t)) {
      for (const a of pickSome(this.r.int(1, 3))) reply(a, this.r.range(1.5, 7), fill((this.r.pick(CHAT.replyHi), this.chatter.reply('replyHi'))));
    } else if (t.includes('?')) {
      const a = pickSome(1)[0];
      reply(a, this.r.range(2, 8), (this.r.pick(CHAT.replyQ), this.chatter.reply('replyQ')));
    } else if (/\b(gz|grats|gg|congrats)\b/.test(t)) {
      const a = pickSome(1)[0];
      reply(a, this.r.range(1.5, 5), this.r.pick(['ty!', 'thanks :)', 'ty ty', '<3']));
    } else if (mates.length) {
      // anything else said to the party gets a short acknowledgement from one partymate
      const a = pickSome(1)[0];
      reply(a, this.r.range(2, 6), fill(this.r.pick(PARTY_ACK)));
    }
  }

  /**
   * chat7: the player really just did `cause` in the overworld; an adventurer standing within sight comments, and maybe a
   * second answers (the chat director paces it per area). Onlookers are scanned once (O(n), on rare events only).
   * Returns false when nobody near could say it.
   */
  private talkAboutPlayer(cause: PlayerCause, vars: Record<string, string | number>): boolean {
    const g = this.g;
    if (this.quiet || g.delve) return false;
    const px = g.p.x;
    const py = g.p.y;
    const now = g.now;
    const near: AgentState[] = [];
    for (const a of this.agents) {
      if (!a.online || a.hp <= 0 || now - a.lastChat < PLAYER_QUIET) continue;
      if (Math.abs(a.x - px) > PLAYER_SIGHT || Math.abs(a.y - py) > PLAYER_SIGHT) continue;
      if (dist(a.x, a.y, px, py) <= PLAYER_SIGHT) near.push(a);
    }
    if (!near.length) return false;
    const a = this.r.pick(near);
    const fond = affinity(a, refOf(this.g));
    const aTone: PlayerTone = fond >= FOND_OF_PLAYER ? 'fond' : fond <= GRUDGE ? 'cold' : 'plain';
    // the answer comes from a friend or rival of the opener when one is near (relations make the banter), else anyone
    let b: AgentState | null = null;
    let bTone: AnswerTone = 'plain';
    for (const o of near) {
      if (o === a) continue;
      const v = affinity(o, a.id);
      if (v >= FRIEND || v <= GRUDGE) {
        b = o;
        bTone = v >= FRIEND ? 'friend' : 'rival';
        break;
      }
    }
    if (!b && near.length > 1) {
      b = this.r.pick(near);
      if (b === a) b = null;
    }
    return this.director.aboutPlayer(cause, px, py, a, aTone, b, bTone, { p: g.p.name, ...vars });
  }

  /** Far away, someone in the realm chat answers an announcement everyone saw (through the director's budget). */
  private farCheer(lines: string[], vars: Record<string, string | number>) {
    const on = this.online();
    if (!on.length) return;
    const a = this.r.pick(on);
    if (!this.director.allow(a, Prio.Rare)) return;
    this.director.playerWord(a);
    this.replyQueue.push({ at: this.g.now + this.r.range(2, 6), from: a.name, text: fillLine((this.r.pick(lines), this.chatter.words.pick(lines)!), vars) });
  }

  /** chat8: how `a` feels about `ref` (another adventurer, or 'player'), as an answer tone. */
  private toneOf(a: AgentState, ref: string): AnswerTone {
    const v = affinity(a, ref);
    return v >= (isPlayerRef(ref) ? FOND_OF_PLAYER : FRIEND) ? 'friend' : v <= GRUDGE ? 'rival' : 'plain';
  }

  /**
   * chat8: `d` really just did `cause` (a big sale, a rare craft); they or a nearby onlooker talk about it (the chat
   * director paces it per area). Onlookers are scanned once (O(n), on rare events only); a friend or rival is preferred.
   */
  deedTalk(cause: DeedCause, d: AgentState, vars: Record<string, string | number>): boolean {
    if (this.quiet || !d.online) return false;
    const now = this.g.now;
    let o: AgentState | null = null;
    let tone: AnswerTone = 'plain';
    let seen = 0;
    for (const a of this.agents) {
      if (a === d || !a.online || a.hp <= 0 || now - a.lastChat < PLAYER_QUIET) continue;
      if (Math.abs(a.x - d.x) > PLAYER_SIGHT || Math.abs(a.y - d.y) > PLAYER_SIGHT || dist(a.x, a.y, d.x, d.y) > PLAYER_SIGHT) continue;
      const t = this.toneOf(a, d.id);
      if (t !== 'plain') {
        o = a;
        tone = t;
        break;
      }
      // reservoir pick among the plain onlookers (one rng draw each, no array)
      if (this.r.int(0, seen++) === 0) o = a;
    }
    return this.director.deed(cause, d, o, tone, o ? this.toneOf(d, o.id) : 'plain', vars);
  }

  /**
   * chat8: a deed of the player's party (an elite falls, a member levels up, a member wins a roll); a partymate other
   * than the doer (`d`, or null for the player) and `skip` comments on the party channel. False when nobody could.
   */
  partyDeed(cause: PartyDeedCause, d: AgentState | null, vars: Record<string, string | number>, skip?: string): boolean {
    const p = this.parties?.playerParty;
    if (this.quiet || !p || (d && !p.members.includes(d.id))) return false;
    const now = this.g.now;
    let s: AgentState | null = null;
    let seen = 0;
    for (const id of p.members) {
      if (isPlayerRef(id) || id === d?.id || id === skip) continue;
      const m = this.byId(id);
      if (!m || !m.online || m.hp <= 0 || now - m.lastChat < PLAYER_QUIET) continue;
      if (this.r.int(0, seen++) === 0) s = m;
    }
    if (!s) return false;
    const ref = d ? d.id : refOf(this.g);
    return this.director.partyDeed(cause, p.id, p.color, s, this.toneOf(s, ref), d, d ? this.toneOf(d, s.id) : 'plain', { d: d ? d.name : this.g.p.name, ...vars });
  }

  reactToPlayerLevel(skill: SkillId, lvl: number) {
    if (lvl % 5 !== 0 && lvl < 10) return;
    const name = SKILL_BY_ID[skill].name;
    // the realm hears of the big ones (as before); whoever stands near saw it anyway
    const loud = this.r.chance(lvl % 10 === 0 ? 0.8 : 0.35);
    if (loud) this.g.say('', `${this.g.p.name} reached ${name} ${lvl}.`, 'event', '#7dff9a');
    // chat8: the player's partymates notice first, on the party channel
    if (!this.quiet && this.parties.playerParty && this.r.chance(0.7) && this.partyDeed('level', null, { skill: name, lvl })) return;
    if (this.r.chance(lvl % 10 === 0 ? 0.9 : 0.6) && this.talkAboutPlayer('level', { skill: name, lvl })) return;
    if (loud) this.farCheer(FAR_LEVEL, { skill: name.toLowerCase(), lvl });
  }

  reactToPlayerDrop(it: Item) {
    if (this.r.chance(0.8) && this.talkAboutPlayer('drop', { item: it.name, rarity: itemRarityName(it).toLowerCase() })) return;
    this.farCheer(FAR_DROP, { rarity: RARITY_NAMES[it.rarity].toLowerCase() });
  }

  /** chat7: the player was credited with an elite kill (elites.ts); onlookers may talk about it. */
  reactToPlayerElite(m: { name: string; def: { name: string } }) {
    if (this.r.chance(0.85)) this.talkAboutPlayer('elite', { mob: m.name, kind: m.def.name.toLowerCase() });
  }

  // ---------------------------------------------------------------- events from the game
  private made: MadeTrade | null = null;
  onTrade(mat: string, price: number, _q: number, buyer: string, seller: string) {
    const b = this.byId(buyer);
    const s = this.byId(seller);
    // chat9: what the buyer thought one was worth, before this fill teaches them (a read: no draw, no change)
    const worth = b ? b.beliefs[mat] : 0;
    // buyer got it: could probably pay a bit less next time
    if (b) b.beliefs[mat] = clampBelief(mat, b.beliefs[mat] * 0.85 + price * 0.97 * 0.15);
    // seller sold: maybe ask more next time
    if (s) s.beliefs[mat] = clampBelief(mat, s.beliefs[mat] * 0.85 + price * 1.04 * 0.15);
    this.bonds.onTrade(buyer, seller, b, s);
    // N6: two adventurers who really traded sometimes talk it over (a thread the chat director paces)
    // (`made`: what the chat may read the reason of the trade from; tradewhy.ts)
    const made: MadeTrade | null = b && b.online && !this.quiet ? { id: mat, price, qty: _q, buyer: b, seller: s ?? undefined, home: b.home?.want?.[mat] } : null;
    if (b && s && b.online && s.online && !this.quiet && this.r.chance(0.35)) {
      this.made = made;
      this.director.thread('trade', b, s, { mat: MAT[mat].name, qty: _q, price: Math.max(1, Math.round(price)), goods: goodsName(mat, _q), sort: mat.split('_')[0] }, TRADE_DONE);
      this.made = null;
    }
    this.merchants.onTrade(mat, price, _q, buyer, seller, b, s);
    if (b?.home?.want) {
      const n = homeUses(this.g, b, mat, _q);
      if (n >= HOUSE_TELL && b.online && !this.quiet && this.r.chance(0.05)) this.chat(b, 'household', { goods: goodsName(mat, n) });
    }
    if (price * _q >= BIG_TRADE) {
      if (b) this.recordDeed(b, `Bought ${_q}x ${MAT[mat].name} for ${Math.round(price * _q)}g.`);
      if (s) this.recordDeed(s, `Sold ${_q}x ${MAT[mat].name} for ${Math.round(price * _q)}g.`);
      // chat8: a big sale on the post is news (the seller, or someone near them)
      if (s && s.online && !this.quiet && this.r.chance(0.5)) this.deedTalk('sale', s, { item: goodsName(mat, _q), gold: Math.round(price * _q) });
    }
    // chat9: the buyer may say what they just got (the director's side rng and own budgets: nothing else moves)
    if (b && b.online && !this.quiet && price * _q >= 1) {
      if (worth > 0 && price >= 1 && price <= worth * BUY_BARGAIN && Math.round(worth) > Math.round(price)) this.director.bought('bargain', b, goodsName(mat, _q), Math.round(price * _q), Math.round(price), Math.round(worth), 0.6, s ?? undefined);
      else this.director.bought('good', b, goodsName(mat, _q), Math.round(price * _q), 0, 0, price * _q >= BIG_TRADE ? 0.5 : 0.12, s ?? undefined, undefined, () => (made ? this.chatter.whyLine(made) : null));
    }
  }

  /** Work on their house: a deed when it has become something more, and now and then a word about the bill. */
  private homeDone(a: AgentState, w: HomeWork | null) {
    if (!w) return;
    if (w.name || w.paid >= 200) this.chatter.saw(w.name ? 'house.up' : 'house.work', a, undefined, w.name ? { home: w.name.replace(' of their own', '') } : { gold: w.paid }, 30, 900);
    if (w.name) {
      this.recordDeed(a, `Built up ${w.name}.`);
      this.homeNews(a, w.name.replace('their', 'my'));
    } else if (w.paid >= 200 && this.r.chance(0.1)) this.chat(a, 'homeWork', { gold: w.paid });
  }

  private homeSaid = -Infinity;
  /** Their own word on the realm's chat, near a player or not. Kept back only by the chat's pace, and while nobody is there to hear (catch-up). */
  private homeNews(a: AgentState, home: string) {
    const now = this.g.now;
    if (!a.online || this.away || now - this.homeSaid < HOUSE_NEWS) return;
    const quiet = this.quiet;
    this.quiet = false;
    try {
      this.chat(a, 'homeUp', { home });
    } finally {
      this.quiet = quiet;
    }
    const l = this.lastLine;
    if (l.at === now && l.from === a.name && l.ok) this.homeSaid = now;
  }

  receiveItem(a: AgentState, it: Item) {
    const slot = BASE[it.base].slot;
    const cur = a.gear[slot];
    if (levelForXp(a.xp.combat) >= Math.max(1, it.ilvl - 4) && (!cur || itemPower(it) > itemPower(cur) * 1.05)) {
      a.gear[slot] = it;
      this.restat(a);
      if (cur) this.disposeItem(a, cur);
    } else this.disposeItem(a, it);
  }

  /** Sell junk to the vendor, list the good stuff on the market. */
  /** Pieces the board holds before adventurers sell theirs to the store: more in a realm of many. */
  private boardRoom(): number {
    return this.folk ? Math.max(160, Math.round(this.agents.length / 4)) : 160;
  }

  /**
   * The board as it was last looked over (`seen`), and what each piece is (`is`: 1 a pattern's, 2 of a pattern's or a carving's name): only what is
   * new on it is looked at again.
   */
  private readonly patterned: { at: number; n: number; seen: Listing[]; is: number[] } = { at: -1, n: 0, seen: [], is: [] };
  private lookOver() {
    const ls = this.g.s.market.listings;
    const { seen, is } = this.patterned;
    for (let i = 0; i < ls.length; i++) {
      const l = ls[i];
      if (seen[i] === l) continue;
      // (some before it left the board, or it is new)
      let k = 1;
      while (k <= 8 && seen[i + k] !== l) k++;
      if (k <= 8) seen.splice(i, k), is.splice(i, k);
      else (seen[i] = l), (is[i] = (patternValue(l.item) !== undefined ? 1 : 0) | (PATTERN_NAMES.has(l.item.name) ? 2 : 0));
    }
    seen.length = is.length = ls.length;
    return this.patterned;
  }
  /** Is a pattern's piece of theirs, of this name, still on the board, or a good of theirs, of this id, on the book? */
  private readonly unsold = (a: AgentState, name: string): boolean => {
    if (MAT[name]) return ordersBy(this.g.s.market, a.id).some((o) => o.side === 'sell' && o.mat === name);
    const { seen, is } = this.lookOver();
    for (let i = 0; i < is.length; i++) if (is[i] & 2 && seen[i].seller === a.id && seen[i].item.name === name) return true;
    return false;
  };
  /** Patterns' pieces on the board: they stand beside the pieces it has room for, and push no old one to the store. Counted once a step, those listed since added. */
  private patternsListed(): number {
    const c = this.patterned;
    if (c.at !== this.g.now) {
      (c.at = this.g.now), (c.n = 0);
      if (PATTERN_NAMES.size) for (const x of this.lookOver().is) c.n += x & 1;
    }
    return c.n;
  }

  private disposeItem(a: AgentState, it: Item) {
    const m = this.g.s.market;
    // a pattern's piece goes on the board at its value to who made it, or at a plain piece's price if that is more
    const value = patternValue(it);
    if (value !== undefined && it.crafter === a.name && !isBroken(it) && this.patternsListed() < PATTERN_ROOM) {
      this.patterned.n++;
      listItem(m, this.g.now, a.id, a.name, it, Math.max(value, itemValue(it)) * (0.5 + 0.5 * (durability(it) / maxDurability(it))));
      return;
    }
    if (agentWouldDisenchant(this.r, a, it)) return this.agentDisenchantItem(a, it);
    // broken gear is never listed (nobody would buy it); worn gear is priced down by its wear
    if (it.rarity >= 1 && (m.listings.length < this.boardRoom() || m.listings.length - this.patternsListed() < this.boardRoom()) && !isBroken(it)) {
      const price = itemValue(it) * this.r.range(0.75, 1.35) * (0.5 + 0.5 * (durability(it) / maxDurability(it)));
      listItem(m, this.g.now, a.id, a.name, it, price);
    } else {
      // (Economy 9: the store pays a seller less for the tenth blade within the hour; vendorglut.ts)
      const v = vendorTake(a, GLUT_GEAR, vendorPrice(it), 1, this.g.now);
      a.gold += v;
      this.g.ledger('in', 'vendor', v);
    }
  }

  onAgentKill(id: string, m: Monster) {
    const a = this.byId(id);
    if (!a) return;
    // (a hoarwisp's half rolls for gear less often: the whole one already did)
    this.rewardAgentKill(a, m.level, m.xp, m.gold, m.def.drops, m.name, m.boss, m.half ? SPLIT_GEAR : 1, m.def, 1, undefined, ofCrew(m));
    if (m.elite) this.onAgentEliteKill(a, m);
    this.chatter.fought(a, m);
  }

  /**
   * An adventurer of a company is paid for `m` (Game.killMonster; docs/design/realm-parties.md §2.5), whoever struck last
   * (`last`: they did): xp, gold and every chance by their weight, a named beast's spoils whole. Their company is told what they got.
   */
  payMate(id: string, m: Monster, w: number, last: boolean) {
    const a = w > 0 ? this.byId(id) : undefined;
    if (!a) return;
    const got: Got = { xp: 0, gold: 0, gear: 0 };
    this.rewardAgentKill(a, m.level, m.xp * w, m.gold * w, m.def.drops, m.name, m.boss, m.half ? SPLIT_GEAR : 1, m.def, w, got, ofCrew(m));
    if (m.elite) this.onAgentEliteKill(a, m, spoilsWeight(m, lv(a, 'combat'), w), got, last);
    this.band?.earned(id, got.xp, got.gold, got.gear, got.item);
  }

  /**
   * An agent really killed an elite: a bonus gear roll and a chat line about it. For one of a company the special and the
   * fang go by the chance of their weight `w`, and only who struck last (`last`) says it.
   */
  private onAgentEliteKill(a: AgentState, m: Monster, w = 1, got?: Got, last = true) {
    const it = randomDrop(this.r, m.level + 1, this.stats(a).magicFind, ELITE_LOOT.rarityBonus, m.def.lean);
    if (it.rarity > a.bestDrop) a.bestDrop = it.rarity;
    this.recordDeed(a, last ? `Slew the elite ${m.name}.` : `Helped bring down the elite ${m.name}.`);
    this.partyLoot(a, it);
    const special = (w >= 1 || this.r.chance(w)) && this.maybeSpecial(a, m.level + 1, 'elite', m.name, m.def);
    if (got) got.gear += special ? 2 : 1;
    // its fang, for the Trophy Lodge (Talismanry 2)
    if (this.r.chance(FANG_CHANCE * w)) a.bag[ELITE_FANG] = (a.bag[ELITE_FANG] ?? 0) + 1;
    if (!last || !a.online || this.quiet) return;
    this.r.pick(ELITE_KILL_LINES); // (the sim's own draw stays)
    // chat7: through the chat director's budgets (was said unconditionally)
    const words = this.director.allow(a, Prio.Rare) && this.chatter.own(ELITE_KILL_LINES, true);
    if (words) this.g.say(a.name, fillLine(words, { mob: m.name, kind: m.def.name.toLowerCase() }), 'world');
  }

  rewardAgentKill(a: AgentState, level: number, xp: number, gold: number, drops: DropRow[], mobName: string, boss = false, gearMul = 1, def?: MonsterDef, w = 1, got?: Got, crew = false) {
    a.kills++;
    teleAgentKill(this.g.s, mobName);
    // (`boss`: a share of a Rift guardian or a colossus, live or in a catch-up)
    if (boss) seenOnRoad(this.g, 'giant', a.name);
    if ((a.gear.weapon && wearItem(a.gear.weapon, KILL_WEAR)) || wearRandom(this.r, a.gear, HIT_WEAR * 3)) this.restat(a);
    // ML2: a mending kit from the pack when the gear runs low out here (cheaper than the walk back to the smith)
    if (a.bag.kit_mend_0 || a.bag.kit_mend_1 || a.bag.kit_mend_2 || a.bag.kit_mend_3 || BOOK_KITS.some((k) => a.bag[k] > 0)) this.agentMendKit(a, KIT_LIVE_BELOW);
    const xp0 = a.xp.combat;
    this.addXp(a, 'combat', xp);
    gold *= this.guilds.goldMult(a.id);
    a.gold += gold;
    if (got) (got.xp += a.xp.combat - xp0), (got.gold += gold);
    this.g.ledger('in', 'monster gold', gold);
    this.merchants.earn(a, 'f', gold);
    for (const d of drops) {
      // (monster lore: an `own` row is for players only, skipped before the draw)
      let q: number;
      if (d.late) {
        // (the item book's: dice of its own, bookdrops.ts)
        q = crew ? 0 : agentPart(this.g, a, d as BookRow, def?.zone, w);
        if (!q) continue;
      } else {
        if (d.own || !this.r.chance(scaleChance(d.chance, w))) continue;
        q = this.r.int(d.min, d.max);
      }
      // rare materials found in a party are rolled for like notable gear (parties.ts); boss spoils are
      // already shared out per contributor (rifts, world bosses), so those stay with their finder
      const win = !boss && this.parties && !this.quiet && this.parties.partyOf(a.id) ? this.parties.matRoll(a, d.id, q) : a.id;
      if (win === a.id) a.bag[d.id] = (a.bag[d.id] ?? 0) + q;
      else this.g.giveMat(win, d.id, q);
      // a find worth telling: rare enough, and not the kind's trade good
      const told = this.director.beastLines;
      if (def && !boss && d.chance <= BEAST_TUNING.hearsay && d.id !== def.drops[0].id) this.tellFind(win === a.id ? a : this.byId(win), d.id, def);
      // a part of the item book, in its own words (bookdrops.ts), unless it was just told as that
      if (d.late && told === this.director.beastLines) bookSaid(this.g, win === a.id ? a : this.byId(win), 'part', { part: MAT[d.id].name, beast: def?.name ?? mobName });
    }
    if (this.r.chance(boss ? 1 : 0.18 * gearMul * w)) {
      const st = this.stats(a);
      const it = randomDrop(this.r, level, st.magicFind, boss ? 1.5 : 0, def?.lean);
      if (got) {
        got.gear++;
        if (it.rarity === 2) got.item = `[${it.name}]`;
      }
      if (it.rarity > a.bestDrop) a.bestDrop = it.rarity;
      if (boss) this.recordDeed(a, `Helped bring down ${mobName}.`);
      if (it.rarity >= 2) this.recordDeed(a, `Found ${RARITY_NAMES[it.rarity]} [${it.name}] on a ${mobName}.`);
      if (it.rarity >= 3 && a.online && !this.quiet) {
        this.chat(a, 'rareDrop', { item: `[${it.name}]`, mob: mobName }, true);
        this.g.say('', `${a.name} found ${RARITY_NAMES[it.rarity]}: [${it.name}]`, 'loot', RARITY_COLORS[it.rarity]);
        this.bonds.onRareFind(a, `[${it.name}]`);
      }
      this.partyLoot(a, it);
    }
    if (boss) this.maybeSpecial(a, level + 2, 'rift', mobName, def);
  }

  /** Monster lore: `a` may tell of a good they really just got from a beast, where a player is there to hear of it. */
  private tellFind(a: AgentState | undefined, id: string, def: MonsterDef) {
    if (this.quiet || !a?.online || !this.playerHears(a)) return;
    this.director.beastFind(a, MAT[id].name, def.name);
  }

  /** Is a player within sight of `a` (none below ground), or in their party? */
  private playerHears(a: AgentState): boolean {
    const g = this.g;
    const party = this.parties?.partyOf(a.id);
    let hears = false;
    g.eachPlayer(() => {
      hears ||= (!g.delve && dist(a.x, a.y, g.p.x, g.p.y) <= PLAYER_SIGHT) || !!party?.members.includes(g.actor.ref);
    });
    return hears;
  }

  /** A rare roll for a unique / set piece; announced in chat when it really happens. */
  private maybeSpecial(a: AgentState, ilvl: number, src: SpecialSource, mobName: string, def?: MonsterDef): boolean {
    const sp = rollSpecialDrop(this.r, ilvl, src, this.stats(a).magicFind);
    if (!sp) return false;
    if (sp.rarity > a.bestDrop) a.bestDrop = sp.rarity;
    this.recordDeed(a, `Found the ${itemRarityName(sp)} item [${sp.name}] on ${mobName}.`);
    if (a.online && !this.quiet) {
      // monster lore: the unique a beast carries is told with the beast
      const carried = def?.carry && sp.uniqueId === def.carry ? def : null;
      const on = !carried ? '' : carried.regional ? ` on ${carried.regional.title}` : ` on ${/^[AEIOU]/.test(carried.name) ? 'an' : 'a'} ${carried.name}`;
      this.g.say('', `${a.name} found ${itemRarityName(sp)} [${sp.name}]${on}!`, 'loot', itemColor(sp));
      this.bonds.onRareFind(a, `[${sp.name}]`);
    }
    this.partyLoot(a, sp);
    return true;
  }

  /** Notable gear (rare+) found while in a party is rolled for among the members close by (parties.ts). */
  private partyLoot(a: AgentState, it: Item) {
    const win = it.rarity >= 2 && this.parties ? this.parties.lootRoll(a, it) : a.id;
    if (win === a.id) this.receiveItem(a, it);
    else this.g.giveItem(win, it);
  }

  /** Public entry for systems outside the sim (e.g. contract rewards). */
  grantXp(a: AgentState, s: SkillId, amount: number) {
    this.addXp(a, s, amount);
  }

  addXp(a: AgentState, s: SkillId, amount: number) {
    const before = lv(a, s);
    const gain = amount * (this.guilds?.xpBoost(a.id, s, amount) ?? 1) * seasonXp(this.g, s);
    a.xp[s] += gain;
    teleAgentXp(this.g.s, s, gain);
    // perf 3f: xp still inside the old level's band is the same level (most gains are), without a second search
    const after = inLevelBand(a.xp[s], before) ? before : lv(a, s);
    if (after > before) {
      if (s === 'combat') this.restat(a);
      if (after % 5 === 0 || after >= 40 || s === 'combat') this.recordDeed(a, `Reached ${SKILL_BY_ID[s].name} ${after}.`);
      if (a.online && (after % 5 === 0 || after >= 30) && this.r.chance(0.5)) this.chat(a, 'levelUp', { skill: SKILL_BY_ID[s].name.toLowerCase(), lvl: after });
      // chat8: the player's partymates cheer a member's milestone on the party channel
      const pp = this.parties?.playerParty;
      if (pp && a.online && !this.quiet && (after % 5 === 0 || after >= 30 || s === 'combat') && pp.members.includes(a.id) && this.r.chance(0.6)) this.partyDeed('level', a, { skill: SKILL_BY_ID[s].name, lvl: after });
    }
  }

  hurtAgent(id: string, dmg: number, m: Monster) {
    const a = this.byId(id);
    if (!a || !a.online) return;
    const st = this.stats(a);
    // a leather jerkin's grain: now and then the blow finds only air (rolled only for those wearing one)
    if ((st.evasion ?? 0) > 0 && this.r.chance(Math.min(EVASION_CAP, st.evasion!) / 100)) return;
    const bulwark = (this.runtime(a).attune?.has('edge_bulwark') ? 0.88 : 1) * (this.parties?.takenMul(id) ?? 1);
    a.hp -= Math.max(1, dmg * bulwark * (1 - st.armor / (st.armor + 40 + m.level * 8)) * (1 - Math.min(60, st.ward ?? 0) / 100));
    this.band?.blow(id);
    if (a.hp < st.maxHp * 0.45) this.agentEat(a);
    if (a.hp <= 0) {
      const at = { x: a.x, y: a.y }; // (where they fell: they wake in town)
      this.agentDie(a, m.name);
      this.folk?.fell(a, m.def.name, at);
      this.band?.fell(a.id);
    }
  }

  private agentEat(a: AgentState) {
    // (a deep delver's stew is for the Stair: opened up here only when nothing else is left to eat)
    const save = (a.bag[STAIR_STEW] ?? 0) > 0 && savesForStair(a) && HEALS.some((h) => h !== STAIR_STEW && (a.bag[h] ?? 0) > 0);
    for (let i = HEALS.length - 1; i >= 0; i--) {
      if (save && HEALS[i] === STAIR_STEW) continue;
      if ((a.bag[HEALS[i]] ?? 0) > 0) {
        a.bag[HEALS[i]]--;
        if (a.bag[HEALS[i]] <= 0) delete a.bag[HEALS[i]];
        a.hp = Math.min(this.stats(a).maxHp, a.hp + MAT[HEALS[i]].heal!);
        return true;
      }
    }
    return false;
  }

  /** Maybe drink a tonic from the bag that suits the coming task. */
  private agentDrinkTonic(a: AgentState, use: 'fight' | 'gather', chance = 0.6): boolean {
    const rt = this.runtime(a);
    if ((rt.tonicUntil ?? 0) > this.g.now || !this.r.chance(chance)) return false;
    const id = Object.keys(a.bag).find((k) => a.bag[k] > 0 && MAT[k]?.buff && !(k === STAIR_TONIC && savesForStair(a)) && (TONIC_USE[use].includes(MAT[k].buff!.stat) || (use === 'fight' && BOOK_HUNT_TONICS.has(k))));
    if (!id) return false;
    a.bag[id]--;
    if (a.bag[id] <= 0) delete a.bag[id];
    const until = this.g.now + MAT[id].buff!.dur;
    rt.stats = applyTonics(applyAttuneSet(computeStats(a.xp, a.gear), rt.attune ?? new Set()), [{ id, until }], this.g.now);
    rt.tonicUntil = until;
    return true;
  }


  /**
   * Stonewright: maybe hone the blade before a fight with a hone from the bag (the best one carried). The edge sits on
   * the agent's computed stats until they are next worked out (a tonic, a level, new gear): a coarse stand-in for the
   * player's timed edge, cheap and with nothing saved.
   */
  private agentHone(a: AgentState) {
    const id = HONES.find((h) => (a.bag[h] ?? 0) > 0);
    if (!id || !this.r.chance(0.5)) return;
    if (--a.bag[id] <= 0) delete a.bag[id];
    this.runtime(a).stats.dmg *= 1 + MAT[id].edge!.value / 100;
  }

  private agentDie(a: AgentState, by: string) {
    a.deaths++;
    teleAgentDeath(this.g.s, by);
    this.recordDeed(a, `Was slain by a ${by}.`);
    const lost = Math.floor(a.gold * 0.1);
    a.gold -= lost;
    this.g.ledger('out', 'death', lost);
    if (wearAll(a.gear, DEATH_WEAR).length) this.restat(a);
    a.hp = this.stats(a).maxHp;
    this.placeInTown(a, 3);
    const rt = this.runtime(a);
    rt.path = [];
    rt.target = null;
    a.task = { kind: 'idle', until: 0 };
    for (const m of this.g.monsters) if (m.target === a.id) m.target = null;
    this.parties.onDeath(a, by);
    if (this.r.chance(0.5)) this.chat(a, 'death', { mob: by });
  }

  // ---------------------------------------------------------------- rifts
  private updateRift() {
    const R = this.g.s.rift;
    const now = this.g.now;
    if (!R.active && now >= R.opensAt) {
      // open near the player's zone so they can join
      const pz = Math.max(1, this.g.world.zoneAt(this.g.p.x, this.g.p.y));
      const z = Math.max(1, Math.min(4, pz + this.r.pick([-1, 0, 0, 0, 1])));
      const sps = this.g.world.spawners.filter((s) => this.g.world.zoneAt(s.x, s.y) === z && !s.def.nests);
      const sp = this.r.pick(sps);
      const boss = this.r.pick(RIFT_BOSSES);
      R.active = true;
      R.x = sp.x + 0.5;
      R.y = sp.y + 0.5;
      R.zone = z;
      R.level = ZONES[z].maxLevel;
      R.bossName = boss.name;
      R.bossIdx = RIFT_BOSSES.indexOf(boss);
      R.closesAt = now + 480;
      R.contrib = {};
      this.riftBoss = this.g.spawnBoss(R.x, R.y, R.level, boss.name, boss.color, boss.accent);
      R.bossHp = R.bossMaxHp = this.riftBoss.maxHp;
      this.g.say('', `A Rift has torn open in ${ZONES[z].name}! ${boss.name} emerges. (Level ${R.level})`, 'event', '#ff4fd8');
      this.g.toast(`A Rift opened in ${ZONES[z].name}!`, '#ff4fd8');
      this.g.emit('sfx', 'rift');
      const a = this.r.pick(this.online());
      if (!riftRally(this.g, R.x, R.y, R.level, z) && a) this.chat(a, 'riftOpen', { zone: ZONES[z].name }, true);
    } else if (R.active) {
      if (!this.riftBoss) this.riftBack();
      if (!this.riftBoss || this.riftBoss.dead) {
        if (!this.riftBoss) this.closeRift(false); // lost after reload
      } else if (now > R.closesAt) {
        this.riftBoss.dead = true;
        this.closeRift(false);
      }
    }
  }

  /** S3.6c: a shared realm that restarted while a rift was open: its guardian is where it was, as hurt as it was. (Solo a reload ends it.) */
  private riftBack() {
    const R = this.g.s.rift;
    const boss = RIFT_BOSSES[R.bossIdx];
    if (!this.g.keeper || !boss || this.g.now > R.closesAt || !(R.bossHp > 0) || !(R.bossMaxHp >= R.bossHp)) return;
    this.riftBoss = this.g.spawnBoss(R.x, R.y, R.level, boss.name, boss.color, boss.accent);
    restoreRiftBoss(this.riftBoss, R);
  }

  private closeRift(won: boolean) {
    const R = this.g.s.rift;
    R.active = false;
    R.opensAt = this.g.now + this.r.range(900, 1500);
    this.riftBoss = null;
    if (!won) this.g.say('', `The Rift in ${ZONES[R.zone].name} collapsed. ${R.bossName} slipped away.`, 'event', '#b08ab0');
    for (const a of this.agents) if (a.task.kind === 'rift') a.task = { kind: 'idle', until: 0 };
  }

  onRiftBossKilled(m: Monster) {
    const R = this.g.s.rift;
    const total = Object.values(R.contrib).reduce((s, v) => s + v, 0) || 1;
    const ranked = Object.entries(R.contrib).sort((a, b) => b[1] - a[1]);
    this.g.say('', `${R.bossName} has fallen! The Rift seals itself.`, 'event', '#ff4fd8');
    if (ranked.length) {
      const top = ranked
        .slice(0, 3)
        .map(([id, v]) => {
          const pa = actorOf(this.g, id);
          return `${pa ? charOf(this.g, pa).name : this.byId(id)?.name ?? '?'} (${Math.round((v / total) * 100)}%)`;
        })
        .join(', ');
      this.g.say('', `Top damage: ${top}`, 'event', '#ffb0ee');
    }
    this.bonds.onRiftRanking(ranked);
    for (const [id, v] of ranked) {
      const share = v / total;
      const pa = actorOf(this.g, id);
      if (pa) {
        if (share >= 0.03) {
          this.g.withActor(pa, () => {
            this.g.p.stats.rifts++;
            this.g.act('rift');
            this.g.rewardPlayerKill(m, Math.min(1.5, share * 2));
            this.g.checkGoals();
          });
        }
      } else if (!isPlayerRef(id)) {
        const a = this.byId(id);
        if (a && share >= 0.03) {
          this.rewardAgentKill(a, m.level, m.xp * share * 2, Math.round(m.gold * share), m.def.drops, m.name, true);
          for (const boss of ['rift', `rift:${m.name}`]) agentSpoils(this.g, a, boss);
        }
      }
    }
    const a = this.r.pick(this.online());
    if (a) this.chat(a, 'riftDone', {}, true);
    this.closeRift(true);
  }

  // ---------------------------------------------------------------- R2-live: a chunked realm (docs/design/r2-live.md §3)
  /** The realm's first adventurers, and six quiet hours of their trade behind them (startFolk). */
  people() {
    this.seedPopulation();
    this.catchUp(6 * 3600);
  }

  /**
   * `update` for a chunked realm: only what works on its map; the rest is closed there. Each part is guarded on its own
   * (`part`), so no error of one reaches the tick.
   */
  private realmUpdate(dt: number) {
    this.part('replies', this.sayQueued, dt);
    this.part('sessions', this.realmSessions, dt);
    this.part('arrivals', this.arrive, dt);
    this.part('guilds', this.realmGuilds, dt);
    this.part('market', this.realmMarket, dt);
    this.part('idle', this.idleChatter, dt);
    this.part('steps', this.farTick, dt);
    this.part('history', this.realmHistory, dt);
    this.part('crofts', this.realmCrofts, dt);
  }

  /** Run one part of `realmUpdate` (a method: no closure per tick). One that throws rests for a minute. */
  private part(name: string, fn: (this: Sim, dt: number) => void, dt: number) {
    if (this.g.now < (this.partRest.get(name) ?? 0)) return;
    const quiet = this.quiet;
    try {
      fn.call(this, dt);
    } catch (e) {
      this.partRest.set(name, this.g.now + 60);
      this.folkError(name, e);
    } finally {
      this.quiet = quiet;
    }
  }

  /** Tell the host of an error, once per place and message. */
  private folkError(where: string, e: unknown) {
    const key = where + (e instanceof Error ? e.message : String(e));
    if (this.folkSeen.has(key)) return;
    if (this.folkSeen.size >= 200) this.folkSeen.clear();
    this.folkSeen.add(key);
    this.onFolkError?.(where, e);
  }

  /** An adventurer's own error costs that adventurer an hour offline, nobody else anything. */
  private benchAdventurer(a: AgentState, e: unknown) {
    if (this.index.get(a.id) === a) {
      this.setOnline(a, false);
      this.schedule(a, this.g.now + 3600);
    }
    this.folkError('adventurer', e);
  }

  /** S3.5b: the crofts' own trade, each owner in turn (nothing without a croft on the map). */
  private realmCrofts() {
    homesteadSimTick(this.g);
  }

  private realmSessions() {
    const now = this.g.now;
    const target = this.onlineTarget();
    const onlineNow = this.onlineCount();
    const due = this.wheel.due(now);
    if (due.length > 1) due.sort((x, y) => this.orderOf(x) - this.orderOf(y));
    for (const a of due) {
      try {
        this.session(a, now, target, onlineNow);
      } catch (e) {
        this.benchAdventurer(a, e);
      }
    }
  }

  private realmGuilds(dt: number) {
    this.guilds.update(dt);
  }

  /** The market's beat (every 5 s, as `update`'s): the book, its talk, contracts and needs. */
  private realmMarket(dt: number) {
    this.marketTick -= dt;
    if (this.marketTick > 0) return;
    this.marketTick = 5;
    this.expireBook();
    this.marketChatter();
    this.bondChatter();
    this.ties.update();
    this.merchants.tick();
    this.boardTick();
  }

  private realmHistory() {
    this.g.history.tick();
  }

  /** Queued replies whose moment has come. */
  private sayQueued() {
    const g = this.g;
    const now = g.now;
    for (let i = this.replyQueue.length - 1; i >= 0; i--) {
      const q = this.replyQueue[i];
      if (now >= q.at) {
        const pa = actorOf(g, q.to);
        // (R2-live: a closed line is dropped here; a player's own words never pass through this queue)
        if (!this.closedLine(q.text) && (!q.turn || this.turnHolds(q.from, q.turn))) {
          const refused = this.pace.dropped;
          this.answering = !!q.answer;
          this.turnNow = q.turn;
          if (pa) g.withActor(pa, () => g.say(q.from, q.text, q.kind ?? 'world', q.color));
          else if (!q.to) g.say(q.from, q.text, q.kind ?? 'world', q.color);
          this.answering = false;
          this.turnNow = undefined;
          if (q.turn && this.pace.dropped !== refused) q.turn.over = true; // (no answer to what was not said)
        }
        this.replyQueue.splice(i, 1);
      }
    }
  }

  /**
   * May the turn of an exchange that is due still be said? Its speaker online and alive, and, face to face, still by
   * where it began. Once not, the exchange is over.
   */
  private turnHolds(from: string, x: Exchange): boolean {
    if (x.over) return false;
    const a = this.agents.find((q) => q.name === from);
    const holds = !!a && a.online && a.hp > 0 && (!x.at || (Math.abs(a.x - x.at.x) <= HEARING && Math.abs(a.y - x.at.y) <= HEARING));
    if (!holds) x.over = true;
    return holds;
  }

  /**
   * Game.say asks before a line is heard: on a realm the adventurers' pace holds (`ChatPace`), and the game's words to a
   * player hush it as theirs do. The solo game keeps its own pace.
   */
  paced(from: string, text: string, kind: ChatMsg['kind'], own: boolean): boolean {
    if (!this.folk) return true;
    const g = this.g;
    if (!from) {
      if (own || (kind === 'system' && g.actor !== g.keeper)) this.pace.hush(g.now);
      return true;
    }
    if (own || kind === 'me' || kind === 'event' || kind === 'loot') return true;
    // (a guild's or a party's line is told to each of its players in turn: one line)
    const l = this.lastLine;
    if (l.at !== g.now || l.from !== from || l.text !== text) Object.assign(l, { at: g.now, from, text, ok: this.pace.allow(g.now, this.answering || kind === 'whisper', this.turnNow) });
    return l.ok;
  }

  /** New blood: one arrival when the realm's timer is due and there is room. */
  private arrive() {
    const g = this.g;
    const now = g.now;
    if (now > g.s.nextAgentAt) {
      // (R2-live: twice as often while the realm has fewer than it was meant to begin with)
      g.s.nextAgentAt = now + this.r.range(600, 1500) * (this.filling() ? 0.5 : 1);
      if (this.roomForArrival()) {
        const a = this.newcomer();
        this.setOnline(a, true);
        this.schedule(a, now + a.sessionLen);
        const z = this.placeArrival(a);
        if (lv(a, 'cultivation') >= HOMESTEAD_LEVEL) g.say('', `${a.name}, a grower from the outlying farms, has settled in the realm.`, 'event', '#c8e07a');
        else if (this.combatLevel(a) >= 9) g.say('', `${a.name} has entered the realm for the first time, a seasoned wanderer sighted in ${this.folk ? g.world.placeName!(a.x, a.y) : ZONES[z].name}.`, 'event', '#9fd0ff');
        else g.say('', `${a.name} has entered the realm for the first time.`, 'event', '#9fd0ff');
        if (this.r.chance(0.6)) {
          this.chat(a, 'newPlayer', {}, true);
          const vet = this.r.pick(this.online().filter((x) => x !== a));
          if (vet) {
            const at = now + this.r.range(3, 9);
            let text = this.welcomeLine(a);
            for (let i = 0; i < 4 && this.closedLine(text); i++) text = this.welcomeLine(a);
            if (!this.closedLine(text)) this.replyQueue.push({ at, from: vet.name, text, turn: {} });
          }
        }
      }
    }
  }

  private welcomeLine(a: AgentState): string {
    const drawn = this.r.pick(CHAT.welcomeNew);
    return (this.chatter.welcome() ?? drawn).split('{p}').join(a.name);
  }

  /** Orders past their time leave the book; their owners' beliefs take the hint. */
  private expireBook() {
    const g = this.g;
    const expired = expireOrders(g.s.market, g.settlement, g.now);
    for (const o of expired) {
      const a = this.byId(o.owner);
      if (!a) continue;
      a.beliefs[o.mat] = clampBelief(o.mat, a.beliefs[o.mat] * (o.side === 'sell' ? 0.9 : 1.1) ** placements(o));
    }
  }

  /** The adventurers' part in the boards: contracts and needs. */
  private boardTick() {
    const g = this.g;
    const posted = g.s.contracts.nextId;
    if (tickContracts(g.s, g.roster, notAsked(g)).length || posted !== g.s.contracts.nextId) g.emit('contracts');
    agentsTakeContracts(g, this.r, 0.006, true);
    needsTick(g, 5, true); // adventurers' needs: post, raise, fill (needs.ts)
    seasonWorkTick(g, false), raisingTick(g, false); // the season's work and its crew
  }

  private idleChatter(dt: number) {
    if (this.r.chance(dt / 40)) {
      const on = this.online();
      if (on.length) this.chat(this.r.pick(on), 'idle');
    }
    if (!this.quiet) this.chatter.tick();
  }

  /**
   * A page of the realm: the adventurers are the server's. `list` is who is in it (net/folkview.ts); the indexes
   * follow. A page runs no sessions, so the wheel stays empty.
   */
  mirrorAgents(list: AgentState[]) {
    this.mirrored = true;
    this.g.s.agents = list;
    this.index.clear();
    this.names.clear();
    this.grid.clear();
    this.onl = [];
    this.onlOps.length = 0;
    for (const a of list) {
      this.index.set(a.id, a);
      this.names.set(a.name, (this.names.get(a.name) ?? 0) + 1);
      this.order.set(a, this.nextOrder++);
      if (this.scaled && a.online) {
        this.grid.put(a);
        this.onl.push(a);
      }
    }
    for (const id of this.rt.keys()) if (!this.index.has(id)) this.rt.delete(id);
  }

  // ---------------------------------------------------------------- R2-live: the bodies' doors (realm/folk.ts)
  runtimeOf(a: AgentState): Runtime {
    return this.runtime(a);
  }
  /** `ask`: may one more path be looked for this tick (it counts the ones it grants)? */
  liveFight(a: AgentState, rt: Runtime, m: Monster, dt: number, ask: () => boolean) {
    this.attack(a, rt, m, dt, ask);
  }
  /** Only with a charged `rt.node` (else `doGather` would look over the whole map for one). */
  liveGather(a: AgentState, rt: Runtime, dt: number) {
    this.doGather(a, rt, dt);
  }
  liveEat(a: AgentState): boolean {
    return this.agentEat(a);
  }

  // ---- the town's counters (docs/design/town/people.md §3)
  /** Where they would craft now: the station of the recipe they would make; null with nothing to make. */
  benchFor(a: AgentState): Station['id'] | null {
    return this.pickRecipe(a)?.station ?? null;
  }
  /**
   * The first of these goods `a` is short of: for the stock they mean to build up (their goal), or for the crafts they
   * practise, by what they bid for at the Post (`tradeAtPost`, the same callings).
   */
  shortOf(a: AgentState, ids: readonly string[]): string | undefined {
    const { goal } = a;
    if (goal?.kind === 'mat' && ids.includes(goal.mat ?? '') && (a.bag[goal.mat!] ?? 0) < (goal.qty ?? 0)) return goal.mat;
    if (a.personality !== 'crafter' && a.personality !== 'merchant' && a.personality !== 'hunter') return undefined;
    const needs: Record<string, number> = {};
    craftInputWants(a, this.g.s.market, this.g.now, seasonBrew(this.g), needs, {}, {}, absentGoods(this.g));
    return ids.find((id) => (needs[id] ?? 0) > (a.bag[id] ?? 0));
  }
  /** Mend whatever is worn under MEND_AT: with a kit from the pack first, as on every step, if it is worth it; the rest at the smith's. */
  mendAt(a: AgentState, aloud = false) {
    if (!aloud) return this.hushed(() => this.mendAt(a, true));
    this.agentMendKit(a, MEND_AT);
    this.repairGear(a, MEND_AT);
  }
  /**
   * Book `n` owed steps of that work, one by one (the last may be a part of one): the coarse step's own calls, later.
   * `aloud`: they stand at that counter and may be heard; else nothing is said.
   */
  payOwed(a: AgentState, kind: OwedKind, n: number, aloud = false) {
    if (!aloud) return this.hushed(() => this.payOwed(a, kind, n, true));
    const step = this.g.realm.pop.lod.farStep;
    for (; n > 1e-6; n--) {
      if (kind === 'trade') this.tradeAtPost(a);
      else this.abstractAct(a, step * Math.min(1, n), kind === 'craft' ? 'craft' : undefined);
    }
  }
  /** Do it without a word. */
  private hushed(fn: () => void) {
    const quiet = this.quiet;
    this.quiet = true;
    try {
      fn();
    } finally {
      this.quiet = quiet;
    }
  }

  // ---------------------------------------------------------------- main loop
  update(dt: number) {
    if (this.folk) return this.realmUpdate(dt);
    const g = this.g;
    const now = g.now;
    // queued replies
    this.sayQueued();
    // sessions: log in / log out
    const target = this.onlineTarget();
    const onlineNow = this.onlineCount();
    if (this.scaled) {
      // the wheel's due toggles, in realm order (what the scan below would visit)
      const due = this.wheel.due(now);
      if (due.length > 1) due.sort((x, y) => this.orderOf(x) - this.orderOf(y));
      for (const a of due) this.session(a, now, target, onlineNow);
    } else
      // (a copy, as a session may take one off the list; on most ticks nobody's turn has come)
      for (const a of this.agents.some((x) => !(now < x.toggleAt)) ? [...this.agents] : NO_ONE) {
        if (now < a.toggleAt) continue;
        this.session(a, now, target, onlineNow);
      }
    // new blood
    this.arrive();
    this.updateRift();
    this.parties.update(dt);
    this.guilds.update(dt);
    huntersTick(g, dt);
    travelTick(g, dt);
    placesSimTick(g);
    outpostSimTick(g);
    haulSimTick(g);
    homesteadSimTick(g);
    roadCampTick(g, dt);
    // market
    this.marketTick -= dt;
    if (this.marketTick <= 0) {
      this.marketTick = 5;
      this.expireBook();
      // (the scale path's T2 adventurers do their upkeep in their coarse step)
      if (!this.scaled)
        for (const a of this.agents) {
          if (!a.online) continue;
          this.upkeep(a, 5);
          this.ties.tick(a);
          this.bonds.tick(a);
          if ((Math.abs(a.x - TOWN_X) < 12 && Math.abs(a.y - TOWN_Y) < 12) || g.world.inOutpost(a.x, a.y)) this.repairGear(a, 0.75);
        }
      this.marketChatter();
      this.bondChatter();
      this.ties.update();
      this.merchants.tick();
      this.boardTick();
      tickGatherings(g, 5, false);
      if (tickGranary(g, this.r)) g.emit('field');
    }
    // idle chatter
    this.idleChatter(dt);
    // agents
    // (scale path: T2 adventurers stand still between the sim's own placements, which keep the grid; R2.3's live ones
    // re-bin after their update)
    if (this.scaled) this.farTick(dt);
    else for (const a of this.agents) if (a.online) this.updateAgent(a, dt);
  }

  /** One adventurer's due session toggle: log out (or hold for a party fight), leave the realm, or log in. */
  private session(a: AgentState, now: number, target: number, onlineNow: number) {
    const g = this.g;
    if (a.online) {
      // a party member in the middle of a fight finishes it first (parties.ts, N3)
      // (so does one out with a player on the realm: realm/band.ts)
      if (this.parties.holdSession(a) || this.band?.hold(a)) {
        this.schedule(a, now + 2);
        return;
      }
      this.setOnline(a, false);
      this.schedule(a, now + a.gapLen * this.r.range(0.5, 1.5) * (onlineNow / this.agents.length > target ? 0.8 : 1.3));
      if (this.r.chance(0.25)) this.chat(a, 'bye', {}, false);
      const rt = this.runtime(a);
      rt.target = null;
      rt.path = [];
      for (const m of g.monsters) if (m.target === a.id) m.target = null;
    } else {
      if (now > a.quitAt) {
        this.removeAgent(a);
        return;
      }
      this.setOnline(a, true);
      this.schedule(a, now + a.sessionLen * this.r.range(0.5, 1.5) * (onlineNow / this.agents.length < target ? 1.3 : 0.8));
      this.placeInTown(a, 5);
      a.hp = this.stats(a).maxHp;
      a.task = { kind: 'idle', until: 0 };
      if (this.r.chance(0.3)) this.chat(a, 'greet');
      this.bonds.onLogin(a);
      this.merchants.onLogin(a);
    }
  }

  /**
   * Scale path (R2.1): every online adventurer is T2 (population2.md §3) until R2.3 brings tiers: a coarse step of
   * `lod.farStep` seconds each per `farStep`, round-robin in realm order, said quietly (T2 speaks through R2.7's scopes).
   */
  private farTick(dt: number) {
    const on = this.online();
    if (!on.length) return;
    const step = this.g.realm.pop.lod.farStep;
    this.farDue += (on.length * dt) / step;
    let k = Math.min(on.length, Math.floor(this.farDue));
    if (!k) return;
    this.farDue -= k;
    // the first one after the last stepped (realm order: a binary search on the online list)
    let lo = 0;
    let hi = on.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.orderOf(on[mid]) <= this.farLast) lo = mid + 1;
      else hi = mid;
    }
    const quiet = this.quiet;
    try {
      for (let i = lo; k > 0; i++, k--) {
        const a = on[i % on.length];
        this.farLast = this.orderOf(a);
        if (!a.online) continue;
        try {
          // R2-live: what a player near them can see happen is said; the rest is not
          this.quiet = !this.folk?.live(a);
          this.coarseStep(a, step);
        } catch (e) {
          if (!this.folk) throw e;
          this.benchAdventurer(a, e);
        }
      }
    } finally {
      this.quiet = quiet;
    }
  }

  /** One coarse step of an online adventurer (the offline catch-up's, and T2's on the scale path). */
  private coarseStep(a: AgentState, step: number) {
    if (this.folk) return this.folkStep(a, step, this.folk);
    this.abstractAct(a, step);
    // (the Hollow Stair is closed on a chunked realm)
    if (!this.g.chunked) delveCoarse(this.g, a, this.r, step);
    this.upkeep(a, step);
    this.agentMendKit(a, KIT_COARSE_BELOW);
    this.repairGear(a, 0.6);
    if (this.r.chance(0.5)) this.tradeAtPost(a);
    this.ties.coarse(a);
    this.bonds.coarse(a);
  }

  /**
   * R2-live: the same step for one with a body. It books the act the body is out doing; one at work near a player is paid by
   * real blows and nodes instead, and the time so paid since the last step comes off this one. In the streets of the town, in
   * sight of a player, counter work waits for its counter (people.md §3): the step only notes what they owe. Repairs are made
   * on arrival in town (folk.ts); here only what would fall to pieces out there is mended.
   */
  private folkStep(a: AgentState, step: number, f: FolkLink) {
    if (this.band?.has(a)) return this.mateStep(a, step, f);
    const rest = step - f.paid(a);
    const town = f.holds(a, 'self');
    const act = f.act(a);
    if (rest > 0 && !f.working(a)) {
      if (!town || (act === 'craft' && !f.holds(a, 'craft'))) this.abstractAct(a, rest, act);
      else f.owe(a, act === 'craft' ? 'craft' : 'self', rest / step);
    }
    this.upkeep(a, step);
    this.agentMendKit(a, KIT_COARSE_BELOW);
    if (!town) this.hushed(() => this.repairGear(a, MEND_NET));
    if (this.r.chance(0.5)) {
      if (f.holds(a, 'trade')) f.owe(a, 'trade');
      else this.payOwed(a, 'trade', 1, !this.quiet && f.body(a)?.at === 'market');
    }
    this.ties.coarse(a);
    this.bonds.coarse(a);
  }

  /**
   * One with a player who is not at the fight steps off a beast's mark; true: that was their tick. (Here and not in realm/folk.ts:
   * behaviors.ts imported there loads homestead.ts, which adds recipes, at another moment, and the solo game's draws change.)
   */
  offMark(a: AgentState, speed: number, dt: number): boolean {
    return sidestep(this.g, a, speed, dt, undefined, false);
  }

  /**
   * With a player (docs/design/realm-parties.md §2.2), whatever they do: no act and no visit to the Post is booked, they earn by
   * real blows alone. What those paid them is not kept for a later step.
   */
  private mateStep(a: AgentState, step: number, f: FolkLink) {
    f.paid(a);
    this.upkeep(a, step);
    this.agentMendKit(a, KIT_COARSE_BELOW);
    this.ties.coarse(a);
    this.bonds.coarse(a);
  }

  /** N6: two friends who are really together (online, a few steps apart) sometimes talk (a bond thread). */
  private bondChatter() {
    if (this.quiet || !this.r.chance(0.3)) return;
    const on = this.online();
    if (!on.length) return;
    const a = this.r.pick(on);
    if (!a.bonds) return;
    for (const id in a.bonds) {
      if (affinity(a, id) < FRIEND) continue;
      const f = this.byId(id);
      if (f && f.online && Math.abs(f.x - a.x) + Math.abs(f.y - a.y) < 16) {
        this.director.thread('bond', a, f);
        return;
      }
    }
  }

  private marketChatter() {
    const on = this.online();
    if (!on.length || !this.r.chance(0.12)) return;
    const a = this.r.pick(on);
    const m = this.g.s.market;
    const mat = this.r.pick(ROLL_MATS);
    const avgNow = avgPrice(m, mat.id, this.g.now, 1800);
    const avgOld = avgPrice(m, mat.id, this.g.now - 3600, 3600);
    if (avgNow > avgOld * 1.3 && avgNow > mat.baseValue * 1.2) return this.chat(a, 'priceUp', { mat: mat.name, price: Math.round(avgNow) }, false, 'trade');
    if (avgNow < avgOld * 0.7) return this.chat(a, 'priceDown', { mat: mat.name }, false, 'trade');
    const own = Object.entries(a.bag).find(([, q]) => q >= 10);
    if (own && this.r.chance(0.5)) return this.chat(a, 'wts', { qty: own[1], mat: MAT[own[0]].name, price: Math.round(a.beliefs[own[0]]) }, false, 'trade');
    const bid = bestBid(m, mat.id);
    if (bid && bid.owner === a.id && this.r.chance(0.5)) {
      // N6: a bidder asks someone online who really holds the good (a request thread)
      const o = on.find((x) => x !== a && (x.bag[mat.id] ?? 0) > 0);
      if (o && this.director.thread('request', a, o, { mat: mat.name, qty: bid.qty, price: Math.max(1, Math.round(bid.price)), goods: goodsName(mat.id, bid.qty) })) return;
    }
    if (bid && bid.owner === a.id) this.chat(a, 'wtb', { mat: mat.name, price: Math.round(bid.price), qty: bid.qty, skill: 'crafting' }, false, 'trade');
  }

  // ---------------------------------------------------------------- agent brain
  private bagCount(a: AgentState) {
    let n = 0;
    for (const v of Object.values(a.bag)) n += v;
    return n;
  }

  private chooseTask(a: AgentState) {
    const rtt = this.runtime(a);
    if (rtt.tonicUntil && this.g.now > rtt.tonicUntil) {
      rtt.tonicUntil = 0;
      this.restat(a);
    }
    const g = this.g;
    const now = g.now;
    const R = g.s.rift;
    const cl = lv(a, 'combat');
    const p = a.personality;
    rtt.gatherFor = null;
    if (worldBossCall(g, a)) return;
    if (caravanCall(g, a)) return;
    if (raidCall(g, a)) return;
    if (campCall(g, a)) return;
    if (gatheringCall(g, a)) return;
    if (raisingCall(g, a)) return;
    if (ruinWalkCall(g, a)) return;
    // rift?
    if (R.active && cl >= R.level - 10 && (p === 'grinder' || p === 'hunter' || this.r.chance(0.35))) {
      a.task = { kind: 'rift', until: R.closesAt };
      return;
    }
    // a notice's target: after the realm's events, a small bounded share of the band (questboard.ts)
    if (bountyCall(g, a)) return;
    const food = FOODS.reduce((s, f) => s + (a.bag[f] ?? 0), 0);
    const sellable = this.bagCount(a) - food;
    if (sellable > 45 || (this.r.chance(0.25) && sellable > 12) || ((p === 'grinder' || p === 'hunter') && food < 3 && a.gold > 60)) {
      // near the stockade out in the fen (or based there), they trade at its factor (outpost.ts)
      if (outpostTrade(g, a)) return;
      a.task = { kind: 'trade', until: now + 120 };
      return;
    }
    const w: Record<string, number> = {
      grinder: 0,
      gather: 0,
      craft: 0,
      idle: 0.05,
    };
    switch (p) {
      case 'grinder':
        w.grinder = 0.8;
        w.gather = 0.1;
        w.craft = 0.05;
        break;
      case 'hunter':
        w.grinder = 0.6;
        w.gather = 0.2;
        w.craft = 0.15;
        break;
      case 'gatherer':
        w.grinder = 0.1;
        w.gather = 0.8;
        w.craft = 0.1;
        break;
      case 'crafter':
        w.grinder = 0.05;
        w.gather = 0.35;
        w.craft = 0.6;
        break;
      case 'merchant':
        w.grinder = 0.2;
        w.gather = 0.4;
        w.craft = 0.3;
        w.idle = 0.1;
        break;
      case 'casual':
        w.grinder = 0.3;
        w.gather = 0.35;
        w.craft = 0.1;
        w.idle = 0.25;
        break;
    }
    // Needs follow-up: their own inputs Need they can gather for themselves pulls them out to the node (needgather.ts)
    const ng = needGatherWant(g.s, a);
    if (ng) w.gather += NEED_GATHER_PULL;
    const pick = this.r.weighted(Object.keys(w), (k) => w[k]);
    if (pick === 'craft') {
      // (the task keeps the plain row, a held ware's first: doCraft takes the ware's while the bag has one)
      const rcp = aimRow(a, this.pickPlain(a), this.unsold);
      if (rcp) {
        a.task = { kind: 'craft', ref: wareFirst(a, rcp).id, until: now + 300 };
        return;
      }
      // can't craft: buy inputs
      a.task = { kind: 'trade', until: now + 120 };
      return;
    }
    if (pick === 'gather') {
      if (ng) {
        rtt.gatherFor = ng;
        rtt.gatherNeed = lastWantNeed();
        a.task = { kind: 'gather', until: now + this.r.range(200, 600) };
        return;
      }
      if (this.r.chance((p === 'gatherer' || p === 'casual' ? 0.3 : 0.12) * this.farmPull(a)) && g.world.stations.some((s) => s.id === 'field')) {
        const shift = this.r.range(150, 420);
        a.task = { kind: 'farm', until: now + shift };
        // Adventurers × map 7: now and then by way of the croft lane first (a grower's round, croftguests.ts)
        if (lv(a, 'cultivation') >= ROUND.level) growerRound(g, a, shift);
        return;
      }
      if (this.r.chance(p === 'gatherer' || p === 'hunter' ? 0.22 : 0.08) && g.world.warrens.length) {
        a.task = { kind: 'trap', until: now + this.r.range(180, 480) };
        return;
      }
      a.task = { kind: 'gather', until: now + this.r.range(200, 600) };
      this.agentDrinkTonic(a, 'gather');
      return;
    }
    if (pick === 'grinder') {
      a.task = { kind: 'fight', until: now + this.r.range(240, 700) };
      this.agentDrinkTonic(a, 'fight');
      this.agentHone(a);
      return;
    }
    const t = g.world.randomTileInZone(this.r, 0) ?? [TOWN_X, TOWN_Y];
    a.task = { kind: 'idle', until: now + this.r.range(30, 120), tx: t[0], ty: t[1] };
  }

  /** Today's pick, an aim's row in its place when that pays better, a held ware's row before both (kilnfolk.ts; `again`: see pickPlain). */
  private pickRecipe(a: AgentState, again = false): Recipe | null {
    const r = aimRow(a, this.pickPlain(a, again), this.unsold);
    return r && wareRow(a, wareFirst(a, r));
  }

  /** `again`: the offline crafting loop's next pick for the same adventurer (see knownRecipes). */
  private pickPlain(a: AgentState, again = false): Recipe | null {
    // only the recipes their levels and standing allow (cached per adventurer, perf 3c), in RECIPES order: the checks
    // below roll dice, so they run on the same recipes in the same order as a full scan would
    const k = knownRecipes(a, again);
    const list = k.list;
    if (recipePass.length < list.length) recipePass = new Uint8Array(list.length);
    // (perf 3f: what the bag holds of each input material, read once; the checks below change nothing in the bag)
    const mats = k.mats;
    if (bagHas.length < mats.length) bagHas = new Float64Array(mats.length * 2);
    const bag = a.bag;
    const done = again ? craftedSince : null;
    craftedSince = null;
    if (done && bagHasOf === a && bagHasK === k) {
      // Gathering 3 (perf): the same bag as the last pick but for one material craft (craftOnce: its inputs out, its
      // output in, nothing else of the bag touched): only those are read again
      for (const x of done.inputs) {
        const j = k.matAt.get(x.id);
        if (j !== undefined) bagHas[j] = bag[x.id] ?? 0;
      }
      const j = k.matAt.get(done.outMat!.id);
      if (j !== undefined) bagHas[j] = bag[done.outMat!.id] ?? 0;
    } else for (let j = 0; j < mats.length; j++) bagHas[j] = bag[mats[j]] ?? 0;
    bagHasOf = a;
    bagHasK = k;
    const { inStart, inMat, inQty } = k;
    const absent = absentGoods(this.g);
    let n = 0;
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      // has the bag every input (`r.inputs.every((i) => (bag[i.id] ?? 0) >= i.qty)`)?
      let has = true;
      for (let p = inStart[i], end = inStart[i + 1]; p < end; p++) {
        if (!(bagHas[inMat[p]] >= inQty[p])) {
          has = false;
          break;
        }
      }
      // (a recipe without the flag would pass that check without rolling dice: perf 3e skips the call)
      const ok = has && !(absent && r.outMat && absent.has(r.outMat.id)) && !((k.check[i] & CHECK_BAIT) !== 0 && this.baitGlut(a, r)) && !((k.check[i] & CHECK_DISH) !== 0 && this.lossDish(r)) && !((k.check[i] & CHECK_TONIC) !== 0 && tonicGlut(this.g));
      recipePass[i] = ok ? 1 : 0;
      if (ok) n++;
    }
    if (!n) return null;
    // prefer highest level recipe (most xp, most valuable). Perf 3e: `order` is the known list's stable best-first
    // order, so taking the passing recipes along it gives exactly the old filter-then-sort, without sorting
    // (perf 3f: that list of options is only built when a gathering gift is among them; the brew is found by position)
    const sb = seasonBrew(this.g);
    if (sb) {
      if (k.sbFor !== sb) {
        k.sbFor = sb;
        k.sbAt = list.indexOf(sb);
      }
      if (k.sbAt >= 0 && recipePass[k.sbAt] && this.r.chance(0.5)) return sb;
    }
    let gift = false;
    for (const i of k.gifts) if (recipePass[i]) gift = true;
    if (gift) {
      const opts: Recipe[] = [];
      for (const i of k.order) if (recipePass[i]) opts.push(list[i]);
      const gr = gatheringRecipe(this.g, opts);
      if (gr) return gr;
    }
    // (R2-live: most of the realm's makers make what pays, the rest what teaches them most)
    if (this.folk && this.r.chance(0.75)) {
      const r = this.payingRecipe(a, list);
      if (r) return r;
    }
    // the pick among the best three: walked to along the best-first order
    let at = Math.min(n - 1, this.r.int(0, 2));
    for (const i of k.order) if (recipePass[i] && at-- === 0) return list[i];
    return null;
  }

  /**
   * Cooks mostly stop baking crop dishes that sell for little more than their crops fetch (the pie used to trade far under
   * its worth because every mid cook baked it for the xp); some still do, for the practice.
   */
  private lossDish(r: Recipe): boolean {
    if (!r.outMat || !CROP_DISHES.has(r)) return false;
    const m = this.g.s.market;
    const now = this.g.now;
    const cost = r.inputs.reduce((s, i) => s + avgPrice(m, i.id, now, 7200) * i.qty, 0);
    return avgPrice(m, r.outMat.id, now, 7200) * r.outMat.qty < cost * 1.15 && this.r.chance(0.75);
  }

  /**
   * Cooks stop mashing bait the post is already drowning in (it was the cheapest Hearth xp, so every young cook made
   * it): skip a bait recipe while its price sits well under its worth, unless they run trap lines themselves.
   */
  private baitGlut(a: AgentState, r: Recipe): boolean {
    const out = r.outMat?.id;
    if (!out || !BAIT[out]) return false;
    if (lv(a, 'trapping') >= 6 && (a.bag[out] ?? 0) < 3) return false;
    const m = this.g.s.market;
    const avg = avgPrice(m, out, this.g.now, 3600);
    const glut = bookDepth(m, out, 'sell');
    return avg < MAT[out].baseValue * 0.8 || glut > 30;
  }

  walk(a: AgentState, tx: number, ty: number): boolean {
    const rt = this.runtime(a);
    const p = this.g.world.findPath(a.x, a.y, tx, ty, 6000);
    if (!p) return false;
    rt.path = p;
    return true;
  }

  private updateAgent(a: AgentState, dt: number) {
    const g = this.g;
    const rt = this.runtime(a);
    const st = rt.stats;
    // movement
    if (rt.path.length) {
      const [tx, ty] = rt.path[0];
      const cx = tx + 0.5;
      const cy = ty + 0.5;
      const d = dist(a.x, a.y, cx, cy);
      // (held fast by roots, or wading through a web: behaviors.ts moveMul)
      const step = 4 * (1 + st.moveSpeed / 100) * dt * moveMul(g, a.id, a.x, a.y) * roadMul(g, a.x, a.y);
      if (d <= step) {
        a.x = cx;
        a.y = cy;
        rt.path.shift();
      } else {
        a.x += ((cx - a.x) / d) * step;
        a.y += ((cy - a.y) / d) * step;
      }
    }
    // regen
    if (a.hp < st.maxHp) a.hp = Math.min(st.maxHp, a.hp + (st.regen + st.maxHp * (rt.target ? 0.003 : 0.02)) * dt);
    rt.think -= dt;
    if (g.now > a.task.until && !rt.crafting) {
      rt.target = null;
      rt.node = null;
      this.chooseTask(a);
      rt.think = 0;
    }
    switch (a.task.kind) {
      case 'idle':
        if (a.task.ref === RAISE_REF) {
          raisingAct(g, a);
          break;
        }
        if (a.task.ref === GATHER_REF) {
          gatheringAct(g, a);
          break;
        }
        if (a.task.ref === PLACE_REF) {
          placeVisitAct(g, a);
          break;
        }
        if (a.task.ref === RUIN_REF || a.task.ref === VIGIL_REF) {
          ruinWalkAct(g, a);
          break;
        }
        if (a.task.ref === OUTPOST_REF) {
          outpostVisitAct(g, a);
          break;
        }
        if (a.task.ref === HAUL_REF) {
          haulAct(g, a);
          break;
        }
        if (a.task.ref === HOME_REF) {
          homeVisitAct(g, a);
          break;
        }
        if (a.task.ref === ROADCAMP_REF) {
          roadCampAct(g, a, dt);
          break;
        }
        if (a.task.ref === CROFTWALK_REF) {
          croftWalkAct(g, a);
          break;
        }
        if (a.task.ref === RUMOUR_REF) {
          rumourAct(g, a);
          break;
        }
        if (a.task.ref === RIDDLE_REF) {
          riddleWalkAct(g, a);
          break;
        }
        if (!rt.path.length && rt.think <= 0) {
          rt.think = this.r.range(4, 12);
          const t = g.world.randomTileInZone(this.r, 0) ?? [TOWN_X, TOWN_Y];
          this.walk(a, t[0], t[1]);
        }
        break;
      case 'gather':
        this.doGather(a, rt, dt);
        break;
      case 'fight':
        this.doFight(a, rt, dt);
        break;
      case 'rift':
        this.doRift(a, rt, dt);
        break;
      case 'trade':
        this.doTrade(a, rt);
        break;
      case 'craft':
        this.doCraft(a, rt, dt);
        break;
      case 'farm':
        this.doFarm(a, rt, dt);
        break;
      case 'trap':
        this.doTrap(a, rt, dt);
        break;
    }
  }

  /** Dear crops draw more gatherers to the field, cheap ones send them back to the wilds (x0.6 .. x2). */
  farmPull(a: AgentState) {
    const l = lv(a, 'cultivation');
    const own = CROPS.filter((c) => c.level <= l);
    const ratio = own.reduce((t, c) => t + (a.beliefs[c.id] ?? MAT[c.id].baseValue) / MAT[c.id].baseValue, 0) / Math.max(1, own.length);
    return Number.isFinite(ratio) ? Math.min(2, Math.max(0.6, ratio)) : 1;
  }

  /** Which crop an adventurer tends: weighted by their price beliefs, nudged toward the season's granary call. */
  cropFor(a: AgentState) {
    const call = ensureGranary(this.g.s).seasonal?.mat;
    return agentPickCrop(lv(a, 'cultivation'), (id) => Math.max(a.beliefs[id] ?? MAT[id].baseValue, vendorFloor(id)), call, this.r.next());
  }

  /** Tend the commons rows of the Tilled Field: walk there, work a while, then bag the harvest. */
  private doFarm(a: AgentState, rt: Runtime, dt: number) {
    const f = this.g.world.stations.find((s) => s.id === 'field');
    if (!f) {
      a.task.until = 0;
      return;
    }
    const cx = f.bx + 3 + this.r.int(0, 2);
    if (a.task.tx === undefined) {
      // the commons rows are the right half of the field; stand among them
      if (!this.walk(a, cx, f.by + this.r.int(0, 1))) {
        a.task.until = 0;
        return;
      }
      a.task.tx = cx;
      rt.timer = 0;
      return;
    }
    if (rt.path.length) return;
    rt.timer += dt;
    if (rt.timer < 20) return;
    // Adventurers × map 9: a seasoned grower may sow a seed they saved (that row's crop, one more in the harvest)
    const sown = lv(a, 'cultivation') >= ROUND.level ? sowSaved(this.g, a, lv(a, 'cultivation'), true) : null;
    raiseCutting(this.g, a, rt.timer);
    const y = agentTendYield(lv(a, 'cultivation'), rt.timer, this.r.next(), sown ?? this.cropFor(a));
    rt.timer = 0;
    if (sown) y.qty++;
    if (y.qty <= 0) return;
    // a scoop of hearthroot mash worked into the commons rows: the soil gives a little more
    if ((a.bag.bait_rootmash ?? 0) > 0 && this.r.chance(0.5)) {
      a.bag.bait_rootmash--;
      if (a.bag.bait_rootmash <= 0) delete a.bag.bait_rootmash;
      y.qty++;
    }
    // a seedpot set in the row: what grows in it is ahead of the rest
    if (a.bag.ware_seedpot > 0 && this.r.chance(20 / POT_SECS)) {
      this.spendWare(a, 'ware_seedpot', 1);
      y.qty += SEEDPOT_CROPS;
    }
    a.bag[y.crop.id] = (a.bag[y.crop.id] ?? 0) + y.qty;
    // Adventurers × map 8: seasoned growers save a seed now and then, to swap at the croft's stall (croftguests.ts)
    if (lv(a, 'cultivation') >= ROUND.level) saveSeed(this.g, a, y.crop);
    this.addXp(a, 'cultivation', y.xp);
    agentFieldFind(this.g, a, cropLore(y.crop.id), y.qty, true);
    // now and then a break for the packed pie
    if ((a.bag.food_harvestpie ?? 0) > 0 && this.r.chance(0.03) && --a.bag.food_harvestpie <= 0) delete a.bag.food_harvestpie;
    if (this.r.chance(0.08)) this.chat(a, 'harvest', { qty: y.qty, crop: y.crop.name });
    if (this.bagCount(a) > 60) a.task.until = 0;
    // shuffle to another row now and then
    if (this.r.chance(0.3)) this.walk(a, cx, f.by + this.r.int(0, 1));
  }

  /** Run a trap line around a warren of the best tier they can work: walk there, check snares a while, bag the catch. */
  private doTrap(a: AgentState, rt: Runtime, dt: number) {
    const w = this.g.world;
    const tl = lv(a, 'trapping');
    if (a.task.tx === undefined) {
      const y0 = agentTrapYield(tl, 0, 0).tier;
      const raided = raidedWarren(this.g);
      const cands = w.warrens.filter((x) => x.tier === y0.tier && x.i !== raided);
      if (!cands.length) {
        a.task.until = 0;
        return;
      }
      cands.sort((x, y) => dist(a.x, a.y, x.x, x.y) - dist(a.x, a.y, y.x, y.y));
      const wr = cands[Math.min(cands.length - 1, this.r.int(0, 2))];
      const ap = w.approachTile(wr.x, wr.y, a.x, a.y);
      if (!ap || !this.walk(a, ap[0], ap[1])) {
        a.task.until = 0;
        return;
      }
      a.task.tx = wr.x;
      a.task.ty = wr.y;
      rt.timer = 0;
      // a lucky charm pinned to the line: the critters come a little readier (the charm is spent)
      rt.charm = false;
      const rg = y0.rareGood;
      if ((a.bag[rg] ?? 0) > 0 && this.r.chance(0.2)) {
        a.bag[rg]--;
        if (a.bag[rg] <= 0) delete a.bag[rg];
        rt.charm = true;
      }
      // a gathering draught helps on the line too
      this.agentDrinkTonic(a, 'gather', 0.4);
      return;
    }
    if (rt.path.length) return;
    rt.timer += dt;
    if (rt.timer < 24) return;
    if (warrenScarce(this.g, a.task.tx, a.task.ty!)) {
      // raiders are digging here and the critters have gone to ground: move the line to another warren
      rt.timer = 0;
      const tier = TRAP_TIER[w.warrenAt.get(w.idx(a.task.tx, a.task.ty!))?.tier ?? 1];
      const mob = this.g.monsters.find((m) => m.raid !== undefined && !m.dead)?.def.name ?? 'raider';
      if (this.r.chance(0.4)) this.chat(a, 'trapraid', { mob, warren: tier?.name ?? 'warren' });
      a.task.tx = undefined;
      a.task.ty = undefined;
      return;
    }
    const y = agentTrapLine(a.bag, tl, rt.timer * (rt.charm ? 1.25 : 1) * catchMul(this.g, a.task.tx, a.task.ty!), this.r);
    rt.timer = 0;
    if (y.qty <= 0 && y.rare <= 0) return;
    this.addXp(a, 'trapping', y.xp);
    agentFieldFind(this.g, a, warrenLore(y.tier.tier), y.qty + y.rare, true);
    if (y.rare > 0) {
      this.recordDeed(a, `Snared a ${y.tier.rareCritter}.`);
      if (this.r.chance(0.5)) this.chat(a, 'traprare', { critter: y.tier.rareCritter, good: MAT[y.tier.rareGood].name });
    } else if (y.kitWorn && this.r.chance(0.3)) this.chat(a, 'trapworn', { kit: MAT[y.kitWorn].name });
    else if (this.r.chance(0.07)) this.chat(a, 'trapline', { qty: y.qty, good: MAT[y.tier.good].name, critter: y.tier.critter, critters: plural(y.tier.critter) });
    if (this.bagCount(a) > 60) a.task.until = 0;
    // walk the line: move to another side of the warren now and then
    if (this.r.chance(0.3) && a.task.ty !== undefined) {
      const ap = w.approachTile(a.task.tx, a.task.ty, a.x + this.r.range(-3, 3), a.y + this.r.range(-3, 3));
      if (ap) this.walk(a, ap[0], ap[1]);
    }
  }

  private doGather(a: AgentState, rt: Runtime, dt: number) {
    const g = this.g;
    if (!rt.node || rt.node.charges <= 0) {
      if (rt.think > 0) return;
      rt.think = 2;
      // sent out for their own inputs Need (needgather.ts): the nearer nodes of that material, if any stand charged
      const gf = rt.gatherFor;
      if (gf) {
        let best: GatherNode | null = null;
        let bd = Infinity;
        for (const n of g.world.nodes) {
          if (n.def.yields !== gf.yields || n.charges <= 0 || n.quiet) continue;
          const d = dist(a.x, a.y, n.x, n.y);
          if (d < bd) (bd = d), (best = n);
        }
        const ap = best && g.world.approachTile(best.x, best.y, a.x, a.y);
        if (best && ap && this.walk(a, ap[0], ap[1])) {
          rt.node = best;
          rt.timer = 0;
          // a named trip (travel.ts: shown on the profile and on hover, ends on arrival or a change of task) and once per Need a line
          const mn = MAT[gf.yields].name;
          startTrip(g, a, `Gathering ${mn} for the bench`, ap[0], ap[1], g.now + 600);
          this.director.needGather(a, rt.gatherNeed ?? 0, mn, gf.skill);
          return;
        }
      }
      // choose a skill and a good node near-ish
      const qs = this.guilds.questSkill(a.id);
      const s = this.r.weighted(isMason(a) ? MASON_SKILLS : GATHER_SKILLS, (k) => (k === 'stonewright' ? MASON_PULL + lv(a, k) : 1 + lv(a, k)) * seasonSkillWeight(g, k) * (k === qs ? 4 : 1));
      const lvl = lv(a, s);
      const bestTier = Math.max(...NODE_DEFS.filter((n) => n.skill === s && n.level <= lvl).map((n) => n.tier));
      let cands = g.world.nodes.filter((n) => n.def.skill === s && n.charges > 0 && n.def.tier >= bestTier - 1 && n.def.level <= lvl && !n.quiet);
      // (a sinker in the pack: to the water where it pays, when some stands charged)
      const ga = gearAim(a, bestNodeFor(s, lvl), true);
      const at = ga ? g.world.nodes.filter((n) => n.def.id === ga.node && n.charges > 0 && !n.quiet) : [];
      if (at.length) cands = at;
      if (!cands.length) {
        a.task.until = 0;
        return;
      }
      cands.sort((x, y) => dist(a.x, a.y, x.x, x.y) - dist(a.x, a.y, y.x, y.y));
      const n = cands[Math.min(cands.length - 1, this.r.int(0, 4))];
      const ap = g.world.approachTile(n.x, n.y, a.x, a.y);
      if (!ap || !this.walk(a, ap[0], ap[1])) {
        a.task.until = 0;
        return;
      }
      rt.node = n;
      rt.timer = 0;
      return;
    }
    if (rt.path.length) return;
    const n = rt.node;
    if (dist(a.x, a.y, n.x + 0.5, n.y + 0.5) > 1.9) {
      rt.node = null;
      return;
    }
    rt.timer += dt;
    const key = a.xp.logging + a.xp.mining + a.xp.fishing + a.xp.herbalism + a.xp.trapping;
    if (rt.gattune?.key !== key) rt.gattune = { key, set: agentGatherSet(a) };
    const gt = gatherTuning(rt.gattune.set, n.def.skill);
    const what = this.haul(a, rt, n.def);
    if (rt.timer >= g.gatherTime(n, lv(a, n.def.skill), rt.stats.gatherSpeed + gt.speed, what)) {
      rt.timer = 0;
      let q = this.r.chance((rt.stats.gatherYield + gt.yieldPct) / 100) ? 2 : 1;
      if (gt.heart && this.r.chance(gt.heart)) q += 3;
      a.bag[what.yields] = (a.bag[what.yields] ?? 0) + q;
      if (gt.find && this.r.chance(gt.find)) {
        const f = nextTierFind(n);
        a.bag[f] = (a.bag[f] ?? 0) + 1;
      }
      seasonalGather(g, a, n.def.skill, what.yields);
      agentHarvest(g, a, n.def, 1, true);
      agentFinds(g, a, n.def.id, 1, a.xp[n.def.skill]);
      this.addXp(a, n.def.skill, Math.round(what.xp * gt.xpMul));
      if (what.gear && this.r.chance(AIM_WEAR)) this.spendWare(a, what.gear, 1);
      if (!(gt.spare && this.r.chance(gt.spare))) n.charges--;
      if (n.charges <= 0) {
        n.respawnAt = g.now + n.def.respawn * this.r.range(0.8, 1.3) * regrowMul(g, n.def.skill, n.x, n.y);
        rt.node = null;
      }
      if (this.bagCount(a) > 60) a.task.until = 0;
    }
  }

  /**
   * What they take at a node (aims.ts agentAim), kept until their xp there moves: asked every tick of a harvest. A node
   * with no aim is its own answer. Sent out for a Need's material, they take the plain catch.
   */
  private haul(a: AgentState, rt: Runtime, def: GatherNodeDef): Haul {
    if (!aimsAt(def.id).length) return def;
    const errand = !!rt.gatherFor;
    const xp = a.xp[def.skill];
    const c = rt.haul;
    const geared = gearHeld(a);
    if (c && c.def === def && c.xp === xp && c.errand === errand && c.geared === geared) return c.what;
    return (rt.haul = { def, xp, errand, geared, what: agentAim(a, def, errand) }).what;
  }

  private doFight(a: AgentState, rt: Runtime, dt: number) {
    const g = this.g;
    const cl = lv(a, 'combat');
    const st = rt.stats;
    if (a.hp < st.maxHp * 0.35 && !this.agentEat(a)) {
      // retreat (to the stockade's safety, when it is the nearer)
      rt.target = null;
      if (!outpostTrade(g, a)) a.task = { kind: 'trade', until: g.now + 120 };
      return;
    }
    if (!rt.target || rt.target.dead) {
      rt.target = null;
      const pa = this.parties.assist(a, rt);
      if (pa === 1) return;
      if (rt.think > 0) return;
      rt.think = 1.5;
      // look for a fitting monster near us first, else head to a fitting spawner
      let best: Monster | null = null;
      let bd = 9;
      for (const m of g.monsters) {
        if (m.dead || m.boss || !this.parties.canEngage(a, m, cl)) continue;
        if ((m.target && m.target !== a.id) || (m.def.wild && wildLeave(this.g, m))) continue;
        const d = dist(a.x, a.y, m.x, m.y);
        if (d < bd) {
          bd = d;
          best = m;
        }
      }
      if (best) {
        rt.target = best;
        return;
      }
      if (pa === 2) return; // party follower: stay with the group
      const hl = cl + (pa === 0 && this.parties.partyOf(a.id) ? 3 : 0); // party leaders push harder zones
      if (!rt.path.length) {
        const sps = g.world.spawners.filter((s) => s.level <= hl + 1 && s.level >= hl - 8);
        // guild quest: members favour camps in the zone their guild wants cleared
        const qz = this.guilds.questZone(a.id);
        const qsp = qz == null ? [] : sps.filter((s) => g.world.zoneAt(s.x, s.y) === qz);
        // based at the stockade: the haunts about it
        const pool = outpostHaunts(g, a, sps) ?? sps;
        const sp = qsp.length && this.r.chance(0.7) ? this.r.pick(qsp) : pool.length ? this.r.pick(pool) : g.world.spawners.reduce((x, y) => (Math.abs(y.level - cl) < Math.abs(x.level - cl) ? y : x));
        const t = g.world.randomTileInZone(this.r, g.world.zoneAt(sp.x, sp.y), { x: sp.x, y: sp.y, rad: 2 });
        if (!t || !this.walk(a, t[0], t[1])) a.task.until = 0;
      }
      return;
    }
    this.attack(a, rt, rt.target, dt);
  }

  private attack(a: AgentState, rt: Runtime, m: Monster, dt: number, ask?: () => boolean) {
    const st = rt.stats;
    const d = dist(a.x, a.y, m.x, m.y);
    const reach = st.range + 0.3 + m.size * 0.3;
    rt.timer -= dt;
    // (a beast gone to ground, a heap of stones: they let it be)
    if (m.def.wild && wildLeave(this.g, m)) {
      rt.target = null;
      rt.path = [];
      return;
    }
    // out of a leaper's mark, off a scorcher's embers (behaviors.ts)
    if (sidestep(this.g, a, 4 * (1 + st.moveSpeed / 100), dt)) {
      rt.path = [];
      return;
    }
    // Monsters 6: a swooper up in the air, or a snagroot's roots creeping in with them outside the ring: hold the
    // ground and wait (no chasing a shadow, no walking back into the ring)
    // (Monsters 7: nor walk into a siltcoil's whirl, nor into the smoke a sootshell sulks in: it has to come out)
    if (aloft(m) || (m.rootOff !== undefined && d > reach && d > rootRadius(m)) || (d > reach && (holdOff(this.g, m, a.x, a.y) || (m.def.wild && wildHold(this.g, a, m, SIDESTEP_WITS))))) {
      rt.path = [];
      return;
    }
    if (d > reach) {
      if (!rt.path.length || this.r.chance(0.05)) {
        const to = (m.def.wild && wildGoal(this.g, a, m, SIDESTEP_WITS)) || m;
        // (no way to it a moment ago: not searched again every tick, a search that fails is the dearest there is)
        if (rt.noWay?.m === m && this.g.now < rt.noWay.until) rt.target = null;
        else if (ask && !ask()) return;
        else if (!this.walk(a, Math.floor(to.x), Math.floor(to.y))) {
          const ap = this.g.world.approachTile(Math.floor(to.x), Math.floor(to.y), a.x, a.y);
          if (!ap || (ask && !ask()) || !this.walk(a, ap[0], ap[1])) (rt.target = null), (rt.noWay = { m, until: this.g.now + 2 });
        }
      }
      return;
    }
    // camp crews get round a shield-bearer's guard instead of hammering it (camps.ts)
    const fl = a.task.ref === CAMP_REF ? flankSpot(this.g, a, m, st.range) : null;
    if (fl && (rt.path.length || this.walk(a, fl[0], fl[1]))) return;
    rt.path = [];
    if (rt.timer <= 0) {
      rt.timer = st.atkInterval;
      const crit = this.r.chance(st.crit / 100);
      const mul = rt.attune?.size ? attuneSetHitMul(rt.attune, m, a.hp, st.maxHp, true) : 1;
      const dmg = st.dmg * mul * this.r.range(0.85, 1.15) * (crit ? 1 + st.critDmg / 100 : 1);
      if (st.weapon !== 'sword') this.g.projectiles.push({ x: a.x, y: a.y - 0.5, tx: m.x, ty: m.y - 0.4, t: 0, dur: 0.18, color: st.weapon === 'bow' ? '#e8d8a0' : '#9fd0ff', kind: st.weapon === 'bow' ? 'arrow' : 'bolt' });
      if (st.lifeOnHit) a.hp = Math.min(st.maxHp, a.hp + st.lifeOnHit);
      this.g.hitMonster(m, dmg, a.id, crit);
    }
  }

  private doRift(a: AgentState, rt: Runtime, dt: number) {
    const R = this.g.s.rift;
    if (!R.active || !this.riftBoss || this.riftBoss.dead) {
      a.task.until = 0;
      return;
    }
    if (a.hp < rt.stats.maxHp * 0.35 && !this.agentEat(a)) {
      a.task = { kind: 'trade', until: this.g.now + 120 };
      return;
    }
    this.attack(a, rt, this.riftBoss, dt);
  }

  private doTrade(a: AgentState, rt: Runtime) {
    const g = this.g;
    if (a.task.ref === OUTPOST_REF) {
      outpostTradeAct(g, a);
      // (no factor to reach after all: on to the town's post)
      if (a.task.ref === OUTPOST_REF || a.task.kind !== 'trade') return;
    }
    const post = g.world.station('market');
    if (dist(a.x, a.y, post.x + 0.5, post.y + 0.5) > 2.5) {
      if (!rt.path.length) {
        const t = [post.x + this.r.int(-2, 2), post.y + this.r.int(0, 1)];
        if (!this.walk(a, t[0], t[1]) && !this.walk(a, post.x, post.y)) a.task.until = 0;
      }
      return;
    }
    if (rt.path.length) return;
    this.tradeAtPost(a);
    a.task.until = 0;
    if (this.r.chance(0.5)) {
      const t = g.world.randomTileInZone(this.r, 0) ?? [TOWN_X, TOWN_Y];
      a.task = { kind: 'idle', until: g.now + this.r.range(10, 40), tx: t[0], ty: t[1] };
    }
  }

  /** What the item book's makers go by: each good's price, and the best bid for it, looked up once a step for all of them. */
  private readonly bookAt = { now: -1, price: new Map<string, number>(), offer: new Map<string, number>(), rows: rowMemo() };
  /** Kilncraft: the ware they keep for their rows (`rows`), and the sinkers, seedpots and dishes anybody may want (kilnfolk.ts). */
  private wantWares(a: AgentState, needs: Record<string, number>, priceCap: Record<string, number>, rows: boolean, cl: number) {
    const m = this.g.s.market;
    const now = this.g.now;
    const own = ordersBy(m, a.id);
    const ownQty = (mat: string) => own.reduce((s, o) => (o.side === 'buy' && o.mat === mat ? s + o.qty : s), 0);
    const price = (mat: string) => avgPrice(m, mat, now, 7200);
    const bidQty = (mat: string) => bookDepth(m, mat, 'buy') - ownQty(mat);
    if (rows) {
      aimBids(a, needs, priceCap, isMason(a), price, bidQty);
      wareWants(a, needs, priceCap, price, bidQty, ownQty);
    }
    // the item book: what a maker has in mind, and what anybody buys to use (bookfolk.ts)
    const realm = this.g.chunked;
    if (rows) {
      const at = this.bookAt;
      if (at.now !== now) (at.now = now), at.price.clear(), at.offer.clear(), forget(at.rows);
      const known = (mat: string) => {
        let p = at.price.get(mat);
        // (one of the book's that nobody has bought of late costs what it is offered at, not its worth)
        if (p === undefined) at.price.set(mat, (p = ITEM[mat] ? Math.min(price(mat), bestAsk(m, mat)?.price ?? Infinity) : price(mat)));
        return p;
      };
      const offer = (mat: string) => {
        let p = at.offer.get(mat);
        if (p === undefined) at.offer.set(mat, (p = Math.max(known(mat), bestBid(m, mat)?.price ?? 0)));
        return p;
      };
      bookBids(a, bookMind(a, now, realm, isMason(a), known, offer, bidQty, (name) => this.unsold(a, name), absentGoods(this.g), at.rows), needs, priceCap, offer, bidQty);
    }
    bookWants(a, now, realm, needs, priceCap, (mat) => !!bestAsk(m, mat), bidQty, ownQty);
    if (!KILN_MORE) return;
    const cult = a.personality === 'gatherer' || a.personality === 'casual' ? lv(a, 'cultivation') : 0;
    moreWants(a, cl, bestNodeFor('fishing', lv(a, 'fishing')), cult >= 5 ? bestCropFor(cult).id : undefined, needs, priceCap, price, bidQty, ownQty, GEAR_SKILLS.map((k) => bestNodeFor(k, lv(a, k))));
  }

  /** All market decisions an agent makes when standing at the post. Also used off-screen. */
  tradeAtPost(a: AgentState) {
    const g = this.g;
    const m = g.s.market;
    const now = g.now;
    const S = g.settlement;
    const cl = lv(a, 'combat');
    // beliefs drift toward the observed market
    // (seasonal goods: unfilled bids above the last trades are news too, else a glut's floor price stuck for good;
    // perf 3c: the targets are shared by everyone at the post in the same instant, see priceView)
    driftBeliefs(a.beliefs, priceView(m, now, 3600, MAT_IDS, MAT_SEASONAL));
    // a granary order they can fill from the bag beats selling those crops on the post
    // (R2-live: the Granary is closed on a chunked realm)
    const order = g.chunked ? null : agentFillGranary(g, a);
    if (order?.title) {
      // the season's call is news: the realm hears who answered it
      this.recordDeed(a, `Answered the Granary's call "${order.title}": ${order.qty} ${MAT[order.mat].name}.`);
      if (!this.quiet) g.say('', `🌾 ${a.name} answered the Granary's call, "${order.title}": ${order.qty} ${MAT[order.mat].name} for ${order.patron}.`, 'system', '#c8e07a');
      this.chat(a, 'granaryseason', { qty: order.qty, mat: MAT[order.mat].name, patron: order.patron, gold: order.gold }, true);
      g.emit('field');
    } else if (order) {
      this.recordDeed(a, `filled a granary order: ${order.qty} ${MAT[order.mat].name}`);
      if (this.r.chance(0.5)) this.chat(a, 'granary', { qty: order.qty, mat: MAT[order.mat].name, patron: order.patron, gold: order.gold });
      g.emit('field');
    }
    // cancel own stale orders (re-price) (perf 3f: the copy ordersBy returns is walked, not filtered into another)
    // (R2.1: taken off the book together, one pass over it; nothing below reads the book)
    const staleOrders = ordersBy(m, a.id).filter((o) => now - o.created > 600);
    takeOrders(m, staleOrders);
    for (const o of staleOrders) {
      if (o.side === 'buy') a.gold += o.price * o.qty;
      else a.bag[o.mat] = (a.bag[o.mat] ?? 0) + o.qty;
      // (perf 4c: a merged order re-prices once for each visit that placed some of it, as its separate orders did)
      a.beliefs[o.mat] = clampBelief(o.mat, a.beliefs[o.mat] * (o.side === 'sell' ? 0.94 : 1.06) ** placements(o));
    }
    // Kilncraft: a ware they hold with all its row takes is used up before they buy another (as the smiths carve below):
    // hunters and merchants seldom stand at a station, and a ware on a shelf serves nobody
    if (KILN_OPEN) for (let r = wareReady(a), k = 0; r && k < 4; r = wareReady(a), k++) this.craftOnce(a, r);
    const absent = absentGoods(g);
    // needs (perf 3e: hash-table records, see hashRecord)
    const needs = hashRecord();
    const maxPay = hashRecord();
    /** Seasonal goods (the tonic, and the finds bought to brew it): nice-to-haves nobody bids past a fair price for. */
    const priceCap = hashRecord();
    // total level, worked out once when first needed (perf 3e; nothing below changes xp before the last use)
    let tot = -1;
    const total = () => (tot < 0 ? (tot = totalLevel(a.xp)) : tot);
    const fighter = a.personality === 'grinder' || a.personality === 'hunter' || a.personality === 'casual';
    if (fighter) {
      const tier = Math.min(4, Math.max(1, tierForIlvl(cl)));
      needs[FOODS[tier - 1]] = 8;
      // the better-off also keep a few draughts and a tonic for hard fights
      if (a.gold > 150) needs[HEAL_POTIONS[tier - 1]] = 2;
      if (a.gold > 400 && cl >= 20) needs[cl >= 35 && a.gold > 900 ? 'pot_wrath' : 'pot_bark'] = 1;
      // veterans add a ward or a heartbeat cordial for the hardest fights
      if (cl >= 32 && a.gold > 1200) needs[cl >= 45 && a.gold > 2500 ? 'pot_heartbrew' : 'pot_ward'] = 1;
      // goods from the trap lines: jerky for the road, a quillguard early on, an emberhide salve later
      if (cl >= 22 && a.gold > 300) needs.food_fenjerky = 2;
      // a pot of hearthroot stew is the beginner's comfort (the Hearth turns cheap roots into it)
      if (cl < 22 && a.gold > 80) needs.food_rootstew = 3;
      // veterans pack a hearty roast too (otherwise only crafters' luck would ever move it)
      if (cl >= 40 && a.gold > 1500) needs.food_gourdfeast = cl >= 46 && a.gold > 4000 ? 2 : 1;
      // mid-levels with coin to spare buy a harvest pie or two (cooks otherwise had no steady buyer for it)
      // (now eaten on long hunts offline too, so the demand keeps coming back instead of sitting in full bags)
      if (cl >= 15 && cl < 45 && a.gold > 300) needs.food_harvestpie = a.gold > 900 ? 2 : 1;
      if (cl >= 10 && cl < 30 && a.gold > 200) needs.pot_quillguard = 1;
      // Stonewright: a hone in the pack to put an edge on the blade before a hunt (the masons' one steady buyer); the
      // slate one only once a mason has some on the book (no standing bids for a hone nobody can bind yet)
      // (the dedicated hunters only, and not every hunt: the casual folk and the purse-light leave it be)
      if (cl >= 10 && a.gold > 400 && a.personality !== 'casual') {
        // (the burl one from 30 once one is on the book; a bought one is kept)
        const burl = KILN_OPEN && cl >= 30 && a.gold > 600 && ((a.bag.hone_burl ?? 0) > 0 || !!bestAsk(m, 'hone_burl'));
        needs[burl ? 'hone_burl' : cl >= 20 && a.gold > 600 && bestAsk(m, 'hone_slate') ? 'hone_slate' : 'hone_field'] = 1;
      }
      // the gathering aims' goods (docs/design/skills-next.md §4): a pan of fish for the road, a cheap wrap for young gear
      if (KILN_OPEN) aimWants(a, cl, needs);
      // ML2: the middle levels pack a mending kit for the long hunts (the smiths', tanners' and masons' steady buyer);
      // the kit that suits their gear, the masons' one only once a mason has some on the book
      // (one in the pack, and only once their gear is worth mending out there: some wear on it already)
      if (cl >= 15 && cl < 50 && a.gold > 500 && a.personality !== 'casual' && lowestDurFrac(a.gear) < 0.85) {
        let kit = kitFor(a.gear);
        // the masons' kit mends anything: taken when it is on the book for less than the one that suits them best
        const k3 = bestAsk(m, 'kit_mend_3');
        if (kit === 'kit_mend_3' ? !k3 : k3 && k3.price < (bestAsk(m, kit)?.price ?? Infinity)) kit = kit === 'kit_mend_3' ? 'kit_mend_1' : 'kit_mend_3';
        needs[kit] = 1;
      }
      // the Greenwood's young hunters keep a webmend salve for the long days among the nests (Monsters 6)
      if (cl >= 6 && cl < 20 && a.gold > 150) needs.pot_webmend = 1;
      if (cl >= 36 && a.gold > 1000) needs.pot_emberhide = 1;
      // a pepperfire tonic for the long fights in the Ashen Reach (the trappers' lures compete for the peppers)
      if (cl >= 30 && cl < 45 && a.gold > 700) needs.pot_pepperfire = 1;
      // delvers keep a sigil for their next descent down the Hollow Stair (the Forge carves them from warden splinters)
      for (const sig of agentSigilWants(a, cl)) needs[sig] = 1;
    } else if (a.personality === 'gatherer' && a.gold > 250) needs.pot_swift = 1;
    // newcomers spend their first coins on a starter kit: a couple of small draughts and a pot of stew (the cheap
    // goods the young crafters make; they used to pile up at the vendor floor with nobody to buy them)
    if (now - a.joined < NEWCOMER_DAYS * 86400 && cl < 15 && a.gold > 25) {
      needs.pot_heal_1 = Math.max(needs.pot_heal_1 ?? 0, 2);
      needs.food_rootstew = Math.max(needs.food_rootstew ?? 0, 2);
      if (a.personality === 'gatherer' || a.personality === 'casual') needs.pot_swift = Math.max(needs.pot_swift ?? 0, 1);
    }
    // field hands pack a harvest pie for a long day in the rows (eaten there, see abstractAct/doFarm)
    if ((a.personality === 'gatherer' || a.personality === 'casual') && lv(a, 'cultivation') >= 10 && a.gold > 250) needs.food_harvestpie = Math.max(needs.food_harvestpie ?? 0, 1);
    // trappers keep a snare kit and some bait on hand (the Workbench and the Hearth supply them)
    const tl = lv(a, 'trapping');
    if ((a.personality === 'gatherer' || a.personality === 'hunter') && tl >= 6 && a.gold > 150) {
      needs[agentKitWant(tl).id] = 1;
      needs[tl >= 30 && a.gold > 900 ? 'bait_pepperlure' : 'bait_rootmash'] = 3;
      if (a.gold > 1500 && tl >= 20) needs.pot_tracker = 1;
    } else if (tl >= 3 && a.gold > 60) needs.bait_rootmash = 2; // the odd trap line still wants a sweetener
    // field hands work a scoop of mash into the commons rows for a better harvest (doFarm): the mash's other buyer
    if ((a.personality === 'gatherer' || a.personality === 'casual') && lv(a, 'cultivation') >= 5 && a.gold > 80) needs.bait_rootmash = Math.max(needs.bait_rootmash ?? 0, 4);
    // gatherers of every stripe with coin to spare like a Tracker's Draught for a long gathering run
    if (a.personality === 'gatherer' && a.gold > 1200 && total() >= 60) needs.pot_tracker = 1;
    if (a.gold > 5000 && total() >= 150) needs.pot_hushwing = 1;
    // a trapper who can work a den keeps one of its rare critter's goods as a lucky charm, and now and then pins it
    // to a trap line, where it is used up (steady demand for the rare goods between brews; see doTrap)
    if ((a.personality === 'gatherer' || a.personality === 'hunter') && tl >= 10 && a.gold > 400) {
      const rg = bestTrapTierFor(tl).rareGood;
      needs[rg] = Math.max(needs[rg] ?? 0, 1);
    }
    // the season's tonic is the thing to have while it lasts
    const st = seasonTonicWant(g, a, fighter);
    if (st) {
      needs[st.id] = Math.max(needs[st.id] ?? 0, st.qty);
      priceCap[st.id] = st.cap;
    }
    // a gift for the host of an upcoming gathering (gatherings.ts)
    gatheringWants(g, a, needs);
    // the well-off of every calling like a Clearsight Philter to speed their training
    if (a.gold > 1500 && total() >= 60) needs.pot_sage = 1;
    if (a.gold > 3000 && total() >= 120) needs.pot_owlsight = 1;
    // the wealthy keep a world-boss heartstone on the mantel
    if (a.gold > 2000) needs[WB_TROPHY] = a.gold > 8000 ? 2 : 1;
    if (a.personality === 'crafter' || a.personality === 'merchant' || a.personality === 'hunter') {
      // inputs for best recipes they can do
      craftInputWants(a, m, now, seasonBrew(g), needs, maxPay, priceCap, absent);
    }
    if (KILN_OPEN) this.wantWares(a, needs, priceCap, a.personality === 'crafter' || a.personality === 'merchant' || a.personality === 'hunter', fighter ? cl : 0);
    if ((a.personality === 'crafter' || a.personality === 'merchant' || a.personality === 'hunter') && a.gold > 120) {
      // enchanters keep motes on hand for their own gear; they stock up more when motes are cheap
      const el = lv(a, 'enchanting');
      const want = (id: string, q: number) => (needs[id] = Math.max(needs[id] ?? 0, Math.round(q * Math.min(3, Math.max(0.5, MAT[id].baseValue / a.beliefs[id])))));
      want('mote_faint', 5);
      if (el >= 10 && a.gold > 300) want('mote_bright', 2);
      // a radiant mote or two for the next ascension (they were vendored for want of buyers)
      if (el >= 16 && a.gold > 600) want('mote_radiant', el >= 30 && a.gold > 2500 ? 2 : 1);
    }
    // growers hold back the crop an open granary order wants; merchants buy the goods to deliver
    const gw = (g.chunked ? null : agentGranaryWant(g, a, lv(a, 'cultivation')));
    if (gw) {
      needs[gw.mat] = Math.max(needs[gw.mat] ?? 0, gw.qty);
      maxPay[gw.mat] = Math.max(maxPay[gw.mat] ?? 0, gw.pay);
    }
    // a lintel-shard from the old ruins, for those who can work one
    const rw = relicWant(a, lv(a, 'alchemy'), lv(a, 'smithing'));
    if (rw) {
      needs.ruin_relic = Math.max(needs.ruin_relic ?? 0, rw.qty);
      maxPay.ruin_relic = Math.max(maxPay.ruin_relic ?? 0, rw.pay);
    }
    // a long-term stockpile goal: keep it, and buy toward it
    if (a.goal?.kind === 'mat' && a.goal.mat && MAT[a.goal.mat]) needs[a.goal.mat] = Math.max(needs[a.goal.mat] ?? 0, a.goal.qty ?? 0);
    // (R2-live: nobody bids for what the realm does not have; what they hold of it is for sale)
    if (absent) for (const id of absent) delete needs[id];
    for (const id of shutHere(g.chunked)) delete needs[id];
    // a festival in town: offer some of the season's goods before selling the rest
    agentOffer(g, a);
    // smiths carve a sigil the post is short of (then list it below), and buy splinters and bars to carve the next
    const carve = sigilCarveRecipe(g, a);
    if (carve) {
      sigilCarvedNews(g, a, carve, this.r);
      this.craftOnce(a, carve);
    }
    const carverNeeds = sigilCarverNeeds(g, a);
    for (const id in carverNeeds) {
      const w = carverNeeds[id];
      needs[id] = Math.max(needs[id] ?? 0, w.qty);
      maxPay[id] = Math.max(maxPay[id] ?? 0, w.pay);
    }
    // a curio or two of their own, after every real need (gatherers the one from the node they know best; lore.ts)
    curioWants(a, needs, now);
    // seed saved from the commons rows is kept for the croft's stall, never sold or bought (croftguests.ts)
    seedKeep(a, needs);
    // ML3: a tonic and a stew for the deep floors, a cutting for the shade cloth (cuttings.ts)
    cuttingWants(g, a, needs, priceCap);
    // sell surplus
    // (perf 3d: the bag as it was before selling, without Object.entries' array per material)
    // (Gathering 3, perf: the key list rather than for-in, which re-checks every key of these dictionary-mode records;
    // the same keys in the same order)
    const bagMats = Object.keys(a.bag);
    const bagQty: number[] = [];
    for (let bi = 0; bi < bagMats.length; bi++) bagQty.push(a.bag[bagMats[bi]]);
    for (let bi = 0; bi < bagMats.length; bi++) {
      const mat = bagMats[bi];
      const q = bagQty[bi];
      const keep = needs[mat] ?? 0;
      const surplus = q - keep;
      if (surplus <= 0) continue;
      const bid = bestBid(m, mat);
      const belief = a.beliefs[mat];
      if (belief <= vendorFloor(mat) * 1.05 && (!bid || bid.price < vendorFloor(mat)) && !(this.folk && shelfWants(g, mat))) {
        // not worth the market: dump to the vendor
        // (Economy 9: a whole day's haul of one good is paid down past the first units; vendorglut.ts)
        const v = vendorTake(a, mat, vendorFloor(mat), surplus, now);
        a.gold += v;
        g.ledger('in', isCurio(mat) ? 'collector' : 'vendor', v);
        a.bag[mat] -= surplus;
        if (a.bag[mat] <= 0) delete a.bag[mat];
        continue;
      }
      let price = belief * this.r.range(0.95, 1.12);
      const ask = bestAsk(m, mat);
      // a rival of the player shaves just under the player's ask
      price = this.bonds.rivalPrice(a, mat, price, ask, vendorFloor(mat));
      // impatient sellers hit the bid if it is close to their belief
      if (bid && bid.price >= belief * 0.88) price = bid.price;
      a.bag[mat] -= surplus;
      if (a.bag[mat] <= 0) delete a.bag[mat];
      const filled = placeOrder(m, S, now, a.id, 'sell', mat, price, surplus, true, true);
      // undercutting someone's resting ask (or seeing the player do it) is noticed
      if (ask && ask.owner !== a.id && filled < surplus) {
        if (isPlayerRef(ask.owner) && ask.price < belief * 0.9) this.bonds.onPlayerUndercut(a, ask.owner);
        else if (!isPlayerRef(ask.owner) && price < ask.price * 0.97) this.bonds.onUndercut(ask.owner, a);
      }
    }
    if (this.folk) homeOrders(g, a, needs);
    // buy needs (Gathering 3, perf: the key list, as above; nothing below adds to or takes from `needs`)
    const needMats = Object.keys(needs);
    for (let ni = 0; ni < needMats.length; ni++) {
      const mat = needMats[ni];
      const want = needs[mat];
      const have = a.bag[mat] ?? 0;
      const qty = want - have;
      if (qty <= 0) continue;
      const belief = a.beliefs[mat];
      const ask = bestAsk(m, mat);
      const vend = VENDOR_FOOD.get(mat);
      if (vend && (!ask || ask.price > vend) && belief >= vend * 0.9) {
        const q = Math.min(qty, Math.floor((a.gold * 0.3) / vend));
        if (q > 0) {
          a.gold -= vend * q;
          g.ledger('out', 'vendor', vend * q);
          a.bag[mat] = (a.bag[mat] ?? 0) + q;
        }
        continue;
      }
      let price = belief * this.r.range(0.88, 1.05);
      if (ask && ask.price <= Math.max(belief * 1.15, maxPay[mat] ?? 0)) price = ask.price;
      else if (maxPay[mat] && maxPay[mat] > price) price = Math.min(maxPay[mat] * 0.9, price * 1.25);
      if (priceCap[mat] && price > priceCap[mat]) {
        if (!ask || ask.price > priceCap[mat]) price = priceCap[mat] * this.r.range(0.85, 1);
        a.beliefs[mat] = clampBelief(mat, Math.min(a.beliefs[mat], priceCap[mat]));
      }
      const budget = a.gold * 0.4;
      const q = Math.min(qty, Math.floor(budget / Math.max(0.1, price)));
      if (q <= 0) continue;
      a.gold -= price * q;
      placeOrder(m, S, now, a.id, 'buy', mat, price, q, true, true);
    }
    // (the shared realm) the house of whoever has money to spare (homes.ts)
    if (this.folk) this.homeDone(a, homeVisit(g, a, ROLL_MATS, needs, absent));
    // gear shopping
    if (a.gold > 100 && this.r.chance(0.6)) {
      const budget = a.gold * 0.45;
      let found = false;
      let bestId = 0;
      let bestGain = 0;
      // the power of what they wear, per slot, worked out once (perf 3; perf 3f: by slot number, stamped per visit)
      if (++wornVisit > 0xffffffff) {
        wornStamp.fill(0);
        wornVisit = 1;
      }
      const visit = wornVisit;
      const ls = m.listings;
      boardRoom(ls.length);
      const B = board;
      const me = sellerNum(a.id);
      for (let li = 0; li < ls.length; li++) {
        const l = ls[li];
        if (B.at[li] !== l) {
          // a listing before this one left the board (bought, or taken down): the rest moved up one
          if (B.at[li + 1] === l) boardDrop(li);
          else boardFill(l, li);
        }
        const price = B.price[li];
        if (B.seller[li] === me || price > budget) continue;
        if (B.minLvl[li] > cl || B.broken[li]) continue;
        const si = B.si[li];
        let curP: number;
        if (wornStamp[si] === visit) curP = wornPow[si];
        else {
          const cur = a.gear[B.slot[li]];
          wornPow[si] = curP = cur ? itemPower(cur) : 0;
          wornStamp[si] = visit;
        }
        // worn gear is worth less to a buyer (repairs cost gold)
        const gain = (B.power[li] - curP) * B.wear[li];
        if (gain > 3 && (!found || gain / price > bestGain)) {
          found = true;
          bestId = l.id;
          bestGain = gain / price;
        }
      }
      if (found) {
        const l = m.listings.find((x) => x.id === bestId)!;
        a.gold -= l.price;
        buyListing(m, S, l.id, a.id);
        // chat9: the buyer may show off the upgrade (side rng, own budgets)
        if (!this.quiet) this.director.bought('gear', a, `[${l.item.name}]`, Math.round(l.price), 0, 0, 0.5, this.byId(l.seller), l.item.crafter);
        // (of its maker's own hand: worn gear is sold on by others)
        const maker = l.item.crafter && l.item.crafter !== a.name && !this.away ? this.byId(l.seller) : undefined;
        if (maker?.online && maker.name === l.item.crafter) this.chatter.saw('deal.maker', a, maker, { item: `[${l.item.name}]`, gold: Math.round(l.price) }, 20);
        if (!tellSeller(g, l, a.name) && l.price >= BIG_SALE && !this.quiet) {
          // chat8: a big gear sale between adventurers; the seller (when online) or someone near them talks about it
          const sl = this.byId(l.seller);
          if (sl && sl.online && this.r.chance(0.8)) this.deedTalk('sale', sl, { item: `[${l.item.name}]`, gold: Math.round(l.price) });
        }
      }
    }
    // merchants: simple arbitrage — buy well under the mean
    if (a.personality === 'merchant' && a.gold > 200) {
      for (let k = 0; k < 3; k++) {
        const mat = this.r.pick(ROLL_MATS).id;
        const ask = bestAsk(m, mat);
        const avg = avgPrice(m, mat, now, 7200);
        if (ask && ask.price < avg * 0.8 && ask.owner !== a.id) {
          const q = Math.min(ask.qty, Math.floor((a.gold * 0.2) / ask.price));
          if (q > 0) {
            a.gold -= ask.price * q;
            placeOrder(m, S, now, a.id, 'buy', mat, ask.price, q, false);
          }
        }
      }
    }
    this.benefactor(a);
    seasonGive(g, a, a.online && !this.quiet ? (text) => this.masonSay(a, text) : null);
    this.agentEnchantTick(a);
    // clean up old agent listings that never sold: reprice or vendor
    const stale = staleListings(m, now, a.id);
    if (stale) for (const l of stale) {
      const i = m.listings.indexOf(l);
      if (i < 0) continue; // gone since the instant's scan (bought, or its seller left)
      m.listings.splice(i, 1);
      if (this.r.chance(0.5) && l.price > 20) listItem(m, now, a.id, a.name, l.item, l.price * 0.8);
      else {
        const v = vendorTake(a, GLUT_GEAR, vendorPrice(l.item), 1, now);
        a.gold += v;
        g.ledger('in', 'vendor', v);
      }
    }
  }

  // ---- R2-live: the realm's hands go where goods are dear (docs/design/r2-live.md §13)
  /** How a good's price draws those who can supply it: 0.2 at the vendor's floor, 1 at its worth, 5 at three times that. */
  private pull(a: AgentState, mat: string): number {
    const base = MAT[mat].baseValue;
    return Math.min(3, Math.max(0.35, (a.beliefs[mat] ?? base) / base)) ** 1.5;
  }
  /** How dear what a beast leaves them is, by how often it leaves it (a player's own rows, `own`, are nothing to them). */
  private dropPull(a: AgentState, drops: readonly { id: string; chance: number; own?: true; late?: number }[]): number {
    let v = 0;
    let n = 0;
    for (const d of drops) if (!d.own && !d.late) (v += d.chance * this.pull(a, d.id)), (n += d.chance);
    return n > 0 ? v / n : 0.2;
  }
  /** `x` in whole ones, the odd part by a roll (none when it is whole already). */
  private whole(x: number): number {
    const n = Math.floor(x + 1e-9);
    return x - n > 1e-9 && this.r.chance(x - n) ? n + 1 : n;
  }
  /** What they go out to gather: any skill of theirs, the season's first; on the realm, sooner what sells. */
  gatherSkill(a: AgentState, r: RNG): SkillId {
    const mine = isMason(a) ? MASON_SKILLS : GATHER_SKILLS;
    if (!this.folk) return r.chance(0.45) ? seasonSkill(this.g) : r.pick(mine);
    const season = seasonSkill(this.g);
    return r.weighted(mine, (s) => this.pull(a, this.wildGood(a, s)) * (s === season ? 2 : 1));
  }
  /** What their best node of a skill would give them: the aim they take there, if they take one. */
  private wildGood(a: AgentState, s: SkillId): string {
    const def = bestNodeFor(s, lv(a, s));
    return gearAim(a, def, true)?.id ?? agentAim(a, def).yields;
  }
  /** The dearest and cheapest thing they could bring home from the wilds, evened out: what the rows and the trap lines are weighed against. */
  private wildPull(a: AgentState): number {
    const mine = isMason(a) ? MASON_SKILLS : GATHER_SKILLS;
    let n = 0;
    for (const s of mine) n += this.pull(a, this.wildGood(a, s));
    return n / mine.length;
  }
  /** Share of their gathering spent in the rows (0.12 when crops and wild goods are equally dear, 0.5 at most). */
  private rowShare(a: AgentState): number {
    const l = lv(a, 'cultivation');
    let best = 0;
    for (const c of CROPS) if (c.level <= l) best = Math.max(best, this.pull(a, c.id));
    return Math.min(0.5, (0.12 * best) / this.wildPull(a));
  }
  /** ...and on trap lines (0.08, 0.4). */
  private lineShare(a: AgentState): number {
    return Math.min(0.4, (0.08 * this.pull(a, bestTrapTierFor(lv(a, 'trapping')).good)) / this.wildPull(a));
  }
  /** Of the recipes they could make now, one that pays, the likelier the more it does; null: none does. (`pickRecipe`'s marks.) */
  private payingRecipe(a: AgentState, list: Recipe[]): Recipe | null {
    const gain = (i: number) => {
      const r = list[i];
      if (!recipePass[i] || !r.outMat) return 0;
      let v = (a.beliefs[r.outMat.id] ?? 0) * r.outMat.qty;
      for (const x of r.inputs) v -= (a.beliefs[x.id] ?? 0) * x.qty;
      return Math.max(0, v);
    };
    let sum = 0;
    for (let i = 0; i < list.length; i++) sum += gain(i);
    if (!(sum > 0)) return null;
    let at = this.r.next() * sum;
    for (let i = 0; i < list.length; i++) if ((at -= gain(i)) < 0) return list[i];
    return null;
  }

  /** Enchanters break junk down into motes (they sell the surplus at the post). */
  private agentDisenchantItem(a: AgentState, it: Item) {
    const y = agentDisenchant(this.r, a, it);
    this.addXp(a, 'enchanting', y.xp);
    const qty = Object.values(y.mats).reduce((s, q) => s + q, 0);
    if (a.online && this.r.chance(0.15)) this.chat(a, 'disenchant', { item: it.name, qty });
  }

  /** Enchanters occasionally spend motes on their own worn gear. */
  private agentEnchantTick(a: AgentState) {
    if ((a.personality !== 'crafter' && a.personality !== 'merchant' && a.personality !== 'hunter') || !this.r.chance(0.45)) return;
    for (let k = 0; k < 4; k++) {
      if (k > 0 && !this.r.chance(0.6)) break;
      const res = agentEnchant(this.r, a);
      if (!res) break;
      this.addXp(a, 'enchanting', res.xp);
      this.restat(a);
      if (res.op === 'ascend') this.agentAscendNews(a, res.ok, res.item);
    }
  }

  private agentAscendNews(a: AgentState, ok: boolean, item: Item) {
    const rarity = RARITY_NAMES[item.rarity];
    if (ok) {
      this.recordDeed(a, `Ascended [${item.name}] to ${rarity}.`);
      this.chat(a, 'enchantWin', { rarity, item: item.name }, item.rarity >= 3);
    } else this.chat(a, 'enchantFail', { op: 'ascend' });
  }

  /**
   * ML2 mending kits: when a piece drops below `below` of its max, use the kit from the pack whose mending is worth the
   * most in smith's gold, if that is worth what the kit costs them (their belief of its price, the walk to town thrown
   * in). The kit is destroyed (ledger `matOut.kits`). Returns true when one was used.
   */
  private agentMendKit(a: AgentState, below: number): boolean {
    if (lowestDurFrac(a.gear) >= below) return false;
    let id = '';
    let best = 0;
    for (const k of KIT_IDS) {
      if (!((a.bag[k] ?? 0) > 0)) continue;
      const v = kitValue(a.gear, k);
      if (v > best) ((best = v), (id = k));
    }
    if (!id || best * this.guilds.repairMult(a.id) < (a.beliefs[id] ?? MAT[id].baseValue) * KIT_WALK) return false;
    applyKit(a.gear, id);
    if (--a.bag[id] <= 0) delete a.bag[id];
    ledgerKit(this.g, id);
    this.restat(a);
    if (this.r.chance(0.06)) this.chat(a, 'mendKit', { kit: MAT[id].name });
    return true;
  }

  /** Mend worn gear at the smith when anything drops below `below` of its max (gold destroyed: `repair`). */
  private repairGear(a: AgentState, below: number) {
    if (lowestDurFrac(a.gear) >= below) return;
    const disc = this.guilds.repairMult(a.id);
    const cost = agentRepair(a.gear, a.gold / disc) * disc;
    if (cost <= 0) return;
    a.gold -= cost;
    this.g.ledger('out', 'repair', cost);
    this.restat(a);
    if (cost >= 40 && this.r.chance(0.12)) this.chat(a, 'repairBill', { gold: Math.round(cost) });
  }

  /** Wealth-proportional sink: rent, consumables. Rich adventurers spend more. */
  private upkeep(a: AgentState, dt: number) {
    const excess = a.gold - 500;
    if (excess <= 0) return;
    const cost = excess * 0.04 * (dt / 3600);
    a.gold -= cost;
    this.g.ledger('out', 'upkeep', cost);
  }

  private doCraft(a: AgentState, rt: Runtime, dt: number) {
    const g = this.g;
    const row = RECIPES.find((r) => r.id === a.task.ref);
    if (!row) {
      a.task.until = 0;
      return;
    }
    const rcp = wareRow(a, row);
    const st = g.world.station(rcp.station);
    if (!st) {
      a.task.until = 0;
      return;
    }
    if (dist(a.x, a.y, st.x + 0.5, st.y + 0.5) > 2.5) {
      if (!rt.path.length && !this.walk(a, st.x + this.r.int(-1, 1), st.y)) {
        if (!this.walk(a, st.x, st.y)) a.task.until = 0;
      }
      return;
    }
    if (rt.path.length) return;
    rt.timer += dt;
    if (rt.timer < rcp.time) return;
    rt.timer = 0;
    if (!rcp.inputs.every((i) => (a.bag[i.id] ?? 0) >= i.qty)) {
      a.task.until = 0;
      return;
    }
    this.craftOnce(a, rcp);
  }

  /** With bodies: only what is made at the very counter they stand at is heard of; the step's other crafts are silent. */
  private unheard(a: AgentState, rcp: Recipe): boolean {
    return !!this.folk && !this.quiet && this.folk.body(a)?.at !== rcp.station;
  }

  /** Perf 4c: `k` crafts of a material recipe at once (the bag holds the inputs for all of them: see batchRoom). */
  private craftMany(a: AgentState, rcp: Recipe, k: number): void {
    if (this.unheard(a, rcp)) return this.hushed(() => this.craftMany(a, rcp, k));
    for (let i = 0; i < k; i++) teleAgentCraft(this.g.s, rcp.id);
    for (const i of rcp.inputs) {
      a.bag[i.id] -= i.qty * k;
      if (a.bag[i.id] <= 0) delete a.bag[i.id];
    }
    a.bag[rcp.outMat!.id] = (a.bag[rcp.outMat!.id] ?? 0) + rcp.outMat!.qty * k;
    this.addXp(a, rcp.skill, rcp.xp * k);
    if (!this.quiet) this.folk?.made(a, rcp.station, rcp.outMat!.id);
    if (KILN_OPEN) this.wareUsed(a, rcp);
    if (STONE_BY_BLOCK.has(rcp.outMat!.id)) this.masonDressed(a, rcp.outMat!.id, rcp.outMat!.qty * k);
    else if (FITTING_MATS.has(rcp.outMat!.id)) this.fitterMade(a, rcp.outMat!.id, rcp.outMat!.qty * k);
  }

  /**
   * ML4 Working works: a woodcrafter or smith who just made planks or bars a work takes carries FIT_SHARE of them to it
   * (works.ts agentFit; live and offline alike, no dice). Lines only on a real delivery, never while quiet.
   */
  private fitterMade(a: AgentState, mat: string, k: number) {
    agentFit(this.g, a, mat, k, a.online && !this.quiet ? (text) => this.masonSay(a, text) : null);
  }

  /** Kilncraft: now and then, one who just used a ware up says so (`wareused`). */
  private wareUsed(a: AgentState, rcp: Recipe) {
    const ware = wareOf(rcp);
    // (chatlately.ts `ware.*` speaks of pots that stretch a batch: not of a sinker or a seedpot)
    if (ware && !this.quiet && a.online) this.chatter.saw('ware.used', a, undefined, wareSaid(ware));
    this.sayWare(a, ware);
  }

  /** Kilncraft: `n` of a ware used up at the water or in the rows. */
  private spendWare(a: AgentState, ware: string, n: number) {
    a.bag[ware] -= n;
    if (!(a.bag[ware] > 0)) delete a.bag[ware];
    if (n > 0) this.sayWare(a, ware);
  }

  private sayWare(a: AgentState, ware: string | undefined) {
    if (!ware || this.quiet || !a.online || !this.r.chance(0.15) || !this.director.allow(a, Prio.Ambient)) return;
    const pool = ware === 'ware_flask' ? [...WAREUSED.flask, ...WAREUSED.any] : WAREUSED.any;
    const fresh = pool.filter((t) => !this.recentChat.includes(t));
    const line = this.r.pick(fresh.length ? fresh : pool);
    this.recentChat.push(line);
    this.g.say(a.name, line.split('{ware}').join(MAT[ware].name.toLowerCase()), 'world');
  }

  /**
   * Stonewright 2: a mason who just dressed `k` blocks binds one into a hone when the binder is at hand (hones traded at
   * their cap: masons rarely bound), then carries MASON_LAY_SHARE of the blocks to the lowest-filled open work of the
   * tier (works.ts agentLay; live and offline alike, no dice). Lines only on a real delivery, never while quiet.
   */
  private masonDressed(a: AgentState, block: string, k: number) {
    const t = STONE_BY_BLOCK.get(block)!;
    const hr = RECIPE[`mason_hone_${t.tier}`];
    if (hr && lv(a, 'stonewright') >= hr.level && (a.bag[t.binder] ?? 0) > 0 && (a.bag[block] ?? 0) > 0) this.craftOnce(a, hr);
    agentLay(this.g, a, block, k, a.online && !this.quiet ? (text) => this.masonSay(a, text) : null);
  }

  /**
   * ML5 Benefactors: now and then a gold-rich adventurer who is not a mason (or their guild's bank, as a grant) buys
   * blocks off the book for the lowest open course (works.ts benefactorTick). The whim is a hash of who and the
   * 10-minute bucket, not a draw: the sim's dice stream stays as it was (live and offline alike).
   */
  private benefactor(a: AgentState) {
    if (isMason(a)) return;
    const gd = this.guilds.guildOf(a.id);
    const bank = gd && !gd.members.some(isPlayerRef) && gd.bank >= BENEFACTOR_BANK ? gd : null;
    if (!bank && a.gold < BENEFACTOR_GOLD) return;
    let id = 0;
    for (let i = 0; i < a.id.length; i++) id = (id * 31 + a.id.charCodeAt(i)) | 0;
    const whim = hash2(id, Math.floor(this.g.now / 600), 0x5ca1e);
    if (whim >= BENEFACTOR_CHANCE || !benefactorWork(this.g, a.id)) return;
    const grant = bank && (a.gold < BENEFACTOR_GOLD || whim < BENEFACTOR_CHANCE / 2) ? bank : null;
    benefactorTick(this.g, a, grant, a.online && !this.quiet ? (text) => this.masonSay(a, text) : null);
  }

  /** A mason's line about the works (chat's pacing; the text is built by works.ts from the real delivery). */
  private masonSay(a: AgentState, text: string) {
    if (!this.director.allow(a, Prio.Need)) return;
    this.g.say(a.name, text, 'world');
  }

  private craftOnce(a: AgentState, rcp: Recipe): void {
    if (this.unheard(a, rcp)) return this.hushed(() => this.craftOnce(a, rcp));
    teleAgentCraft(this.g.s, rcp.id);
    for (const i of rcp.inputs) {
      a.bag[i.id] -= i.qty;
      if (a.bag[i.id] <= 0) delete a.bag[i.id];
    }
    if (rcp.outMat) {
      a.bag[rcp.outMat.id] = (a.bag[rcp.outMat.id] ?? 0) + rcp.outMat.qty;
      if (!this.quiet) this.folk?.made(a, rcp.station, rcp.outMat.id);
      if (KILN_OPEN) this.wareUsed(a, rcp);
      if (STONE_BY_BLOCK.has(rcp.outMat.id)) {
        this.addXp(a, rcp.skill, rcp.xp);
        return this.masonDressed(a, rcp.outMat.id, rcp.outMat.qty);
      }
      if (FITTING_MATS.has(rcp.outMat.id)) this.fitterMade(a, rcp.outMat.id, rcp.outMat.qty);
    } else if (rcp.outGear) {
      const l = lv(a, rcp.skill);
      const rr = this.r.next();
      const rarity = rr < 0.006 ? 3 : rr < 0.06 ? 2 : rr < 0.32 ? 1 : 0;
      // a talisman keeps its trophy's virtue (talismanry.ts)
      const tal = talismanOf(rcp.id);
      // ...and a leather piece its cut's grain (leatherwork.ts)
      const lea = leatherOf(rcp.id);
      const pat = patternPiece(rcp.id);
      const it = pat ? makePattern(this.r, pat, l, rarity as 0 | 1 | 2 | 3, a.name) : tal ? makeTalisman(this.r, tal, l, rarity as 0 | 1 | 2 | 3, a.name) : lea ? makeLeather(this.r, lea, l, rarity as 0 | 1 | 2 | 3, a.name) : makeItem(this.r, rcp.outGear.base, rcp.outGear.tier, craftedIlvl(rcp.outGear.tier, l), rarity as 0 | 1 | 2 | 3, a.name);
      if (rarity >= 2) this.recordDeed(a, `Crafted ${RARITY_NAMES[rarity]} [${it.name}].`);
      if (rarity >= 2 && !this.quiet) this.folk?.made(a, rcp.station, '', it.name);
      if (pat) bookSaid(this.g, a, 'gear', { gear: it.name });
      // a fresh carve at the Lodge is news worth a line now and then (only when it really happened, online)
      if (tal && a.online && !this.quiet && this.r.chance(0.15)) this.chat(a, 'talisman', { item: it.name, trophy: MAT[tal.inputs[0].id].name.toLowerCase(), virtue: virtueLabel(tal.virtue) });
      // a fresh stitch off the Tannery bench, likewise
      else if (lea && a.online && !this.quiet && this.r.chance(0.15)) this.chat(a, 'leather', { item: it.name, leather: MAT[lea.inputs[0].id].name.toLowerCase(), grain: grainLabel(lea.grain) });
      if (rarity >= 3 && a.online && !this.quiet) this.g.say('', `${a.name} crafted ${RARITY_NAMES[3]}: [${it.name}]`, 'loot', RARITY_COLORS[3]);
      // chat8: a rare or epic off the bench is news: the crafter or someone nearby talks about it
      if (rarity >= 2 && a.online && !this.quiet && this.r.chance(rarity >= 3 ? 0.9 : 0.6)) this.deedTalk('craft', a, { item: `[${it.name}]`, rarity: RARITY_NAMES[rarity].toLowerCase(), ar: rarity >= 3 ? 'an epic' : 'a rare' });
      this.receiveItem(a, it);
      if (tal) this.agentRecarve(a, l);
    }
    this.addXp(a, rcp.skill, rcp.xp);
  }

  /** At the Lodge bench, a carver with a spare trophy of the strong and gold to spare re-carves a worn talisman. */
  private agentRecarve(a: AgentState, lvl: number) {
    const trophy = Object.keys(RECARVE_TROPHIES).find((id) => (a.bag[id] ?? 0) > 0);
    if (!trophy) return;
    for (const slot of ['amulet', 'ring'] as const) {
      const it = a.gear[slot];
      if (!it?.virtue) continue;
      const cost = recarveCost(it);
      if (a.gold < cost * 4 || recarveBlock(it, lvl, a.gold, a.bag[trophy]) !== null) continue;
      a.bag[trophy] -= 1;
      if (a.bag[trophy] <= 0) delete a.bag[trophy];
      a.gold -= cost;
      this.g.ledger('out', 'recarve', cost);
      recarve(this.r, it, lvl, trophy);
      this.restat(a);
      this.recordDeed(a, `Re-carved the virtue of [${it.name}] with a ${MAT[trophy].name}.`);
      return;
    }
  }

  // ---------------------------------------------------------------- off-screen / offline simulation
  /**
   * Coarse simulation of `seconds` of world time without movement. Used when the
   * player comes back after being away, and to warm up a brand new world.
   */
  catchUp(seconds: number, opts: { maxSeconds?: number; step?: number } = {}): { steps: number } {
    const it = this.catchUpSteps(seconds, opts);
    let r = it.next();
    while (!r.done) r = it.next();
    return r.value;
  }

  /**
   * The offline catch-up, one coarse step at a time: yields its progress (0..1) after each step, so the boot screen
   * can spread a long absence over several frames behind a progress bar. Run to the end it is exactly `catchUp`.
   * (Below in the Hollow Stair it runs in one go: the overworld is swapped in only for the call.)
   */
  *catchUpSteps(seconds: number, opts: { maxSeconds?: number; step?: number } = {}): Generator<number, { steps: number }> {
    const g = this.g;
    bindIds(g.s);
    // the player may be below in the Hollow Stair: the coarse sim works on the overworld
    if (g.delve) return withOverworld(g, () => this.catchUp(seconds, opts));
    const away = seconds;
    seconds = Math.min(seconds, opts.maxSeconds ?? 86400 * 2);
    this.quiet = this.away = true;
    for (const p of [...this.parties.list]) this.parties.disband(p);
    g.history?.beginCatchUp();
    const step = opts.step ?? Math.max(120, seconds / 1200);
    // Q7 follow-up: the notice of the slot the return lands in stays open for the player
    holdBounty(g, g.s.time + Math.ceil(seconds / step) * step, seconds);
    let steps = 0;
    for (let t = 0; t < seconds; t += step) {
      steps++;
      g.s.time += step;
      const now = g.now;
      for (const a of [...this.agents]) {
        if (now >= a.toggleAt) {
          if (a.online) {
            this.setOnline(a, false);
            this.schedule(a, now + a.gapLen * this.r.range(0.5, 1.5));
          } else {
            if (now > a.quitAt) {
              this.removeAgent(a);
              continue;
            }
            this.setOnline(a, true);
            this.schedule(a, now + a.sessionLen * this.r.range(0.5, 1.5));
            fadeBonds(a);
            this.merchants.onLogin(a);
          }
        }
        if (!a.online) continue;
        this.coarseStep(a, step);
      }
      this.ties.coarseStep();
      if (now > g.s.nextAgentAt) {
        g.s.nextAgentAt = now + this.r.range(600, 1500);
        if (this.roomForArrival()) this.newcomer();
      }
      // R2-live: what a chunked realm keeps closed never runs there, the boot's catch-up included
      if (!g.chunked) {
        if (now >= g.s.rift.opensAt) this.coarseRift();
        worldBossCoarse(g);
        bountyCoarse(g);
        caravanCoarse(g);
        raidCoarse(g);
        campCoarse(g, step);
        seasonCoarse(g);
        festivalCoarse(g);
      }
      this.guilds.coarse(step);
      if (!g.chunked) {
        travelCoarse(g, step);
        placesCoarse(g, step);
        outpostCoarse(g, step);
        haulCoarse(g, step);
        homesteadCoarse(g, step);
        roadCampCoarse(g, step);
        croftWalkCoarse(g);
      }
      this.merchants.tick();
      expireOrders(g.s.market, g.settlement, now);
      tickContracts(g.s, g.roster, notAsked(g));
      seasonWorkTick(g, true), raisingTick(g, true);
      agentsTakeContracts(g, this.r, Math.min(1, (0.006 * step) / 5), false);
      needsTick(g, step, false);
      if (!g.chunked) {
        tickGatherings(g, step, true);
        tickGranary(g, this.r, false);
      }
      g.history?.tick(true);
      yield Math.min(1, (t + step) / seconds);
    }
    for (const a of this.agents) {
      // (R2-live: the solo town is not on a chunked map; its adventurers are already where `startFolk` put them)
      if (!g.chunked) this.placeInTown(a, 6);
      a.hp = this.stats(a).maxHp;
      a.task = { kind: 'idle', until: 0 };
      // a catch-up in the middle of a session (a tab back from the background) must not leave a live walk behind:
      // its next step from the town square would cut straight through walls and water
      const rt = this.rt.get(a.id);
      if (rt) {
        rt.path = [];
        rt.target = null;
        rt.node = null;
      }
    }
    g.s.rift.active = false;
    g.s.rift.opensAt = g.now + this.r.range(420, 900);
    if (this.riftBoss) this.riftBoss.dead = true;
    this.riftBoss = null;
    this.quiet = this.away = false;
    g.history?.endCatchUp(seconds);
    // play data: here, not in catchUp(), so the boot's stepped catch-up records it too
    teleCaughtUp(g, away);
    rolesCaughtUp(g);
    noticesCatchUp(g, seconds);
    return { steps };
  }

  /**
   * Offline (coarse) rift: one guardian appears in a random zone; the strongest online adventurers who can reach that
   * zone fight it with the same 8-minute window as a live rift. If their combined damage is enough, they share the
   * kill exactly like a live rift (same xp/gold/ember/loot rules via rewardAgentKill, so the ledger stays consistent).
   */
  private coarseRift() {
    const g = this.g;
    const R = g.s.rift;
    if (R.active) {
      R.active = false;
      if (this.riftBoss) this.riftBoss.dead = true;
      this.riftBoss = null;
    }
    R.opensAt = g.now + this.r.range(900, 1500) + this.r.range(120, 480);
    const z = this.r.int(1, 4);
    const level = ZONES[z].maxLevel;
    const boss = this.r.pick(RIFT_BOSSES);
    const st = monsterStats(level, { hpMul: 16, dmgMul: 1.5 });
    const fighters = this.online()
      .filter((a) => lv(a, 'combat') >= ZONES[z].minLevel)
      .sort((x, y) => lv(y, 'combat') - lv(x, 'combat'))
      .slice(0, 6)
      .map((a) => {
        const s = this.stats(a);
        return { a, dps: (s.dmg / s.atkInterval) * this.r.range(0.5, 1) };
      });
    const total = fighters.reduce((s, f) => s + f.dps, 0);
    // they have ~8 minutes, but spend much of it walking and dodging
    if (!fighters.length || total * 480 * this.r.range(0.3, 0.7) < st.hp) return;
    const drops = [{ id: 'rift_ember', chance: 1, min: 1, max: 3 }, HORN_DROP];
    for (const f of fighters) {
      const share = f.dps / total;
      if (share < 0.03) continue;
      this.rewardAgentKill(f.a, level, st.xp * 12 * share * 2, Math.round(st.gold * 15 * share), drops, boss.name, true);
      for (const b of ['rift', `rift:${boss.name}`]) agentSpoils(this.g, f.a, b);
    }
  }

  private abstractAct(a: AgentState, dt: number, force?: Act) {
    const p = a.personality;
    const roll = this.r.next();
    // ('trade' and 'idle' force nothing: the step rolls its own act, folkkit.ts)
    const act = force === 'trade' || force === 'idle' ? undefined : force;
    const fightW = p === 'grinder' ? 0.75 : p === 'hunter' ? 0.6 : p === 'casual' ? 0.35 : p === 'merchant' ? 0.2 : 0.1;
    const craftW = p === 'crafter' ? 0.55 : p === 'merchant' ? 0.25 : p === 'hunter' ? 0.15 : 0.08;
    if (act ? act === 'fight' : roll < fightW) {
      const cl = lv(a, 'combat');
      const st = this.stats(a);
      const zoneMonsters = zoneMonstersFor(cl);
      let def = !zoneMonsters.length ? MONSTERS[0] : this.folk ? this.r.weighted(zoneMonsters.slice(-HUNT_CHOICE), (d) => this.dropPull(a, d.drops)) : zoneMonsters[zoneMonsters.length - 1 - this.r.int(0, Math.min(2, zoneMonsters.length - 1))];
      const ml = Math.max(1, Math.min(cl + 1, ZONES[def.zone].maxLevel));
      // Monsters 6: some of the zone's kills fall on its nesting kinds (their own haunts, about a fifth of the wood's;
      // Monsters 7: an eighth or so out in the other zones, where their haunts are fewer among more)
      const nk = nestKindsFor(def.zone, ml);
      if (nk.length && this.r.chance(nestShare(def.zone))) def = nk[this.r.int(0, nk.length - 1)];
      const ms = monsterStats(ml, def);
      const ttk = ms.hp / Math.max(1, st.dmg / st.atkInterval) + 6; // + walking
      const kills = Math.max(0, Math.floor((dt / ttk) * this.r.range(0.6, 1)));
      const sm = seasonRewardMul(this.g, def.shape);
      for (let k = 0; k < Math.min(kills, 40); k++) this.rewardAgentKill(a, ml, ms.xp * sm.xp, Math.round(ms.gold * sm.gold), def.drops, def.name, false, 1, def);
      farParts(this.g, a, def.zone, ml, Math.min(kills, 40), !!this.folk);
      // now and then one of them was an elite, and left its fang (Talismanry 2; no extra gold)
      if (ml >= ELITE_MIN_LEVEL && kills > 0 && this.r.chance(Math.min(1, Math.min(kills, 40) * ELITE_CHANCE * FANG_CHANCE))) a.bag[ELITE_FANG] = (a.bag[ELITE_FANG] ?? 0) + 1;
      // food use
      const food = FOODS.find((f) => (a.bag[f] ?? 0) > 0);
      const use = (id: string, n: number) => {
        a.bag[id] = (a.bag[id] ?? 0) - n;
        if (!(a.bag[id] > 0)) delete a.bag[id];
      };
      if (food) use(food, Math.ceil(kills / 6));
      if (kills > 2 && (a.bag.food_rootstew ?? 0) > 0) use('food_rootstew', 1);
      if (kills > 2 && (a.bag.food_perch ?? 0) > 0) use('food_perch', 1);
      if (kills > 2 && (a.bag.food_bream ?? 0) > 0) use('food_bream', 1);
      if (kills > 2) for (const d of OUTING_DISHES) if (a.bag[d] > 0) use(d, 1);
      if (kills > 2) for (const d of BOOK_DISHES) if (a.bag[d] > 0) use(d, 1);
      if (kills > 3 && (a.bag.food_harvestpie ?? 0) > 0 && this.r.chance(0.6)) use('food_harvestpie', 1);
      // a roast before the cold fights (the frostgourd growers' best buyer, through the Hearth)
      if (kills > 5 && (a.bag.food_gourdfeast ?? 0) > 0 && this.r.chance(0.25)) use('food_gourdfeast', 1);
      // hard sessions use up draughts and tonics too
      if (kills > 4) {
        const pot = HEAL_POTIONS.find((f) => (a.bag[f] ?? 0) > 0);
        if (pot && this.r.chance(0.5)) use(pot, 1);
        const tonic = firstHeld(a.bag, savesForStair(a) ? HUNT_TONICS : TONIC_MATS);
        if (tonic && this.r.chance(0.3)) use(tonic, 1);
        const hone = HONES.find((h) => (a.bag[h] ?? 0) > 0);
        if (hone && this.r.chance(0.4)) use(hone, 1);
      }
      if (this.r.chance(0.04)) {
        a.deaths++;
        teleAgentDeath(this.g.s, def.name);
        this.recordDeed(a, `Was slain by a ${def.name}.`);
        const lost = Math.floor(a.gold * 0.1);
        a.gold -= lost;
        this.g.ledger('out', 'death', lost);
        if (wearAll(a.gear, DEATH_WEAR).length) this.restat(a);
      }
    } else if (act ? act === 'craft' : roll < fightW + craftW) {
      this.agentEnchantTick(a);
      let n = Math.floor(dt / 3);
      let again = false;
      while (n > 0) {
        const rcp = this.pickRecipe(a, again);
        if (!rcp) break;
        // Perf 4c: a material pick is worked a few times running (as far as the bag and the step allow), one pick
        // and one bag update for the batch instead of one per craft (gear is still rolled piece by piece)
        const k = rcp.outMat ? Math.min(n, CRAFT_BATCH, batchRoom(a.bag, rcp)) : 1;
        n -= k;
        if (k > 1) this.craftMany(a, rcp, k);
        else this.craftOnce(a, rcp);
        again = true;
        // a material craft only moves its inputs and output in the bag; gear may be equipped, sold or broken down
        // (a dressed block may be bound into a hone and carried to a work as well: masonDressed; the bag is read afresh)
        craftedSince = rcp.outMat && !STONE_BY_BLOCK.has(rcp.outMat.id) ? rcp : null;
      }
    } else if ((p === 'gatherer' || p === 'casual') && this.r.chance(this.folk ? this.rowShare(a) : 0.12 * this.farmPull(a))) {
      // Adventurers × map 9: offline too, seasoned growers sow saved seed and save a little (one roll each per step)
      const seasoned = lv(a, 'cultivation') >= ROUND.level;
      const sown = seasoned ? sowSaved(this.g, a, lv(a, 'cultivation'), false) : null;
      raiseCutting(this.g, a, dt * 0.7);
      const y = agentTendYield(lv(a, 'cultivation'), dt * this.r.range(0.5, 0.9), this.r.next(), sown ?? this.cropFor(a));
      if (sown) y.qty++;
      // mash worked into the rows, as on a live visit (about a scoop a minute)
      const mash = Math.min(a.bag.bait_rootmash ?? 0, Math.floor(dt / 60));
      if (mash > 0) {
        a.bag.bait_rootmash -= mash;
        if (a.bag.bait_rootmash <= 0) delete a.bag.bait_rootmash;
        y.qty += mash;
      }
      const pots = a.bag.ware_seedpot > 0 ? Math.min(a.bag.ware_seedpot, this.whole(dt / POT_SECS)) : 0;
      if (pots > 0) {
        this.spendWare(a, 'ware_seedpot', pots);
        y.qty += pots * SEEDPOT_CROPS;
      }
      a.bag[y.crop.id] = (a.bag[y.crop.id] ?? 0) + y.qty;
      if (seasoned && y.qty > 0) saveSeed(this.g, a, y.crop);
      this.addXp(a, 'cultivation', y.xp);
      agentFieldFind(this.g, a, cropLore(y.crop.id), y.qty, false);
      // a long day in the rows: the packed pie is lunch
      if ((a.bag.food_harvestpie ?? 0) > 0 && this.r.chance(0.5) && --a.bag.food_harvestpie <= 0) delete a.bag.food_harvestpie;
    } else if ((p === 'gatherer' || p === 'hunter') && this.r.chance(this.folk ? this.lineShare(a) : 0.08)) {
      // a few trap lines over the step: each may spend the lucky charm, as on a live line
      const rg = bestTrapTierFor(lv(a, 'trapping')).rareGood;
      const charm = (a.bag[rg] ?? 0) > 0 && this.r.chance(Math.min(0.8, dt / 1500));
      if (charm) (a.bag[rg]--, a.bag[rg] <= 0 && delete a.bag[rg]);
      const y = agentTrapLine(a.bag, lv(a, 'trapping'), dt * this.r.range(0.4, 0.8) * (charm ? 1.1 : 1) * tierCatchMul(this.g, bestTrapTierFor(lv(a, 'trapping')).tier), this.r);
      this.addXp(a, 'trapping', y.xp);
      agentFieldFind(this.g, a, warrenLore(y.tier.tier), y.qty + y.rare, false);
    } else {
      const s = this.gatherSkill(a, this.r);
      const lvl = lv(a, s);
      const ga = gearAim(a, bestNodeFor(s, lvl), true);
      const def = ga ? NODE_DEF[ga.node] : bestNodeFor(s, lvl);
      const what = agentAim(a, def);
      const actions = Math.floor((dt / (what.time + 1.2)) * this.r.range(0.5, 0.9));
      // (gear is used up one catch in ten: once the last is gone the rest of the step is the plain catch)
      const n = what.gear ? Math.min(actions, Math.round(a.bag[what.gear] / AIM_WEAR)) : actions;
      if (what.gear) this.spendWare(a, what.gear, Math.min(a.bag[what.gear], this.whole(n * AIM_WEAR)));
      if (n > 0) a.bag[what.yields] = (a.bag[what.yields] ?? 0) + n; // (a step may be too short for one)
      if (n < actions) a.bag[def.yields] = (a.bag[def.yields] ?? 0) + actions - n;
      // a long gathering session uses up a gathering tonic, like a live one does (they used to pile up unused)
      if (actions > 6 && this.r.chance(0.35)) {
        const tonic = firstHeld(a.bag, GATHER_TONICS);
        if (tonic && --a.bag[tonic] <= 0) delete a.bag[tonic];
      }
      seasonalGather(this.g, a, s, what.yields, actions);
      agentHarvest(this.g, a, def, actions, false);
      agentFinds(this.g, a, def.id, actions, a.xp[s]);
      this.addXp(a, s, what.xp * n + def.xp * (actions - n));
    }
  }
}
