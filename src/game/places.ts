import type { GameWorld } from './worldlike';
import { THORN } from '../data/firstlands';
import { LAND } from '../data/lands';
import { WILD_LANDS } from '../data/wildlands';
import { landPlate, useFirstLand } from './firstlands';
import { hutWarn } from './firstlands/hut';
import { sackTick } from './firstlands/sack';
import { mendPegs } from './firstlands/thorn';
import { RNG } from '../core/rng';
import { dist, fmtGold } from '../core/util';
import { BASE, BOONS, DROP_BASES, MAT, RARITY_NAMES, type Rarity } from '../data/items';
import {
  BEACON_ANSWER,
  HIDDEN_DEF,
  type HiddenDef,
  BEE_BARE,
  BEE_FIRST_GOLD,
  BEE_FIRST_GOODS,
  BEE_SMOKE,
  BEE_SMOKED,
  BEE_STING,
  BEE_TALE,
  BEACON_BOON,
  BEACON_FLAME,
  BEACON_FUEL,
  BEACON_GOLD,
  BEACON_ILVL,
  BEACON_LINES,
  BEACON_LIT,
  BEACON_NEED,
  BEACON_TALE,
  BEACON_UNIQUE,
  BEACON_VIEW,
  CACHE_GOLD,
  CACHE_GOODS,
  CAIRN_BOON,
  EMBER_LINES,
  EMBER_VIEW,
  FORGE_BOON,
  FORGE_GOLD,
  FORGE_GOODS,
  FORGE_ILVL,
  FORGE_SEASON_BOON,
  FORGE_TALE,
  HARP_BOON,
  HARP_ECHO,
  HARP_FOUND,
  HARP_GOLD,
  HARP_GOODS,
  HARP_ILVL,
  HARP_LINES,
  HARP_STAGES,
  HARP_STRING,
  HARP_TALE,
  HARP_UNIQUE,
  LANTERN_BOON,
  LANTERN_GOLD,
  LANTERN_GOODS,
  LANTERN_LINES,
  LANTERN_OIL,
  LANTERN_STAGES,
  LANTERN_TALE,
  LANTERN_VIEW,
  LOOKOUT_LINES,
  LOOKOUT_VIEW,
  OMEN_AFTER,
  OMEN_BOON,
  OMEN_BOON_KEPT,
  OMEN_LINES,
  OMEN_LORE,
  OMEN_RANGE,
  OMEN_READ,
  OMEN_SITES,
  PAGE_TALE,
  PLACE,
  PLACES,
  PLACE_DEEDS,
  PLACE_LINES,
  PLACE_LORE,
  ROOTGRUBBER,
  ROOTGRUBBER_GOLD,
  ROOTGRUBBER_ILVL,
  ROOTGRUBBER_LEVEL,
  ROOTGRUBBER_RARITY,
  SEASON_GIFTS,
  SEASON_LORE,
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
  SLEEPER_TALLY,
  SLEEPER_TRACKS,
  placeDef,
  placeIdOk,
  placeZone,
  REALM_PLACE_PREFIX,
} from '../data/places';
import { CAMP_KIND, ZONES } from '../data/monsters';
import { levelForXp } from '../data/skills';
import { campHeld, campKind } from './camps';
import type { Game, Monster, Ref } from './game';
import { free } from './hunters';
import { makeItem, rollRarity, tierForIlvl } from './loot';
import { realmDay, ruinSearched, untilNextDay } from './ruins';
import type { AgentState, GameState } from './state';
import type { HiddenSite, PlaceSite } from './world';
import { QUEST, type Cond } from '../data/quests';
import { dayPhase, timeOfDay } from '../render/daylight';
import type { MarkerSpot } from './goalmarker';
import { delveEntrance } from './dungeon';
import { TRAP_TIER } from '../data/trapping';
import { activeWorldBoss, nextWorldBoss } from './worldboss';
import { outpostSpots } from './outpost';
import { countMat, removeMat } from './inventory';
import { currentSeason } from './seasons';
import { UNIQUE } from '../data/uniques';
import { makeUnique } from './sets';
import { charOf, everyBelow, mine, refOf, someMine, type Actor, type PlayerWorld } from './actor';
import { actCounts } from './quests';
import { foeTile, poolState, poolTick, usePool } from './keepingpool';
import type { Payee } from './shares';
import { fallOf, noteFell, noteFelled } from './spoils';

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
 * First hours 4: a second landmark in the Ashen Reach and one more in the Whitewold (world gen step 20), seasons and
 * omens.
 * - The Old Beacon (Ashen Reach): rake out its ash, fill it with Ashwood, put a live Cinder Core to it. Lit again it
 *   gives up its warden's ember (a keepsake unique) and answers the Banked Forge; then it may be tended once a day for
 *   Beaconwatch, and its smoke tells when and where the next colossus wakes (and of an open rift).
 * - The Windharp (Whitewold): restring it from hide on three different realm days; with all six strings it sings the
 *   home-call (the wind falls quiet around the Sleeper), gives up a herder's ring (a keepsake unique), and from then on
 *   plays its season's tune once a day, with that season's boon.
 * - Seasons: most landmarks read differently each season (SEASON_LORE); some give a little of the season's material
 *   once a turn of their season (SEASON_GIFTS, `PlacesSave.ss`), the forge burns hotter in the Cinderwane.
 * - Omens: a rift opening near a landmark, or a colossus walking near it, makes it react (a glow, a line of lore, an
 *   adventurer close by remembers it); once the threat has passed the omen can be read once for a boon, a stronger
 *   one if you helped beat it. Runtime only: read from the live rift and boss, nothing random.
 * Adventurers walk out to the beacon and the harp too, and keep a deed of every far visit (the Chronicle counts them).
 *
 * First hours 5: omens survive a reload (the unread ones ride in `PlacesSave.om`), and a landmark in the Mirefen's
 * far reaches (world gen step 22):
 * - The Stilt Lantern: scrape its panes, fill its well with Mirewort, light it, on three different realm days. Lit, it
 *   gives up the lampwright's tin and lays a path through the fog to the Drowned Shrine; then its wick may be trimmed
 *   once a day for Lampwright's Path, and its light shows what is really abroad in the fen.
 *
 * Saved (optional, repaired by migrate): `GameState.places`. The rest (the awake boar, visit timers) is runtime.
 *
 * S3.3b (docs/design/server-s3.md "Build plan S3.3b"): every field but `stones` is the acting player's, read and written
 * through `mine(g).places`; `stones` is the realm's, always on `g.s.places` (solo: one object). Runtimes: `placesRuntime`
 * (the realm's: visits, the awake boar, which omens the realm answered) and `playerPlaces` (each player's own omens).
 */

export interface PlacesSave {
  /** Places the player has found (used once, or the cache/den done). */
  found: string[];
  /** Places pinned on the player's map (found, walked close to, or seen from the lookout). */
  seen: string[];
  /** Place id -> realm day it was last used (the cairn's daily stone). */
  d: Record<string, number>;
  /** Stones laid on the cairn by everyone in the realm (the realm's: `g.s.places`; dead in a joiner's own world). */
  stones: number;
  /**
   * Place id -> how far its story has gone (optional: created on first use). The shrine's clearings (0-3), the forge's
   * readings (0-3), the sleeper (1: his page read, 2: laid to rest), the beacon (1 raked, 2 fuelled, 3 lit), the
   * harp's new strings (0-3).
   */
  n?: Record<string, number>;
  /** Place id -> the season (index) whose seasonal offering was taken there (optional: created on first gift). */
  ss?: Record<string, number>;
  /** Omens not yet read (optional): a reload keeps them glowing and readable. */
  om?: OmenSave[];
  /** The realm's (`g.s.places`, optional): the best run at the Swinging Sack, chalked on its post. */
  best?: { n: number; name: string };
  /** The realm's too: marks put under OUT and BACK at the Toll-Keeper's Hut (over those it was found with). */
  toll?: { out: number; back: number };
  /** The realm's too: what hangs on the six pegs of the Lost-and-Found Thorn, and who hung it ('': nobody remembers). */
  pegs?: { id: string; by: string }[];
  /** The realm's: the realm day of the last swap there (thorn.ts `thornPegs`: the dearest are claimed overnight). */
  pegDay?: number;
  /** The realm's: the adventurers (ids) who swapped at that thorn on realm day `d`, THORN.folkADay at most. */
  passers?: { d: number; who: string[] };
}

/** An omen as saved (the Omen fields that matter after a reload). */
export type OmenSave = Pick<Omen, 'site' | 'kind' | 'key' | 'threat' | 'at' | 'endAt' | 'mark' | 'kept'>;

/** A saved omen, checked field by field (null: drop it). */
function cleanOmen(o: unknown): OmenSave | null {
  if (!o || typeof o !== 'object') return null;
  const v = o as Record<string, unknown>;
  const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x);
  if (typeof v.site !== 'string' || !PLACE[v.site] || (v.kind !== 'rift' && v.kind !== 'boss')) return null;
  if (typeof v.key !== 'string' || typeof v.threat !== 'string' || !num(v.at) || !num(v.endAt) || !num(v.mark)) return null;
  return { site: v.site, kind: v.kind, key: v.key, threat: v.threat, at: v.at as number, endAt: v.endAt as number, mark: v.mark as number, kept: v.kept === true };
}

