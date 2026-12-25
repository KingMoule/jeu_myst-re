import { MAT, NODE_DEFS } from '../data/items';
import { FEST_LINES, FEST_SAID, SEASONS, SEASON_DEMAND_MUL, SEASON_GLUT_MUL, SEASON_GOLD_MUL, SEASON_HP_MUL, SEASON_REWARD_MUL, type SeasonDef } from '../data/seasons';
import { SKILL_BY_ID, type SkillId } from '../data/skills';
import { RECIPES, type Recipe } from '../data/recipes';
import { fillLine as fillChat, goodsName } from './chatter';
import { addMat, canAddMat, countMat, removeMat } from './inventory';
import { ensureChronicle, type ChronicleIssue } from './chronicle';
import { adjustBond } from './bonds';
import type { Game, Monster, Ref } from './game';
import { KEEPER_REF, SOLO_REF, actorOf, charOf, everyBelow, isPlayerRef, mine, refOf, type PlayerWorld } from './actor';
import type { AgentState, GameState } from './state';

/**
 * Seasons of the realm: a fixed rotation of SEASONS, each lasting SEASON_LEN seconds of world time. The current
 * season is a pure function of world time, so it is the same for every world at the same hour and needs no saving;
 * only the last season the realm has "seen turn" is kept (GameState.season, optional) so a turn is announced once,
 * live or after an offline catch-up.
 *
 * Modifiers: one gathering skill yields more and turns up a seasonal material, one monster family runs restless
 * (tougher, richer), and adventurers shift their price beliefs (craved goods up, the boosted harvest down).
 */

/** Three days of world time per season. */
export const SEASON_LEN = 3 * 86400;
/** Weight multiplier adventurers give to the season's skill when they pick what to gather. */
export const SEASON_SKILL_PULL = 3;
/**
 * Adventurers' share of the seasonal find chance. At the full rate ~90 adventurers dug up ~2700 finds a day against a
 * few hundred brewed, so the find sat at its vendor floor (Sapgold Bead ~12g against a 34g base).
 */
export const AGENT_FIND_MUL = 0.8;
/** Most an adventurer bids for the season's tonic, as a multiple of its base value. */
export const SEASON_TONIC_CAP = 1.5;

export interface SeasonSave {
  /** Absolute index (floor(time / SEASON_LEN)) of the last season turn handled. */
  idx: number;
  /** Number of turns the realm has seen since this save started tracking seasons. */
  turns: number;
  /** The latest season festival (optional). */
  fest?: FestivalSave;
  /** Festival keepsakes the solo player has earned (optional; another player's: in their own world, `ownSeason`). */
  keepsakes?: number;
  /** Festival flourishes: cosmetics woven from keepsakes (optional; as `keepsakes`, each player's own). */
  flair?: FlairSave;
}

/** S3.5a: the part of a SeasonSave that is a player's own. */
export type SeasonOwn = Pick<SeasonSave, 'keepsakes' | 'flair'>;

export interface FlairSave {
  /** Season ids whose flourish the player has woven. */
  owned: string[];
  /** The flourish worn now (a season id from `owned`), if any. */
  worn?: string;
}

export interface FestivalSave {
  /** Season index the festival belongs to. */
  idx: number;
  /** Offering points gathered so far (one point per base coin of value offered). */
  pts: number;
  /** Points by contributor ('player' or an adventurer id). */
  by: Record<string, number>;
  /** Resolved (rewards handed out, Chronicle printed). */
  done?: boolean;
  /** The goal was met. */
  ok?: boolean;
  /** Times the solo player's generosity has warmed the town this festival (capped, see FEST_WARM_MAX). */
  warm?: number;
  /** S3.5a: the same for every other player, by ref. */
  warmBy?: Record<string, number>;
  /** S3.5a: the names of those other players who gave, by ref: the close names them in the game or not. */
  names?: Record<string, string>;
}

export const seasonIndex = (t: number) => Math.floor(Math.max(0, t) / SEASON_LEN);
export const seasonDef = (idx: number): SeasonDef => SEASONS[((idx % SEASONS.length) + SEASONS.length) % SEASONS.length];

/** Festival tallies already checked by ensureSeason (a loaded or new tally is a new object, so it is checked once). */
const checkedTallies = new WeakSet<object>();

/** S3.5a: a player's keepsakes and flourishes, repaired in place. */
export function ensureOwnSeason(v: SeasonOwn): SeasonOwn {
  if (v.keepsakes !== undefined && !(Number.isFinite(v.keepsakes) && v.keepsakes >= 0)) v.keepsakes = 0;
  if (v.flair !== undefined) {
    const fl = v.flair;
    if (!fl || typeof fl !== 'object' || !Array.isArray(fl.owned)) delete v.flair;
    else {
      fl.owned = [...new Set(fl.owned.filter((id) => typeof id === 'string' && SEASONS.some((d) => d.id === id)))];
      if (fl.worn !== undefined && !fl.owned.includes(fl.worn)) delete fl.worn;
    }
  }
  return v;
}

