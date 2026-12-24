import { RNG } from '../core/rng';
import { dist } from '../core/util';
import { MAT } from '../data/items';
import { ZONES } from '../data/monsters';
import { GATHER_PURPOSE, TRAVEL_LINES } from '../data/travel';
import { BOND_AID, BOND_AIDED, BOND_ESCORT, ESCORT_MAX_LEVEL } from './allies';
import { RIVAL, adjustBond, affinity } from './bonds';
import { CAMP_REF } from './camps';
import type { Game, Monster } from './game';
import { GATHER_REF } from './gatherings';
import { free } from './hunters';
import { RAID_REF } from './raids';
import { RUIN_REF, VIGIL_REF } from './ruinwalks';
import type { AgentState, AgentTaskKind } from './state';
import { WB_REF } from './worldboss';

/**
 * Adventurers × map: trips with a visible purpose.
 * - An adventurer walking a long way into another zone (or back to town to sell) gets a short, real purpose
 *   ("Heading to Mirefen to hunt Bog Lurkers"), shown on their profile and on hover; it clears when they arrive,
 *   change their mind or log off.
 * - Now and then a free friend or guildmate standing nearby sets off with them: a small group (2-3) walking the same
 *   road as a loose column, keeping pace with whoever leads, fighting off what goes for any of them, parting on arrival
 *   (a little warmer for it).
 * - Lines are only said on real departures and arrivals, rate-limited realm-wide.
 * - Offline catch-up counts escorts and mutual aid coarsely (same bonds and deeds as live, at a modest rate).
 *
 * Saved: nothing new. Companions carry task.ref TRAVEL_REF (cleared on load); the rest is runtime.
 */

export const TRAVEL_REF = 'travel';
/** A walk this long (tiles of path) into another zone counts as a trip. */
export const TRIP_MIN_PATH = 16;
/** Seconds between two groups setting off realm-wide, and how far companions may stand from the leader. */
export const GROUP_GAP = 150;
const GROUP_RANGE = 10;
const GROUP_MAX = 2;
/** Bond gained by each side when a group arrives together. */
export const BOND_TRAVEL = 2;
/** A trip is forgotten after this long (seconds) whatever happens. */
const TRIP_MAX = 420;
/** Realm-wide pause between two travel lines (seconds). */
const CHAT_GAP = 40;
const SCAN = 2;
const FOE_RANGE = 8;
/** Offline: world seconds per escort and per aid, realm-wide (live ones are rate-limited at 300/240 s and need luck). */
export const COARSE_ESCORT_EVERY = 900;
export const COARSE_AID_EVERY = 900;

const GROUP: Record<string, number> = { casual: 0.55, hunter: 0.45, grinder: 0.35, gatherer: 0.35, merchant: 0.25, crafter: 0.2 };

export interface Trip {
  zone: number;
  zoneName: string;
  /** "to hunt Grey Wolves" (may be empty). */
  what: string;
  /** The purpose shown on the profile / on hover. */
  text: string;
  kind: AgentTaskKind;
  ref: string | number | undefined;
  since: number;
  dx: number;
  dy: number;
  /** For a companion: the leader's id. */
  lead?: string;
  /** For a leader: the companions' ids (in column order). */
  crew?: string[];
  /** A companion's path set aside while they wait for the leader to catch up. */
  hold?: [number, number][];
  /** For a trip back to town: what they carry most of, and the zone they come from. */
  haul?: string;
  from?: string;
  /** World time the trip is given up whatever happens (default since + TRIP_MAX): long rumour walks (camptales.ts). */
  until?: number;
}

interface TravelRuntime {
  tick: number;
  scan: number;
  nextGroupAt: number;
  nextChatAt: number;
  trips: Map<string, Trip>;
  /** Paths already looked at (a trip that ended is not started again on the same walk). */
  seen: WeakSet<object>;
  r: RNG;
  /** Counters (tests / curiosity). */
  groups: number;
  arrived: number;
  coarseEscorts: number;
  coarseAids: number;
}

const RUNTIME = new WeakMap<Game, TravelRuntime>();

export function travelRuntime(g: Game): TravelRuntime {
  let rt = RUNTIME.get(g);
  if (!rt) {
    rt = { tick: 0, scan: 0, nextGroupAt: 0, nextChatAt: 0, trips: new Map(), seen: new WeakSet(), r: new RNG((Math.floor(g.s.time) ^ 0x7a3e51) >>> 0), groups: 0, arrived: 0, coarseEscorts: 0, coarseAids: 0 };
    RUNTIME.set(g, rt);
    // a save made mid-trip comes back without its runtime: companions go back to their own chores
    for (const a of g.s.agents) if (a.task.ref === TRAVEL_REF) a.task.ref = undefined;
  }
  return rt;
}