/** What a click on a place did. */
export type PlaceUse =
  | 'climb' | 'stone' | 'found' | 'wake' | 'warn' | 'done' | 'far' | 'none' | 'clear' | 'reveal' | 'bless' | 'read' | 'page' | 'rest'
  | 'rake' | 'fuel' | 'light' | 'tend' | 'need' | 'string' | 'sing' | 'listen' | 'omen' | 'smoke' | 'stung' | 'look' | 'sink' | 'haul'
  // a first land (firstlands.ts): its act done and counted there (`land`), or it only has a card to show (`card`)
  | 'land' | 'card';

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
export const WILD_VISITS = ['mf_shrine', 'ar_forge', 'ww_sleeper', 'ar_beacon', 'ww_harp', 'mf_lantern'];
export const WILD_MARGIN = 4;
/** The share of the lookout's walkers who go to the Bee Tree instead (First hours 6). */
export const HIVE_SHARE = 0.4;
const CHAT_GAP = 60;
/** Offline: one stone on the cairn per this many world seconds. */
export const COARSE_STONE_EVERY = 600;
/** Stones the cairn needs to look taller (render/places.ts). */
export const CAIRN_TIERS = [60, 240];

export function ensurePlaces(s: Pick<PlayerWorld, 'places'>): PlacesSave {
  // (a list is damage too: what is written on it by name is lost when it is saved, and a once-only find would pay again)
  if (!s.places || typeof s.places !== 'object' || Array.isArray(s.places)) s.places = { found: [], seen: [], d: {}, stones: 0 };
  const p = s.places;
  const ids = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && placeIdOk(x)))] : []);
  p.found = ids(p.found);
  p.seen = ids(p.seen);
  if (!p.d || typeof p.d !== 'object' || Array.isArray(p.d)) p.d = {};
  for (const k in p.d) if (!placeIdOk(k) || !Number.isFinite(p.d[k])) delete p.d[k];
  if (!(Number.isFinite(p.stones) && p.stones >= 0)) p.stones = 0;
  p.stones = Math.floor(p.stones);
  for (const key of ['n', 'ss'] as const) {
    const m = p[key];
    if (m === undefined) continue;
    if (!m || typeof m !== 'object' || Array.isArray(m)) delete p[key];
    else for (const k in m) if (!placeIdOk(k) || !(Number.isFinite(m[k]) && m[k] >= 0)) delete m[k];
      else m[k] = Math.floor(m[k]);
  }
  if (p.om !== undefined) {
    const seen = new Set<string>();
    const list = Array.isArray(p.om) ? p.om.map(cleanOmen).filter((o): o is OmenSave => !!o && !seen.has(o.site) && !!seen.add(o.site)) : [];
    if (list.length) p.om = list;
    else delete p.om;
  }
  const b = p.best;
  if (b !== undefined && !(b && typeof b === 'object' && Number.isInteger(b.n) && b.n > 0 && typeof b.name === 'string' && b.name.length <= 40)) delete p.best;
  const t = p.toll;
  if (t !== undefined && !(t && typeof t === 'object' && [t.out, t.back].every((n) => Number.isSafeInteger(n) && n >= 0))) delete p.toll;
  if (p.pegs !== undefined) {
    const pegs = mendPegs(p.pegs);
    if (pegs) p.pegs = pegs;
    else delete p.pegs;
  }
  if (p.pegDay !== undefined && !(p.pegs && Number.isSafeInteger(p.pegDay) && p.pegDay >= 0)) delete p.pegDay;
  const w = p.passers;
  if (w !== undefined && !(w && typeof w === 'object' && Number.isInteger(w.d) && Array.isArray(w.who) && w.who.length <= THORN.folkADay && w.who.every((id) => typeof id === 'string'))) delete p.passers;
  return p;
}

/** How far a place's story has gone for the player (PlacesSave.n). */
export const placeStage = (g: Game, id: string): number => stageIn(mine(g), id);
const stageIn = (w: PlayerWorld, id: string): number => w.places?.n?.[id] ?? 0;
/** Has any player in the game brought a place's story to `stage` (what an adventurer standing there sees)? */
const stageByAny = (g: Game, id: string, stage: number): boolean => someMine(g, (w) => stageIn(w, id) >= stage);
const setStage = (save: PlacesSave, id: string, v: number) => ((save.n ??= {})[id] = v);

const sites = (g: Game): PlaceSite[] => (g.delve ? [] : g.world.places ?? []);
export const placeSite = (g: Game, id: string): PlaceSite | undefined => (g.world.places ?? []).find((p) => p.id === id);
/** Another place of this realm, to point the way to: where it stands, or about, while a chunked realm's chunk of it sleeps. */
function farPlace(g: Game, id: string): PlaceSite | undefined {
  const at = placeSite(g, id) ?? (g.world.siteOpen?.(id) ? g.world.placeSpot?.(id) : null);
  return at ? { id, x: at.x, y: at.y } : undefined;
}
export const placeFound = (g: Game, id: string): boolean => !!mine(g).places?.found.includes(id);
export const placeSeen = (g: Game, id: string): boolean => !!mine(g).places?.seen.includes(id);
export const cairnStones = (g: Game): number => g.s.places?.stones ?? 0;
/** The realm lays `n` more stones on the cairn: how many it has now. */
function layStones(g: Game, n = 1): number {
  const p = ensurePlaces(g.s);
  p.stones += n;
  return p.stones;
}
/** Has the player laid their stone on the cairn this realm day? */
export const cairnDoneToday = (g: Game): boolean => mine(g).places?.d.gw_cairn === realmDay(g.now);
/** Has the player used this daily place (the cairn, the shrine, the forge) this realm day? */
export const usedToday = (g: Game, id: string): boolean => mine(g).places?.d[id] === realmDay(g.now);
/** The sleeper's scattered pages the player has read. */
export const pagesFound = (g: Game): number => SLEEPER_PAGES.filter((id) => placeFound(g, id)).length;
/** Has the player lit the Old Beacon again? */
export const beaconLit = (g: Game): boolean => placeStage(g, 'ar_beacon') >= BEACON_LIT;
/** Has the player restrung the Windharp (all six strings)? */
export const harpWhole = (g: Game): boolean => placeStage(g, 'ww_harp') >= HARP_STAGES;
/** Has the player lit the Stilt Lantern? */
export const lanternLit = (g: Game): boolean => placeStage(g, 'mf_lantern') >= LANTERN_STAGES;

/** How many tiles above its own a place's piece stands (a click there picks it too). */
const TALL: Partial<Record<string, number>> = { lookout: 2, cairn: 1, shrine: 1, forge: 1, frozen: 1, beacon: 1, harp: 1, lantern: 2, hive: 1, pool: 1, sett: 1, cairnrow: 1, hut: 1, thorn: 1 };
/** How many tiles to either side of its own a wide piece stands (render/wildlands.ts: 58 and 75 pixels). */
const WIDE: Partial<Record<string, number>> = { sett: 1, cairnrow: 2, hut: 1 };

/** The place whose piece stands at tile (tx, ty), if any (the lookout is tall, a row is wide: all their tiles count). */
export function placeAt(g: Game, tx: number, ty: number): PlaceSite | undefined {
  for (const p of sites(g)) {
    const kind = placeDef(p)?.kind ?? '';
    const tall = TALL[kind] ?? 0;
    if (Math.abs(p.x - tx) <= (WIDE[kind] ?? 0) && ty <= p.y && ty >= p.y - tall) return p;
  }
  return undefined;
}

/** Does the place still have something for the player (drives the hover line and the map pin)? */
export function placeSpent(g: Game, id: string): boolean {
  // a realm site: a land's cairn shares the Wayfarer's Cairn's stone of the day; a realm prop only shows its state
  if (id.startsWith(REALM_PLACE_PREFIX)) return /_cairn_\d+$/.test(id) ? usedToday(g, 'gw_cairn') : false;
  if (LAND[id]) return landPlate(g, id)!.spent;
  if (omenReady(g, id)) return false;
  if (PLACE[id]?.kind === 'hive') return usedToday(g, id);
  if (PLACE[id]?.kind === 'pool') return !!poolState(g, id).sunk && !poolState(g, id).days;
  if (id === 'gw_cairn' || id === 'mf_shrine' || id === 'ar_forge' || id === 'ww_harp' || id === 'mf_lantern') return usedToday(g, id);
  if (id === 'ar_beacon') return beaconLit(g) && usedToday(g, id);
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
    const p = farPlace(g, id);
    if (p && !placeFound(g, id)) out.push(fill(LOOKOUT_VIEW[id === 'gw_cache' ? 'cache' : id === 'gw_den' ? 'den' : 'cairn'], { dir: dir(p.x + 0.5, p.y + 0.5) }));
  }
  const out1 = g.s.agents.filter((a) => a.online && g.world.zoneAt(a.x, a.y) === 1).length;
  if (out1 >= 2) out.push(fill(LOOKOUT_VIEW.crowd, { n: out1 }));
  if (lampHung(g) && lampLit(g)) out.push(thirdLight(g) ? LOOKOUT_VIEW.third : LOOKOUT_VIEW.north);
  if (!out.length) out.push(LOOKOUT_VIEW.calm);
  return out;
}