/** S3.5a: the acting player's keepsakes and flourishes (solo: inside the realm's `season`), made on first use. */
export function ownSeason(g: Game): SeasonOwn {
  const w = mine(g);
  if (w === g.s) return ensureSeason(g.s);
  if (!w.season || typeof w.season !== 'object' || Array.isArray(w.season)) w.season = {};
  return ensureOwnSeason(w.season);
}

export function ensureSeason(s: GameState): SeasonSave {
  if (!s.season || typeof s.season !== 'object' || Array.isArray(s.season)) s.season = { idx: seasonIndex(s.time), turns: 0 };
  const v = s.season;
  if (!Number.isFinite(v.idx)) v.idx = seasonIndex(s.time);
  if (!(v.turns >= 0) || !Number.isFinite(v.turns)) v.turns = 0;
  if (v.fest && (!Number.isFinite(v.fest.idx) || typeof v.fest.by !== 'object' || !v.fest.by)) delete v.fest;
  if (v.fest && !Number.isFinite(v.fest.pts)) v.fest.pts = 0;
  // contributor tallies must be plain numbers (a string would concatenate on the next offering)
  // (perf 3e: for-in instead of a fresh key list on every call; deleting the visited key is safe in for-in)
  // (Scale 3: once per tally object; the game only ever writes finite numbers into it, and this ran on every call,
  // a walk over every giver for each adventurer at the post during a festival)
  if (v.fest && !checkedTallies.has(v.fest.by)) {
    for (const k in v.fest.by) if (typeof v.fest.by[k] !== 'number' || !Number.isFinite(v.fest.by[k])) delete v.fest.by[k];
    for (const k of ['warmBy', 'names'] as const) {
      const o: Record<string, unknown> | undefined = v.fest[k];
      if (o === undefined) continue;
      if (!o || typeof o !== 'object' || Array.isArray(o)) delete v.fest[k];
      else for (const ref in o) if (k === 'names' ? typeof o[ref] !== 'string' || !o[ref] : !(Number.isFinite(o[ref]) && (o[ref] as number) >= 0)) delete o[ref];
    }
    checkedTallies.add(v.fest.by);
  }
  if (v.fest && v.fest.warm !== undefined && !(Number.isFinite(v.fest.warm) && v.fest.warm >= 0)) delete v.fest.warm;
  ensureOwnSeason(v);
  return v;
}

/** The season in force at a world time. */
export function seasonAt(t: number): { def: SeasonDef; idx: number; start: number; end: number } {
  const idx = seasonIndex(t);
  return { def: seasonDef(idx), idx, start: idx * SEASON_LEN, end: (idx + 1) * SEASON_LEN };
}

export const currentSeason = (g: Game) => seasonAt(g.now);

/** Plain-text list of what the season changes (UI, chronicle). */
export function seasonMods(def: SeasonDef): string[] {
  const sk = SKILL_BY_ID[def.skill].name;
  return [
    `${sk}: ${Math.round(def.yieldBonus * 100)}% chance of an extra yield`,
    `${sk} can also turn up ${MAT[def.mat].name}`,
    `${def.familyName} are restless: +${Math.round((SEASON_HP_MUL - 1) * 100)}% health, +${Math.round((SEASON_REWARD_MUL - 1) * 100)}% xp, +${Math.round((SEASON_GOLD_MUL - 1) * 100)}% gold`,
    `In demand: ${def.demand.map((m) => MAT[m].name).join(', ')}`,
  ];
}

// ------------------------------------------------------------------ modifiers

/** Adventurers' gathering preference (multiplier on a skill's weight). */
export function seasonSkillWeight(g: Game, skill: SkillId): number {
  return currentSeason(g).def.skill === skill ? SEASON_SKILL_PULL : 1;
}

/** The season's boosted gathering skill. */
export const seasonSkill = (g: Game): SkillId => currentSeason(g).def.skill;

/**
 * Seasonal bonus for `actions` gather actions of a skill: extra yield of the node's material and, now and then, the
 * seasonal find. Applies to the player (inventory, overflow to the mailbox) or an adventurer (bag). Returns what
 * was added.
 */
