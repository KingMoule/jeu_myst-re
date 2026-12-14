import { dist } from '../core/util';
import { MAT } from '../data/items';
import { CAMP_KIND, CAMP_LINES, MONSTER, ZONES, type CampKind } from '../data/monsters';
import { randomDrop } from './loot';
import type { Game, Monster, Ref } from './game';
import type { AgentState, GameState } from './state';
import type { Camp } from './world';
import { initBehavior } from './behaviors';

/**
 * Monster camps: a few sites per wild zone (world.ts placeCamps) each hold a small group and a tougher leader.
 * Clearing the whole camp is announced, leaves a cache by the banner for whoever did their share, and the camp
 * comes back after CAMP_RESPAWN. Adventurers strong enough sometimes set out to clear one.
 *
 * Saved: only GameState.camps (camp index -> world time it returns), optional. The live members are runtime.
 */

export const CAMP_COLOR = '#ffb35a';
/** World seconds before a cleared camp is held again (plus up to CAMP_RESPAWN_JITTER). */
export const CAMP_RESPAWN = 600;
export const CAMP_RESPAWN_JITTER = 300;
/** Share of the camp's total damage a fighter needs for the cache. */
const MIN_SHARE = 0.15;
/** Agent task ref marking "clearing a camp" (task kind stays 'fight'). */
export const CAMP_REF = 'camp';
const MAX_CLEARERS = 3;
const CALL_RANGE = 70;
/** World seconds between two crews setting out for a camp, realm-wide. */
export const CALL_GAP = 150;
const JOIN: Record<string, number> = { grinder: 0.25, hunter: 0.3, casual: 0.08, gatherer: 0.03, merchant: 0.02, crafter: 0.02 };

interface CampLive {
  members: Monster[];
  credit: Map<Ref, number>;
}

interface CampRuntime {
  live: Map<number, CampLive>;
  retask: number;
  cleared: number;
  /** Realm-wide pause between two crews setting out (keeps the chatter rare). */
  nextCallAt: number;
  /** Stale clearers from a save were freed (done on the first tick, so loading alone leaves the state untouched). */
  freed?: boolean;
}

const RUNTIME = new WeakMap<Game, CampRuntime>();

/**
 * The overworld's camps (none while the world is a Hollow Stair floor, whose World has no camps). The overworld's
 * upkeep runs while the player is below (world swapped in, g.delve still set): camps keep respawning then.
 */
function camps(g: Game): Camp[] {
  return g.world.camps ?? [];
}

export function campRuntime(g: Game): CampRuntime {
  let rt = RUNTIME.get(g);
  if (!rt) {
    rt = { live: new Map(), retask: 0, cleared: 0, nextCallAt: g.now + CALL_GAP / 2 };
    RUNTIME.set(g, rt);
  }
  return rt;
}

export const campKind = (c: Camp): CampKind => CAMP_KIND[c.zone] ?? CAMP_KIND[1];

/** World time the camp is held again, 0/undefined if it is held now. */
export function campBackAt(s: GameState, i: number): number {
  return s.camps?.[i] ?? 0;
}

/** Is the camp held right now (its members alive)? */
export function campHeld(g: Game, i: number): boolean {
  const l = RUNTIME.get(g)?.live.get(i);
  return !!l && l.members.some((m) => !m.dead);
}

/** Fill a camp with its members and leader. */
export function spawnCamp(g: Game, c: Camp): CampLive {
  const rt = campRuntime(g);
  const k = campKind(c);
  const members: Monster[] = [];
  const place = (defId: string, level: number) => {
    const def = MONSTER[defId];
    const t = g.world.randomTileInZone(g.r, c.zone, { x: c.x, y: c.y, rad: 2 }) ?? [c.x, c.y + 1];
    const m = g.spawnLoose(def, level, t[0] + 0.5, t[1] + 0.5);
    m.camp = c.i;
    m.homeX = c.x + 0.5;
    m.homeY = c.y + 0.5;
    initBehavior(m);
    members.push(m);
    return m;
  };
  for (const id of k.members) place(id, c.level);
  const lead = place(k.leader, Math.min(ZONES[c.zone].maxLevel + 2, c.level + 2));
  lead.leader = true;
  lead.name = k.leaderName;
  lead.hp = lead.maxHp = Math.round(lead.maxHp * 2.5);
  lead.dmg *= 1.3;
  lead.xp = Math.round(lead.xp * 2.5);
  lead.gold = Math.round(lead.gold * 3);
  lead.size = (lead.size || 1) * 1.25;
  if (g.s.camps) delete g.s.camps[c.i];
  const live: CampLive = { members, credit: new Map() };
  rt.live.set(c.i, live);
  return live;
}

