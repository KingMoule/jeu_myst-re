import { agentFinds, playerFinds } from './bookdrops';
import { RNG, hash2 } from '../core/rng';
import { MAT, NODE_DEFS, type GatherNodeDef } from '../data/items';
import {
  AGENT_CURIO,
  AGENT_FIELD_CURIO,
  AGENT_FIELD_PER,
  ALL_LORES,
  COLLECTOR_SHARE,
  CROP_EXTRA,
  CROP_HEAD_START,
  CROP_LORE,
  CROP_SEED_BACK,
  FIELD_CURIO_CHANCE,
  FIELD_CURIO_LINES,
  FIELD_CURIO_PITY,
  FIELD_LORE_AT,
  FIELD_PERKS,
  FIELD_UNIT,
  LORE_BY_KIND,
  SET_HEAD_START,
  SET_RARE,
  SHELF_SKILLS,
  WARREN_EXTRA,
  WARREN_LORE,
  WARREN_RARE,
  WARREN_XP,
  CURIO_CHANCE,
  CURIO_CHAT_GAP,
  CURIO_IDS,
  CURIO_LINES,
  CURIO_PITY,
  CURIO_RICH_GOLD,
  CURIO_WANT_GOLD,
  LORES,
  LORE_AT,
  LORE_BY_CURIO,
  LORE_BY_NODE,
  LORE_COLOR,
  LORE_DOUBLE,
  LORE_INDEX,
  LORE_MAX,
  LORE_PERKS,
  LORE_RANK_NAMES,
  LORE_RESPAWN,
  LORE_SKILLS,
  LORE_SPARE,
  LORE_SPEED,
  SET_NAMES,
  SET_SPEED,
  SET_XP,
  SHELF_SLOTS,
  isCurio,
  type FieldLoreDef,
  type LoreDef,
} from '../data/lore';
import { CROFT_NAME } from '../data/homestead';
import { SKILL_BY_ID, levelForXp, type SkillId } from '../data/skills';
import type { Game } from './game';
import { nearCroft } from './homestead';
import { addMat, canAddMat, countMat, removeMat } from './inventory';
import type { AgentState, GameState, PlayerState } from './state';
import type { GatherNode } from './world';
import { mine, refOf, type PlayerWorld } from './actor';
import { noteGot, noteHaul } from './spoils';

/**
 * Gathering 2: lore and curios (data/lore.ts).
 * - Lore: every harvest of a node kind counts toward its lore (`PlayerState.lore.n`), apart from skill xp. Four ranks,
 *   each a small perk for that kind only (loreTuning, applied in Game.update's gather step): faster harvests, a double
 *   harvest now and then, a harvest that spares the node, and at the top more curios and nodes that come back sooner.
 * - Curios: the kind's rare find. The roll is a hash of the character, the kind and the harvest count (no RNG stream:
 *   deterministic and save-stable), with bad-luck protection (`dry`: harvests since that kind's last curio).
 * - The curio shelf under the croft's trophy wall (`HomesteadSave.shelf`): a full row of one trade's four curios makes
 *   that trade's gathering a little faster and its lessons land a little better.
 * - The collector at General Goods pays more than the plain vendor (ledger `collector`); the order book is the other way.
 * - Adventurers turn curios up too (their own RNG stream, live and offline), keep one if they can afford it (gatherers
 *   their best node's, the wealthy one they fancy), and sell the rest on the book, or to the collector when nobody bids
 *   (sim.ts: a curio's vendor floor is the collector's price); a real find may get a chat line.
 *
 * Saved: optional `PlayerState.lore` and `HomesteadSave.shelf`, repaired by migrate. The rest is runtime.
 */

