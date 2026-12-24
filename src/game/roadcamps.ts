import type { GameWorld } from './worldlike';
import { RNG, hash2 } from '../core/rng';
import { dist } from '../core/util';
import { MAT } from '../data/items';
import { ZONES } from '../data/monsters';
import { OUTPOST_NAME, OUTPOST_SHORT } from '../data/outpost';
import { CAMP_COLOR, CAMP_DOING, CAMP_LINES, CAMP_MEAL_NOTE, CAMP_REST_NOTE, CROFT_ROAD, ROAD_NAME, STOCKADE_ROAD } from '../data/roadcamps';
import { DAY_CYCLE_MS, dayPhase } from '../render/daylight';
import { campAid } from './allies';
import { TALE_AFTER, TALE_RANGE, TRADE_AFTER, campTale, campTrade, followRumour, type Tale } from './camptales';
import { RIVAL, adjustBond, affinity } from './bonds';
import { isPlayerRef, refOf } from './actor';
import type { Game, Monster } from './game';
import { addMat, canAddMat } from './inventory';
import { OUTPOST_REF, STAY_LEVEL, outpostCentre, outpostRoute, outpostRuntime } from './outpost';
import type { AgentState } from './state';
import { TRAVEL_REF, travelRuntime } from './travel';
import { stallStop } from './croftguests';
// TODO(R1.3): road camp sites read solo World arrays (tiles, zone, decor); the big world places them per chunk
import { MAP_H, MAP_W, T, TOWN_R, TOWN_X, TOWN_Y, type World, soloMap } from './world';

/**
 * Adventurers × map 2: the roads between the settlements come alive.
 * - Road camps: when dusk falls (the wall-clock day of render/daylight.ts, read through Game.wallClock), some
 *   adventurers walking a long road (the stockade road out or home, a trip to a far zone) or a party out hunting stop
 *   at a campsite beside the road for the night: a small fire, bedrolls, 2-4 of them sitting or lying around it. Others
 *   walking by may join a fire already burning. At dawn they put it out and walk on, leaving a cold ring for a while.
 *   Campsites are deterministic spots beside the roads (campSites), off the road on open ground, clear of monster
 *   camps, places, settlements and haunts.
 * - The player: resting by a lit camp's fire heals faster (weaker than the stockade's watchfire); campers who know the
 *   player greet them, and one may share a cooked meal from their own bag (a transfer, nothing is made).
 * - Night raids: now and then a monster homed near a fire goes for a camper; the camp wakes and fights it off, and
 *   someone close by comes to their aid (allies.ts). A player who fights beside them is thanked.
 * - Walking groups: friends or guildmates idling near an adventurer who sets off down the stockade road (or who heads
 *   home from it) sometimes go along; they walk the road as a loose column and part at the gate.
 * - Lines only on real events (rate-limited realm-wide); offline, camps are counted coarsely with their bonds and deeds.
 *
 * Saved: nothing new. Campers carry task.ref ROADCAMP_REF (released on load); camps, groups and cold rings are runtime.
 */

export const ROADCAMP_REF = 'roadcamp';
/** Day phases (render/daylight.ts dayPhase): camps are pitched from dusk until late in the night and broken at dawn. */
export const PITCH_FROM = 0.6;
export const PITCH_UNTIL = 0.85;
export const DAWN = 0.94;
/** At most this many around one fire. */
export const CAMP_MAX = 4;
/** Campsites stand at least this far (tiles) apart. */
export const SITE_SPACING = 14;
/** A walker this close (tiles) to a free campsite, or to a lit camp with room, may stop there for the night. */
export const SITE_RANGE = 10;
/**
 * Chances: a walker stops for the night (once a night each) with companions, alone, a hunting party, or joins a lit
 * fire; friends go along with someone setting off down the stockade road; a monster goes for a camp when its turn comes;
 * a visitor leaving the croft at dusk camps by its lane (croftlane.ts).
 */
export const CHANCE = { group: 0.6, solo: 0.3, party: 0.35, join: 0.6, walk: 0.45, raid: 0.35, croft: 0.55 };
/** Walkers stop only with at least this many steps still to go. */
const PITCH_MIN_PATH = 10;
/** Out of combat this close to a lit camp's fire the player heals this many times faster (the watchfire: 2). */
export const CAMP_REST_RANGE = 2.2;
export const CAMP_REST_MUL = 1.5;
/** Campers greet a player they know who walks up this close. */
export const GREET_RANGE = 6;
/** How warm a camper must be toward the player to greet them by name. */
export const GREET_WARM = 8;
/** Seconds resting at a fire before someone may share a meal (once per camp). */
export const MEAL_AFTER = 5;
/** A cold fire ring stays this long (world seconds) after the camp is struck. */
export const COLD_FOR = 600;
/** Night raids: monsters whose home is this close (tiles) to a lit fire may go for it. */
export const RAID_RANGE = 11;
/**
 * Adventurers × map 7: the croft camp lies among the wood's thick haunts near town (three times the monster homes of
 * the other sites within RAID_RANGE), so only monsters homed this close come for its fire (the site itself stays put).
 */
export const CROFT_RAID_RANGE = 7;
export const RAID_FIRST: [number, number] = [40, 160];
export const RAID_GAP: [number, number] = [150, 320];
/** Someone this close to a camp under attack may come to the campers' aid. */
export const HELP_RANGE = 22;
/** Bonds: a night out together, a fire held together, a player who helped hold it, a shared meal. */
export const BOND_CAMP = 2;
export const BOND_HELD = 1;
export const BOND_PLAYER_HELP = 4;
export const BOND_MEAL = 2;
/** Seconds before the later campers lie down to sleep (the first keeps watch). */
export const SETTLE = 40;
/** Walking groups on the stockade road: companions at most, how near they stand. */
export const GROUP_MAX = 2;
const GROUP_RANGE = 10;
const GROUP_HOME_RANGE = 18;
/** A walk that lasts longer than this (seconds) is no group any more. */
const GROUP_MAX_TIME = 900;
export const BOND_ROAD = 2;
/** Realm-wide pause between two camp lines (seconds); greetings, meals and raids answer the moment. */
const CHAT_GAP = 45;
const SCAN = 3;
/** Offline: one camp counted per this many world seconds (the nights folded in), with its bonds and deeds. */
export const COARSE_CAMP_EVERY = 1500;

/** Bedroll spots around the fire (tiles from its centre): west and east sit up, the two behind lie down. */
export const SEATS: [number, number][] = [
  [-1.05, 0.12],
  [1.05, 0.12],
  [-0.62, -0.82],
  [0.66, -0.82],
];

// ------------------------------------------------------------------ campsites

export interface CampSite {
  /** The fire's tile. */
  x: number;
  y: number;
  zone: number;
  /** What adventurers call the road it lies beside ("the fen road"). */
  road: string;
}

const SITES = new WeakMap<GameWorld, CampSite[]>();

/**
 * The campsites of a world: beside a road (two to four steps off it), on open wild ground (the fire's 3x3 is
 * walkable, off the road, the bridges and the ice), at least SITE_SPACING apart, and clear of the town, the stockade,
 * the croft, the stations, monster camps, haunts (other zones' further still), nodes, warrens, places and landmarks.
 * Deterministic (a hash of the tile and the seed ranks them); built once per world.
 */
export function campSites(gw: GameWorld): CampSite[] {
  const w = soloMap(gw);
  if (!w) return [];
  let s = SITES.get(gw);
  if (!s) SITES.set(gw, (s = findSites(w)));
  return s;
}

