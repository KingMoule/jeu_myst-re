import { sanitizeDry } from './bookdrops';
import { boxed, mendGoods, setAside } from './aside';
import { isPlayerRef, SOLO_REF } from './actor';
import { sanitizeHome } from './homes';
import { sanitizeTies } from './ties';
import { sanitizeFavors } from './favors';
import { aimsMend } from './aims';
import { ensureEdge } from './hones';
import { clayMend, kilnMend } from './kiln';
import { BAIT, SNARE_KIT } from '../data/trapping';
import { sanitizeAttuneSave } from './attune';
import { itemPower, makeItem } from './loot';
import { ITEM } from '../data/itembook';
import { BASE, MAT, MATERIALS } from '../data/items';
import { RNG } from '../core/rng';
import { bindIds } from '../core/util';
import { newMarket, trimSeries } from './market';
import { newContracts, sanitizeAftermath, sanitizeContracts3, sanitizeContracts4 } from './contracts';
import { sanitizeContracts5 } from './gatherings';
import { sanitizeNeeds } from './needs';
import { sanitizeHunt } from './realm/wildhunt';
import { repairGranary } from './granary';
import { ensureRuins, realmDay } from './ruins';
import { ensurePlaces, ensureRealmOmens } from './places';
import { ensureOutpost } from './outpost';
import { ensureHomestead } from './homestead';
import { ensureWorks } from './works';
import { ensureIntros } from './intros';
import { sanitizeLore } from './lore';
import { sanitizeBeasts } from './beastlore';
import { sanitizeSpoils } from './spoils';
import { sanitizeQuests } from './quests';
import { sanitizeQuestRealm } from './notices';
import { FAIR_MATS, MARK_IDS, MARKS } from '../data/townsfolk';
import { BASE_MOST, MARK_FLOOR, POT_FULL, SLATE_NAMES, SLATE_PLAYERS, SUPPER_KEPT, TALLY_KEPT, TALLY_KILLS, type PlayerTown } from './townkit';
import { MONSTER } from '../data/monsters';
import { mendParcels } from './parcels';
import { mendCompany, mendCompanyDay } from './realm/bandmemory';
import { NAMES_KEPT, NAMES_WHILE, newTown } from './townwork';
import { mendThanks } from './townthanks';
import { sponsorOf } from './caravans';
import { sanitizeBounties } from './questboard';
import { newHistory, thinSnaps, type EconHistory } from './history';
import { newChronicle } from './chronicle';
import { newGuilds } from './guilds';
import { newInventory, addMat } from './inventory';
import { SAVE_VERSION, STASH_TAB_COST, STASH_TAB_SIZE, emptyXp, sanitizeTabName, type GameState, type Order, type Trade } from './state';
import { TOWN_X, TOWN_Y } from './world';
import { sanitizeMerchants } from './merchants';
import { CROP, PLOT_COUNT } from '../data/crops';
import { repairCamps } from './camps';
import { SNARE_MAX } from '../data/trapping';
import { WORLD_SEED } from './realm';

export const SAVE_KEY = 'hollowmarch.save';
const BACKUP_KEY = 'hollowmarch.save.backup';
/** (Lives in realm.ts with the solo RealmConfig since R1.0; still exported here for its many users.) */
export { WORLD_SEED };

export function newGame(name: string, seed?: number): GameState {
  const r = new RNG((seed ?? Date.now()) >>> 0);
  const inv = newInventory();
  addMat(inv, 'food_minnow', 5);
  // the starter sword takes the realm's first item id; whatever was bound before is bound again after
  const ids = { idSeq: 1 };
  const prev = bindIds(ids);
  const sword = makeItem(r, 'sword', 1, 1, 0);
  bindIds(prev);
  return {
    idSeq: ids.idSeq,
    version: SAVE_VERSION,
    seed: WORLD_SEED,
    time: 0,
    savedAt: Date.now(),
    player: {
      name,
      x: TOWN_X + 0.5,
      y: TOWN_Y + 2.5,
      hp: 72,
      gold: 25,
      xp: emptyXp(),
      inv,
      equip: { weapon: sword },
      pity: 0,
      stats: { kills: 0, deaths: 0, goldEarned: 0, bestDrop: 0, playSeconds: 0, crafted: 0, gathered: 0, rifts: 0 },
      goalsDone: [],
      created: Date.now(),
      stash: new Array(STASH_TAB_SIZE).fill(null),
      stashTabs: 1,
      tonics: [],
      plots: [],
      snares: [],
      deepest: 0,
      checkpoint: 0,
    },
    agents: [],
    market: newMarket(),
    rift: { active: false, x: 0, y: 0, zone: 1, level: 1, bossName: '', bossIdx: 0, opensAt: 0, closesAt: 0, contrib: {}, bossHp: 0, bossMaxHp: 0 },
    ledger: { goldIn: {}, goldOut: {} },
    contracts: newContracts(),
    history: newHistory(),
    chronicle: newChronicle(),
    guilds: newGuilds(),
    nextAgentAt: 600,
    agentCounter: 1,
    settings: { sound: true, showNames: true },
  };
}

/**
 * Sequential migrations. migrations[n] upgrades a save from version n to n+1.
 * NEVER edit an existing migration once released; add a new one instead.
 */
const migrations: Record<number, (s: any) => void> = {
  // 1 -> 2 (the Questbook): a character already past goal `gear` gets the book, open on its welcome page, and
  // the journal starts with the places whose lore they have read. Additive: nothing else is touched.
  1: (s) => {
    const p = s.player;
    if (!p || typeof p !== 'object' || p.quests !== undefined || !Array.isArray(p.goalsDone) || !p.goalsDone.includes('gear')) return;
    const found: unknown = s.places?.found;
    const j = Array.isArray(found) ? [...new Set(found.filter((x): x is string => typeof x === 'string'))] : [];
    p.quests = { v: 1, a: {}, d: [], j, titles: [], seen: [], rc: {}, pity: 0 };
  },
};