export function seasonalGather(g: Game, who: 'player' | AgentState, skill: SkillId, yields: string, actions = 1, at?: { x: number; y: number }): { extra: number; finds: number } {
  const def = currentSeason(g).def;
  if (def.skill !== skill || actions <= 0) return { extra: 0, finds: 0 };
  const r = who === 'player' ? g.r : g.sim.r;
  const roll = (p: number) => {
    if (actions <= 8) {
      let n = 0;
      for (let i = 0; i < actions; i++) if (r.chance(p)) n++;
      return n;
    }
    return Math.floor(actions * p * r.range(0.7, 1.3) + r.next());
  };
  const extra = roll(def.yieldBonus);
  // the realm's many loggers share the woods: an adventurer turns up the find far less often than the player
  const finds = roll(def.matChance * (who === 'player' ? 1 : AGENT_FIND_MUL));
  if (who === 'player') {
    if (extra && canAddMat(g.p.inv, yields, extra)) {
      addMat(g.p.inv, yields, extra);
      g.p.stats.gathered += extra;
    }
    if (finds) {
      g.giveMat(refOf(g), def.mat, finds);
      if (at) g.float(at.x, at.y - 0.5, `${def.icon} +${finds} ${MAT[def.mat].name}`, MAT[def.mat].color);
      g.say('', `${def.icon} A seasonal find: ${MAT[def.mat].name}!`, 'loot', def.color);
    } else if (extra && at) g.float(at.x, at.y - 0.5, `${def.icon} +${extra}`, def.color);
  } else {
    if (extra) who.bag[yields] = (who.bag[yields] ?? 0) + extra;
    if (finds) who.bag[def.mat] = (who.bag[def.mat] ?? 0) + finds;
  }
  return { extra, finds };
}

const RESTLESS = 'Restless ';
/** Is this one of the season's restless family, by its name? (A champion has a name of its own.) */
export const isRestless = (m: { name: string; elite?: unknown }): boolean => !m.elite && m.name.startsWith(RESTLESS);
/** What the word means, under the name of the one pointed at or fought. */
export const RESTLESS_WORD = `This season: +${Math.round((SEASON_HP_MUL - 1) * 100)}% health, +${Math.round((SEASON_REWARD_MUL - 1) * 100)}% xp`;

/** Hook from Game.spawnMonster: the season's restless family is tougher and richer. */
export function seasonalMonster(g: Game, m: Monster) {
  const def = currentSeason(g).def;
  if (everyBelow(g) || m.def.shape !== def.family || m.boss || m.worldBoss) return;
  m.maxHp = m.hp = Math.round(m.maxHp * SEASON_HP_MUL);
  m.xp = Math.round(m.xp * SEASON_REWARD_MUL);
  m.gold = Math.round(m.gold * SEASON_GOLD_MUL);
  if (!m.elite) m.name = RESTLESS + m.name;
}

/** Offline kills of a restless family pay the same bonus (used by the coarse sim). */
export function seasonRewardMul(g: Game, shape: string): { xp: number; gold: number } {
  return currentSeason(g).def.family === shape ? { xp: SEASON_REWARD_MUL, gold: SEASON_GOLD_MUL } : { xp: 1, gold: 1 };
}

/** Buff stats worth drinking for a fight or for a gathering trip. */
const FIGHT_BUFFS = new Set(['dmgPct', 'armorPct', 'xpGain', 'ward', 'regen']);
const GATHER_BUFFS = new Set(['gatherSpeed', 'xpGain']);

/**
 * How many of the season's tonic an adventurer wants to keep in the bag right now (0 = none). Fighters want the
 * combat tonics, gatherers the gathering one; only those with coin to spare bother.
 */
export function seasonTonicWant(g: Game, a: AgentState, fighter: boolean): { id: string; qty: number; cap: number } | null {
  const def = currentSeason(g).def;
  const buff = MAT[def.tonic]?.buff;
  if (!buff) return null;
  const suits = fighter ? FIGHT_BUFFS.has(buff.stat) : (a.personality === 'gatherer' || a.personality === 'casual') && GATHER_BUFFS.has(buff.stat);
  if (!suits || a.gold < 160) return null;
  // a nice-to-have, not a need: nobody bids past a fair price for it (unchecked, the wealthy pinned it at 3x base)
  return { id: def.tonic, qty: a.gold > 1500 ? 2 : 1, cap: MAT[def.tonic].baseValue * SEASON_TONIC_CAP };
}

/** The alembic recipe for the season's tonic (alchemists favour it while the season lasts). */
/** Perf 3e: the brew per tonic (recipes are static data). */
const BREW = new Map<string, Recipe | undefined>();
/** Gathering 3 (perf): the last season index asked about and its brew (asked on every offline recipe pick). */
let brewIdx = NaN;
let brewOf: Recipe | undefined;
export function seasonBrew(g: Game): Recipe | undefined {
  // (currentSeason(g).def without the object it builds)
  const idx = seasonIndex(g.now);
  if (idx === brewIdx) return brewOf;
  const tonic = seasonDef(idx).tonic;
  if (!BREW.has(tonic)) BREW.set(tonic, RECIPES.find((r) => r.outMat?.id === tonic));
  brewIdx = idx;
  return (brewOf = BREW.get(tonic));
}

// ------------------------------------------------------------------ turning

interface SeasonRuntime {
  /** A season turned during the last offline catch-up: tell the player on the next live tick. */
  offline: number | null;
}
const RUNTIME = new WeakMap<Game, SeasonRuntime>();
function srt(g: Game): SeasonRuntime {
  let r = RUNTIME.get(g);
  if (!r) RUNTIME.set(g, (r = { offline: null }));
  return r;
}