/** The trip an adventurer is on right now, if any. */
export function tripOf(g: Game, id: string): Trip | undefined {
  return RUNTIME.get(g)?.trips.get(id);
}

/** The purpose shown for an adventurer on the road, or null. */
export function travelPurpose(g: Game, id: string): string | null {
  return RUNTIME.get(g)?.trips.get(id)?.text ?? null;
}

/**
 * Name a walk someone was just sent on by another system (a fireside rumour, camptales.ts): the purpose shows on the
 * profile and on hover like any trip, and ends on arrival, a change of task or at `until`.
 */
export function startTrip(g: Game, a: AgentState, text: string, dx: number, dy: number, until: number): boolean {
  const rt = travelRuntime(g);
  const art = g.sim.rt.get(a.id);
  if (!art || rt.trips.has(a.id)) return false;
  const zone = g.world.zoneAt(dx, dy);
  rt.seen.add(art.path);
  rt.trips.set(a.id, { zone, zoneName: ZONES[zone]?.name ?? 'the wilds', what: '', text, kind: a.task.kind, ref: a.task.ref, since: g.now, dx, dy, until });
  return true;
}

function plural(name: string): string {
  if (/f$/.test(name)) return name.slice(0, -1) + 'ves';
  if (/(s|x|ch|sh)$/.test(name)) return name + 'es';
  if (/[^aeiou]y$/.test(name)) return name.slice(0, -1) + 'ies';
  return name + 's';
}

function fill(t: string, vars: Record<string, string | number>): string {
  for (const k in vars) t = t.split(`{${k}}`).join(String(vars[k]));
  return t;
}

function say(g: Game, rt: TravelRuntime, a: AgentState, lines: string[], vars: Record<string, string | number>, delay: number, force = false, unheard = false): false | 'said' | 'unsaid' {
  if (g.sim.isQuiet || !a.online) return false;
  if (!force && g.now < rt.nextChatAt) return false;
  rt.nextChatAt = g.now + CHAT_GAP;
  a.lastChat = g.now;
  const text = (rt.r.pick(lines), unheard ? '' : g.sim.chatter.own(lines, true));
  g.sim.queueLine(a.name, fill(text, vars), delay);
  return text ? 'said' : 'unsaid';
}

const names = (list: AgentState[]) => (list.length === 1 ? list[0].name : `${list[0].name} and ${list[1].name}`);

/** Why this adventurer is walking to (dx, dy) in zone dz, or null when it is no trip worth naming. */
function purposeOf(g: Game, a: AgentState, dx: number, dy: number, dz: number, cz: number): { what: string; haul?: string } | null {
  const k = a.task.kind;
  const ref = a.task.ref;
  if (k === 'trade') {
    if (dz !== 0 || cz === 0) return null;
    let haul: string | undefined;
    let top = 4;
    for (const m in a.bag) if (a.bag[m] > top && MAT[m]) (top = a.bag[m]), (haul = m);
    return { what: 'to sell', haul };
  }
  if (dz === cz || dz === 0) return null;
  if (ref === CAMP_REF) return { what: 'to clear a camp' };
  if (ref === RAID_REF) return { what: 'to drive off a raid' };
  if (ref === WB_REF) return { what: 'to face the world boss' };
  if (ref === GATHER_REF) return { what: 'for a gathering' };
  if (ref === RUIN_REF) return { what: 'to search the old ruins' };
  if (ref === VIGIL_REF) return { what: 'to keep the moon vigil' };
  if (ref !== undefined && ref !== TRAVEL_REF) return null; // aid, escort, rescue...: they say so themselves
  if (k === 'rift') return { what: 'to answer the rift' };
  if (k === 'gather') {
    const n = g.sim.rt.get(a.id)?.node;
    return { what: (n && GATHER_PURPOSE[n.def.skill]) || 'to gather' };
  }
  if (k === 'fight') {
    if (g.sim.guilds.questZone(a.id) === dz) return { what: 'on a guild errand' };
    let best: (typeof g.world.spawners)[number] | null = null;
    let bd = 14;
    for (const sp of g.world.spawners) {
      const d = Math.abs(sp.x - dx) + Math.abs(sp.y - dy);
      if (d < bd) (bd = d), (best = sp);
    }
    return { what: best ? `to hunt ${plural(best.def.name)}` : 'to hunt' };
  }
  return null;
}