export interface LoreSave {
  /** Harvests per node kind (node id -> count). */
  n: Record<string, number>;
  /** Harvests of each kind since its last curio (bad-luck protection). */
  dry: Record<string, number>;
  /** Curio ids ever found by the player (the Lore tab shows silhouettes until then). */
  found: string[];
}

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Repair a loaded lore record (migrate): unknown kinds and broken counts are dropped. */
export function sanitizeLore(p: { lore?: unknown }) {
  const raw = p.lore as LoreSave | undefined;
  if (raw === undefined) return;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return void delete p.lore;
  const counts = (o: unknown) => {
    const out: Record<string, number> = {};
    if (o && typeof o === 'object' && !Array.isArray(o)) for (const [k, v] of Object.entries(o)) if (LORE_BY_KIND[k] && fin(v) && v >= 1) out[k] = Math.min(1e9, Math.floor(v));
    return out;
  };
  raw.n = counts(raw.n);
  raw.dry = counts(raw.dry);
  for (const k of Object.keys(raw.dry)) raw.dry[k] = Math.min(raw.dry[k], curioPity(LORE_BY_KIND[k]) - 1);
  raw.found = Array.isArray(raw.found) ? [...new Set(raw.found.filter((id: unknown) => typeof id === 'string' && isCurio(id)))] : [];
}

export function ensureLore(p: PlayerState): LoreSave {
  return (p.lore ??= { n: {}, dry: {}, found: [] });
}

// ------------------------------------------------------------------ lore

export const loreCount = (p: PlayerState, node: string): number => p.lore?.n[node] ?? 0;
/** The trade a kind of lore belongs to. */
export const loreSkill = (l: LoreDef): SkillId | null => l.skill ?? NODE_DEFS.find((d) => d.id === l.node)?.skill ?? null;
/** Gathering 3: the slow trades' kinds (crops and warrens) count fewer, slower harvests: their ranks come sooner. */
export const loreAt = (l: LoreDef | undefined): number[] => (l?.skill && FIELD_LORE_AT[l.skill]) || LORE_AT;
/** What a kind's count is made of ("harvests", "catches"). */
export const loreUnit = (l: LoreDef): string => (l.skill && FIELD_UNIT[l.skill]) || 'harvests';
/** The rank a number of harvests earns (0..LORE_MAX), on the gathering thresholds or a slow trade's (`at`). */
export function rankFor(count: number, at: readonly number[] = LORE_AT): number {
  let r = 0;
  for (let i = 1; i <= LORE_MAX; i++) if (count >= at[i]) r = i;
  return r;
}
export const loreRank = (p: PlayerState, node: string): number => rankFor(loreCount(p, node), loreAt(LORE_BY_KIND[node]));
/** The best lore rank the player holds in any kind. */
export function bestLoreRank(p: PlayerState): number {
  let r = 0;
  for (const l of LORES) r = Math.max(r, loreRank(p, l.node));
  return r;
}
export const perkLine = (l: LoreDef, rank: number): string => ((l.skill && FIELD_PERKS[l.skill]) || LORE_PERKS)[rank].replace('{at}', l.at);

/** Progress toward the next rank: harvests so far, the next rank's threshold (null at the top) and the fraction. */
export function loreProgress(count: number, at: readonly number[] = LORE_AT): { rank: number; next: number | null; pct: number } {
  const rank = rankFor(count, at);
  if (rank >= LORE_MAX) return { rank, next: null, pct: 1 };
  const lo = at[rank];
  const hi = at[rank + 1];
  return { rank, next: hi, pct: Math.max(0, Math.min(1, (count - lo) / (hi - lo))) };
}

/** The line under a hovered node: its kind's lore and rank, and the way to the next (or the level it needs). */
export function loreBadge(g: Game, def: GatherNodeDef): string | null {
  const l = LORE_BY_NODE[def.id];
  if (!l) return null;
  if (g.level(def.skill) < def.level) return `${def.name}: needs ${SKILL_BY_ID[def.skill].name} ${def.level}`;
  const n = loreCount(g.p, def.id);
  const pr = loreProgress(n);
  return `${l.name} · ${LORE_RANK_NAMES[pr.rank]}${pr.next ? ` · ${n}/${pr.next}` : ''}`;
}

/** Gathering 3: the same line for a crop or a kind of warren (null when it keeps no lore). */
export function kindLoreBadge(g: Game, l: LoreDef | undefined): string | null {
  if (!l) return null;
  const n = loreCount(g.p, l.node);
  const pr = loreProgress(n, loreAt(l));
  return `${l.name} · ${LORE_RANK_NAMES[pr.rank]}${pr.next ? ` · ${n}/${pr.next}` : ''}`;
}