function findSites(w: World): CampSite[] {
  const cand: { x: number; y: number; z: number; s: number; st: boolean }[] = [];
  // tiles within 4 steps of a road (1), and of the stockade's road (2): it comes first, most long walks are on it
  // (the croft lane, world gen step 23, and the later outposts' road, step 26, are left out: the realm's other campsites
  // stay where they were before them)
  const near = new Uint8Array(MAP_W * MAP_H);
  const mark = (x: number, y: number, v: number) => {
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) if (w.inBounds(x + dx, y + dy)) near[w.idx(x + dx, y + dy)] |= v;
  };
  const lane = new Set([...w.croftLane, ...(w.outpostRoads ?? [])]);
  for (let i = 0; i < w.tiles.length; i++) if ((w.tiles[i] === T.ROAD || w.tiles[i] === T.BRIDGE) && !lane.has(i)) mark(i % MAP_W, (i / MAP_W) | 0, 1);
  for (const [x, y] of outpostRoute(w)?.path ?? []) mark(x, y, 2);
  for (let y = 6; y < MAP_H - 6; y++)
    for (let x = 6; x < MAP_W - 6; x++) {
      const i = w.idx(x, y);
      const z = w.zone[i];
      if (z < 1 || !(near[i] & 1) || !w.reach[i] || Math.hypot(x - TOWN_X, y - TOWN_Y) < TOWN_R + 9 || !openGround(w, x, y)) continue;
      const st = (near[i] & 2) !== 0;
      if (near[i] & 1) cand.push({ x, y, z, st, s: hash2(x, y, (w.seed ^ 0x3ca7f1) >>> 0) + (st ? 1 : 0) });
    }
  cand.sort((a, b) => b.s - a.s || a.y - b.y || a.x - b.x);
  const decor = decorMap(w);
  const out: CampSite[] = [];
  for (const c of cand) {
    const { x, y, z } = c;
    if (out.some((o) => Math.hypot(o.x - x, o.y - y) < SITE_SPACING)) continue;
    if (!siteClear(w, decor, x, y, z, 6)) continue;
    out.push({ x, y, zone: z, road: c.st ? STOCKADE_ROAD : ROAD_NAME[z] ?? 'the road' });
    if (out.length >= 48) break;
  }
  const croft = croftSite(w, decor, out);
  if (croft) out.push(croft);
  return out;
}

/** The fire's 3x3 is open wild ground: walkable, off the road, the bridges and the ice. */
function openGround(w: World, x: number, y: number): boolean {
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const j = w.idx(x + dx, y + dy);
      const t = w.tiles[j];
      if (!w.walkable(x + dx, y + dy) || w.zone[j] === 0 || t === T.ROAD || t === T.BRIDGE || t === T.ICE) return false;
    }
  return true;
}

function decorMap(w: World): Map<number, string> {
  const decor = new Map<number, string>();
  for (const d of w.decor) decor.set(w.idx(d.x, d.y), d.kind);
  return decor;
}

/**
 * Is (x, y) clear for a campsite: nothing standing on the fire's row or the one behind it (the bedrolls), no landmark
 * close by, clear of nodes, haunts, warrens, monster camps, places, ruins and the settlements (`homeM` tiles round the
 * croft, 6 round the rest).
 */
function siteClear(w: World, decor: Map<number, string>, x: number, y: number, z: number, homeM: number, hauntM = 5): boolean {
  const cheb = (ax: number, ay: number, bx: number, by: number) => Math.max(Math.abs(ax - bx), Math.abs(ay - by));
  const nearRect = (bx: number, by: number, bw: number, bh: number, m: number) => x >= bx - m && x < bx + bw + m && y >= by - m && y < by + bh + m;
  for (let dy = -3; dy <= 3; dy++)
    for (let dx = -3; dx <= 3; dx++) {
      const k = decor.get(w.idx(x + dx, y + dy));
      if (!k) continue;
      if ((Math.abs(dx) <= 1 && dy >= -1 && dy <= 0) || k === 'signpost' || k === 'menhir' || k === 'pillar' || k === 'stake' || k === 'watchfire') return false;
    }
  if (w.nodes.some((n) => cheb(n.x, n.y, x, y) <= 1)) return false;
  if (w.spawners.some((sp) => Math.hypot(sp.x - x, sp.y - y) < (w.zoneAt(sp.x, sp.y) === z ? hauntM : 10))) return false;
  if (w.warrens.some((wr) => cheb(wr.x, wr.y, x, y) <= 4)) return false;
  if (w.camps.some((cp) => Math.hypot(cp.x - x, cp.y - y) < 12)) return false;
  if (w.places.some((p) => Math.hypot(p.x - x, p.y - y) < 8)) return false;
  if ([...w.rings, ...w.ruins].some((p) => Math.hypot(p.x - x, p.y - y) < 7)) return false;
  if (w.stations.some((st) => st.id !== 'homestead' && nearRect(st.bx, st.by, st.w, st.h, 6))) return false;
  const o = w.outpost;
  if (o && nearRect(o.bx, o.by, o.w, o.h, 6)) return false;
  const cr = w.croft;
  return !(cr && nearRect(cr.bx, cr.by, cr.w, cr.h, homeM));
}

/** Tiles (Chebyshev) between the croft camp's fire and the croft lane, or the road by the croft. */
export const CROFT_SITE_NEAR: [number, number] = [2, 5];
/** The croft camp's fire stays this far (tiles) from the town's centre (the other campsites: TOWN_R + 9). */
const CROFT_SITE_TOWN = TOWN_R + 6;
/** The wood's haunts near town are thick: the croft camp keeps this far (tiles) from one (the other sites: 5). */
const CROFT_SITE_HAUNT = 3;
/** The road this close (tiles) to the croft's gate counts as the croft's stretch of it. */
const CROFT_STRETCH = 12;

/**
 * Adventurers × map 6: the croft camp, a campsite of its own by the croft lane (appended after the others, so their
 * indices stay put): open wild ground 2-5 tiles from the lane or from the road near the gate, closer to town than
 * the other sites may be, 3 tiles off the fence (6 off everything else), and SITE_SPACING/2 from the other sites.
 * The nearest to the gate wins. Null without a lane.
 */
function croftSite(w: World, decor: Map<number, string>, others: CampSite[]): CampSite | null {
  const c = w.croft;
  if (!c || !w.croftLane.length) return null;
  const way: [number, number][] = w.croftLane.map((i) => [i % MAP_W, (i / MAP_W) | 0]);
  for (let y = c.gy - CROFT_STRETCH; y <= c.gy + CROFT_STRETCH; y++)
    for (let x = c.gx - CROFT_STRETCH; x <= c.gx + CROFT_STRETCH; x++) {
      if (!w.inBounds(x, y) || w.zone[w.idx(x, y)] < 1) continue;
      const t = w.tiles[w.idx(x, y)];
      if ((t === T.ROAD || t === T.BRIDGE) && Math.hypot(x - c.gx, y - c.gy) <= CROFT_STRETCH) way.push([x, y]);
    }
  let best: CampSite | null = null;
  let bd = Infinity;
  const [n0, n1] = CROFT_SITE_NEAR;
  for (let y = c.gy - CROFT_STRETCH - n1; y <= c.gy + CROFT_STRETCH + n1; y++)
    for (let x = c.gx - CROFT_STRETCH - n1; x <= c.gx + CROFT_STRETCH + n1; x++) {
      if (x < 6 || y < 6 || x >= MAP_W - 6 || y >= MAP_H - 6) continue;
      const i = w.idx(x, y);
      const z = w.zone[i];
      if (z < 1 || !w.reach[i] || Math.hypot(x - TOWN_X, y - TOWN_Y) < CROFT_SITE_TOWN || !openGround(w, x, y)) continue;
      let dw = Infinity;
      for (const [wx, wy] of way) dw = Math.min(dw, Math.max(Math.abs(wx - x), Math.abs(wy - y)));
      if (dw < n0 || dw > n1) continue;
      const d = Math.hypot(x - c.gx, y - c.gy);
      if (d >= bd || others.some((o) => Math.hypot(o.x - x, o.y - y) < SITE_SPACING / 2)) continue;
      if (!siteClear(w, decor, x, y, z, 3, CROFT_SITE_HAUNT)) continue;
      best = { x, y, zone: z, road: CROFT_ROAD };
      bd = d;
    }
  return best;
}