/** Hook from the Game constructor: fill every camp that is not on its respawn timer. */
export function initCamps(g: Game) {
  const rt = campRuntime(g);
  for (const c of camps(g)) if (g.now >= campBackAt(g.s, c.i) && !rt.live.has(c.i)) spawnCamp(g, c);
}

/** A save made mid-clear comes back without its (runtime-only) camp: free the clearers (once, before any new call). */
function freeStale(g: Game, rt: CampRuntime) {
  if (rt.freed) return;
  rt.freed = true;
  for (const a of g.s.agents) if (a.task.ref === CAMP_REF) a.task = { kind: 'idle', until: 0 };
}

/** Hook from Game.worldTick: respawns and keeping clearers on their camp. */
export function campTick(g: Game, dt: number) {
  const rt = campRuntime(g);
  freeStale(g, rt);
  for (const c of camps(g)) {
    if (rt.live.has(c.i)) continue;
    if (g.now < campBackAt(g.s, c.i)) continue;
    spawnCamp(g, c);
    if (!g.delve && dist(g.p.x, g.p.y, c.x, c.y) < 30) g.toast(`The ${campKind(c).name} is held again.`, CAMP_COLOR);
  }
  rt.retask -= dt;
  if (rt.retask > 0) return;
  rt.retask = 1;
  for (const a of g.sim.agents) {
    if (!a.online || a.task.ref !== CAMP_REF || a.task.kind !== 'fight') continue;
    const l = a.task.tx !== undefined ? rt.live.get(a.task.tx) : undefined;
    const alive = l?.members.filter((m) => !m.dead) ?? [];
    if (!alive.length) {
      a.task.ref = undefined;
      a.task.until = 0;
      continue;
    }
    const art = g.sim.rt.get(a.id);
    if (art && (!art.target || art.target.dead || art.target.camp !== a.task.tx)) art.target = g.sim.r.pick(alive);
  }
}

function agentSay(g: Game, a: AgentState, lines: string[], vars: Record<string, string>) {
  if (g.sim.isQuiet || !a.online) return;
  let text = g.sim.r.pick(lines);
  for (const [k, v] of Object.entries(vars)) text = text.split(`{${k}}`).join(v);
  a.lastChat = g.now;
  g.say(a.name, text, 'world');
}

const fitFor = (g: Game, a: AgentState, level: number) =>
  a.online && a.hp > 0 && g.sim.combatLevel(a) >= level + 2 && !g.sim.rt.get(a.id)?.crafting && a.task.kind !== 'rift' && a.task.ref !== 'worldboss';

/** Hook from Sim.chooseTask: a strong enough adventurer near a held camp may set out to clear it (with friends). */
export function campCall(g: Game, a: AgentState): boolean {
  const rt = RUNTIME.get(g);
  if (!rt || g.now < rt.nextCallAt || !g.sim.r.chance(JOIN[a.personality] ?? 0.02)) return false;
  freeStale(g, rt);
  let best: Camp | null = null;
  let bd = CALL_RANGE;
  for (const c of camps(g)) {
    if (!campHeld(g, c.i) || !fitFor(g, a, c.level)) continue;
    const d = dist(a.x, a.y, c.x, c.y);
    if (d < bd) (bd = d), (best = c);
  }
  if (!best) return false;
  const c = best;
  if (g.sim.agents.some((b) => b.online && b.task.ref === CAMP_REF && b.task.tx === c.i)) return false;
  rt.nextCallAt = g.now + CALL_GAP;
  const crew = [a];
  for (const b of g.sim.online()) {
    if (crew.length >= MAX_CLEARERS) break;
    if (b === a || b.task.ref || !fitFor(g, b, c.level) || dist(b.x, b.y, a.x, a.y) > 25) continue;
    if (g.sim.r.chance(0.5)) crew.push(b);
  }
  const live = rt.live.get(c.i)!.members.filter((m) => !m.dead);
  for (const b of crew) {
    b.task = { kind: 'fight', ref: CAMP_REF, tx: c.i, until: g.now + 300 };
    const art = g.sim.rt.get(b.id);
    if (art) {
      art.target = g.sim.r.pick(live);
      art.node = null;
      art.path = [];
    }
  }
  const k = campKind(c);
  agentSay(g, a, CAMP_LINES.call, { camp: k.name, zone: ZONES[c.zone].name, leader: k.leaderName });
  return true;
}

/** Death hook from Game.killMonster for a camp member: bank who hurt it, clear the camp when it is the last. */
export function onCampDeath(g: Game, m: Monster) {
  const rt = RUNTIME.get(g);
  const i = m.camp;
  if (!rt || i === undefined) return;
  const l = rt.live.get(i);
  if (!l || !l.members.includes(m)) return;
  for (const [ref, v] of m.contrib) if (Number.isFinite(v) && v > 0) l.credit.set(ref, (l.credit.get(ref) ?? 0) + v);
  if (l.members.every((o) => o.dead)) clearCamp(g, i, l);
}