export interface LoreTuning {
  /** Gathering speed (percent, added). */
  speed: number;
  /** Double-harvest chance (percent, added). */
  yieldPct: number;
  /** Chance a harvest spends nothing from the node. */
  spare: number;
  /** Respawn time multiplier when the player exhausts the node. */
  respawnMul: number;
  /** Skill xp multiplier. */
  xpMul: number;
}
const NO_TUNING: LoreTuning = { speed: 0, yieldPct: 0, spare: 0, respawnMul: 1, xpMul: 1 };

/**
 * What the player's lore of a node kind, and the shelf's row for its trade, add to a harvest of it. S3.5b: here and below `s.player`
 * is the acting player, `w` their own world (`mine(g)`), whose shelf counts.
 */
export function loreTuning(s: GameState, def: GatherNodeDef, w: PlayerWorld = s): LoreTuning {
  const r = loreRank(s.player, def.id);
  const set = setComplete(w, def.skill);
  if (!r && !set) return NO_TUNING;
  return {
    speed: (r >= 1 ? LORE_SPEED : 0) + (set ? SET_SPEED : 0),
    yieldPct: r >= 2 ? LORE_DOUBLE : 0,
    spare: r >= 3 ? LORE_SPARE : 0,
    respawnMul: r >= 4 ? LORE_RESPAWN : 1,
    xpMul: set ? 1 + SET_XP / 100 : 1,
  };
}

// ------------------------------------------------------------------ curios (the player)

/** The player's chance of a kind's curio per harvest at a lore rank (`l`: a slow trade's kind has its own odds). */
export const curioChance = (rank: number, l?: LoreDef): number => ((l?.skill && FIELD_CURIO_CHANCE[l.skill]) || CURIO_CHANCE)[Math.max(0, Math.min(LORE_MAX, rank))];
/** Harvests of a kind without its curio before the next one turns it up. */
export const curioPity = (l: LoreDef | undefined): number => (l?.skill && FIELD_CURIO_PITY[l.skill]) || CURIO_PITY;

/** Each character's own curio luck (the same world seed would otherwise give everyone the same finds). */
export const curioSalt = (p: PlayerState): number => ((p.created % 2147483647) ^ 0x6c0e15) | 0;

/**
 * Does the `n`-th harvest of a kind (`kind` its LORES index), with `dry` harvests since its last curio, turn the curio
 * up? Pure: the same character, kind and count always roll the same.
 */
export function curioRoll(salt: number, kind: number, n: number, dry: number, rank: number, l?: LoreDef): boolean {
  if (dry + 1 >= curioPity(l)) return true;
  return hash2(n, kind, salt) < curioChance(rank, l);
}

export interface HarvestResult {
  /** The new rank when this harvest raised it, else 0. */
  rankUp: number;
  /** The curio found, if any. */
  curio: string | null;
}

/** After each of the player's harvests (Game.update): lore, a rank-up toast, maybe a curio. */
export function playerHarvest(g: Game, node: GatherNode): HarvestResult {
  const res: HarvestResult = { rankUp: 0, curio: null };
  const l = LORE_BY_NODE[node.def.id];
  if (!l) return res;
  const lo = ensureLore(g.p);
  const id = l.node;
  const before = rankFor(lo.n[id] ?? 0);
  const n = (lo.n[id] = (lo.n[id] ?? 0) + 1);
  const rank = rankFor(n);
  if (rank > before) {
    res.rankUp = rank;
    announceRank(g, l, rank, n, node.x, node.y);
  }
  const dry = lo.dry[id] ?? 0;
  if (curioRoll(curioSalt(g.p), LORE_INDEX[id], n, dry, rank)) {
    delete lo.dry[id];
    res.curio = l.curio;
    announceCurio(g, l, 1, node.x, node.y);
  } else lo.dry[id] = dry + 1;
  if (res.rankUp || res.curio) g.emit('lore');
  return res;
}

function announceRank(g: Game, l: LoreDef, rank: number, n: number, x: number, y: number) {
  g.toast(`📜 ${l.name}: ${LORE_RANK_NAMES[rank]}! ${perkLine(l, rank)}.`, LORE_COLOR);
  g.system(`Your ${l.name.toLowerCase()} grows: ${LORE_RANK_NAMES[rank]} (${n} ${loreUnit(l)}). ${perkLine(l, rank)}.`, LORE_COLOR);
  g.float(x + 0.5, y - 1.1, `${l.name}: ${LORE_RANK_NAMES[rank]}`, LORE_COLOR, true);
  g.emit('sfx', 'levelup');
}

