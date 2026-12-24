/**
 * Lures (docs/design/items2.md §4.2): used outdoors, one turns the nearest ordinary beast of its land family that nobody
 * fights into an elite, on the spot, with a grudge against who called. All an elite gives, it gives.
 *
 * **Not a farm.** One in ten minutes a player (`p.lureAt`, saved), and what it takes costs about half of what comes of it.
 * Never a leader, a named beast, a colossus or a guardian, a beast somebody has a claim on, or one on the ground where no
 * named beast may rise; never below ground. **Own dice** (bookdrops.ts `ownRoll`): what it becomes moves no old roll.
 * Hunters among the adventurers use them too: one an outing, in good health, on a beast they can beat; in the coarse
 * catch-up one a step, for what an elite's kill is worth beside an ordinary one.
 */
import { RNG } from '../core/rng';
import { dist, fmtDuration } from '../core/util';
import { ELITE_LOOT, ELITE_MIN_LEVEL } from '../data/elites';
import { LURE_ZONE } from '../data/itembook';
import { MAT } from '../data/items';
import type { MonsterDef } from '../data/monsters';
import { LURE_LINES } from '../data/namesaid';
import { levelForXp } from '../data/skills';
import { ELITE_FANG, FANG_CHANCE } from '../data/talismans';
import { refOf } from './actor';
import { ownRoll } from './bookdrops';
import { applyElite, rollEliteMods } from './elites';
import type { Game, Monster, Ref } from './game';
import { removeMat } from './inventory';
import { randomDrop } from './loot';
import { activeRuns } from './quests';
import type { AgentState, PlayerState } from './state';

/** Seconds between two lures of one player, and how near a beast must be to hear one. */
export const LURE_WAIT = 600;
export const LURE_REACH = 8;
/** An adventurer calls only with this much of their health. */
const HALE = 0.7;
/** The most an adventurers' lure line is said: once in so many seconds. */
const SAY_GAP = 150;
const SALT = 0x1c5ae;

/** The lure of each land family. */
const LURE: Record<number, string> = {};
for (const id in LURE_ZONE) LURE[LURE_ZONE[id]] ??= id;
const ANY = Object.keys(LURE_ZONE).length > 0;

/** Seconds until they may use another. */
export function lureWait(p: Pick<PlayerState, 'lureAt'>, now: number): number {
  const left = (p.lureAt ?? -Infinity) + LURE_WAIT - now;
  return left > 0 && left <= LURE_WAIT ? left : 0;
}

/** May `who` call this beast: an ordinary one, not hiding, that nobody else fights, on ground where elites rise. */
function callable(g: Game, m: Monster, who: Ref): boolean {
  if (m.dead || m.elite || m.boss || m.worldBoss || m.leader || m.half || m.lurk || m.burrowUntil) return false;
  if (m.def.regional || m.def.shape === 'boss' || m.bounty || m.raid !== undefined || m.place !== undefined || m.level < ELITE_MIN_LEVEL) return false;
  if (m.target && m.target !== who) return false;
  for (const ref of m.contrib.keys()) if (ref !== who) return false;
  return !g.world.calmAt?.(Math.floor(m.homeX), Math.floor(m.homeY));
}

/** The nearest beast of a land family that would hear the acting player's lure. */
export function lureTarget(g: Game, zone: number): Monster | null {
  let best: Monster | null = null;
  let bd = LURE_REACH;
  for (const m of g.monsters) {
    if (m.def.zone !== zone) continue;
    const d = dist(g.p.x, g.p.y, m.x, m.y);
    if (d <= bd && callable(g, m, refOf(g))) (best = m), (bd = d);
  }
  return best;
}

/** What a beast becomes: the same for the same caller at the same second. */
const diceOf = (g: Game, who: string, late: number): RNG => new RNG(Math.floor(ownRoll(g.s.seed, who, g.now, late) * 4294967296));

/** `m` answers `who`: an elite from here on, whole, and after them. */
function answer(g: Game, m: Monster, who: Ref, as: ReturnType<typeof rollEliteMods>): void {
  g.renumber(m);
  applyElite(m, as.mods, as.title);
  m.elite!.called = g.now;
  m.lured = who;
  m.contrib.clear();
  m.fleeUntil = undefined;
  m.target = who;
}

/** The acting player uses the lure in a bag slot. False: nothing was used, and they were told why. */
export function useLure(g: Game, slot: number): boolean {
  const e = g.p.inv[slot];
  const zone = e?.kind === 'mat' ? LURE_ZONE[e.id] : undefined;
  if (!e || e.kind !== 'mat' || !zone || g.p.hp <= 0) return false;
  const lure = MAT[e.id];
  const no = (why: string) => (g.toast(why, '#cccccc'), false);
  if (g.delve || g.world.inTown(g.p.x, g.p.y)) return no(`The ${lure.name} is for the open country.`);
  const wait = lureWait(g.p, g.now);
  if (wait > 0) return no(`The wild has heard enough from you for now. Another ${fmtDuration(wait)}.`);
  const m = lureTarget(g, zone);
  if (!m) return no(`Nothing near enough heard the ${lure.name}. You still have it.`);
  removeMat(g.p.inv, e.id, 1);
  g.p.lureAt = g.now;
  answer(g, m, refOf(g), rollEliteMods(diceOf(g, refOf(g), SALT)));
  g.say('', `${lure.icon} Something heard the ${lure.name}: ${m.name}, an elite ${m.def.name}, is coming for you.`, 'event', m.elite!.color);
  g.floaters.push({ x: m.x, y: m.y - 1.4, text: m.name, color: m.elite!.color, t: 0, big: true, small: false, of: refOf(g) });
  g.emit('sfx', 'rare');
  g.emit('inv');
  return true;
}

