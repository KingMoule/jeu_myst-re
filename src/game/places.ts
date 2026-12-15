import { RNG } from '../core/rng';
import { dist, fmtGold } from '../core/util';
import { BOONS, MAT, RARITY_NAMES } from '../data/items';
import {
  CACHE_GOLD,
  CACHE_GOODS,
  CAIRN_BOON,
  LOOKOUT_LINES,
  LOOKOUT_VIEW,
  PLACE,
  PLACES,
  PLACE_LINES,
  PLACE_LORE,
  ROOTGRUBBER,
  ROOTGRUBBER_GOLD,
  ROOTGRUBBER_ILVL,
  ROOTGRUBBER_LEVEL,
} from '../data/places';
import { campHeld, campKind } from './camps';
import type { Game, Monster } from './game';
import { free } from './hunters';
import { makeItem, randomDrop } from './loot';
import { realmDay, untilNextDay } from './ruins';
import type { AgentState, GameState } from './state';
import type { PlaceSite, World } from './world';
import type { MarkerSpot } from './goalmarker';
import { delveEntrance } from './dungeon';
import { TRAP_TIER } from '../data/trapping';
import { activeWorldBoss } from './worldboss';

/**
 * First hours 2: small places near Brindlehollow, in the Greenwood (World.places, data/places.ts).
 * - The Old Lookout: climb it to look out over the forest; the first climb marks the other places on your map, and
 *   every climb tells of what is really out there (a rift, a colossus, a held camp's smoke).
 * - Wayfarer's Cairn (by a road): lay a stone once a realm day for the Safe Road boon. Adventurers lay theirs too;
 *   the realm's count of stones grows with every real visit (and coarsely while you are away), and the cairn grows.
 * - A hollow stump: a poacher's forgotten sack (a one-off per character: seeds, a snare, bait, a little coin).
 * - Rootgrubber's Wallow: click it to wake Old Rootgrubber (a one-off fight per character, a sure gear drop). Only a
 *   deliberate click wakes him, so nobody gathering nearby is ambushed; an under-levelled character is warned first.
 *
 * Saved (optional, repaired by migrate): `GameState.places`. The rest (the awake boar, visit timers) is runtime.
 */

export interface PlacesSave {
  /** Places the player has found (used once, or the cache/den done). */
  found: string[];
  /** Places pinned on the player's map (found, walked close to, or seen from the lookout). */
  seen: string[];
  /** Place id -> realm day it was last used (the cairn's daily stone). */
  d: Record<string, number>;
  /** Stones laid on the cairn by everyone in the realm. */
  stones: number;
}

/** How close (tiles from the place's centre) the player must stand to use it, and to pin it on the map. */
export const PLACE_REACH = 2.1;
export const SEE_RANGE = 7;
/** Old Rootgrubber goes back to sleep when the player goes this far (or falls). */
export const SLEEP_RANGE = 24;
/** Below this Combat level a click on the wallow only warns; a second click within WARN_FOR seconds wakes him anyway. */
export const ROOTGRUBBER_ADVISED = 6;
const WARN_FOR = 10;
/** Task ref of an adventurer walking to a place (sim.ts hands their idle steps to placeVisitAct). */
export const PLACE_REF = 'place';
/** Realm-wide seconds between two adventurer visits starting, and between two of their lines about it. */
export const VISIT_GAP: [number, number] = [70, 160];
const CHAT_GAP = 60;
/** Offline: one stone on the cairn per this many world seconds. */
export const COARSE_STONE_EVERY = 600;
/** Stones the cairn needs to look taller (render/places.ts). */
export const CAIRN_TIERS = [60, 240];

export function ensurePlaces(s: GameState): PlacesSave {
  if (!s.places || typeof s.places !== 'object') s.places = { found: [], seen: [], d: {}, stones: 0 };
  const p = s.places;
  const ids = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && !!PLACE[x]))] : []);
  p.found = ids(p.found);
  p.seen = ids(p.seen);
  if (!p.d || typeof p.d !== 'object') p.d = {};
  for (const k in p.d) if (!PLACE[k] || !Number.isFinite(p.d[k])) delete p.d[k];
  if (!(Number.isFinite(p.stones) && p.stones >= 0)) p.stones = 0;
  p.stones = Math.floor(p.stones);
  return p;
}