export function migrate(raw: any): GameState {
  // Reject unrelated JSON before defaults can turn it into a new character.
  if (typeof raw?.player?.name !== 'string' || !Array.isArray(raw.player.inv) || !raw.player.xp || typeof raw.player.xp !== 'object')
    throw new Error('Invalid save');
  if (raw.version != null && (!Number.isSafeInteger(raw.version) || raw.version < 1)) throw new Error('Invalid save version');
  // the save's diet: number rows back into keyed maps before anything reads them (see saveJson)
  decodeRows(raw);
  let v = raw.version ?? 1;
  while (v < SAVE_VERSION) {
    const m = migrations[v];
    if (m) m(raw);
    v++;
    raw.version = v;
  }
  // defensive defaults for any missing field (forward-compatible)
  const fresh = newGame(raw.player?.name ?? 'Adventurer');
  for (const k of Object.keys(fresh) as (keyof GameState)[]) if (raw[k] === undefined) raw[k] = fresh[k];
  if (!Array.isArray(raw.player.stash)) raw.player.stash = fresh.player.stash;
  // Never let a damaged count drive an unbounded allocation. Retain existing items.
  if (!Number.isInteger(raw.player.stashTabs) || raw.player.stashTabs < 1 || raw.player.stashTabs > STASH_TAB_COST.length)
    raw.player.stashTabs = Math.max(1, Math.min(STASH_TAB_COST.length, Math.ceil(raw.player.stash.length / STASH_TAB_SIZE)));
  while (raw.player.stash.length < raw.player.stashTabs * STASH_TAB_SIZE) raw.player.stash.push(null);
  if (raw.player.stashNames !== undefined) {
    if (!Array.isArray(raw.player.stashNames)) delete raw.player.stashNames;
    else raw.player.stashNames = raw.player.stashNames.slice(0, raw.player.stashTabs).map(sanitizeTabName);
  }
  // goods this build does not know: aside, and back once it does
  mendGoods(raw.player);
  if (!Array.isArray(raw.player.tonics)) raw.player.tonics = [];
  // a damaged Trading Post or mailbox: what cannot be read goes, the rest stays
  sanitizeMarket(raw);
  // the save's diet: an older save's price history and snapshots trimmed to what is still read (market.ts, history.ts)
  trimHistories(raw);
  // granary crop orders (optional): created or repaired here so a damaged board never breaks the field panel
  if (raw.granary !== undefined) repairGranary(raw);
  // old-realm ruin searches and the moon boon (optional): repaired here, created on the first search
  if (raw.ruins !== undefined) ensureRuins(raw);
  // Greenwood places (optional): repaired here, created when the player first walks near one
  if (raw.places !== undefined) ensurePlaces(raw);
  if (raw.omens !== undefined) ensureRealmOmens(raw);
  // a damaged record of who hurt the rift's guardian: empty (the tick reads it)
  if (raw.rift && (typeof raw.rift.contrib !== 'object' || !raw.rift.contrib)) raw.rift.contrib = {};
  // the outpost (optional): repaired here, created when the player first sees it
  if (raw.outpost !== undefined) ensureOutpost(raw);
  // the homestead (optional): repaired here, created when the player buys the claim
  if (raw.homestead !== undefined) {
    // (goods there that this build does not know wait with the player: the repair lets them go)
    const { store, ready, stall, rack } = raw.homestead ?? {};
    setAside(raw.player, [...boxed(store, []), ...boxed(ready, []), { kind: 'mat', id: stall?.id, qty: stall?.n }, { kind: 'mat', id: rack?.raw, qty: rack?.n }]);
    ensureHomestead(raw);
  }
  // Stonewright works (optional): repaired here, created by the first block laid
  if (raw.works !== undefined) ensureWorks(raw);
  if (raw.intros !== undefined) ensureIntros(raw);
  // the realm's first riddle solvers (Q8, optional): a damaged book is repaired, never thrown on
  sanitizeQuestRealm(raw);
  // the notice board's claims (Q7, optional): a damaged board is repaired here, never thrown on
  sanitizeBounties(raw);
  // monster camp timers (optional): broken entries dropped, far-future timers pulled in
  repairCamps(raw);
  if (!Array.isArray(raw.player.plots)) raw.player.plots = [];
  // damaged plots: unknown crops / broken timers are cleared; a timestamp far in the future starts now
  raw.player.plots = raw.player.plots
    .slice(0, PLOT_COUNT)
    .map((p: any) => (p && typeof p === 'object' && CROP[p.crop] && Number.isFinite(p.at) ? { crop: p.crop, at: p.at > Date.now() + 86400_000 ? Date.now() : p.at } : null));
  // snares: drop malformed or duplicate entries (a warren holds one of your snares at most), keep at most SNARE_MAX,
  // and restart a timer saved far in the future (it would never fill while showing a countdown)
  raw.player.snares = Array.isArray(raw.player.snares)
    ? raw.player.snares
        .filter((s: any, i: number, arr: any[]) => s && Number.isInteger(s.w) && s.w >= 0 && Number.isFinite(s.at) && arr.findIndex((o: any) => o?.w === s.w) === i)
        .slice(0, SNARE_MAX)
        .map((s: any) => ({ ...s, at: s.at > Date.now() + 86400_000 ? Date.now() : s.at }))
    : [];
  // snare kits and bait (optional): unknown ids or broken counts fall back to a plain, unbaited snare
  for (const s of raw.player.snares) {
    if (s.k !== undefined && !(SNARE_KIT[s.k] && Number.isFinite(s.u) && s.u > 0)) (delete s.k, delete s.u);
    if (s.k === undefined) delete s.u;
    else s.u = Math.min(Math.ceil(s.u), SNARE_KIT[s.k].uses);
    if (s.b !== undefined && !(BAIT[s.b] && Number.isFinite(s.bn) && s.bn > 0)) (delete s.b, delete s.bn);
    if (s.b === undefined) delete s.bn;
    else s.bn = Math.min(Math.ceil(s.bn), BAIT[s.b].catches);
  }
  if (!(raw.player.deepest >= 0)) raw.player.deepest = 0;
  // checkpoints arrived after depth records: grant the ones an older save already earned
  if (!(raw.player.checkpoint >= 0)) raw.player.checkpoint = Math.floor(raw.player.deepest / 5) * 5;
  // a checkpoint is always an earned band boundary (a damaged value could start a run at any depth)
  raw.player.checkpoint = Math.min(Math.floor(raw.player.checkpoint / 5) * 5, Math.floor(raw.player.deepest / 5) * 5);
  if (!raw.player.stats || typeof raw.player.stats !== 'object') raw.player.stats = { ...fresh.player.stats };
  for (const k of Object.keys(fresh.player.stats)) if (!Number.isFinite(raw.player.stats[k])) raw.player.stats[k] = 0;
  for (const k of Object.keys(fresh.player.xp)) if (!(Number.isFinite(raw.player.xp[k]) && raw.player.xp[k] >= 0)) raw.player.xp[k] = 0;
  sanitizeAttuneSave(raw.player);
  ensureEdge(raw.player);
  // Kilncraft and the gathering aims (both optional): repaired here, made by their first use
  if (raw.player.kiln !== undefined) kilnMend(raw.player, raw.time);
  if (raw.clay !== undefined) clayMend(raw, raw.time);
  if (raw.player.aims !== undefined) aimsMend(raw.player);
  // lore of the gathering nodes and the curios found (optional): repaired here, created by the first harvest
  if (raw.player.lore !== undefined) sanitizeLore(raw.player);
  // the hunter's notes (optional): repaired here, made by the first kill
  sanitizeBeasts(raw.player);
  // what each thing they felled or gathered at has left them (optional): the same
  sanitizeSpoils(raw.player);
  // the Questbook (optional): repaired here, made by the first accept once the book opens
  if (raw.player.quests !== undefined) sanitizeQuests(raw.player);
  // a damaged purse (NaN / negative / not a number) would spread through wagers, loans and resets: start it at zero
  const purse = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
  raw.player.gold = purse(raw.player.gold);
  // a damaged roster: drop entries that are not adventurers (or repeat an id), never crash the load
  if (!Array.isArray(raw.agents)) raw.agents = [];
  raw.agents = raw.agents.filter((a: any, i: number, arr: any[]) => a && typeof a === 'object' && typeof a.id === 'string' && a.xp && typeof a.xp === 'object' && arr.findIndex((o: any) => o?.id === a.id) === i);
  for (const a of raw.agents) {
    a.gold = purse(a.gold);
    for (const k of Object.keys(fresh.player.xp)) if (!(Number.isFinite(a.xp[k]) && a.xp[k] >= 0)) a.xp[k] = 0;
    // materials added after the save was made: agents need a price belief or the market goes NaN
    a.beliefs ??= {};
    for (const m of MATERIALS) if (!(a.beliefs[m.id] > 0)) a.beliefs[m.id] = m.baseValue;
    // the vendor's memory of this seller's dumps (vendorglut.ts): damaged numbers would pay NaN, so rebuild or drop it
    if (a.vend !== undefined) {
      const v = a.vend;
      if (v && typeof v === 'object' && v.l && typeof v.l === 'object' && Number.isFinite(v.t)) {
        for (const k of Object.keys(v.l)) if (!(typeof v.l[k] === 'number' && Number.isFinite(v.l[k]) && v.l[k] > 0)) delete v.l[k];
      } else delete a.vend;
    }
    a.bag ??= {};
    // damaged bag counts (negative, NaN, strings) would be sold, spent or carved: drop them
    // (empty stacks too: a 0 left in the bag is offered, picked and decremented below zero by some paths)
    // and a good this build does not know (a newer build's save in an older page): it has no worth here, and pricing it throws
    for (const k of Object.keys(a.bag)) if (!(Object.hasOwn(MAT, k) && typeof a.bag[k] === 'number' && a.bag[k] > 0 && Number.isFinite(a.bag[k]))) delete a.bag[k];
    // counters that only ever go up (damaged: NaN would spread into profiles and the Chronicle)
    for (const k of ['kills', 'deaths', 'bestDrop'] as const) if (!(typeof a[k] === 'number' && Number.isFinite(a[k]) && a[k] >= 0)) a[k] = 0;
    if (!(typeof a.hp === 'number' && Number.isFinite(a.hp))) a.hp = 1;
    // a damaged depth record would block every future record (and their deeds)
    if (a.deepest !== undefined && !(typeof a.deepest === 'number' && a.deepest >= 0 && Number.isFinite(a.deepest))) delete a.deepest;
    // bonds/goals (optional): drop anything malformed rather than letting NaN spread
    if (a.bonds) for (const k of Object.keys(a.bonds)) if (!Number.isFinite(a.bonds[k])) delete a.bonds[k];
    sanitizeHome(a);
    if (a.goal && (typeof a.goal !== 'object' || !(a.goal.kind === 'gear' ? a.goal.gold > 0 : a.goal.qty > 0))) delete a.goal;
  }
  sanitizeMerchants(raw);
  sanitizeTies(raw);
  sanitizeFavors(raw);
  sanitizeContracts3(raw);
  sanitizeContracts4(raw);
  sanitizeAftermath(raw);
  sanitizeContracts5(raw);
  sanitizeNeeds(raw);
  sanitizeHunt(raw);
  sanitizeTown(raw);
  sanitizeDry(raw.player);
  return raw as GameState;
}

/**
 * The save's diet: the keyed number maps that every adventurer and every economy snapshot repeat, the price
 * beliefs and the snapshot prices, are written as rows of numbers against one list of material ids (`matKeys`, stored
 * once in the save) rather than with a key beside every number, and beliefs to 4 significant digits (they are opinions
 * that drift by a tenth on every visit to the post; the noise of 17 digits was most of their weight). `migrate()` turns
 * the rows back into maps (decodeRows), so the game only ever sees plain `GameState`. A map with a key that is not a
 * material, or a value that is not a finite number, is written as it is.
 */
