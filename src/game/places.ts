import { RNG } from '../core/rng';
import { dist, fmtGold } from '../core/util';
import { BOONS, MAT, RARITY_NAMES, type Rarity } from '../data/items';
import {
  CACHE_GOLD,
  CACHE_GOODS,
  CAIRN_BOON,
  EMBER_LINES,
  EMBER_VIEW,
  FORGE_BOON,
  FORGE_GOLD,
  FORGE_GOODS,
  FORGE_ILVL,
  FORGE_TALE,
  LOOKOUT_LINES,
  LOOKOUT_VIEW,
  PAGE_TALE,
  PLACE,
  PLACES,
  PLACE_LINES,
  PLACE_LORE,
  ROOTGRUBBER,
  ROOTGRUBBER_GOLD,
  ROOTGRUBBER_ILVL,
  ROOTGRUBBER_LEVEL,
  SHRINE_BOON,
  SHRINE_GOLD,
  SHRINE_GOODS,
  SHRINE_HERBS,
  SHRINE_REFLECT,
  SHRINE_STAGES,
  SHRINE_TALE,
  SKIFF_GOLD,
  SKIFF_GOODS,
  SLEEPER_END,
  SLEEPER_FIRST,
  SLEEPER_GOLD,
  SLEEPER_GOODS,
  SLEEPER_PAGES,
  SLEEPER_TRACKS,
  placeZone,
} from '../data/places';
import { CAMP_KIND, ZONES } from '../data/monsters';
import { levelForXp } from '../data/skills';
import { campHeld, campKind } from './camps';
import type { Game, Monster } from './game';
import { free } from './hunters';
import { makeItem, randomDrop, rollRarity, tierForIlvl } from './loot';
import { realmDay, ruinSearched, untilNextDay } from './ruins';
import type { AgentState, GameState } from './state';
import type { PlaceSite, World } from './world';
import type { MarkerSpot } from './goalmarker';
import { delveEntrance } from './dungeon';
import { TRAP_TIER } from '../data/trapping';
import { activeWorldBoss } from './worldboss';
import { outpostSpots } from './outpost';

/**
 * Places (World.places, data/places.ts). First hours 2: small places near Brindlehollow, in the Greenwood.
 * - The Old Lookout: climb it to look out over the forest; the first climb marks the other places on your map, and
 *   every climb tells of what is really out there (a rift, a colossus, a held camp's smoke).
 * - Wayfarer's Cairn (by a road): lay a stone once a realm day for the Safe Road boon. Adventurers lay theirs too;
 *   the realm's count of stones grows with every real visit (and coarsely while you are away), and the cairn grows.
 * - A hollow stump: a poacher's forgotten sack (a one-off per character: seeds, a snare, bait, a little coin).
 * - Rootgrubber's Wallow: click it to wake Old Rootgrubber (a one-off fight per character, a sure gear drop). Only a
 *   deliberate click wakes him, so nobody gathering nearby is ambushed; an under-levelled character is warned first.
 *
 *
 * First hours 3: a landmark (or two) in each outer zone, each with a small story told over a few clicks or days.
 * - The Drowned Shrine (Mirefen): cleared of reeds on three different realm days it shows its inscription (and, in
 *   its still basin, the way to the fen's standing stones) and the keeper's offering box; then its bell may be rung
 *   once a day for the Keeper's Blessing.
 * - The Ferryman's Skiff (Mirefen, by the water): his satchel, once per character; his note marks the shrine.
 * - The Banked Forge (Ashen Reach): its embers may be read once a day: the next part of the smith's tale, what is
 *   really stirring in the Reach (a rift, a held camp, an unsearched ruin, a cobalt vein) and Forgewarmth. The third
 *   reading gives up her last blade.
 * - The Sleeper in the Snow (Whitewold): a frozen trapper with a page in his hand; three more lie around him, read in
 *   the order they are found. With all of them, he is laid to rest and his pouch passes on.
 * Adventurers strong enough for the zone walk out to the shrine, the forge and the sleeper now and then; their
 * lines only follow those visits.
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
  /**
   * Place id -> how far its story has gone (optional: created on first use). The shrine's clearings (0-3), the forge's
   * readings (0-3), the sleeper (1: his page read, 2: laid to rest).
   */
  n?: Record<string, number>;
}

