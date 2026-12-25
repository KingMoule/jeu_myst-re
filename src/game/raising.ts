import { CALL_REST, RAISE_EVERY, RAISE_GOLD, RAISE_LEN, ROPES_MAX, crewSize, seasonWorkDef } from '../data/seasonwork';
import { seasonLine } from '../data/seasonworktext';
import { hash2 } from '../core/rng';
import { dist } from '../core/util';
import { actorOf, charOf, refOf } from './actor';
import { Prio } from './chatdirector';
import { isDelveAlly } from './delveallies';
import type { Game } from './game';
import { free } from './hunters';
import { nextDusk } from './realm/duskcrew';
import { townOf } from './realm/town';
import { HEAVE_BACK, ROPE_HANDS, layRopes, townRopes, type HaulSpot } from './ropes';
import { seasonOn, seasonSave, type SeasonRaise, type SeasonWorkSave } from './seasonsave';
import { endRaising } from './seasonwork';
import type { AgentState, AgentTask } from './state';
import { residentsTown } from './townkit';
import { startTrip } from './travel';
import type { GatherNode } from './world';
import type { GameWorld } from './worldlike';
import { atSeasonSite, nearSeasonWork, seasonSite } from './worksite';

/**
 * The crew of the season's work (docs/design/works2.md 3.4): when a raising is due or called, who walks over, the ropes, the end. Realm: a
 * raising begins at Dusk (realm/duskcrew.ts) and `callCrew` only puts a name down. No die (`hash2` alone).
 *
 * A raising never waits for its crew: it ends by the clock, and only who is there then is counted. What each of them was at is kept in
 * memory alone (`Member`), so a game loaded in the middle of one sends them to a new task instead of the old.
 */

/** `a.task.ref` of an adventurer who is of the crew (task kind 'idle', as GATHER_REF). */
export const RAISE_REF = 'raising';

/** Why a crew cannot be called (words: data/seasonworktext.ts SEASON_REFUSED). `range`: not by the work; `down`: their name is down already. */
export type CallWhy = 'none' | 'range' | 'raising' | 'rest' | 'empty' | 'down';
/** `wait`: seconds until the crew has rested (`rest`); realm, when `ok` or `down`: until the Dusk (duskcrew.ts `nextDusk`). */
export interface CanCall {
  ok: boolean;
  why: CallWhy | null;
  wait: number;
}

/** The raising that is on now, or null. */
export function raising(g: Game): SeasonRaise | null {
  const r = seasonSave(g)?.raise;
  return r && g.now >= r.at && g.now < r.until ? r : null;
}

/**
 * A raising begins now, at `at` until `until`, with the adventurers `crew` (ids): the chest is spent, the next one is due RAISE_EVERY later, and
 * the names that were down hold the first ropes. The caller has asked whether it may be held.
 */
export function beginRaising(g: Game, crew: string[], at: number, until: number): void {
  const w = seasonSave(g);
  if (!w) return;
  w.raise = { at, until, crew, ropes: (w.called ?? []).slice(0, ROPES_MAX) };
  delete w.called;
  w.chest = 0;
  w.lastRaise = at;
  w.next = at + RAISE_EVERY;
  g.emit('works', 'season');
}

/** Is there something to hold a raising for: gold in the chest, or a stage that waits? */
export const worthRaising = (w: SeasonWorkSave): boolean => w.chest >= RAISE_GOLD || w.ready > w.raised;

/** Until when the crew rests after a raising: an hour, but for a second stage that was ready with the first they come as soon as it is due (seasonwork.ts `endRaising`). */
export const restsUntil = (w: SeasonWorkSave): number => (w.lastRaise > 0 ? Math.min(w.lastRaise + CALL_REST, w.next) : 0);

// ------------------------------------------------------------------------------------------------ the haul: a beat all keep (sim and both views)
/** The crew gathers this long before the first heave. */
export const SETTLE = 25;
/** One heave, in seconds. */
export const HEAVE = 2.6;
/** The last heaves are the longest. */
const LAST_HEAVES = 12;
/** This near the work, one of the crew counts as there. */
export const CREW_NEAR = 6;