/** Hook from Sim.update (every update): runs its own once-a-second clock. */
export function travelTick(g: Game, dt: number) {
  const rt = travelRuntime(g);
  rt.tick -= dt;
  if (rt.tick > 0) return;
  rt.tick = 1;
  if (rt.trips.size) keepTravelling(g, rt);
  if (g.sim.isQuiet || g.delve) return;
  rt.scan -= 1;
  if (rt.scan > 0) return;
  rt.scan = SCAN;
  scanTrips(g, rt);
}

function scanTrips(g: Game, rt: TravelRuntime) {
  const w = g.world;
  for (const a of g.sim.livePool()) {
    if (!a.online || a.hp <= 0 || rt.trips.has(a.id)) continue;
    const art = g.sim.rt.get(a.id);
    if (!art || art.path.length < TRIP_MIN_PATH || rt.seen.has(art.path)) continue;
    rt.seen.add(art.path);
    const [dx, dy] = art.path[art.path.length - 1];
    const dz = w.zoneAt(dx, dy);
    const cz = w.zoneAt(a.x, a.y);
    const p = purposeOf(g, a, dx, dy, dz, cz);
    if (!p) continue;
    const zoneName = ZONES[dz]?.name ?? 'the wilds';
    const text = a.task.kind === 'trade' ? `Heading back to town ${p.what}${p.haul ? ` ${MAT[p.haul].name}` : ''}` : `Heading to ${zoneName} ${p.what}`;
    const trip: Trip = { zone: dz, zoneName, what: p.what, text, kind: a.task.kind, ref: a.task.ref, since: g.now, dx, dy, haul: p.haul, from: ZONES[cz]?.name };
    rt.trips.set(a.id, trip);
    if ((a.task.kind === 'fight' || a.task.kind === 'gather') && a.task.ref === undefined && g.now >= rt.nextGroupAt && !g.sim.parties.partyOf(a.id)) {
      if (rt.r.chance(GROUP[a.personality] ?? 0.3) && formGroup(g, rt, a, trip)) continue;
    }
    if (a.task.kind !== 'trade' && cz === 0 && rt.r.chance(0.08)) say(g, rt, a, TRAVEL_LINES.solo, { zone: zoneName, what: p.what }, rt.r.range(0.5, 2));
  }
}

/** Friends or guildmates standing nearby, free and fit for the ground, set off with the leader. */
function formGroup(g: Game, rt: TravelRuntime, a: AgentState, trip: Trip): boolean {
  const gid = g.sim.guilds.guildOf(a.id)?.id;
  const danger = g.world.dangerAt(trip.dx, trip.dy);
  // the (at most two) warmest candidates, without building a list
  let c1: AgentState | null = null;
  let c2: AgentState | null = null;
  let s1 = -1;
  let s2 = -1;
  for (const c of g.sim.agents) {
    if (c === a || !c.online || c.hp <= 0 || rt.trips.has(c.id) || !free(g, c)) continue;
    if (Math.abs(c.x - a.x) > GROUP_RANGE || Math.abs(c.y - a.y) > GROUP_RANGE) continue;
    const fa = affinity(c, a.id);
    const af = affinity(a, c.id);
    if (fa <= RIVAL || af <= RIVAL) continue;
    const mate = gid !== undefined && g.sim.guilds.guildOf(c.id)?.id === gid;
    if (fa < 10 && !mate) continue;
    if (trip.kind === 'fight' && g.sim.combatLevel(c) < danger - 4) continue;
    const art = g.sim.rt.get(c.id);
    if (!art || c.hp < art.stats.maxHp * 0.6) continue;
    const s = fa + af + (mate ? 20 : 0);
    if (s > s1) (c2 = c1), (s2 = s1), (c1 = c), (s1 = s);
    else if (s > s2) (c2 = c), (s2 = s);
  }
  if (!c1) return false;
  const crew: AgentState[] = [];
  for (const c of [c1, c2]) {
    if (!c || crew.length >= GROUP_MAX) continue;
    // the same road out, ending a step or two beside the leader's goal
    const t = g.world.randomTileInZone(rt.r, trip.zone, { x: trip.dx, y: trip.dy, rad: 2 }) ?? [trip.dx, trip.dy];
    if (!g.sim.walk(c, t[0], t[1])) continue;
    const art = g.sim.rt.get(c.id)!;
    c.task = { kind: trip.kind, ref: TRAVEL_REF, until: Math.max(a.task.until, g.now + 90) };
    art.target = null;
    art.node = null;
    art.think = 2;
    rt.seen.add(art.path);
    rt.trips.set(c.id, { ...trip, text: `Travelling to ${trip.zoneName} with ${a.name}`, ref: TRAVEL_REF, lead: a.id, dx: t[0], dy: t[1], haul: undefined });
    crew.push(c);
  }
  if (!crew.length) return false;
  trip.crew = crew.map((c) => c.id);
  trip.text = `Heading to ${trip.zoneName} ${trip.what} with ${names(crew)}`;
  rt.nextGroupAt = g.now + GROUP_GAP;
  rt.groups++;
  // (no answer to what was left unsaid; the draws are the same either way)
  const led = say(g, rt, a, TRAVEL_LINES.depart, { zone: trip.zoneName, what: trip.what, c: names(crew) }, rt.r.range(0.5, 1.5));
  if (led) say(g, rt, crew[0], TRAVEL_LINES.join, { l: a.name }, rt.r.range(2.5, 4), true, led === 'unsaid');
  return true;
}