/** Is it night enough for a camp to burn (from dusk to dawn) on the wall clock `ms`? */
export function campNight(ms: number): boolean {
  const p = dayPhase(ms);
  return p >= PITCH_FROM && p < DAWN;
}

/** Are camps being pitched now (dusk until late in the night)? */
export function pitchTime(ms: number): boolean {
  const p = dayPhase(ms);
  return p >= PITCH_FROM && p < PITCH_UNTIL;
}

/** Which night it is (changes once a day, at dusk). */
const nightIndex = (ms: number) => Math.floor((ms - PITCH_FROM * DAY_CYCLE_MS) / DAY_CYCLE_MS);

// ------------------------------------------------------------------ runtime

export interface RoadCamp {
  site: number;
  /** The fire's centre. */
  x: number;
  y: number;
  road: string;
  zone: number;
  /** Agent ids, in the order they came; seats by id. */
  members: string[];
  seats: Map<string, number>;
  since: number;
  /** World time the fire was lit (the first of them reached it), 0 before. */
  lit: number;
  /** Stockade walkers and the way they were walking (to walk on at dawn). */
  road2: Map<string, 'out' | 'home'>;
  greeted: boolean;
  rested: boolean;
  fed: boolean;
  /** Seconds the player has rested at this fire. */
  restT: number;
  raidAt: number;
  /** The monster that went for the camp, while it lasts; who stood up to it. */
  raid: Monster | null;
  lastFoe: Monster | null;
  fought: Set<string>;
  raids: number;
  /** Camp tales (camptales.ts): seconds the player has stood close to this fire, and whether a tale was told here. */
  nearT?: number;
  told?: boolean;
  /** The tale told aloud here (campers may follow it at dawn), and whether the fireside bargain was weighed. */
  tale?: Tale;
  traded?: boolean;
  /** Campfire barter (campbarter.ts): campers who have traded with the player at this fire. */
  bartered?: Set<string>;
  /** Quests (Game.act): world time before which resting here reports no new sit (at most one per 10 minutes). */
  satAt?: number;
}

interface Group {
  crew: string[];
  home: boolean;
  since: number;
  /** A companion's path set aside while they wait for the leader to get ahead. */
  hold: Map<string, [number, number][]>;
}

interface CampRuntime {
  r: RNG;
  tick: number;
  scan: number;
  nextChatAt: number;
  camps: RoadCamp[];
  /** Cold fire rings: site index -> when it was put out and when it goes. */
  cold: Map<number, { at: number; until: number }>;
  night: number;
  /** Walkers already weighed tonight. */
  asked: Set<string>;
  groups: Map<string, Group>;
  /** Road walks already looked at for a group (their path arrays). */
  seenWalk: WeakSet<object>;
  /** Counters (tests / curiosity). */
  pitched: number;
  joined: number;
  struck: number;
  raids: number;
  held: number;
  meals: number;
  greets: number;
  groupsFormed: number;
  groupsArrived: number;
  coarse: number;
  coarseCamps: number;
}

const RUNTIME = new WeakMap<Game, CampRuntime>();

export function campRuntime(g: Game): CampRuntime {
  let rt = RUNTIME.get(g);
  if (!rt) {
    rt = {
      r: new RNG((Math.floor(g.s.time) ^ 0x2c4a9f) >>> 0),
      tick: 0,
      scan: 0,
      nextChatAt: 0,
      camps: [],
      cold: new Map(),
      night: -1,
      asked: new Set(),
      groups: new Map(),
      seenWalk: new WeakSet(),
      pitched: 0,
      joined: 0,
      struck: 0,
      raids: 0,
      held: 0,
      meals: 0,
      greets: 0,
      groupsFormed: 0,
      groupsArrived: 0,
      coarse: 0,
      coarseCamps: 0,
    };
    RUNTIME.set(g, rt);
    // a save made mid-camp comes back without its fire: the campers go about their day
    for (const a of g.s.agents) if (a.task.ref === ROADCAMP_REF) a.task = { kind: 'idle', until: 0 };
  }
  return rt;
}

/** The camps burning (or being pitched) right now. */
export function roadCamps(g: Game): readonly RoadCamp[] {
  return RUNTIME.get(g)?.camps ?? [];
}

/** Cold fire rings left at dawn: [site, put out at, gone at]. */
export function coldRings(g: Game): { site: CampSite; at: number; until: number }[] {
  const rt = RUNTIME.get(g);
  if (!rt || !rt.cold.size) return [];
  const sites = campSites(g.world);
  const out: { site: CampSite; at: number; until: number }[] = [];
  for (const [i, c] of rt.cold) if (sites[i] && g.now < c.until) out.push({ site: sites[i], at: c.at, until: c.until });
  return out;
}

const fill = (t: string, vars: Record<string, string | number>) => {
  for (const k in vars) t = t.split(`{${k}}`).join(String(vars[k]));
  return t;
};

function say(g: Game, rt: CampRuntime, a: AgentState, lines: string[], vars: Record<string, string | number>, force = false) {
  if (g.sim.isQuiet || !a.online) return false;
  if (!force && g.now < rt.nextChatAt) return false;
  rt.nextChatAt = g.now + CHAT_GAP;
  a.lastChat = g.now;
  g.sim.queueLine(a.name, fill((rt.r.pick(lines), g.sim.chatter.own(lines)), vars), rt.r.range(0.5, 2));
  return true;
}

const names = (list: AgentState[]) => (list.length === 1 ? list[0].name : list.length === 2 ? `${list[0].name} and ${list[1].name}` : `${list.slice(0, -1).map((a) => a.name).join(', ')} and ${list[list.length - 1].name}`);

/** Where seat `k` of a camp is (world coordinates). */
export function seatPos(c: { x: number; y: number }, k: number): [number, number] {
  const s = SEATS[k] ?? SEATS[0];
  return [c.x + s[0], c.y + s[1]];
}

const campAt = (rt: CampRuntime, site: number | undefined) => rt.camps.find((c) => c.site === site);

// ------------------------------------------------------------------ the stockade road, from anywhere on it

/**
 * Set an adventurer walking the stockade road from where they stand: to its nearest point, then on along it, out to
 * the yard or home to the town square. False when there is no road or no way onto it.
 */
export function walkRoad(g: Game, a: AgentState, home: boolean): boolean {
  const route = outpostRoute(g.world);
  const art = g.sim.rt.get(a.id);
  if (!route || !art || !route.path.length) return false;
  const pts = route.path;
  let bi = 0;
  let bd = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const d = (pts[i][0] + 0.5 - a.x) ** 2 + (pts[i][1] + 0.5 - a.y) ** 2;
    if (d < bd) (bd = d), (bi = i);
  }
  const lead = g.world.findPath(a.x, a.y, pts[bi][0], pts[bi][1], 3000);
  if (!lead) return false;
  const rest = home ? [...pts.slice(0, bi).reverse(), route.from] : pts.slice(bi + 1);
  art.path = [...lead, ...rest];
  return true;
}

// ------------------------------------------------------------------ live tick