const clampBelief = (mat: string, v: number) => (Number.isFinite(v) ? Math.min(MAT[mat].baseValue * 3, Math.max(Math.max(1, Math.floor(MAT[mat].baseValue * 0.35)) * 0.95, v)) : MAT[mat].baseValue);

/** Adventurers re-think prices when a season turns: craved goods up, the coming glut down, old seasonal finds scarcer. */
function shiftBeliefs(g: Game, def: SeasonDef, prev: SeasonDef | null) {
  const glut = new Set(NODE_DEFS.filter((n) => n.skill === def.skill).map((n) => n.yields));
  for (const a of g.s.agents) {
    const b = a.beliefs;
    const nudge = (mat: string, mul: number) => {
      if (MAT[mat]) b[mat] = clampBelief(mat, (b[mat] > 0 ? b[mat] : MAT[mat].baseValue) * mul);
    };
    for (const m of def.demand) nudge(m, SEASON_DEMAND_MUL);
    for (const m of glut) nudge(m, SEASON_GLUT_MUL);
    nudge(def.mat, 0.9);
    nudge(def.tonic, 1.15);
    if (prev && prev.mat !== def.mat) nudge(prev.mat, 1.15);
  }
}

function chronicleTurn(g: Game, def: SeasonDef, quiet: boolean): ChronicleIssue {
  const c = ensureChronicle(g.s);
  const t = Math.round(g.now);
  const iss: ChronicleIssue = {
    no: ++c.no,
    t,
    from: t,
    headline: `${def.icon} The Season Turns: ${def.name}`,
    stories: [`Almanac — ${def.flavor}`, ...seasonMods(def).map((m) => `Season — ${m}.`)],
    ...(quiet ? { away: true } : {}),
  };
  c.issues.unshift(iss);
  if (c.issues.length > 10) c.issues.length = 10;
  if (quiet) c.pending = (c.pending ?? 0) + 1;
  return iss;
}

const fillLine = (tpl: string, def: SeasonDef) =>
  tpl.split('{season}').join(def.name).split('{mat}').join(MAT[def.mat].name).split('{skill}').join(SKILL_BY_ID[def.skill].name.toLowerCase()).split('{family}').join(def.familyName);

/** A few online adventurers react, gatherers and fighters first. */
function agentsReact(g: Game, def: SeasonDef) {
  const on = g.sim.online();
  if (!on.length) return;
  const keen = on.filter((a) => a.personality === 'gatherer' || a.personality === 'grinder' || a.personality === 'hunter' || a.personality === 'merchant');
  const pool = [...(keen.length ? keen : on)];
  const n = Math.min(pool.length, 2 + (g.sim.r.chance(0.5) ? 1 : 0));
  const lines = [...def.lines];
  for (let i = 0; i < n; i++) {
    const a = pool.splice(g.sim.r.int(0, pool.length - 1), 1)[0];
    const tpl = lines.splice(g.sim.r.int(0, lines.length - 1), 1)[0];
    if (!a || !tpl) break;
    a.lastChat = g.now;
    g.sim.queueLine(a.name, fillLine(tpl, def), 2 + i * g.sim.r.range(3, 7));
    g.sim.recordDeed(a, `Saw ${def.name} begin.`);
  }
  // those already out gathering switch to the favoured harvest on their next pick
  for (const a of on) if (a.task.kind === 'gather' && g.sim.r.chance(0.5)) a.task.until = 0;
}

function turn(g: Game, idx: number, quiet: boolean) {
  const sv = ensureSeason(g.s);
  if (sv.fest && !sv.fest.done) closeFestival(g, sv.fest, quiet);
  const prev = sv.idx === idx ? null : seasonDef(sv.idx);
  sv.idx = idx;
  sv.turns++;
  const def = seasonDef(idx);
  shiftBeliefs(g, def, prev);
  chronicleTurn(g, def, quiet);
  if (quiet) {
    srt(g).offline = idx;
    return;
  }
  announce(g, def, false);
  agentsReact(g, def);
}

function announce(g: Game, def: SeasonDef, away: boolean) {
  g.say('', `${def.icon} ${away ? 'While you were away, the season turned' : 'The season turns'}: ${def.name}. ${def.flavor}`, 'event', def.color);
  g.eachPlayer(() => {
    g.say('', `${def.name}: ${seasonMods(def).join(' · ')}. Lasts ${Math.round(SEASON_LEN / 86400)} days — Realm (R).`, 'system', def.color);
    g.toast(FEST_SAID.begins(def), def.color);
  });
  g.emit('season', def.id);
}

/** Hook from Game.worldTick. */
export function seasonTick(g: Game) {
  if (g.sim.isQuiet) return;
  const sv = ensureSeason(g.s);
  const rt = srt(g);
  const idx = seasonIndex(g.now);
  if (idx > sv.idx) {
    rt.offline = null;
    turn(g, idx, false);
  } else if (rt.offline !== null) {
    announce(g, seasonDef(rt.offline), true);
    rt.offline = null;
  } else if (idx < sv.idx) sv.idx = idx; // clock moved back (imported save): just follow it
  festivalStep(g, false);
}

