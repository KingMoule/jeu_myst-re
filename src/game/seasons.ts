import { MAT, NODE_DEFS } from '../data/items';
import { SEASONS, SEASON_DEMAND_MUL, SEASON_GLUT_MUL, SEASON_HP_MUL, SEASON_REWARD_MUL, type SeasonDef } from '../data/seasons';
import { SKILL_BY_ID, type SkillId } from '../data/skills';
import { addMat, canAddMat } from './inventory';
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
}

export const seasonIndex = (t: number) => Math.floor(Math.max(0, t) / SEASON_LEN);
export const seasonDef = (idx: number): SeasonDef => SEASONS[((idx % SEASONS.length) + SEASONS.length) % SEASONS.length];

export function ensureSeason(s: GameState): SeasonSave {
  const v = (s.season ??= { idx: seasonIndex(s.time), turns: 0 });
  if (!Number.isFinite(v.idx)) v.idx = seasonIndex(s.time);
  if (!Number.isFinite(v.turns)) v.turns = 0;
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
    `${def.familyName} are restless: +${Math.round((SEASON_HP_MUL - 1) * 100)}% health, +${Math.round((SEASON_REWARD_MUL - 1) * 100)}% xp and gold`,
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
  m.gold = Math.round(m.gold * SEASON_REWARD_MUL);
  if (!m.elite) m.name = `Restless ${m.name}`;
}

/** Offline kills of a restless family pay the same bonus (used by the coarse sim). */
export function seasonRewardMul(g: Game, shape: string): number {
  return currentSeason(g).def.family === shape ? SEASON_REWARD_MUL : 1;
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