/** Hook from Sim.update (every update): runs its own once-a-second clock. */
export function roadCampTick(g: Game, dt: number) {
  const rt = campRuntime(g);
  rt.tick -= dt;
  if (rt.tick > 0) return;
  rt.tick = 1;
  if (g.delve) return;
  const ms = g.wallClock();
  const ni = nightIndex(ms);
  if (ni !== rt.night) {
    rt.night = ni;
    rt.asked.clear();
  }
  if (rt.cold.size) for (const [i, c] of rt.cold) if (g.now >= c.until || g.now < c.at) rt.cold.delete(i);
  if (rt.groups.size) keepGroups(g, rt);
  if (rt.camps.length) keepCamps(g, rt, campNight(ms));
  if (g.sim.isQuiet) return;
  formGroups(g, rt);
  if (pitchTime(ms)) {
    rt.scan -= 1;
    if (rt.scan <= 0) {
      rt.scan = SCAN;
      scanCamps(g, rt);
    }
  }
}

// ------------------------------------------------------------------ pitching camp

/** Is this adventurer free to stop for the night with the others (alive, online, not crafting)? */
function fitToCamp(g: Game, c: AgentState | undefined, near: AgentState): c is AgentState {
  if (!c || !c.online || c.hp <= 0) return false;
  const art = g.sim.rt.get(c.id);
  return !!art && !art.crafting && dist(c.x, c.y, near.x, near.y) < 14;
}

function scanCamps(g: Game, rt: CampRuntime) {
  const sites = campSites(g.world);
  if (!sites.length) return;
  const stays = outpostRuntime(g).stays;
  const trips = travelRuntime(g).trips;
  // companions of a walking group follow their leader's choice
  const crewOf = new Set<string>();
  for (const grp of rt.groups.values()) for (const id of grp.crew) crewOf.add(id);
  for (const a of g.sim.agents) {
    if (!a.online || a.hp <= 0 || rt.asked.has(a.id) || crewOf.has(a.id)) continue;
    const art = g.sim.rt.get(a.id);
    if (!art) continue;
    let crew: AgentState[] = [];
    let kind: 'group' | 'solo' | 'party';
    if (a.task.ref === OUTPOST_REF && a.task.kind === 'idle') {
      // on the stockade road, out or home, with a way still to go
      const st = stays.get(a.id);
      if (!st || (st.phase !== 'out' && st.phase !== 'home') || art.path.length < PITCH_MIN_PATH) continue;
      if (g.world.inTown(a.x, a.y) || g.world.inOutpost(a.x, a.y)) continue;
      const grp = rt.groups.get(a.id);
      for (const id of grp?.crew ?? []) {
        const c = g.sim.byId(id);
        if (fitToCamp(g, c, a) && c.task.ref === OUTPOST_REF) crew.push(c);
      }
      kind = crew.length ? 'group' : 'solo';
    } else if (trips.has(a.id) && trips.get(a.id)!.lead === undefined) {
      // a trip of their own to a far zone (not a call: a camp to clear, a boss...), still under way
      if (a.task.ref !== undefined || art.path.length < PITCH_MIN_PATH || g.world.zoneAt(a.x, a.y) === 0) continue;
      for (const id of trips.get(a.id)!.crew ?? []) {
        const c = g.sim.byId(id);
        if (fitToCamp(g, c, a) && c.task.ref === TRAVEL_REF) crew.push(c);
      }
      kind = crew.length ? 'group' : 'solo';
    } else {
      // a party out hunting (no player in it, no elite in its sights)
      const p = g.sim.parties.partyOf(a.id);
      if (!p || p.members[0] !== a.id || p.members.some(isPlayerRef) || p.goal !== 'hunt' || p.focus || g.world.zoneAt(a.x, a.y) === 0) continue;
      for (const id of p.members.slice(1)) {
        const c = g.sim.byId(id);
        if (fitToCamp(g, c, a)) crew.push(c);
      }
      if (!crew.length) continue;
      kind = 'party';
    }
    // the nearest campsite: a free one, or a lit fire with room
    let best = -1;
    let bd = SITE_RANGE;
    for (let i = 0; i < sites.length; i++) {
      const s = sites[i];
      const d = dist(a.x, a.y, s.x + 0.5, s.y + 0.5);
      if (d >= bd || rt.cold.has(i)) continue;
      const c = campAt(rt, i);
      if (c && (!c.lit || c.members.length + 1 + crew.length > CAMP_MAX)) continue;
      best = i;
      bd = d;
    }
    if (best < 0) continue;
    rt.asked.add(a.id);
    for (const c of crew) rt.asked.add(c.id);
    const site = sites[best];
    const there = campAt(rt, best);
    if (there) {
      // join the fire already burning, unless a rival sits at it
      const all = [a, ...crew];
      const rival = there.members.some((id) => all.some((b) => affinity(b, id) <= RIVAL || (g.sim.byId(id) && affinity(g.sim.byId(id)!, b.id) <= RIVAL)));
      if (rival || !rt.r.chance(CHANCE.join)) continue;
      if (kind === 'party') g.sim.parties.disband(g.sim.parties.partyOf(a.id)!, false);
      const host = g.sim.byId(there.members[0]);
      for (const b of all) addMember(g, rt, there, b);
      rt.joined++;
      if (host) say(g, rt, a, CAMP_LINES.join, { road: site.road, c: host.name });
      continue;
    }
    if (!rt.r.chance(CHANCE[kind])) continue;
    if (kind === 'party') g.sim.parties.disband(g.sim.parties.partyOf(a.id)!, false);
    pitchCamp(g, best, [a, ...crew]);
  }
}

/** The index of the croft camp (the campsite by the croft lane) in campSites, or -1. */
export function croftCampSite(w: GameWorld): number {
  const sites = campSites(w);
  const i = sites.length - 1;
  return i >= 0 && sites[i].road === CROFT_ROAD ? i : -1;
}

/**
 * Adventurers × map 6: a visitor leaving the croft as dusk falls may stop for the night at the croft camp: they join
 * the camp if one is pitched there with room (no rival at it), else pitch it. True when they are now a camper.
 */
export function campAtCroft(g: Game, a: AgentState): boolean {
  const i = croftCampSite(g.world);
  if (i < 0 || g.delve || g.sim.isQuiet || !pitchTime(g.wallClock())) return false;
  const rt = campRuntime(g);
  const ni = nightIndex(g.wallClock());
  if (ni !== rt.night) {
    rt.night = ni;
    rt.asked.clear();
  }
  if (rt.asked.has(a.id) || rt.cold.has(i)) return false;
  rt.asked.add(a.id);
  if (!rt.r.chance(CHANCE.croft)) return false;
  const there = campAt(rt, i);
  const vars = { p: g.p.name, road: CROFT_ROAD };
  if (there) {
    // (company from the same croft may join before the fire is lit)
    if (there.members.length >= CAMP_MAX) return false;
    if (there.members.some((id) => affinity(a, id) <= RIVAL || (g.sim.byId(id) && affinity(g.sim.byId(id)!, a.id) <= RIVAL))) return false;
    if (!addMember(g, rt, there, a)) return false;
    rt.joined++;
    say(g, rt, a, CAMP_LINES.croft, vars);
    return true;
  }
  const camp = pitchCamp(g, i, [a], true);
  if (!camp) return false;
  say(g, rt, a, CAMP_LINES.croft, vars);
  return true;
}

/** Make camp at site `i` with these adventurers (they walk to their bedrolls; the first to reach it lights the fire). */
export function pitchCamp(g: Game, i: number, members: AgentState[], quiet = false): RoadCamp | null {
  const site = campSites(g.world)[i];
  const rt = campRuntime(g);
  if (!site || campAt(rt, i) || !members.length) return null;
  const camp: RoadCamp = {
    site: i,
    x: site.x + 0.5,
    y: site.y + 0.5,
    road: site.road,
    zone: site.zone,
    members: [],
    seats: new Map(),
    since: g.now,
    lit: 0,
    road2: new Map(),
    greeted: false,
    rested: false,
    fed: false,
    restT: 0,
    raidAt: Infinity,
    raid: null,
    lastFoe: null,
    fought: new Set(),
    raids: 0,
  };
  rt.cold.delete(i);
  rt.camps.push(camp);
  for (const a of members) addMember(g, rt, camp, a);
  if (!camp.members.length) {
    rt.camps.splice(rt.camps.indexOf(camp), 1);
    return null;
  }
  rt.pitched++;
  const lead = g.sim.byId(camp.members[0]);
  if (lead && !quiet) say(g, rt, lead, camp.members.length > 1 ? CAMP_LINES.pitch : CAMP_LINES.solo, { road: site.road });
  return camp;
}