/** Hook from Sim.catchUp (each coarse step): handle every season that turned, quietly (chronicle + beliefs). */
export function seasonCoarse(g: Game) {
  const sv = ensureSeason(g.s);
  const idx = seasonIndex(g.now);
  if (idx <= sv.idx) return;
  // a long absence crossing several seasons: only the last few turns matter
  if (sv.idx < idx - SEASONS.length) sv.idx = idx - SEASONS.length;
  for (let i = sv.idx + 1; i <= idx; i++) turn(g, i, true);
}

/** Hook from Sim.catchUp (each coarse step), after seasonCoarse. */
export function festivalCoarse(g: Game) {
  festivalStep(g, true);
}

// ------------------------------------------------------------------ festivals

/** Every season opens with a festival lasting this long (world time, from the turn). */
export const FEST_LEN = 6 * 3600;
/** Offering points the realm must gather for the festival to succeed. */
export const FEST_GOAL = 4000;
/** Points a contributor needs to share in the reward. */
export const FEST_MIN = 25;
/** Seasonal tonics each player thanked is handed, with a keepsake. */
export const FEST_TONICS = 2;
/** Adventurers rewarded on success (top contributors). */
export const FEST_REWARDED = 6;
/** Most one adventurer offers in a single festival. */
export const FEST_AGENT_CAP = 300;

/** The festival in force at a world time, if any. */
export function festivalAt(t: number): { def: SeasonDef; idx: number; start: number; end: number } | null {
  const s = seasonAt(t);
  return t < s.start + FEST_LEN ? { def: s.def, idx: s.idx, start: s.start, end: s.start + FEST_LEN } : null;
}

/** The live festival's saved state (opened lazily), or null when none runs. */
export function activeFestival(g: Game): FestivalSave | null {
  // perf 3e: outside the festival hours none can be live; adventurers at the post ask all the time, and ensureSeason
  // re-checks every giver's tally (its repairs still run on every season tick)
  const at = festivalAt(g.now);
  if (!at) return null;
  const sv = ensureSeason(g.s);
  const f = sv.fest;
  return f && !f.done && at.idx === f.idx ? f : null;
}

/** Goods accepted as offerings this season: the boosted harvest and the seasonal find. */
export function festivalGoods(def: SeasonDef): string[] {
  return [...new Set([...NODE_DEFS.filter((n) => n.skill === def.skill).map((n) => n.yields), def.mat])].filter((m) => MAT[m]);
}

/** Offering points per unit of a material. */
export const offerValue = (mat: string) => Math.max(1, Math.round(MAT[mat].baseValue));

function addOffer(f: FestivalSave, who: string, pts: number) {
  if (who === KEEPER_REF) return; // (S3.6: the keeper gives nothing)
  f.pts += pts;
  f.by[who] = (f.by[who] ?? 0) + pts;
}

/** The player offers goods from their bags (all accepted goods, or one material). Must be in town. */
export function playerOffer(g: Game, mat?: string): { ok: boolean; pts: number; msg: string } {
  const f = activeFestival(g);
  if (!f) return { ok: false, pts: 0, msg: 'No festival is running.' };
  if (!g.vaultInReach()) return { ok: false, pts: 0, msg: 'Offerings are made at the festival board in town.' };
  const def = seasonDef(f.idx);
  const goods = festivalGoods(def).filter((m) => !mat || m === mat);
  let pts = 0;
  const parts: string[] = [];
  for (const m of goods) {
    const q = countMat(g.p.inv, m);
    if (q <= 0 || !removeMat(g.p.inv, m, q)) continue;
    pts += q * offerValue(m);
    parts.push(`${q} ${MAT[m].name}`);
  }
  if (!pts) return { ok: false, pts: 0, msg: `You carry nothing ${def.fest.name} accepts.` };
  const wasShort = f.pts < FEST_GOAL;
  const ref = refOf(g);
  addOffer(f, ref, pts);
  if (ref !== SOLO_REF) (f.names ??= {})[ref] = g.p.name;
  g.emit('inv');
  g.say('', `${def.icon} You offered ${parts.join(', ')} to ${def.fest.name} (+${pts}).`, 'loot', def.color);
  playerGenerous(g, f, def, pts);
  if (wasShort && f.pts >= FEST_GOAL) goalMet(g, def);
  return { ok: true, pts, msg: '' };
}

// ------------------------------------------------------------------ generosity (adventurers remember it)