/** The player turned up `qty` of a kind's curio: into the bags, and the news. */
function announceCurio(g: Game, l: LoreDef, qty: number, x: number, y: number) {
  const lo = ensureLore(g.p);
  const c = MAT[l.curio];
  noteHaul(g, l.node, l.curio, qty, qty);
  noteGot(g, l.curio, qty);
  g.giveMat(refOf(g), l.curio, qty);
  const first = !lo.found.includes(l.curio);
  if (first) lo.found.push(l.curio);
  const many = qty > 1 ? `${qty} ` : '';
  g.float(x + 0.5, y - 1.5, `${c.icon} ${many}${c.name}!`, c.color, true);
  g.toast(`${c.icon} A curio${first ? ', your first of its kind' : ''}: ${many}${c.name}!`, c.color);
  g.say('', `${c.icon} You turned up a curio from ${l.from}: ${many}[${c.name}].${first ? ' Set it on the curio shelf at your croft, or sell it to the collector at General Goods.' : ''}`, 'loot', c.color);
  g.emit('sfx', 'rare');
}

// ------------------------------------------------------------------ Gathering 3: the rows and the warrens (the player)

export interface CropTuning {
  /** Share of the growing time already done when a seed goes in. */
  headStart: number;
  /** Chance of one more crop per harvest. */
  extra: number;
  /** Added to the crop's seed-back chance. */
  seedBack: number;
  /** Cultivation xp multiplier. */
  xpMul: number;
}
const NO_CROP: CropTuning = { headStart: 0, extra: 0, seedBack: 0, xpMul: 1 };

/** What the player's lore of a crop, and the shelf's Cultivation row, add to sowing and harvesting it (field and garden). */
export function cropTuning(s: GameState, cropId: string, w: PlayerWorld = s): CropTuning {
  const l = CROP_LORE[cropId];
  const r = l ? loreRank(s.player, l.node) : 0;
  const set = setComplete(w, 'cultivation');
  if (!r && !set) return NO_CROP;
  return {
    headStart: (r >= 1 ? CROP_HEAD_START : 0) + (r >= 4 ? CROP_HEAD_START : 0) + (set ? SET_HEAD_START : 0),
    extra: r >= 2 ? CROP_EXTRA : 0,
    seedBack: r >= 3 ? CROP_SEED_BACK : 0,
    xpMul: set ? 1 + SET_XP / 100 : 1,
  };
}

export interface WarrenTuning {
  /** Rare-critter chance multiplier. */
  rareMul: number;
  /** Chance of one more good per catch. */
  extra: number;
  /** Trapping xp multiplier. */
  xpMul: number;
}
const NO_WARREN: WarrenTuning = { rareMul: 1, extra: 0, xpMul: 1 };

/** What the player's lore of a warren tier, and the shelf's Trapping row, add to emptying a snare there. */
export function warrenTuning(s: GameState, tier: number, w: PlayerWorld = s): WarrenTuning {
  const l = WARREN_LORE[tier];
  const r = l ? loreRank(s.player, l.node) : 0;
  const set = setComplete(w, 'trapping');
  if (!r && !set) return NO_WARREN;
  return {
    rareMul: WARREN_RARE[r] * (set ? SET_RARE : 1),
    extra: r >= 2 ? WARREN_EXTRA : 0,
    xpMul: (1 + (r >= 4 ? WARREN_XP : 0) / 100) * (set ? 1 + SET_XP / 100 : 1),
  };
}

/**
 * After one of the player's crop harvests (`count` 1) or a snare's catches: the kind's lore, a rank-up, and a curio
 * roll for each harvest or catch (the same stateless roll and bad-luck protection as a gathering harvest, on the kind's
 * own odds). (x, y): the tile the news floats over.
 */
