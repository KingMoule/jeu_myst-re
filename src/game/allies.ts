import { dist } from '../core/util';
import { ALLY_LINES } from '../data/hunters';
import { ZONES } from '../data/monsters';
import { RIVAL, adjustBond, affinity } from './bonds';
import type { Game, Monster } from './game';
import { free } from './hunters';
import type { AgentState } from './state';

/**
 * Adventurers × monsters 2: adventurers help each other, not only the player.
 * - Mutual aid: an online adventurer losing a fight in the wilds (low health, a monster on them) may see the nearest
 *   able, willing, non-rival adventurer drop their chore and fight alongside them for a while. A won fight warms both.
 * - Escorts: a low-level adventurer setting out for ground above their level is sometimes walked out by a seasoned
 *   one, who follows them for a while and fights whatever goes for either of them.
 * Both are rate-limited realm-wide and checked on cheap timers (one O(n) scan per check, an O(n) helper search only
 * when someone qualifies).
 *
 * Saved: nothing new. Helpers carry task { kind: 'fight', ref: AID_REF | ESCORT_REF }; the rest is runtime.
 */

export const AID_REF = 'aid';
export const ESCORT_REF = 'escort';
/** Health share under which a fighting adventurer may get help. */
export const AID_HP = 0.5;
/** World seconds between two aids realm-wide, and the pause after nobody answered. */
export const AID_GAP = 240;
const AID_RETRY = 20;
/** How often the realm is scanned for someone in trouble / someone setting out (seconds). */
const AID_SCAN = 3;
const ESCORT_SCAN = 6;
/** How far a helper may be (tiles), and how long they stay on it at most. */
export const AID_RANGE = 28;
const AID_TIME = 50;
/** Monsters on the ward counted while within this many tiles of them. */
const FOE_RANGE = 9;
/** Bonds gained when an aid worked: helper → ward and ward → helper. */
export const BOND_AID = 4;
export const BOND_AIDED = 6;
/** Escorts: newcomer's top combat level, how much stronger the escort is, the gap, and how long it lasts. */
export const ESCORT_MAX_LEVEL = 18;
const ESCORT_LEAD = 10;
export const ESCORT_GAP = 300;
const ESCORT_RETRY = 30;
export const ESCORT_TIME = 150;
const ESCORT_RANGE = 25;
export const BOND_ESCORT = 5;
/** Follow distance (tiles) and re-path cadence of an escort. */
const STICK = 2.5;

const AID: Record<string, number> = { hunter: 0.6, grinder: 0.5, casual: 0.45, gatherer: 0.35, crafter: 0.3, merchant: 0.2 };
const ESCORT: Record<string, number> = { hunter: 0.55, casual: 0.5, grinder: 0.35, gatherer: 0.35, crafter: 0.3, merchant: 0.2 };

interface Aid {
  ward: string;
  engaged: boolean;
  mob: string;
  /** The ward's death count when the aid began (a fall sends them back to town). */
  deaths: number;
}
interface Escort {
  ward: string;
  zone: string;
  repath: number;
  /** When the walk began: a ward turning home after a good while still counts as walked out. */
  since: number;
}

interface AlliesRuntime {
  tick: number;
  scanAid: number;
  scanEscort: number;
  nextAidAt: number;
  nextEscortAt: number;
  aids: Map<string, Aid>;
  escorts: Map<string, Escort>;
  /** Aids that ended with the ward standing, and escorts completed (tests / curiosity). */
  helped: number;
  escorted: number;
}

const RUNTIME = new WeakMap<Game, AlliesRuntime>();

export function alliesRuntime(g: Game): AlliesRuntime {
  let rt = RUNTIME.get(g);
  if (!rt) {
    rt = { tick: 0, scanAid: 0, scanEscort: 0, nextAidAt: 0, nextEscortAt: 0, aids: new Map(), escorts: new Map(), helped: 0, escorted: 0 };
    RUNTIME.set(g, rt);
    // a save made mid-aid comes back without its runtime: free the helpers
    for (const a of g.s.agents) if (a.task.ref === AID_REF || a.task.ref === ESCORT_REF) a.task = { kind: 'idle', until: 0 };
  }
  return rt;
}