/** The nearest live monster going for the leader or this companion, close to the companion. */
function foeOf(g: Game, c: AgentState, lead: string): Monster | null {
  let best: Monster | null = null;
  let bd = FOE_RANGE;
  for (const m of g.monsters) {
    if (m.dead || m.boss || (m.target !== c.id && m.target !== lead)) continue;
    const d = dist(c.x, c.y, m.x, m.y);
    if (d < bd) (bd = d), (best = m);
  }
  return best;
}

function keepTravelling(g: Game, rt: TravelRuntime) {
  for (const [id, t] of rt.trips) {
    if (t.lead !== undefined) {
      keepFollowing(g, rt, id, t);
      continue;
    }
    const a = g.sim.byId(id);
    const art = g.sim.rt.get(id);
    if (!a || !art || !a.online || a.task.kind !== t.kind || a.task.ref !== t.ref || g.now > (t.until ?? t.since + TRIP_MAX)) {
      endTrip(g, rt, id, t, false);
      continue;
    }
    const here = g.world.zoneAt(a.x, a.y) === t.zone;
    if (here && art.path.length <= 3) endTrip(g, rt, id, t, true);
    else if (!art.path.length && !art.target) endTrip(g, rt, id, t, false);
  }
}

function keepFollowing(g: Game, rt: TravelRuntime, id: string, t: Trip) {
  const c = g.sim.byId(id);
  const art = g.sim.rt.get(id);
  const lt = rt.trips.get(t.lead!);
  const l = g.sim.byId(t.lead!);
  const lart = g.sim.rt.get(t.lead!);
  if (!c || !art || !c.online || c.task.ref !== TRAVEL_REF || c.task.kind !== t.kind || !lt || !l || !lart) {
    // the leader's own ending frees the crew; this one wandered off alone
    rt.trips.delete(id);
    if (lt?.crew) lt.crew = lt.crew.filter((x) => x !== id);
    if (c && c.task.ref === TRAVEL_REF) c.task.ref = undefined;
    if (art && t.hold) art.path = t.hold;
    return;
  }
  art.think = 2; // no wandering off to their own hunt on the way
  const cur = art.target;
  if (cur && !cur.dead) return;
  const foe = foeOf(g, c, l.id);
  if (foe) {
    if (t.hold) (art.path = t.hold), (t.hold = undefined);
    art.target = foe;
    return;
  }
  art.target = null;
  // keep a loose column: never more than a couple of steps ahead of the leader (each one a little further back)
  const slot = 2 + 2 * (lt.crew?.indexOf(id) ?? 0);
  if (t.hold) {
    // wait until the leader is `slot` steps ahead again (or has stopped walking)
    if (t.hold.length >= lart.path.length + slot || !lart.path.length) (art.path = t.hold), (t.hold = undefined);
    return;
  }
  if (art.path.length && lart.path.length && art.path.length < lart.path.length + slot - 2) {
    t.hold = art.path;
    art.path = [];
    return;
  }
  // after a scuffle on the road: back on the way
  if (!art.path.length && dist(c.x, c.y, t.dx + 0.5, t.dy + 0.5) > 3) {
    g.sim.walk(c, t.dx, t.dy);
    rt.seen.add(art.path);
  }
}