/** An adventurer joins a camp: their errand (a trip, a walking group) gives way to the night's rest. */
function addMember(g: Game, rt: CampRuntime, camp: RoadCamp, a: AgentState): boolean {
  const art = g.sim.rt.get(a.id);
  if (!art || camp.members.length >= CAMP_MAX || camp.members.includes(a.id)) return false;
  if (a.task.ref === OUTPOST_REF) camp.road2.set(a.id, outpostRuntime(g).stays.get(a.id)?.phase === 'home' ? 'home' : 'out');
  // a trip ends here (travel.ts): the column breaks up for the night
  const trips = travelRuntime(g).trips;
  const t = trips.get(a.id);
  if (t) {
    trips.delete(a.id);
    for (const id of t.crew ?? []) trips.delete(id);
    const lt = t.lead !== undefined ? trips.get(t.lead) : undefined;
    if (lt?.crew) lt.crew = lt.crew.filter((x) => x !== a.id);
  }
  // so does a walking group (it walks on together at dawn)
  const grp = rt.groups.get(a.id);
  if (grp) {
    restoreHolds(g, grp);
    rt.groups.delete(a.id);
  }
  for (const gg of rt.groups.values())
    if (gg.crew.includes(a.id)) {
      gg.hold.delete(a.id);
      gg.crew = gg.crew.filter((x) => x !== a.id);
    }
  let seat = 0;
  const taken = new Set(camp.seats.values());
  while (taken.has(seat)) seat++;
  camp.seats.set(a.id, seat);
  camp.members.push(a.id);
  a.task = { kind: 'idle', ref: ROADCAMP_REF, until: g.now + 30, tx: camp.site };
  art.target = null;
  art.node = null;
  art.path = [];
  art.think = 0;
  return true;
}

/** A camper's idle step (task.ref ROADCAMP_REF, from Sim.updateAgent): walk to their bedroll, then settle on it. */
export function roadCampAct(g: Game, a: AgentState, dt: number) {
  const rt = RUNTIME.get(g);
  const art = g.sim.rt.get(a.id);
  const camp = rt && campAt(rt, a.task.tx);
  if (!rt || !art || !camp || !camp.seats.has(a.id)) {
    a.task = { kind: 'idle', until: 0 };
    return;
  }
  if (art.path.length) return;
  const [sx, sy] = seatPos(camp, camp.seats.get(a.id)!);
  const d = dist(a.x, a.y, sx, sy);
  if (d <= 0.04) return;
  if (d > 1.6) {
    if (art.think > 0) return;
    art.think = 2;
    if (!g.sim.walk(a, Math.floor(sx), Math.floor(sy))) a.task.until = 0;
    return;
  }
  // the last steps, straight onto the bedroll
  const step = Math.min(d, 1.6 * dt);
  a.x += ((sx - a.x) / d) * step;
  a.y += ((sy - a.y) / d) * step;
}

// ------------------------------------------------------------------ keeping camp

function keepCamps(g: Game, rt: CampRuntime, night: boolean) {
  // who is on whom: one pass over the monsters for every camper
  const campers = new Map<string, RoadCamp>();
  for (const c of rt.camps) for (const id of c.members) campers.set(id, c);
  const foes = new Map<string, Monster>();
  if (night)
    for (const m of g.monsters) if (!m.dead && typeof m.target === 'string' && campers.has(m.target) && !foes.has(m.target)) foes.set(m.target, m);
  for (const camp of [...rt.camps]) {
    for (const id of [...camp.members]) {
      const a = g.sim.byId(id);
      if (a && a.online && a.hp > 0 && a.task.ref === ROADCAMP_REF && a.task.tx === camp.site) continue;
      // one who leaves the ring (logged off, say) lets go of the camp's task too, as endCamp does for everyone
      if (a && a.task.ref === ROADCAMP_REF && a.task.tx === camp.site) a.task = { kind: 'idle', until: 0 };
      camp.members.splice(camp.members.indexOf(id), 1);
      camp.seats.delete(id);
      camp.road2.delete(id);
    }
    if (!camp.members.length) {
      endCamp(g, rt, camp);
      continue;
    }
    if (!night) {
      strikeCamp(g, rt, camp);
      continue;
    }
    const members = camp.members.map((id) => g.sim.byId(id)!);
    if (!camp.lit && members.some((a) => dist(a.x, a.y, camp.x, camp.y) < 1.8)) {
      camp.lit = Math.max(g.now, 1e-3); // (0 means unlit)
      camp.raidAt = g.now + rt.r.range(RAID_FIRST[0], RAID_FIRST[1]);
    }
    for (const a of members) a.task.until = Math.max(a.task.until, g.now + 30);
    defend(g, rt, camp, members, foes);
    if (camp.lit) {
      if (!camp.raid && g.now >= camp.raidAt) raid(g, rt, camp, members);
      withPlayer(g, rt, camp, members);
      // a bargain struck by the fire (camptales.ts), once, while they are still sitting up
      if (!camp.traded && g.now - camp.lit >= TRADE_AFTER && !camp.raid) {
        camp.traded = true;
        campTrade(g, members.filter((a) => a.task.kind === 'idle' && !g.sim.rt.get(a.id)?.path.length));
      }
    }
  }
}

/** The camp wakes to whatever goes for one of them; when it is gone they go back to their bedrolls. */
function defend(g: Game, rt: CampRuntime, camp: RoadCamp, members: AgentState[], foes: Map<string, Monster>) {
  let foe: Monster | null = null;
  let victim: AgentState | null = null;
  for (const a of members) {
    const m = foes.get(a.id);
    if (m && dist(m.x, m.y, camp.x, camp.y) < 14) {
      foe = m;
      victim = a;
      break;
    }
  }
  // the raider is down (the camp held), or gave the chase up and went home
  const raid = camp.raid;
  if (raid && raid.dead) {
    camp.raid = null;
    held(g, rt, camp, raid);
  } else if (raid && (!raid.target || dist(raid.x, raid.y, camp.x, camp.y) > 16)) camp.raid = null;
  if (foe && victim) {
    // (a raider that turned back and came again is the same fight: no second alarm)
    const first = !camp.raid && camp.lastFoe !== foe;
    if (!camp.raid) camp.raid = foe;
    camp.lastFoe = foe;
    if (first) {
      camp.raids++;
      camp.fought.clear();
      rt.raids++;
    }
    for (const a of members) {
      const art = g.sim.rt.get(a.id)!;
      const mine = foes.get(a.id) ?? foe;
      if (a.task.kind !== 'fight') {
        a.task = { kind: 'fight', ref: ROADCAMP_REF, until: g.now + 30, tx: camp.site };
        art.path = [];
      }
      if (!art.target || art.target.dead) art.target = mine;
      art.node = null;
      art.think = 2; // no wandering off to a hunt of their own
      camp.fought.add(a.id);
    }
    if (first) {
      say(g, rt, victim, CAMP_LINES.raid, { mob: foe.def.name, amob: `${/^[aeiou]/i.test(foe.def.name) ? 'An' : 'A'} ${foe.def.name}` }, true);
      // someone close by comes to their aid (allies.ts)
      campAid(g, victim, foe, HELP_RANGE);
    }
    return;
  }
  for (const a of members) {
    if (a.task.kind !== 'fight') continue;
    const art = g.sim.rt.get(a.id)!;
    if (art.target && !art.target.dead && dist(art.target.x, art.target.y, camp.x, camp.y) < 14) {
      art.think = 2;
      continue;
    }
    // back to the bedroll
    a.task = { kind: 'idle', ref: ROADCAMP_REF, until: g.now + 30, tx: camp.site };
    art.target = null;
    art.think = 0;
  }
}