function say(g: Game, a: AgentState, lines: string[], vars: Record<string, string>, delay: number) {
  if (g.sim.isQuiet || !a.online) return;
  let t = (g.sim.r.pick(lines), g.sim.chatter.own(lines)); // (the sim's draw stays, the words are the chat's)
  for (const k in vars) t = t.split(`{${k}}`).join(vars[k]);
  a.lastChat = g.now;
  g.sim.queueLine(a.name, t, delay);
}

/** Someone the helpers may stand by: online, alive, not in a party, not on a call (rescue, camp, raid...). */
function wardable(g: Game, w: AgentState): boolean {
  return w.online && w.hp > 0 && w.task.ref === undefined && !g.sim.parties.partyOf(w.id);
}

/** The nearest live monster going for the ward (or the helper) close to the ward. */
function foeOf(g: Game, w: AgentState, self: string): Monster | null {
  let best: Monster | null = null;
  let bd = FOE_RANGE;
  for (const m of g.monsters) {
    if (m.dead || m.boss || (m.target !== w.id && m.target !== self)) continue;
    const d = dist(w.x, w.y, m.x, m.y);
    if (d < bd) (bd = d), (best = m);
  }
  return best;
}

/** The nearest able helper for a ward, no rival of theirs, strong enough, within range. */
function helperFor(g: Game, w: AgentState, minLevel: number, range: number): AgentState | null {
  let best: AgentState | null = null;
  let bd = range;
  for (const a of g.sim.livePool()) {
    if (a === w || !a.online || a.hp <= 0 || !free(g, a)) continue;
    if (g.sim.combatLevel(a) < minLevel || affinity(a, w.id) <= RIVAL || affinity(w, a.id) <= RIVAL) continue;
    const st = g.sim.rt.get(a.id)!.stats;
    if (a.hp < st.maxHp * 0.6) continue;
    const d = dist(a.x, a.y, w.x, w.y);
    if (d < bd) (bd = d), (best = a);
  }
  return best;
}

function take(g: Game, a: AgentState, ref: string, time: number, target: Monster | null) {
  a.task = { kind: 'fight', ref, until: g.now + time };
  const art = g.sim.rt.get(a.id)!;
  art.target = target;
  art.node = null;
  art.path = [];
  art.think = 2;
}

function release(a: AgentState) {
  a.task.ref = undefined;
  a.task.until = 0;
}

/** Hook from huntersTick (every update): runs its own once-a-second clock. */
export function alliesTick(g: Game, dt: number) {
  const rt = alliesRuntime(g);
  rt.tick -= dt;
  if (rt.tick > 0) return;
  rt.tick = 1;
  if (rt.aids.size) keepAiding(g, rt);
  if (rt.escorts.size) keepEscorting(g, rt);
  if (g.sim.isQuiet || g.delve) return;
  rt.scanAid -= 1;
  rt.scanEscort -= 1;
  if (g.now >= rt.nextAidAt && rt.scanAid <= 0) {
    rt.scanAid = AID_SCAN;
    scanAid(g, rt);
  }
  if (g.now >= rt.nextEscortAt && rt.scanEscort <= 0) {
    rt.scanEscort = ESCORT_SCAN;
    scanEscort(g, rt);
  }
}

// ---------------------------------------------------------------- mutual aid