/** This player's lamp hangs on the lookout's rail: the last step of `q_light_past_the_wall` is done, claimed or not. */
export function lampHung(g: Game): boolean {
  const q = g.p.quests;
  const run = q?.a[LAMP_QUEST];
  return !!q?.d.includes(LAMP_QUEST) || (!!run && run.s >= QUEST[LAMP_QUEST]?.steps.length);
}
const LAMP_QUEST = 'q_light_past_the_wall';
/** This player's second sack hangs at the ring: `q_second_sack` is past its third step, claimed or not. */
export function secondSack(g: Game): boolean {
  const q = g.p.quests;
  const run = q?.a[SACK_QUEST];
  return !!q?.d.includes(SACK_QUEST) || (!!run && run.s >= 3);
}
const SACK_QUEST = 'q_second_sack';
/** This player sees the third light past the far one: `q_three_lights` has its last step done, claimed or not. */
export function thirdLight(g: Game): boolean {
  const q = g.p.quests;
  const run = q?.a[THIRD_QUEST];
  return !!q?.d.includes(THIRD_QUEST) || (!!run && run.s >= QUEST[THIRD_QUEST]?.steps.length);
}
const THIRD_QUEST = 'q_three_lights';
/** It burns from Dusk to Dawn. */
export const lampLit = (g: Game): boolean => timeOfDay(dayPhase(g.wallClock())).part !== 'Day';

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
  g.credit(refOf(g), gold, 'places');
  g.ledger('in', 'places', gold);
  for (const it of goods) g.giveFound('places', it.id, it.qty);
  const list = goods.map((it) => `${it.qty} ${MAT[it.id].name}`).join(', ');
  g.toast(`${what}: ${fmtGold(gold)}, ${list}.`, '#ffcf6a');
  g.float(site.x + 0.5, site.y - 0.4, `+${gold}g`, '#ffd47a');
  g.emit('inv');
}

const BOON_WORDS: Partial<Record<string, string>> = { gatherSpeed: '% gathering speed', dmgPct: '% damage', armorPct: '% armor', xpGain: '% experience' };

/** This season's line for a place, said when it is used (SEASON_LORE), if it has one. */
function seasonNote(g: Game, id: string) {
  const se = currentSeason(g).def;
  const line = SEASON_LORE[id]?.[se.id];
  if (line) g.system(`${se.icon} ${line}`, se.color);
}

/** A place's seasonal offering (SEASON_GIFTS): once in each turn of its season. True if one was given. */
function seasonGift(g: Game, save: PlacesSave, id: string): boolean {
  const gift = SEASON_GIFTS[id];
  const se = currentSeason(g);
  if (!gift || se.def.id !== gift.season) return false;
  const ss = (save.ss ??= {});
  if (ss[id] === se.idx) return false;
  ss[id] = se.idx;
  g.giveFound('places', gift.id, gift.qty);
  g.system(gift.text, se.def.color);
  g.toast(`A ${se.def.name.replace(/^The /, '')} offering: ${gift.qty} ${MAT[gift.id].name}.`, se.def.color);
  g.emit('inv');
  return true;
}

/** A timed boon from a place (it rides in the tonic list; a fresh one replaces the old). */
function grantBoon(g: Game, id: string, lead: string) {
  const b = BOONS[id];
  const list = (g.p.tonics ??= []).filter((t) => t.id !== id);
  list.push({ id, until: g.now + b.buff.dur });
  g.p.tonics = list;
  g.recalc();
  g.float(g.p.x, g.p.y - 1, b.name, b.color, true);
  const v = b.buff.value;
  const what = b.buff.stat === 'ward' ? `-${v}% damage taken` : `+${v}${BOON_WORDS[b.buff.stat] ?? '%'}`;
  g.toast(`${lead} ${b.name}: ${what} for ${Math.round(b.buff.dur / 60)} minutes.`, b.color);
  g.emit('equip');
}

const hoursLeft = (g: Game) => Math.ceil(untilNextDay(g.now) / 3600);

/** Use the place (the player stands by it). */
export function usePlace(g: Game, site: PlaceSite): PlaceUse {
  const def = placeDef(site);
  if ((!def && !site.realm) || g.delve) return 'none';
  if (dist(g.p.x, g.p.y, site.x + 0.5, site.y + 0.5) > PLACE_REACH) return 'far';
  if (site.realm || !def) return lookAtRealmSite(g, site);
  if (LAND[site.id]) return useFirstLand(g, site);
  // a passed omen waits to be read first (one click, one thing); the place's own use is the next click
  const om = RUNTIME.has(g) ? placeOmen(g, site.id) : undefined;
  if (om && om.endAt > 0 && !om.claimed) return readOmen(g, site, om);
  const save = ensurePlaces(mine(g));
  const first = !save.found.includes(site.id);
  switch (def.kind) {
    case 'lookout': {
      if (mark(save, site.id, true)) {
        // the first climb: the forest's corners show from up here, and stay marked on the map
        for (const p of g.world.places ?? []) if (!p.realm && placeZone(placeDef(p)) === 1) mark(save, p.id, false);
        g.system(PLACE_LORE[site.id], '#e8d8a8');
        g.toast('From the top you can see the woods for miles. Their hidden corners are now marked on your map (M).', '#e8d8a8');
      }
      for (const line of lookoutView(g, site)) g.system(line, '#cfe0f0');
      seasonNote(g, site.id);
      g.addFx('levelup', site.x + 0.5, site.y + 0.5);
      g.emit('sfx', 'pickup');
      g.emit('places');
      g.checkGoals();
      return 'climb';
    }
    case 'cairn': {
      // (a land's cairn on the big map shares the Wayfarer's Cairn's day, stones and seasons: one stone a day in all)
      const key = def.id;
      const day = realmDay(g.now);
      if (save.d[key] === day) {
        g.toast(`You laid your stone today. The road will remember it for ${Math.ceil(untilNextDay(g.now) / 3600)}h more.`, '#cccccc');
        return 'done';
      }
      save.d[key] = day;
      const stones = layStones(g);
      if (mark(save, site.id, true)) g.system(PLACE_LORE[key], '#e8d8a8');
      const b = BOONS[CAIRN_BOON];
      const list = (g.p.tonics ??= []).filter((t) => t.id !== CAIRN_BOON);
      list.push({ id: CAIRN_BOON, until: g.now + b.buff.dur });
      g.p.tonics = list;
      g.recalc();
      g.addFx('heal', site.x + 0.5, site.y + 0.5);
      g.float(g.p.x, g.p.y - 1, b.name, b.color, true);
      g.toast(`You lay a stone on the cairn (${stones} now). ${b.name}: +${b.buff.value}% armor for ${Math.round(b.buff.dur / 60)} minutes.`, b.color);
      seasonNote(g, key);
      seasonGift(g, save, key);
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
      g.credit(refOf(g), CACHE_GOLD, 'places');
      g.ledger('in', 'places', CACHE_GOLD);
      for (const it of CACHE_GOODS) g.giveFound('places', it.id, it.qty);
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
      const pp = playerPlaces(g);
      if (g.level('combat') < ROOTGRUBBER_ADVISED && !(g.now - pp.warnAt < WARN_FOR)) {
        pp.warnAt = g.now;
        g.toast(`Something huge snores in there. Combat ${ROOTGRUBBER_ADVISED}+ advised: click again to wake it anyway.`, '#ffb070');
        return 'warn';
      }
      wakeRootgrubber(g, site, placesRuntime(g));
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
      const shrine = farPlace(g, 'mf_shrine');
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
      seasonNote(g, site.id);
      seasonGift(g, save, site.id);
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
        g.giveFound('places', SHRINE_HERBS.id, SHRINE_HERBS.qty);
        g.toast(`You clear the reeds (${stage + 1}/${SHRINE_STAGES}). ${SHRINE_HERBS.qty} ${MAT[SHRINE_HERBS.id].name} came up tangled in the roots. The rest will have to wait for another day.`, '#9fd0c8');
        g.emit('inv');
        g.emit('sfx', 'pickup');
        g.checkGoals();
        return 'clear';
      }
      // the inscription whole: the still basin shows the fen's standing stones, and the keeper's box gives up its offerings
      const ring = nearest((g.world.rings ?? []).filter((r) => r.z === placeZone(def)), site.x, site.y);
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
        // (a click that feeds the fire for a quest, sent just after this, is not told it came for nothing)
        if (!actCounts(g, 'use', site.id)) g.toast(`The coals have shown you all they will today. They brighten again in ${hoursLeft(g)}h.`, '#cccccc');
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
      seasonNote(g, site.id);
      // in the Cinderwane the old fires under the hills breathe, and the coals burn hotter
      const hot = currentSeason(g).def.id === FORGE_SEASON_BOON.season;
      grantBoon(g, hot ? FORGE_SEASON_BOON.boon : FORGE_BOON, hot ? 'The coals roar up and the heat floods into your hands.' : 'The heat soaks into your hands.');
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
        seasonNote(g, site.id);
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
        // Quests Q9 (R5, "The Sleeper's Count"): while it runs, the back of any page gives up his count
        if (tallyDue(g)) tellTally(g);
        else g.toast('Only the stone is left. You have read this page.', '#cccccc');
        return 'done';
      }
      mark(save, site.id, true);
      // the pages tell his last days in the order they are found
      const k = Math.min(PAGE_TALE.length - 1, pagesFound(g) - 1);
      let text = PAGE_TALE[k];
      const lair = nearest((g.world.camps ?? []).filter((c) => c.zone === 4), site.x, site.y);
      text = lair ? fill(text, { leader: CAMP_KIND[4]?.leaderName ?? 'the Old One', dir: compass(site.x + 0.5, site.y + 0.5, lair.x + 0.5, lair.y + 0.5) }) : fill(text.replace(/ A corner of the page[^.]*\./, ''), { leader: CAMP_KIND[4]?.leaderName ?? 'the Old One' });
      g.system(`A page of a trapper's journal, weighted under a stone: ${text}`, '#e0eaf4');
      if (tallyDue(g)) tellTally(g);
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
    case 'beacon':
      return useBeacon(g, site, save);
    case 'harp':
      return useHarp(g, site, save);
    case 'lantern':
      return useLantern(g, site, save);
    case 'hive':
      return useHive(g, site, save);
    case 'pool':
      return usePool(g, site, save);
  }
  return 'none';
}

