import { RNG } from '../core/rng';
import { dist } from '../core/util';
import { MAT } from '../data/items';
import { ZONES } from '../data/monsters';
import { RUIN_LINES } from '../data/travel';
import type { Game } from './game';
import { RING_REACH, RUIN_REACH, ensureRuins, isFullMoonNight, moonIndex, realmDay, rollRuin } from './ruins';
import type { AgentState } from './state';

/**
 * Landmarks 4: adventurers at the old realm's ruins and in the stone rings.
 * - Now and then an adventurer sets off to search a ruin (ruins.ts). They share the site's once-a-day search with the
 *   player: whoever comes first picks it over, and the ruin remembers who (RuinsSave.by). Adventurers search at most
 *   AGENT_DAILY ruins a realm day between them, so most days most ruins wait for the player.
 * - On a full-moon night a few walk out to a stone ring and keep vigil there till moonset.
 * - Lines and announcements only on real searches, finds and vigils (rate-limited).
 *
 * Saved: RuinsSave.by (optional, ruins.ts). Tasks are plain idle tasks with ref RUIN_REF / VIGIL_REF and tx = the
 * site's index; everything else is runtime.
 */

export const RUIN_REF = 'ruin';
export const VIGIL_REF = 'vigil';
/** Adventurers search at most this many ruins a realm day between them. */
export const AGENT_DAILY = 2;
/** World seconds between two adventurers setting off for the ruins, realm-wide. */
export const RUIN_GAP = 3 * 3600;
/** Chance per fresh task choice (when a ruin is due) that an adventurer heads out to one. */
const RUIN_KEEN: Record<string, number> = { casual: 0.05, gatherer: 0.04, merchant: 0.05, hunter: 0.03, grinder: 0.015, crafter: 0.02 };
/** Chance per task choice on a full-moon night that an adventurer goes to keep vigil, and how many at once. */
const VIGIL_KEEN: Record<string, number> = { casual: 0.2, gatherer: 0.14, merchant: 0.1, hunter: 0.1, grinder: 0.05, crafter: 0.1 };
export const VIGIL_MAX = 5;
/** Realm-wide pause between two lines from these errands (seconds). */
const CHAT_GAP = 60;

interface WalkRuntime {
  r: RNG;
  nextRuinAt: number;
  nextChatAt: number;
  /** Adventurers who kept vigil (agent id -> moon index): once per moon each. */
  kept: Map<string, number>;
  /** The wall clock the moon is read from (ms); tests pin it. */
  clock: () => number;
  /** Counters (tests / curiosity). */
  searches: number;
  vigils: number;
}

const RUNTIME = new WeakMap<Game, WalkRuntime>();

export function ruinWalkRuntime(g: Game): WalkRuntime {
  let rt = RUNTIME.get(g);
  if (!rt) {
    rt = { r: new RNG((Math.floor(g.s.time) ^ 0x51e7a9) >>> 0), nextRuinAt: g.now + 600, nextChatAt: 0, kept: new Map(), clock: () => g.wallClock(), searches: 0, vigils: 0 };
    RUNTIME.set(g, rt);
  }
  return rt;
}

/** Ruins adventurers searched today (realm day of `now`). */
export function agentSearchesToday(g: Game): number {
  const s = g.s.ruins;
  if (!s?.by) return 0;
  const day = realmDay(g.now);
  let n = 0;
  for (const k in s.by) if (s.d[k] === day) n++;
  return n;
}

/** Who picked ruin `i` over today, if an adventurer did. */
export function pickedOverBy(g: Game, i: number): string | undefined {
  const s = g.s.ruins;
  return s && s.d[i] === realmDay(g.now) ? s.by?.[i] : undefined;
}

function fill(t: string, vars: Record<string, string | number>): string {
  for (const k in vars) t = t.split(`{${k}}`).join(String(vars[k]));
  return t;
}

function say(g: Game, rt: WalkRuntime, a: AgentState, lines: string[], vars: Record<string, string | number>, force = false) {
  if (g.sim.isQuiet || !a.online) return;
  if (!force && g.now < rt.nextChatAt) return;
  rt.nextChatAt = g.now + CHAT_GAP;
  a.lastChat = g.now;
  g.sim.queueLine(a.name, fill((rt.r.pick(lines), g.sim.chatter.own(lines, true)), vars), rt.r.range(0.5, 2.5));
}