/** Which heave it is at `now` (below 0: they still gather). */
export const heaveNo = (r: SeasonRaise, now: number): number => Math.floor((now - r.at - SETTLE) / HEAVE);
/** How far the rope is hauled at `now`, 0 (slack) to 1: back with their weight, a breath, then forward again. */
export function heave(r: SeasonRaise, now: number): number {
  const t = (now - r.at - SETTLE) / HEAVE;
  if (t < 0 || now >= r.until) return 0;
  const k = t - Math.floor(t);
  const s = k < 0.4 ? k / 0.4 : k < 0.5 ? 1 : (1 - k) / 0.5;
  return s * s * (3 - 2 * s);
}
/** How far back from their place the rope has a hand at `now`, in tiles. */
export const tug = (r: SeasonRaise, now: number): number => heave(r, now) * HEAVE_BACK * (r.until - now < LAST_HEAVES ? 1 : 0.8);
/** How high the course has come, 0 to 1: a little with each heave, held between two. */
export function hoisted(r: SeasonRaise, now: number): number {
  const all = Math.max(1, Math.floor((r.until - r.at - SETTLE) / HEAVE));
  const t = (now - r.at - SETTLE) / HEAVE;
  if (t <= 0) return 0;
  const n = Math.floor(t);
  return Math.min(1, (n + Math.min(1, (t - n) / 0.4)) / all);
}

const SPOTS = new WeakMap<GameWorld, readonly HaulSpot[]>();

/** The places on the ropes about the site, in the order they are taken. Empty while there is no site. */
export function haulSpots(g: Game): readonly HaulSpot[] {
  const at = seasonSite(g);
  if (!at) return [];
  let l = SPOTS.get(g.world);
  if (l) return l;
  // (the realm's are read off the town's plan: a page that has just arrived may not have that ground yet)
  const town = residentsTown(g);
  if (town) l = townRopes(townOf(town.plan.hub)!).map((s) => ({ ...s, x: town.x + s.x, y: town.y + s.y }));
  else l = layRopes(at.x, at.y, (x, y) => g.world.walkable(x, y));
  SPOTS.set(g.world, l);
  return l;
}
/** The place of the `i`-th of the crew: on the realm the first ones are the residents'. */
export function crewSpot(g: Game, i: number): HaulSpot | undefined {
  const spots = haulSpots(g);
  const from = g.chunked ? ROPE_HANDS.length : 0;
  return spots.length > from ? spots[from + (i % (spots.length - from))] : undefined;
}

/** Is `a` of the crew of the raising that is on? (A realm's page is told the crew, and no task's ref.) */
export const onCrew = (g: Game, a: AgentState): boolean => a.task.ref === RAISE_REF || (g.chunked && !!raising(g)?.crew.includes(a.id));

/** This far from the site at most, a player whose rope it is still holds it. */
const HOLD_RANGE = 6;
/** Realm: does another player (`ref`, standing at x, y) hold a rope now? */
export function holdsRope(g: Game, r: SeasonRaise, ref: string, x: number, y: number): boolean {
  const at = seasonSite(g);
  return !!at && r.ropes.includes(ref) && dist(x, y, at.x + 0.5, at.y + 0.5) < HOLD_RANGE;
}

/** Realm's page: a body of the crew that stands at (x, y) by its place, hauling with the others. The server only tells where they stand: the beat is the page's own. Null: not of the crew, or not there. */
export function hauled(g: Game, r: SeasonRaise, id: string, x: number, y: number): HaulSpot | null {
  const i = r.crew.indexOf(id);
  const s = i < 0 ? undefined : crewSpot(g, i);
  return s && dist(x, y, s.x, s.y) < 0.3 ? s : null;
}

// ------------------------------------------------------------------------------------------------ who comes
/** One of the crew, in memory only. */
interface Member {
  /** What they were at, and where. */
  was?: { task: AgentTask; node: GatherNode | null; at: number; x: number; y: number };
  /** Standing at their place (x, y), last moved at `t`; the way they face (kept as a path, as the views read it). */
  there: boolean;
  x: number;
  y: number;
  t: number;
  face: [number, number][];
  /** Walks that found no way; too many and they are let go. */
  lost: number;
  /** When they turn back to their own affairs (once the raising is over). */
  leave: number;
}
const CREWS = new WeakMap<Game, Map<string, Member>>();
function crewOf(g: Game): Map<string, Member> {
  let m = CREWS.get(g);
  if (!m) CREWS.set(g, (m = new Map()));
  return m;
}
/** Hands still wanted when few were free at the call, by raising: who ends a task near by in the first half of it comes too. */
const WANTED = new WeakMap<SeasonRaise, number>();
const LATE_RANGE = 45;
const GAVE_UP = 4;
const idNo = (a: AgentState): number => Number(a.id.slice(1)) || 0;