function endTrip(g: Game, rt: TravelRuntime, id: string, t: Trip, arrived: boolean) {
  rt.trips.delete(id);
  const a = g.sim.byId(id);
  const crew: AgentState[] = [];
  for (const cid of t.crew ?? []) {
    const ct = rt.trips.get(cid);
    rt.trips.delete(cid);
    const c = g.sim.byId(cid);
    if (!c) continue;
    const art = g.sim.rt.get(cid);
    if (art && ct?.hold) art.path = ct.hold;
    if (c.task.ref !== TRAVEL_REF) continue;
    c.task.ref = undefined; // their own hunt / gathering from here
    if (c.online) crew.push(c);
  }
  if (!arrived || !a) return;
  rt.arrived++;
  if (crew.length) {
    for (const c of crew) {
      adjustBond(a, c.id, BOND_TRAVEL);
      adjustBond(c, a.id, BOND_TRAVEL);
      g.sim.recordDeed(c, `Travelled to ${t.zoneName} with ${a.name}.`);
    }
    g.sim.recordDeed(a, `Led ${names(crew)} out to ${t.zoneName}.`);
    if (rt.r.chance(0.5)) say(g, rt, a, TRAVEL_LINES.arrive, { zone: t.zoneName, c: names(crew) }, rt.r.range(0.5, 2));
    return;
  }
  // back in town from the wilds, still carrying the haul
  if (t.kind === 'trade' && t.haul && g.now - t.since > 30 && (a.bag[t.haul] ?? 0) >= 5 && rt.r.chance(0.35)) {
    say(g, rt, a, TRAVEL_LINES.back, { zone: t.from ?? 'the wilds', qty: a.bag[t.haul], mat: MAT[t.haul].name }, rt.r.range(0.5, 2));
  }
}

/**
 * Offline catch-up: escorts and mutual aid happen while the player is away too, counted coarsely (one each per
 * ~15 world minutes realm-wide, same bonds and deeds as live ones) so the realm's friendships look the same after
 * an absence. Uses its own RNG stream (does not shift the rest of the catch-up).
 */
export function travelCoarse(g: Game, step: number) {
  const rt = travelRuntime(g);
  if (rt.trips.size) {
    // nobody is on the road in the coarse sim: companions go back to their own chores
    for (const id of rt.trips.keys()) {
      const c = g.sim.byId(id);
      if (c && c.task.ref === TRAVEL_REF) c.task.ref = undefined;
    }
    rt.trips.clear();
  }
  const r = rt.r;
  const escorts = Math.floor(step / COARSE_ESCORT_EVERY + r.next());
  const aids = Math.floor(step / COARSE_AID_EVERY + r.next());
  if (!escorts && !aids) return;
  const on = g.sim.agents.filter((a) => a.online);
  if (on.length < 2) return;
  const zoneName = (cl: number) => {
    let z = 1;
    for (let i = 1; i < ZONES.length; i++) if (ZONES[i].minLevel <= cl + 4) z = i;
    return ZONES[z].name;
  };
  // a helper for `w`: a few random draws among the online, stronger by `lead`, no rival either way
  const helper = (w: AgentState, lead: number) => {
    const need = g.sim.combatLevel(w) + lead;
    for (let k = 0; k < 8; k++) {
      const h = r.pick(on);
      if (h !== w && g.sim.combatLevel(h) >= need && affinity(h, w.id) > RIVAL && affinity(w, h.id) > RIVAL) return h;
    }
    return null;
  };
  for (let i = 0; i < escorts; i++) {
    let w: AgentState | null = null;
    for (let k = 0; k < 8 && !w; k++) {
      const x = r.pick(on);
      if (g.sim.combatLevel(x) <= ESCORT_MAX_LEVEL) w = x;
    }
    if (!w) continue;
    const h = helper(w, 10);
    if (!h) continue;
    rt.coarseEscorts++;
    adjustBond(h, w.id, BOND_ESCORT);
    adjustBond(w, h.id, BOND_ESCORT);
    g.sim.recordDeed(h, `Walked ${w.name} out into ${zoneName(g.sim.combatLevel(w))}.`);
  }
  for (let i = 0; i < aids; i++) {
    const w = r.pick(on);
    const h = helper(w, -3);
    if (!h) continue;
    rt.coarseAids++;
    adjustBond(h, w.id, BOND_AID);
    adjustBond(w, h.id, BOND_AIDED);
    const zone = zoneName(g.sim.combatLevel(w));
    g.sim.recordDeed(h, `Came to ${w.name}'s aid in ${zone}.`);
    g.sim.recordDeed(w, `Was pulled out of a fight by ${h.name} in ${zone}.`);
  }
}