export function playerFieldLore(g: Game, l: FieldLoreDef | undefined, count: number, x: number, y: number): HarvestResult {
  const res: HarvestResult = { rankUp: 0, curio: null };
  count = Math.floor(count);
  if (!l || !(count >= 1)) return res;
  playerFinds(g, l.node, count, x, y); // (the item book's, beside the curio)
  const lo = ensureLore(g.p);
  const id = l.node;
  const at = loreAt(l);
  const before = lo.n[id] ?? 0;
  const salt = curioSalt(g.p);
  const kind = LORE_INDEX[id];
  let dry = lo.dry[id] ?? 0;
  let found = 0;
  for (let k = 1; k <= count; k++) {
    if (curioRoll(salt, kind, before + k, dry, rankFor(before + k, at), l)) {
      found++;
      dry = 0;
    } else dry++;
  }
  const n = (lo.n[id] = before + count);
  if (dry > 0) lo.dry[id] = Math.min(dry, curioPity(l) - 1);
  else delete lo.dry[id];
  const rank = rankFor(n, at);
  if (rank > rankFor(before, at)) {
    res.rankUp = rank;
    announceRank(g, l, rank, n, x, y);
  }
  if (found) {
    res.curio = l.curio;
    announceCurio(g, l, found, x, y);
  }
  if (res.rankUp || res.curio) g.emit('lore');
  return res;
}

/** The lore of a crop (by crop id) or of a warren tier. */
export const cropLore = (cropId: string): FieldLoreDef | undefined => CROP_LORE[cropId];
export const warrenLore = (tier: number): FieldLoreDef | undefined => WARREN_LORE[tier];

// ------------------------------------------------------------------ the curio shelf

export const shelfSlots = (w: PlayerWorld): number => SHELF_SLOTS[w.homestead?.lv.trophywall ?? 0] ?? 0;
export const shelfOf = (w: PlayerWorld): readonly string[] => w.homestead?.shelf ?? [];
/** The four curios of a trade, lowest tier first. */
export const setCurios = (skill: SkillId): string[] => ALL_LORES.filter((l) => loreSkill(l) === skill).map((l) => l.curio);
const SET_OF: Record<string, string[]> = Object.fromEntries(SHELF_SKILLS.map((k) => [k, setCurios(k)]));

/** Are all four of a trade's curios on the shelf? */
export function setComplete(w: PlayerWorld, skill: SkillId): boolean {
  const shelf = w.homestead?.shelf;
  const set = SET_OF[skill];
  if (!shelf || !set || shelf.length < set.length) return false;
  for (const c of set) if (!shelf.includes(c)) return false;
  return true;
}
export const completeSets = (w: PlayerWorld): SkillId[] => SHELF_SKILLS.filter((k) => setComplete(w, k));
/** The line a complete row adds. */
export function setBonusLine(skill: SkillId): string {
  const nm = SKILL_BY_ID[skill].name;
  if (skill === 'cultivation') return `seeds ripen ${Math.round(SET_HEAD_START * 100)}% sooner and +${SET_XP}% ${nm} xp`;
  if (skill === 'trapping') return `+${Math.round((SET_RARE - 1) * 100)}% rare critters and +${SET_XP}% ${nm} xp`;
  return `+${SET_SPEED}% ${nm} speed and +${SET_XP}% ${nm} xp`;
}

/** Why a curio can't go on the shelf now ('' when it can). */
export function shelfBlock(g: Game, id: string): string {
  const h = mine(g).homestead;
  if (!isCurio(id)) return 'Only curios go on the shelf.';
  if (!h) return `Claim ${CROFT_NAME} first.`;
  if (!h.lv.trophywall) return 'Raise a trophy post at your croft first: the shelf hangs under it.';
  if (h.shelf?.includes(id)) return 'One of those is already on the shelf.';
  if ((h.shelf?.length ?? 0) >= shelfSlots(mine(g))) return 'The shelf is full. A bigger trophy wall holds more.';
  if (countMat(g.p.inv, id) + (h.store[id] ?? 0) < 1) return `You have no ${MAT[id].name}.`;
  return '';
}

