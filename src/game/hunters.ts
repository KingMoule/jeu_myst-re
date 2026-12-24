import { dist } from '../core/util';
import { HUNTER_LINES, TASK_WHAT } from '../data/hunters';
import { ZONES } from '../data/monsters';
import { isMe, refOf } from './actor';
import { alliesTick } from './allies';
import { RIVAL, adjustBond, affinity } from './bonds';
import type { Game, Monster } from './game';
import type { AgentState } from './state';

/**
 * Adventurers × monsters.
 * - Rescues: when the player is wounded (< RESCUE_HP) and under attack out in the wilds, a nearby, able adventurer
 *   who is not busy may drop their chore, run over and fight whatever is attacking the player. Rate-limited realm-wide.
 *   A rescue that ends with the attackers down and the player standing warms the rescuer to the player (bonds.ts).
 * - Rift rally: when a rift tears open, a few nearby able adventurers drop their chores and head for it at once
 *   (otherwise they only consider it at their next task choice), saying so in chat.
 *
 * Saved: nothing new. Rescuers carry task { kind: 'fight', ref: RESCUE_REF }; the rest is runtime (WeakMap per Game).
 */

export const RESCUE_REF = 'rescue';
/** Player HP share under which adventurers may come to help. */
export const RESCUE_HP = 0.35;
/** World seconds between two rescues realm-wide, and the short pause after nobody answered. */
export const RESCUE_GAP = 90;
const RESCUE_RETRY = 8;
/** How far a rescuer may be (tiles), and how long they stay on it at most. */
export const RESCUE_RANGE = 30;
const RESCUE_TIME = 45;
/** Seconds since the player was last hit for them to count as "fighting". */
const UNDER_FIRE = 3;
/** Attackers considered: within this many tiles of the player. */
const ATTACKER_RANGE = 10;
/** Bond gained by a rescuer whose rescue worked. */
export const BOND_RESCUE = 5;
/** Rift rally: how far (tiles), how many, and how strong ralliers must be versus the rift's level. */
export const RALLY_RANGE = 80;
export const RALLY_MAX = 3;
const RALLY_LEVEL = 6;

const HELP: Record<string, number> = { hunter: 0.35, grinder: 0.3, casual: 0.2, gatherer: 0.15, crafter: 0.1, merchant: 0.05 };
const RALLY: Record<string, number> = { hunter: 0.8, grinder: 0.8, casual: 0.45, gatherer: 0.25, crafter: 0.2, merchant: 0.15 };

interface Rescue {
  /** Reached the player's side at least once. */
  engaged: boolean;
  mob: string;
  /** The player's death count when the rescue began: a death respawns them in town at full health at once. */
  deaths: number;
}

interface HunterRuntime {
  tick: number;
  nextRescueAt: number;
  rescues: Map<string, Rescue>;
  /** Rescues that ended with the player standing (tests / profile curiosity). */
  saved: number;
}

const RUNTIME = new WeakMap<Game, HunterRuntime>();

export function hunterRuntime(g: Game): HunterRuntime {
  let rt = RUNTIME.get(g);
  if (!rt) {
    rt = { tick: 0, nextRescueAt: 0, rescues: new Map(), saved: 0 };
    RUNTIME.set(g, rt);
    // a save made mid-rescue comes back without its runtime: free the rescuers
    for (const a of g.s.agents) if (a.task.ref === RESCUE_REF) a.task = { kind: 'idle', until: 0 };
  }
  return rt;
}

function say(g: Game, a: AgentState, lines: string[], vars: Record<string, string>, delay: number) {
  if (g.sim.isQuiet || !a.online) return;
  let t = (g.sim.r.pick(lines), g.sim.chatter.own(lines));
  for (const k in vars) t = t.split(`{${k}}`).join(vars[k]);
  a.lastChat = g.now;
  g.sim.queueLine(a.name, t, delay);
}

/** Free enough to drop what they are doing: a plain chore, no system holding them, not crafting, not grouped. */
export function free(g: Game, a: AgentState): boolean {
  const k = a.task.kind;
  if (a.task.ref !== undefined) return false; // a ref marks a call (camp, raid, world boss, gathering...)
  if (k !== 'gather' && k !== 'fight' && k !== 'idle' && k !== 'trap' && k !== 'farm') return false;
  const art = g.sim.rt.get(a.id);
  return !!art && !art.crafting && !g.sim.parties.partyOf(a.id);
}

/** The nearest live monster attacking the player (or this rescuer) close to the player. */
function attackerNear(g: Game, self: string | null): Monster | null {
  const p = g.p;
  let best: Monster | null = null;
  let bd = ATTACKER_RANGE;
  for (const m of g.monsters) {
    if (m.dead || m.boss || (!isMe(g, m.target) && (self === null || m.target !== self))) continue;
    const d = dist(p.x, p.y, m.x, m.y);
    if (d < bd) (bd = d), (best = m);
  }
  return best;
}