const KEYS_FIELD = 'matKeys';
let matKeys: string[] | undefined;
let matAt: Map<string, number> | undefined;
const sig4 = (v: number) => (v === 0 ? 0 : Number(v.toPrecision(4)));

/** A belief in a good of the item book that is still its worth is not written: migrate() gives back that very number. */
const untouched = (id: string, v: number): boolean => ITEM[id] !== undefined && sig4(v) === MAT[id].baseValue;
function toRow(o: Record<string, number> | undefined, round: boolean): unknown {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return o;
  matKeys ??= MATERIALS.map((m) => m.id);
  matAt ??= new Map(matKeys.map((k, i) => [k, i]));
  let n = 0;
  for (const k in o) {
    const i = matAt.get(k);
    const v = o[k];
    if (i === undefined || typeof v !== 'number' || !Number.isFinite(v)) return o;
    if (i >= n && !(round && untouched(k, v))) n = i + 1;
  }
  const row: (number | null)[] = new Array(n).fill(null);
  for (const k in o) if (!(round && untouched(k, o[k]))) row[matAt.get(k)!] = round ? sig4(o[k]) : o[k];
  return row;
}

function fromRow(row: unknown[], keys: unknown[] | undefined): Record<string, number> {
  const o: Record<string, number> = {};
  if (!keys) return o;
  const n = Math.min(row.length, keys.length);
  for (let i = 0; i < n; i++) {
    const v = row[i];
    const k = keys[i];
    if (typeof v === 'number' && typeof k === 'string') o[k] = v;
  }
  return o;
}

/**
 * What the drawn town remembers (docs/design/town/people.md §5), and a player's own part of it: both optional, neither made
 * here. A damaged field becomes what a new town has, never more; the rest of a damaged record is kept. What is no record at
 * all goes (the first gift makes a new one).
 */
export function sanitizeTown(raw: any): void {
  const record = (v: unknown) => typeof v === 'object' && v !== null && !Array.isArray(v);
  const count = (v: unknown, most: number, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(most, Math.max(0, v)) : or);
  const { player } = raw;
  if (player.town !== undefined) {
    if (!record(player.town)) delete player.town;
    else player.town = mendPlayerTown(player.town, raw.time);
  }
  if (player.company !== undefined) player.company = mendCompany(player.company);
  if (player.companyDay !== undefined) {
    const day = mendCompanyDay(player.companyDay);
    if (day) player.companyDay = day;
    else delete player.companyDay;
  }
  const was = raw.town;
  if (was === undefined) return;
  if (!record(was)) return void delete raw.town;
  const town = newTown();
  town.pot.pts = count(was.pot?.pts, POT_FULL, 0);
  if (Array.isArray(was.pot?.by)) town.pot.by = [...new Set<string>(was.pot.by.filter((x: unknown) => typeof x === 'string'))].slice(0, SLATE_NAMES);
  if (Array.isArray(was.pot?.players) && isDay(was.pot.day)) {
    town.pot.players = [...new Set<string>(was.pot.players.filter((x: unknown) => typeof x === 'string'))].slice(0, SLATE_PLAYERS);
    town.pot.day = was.pot.day;
  }
  for (const id of MARK_IDS) {
    const m = was.marks?.[id];
    if (!record(m)) continue;
    const { whole } = MARKS[id];
    const to = town.marks[id];
    // (one with a `first` of any sort has been whole once: it is not to be built again)
    if (m.first !== undefined) to.first = Number.isInteger(m.first) && m.first >= 0 ? m.first : 0;
    const mended = to.first !== undefined;
    if (mended && Number.isSafeInteger(m.dusk) && m.dusk >= 0) to.dusk = m.dusk;
    to.pts = count(m.pts, whole, mended ? whole * MARK_FLOOR : to.pts);
    to.npc = count(m.npc, mended ? whole / 6 : whole * MARK_FLOOR, 0);
    if (Array.isArray(m.names))
      to.names = m.names
        .filter((x: unknown) => Array.isArray(x) && typeof x[0] === 'string' && Number.isFinite(x[1]) && x[1] > 0)
        .slice(0, mended ? NAMES_KEPT : NAMES_WHILE)
        .map((x: [string, number]) => [x[0], x[1]]);
    if (typeof m.last === 'string' && m.last) to.last = m.last;
  }
  if (Number.isInteger(was.day) && was.day >= 0) town.day = was.day;
  for (const mat of FAIR_MATS) {
    const v = record(was.fair) ? was.fair[mat] : undefined;
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) town.fair[mat] = Math.min(v, BASE_MOST * MAT[mat].baseValue); // (more than that is never paid: `ceilingOf`)
  }
  // (a parcel holds gold: every sound one is kept)
  if (was.parcels !== undefined) town.parcels = mendParcels(was.parcels);
  const sent = Math.max(isDay(was.sent) ? was.sent : 0, ...(town.parcels ?? []).map((p) => p.id));
  if (sent) town.sent = sent;
  if (record(was.supper) && Number.isInteger(was.supper.dusk)) {
    const givers = Array.isArray(was.supper.givers) ? was.supper.givers : [];
    const seen = new Set<string>();
    town.supper = {
      dusk: was.supper.dusk,
      givers: givers
        .filter((x: unknown): x is [string, string] => Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'string' && !seen.has(x[0]) && !!seen.add(x[0]))
        .slice(-SUPPER_KEPT)
        .map((x: [string, string]) => [x[0], x[1]]),
    };
  }
  const thanks = mendThanks(was.thanks);
  if (thanks) town.thanks = thanks;
  raw.town = town;
}

const isDay = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
const isRow = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A player's own part of the town, field by field: a damaged one goes, never in their favour (a tally with no sound day has none waiting: the next comes tomorrow). */
function mendPlayerTown(was: Record<string, any>, now: number): PlayerTown {
  const mine: PlayerTown = {};
  if (isDay(was.bowl)) mine.bowl = was.bowl;
  const t = was.tally;
  if (isRow(t) && isDay(t.day)) {
    const run = isRow(t.run) && typeof t.run.mob === 'string' && Object.hasOwn(MONSTER, t.run.mob) && isDay(t.run.lv) && t.run.lv > 0 && t.run.lv < 1000 && isDay(t.run.n);
    mine.tally = { day: t.day, left: isDay(t.left) ? Math.min(TALLY_KEPT, t.left) : 0, ...(run && { run: { mob: t.run.mob, lv: t.run.lv, n: Math.min(TALLY_KILLS, t.run.n) } }) };
  } else if (isRow(t)) mine.tally = { day: realmDay(now), left: 0 };
  const p = was.parcel;
  if (isRow(p) && isDay(p.day) && isDay(p.n)) mine.parcel = { day: p.day, n: p.n, ...(isDay(p.id) && { id: p.id }) };
  const w = was.weigh;
  if (isRow(w) && isDay(w.day)) {
    const s = w.said;
    const said = Array.isArray(s) && typeof s[0] === 'string' && s[0].length < 60 && isDay(s[1]) && s[1] <= 3 && (s[2] === 0 || s[2] === 1);
    mine.weigh = { day: w.day, ...(said && { said: [s[0], s[1], s[2]] as [string, number, 0 | 1] }) };
  }
  return mine;
}

/**
 * The Trading Post and the player's mailbox in it: an order, a listing, goods or gear that no reader could use (an unknown
 * id, a count or a price that is no number above zero) are dropped, every sound one is kept as it is and in its place.
 * A player's goods and gear that this build does not know are not dropped but wait with them (aside.ts), and the gold of a
 * bid on such a good goes back to them: solo at once, in a realm (nobody is in it yet) through what it holds for them.
 * What waits for absent players (`away`) is read with care where it is paid (mail.ts `sound`).
 */