/**
 * The Bee Tree: once a realm day, a comb. With BEE_SMOKE in the bags the bees doze (comb and wax, and the first time
 * the honey-hunter's pouch); bare-handed, a comb and a faceful of stings (never below 1 health).
 */
/**
 * A realm prop (map2 R1.9: a beacon site, a threshold or crossing work): its mechanics are the realm's and come later,
 * so a click reads its state (the world says what it is: GameWorld.siteInfo) and pins it on the map.
 */
function lookAtRealmSite(g: Game, site: PlaceSite): PlaceUse {
  const info = g.world.siteInfo?.(site);
  if (!info) return 'none';
  const save = ensurePlaces(mine(g));
  const first = !save.found.includes(site.id);
  mark(save, site.id, true);
  if (first) g.system(`${info.name}.`, info.color);
  for (const line of info.lines) g.system(line, '#cfc6b0');
  g.toast(`${info.name}: ${info.lines[0] ?? ''}`, info.color);
  g.emit('places');
  return 'look';
}

function useHive(g: Game, site: PlaceSite, save: PlacesSave): PlaceUse {
  const day = realmDay(g.now);
  if (save.d[site.id] === day) {
    g.toast(`The bees are still cross with you. Try again in ${hoursLeft(g)}h.`, '#cccccc');
    return 'done';
  }
  if (g.p.hp <= 0) return 'none';
  save.d[site.id] = day;
  const first = mark(save, site.id, true);
  if (first) g.system(PLACE_LORE[site.id], '#e8d8a8');
  const smoked = countMat(g.p.inv, BEE_SMOKE.id) >= BEE_SMOKE.qty;
  if (smoked) {
    removeMat(g.p.inv, BEE_SMOKE.id, BEE_SMOKE.qty);
    g.ledgerGoods('out', 'places', BEE_SMOKE.id, BEE_SMOKE.qty);
    for (const it of BEE_SMOKED) g.giveFound('places', it.id, it.qty);
    g.system(BEE_TALE.smoke, '#f0d080');
    g.toast(`You smoke the bees out with ${matList(BEE_SMOKE)}: ${BEE_SMOKED.map(matList).join(', ')}.`, MAT.honeycomb.color);
    g.addFx('heal', site.x + 0.5, site.y + 0.5);
  } else {
    for (const it of BEE_BARE) g.giveFound('places', it.id, it.qty);
    const sting = Math.max(1, Math.round(g.stats.maxHp * BEE_STING));
    g.p.hp = Math.max(1, g.p.hp - sting);
    g.lastHurt = g.now;
    g.floatSeen(g.p.x, g.p.y - 0.9, `-${sting}`, '#ff5555');
    g.floatSeen(g.p.x, g.p.y - 1.4, 'Bzzz!', '#f0d080', true);
    g.system(BEE_TALE.bare, '#ffb070');
    g.toast(`Stung! ${BEE_BARE.map(matList).join(', ')}. With ${matList(BEE_SMOKE)} for smoke, the bees would doze and give up their wax too.`, '#ffb070');
    g.emit('hurt');
  }
  // the honey-hunter's pouch waits behind the comb for whoever smokes the bees out first
  if (smoked && !placeStage(g, site.id)) {
    setStage(save, site.id, 1);
    g.system(BEE_TALE.first, '#e8d8a8');
    giveGoods(g, BEE_FIRST_GOLD, BEE_FIRST_GOODS, "In the honey-hunter's pouch", site);
  }
  g.emit('sfx', smoked ? 'pickup' : 'hit');
  g.emit('inv');
  g.emit('places');
  g.checkGoals();
  return smoked ? 'smoke' : 'stung';
}

const matList = (it: { id: string; qty: number }) => `${it.qty} ${MAT[it.id].name}`;

/** The Old Beacon: raked, fuelled, lit (a stage a click, the last two wanting Ashwood and a Cinder Core), then tended daily. */
function useBeacon(g: Game, site: PlaceSite, save: PlacesSave): PlaceUse {
  const stage = placeStage(g, site.id);
  const fx = () => g.addFx('heal', site.x + 0.5, site.y + 0.5);
  if (mark(save, site.id, true)) g.system(PLACE_LORE[site.id], '#e8d8a8');
  g.emit('places');
  if (stage === 0) {
    setStage(save, site.id, 1);
    g.system(BEACON_TALE[0], '#ffd0a0');
    g.toast(fill(BEACON_NEED[0], { qty: BEACON_FUEL.qty, mat: MAT[BEACON_FUEL.id].name }), '#ffc890');
    fx();
    g.emit('sfx', 'pickup');
    g.checkGoals();
    return 'rake';
  }
  if (stage < BEACON_LIT) {
    const want = stage === 1 ? BEACON_FUEL : BEACON_FLAME;
    const have = countMat(g.p.inv, want.id);
    if (have < want.qty) {
      const need = stage === 1 ? fill(BEACON_NEED[0], { qty: want.qty, mat: MAT[want.id].name }) : fill(BEACON_NEED[1], { mat: MAT[want.id].name });
      g.toast(`${need} (You have ${have}.)`, '#ffc890');
      return 'need';
    }
    removeMat(g.p.inv, want.id, want.qty);
    g.ledgerGoods('out', 'places', want.id, want.qty);
    g.emit('inv');
    if (stage === 1) {
      setStage(save, site.id, 2);
      g.system(BEACON_TALE[1], '#ffd0a0');
      g.toast(`${matList(want)} stacked in the basket. ${fill(BEACON_NEED[1], { mat: MAT[BEACON_FLAME.id].name })}`, '#ffc890');
      fx();
      g.emit('sfx', 'pickup');
      g.checkGoals();
      return 'fuel';
    }
    // lit again: the warden's ember, a little coin, Beaconwatch; and far off the Banked Forge seems to answer
    setStage(save, site.id, BEACON_LIT);
    save.d[site.id] = realmDay(g.now);
    g.system(BEACON_TALE[2], '#ffd0a0');
    const forge = farPlace(g, 'ar_forge');
    if (forge) {
      mark(save, forge.id, false);
      g.system(fill(BEACON_ANSWER, { dir: compass(site.x + 0.5, site.y + 0.5, forge.x + 0.5, forge.y + 0.5) }), '#ffc890');
    }
    const it = makeUnique(g.r, UNIQUE[BEACON_UNIQUE], BEACON_ILVL);
    g.dropLoot(site.x + 0.5, site.y + 1.3, { kind: 'item', item: it }, 0);
    g.credit(refOf(g), BEACON_GOLD, 'places');
    g.ledger('in', 'places', BEACON_GOLD);
    g.float(site.x + 0.5, site.y - 0.8, `+${BEACON_GOLD}g`, '#ffd47a');
    g.system(`The warden's ember lies at your feet: ${it.name}. And in the niche beside it, ${fmtGold(BEACON_GOLD)} in old coin.`, '#ffcf6a');
    grantBoon(g, BEACON_BOON, 'The beacon burns.');
    g.addFx('levelup', site.x + 0.5, site.y + 0.5);
    g.emit('sfx', 'rare');
    g.checkGoals();
    return 'light';
  }
  const day = realmDay(g.now);
  if (save.d[site.id] === day) {
    g.toast(`The beacon burns well. It will want tending again in ${hoursLeft(g)}h.`, '#cccccc');
    return 'done';
  }
  save.d[site.id] = day;
  for (const line of beaconView(g, site)) g.system(line, '#ffc890');
  seasonNote(g, site.id);
  seasonGift(g, save, site.id);
  grantBoon(g, BEACON_BOON, 'You feed the beacon and keep watch a while.');
  fx();
  g.emit('sfx', 'pickup');
  g.checkGoals();
  return 'tend';
}

/** What the tended beacon's smoke shows: an open rift, and the realm's next (or present) colossus. Real things only. */
export function beaconView(g: Game, site: PlaceSite): string[] {
  // (a zone's name mid-sentence: "in the Greenwood", "toward the Ashen Reach")
  const zn = (z: number) => (ZONES[z]?.name ?? 'the wilds').replace(/^The /, 'the ');
  const out: string[] = [];
  const cx = site.x + 0.5;
  const cy = site.y + 0.5;
  const R = g.s.rift;
  if (R.active) out.push(fill(BEACON_VIEW.rift, { zone: zn(R.zone), dir: compass(cx, cy, R.x, R.y) }));
  const wb = activeWorldBoss(g);
  if (wb) out.push(fill(BEACON_VIEW.live, { boss: wb.boss.name, zone: zn(wb.def.zone), dir: compass(cx, cy, wb.boss.x, wb.boss.y) }));
  else {
    const nx = nextWorldBoss(g);
    const m = Math.max(1, Math.ceil((nx.at - g.now) / 60));
    out.push(fill(m <= 20 ? BEACON_VIEW.soon : BEACON_VIEW.later, { zone: zn(nx.def.zone), m: m === 1 ? '1 minute' : `${m} minutes` }));
  }
  return out;
}