/** An offering at least this large is noticed by those around the festival board. */
export const FEST_GENEROUS = 60;
/** How many times per festival the player's offerings can warm the town (no farming bonds with crumbs). */
export const FEST_WARM_MAX = 3;
/** Opinion gained by each witness of a generous offering (grows with its size, up to FEST_WARM_BOND_MAX). */
export const FEST_WARM_BOND = 3;
export const FEST_WARM_BOND_MAX = 8;
/** Opinion every fellow giver gains toward the most generous hand when a successful festival closes. */
export const FEST_TOAST_BOND = 4;

const warmBond = (pts: number) => Math.min(FEST_WARM_BOND_MAX, FEST_WARM_BOND + Math.floor(pts / 120));

const fillFest = (tpl: string, who: string, def: SeasonDef) => tpl.split('{p}').join(who).split('{f}').join(who).split('{fest}').join(def.fest.name);

/** Online adventurers who see an offering: fellow givers first, then anyone about. */
function witnesses(g: Game, f: FestivalSave, not: string, n: number): AgentState[] {
  // (R2.1: a bounded window of the online list on the scale path; solo, everyone online)
  const on = g.sim.someOnline().filter((a) => a.id !== not);
  const givers = on.filter((a) => (f.by[a.id] ?? 0) > 0);
  const rest = on.filter((a) => !((f.by[a.id] ?? 0) > 0));
  const out: AgentState[] = [];
  for (const pool of [givers, rest]) {
    const p = [...pool];
    while (p.length && out.length < n) out.push(p.splice(g.sim.r.int(0, p.length - 1), 1)[0]);
  }
  return out;
}

/** The acting player gave a lot (each player FEST_WARM_MAX times a festival): a few adventurers warm to them and one says so. */
function playerGenerous(g: Game, f: FestivalSave, def: SeasonDef, pts: number) {
  const ref = refOf(g);
  const warm = (ref === SOLO_REF ? f.warm : f.warmBy?.[ref]) ?? 0;
  if (pts < FEST_GENEROUS || warm >= FEST_WARM_MAX) return;
  if (ref === SOLO_REF) f.warm = warm + 1;
  else (f.warmBy ??= {})[ref] = warm + 1;
  const seen = witnesses(g, f, refOf(g), pts >= 200 ? 5 : 3);
  const d = warmBond(pts);
  for (const a of seen) {
    adjustBond(a, refOf(g), d);
    g.sim.recordDeed(a, `Saw ${g.p.name} offer generously at ${def.fest.name}.`);
  }
  const voice = seen.find((a) => g.now - (a.lastChat ?? 0) > 30) ?? seen[0];
  if (voice && !g.sim.isQuiet) {
    voice.lastChat = g.now;
    g.sim.queueLine(voice.name, fillFest(g.sim.r.pick(FEST_LINES.thankPlayer), g.p.name, def), g.sim.r.range(1.5, 4));
  }
}

/** An adventurer gave a lot: a fellow giver or two warm to them (and, now and then, says so). */
function agentGenerous(g: Game, f: FestivalSave, def: SeasonDef, giver: AgentState, pts: number) {
  if (pts < FEST_GENEROUS) return;
  const seen = witnesses(g, f, giver.id, 2);
  for (const a of seen) adjustBond(a, giver.id, Math.min(4, 1 + Math.floor(pts / 60)));
  const voice = seen[0];
  if (voice && !g.sim.isQuiet && g.now - (voice.lastChat ?? 0) > 120 && g.sim.r.chance(0.25)) {
    voice.lastChat = g.now;
    g.sim.queueLine(voice.name, fillFest(g.sim.r.pick(FEST_LINES.thankAgent), giver.name, def), g.sim.r.range(3, 7));
  }
}

/** S3.5a: who a giver is, by name: a player (in the game or not) or an adventurer. */
function giverName(g: Game, f: FestivalSave, id: Ref): string {
  const pa = actorOf(g, id);
  return pa ? charOf(g, pa).name : g.sim.byId(id)?.name ?? f.names?.[id] ?? 'an absent wayfarer';
}

/** A successful festival toasts its most generous hand; every fellow giver remembers it. */
function toastGenerous(g: Game, f: FestivalSave, def: SeasonDef, quiet: boolean): string | null {
  const ranked = Object.entries(f.by)
    .filter(([id, p]) => p >= FEST_MIN && (isPlayerRef(id) || g.sim.byId(id)))
    .sort((x, y) => y[1] - x[1]);
  if (!ranked.length) return null;
  const [topId] = ranked[0];
  const name = giverName(g, f, topId);
  for (const [id] of ranked) {
    if (id === topId || isPlayerRef(id)) continue;
    const a = g.sim.byId(id);
    if (a) adjustBond(a, topId, FEST_TOAST_BOND);
  }
  if (!quiet) {
    const on = g.sim.online().filter((a) => a.id !== topId);
    const voice = on.find((a) => (f.by[a.id] ?? 0) > 0) ?? on[0];
    if (voice) {
      voice.lastChat = g.now;
      g.sim.queueLine(voice.name, fillFest(g.sim.r.pick(FEST_LINES.toast), name, def), 5);
    }
  }
  return name;
}