export function sanitizeMarket(raw: any): void {
  const record = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null && !Array.isArray(v);
  const count = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
  const gear = (it: any) => record(it) && typeof it.base === 'string' && Object.hasOwn(BASE, it.base) && Array.isArray(it.affixes) && Number.isFinite(it.rarity) && Number.isFinite(it.ilvl);
  if (!record(raw.market)) return void (raw.market = newMarket());
  const m = raw.market;
  const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
  if (!record(m.mailbox)) m.mailbox = newMarket().mailbox;
  const box = m.mailbox;
  if (!count(box.gold)) box.gold = 0;
  setAside(raw.player, boxed(box.mats, box.items));
  /** Gold, or a good or a piece of gear, back to the player `ref`. */
  const back = (ref: string, gold: number, e?: { id: string; qty: number } | { item: unknown }) => {
    if (ref === SOLO_REF) {
      box.gold += gold;
      if (e) setAside(raw.player, ['item' in e ? { kind: 'item', ...e } : { kind: 'mat', ...e }]);
      return;
    }
    if (!record(m.away)) m.away = {};
    const held = record(m.away[ref]) ? m.away[ref] : (m.away[ref] = { gold: 0, mats: {}, items: [], sales: 0 });
    if (gold) held.gold = (count(held.gold) ? held.gold : 0) + gold;
    if (e && 'item' in e) (Array.isArray(held.items) ? held.items : (held.items = [])).push(e.item);
    else if (e) {
      if (!record(held.mats)) held.mats = {};
      held.mats[e.id] = (count(held.mats[e.id]) ? held.mats[e.id] : 0) + e.qty;
    }
  };
  for (const o of list(m.orders)) {
    if (!record(o) || typeof o.owner !== 'string' || typeof o.mat !== 'string' || Object.hasOwn(MAT, o.mat) || !count(o.qty)) continue;
    // (the crates of a wagon they sent are theirs too)
    const ref = isPlayerRef(o.owner) ? o.owner : sponsorOf(o.owner);
    if (ref === null) continue;
    if (o.side === 'sell') back(ref, 0, { id: o.mat, qty: o.qty });
    else if (o.side === 'buy' && count(o.price)) back(ref, o.price * o.qty);
  }
  for (const l of list(m.listings)) if (record(l) && isPlayerRef(l.seller) && record(l.item) && typeof l.item.base === 'string' && !Object.hasOwn(BASE, l.item.base)) back(l.seller, 0, { item: l.item });
  m.orders = list(m.orders).filter((o) => record(o) && typeof o.owner === 'string' && (o.side === 'buy' || o.side === 'sell') && typeof o.mat === 'string' && Object.hasOwn(MAT, o.mat) && count(o.price) && count(o.qty));
  m.listings = list(m.listings).filter((l) => record(l) && typeof l.seller === 'string' && gear(l.item) && count(l.price));
  for (const l of m.listings) if (typeof l.sellerName !== 'string') l.sellerName = 'Unknown';
  // (a loop, not Math.max(...): a realm's book is long)
  let top = 0;
  const both = [...m.orders, ...m.listings];
  for (const o of both) if (Number.isSafeInteger(o.id)) top = Math.max(top, o.id);
  if (!Number.isSafeInteger(m.nextId) || m.nextId <= top) m.nextId = top + 1;
  for (const o of both) {
    if (!Number.isSafeInteger(o.id)) o.id = m.nextId++;
    // (no date: as old as can be, so an adventurer's order expires and is refunded)
    if (!Number.isFinite(o.created)) o.created = 0;
  }
  if (!record(m.history)) m.history = {};
  if (!count(m.taxCollected)) m.taxCollected = 0;
  if (!record(box.mats)) box.mats = {};
  for (const id of Object.keys(box.mats)) if (!Object.hasOwn(MAT, id) || !count(box.mats[id])) delete box.mats[id];
  box.items = list(box.items).filter(gear);
}

/**
 * The stored save's second diet: what the adventurers wear, their heaviest field, as rows without key names
 * (`storedJson`). A row is the ten fields every item has, in ITEM_KEYS' order, its affixes flat (stat, value, stat,
 * value); then its durability when that is the item's last key; then an object of everything else it carries, whatever
 * that is. Nothing is rounded and the order of keys is kept, so an item comes back byte for byte (wear is subtracted
 * for ever: rounding it would make a reloaded realm drift from one that was not). An item of any other shape is
 * written as it is.
 *
 * The rows go to a field of their own, `gearRows`, beside an empty `gear`. A build from before the rows then loads
 * bare adventurers instead of failing on a gear it cannot read, and hands the field on in its own saves: the next
 * build that knows the rows puts the gear back on.
 */
const GEAR_FIELD = 'gearRows';
const ITEM_KEYS = ['uid', 'base', 'tier', 'ilvl', 'rarity', 'affixes', 'dmg', 'armor', 'hp', 'name'] as const;
const AFFIXES_AT = ITEM_KEYS.indexOf('affixes');

function toItemRow(it: any): unknown {
  // (a uid or a base that is no text would read back as a damaged row: see fromItemRow)
  if (!it || typeof it.uid !== 'string' || typeof it.base !== 'string' || !Array.isArray(it.affixes)) return it;
  const affixes: unknown[] = [];
  for (const f of it.affixes) {
    if (!f || typeof f.stat !== 'string' || !Number.isFinite(f.value)) return it;
    let n = 0;
    for (const k in f) if (k !== (n++ ? 'value' : 'stat')) return it;
    affixes.push(f.stat, f.value);
  }
  const row: unknown[] = [];
  let rest: Record<string, unknown> | undefined;
  let last = '';
  for (const k in it) {
    const v = it[k];
    if (v === undefined) continue; // (JSON leaves it out too)
    if (row.length < ITEM_KEYS.length) {
      if (k !== ITEM_KEYS[row.length]) return it;
      row.push(k === 'affixes' ? affixes : v);
    } else (rest ??= {})[k] = v;
    last = k;
  }
  if (row.length < ITEM_KEYS.length) return it;
  if (!rest) return row;
  if (last === 'dur' && Number.isFinite(rest.dur)) {
    row.push(rest.dur);
    delete rest.dur;
  }
  for (const _ in rest) {
    row.push(rest);
    break;
  }
  return row;
}

/** The item of a row; undefined when the row is damaged. */
function fromItemRow(row: unknown[]): Record<string, unknown> | undefined {
  const flat = row[AFFIXES_AT];
  if (row.length < ITEM_KEYS.length || typeof row[0] !== 'string' || typeof row[1] !== 'string' || !Array.isArray(flat)) return undefined;
  const it: Record<string, unknown> = {};
  for (let i = 0; i < ITEM_KEYS.length; i++) it[ITEM_KEYS[i]] = row[i];
  const affixes: unknown[] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) if (typeof flat[i] === 'string' && Number.isFinite(flat[i + 1])) affixes.push({ stat: flat[i], value: flat[i + 1] });
  it.affixes = affixes;
  const wear = typeof row[ITEM_KEYS.length] === 'number';
  const rest = row[ITEM_KEYS.length + (wear ? 1 : 0)];
  if (isRow(rest)) for (const k of Object.keys(rest)) if (!Object.hasOwn(it, k)) it[k] = rest[k];
  if (wear) it.dur = row[ITEM_KEYS.length];
  return it;
}

/** `agent` (a copy) with its gear as rows. The slots keep their order: wear picks a worn piece by it. */
function gearToRows(agent: Record<string, any>): Record<string, any> {
  if (!isRow(agent.gear) || !Object.keys(agent.gear).length) return agent;
  const rows: Record<string, unknown> = {};
  for (const slot of Object.keys(agent.gear)) rows[slot] = toItemRow(agent.gear[slot]);
  agent.gear = {};
  agent[GEAR_FIELD] = rows;
  return agent;
}

/** Power of a saved piece; -1 for what is no whole item. */
const savedPower = (it: unknown): number => (isRow(it) && Array.isArray(it.affixes) ? itemPower(it as Parameters<typeof itemPower>[0]) || 0 : -1);

/**
 * Gear rows back on their adventurer. What `gear` itself holds came later: an older build, blind to the rows, played on
 * and dressed a bare adventurer in whatever it found. The stronger piece of each slot stays (the later one when equal).
 */
function gearFromRows(agent: Record<string, any>) {
  const rows = agent[GEAR_FIELD];
  if (rows === undefined) return;
  delete agent[GEAR_FIELD];
  if (!isRow(rows)) return;
  const gear: Record<string, unknown> = {};
  for (const slot of Object.keys(rows)) {
    const it = Array.isArray(rows[slot]) ? fromItemRow(rows[slot]) : rows[slot];
    if (isRow(it)) gear[slot] = it;
  }
  if (isRow(agent.gear))
    for (const slot of Object.keys(agent.gear)) {
      const later = agent.gear[slot];
      if (later && savedPower(later) >= savedPower(gear[slot])) gear[slot] = later;
    }
  agent.gear = gear;
}

/**
 * The stored save's third diet: what an adventurer remembers, in one field `memRows`: `[beliefs, vend, spec]`, a 0 for
 * what is written plain as before (missing, or of another shape).
 * - beliefs: a text of three characters per material, in the order of `matKeys` (beliefToText): the same 4 digits the
 *   number row holds, in half the room.
 * - vend: `[t, good, units, good, units...]`, a good by its place in `matKeys` (by name when it is no material).
 * - spec: `[f, g, c, t, since, d, held, rest]`, `held` flat like `vend` (0: none), then what else it carries, if any.
 * Nothing is rounded that was not before, and the order of keys is kept.
 *
 * The plain fields stay behind empty (`beliefs: {}`, `vend: 0`, `spec: 0`): a build from before these rows mends them to
 * a newcomer's, plays on and hands `memRows` over. What such a build began anew is the later memory and stays; only what
 * is still missing is read from the rows. That build also writes `matKeys` of its own, so `memKeys` marks the list the
 * rows were written against: beside another list they are not read.
 */