/** Hook from Sim.update: rescues (checked once a second). */
export function huntersTick(g: Game, dt: number) {
  alliesTick(g, dt);
  const rt = hunterRuntime(g);
  rt.tick -= dt;
  if (rt.tick > 0) return;
  rt.tick = 1;
  if (rt.rescues.size) keepRescuing(g, rt);
  if (g.now < rt.nextRescueAt || g.delve || g.sim.isQuiet) return;
  const p = g.p;
  if (p.hp <= 0 || p.hp >= g.stats.maxHp * RESCUE_HP || g.now - g.lastHurt > UNDER_FIRE) return;
  if (g.world.zoneAt(p.x, p.y) === 0) return;
  const mob = attackerNear(g, null);
  if (!mob) return;
  // the nearest able, willing adventurer (rivals never come)
  let best: AgentState | null = null;
  let bd = RESCUE_RANGE;
  for (const a of g.sim.livePool()) {
    if (!a.online || a.hp <= 0 || !free(g, a)) continue;
    if (g.sim.combatLevel(a) < mob.level - 3 || affinity(a, refOf(g)) <= RIVAL) continue;
    const st = g.sim.rt.get(a.id)!.stats;
    if (a.hp < st.maxHp * 0.5) continue;
    const d = dist(a.x, a.y, p.x, p.y);
    if (d < bd) (bd = d), (best = a);
  }
  if (!best) return;
  const will = (HELP[best.personality] ?? 0.1) + 0.25 + Math.max(0, affinity(best, refOf(g))) / 100;
  if (!g.sim.r.chance(Math.min(0.95, will))) {
    rt.nextRescueAt = g.now + RESCUE_RETRY;
    return;
  }
  rt.nextRescueAt = g.now + RESCUE_GAP;
  startRescue(g, rt, best, mob);
}

function startRescue(g: Game, rt: HunterRuntime, a: AgentState, mob: Monster) {
  a.task = { kind: 'fight', ref: RESCUE_REF, until: g.now + RESCUE_TIME };
  const art = g.sim.rt.get(a.id)!;
  art.target = mob;
  art.node = null;
  art.path = [];
  art.think = 0;
  rt.rescues.set(a.id, { engaged: false, mob: mob.name, deaths: g.p.stats.deaths });
  say(g, a, HUNTER_LINES.help, { p: g.p.name, mob: mob.name }, g.sim.r.range(0.3, 1.2));
}

/** Keep rescuers on the player's attackers; wrap up when the fight is over (or the player fell). */
function keepRescuing(g: Game, rt: HunterRuntime) {
  const p = g.p;
  for (const [id, r] of rt.rescues) {
    const a = g.sim.byId(id);
    if (!a || !a.online || a.task.ref !== RESCUE_REF || a.task.kind !== 'fight') {
      rt.rescues.delete(id);
      continue;
    }
    if (!r.engaged && dist(a.x, a.y, p.x, p.y) < 6) r.engaged = true;
    // the player fell (playerDie respawns them in town at full health right away), went below or left the wilds
    const fell = p.hp <= 0 || p.stats.deaths !== r.deaths;
    if (fell || g.delve || g.world.zoneAt(p.x, p.y) === 0) {
      if (r.engaged && fell) say(g, a, HUNTER_LINES.late, { p: p.name, mob: r.mob }, g.sim.r.range(1, 3));
      endRescue(a);
      rt.rescues.delete(id);
      continue;
    }
    const art = g.sim.rt.get(id);
    const cur = art?.target;
    if (art && cur && !cur.dead && (isMe(g, cur.target) || cur.target === id)) continue;
    const next = attackerNear(g, id);
    if (art && next) {
      art.target = next;
      continue;
    }
    // nobody left attacking the player
    if (r.engaged) {
      rt.saved++;
      adjustBond(a, refOf(g), BOND_RESCUE);
      g.sim.recordDeed(a, `Came to ${p.name}'s aid in ${ZONES[g.world.zoneAt(p.x, p.y)]?.name ?? 'the wilds'}.`);
      say(g, a, HUNTER_LINES.saved, { p: p.name }, g.sim.r.range(1, 3));
    }
    endRescue(a);
    rt.rescues.delete(id);
  }
}

function endRescue(a: AgentState) {
  a.task.ref = undefined;
  a.task.until = 0;
}

/**
 * Hook from Sim.updateRift when a rift opens at (x, y): a few nearby able adventurers drop their chores and head
 * there now. Returns how many answered.
 */
export function riftRally(g: Game, x: number, y: number, level: number, zone: number): number {
  if (g.sim.isQuiet) return 0;
  const cands: { a: AgentState; d: number }[] = [];
  for (const a of g.sim.agents) {
    if (!a.online || a.hp <= 0 || !free(g, a) || g.sim.combatLevel(a) < level - RALLY_LEVEL) continue;
    const d = dist(a.x, a.y, x, y);
    if (d < RALLY_RANGE) cands.push({ a, d });
  }
  cands.sort((p, q) => p.d - q.d);
  const R = g.s.rift;
  let first: AgentState | null = null;
  let n = 0;
  for (const { a } of cands) {
    if (n >= RALLY_MAX) break;
    if (!g.sim.r.chance(RALLY[a.personality] ?? 0.2)) continue;
    const what = TASK_WHAT[a.task.kind] ?? 'errand';
    a.task = { kind: 'rift', until: R.closesAt };
    const art = g.sim.rt.get(a.id);
    if (art) {
      art.target = null;
      art.node = null;
      art.path = [];
    }
    if (!first) {
      first = a;
      say(g, a, HUNTER_LINES.rally, { what, zone: ZONES[zone].name }, g.sim.r.range(2, 4));
    } else if (n === 1) say(g, a, HUNTER_LINES.follow, { f: first.name }, g.sim.r.range(4.5, 7));
    n++;
  }
  return n;
}