/** What a click on a place did. */
export type PlaceUse = 'climb' | 'stone' | 'found' | 'wake' | 'warn' | 'done' | 'far' | 'none' | 'clear' | 'reveal' | 'bless' | 'read' | 'page' | 'rest';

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
/** Realm-wide seconds between two adventurers setting off for an outer zone's place (the shrine, forge, sleeper). */
export const WILD_VISIT_GAP: [number, number] = [150, 330];
/** The outer places adventurers walk out to, and the Combat levels above the zone's floor they want first. */
export const WILD_VISITS = ['mf_shrine', 'ar_forge', 'ww_sleeper'];
export const WILD_MARGIN = 4;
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
  if (p.n !== undefined) {
    if (!p.n || typeof p.n !== 'object' || Array.isArray(p.n)) delete p.n;
    else for (const k in p.n) if (!PLACE[k] || !(Number.isFinite(p.n[k]) && p.n[k] >= 0)) delete p.n[k];
      else p.n[k] = Math.floor(p.n[k]);
  }
  return p;
}

/** How far a place's story has gone for the player (PlacesSave.n). */
export const placeStage = (g: Game, id: string): number => g.s.places?.n?.[id] ?? 0;
const setStage = (save: PlacesSave, id: string, v: number) => ((save.n ??= {})[id] = v);

const sites = (g: Game): PlaceSite[] => (g.delve ? [] : g.world.places ?? []);
export const placeSite = (g: Game, id: string): PlaceSite | undefined => (g.world.places ?? []).find((p) => p.id === id);
export const placeFound = (g: Game, id: string): boolean => !!g.s.places?.found.includes(id);
export const placeSeen = (g: Game, id: string): boolean => !!g.s.places?.seen.includes(id);
export const cairnStones = (g: Game): number => g.s.places?.stones ?? 0;
/** Has the player laid their stone on the cairn this realm day? */
export const cairnDoneToday = (g: Game): boolean => g.s.places?.d.gw_cairn === realmDay(g.now);
/** Has the player used this daily place (the cairn, the shrine, the forge) this realm day? */
export const usedToday = (g: Game, id: string): boolean => g.s.places?.d[id] === realmDay(g.now);
/** The sleeper's scattered pages the player has read. */
export const pagesFound = (g: Game): number => SLEEPER_PAGES.filter((id) => placeFound(g, id)).length;

/** How many tiles above its own a place's piece stands (a click there picks it too). */
const TALL: Partial<Record<string, number>> = { lookout: 2, cairn: 1, shrine: 1, forge: 1, frozen: 1 };

/** The place whose piece stands at tile (tx, ty), if any (the lookout is tall: its upper tiles count too). */
export function placeAt(g: Game, tx: number, ty: number): PlaceSite | undefined {
  for (const p of sites(g)) {
    const tall = TALL[PLACE[p.id]?.kind ?? ''] ?? 0;
    if (p.x === tx && ty <= p.y && ty >= p.y - tall) return p;
  }
  return undefined;
}