const sites = (g: Game): PlaceSite[] => (g.delve ? [] : g.world.places ?? []);
export const placeSite = (g: Game, id: string): PlaceSite | undefined => (g.world.places ?? []).find((p) => p.id === id);
export const placeFound = (g: Game, id: string): boolean => !!g.s.places?.found.includes(id);
export const placeSeen = (g: Game, id: string): boolean => !!g.s.places?.seen.includes(id);
export const cairnStones = (g: Game): number => g.s.places?.stones ?? 0;
/** Has the player laid their stone on the cairn this realm day? */
export const cairnDoneToday = (g: Game): boolean => g.s.places?.d.gw_cairn === realmDay(g.now);

/** The place whose piece stands at tile (tx, ty), if any (the lookout is tall: its upper tiles count too). */
export function placeAt(g: Game, tx: number, ty: number): PlaceSite | undefined {
  for (const p of sites(g)) {
    const k = PLACE[p.id]?.kind;
    const tall = k === 'lookout' ? 2 : k === 'cairn' ? 1 : 0;
    if (p.x === tx && ty <= p.y && ty >= p.y - tall) return p;
  }
  return undefined;
}

/** Does the place still have something for the player (drives the hover line and the map pin)? */
export function placeSpent(g: Game, id: string): boolean {
  if (id === 'gw_cairn') return cairnDoneToday(g);
  if (id === 'gw_cache' || id === 'gw_den') return placeFound(g, id);
  return false;
}

function mark(save: PlacesSave, id: string, found: boolean) {
  if (!save.seen.includes(id)) save.seen.push(id);
  if (found && !save.found.includes(id)) {
    save.found.push(id);
    return true;
  }
  return false;
}

const DIRS = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
/** A compass word for the way from (x0, y0) to (x1, y1) (y grows southward). */
export function compass(x0: number, y0: number, x1: number, y1: number): string {
  const k = Math.round(Math.atan2(y1 - y0, x1 - x0) / (Math.PI / 4));
  return DIRS[((k % 8) + 8) % 8];
}

const fill = (t: string, vars: Record<string, string | number>) => {
  for (const k in vars) t = t.split(`{${k}}`).join(String(vars[k]));
  return t;
};

/** What the player sees from the lookout right now: real things only, nearest first. */
export function lookoutView(g: Game, site: PlaceSite): string[] {
  const out: string[] = [];
  const dir = (x: number, y: number) => compass(site.x + 0.5, site.y + 0.5, x, y);
  const R = g.s.rift;
  if (R.active) out.push(fill(LOOKOUT_VIEW.rift, { dir: dir(R.x, R.y) }));
  const wb = activeWorldBoss(g);
  if (wb) out.push(fill(LOOKOUT_VIEW.boss, { boss: wb.boss.name, dir: dir(wb.boss.x, wb.boss.y) }));
  let camp: { name: string; x: number; y: number; d: number } | null = null;
  for (const c of g.world.camps ?? []) {
    if (c.zone !== 1 || !campHeld(g, c.i)) continue;
    const d = dist(site.x, site.y, c.x, c.y);
    if (!camp || d < camp.d) camp = { name: campKind(c).name, x: c.x, y: c.y, d };
  }
  if (camp) out.push(fill(LOOKOUT_VIEW.camp, { camp: camp.name, dir: dir(camp.x + 0.5, camp.y + 0.5) }));
  for (const id of ['gw_cache', 'gw_den', 'gw_cairn'] as const) {
    const p = placeSite(g, id);
    if (p && !placeFound(g, id)) out.push(fill(LOOKOUT_VIEW[id === 'gw_cache' ? 'cache' : id === 'gw_den' ? 'den' : 'cairn'], { dir: dir(p.x + 0.5, p.y + 0.5) }));
  }
  const out1 = g.s.agents.filter((a) => a.online && g.world.zoneAt(a.x, a.y) === 1).length;
  if (out1 >= 2) out.push(fill(LOOKOUT_VIEW.crowd, { n: out1 }));
  if (!out.length) out.push(LOOKOUT_VIEW.calm);
  return out;
}