/** Now and then a monster homed near the fire goes for one of the campers. */
function raid(g: Game, rt: CampRuntime, camp: RoadCamp, members: AgentState[]) {
  camp.raidAt = g.now + rt.r.range(RAID_GAP[0], RAID_GAP[1]);
  if (!rt.r.chance(CHANCE.raid)) return;
  let top = 0;
  for (const a of members) top = Math.max(top, g.sim.combatLevel(a));
  let best: Monster | null = null;
  let bd = Infinity;
  const range = camp.road === CROFT_ROAD ? CROFT_RAID_RANGE : RAID_RANGE;
  for (const m of g.monsters) {
    if (m.dead || m.boss || m.target || m.def.aggro <= 0 || m.camp !== undefined || m.raid !== undefined || m.place || m.worldBoss || m.lurk) continue;
    if (m.level > top + 2 || dist(m.homeX, m.homeY, camp.x, camp.y) > range) continue;
    const d = dist(m.x, m.y, camp.x, camp.y);
    if (d < bd && d < RAID_RANGE + 3) (bd = d), (best = m);
  }
  if (!best) return;
  const settled = members.filter((a) => !g.sim.rt.get(a.id)?.path.length);
  const v = rt.r.pick(settled.length ? settled : members);
  best.target = v.id;
}

/** The camp saw its raider off: deeds, a little warmth among those who stood up, thanks to a player who helped. */
function held(g: Game, rt: CampRuntime, camp: RoadCamp, m: Monster) {
  const fought = camp.members.filter((id) => camp.fought.has(id)).map((id) => g.sim.byId(id)!);
  camp.fought.clear();
  if (!fought.length) return;
  rt.held++;
  for (const a of fought) {
    g.sim.recordDeed(a, `Held a roadside fire on ${camp.road} against a ${m.name}.`);
    for (const b of fought) if (b !== a) adjustBond(a, b.id, BOND_HELD);
  }
  const me = refOf(g);
  if (m.contrib.has(me)) {
    for (const a of fought) adjustBond(a, me, BOND_PLAYER_HELP);
    let warm = fought[0];
    for (const a of fought) if (affinity(a, me) > affinity(warm, me)) warm = a;
    say(g, rt, warm, CAMP_LINES.thanks, { p: g.p.name, mob: m.def.name }, true);
    return;
  }
  say(g, rt, fought[0], CAMP_LINES.held, { mob: m.def.name, road: camp.road });
}

/** The player at the fire: a greeting from someone who knows them, rest, and now and then a shared meal. */
function withPlayer(g: Game, rt: CampRuntime, camp: RoadCamp, members: AgentState[]) {
  const d = dist(g.p.x, g.p.y, camp.x, camp.y);
  if (d > GREET_RANGE) return;
  const settled = members.filter((a) => a.task.kind === 'idle' && !g.sim.rt.get(a.id)?.path.length);
  // a traveller's tale from someone still sitting up (camptales.ts), once per camp, after the greeting
  if (!camp.told && d <= TALE_RANGE) {
    camp.nearT = (camp.nearT ?? 0) + 1;
    if (camp.nearT >= TALE_AFTER) {
      const awake = settled.filter((a) => campPose(g, a)?.kind === 'sit');
      const tale = awake.length ? campTale(g, camp.x, camp.y, awake) : null;
      if (tale) (camp.told = true), (camp.tale = tale);
    }
  }
  if (!camp.greeted && settled.length) {
    camp.greeted = true;
    const me = refOf(g);
    let best: AgentState | null = null;
    for (const a of settled) if (affinity(a, me) >= GREET_WARM && (!best || affinity(a, me) > affinity(best, me))) best = a;
    if (best) {
      rt.greets++;
      say(g, rt, best, CAMP_LINES.greet, { p: g.p.name }, true);
    }
  }
  if (d > CAMP_REST_RANGE || g.now - g.lastHurt <= 6) return;
  if (g.p.quests && g.now >= (camp.satAt ?? 0)) sitActs(g, camp, settled);
  if (!camp.rested) {
    camp.rested = true;
    g.system(CAMP_REST_NOTE, CAMP_COLOR);
  }
  camp.restT += 1;
  if (camp.fed || camp.restT < MEAL_AFTER) return;
  camp.fed = true;
  shareMeal(g, rt, settled);
}

/**
 * Quests (Game.act, only with a quest running): the player rests by the fire with a camper sitting up ('use'
 * 'roadcamp') and/or with a partymate by it ('party' 'roadcamp'). At most once per 10 minutes per fire.
 */
function sitActs(g: Game, camp: RoadCamp, settled: AgentState[]) {
  camp.satAt = g.now + 600;
  if (settled.some((a) => campPose(g, a)?.kind === 'sit')) g.act('use', 'roadcamp');
  const party = g.sim.parties.playerParty;
  if (!party) return;
  for (const id of party.members) {
    const a = isPlayerRef(id) ? undefined : g.sim.byId(id);
    if (a && dist(a.x, a.y, camp.x, camp.y) <= GREET_RANGE) return g.act('party', 'roadcamp');
  }
}

/** The warmest camper with a cooked meal in their bag hands the player one (a transfer from their own bag). */
export function shareMeal(g: Game, rt: CampRuntime, settled: AgentState[]): string | null {
  let who: AgentState | null = null;
  let food: string | null = null;
  const me = refOf(g);
  for (const a of settled) {
    const v = affinity(a, me);
    if (v <= RIVAL || (who && v <= affinity(who, me))) continue;
    let f: string | null = null;
    for (const k in a.bag) if (k.startsWith('food_') && MAT[k]?.heal && a.bag[k] > 0 && (!f || a.bag[k] > a.bag[f])) f = k;
    if (!f) continue;
    who = a;
    food = f;
  }
  if (!who || !food || !canAddMat(g.p.inv, food, 1)) return null;
  // strangers share less often than friends
  if (affinity(who, me) < GREET_WARM && !rt.r.chance(0.5)) return null;
  who.bag[food]--;
  if (who.bag[food] <= 0) delete who.bag[food];
  addMat(g.p.inv, food, 1);
  g.emit('inv');
  rt.meals++;
  adjustBond(who, me, BOND_MEAL);
  g.sim.recordDeed(who, `Shared a ${MAT[food].name} with ${g.p.name} by a roadside fire.`);
  g.system(fill(CAMP_MEAL_NOTE, { a: who.name, food: MAT[food].name }), CAMP_COLOR);
  say(g, rt, who, CAMP_LINES.meal, { p: g.p.name, food: MAT[food].name }, true);
  return food;
}