/** Does the place still have something for the player (drives the hover line and the map pin)? */
export function placeSpent(g: Game, id: string): boolean {
  if (id === 'gw_cairn' || id === 'mf_shrine' || id === 'ar_forge') return usedToday(g, id);
  if (id === 'ww_sleeper') return placeStage(g, id) >= 2;
  if (id === 'gw_cache' || id === 'gw_den' || id === 'mf_skiff' || PLACE[id]?.kind === 'page') return placeFound(g, id);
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

/** The nearest of these spots to (x, y), if any. */
function nearest<T extends { x: number; y: number }>(list: readonly T[], x: number, y: number): T | undefined {
  let best: T | undefined;
  let bd = Infinity;
  for (const s of list) {
    const d = dist(x, y, s.x, s.y);
    if (d < bd) ((bd = d), (best = s));
  }
  return best;
}

/** What the banked forge's embers show right now: real things in the Ashen Reach (and the realm's rifts), up to 3. */
export function embersView(g: Game, site: PlaceSite): string[] {
  const out: string[] = [];
  const cx = site.x + 0.5;
  const cy = site.y + 0.5;
  const dir = (x: number, y: number) => compass(cx, cy, x, y);
  const R = g.s.rift;
  if (R.active) out.push(fill(EMBER_VIEW.rift, { dir: dir(R.x, R.y) }));
  else if (R.opensAt > g.now && R.opensAt - g.now <= 600) out.push(EMBER_VIEW.soon);
  const wb = activeWorldBoss(g);
  if (wb) out.push(fill(EMBER_VIEW.boss, { boss: wb.boss.name, dir: dir(wb.boss.x, wb.boss.y) }));
  const camps = (g.world.camps ?? []).filter((c) => c.zone === 3);
  const held = nearest(camps.filter((c) => campHeld(g, c.i)), cx, cy);
  if (held) out.push(fill(EMBER_VIEW.camp, { camp: campKind(held).name, dir: dir(held.x + 0.5, held.y + 0.5) }));
  else if (camps.length) out.push(fill(EMBER_VIEW.cleared, { camp: campKind(camps[0]).name }));
  const ruins = (g.world.ruins ?? []).map((r, i) => ({ ...r, i })).filter((r) => r.z === 3 && !ruinSearched(g, r.i));
  const ruin = nearest(ruins, cx, cy);
  if (ruin) out.push(fill(EMBER_VIEW.ruin, { dir: dir(ruin.x + 0.5, ruin.y + 0.5) }));
  const vein = nearest(g.world.nodes.filter((n) => n.def.id === 'rock_cobalt' && n.charges > 0 && g.world.zoneAt(n.x, n.y) === 3), cx, cy);
  if (vein) out.push(fill(EMBER_VIEW.vein, { dir: dir(vein.x + 0.5, vein.y + 0.5) }));
  return out.length ? out.slice(0, 3) : [EMBER_VIEW.calm];
}

/** Gold and goods into the player's bags (a place's one-off), and the toast listing them. */
function giveGoods(g: Game, gold: number, goods: readonly { id: string; qty: number }[], what: string, site: PlaceSite) {
  g.credit('player', gold, 'places');
  g.ledger('in', 'places', gold);
  for (const it of goods) g.giveMat('player', it.id, it.qty);
  const list = goods.map((it) => `${it.qty} ${MAT[it.id].name}`).join(', ');
  g.toast(`${what}: ${fmtGold(gold)}, ${list}.`, '#ffcf6a');
  g.float(site.x + 0.5, site.y - 0.4, `+${gold}g`, '#ffd47a');
  g.emit('inv');
}

/** A timed boon from a place (it rides in the tonic list; a fresh one replaces the old). */
function grantBoon(g: Game, id: string, lead: string) {
  const b = BOONS[id];
  const list = (g.p.tonics ??= []).filter((t) => t.id !== id);
  list.push({ id, until: g.now + b.buff.dur });
  g.p.tonics = list;
  g.recalc();
  g.float(g.p.x, g.p.y - 1, b.name, b.color, true);
  const pct = b.buff.stat === 'gatherSpeed' ? '% gathering speed' : b.buff.stat === 'dmgPct' ? '% damage' : '%';
  g.toast(`${lead} ${b.name}: +${b.buff.value}${pct} for ${Math.round(b.buff.dur / 60)} minutes.`, b.color);
  g.emit('equip');
}

const hoursLeft = (g: Game) => Math.ceil(untilNextDay(g.now) / 3600);

/** Use the place (the player stands by it). */
export function usePlace(g: Game, site: PlaceSite): PlaceUse {
  const def = PLACE[site.id];
  if (!def || g.delve) return 'none';
  if (dist(g.p.x, g.p.y, site.x + 0.5, site.y + 0.5) > PLACE_REACH) return 'far';
  const save = ensurePlaces(g.s);
  const first = !save.found.includes(site.id);
  switch (def.kind) {
    case 'lookout': {
      if (mark(save, site.id, true)) {
        // the first climb: the forest's corners show from up here, and stay marked on the map
        for (const p of g.world.places ?? []) if (placeZone(PLACE[p.id]) === 1) mark(save, p.id, false);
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
    case 'skiff': {
      if (!first) {
        g.toast('Bare boards and black water. Nothing left aboard.', '#cccccc');
        return 'done';
      }
      mark(save, site.id, true);
      g.system(PLACE_LORE[site.id], '#e8d8a8');
      giveGoods(g, SKIFF_GOLD, SKIFF_GOODS, "In the ferryman's satchel", site);
      // the back of his note is a scratched map: the bell-stone he meant
      const shrine = placeSite(g, 'mf_shrine');
      if (shrine && !placeFound(g, shrine.id)) {
        mark(save, shrine.id, false);
        g.system(`On the back of the note, a map scratched with a knife-point: the bell-stone, to the ${compass(site.x + 0.5, site.y + 0.5, shrine.x + 0.5, shrine.y + 0.5)}. (Marked on your map.)`, '#cfe0d0');
      }
      g.addFx('levelup', site.x + 0.5, site.y + 0.5);
      g.emit('sfx', 'rare');
      g.emit('places');
      g.checkGoals();
      return 'found';
    }
    case 'shrine': {
      const day = realmDay(g.now);
      const stage = placeStage(g, site.id);
      if (save.d[site.id] === day) {
        if (stage >= SHRINE_STAGES) g.toast(`You rang the bell today. It will want ringing again in ${hoursLeft(g)}h.`, '#cccccc');
        else g.toast(`The water has crept back over the basin. The reeds will come away again in ${hoursLeft(g)}h.`, '#cccccc');
        return 'done';
      }
      save.d[site.id] = day;
      if (mark(save, site.id, true)) g.system(PLACE_LORE[site.id], '#e8d8a8');
      g.addFx('heal', site.x + 0.5, site.y + 0.5);
      g.emit('places');
      if (stage >= SHRINE_STAGES) {
        g.system('You ring the bell once, for the living. The sound goes out over the water and something, far off, rings back.', '#cfe0d0');
        grantBoon(g, SHRINE_BOON, 'You ring the bell.');
        g.emit('sfx', 'pickup');
        g.checkGoals();
        return 'bless';
      }
      setStage(save, site.id, stage + 1);
      g.system(SHRINE_TALE[stage], '#cfe0d0');
      if (stage + 1 < SHRINE_STAGES) {
        g.giveMat('player', SHRINE_HERBS.id, SHRINE_HERBS.qty);
        g.toast(`You clear the reeds (${stage + 1}/${SHRINE_STAGES}). ${SHRINE_HERBS.qty} ${MAT[SHRINE_HERBS.id].name} came up tangled in the roots. The rest will have to wait for another day.`, '#9fd0c8');
        g.emit('inv');
        g.emit('sfx', 'pickup');
        g.checkGoals();
        return 'clear';
      }
      // the inscription whole: the still basin shows the fen's standing stones, and the keeper's box gives up its offerings
      const ring = nearest((g.world.rings ?? []).filter((r) => r.z === placeZone(PLACE[site.id])), site.x, site.y);
      if (ring) g.system(fill(SHRINE_REFLECT, { dir: compass(site.x + 0.5, site.y + 0.5, ring.x + 0.5, ring.y + 0.5) }), '#cfe6ff');
      giveGoods(g, SHRINE_GOLD, SHRINE_GOODS, "In the keeper's offering box behind the bell", site);
      grantBoon(g, SHRINE_BOON, 'The bell still hums.');
      g.addFx('levelup', site.x + 0.5, site.y + 0.5);
      g.emit('sfx', 'rare');
      g.checkGoals();
      return 'reveal';
    }
    case 'forge': {
      const day = realmDay(g.now);
      if (save.d[site.id] === day) {
        g.toast(`The coals have shown you all they will today. They brighten again in ${hoursLeft(g)}h.`, '#cccccc');
        return 'done';
      }
      save.d[site.id] = day;
      if (mark(save, site.id, true)) g.system(PLACE_LORE[site.id], '#e8d8a8');
      const stage = placeStage(g, site.id);
      if (stage < FORGE_TALE.length) {
        setStage(save, site.id, stage + 1);
        g.system(FORGE_TALE[stage], '#ffd0a0');
      }
      for (const line of embersView(g, site)) g.system(line, '#ffc890');
      grantBoon(g, FORGE_BOON, 'The heat soaks into your hands.');
      g.addFx('heal', site.x + 0.5, site.y + 0.5);
      g.emit('places');
      if (stage + 1 !== FORGE_TALE.length) {
        g.emit('sfx', 'pickup');
        g.checkGoals();
        return 'read';
      }
      // the tale told: Edda's last blade comes out of the coals (never plain), with a fist of hot cores
      const rarity = Math.max(1, rollRarity(g.r, g.stats.magicFind, 1)) as Rarity;
      const it = makeItem(g.r, g.r.chance(0.5) ? 'sword' : 'axe', tierForIlvl(FORGE_ILVL), FORGE_ILVL, rarity);
      g.dropLoot(site.x + 0.5, site.y + 1.3, { kind: 'item', item: it }, 0);
      giveGoods(g, FORGE_GOLD, FORGE_GOODS, 'Under the blade, still hot', site);
      g.system(`Edda Coalhand's last blade lies in the ash at your feet: ${RARITY_NAMES[it.rarity]}.`, '#ffcf6a');
      g.addFx('levelup', site.x + 0.5, site.y + 0.5);
      g.emit('sfx', 'rare');
      g.checkGoals();
      return 'reveal';
    }
    case 'frozen': {
      const stage = placeStage(g, site.id);
      if (stage >= 2) {
        g.toast('He rests under his own cloak now. The wind is quiet here.', '#cccccc');
        return 'done';
      }
      mark(save, site.id, true);
      if (stage === 0) {
        setStage(save, site.id, 1);
        g.system(PLACE_LORE[site.id], '#e8d8a8');
        g.system(SLEEPER_FIRST, '#e0eaf4');
      }
      g.emit('places');
      const left = SLEEPER_PAGES.map((id) => placeSite(g, id)).filter((p): p is PlaceSite => !!p && !placeFound(g, p.id));
      if (left.length) {
        // his tracks lead toward the nearest page still out there (finding it is the walk: it is not pinned)
        const pg = nearest(left, site.x, site.y)!;
        g.system(fill(SLEEPER_TRACKS, { dir: compass(site.x + 0.5, site.y + 0.5, pg.x + 0.5, pg.y + 0.5), n: left.length }), '#cfe0f0');
        g.toast(`${pagesFound(g)} of his ${SLEEPER_PAGES.length} scattered pages found.`, '#cfe0f0');
        g.emit('sfx', 'pickup');
        g.checkGoals();
        return stage === 0 ? 'read' : 'done';
      }
      // every page read: they go back to him, and his pouch to whoever brought them
      setStage(save, site.id, 2);
      g.system(SLEEPER_END, '#e0eaf4');
      giveGoods(g, SLEEPER_GOLD, SLEEPER_GOODS, "In the trapper's pouch", site);
      g.addFx('levelup', site.x + 0.5, site.y + 0.5);
      g.emit('sfx', 'rare');
      g.checkGoals();
      return 'rest';
    }
    case 'page': {
      if (!first) {
        g.toast('Only the stone is left. You have read this page.', '#cccccc');
        return 'done';
      }
      mark(save, site.id, true);
      // the pages tell his last days in the order they are found
      const k = Math.min(PAGE_TALE.length - 1, pagesFound(g) - 1);
      let text = PAGE_TALE[k];
      const lair = nearest((g.world.camps ?? []).filter((c) => c.zone === 4), site.x, site.y);
      text = lair ? fill(text, { leader: CAMP_KIND[4]?.leaderName ?? 'the Old One', dir: compass(site.x + 0.5, site.y + 0.5, lair.x + 0.5, lair.y + 0.5) }) : fill(text.replace(/ A corner of the page[^.]*\./, ''), { leader: CAMP_KIND[4]?.leaderName ?? 'the Old One' });
      g.system(`A page of a trapper's journal, weighted under a stone: ${text}`, '#e0eaf4');
      const n = pagesFound(g);
      const sleeper = placeSite(g, 'ww_sleeper');
      if (n < SLEEPER_PAGES.length) g.toast(`A journal page (${n}/${SLEEPER_PAGES.length}). It is signed A. Fenn.`, '#cfe0f0');
      else g.toast(sleeper && placeStage(g, sleeper.id) < 2 ? 'The last of his pages. Someone out here may want them back.' : 'The last of his pages.', '#cfe0f0');
      if (sleeper) mark(save, sleeper.id, false);
      g.addFx('heal', site.x + 0.5, site.y + 0.5);
      g.emit('sfx', 'pickup');
      g.emit('places');
      g.checkGoals();
      return 'page';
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
  spots.push(...outpostSpots(w));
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
  /** Next outer-zone visit (-1: not scheduled yet; the first live tick schedules it). */
  nextWildAt: number;
  nextChatAt: number;
  /** Adventurers who already did their thing at the place they walked to (id -> place id). */
  done: Map<string, string>;
  coarse: number;
  /** Counters (tests / curiosity). */
  visits: number;
  wildVisits: number;
  wakes: number;
}

const RUNTIME = new WeakMap<Game, PlacesRuntime>();

export function placesRuntime(g: Game): PlacesRuntime {
  let rt = RUNTIME.get(g);
  if (!rt) {
    rt = { r: new RNG((Math.floor(g.s.time) ^ 0x3c51a7) >>> 0), check: -1, boar: null, warnAt: -1e9, nextVisitAt: g.now + 40, nextWildAt: -1, nextChatAt: 0, done: new Map(), coarse: 0, visits: 0, wildVisits: 0, wakes: 0 };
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

/**
 * From sim.update (live only): now and then an adventurer idling in town walks out to the cairn or the lookout, and
 * (on its own, slower clock) one strong enough for the zone sets off for the shrine, the forge or the sleeper.
 */
export function placesSimTick(g: Game) {
  if (g.sim.isQuiet || g.delve) return;
  const rt = placesRuntime(g);
  if (rt.nextWildAt < 0) rt.nextWildAt = g.now + rt.r.range(60, 180);
  else if (g.now >= rt.nextWildAt) {
    rt.nextWildAt = g.now + rt.r.range(WILD_VISIT_GAP[0], WILD_VISIT_GAP[1]);
    wildVisit(g, rt);
  }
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

/** An idle adventurer in town, strong enough for the zone, sets off for one of the outer places. */
function wildVisit(g: Game, rt: PlacesRuntime) {
  const sites = (g.world.places ?? []).filter((p) => WILD_VISITS.includes(p.id));
  if (!sites.length) return;
  const cand = g.s.agents.filter((a) => a.online && a.hp > 0 && a.task.kind === 'idle' && free(g, a) && g.world.inTown(a.x, a.y));
  if (!cand.length) return;
  const a = cand[Math.floor(rt.r.next() * cand.length)];
  const cl = levelForXp(a.xp.combat);
  const ok = sites.filter((s) => cl >= (ZONES[placeZone(PLACE[s.id])]?.minLevel ?? 99) + WILD_MARGIN);
  if (!ok.length) return;
  const site = ok[Math.floor(rt.r.next() * ok.length)];
  const ap = g.world.approachTile(site.x, site.y, a.x, a.y);
  if (!ap || !g.sim.walk(a, ap[0], ap[1])) return;
  a.task = { kind: 'idle', ref: PLACE_REF, until: g.now + 480, tx: site.x, ty: site.y };
  rt.done.delete(a.id);
  rt.wildVisits++;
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
  } else if (site.id === 'ar_forge' && rt.r.chance(0.6)) {
    // the embers show them something real (a rift, a held camp's banners), else a plain line
    const R = g.s.rift;
    const dir = (x: number, y: number) => compass(site.x + 0.5, site.y + 0.5, x, y);
    const held = (g.world.camps ?? []).filter((c) => c.zone === 3 && campHeld(g, c.i));
    if (R.active) say(g, rt, a, fill(rt.r.pick(EMBER_LINES.rift), { dir: dir(R.x, R.y) }));
    else if (held.length && rt.r.chance(0.6)) {
      const c = held[Math.floor(rt.r.next() * held.length)];
      say(g, rt, a, fill(rt.r.pick(EMBER_LINES.camp), { camp: campKind(c).name, dir: dir(c.x + 0.5, c.y + 0.5) }));
    } else say(g, rt, a, rt.r.pick(PLACE_LINES.ar_forge));
  } else if ((site.id === 'mf_shrine' || site.id === 'ww_sleeper') && rt.r.chance(0.5)) say(g, rt, a, rt.r.pick(PLACE_LINES[site.id]));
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