const MEM_FIELD = 'memRows';
const MEM_KEYS = 'memKeys';
const SPEC_KEYS = ['f', 'g', 'c', 't', 'since', 'd'] as const;

/** Printable ASCII but the two characters JSON escapes, so a digit is one byte of the save. */
const DIGITS = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).filter((c) => c !== '"' && c !== '\\');
const DIGIT_AT = new Map(DIGITS.map((c, i) => [c, i]));
const BASE93 = DIGITS.length;
/** Powers of ten a belief may have (10^22 is the last a double holds exactly, so the way back is one exact step). */
const EXP_MOST = 22;

/** A number row of beliefs (toRow) as text: 0 a hole, 1 a zero, else its 4 digits and its power of ten. Undefined: does not fit. */
function beliefToText(row: unknown[]): string | undefined {
  let out = '';
  for (const v of row) {
    let n = 0;
    if (v === 0) n = 1;
    else if (v !== null) {
      if (typeof v !== 'number' || !(v > 0)) return undefined;
      const x = v.toExponential(3); // d.ddde+x
      const e = Number(x.slice(6)) - 3;
      if (e < -EXP_MOST || e > EXP_MOST) return undefined;
      n = 2 + (e + EXP_MOST) * 9000 + Number(x[0] + x.slice(2, 5)) - 1000;
    }
    out += DIGITS[Math.floor(n / (BASE93 * BASE93))] + DIGITS[Math.floor(n / BASE93) % BASE93] + DIGITS[n % BASE93];
  }
  return out;
}

/** The number row of a beliefs text; a damaged belief is a hole (migrate() gives it the base value). */
function beliefFromText(text: string): (number | null)[] {
  const row: (number | null)[] = [];
  for (let i = 0; i + 2 < text.length; i += 3) {
    const n = ((DIGIT_AT.get(text[i]) ?? NaN) * BASE93 + (DIGIT_AT.get(text[i + 1]) ?? NaN)) * BASE93 + (DIGIT_AT.get(text[i + 2]) ?? NaN);
    if (n === 1) row.push(0);
    else if (!(n >= 2)) row.push(null);
    else {
      const e = Math.floor((n - 2) / 9000) - EXP_MOST;
      const m = 1000 + ((n - 2) % 9000);
      row.push(e > EXP_MOST ? null : e < 0 ? m / 10 ** -e : m * 10 ** e);
    }
  }
  return row;
}

/** A map of numbers, flat: key, value, key, value. Undefined when it is no such map. */
function toPairs(o: unknown): unknown[] | undefined {
  if (!isRow(o)) return undefined;
  const flat: unknown[] = [];
  for (const k in o) {
    if (!Number.isFinite(o[k])) return undefined;
    flat.push(matAt!.get(k) ?? k, o[k]);
  }
  return flat;
}
/** The map of `flat` from `at` on, without its damaged pairs. */
function fromPairs(flat: unknown[], at: number, keys: unknown[]): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  for (let i = at; i + 1 < flat.length; i += 2) {
    const k = typeof flat[i] === 'number' ? keys[flat[i] as number] : flat[i];
    if (typeof k === 'string' && Number.isFinite(flat[i + 1])) o[k] = flat[i + 1];
  }
  return o;
}

function vendToRow(v: unknown): unknown[] | undefined {
  if (!isRow(v) || Object.keys(v).join() !== 't,l' || !Number.isFinite(v.t)) return undefined;
  const l = toPairs(v.l);
  return l && [v.t, ...l];
}

function specToRow(sp: unknown): unknown[] | undefined {
  if (!isRow(sp)) return undefined;
  const row: unknown[] = [];
  let rest: Record<string, unknown> | undefined;
  for (const k in sp) {
    const v = sp[k];
    if (v === undefined) continue; // (JSON leaves it out too)
    if (row.length < SPEC_KEYS.length) {
      if (k !== SPEC_KEYS[row.length] || !Number.isFinite(v)) return undefined;
      row.push(v);
      continue;
    }
    const held = k === 'held' && row.length === SPEC_KEYS.length && !rest ? toPairs(v) : undefined;
    if (held) row.push(held);
    else (rest ??= {})[k] = v;
  }
  if (row.length < SPEC_KEYS.length) return undefined;
  if (rest) {
    if (row.length === SPEC_KEYS.length) row.push(0);
    row.push(rest);
  }
  return row;
}

function specFromRow(row: unknown[], keys: unknown[]): Record<string, unknown> {
  const sp: Record<string, unknown> = {};
  SPEC_KEYS.forEach((k, i) => (sp[k] = row[i])); // (what is no number: sanitizeMerchants)
  const [held, rest] = row.slice(SPEC_KEYS.length);
  if (Array.isArray(held)) sp.held = fromPairs(held, 0, keys);
  if (isRow(rest)) for (const k of Object.keys(rest)) if (!Object.hasOwn(sp, k)) sp[k] = rest[k];
  return sp;
}

/** `agent` (a copy, its beliefs a number row already) with its memory as rows. */
function memToRows(agent: Record<string, any>): Record<string, any> {
  const beliefs = Array.isArray(agent.beliefs) && agent.beliefs.length ? beliefToText(agent.beliefs) : undefined;
  const vend = vendToRow(agent.vend);
  const spec = specToRow(agent.spec);
  if (!beliefs && !vend && !spec) return agent;
  if (beliefs) agent.beliefs = {};
  if (vend) agent.vend = 0;
  if (spec) agent.spec = 0;
  agent[MEM_FIELD] = [beliefs ?? 0, vend ?? 0, spec ?? 0];
  return agent;
}

/** Memory rows back on their adventurer, where nothing later took their place (`keys` undefined: rows of another list). */
function memFromRows(agent: Record<string, any>, keys: unknown[] | undefined) {
  const rows = agent[MEM_FIELD];
  delete agent[MEM_FIELD];
  if (!keys || !Array.isArray(rows)) return;
  const [beliefs, vend, spec] = rows;
  if (typeof beliefs === 'string' && !(isRow(agent.beliefs) && Object.keys(agent.beliefs).length)) agent.beliefs = fromRow(beliefFromText(beliefs), keys);
  if (Array.isArray(vend) && !agent.vend) agent.vend = { t: vend[0], l: fromPairs(vend, 1, keys) };
  if (Array.isArray(spec) && !agent.spec) agent.spec = specFromRow(spec, keys);
}