/** Dawn: the fire is put out, the night's company remembered, and everyone walks on. */
function strikeCamp(g: Game, rt: CampRuntime, camp: RoadCamp) {
  const members = camp.members.map((id) => g.sim.byId(id)!);
  rt.struck++;
  for (const a of members) {
    const others = members.filter((b) => b !== a);
    g.sim.recordDeed(a, others.length ? `Camped on ${camp.road} with ${names(others)}.` : `Camped alone on ${camp.road}.`);
    for (const b of others) adjustBond(a, b.id, BOND_CAMP);
  }
  if (members.length && camp.lit) say(g, rt, members[0], CAMP_LINES.dawn, { road: camp.road });
  const out: AgentState[] = [];
  const home: AgentState[] = [];
  const free: AgentState[] = [];
  for (const a of members) {
    const art = g.sim.rt.get(a.id)!;
    art.target = null;
    art.path = [];
    const way = camp.road2.get(a.id);
    if (way && g.world.outpost && walkRoad(g, a, way === 'home')) {
      // back on the stockade road (outpost.ts takes the walk from here)
      outpostRuntime(g).stays.set(a.id, { phase: way, base: way === 'home' ? g.now : 0 });
      const o = g.world.outpost;
      a.task = way === 'home' ? { kind: 'idle', ref: OUTPOST_REF, until: g.now + 600 } : { kind: 'idle', ref: OUTPOST_REF, until: g.now + 900, tx: o.fx, ty: o.fy };
      (way === 'home' ? home : out).push(a);
      continue;
    }
    // Adventurers × map 7: a guest of the croft camp stops at the gate stall on the way home (croftguests.ts)
    if (camp.road === CROFT_ROAD && stallStop(g, a)) continue;
    a.task = { kind: 'idle', until: 0 };
    free.push(a);
  }
  // the night's rumour may send some of the others off to see for themselves (camptales.ts)
  followRumour(g, camp, free);
  // those walking the same way walk on together
  for (const list of [out, home]) if (list.length > 1) startGroup(g, rt, list[0], list.slice(1), list === home);
  endCamp(g, rt, camp);
}

/** The fire goes out (a cold ring stays a while where it burned). */
function endCamp(g: Game, rt: CampRuntime, camp: RoadCamp) {
  const k = rt.camps.indexOf(camp);
  if (k >= 0) rt.camps.splice(k, 1);
  if (camp.lit) rt.cold.set(camp.site, { at: g.now, until: g.now + COLD_FOR });
  for (const id of camp.members) {
    const a = g.sim.byId(id);
    if (a && a.task.ref === ROADCAMP_REF) a.task = { kind: 'idle', until: 0 };
  }
  camp.members.length = 0;
}

// ------------------------------------------------------------------ walking groups on the stockade road

function restoreHolds(g: Game, grp: Group) {
  for (const [id, path] of grp.hold) {
    const art = g.sim.rt.get(id);
    if (art && !art.path.length) art.path = path;
  }
  grp.hold.clear();
}

/** Friends or guildmates of `a` close by who may walk the road with them (the warmest first, at most GROUP_MAX). */
function pickCrew(g: Game, rt: CampRuntime, a: AgentState, home: boolean): AgentState[] {
  const ort = outpostRuntime(g);
  const gid = g.sim.guilds.guildOf(a.id)?.id;
  const inGroup = new Set<string>();
  for (const [l, grp] of rt.groups) (inGroup.add(l), grp.crew.forEach((id) => inGroup.add(id)));
  const range = home ? GROUP_HOME_RANGE : GROUP_RANGE;
  const scored: { c: AgentState; s: number }[] = [];
  for (const c of g.sim.agents) {
    if (c === a || !c.online || c.hp <= 0 || inGroup.has(c.id) || g.sim.parties.partyOf(c.id)) continue;
    if (Math.abs(c.x - a.x) > range || Math.abs(c.y - a.y) > range) continue;
    const art = g.sim.rt.get(c.id);
    if (!art || art.crafting || c.hp < art.stats.maxHp * 0.6) continue;
    if (home) {
      // another guest whose stay can end now
      const st = ort.stays.get(c.id);
      if (!st || st.phase === 'home' || !(st.base > 0)) continue;
      if ((c.task.ref !== undefined && c.task.ref !== OUTPOST_REF) || c.task.kind === 'trade' || c.task.kind === 'craft') continue;
    } else if (c.task.kind !== 'idle' || c.task.ref !== undefined || !g.world.inTown(c.x, c.y) || g.sim.combatLevel(c) < STAY_LEVEL || ort.stays.has(c.id)) continue;
    const fa = affinity(c, a.id);
    const af = affinity(a, c.id);
    if (fa <= RIVAL || af <= RIVAL) continue;
    const mate = gid !== undefined && g.sim.guilds.guildOf(c.id)?.id === gid;
    if (fa < 10 && !mate) continue;
    scored.push({ c, s: fa + af + (mate ? 20 : 0) });
  }
  scored.sort((x, y) => y.s - x.s);
  return scored.slice(0, GROUP_MAX).map((x) => x.c);
}

/** Now and then someone setting off down the stockade road (or home from it) takes friends along. */
function formGroups(g: Game, rt: CampRuntime) {
  const o = g.world.outpost;
  if (!o) return;
  const ort = outpostRuntime(g);
  if (!ort.stays.size) return;
  const [cx, cy] = outpostCentre(o);
  // (a snapshot: companions get stays of their own below)
  for (const [id, st] of [...ort.stays]) {
    if ((st.phase !== 'out' && st.phase !== 'home') || rt.groups.has(id)) continue;
    const a = g.sim.byId(id);
    const art = a && g.sim.rt.get(id);
    if (!a || !art || !a.online || a.task.ref !== OUTPOST_REF || art.path.length < 20 || rt.seenWalk.has(art.path)) continue;
    rt.seenWalk.add(art.path);
    const home = st.phase === 'home';
    if (home ? dist(a.x, a.y, cx, cy) > 24 : !g.world.inTown(a.x, a.y)) continue;
    if ([...rt.groups.values()].some((grp) => grp.crew.includes(id))) continue;
    if (!rt.r.chance(CHANCE.walk)) continue;
    const went: AgentState[] = [];
    for (const c of pickCrew(g, rt, a, home)) {
      const cart = g.sim.rt.get(c.id)!;
      if (!walkRoad(g, c, home)) continue;
      cart.target = null;
      cart.node = null;
      rt.seenWalk.add(cart.path);
      if (home) {
        ort.stays.set(c.id, { phase: 'home', base: g.now });
        c.task = { kind: 'idle', ref: OUTPOST_REF, until: g.now + 600 };
        ort.homes++;
      } else {
        ort.stays.set(c.id, { phase: 'out', base: 0 });
        c.task = { kind: 'idle', ref: OUTPOST_REF, until: g.now + 900, tx: o.fx, ty: o.fy };
        ort.sent++;
      }
      went.push(c);
    }
    if (!went.length) continue;
    startGroup(g, rt, a, went, home);
    rt.groupsFormed++;
    say(g, rt, a, home ? CAMP_LINES.homeward : CAMP_LINES.together, { o: OUTPOST_SHORT, c: names(went) });
  }
}

function startGroup(g: Game, rt: CampRuntime, lead: AgentState, crew: AgentState[], home: boolean) {
  rt.groups.set(lead.id, { crew: crew.map((c) => c.id), home, since: g.now, hold: new Map() });
}

/** Keep each group a loose column along the road (no one far ahead of the one who leads); part at the end. */
function keepGroups(g: Game, rt: CampRuntime) {
  for (const [lid, grp] of rt.groups) {
    const l = g.sim.byId(lid);
    const lart = g.sim.rt.get(lid);
    // there: the leader walked in through the gate (or back into town), whatever they turned to next
    const there = !!l && !!lart && l.online && (grp.home ? g.world.inTown(l.x, l.y) : g.world.inOutpost(l.x, l.y));
    const gone = !l || !lart || !l.online || l.task.ref !== OUTPOST_REF || g.now - grp.since > GROUP_MAX_TIME;
    if (gone || there) {
      endGroup(g, rt, lid, grp, there);
      continue;
    }
    for (let k = 0; k < grp.crew.length; k++) {
      const id = grp.crew[k];
      const c = g.sim.byId(id);
      const art = g.sim.rt.get(id);
      if (!c || !art || !c.online || c.task.ref !== OUTPOST_REF) {
        const h = grp.hold.get(id);
        if (art && h && !art.path.length) art.path = h;
        grp.hold.delete(id);
        grp.crew.splice(k--, 1);
        continue;
      }
      art.think = 2; // the stockade's own steps wait while the column keeps together
      const slot = 2 + 2 * k;
      const hold = grp.hold.get(id);
      if (hold) {
        if (hold.length >= lart!.path.length + slot || !lart!.path.length) {
          art.path = hold;
          grp.hold.delete(id);
        }
        continue;
      }
      if (art.path.length && lart!.path.length && art.path.length < lart!.path.length + slot - 2) {
        grp.hold.set(id, art.path);
        art.path = [];
      }
    }
    if (!grp.crew.length) rt.groups.delete(lid);
  }
}