/** Use the place (the player stands by it). */
export function usePlace(g: Game, site: PlaceSite): 'climb' | 'stone' | 'found' | 'wake' | 'warn' | 'done' | 'far' | 'none' {
  const def = PLACE[site.id];
  if (!def || g.delve) return 'none';
  if (dist(g.p.x, g.p.y, site.x + 0.5, site.y + 0.5) > PLACE_REACH) return 'far';
  const save = ensurePlaces(g.s);
  const first = !save.found.includes(site.id);
  switch (def.kind) {
    case 'lookout': {
      if (mark(save, site.id, true)) {
        // the first climb: the forest's corners show from up here, and stay marked on the map
        for (const p of g.world.places ?? []) mark(save, p.id, false);
        g.system(PLACE_LORE[site.id], '#e8d8a8');
        g.toast('From the top you can see the Greenwood for miles. Its hidden corners are now marked on your map (M).', '#e8d8a8');
      }
      for (const line of lookoutView(g, site)) g.system(line, '#cfe0f0');
      g.addFx('levelup', site.x + 0.5, site.y + 0.5);
      g.emit('sfx', 'pickup');
      g.emit('places');
      g.checkGoals();
      return 'climb';
    }
    case 'cairn': {
      const day = realmDay(g.now);
      if (save.d[site.id] === day) {
        g.toast(`You laid your stone today. The road will remember it for ${Math.ceil(untilNextDay(g.now) / 3600)}h more.`, '#cccccc');
        return 'done';
      }
      save.d[site.id] = day;
      save.stones++;
      if (mark(save, site.id, true)) g.system(PLACE_LORE[site.id], '#e8d8a8');
      const b = BOONS[CAIRN_BOON];
      const list = (g.p.tonics ??= []).filter((t) => t.id !== CAIRN_BOON);
      list.push({ id: CAIRN_BOON, until: g.now + b.buff.dur });
      g.p.tonics = list;
      g.recalc();
      g.addFx('heal', site.x + 0.5, site.y + 0.5);
      g.float(g.p.x, g.p.y - 1, b.name, b.color, true);
      g.toast(`You lay a stone on the cairn (${save.stones} now). ${b.name}: +${b.buff.value}% armor for ${Math.round(b.buff.dur / 60)} minutes.`, b.color);
      g.emit('sfx', 'pickup');
      g.emit('equip');
      g.emit('places');
      g.checkGoals();
      return 'stone';
    }
    case 'stump': {
      if (!first) {
        g.toast('The stump is empty now.', '#cccccc');
        return 'done';
      }
      mark(save, site.id, true);
      g.credit('player', CACHE_GOLD, 'places');
      g.ledger('in', 'places', CACHE_GOLD);
      for (const it of CACHE_GOODS) g.giveMat('player', it.id, it.qty);
      g.system(PLACE_LORE[site.id], '#e8d8a8');
      const goods = CACHE_GOODS.map((it) => `${it.qty} ${MAT[it.id].name}`).join(', ');
      g.toast(`In the poacher's sack: ${fmtGold(CACHE_GOLD)}, ${goods}.`, '#ffcf6a');
      g.float(site.x + 0.5, site.y - 0.4, `+${CACHE_GOLD}g`, '#ffd47a');
      g.addFx('levelup', site.x + 0.5, site.y + 0.5);
      g.emit('sfx', 'rare');
      g.emit('inv');
      g.emit('places');
      g.checkGoals();
      return 'found';
    }
    case 'den': {
      if (!first) {
        g.toast('The wallow is empty now.', '#cccccc');
        return 'done';
      }
      if (rootgrubber(g) || g.p.hp <= 0) return 'none';
      mark(save, site.id, false);
      const rt = placesRuntime(g);
      if (g.level('combat') < ROOTGRUBBER_ADVISED && !(g.now - rt.warnAt < WARN_FOR)) {
        rt.warnAt = g.now;
        g.toast(`Something huge snores in there. Combat ${ROOTGRUBBER_ADVISED}+ advised: click again to wake it anyway.`, '#ffb070');
        return 'warn';
      }
      wakeRootgrubber(g, site, rt);
      return 'wake';
    }
  }
  return 'none';
}

/** Goal marker spots of an overworld (goalmarker.ts, built once per world): the places by id, the first-tier
 * warrens ('warren') and the Hollow Stair's mouth ('stair'). */
const SPOTS = new WeakMap<World, MarkerSpot[]>();
export function markerSpots(w: World): MarkerSpot[] {
  let spots = SPOTS.get(w);
  if (spots) return spots;
  spots = [];
  for (const p of w.places ?? []) spots.push({ kind: p.id, x: p.x + 0.5, y: p.y + 0.5, label: PLACE[p.id]?.name ?? p.id });
  for (const wr of w.warrens ?? []) if (wr.tier === 1) spots.push({ kind: 'warren', x: wr.x + 0.5, y: wr.y + 0.5, label: TRAP_TIER[1]?.name ?? 'Warren' });
  if (w.stations?.length) {
    const [ex, ey] = delveEntrance(w);
    spots.push({ kind: 'stair', x: ex + 0.5, y: ey + 0.5, label: 'The Hollow Stair' });
  }
  SPOTS.set(w, spots);
  return spots;
}

// ------------------------------------------------------------------ runtime

