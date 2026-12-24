import type { AgentHome } from './homes';
import type { RuinsSave } from './ruins';
import type { PlacesSave } from './places';
import type { QuestRealmSave } from './notices';
import type { OutpostSave } from './outpost';
import type { HomesteadSave } from './homestead';
import type { LoreSave } from './lore';
import type { FavorSave } from './favors';
import type { GuildsSave } from './guilds';
import type { WorksSave } from './works';
import type { InvEntry, Item, Slot, StatId } from '../data/items';
import { tonicDef } from '../data/items';
import type { Personality } from '../data/names';
import type { SkillId } from '../data/skills';
import { MAX_LEVEL, SKILLS, levelForXp, xpForLevel } from '../data/skills';
import type { ContractsState } from './contracts';
import type { IntrosSave } from './intros';
import type { GranaryState } from './granary';
import type { EconHistory } from './history';
import type { ChronicleState } from './chronicle';
import type { WorldBossSave } from './worldboss';
import type { BountySave } from './questboard';
import type { AgentSpec, CornersSave } from './merchants';
import type { SeasonSave } from './seasons';
import type { QuestSave } from './quests';
import type { CompanyRow } from './realm/bandmemory';
import type { PlayerTown, TownSave } from './townkit';

/** 2: the Questbook (PlayerState.quests; save.ts migrations[1]). */
export const SAVE_VERSION = 2;
export const INV_SIZE = 40;
export const STASH_TAB_SIZE = 40;
/** Gold cost to unlock each vault tab (index = tab number, tab 0 is free). */
export const STASH_TAB_COST = [0, 750, 4000, 15000, 50000];

export type SkillXp = Record<SkillId, number>;
export const emptyXp = (): SkillXp => Object.fromEntries(SKILLS.map((s) => [s.id, 0])) as SkillXp;

export interface PlayerState {
  name: string;
  x: number;
  y: number;
  hp: number;
  gold: number;
  xp: SkillXp;
  inv: (InvEntry | null)[];
  equip: Partial<Record<Slot, Item>>;
  /** Goods of a newer build, or damaged ones: inert, back in the bags once a build knows them (aside.ts; read and written there alone). Optional. */
  aside?: InvEntry[];
  /** Kills since the last Rare-or-better drop (bad luck protection). */
  pity: number;
  stats: { kills: number; deaths: number; goldEarned: number; bestDrop: number; playSeconds: number; crafted: number; gathered: number; rifts: number; eliteKills?: number; quaffs?: number; repairs?: number; worldBosses?: number; raids?: number; camps?: number; /** (1: the pouch is tied, inventory.ts) */ pouch?: number; sales?: number; caravans?: number; sponsored?: number; sponsorGold?: number; /** (1: looked up a good's price at the Trading Post) */ priced?: number };
  goalsDone: string[];
  created: number;
  /** Town Vault storage; length = stashTabs * STASH_TAB_SIZE. */
  stash: (InvEntry | null)[];
  stashTabs: number;
  /** Custom vault chamber names (index = tab; '' = default). Optional. */
  stashNames?: string[];
  /** Active alchemy tonics (world-time expiry). Filled by migrate() for older saves. */
  tonics?: ActiveTonic[];
  /** A Stonewright hone's edge on the weapon (its own slot, beside the tonics; game/hones.ts). Optional. */
  edge?: { id: string; until: number };
  /** Deepest floor of the Hollow Stair reached (0 = never delved). Filled by migrate(). */
  deepest?: number;
  /** Deepest Hollow Stair checkpoint unlocked (a multiple of 5; 0 = none). Filled by migrate() from `deepest`. */
  checkpoint?: number;
  /** Set while below ground; a save loaded with it resumes at the Stair entrance. */
  inDelve?: boolean;
  /** Attunement picks per weapon family (index = tier). Optional; missing = none. */
  attune?: Partial<Record<'sword' | 'bow' | 'staff', string[]>>;
  /** Gathering attunement picks per craft group (index = tier). Optional; missing = none. */
  gattune?: Partial<Record<'hew' | 'wild', string[]>>;
  /** Tilled Field plots (index = plot). Optional; filled by migrate(). */
  plots?: (PlotState | null)[];
  /** The starting town: their last bowl from the common pot (optional; townkit `PlayerTown`). */
  town?: PlayerTown;
  /** Who went out with them on the realm, 12 at most (optional; realm/bandmemory.ts alone writes it). */
  company?: CompanyRow[];
  /** With whom an outing has warmed a bond today: the realm day, then their numbers (optional; bandmemory.ts alone writes it). */
  companyDay?: number[];
  /** Set snares (Trapping): warren index + real time (ms) the snare last started filling. Optional; filled by migrate(). */
  snares?: SnareState[];
  /** Lore of each kind of gathering node and the curios found (lore.ts). Optional; created by the first harvest. */
  lore?: LoreSave;
  /** The hunter's notes (beastlore.ts): marks by kind of beast, capped at the last rank. Made by the first kill. */
  beasts?: Record<string, number>;
  /** By kind, what the player had had of it before `spoils` was kept (goods, bases, its unique). Read, no longer written. */
  beastSeen?: Record<string, Record<string, number>>;
  /** By kind, the paid elites able to hold its unique since the last one fell (beastlore.ts `rollCarried`). */
  beastDry?: Record<string, number>;
  /** The item book's bad luck (bookdrops.ts): misses in a row at each good that has a chance of its own. Optional; absent = none. */
  dry?: Record<string, number>;
  /** By record key (a kind of beast or node, a boss, a camp's land: spoils.ts), the kills or harvests since the record began and their coin. */
  felled?: Record<string, Felled>;
  /** By record key, each thing those left: times, how many in all, which of them gave the first (0: found before the record). */
  spoils?: Record<string, Record<string, Spoil>>;
  /** By material, how many came by their own hands since the record began: fallen, gathered, grown, made (spoils.ts). */
  got?: Record<string, number>;
  /** The Questbook (quests.ts): made on the first write once goal `gear` is done (or by the v1 -> v2 migration). */
  quests?: QuestSave;
  /** Kilncraft: the fire, the banked batches, the hands' memory (game/kiln.ts). Optional; made at the first batch. */
  kiln?: KilnSave;
  /** What they are after at each kind of node: NODE_DEFS id -> NODE_AIMS id (game/aims.ts). Optional; absent = the plain catch. */
  aims?: Record<string, string>;
}