function join(g: Game, a: AgentState, was?: Member['was']): Member {
  const m: Member = { was, there: false, x: a.x, y: a.y, t: g.now, face: [], lost: 0, leave: 0 };
  crewOf(g).set(a.id, m);
  return m;
}

/** Sends `a` to their place on a rope. False: no way there. */
function toRope(g: Game, a: AgentState, spot: HaulSpot): boolean {
  return g.sim.walk(a, Math.floor(spot.x), Math.floor(spot.y));
}
const crewTask = (r: SeasonRaise): AgentTask => ({ kind: 'idle', ref: RAISE_REF, until: r.until + 30 });

/** Calls up to `n` of the nearest who are free, each from where they stand. Their ids. */
function muster(g: Game, n: number, until: number): string[] {
  const at = seasonSite(g);
  const spots = haulSpots(g);
  if (!at || !spots.length) return [];
  const hunted = new Set<string>();
  for (const m of g.monsters) if (!m.dead && m.target) hunted.add(m.target);
  const near = g.sim
    .livePool()
    .filter((a) => a.online && a.hp > 0 && free(g, a) && !g.sim.rt.get(a.id)!.target && !hunted.has(a.id) && !isDelveAlly(g, a.id))
    .map((a) => ({ a, d: dist(a.x, a.y, at.x + 0.5, at.y + 0.5) }))
    .sort((p, q) => p.d - q.d || idNo(p.a) - idNo(q.a));
  const ids: string[] = [];
  const members = crewOf(g);
  members.clear();
  let tries = n * 3;
  for (const { a } of near) {
    if (ids.length >= n || tries-- <= 0) break;
    const rt = g.sim.rt.get(a.id)!;
    const was = { task: a.task, node: rt.node, at: g.now, x: a.x, y: a.y };
    const spot = spots[ids.length % spots.length];
    if (!toRope(g, a, spot)) continue;
    rt.node = null;
    a.task = { kind: 'idle', ref: RAISE_REF, until: until + 30 };
    join(g, a, was);
    startTrip(g, a, `Off to raise the ${seasonWorkDef(seasonSave(g)!.idx).name}`, spot.x, spot.y, until);
    ids.push(a.id);
  }
  return ids;
}

/** Solo: the crew comes now. */
function hold(g: Game, w: SeasonWorkSave): void {
  const until = g.now + RAISE_LEN;
  const n = crewSize(w.chest);
  beginRaising(g, muster(g, n, until), g.now, until);
  if (w.raise) WANTED.set(w.raise, n);
}

/** Back to what they were at, for as long as it still had to run; to something new if that is over. */
function release(g: Game, a: AgentState): void {
  const members = crewOf(g);
  const was = members.get(a.id)?.was;
  members.delete(a.id);
  const rt = g.sim.rt.get(a.id);
  if (rt) rt.path = [];
  a.task = { kind: 'idle', until: 0 };
  const left = was ? was.task.until - was.at : 0;
  if (!was || !rt || left < 20) return;
  const task: AgentTask = { ...was.task, until: g.now + left };
  const node = was.node && was.node.charges > 0 ? was.node : null;
  const to = node ? g.world.approachTile(node.x, node.y, a.x, a.y) : ([Math.floor(was.x), Math.floor(was.y)] as [number, number]);
  if (to && g.sim.walk(a, to[0], to[1])) {
    if (node) (rt.node = node), (rt.timer = 0);
  } else {
    // (no way back there: the same trade, at a place of their choosing)
    delete task.tx;
    delete task.ty;
  }
  a.task = task;
}

// ------------------------------------------------------------------------------------------------ the player's part
/** May the acting player call the crew (realm: put their name down) now? Read by the window each time it is drawn. */
export function canCall(g: Game): CanCall {
  const no = (why: CallWhy, wait = 0): CanCall => ({ ok: false, why, wait });
  const w = seasonSave(g);
  if (!w) return no('none');
  if (!nearSeasonWork(g)) return no('range');
  if (w.raise) return no('raising');
  if (w.called?.includes(refOf(g))) return no('down', nextDusk(g));
  const rest = restsUntil(w) - g.now;
  if (rest > 0) return no('rest', rest);
  if (!worthRaising(w)) return no('empty');
  return { ok: true, why: null, wait: g.chunked ? nextDusk(g) : 0 };
}