/** Set a curio on the shelf (from the bags first, then the storehouse). */
export function setOnShelf(g: Game, id: string): boolean {
  const h = mine(g).homestead;
  if (!h) return false;
  if (!nearCroft(g)) return (g.toast(`Walk out to ${CROFT_NAME} first.`, '#ff8080'), false);
  const why = shelfBlock(g, id);
  if (why) return (g.toast(why, '#ff8080'), false);
  if (countMat(g.p.inv, id) > 0) removeMat(g.p.inv, id, 1);
  else if ((h.store[id] -= 1) <= 0) delete h.store[id];
  const shelf = (h.shelf ??= []);
  shelf.push(id);
  shelf.sort((a, b) => CURIO_IDS.indexOf(a) - CURIO_IDS.indexOf(b));
  const c = MAT[id];
  g.toast(`${c.icon} ${c.name} is on the shelf.`, c.color);
  const skill = curioSkill(id);
  if (skill && setComplete(mine(g), skill)) {
    g.toast(`✨ ${SET_NAMES[skill]} complete: ${setBonusLine(skill)}.`, LORE_COLOR);
    g.system(`The ${SET_NAMES[skill]} row of your curio shelf is complete. Every ${SKILL_BY_ID[skill].name.toLowerCase()} trip goes a little easier: ${setBonusLine(skill)}.`, LORE_COLOR);
    g.emit('sfx', 'rare');
  }
  g.emit('inv');
  g.emit('homestead');
  g.emit('lore');
  return true;
}

/** Take a curio down off the shelf, into the bags. */
export function takeFromShelf(g: Game, id: string): boolean {
  const h = mine(g).homestead;
  const i = h?.shelf?.indexOf(id) ?? -1;
  if (!h || i < 0) return false;
  if (!nearCroft(g)) return (g.toast(`Walk out to ${CROFT_NAME} first.`, '#ff8080'), false);
  if (!canAddMat(g.p.inv, id, 1)) return (g.toast('Your bags are full!', '#ff7070'), false);
  h.shelf!.splice(i, 1);
  addMat(g.p.inv, id, 1);
  g.emit('inv');
  g.emit('homestead');
  g.emit('lore');
  return true;
}

/** The trade a curio belongs to. */
export function curioSkill(id: string): SkillId | null {
  const l = LORE_BY_CURIO[id];
  return l ? loreSkill(l) : null;
}

// ------------------------------------------------------------------ the collector

export const collectorPrice = (id: string): number => Math.max(1, Math.round(MAT[id].baseValue * COLLECTOR_SHARE));
/** The collector keeps to the town's General Goods. */
export const nearCollector = (g: Game): boolean => !g.delve && g.world.inTown(g.p.x, g.p.y) && g.nearStation('vendor', 3.5);

/** Sell curios from the bags to the collector. Returns the gold paid. */
export function sellToCollector(g: Game, id: string, qty = 1): number {
  if (!isCurio(id) || !nearCollector(g)) return 0;
  const q = Math.min(qty, countMat(g.p.inv, id));
  if (!(q > 0)) return 0;
  removeMat(g.p.inv, id, q);
  const gold = collectorPrice(id) * q;
  g.credit(refOf(g), gold, 'vendor');
  g.ledger('in', 'collector', gold);
  g.float(g.p.x, g.p.y - 1, `+${gold}g`, '#ffd700');
  g.toast(`Sold ${q} ${MAT[id].name} to the collector (+${gold}g).`, '#ffd700');
  g.emit('inv');
  g.checkGoals();
  return gold;
}

// ------------------------------------------------------------------ adventurers

interface LoreRuntime {
  r: RNG;
  /** Gathering 3: the slow trades' finds (their own stream). */
  rf: RNG;
  fieldFinds: number;
  nextChatAt: number;
  /** Counters (tests / curiosity). */
  finds: number;
  lines: number;
}
const RUNTIME = new WeakMap<Game, LoreRuntime>();
export function loreRuntime(g: Game): LoreRuntime {
  let rt = RUNTIME.get(g);
  if (!rt) RUNTIME.set(g, (rt = { r: new RNG((Math.floor(g.s.time) ^ 0x6c0e1d) >>> 0), rf: new RNG((Math.floor(g.s.time) ^ 0x51edf0) >>> 0), fieldFinds: 0, nextChatAt: 0, finds: 0, lines: 0 }));
  return rt;
}

const fill = (t: string, vars: Record<string, string>) => {
  for (const k in vars) t = t.split(`{${k}}`).join(vars[k]);
  return t;
};

/**
 * An adventurer's harvest (live: one; offline: `actions` of them over a step) may turn up the kind's curio: into the
 * bag (the post sells it, or they keep it), a deed on their profile, and live, now and then a word in chat.
 */