/** The Windharp: a new string from hide on three different realm days; then its season's tune once a day. */
function useHarp(g: Game, site: PlaceSite, save: PlacesSave): PlaceUse {
  const day = realmDay(g.now);
  const stage = placeStage(g, site.id);
  if (save.d[site.id] === day) {
    g.toast(stage >= HARP_STAGES ? `The strings hum on without you. Listen again in ${hoursLeft(g)}h.` : `Your new string is still settling in the cold. Tie on the next in ${hoursLeft(g)}h.`, '#cccccc');
    return 'done';
  }
  if (mark(save, site.id, true)) g.system(PLACE_LORE[site.id], '#e8d8a8');
  g.emit('places');
  const se = currentSeason(g).def;
  const tune = () => {
    seasonNote(g, site.id);
    grantBoon(g, HARP_BOON[se.id] ?? HARP_BOON.stillwhite, 'You listen until the tune is in your bones.');
  };
  if (stage >= HARP_STAGES) {
    save.d[site.id] = day;
    tune();
    g.addFx('heal', site.x + 0.5, site.y + 0.5);
    g.emit('sfx', 'pickup');
    g.checkGoals();
    return 'listen';
  }
  const have = countMat(g.p.inv, HARP_STRING.id);
  if (have < HARP_STRING.qty) {
    g.toast(`A new string wants ${matList(HARP_STRING)} to twist it from (you have ${have}). ${HARP_STAGES - stage} strings still hang snapped.`, '#cfe0f0');
    return 'need';
  }
  removeMat(g.p.inv, HARP_STRING.id, HARP_STRING.qty);
  g.ledgerGoods('out', 'places', HARP_STRING.id, HARP_STRING.qty);
  g.emit('inv');
  save.d[site.id] = day;
  setStage(save, site.id, stage + 1);
  g.system(HARP_TALE[stage], '#e0eaf4');
  g.addFx('heal', site.x + 0.5, site.y + 0.5);
  if (stage + 1 < HARP_STAGES) {
    g.toast(`You restring the harp (${stage + 1}/${HARP_STAGES}). The new string must settle in the cold for a day before the next.`, '#cfe0f0');
    g.emit('sfx', 'pickup');
    g.checkGoals();
    return 'string';
  }
  // all six strings: the home-call carries down the ridge to the sleeper, and the hollow behind the post gives up its ring
  const sl = farPlace(g, 'ww_sleeper');
  if (sl) {
    mark(save, sl.id, false);
    g.system(fill(HARP_ECHO, { dir: compass(site.x + 0.5, site.y + 0.5, sl.x + 0.5, sl.y + 0.5) }), '#cfe0f0');
  }
  g.system(HARP_FOUND, '#e0eaf4');
  const it = makeUnique(g.r, UNIQUE[HARP_UNIQUE], HARP_ILVL);
  g.dropLoot(site.x + 0.5, site.y + 1.3, { kind: 'item', item: it }, 0);
  giveGoods(g, HARP_GOLD, HARP_GOODS, "In the herder's purse", site);
  tune();
  g.addFx('levelup', site.x + 0.5, site.y + 0.5);
  g.emit('sfx', 'rare');
  g.checkGoals();
  return 'sing';
}

/** The Stilt Lantern: scraped, filled with Mirewort, lit, on three different realm days; then trimmed once a day. */
function useLantern(g: Game, site: PlaceSite, save: PlacesSave): PlaceUse {
  const day = realmDay(g.now);
  const stage = placeStage(g, site.id);
  if (save.d[site.id] === day) {
    g.toast(stage >= LANTERN_STAGES ? `The lantern burns its Mirewort low and steady. Trim it again in ${hoursLeft(g)}h.` : `The wick is still drinking. Come back in ${hoursLeft(g)}h.`, '#cccccc');
    return 'done';
  }
  if (mark(save, site.id, true)) g.system(PLACE_LORE[site.id], '#e8d8a8');
  g.emit('places');
  const fx = () => g.addFx('heal', site.x + 0.5, site.y + 0.5);
  if (stage >= LANTERN_STAGES) {
    save.d[site.id] = day;
    for (const line of lanternView(g, site)) g.system(line, '#d8e8a0');
    seasonNote(g, site.id);
    grantBoon(g, LANTERN_BOON, 'You trim the wick and watch the light lie out over the water.');
    fx();
    g.emit('sfx', 'pickup');
    g.checkGoals();
    return 'tend';
  }
  if (stage === 1) {
    const have = countMat(g.p.inv, LANTERN_OIL.id);
    if (have < LANTERN_OIL.qty) {
      g.toast(`Its well wants ${matList(LANTERN_OIL)}, dried, to burn (you have ${have}).`, '#d8e8a0');
      return 'need';
    }
    removeMat(g.p.inv, LANTERN_OIL.id, LANTERN_OIL.qty);
    g.ledgerGoods('out', 'places', LANTERN_OIL.id, LANTERN_OIL.qty);
    g.emit('inv');
  }
  save.d[site.id] = day;
  setStage(save, site.id, stage + 1);
  if (stage < 2) {
    g.system(LANTERN_TALE[stage], '#d8e8a0');
    g.toast(stage === 0 ? `The panes are clean (1/${LANTERN_STAGES}). Tomorrow its well will want ${matList(LANTERN_OIL)}.` : `The well is full (2/${LANTERN_STAGES}). Tomorrow the wick will take a flame.`, '#d8e8a0');
    fx();
    g.emit('sfx', 'pickup');
    g.checkGoals();
    return stage === 0 ? 'clear' : 'fuel';
  }
  // lit: the path through the fog to the shrine, Hesk's tin, Lampwright's Path
  const shrine = farPlace(g, 'mf_shrine');
  const dir = shrine ? `to the ${compass(site.x + 0.5, site.y + 0.5, shrine.x + 0.5, shrine.y + 0.5)}` : 'somewhere out in the fog';
  if (shrine) mark(save, shrine.id, false);
  g.system(fill(LANTERN_TALE[2], { dir }), '#d8e8a0');
  giveGoods(g, LANTERN_GOLD, LANTERN_GOODS, "In Hesk's tin", site);
  grantBoon(g, LANTERN_BOON, 'The lantern burns again.');
  g.addFx('levelup', site.x + 0.5, site.y + 0.5);
  g.emit('sfx', 'rare');
  g.checkGoals();
  return 'light';
}

/** What the lit lantern shows: an open rift, a colossus abroad, a held camp in the Mirefen. Real things only, up to 3. */
export function lanternView(g: Game, site: PlaceSite): string[] {
  const cx = site.x + 0.5;
  const cy = site.y + 0.5;
  const out: string[] = [];
  const R = g.s.rift;
  if (R.active) out.push(fill(LANTERN_VIEW.rift, { dir: compass(cx, cy, R.x, R.y) }));
  const wb = activeWorldBoss(g);
  if (wb) out.push(fill(LANTERN_VIEW.boss, { boss: wb.boss.name, dir: compass(cx, cy, wb.boss.x, wb.boss.y) }));
  const held = nearest((g.world.camps ?? []).filter((c) => c.zone === 2 && campHeld(g, c.i)), cx, cy);
  if (held) out.push(fill(LANTERN_VIEW.camp, { camp: campKind(held).name, dir: compass(cx, cy, held.x + 0.5, held.y + 0.5) }));
  return out.length ? out : [LANTERN_VIEW.calm];
}

/** Read a passed omen (once): a line of lore and a boon, Kept Watch if the player helped beat what it warned of. */
function readOmen(g: Game, site: PlaceSite, om: Omen): PlaceUse {
  om.claimed = true;
  saveOmens(g);
  mark(ensurePlaces(mine(g)), site.id, false);
  const threat = om.kind === 'rift' ? `a rift and ${om.threat}` : om.threat;
  g.system(fill(om.kept ? OMEN_READ.kept : OMEN_READ.heeded, { place: PLACE[site.id]?.name ?? 'The place', threat }), om.kept ? '#ffe0a0' : '#e0c8ff');
  grantBoon(g, om.kept ? OMEN_BOON_KEPT : OMEN_BOON, om.kept ? 'You kept watch with it.' : 'You heed the omen.');
  g.addFx('levelup', site.x + 0.5, site.y + 0.5);
  g.emit('sfx', 'pickup');
  g.emit('places');
  return 'omen';
}

/** Goal marker spots of an overworld (goalmarker.ts, built once per world): the places by id, the first-tier
 * warrens ('warren') and the Hollow Stair's mouth ('stair'). */