/** Op: solo, the crew comes now; realm, their name is down for the next Dusk. 'ok', or a `CallWhy`. */
export function callCrew(g: Game): 'ok' | CallWhy {
  const can = canCall(g);
  if (!can.ok) return can.why ?? 'none';
  const w = seasonSave(g)!;
  if (g.chunked) {
    const called = (w.called ??= []);
    if (called.length < ROPES_MAX) called.push(refOf(g));
    g.emit('works', 'season');
  } else hold(g, w);
  return 'ok';
}

const ROPE_ENDS: readonly (readonly [number, number])[] = [[0, 3], [1, 3], [-1, 3], [0, 2]];
/** Op: the acting player takes a rope (within SITE_RANGE of the site, once a raising). 'ok', or a code of SEASON_REFUSED. */
export function takeRope(g: Game): 'ok' | 'none' | 'range' | 'had' | 'full' {
  const r = raising(g);
  if (!r) return 'none';
  if (!atSeasonSite(g)) return 'range';
  const me = refOf(g);
  if (r.ropes.includes(me)) return 'had';
  if (r.ropes.length >= ROPES_MAX) return 'full';
  r.ropes.push(me);
  // (one who came by a click stands in the work itself: the loose end is before it)
  const at = seasonSite(g)!;
  if (dist(g.p.x, g.p.y, at.x + 0.5, at.y + 0.5) < 1.6)
    for (const [dx, dy] of ROPE_ENDS) if (g.world.walkable(at.x + dx, at.y + dy) && g.walkTo(at.x + dx, at.y + dy)) break;
  g.emit('sfx', 'pull');
  g.emit('works', 'season');
  return 'ok';
}

/** Hook of game.ts as the acting player arrives at the site they clicked: true when that took a rope, else the Yard's window opens. */
export const ropeOnArrival = (g: Game): boolean => takeRope(g) === 'ok';

// ------------------------------------------------------------------------------------------------ the end
/** Those of the crew who are there, in the crew's order. */
export function crewThere(g: Game, r: SeasonRaise): AgentState[] {
  const at = seasonSite(g);
  const out: AgentState[] = [];
  if (at)
    for (const id of r.crew) {
      const a = g.sim.byId(id);
      if (a?.online && a.hp > 0 && a.task.ref === RAISE_REF && dist(a.x, a.y, at.x + 0.5, at.y + 0.5) <= CREW_NEAR) out.push(a);
    }
  return out;
}

/** The course goes up: who was there is written down and has a word to say, then the rules' part (seasonwork.ts `endRaising`). */
function finish(g: Game, w: SeasonWorkSave, there: AgentState[]): void {
  const r = w.raise!;
  const work = seasonWorkDef(w.idx).name;
  const crown = w.ready === 3 && w.raised === 2;
  const first = r.ropes.map((ref) => actorOf(g, ref)).find((pa) => pa);
  const helper = first && charOf(g, first).name;
  const by = w.by;
  r.crew = there.map((a) => a.id);
  for (const a of there) g.sim.recordDeed(a, crown ? `Raised the crown of the ${work} with ${there.length - 1} others.` : `Hauled on the ropes of the ${work}.`);
  for (const [id, m] of crewOf(g)) m.leave = g.now + 3 + 6 * hash2(Number(id.slice(1)) || 0, Math.floor(r.at), 7177);
  endRaising(g);
  // two or three of them speak, each a line of their own, a few seconds apart
  const pick = Math.floor(r.at);
  let k = 0;
  const say = (text: string) => {
    const a = there[k];
    if (a && g.sim.director.allow(a, Prio.Rare, true)) g.sim.queueLine(a.name, text, 0.5 + 4 * k);
    k++;
  };
  if (crown && by) say(seasonLine('crowned', pick, { work, player: by }));
  if (there.length > 1) say(seasonLine('crew', pick + 1, { n: there.length, work }));
  if (helper) say(seasonLine('beside', pick + 2, { player: helper, work }));
}

/** In the players' absence: who would have come, by a hash. */
function absentCrew(g: Game, n: number): AgentState[] {
  const salt = Math.floor(g.now);
  return g.sim
    .online()
    .filter((a) => a.hp > 0)
    .map((a) => ({ a, h: hash2(idNo(a), salt, 7177) }))
    .sort((p, q) => p.h - q.h || idNo(p.a) - idNo(q.a))
    .slice(0, n)
    .map((x) => x.a);
}