// ------------------------------------------------------------------ flourishes (keepsakes woven into cosmetics)

/** Keepsakes not yet woven into a flourish, of the player whose world this is (solo: the GameState). */
export function keepsakesFree(w: PlayerWorld): number {
  const v = w.season && typeof w.season === 'object' ? ensureOwnSeason(w.season) : {};
  return Math.max(0, (v.keepsakes ?? 0) - (v.flair?.owned.length ?? 0));
}

/** The flourish the player whose world this is wears, if any. */
export function wornFlourish(w: PlayerWorld): SeasonDef | null {
  const id = w.season?.flair?.worn;
  return (id && SEASONS.find((d) => d.id === id)) || null;
}

/** Weave a spare keepsake into the current season's flourish (only while that season lasts) and wear it. */
export function weaveFlourish(g: Game): { ok: boolean; msg: string } {
  const def = currentSeason(g).def;
  const fl = (ownSeason(g).flair ??= { owned: [] });
  if (fl.owned.includes(def.id)) return { ok: false, msg: `You already wear the ${def.fest.flourish.name} when you like.` };
  if (keepsakesFree(mine(g)) <= 0) return { ok: false, msg: 'You need a festival keepsake to weave (give generously at a festival).' };
  fl.owned.push(def.id);
  fl.worn = def.id;
  g.say('', `${def.icon} You weave a keepsake into the ${def.fest.flourish.name}. ${def.fest.flourish.desc}`, 'loot', def.color);
  g.toast(`${def.icon} New flourish: ${def.fest.flourish.name}`, def.color);
  g.emit('season', def.id);
  return { ok: true, msg: '' };
}

/** Wear one of your flourishes (or none). */
export function wearFlourish(g: Game, id: string | null): boolean {
  const fl = ownSeason(g).flair;
  if (id === null) {
    if (fl) delete fl.worn;
    return true;
  }
  if (!fl?.owned.includes(id)) return false;
  fl.worn = id;
  return true;
}

function goalMet(g: Game, def: SeasonDef) {
  if (g.sim.isQuiet) return;
  g.say('', `${def.icon} ${def.fest.name}: the offering is complete! Contributors will be thanked when the festival ends.`, 'event', def.color);
  g.eachPlayer(() => g.toast(FEST_SAID.met(def), def.color));
}

/** Hook from Sim.tradeAtPost: an adventurer at the post may offer some of the season's goods from their bag. */
export function agentOffer(g: Game, a: AgentState) {
  const f = activeFestival(g);
  if (!f) return;
  const keen = a.personality === 'gatherer' || a.personality === 'casual' ? 0.6 : 0.35;
  const r = g.sim.r;
  if (!r.chance(keen)) return;
  const def = seasonDef(f.idx);
  // a modest share each visit, and nobody gives more than FEST_AGENT_CAP in one festival
  let room = Math.min(r.range(25, 80), FEST_AGENT_CAP - (f.by[a.id] ?? 0));
  let pts = 0;
  let best: { mat: string; q: number } | null = null;
  for (const m of festivalGoods(def)) {
    const have = a.bag[m] ?? 0;
    const v = offerValue(m);
    if (have <= 0 || room < v) continue;
    const q = Math.min(Math.max(1, Math.floor(have * r.range(0.2, 0.5))), Math.floor(room / v));
    room -= q * v;
    a.bag[m] = have - q;
    if (a.bag[m] <= 0) delete a.bag[m];
    pts += q * offerValue(m);
    if (!best || q * offerValue(m) > best.q * offerValue(best.mat)) best = { mat: m, q };
  }
  if (!pts || !best) return;
  const wasShort = f.pts < FEST_GOAL;
  addOffer(f, a.id, pts);
  g.sim.recordDeed(a, `Offered ${best.q}x ${MAT[best.mat].name} to ${def.fest.name}.`);
  agentGenerous(g, f, def, a, pts);
  if (!g.sim.isQuiet && a.online && pts >= 20 && g.now - (a.lastChat ?? 0) > 120 && r.chance(0.35)) {
    a.lastChat = g.now;
    r.pick(def.fest.offerLines); // (its own draw stays)
    const text = fillChat(g.sim.chatter.own(def.fest.offerLines, true), { qty: best.q, mat: MAT[best.mat].name, goods: goodsName(best.mat, best.q), fest: def.fest.name });
    g.sim.queueLine(a.name, text.replace('the The ', 'the '), r.range(1, 4));
  }
  if (wasShort && f.pts >= FEST_GOAL) goalMet(g, def);
}

function openFestival(g: Game, idx: number, quiet: boolean) {
  const sv = ensureSeason(g.s);
  sv.fest = { idx, pts: 0, by: {} };
  if (quiet) return;
  const def = seasonDef(idx);
  g.say('', `${def.icon} ${def.fest.name} begins in town! ${def.fest.purpose} Offer ${SKILL_BY_ID[def.skill].name.toLowerCase()} goods at the festival board — Realm (R).`, 'event', def.color);
  g.eachPlayer(() => g.toast(FEST_SAID.opens(def), def.color));
}