/** Did the acting player call this elite? */
export const calledBy = (g: Game, m: Monster): boolean => m.lured !== undefined && m.lured === refOf(g);

/**
 * Is its fang sure: the acting player called it, and a quest of theirs stands at the step that wants a called elite beaten.
 * That kill closes the step, so it is sure once.
 */
export const fangSure = (g: Game, m: Monster): boolean =>
  calledBy(g, m) &&
  activeRuns(g).some(([def, run]) => {
    const goal = def.steps[run.s]?.goal;
    return !!goal && 'act' in goal && goal.act === 'kill' && goal.id === 'lured';
  });

// ------------------------------------------------------------------ adventurers
interface Calls {
  /** By adventurer: when they last called, and on which outing. */
  last: Map<string, { at: number; task: object }>;
  saidAt: number;
}
const CALLS = new WeakMap<Game, Calls>();
function callsOf(g: Game): Calls {
  let c = CALLS.get(g);
  if (!c) CALLS.set(g, (c = { last: new Map(), saidAt: -Infinity }));
  return c;
}
/** The lure they would use in this land now, if any. */
function theirs(g: Game, a: AgentState, zone: number): string | undefined {
  if (!ANY || (a.personality !== 'hunter' && a.personality !== 'casual')) return undefined;
  const id = LURE[zone];
  if (!id || !(a.bag[id] > 0)) return undefined;
  const last = callsOf(g).last.get(a.id);
  return last && (last.task === a.task || g.now - last.at < LURE_WAIT) ? undefined : id;
}
function spend(g: Game, a: AgentState, id: string): void {
  if (--a.bag[id] <= 0) delete a.bag[id];
  callsOf(g).last.set(a.id, { at: g.now, task: a.task });
}

/** A hunter is about to go for `m` (Sim.doFight, realm/folk.ts): with the land's lure in the bag they may call it first. */
export function agentCalls(g: Game, a: AgentState, m: Monster): void {
  const id = theirs(g, a, m.def.zone);
  if (!id || !callable(g, m, a.id) || a.hp < g.sim.stats(a).maxHp * HALE) return;
  const as = rollEliteMods(diceOf(g, a.id, SALT + 2));
  // (tried on a likeness first: nobody calls what they cannot beat)
  const like: Monster = { ...m, contrib: new Map() };
  applyElite(like, as.mods, as.title);
  if (!g.sim.parties?.canEngage(a, like, levelForXp(a.xp.combat))) return;
  spend(g, a, id);
  answer(g, m, a.id, as);
  const c = callsOf(g);
  if (g.sim.isQuiet || g.now - c.saidAt < SAY_GAP) return;
  c.saidAt = g.now;
  g.sim.sayNamed(a, LURE_LINES, { lure: MAT[id].name });
}

/**
 * The same for a hunt nobody watches (Sim.abstractAct), once a step: what the elite leaves beyond the ordinary kills its
 * fight took the time of. Everything on dice of its own.
 */
export function agentCallsAway(g: Game, a: AgentState, def: MonsterDef, level: number, xp: number, gold: number): void {
  const id = level >= ELITE_MIN_LEVEL ? theirs(g, a, def.zone) : undefined;
  if (!id) return;
  spend(g, a, id);
  const dice = diceOf(g, a.id, SALT + 4);
  const { title } = rollEliteMods(dice);
  const { sim } = g;
  const old = sim.r;
  sim.r = dice;
  try {
    sim.addXp(a, 'combat', xp * AWAY.xp);
    const coin = Math.round(gold * AWAY.gold);
    a.gold += coin;
    g.ledger('in', 'monster gold', coin);
    sim.recordDeed(a, `Called ${title}, an elite ${def.name}, with a ${MAT[id].name}, and beat it.`);
    if (dice.chance(FANG_CHANCE)) a.bag[ELITE_FANG] = (a.bag[ELITE_FANG] ?? 0) + 1;
    const it = randomDrop(dice, level + 1, sim.stats(a).magicFind, ELITE_LOOT.rarityBonus, def.lean);
    if (it.rarity > a.bestDrop) a.bestDrop = it.rarity;
    sim.receiveItem(a, it);
  } finally {
    sim.r = old;
  }
}
/** An elite pays four kills' xp and three kills' gold, and takes about two and a half kills' time. */
const AWAY = { xp: 1.5, gold: 0.5 };