interface PlacesRuntime {
  r: RNG;
  check: number;
  boar: Monster | null;
  /** When the last under-levelled click on the wallow warned. */
  warnAt: number;
  nextVisitAt: number;
  nextChatAt: number;
  /** Adventurers who already did their thing at the place they walked to (id -> place id). */
  done: Map<string, string>;
  coarse: number;
  /** Counters (tests / curiosity). */
  visits: number;
  wakes: number;
}

const RUNTIME = new WeakMap<Game, PlacesRuntime>();

export function placesRuntime(g: Game): PlacesRuntime {
  let rt = RUNTIME.get(g);
  if (!rt) {
    rt = { r: new RNG((Math.floor(g.s.time) ^ 0x3c51a7) >>> 0), check: -1, boar: null, warnAt: -1e9, nextVisitAt: g.now + 40, nextChatAt: 0, done: new Map(), coarse: 0, visits: 0, wakes: 0 };
    RUNTIME.set(g, rt);
  }
  return rt;
}

/** The awake Old Rootgrubber, if any. */
export function rootgrubber(g: Game): Monster | null {
  const b = RUNTIME.get(g)?.boar;
  return b && !b.dead ? b : null;
}

/** Per frame from Game (throttled): pin places the player walks past; settle Old Rootgrubber once they leave. */
export function placesTick(g: Game, force = false) {
  if (g.delve) return;
  const rt = placesRuntime(g);
  if (!force && Math.abs(g.now - rt.check) < 0.25) return;
  rt.check = g.now;
  const list = g.world.places ?? [];
  if (!list.length) return;
  const p = g.p;
  for (const s of list) {
    if (dist(p.x, p.y, s.x + 0.5, s.y + 0.5) > SEE_RANGE || placeSeen(g, s.id)) continue;
    mark(ensurePlaces(g.s), s.id, false);
    g.emit('places');
  }
  const den = placeSite(g, 'gw_den');
  if (!den) return;
  if (rt.boar?.dead) rt.boar = null;
  const d = dist(p.x, p.y, den.x + 0.5, den.y + 0.5);
  if (rt.boar) {
    // the player walked off (or woke up in town): it lumbers back into the wallow to sleep it off
    if (d > SLEEP_RANGE || p.hp <= 0) {
      rt.boar.dead = true;
      rt.boar = null;
      g.system('Old Rootgrubber lumbers back into the wallow, still grumbling.', '#d8cfb0');
    }
  }
}

/** A click on the wallow: Old Rootgrubber heaves out of the bracken next to the player. */
function wakeRootgrubber(g: Game, den: PlaceSite, rt: PlacesRuntime) {
  const p = g.p;
  const [ax, ay] = g.world.approachTile(den.x, den.y, p.x, p.y) ?? [den.x, den.y + 1];
  const m = g.spawnLoose(ROOTGRUBBER, ROOTGRUBBER_LEVEL, ax + 0.5, ay + 0.5);
  m.place = 'gw_den';
  m.homeX = den.x + 0.5;
  m.homeY = den.y + 1.5;
  m.target = 'player';
  rt.boar = m;
  rt.wakes++;
  g.system('You poke a stick into the wallow. The bracken heaves. Old Rootgrubber, the biggest boar in the Greenwood, wakes in a foul temper!', '#ffb070');
  g.toast('Old Rootgrubber wakes!', '#ffb070');
  g.float(m.x, m.y - 1.4, 'SNORT!', '#ffb070', true);
  g.emit('sfx', 'rare');
}

/** Game.killMonster hook for a place's foe. */
export function onPlaceFoeDeath(g: Game, m: Monster, credited: boolean) {
  const rt = RUNTIME.get(g);
  if (rt?.boar === m) rt.boar = null;
  if (m.place !== 'gw_den') return;
  if (!credited) {
    g.system('Old Rootgrubber fell to someone else\'s blade. Its wallow will not stay empty for long.', '#d8cfb0');
    return;
  }
  const save = ensurePlaces(g.s);
  if (!mark(save, 'gw_den', true)) return;
  g.dropLoot(m.x, m.y, null, ROOTGRUBBER_GOLD);
  // a sure piece of gear: never plain
  let it = randomDrop(g.r, ROOTGRUBBER_ILVL, g.stats.magicFind, 1);
  if (it.rarity < 1) it = makeItem(g.r, it.base, it.tier, ROOTGRUBBER_ILVL, 1);
  g.dropLoot(m.x + 0.4, m.y + 0.3, { kind: 'item', item: it }, 0);
  g.system(PLACE_LORE.gw_den, '#e8d8a8');
  g.toast(`Old Rootgrubber is down! It drops ${RARITY_NAMES[it.rarity]} gear.`, '#ffcf6a');
  g.emit('sfx', 'levelup');
  g.emit('places');
  g.checkGoals();
}