function clearCamp(g: Game, i: number, l: CampLive) {
  const rt = campRuntime(g);
  rt.live.delete(i);
  rt.cleared++;
  const c = g.world.camps[i];
  const k = campKind(c);
  (g.s.camps ??= {})[i] = g.now + CAMP_RESPAWN + g.r.range(0, CAMP_RESPAWN_JITTER);
  for (const a of g.sim.agents)
    if (a.task.ref === CAMP_REF && a.task.tx === i) {
      a.task.ref = undefined;
      a.task.until = 0;
    }
  const total = [...l.credit.values()].reduce((s, v) => s + v, 0) || 1;
  const winners = [...l.credit.entries()].filter(([, v]) => v / total >= MIN_SHARE).sort((a, b) => b[1] - a[1]);
  const nameOf = (id: Ref) => (id === 'player' ? g.p.name : g.sim.byId(id)?.name ?? 'a stranger');
  const zn = ZONES[c.zone].name;
  g.say('', `The ${k.name} in ${zn} has been cleared${winners.length ? ` by ${winners.slice(0, 3).map(([id]) => nameOf(id)).join(', ')}` : ''}. ${k.leaderName} has fallen.`, 'event', CAMP_COLOR);
  const lead = l.members.find((m) => m.leader) ?? l.members[0];
  const talkers: AgentState[] = [];
  for (const [id] of winners) {
    const gold = Math.round((lead?.gold ?? 10) * g.r.range(1.5, 2.5));
    const qty = g.r.int(k.cache.min, k.cache.max);
    if (id === 'player') {
      const bx = c.x + 0.5;
      const by = c.y + 1.2;
      g.dropLoot(bx, by, null, gold);
      g.dropLoot(bx + g.r.range(-0.4, 0.4), by + 0.2, { kind: 'mat', id: k.cache.mat, qty }, 0);
      if (g.r.chance(0.6)) g.dropLoot(bx + g.r.range(-0.5, 0.5), by + 0.3, { kind: 'item', item: randomDrop(g.r, c.level + 2, g.stats.magicFind, 0.6) }, 0);
      g.p.stats.camps = (g.p.stats.camps ?? 0) + 1;
      g.toast(`Camp cleared: ${k.name}! ${k.leaderName}'s cache lies by the banner.`, CAMP_COLOR);
      g.say('', `${k.leaderName}'s cache: ${gold}g and ${qty} ${MAT[k.cache.mat].name}, by the camp's banner.`, 'loot', CAMP_COLOR);
    } else {
      const a = g.sim.byId(id);
      if (!a) continue;
      g.credit(a.id, gold, 'camp cache');
      g.ledger('in', 'camp cache', gold);
      a.bag[k.cache.mat] = (a.bag[k.cache.mat] ?? 0) + qty;
      g.sim.recordDeed(a, `Cleared the ${k.name} in ${zn}.`);
      if (a.online) talkers.push(a);
    }
  }
  if (talkers.length) agentSay(g, g.sim.r.pick(talkers), CAMP_LINES.clear, { camp: k.name, zone: zn, leader: k.leaderName });
}

/** Load-time repair of GameState.camps: finite timers only, none absurdly far in the future. */
export function repairCamps(raw: any) {
  if (raw.camps === undefined) return;
  if (!raw.camps || typeof raw.camps !== 'object' || Array.isArray(raw.camps)) {
    delete raw.camps;
    return;
  }
  const t = Number.isFinite(raw.time) ? raw.time : 0;
  for (const key of Object.keys(raw.camps)) {
    const v = raw.camps[key];
    if (!/^\d+$/.test(key) || !Number.isFinite(v)) delete raw.camps[key];
    else if (v > t + CAMP_RESPAWN + CAMP_RESPAWN_JITTER) raw.camps[key] = t + CAMP_RESPAWN;
  }
}

/** Drop respawn timers of camps the (overworld) map no longer has: camp indexes are 0..n-1. */
export function pruneCampTimers(s: GameState, n: number) {
  if (!s.camps) return;
  for (const key of Object.keys(s.camps)) if (!(Number(key) < n)) delete s.camps[key];
}

/** One line for the camp badge. */
export function campLabel(g: Game, c: Camp): string {
  const k = campKind(c);
  const l = RUNTIME.get(g)?.live.get(c.i);
  if (!l) return `${k.name} (cleared)`;
  const n = l.members.filter((m) => !m.dead).length;
  return `${k.name} · Lv ${c.level} · ${n} left`;
}