function scanAid(g: Game, rt: AlliesRuntime) {
  // someone losing a fight out in the wilds (lowest health share first)
  let ward: AgentState | null = null;
  let foe: Monster | null = null;
  let worst = AID_HP;
  for (const w of g.sim.livePool()) {
    if (w.task.kind !== 'fight' || !wardable(g, w)) continue;
    const art = g.sim.rt.get(w.id);
    const m = art?.target;
    if (!art || !m || m.dead || m.boss || m.target !== w.id) continue;
    const share = w.hp / art.stats.maxHp;
    if (share >= worst || g.world.zoneAt(w.x, w.y) === 0) continue;
    worst = share;
    ward = w;
    foe = m;
  }
  if (!ward || !foe) return;
  const h = helperFor(g, ward, foe.level - 3, AID_RANGE);
  if (!h) return;
  const will = (AID[h.personality] ?? 0.3) + Math.max(0, affinity(h, ward.id)) / 100;
  if (!g.sim.r.chance(Math.min(0.95, will))) {
    rt.nextAidAt = g.now + AID_RETRY;
    return;
  }
  rt.nextAidAt = g.now + AID_GAP;
  take(g, h, AID_REF, AID_TIME, foe);
  rt.aids.set(h.id, { ward: ward.id, engaged: false, mob: foe.name, deaths: ward.deaths });
  say(g, h, ALLY_LINES.aid, { w: ward.name, mob: foe.name }, g.sim.r.range(0.3, 1.2));
}

/**
 * Road camps (roadcamps.ts): a monster went for someone sleeping by a roadside fire. The nearest able, willing helper
 * within `range` comes to their aid: the same aid as above (it stays on the camper's fight, and a won fight warms both).
 */
export function campAid(g: Game, ward: AgentState, foe: Monster, range = AID_RANGE): AgentState | null {
  if (g.sim.isQuiet || !ward.online) return null;
  const rt = alliesRuntime(g);
  const h = helperFor(g, ward, foe.level - 3, range);
  if (!h) return null;
  take(g, h, AID_REF, AID_TIME, foe);
  rt.aids.set(h.id, { ward: ward.id, engaged: false, mob: foe.name, deaths: ward.deaths });
  say(g, h, ALLY_LINES.aid, { w: ward.name, mob: foe.name }, g.sim.r.range(0.3, 1.2));
  return h;
}

function keepAiding(g: Game, rt: AlliesRuntime) {
  for (const [id, r] of rt.aids) {
    const a = g.sim.byId(id);
    if (!a || !a.online || a.task.ref !== AID_REF || a.task.kind !== 'fight') {
      rt.aids.delete(id);
      continue;
    }
    const w = g.sim.byId(r.ward);
    const art = g.sim.rt.get(id);
    if (!w || !art) {
      release(a);
      rt.aids.delete(id);
      continue;
    }
    if (!r.engaged && dist(a.x, a.y, w.x, w.y) < 6) r.engaged = true;
    // the ward fell (agentDie sends them to town), fled home or logged off
    const fell = w.deaths > r.deaths;
    if (!w.online || fell || g.world.zoneAt(w.x, w.y) === 0) {
      if (r.engaged && fell) say(g, a, ALLY_LINES.late, { w: w.name, mob: r.mob }, g.sim.r.range(1, 3));
      release(a);
      rt.aids.delete(id);
      continue;
    }
    art.think = 2; // stay on the ward's fight, not a random hunt
    const cur = art.target;
    if (cur && !cur.dead && (cur.target === w.id || cur.target === id)) continue;
    const next = foeOf(g, w, id);
    if (next) {
      art.target = next;
      continue;
    }
    if (r.engaged) {
      rt.helped++;
      adjustBond(a, w.id, BOND_AID);
      adjustBond(w, a.id, BOND_AIDED);
      const zone = ZONES[g.world.zoneAt(w.x, w.y)]?.name ?? 'the wilds';
      g.sim.recordDeed(a, `Came to ${w.name}'s aid in ${zone}.`);
      g.sim.recordDeed(w, `Was pulled out of a fight by ${a.name} in ${zone}.`);
      say(g, w, ALLY_LINES.thanks, { h: a.name, mob: r.mob }, g.sim.r.range(1, 2.5));
      if (g.sim.r.chance(0.5)) say(g, a, ALLY_LINES.clear, { w: w.name, mob: r.mob }, g.sim.r.range(3, 5));
    }
    release(a);
    rt.aids.delete(id);
  }
}