// ------------------------------------------------------------------ adventurers

function say(g: Game, rt: PlacesRuntime, a: AgentState, text: string) {
  if (g.sim.isQuiet || !a.online || g.now < rt.nextChatAt) return;
  rt.nextChatAt = g.now + CHAT_GAP;
  a.lastChat = g.now;
  g.sim.queueLine(a.name, text, rt.r.range(0.5, 2));
}

/** From sim.update (live only): now and then an adventurer idling in town walks out to the cairn or the lookout. */
export function placesSimTick(g: Game) {
  if (g.sim.isQuiet || g.delve) return;
  const rt = placesRuntime(g);
  if (g.now < rt.nextVisitAt) return;
  rt.nextVisitAt = g.now + rt.r.range(VISIT_GAP[0], VISIT_GAP[1]);
  const cand = g.s.agents.filter((a) => a.online && a.hp > 0 && a.task.kind === 'idle' && free(g, a) && g.world.inTown(a.x, a.y));
  if (!cand.length) return;
  const a = cand[Math.floor(rt.r.next() * cand.length)];
  const site = placeSite(g, rt.r.chance(0.6) ? 'gw_cairn' : 'gw_lookout');
  if (!site) return;
  const ap = g.world.approachTile(site.x, site.y, a.x, a.y);
  if (!ap || !g.sim.walk(a, ap[0], ap[1])) return;
  a.task = { kind: 'idle', ref: PLACE_REF, until: g.now + 240, tx: site.x, ty: site.y };
  rt.done.delete(a.id);
  rt.visits++;
}

/** An adventurer's idle step while on a visit (task.ref PLACE_REF): walk there, do the thing once, linger, move on. */
export function placeVisitAct(g: Game, a: AgentState) {
  const art = g.sim.rt.get(a.id);
  const site = (g.world.places ?? []).find((p) => p.x === a.task.tx && p.y === a.task.ty);
  if (!art || !site) {
    a.task.until = 0;
    return;
  }
  if (art.path.length) return;
  const rt = placesRuntime(g);
  if (dist(a.x, a.y, site.x + 0.5, site.y + 0.5) > PLACE_REACH + 0.3) {
    if (art.think > 0) return;
    art.think = 3;
    const ap = g.world.approachTile(site.x, site.y, a.x, a.y);
    if (!ap || !g.sim.walk(a, ap[0], ap[1])) a.task.until = 0;
    return;
  }
  if (rt.done.get(a.id) === site.id) return;
  rt.done.set(a.id, site.id);
  a.task.until = g.now + rt.r.range(4, 10);
  if (site.id === 'gw_cairn') {
    const save = ensurePlaces(g.s);
    save.stones++;
    g.emit('places');
    if (rt.r.chance(0.5)) say(g, rt, a, fill(rt.r.pick(PLACE_LINES.gw_cairn), { n: save.stones }));
  } else if (site.id === 'gw_lookout' && rt.r.chance(0.5)) {
    // something real to tell, if there is: a rift, a held camp's smoke; else a plain line
    const R = g.s.rift;
    const held = (g.world.camps ?? []).filter((c) => c.zone === 1 && campHeld(g, c.i));
    const dir = (x: number, y: number) => compass(site.x + 0.5, site.y + 0.5, x, y);
    if (R.active) say(g, rt, a, fill(rt.r.pick(LOOKOUT_LINES.rift), { dir: dir(R.x, R.y) }));
    else if (held.length && rt.r.chance(0.5)) {
      const c = held[Math.floor(rt.r.next() * held.length)];
      say(g, rt, a, fill(rt.r.pick(LOOKOUT_LINES.camp), { camp: campKind(c).name }));
    } else say(g, rt, a, rt.r.pick(PLACE_LINES.gw_lookout));
  }
}

/** Offline catch-up: the realm's travellers keep laying stones on the cairn. */
export function placesCoarse(g: Game, step: number) {
  if (!(g.world.places ?? []).some((p) => p.id === 'gw_cairn')) return;
  const rt = placesRuntime(g);
  rt.coarse += step;
  if (rt.coarse < COARSE_STONE_EVERY) return;
  const n = Math.floor(rt.coarse / COARSE_STONE_EVERY);
  rt.coarse -= n * COARSE_STONE_EVERY;
  ensurePlaces(g.s).stones += n;
}

/** The ids of all places, in data order (tests, map pins). */
export const PLACE_IDS = PLACES.map((p) => p.id);