/**
 * The Kiln of one player (docs/design/skills-next.md §3.6). `at`, `h`, `q`, `o`, `f` are the tended fire as it was at the
 * last throw (or the lighting): one log burns at a time, so that is the whole fire (game/kilnfire.ts `fireAt`).
 */
export interface KilnSave {
  /** The ware on the tended fire ('' none). */
  w: string;
  /** That moment: a whole second of game time. */
  at: number;
  /** Heat then, in thirds of a degree. */
  h: number;
  /** Seconds held in the colour, and seconds off it since the first one held, up to then. */
  q?: number;
  o?: number;
  /** The log thrown then: its place in data/kiln.ts FUELS, plus one. */
  f?: 1 | 2 | 3;
  /** Banked batches, oldest first: the ware, and the moment it is done. */
  b?: [ware: string, done: number][];
  /** The last tended fire drawn: when, and its heat then in thirds. */
  e?: [at: number, heat: number];
  /** True firings by ware. */
  t?: Record<string, number>;
  /** Batches drawn, tended or banked. */
  n?: number;
}

/** A set snare: warren index in World.warrens and the real time (ms) it started filling. */
export interface SnareState {
  w: number;
  at: number;
  /** Snare kit material id (crafted snare; absent = plain snare). */
  k?: string;
  /** Catches left before the kit wears out. */
  u?: number;
  /** Bait material id and the baited catches it has left. */
  b?: string;
  bn?: number;
}

/** A planted plot: crop id and the real time (ms) it was planted. */
export interface PlotState {
  crop: string;
  at: number;
}

export interface ActiveTonic {
  /** Material id of the tonic drunk. */
  id: string;
  until: number;
}

export type AgentTaskKind = 'idle' | 'gather' | 'fight' | 'craft' | 'trade' | 'rift' | 'return' | 'farm' | 'trap';
export interface AgentTask {
  kind: AgentTaskKind;
  /** node idx / spawner idx / recipe id */
  ref?: string | number;
  until: number;
  tx?: number;
  ty?: number;
}