function spotNear(g: Game, r: RNG, x: number, y: number, rad: number): [number, number] {
  for (let k = 0; k < 8; k++) {
    const tx = x + r.int(-rad, rad);
    const ty = y + r.int(-rad, rad);
    if (g.world.walkable(tx, ty)) return [tx, ty];
  }
  return [x, y];
}

/** Hook from Sim.chooseTask: a vigil on a full-moon night, or now and then a search of the old ruins. */
export function ruinWalkCall(g: Game, a: AgentState): boolean {
  if (g.sim.isQuiet || g.sim.rt.get(a.id)?.crafting) return false;
  const rt = ruinWalkRuntime(g);
  return vigilCall(g, a, rt) || ruinCall(g, a, rt);
}

function vigilCall(g: Game, a: AgentState, rt: WalkRuntime): boolean {
  const rings = g.world.rings ?? [];
  if (!rings.length) return false;
  const ms = rt.clock();
  if (!isFullMoonNight(ms)) return false;
  const moon = moonIndex(ms);
  if (rt.kept.get(a.id) === moon) return false;
  if (!rt.r.chance(VIGIL_KEEN[a.personality] ?? 0.1)) return false;
  let keeping = 0;
  for (const b of g.sim.agents) if (b.online && b.task.ref === VIGIL_REF) keeping++;
  if (keeping >= VIGIL_MAX) return false;
  // the nearest ring they can stand in safely
  const cl = g.sim.combatLevel(a);
  let best = -1;
  let bd = Infinity;
  for (let i = 0; i < rings.length; i++) {
    const c = rings[i];
    if (g.world.dangerAt(c.x, c.y) > cl + 3) continue;
    const d = Math.abs(c.x - a.x) + Math.abs(c.y - a.y);
    if (d < bd) (bd = d), (best = i);
  }
  if (best < 0) return false;
  const c = rings[best];
  const [tx, ty] = spotNear(g, rt.r, c.x, c.y, 2);
  if (!g.sim.walk(a, tx, ty)) return false;
  rt.kept.set(a.id, moon);
  a.task = { kind: 'idle', ref: VIGIL_REF, tx: best, until: g.now + rt.r.range(420, 900) };
  return true;
}

function ruinCall(g: Game, a: AgentState, rt: WalkRuntime): boolean {
  const list = g.world.ruins ?? [];
  if (!list.length || g.now < rt.nextRuinAt) return false;
  if (!rt.r.chance(RUIN_KEEN[a.personality] ?? 0.03)) return false;
  if (agentSearchesToday(g) >= AGENT_DAILY) return false;
  const day = realmDay(g.now);
  const save = g.s.ruins;
  const cl = g.sim.combatLevel(a);
  const open: number[] = [];
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (save?.d[i] === day) continue;
    if (g.world.dangerAt(c.x, c.y) > cl + 2) continue;
    if (g.sim.agents.some((b) => b !== a && b.online && b.task.ref === RUIN_REF && b.task.tx === i)) continue;
    open.push(i);
  }
  if (!open.length) return false;
  const i = rt.r.pick(open);
  const [tx, ty] = spotNear(g, rt.r, list[i].x, list[i].y, 1);
  if (!g.sim.walk(a, tx, ty)) return false;
  rt.nextRuinAt = g.now + RUIN_GAP * rt.r.range(0.6, 1.4);
  a.task = { kind: 'idle', ref: RUIN_REF, tx: i, until: g.now + 900 };
  return true;
}