// ---------------------------------------------------------------- escorts

function scanEscort(g: Game, rt: AlliesRuntime) {
  // a newcomer setting out for ground above their level
  let ward: AgentState | null = null;
  let zone = 0;
  let gap = 2;
  for (const w of g.sim.livePool()) {
    if ((w.task.kind !== 'fight' && w.task.kind !== 'gather') || !wardable(g, w)) continue;
    const cl = g.sim.combatLevel(w);
    if (cl > ESCORT_MAX_LEVEL) continue;
    const art = g.sim.rt.get(w.id);
    if (!art || art.path.length < 12 || art.target) continue;
    const [ex, ey] = art.path[art.path.length - 1];
    const z = g.world.zoneAt(ex, ey);
    if (z === 0) continue;
    const over = g.world.dangerAt(ex, ey) - cl;
    if (over <= gap) continue;
    gap = over;
    ward = w;
    zone = z;
  }
  if (!ward) return;
  const h = helperFor(g, ward, g.sim.combatLevel(ward) + ESCORT_LEAD, ESCORT_RANGE);
  if (!h) return;
  const will = (ESCORT[h.personality] ?? 0.3) + Math.max(0, affinity(h, ward.id)) / 100;
  if (!g.sim.r.chance(Math.min(0.9, will))) {
    rt.nextEscortAt = g.now + ESCORT_RETRY;
    return;
  }
  rt.nextEscortAt = g.now + ESCORT_GAP;
  take(g, h, ESCORT_REF, ESCORT_TIME, null);
  // the ward's own chore lasts at least as long as the walk
  ward.task.until = Math.max(ward.task.until, g.now + ESCORT_TIME);
  const zn = ZONES[zone].name;
  rt.escorts.set(h.id, { ward: ward.id, zone: zn, repath: 0, since: g.now });
  say(g, h, ALLY_LINES.escort, { w: ward.name, zone: zn }, g.sim.r.range(0.5, 1.5));
  say(g, ward, ALLY_LINES.escortReply, { h: h.name }, g.sim.r.range(3, 5));
}

function keepEscorting(g: Game, rt: AlliesRuntime) {
  for (const [id, e] of rt.escorts) {
    const a = g.sim.byId(id);
    const art = g.sim.rt.get(id);
    if (!a || !art || !a.online || a.task.ref !== ESCORT_REF || a.task.kind !== 'fight') {
      rt.escorts.delete(id);
      continue;
    }
    const w = g.sim.byId(e.ward);
    const over = a.task.until - g.now <= 1.5;
    const off = !w || !w.online || (w.task.kind !== 'fight' && w.task.kind !== 'gather');
    if (off || over) {
      if (w && w.online && (over || g.now - e.since >= ESCORT_TIME / 3)) {
        rt.escorted++;
        adjustBond(a, w.id, BOND_ESCORT);
        adjustBond(w, a.id, BOND_ESCORT);
        g.sim.recordDeed(a, `Walked ${w.name} out into ${e.zone}.`);
        say(g, a, ALLY_LINES.escortDone, { w: w.name }, g.sim.r.range(0.5, 1.5));
      }
      release(a);
      rt.escorts.delete(id);
      continue;
    }
    art.think = 2; // no wandering off to their own hunt
    const cur = art.target;
    if (cur && !cur.dead && (cur.target === w.id || cur.target === id)) continue;
    const foe = foeOf(g, w, id);
    if (foe) {
      art.target = foe;
      continue;
    }
    art.target = null;
    // walk alongside: re-path toward the ward every couple of seconds while they are apart
    e.repath -= 1;
    if (dist(a.x, a.y, w.x, w.y) > STICK && e.repath <= 0) {
      e.repath = 2;
      g.sim.walk(a, Math.floor(w.x), Math.floor(w.y));
    }
  }
}