export interface AgentState {
  id: string;
  name: string;
  personality: Personality;
  look: { tunic: string; hair: string; skin: string };
  x: number;
  y: number;
  hp: number;
  gold: number;
  xp: SkillXp;
  gear: Partial<Record<Slot, Item>>;
  bag: Record<string, number>;
  online: boolean;
  /** Typical session length and gap, in seconds of world time. */
  sessionLen: number;
  gapLen: number;
  toggleAt: number;
  task: AgentTask;
  /** Price beliefs for each material (gold). */
  beliefs: Record<string, number>;
  joined: number;
  kills: number;
  deaths: number;
  lastChat: number;
  /** Rarest item ever found. */
  bestDrop: number;
  /** Will eventually quit the realm (takes wealth with them). */
  quitAt: number;
  /** Short memory of notable real deeds (newest last, capped). Missing in older saves. */
  deeds?: { t: number; text: string }[];
  /** Deepest Hollow Stair floor reached (abstract delves). */
  deepest?: number;
  /** Opinion of other adventurers (agent id) and of the player ('player'), -100..100, small & bounded (bonds.ts). */
  bonds?: Record<string, number>;
  /** Long-term "saving for X" goal (bonds.ts). */
  goal?: AgentGoal;
  /** World time before which this adventurer won't send the player another gift. */
  giftAt?: number;
  /** Where this adventurer's gold really comes from, and any change of calling (merchants.ts). */
  spec?: AgentSpec;
  /** Gold borrowed from a friend, still owed (ties.ts). Optional. */
  debt?: AgentDebt;
  /** World time before which this adventurer won't borrow again (ties.ts). */
  loanAt?: number;
  /** Recent challenges (duels / contests), newest last, capped (ties.ts). Optional. */
  duels?: DuelRecord[];
  /** World time before which this adventurer won't issue or take another challenge (ties.ts). */
  duelAt?: number;
  /** Standing points with each town patron (patron id), earned by filling contracts (contracts.ts). Optional. */
  patronRep?: Record<string, number>;
  /** The vendor's memory of this seller's recent dumps: units per good (`#gear` for items), faded to world time `t`
   * (vendorglut.ts). Optional. */
  vend?: { t: number; l: Record<string, number> };
  /** On a shared realm: the home they keep (homes.ts). Optional. */
  home?: AgentHome;
}

/** A friendly loan: `gold` still owed to adventurer `to` (of `lent` borrowed at world time `t`). */
export interface AgentDebt {
  to: string;
  gold: number;
  lent: number;
  t: number;
}

/** One settled challenge, as remembered by one side. `vs` is an agent id or 'player'. */
export interface DuelRecord {
  t: number;
  vs: string;
  name: string;
  kind: 'spar' | 'race' | 'hunt';
  /** 1 = won, 0 = draw, -1 = lost. */
  res: number;
  /** Gold that changed hands (0 for a draw or a bragging-rights bout). */
  wager: number;
}

/** A rival's hunting contest offered to (or accepted by) the player (ties.ts). */
export interface PlayerChallenge {
  from: string;
  name: string;
  wager: number;
  /** Offer expiry (world time); once accepted, `until` is the contest end. */
  expires: number;
  start?: number;
  until?: number;
  /** Kill counters when the contest started. */
  baseP?: number;
  baseA?: number;
}

export interface RivalrySave {
  /** Earliest world time a rival may challenge the player again. */
  next: number;
  cur?: PlayerChallenge;
}

/** A long-term goal: save gold for a commissioned piece of gear, or stockpile a material. */
export interface AgentGoal {
  kind: 'gear' | 'mat';
  label: string;
  set: number;
  /** gear: gold to save, and what gets commissioned. */
  gold?: number;
  base?: string;
  tier?: number;
  ilvl?: number;
  /** mat: material and quantity to hold. */
  mat?: string;
  qty?: number;
}

export interface Order {
  id: number;
  owner: string; // 'player' or agent id
  side: 'buy' | 'sell';
  mat: string;
  price: number;
  qty: number;
  created: number;
}

/**
 * A gear listing. Never changed in place once on the board (a new price is a new listing): the sim's offline shopping
 * keeps facts per listing object (sim.ts listingFacts and the board snapshot).
 */
export interface Listing {
  id: number;
  seller: string;
  sellerName: string;
  item: Item;
  price: number;
  created: number;
}

export interface Trade {
  t: number;
  p: number;
  q: number;
}

