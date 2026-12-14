import { MAT, NODE_DEFS } from '../data/items';
import { SEASONS, SEASON_DEMAND_MUL, SEASON_GLUT_MUL, SEASON_GOLD_MUL, SEASON_HP_MUL, SEASON_REWARD_MUL, type SeasonDef } from '../data/seasons';
import { SKILL_BY_ID, type SkillId } from '../data/skills';
import { addMat, canAddMat, countMat, removeMat } from './inventory';
import { ensureChronicle, type ChronicleIssue } from './chronicle';
import type { Game, Monster } from './game';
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

export interface SeasonSave {
  /** Absolute index (floor(time / SEASON_LEN)) of the last season turn handled. */
  idx: number;
  /** Number of turns the realm has seen since this save started tracking seasons. */
  turns: number;
  /** The latest season festival (optional). */
  fest?: FestivalSave;
  /** Festival keepsakes the player has earned (optional). */
  keepsakes?: number;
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
}

export const seasonIndex = (t: number) => Math.floor(Math.max(0, t) / SEASON_LEN);
export const seasonDef = (idx: number): SeasonDef => SEASONS[((idx % SEASONS.length) + SEASONS.length) % SEASONS.length];

export function ensureSeason(s: GameState): SeasonSave {
  if (!s.season || typeof s.season !== 'object') s.season = { idx: seasonIndex(s.time), turns: 0 };
  const v = s.season;
  if (!Number.isFinite(v.idx)) v.idx = seasonIndex(s.time);
  if (!(v.turns >= 0) || !Number.isFinite(v.turns)) v.turns = 0;
  if (v.fest && (!Number.isFinite(v.fest.idx) || typeof v.fest.by !== 'object' || !v.fest.by)) delete v.fest;
  if (v.fest && !Number.isFinite(v.fest.pts)) v.fest.pts = 0;
  // contributor tallies must be plain numbers (a string would concatenate on the next offering)
  if (v.fest) for (const k of Object.keys(v.fest.by)) if (typeof v.fest.by[k] !== 'number' || !Number.isFinite(v.fest.by[k])) delete v.fest.by[k];
  if (v.keepsakes !== undefined && !Number.isFinite(v.keepsakes)) v.keepsakes = 0;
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
    `${MAT[def.mat].name} can be found while ${sk.toLowerCase()}`,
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
  const finds = roll(def.matChance);
  if (who === 'player') {
    if (extra && canAddMat(g.p.inv, yields, extra)) {
      addMat(g.p.inv, yields, extra);
      g.p.stats.gathered += extra;
    }
    if (finds) {
      g.giveMat('player', def.mat, finds);
      if (at) g.float(at.x, at.y - 0.5, `${def.icon} +${finds} ${MAT[def.mat].name}`, MAT[def.mat].color);
      g.say('', `${def.icon} A seasonal find: ${MAT[def.mat].name}!`, 'loot', def.color);
    } else if (extra && at) g.float(at.x, at.y - 0.5, `${def.icon} +${extra}`, def.color);
  } else {
    if (extra) who.bag[yields] = (who.bag[yields] ?? 0) + extra;
    if (finds) who.bag[def.mat] = (who.bag[def.mat] ?? 0) + finds;
  }
  return { extra, finds };
}