export function agentHarvest(g: Game, a: AgentState, def: GatherNodeDef, actions: number, live: boolean): number {
  const l = LORE_BY_NODE[def.id];
  if (!l || !(actions > 0)) return 0;
  const rt = loreRuntime(g);
  const p = actions === 1 ? AGENT_CURIO : 1 - Math.pow(1 - AGENT_CURIO, actions);
  if (!rt.r.chance(p)) return 0;
  agentFound(g, a, l, live, rt, rt.r, CURIO_LINES);
  return 1;
}

/** A real find: into the bag, a deed, and live now and then a word in chat (`r`: the stream the find was rolled on). */
function agentFound(g: Game, a: AgentState, l: LoreDef, live: boolean, rt: LoreRuntime, r: RNG, lines: string[]) {
  a.bag[l.curio] = (a.bag[l.curio] ?? 0) + 1;
  rt.finds++;
  const c = MAT[l.curio];
  g.sim.recordDeed(a, `Turned up a curio from ${l.from}: the ${c.name}.`);
  if (live && a.online && !g.sim.isQuiet && g.now >= rt.nextChatAt && g.now - a.lastChat > 20) {
    rt.nextChatAt = g.now + CURIO_CHAT_GAP;
    a.lastChat = g.now;
    rt.lines++;
    g.sim.queueLine(a.name, fill(r.pick(lines), { curio: c.name, from: l.from }), r.range(0.6, 2));
  }
}

/**
 * Gathering 3: an adventurer's crops from the commons rows (`qty` of crop `id`) or a trap line's goods (`qty` at a
 * warren tier) may turn up that kind's curio, like a gathering harvest. Rolled on the lore runtime's second stream
 * (`rf`), so the gathering finds and the sim's own dice are untouched. Returns 1 on a find.
 */
export function agentFieldFind(g: Game, a: AgentState, l: FieldLoreDef | undefined, qty: number, live: boolean): number {
  if (!l || !(qty > 0)) return 0;
  const rt = loreRuntime(g);
  const n = qty / AGENT_FIELD_PER[l.skill];
  agentFinds(g, a, l.node, n, a.xp[l.skill]);
  const p = 1 - Math.pow(1 - AGENT_FIELD_CURIO[l.skill], n);
  if (!rt.rf.chance(p)) return 0;
  agentFound(g, a, l, live, rt, rt.rf, FIELD_CURIO_LINES);
  rt.fieldFinds++;
  return 1;
}

function strHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The curio of the best node an adventurer can work in their strongest gathering trade. */
export function agentBestCurio(a: AgentState): string {
  let best: SkillId = 'logging';
  for (const k of LORE_SKILLS) if ((a.xp[k] ?? 0) > (a.xp[best] ?? 0)) best = k;
  const lvl = levelForXp(a.xp[best] ?? 0);
  let node = 'tree_pine';
  for (const d of NODE_DEFS) if (d.skill === best && d.level <= lvl) node = d.id;
  return LORE_BY_NODE[node]?.curio ?? CURIO_IDS[0];
}

/**
 * tradeAtPost: curios an adventurer keeps on their own mantel (so the post holds them back, and they bid for them):
 * a gatherer with coin to spare the one from the node they know best; the wealthy one that caught their eye.
 */
export function curioWants(a: AgentState, needs: Record<string, number>, now = 0) {
  if (a.gold < CURIO_WANT_GOLD) return;
  if (a.personality === 'gatherer') {
    const c = agentBestCurio(a);
    needs[c] = Math.max(needs[c] ?? 0, 1);
  }
  if (a.gold >= CURIO_RICH_GOLD) {
    const c = richCurioWish(a, now);
    needs[c] = Math.max(needs[c] ?? 0, 1);
  }
}

/**
 * How long a wealthy adventurer's eye stays on one curio (Perf 4b): their bid on a rare one could otherwise sit on the
 * book for good, re-priced up to the belief cap; after this span their fancy moves on to the next curio on the list.
 */
export const CURIO_WISH_SPAN = 3 * 86400;
/** The curio that caught a wealthy adventurer's eye at `now` (see CURIO_WISH_SPAN). */
export function richCurioWish(a: AgentState, now: number): string {
  const turn = Number.isFinite(now) && now > 0 ? Math.floor(now / CURIO_WISH_SPAN) : 0;
  return CURIO_IDS[(strHash(a.id) + turn) % CURIO_IDS.length];
}