/** Gold, goods and gear waiting for a player at the Trading Post. */
export interface Mailbox {
  gold: number;
  mats: Record<string, number>;
  items: Item[];
}
/** S3.4a: what came for a player who is not in the game (mail.ts), and in how many sales. */
export interface AwayMail extends Mailbox {
  sales: number;
  /** S3.4b: standing earned at a gathering that ended without them, by patron id. */
  rep?: Record<string, number>;
  /** S3.4c: what happened to them meanwhile (a caravan they guarded or sent): lines said at the join, oldest first. */
  notes?: string[];
  /** S3.4c: their counters (`PlayerState.stats`) that went up meanwhile, by how much. */
  stats?: Partial<Record<'caravans' | 'sponsored' | 'sponsorGold', number>>;
  /** S3.5a: festival keepsakes they were thanked with meanwhile. */
  keepsakes?: number;
  /** Their orders on the book that filled meanwhile, in order (mail.ts AWAY_FILLS): a quest's step counts them at the join. */
  fills?: AwayFill[];
}
/** Whether the player bought or sold, what, and how many. */
export type AwayFill = [side: 'buy' | 'sell', mat: string, qty: number];

export interface MarketState {
  orders: Order[];
  listings: Listing[];
  history: Record<string, Trade[]>;
  nextId: number;
  taxCollected: number;
  /** Items/gold delivered to the player while away from the post. */
  mailbox: Mailbox;
  /** S3.4a (the shared realm only): what the realm holds for absent players, by ref, until they join. Never solo. */
  away?: Record<string, AwayMail>;
}

export interface RiftState {
  active: boolean;
  x: number;
  y: number;
  zone: number;
  level: number;
  bossName: string;
  bossIdx: number;
  opensAt: number;
  closesAt: number;
  /** damage contributed per participant */
  contrib: Record<string, number>;
  bossHp: number;
  bossMaxHp: number;
}

export interface Ledger {
  goldIn: Record<string, number>;
  goldOut: Record<string, number>;
  /** Goods destroyed by sinks that take materials, not gold, at base value (optional; e.g. `works`: blocks laid). */
  matOut?: Record<string, number>;
  /** Gear that enters the realm from a faucet other than monster drops, at its fair value (optional; `quest`: reward chests). */
  gearIn?: Record<string, number>;
  /** Goods a player takes from a place or buys at the store's counter, at base value (optional; e.g. `places`, `vendor`). */
  matIn?: Record<string, number>;
}

export interface GameState {
  version: number;
  seed: number;
  time: number; // world seconds
  savedAt: number; // real ms
  player: PlayerState;
  agents: AgentState[];
  market: MarketState;
  rift: RiftState;
  ledger: Ledger;
  /** Town Contract Board requests (filled by migrate() for older saves). */
  contracts: ContractsState;
  nextAgentAt: number;
  agentCounter: number;
  /** Next item id number (`it_<seq>`, src/core/util.ts newId): realms with the same seed make the same ids. */
  idSeq?: number;
  settings: { sound: boolean; showNames: boolean; volume?: number; /** The place's ambient sound (audio/ambience.ts; absent: on). */ ambience?: boolean; /** Music: the lute, a guest's song, the zone figures (audio/realm.ts; absent: on). */ music?: boolean; classic2d?: boolean; goalMarker?: boolean; /** Interface size (0/absent: auto; ui/uiscale.ts). */ uiScale?: number; /** The skill pinned to the health frame (ui/skillrow.ts; absent: the last skill trained). */ hudSkill?: string };
  /** Economy snapshots (optional; filled by migrate()/History for older saves). */
  history?: EconHistory;
  /** Realm Chronicle issues (optional; filled by migrate() for older saves). */
  chronicle?: ChronicleState;
  /** Bounty claims on the notice board (questboard.ts, Quests Q7; optional, defaults cover old saves). */
  bounties?: BountySave;
  /** World boss schedule cursor and kill log (optional; filled lazily by ensureWorldBoss). */
  worldBoss?: WorldBossSave;
  /** Last season turn the realm has handled (optional; filled lazily by ensureSeason). */
  season?: SeasonSave;
  /** Adventurer guilds (optional; filled by migrate() for older saves). */
  guilds?: GuildsSave;
  /** Merchant market corners: the one running, cooldown and recent outcomes (optional; merchants.ts). */
  corners?: CornersSave;
  /** Player challenges from rival adventurers (optional; ties.ts). */
  rivalry?: RivalrySave;
  /** A close friend's loan to the player (optional; favors.ts). */
  favor?: FavorSave;
  /** Granary crop orders on the post by the Tilled Field (optional; granary.ts ensureGranary). */
  granary?: GranaryState;
  /** Monster camps on their respawn timer: camp index -> world time it is held again (optional; camps.ts). */
  camps?: Record<string, number>;
  /** Old-realm ruin searches and the stone rings' full-moon boon (optional; ruins.ts ensureRuins). */
  ruins?: RuinsSave;
  /** Greenwood places near town: found / pinned on the map, the cairn's daily stone and count (optional; places.ts). */
  places?: PlacesSave;
  /** The week's riddle's first solvers (optional; notices.ts, quests phase 2). */
  questRealm?: QuestRealmSave;
  /** The outposts out in the wilds: pinned / found by the player, adventurers' visits (optional; outpost.ts). */
  outpost?: OutpostSave;
  /** Thistledown Croft, the player's homestead: claimed once, built up over time (optional; homestead.ts). */
  homestead?: HomesteadSave;
  /** The clay cuts the player dug in the last CUT_REFILL seconds (optional; kiln.ts): the shoal's tile (y * mapW + x) -> lumps dug, when the last one was. */
  clay?: Record<string, [n: number, at: number]>;
  /** S3.6c (a shared realm only): the threat each landmark last stirred for ([event, when it passed, or 0]), by place id. Optional. */
  omens?: Record<string, [string, number]>;
  /** Caravans 3: the cargo of the player's sponsored wagon while it is on the road, so a reload mid-trip gives it back
   * (optional; caravans.ts, cleared when the trip delivers, turns back or is plundered). S3.4c: `by`, whose, by ref
   * (missing: the solo player's). */
  sponsorCargo?: { mat: string; qty: number; by?: string } | null;
  /** Last game build version this save has seen (for the in-world "new age" notice). */
  lastVersion?: string;
  /** Stonewright works: blocks laid, the plaque's marks, the player's own (optional; works.ts ensureWorks). */
  works?: WorksSave;
  /** Play data for balancing (telemetry.ts): counters only, made on first use. */
  tele?: TeleSave;
  /** First-visit intros shown (UI only, intros.ts; optional, nothing in the sim reads it). */
  intros?: IntrosSave;
  /** Realm 2.0, a chunked realm only (solo never writes it): the character's own map memory (realm/explored.ts). */
  realm2?: Realm2PlayerSave;
  /** What the starting town remembers: the pot, the marks, fair prices, who did its quests (optional; townwork.ts). A chunked realm only; not what a page is told (townkit `TownWire`). */
  town?: TownSave;
}