/** Hook from Game.spawnMonster: the season's restless family is tougher and richer. */
export function seasonalMonster(g: Game, m: Monster) {
  const def = currentSeason(g).def;
  if (g.delve || m.def.shape !== def.family || m.boss || m.worldBoss) return;
  m.maxHp = m.hp = Math.round(m.maxHp * SEASON_HP_MUL);
  m.xp = Math.round(m.xp * SEASON_REWARD_MUL);
  m.gold = Math.round(m.gold * SEASON_GOLD_MUL);
  if (!m.elite) m.name = `Restless ${m.name}`;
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
export function seasonTonicWant(g: Game, a: AgentState, fighter: boolean): { id: string; qty: number } | null {
  const def = currentSeason(g).def;
  const buff = MAT[def.tonic]?.buff;
  if (!buff) return null;
  const suits = fighter ? FIGHT_BUFFS.has(buff.stat) : (a.personality === 'gatherer' || a.personality === 'casual') && GATHER_BUFFS.has(buff.stat);
  if (!suits || a.gold < 160) return null;
  return { id: def.tonic, qty: a.gold > 1500 ? 2 : 1 };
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
  g.say('', `${def.name}: ${seasonMods(def).join(' · ')}. Lasts ${Math.round(SEASON_LEN / 86400)} days — Realm (R).`, 'system', def.color);
  g.toast(`${def.icon} ${def.name} begins`, def.color);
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
  const sv = ensureSeason(g.s);
  const f = sv.fest;
  return f && !f.done && festivalAt(g.now)?.idx === f.idx ? f : null;
}

/** Goods accepted as offerings this season: the boosted harvest and the seasonal find. */
export function festivalGoods(def: SeasonDef): string[] {
  return [...new Set([...NODE_DEFS.filter((n) => n.skill === def.skill).map((n) => n.yields), def.mat])].filter((m) => MAT[m]);
}

/** Offering points per unit of a material. */
export const offerValue = (mat: string) => Math.max(1, Math.round(MAT[mat].baseValue));

function addOffer(f: FestivalSave, who: string, pts: number) {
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
  addOffer(f, 'player', pts);
  g.emit('inv');
  g.say('', `${def.icon} You offered ${parts.join(', ')} to ${def.fest.name} (+${pts}).`, 'loot', def.color);
  if (wasShort && f.pts >= FEST_GOAL) goalMet(g, def);
  return { ok: true, pts, msg: '' };
}

function goalMet(g: Game, def: SeasonDef) {
  if (g.sim.isQuiet) return;
  g.say('', `${def.icon} ${def.fest.name}: the offering is complete! Contributors will be thanked when the festival ends.`, 'event', def.color);
  g.toast(`${def.icon} ${def.fest.name}: offering complete`, def.color);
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
  if (!g.sim.isQuiet && a.online && pts >= 20 && g.now - (a.lastChat ?? 0) > 120 && r.chance(0.35)) {
    a.lastChat = g.now;
    const tpl = r.pick(def.fest.offerLines);
    g.sim.queueLine(a.name, tpl.split('{qty}').join(String(best.q)).split('{mat}').join(MAT[best.mat].name).split('{fest}').join(def.fest.name), r.range(1, 4));
  }
  if (wasShort && f.pts >= FEST_GOAL) goalMet(g, def);
}

function openFestival(g: Game, idx: number, quiet: boolean) {
  const sv = ensureSeason(g.s);
  sv.fest = { idx, pts: 0, by: {} };
  if (quiet) return;
  const def = seasonDef(idx);
  g.say('', `${def.icon} ${def.fest.name} begins in town! ${def.fest.purpose} Offer ${SKILL_BY_ID[def.skill].name.toLowerCase()} goods at the festival board — Realm (R).`, 'event', def.color);
  g.toast(`${def.icon} Festival: ${def.fest.name}`, def.color);
}

/** Who gets thanked: top adventurers (by points, at least FEST_MIN) and the player if they gave enough. */
export function festivalTop(g: Game, f: FestivalSave, n = FEST_REWARDED): { id: string; name: string; pts: number }[] {
  return Object.entries(f.by)
    .filter(([id, p]) => id !== 'player' && p >= FEST_MIN && g.sim.byId(id))
    .sort((x, y) => y[1] - x[1])
    .slice(0, n)
    .map(([id, pts]) => ({ id, name: g.sim.byId(id)!.name, pts }));
}

function closeFestival(g: Game, f: FestivalSave, quiet: boolean) {
  f.done = true;
  f.ok = f.pts >= FEST_GOAL;
  const def = seasonDef(f.idx);
  const top = festivalTop(g, f);
  const mine = f.by.player ?? 0;
  const stories: string[] = [`Festival — ${def.fest.purpose} The realm offered ${Math.round(f.pts)} of ${FEST_GOAL}.`];
  if (top.length) stories.push(`Most generous — ${top.slice(0, 3).map((t) => `${t.name} (${Math.round(t.pts)})`).join(', ')}.`);
  if (f.ok) {
    // rewards: one seasonal tonic each to the top adventurers; the player gets two and a keepsake
    for (const t of top) {
      g.giveMat(t.id, def.tonic, 1);
      const a = g.sim.byId(t.id);
      if (a) g.sim.recordDeed(a, `Was thanked at ${def.fest.name} with a ${MAT[def.tonic].name}.`);
    }
    if (mine >= FEST_MIN) {
      const sv = ensureSeason(g.s);
      sv.keepsakes = (sv.keepsakes ?? 0) + 1;
      g.giveMat('player', def.tonic, 2);
      stories.push(`Thanks — ${g.p.name} gave ${Math.round(mine)} and was handed a ${def.fest.keepsake} and two ${MAT[def.tonic].name}s.`);
    }
  } else stories.push(`Fell short — the town will try again next ${def.name.replace(/^The /, '')}.`);
  const c = ensureChronicle(g.s);
  const t = Math.round(g.now);
  c.issues.unshift({ no: ++c.no, t, from: t, headline: `${def.icon} ${def.fest.name} ${f.ok ? 'is a success' : 'ends short of its goal'}`, stories, ...(quiet ? { away: true } : {}) });
  if (c.issues.length > 10) c.issues.length = 10;
  if (quiet) {
    c.pending = (c.pending ?? 0) + 1;
    return;
  }
  g.say('', `${def.icon} ${def.fest.name} ends: ${f.ok ? 'the offering was met' : 'the offering fell short'} (${Math.round(f.pts)}/${FEST_GOAL}).${f.ok && mine >= FEST_MIN ? ` You receive a ${def.fest.keepsake} and two ${MAT[def.tonic].name}s.` : ''}`, 'event', def.color);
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