/** S3.5a: the players who are thanked, in the game or not: all who gave FEST_MIN or more, most generous first. */
export function thankedPlayers(f: FestivalSave): { ref: Ref; pts: number }[] {
  return Object.entries(f.by)
    .filter(([id, p]) => isPlayerRef(id) && p >= FEST_MIN)
    .sort((x, y) => y[1] - x[1])
    .map(([ref, pts]) => ({ ref, pts }));
}

/** Who else gets thanked: top adventurers (by points, at least FEST_MIN). */
export function festivalTop(g: Game, f: FestivalSave, n = FEST_REWARDED): { id: string; name: string; pts: number }[] {
  return Object.entries(f.by)
    .filter(([id, p]) => !isPlayerRef(id) && p >= FEST_MIN && g.sim.byId(id))
    .sort((x, y) => y[1] - x[1])
    .slice(0, n)
    .map(([id, pts]) => ({ id, name: g.sim.byId(id)!.name, pts }));
}

function closeFestival(g: Game, f: FestivalSave, quiet: boolean) {
  f.done = true;
  f.ok = f.pts >= FEST_GOAL;
  const def = seasonDef(f.idx);
  const top = festivalTop(g, f);
  const thanked = f.ok ? thankedPlayers(f) : [];
  const tonic = MAT[def.tonic].name;
  const stories: string[] = [`Festival — ${def.fest.purpose} The realm offered ${Math.round(f.pts)} of ${FEST_GOAL}.`];
  if (top.length) stories.push(`Most generous — ${top.slice(0, 3).map((t) => `${t.name} (${Math.round(t.pts)})`).join(', ')}.`);
  if (f.ok) {
    // rewards: one seasonal tonic each to the top adventurers; each player who gave enough gets FEST_TONICS and a keepsake
    for (const t of top) {
      g.giveMat(t.id, def.tonic, 1);
      const a = g.sim.byId(t.id);
      if (a) g.sim.recordDeed(a, `Was thanked at ${def.fest.name} with a ${MAT[def.tonic].name}.`);
    }
    for (const t of thanked) {
      g.giveKeepsake(t.ref, FEST_SAID.thankedAway(def.fest.name, def.fest.keepsake, tonic));
      g.giveMat(t.ref, def.tonic, FEST_TONICS);
    }
    for (const t of thanked.slice(0, 3)) stories.push(`${FEST_SAID.thanksStory}${giverName(g, f, t.ref)} gave ${Math.round(t.pts)} and was handed a ${def.fest.keepsake} and two ${tonic}s.`);
    const toasted = toastGenerous(g, f, def, quiet);
    if (toasted) stories.push(`${FEST_SAID.toastedStory}${toasted}, the most generous hand of all.`);
  } else stories.push(`Fell short — the town will try again next ${def.name.replace(/^The /, '')}.`);
  const c = ensureChronicle(g.s);
  const t = Math.round(g.now);
  c.issues.unshift({ no: ++c.no, t, from: t, headline: `${def.icon} ${def.fest.name} ${f.ok ? 'is a success' : 'ends short of its goal'}`, stories, ...(quiet ? { away: true } : {}) });
  if (c.issues.length > 10) c.issues.length = 10;
  if (quiet) {
    c.pending = (c.pending ?? 0) + 1;
    return;
  }
  // the realm's line is said once: it can only speak to "you" while one player is alone in the game
  const said = FEST_SAID.thanked(def.fest.keepsake, tonic);
  const here = thanked.filter((t) => actorOf(g, t.ref));
  const alone = g.roster.length === 1 && here.length === 1;
  g.say('', `${def.icon} ${def.fest.name} ends: ${f.ok ? 'the offering was met' : 'the offering fell short'} (${Math.round(f.pts)}/${FEST_GOAL}).${alone ? ` ${said}` : ''}`, 'event', def.color);
  if (!alone) for (const t of here) g.withActor(actorOf(g, t.ref)!, () => g.system(said, def.color));
  if (f.ok && top[0]) {
    const a = g.sim.byId(top[0].id);
    if (a?.online) g.sim.queueLine(a.name, `${def.fest.name} done and the goal met! Thank you all.`, 3);
  }
}

/** Opens and closes festivals on schedule (live or during catch-up). */
function festivalStep(g: Game, quiet: boolean) {
  const sv = ensureSeason(g.s);
  const cur = festivalAt(g.now);
  const f = sv.fest;
  if (f && !f.done && f.idx !== cur?.idx) closeFestival(g, f, quiet);
  // only for the season the realm has seen turn (an old save loaded mid-festival opens one too)
  if (cur && cur.idx === sv.idx && (!sv.fest || sv.fest.idx < cur.idx)) openFestival(g, cur.idx, quiet);
}