/**
 * Realm 2.0 per-character map memory (map2 §9 "saved per player"). Optional and realm-only: a solo save never has it,
 * and a missing field is an empty memory, so no SAVE_VERSION bump. The server persists it with the character.
 */
export interface Realm2PlayerSave {
  /** Generation chunks seen (32 x 32 = 1,024 bits, row-major, bit `id & 7` of byte `id >> 3`): base64 of 128 bytes. */
  explored?: string;
}

export interface Stats {
  maxHp: number;
  dmg: number;
  armor: number;
  atkInterval: number;
  range: number;
  weapon: 'sword' | 'bow' | 'staff';
  crit: number;
  critDmg: number;
  lifeOnHit: number;
  moveSpeed: number;
  regen: number;
  goldFind: number;
  magicFind: number;
  xpGain: number;
  gatherSpeed: number;
  gatherYield: number;
  craftSave: number;
  /** Damage-taken reduction in percent (warding tonics). */
  ward?: number;
  /** Chance in percent to slip a blow entirely (leather jerkins' grain; capped at EVASION_CAP where it is rolled). */
  evasion?: number;
  /** Special powers from uniques and full sets (see sets.ts). */
  powers?: Powers;
}

import { BASE } from '../data/items';
import { applySetBonuses, computePowers, type Powers } from './sets';
import type { TeleSave } from './telemetry';
import type { Felled, Spoil } from './spoils';