function endGroup(g: Game, rt: CampRuntime, lid: string, grp: Group, arrived: boolean) {
  restoreHolds(g, grp);
  rt.groups.delete(lid);
  const l = g.sim.byId(lid);
  if (!arrived || !l) return;
  const crew = grp.crew.map((id) => g.sim.byId(id)).filter((c): c is AgentState => !!c && c.online && c.task.ref === OUTPOST_REF);
  if (!crew.length) return;
  rt.groupsArrived++;
  for (const c of crew) {
    adjustBond(l, c.id, BOND_ROAD);
    adjustBond(c, l.id, BOND_ROAD);
    g.sim.recordDeed(c, grp.home ? `Walked home from ${OUTPOST_SHORT} with ${l.name}.` : `Walked the road to ${OUTPOST_NAME} with ${l.name}.`);
  }
  g.sim.recordDeed(l, grp.home ? `Walked home from ${OUTPOST_SHORT} with ${names(crew)}.` : `Led ${names(crew)} down the road to ${OUTPOST_NAME}.`);
}

// ------------------------------------------------------------------ the player, readouts

/** Out of combat by a lit road camp's fire: the regen multiplier (1 elsewhere). */
export function campRestMul(g: Game): number {
  const rt = RUNTIME.get(g);
  if (!rt || !rt.camps.length || g.delve) return 1;
  for (const c of rt.camps) if (c.lit && dist(g.p.x, g.p.y, c.x, c.y) <= CAMP_REST_RANGE) return CAMP_REST_MUL;
  return 1;
}

export interface CampPose {
  kind: 'sit' | 'lie';
  /** Facing the fire: -1 left, 1 right. */
  face: number;
}

/** How a camper settled on their bedroll is drawn (sitting up by the fire or lying down), or null (standing). */
export function campPose(g: Game, a: AgentState): CampPose | null {
  if (a.task.ref !== ROADCAMP_REF || a.task.kind !== 'idle') return null;
  const rt = RUNTIME.get(g);
  const camp = rt && campAt(rt, a.task.tx);
  const seat = camp?.seats.get(a.id);
  if (!camp || seat === undefined || !camp.lit) return null;
  const [sx, sy] = seatPos(camp, seat);
  if (Math.abs(a.x - sx) > 0.06 || Math.abs(a.y - sy) > 0.06 || g.sim.rt.get(a.id)?.path.length) return null;
  const face = camp.x < sx ? -1 : 1;
  // the first by the fire keeps watch; the others lie down once the camp has settled (two sit when there are three)
  const rank = camp.members.indexOf(a.id);
  if (rank === 0 || g.now - camp.lit < SETTLE || (rank === 1 && camp.members.length > 2)) return { kind: 'sit', face };
  return { kind: 'lie', face };
}

/**
 * How many lie asleep at `a`'s fire, when `a` is the first one sitting up there (the one whose tag speaks for the
 * sleepers); 0 otherwise.
 */
export function campSleepers(g: Game, a: AgentState): number {
  if (a.task.ref !== ROADCAMP_REF) return 0;
  const rt = RUNTIME.get(g);
  const camp = rt && campAt(rt, a.task.tx);
  if (!camp) return 0;
  let first: string | null = null;
  let n = 0;
  for (const id of camp.members) {
    const b = g.sim.byId(id);
    const pose = b && campPose(g, b);
    if (!pose) continue;
    if (pose.kind === 'lie') n++;
    else first ??= id;
  }
  return first === a.id ? n : 0;
}

/** What the profile and the hover tag say a camper or a road companion is doing, or null. */
export function roadCampDoing(g: Game, a: AgentState): string | null {
  const rt = RUNTIME.get(g);
  if (!rt) return null;
  if (a.task.ref === ROADCAMP_REF) {
    const camp = campAt(rt, a.task.tx);
    if (!camp) return null;
    const road = camp.road;
    if (a.task.kind === 'fight') return fill(CAMP_DOING.fight, { road });
    const pose = campPose(g, a);
    if (pose) return fill(pose.kind === 'lie' ? CAMP_DOING.sleep : CAMP_DOING.camp, { road });
    return fill(CAMP_DOING.making, { road });
  }
  if (a.task.ref === OUTPOST_REF && rt.groups.size) {
    for (const [lid, grp] of rt.groups) {
      if (lid !== a.id && !grp.crew.includes(a.id)) continue;
      const others = [lid, ...grp.crew].filter((id) => id !== a.id).map((id) => g.sim.byId(id)).filter((c): c is AgentState => !!c);
      if (!others.length) return null;
      return fill(grp.home ? CAMP_DOING.home : CAMP_DOING.out, { c: names(others) });
    }
  }
  return null;
}

// ------------------------------------------------------------------ offline

/**
 * Offline catch-up: nobody walks the roads in the coarse sim, so camps and groups end; the realm's nights out are
 * counted coarsely instead (one camp per COARSE_CAMP_EVERY world seconds, with the same bonds and deeds as a live
 * one). Its own RNG stream: the rest of the catch-up is unchanged.
 */
export function roadCampCoarse(g: Game, step: number) {
  const rt = campRuntime(g);
  if (rt.camps.length) for (const c of [...rt.camps]) endCamp(g, rt, c);
  if (rt.groups.size) {
    for (const grp of rt.groups.values()) restoreHolds(g, grp);
    rt.groups.clear();
  }
  rt.cold.clear();
  rt.coarse += step;
  if (rt.coarse < COARSE_CAMP_EVERY) return;
  const n = Math.floor(rt.coarse / COARSE_CAMP_EVERY);
  rt.coarse -= n * COARSE_CAMP_EVERY;
  const on = g.sim.agents.filter((a) => a.online);
  if (on.length < 2) return;
  const r = rt.r;
  for (let i = 0; i < n; i++) {
    let lead: AgentState | null = null;
    for (let k = 0; k < 8 && !lead; k++) {
      const x = r.pick(on);
      if (g.sim.combatLevel(x) >= 8) lead = x;
    }
    if (!lead) continue;
    const crew: AgentState[] = [];
    const gid = g.sim.guilds.guildOf(lead.id)?.id;
    for (let k = 0; k < 8 && crew.length < 2; k++) {
      const c = r.pick(on);
      if (c === lead || crew.includes(c) || affinity(c, lead.id) <= RIVAL || affinity(lead, c.id) <= RIVAL) continue;
      if (affinity(c, lead.id) >= 10 || (gid !== undefined && g.sim.guilds.guildOf(c.id)?.id === gid)) crew.push(c);
    }
    const cl = g.sim.combatLevel(lead);
    let z = 1;
    for (let k = 1; k < ZONES.length; k++) if (ZONES[k].minLevel <= cl) z = k;
    const road = ROAD_NAME[z] ?? 'the road';
    const all = [lead, ...crew];
    for (const a of all) {
      const others = all.filter((b) => b !== a);
      g.sim.recordDeed(a, others.length ? `Camped on ${road} with ${names(others)}.` : `Camped alone on ${road}.`);
      for (const b of others) adjustBond(a, b.id, BOND_CAMP);
    }
    rt.coarseCamps++;
  }
}