/**
 * Hook of Sim.boardTick (every 5 s, solo and realm) and of `catchUp`'s coarse step (`absent`), just after `seasonWorkTick`. Solo: a raising that is
 * due begins, and the end is told; absent: due and ended at once. Realm: only the end is here. One that is due with nothing to raise
 * is let go: the next is RAISE_EVERY later.
 */
export function raisingTick(g: Game, absent: boolean): void {
  if (!seasonOn(g)) return;
  const w = seasonSave(g);
  if (!w) return;
  if (w.raise) {
    if (g.now >= w.raise.until) finish(g, w, absent ? w.raise.crew.flatMap((id) => g.sim.byId(id) ?? []).filter((a) => a.online) : crewThere(g, w.raise));
    return;
  }
  if (g.chunked || g.now < w.next) return;
  if (!worthRaising(w)) w.next = g.now + RAISE_EVERY;
  else if (absent) {
    const crew = absentCrew(g, crewSize(w.chest));
    beginRaising(g, crew.map((a) => a.id), g.now, g.now);
    finish(g, w, crew);
  } else hold(g, w);
}

// ------------------------------------------------------------------------------------------------ one of them
/** Hook of Sim.chooseTask: true when `a` was given the task of the crew (`RAISE_REF`): one of them who fell, or was away, comes back to it; another near by, while hands are wanted. No die. */
export function raisingCall(g: Game, a: AgentState): boolean {
  const r = raising(g);
  if (!r || g.sim.isAway) return false;
  if (!r.crew.includes(a.id)) {
    const at = seasonSite(g);
    if (r.crew.length >= (WANTED.get(r) ?? 0) || g.now > (r.at + r.until) / 2 || !at || dist(a.x, a.y, at.x + 0.5, at.y + 0.5) > LATE_RANGE) return false;
    if (!free(g, { ...a, task: { kind: 'idle', until: 0 } }) || isDelveAlly(g, a.id)) return false;
    r.crew.push(a.id);
    crewOf(g).delete(a.id);
  }
  const m = crewOf(g).get(a.id) ?? join(g, a);
  if (m.lost >= GAVE_UP) return false;
  m.there = false;
  a.task = crewTask(r);
  return true;
}

/** Hook of Sim.updateAgent for an 'idle' task whose ref is RAISE_REF: walk to their place, haul in time, and go back to their affairs when it is over. */
export function raisingAct(g: Game, a: AgentState): void {
  const rt = g.sim.rt.get(a.id);
  const r = seasonSave(g)?.raise;
  let m = crewOf(g).get(a.id);
  if (!r) {
    // it is up: they look at it a moment
    if (!m || !rt || !m.there || g.now >= m.leave) return release(g, a);
    rt.path = m.face;
    a.x = m.x;
    a.y = m.y;
    return;
  }
  const i = r.crew.indexOf(a.id);
  const spot = crewSpot(g, i);
  if (!rt || i < 0 || !spot) return release(g, a);
  m ??= join(g, a);
  if (m.there && dist(a.x, a.y, m.x, m.y) > 2) m.there = false; // (they were put elsewhere: a death, a log-in)
  if (!m.there) {
    if (rt.path.length) return;
    if (dist(a.x, a.y, spot.x, spot.y) > 1.1) {
      if (rt.think > 0) return;
      rt.think = 3;
      if (toRope(g, a, spot)) return;
      if (++m.lost >= GAVE_UP) release(g, a), join(g, a).lost = GAVE_UP;
      return;
    }
    const at = seasonSite(g)!;
    m.there = true;
    m.x = a.x;
    m.y = a.y;
    m.t = g.now;
    m.face = [[at.x, at.y]];
  }
  // the last steps to the rope itself, then with the others: all of them on one beat
  const d = dist(m.x, m.y, spot.x, spot.y);
  const step = Math.min(1, (1.6 * Math.max(0, g.now - m.t)) / Math.max(d, 1e-6));
  m.x += (spot.x - m.x) * step;
  m.y += (spot.y - m.y) * step;
  m.t = g.now;
  const pull = tug(r, g.now);
  a.x = m.x + spot.dx * pull;
  a.y = m.y + spot.dy * pull;
  rt.path = m.face;
}