export function computeStats(xp: SkillXp, equip: Partial<Record<Slot, Item>>): Stats {
  const lvl = levelForXp(xp.combat);
  const add: Record<StatId, number> = { dmgFlat: 0, dmgPct: 0, hp: 0, armor: 0, atkSpeed: 0, crit: 0, critDmg: 0, lifeOnHit: 0, moveSpeed: 0, regen: 0, goldFind: 0, magicFind: 0, xpGain: 0, gatherSpeed: 0, gatherYield: 0, craftSave: 0, evasion: 0 };
  let dmg = 0;
  let armor = 0;
  let hp = 0;
  for (const it of Object.values(equip)) {
    if (!it || (it.dur !== undefined && it.dur <= 0)) continue; // broken gear gives nothing
    dmg += it.dmg;
    armor += it.armor;
    hp += it.hp;
    for (const a of it.affixes) add[a.stat] += a.value;
  }
  applySetBonuses(add, equip);
  const w = equip.weapon ? BASE[equip.weapon.base] : undefined;
  const baseDmg = 2 + lvl * 2 + dmg + add.dmgFlat;
  return {
    maxHp: Math.round(60 + lvl * 12 + hp + add.hp),
    dmg: baseDmg * (1 + add.dmgPct / 100),
    armor: armor + add.armor,
    atkInterval: (w?.speed ?? 1.0) / (1 + add.atkSpeed / 100),
    range: w?.range ?? 1.3,
    weapon: w?.weapon ?? 'sword',
    crit: 5 + add.crit,
    critDmg: 50 + add.critDmg,
    lifeOnHit: add.lifeOnHit,
    moveSpeed: add.moveSpeed,
    regen: add.regen,
    goldFind: add.goldFind,
    magicFind: add.magicFind,
    xpGain: add.xpGain,
    gatherSpeed: add.gatherSpeed,
    gatherYield: add.gatherYield,
    craftSave: add.craftSave,
    evasion: add.evasion,
    powers: computePowers(equip),
  };
}

/** Apply active tonics on top of computed stats (mutates and returns `st`). */
export function applyTonics(st: Stats, tonics: ActiveTonic[] | undefined, now: number): Stats {
  for (const t of tonics ?? []) {
    const b = tonicDef(t.id)?.buff;
    if (!b || t.until <= now) continue;
    if (b.stat === 'dmgPct') st.dmg *= 1 + b.value / 100;
    else if (b.stat === 'armorPct') st.armor = st.armor * (1 + b.value / 100) + b.value / 5;
    else if (b.stat === 'gatherSpeed') st.gatherSpeed += b.value;
    else if (b.stat === 'xpGain') st.xpGain += b.value;
    else if (b.stat === 'ward') st.ward = (st.ward ?? 0) + b.value;
    else if (b.stat === 'regen') st.regen += b.value;
    else if (b.stat === 'moveSpeed') st.moveSpeed += b.value;
    else if (b.stat === 'evasion') st.evasion = (st.evasion ?? 0) + b.value;
  }
  return st;
}

/**
 * Perf 3f: each xp record's last total level, with each skill's xp band [lo, hi) that its level held for: while every
 * skill's xp is still inside its band the levels, and so the total, are the same (guild recruiting and the shopping list
 * ask often, and xp moves far more often than levels).
 */
const TOTALS = new WeakMap<SkillXp, { lo: Float64Array; hi: Float64Array; t: number }>();
const SKILL_IDS = SKILLS.map((k) => k.id);
/** Kilncraft counts in a total only once it has some xp: a new skill's "level 1" would move guilds and shopping. */
const KILN_AT = SKILL_IDS.indexOf('kilncraft');
export function totalLevel(xp: SkillXp): number {
  let c = TOTALS.get(xp);
  if (c) {
    let i = 0;
    for (; i < SKILL_IDS.length; i++) {
      const x = xp[SKILL_IDS[i]];
      if (!(x >= c.lo[i] && x < c.hi[i])) break;
    }
    if (i === SKILL_IDS.length) return c.t;
  } else TOTALS.set(xp, (c = { lo: new Float64Array(SKILL_IDS.length), hi: new Float64Array(SKILL_IDS.length), t: 0 }));
  // the sum levelForXp gives, skill by skill (whole numbers: the order does not matter)
  let t = 0;
  for (let i = 0; i < SKILL_IDS.length; i++) {
    if (i === KILN_AT && !(xp.kilncraft > 0)) {
      c.lo[i] = -Infinity;
      c.hi[i] = Number.MIN_VALUE;
      continue;
    }
    const l = levelForXp(xp[SKILL_IDS[i]]);
    t += l;
    // level 1 is every xp under level 2's; NaN or a non-number never passes the band test and is worked out again
    c.lo[i] = l <= 1 ? (i === KILN_AT ? Number.MIN_VALUE : -Infinity) : xpForLevel(l);
    c.hi[i] = l >= MAX_LEVEL ? Infinity : xpForLevel(l + 1);
  }
  c.t = t;
  return t;
}

/** Damage reduction from armor against an attacker of a given level. */
export function armorReduction(armor: number, attackerLevel: number): number {
  return armor / (armor + 40 + attackerLevel * 8);
}

export const STASH_NAME_MAX = 16;
/** Keep vault chamber names short and plain: printable text, no markup characters. */
export function sanitizeTabName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001f\u007f-\u009f<>&"'`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, STASH_NAME_MAX)
    .trim();
}