/** Hook from Sim.updateAgent (idle task with RUIN_REF or VIGIL_REF). */
export function ruinWalkAct(g: Game, a: AgentState) {
  const art = g.sim.rt.get(a.id);
  if (!art) return;
  const rt = ruinWalkRuntime(g);
  const vigil = a.task.ref === VIGIL_REF;
  const site = (vigil ? g.world.rings : g.world.ruins)?.[a.task.tx ?? -1];
  if (!site || (vigil && !isFullMoonNight(rt.clock()))) {
    a.task = { kind: 'idle', until: 0 };
    return;
  }
  if (art.path.length) return;
  const reach = vigil ? RING_REACH : RUIN_REACH;
  if (dist(a.x, a.y, site.x + 0.5, site.y + 0.5) > reach) {
    if (art.think > 0) return;
    art.think = 3;
    const [tx, ty] = spotNear(g, rt.r, site.x, site.y, vigil ? 2 : 1);
    if (!g.sim.walk(a, tx, ty)) a.task = { kind: 'idle', until: 0 };
    return;
  }
  if (vigil) {
    // arrived: the first time this errand, say so; then stand quietly, shifting now and then
    if (a.task.ty === undefined) {
      a.task.ty = 1;
      rt.vigils++;
      const zone = ZONES[g.world.zoneAt(site.x, site.y)]?.name ?? 'the wilds';
      g.sim.recordDeed(a, `Kept vigil within the standing stones of ${zone} under the full moon.`);
      const others = g.sim.agents.filter((b) => b !== a && b.online && b.task.ref === VIGIL_REF && b.task.tx === a.task.tx && b.task.ty === 1);
      say(g, rt, a, others.length ? RUIN_LINES.vigilWith : RUIN_LINES.vigil, { zone, other: others[0]?.name ?? '' });
    }
    if (art.think <= 0) {
      art.think = rt.r.range(8, 20);
      if (rt.r.chance(0.4)) {
        const [tx, ty] = spotNear(g, rt.r, site.x, site.y, 2);
        g.sim.walk(a, tx, ty);
      }
    }
    return;
  }
  agentSearchRuin(g, a, a.task.tx!);
  // a little look around the pillars, then on with the day
  a.task = { kind: 'idle', until: g.now + rt.r.range(20, 50), tx: site.x, ty: site.y };
}

/** An adventurer standing at ruin `i` searches it (shares the day's search with the player). */
export function agentSearchRuin(g: Game, a: AgentState, i: number): 'found' | 'relic' | 'done' | 'none' {
  const site = g.world.ruins?.[i];
  if (!site) return 'none';
  const rt = ruinWalkRuntime(g);
  const save = ensureRuins(g.s);
  const day = realmDay(g.now);
  const zone = ZONES[site.z]?.name ?? 'the wilds';
  if (save.d[i] === day) {
    const by = save.by?.[i];
    say(g, rt, a, RUIN_LINES.beaten, { zone, who: by && by !== a.name ? by : 'someone' });
    return 'done';
  }
  // adventurers carry no dry streak of their own: the plain odds
  const res = rollRuin(g.s.seed, i, day, site.z, 0);
  save.d[i] = day;
  (save.by ??= {})[i] = a.name;
  rt.searches++;
  a.gold += res.gold;
  g.ledger('in', 'ruins', res.gold);
  a.bag[res.mat] = (a.bag[res.mat] ?? 0) + res.qty;
  if (res.relic) {
    a.bag.ruin_relic = (a.bag.ruin_relic ?? 0) + 1;
    g.sim.recordDeed(a, `Unearthed a ${MAT.ruin_relic.name} in the old-realm ruins of ${zone}.`);
    if (!g.sim.isQuiet) g.say('', `🏺 ${a.name} unearthed a [${MAT.ruin_relic.name}] in the old-realm ruins of ${zone}.`, 'system', '#ffcf6a');
    say(g, rt, a, RUIN_LINES.relic, { zone, item: MAT.ruin_relic.name }, true);
  } else {
    g.sim.recordDeed(a, `Searched the old-realm ruins of ${zone}.`);
    if (rt.r.chance(0.5)) say(g, rt, a, RUIN_LINES.search, { zone, qty: res.qty, mat: MAT[res.mat].name });
  }
  g.emit('ruins');
  return res.relic ? 'relic' : 'found';
}

/** What the activity line says for these errands (profile, hover), or null. */
export function ruinWalkText(g: Game, a: AgentState): string | null {
  if (a.task.ref === RUIN_REF) {
    const site = g.world.ruins?.[a.task.tx ?? -1];
    const zone = site ? ZONES[site.z]?.name ?? 'the wilds' : 'the wilds';
    return `Off to search the old ruins in ${zone}`;
  }
  if (a.task.ref === VIGIL_REF) {
    const site = g.world.rings?.[a.task.tx ?? -1];
    const near = site && dist(a.x, a.y, site.x + 0.5, site.y + 0.5) <= RING_REACH;
    return near ? 'Keeping vigil in the stone ring' : 'Walking out to keep the moon vigil';
  }
  return null;
}

/** Relic-minded buyers at the post: alchemists and smiths who can use a lintel-shard bid for one (sim tradeAtPost). */
export function relicWant(a: AgentState, alchemy: number, smithing: number): { qty: number; pay: number } | null {
  if (a.gold < 900 || (alchemy < 28 && smithing < 18)) return null;
  if (a.personality !== 'crafter' && a.personality !== 'merchant') return null;
  return { qty: 1, pay: MAT.ruin_relic.baseValue * 1.15 };
}