/** A mark of a list of material ids (FNV-1a). */
function keysMark(keys: unknown[]): number {
  let h = 0x811c9dc5;
  const text = keys.join();
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/**
 * The stored save's fourth diet: the Trading Post's price series, in one field `histRows` of the market, by material id:
 * a text per series, its buckets oldest first, each three whole numbers (pushNum) without separators:
 * - the whole seconds since the bucket before (the first: since 0) x 4, plus how many FRAC_BITS pieces of the time's
 *   fraction follow (0 to 3, three characters each: 93^3 > 2^19): live trades happen at any instant, and the last bit counts;
 * - the price's step from the bucket before, in hundredths, doubled (a fall: doubled less one);
 * - the quantity.
 * A series that does not fit (a price finer than a hundredth, a time going back, another key) is written as it is, in
 * the same field, so the materials keep their order.
 *
 * `history` stays behind empty: a build from before these rows then loads a Trading Post that has not traded yet, plays
 * on, and hands `histRows` over. What it recorded is later and is put behind the rows (historyFromRows).
 */
const HIST_FIELD = 'histRows';
const FRAC_BITS = 19;
const FRAC_ONE = 2 ** FRAC_BITS;
const FRAC_MOST = 3;
/** A digit of a whole number: below LAST it is the last one, else the rest follows (lowest first). */
const LAST = 47;
const MORE = BASE93 - LAST;

function pushNum(n: number): string {
  let out = '';
  for (; n >= LAST; n = Math.floor(n / MORE)) out += DIGITS[LAST + (n % MORE)];
  return out + DIGITS[n];
}

/** A time (its whole seconds not before `sec`) as text: the head and the pieces of its fraction. Undefined when it does not fit. */
function timeToText(t: number, sec: number): string | undefined {
  const s = Math.floor(t);
  if (!(s >= sec && s < 1e12)) return undefined;
  let frac = '';
  let pieces = 0;
  for (let f = t - s; f > 0; pieces++) {
    if (pieces === FRAC_MOST) return undefined;
    const n = Math.floor(f * FRAC_ONE);
    f = f * FRAC_ONE - n;
    frac += DIGITS[Math.floor(n / (BASE93 * BASE93))] + DIGITS[Math.floor(n / BASE93) % BASE93] + DIGITS[n % BASE93];
  }
  return pushNum((s - sec) * 4 + pieces) + frac;
}

/** Reads a text of numbers (pushNum) and times (timeToText); past its end or at an unknown character: NaN, which no check of the callers lets through. */
function textReader(text: string) {
  let at = 0;
  const digit = () => DIGIT_AT.get(text[at++]) ?? NaN;
  const num = () => {
    let n = 0;
    for (let unit = 1; ; unit *= MORE) {
      const d = digit();
      if (!(d >= LAST)) return n + d * unit;
      n += (d - LAST) * unit;
    }
  };
  /** Whole seconds since the time before, and the fraction. */
  const time = (): [number, number] => {
    const head = num();
    let frac = 0;
    for (let i = 0, unit = FRAC_ONE; i < head % 4; i++, unit *= FRAC_ONE) frac += ((digit() * BASE93 + digit()) * BASE93 + digit()) / unit;
    return [Math.floor(head / 4), frac];
  };
  return { more: () => at < text.length, num, time };
}

/** A price series as text; undefined when it does not fit. */
function seriesToText(h: unknown): string | undefined {
  if (!Array.isArray(h)) return undefined;
  let out = '';
  let sec = 0;
  let cents = 0;
  for (const b of h) {
    if (!isRow(b)) return undefined;
    let keys = '';
    for (const k in b) keys += k;
    const { t, p, q } = b;
    if (typeof t !== 'number' || typeof p !== 'number') return undefined;
    const c = Math.round(p * 100);
    if (keys !== 'tpq' || !(c >= 0 && c < 1e12) || c / 100 !== p || !(Number.isSafeInteger(q) && q >= 0)) return undefined;
    const time = timeToText(t, sec);
    if (time === undefined) return undefined;
    out += time + pushNum(c >= cents ? (c - cents) * 2 : (cents - c) * 2 - 1) + pushNum(q);
    sec = Math.floor(t);
    cents = c;
  }
  return out;
}

/** The price series of a text; empty when it is damaged. */
function seriesFromText(text: string): Trade[] {
  const h: Trade[] = [];
  const { more, num, time } = textReader(text);
  let sec = 0;
  let cents = 0;
  while (more()) {
    const [ds, frac] = time();
    sec += ds;
    const step = num();
    cents += step % 2 ? -(step + 1) / 2 : step / 2;
    const q = num();
    if (!(sec < 1e12 && frac < 1 && cents >= 0 && cents < 1e12 && Number.isSafeInteger(q))) return [];
    h.push({ t: sec + frac, p: cents / 100, q });
  }
  return h;
}

/** The market with its price series as rows (a copy). */
function historyToRows(m: GameState['market']): unknown {
  if (!isRow(m) || !isRow(m.history) || !Object.keys(m.history).length) return m;
  const rows: Record<string, unknown> = {};
  for (const id of Object.keys(m.history)) rows[id] = seriesToText(m.history[id]) ?? m.history[id];
  return { ...m, history: {}, [HIST_FIELD]: rows };
}

/** Price series back in their market, before what an older build has recorded since. A damaged or unknown one is left out. */
function historyFromRows(m: unknown) {
  if (!isRow(m)) return;
  const rows = m[HIST_FIELD];
  delete m[HIST_FIELD];
  if (!isRow(rows)) return;
  const since = isRow(m.history) ? m.history : {};
  const history: Record<string, unknown> = {};
  for (const id of Object.keys(rows)) {
    if (!Object.hasOwn(MAT, id)) continue;
    const h = typeof rows[id] === 'string' ? seriesFromText(rows[id]) : rows[id];
    if (Array.isArray(h) && h.length) history[id] = h; // (its buckets: trimHistories)
  }
  for (const id of Object.keys(since)) {
    const [was, h] = [Object.hasOwn(history, id) ? (history[id] as Trade[]) : [], since[id]];
    if (Array.isArray(h) && h.length) history[id] = h[0]?.t >= was[was.length - 1]?.t ? [...was, ...h] : h;
  }
  m.history = history;
}

/**
 * The stored save's fifth diet: the adventurers' open orders, in one field `orderRows` of the market, by material id: a
 * text per material, its orders in book order, each as (pushNum, timeToText):
 * - its id's step from the order before (the first: from 0);
 * - when it was created, from the order before (the first: from 0);
 * - its owner's number (`a12`: 12);
 * - its price in hundredths, doubled, plus one for a sell order;
 * - the quantity.
 * An order that does not fit (another owner, a price finer than a hundredth, a part of a unit, another key) stays in
 * `orders` as it is. The book is in the order of its ids, and that is how the two are put together again; a book that
 * is not stays plain altogether.
 *
 * An order holds its owner's gold or goods, so nothing may get lost: the orders of players (and what is up for them, as
 * a caravan's) are never rows. A build from before these rows shows a book without the adventurers' orders, plays on
 * and hands `orderRows` over, texts that need nothing else of the save to be read: the next build that knows them puts
 * the orders back, and those grown stale meanwhile expire and are refunded as ever.
 */
const ORDER_FIELD = 'orderRows';
const ORDER_KEYS = 'id,owner,side,mat,price,qty,created';
const AGENT_OWNER = /^a(0|[1-9]\d{0,8})$/;

/** The market (from historyToRows) with its adventurers' orders as rows (a copy). */
function ordersToRows(m: unknown): unknown {
  if (!isRow(m) || !Array.isArray(m.orders)) return m;
  const texts = new Map<string, { text: string; id: number; sec: number }>();
  const plain: unknown[] = [];
  let top = -Infinity;
  for (const o of m.orders) {
    if (!isRow(o) || !Number.isSafeInteger(o.id) || !(o.id > top)) return m;
    top = o.id;
    const who = typeof o.owner === 'string' ? AGENT_OWNER.exec(o.owner) : null;
    const c = Math.round(o.price * 100);
    let time: string | undefined;
    if (who && o.id > 0 && (o.side === 'buy' || o.side === 'sell') && typeof o.mat === 'string' && Object.hasOwn(MAT, o.mat) && c > 0 && c < 1e12 && c / 100 === o.price && Number.isSafeInteger(o.qty) && o.qty > 0 && typeof o.created === 'number' && Object.keys(o).join() === ORDER_KEYS) {
      const was = texts.get(o.mat) ?? { text: '', id: 0, sec: 0 };
      time = timeToText(o.created, was.sec);
      if (time !== undefined) {
        was.text += pushNum(o.id - was.id) + time + pushNum(Number(who[1])) + pushNum(c * 2 + (o.side === 'sell' ? 1 : 0)) + pushNum(o.qty);
        was.id = o.id;
        was.sec = Math.floor(o.created);
        texts.set(o.mat, was);
      }
    }
    if (time === undefined) plain.push(o);
  }
  if (!texts.size) return m;
  return { ...m, orders: plain, [ORDER_FIELD]: Object.fromEntries([...texts].map(([mat, x]) => [mat, x.text])) };
}

/** One material's orders put behind `into`; from the first damaged one on, the rest of the text is left out. */
function ordersFromText(mat: string, text: string, into: Order[]) {
  const { more, num, time } = textReader(text);
  let id = 0;
  let sec = 0;
  while (more()) {
    const step = num();
    const [ds, frac] = time();
    const who = num();
    const c = num();
    const qty = num();
    id += step;
    sec += ds;
    if (!(step > 0 && Number.isSafeInteger(id) && sec < 1e12 && frac < 1 && who < 1e9 && c > 1 && c < 2e12 && qty > 0 && Number.isSafeInteger(qty))) return;
    into.push({ id, owner: `a${who}`, side: c % 2 ? 'sell' : 'buy', mat, price: Math.floor(c / 2) / 100, qty, created: sec + frac });
  }
}

/** The rows' orders back in the book, each in its place among those written plain (or placed since by an older build). */
function ordersFromRows(m: unknown) {
  if (!isRow(m)) return;
  const rows = m[ORDER_FIELD];
  delete m[ORDER_FIELD];
  if (!isRow(rows)) return;
  let back: Order[] = [];
  for (const mat of Object.keys(rows)) if (Object.hasOwn(MAT, mat) && typeof rows[mat] === 'string') ordersFromText(mat, rows[mat], back);
  if (!back.length) return;
  back.sort((a, b) => a.id - b.id);
  const orders: unknown[] = [];
  const plain: any[] = Array.isArray(m.orders) ? m.orders : [];
  // (an id is one order: written both ways, or taken by a damaged row, it must not pay out twice nor hide a player's)
  const taken = new Set<unknown>(plain.map((o) => o?.id));
  back = back.filter((o) => !taken.has(o.id) && taken.add(o.id));
  let i = 0;
  // (an entry without a readable id keeps its place; sanitizeMarket judges it)
  for (const o of plain) {
    while (i < back.length && back[i].id < o?.id) orders.push(back[i++]);
    orders.push(o);
  }
  while (i < back.length) orders.push(back[i++]);
  m.orders = orders;
}

/**
 * The list of goods the sixth and seventh diets count by, in the save beside `matKeys`. The very same list, and on purpose: a build
 * from before these rows writes a `matKeys` (and `memKeys`) of its own over ours and hands the rows over, and by its list
 * a place would name another good. It does not know `rowKeys`, so that one always belongs to the rows. Goods may be added
 * anywhere in MATERIALS: a place only ever means the list written with it.
 */
const ROW_KEYS = 'rowKeys';

/**
 * The stored save's sixth diet: an adventurer's bag, in a field `bagRow`: `[good, count, good, count...]`, a good by its place in
 * `rowKeys`. Only a bag of materials in whole counts above zero; any other stays as it is, altogether.
 *
 * `bag` stays behind empty. A build from before these rows plays on with empty bags and hands `bagRow` over: it never
 * spent any of it, so what it put in the bag since is added to the rows.
 */
const BAG_FIELD = 'bagRow';
const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;

/** `agent` (a copy) with its bag as a row. */
function bagToRow(agent: Record<string, any>): Record<string, any> {
  if (!isRow(agent.bag)) return agent;
  const row: number[] = [];
  for (const k in agent.bag) {
    const i = matAt!.get(k);
    if (i === undefined || !isCount(agent.bag[k])) return agent;
    row.push(i, agent.bag[k]);
  }
  if (!row.length) return agent;
  agent.bag = {};
  agent[BAG_FIELD] = row;
  return agent;
}

/** The bag's row back in it, under what came later. A damaged pair is left out. */
function bagFromRow(agent: Record<string, any>, keys: unknown[] | undefined) {
  const row = agent[BAG_FIELD];
  delete agent[BAG_FIELD];
  if (!keys || !Array.isArray(row)) return;
  const bag: Record<string, unknown> = {};
  for (let i = 0; i + 1 < row.length; i += 2) {
    const k = keys[row[i]];
    if (typeof k === 'string' && isCount(row[i + 1])) bag[k] = row[i + 1];
  }
  // (a later count that is no count: migrate() would drop the good, and the row's with it)
  if (isRow(agent.bag))
    for (const k of Object.keys(agent.bag)) {
      const [was, more] = [bag[k], agent.bag[k]];
      if (!Object.hasOwn(bag, k)) bag[k] = more;
      else if (Number.isFinite(more) && more > 0) bag[k] = (was as number) + more;
    }
  agent.bag = bag;
}

/**
 * The stored save's seventh diet: the prices of the economy's snapshots, in one field `snapRows` of the history: `[t, text, t,
 * text...]`, a snapshot by its time. A text goes through the goods in the order of `rowKeys`: three characters for a price (or
 * a hole) as in a beliefs text, or one, from RUN on, for 1 to RUN_MOST goods that stand as in the text before (the first:
 * holes); past its end there are only holes. A price of over four digits (a dear good's 1234.5: nearly every snapshot of an
 * older realm has one) is FINE and its tenths (pushNum). Nothing is rounded: a snapshot with any other price keeps its number row.
 *
 * The snapshot stays in its place with `prices` empty. The texts lean on one another, so they are kept apart from the
 * snapshots: a build from before these rows thins those out and adds its own, but hands `snapRows` over whole.
 */
const SNAP_FIELD = 'snapRows';
/** The first character of a belief's three is a digit below this (2 + 45 * 9000 < 47 * 93^2). */
const RUN = 47;
const RUN_MOST = BASE93 - RUN;
/** Three characters that no belief has: the first number past theirs, 405002, in base 93. */
const FINE = DIGITS[46] + DIGITS[76] + DIGITS[80];

/** A price (or a hole) as text; undefined when it does not fit. */
function priceToText(v: unknown): string | undefined {
  const text = beliefToText([v]);
  if (text !== undefined && beliefFromText(text)[0] === v) return text;
  const tenths = typeof v === 'number' ? Math.round(v * 10) : -1;
  return Number.isSafeInteger(tenths) && tenths >= 0 && tenths / 10 === v ? FINE + pushNum(tenths) : undefined;
}

/** A number row of prices (toRow) as text; undefined when a price does not fit. */
function pricesToText(row: unknown[], before: unknown[]): string | undefined {
  let out = '';
  let run = 0;
  const endRun = () => {
    for (; run > 0; run -= RUN_MOST) out += DIGITS[RUN + Math.min(run, RUN_MOST) - 1];
    run = 0;
  };
  for (let i = 0; i < row.length; i++) {
    if (row[i] === (before[i] ?? null)) {
      run++;
      continue;
    }
    const price = priceToText(row[i]);
    if (price === undefined) return undefined;
    endRun();
    out += price;
  }
  endRun();
  return out;
}

/** The number row of a prices text; from an unknown character on, only holes. */
function pricesFromText(text: string, before: unknown[]): unknown[] {
  const row: unknown[] = [];
  for (let i = 0; i < text.length; ) {
    const d = DIGIT_AT.get(text[i]);
    if (d === undefined) break;
    if (d >= RUN) {
      for (let n = d - RUN + 1; n > 0; n--) row.push(before[row.length] ?? null);
      i++;
      continue;
    }
    const price = text.slice(i, i + 3);
    i += 3;
    if (price !== FINE) row.push(beliefFromText(price)[0] ?? null);
    else {
      const tenths = textReader(text.slice(i)).num();
      if (!Number.isSafeInteger(tenths)) break;
      row.push(tenths / 10);
      i += pushNum(tenths).length;
    }
  }
  return row;
}

/** The history with its snapshots' prices as number rows (a copy); `stored`: as texts, where they fit. */
function snapsToRows(h: EconHistory, stored: boolean): unknown {
  const rows: unknown[] = [];
  let before: unknown[] = [];
  let last = -Infinity;
  const snaps = h.snaps.map((sn) => {
    const prices = toRow(sn.prices, false);
    if (stored && isRow(sn.prices) && Array.isArray(prices) && prices.length && Number.isFinite(sn.t) && sn.t > last) {
      const text = pricesToText(prices, before);
      if (text !== undefined) {
        rows.push(sn.t, text);
        before = prices;
        last = sn.t;
        return { ...sn, prices: {} };
      }
    }
    return { ...sn, prices };
  });
  return rows.length ? { ...h, snaps, [SNAP_FIELD]: rows } : { ...h, snaps };
}

/** The texts' prices back in the snapshots that are still there. */
function snapsFromRows(h: unknown, keys: unknown[] | undefined) {
  if (!isRow(h)) return;
  const rows = h[SNAP_FIELD];
  delete h[SNAP_FIELD];
  if (!keys || !Array.isArray(rows) || !Array.isArray(h.snaps)) return;
  const at = new Map<unknown, unknown[]>();
  let before: unknown[] = [];
  for (let i = 0; i + 1 < rows.length; i += 2) {
    // (a damaged text: holes, and so what the next ones have from it)
    before = typeof rows[i + 1] === 'string' ? pricesFromText(rows[i + 1], before) : [];
    at.set(rows[i], before);
  }
  for (const sn of h.snaps) {
    const row = isRow(sn) && isRow(sn.prices) && !Object.keys(sn.prices).length ? at.get(sn.t) : undefined;
    if (row) sn.prices = fromRow(row, keys);
  }
}

/**
 * The JSON of the save kept in storage (saveGame): `saveJson` with the adventurers' gear (GEAR_FIELD), memory (MEM_FIELD), bags
 * (BAG_FIELD) and orders (ORDER_FIELD), the price series (HIST_FIELD) and the snapshots' prices (SNAP_FIELD) as rows.
 */
export const storedJson = (s: GameState): string => saveJson(s, true);

/**
 * The state as JSON with its number rows (see KEYS_FIELD): what exportSave and the home server's realm write.
 * `stored` (storedJson): the adventurers' gear, memory, bags and orders, the price series and the snapshots' prices as rows too.
 * `migrate()` reads both.
 */
export function saveJson(s: GameState, stored = false): string {
  matKeys ??= MATERIALS.map((m) => m.id);
  matAt ??= new Map(matKeys.map((k, i) => [k, i]));
  const h = s.history;
  const view = {
    ...s,
    agents: s.agents.map((a) => {
      const copy = { ...a, beliefs: toRow(a.beliefs, true) };
      return stored ? bagToRow(memToRows(gearToRows(copy))) : copy;
    }),
    ...(stored ? { market: ordersToRows(historyToRows(s.market)) } : undefined), // (`market` keeps its place)
    history: h && Array.isArray(h.snaps) ? snapsToRows(h, stored) : h,
    [KEYS_FIELD]: matKeys,
    ...(stored ? { [MEM_KEYS]: keysMark(matKeys), [ROW_KEYS]: matKeys } : undefined),
  };
  return JSON.stringify(view);
}

/** Number rows back into keyed maps, gear, memory, bag, price and order rows into theirs (saveJson's encoding; a save without rows is left as it is). */
function decodeRows(raw: any) {
  if (!raw || typeof raw !== 'object') return;
  const k = raw[KEYS_FIELD];
  delete raw[KEYS_FIELD];
  const keys = Array.isArray(k) ? k : undefined;
  const memKeys = keys && raw[MEM_KEYS] === keysMark(keys) ? keys : undefined;
  delete raw[MEM_KEYS];
  const rowKeys = Array.isArray(raw[ROW_KEYS]) ? raw[ROW_KEYS] : undefined;
  delete raw[ROW_KEYS];
  if (Array.isArray(raw.agents))
    for (const a of raw.agents) {
      if (!isRow(a)) continue;
      if (Array.isArray(a.beliefs)) a.beliefs = fromRow(a.beliefs, keys);
      gearFromRows(a);
      memFromRows(a, memKeys);
      bagFromRow(a, rowKeys);
    }
  historyFromRows(raw.market);
  ordersFromRows(raw.market);
  const snaps = raw.history?.snaps;
  if (Array.isArray(snaps)) for (const sn of snaps) if (sn && Array.isArray(sn.prices)) sn.prices = fromRow(sn.prices, keys);
  snapsFromRows(raw.history, rowKeys);
}

/** An older save's price series and snapshots, trimmed as the running game keeps them (market.ts trimSeries, history.ts thinSnaps). */
function trimHistories(raw: any) {
  const mh = raw.market?.history;
  if (mh && typeof mh === 'object') {
    const now = Number.isFinite(raw.time) ? raw.time : -Infinity;
    for (const id of Object.keys(mh)) {
      const h = mh[id];
      if (!Array.isArray(h)) delete mh[id];
      else {
        // (a bucket later than the clock, from a damaged text: it would stay in every average until the clock got there)
        const ok = h.filter((b: any) => b && Number.isFinite(b.t) && !(b.t > now && now >= 0) && Number.isFinite(b.p) && Number.isFinite(b.q));
        if (!ok.length) delete mh[id];
        else {
          if (ok.length !== h.length) mh[id] = ok;
          trimSeries(mh[id], now);
        }
      }
    }
  }
  const h: EconHistory | undefined = raw.history;
  if (h && typeof h === 'object' && Array.isArray(h.snaps)) {
    h.snaps = h.snaps.filter((sn: any) => sn && typeof sn === 'object' && Number.isFinite(sn.t) && sn.prices && typeof sn.prices === 'object');
    for (const sn of h.snaps) {
      if (!(Number.isFinite(sn.faucet) && sn.faucet >= 0)) sn.faucet = 0;
      if (!(Number.isFinite(sn.sink) && sn.sink >= 0)) sn.sink = 0;
    }
    thinSnaps(h);
  }
}

/**
 * Saves are stored packed: the JSON with every wide character escaped (pure ASCII), two characters per UTF-16 unit.
 * Browsers cap local storage per site and count it in UTF-16 units (Chrome: 2 bytes a character as soon as one
 * character is wider than Latin-1, which emoji and dashes in the state are), so a packed save takes half the room.
 * A realm a few days old made two raw copies (save + backup) overflow the cap, and saving stopped.
 */
const PACKED = '\u0001HM2:';
const CHUNK = 8192;

export function packSave(json: string): string {
  let a = json.replace(/[\u0080-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  if (a.length & 1) a += ' '; // JSON allows trailing whitespace
  const parts: string[] = [PACKED];
  const units: number[] = new Array(CHUNK);
  for (let i = 0; i < a.length; i += CHUNK * 2) {
    const n = Math.min(CHUNK, (a.length - i) >> 1);
    units.length = n;
    for (let j = 0; j < n; j++) units[j] = (a.charCodeAt(i + 2 * j) << 8) | a.charCodeAt(i + 2 * j + 1);
    parts.push(String.fromCharCode.apply(null, units));
  }
  return parts.join('');
}

/** The JSON of a stored save, packed (`packSave`) or raw (saves written before v0.159.1). */
export function unpackSave(raw: string): string {
  if (!raw.startsWith(PACKED)) return raw;
  const parts: string[] = [];
  const codes: number[] = [];
  for (let i = PACKED.length; i < raw.length; i += CHUNK) {
    const end = Math.min(raw.length, i + CHUNK);
    codes.length = 0;
    for (let j = i; j < end; j++) {
      const u = raw.charCodeAt(j);
      codes.push(u >> 8, u & 255);
    }
    parts.push(String.fromCharCode.apply(null, codes));
  }
  return parts.join('');
}

/** Where saves are kept: the browser's local storage by default; the home server or a test can plug its own. */
export interface SaveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
let plugged: SaveStorage | null = null;
/** Plugs a storage for saves (null: back to the browser's local storage). */
export function setSaveStorage(s: SaveStorage | null) {
  plugged = s;
}
/** The storage saves go to. The only browser storage access of the realm core (tests/domfree.test.ts); null where
 * there is none (Node without a plugged storage, a browser that blocks storage). */
function saveStorage(): SaveStorage | null {
  if (plugged) return plugged;
  try {
    return (globalThis as { localStorage?: SaveStorage }).localStorage ?? null;
  } catch {
    return null;
  }
}

/** States that live in memory only (R1.5: the `?realm=big` dev harness): saveGame never writes them. */
const MEMORY_ONLY = new WeakSet<GameState>();
// A successful fallback load must not rotate the broken primary over the good backup.
const failedPrimary = new WeakMap<SaveStorage, string>();

/** Keep `s` in memory only: saveGame and every save path skip it, so the player's solo save is never touched. */
export function memoryOnly(s: GameState): GameState {
  MEMORY_ONLY.add(s);
  return s;
}

/** Is `s` an in-memory state (the dev harness's)? */
export const isMemoryOnly = (s: GameState): boolean => MEMORY_ONLY.has(s);

/**
 * Writes the save (and rotates the previous one into the backup). False when the browser refused to store it.
 * An in-memory state (`memoryOnly`) is never written (true: nothing to keep).
 * `sink` gets the save's JSON before it is stored (the home server's copy, src/net/server.ts), so it is built once.
 */
export function saveGame(s: GameState, sink?: (json: string) => void): boolean {
  if (MEMORY_ONLY.has(s)) return true;
  s.savedAt = Date.now();
  try {
    const json = storedJson(s);
    sink?.(json);
    const data = packSave(json);
    const store = saveStorage();
    if (!store) throw new Error('no storage for saves');
    const prev = store.getItem(SAVE_KEY);
    try {
      store.setItem(SAVE_KEY, data);
    } catch (err) {
      // Only a quota error can be helped by giving up space. Keep a rollback copy.
      if ((err as Error)?.name !== 'QuotaExceededError') throw err;
      const backup = store.getItem(BACKUP_KEY);
      if (!backup) throw err;
      store.removeItem(BACKUP_KEY);
      try {
        store.setItem(SAVE_KEY, data);
      } catch (retryError) {
        store.setItem(BACKUP_KEY, backup);
        throw retryError;
      }
      failedPrimary.delete(store);
      return true;
    }
    // rotate a backup every save so a corrupted write can't lose everything (skipped when there is no room)
    if (prev && prev !== failedPrimary.get(store)) {
      try {
        store.setItem(BACKUP_KEY, prev);
      } catch {
        // A failed setItem leaves the existing backup intact.
      }
    }
    failedPrimary.delete(store);
    return true;
  } catch (e) {
    console.error('Save failed', e);
    return false;
  }
}

export function loadGame(): GameState | null {
  const store = saveStorage();
  if (!store) return null;
  for (const key of [SAVE_KEY, BACKUP_KEY]) {
    let raw: string | null = null;
    try {
      raw = store.getItem(key);
      if (!raw) continue;
      return migrate(JSON.parse(unpackSave(raw)));
    } catch (e) {
      if (key === SAVE_KEY && raw) failedPrimary.set(store, raw);
      console.error('Load failed for', key, e);
    }
  }
  return null;
}

export function exportSave(s: GameState): string {
  return btoa(unescape(encodeURIComponent(saveJson(s))));
}

export function importSave(text: string): GameState {
  const json = decodeURIComponent(escape(atob(text.trim())));
  const raw = JSON.parse(json);
  if (raw?.version > SAVE_VERSION) throw new Error('Newer save version');
  return migrate(raw);
}

export function wipeSave() {
  const store = saveStorage();
  if (!store) return;
  store.removeItem(SAVE_KEY);
  store.removeItem(BACKUP_KEY);
}