const SPOTS = new WeakMap<GameWorld, MarkerSpot[]>();
/** A chunked realm's list is made again as its awake chunks change (`layoutRev`). */
const SPOTS_REV = new WeakMap<GameWorld, number>();
export function markerSpots(w: GameWorld): MarkerSpot[] {
  let spots = SPOTS.get(w);
  if (spots && SPOTS_REV.get(w) === w.layoutRev) return spots;
  spots = [];
  if (w.layoutRev !== undefined) SPOTS_REV.set(w, w.layoutRev);
  for (const p of w.places ?? []) spots.push({ kind: p.id, x: p.x + 0.5, y: p.y + 0.5, label: placeDef(p)?.name ?? p.name ?? p.id });
  // a chunked realm's places whose chunk sleeps: about where they stand
  if (w.placeSpot)
    for (const d of [...PLACES, ...WILD_LANDS]) {
      const at = (w.places ?? []).some((p) => p.id === d.id) ? null : w.placeSpot(d.id);
      if (at) spots.push({ kind: d.id, x: at.x + 0.5, y: at.y + 0.5, label: d.name });
    }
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

/** A landmark's omen (runtime): a rift or a colossus came within OMEN_RANGE of it. */
export interface Omen {
  site: string;
  kind: 'rift' | 'boss';
  /** Which event it answers (the rift's close time, the colossus's leave time): one omen per event and place. */
  key: string;
  /** The rift's boss or the colossus, by name. */
  threat: string;
  at: number;
  /** When the threat passed (0 while it is still abroad). */
  endAt: number;
  /** The player's rifts / colossi beaten when it began: more by the end means they helped beat it. */
  mark: number;
  kept: boolean;
  claimed: boolean;
}

/** What the omen clock needs of an omen: the event it answers and when that passed (0: still abroad). */
type OmenClock = Pick<Omen, 'key' | 'endAt'>;

/** The realm's own places (one per Game): adventurers' visits and lines, the awake boar, the omens' realm half. */
interface PlacesRuntime {
  r: RNG;
  check: number;
  boar: Monster | null;
  /** Who woke him: the player's ref ('' before the first wake). */
  boarBy: Ref;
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
  /** Combs adventurers took at the Bee Tree. */
  combs: number;
  /**
   * The omens the realm answered, by place id (an adventurer's deed and line, the log), whoever is online; it starts
   * and passes by the players' own rule (`omenAge`, `omenDue`). The last omen check, and a short log of them (the
   * Chronicle reads it).
   */
  omens: Map<string, OmenClock>;
  omenCheck: number;
  omenLog: { t: number; site: string; kind: 'rift' | 'boss'; threat: string }[];
}

/** One player's places (not saved, but for the unread omens in `PlacesSave.om`): S3.3b. */
export interface PlayerPlaces {
  /** When the last under-levelled click on the wallow warned them. */
  warnAt: number;
  /** Their omens by place id. */
  omens: Map<string, Omen>;
  /** No two omen lines in their chat closer than this. */
  nextOmenNote: number;
}

const RUNTIME = new WeakMap<Game, PlacesRuntime>();
const PLAYER = new WeakMap<Actor, PlayerPlaces>();

export function placesRuntime(g: Game): PlacesRuntime {
  let rt = RUNTIME.get(g);
  if (!rt) {
    rt = {
      r: new RNG((Math.floor(g.s.time) ^ 0x3c51a7) >>> 0), check: -1, boar: null, boarBy: '', nextVisitAt: g.now + 40, nextWildAt: -1, nextChatAt: 0, done: new Map(), coarse: 0, visits: 0, wildVisits: 0, wakes: 0, combs: 0,
      omens: new Map(), omenCheck: -1e9, omenLog: [],
    };
    // omens the realm answered before the game was last saved: a shared realm keeps them (S3.6c); solo they are known by the
    // player's unread ones (the latest per place)
    for (const [id, [key, endAt]] of Object.entries(g.s.omens ?? {})) rt.omens.set(id, { key, endAt });
    for (const a of g.roster)
      for (const o of a.mine.places?.om ?? []) {
        const c = rt.omens.get(o.site);
        if (!c || (c.endAt > 0 && (o.endAt === 0 || o.endAt > c.endAt))) rt.omens.set(o.site, { key: o.key, endAt: o.endAt });
      }
    RUNTIME.set(g, rt);
  }
  return rt;
}

/** The acting player's places runtime. */
export function playerPlaces(g: Game): PlayerPlaces {
  let pp = PLAYER.get(g.actor);
  if (!pp) {
    placesRuntime(g); // (the realm's starts with the first player's, so its visits' rng starts when it always did)
    pp = { warnAt: -1e9, omens: new Map(), nextOmenNote: 0 };
    // omens left unread when the player last left: back, glowing and readable as before
    for (const o of mine(g).places?.om ?? []) if (!pp.omens.has(o.site)) pp.omens.set(o.site, { ...o, claimed: false });
    PLAYER.set(g.actor, pp);
  }
  return pp;
}

/** The awake Old Rootgrubber, if any. */
export function rootgrubber(g: Game): Monster | null {
  const b = RUNTIME.get(g)?.boar;
  return b && !b.dead ? b : null;
}

/**
 * Per frame from Game's realm phase (throttled): each player pins the places they walk past; the omens; Old Rootgrubber
 * settles once his players leave. Skipped while every player is below the Stair (solo: while the player is).
 */
export function placesTick(g: Game, force = false) {
  sackTick(g);
  if (everyBelow(g)) return;
  const rt = placesRuntime(g);
  if (!force && Math.abs(g.now - rt.check) < 0.25) return;
  rt.check = g.now;
  const list = g.world.places ?? [];
  if (!list.length) return;
  g.eachPlayer(() => seePlaces(g, list));
  omensTick(g, rt, force);
  settleBoar(g, rt);
  poolTick(g);
}

/** Is `a` one of the awake Old Rootgrubber's players: who woke him, or who has struck him? */
const boarPlayer = (rt: PlacesRuntime, m: Monster, a: Actor): boolean => a.ref === rt.boarBy || m.contrib.has(a.ref);

/** Realm: once none of his players is alive, above ground and within SLEEP_RANGE of the wallow, he goes back to sleep. */
function settleBoar(g: Game, rt: PlacesRuntime) {
  if (rt.boar?.dead) rt.boar = null;
  const m = rt.boar;
  const den = m && placeSite(g, 'gw_den');
  if (!m || !den) return;
  for (const a of g.roster) {
    if (a.rt.delve || !boarPlayer(rt, m, a)) continue;
    const c = charOf(g, a);
    if (c.hp > 0 && dist(c.x, c.y, den.x + 0.5, den.y + 0.5) <= SLEEP_RANGE) return;
  }
  // they walked off (or woke up in town): it lumbers back into the wallow to sleep it off
  m.dead = true;
  rt.boar = null;
  for (const a of g.roster) if (boarPlayer(rt, m, a)) g.withActor(a, () => g.system('Old Rootgrubber lumbers back into the wallow, still grumbling.', '#d8cfb0'));
}

/** The acting player pins the places they walk close to (never while below the Stair: its floors are another map). */
function seePlaces(g: Game, list: readonly PlaceSite[]) {
  if (g.delve) return;
  const p = g.p;
  for (const s of list) {
    const d = dist(p.x, p.y, s.x + 0.5, s.y + 0.5);
    if (s.id === 'fl_hut') hutWarn(g, d);
    if (d > SEE_RANGE || placeSeen(g, s.id)) continue;
    mark(ensurePlaces(mine(g)), s.id, false);
    g.emit('places');
  }
}

/** The acting player's omen at a place right now (live or passed and still readable), if any (a reloaded game's too). */
export const placeOmen = (g: Game, id: string): Omen | undefined => (PLAYER.get(g.actor) ?? (mine(g).places?.om?.length ? playerPlaces(g) : undefined))?.omens.get(id);

/** Keep the acting player's unread omens in their save (PlacesSave.om), so a reload finds them where they were. */
function saveOmens(g: Game) {
  const pp = PLAYER.get(g.actor);
  if (!pp) return;
  const list: OmenSave[] = [];
  for (const o of pp.omens.values()) if (!o.claimed) list.push({ site: o.site, kind: o.kind, key: o.key, threat: o.threat, at: o.at, endAt: o.endAt, mark: o.mark, kept: o.kept });
  if (!list.length && !mine(g).places?.om) return;
  const save = ensurePlaces(mine(g));
  if (list.length) save.om = list;
  else delete save.om;
}
/** Is there a passed, unread omen at this place (a click reads it)? */
export const omenReady = (g: Game, id: string): boolean => {
  const om = placeOmen(g, id);
  return !!om && om.endAt > 0 && !om.claimed;
};
const omenCount = (g: Game, kind: Omen['kind']) => (kind === 'rift' ? g.p.stats.rifts : g.p.stats.worldBosses ?? 0);

/** The events omens answer right now ('' for none): one key per rift opening and per colossus. */
interface OmenKeys {
  rift: string;
  boss: string;
}

/** Where an omen stands: its threat abroad, just gone, passed and lingering for OMEN_AFTER, or faded. */
function omenAge(g: Game, om: OmenClock, live: OmenKeys): 'live' | 'passes' | 'waits' | 'gone' {
  if (om.endAt === 0) return om.key === live.rift || om.key === live.boss ? 'live' : 'passes';
  return g.now - om.endAt > OMEN_AFTER || g.now < om.endAt ? 'gone' : 'waits';
}

/** The omen that starts at a place whose omen is `cur`, given the threats within its range ('' for none): never over a
 * live one, never twice for one event, the rift first. */
function omenDue(cur: OmenClock | undefined, near: OmenKeys): Omen['kind'] | null {
  if (cur && cur.endAt === 0) return null;
  if (near.rift && cur?.key !== near.rift) return 'rift';
  return near.boss && cur?.key !== near.boss ? 'boss' : null;
}

/**
 * Once a second (live, overworld): the landmarks feel the realm's rift and colossus. A threat within OMEN_RANGE of one
 * starts its omen; when the threat is gone (beaten, collapsed, or walked off) the omen has passed and lingers for
 * OMEN_AFTER, readable once. Read from the live rift and boss only: deterministic, a handful of distance checks.
 * S3.3b: each player (not those below) has their own omen of it (its lore line, whether they helped, read or not),
 * starting when they are first here for it; the realm answers it once (`realmOmen`), whoever is online.
 */
function omensTick(g: Game, rt: PlacesRuntime, force = false) {
  if (!force && g.now - rt.omenCheck < 1 && g.now >= rt.omenCheck) return;
  rt.omenCheck = g.now;
  const R = g.s.rift;
  const wb = activeWorldBoss(g);
  const live: OmenKeys = { rift: R.active ? `rift:${R.closesAt}` : '', boss: wb ? `boss:${wb.leavesAt}` : '' };
  g.eachPlayer(() => agePlayerOmens(g, live));
  for (const [id, om] of rt.omens) {
    const age = omenAge(g, om, live);
    if (age === 'live' || age === 'waits') continue;
    if (age === 'passes') om.endAt = g.now;
    else rt.omens.delete(id);
    keepRealmOmens(g, rt);
  }
  if (!live.rift && !live.boss) return;
  for (const id of OMEN_SITES) {
    const site = placeSite(g, id);
    if (!site) continue;
    const near = (key: string, x: number, y: number) => (key && dist(site.x + 0.5, site.y + 0.5, x, y) <= OMEN_RANGE ? key : '');
    const by: OmenKeys = { rift: near(live.rift, R.x, R.y), boss: wb ? near(live.boss, wb.boss.x, wb.boss.y) : '' };
    if (!by.rift && !by.boss) continue;
    const threat = { rift: R.bossName, boss: wb?.boss.name ?? '' };
    g.eachPlayer(() => {
      const kind = g.delve ? null : omenDue(playerPlaces(g).omens.get(id), by);
      if (kind) startOmen(g, site, kind, by[kind], threat[kind]);
    });
    const kind = omenDue(rt.omens.get(id), by);
    if (kind) realmOmen(g, rt, site, kind, by[kind], threat[kind]);
  }
}

/**
 * S3.6c: a shared realm keeps the events it answered (`GameState.omens`): after a restart, whoever comes back first, no
 * adventurer answers one twice. Solo they are not saved: the player's own unread omens tell (`placesRuntime`).
 */
function keepRealmOmens(g: Game, rt: PlacesRuntime) {
  if (!g.keeper && g.roster.length < 2) return;
  if (rt.omens.size) g.s.omens = Object.fromEntries([...rt.omens].map(([id, o]) => [id, [o.key, o.endAt]]));
  else delete g.s.omens;
}

/** S3.6c: `GameState.omens` of a save, repaired: only known landmarks, each with an event and a time. */
export function ensureRealmOmens(s: Pick<GameState, 'omens'>) {
  const raw: unknown = s.omens;
  const ok = Object.entries(raw && typeof raw === 'object' ? raw : {}).filter(
    ([id, v]) => (OMEN_SITES as readonly string[]).includes(id) && Array.isArray(v) && typeof v[0] === 'string' && Number.isFinite(v[1]) && v[1] >= 0,
  );
  if (ok.length) s.omens = Object.fromEntries(ok.map(([id, v]) => [id, [v[0], v[1]]]));
  else delete s.omens;
}

/** The acting player's omens pass with their threat (kept if they helped beat it) and fade. */
function agePlayerOmens(g: Game, live: OmenKeys) {
  if (g.delve) return;
  const { omens } = playerPlaces(g);
  for (const om of omens.values()) {
    const age = omenAge(g, om, live);
    if (age === 'live' || age === 'waits') continue;
    if (age === 'passes') {
      om.endAt = g.now;
      om.kept = omenCount(g, om.kind) > om.mark;
    } else omens.delete(om.site);
    saveOmens(g);
    g.emit('places');
  }
}

/** The acting player's omen of a threat near `site`: theirs to read once it has passed. */
function startOmen(g: Game, site: PlaceSite, kind: Omen['kind'], key: string, threat: string) {
  const pp = playerPlaces(g);
  pp.omens.set(site.id, { site: site.id, kind, key, threat, at: g.now, endAt: 0, mark: omenCount(g, kind), kept: false, claimed: false });
  saveOmens(g);
  g.emit('places');
  // a line of lore, when the player knows the place or is out near it
  const near = dist(g.p.x, g.p.y, site.x + 0.5, site.y + 0.5) < 40;
  if ((placeSeen(g, site.id) || near) && g.now >= pp.nextOmenNote) {
    pp.nextOmenNote = g.now + 20;
    g.system(fill(OMEN_LORE[site.id]?.[kind] ?? '', { boss: threat }), kind === 'rift' ? '#d8a8ff' : '#ffb090');
  }
}

/** The realm's half of an omen, once per event and place: the Chronicle's log, and the adventurer who saw it. */
function realmOmen(g: Game, rt: PlacesRuntime, site: PlaceSite, kind: Omen['kind'], key: string, threat: string) {
  rt.omens.set(site.id, { key, endAt: 0 });
  keepRealmOmens(g, rt);
  rt.omenLog.push({ t: g.now, site: site.id, kind, threat });
  if (rt.omenLog.length > 24) rt.omenLog.shift();
  // an adventurer close by saw it happen: they remember it, and may say so
  let who: AgentState | null = null;
  let bd = 18;
  for (const a of g.s.agents) {
    if (!a.online || a.hp <= 0) continue;
    const d = dist(a.x, a.y, site.x + 0.5, site.y + 0.5);
    if (d < bd) ((bd = d), (who = a));
  }
  if (!who) return;
  const name = PLACE[site.id]?.name ?? 'the old place';
  g.sim.recordDeed(who, kind === 'rift' ? `Saw ${name} flare for a rift.` : `Saw ${name} stir as ${threat} passed.`);
  say(g, rt, who, fill(rt.r.pick(OMEN_LINES[kind]), { place: name, boss: threat }));
}

/** A click on the wallow: Old Rootgrubber heaves out of the bracken next to the player. */
function wakeRootgrubber(g: Game, den: PlaceSite, rt: PlacesRuntime) {
  const [ax, ay] = foeTile(g, den.x, den.y);
  const m = g.spawnLoose(ROOTGRUBBER, ROOTGRUBBER_LEVEL, ax + 0.5, ay + 0.5);
  m.place = 'gw_den';
  m.homeX = den.x + 0.5;
  m.homeY = den.y + 1.5;
  m.target = refOf(g);
  rt.boar = m;
  rt.boarBy = refOf(g);
  rt.wakes++;
  g.system('You poke a stick into the wallow. The bracken heaves. Old Rootgrubber, the biggest boar in the Greenwood, wakes in a foul temper!', '#ffb070');
  g.toast('Old Rootgrubber wakes!', '#ffb070');
  g.floatSeen(m.x, m.y - 1.4, 'SNORT!', '#ffb070', true);
  g.emit('sfx', 'rare');
}

/** Game.killMonster hook for a place's foe: `pay` are the players paid for it (S3.2), each with a first kill of their own. */
export function onPlaceFoeDeath(g: Game, m: Monster, pay: readonly Payee[]) {
  const rt = RUNTIME.get(g);
  if (rt?.boar === m) rt.boar = null;
  if (m.place !== 'gw_den') return;
  for (const { a } of pay) g.withActor(a, () => firstBoar(g, m));
  // his other players (not paid, their first kill still to come) hear of it
  if (!rt) return;
  for (const a of g.roster) {
    if (!boarPlayer(rt, m, a) || pay.some((p) => p.a === a)) continue;
    g.withActor(a, () => {
      if (!placeFound(g, 'gw_den')) g.system('Old Rootgrubber fell to someone else\'s blade. Its wallow will not stay empty for long.', '#d8cfb0');
    });
  }
}

/** The acting player beat Old Rootgrubber: the first time, his hoard and a sure piece of gear (their own loot). */
function firstBoar(g: Game, m: Monster) {
  const save = ensurePlaces(mine(g));
  if (!mark(save, 'gw_den', true)) return;
  const fall = fallOf(g, m);
  if (fall) noteFelled(g, fall, ROOTGRUBBER_GOLD);
  g.dropLoot(m.x, m.y, null, ROOTGRUBBER_GOLD);
  // a sure weapon of the kind they fight with (a sword's, bare-handed): never less than rare
  const kind = BASE[g.p.equip.weapon?.base ?? '']?.weapon ?? 'sword';
  const base = g.r.pick(DROP_BASES.filter((b) => b.slot === 'weapon' && b.weapon === kind));
  const it = makeItem(g.r, base.id, tierForIlvl(ROOTGRUBBER_ILVL), ROOTGRUBBER_ILVL, Math.max(ROOTGRUBBER_RARITY, rollRarity(g.r, g.stats.magicFind, 1)) as Rarity);
  // (into the bags, or the mail when they are full: it comes once, and what lies on the ground is not saved)
  if (fall) noteFell(g, fall, { kind: 'item', item: it });
  g.giveItem(refOf(g), it);
  g.system(PLACE_LORE.gw_den, '#e8d8a8');
  g.toast(`Old Rootgrubber is down! It had ${RARITY_NAMES[it.rarity]} gear under it: yours now.`, '#ffcf6a');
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

/** One line of an adventurer's about a place they are at, under the same cap as the visitors'. */
export const placeSay = (g: Game, a: AgentState, text: string): void => say(g, placesRuntime(g), a, text);

/**
 * From sim.update (live only): now and then an adventurer idling in town walks out to the cairn or the lookout, and
 * (on its own, slower clock) one strong enough for the zone sets off for the shrine, the forge or the sleeper.
 */
export function placesSimTick(g: Game) {
  if (g.sim.isQuiet || everyBelow(g)) return;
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
  let site = placeSite(g, rt.r.chance(0.6) ? 'gw_cairn' : 'gw_lookout');
  // (First hours 6: some of the lookout's walkers go for honey at the Bee Tree instead, if the realm has one)
  const hive = (g.world.places ?? []).find((p) => PLACE[p.id]?.kind === 'hive');
  if (hive && site?.id === 'gw_lookout' && rt.r.chance(HIVE_SHARE)) site = hive;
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
    const stones = layStones(g);
    g.emit('places');
    if (rt.r.chance(0.5)) say(g, rt, a, fill((rt.r.pick(PLACE_LINES.gw_cairn), g.sim.chatter.own(PLACE_LINES.gw_cairn, true)), { n: stones }));
  } else if (site.id === 'gw_lookout' && rt.r.chance(0.5)) {
    // something real to tell, if there is: a rift, a held camp's smoke; else a plain line
    const R = g.s.rift;
    const held = (g.world.camps ?? []).filter((c) => c.zone === 1 && campHeld(g, c.i));
    const dir = (x: number, y: number) => compass(site.x + 0.5, site.y + 0.5, x, y);
    if (R.active) say(g, rt, a, fill(rt.r.pick(LOOKOUT_LINES.rift), { dir: dir(R.x, R.y) }));
    else if (held.length && rt.r.chance(0.5)) {
      const c = held[Math.floor(rt.r.next() * held.length)];
      say(g, rt, a, fill(rt.r.pick(LOOKOUT_LINES.camp), { camp: campKind(c).name }));
    } else say(g, rt, a, (rt.r.pick(PLACE_LINES.gw_lookout), g.sim.chatter.own(PLACE_LINES.gw_lookout, true)));
  } else if (site.id === 'ar_forge' && rt.r.chance(0.6)) {
    // the embers show them something real (a rift, a held camp's banners), else a plain line
    const R = g.s.rift;
    const dir = (x: number, y: number) => compass(site.x + 0.5, site.y + 0.5, x, y);
    const held = (g.world.camps ?? []).filter((c) => c.zone === 3 && campHeld(g, c.i));
    if (R.active) say(g, rt, a, fill(rt.r.pick(EMBER_LINES.rift), { dir: dir(R.x, R.y) }));
    else if (held.length && rt.r.chance(0.6)) {
      const c = held[Math.floor(rt.r.next() * held.length)];
      say(g, rt, a, fill(rt.r.pick(EMBER_LINES.camp), { camp: campKind(c).name, dir: dir(c.x + 0.5, c.y + 0.5) }));
    } else say(g, rt, a, (rt.r.pick(PLACE_LINES.ar_forge), g.sim.chatter.own(PLACE_LINES.ar_forge, true)));
  } else if ((site.id === 'mf_shrine' || site.id === 'ww_sleeper') && rt.r.chance(0.5)) say(g, rt, a, (rt.r.pick(PLACE_LINES[site.id]), g.sim.chatter.own(PLACE_LINES[site.id], true)));
  else if (site.id === 'ar_beacon' && rt.r.chance(0.5)) say(g, rt, a, rt.r.pick(stageByAny(g, 'ar_beacon', BEACON_LIT) ? BEACON_LINES.lit : BEACON_LINES.cold));
  else if (site.id === 'ww_harp' && rt.r.chance(0.5)) say(g, rt, a, rt.r.pick(stageByAny(g, 'ww_harp', HARP_STAGES) ? HARP_LINES.whole : HARP_LINES.broken));
  else if (PLACE[site.id]?.kind === 'hive') {
    // the comb goes to the adventurer's bags (sold or baked later, like the croft's); a line half the time
    g.giveMat(a.id, 'honeycomb', 1);
    rt.combs++;
    if (rt.r.chance(0.5) && PLACE_LINES[site.id]) say(g, rt, a, (rt.r.pick(PLACE_LINES[site.id]), g.sim.chatter.own(PLACE_LINES[site.id], true)));
  } else if (site.id === 'mf_lantern' && rt.r.chance(0.5)) say(g, rt, a, rt.r.pick(stageByAny(g, 'mf_lantern', LANTERN_STAGES) ? LANTERN_LINES.lit : LANTERN_LINES.dark));
  // the far places stay in their memory (the profile; the Chronicle counts them)
  if (PLACE_DEEDS[site.id]) g.sim.recordDeed(a, PLACE_DEEDS[site.id]);
}

/** The Chronicle's line on the landmarks: adventurers' far visits (their deeds) and the omens seen since `since`. */
export function placeStories(g: Game, since: number): string[] {
  const visits = new Map<string, number>();
  for (const a of g.s.agents)
    for (const d of a.deeds ?? []) {
      if (d.t < since) continue;
      for (const id in PLACE_DEEDS) if (d.text === PLACE_DEEDS[id]) visits.set(id, (visits.get(id) ?? 0) + 1);
    }
  const parts: string[] = [];
  const total = [...visits.values()].reduce((s, n) => s + n, 0);
  if (total) {
    const top = [...visits.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0][0];
    parts.push(`adventurers made ${total} visit${total === 1 ? '' : 's'} to the far landmarks, most of them to ${PLACE[top].name}`);
  }
  const seen = new Set<string>();
  for (const o of [...(RUNTIME.get(g)?.omenLog ?? [])].reverse()) {
    if (o.t < since || seen.has(o.site) || seen.size >= 2) continue;
    seen.add(o.site);
    parts.push(`${PLACE[o.site]?.name ?? 'an old place'} ${o.kind === 'rift' ? `flared for a rift and ${o.threat}` : `stirred as ${o.threat} passed`}`);
  }
  if (!parts.length) return [];
  const line = parts.join('; ');
  return [`Landmarks — ${line[0].toUpperCase()}${line.slice(1)}.`];
}

/** Offline catch-up: the realm's travellers keep laying stones on the cairn. */
export function placesCoarse(g: Game, step: number) {
  if (!(g.world.places ?? []).some((p) => p.id === 'gw_cairn')) return;
  const rt = placesRuntime(g);
  rt.coarse += step;
  if (rt.coarse < COARSE_STONE_EVERY) return;
  const n = Math.floor(rt.coarse / COARSE_STONE_EVERY);
  rt.coarse -= n * COARSE_STONE_EVERY;
  layStones(g, n);
}

/** The ids of all places, in data order (tests, map pins). */
export const PLACE_IDS = PLACES.map((p) => p.id);

// ---------------------------------------------------------------------------------------------- Quests Q4: hidden things
/** How close (tiles) the player must stand to a hidden thing to search it. */
export const HIDDEN_REACH = 1.6;

const seeks = (c: Cond, act: string, id: string): boolean => ('any' in c ? c.any.some((x) => seeks(x, act, id)) : 'act' in c && c.act === act && c.id === id);

/** Is a running quest's current step asking for this act on this id (Q9: the stone rings' `use ring`)? */
export function stepSeeks(g: Game, act: string, id: string): boolean {
  const a = g.p.quests?.a;
  if (!a) return false;
  for (const qid in a) {
    const run = a[qid];
    const st = run.x ? undefined : QUEST[qid]?.steps[run.s];
    if (st && seeks(st.goal, act, id)) return true;
  }
  return false;
}

/** Is a running quest's current step searching for this hidden thing (only then does the player see it)? */
export const hiddenSought = (g: Game, id: string): boolean => stepSeeks(g, 'search', id);

/** The quest whose riddle the Sleeper's pages count for (R5): his tally shows on them while it runs. */
const TALLY_QUEST = 'q_sleepers_count';
function tallyDue(g: Game): boolean {
  const run = g.p.quests?.a[TALLY_QUEST];
  return !!run && !run.x && run.s < (QUEST[TALLY_QUEST]?.steps.length ?? 0);
}
function tellTally(g: Game) {
  g.system(`On the back of the page, in a smaller hand: ${SLEEPER_TALLY[0]}`, '#e0eaf4');
  g.system(SLEEPER_TALLY[1], '#e0eaf4');
}

/**
 * The hidden things the player is looking for, without such a step none. On a Hollow Stair floor its own (g.world is
 * the floor while below: Q9's loose flagstone on its depth), never the overworld's.
 */
export function hiddenSites(g: Game): HiddenSite[] {
  const all = g.world.hidden;
  if (!all?.length || !g.p.quests) return [];
  return all.filter((h) => hiddenSought(g, h.id));
}

/** Does a hidden thing show itself now (its day parts on the wall clock)? Out of its hours it is only dark mud. */
export function hiddenShows(g: Game, def: HiddenDef | undefined): boolean {
  if (!def?.parts) return true;
  return def.parts.includes(timeOfDay(dayPhase(g.wallClock())).part);
}

/** The hidden thing the player is looking for at tile (tx, ty), if any. */
export function hiddenAt(g: Game, tx: number, ty: number): HiddenSite | undefined {
  for (const h of hiddenSites(g)) if (h.x === tx && h.y === ty) return h;
  return undefined;
}

/** The hover's [title, line] for a hidden thing: dark mud out of its hours, itself once it shows. */
export function hiddenBadge(g: Game, site: HiddenSite): [string, string] {
  const def = HIDDEN_DEF[site.id];
  if (!def) return ['', ''];
  return hiddenShows(g, def) ? def.shown : def.dark;
}

/** A hidden thing's quiet name under it (only for the player who seeks it, once it shows): full this near, gone by the far edge. */
export const HIDDEN_NAME_NEAR = 6;
export const HIDDEN_NAME_FAR = 10;

/**
 * The quiet name a hidden thing wears once it shows, and how strongly (0..1, by the player's distance): found when
 * near, not signposted from across the map. Null while it is dark mud (or nobody seeks it).
 */
export function hiddenName(g: Game, site: HiddenSite): [string, number] | null {
  const def = HIDDEN_DEF[site.id];
  if (!def || !hiddenSought(g, site.id) || !hiddenShows(g, def)) return null;
  const d = dist(g.p.x, g.p.y, site.x + 0.5, site.y + 0.5);
  const a = Math.max(0, Math.min(1, (HIDDEN_NAME_FAR - d) / (HIDDEN_NAME_FAR - HIDDEN_NAME_NEAR)));
  return a > 0 ? [def.name, a] : null;
}

/**
 * Search a hidden thing (the click's action once there): the `search` act on its id, which the quest step counts (or
 * answers with its near-miss line: the wrong hour). Opened: its words in the chat.
 */
export function searchHidden(g: Game, site: HiddenSite): 'opened' | 'miss' | 'far' | 'none' {
  if (!hiddenSought(g, site.id)) return 'none';
  if (dist(g.p.x, g.p.y, site.x + 0.5, site.y + 0.5) > HIDDEN_REACH) return 'far';
  g.act('search', site.id);
  if (hiddenSought(g, site.id)) return 'miss';
  const def = HIDDEN_DEF[site.id];
  if (def) g.system(def.opened, '#e8d8a8');
  return 'opened';
}
