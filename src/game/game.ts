import { applyEdge, edgeHitMul, tickEdge, useHone } from './hones';
import { SCORCH_SHUT, SCORCH_WELL_TIP } from '../data/outpost';
import { BARTER_RANGE, barterBook, barterCamp, campFireAt } from './campbarter';
import { STALL_SITE, holdStallLooker, stallStand } from './croftguests';
import { asideLine, known } from './aside';
import { RNG } from '../core/rng';
import { bindIds, clamp, dist, fmtGold, nextIdSeq } from '../core/util';
import { BASE, EVASION_CAP, MAT, RARITY_COLORS, RARITY_NAMES, tonicDef, type InvEntry, type Item, type Slot } from '../data/items';
import { MONSTER, ZONES, monsterStats, type MonsterDef } from '../data/monsters';
import { KILN_OPEN } from '../data/kilnopen';
import { CLAYS } from '../data/kiln';
import { AIM_WEAR } from '../data/aims';
import { aimOf, blueWater, type Catch } from './aims';
import { clayCut, cutUnder, digClay, digTime, type ClayCut } from './kiln';
import { RECIPE, craftedIlvl, type Recipe } from '../data/recipes';
import { HORN_DROP } from '../data/talismans';
import { RECARVE_TROPHIES, makeTalisman, recarve, recarveBlock, recarveCost, talismanOf } from './talismanry';
import { leatherOf, makeLeather, packBlock, packOf, sewPack } from './leatherwork';
import { notAsked } from './bookfolk';
import { knowsRecipe, tickContracts } from './contracts';
import { SKILL_BY_ID, levelForXp, type SkillId } from '../data/skills';
import { addItem, addMat, bagSize, canAddMat, clearSlot, countMat, freeSlots, isPouched, removeMat } from './inventory';
import { makeItem, randomDrop, vendorPrice } from './loot';
import type { Settlement } from './market';
import { computeStats, applyTonics, armorReduction, STASH_TAB_COST, STASH_TAB_SIZE, sanitizeTabName, type GameState, type PlayerState, type Stats } from './state';
import { KEEPER_ID, KEEPER_REF, SOLO_REF, actorOf, charOf, isMe, isPlayerRef, makeActor, newPlayerWorld, refOf, type Actor, type ActorRuntime, type PlayerWorld } from './actor';
import { type Skirt, alongWall, meetWall } from './skirt';
import { LEASH_R, canTake, fightGoesOn, forPlayersNear, killPayees, lootAt, namedLoot, rewardCounted, scaleChance, scaleForPlayers, unscale } from './shares';
import { TOWN_X, TOWN_Y, TOWN_R, type GatherNode, type HiddenSite, type PlaceSite, type Station, type Warren } from './world';
import type { GameWorld } from './worldlike';
import { buildGameWorld, soloRealm, type RealmConfig } from './realm';
import { markExplored } from './realm/explored';
import { arrivalSpot } from './realm/arrival';
import { Sim } from './sim';
import { regrowMul, roadMul } from './works';
import { ropeOnArrival } from './raising';
import { seasonXp } from './seasonwork';
import { atSeasonSite, seasonSiteUnder } from './worksite';
import { History } from './history';
import { GOALS, goalOpen } from './goals';
import { onAct, tickQuests } from './quests';
import { hutFell, hutKill } from './firstlands/hut';
import { tallyKill } from './tally';
import { hookQuestTalk } from './questtalk';
import { noticesTick } from './notices';
import { taughtLine, type ActKind } from '../data/quests';
import { allyGoldCut, allyKilled, allyPos, hurtAlly } from './delveallies';
import { mateOwnRolls, partyGoldCut } from './partyshare';
import { delveClick, delveSimTick, delveTick, delveZoneLabel, leaveDelve, onDelveKill, restoreDelveSave, type DelveRun } from './dungeon';
import { playerWear, useKit } from './repair';
import { isSpecial, itemColor, itemRarityName, powerDamageMul, powerDamageTakenMul, powerHarvestBonus, powerMoveMul, powerOnHit, powerOnHurt, powerOnKill, rollSpecialDrop } from './sets';
import { REALM2_ELITE_CHANCE, eliteAbsorb, eliteOnHit, eliteTick, maybeElite, onEliteDeath, type EliteInfo } from './elites';
import { makeRegional, onRegionalDeath } from './regionals';
import { onWorldBossDeath, worldBossTick } from './worldboss';
import { huntDeath, huntTick } from './realm/wildhunt';
import { bountyHit, bountyTick, onBountyDeath, type BountyMark } from './questboard';
import { factorProceeds, factorReturn } from './factor';
import { CARAVAN_REF, SCORCH_CV_REF, caravanPos, caravanSale, caravanTick, hurtCaravan, sponsorOf, sponsorSale, sponsorUnsold } from './caravans';
import { onRaiderDeath, raidTick } from './raids';
import { currentSeason, seasonAt, seasonTick, seasonalGather, seasonalMonster } from './seasons';
import { PERSON, TOWNSFOLK, type PersonId, type SeatId } from '../data/townsfolk';
import { WAYSIDE_IDS, isWayside, type WaysideId } from '../data/waysiders';
import { waysideAt, type WaysideAt } from './realm/waysiders';
import { TOWNSFOLK_PACE, seatNear, whereIs, type Whereabouts } from './realm/townsfolk';
import { insideTown, townOf } from './realm/town';
import { residentsTown, townWire } from './townkit';
import { RUIN_REACH, moonTick, ruinAt, searchRuin } from './ruins';
import { applyAttunements, attuneAfterHit, attuneDamageTakenMul, attuneHitMul, attuneOnHurt, attuneOnKill, gatherTuning, monsterSlowMul, nextTierFind, onTechnique, playerGatherSet, techniqueTuning } from './attune';
import { seedStock } from './farming';
import { tendWarren } from './trapping';
import { unstirred } from './wild/cairn';
import { SPLIT_GEAR, aloft, ambushMul, behaviorOnAttack, blowReach, behaviorOnHit, behaviorTakenMul, behaviorTick, biteMul, burrowed, darting, dropBoulder, holdOff, initBehavior, inHurlLane, inLeapMark, leaping, moveMul, rootRadius, skyLift, splitApart } from './behaviors';
import { campTick, initCamps, onCampDeath, pruneCampTimers, sleepCamps } from './camps';
import { HIDDEN_REACH, PLACE_REACH, hiddenAt, onPlaceFoeDeath, placeAt, placesTick, searchHidden, usePlace } from './places';
import { outpostTick, respawnPoint, restMul } from './outpost';
import { stillAt, wildDeath } from './wildbeasts';
import type { Watched } from './wild/wary';
import { applyHomestead, crofterJoins, homeRestMul } from './homestead';
import { loreTuning, playerHarvest } from './lore';
import { adoptBeasts, noteBeast } from './beastlore';
import { adoptGoods, fallOf, noteFell, noteFelled, noteGot, noteHarvest, noteHaul, noteXp, type Fall } from './spoils';
import { playerFinds, playerPart, playerSpoils, tellReach, tiePouch } from './bookdrops';
import { makePattern, patternPiece } from './bookgear';
import { BOOK_SHOP, pouched, type BookRow } from '../data/itembook';
import { campRestMul } from './roadcamps';
import { awayFill, awayGold, awayItem, awayMat, collectAway, keepsakeFor, mailboxOf, tellFor } from './mail';
import { wholeMonster } from './monstershape';
import { teleCraft, teleDeath, teleGather, teleGold, teleHit, teleHurt, teleKill, teleLoot, teleTick, teleUse, teleXp } from './telemetry';

const isDead = (m: Monster) => m.dead;

export type Ref = 'player' | string; // 'player' or agent id

export interface Monster {
  id: number;
  def: MonsterDef;
  name: string;
  level: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  dmg: number;
  armor: number;
  xp: number;
  gold: number;
  spawner: number;
  target: Ref | null;
  atkTimer: number;
  homeX: number;
  homeY: number;
  wanderAt: number;
  wx: number;
  wy: number;
  boss: boolean;
  flash: number;
  face: number;
  contrib: Map<Ref, number>;
  /** When the player first struck it (world seconds; play data, telemetry.ts). */
  teleAt?: number;
  dead: boolean;
  size: number;
  color: string;
  accent: string;
  /** Set when this spawn rolled as an elite champion (see elites.ts). */
  elite?: EliteInfo;
  /** World boss def id (see worldboss.ts). */
  worldBoss?: string;
  /**
   * S3.2 (runtime only, shares.ts): an elite or boss grown for the players on it: how many it is grown for (absent: 1)
   * and its own maximum health before it grew.
   */
  scaledFor?: number;
  baseHp?: number;
  /** A notice's bounty target (questboard.ts; runtime only). */
  bounty?: BountyMark;
  /** Attunement slow (runtime only). */
  slowUntil?: number;
  slowPct?: number;
  /** Hunter's Mark (runtime only). */
  markUntil?: number;
  /** Index of the warren this monster is raiding (see raids.ts; runtime only). */
  raid?: number;
  /** The Greenwood place this foe belongs to (places.ts: Old Rootgrubber; runtime only). */
  place?: string;
  /** Monster camp index (camps.ts) and whether this is its leader (runtime only). */
  camp?: number;
  leader?: boolean;
  /** Behaviour state (behaviors.ts; runtime only): hidden ambusher, its opening blow, a skittish one's flight. */
  lurk?: boolean;
  ambushHit?: boolean;
  fleeUntil?: number;
  fled?: boolean;
  /** Monsters 3.0 (runtime only): a shield-bearer's open guard, a mender's channel and count, a burrower's dive. */
  guardOpenUntil?: number;
  guardFxAt?: number;
  mendAt?: number;
  mendCast?: number;
  mends?: number;
  burrowUntil?: number;
  burrowAt?: number;
  dug?: boolean;
  /**
   * Monsters 5.0 (runtime only): a leaper's next leap, the spot it marked, when it takes off and where from, and how
   * long it stays winded after a miss; a scorcher's embers, its last ember spot, its dart and its next burn.
   */
  leapAt?: number;
  leapX?: number;
  leapY?: number;
  leapOff?: number;
  leapFromX?: number;
  leapFromY?: number;
  windedUntil?: number;
  embers?: Ember[];
  emberX?: number;
  emberY?: number;
  dartAt?: number;
  dartX?: number;
  dartY?: number;
  dartUntil?: number;
  burnAt?: number;
  /** Monsters 5.1 (runtime only): a hurler's next hurl, and the lane of the boulder it is heaving or rolling. */
  hurlAt?: number;
  hurl?: Lane;
  /**
   * Monsters 6 (runtime only): a swooper's next take-off, when it took wing (aloft while set), its angle on its circle,
   * the spot it marked, when it dives and where from; a weaver's next spit, the spot its glob is bound for and when it
   * lands (and whether it is on its way), and its webs on the ground; a snagroot's next roots, when the ring it is
   * drawing closes, and who its roots hold until when.
   */
  swoopAt?: number;
  skyAt?: number;
  skyA?: number;
  swoopX?: number;
  swoopY?: number;
  swoopOff?: number;
  swoopFromX?: number;
  swoopFromY?: number;
  webAt?: number;
  webX?: number;
  webY?: number;
  webOff?: number;
  webSpat?: boolean;
  webs?: Web[];
  rootAt?: number;
  rootOff?: number;
  rootHeld?: Ref[];
  rootUntil?: number;
  /**
   * Monsters 7 (runtime only): a siltcoil's next whirl and when its jaws snap; a sootshell's next breath, when it
   * belches, its bank of smoke and the bank's next choke; a hoarwisp cracked (badly hurt, about to split), and on one
   * of its halves: that it is one, when it has formed, when it melts away with nobody left to fight.
   */
  dragAt?: number;
  dragOff?: number;
  smokeAt?: number;
  smokeOff?: number;
  smoke?: Smoke;
  chokeAt?: number;
  cracked?: boolean;
  half?: boolean;
  formUntil?: number;
  meltAt?: number;
  /**
   * Realm 2.0 (runtime only, behaviors.ts): a charger's next charge, until when it backs up for a run, and the lane it
   * paws over, then runs (the lane's `at` is how far it has run) and how many it has run this fight; a rallier's call
   * (when it sounds, the spots its kin will come from, the damage it has taken while calling), whether its kin came
   * this fight, its calls tried and when it may try again; and on a kin that answered a call: that it did (it slips
   * away when the fight is over).
   */
  chargeAt?: number;
  chargeBack?: number;
  charge?: Lane;
  charges?: number;
  rallyOff?: number;
  rallySpots?: { x: number; y: number }[];
  rallied?: boolean;
  rallyTries?: number;
  rallyAt?: number;
  rallyHurt?: number;
  summoned?: boolean;
  /**
   * Realm 2.0, land C (runtime only, behaviors.ts): a volleyer's next volley, the spines it is about to loose (or is
   * loosing) and how many volleys it has loosed this fight; a surger's next wave, the wave it drums up (or that rolls)
   * and how many waves it has called this fight.
   */
  volleyAt?: number;
  volley?: Volley;
  volleys?: number;
  surgeAt?: number;
  surge?: Wave;
  surges?: number;
  /**
   * Realm 2.0, land E (runtime only, behaviors.ts): a sweeper's next sweep and the arc it is about to sweep (or just
   * swept) and how many it has lowered its head for this fight; a thorn-coat's next bristling, when its bristling ends
   * (its coat is up from then), when the coat falls, when each striker was last pricked, how many coats it has grown
   * this fight and whether this one bursts as it falls.
   */
  sweepAt?: number;
  sweep?: Sweep;
  sweeps?: number;
  thornAt?: number;
  thornOff?: number;
  thornUntil?: number;
  thornPricked?: Record<string, number>;
  thornCoats?: number;
  thornBurst?: boolean;
  /**
   * Realm 2.0, land B (runtime only, behaviors.ts): a shell-up's health lost since it last opened, whether its shell
   * has creaked since, when its shut shell opens again, how many times it has shut this fight and whether this opening snaps.
   */
  shellLost?: number;
  shellCreaked?: boolean;
  shellUntil?: number;
  shellShuts?: number;
  shellSnap?: boolean;
  /**
   * Realm 2.0, land B (runtime only, behaviors.ts): a lunger's next dive, when it bursts up, the spot it bursts at
   * (ringed by ripples), how many lunges this fight, and whether this one rings wide.
   */
  lungeAt?: number;
  lungeOff?: number;
  lungeX?: number;
  lungeY?: number;
  lunges?: number;
  lungeWide?: boolean;
  /**
   * Realm 2.0, land D (runtime only, behaviors.ts): a duster's next shedding, when its dust settles, who it clings to
   * and until when; a thrummer's next pulse, the pulse it swells for (or that rolls) and how many it has sounded this
   * fight.
   */
  dustAt?: number;
  dustOff?: number;
  dusted?: Ref[];
  dustUntil?: number;
  thrumAt?: number;
  thrum?: Pulse;
  thrums?: number;
  /**
   * Realm 2.0, land G (runtime only, behaviors.ts): a ring-runner's next ring, the ring it runs and how many it has run
   * this fight; a banner-bearer's next banner and the one it plants (or that stands).
   */
  ringAt?: number;
  ring?: FireRing;
  rings?: number;
  bannerAt?: number;
  banner?: WarBanner;
  /**
   * The wild between the towns (runtime only, src/game/wild/). A wary one: when its herd's ears began to come up, whom it
   * watches while they are, what it runs from, how often it has bolted and when it has its breath back.
   */
  earsAt?: number;
  watch?: Watched[];
  boltX?: number;
  boltY?: number;
  bolts?: number;
  breathAt?: number;
  /** ...and who struck it unaware before it had ever bolted. */
  stalkedBy?: Ref;
  /**
   * A pilferer: its hole and the second some have, whether it has something in its jaws, what (a hash: wild/pilfer.ts) and
   * whether that is gear and gleams, the hole it runs to, until when it is down there, when it finds more.
   */
  den?: [x: number, y: number];
  den2?: [x: number, y: number];
  carrying?: boolean;
  find?: number;
  gleam?: boolean;
  runTo?: readonly [x: number, y: number];
  dennedUntil?: number;
  findAt?: number;
  /** A cairn: a heap of stones (its hours are over); when it is up on its feet; when its foot comes down (the ring round it); the life it got up with, and how often it has stamped since. */
  heaped?: boolean;
  upAt?: number;
  stompOff?: number;
  roseHp?: number;
  stomps?: number;
  /**
   * One of a yoked pair (wild/yoked.ts): its mate's id (undefined: not looked for yet; -1: widowed), when they next run, the
   * run itself (one object both hold), and until when it lies sprawling.
   */
  mate?: number;
  chainAt?: number;
  chain?: ChainRun;
  sprawlUntil?: number;
  /** Called up at a place (wild/wake.ts): which, and until when it stays with nobody at it. The server's own. */
  woken?: { place: string; until: number };
  /** The wall it is getting round (skirt.ts), once one has stopped it. Of the moment: never saved, never sent. */
  skirt?: Skirt;
}

/**
 * A yoked pair's run with the chain taut between them (wild/yoked.ts): from (x0, y0) along the unit (ux, uy) for `len` tiles. Until
 * `off` they walk apart to its two ends (`wind`: for how long); then the chain's front is `at` tiles along. `hit`: who it swept already.
 */
export interface ChainRun {
  /** The one of the two that works it out. */
  lead: number;
  x0: number;
  y0: number;
  ux: number;
  uy: number;
  len: number;
  off: number;
  wind: number;
  at: number;
  hit: Ref[];
}

/**
 * Realm 2.0: a thrummer's pulse (behaviors.ts). Its throat swells at (x, y) until `off`, then the pulse rolls out, its
 * front at `at` tiles, judging everyone it comes past once (`hit`: struck, or sheltered from it); `again`: a second beat follows once this one is spent. `wind`: how
 * long its throat swells for this beat.
 */
export interface Pulse {
  x: number;
  y: number;
  off: number;
  wind: number;
  at: number;
  hit: Ref[];
  again?: boolean;
}

/**
 * Realm 2.0: a ring-runner's ring round (x, y), `r` tiles wide (behaviors.ts). It takes its place at angle `a0` until
 * `off`, then runs the circle (`dir` 1 or -1) and closes it at `end`: everything inside burns.
 */
export interface FireRing {
  x: number;
  y: number;
  r: number;
  a0: number;
  dir: number;
  off: number;
  end: number;
}

/**
 * Realm 2.0: a war banner at (x, y) (behaviors.ts): planted from `up` until `until`, or until it is pulled down (`torn`
 * 0..1: how far whoever stands at its foot has got).
 */
export interface WarBanner {
  x: number;
  y: number;
  up: number;
  until: number;
  torn: number;
}

/**
 * Realm 2.0: a sweeper's arc (behaviors.ts). Head down at (x, y), facing angle `a`, it sweeps everyone within `r`
 * tiles and `half` radians of its facing at `off` (once); the arc stays shown a moment after (`hit` the struck).
 */
export interface Sweep {
  x: number;
  y: number;
  a: number;
  r: number;
  half: number;
  off: number;
  hit: Ref[];
  /** It has swept (the arc is spent, shown a moment more). */
  done?: boolean;
  /** A wide sweep (every third a fight: a wider, deeper arc, its head down `wind` seconds). */
  wide?: boolean;
  wind?: number;
}

/**
 * Realm 2.0: a volleyer's spines (behaviors.ts): curled up until `off`, it looses them down its `spokes` (each a Lane
 * from its feet; one set shares one `hit` list); every third volley an `echo` set, turned to fill the gaps, follows at
 * `echoOff`.
 */
export interface Volley {
  off: number;
  spokes: Lane[];
  echo?: Lane[];
  echoOff?: number;
}

/**
 * Realm 2.0: a surger's wave (behaviors.ts). Its maker braced at (x, y); the wave rolls along (ux, uy) from `from` to
 * `to` tiles (measured from that spot), its front at `at`, after the drumming ends at `off`. It sweeps a band `half`
 * tiles to either side, judging everyone it comes past once (`hit`: struck, or dry), but breaks round its maker: the lee behind it (`lee` tiles to
 * either side, SURGE_LEE_LEN deep) stays dry. `back`: the backwash that rolls the other way once this one is spent.
 */
export interface Wave {
  x: number;
  y: number;
  ux: number;
  uy: number;
  off: number;
  at: number;
  from: number;
  to: number;
  half: number;
  lee: number;
  hit: Ref[];
  back?: Wave;
  /** This is a backwash (it rolls back toward where its maker's quarry stood). */
  wash?: boolean;
}

/** A sootshell's bank of smoke (behaviors.ts): it chokes whoever stands in it, and hides its maker, until it thins. */
export interface Smoke {
  x: number;
  y: number;
  at: number;
  r: number;
}

/** A weaver's web on the ground (behaviors.ts): it slows whoever stands in it until it blows away. */
export interface Web {
  x: number;
  y: number;
  at: number;
}

/**
 * A hurler's boulder (behaviors.ts): its lane runs from (x0, y0) along (ux, uy) for `len` tiles; it is heaved
 * overhead until `off`, then rolls down the lane (`at`: tiles rolled so far), striking each of `hit` once.
 */
export interface Lane {
  x0: number;
  y0: number;
  ux: number;
  uy: number;
  len: number;
  off: number;
  at: number;
  hit: Ref[];
  /** Monsters 5.2: an elite's boulder splits as it is thrown: the fork's lane (same throw, shares `off` and `hit`). */
  twin?: Lane;
  /** Realm 2.0: a charger's lane that ends on something solid (a rock, a trunk, a wall): it runs into it, stunned. */
  wall?: boolean;
  /** Realm 2.0: a charger's every third run, run faster (behaviors.ts CHARGE_FAST). */
  fast?: boolean;
}

/** A scorcher's ember on the ground (behaviors.ts): harmless while it kindles, then it burns until it dies out. */
export interface Ember {
  x: number;
  y: number;
  at: number;
}

export interface GroundLoot {
  id: number;
  x: number;
  y: number;
  entry: InvEntry | null;
  gold: number;
  expires: number;
  /**
   * S3.2: personal loot, seen and taken only by the player with this ref for its whole life (shares.ts `canTake`).
   * Absent: free loot, as always solo (set only with two players or more, or a keeper: `Game.lootOwner`).
   */
  owner?: Ref;
}

export interface Floater {
  x: number;
  y: number;
  text: string;
  color: string;
  t: number;
  big?: boolean;
  /** Quiet text (XP drops): smaller and softer. */
  small?: boolean;
  /** S3.6b: whose words these are (what they gained, spent, learned): in a shared realm nobody else is sent them. Unset: said for all to see. */
  of?: Ref;
}

export interface Projectile {
  x: number;
  y: number;
  tx: number;
  ty: number;
  t: number;
  dur: number;
  color: string;
  kind: 'arrow' | 'bolt' | 'spit';
}

export interface Fx {
  kind: string;
  x: number;
  y: number;
  t: number;
  /** Optional detail for the renderer (a color, a node id). */
  tag?: string;
}

export interface ChatMsg {
  t: number;
  from: string;
  text: string;
  kind: 'world' | 'trade' | 'system' | 'loot' | 'me' | 'event' | 'whisper' | 'party' | 'guild';
  /** For whispers: true when the player sent it (from = recipient name). */
  out?: boolean;
  color?: string;
  /** S3.6b: about the one it is said to ("You slew...", a receipt): in a shared realm nobody else hears it. */
  own?: true;
  /** L2: typed by a player of the realm: shown as plain text (ui/playerline.ts). */
  plr?: true;
}

export type PlayerAction =
  | { type: 'gather'; node: GatherNode; timer: number }
  /** Clay dug at the node's cut (kiln.ts `clayCut`): the player stands on the cut's tile. */
  | { type: 'dig'; node: GatherNode; timer: number }
  | { type: 'attack'; monster: Monster }
  | { type: 'station'; station: Station; to?: { x: number; y: number } } // to: the season's work, away from the Yard's door (worksite.ts)
  /** `at`: when the way to them was last looked for (game time). `met`: their card is open, one walks along with them. */
  | { type: 'resident'; seat: SeatId; key: string; at?: number; met?: true }
  | { type: 'craft'; recipe: Recipe; left: number; timer: number }
  /** `told`: this click was answered that the bags are full. */
  | { type: 'loot'; loot: GroundLoot; told?: boolean }
  | { type: 'snare'; warren: Warren }
  | { type: 'ruin'; ruin: number }
  | { type: 'place'; site: PlaceSite }
  | { type: 'hidden'; site: HiddenSite }
  | { type: 'barter'; site: number }
  | null;

export interface Ability {
  id: string;
  name: string;
  key: string;
  level: number;
  cd: number;
  desc: string;
  icon: string;
}

export const ABILITIES: Ability[] = [
  { id: 'rend', name: 'Rending Blow', key: '1', level: 1, cd: 5, icon: '💥', desc: 'Strike your target for 220% damage.' },
  { id: 'sweep', name: 'Arc Sweep', key: '2', level: 6, cd: 9, icon: '🌀', desc: 'Hit every enemy near your target for 140% damage.' },
  { id: 'wind', name: 'Second Wind', key: '3', level: 12, cd: 25, icon: '💚', desc: 'Recover 35% of your maximum health.' },
  { id: 'trance', name: 'Battle Trance', key: '4', level: 20, cd: 40, icon: '⚡', desc: 'For 6s: +50% attack speed and +25% movement speed.' },
];

type Listener = (...a: any[]) => void;

/** Potion slot cooldown in seconds. */
export const POTION_CD = 12;

// residents (tiles): a click's circle on one, where one stops beside them, how far their ops are done from
const RESIDENT_CLICK = 0.7;
/** `residentAt`'s own, for a wayside person. */
const WAYSIDE = { home: false } as WaysideAt;
const RESIDENT_BESIDE = 1.2;
const RESIDENT_RANGE = 4.5;
/** The way after a walking resident is looked for again once its end is this far from them. */
const RESIDENT_STRAY = 1.6;
/** `residentAt`'s own, written for one body after the other. */
const RESIDENT: Whereabouts = { x: 0, y: 0, moving: false, fx: 0, fy: 1, home: true };

/** Bag slot of the draught to drink: the weakest one that covers the missing health, else the strongest. -1 if none. */
export function pickDraught(inv: (InvEntry | null)[], missing: number): number {
  let best = -1;
  let bestHeal = 0;
  let cover = -1;
  let coverHeal = Infinity;
  inv.forEach((e, i) => {
    if (!e || e.kind !== 'mat' || !e.id.startsWith('pot_')) return;
    const h = MAT[e.id]?.heal;
    if (!h) return;
    if (h > bestHeal) (bestHeal = h), (best = i);
    if (h >= missing && h < coverHeal) (coverHeal = h), (cover = i);
  });
  return cover >= 0 ? cover : best;
}

export class Game {
  /** The realm's config (realm.ts): size, seed, zones, population rules. Solo unless the caller passes one. */
  realm: RealmConfig;
  /** The map (worldlike.ts GameWorld): solo's `World`, a Hollow Stair floor, or a chunked realm's (realm/harness.ts). */
  world: GameWorld;
  /**
   * A chunked realm (R1.5, the `?realm=big` dev harness): the world follows the player (awake chunks), and the sim and
   * the systems of the solo map (caravans, raids, camps, places, outposts, the moon's ruins, the Hollow Stair, the
   * world bosses, the seasons' events) wait for R1.9 and R2.
   */
  readonly chunked: boolean;
  monsters: Monster[] = [];
  loot: GroundLoot[] = [];
  /** The end whose own spoils are being given out this moment: what `dropLoot` drops goes into the payee's record (spoils.ts). */
  fallen: Fall | null = null;
  floaters: Floater[] = [];
  projectiles: Projectile[] = [];
  fx: Fx[] = [];
  chat: ChatMsg[] = [];
  /**
   * S3.1a: the players in this Game, by id, in join order (actor.ts). Solo: one, `SOLO_REF`. The server (S3.6) adds
   * one per joined character.
   */
  players = new Map<string, Actor>();
  /**
   * The acting player: `p` and the player's runtime fields below read and write it. Solo: always the one actor. Switch
   * only through `withActor`.
   */
  actor!: Actor;
  /** S3.1b: the players by ref (`actorOf`). Kept by the constructor, `addActor` and `removeActor`. */
  readonly byRef = new Map<Ref, Actor>();
  /**
   * S3.2: the players in join order as an array (the same actors as `players`), for the realm's loops over every
   * player in hot paths (monsters' aggro, area blows) without an iterator. Kept with `players`; never write it.
   */
  readonly roster: Actor[] = [];
  /**
   * S3.1b: the stand-in that acts in every realm phase of `update` when set (`useKeeper`: the shared realm, tests): a
   * character parked where nothing is awake, never in `players`, ref `KEEPER_REF`. Null (solo, S2's one-player host):
   * the primary actor acts in the realm phases, as before.
   */
  keeper: Actor | null = null;
  /**
   * S3.1b: player reads made in a realm phase (`p`, a runtime field, `refOf`, `isMe`) since this Game was made: code
   * that still reads "the player" where no player is acting. `/status` shows it; QA brings it to 0 (S3.14).
   */
  strayP = 0;
  /** S3.1b: called at every stray read when set (QA: `g.onStray = () => console.trace()` finds the reader). */
  onStray: (() => void) | null = null;
  /**
   * S3.6b (the realm host): an error raised while the game has some player act in the middle of other work (their phase of
   * the tick, a blow a monster deals them, their share of another's kill) is theirs: it goes here and ends there, and the
   * work around it goes on (`withActor` then gives undefined). Null (solo, tests): every error reaches the caller.
   */
  onActorError: ((a: Actor, e: unknown) => void) | null = null;
  /** Other work is under way: set by the host round a tick, by `withActor` round what it runs. */
  guarded = false;
  /** True while a realm phase of `update` runs (cleared inside `withActor` to a player). */
  private realmPhase = false;
  sim: Sim;
  history: History;
  r = new RNG((Date.now() * 7) >>> 0);
  /**
   * The real (wall) clock, in ms, for the systems that follow it on purpose (the realm's busy hours, the moon). Every
   * wall-clock read that changes state goes through here (never `new Date()`, which ignores a pinned `Date.now`), so a
   * seeded realm replays identically when the clock is pinned. Not saved.
   */
  wallClock: () => number = () => Date.now();
  private nextMonsterId = 1;
  /** Seconds until the goals are looked at again (some finish away from any action: a market fill, a snare). */
  private goalTick = 2;
  /** Seconds until the quests' state checks (quests.ts tickQuests, 1 Hz). */
  private questTick = 1;
  private nextLootId = 1;
  private listeners: Record<string, Listener[]> = {};
  settlement: Settlement;
  /** World time of the last sample of the adventurers' tasks (telemetry.ts). */
  teleSample = 0;
  /**
   * S2.3: set on the realm server's client only (src/net/realmview.ts `bindGame`): the player's ops (ops.ts `act`)
   * travel to the server instead of running here. Null in the solo game and on the server.
   */
  remoteOp: ((op: string, args: unknown[]) => unknown) | null = null;
  /** L2: on the realm's page, the chat box (net/realmtalk.ts): what is typed goes to the server. */
  realmTalk: { typed(line: string): 'redraw' | 'unsent' | null; mutes(m: ChatMsg): boolean } | null = null;

  /** `seed` (optional) makes the game + sim RNGs reproducible (tests); the real game seeds from the clock. `realm`
   * (optional) picks the realm; the default is the solo realm on the save's world seed, today's game. `world`
   * (optional, S2.1: the server's realm, built and warmed at boot) is the realm's map, built from `realm` otherwise. */
  constructor(public s: GameState, seed?: number, realm?: RealmConfig, world?: GameWorld) {
    if (seed !== undefined) this.r = new RNG(Math.imul(seed >>> 0, 7) >>> 0);
    // the save's player is the first actor, acting from here on (before `recalc` and the Stair's restore, which write
    // its runtime fields); its per-player world state is the GameState itself, so the save keeps its shape
    this.actor = makeActor(SOLO_REF, SOLO_REF, s.player, s);
    this.players.set(SOLO_REF, this.actor);
    this.byRef.set(SOLO_REF, this.actor);
    this.roster.push(this.actor);
    // item ids count on in the realm (repaired from the ids already there if the counter was lost)
    s.idSeq = nextIdSeq(s, s.idSeq);
    bindIds(s);
    this.realm = realm ?? soloRealm(s.seed);
    this.world = world ?? buildGameWorld(this.realm);
    this.chunked = this.realm.plan !== 'solo';
    // snares whose warren no longer exists (the map can change across versions) free their slot
    if (s.player.snares) s.player.snares = s.player.snares.filter((n) => n.w < this.world.warrens.length);
    pruneCampTimers(s, this.world.camps.length); // timers of camps the map no longer has
    this.recalc();
    restoreDelveSave(this);
    // Validate position (the map may change across versions); where a town is drawn, each to a tile of their own
    const walks = (c: { x: number; y: number }) => this.world.walkable(Math.floor(c.x), Math.floor(c.y));
    const taken = new Set([s.player, ...s.agents].filter(walks).map((c) => this.world.idx(Math.floor(c.x), Math.floor(c.y))));
    if (!walks(s.player)) Object.assign(s.player, arrivalSpot(this.world, SOLO_REF, taken));
    for (const a of s.agents) if (!walks(a)) Object.assign(a, arrivalSpot(this.world, a.id, taken));
    for (const sp of this.world.spawners) for (let i = 0; i < sp.max; i++) this.spawnMonster(sp.idx);
    // a chunked realm wakes the ring round the player at once (the boot), then a chunk a tick as they walk
    if (this.chunked) this.followWorld(Infinity);
    initCamps(this);
    this.settlement = {
      credit: (o, g, reason) => this.credit(o, g, reason),
      giveMat: (o, mat, q) => this.giveMat(o, mat, q),
      giveItem: (o, it) => this.giveItem(o, it),
      onTrade: (mat, p, q, buyer, seller) => {
        this.sim.onTrade(mat, p, q, buyer, seller);
        // quests: a player's trades on the order book (filled at once or resting), told to that player (sweep rule R4)
        const pb = actorOf(this, buyer);
        const ps = actorOf(this, seller);
        if (pb) this.withActor(pb, () => this.act('buy', mat, q, 'book'));
        else if (isPlayerRef(buyer)) awayFill(this, buyer, 'buy', mat, q); // (not in the game: it counts as they join)
        if (ps && ps !== pb) this.withActor(ps, () => this.act('sell', mat, q, 'book'));
        else if (!ps && isPlayerRef(seller)) awayFill(this, seller, 'sell', mat, q);
      },
    };
    this.sim = new Sim(this, seed);
    this.history = new History(this);
    hookQuestTalk(this);
    // a solo start credits an old save's kills to the hunter's notes; a realm's players come through `addActor`, its page never
    if (!this.chunked) (adoptBeasts(this), adoptGoods(this));
  }

  // ---------- events ----------
  on(ev: string, fn: Listener) {
    (this.listeners[ev] ??= []).push(fn);
  }
  hasListener(ev: string) {
    return !!this.listeners[ev]?.length;
  }
  emit(ev: string, ...a: any[]) {
    for (const fn of this.listeners[ev] ?? []) fn(...a);
  }
  /**
   * The act bus (docs/design/quests.md §2): the player did something a quest may ask for (`id` and `extra` by kind:
   * data/quests.ts ActKind). The player's alone; it only listens (no rng, no state unless a quest is running), then
   * emits 'act' for anyone else who wants it. `quest`: the one quest it was done for (its own button); no other counts it.
   */
  act(kind: ActKind, id?: string, n = 1, extra?: string, quest?: string) {
    if (id && (kind === 'gather' || kind === 'harvest' || kind === 'craft')) noteGot(this, id, n);
    if (this.p.quests) onAct(this, kind, id, n, extra, quest);
    if (this.listeners.act?.length) this.emit('act', kind, id, n, extra);
  }

  // ---------- actors (S3.1a, actor.ts) ----------
  /** The acting player's character (`withActor` points `s.player` at the acting actor's). */
  get p() {
    if (this.realmPhase) this.stray();
    return this.s.player;
  }

  /** S3.1b: count a player read if a realm phase is running (see `strayP`). `refOf` and `isMe` call it too. */
  stray() {
    if (!this.realmPhase) return;
    this.strayP++;
    this.onStray?.();
  }

  /** The acting actor's runtime fields, for the accessors below (a read in a realm phase is a stray). */
  private art(): ActorRuntime {
    if (this.realmPhase) this.stray();
    return this.actor.rt;
  }

  /**
   * Run `fn` as actor `a`: inside, `p`, `s.player` and the runtime fields below are `a`'s; the acting actor and its
   * character come back afterwards, even if `fn` throws. Nests. Solo always calls it with the acting actor outside
   * the realm phases: then it is just `fn()`. Nothing else changes hands: the realm (`s`, `world`, monsters, loot, the
   * sim, `r`) is shared. Inside a realm phase, `withActor(a)` names a player on purpose: no stray reads inside.
   * Refuses an actor that is not in the game (removed, or never added), except the keeper.
   */
  withActor<T>(a: Actor, fn: () => T): T {
    const prev = this.actor;
    const realm = this.realmPhase;
    if (a === prev && !realm) return fn();
    if (a !== this.keeper && this.players.get(a.id) !== a) throw new Error(`actor ${a.id} is not in the game`);
    // whoever swapped `s.player` directly (S2's realm host, the client's realm view) swapped the acting character
    prev.ch = this.s.player;
    this.actor = a;
    this.s.player = a.ch;
    this.realmPhase = a === this.keeper;
    // (the caller's own error, and the keeper's, stay the caller's)
    const theirs = this.guarded && a !== this.keeper && this.onActorError;
    const guarded = this.guarded;
    this.guarded = true;
    try {
      return fn();
    } catch (e) {
      if (!theirs) throw e;
      theirs(a, e);
      return undefined as T;
    } finally {
      this.guarded = guarded;
      a.ch = this.s.player;
      this.actor = prev;
      this.s.player = prev.ch;
      this.realmPhase = realm;
    }
  }

  /**
   * A second (third...) player joins this Game: a new actor with fresh runtime fields and its stats computed. From
   * the next `update` it ticks in every per-actor phase, after the players before it. `mine` (S3.3) is the
   * character's own `PlayerWorld`: a fresh one (nothing found or searched) unless the server passes their saved one.
   */
  addActor(id: string, ref: Ref, ch: PlayerState, mine: PlayerWorld = newPlayerWorld()): Actor {
    if (this.players.has(id) || id === KEEPER_ID) throw new Error(`actor ${id} is already in the game`);
    if (this.byRef.has(ref) || !isPlayerRef(ref)) throw new Error(`ref ${ref} is taken or not a player's`);
    const a = makeActor(id, ref, ch, mine);
    this.players.set(id, a);
    this.byRef.set(ref, a);
    this.roster.push(a);
    this.withActor(a, () => (this.recalc(), collectAway(this), this.sim.ties.onJoin(), crofterJoins(this), adoptBeasts(this), adoptGoods(this), this.tellAside())); // (S3.4a: and what came for them while away; S3.5a: a contest it ended)
    return a;
  }

  /** One quiet line as the acting player comes in, when things of theirs wait (aside.ts). */
  tellAside() {
    const line = asideLine(this.p);
    if (line) this.system(line);
  }

  /** A player leaves (never the acting one, nor the last). Monsters set on its ref forget it. */
  removeActor(id: string) {
    const a = this.players.get(id);
    if (!a) return;
    if (a === this.actor) throw new Error('the acting actor cannot leave');
    this.players.delete(id);
    this.byRef.delete(a.ref);
    this.roster.splice(this.roster.indexOf(a), 1);
    for (const m of this.monsters) if (m.target === a.ref) m.target = null;
  }

  /**
   * S3.1b: from now on the realm phases of `update` run as the keeper: `ch` (a character parked where nothing is
   * awake) with fresh runtime fields. A stray `g.p` there reads the keeper (nothing happens, never a crash) and counts
   * in `strayP`. Once per Game.
   */
  useKeeper(ch: PlayerState): Actor {
    if (this.keeper) throw new Error('the game already has a keeper');
    const k = (this.keeper = makeActor(KEEPER_ID, KEEPER_REF, ch, newPlayerWorld()));
    const s0 = this.strayP;
    this.withActor(k, () => this.recalc());
    this.strayP = s0; // (its own stats, read on purpose)
    return k;
  }

  /**
   * S3.6 (the realm host, once, before anyone joins): the keeper `ch` also acts between the ticks, and the character
   * this Game was made with is no longer in it: every player comes in through `addActor`, with a ref and a world of their
   * own, and acts only inside `withActor`. Code that forgets it reads the keeper, never another player.
   */
  restKeeper(ch: PlayerState): Actor {
    const first = this.actor;
    const k = this.useKeeper(ch);
    this.actor = k;
    this.s.player = ch;
    this.removeActor(first.id);
    return k;
  }

  /** Every player in join order, each as the acting one (a per-actor phase of `update`). */
  private eachActor(fn: (this: Game, dt: number) => void, dt: number) {
    for (const a of this.players.values()) {
      if (a === this.actor) fn.call(this, dt);
      else this.withActor(a, () => fn.call(this, dt));
    }
  }

  /**
   * S3.3: run `fn` once for every player in join order, each as the acting one: a system's per-player half called
   * from inside a realm phase, at the very place its solo statement ran (the solo order is unchanged). Outside a realm
   * phase too (tests, ops). The keeper is never one of them.
   */
  eachPlayer(fn: (this: Game) => void) {
    const list = this.roster;
    for (let i = 0; i < list.length; i++) this.withActor(list[i], () => fn.call(this));
  }

  /** A realm phase of `update`: as the keeper when there is one, else as the acting (primary) actor. */
  private inRealm(fn: (this: Game, dt: number) => void, dt: number) {
    this.realmPhase = true;
    try {
      const k = this.keeper;
      if (k) this.withActor(k, () => fn.call(this, dt));
      else fn.call(this, dt);
    } finally {
      this.realmPhase = false;
    }
  }

  // The acting player's runtime fields (actor.ts ActorRuntime: same names, same meanings as when they were fields).
  get path() { return this.art().path; }
  set path(v: ActorRuntime['path']) { this.art().path = v; }
  get action() { return this.art().action; }
  set action(v: PlayerAction) { this.art().action = v; }
  get cooldowns() { return this.art().cooldowns; }
  set cooldowns(v: Record<string, number>) { this.art().cooldowns = v; }
  get buffs() { return this.art().buffs; }
  set buffs(v: { trance: number }) { this.art().buffs = v; }
  /** World time when the potion slot is ready again (not saved). */
  get potionCdUntil() { return this.art().potionCdUntil; }
  set potionCdUntil(v: number) { this.art().potionCdUntil = v; }
  get stats() { return this.art().stats; }
  set stats(v: Stats) { this.art().stats = v; }
  get atkTimer() { return this.art().atkTimer; }
  set atkTimer(v: number) { this.art().atkTimer = v; }
  get eatTimer() { return this.art().eatTimer; }
  set eatTimer(v: number) { this.art().eatTimer = v; }
  get lastHurt() { return this.art().lastHurt; }
  set lastHurt(v: number) { this.art().lastHurt = v; }
  get invuln() { return this.art().invuln; }
  set invuln(v: number) { this.art().invuln = v; }
  get moving() { return this.art().moving; }
  set moving(v: boolean) { this.art().moving = v; }
  get face() { return this.art().face; }
  set face(v: number) { this.art().face = v; }
  /** The player's walking pace this tick (tiles a second; S2.2: the realm server sends it for the client's prediction). */
  get speed() { return this.art().speed; }
  set speed(v: number) { this.art().speed = v; }
  get openStation() { return this.art().openStation; }
  set openStation(v: Station | null) { this.art().openStation = v; }
  get keys() { return this.art().keys; }
  set keys(v: { x: number; y: number }) { this.art().keys = v; }
  /** Active Hollow Stair run (runtime only; the overworld is stashed inside it). */
  get delve() { return this.art().delve; }
  set delve(v: DelveRun | null) { this.art().delve = v; }
  /** What the player's blows this moment count as in the play data (an ability's id while it is cast, else basic). */
  get teleSrc() { return this.art().teleSrc; }
  set teleSrc(v: string) { this.art().teleSrc = v; }
  /** XP gained since the last XP drop, per skill (shown as small "+N Skill xp" floaters, at most about once a second). */
  get xpDrops() { return this.art().xpDrops; }
  set xpDrops(v: Partial<Record<SkillId, number>>) { this.art().xpDrops = v; }
  private get xpDropIn() { return this.art().xpDropIn; }
  private set xpDropIn(v: number) { this.art().xpDropIn = v; }
  private get fullSaid() { return this.art().fullSaid; }
  private set fullSaid(v: number) { this.art().fullSaid = v; }

  get now() {
    return this.s.time;
  }
  level(skill: SkillId) {
    return levelForXp(this.p.xp[skill]);
  }
  recalc() {
    this.stats = applyHomestead(applyAttunements(applyEdge(applyTonics(computeStats(this.p.xp, this.p.equip), this.p.tonics, this.now), this.p, this.now), this.p), this.s, this.actor.mine);
    this.p.hp = Math.min(this.p.hp, this.stats.maxHp);
  }

  // ---------- chat & feedback ----------
  say(from: string, text: string, kind: ChatMsg['kind'] = 'world', color?: string, own = false) {
    if (this.sim?.folk && !this.sim.paced(from, text, kind, own)) return; // (a realm's chat pace left it unsaid)
    const m: ChatMsg = { t: this.now, from, text, kind, color };
    if (own) m.own = true;
    this.chat.push(m);
    if (this.chat.length > 200) this.chat.shift();
    this.emit('chat', m);
  }
  system(text: string, color?: string) {
    this.say('', text, 'system', color);
  }
  /**
   * `from`: whose words they are, a resident's (PersonId; `of`: the quest they are about) or a refused op's ('op'; `of`: its
   * name). An open resident's card says those itself, in the toast's place (ui/townsfolk.ts `hears`).
   */
  toast(text: string, color = '#ffd47a', from?: string, of?: string) {
    if (from) this.emit('toast', text, color, from, of);
    else this.emit('toast', text, color);
  }
  /** Words for the acting player alone: gains, prices, names of things (the default; `floatSeen` for what others may read). */
  float(x: number, y: number, text: string, color: string, big = false, small = false) {
    this.floaters.push({ x: x + this.r.range(-0.2, 0.2), y, text, color, t: 0, big, small, of: this.actor.ref });
  }
  /** S3.6b: what anyone near sees happen to a body: damage and healing numbers, what a monster is about to do. Never a gain. */
  floatSeen(x: number, y: number, text: string, color: string, big = false, small = false) {
    this.floaters.push({ x: x + this.r.range(-0.2, 0.2), y, text, color, t: 0, big, small });
  }
  private flushXpDrops(dt: number) {
    this.xpDropIn -= dt;
    if (this.xpDropIn > 0) return;
    const ks = Object.keys(this.xpDrops) as SkillId[];
    if (!ks.length) return;
    ks.sort((a, b) => this.xpDrops[b]! - this.xpDrops[a]!);
    ks.slice(0, 2).forEach((k, i) => {
      const n = Math.round(this.xpDrops[k]!);
      if (n < 1) return;
      const kind = SKILL_BY_ID[k].kind;
      const col = kind === 'combat' ? '#ffc490' : kind === 'gathering' ? '#a8ecb0' : '#b4ccff';
      this.floaters.push({ x: this.p.x + 0.35, y: this.p.y - 1.55 - i * 0.5, text: `+${n} ${SKILL_BY_ID[k].name} xp`, color: col, t: 0, small: true, of: this.actor.ref });
    });
    this.xpDrops = {};
    this.xpDropIn = 0.9;
  }
  addFx(kind: string, x: number, y: number, tag?: string) {
    this.fx.push({ kind, x, y, t: 0, tag });
  }

  // ---------- economy plumbing ----------
  ledger(dir: 'in' | 'out', reason: string, g: number) {
    const L = dir === 'in' ? this.s.ledger.goldIn : this.s.ledger.goldOut;
    L[reason] = (L[reason] ?? 0) + g;
  }
  /** Goods made (`matIn`) or used up (`matOut`) for `reason`, at base value: a shared realm's bookkeeping (a solo save keeps the lines it always had). */
  ledgerGoods(dir: 'in' | 'out', reason: string, mat: string, qty: number) {
    if (!this.chunked) return;
    const L = dir === 'in' ? (this.s.ledger.matIn ??= {}) : (this.s.ledger.matOut ??= {});
    L[reason] = (L[reason] ?? 0) + MAT[mat].baseValue * qty;
  }
  /** Goods the acting player takes from a place: theirs (what does not fit waits in the mailbox), with their ledger line. */
  giveFound(reason: string, mat: string, qty: number) {
    this.giveMat(refOf(this), mat, qty);
    this.ledgerGoods('in', reason, mat, qty);
  }
  credit(owner: Ref, gold: number, _reason: string) {
    // S3.1b (sweep rule R4, the worked example): a player's ref pays that player, as the acting one; S3.4a: the ref of
    // a player who is not in the game is paid into the mail the realm holds for them (mail.ts), here and just below
    const pa = actorOf(this, owner);
    if (pa)
      this.withActor(pa, () => {
        this.p.gold += gold;
        if (gold > 0 && _reason !== 'refund') (this.p.stats.goldEarned += gold), teleGold(this, _reason, gold);
        if (gold > 0 && (_reason === 'vendor' || _reason === 'market sale' || _reason === 'gear sale')) this.p.stats.sales = (this.p.stats.sales ?? 0) + 1;
        this.emit('gold');
      });
    else if (isPlayerRef(owner)) awayGold(this, owner, gold, _reason);
    else if (owner === CARAVAN_REF) {
      // the caravan's goods sold off the order book: the money goes home with the factor (caravans.ts)
      caravanSale(this, gold);
    } else if (sponsorOf(owner)) {
      // Caravans 3: a player's sponsored cargo sold at the factor (their share; the cut leaves)
      sponsorSale(this, sponsorOf(owner)!, gold);
    } else if (owner === SCORCH_CV_REF) {
      // Caravans 4: Scorchwell's consigned Reach goods sold on the town book: the gold rides back to the factor's purse
      factorProceeds(this, gold);
    } else {
      const a = this.sim.byId(owner);
      if (a) a.gold += gold;
    }
  }
  /** S3.5a: a festival keepsake for player `ref`: now; or, not in the game, as they join, with the line `said` (seasons.ts). */
  giveKeepsake(ref: Ref, said: string) {
    if (!actorOf(this, ref)) tellFor(this, ref, said);
    keepsakeFor(this, ref);
  }
  giveMat(owner: Ref, mat: string, qty: number) {
    const pa = actorOf(this, owner); // (R4, as `credit`)
    if (pa)
      this.withActor(pa, () => {
        const left = addMat(this.p.inv, mat, qty);
        if (left > 0) this.mailMat(mat, left);
        this.emit('inv');
      });
    else if (isPlayerRef(owner)) awayMat(this, owner, mat, qty);
    else if (sponsorOf(owner)) sponsorUnsold(this, sponsorOf(owner)!, mat, qty);
    else if (owner === SCORCH_CV_REF) factorReturn(this, mat, qty);
    else {
      const a = this.sim.byId(owner);
      if (a) a.bag[mat] = (a.bag[mat] ?? 0) + qty;
    }
  }
  /** Goods that did not fit in the acting player's bags wait in their Trading Post mailbox. */
  private mailMat(mat: string, qty: number) {
    const mats = mailboxOf(this).mats;
    mats[mat] = (mats[mat] ?? 0) + qty;
  }
  giveItem(owner: Ref, item: Item) {
    const pa = actorOf(this, owner); // (R4, as `credit`)
    if (pa)
      this.withActor(pa, () => {
        if (!addItem(this.p.inv, item)) {
          mailboxOf(this).items.push(item);
          this.system('Your bags are full — the item was sent to your Trading Post mailbox.');
        }
        this.emit('inv');
      });
    else if (isPlayerRef(owner)) awayItem(this, owner, item);
    else {
      const a = this.sim.byId(owner);
      if (a) this.sim.receiveItem(a, item);
    }
  }

  // ---------- skills ----------
  addXp(skill: SkillId, amount: number) {
    const before = this.level(skill);
    const gained = amount * (1 + this.stats.xpGain / 100) * (this.sim?.guilds.xpBoost(refOf(this), skill, amount) ?? 1) * seasonXp(this, skill);
    this.p.xp[skill] += gained;
    if (gained > 0) (this.xpDrops[skill] = (this.xpDrops[skill] ?? 0) + gained), teleXp(this, skill, gained);
    const after = this.level(skill);
    this.emit('xp', skill, amount);
    if (after > before) {
      this.toast(`${SKILL_BY_ID[skill].name} level ${after}!`, '#7dff9a');
      this.float(this.p.x, this.p.y - 1.2, `${SKILL_BY_ID[skill].name} ${after}!`, '#7dff9a', true);
      this.system(`You reached ${SKILL_BY_ID[skill].name} level ${after}.`, '#7dff9a');
      tellReach(this, skill, before, after);
      this.addFx('levelup', this.p.x, this.p.y);
      if (skill === 'combat') {
        this.recalc();
        this.p.hp = this.stats.maxHp;
        const ab = ABILITIES.find((a) => a.level === after);
        if (ab) this.toast(`New technique: ${ab.name} [${ab.key}]`, '#ffd47a');
      }
      this.emit('levelup', skill, after);
      this.sim.reactToPlayerLevel(skill, after);
    }
  }

  // ---------- monsters ----------
  spawnMonster(spIdx: number) {
    const sp = this.world.spawners[spIdx];
    const st = monsterStats(sp.level, sp.def);
    const tile = this.world.randomTileInZone(this.r, this.world.zoneAt(sp.x, sp.y), { x: sp.x, y: sp.y, rad: 2 }) ?? [sp.x, sp.y];
    const m = wholeMonster({
      id: this.nextMonsterId++,
      def: sp.def,
      name: sp.def.name,
      level: sp.level,
      x: tile[0] + 0.5,
      y: tile[1] + 0.5,
      hp: st.hp,
      maxHp: st.hp,
      dmg: st.dmg,
      armor: st.armor,
      xp: st.xp,
      gold: st.gold,
      spawner: spIdx,
      target: null,
      atkTimer: 1,
      homeX: sp.x + 0.5,
      homeY: sp.y + 0.5,
      wanderAt: 0,
      wx: sp.x + 0.5,
      wy: sp.y + 0.5,
      boss: false,
      flash: 0,
      face: 1,
      contrib: new Map(),
      dead: false,
      size: sp.def.size ?? 1,
      color: sp.def.color,
      accent: sp.def.accent,
    });
    // (a Realm 2.0 regional elite is what it is, named, never a rolled one: chunked realms only, solo has none)
    if (sp.def.regional) makeRegional(m);
    else maybeElite(this.r, m, this.chunked ? REALM2_ELITE_CHANCE : undefined, this.world.calmAt?.(sp.x, sp.y));
    seasonalMonster(this, m);
    initBehavior(m);
    sp.alive++;
    this.monsters.push(m);
    return m;
  }

  /** A camp-less monster at (x, y) that wanders around that spot (warren raiders). Never an elite. */
  spawnLoose(def: MonsterDef, level: number, x: number, y: number): Monster {
    const st = monsterStats(level, def);
    const m = wholeMonster({
      id: this.nextMonsterId++,
      def,
      name: def.name,
      level,
      x,
      y,
      hp: st.hp,
      maxHp: st.hp,
      dmg: st.dmg,
      armor: st.armor,
      xp: st.xp,
      gold: st.gold,
      spawner: -1,
      target: null,
      atkTimer: 1,
      homeX: x,
      homeY: y,
      wanderAt: 0,
      wx: x,
      wy: y,
      boss: false,
      flash: 0,
      face: 1,
      contrib: new Map(),
      dead: false,
      size: def.size ?? 1,
      color: def.color,
      accent: def.accent,
    });
    this.monsters.push(m);
    return m;
  }

  spawnBoss(x: number, y: number, level: number, name: string, color: string, accent: string): Monster {
    const st = monsterStats(level, { hpMul: 16, dmgMul: 1.5 });
    const m = wholeMonster({
      id: this.nextMonsterId++,
      // (a great one never lies hidden: the ambusher's ways of the golem it is made from stay behind)
      def: { ...MONSTER['golem'], behavior: undefined, id: 'rift_boss', name, shape: 'boss', aggro: 7, speed: 2.2, ranged: false, drops: [{ id: 'rift_ember', chance: 1, min: 1, max: 3 }, HORN_DROP] },
      name,
      level,
      x,
      y,
      hp: st.hp,
      maxHp: st.hp,
      dmg: st.dmg,
      armor: st.armor * 1.5,
      xp: st.xp * 12,
      gold: st.gold * 15,
      spawner: -1,
      target: null,
      atkTimer: 1,
      homeX: x,
      homeY: y,
      wanderAt: 0,
      wx: x,
      wy: y,
      boss: true,
      flash: 0,
      face: 1,
      contrib: new Map(),
      dead: false,
      size: 2,
      color,
      accent,
    });
    this.monsters.push(m);
    return m;
  }

  posOf(ref: Ref): { x: number; y: number } | null {
    // S3.2: any player in the game, by their character (solo: the player)
    const pa = this.byRef.get(ref);
    if (pa) return charOf(this, pa);
    if (ref === CARAVAN_REF) return this.roster.some((a) => a.rt.delve?.floor.world === this.world) ? null : caravanPos(this);
    if (this.delve?.allies?.length && this.world === this.delve.floor.world) return allyPos(this, ref);
    const a = this.sim.byId(ref);
    return a && a.online && a.hp > 0 ? a : null;
  }

  /**
   * A monster's blow (or its embers, `melee` false: no thorns) lands on `ref`: the player, a companion below or an
   * adventurer. Monster behaviours that hurt more than their quarry use it (behaviors.ts).
   */
  monsterStrike(m: Monster, ref: Ref, dmg: number, melee = true) {
    // S3.2: a blow on a player lands as that player (sweep rule R4)
    const pa = this.byRef.get(ref);
    if (pa)
      this.withActor(pa, () => {
        this.hurtPlayer(dmg * (this.sim.parties?.takenMul(ref) ?? 1), m.level, m.name);
        if (melee) powerOnHurt(this, m, dmg);
      });
    else if (ref === CARAVAN_REF) hurtCaravan(this, dmg);
    else if (!(this.delve && hurtAlly(this, ref, dmg, m))) this.sim.hurtAgent(ref, dmg, m);
  }

  /** Damage to monster from a source. Handles death and rewards. */
  hitMonster(m: Monster, amount: number, src: Ref, crit = false): void {
    if (m.dead) return;
    // S3.2: a player's blow lands as that player (a cleave, a thorn, a blow dealt while another acts: sweep rule R4);
    // `mine` then means "the acting player struck" (a player who left strikes like a stranger: no stats, no pay)
    if (src !== this.actor.ref) {
      const pa = this.byRef.get(src);
      if (pa) return this.withActor(pa, () => this.hitMonster(m, amount, src, crit));
    }
    const mine = src === this.actor.ref && isPlayerRef(src);
    const srcLvl = mine ? this.level('combat') : levelForXp(this.sim.byId(src)?.xp.combat ?? 0);
    if (m.def.behavior) {
      const k = behaviorTakenMul(this, m, src);
      if (k <= 0) return; // underground: the blow finds only dirt
      amount *= k;
    }
    if (mine) amount *= powerDamageMul(this, m);
    amount *= this.sim?.parties?.dmgMul(src, m) ?? 1; // party strikers hit a little harder; balanced groups on their elite too
    // a second player on an elite or a boss: it grows for them before their first blow lands (never solo)
    if (mine && this.roster.length > 1 && (m.elite || m.boss) && !m.contrib.has(src)) scaleForPlayers(this, m, src);
    const dealt = Math.max(1, eliteAbsorb(m, amount * (1 - armorReduction(m.armor, srcLvl))));
    if (!Number.isFinite(dealt)) return; // a NaN/Infinity hit would poison hp and contribution
    // contribution counts the health actually taken: a huge overkill finisher does not steal the shares
    const taken = Math.min(dealt, Math.max(0, m.hp));
    m.hp -= dealt;
    m.flash = 0.12;
    m.contrib.set(src, (m.contrib.get(src) ?? 0) + taken);
    this.sim?.band?.blow(src, m);
    if (m.bounty) bountyHit(m, src, this.now);
    const fresh = !m.target;
    if (!m.target) m.target = src;
    if (m.def.behavior || m.lurk) behaviorOnHit(this, m, src, fresh, dealt);
    if (mine) {
      teleHit(this, m, taken, crit);
      this.floatSeen(m.x, m.y - 0.8 * m.size, (crit ? '✦' : '') + Math.round(dealt), crit ? '#ffdd55' : '#ffffff', crit);
      if (crit) this.addFx('crit', m.x, m.y, String(m.size)); // sparks fly (the renderer reads the size from the tag)
      if (this.stats.lifeOnHit > 0) this.healPlayer(this.stats.lifeOnHit, false);
      this.emit('sfx', crit ? 'crit' : 'hit');
    }
    if (m.boss && !m.worldBoss && this.s.rift.active) {
      this.s.rift.contrib[src] = (this.s.rift.contrib[src] ?? 0) + taken;
      this.s.rift.bossHp = Math.max(0, m.hp);
    }
    if (m.hp <= 0) this.killMonster(m, src);
    else if (mine) powerOnHit(this, m, amount);
  }

  killMonster(m: Monster, killer: Ref) {
    m.dead = true;
    this.addFx('death', m.x, m.y, m.color);
    if (m.hurl) dropBoulder(this, m);
    // a hoarwisp bursts into its two halves (Monsters 7); its own rewards go out as usual below
    if (m.def.behavior === 'split' && !m.half) splitApart(this, m, killer);
    // every player who struck it hears it fall (events go to the acting player)
    for (const r of m.contrib.keys()) {
      const pa = isPlayerRef(r) ? this.byRef.get(r) : undefined;
      if (pa) this.withActor(pa, () => this.emit('sfx', 'kill'));
    }
    let sooner: ((n: number) => void) | undefined;
    if (m.spawner >= 0) {
      const sp = this.world.spawners[m.spawner];
      sp.alive--;
      // (a Realm 2.0 regional elite takes ~30 min, map2 §2.12; every other spawner its usual 20-45 s)
      sp.nextAt = Math.max(sp.nextAt, this.now + (sp.respawn ?? 20) + this.r.range(0, 25));
      if (!sp.respawn) sooner = (n) => void (sp.nextAt = this.now + (sp.nextAt - this.now) / n);
    }
    // (what falls until `fallen` is cleared is the beast's own: its elite, named and warden spoils too, but no bounty's pay)
    const outer = this.fallen; // (a kill within a kill's pay: a burst, a thorn)
    if (m.boss || m.worldBoss) {
      this.fallen = fallOf(this, m);
      try {
        if (m.worldBoss) onWorldBossDeath(this, m, killer);
        else this.sim.onRiftBossKilled(m);
      } finally {
        this.fallen = outer;
      }
      return;
    }
    // a companion's blow below counts for the party (the player; the Stair is one run at a time until S3.12)
    // (a wagon's drover strikes up on the road, in a realm phase: nobody's run is asked for)
    const below = killer !== CARAVAN_REF && !!this.delve;
    const allyKill = below && allyKilled(this, killer, m);
    // S3.2: who is paid and how much (shares.ts; solo: the old rule, weight 1); each paid player as the acting one
    // (a company on the realm: its player and its adventurers by its own weights, whoever struck last)
    const company = this.sim.band?.pay(m, killer) ?? null;
    const pay = killPayees(this, m, killer, allyKill, company);
    if (company) {
      let n = 0;
      for (const [r, w] of company) {
        if (w > 0) n++;
        if (!isPlayerRef(r)) this.sim.payMate(r, m, w, r === killer);
      }
      // (a ground feeds two as it feeds one: nobody is short of beasts for having asked somebody along)
      if (n > 1) sooner?.(n);
    }
    const kind = m.def.regional ? 'regional' : m.leader ? 'leader' : m.elite ? 'elite' : undefined;
    const credited = pay.length > 0;
    this.fallen = credited ? fallOf(this, m) : null;
    try {
      for (const { a, w, got } of pay) this.withActor(a, () => (teleKill(this, m), noteBeast(this, m), got ? rewardCounted(this, m, w, got) : this.rewardPlayerKill(m, 0, w), powerOnKill(this, m), attuneOnKill(this, m), tallyKill(this, m), hutKill(this, m), this.act('kill', m.def.id, 1, kind)));
      if (below && this.delve) onDelveKill(this, m, credited);
      if (m.elite) onEliteDeath(this, m, killer, pay);
      if (m.def.regional) onRegionalDeath(this, m, killer, pay);
      if (m.def.wild) wildDeath(this, m, killer, pay);
    } finally {
      this.fallen = null;
    }
    if (m.bounty) onBountyDeath(this, m, killer, pay);
    if (this.chunked && m.elite) huntDeath(this, m, killer, pay);
    if (m.raid !== undefined) onRaiderDeath(this, m);
    if (m.camp !== undefined) onCampDeath(this, m);
    if (m.place !== undefined) onPlaceFoeDeath(this, m, pay);
    if (!isPlayerRef(killer) && !allyKill && !company?.has(killer)) this.sim.onAgentKill(killer, m);
    if (company) for (const { a, got } of pay) if (got) this.sim.band?.earned(a.ref, got.xp, got.gold, got.gear);
    this.sim.parties.onKill(killer, m);
    this.sim.band?.killed(m);
    this.fallen = outer;
  }

  /**
   * Pay the acting player for `m`: XP, gold, materials and gear, at weight `w` (S3.2, shares.ts: 1 solo and for one
   * player on a kill; a group's share otherwise): XP and gold are scaled, drop chances too except sure ones, and the
   * bad-luck count grows by `w`. Loot dropped here is the payee's own in a shared realm (`lootOwner`).
   */
  rewardPlayerKill(m: Monster, bonus = 0, w = 1) {
    this.p.stats.kills++;
    const had = this.p.xp.combat;
    this.addXp('combat', w === 1 ? m.xp : m.xp * w);
    const xp = this.p.xp.combat - had;
    const gold = Math.round(m.gold * this.r.range(0.6, 1.4) * (1 + this.stats.goldFind / 100) * (1 + bonus) * this.sim.guilds.goldMult(refOf(this)) * w);
    if (this.fallen) noteFelled(this, this.fallen, gold), noteXp(this, this.fallen, xp);
    this.dropLoot(m.x, m.y, null, gold); // counted in the ledger when picked up
    for (const d of m.def.drops)
      if (d.late) {
        const n = playerPart(this, m, d as BookRow, w);
        if (!n) continue;
        this.dropLoot(m.x, m.y - 0.3, { kind: 'mat', id: d.id, qty: n }, 0);
      } else if (this.r.chance(scaleChance(d.chance, w))) {
        this.dropLoot(m.x + this.r.range(-0.4, 0.4), m.y + this.r.range(-0.4, 0.4), { kind: 'mat', id: d.id, qty: this.r.int(d.min, d.max) }, 0);
      }
    // gear drops
    // (a cairn hunts all night, whatever its `aggro` says)
    // (a hoarwisp's half rolls for gear less often: a whole one already did)
    const dropChance = m.boss ? 1 : (0.16 + (m.def.aggro || m.def.behavior === 'cairn' ? 0.04 : 0)) * (m.half ? SPLIT_GEAR : 1);
    const n = m.boss ? 3 : 1;
    for (let i = 0; i < n; i++) {
      if (!this.r.chance(scaleChance(dropChance, w))) continue;
      // bad luck protection: after many kills without a rare, push rarity upward
      const pityBonus = this.p.pity > 120 ? 1 : this.p.pity > 60 ? 0.4 : 0;
      const ilvl = clamp(m.level + this.r.int(-1, 2), 1, 999);
      const it = randomDrop(this.r, ilvl, this.stats.magicFind, (m.boss ? 1.5 : 0) + pityBonus + bonus, m.def.lean);
      if (it.rarity >= 2) this.p.pity = 0;
      this.dropLoot(m.x + this.r.range(-0.6, 0.6), m.y + this.r.range(-0.6, 0.6), { kind: 'item', item: it }, 0);
    }
    const sp = m.boss ? rollSpecialDrop(this.r, clamp(m.level + 2, 1, 999), 'rift', this.stats.magicFind) : null;
    if (m.def.id === 'rift_boss') for (const boss of ['rift', `rift:${m.name}`]) playerSpoils(this, boss, m.x, m.y);
    if (sp) this.dropLoot(m.x, m.y + 0.5, { kind: 'item', item: sp }, 0);
    this.p.pity += w;
    // partymates close by roll for gear of their own (N4); the player's drops above are untouched
    mateOwnRolls(this, m);
    playerWear(this, 'kill');
    this.checkGoals();
  }

  dropLoot(x: number, y: number, entry: InvEntry | null, gold: number) {
    if (!entry && gold <= 0) return;
    if (entry && this.fallen) noteFell(this, this.fallen, entry);
    if (!this.world.walkable(Math.floor(x), Math.floor(y))) {
      x = this.p.x;
      y = this.p.y;
    }
    const l: GroundLoot = { id: this.nextLootId++, x, y, entry, gold, expires: this.now + 180 };
    const owner = this.lootOwner();
    if (owner !== undefined) l.owner = owner;
    this.loot.push(l);
  }

  /**
   * S3.2: whose loot a drop is right now. With two players or more (or a keeper), loot dropped while a player acts is
   * theirs (their kill's pay, an elite's spoils, a cache they opened); loot dropped in a realm phase is free. Solo:
   * always free (undefined), so solo loot never carries an owner.
   */
  lootOwner(): Ref | undefined {
    if (this.realmPhase || (this.roster.length < 2 && !this.keeper)) return undefined;
    return this.actor.ref;
  }

  /** The click that `l` was gone for with, when it has had no answer yet. */
  private unanswered(l: GroundLoot) {
    const a = this.action;
    return a?.type === 'loot' && a.loot === l && !a.told ? a : null;
  }

  /**
   * That `l` does not fit, now and then: what lies in reach is tried every tick. The one the player went for is answered
   * sooner, and each new click at once (but for a second one on its heels: the word is still on screen).
   */
  private tellFull(l: GroundLoot) {
    const click = this.unanswered(l);
    const went = this.action?.type === 'loot' && this.action.loot === l;
    if (this.now - this.fullSaid < (click ? 0.5 : went ? 2 : 8)) return;
    if (click) click.told = true;
    this.fullSaid = this.now;
    this.toast('Your bags are full!', '#ff7070');
  }

  pickUp(l: GroundLoot): boolean {
    // S3.2: another player's personal loot is not ours to take
    if (!canTake(l, this.actor.ref)) return false;
    if (l.gold > 0) {
      const cut = this.delve ? allyGoldCut(this, l.gold) : partyGoldCut(this, l.gold);
      this.credit(refOf(this), l.gold - cut, 'loot');
      this.ledger('in', 'monster gold', l.gold);
      this.float(this.p.x, this.p.y - 1, `+${l.gold - cut}g${cut ? ` (${cut}g to ${this.delve ? 'companions' : 'party'})` : ''}`, '#ffd700');
      l.gold = 0;
    }
    if (l.entry) {
      if (l.entry.kind === 'mat') {
        const left = addMat(this.p.inv, l.entry.id, l.entry.qty);
        tiePouch(this, l.entry.id);
        if (left === l.entry.qty) {
          this.tellFull(l);
          return false;
        }
        this.float(this.p.x, this.p.y - 1.3, `+${l.entry.qty - left} ${MAT[l.entry.id].name}`, MAT[l.entry.id].color);
        if (left > 0) {
          l.entry.qty = left;
          return false;
        }
      } else {
        if (!addItem(this.p.inv, l.entry.item)) {
          // (the die is asked first, always: what is rolled next stays the same)
          if (this.r.chance(0.02) || this.unanswered(l)) this.tellFull(l);
          return false;
        }
        const it = l.entry.item;
        teleLoot(this, it.rarity);
        this.float(this.p.x, this.p.y - 1.5, it.name, itemColor(it), it.rarity >= 3);
        if (it.rarity >= 3) {
          this.say('', `You found ${isSpecial(it) ? 'a ' + itemRarityName(it) + ' item' : RARITY_NAMES[it.rarity]}: [${it.name}]`, 'loot', itemColor(it));
          this.sim.reactToPlayerDrop(it);
        }
        this.p.stats.bestDrop = Math.max(this.p.stats.bestDrop, it.rarity);
        this.emit('sfx', 'loot', it.rarity);
      }
      l.entry = null;
      this.emit('inv');
    }
    return true;
  }

  // ---------- player ----------
  healPlayer(n: number, show = true) {
    const before = this.p.hp;
    this.p.hp = Math.min(this.stats.maxHp, this.p.hp + n);
    if (show && this.p.hp - before >= 1) this.floatSeen(this.p.x, this.p.y - 1, `+${Math.round(this.p.hp - before)}`, '#5dff7a');
  }

  hurtPlayer(amount: number, srcLevel: number, src: string) {
    if (this.invuln > 0) return;
    // a leather jerkin's grain: now and then the blow finds only air (rolled only when something worn gives evasion)
    const ev = this.stats.evasion ?? 0;
    if (ev > 0 && this.r.chance(Math.min(EVASION_CAP, ev) / 100)) {
      this.floatSeen(this.p.x, this.p.y - 0.9, 'Evaded', '#cfe6ff');
      return;
    }
    const dmg = Math.max(1, amount * (1 - armorReduction(this.stats.armor, srcLevel)) * powerDamageTakenMul(this) * attuneDamageTakenMul(this) * (1 - Math.min(60, this.stats.ward ?? 0) / 100));
    this.p.hp -= dmg;
    this.lastHurt = this.now;
    teleHurt(this, src, dmg);
    this.floatSeen(this.p.x, this.p.y - 0.9, '-' + Math.round(dmg), '#ff5555');
    this.emit('hurt');
    if (this.p.hp <= 0) this.playerDie(src);
    else (playerWear(this, 'hit'), attuneOnHurt(this));
  }

  playerDie(src: string) {
    if (this.delve) leaveDelve(this, 'death');
    const lost = Math.floor(this.p.gold * 0.1);
    this.p.gold -= lost;
    this.ledger('out', 'death', lost);
    playerWear(this, 'death');
    this.p.stats.deaths++;
    teleDeath(this, src);
    hutFell(this);
    // in town, or by the stockade's watchfire once found if it is the nearer (outpost.ts)
    const wake = respawnPoint(this);
    this.p.x = wake.x;
    this.p.y = wake.y;
    this.recalc();
    this.p.hp = this.stats.maxHp;
    this.path = [];
    this.action = null;
    this.invuln = 4;
    const me = this.actor.ref; // (only this player's foes lose them: another player's fights go on)
    for (const m of this.monsters) if (m.target === me) m.target = null;
    this.system(`You were slain by ${src}. You lost ${fmtGold(lost)} and woke up in ${wake.where}. Your gear took a beating.`, '#ff7070');
    // (the first ones say what would have helped: nobody has told them that food is for the fight)
    this.toast(`${src} got the better of you. You wake in ${wake.where}.${this.p.stats.deaths <= 3 ? ' Eat when you are hurt.' : ''}`, '#ff5555');
    this.emit('death');
    this.sim.band?.fell(me);
  }

  /** Walk toward a tile. */
  walkTo(tx: number, ty: number): boolean {
    const path = this.world.findPath(this.p.x, this.p.y, tx, ty);
    if (!path) return false;
    this.path = path;
    return true;
  }

  /**
   * Adventurers × map 9: the player clicked an adventurer. One looking over the croft's gate stall waits while the
   * player comes over, and the barter book opens there (the 'barter' action at STALL_SITE). False otherwise (the
   * caller opens their profile).
   */
  clickAgent(id: string): boolean {
    const a = this.sim.byId(id);
    const s = a && !this.delve ? stallStand(this) : null;
    if (!a || !s || !holdStallLooker(this, a)) return false;
    this.openStation = null;
    this.emit('station', null);
    this.action = { type: 'barter', site: STALL_SITE };
    if (dist(this.p.x, this.p.y, s[0] + 0.5, s[1] + 0.5) <= BARTER_RANGE) this.path = [];
    else {
      const ap = this.world.approachTile(s[0], s[1], this.p.x, this.p.y);
      if (!(ap && this.walkTo(ap[0], ap[1])) && !this.walkTo(s[0], s[1])) {
        this.toast("Can't reach that.", '#ff8080');
        this.action = null;
      }
    }
    return true;
  }

  /** Click on the world: decide what the player meant. `named`: the drop whose painted name was clicked, which is meant before all else. */
  clickWorld(wx: number, wy: number, named?: GroundLoot | null) {
    this.openStation = null;
    this.emit('station', null);
    const byName = namedLoot(this.loot, named, this.actor.ref);
    if (delveClick(this, wx, wy, !!byName)) return;
    const tx = Math.floor(wx);
    const ty = Math.floor(wy);
    // monster?
    let best: Monster | null = null;
    let bd = 0.9;
    for (const m of this.monsters) {
      if (m.dead) continue;
      // (a kite up in the air is clicked where it is drawn, over its shadow: Renderer/pickHover agree)
      const d = dist(m.x, m.y - 0.3 * m.size - (m.skyAt !== undefined ? skyLift(this.now, m) : 0), wx, wy) / m.size;
      if (d < bd) {
        bd = d;
        best = m;
      }
    }
    // a calm creature wandering over the Tilled Field never steals a click meant for your plots
    if (best && !best.boss && best.def.aggro <= 0 && !isMe(this, best.target)) {
      const f = this.world.stations.find((s) => s.id === 'field');
      if (f && tx >= f.bx && tx < f.bx + f.w && ty >= f.by && ty <= f.by + f.h) best = null;
    }
    if (best && !byName) {
      this.action = { type: 'attack', monster: best };
      this.path = [];
      return;
    }
    // loot?
    const l = byName ?? lootAt(this.loot, wx, wy, this.actor.ref);
    if (l) {
      this.action = { type: 'loot', loot: l };
      this.walkTo(Math.floor(l.x), Math.floor(l.y));
      return;
    }
    // node?
    const node = this.world.nodeOn(tx, ty);
    if (node) return this.startGather(node);
    if (this.useSite(wx, wy)) return;
    this.action = null;
    if (!this.walkTo(tx, ty)) {
      const a = this.world.approachTile(tx, ty, this.p.x, this.p.y);
      if (a) this.walkTo(a[0], a[1]);
    }
  }

  /**
   * The sites part of a click (S2.2: also the realm server's `use` intent): a warren, an old-realm ruin, a place, a lit
   * road camp's fire or a station at (wx, wy) sets the player's action (walking there first). False when none is there.
   */
  useSite(wx: number, wy: number): boolean {
    const tx = Math.floor(wx);
    const ty = Math.floor(wy);
    // trapping warren?
    const wr = this.world.warrenAt.get(this.world.idx(tx, ty));
    if (wr) {
      this.action = { type: 'snare', warren: wr };
      if (dist(this.p.x, this.p.y, wr.x + 0.5, wr.y + 0.5) <= 1.6) this.path = [];
      else {
        const ap = this.world.approachTile(wr.x, wr.y, this.p.x, this.p.y);
        if (!(ap && this.walkTo(ap[0], ap[1])) && !this.walkTo(wr.x, wr.y)) {
          this.toast("Can't reach that.", '#ff8080');
          this.action = null;
        }
      }
      return true;
    }
    // old-realm ruins? (a day's search among the pillars)
    const ri = ruinAt(this, tx, ty);
    if (ri >= 0) {
      const site = this.world.ruins[ri];
      this.action = { type: 'ruin', ruin: ri };
      if (dist(this.p.x, this.p.y, site.x + 0.5, site.y + 0.5) <= RUIN_REACH) this.path = [];
      else if (!this.walkTo(site.x, site.y)) {
        this.toast("Can't reach that.", '#ff8080');
        this.action = null;
      }
      return true;
    }
    // a hidden thing a quest step is looking for? (Q4: the Sunk Chest; nobody else sees it)
    const hd = hiddenAt(this, tx, ty);
    if (hd) {
      this.action = { type: 'hidden', site: hd };
      if (dist(this.p.x, this.p.y, hd.x + 0.5, hd.y + 0.5) <= HIDDEN_REACH) this.path = [];
      else if (!this.walkTo(hd.x, hd.y)) {
        const ap = this.world.approachTile(hd.x, hd.y, this.p.x, this.p.y);
        if (!(ap && this.walkTo(ap[0], ap[1]))) {
          this.toast("Can't reach that.", '#ff8080');
          this.action = null;
        }
      }
      return true;
    }
    // a Greenwood place? (the lookout, the cairn, a hollow stump, a wallow)
    const pl = placeAt(this, tx, ty);
    if (pl) {
      this.action = { type: 'place', site: pl };
      if (dist(this.p.x, this.p.y, pl.x + 0.5, pl.y + 0.5) <= PLACE_REACH) this.path = [];
      else {
        const ap = this.world.approachTile(pl.x, pl.y, this.p.x, this.p.y);
        if (!(ap && this.walkTo(ap[0], ap[1]))) {
          this.toast("Can't reach that.", '#ff8080');
          this.action = null;
        }
      }
      return true;
    }
    // a lit road camp's fire? (campfire barter with the campers)
    const fire = campFireAt(this, wx, wy);
    if (fire) {
      this.action = { type: 'barter', site: fire.site };
      if (dist(this.p.x, this.p.y, fire.x, fire.y) <= BARTER_RANGE) this.path = [];
      else {
        const ap = this.world.approachTile(Math.floor(fire.x), Math.floor(fire.y), this.p.x, this.p.y);
        if (!(ap && this.walkTo(ap[0], ap[1]))) {
          this.toast("Can't reach that.", '#ff8080');
          this.action = null;
        }
      }
      return true;
    }
    // a resident of the town? (before the stations: some stand on a service's front row; its door stays the service's)
    const res = this.residentUnder(wx, wy);
    if (res) {
      this.action = { type: 'resident', ...res };
      this.path = [];
      return true;
    }
    // the season's work? (it is the Yard's: its window opens there, or a rope is taken)
    const work = seasonSiteUnder(this, tx, ty);
    const yard = work && this.world.stations.find((s) => s.id === 'yard');
    if (yard) {
      this.action = { type: 'station', station: yard, to: work };
      this.walkTo(work.x, work.y);
      return true;
    }
    // a clay cut beside a shoal? (Kilncraft; null while it is closed)
    const cut = cutUnder(this, tx, ty);
    if (cut) {
      this.startDig(cut);
      return true;
    }
    // station? (the croft's yard is walked on: only its fence and its structures open its window)
    const st = this.world.stations.find((s) => tx >= s.bx && tx < s.bx + s.w && ty >= s.by && ty <= s.by + s.h && (s.id !== 'homestead' || !this.world.walkable(tx, ty)));
    if (st) {
      this.action = { type: 'station', station: st };
      this.walkTo(st.x, st.y);
      return true;
    }
    return false;
  }

  startGather(node: GatherNode) {
    const lvl = this.level(node.def.skill);
    if (lvl < node.def.level) {
      this.toast(`Requires ${SKILL_BY_ID[node.def.skill].name} level ${node.def.level}`, '#ff8080');
      return;
    }
    this.action = { type: 'gather', node, timer: 0 };
    if (dist(this.p.x, this.p.y, node.x + 0.5, node.y + 0.5) > 1.6) {
      const a = this.world.approachTile(node.x, node.y, this.p.x, this.p.y);
      if (!a || !this.walkTo(a[0], a[1])) {
        this.toast("Can't reach that.", '#ff8080');
        this.action = null;
      }
    } else this.path = [];
  }

  /** Walks onto a clay cut's tile and digs there, lump after lump (kiln.ts). */
  startDig(cut: ClayCut) {
    this.action = { type: 'dig', node: cut.node, timer: 0 };
    if (Math.floor(this.p.x) === cut.x && Math.floor(this.p.y) === cut.y) this.path = [];
    else if (!this.walkTo(cut.x, cut.y)) {
      this.toast("Can't reach that.", '#ff8080');
      this.action = null;
    }
  }

  /** `what`: the catch being taken there (aims.ts): its time, and the level the speed bonus counts from. */
  gatherTime(node: GatherNode, lvl: number, speedPct: number, what: Pick<Catch, 'level' | 'time'> = node.def) {
    return (what.time * (1 - Math.min(0.45, (lvl - what.level) * 0.012))) / (1 + speedPct / 100);
  }
  /** The player's time for one harvest of a node: gear, tonics, gathering attunements and lore (the action bar's pace). */
  playerGatherTime(node: GatherNode) {
    const gt = gatherTuning(playerGatherSet(this.p), node.def.skill);
    return this.gatherTime(node, this.level(node.def.skill), this.stats.gatherSpeed + gt.speed + loreTuning(this.s, node.def, this.actor.mine).speed, aimOf(this.p, node.def, blueWater(this.world, node)));
  }

  useAbility(i: number) {
    const ab = ABILITIES[i];
    if (!ab) return;
    // play data: its blows count for it while it is cast, and a cast is one whose cooldown started
    const cd = this.cooldowns[ab.id];
    this.teleSrc = ab.id;
    try {
      this.castAbility(i);
    } finally {
      this.teleSrc = 'basic';
    }
    if (this.cooldowns[ab.id] !== cd) teleUse(this, ab.id);
  }

  private castAbility(i: number) {
    const ab = ABILITIES[i];
    if (this.level('combat') < ab.level) {
      this.toast(`${ab.name} unlocks at Combat ${ab.level}`, '#ff8080');
      return;
    }
    if ((this.cooldowns[ab.id] ?? 0) > this.now) return;
    const target = this.action?.type === 'attack' ? this.action.monster : this.nearestMonster(this.stats.range + 0.6);
    const inRange = (m: Monster) => dist(this.p.x, this.p.y, m.x, m.y) <= this.stats.range + 0.5 + m.size * 0.3;
    const tune = techniqueTuning(this);
    const hit: Monster[] = [];
    switch (ab.id) {
      case 'rend':
        if (!target || target.dead || !inRange(target)) return this.toast('No target in range', '#ff8080');
        this.playerHit(target, tune.rendMul);
        this.addFx('rend', target.x, target.y);
        break;
      case 'sweep': {
        const ok = target && !target.dead && inRange(target);
        const cx = ok ? target!.x : this.p.x;
        const cy = ok ? target!.y : this.p.y;
        let n = 0;
        for (const m of this.monsters)
          if (!m.dead && dist(cx, cy, m.x, m.y) < tune.sweepRad) {
            this.playerHit(m, tune.sweepMul);
            hit.push(m);
            n++;
          }
        if (!n) return this.toast('No enemies nearby', '#ff8080');
        this.addFx('sweep', cx, cy);
        break;
      }
      case 'wind':
        this.healPlayer(this.stats.maxHp * tune.windHeal);
        this.addFx('heal', this.p.x, this.p.y);
        break;
      case 'trance':
        this.buffs.trance = this.now + tune.tranceDur;
        this.addFx('trance', this.p.x, this.p.y);
        break;
    }
    this.cooldowns[ab.id] = this.now + ab.cd * tune.cdMul;
    onTechnique(this, ab.id, target, hit);
  }

  nearestMonster(range: number): Monster | null {
    let best: Monster | null = null;
    let bd = range;
    for (const m of this.monsters) {
      if (m.dead || burrowed(m) || aloft(m) || unstirred(m)) continue;
      const d = dist(this.p.x, this.p.y, m.x, m.y);
      if (d < bd) {
        bd = d;
        best = m;
      }
    }
    return best;
  }

  playerHit(m: Monster, mult: number, basic = false) {
    if (burrowed(m) || aloft(m)) return;
    mult *= attuneHitMul(this, m, basic) * edgeHitMul(this, m);
    const crit = this.r.chance(this.stats.crit / 100);
    const dmg = this.stats.dmg * mult * this.r.range(0.85, 1.15) * (crit ? 1 + this.stats.critDmg / 100 : 1);
    if (this.stats.weapon !== 'sword') {
      this.projectiles.push({ x: this.p.x, y: this.p.y - 0.5, tx: m.x, ty: m.y - 0.4, t: 0, dur: 0.18, color: this.stats.weapon === 'bow' ? '#e8d8a0' : '#9fd0ff', kind: this.stats.weapon === 'bow' ? 'arrow' : 'bolt' });
    } else this.addFx('slash', m.x, m.y);
    this.hitMonster(m, dmg, refOf(this), crit);
    attuneAfterHit(this, m, dmg, basic);
  }

  eat(slot: number) {
    const e = this.p.inv[slot];
    if (!e || e.kind !== 'mat' || !MAT[e.id]?.heal) return;
    if (this.eatTimer > 0) return;
    if (this.p.hp >= this.stats.maxHp) return this.toast('You are at full health.', '#cccccc');
    removeMat(this.p.inv, e.id, 1);
    this.healPlayer(MAT[e.id].heal!);
    this.eatTimer = 1.2;
    this.emit('inv');
    this.act(e.id.startsWith('pot_') ? 'quaff' : 'eat', e.id);
    if (e.id.startsWith('pot_')) (this.p.stats.quaffs = (this.p.stats.quaffs ?? 0) + 1), this.checkGoals(); // (Q and a click in the bags drink a draught too)
  }

  /** Drink an alchemy tonic: a timed buff. Same effect refreshes; a stronger one replaces. */
  drink(slot: number) {
    const e = this.p.inv[slot];
    if (!e || e.kind !== 'mat') return;
    const def = MAT[e.id];
    if (!def?.buff) return;
    const list = (this.p.tonics ??= []);
    const same = list.find((t) => MAT[t.id]?.buff?.stat === def.buff!.stat && t.until > this.now);
    if (same && MAT[same.id].buff!.value > def.buff.value) return this.toast(`A stronger ${MAT[same.id].name} is still working.`, '#cccccc');
    removeMat(this.p.inv, e.id, 1);
    this.p.tonics = list.filter((t) => t !== same);
    this.p.tonics.push({ id: def.id, until: this.now + def.buff.dur });
    this.recalc();
    this.addFx('heal', this.p.x, this.p.y);
    this.float(this.p.x, this.p.y - 1, def.name, def.color);
    this.emit('sfx', 'drink');
    this.emit('inv');
    this.emit('equip');
    this.act('quaff', def.id);
  }

  /** Use a consumable from the bags: food/draughts heal, tonics buff. */
  useConsumable(slot: number) {
    const e = this.p.inv[slot];
    if (!e || e.kind !== 'mat' || !known(e)) return;
    if (MAT[e.id].buff) this.drink(slot);
    else if (MAT[e.id].edge) useHone(this, slot);
    else if (MAT[e.id].mend) useKit(this, slot);
    else if (MAT[e.id].heal) this.eat(slot);
  }

  /** Expire finished tonics (called from update). */
  private tickTonics() {
    const list = this.p.tonics;
    if (!list || !list.length) return;
    const left = list.filter((t) => t.until > this.now && tonicDef(t.id)?.buff);
    if (left.length === list.length) return;
    for (const t of list) if (!left.includes(t) && tonicDef(t.id)) this.toast(`${tonicDef(t.id)!.name} wore off.`, '#cccccc');
    this.p.tonics = left;
    this.recalc();
    this.emit('equip');
  }

  /** Potion slot: drink a healing draught (own cooldown, separate from eating). */
  quickDrink() {
    if (this.potionCdUntil > this.now) return;
    const missing = this.stats.maxHp - this.p.hp;
    if (missing <= 0) return this.toast('You are at full health.', '#cccccc');
    const pick = pickDraught(this.p.inv, missing);
    if (pick < 0) return this.toast('You have no healing draughts.', '#ff8080');
    const e = this.p.inv[pick] as { kind: 'mat'; id: string };
    removeMat(this.p.inv, e.id, 1);
    this.healPlayer(MAT[e.id].heal!);
    this.potionCdUntil = this.now + POTION_CD;
    this.p.stats.quaffs = (this.p.stats.quaffs ?? 0) + 1;
    teleUse(this, 'draught:' + e.id);
    this.addFx('heal', this.p.x, this.p.y);
    this.emit('sfx', 'drink');
    this.emit('inv');
    this.checkGoals();
  }

  /** Eat the best food in the bags (hotkey). A healing draught is the potion slot's (`quickDrink`): only with no food left is one drunk here. */
  quickEat() {
    let bestSlot = -1;
    let bestHeal = 0;
    let bestFood = false;
    this.p.inv.forEach((e, i) => {
      const heal = e?.kind === 'mat' ? MAT[e.id]?.heal ?? 0 : 0;
      if (!heal) return;
      const food = !(e as { id: string }).id.startsWith('pot_');
      if (food === bestFood ? heal > bestHeal : food) {
        bestHeal = heal;
        bestSlot = i;
        bestFood = food;
      }
    });
    if (bestSlot < 0) return this.toast('You have no food.', '#ff8080');
    this.eat(bestSlot);
  }

  /** The player stops what they are doing (a craft, a gather, a walk to a station). */
  stopAction() {
    this.action = null;
  }

  equipReq(it: Item) {
    return Math.max(1, it.ilvl - 4);
  }

  equip(slot: number) {
    const e = this.p.inv[slot];
    if (!e || e.kind !== 'item' || !known(e)) return;
    const it = e.item;
    const s: Slot = BASE[it.base].slot;
    const req = this.equipReq(it);
    if (this.level('combat') < req) return this.toast(`Requires Combat level ${req}`, '#ff8080');
    const old = this.p.equip[s];
    this.p.equip[s] = it;
    this.p.inv[slot] = old ? { kind: 'item', item: old } : null;
    this.recalc();
    this.emit('inv');
    this.emit('equip');
    this.checkGoals();
  }

  unequip(s: Slot) {
    const it = this.p.equip[s];
    if (!it) return;
    if (!addItem(this.p.inv, it)) return this.toast('Your bags are full!', '#ff7070');
    delete this.p.equip[s];
    this.recalc();
    this.emit('inv');
    this.emit('equip');
  }

  nearStation(id: Station['id'], range = 3.2): boolean {
    // the solo world has no Kiln of its own: it stands in the Mason's Yard
    if (id === 'kiln' && KILN_OPEN && !this.chunked) id = 'yard';
    // any station of that kind counts: the town's, or the outpost's (its Factor's Post, sutler and cookhouse)
    // (delve floors have no stations)
    for (const st of this.world.stations) if (st.id === id && dist(this.p.x, this.p.y, st.x + 0.5, st.y + 0.5) <= range) return true;
    // (the season's work is the Yard's: its window opens there too, and all of it works from there)
    return id === 'yard' && !!this.s.works?.season && atSeasonSite(this);
  }

  // ---------- the residents of a drawn town (docs/design/town/people.md; nothing where no town has them) ----------
  /** Where a resident's body (`TownBody.key`), or a wayside person, stands on the map now; null: indoors, or nobody here. Read it before the next call. */
  residentAt(key: string): Whereabouts | null {
    if (isWayside(key)) return waysideAt(this, key, WAYSIDE);
    const t = residentsTown(this);
    if (!t || this.delve) return null;
    const w = whereIs(townOf(t.plan.hub)!, key, this.wallClock(), seasonAt(this.now).def.id, townWire(this).gather, RESIDENT);
    if (w.home) return null;
    w.x += t.x + 0.5;
    w.y += t.y + 0.5;
    return w;
  }

  /** The resident a click at (wx, wy) is on (ui.md §2: a circle half a tile above their feet); never on a station's door tile. */
  residentUnder(wx: number, wy: number): { seat: SeatId; key: string } | null {
    const t = residentsTown(this);
    if (!t || this.delve) return null;
    const tx = Math.floor(wx);
    const ty = Math.floor(wy);
    if (this.world.stations.some((s) => s.x === tx && s.y === ty)) return null;
    const seat = seatNear(townOf(t.plan.hub)!, wx - t.x - 0.5, wy - t.y, RESIDENT_CLICK, this.wallClock(), seasonAt(this.now).def.id, townWire(this).gather);
    if (!seat) return null;
    // (the wardens are two: the one nearer the click)
    let key = '';
    let best = Infinity;
    for (const body of TOWNSFOLK[seat].bodies) {
      const at = this.residentAt(body.key);
      const d = at ? dist(at.x, at.y - 0.5, wx, wy) : Infinity;
      if (d < best) ((key = body.key), (best = d));
    }
    return { seat, key };
  }

  /** The wayside person a click at (wx, wy) is on, by the residents' rule. */
  waysideUnder(wx: number, wy: number): WaysideId | null {
    let found: WaysideId | null = null;
    let best = RESIDENT_CLICK;
    for (const id of WAYSIDE_IDS) {
      const at = this.residentAt(id);
      const d = at ? dist(at.x, at.y - 0.5, wx, wy) : Infinity;
      if (d <= best) ((best = d), (found = id));
    }
    return found;
  }

  /** Within `range` of a seat's person, or of their station in their own town: where the residents' ops are done from. */
  nearSeat(seat: PersonId, range = RESIDENT_RANGE): boolean {
    const t = residentsTown(this);
    if (!t || this.delve) return false;
    const town = townOf(t.plan.hub)!;
    const { station } = PERSON[seat];
    if (station) for (const s of this.world.stations) if (s.id === station && insideTown(town, s.x - t.x, s.y - t.y) && dist(this.p.x, this.p.y, s.x + 0.5, s.y + 0.5) <= range) return true;
    return this.nearPerson(seat, range);
  }

  /** Within `range` of the person themselves, out of doors: where one talks to them (quests.ts `talkTo`). */
  nearPerson(seat: PersonId, range = RESIDENT_RANGE): boolean {
    return PERSON[seat].bodies.some((b) => {
      const at = this.residentAt(b.key);
      return !!at && dist(this.p.x, this.p.y, at.x, at.y) <= range;
    });
  }

  matVendorPrice(id: string) {
    return Math.max(1, Math.floor(MAT[id].baseValue * 0.35));
  }

  /** The vendor buys anything, cheaply. */
  sellToVendor(slot: number, all = false) {
    const e = this.p.inv[slot];
    if (!known(e)) return; // (nothing is paid, and nothing taken, for what has no price)
    let g = 0;
    let q = 1;
    if (e.kind === 'item') {
      g = vendorPrice(e.item);
      this.p.inv[slot] = null;
    } else {
      q = all ? countMat(this.p.inv, e.id) : e.qty;
      g = this.matVendorPrice(e.id) * q;
      removeMat(this.p.inv, e.id, q);
    }
    this.credit(refOf(this), g, 'vendor');
    this.ledger('in', 'vendor', g);
    this.float(this.p.x, this.p.y - 1, `+${g}g`, '#ffd700');
    this.emit('inv');
    this.checkGoals();
    this.act('sell', e.kind === 'item' ? e.item.base : e.id, q, 'vendor');
  }

  vendorStock(): { id: string; price: number }[] {
    return [
      { id: 'food_minnow', price: 14 },
      { id: 'food_trout', price: 38 },
      ...seedStock(),
      ...BOOK_SHOP,
    ];
  }

  buyFromVendor(id: string, qty: number) {
    const st = this.vendorStock().find((s) => s.id === id);
    if (!st) return;
    const cost = st.price * qty;
    if (this.p.gold < cost) return this.toast('Not enough gold', '#ff8080');
    if (!canAddMat(this.p.inv, id, qty)) return this.toast('Your bags are full!', '#ff7070');
    this.p.gold -= cost;
    this.ledger('out', 'vendor', cost);
    addMat(this.p.inv, id, qty);
    this.ledgerGoods('in', 'vendor', id, qty);
    this.emit('inv');
    this.emit('gold');
    this.act('buy', id, qty, 'vendor');
  }

  // ---------- vault (stash) ----------
  get stash() {
    return this.p.stash;
  }

  /** Move a bag slot into the vault. Materials merge into existing stacks. */
  stashDeposit(slot: number): boolean {
    const e = this.p.inv[slot];
    if (!e) return false;
    if (e.kind === 'item') {
      if (!addItem(this.p.stash, e.item)) return (this.toast('The Vault is full.', '#ff8080'), false);
      this.p.inv[slot] = null;
    } else {
      const left = addMat(this.p.stash, e.id, e.qty, false);
      if (left === e.qty) return (this.toast('The Vault is full.', '#ff8080'), false);
      if (left > 0) e.qty = left;
      else clearSlot(this.p.inv, slot);
    }
    this.emit('inv');
    return true;
  }

  /** Move a vault slot back into the bags (partial for materials if bags are nearly full). */
  stashWithdraw(slot: number): boolean {
    const e = this.p.stash[slot];
    if (!e) return false;
    if (e.kind === 'item') {
      if (!addItem(this.p.inv, e.item)) return (this.toast('Your bags are full!', '#ff7070'), false);
      this.p.stash[slot] = null;
    } else {
      const left = addMat(this.p.inv, e.id, e.qty);
      if (left === e.qty) return (this.toast('Your bags are full!', '#ff7070'), false);
      if (left > 0) e.qty = left;
      else this.p.stash[slot] = null;
    }
    this.emit('inv');
    return true;
  }

  /** Deposit every non-food material from the bags. Returns stacks moved. */
  stashDepositMats(): number {
    let n = 0;
    this.p.inv.forEach((e, i) => {
      if (e && e.kind === 'mat' && !isPouched(e) && known(e) && !MAT[e.id].heal && this.stashDepositQuiet(i)) n++;
    });
    if (n) this.emit('inv');
    return n;
  }

  private stashDepositQuiet(slot: number): boolean {
    const e = this.p.inv[slot];
    if (!e || e.kind !== 'mat') return false;
    const left = addMat(this.p.stash, e.id, e.qty, false);
    if (left === e.qty) return false;
    if (left > 0) e.qty = left;
    else clearSlot(this.p.inv, slot);
    return true;
  }

  /** Rename a vault chamber; an empty name restores the default. */
  renameStashTab(t: number, name: string): boolean {
    if (!(t >= 0 && t < this.p.stashTabs)) return false;
    const clean = sanitizeTabName(name);
    const names = (this.p.stashNames ??= []);
    while (names.length < this.p.stashTabs) names.push('');
    names[t] = clean;
    if (names.every((n) => !n)) delete this.p.stashNames;
    this.emit('inv');
    return true;
  }

  stashTabCost(): number | null {
    return STASH_TAB_COST[this.p.stashTabs] ?? null;
  }

  /** Unlock one more vault tab (gold sink). */
  buyStashTab(): boolean {
    const cost = this.stashTabCost();
    if (cost === null) return false;
    if (this.p.gold < cost) return (this.toast('Not enough gold', '#ff8080'), false);
    this.p.gold -= cost;
    this.ledger('out', 'vault', cost);
    this.p.stashTabs++;
    while (this.p.stash.length < this.p.stashTabs * STASH_TAB_SIZE) this.p.stash.push(null);
    this.toast(`A new vault chamber is yours.`, '#ffd700');
    this.emit('gold');
    this.emit('inv');
    return true;
  }

  stashSort() {
    const all = this.p.stash.filter(Boolean) as InvEntry[];
    all.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'mat' ? -1 : 1;
      if (a.kind === 'mat' && b.kind === 'mat') return MAT[a.id].tier - MAT[b.id].tier || a.id.localeCompare(b.id);
      if (a.kind === 'item' && b.kind === 'item') return b.item.rarity - a.item.rarity || b.item.ilvl - a.item.ilvl;
      return 0;
    });
    this.p.stash = [...all, ...new Array(this.p.stash.length - all.length).fill(null)];
    this.emit('inv');
  }

  craftStart(recipeId: string, count: number) {
    const rcp = RECIPE[recipeId];
    if (!rcp || rcp.station === 'kiln') return; // (ware is fired by the ops of kiln.ts, never made in a queue)
    if (this.level(rcp.skill) < rcp.level) return this.toast(`Requires ${SKILL_BY_ID[rcp.skill].name} ${rcp.level}`, '#ff8080');
    if (!knowsRecipe(this, rcp)) return this.toast(rcp.quest ? taughtLine(rcp.quest) : 'A patron\'s trade secret: earn their trust on the Contract Board.', '#ff8080');
    if (!this.nearStation(rcp.station)) return this.toast('You must stand at the station.', '#ff8080');
    if (!this.hasInputs(rcp)) return this.toast('Missing materials.', '#ff8080');
    // a pack is sewn on once, each onto the one before it (leatherwork.ts)
    const pack = packOf(rcp.id);
    if (pack) {
      const why = packBlock(this.p.inv, pack);
      if (why) return this.toast(`${pack.name}: ${why.toLowerCase()}.`, '#ff8080');
      count = 1;
    }
    this.action = { type: 'craft', recipe: rcp, left: count, timer: 0 };
    this.path = [];
  }

  hasInputs(rcp: Recipe, times = 1) {
    return rcp.inputs.every((i) => this.craftHave(i.id) >= i.qty * times);
  }
  maxCraftable(rcp: Recipe) {
    const n = Math.min(...rcp.inputs.map((i) => Math.floor(this.craftHave(i.id) / i.qty)));
    // a pack is sewn on once (and only onto the one before it)
    const pack = packOf(rcp.id);
    return pack ? (packBlock(this.p.inv, pack) ? 0 : Math.min(1, n)) : n;
  }

  /** The Vault's shelves are within reach of every town workbench (never from below ground). */
  vaultInReach(): boolean {
    // any spot where a town station is usable counts too (stations near the edge reach past the town square); the
    // outpost's buildings are a long walk from the Vault's shelves
    return !this.delve && (this.world.inTown(this.p.x, this.p.y) || this.world.stations.some((st) => !st.site && dist(this.p.x, this.p.y, st.x + 0.5, st.y + 0.5) <= 3.2));
  }
  /** Material available for crafting: bags, plus the Vault while in town. */
  craftHave(id: string): number {
    return countMat(this.p.inv, id) + (this.vaultInReach() ? countMat(this.p.stash, id) : 0);
  }
  /** Consume crafting inputs: bags first, then the Vault (in town). False (nothing taken) if short. */
  takeCraftMat(id: string, qty: number): boolean {
    if (this.craftHave(id) < qty) return false;
    const fromBag = Math.min(qty, countMat(this.p.inv, id));
    if (fromBag > 0) removeMat(this.p.inv, id, fromBag);
    if (qty > fromBag) removeMat(this.p.stash, id, qty - fromBag);
    return true;
  }

  /**
   * Re-carve a talisman's virtue at the Trophy Lodge (Talismanry 2): a trophy of the strong and a fee (a gold sink)
   * push it upward, capped. `where` is a worn slot ('ring', 'amulet') or a bag index.
   */
  recarveTalisman(where: 'ring' | 'amulet' | number, trophy: string): boolean {
    const fail = (why: string) => (this.toast(why, '#ff8080'), false);
    if (!(trophy in RECARVE_TROPHIES)) return fail('That will not carve in.');
    if (!this.nearStation('lodge')) return fail('You must stand at the Trophy Lodge.');
    const e = typeof where === 'number' ? this.p.inv[where] : null;
    const it = typeof where === 'number' ? (e?.kind === 'item' ? e.item : undefined) : this.p.equip[where];
    if (!it) return fail('Nothing to re-carve.');
    const why = recarveBlock(it, this.level('talismanry'), this.p.gold, this.craftHave(trophy));
    if (why) return fail(`${it.name}: ${why.toLowerCase()}.`);
    const cost = recarveCost(it);
    this.takeCraftMat(trophy, 1);
    this.p.gold -= cost;
    this.ledger('out', 'recarve', cost);
    const [from, to] = recarve(this.r, it, this.level('talismanry'), trophy);
    this.addXp('talismanry', Math.round(40 + it.ilvl * 4));
    if (typeof where === 'string') this.recalc();
    this.system(`You re-carve your ${it.name} with a ${MAT[trophy].name}: its virtue grows from ${from} to ${to}.`, '#e8cf8a');
    this.float(this.p.x, this.p.y - 1.2, `Virtue ${from} → ${to}`, '#e8cf8a');
    this.emit('sfx', 'craft');
    this.emit('inv');
    this.act('carve', it.base, 1, 'recarve');
    return true;
  }

  private finishCraft(rcp: Recipe) {
    const save = this.r.chance(this.stats.craftSave / 100);
    if (!save) for (const i of rcp.inputs) this.takeCraftMat(i.id, i.qty);
    else this.float(this.p.x, this.p.y - 1.6, 'Materials saved!', '#9fe0ff');
    const pack = packOf(rcp.id);
    if (pack) {
      // sewn onto your own pack: the bags grow a row (leatherwork.ts)
      const added = sewPack(this.p.inv, pack);
      this.float(this.p.x, this.p.y - 1.2, `+${added} bag slots`, '#e0c890');
      this.system(`You sew the ${pack.name} onto your pack: your bags now hold ${bagSize(this.p.inv)} slots.`, '#e0c890');
    } else if (rcp.outMat) {
      const left = addMat(this.p.inv, rcp.outMat.id, rcp.outMat.qty);
      if (left) this.mailMat(rcp.outMat.id, left);
      this.float(this.p.x, this.p.y - 1.2, `+${rcp.outMat.qty} ${MAT[rcp.outMat.id].name}`, MAT[rcp.outMat.id].color);
    } else if (rcp.outGear) {
      const lvl = this.level(rcp.skill);
      const ilvl = craftedIlvl(rcp.outGear.tier, lvl);
      const rr = this.r.next();
      const bonus = Math.min(0.25, (lvl - rcp.level) * 0.005);
      const rarity = rr < 0.004 + bonus * 0.02 ? 3 : rr < 0.05 + bonus * 0.2 ? 2 : rr < 0.3 + bonus ? 1 : 0;
      // a talisman (Trophy Lodge) keeps its trophy's virtue (talismanry.ts)
      const tal = talismanOf(rcp.id);
      // and a leather piece (Tannery) its cut's grain (leatherwork.ts)
      const lea = leatherOf(rcp.id);
      const pat = patternPiece(rcp.id);
      const it = pat ? makePattern(this.r, pat, lvl, rarity as 0 | 1 | 2 | 3, this.p.name) : tal ? makeTalisman(this.r, tal, lvl, rarity as 0 | 1 | 2 | 3, this.p.name) : lea ? makeLeather(this.r, lea, lvl, rarity as 0 | 1 | 2 | 3, this.p.name) : makeItem(this.r, rcp.outGear.base, rcp.outGear.tier, ilvl, rarity as 0 | 1 | 2 | 3, this.p.name);
      this.giveItem(refOf(this), it);
      this.float(this.p.x, this.p.y - 1.2, it.name, RARITY_COLORS[it.rarity]);
      if (it.rarity >= 2) this.say('', `You crafted ${RARITY_NAMES[it.rarity]}: [${it.name}]`, 'loot', RARITY_COLORS[it.rarity]);
    }
    this.addXp(rcp.skill, rcp.xp);
    this.p.stats.crafted++;
    teleCraft(this, rcp.id);
    const made = rcp.outMat?.id ?? rcp.outGear?.base ?? rcp.id;
    const qty = rcp.outMat?.qty ?? 1;
    this.act('craft', made, qty);
    if (rcp.skill === 'cooking') this.act('cook', made, qty);
    else if (rcp.skill === 'alchemy') this.act('brew', made, qty);
    else if (rcp.skill === 'talismanry') this.act('carve', made, qty);
    this.emit('sfx', 'craft');
    this.emit('inv');
    this.checkGoals();
  }

  checkGoals() {
    let n = 0;
    let gold = 0;
    let last = '';
    for (const g of GOALS) {
      if (this.p.goalsDone.includes(g.id)) continue;
      if (!goalOpen(g, this.p.goalsDone, this.chunked)) continue;
      if (g.check(this)) {
        this.p.goalsDone.push(g.id);
        this.credit(refOf(this), g.reward, 'goal');
        this.ledger('in', 'goal', g.reward);
        this.system(`Goal complete: ${g.title}. Reward: ${g.reward}g`, '#ffd47a');
        n++;
        gold += g.reward;
        last = g.title;
      }
    }
    if (!n) return;
    // a save from before new goals arrived may finish several at once: one toast for them all
    this.toast(n === 1 ? `Goal complete: ${last} (+${gold}g)` : `${n} goals complete (+${gold}g)`, '#ffd47a');
    this.emit('goals');
  }

  // ---------- main update ----------
  /**
   * One tick, in phases (S3.1b, docs/design/server-s3.md "Build plan S3.1b" §2): realm phases run once (as the keeper
   * when there is one), per-actor phases once per player in join order, each as the acting one. With one player and
   * no keeper the statements run in exactly the order they always did, so the solo game is unchanged.
   */
  update(dt: number) {
    // R0 realm: ids and the clock
    bindIds(this.s);
    this.s.time += dt;
    // A1 per actor: play time, timers, tonics, the hone's edge, movement, pick-ups and actions
    this.eachActor(this.actorMove, dt);
    // R1 realm: monsters, the Hollow Stair (its world swap is still global, S3.12), the overworld's upkeep
    this.inRealm(this.realmWorld, dt);
    const goals = (this.goalTick -= dt) <= 0;
    if (goals) this.goalTick = 2;
    const quests = (this.questTick -= dt) <= 0;
    if (quests) this.questTick = 1;
    // A2 per actor: goals (every 2 s) and quests' state checks (every 1 s)
    if (goals || quests) this.eachActor((dt) => this.actorChecks(goals, quests), dt);
    // R2 realm: the notices' seekers, the dead and the expired leave
    this.inRealm(quests ? this.realmSweepNotices : this.realmSweep, dt);
    // A3 per actor: regen, XP drops
    this.eachActor(this.actorRegen, dt);
    // R3 realm: visuals age, the play data
    this.inRealm(this.realmVisuals, dt);
  }

  /** A1 (per actor): play time, timers, tonics, the hone's edge, then `updatePlayer`. */
  private actorMove(dt: number) {
    this.p.stats.playSeconds += dt;
    if (this.invuln > 0) this.invuln -= dt;
    if (this.eatTimer > 0) this.eatTimer -= dt;
    this.tickTonics();
    tickEdge(this);
    this.updatePlayer(dt);
  }

  /** R1 (realm). */
  private realmWorld(dt: number) {
    this.updateMonsters(dt);
    // stair interactions; while below, the overworld ticks inside delveTick (a chunked realm's stair is in its pocket)
    delveTick(this, dt);
    if (!this.delve) this.worldTick(dt);
  }

  /** A2 (per actor). */
  private actorChecks(goals: boolean, quests: boolean) {
    if (goals) this.checkGoals();
    if (quests && this.p.quests) tickQuests(this);
  }

  /** R2 (realm), on a quest check's tick: the notices' seekers first. */
  private realmSweepNotices(dt: number) {
    noticesTick(this);
    this.realmSweep(dt);
  }

  /** R2 (realm). */
  private realmSweep(_dt: number) {
    const now = this.now;
    // (a new list only when something leaves it)
    if (this.monsters.some(isDead)) this.monsters = this.monsters.filter((m) => !m.dead);
    const lies = (l: GroundLoot) => (l.entry || l.gold > 0) && l.expires > now;
    if (!this.loot.every(lies)) this.loot = this.loot.filter(lies);
  }

  /** A3 (per actor): regen, then the XP drops' floaters. */
  private actorRegen(dt: number) {
    const now = this.now;
    const outOfCombat = now - this.lastHurt > 6;
    // (twice as fast by the stockade's watchfire; faster still inside your own croft's fence, by its cottage; a little
    // faster by a road camp's fire)
    const regen = this.stats.regen + (outOfCombat ? this.stats.maxHp * 0.025 * Math.max(restMul(this), homeRestMul(this), campRestMul(this)) : this.stats.maxHp * 0.002);
    if (this.p.hp < this.stats.maxHp) this.p.hp = Math.min(this.stats.maxHp, this.p.hp + regen * dt);
    this.flushXpDrops(dt);
  }

  /** R3 (realm): floaters, projectiles and effects age; the play data (its player half is S3.4's, per actor). */
  private realmVisuals(dt: number) {
    for (const f of this.floaters) f.t += dt;
    this.floaters = this.floaters.filter((f) => f.t < 1.2);
    for (const pr of this.projectiles) pr.t += dt;
    this.projectiles = this.projectiles.filter((p) => p.t < p.dur);
    for (const f of this.fx) f.t += dt;
    this.fx = this.fx.filter((f) => f.t < 0.8);
    teleTick(this, dt);
  }

  /** Overworld upkeep: respawns, node refills and the simulated players. */
  worldTick(dt: number) {
    const now = this.now;
    if (this.chunked) this.followWorld();
    for (const sp of this.world.spawners)
      if (sp.alive < sp.max && now >= sp.nextAt) {
        this.spawnMonster(sp.idx);
        sp.nextAt = now + 15 + this.r.range(0, 20);
      }
    for (const n of this.world.nodes)
      if (n.charges <= 0 && n.respawnAt && now >= n.respawnAt) {
        n.charges = this.r.int(n.def.charges[0], n.def.charges[1]);
        n.respawnAt = 0;
      }
    // R1.5: a chunked realm has no sim yet (R2), nor most of the solo map's systems: its camps (the gate walk), its
    // road guide (dev), and (R1.9) its places and the moon over its stone rings
    if (this.chunked) {
      if (this.roster.length && Math.floor(now / 5) !== Math.floor((now - dt) / 5)) this.postContracts();
      huntTick(this);
      campTick(this, dt);
      moonTick(this, this.wallClock());
      placesTick(this);
      this.world.guide?.update(this.p.x, this.p.y, now);
      // R1.8: the world map's fog lifts where each character walks (the explored mask, saved with them; S3.3: theirs)
      this.eachPlayer(this.exploreHere);
      // R2-live: its adventurers, when the host began them (realm/folk.ts): the Sim's coarse steps, then their bodies
      if (this.sim.folk) {
        this.sim.update(dt);
        this.sim.folk.tick(dt);
        this.sim.band?.tick(dt);
      }
      return;
    }
    this.sim.update(dt);
    worldBossTick(this, dt);
    bountyTick(this, dt);
    caravanTick(this, dt);
    raidTick(this, dt);
    campTick(this, dt);
    seasonTick(this);
    moonTick(this, this.wallClock());
    placesTick(this);
    outpostTick(this);
    delveSimTick(this, dt);
    this.history.tick();
  }

  /** A chunked realm's Contract Board: old notices down, new ones up (the Sim's beat does it on the solo map). */
  private postContracts() {
    const posted = this.s.contracts.nextId;
    if (tickContracts(this.s, this.roster, notAsked(this)).length || posted !== this.s.contracts.nextId) this.emit('contracts');
  }

  /** S3.3 (per player, from `worldTick`): the acting character's explored mask, in their own `PlayerWorld`. */
  private exploreHere() {
    if (!this.delve) markExplored(this.actor.mine, this.p.x, this.p.y);
  }

  /**
   * A chunked realm: keep the chunks round the player awake. Monsters of chunks that fell asleep leave (no rewards:
   * nobody saw them go); spawners that woke fill at once, as the solo map's do at load.
   */
  private followWorld(perTick?: number) {
    const ch = this.world.follow?.(this.p.x, this.p.y, perTick);
    if (!ch) return;
    if (ch.slept.length) {
      const gone = new Set(ch.slept);
      for (const m of this.monsters) if (m.spawner >= 0 && gone.has(m.spawner)) m.dead = true;
      this.monsters = this.monsters.filter((m) => !m.dead);
    }
    if (ch.campsSlept?.length) sleepCamps(this, ch.campsSlept);
    for (const k of ch.woke) {
      const sp = this.world.spawners[k];
      if (sp.nextAt > this.now) continue; // (a regional elite slain lately: it keeps its time away)
      for (let i = sp.alive; i < sp.max; i++) this.spawnMonster(k);
      sp.nextAt = this.now + 15 + this.r.range(0, 20);
    }
  }

  moveEntity(e: { x: number; y: number }, dx: number, dy: number) {
    const nx = e.x + dx;
    const ny = e.y + dy;
    if (this.world.walkable(Math.floor(nx), Math.floor(e.y))) e.x = nx;
    if (this.world.walkable(Math.floor(e.x), Math.floor(ny))) e.y = ny;
  }

  /** A beast's step of `sp` tiles straight at (gx, gy), `d` tiles off; stopped by something small, it goes round it (skirt.ts). `ref`: whom it goes for ('': its home). */
  private beastStep(m: Monster, gx: number, gy: number, d: number, sp: number, ref: string) {
    if (m.skirt !== undefined && alongWall(this, m, m.skirt, gx, gy, sp, ref)) return;
    const ox = m.x;
    const oy = m.y;
    const dx = ((gx - ox) / d) * sp;
    const dy = ((gy - oy) / d) * sp;
    this.moveEntity(m, dx, dy);
    if (m.x !== ox + dx || m.y !== oy + dy) meetWall(this, m, gx, gy, ox, oy, sp, ref);
  }

  private updatePlayer(dt: number) {
    const p = this.p;
    // (held fast by a snagroot's roots, or wading through a mossweaver's web: behaviors.ts moveMul)
    let speed = 4.4 * (1 + this.stats.moveSpeed / 100) * (this.buffs.trance > this.now ? 1.25 : 1) * powerMoveMul(this) * moveMul(this, refOf(this), p.x, p.y) * roadMul(this, p.x, p.y);
    // (talking as they walk: at their pace, once beside them)
    if (this.action?.type === 'resident' && this.action.met) {
      const at = this.residentAt(this.action.key);
      if (at && dist(p.x, p.y, at.x, at.y) < RESIDENT_BESIDE + 0.6) speed = Math.min(speed, TOWNSFOLK_PACE * 1.1);
    }
    this.speed = speed;
    this.moving = false;
    if (this.keys.x || this.keys.y) {
      const l = Math.hypot(this.keys.x, this.keys.y);
      this.path = [];
      if (this.action && this.action.type !== 'attack') this.action = null;
      this.moveEntity(p, (this.keys.x / l) * speed * dt, (this.keys.y / l) * speed * dt);
      if (this.keys.x) this.face = Math.sign(this.keys.x);
      this.moving = true;
      if (this.openStation) {
        this.openStation = null;
        this.emit('station', null);
      }
    } else if (this.path.length) {
      const [tx, ty] = this.path[0];
      const cx = tx + 0.5;
      const cy = ty + 0.5;
      const d = dist(p.x, p.y, cx, cy);
      const step = speed * dt;
      if (d <= step) {
        p.x = cx;
        p.y = cy;
        this.path.shift();
      } else {
        p.x += ((cx - p.x) / d) * step;
        p.y += ((cy - p.y) / d) * step;
        if (Math.abs(cx - p.x) > 0.05) this.face = Math.sign(cx - p.x);
      }
      this.moving = true;
    }
    const near = (l: GroundLoot) => dist(p.x, p.y, l.x, l.y) < (l.entry?.kind === 'item' ? 1.6 : 2.4) && canTake(l, this.actor.ref);
    // (what was clicked first: the last free place in the bags is for it, on the way there too)
    const meant = this.action?.type === 'loot' && this.loot.includes(this.action.loot) ? this.action.loot : undefined;
    if (meant && near(meant)) this.pickUp(meant);
    const kept = !!meant?.entry && freeSlots(this.p.inv) <= 1;
    // (a part or a find goes in the pouch: it takes nobody's place)
    const waits = (l: GroundLoot) => kept && !!l.entry && !(l.entry.kind === 'mat' && pouched(l.entry.id));
    for (const l of this.loot) if (l !== meant && !waits(l) && near(l)) this.pickUp(l);

    const a = this.action;
    if (!a) return;
    switch (a.type) {
      case 'loot':
        if (!a.loot.entry && !a.loot.gold) this.action = null;
        else if (!this.path.length) this.action = null;
        break;
      case 'snare':
        if (!this.path.length) {
          this.action = null;
          tendWarren(this, a.warren.i);
        }
        break;
      case 'ruin':
        if (!this.path.length) {
          this.action = null;
          searchRuin(this, a.ruin);
        }
        break;
      case 'place':
        if (!this.path.length) {
          this.action = null;
          const used = usePlace(this, a.site);
          // (a first land counts its own acts, by name)
          if (used !== 'far' && used !== 'none' && used !== 'land' && used !== 'card') this.act('use', a.site.id);
        }
        break;
      case 'hidden':
        if (!this.path.length) {
          this.action = null;
          searchHidden(this, a.site);
        }
        break;
      case 'barter':
        if (!this.path.length) {
          this.action = null;
          if (a.site === STALL_SITE) {
            if (barterBook(this, STALL_SITE)) this.emit('campBarter', STALL_SITE);
            else this.toast('Nobody at the stall is in the mood to trade.', '#cccccc');
          } else if (barterCamp(this, a.site)) (this.emit('campBarter', a.site), this.act('use', 'roadcamp'));
          else this.toast('Nobody by this fire is in the mood to trade.', '#cccccc');
        }
        break;
      case 'resident': {
        // (they may be walking, and where they are is the same for everybody: nobody holds them up. One goes after them, and
        // along with them once their card is open, until they stand. Gone indoors, or no way there: let be)
        const at = this.residentAt(a.key);
        const d = at ? dist(p.x, p.y, at.x, at.y) : Infinity;
        if (at && d > RESIDENT_BESIDE) {
          const end = this.path[this.path.length - 1];
          // (a way that no longer leads to them is looked for again, twice a second at most)
          if (end && (dist(end[0] + 0.5, end[1] + 0.5, at.x, at.y) < RESIDENT_STRAY || this.now < (a.at ?? 0) + 0.5)) break;
          a.at = this.now;
          if (this.walkTo(Math.floor(at.x), Math.floor(at.y)) && this.path.length) break;
        }
        this.path = [];
        const beside = d <= RESIDENT_RANGE;
        const walks = beside && at!.moving;
        // (the page opens their card)
        if (beside && !a.met) this.emit('resident', a.seat);
        if (this.action !== a) break;
        if (walks) a.met = true;
        else this.action = null;
        break;
      }
      case 'station':
        if (!this.path.length) {
          // (Scorchwell: its Factor's Counter opens its own price board (factor.ts); the Steaming Well is a rest spot
          // (outpost.ts restMul); the board and the Quartermaster still only have a word on what is coming)
          if (a.station.site === 'scorchwell' && a.station.id !== 'scorch_factor') {
            if (dist(p.x, p.y, a.station.x + 0.5, a.station.y + 0.5) < 2)
              this.toast(a.station.id === 'scorch_well' ? SCORCH_WELL_TIP : SCORCH_SHUT[a.station.id as keyof typeof SCORCH_SHUT] ?? '', '#e8c890');
          } else if (dist(p.x, p.y, (a.to ?? a.station).x + 0.5, (a.to ?? a.station).y + 0.5) < 2 && !(a.to && ropeOnArrival(this))) {
            this.openStation = a.station;
            this.emit('station', a.station);
            this.act('use', a.station.id);
            this.checkGoals();
          }
          this.action = null;
        }
        break;
      case 'gather': {
        if (this.path.length) break;
        const n = a.node;
        if (dist(p.x, p.y, n.x + 0.5, n.y + 0.5) > 1.8) {
          this.action = null;
          break;
        }
        if (n.charges <= 0) {
          this.toast('Depleted — it will come back soon.', '#cccccc');
          this.action = null;
          break;
        }
        const c = aimOf(p, n.def, blueWater(this.world, n)); // what they are after there: the plain catch unless they chose another
        if (!canAddMat(p.inv, c.yields, 1)) {
          this.toast('Your bags are full!', '#ff7070');
          this.action = null;
          break;
        }
        this.face = Math.sign(n.x + 0.5 - p.x) || this.face;
        a.timer += dt;
        const gt = gatherTuning(playerGatherSet(this.p), n.def.skill);
        // Gathering 2: what the player knows of this kind of node, and the curio shelf's row for its trade (lore.ts)
        const lt = loreTuning(this.s, n.def, this.actor.mine);
        const need = this.gatherTime(n, this.level(n.def.skill), this.stats.gatherSpeed + gt.speed + lt.speed, c);
        if (a.timer >= need) {
          a.timer = 0;
          let dbl = (this.r.chance((this.stats.gatherYield + gt.yieldPct + lt.yieldPct) / 100) ? 2 : 1) + powerHarvestBonus(this);
          if (gt.heart && this.r.chance(gt.heart)) dbl += 3;
          addMat(p.inv, c.yields, dbl);
          noteHarvest(this, n.def.id);
          if (c.yields !== n.def.yields) noteHaul(this, n.def.id, c.yields, dbl);
          const season = seasonalGather(this, 'player', n.def.skill, c.yields, 1, { x: n.x + 0.5, y: n.y - 0.2 });
          if (season.extra) noteGot(this, c.yields, season.extra);
          if (season.finds) {
            const { mat } = currentSeason(this).def;
            noteHaul(this, n.def.id, mat, season.finds);
            noteGot(this, mat, season.finds);
          }
          this.p.stats.gathered += dbl;
          teleGather(this, n.def.id, dbl);
          this.float(n.x + 0.5, n.y - 0.2, `+${dbl} ${MAT[c.yields].name}`, MAT[c.yields].color);
          if (gt.find && this.r.chance(gt.find)) {
            const f = nextTierFind(n);
            if (f !== n.def.yields) noteHaul(this, n.def.id, f, 1);
            noteGot(this, f, 1);
            if (canAddMat(p.inv, f, 1)) {
              addMat(p.inv, f, 1);
              this.p.stats.gathered++;
              this.float(n.x + 0.5, n.y - 0.7, `Found ${MAT[f].name}!`, '#ffd27a');
            }
          }
          this.addXp(n.def.skill, Math.round(c.xp * gt.xpMul * lt.xpMul));
          if (c.gear && this.r.chance(AIM_WEAR)) {
            removeMat(p.inv, c.gear, 1);
            const left = countMat(p.inv, c.gear);
            this.float(n.x + 0.5, n.y - 0.7, `${MAT[c.gear].name} lost`, '#d8a088');
            if (!left) this.toast(`That was your last ${MAT[c.gear].name}. Back to ${MAT[n.def.yields].name}.`, '#e8c890');
          }
          this.emit('sfx', 'gather', n.def.skill);
          this.addFx('chip', n.x + 0.5, n.y + 0.9, n.def.id);
          const spare = lt.spare ? 1 - (1 - gt.spare) * (1 - lt.spare) : gt.spare;
          if (!(spare && this.r.chance(spare))) n.charges--;
          if (n.charges <= 0) n.respawnAt = this.now + n.def.respawn * this.r.range(0.8, 1.3) * lt.respawnMul * regrowMul(this, n.def.skill, n.x, n.y);
          playerHarvest(this, n);
          playerFinds(this, n.def.id, 1, n.x, n.y);
          this.act('gather', c.yields, dbl);
          this.emit('inv');
          this.checkGoals();
        }
        break;
      }
      case 'dig': {
        if (this.path.length) break;
        const cut = clayCut(this.world, a.node);
        if (!cut || dist(p.x, p.y, cut.x + 0.5, cut.y + 0.5) > 1.2) {
          this.action = null;
          break;
        }
        this.face = Math.sign(a.node.x + 0.5 - p.x) || this.face;
        a.timer += dt;
        if (a.timer < digTime(this, cut.clay)) break;
        a.timer = 0;
        const did = digClay(this, a.node);
        if (did === 'ok') break;
        if (did === 'empty') this.toast('This cut is dug out. It fills again by itself.', '#cccccc');
        else if (did === 'locked') this.toast(`Requires Kilncraft level ${CLAYS[cut.clay].level}`, '#ff8080');
        else if (did === 'bags') this.toast('Your bags are full!', '#ff7070');
        this.action = null;
        break;
      }
      case 'craft': {
        if (!this.nearStation(a.recipe.station)) {
          this.action = null;
          break;
        }
        if (!this.hasInputs(a.recipe)) {
          this.toast('Out of materials.', '#cccccc');
          this.action = null;
          break;
        }
        a.timer += dt;
        const need = a.recipe.time * Math.max(0.5, 1 - (this.level(a.recipe.skill) - a.recipe.level) * 0.01);
        if (a.timer >= need) {
          a.timer = 0;
          this.finishCraft(a.recipe);
          a.left--;
          if (a.left <= 0) this.action = null;
        }
        break;
      }
      case 'attack': {
        const m = a.monster;
        if (m.dead) {
          this.action = null;
          break;
        }
        const d = dist(p.x, p.y, m.x, m.y);
        const reach = this.stats.range + 0.3 + m.size * 0.3;
        this.atkTimer -= dt;
        if (aloft(m)) {
          // up in the air out of reach (Monsters 6): wait for it to come down rather than chase its shadow
          if (!this.keys.x && !this.keys.y) this.path = [];
        } else if (d > reach && (darting(m) || (leaping(m) && !inLeapMark(this, p.x, p.y)) || (m.hurl && m.hurl.at < 1.2 && !inHurlLane(this, p.x, p.y, 0.3)) || (m.rootOff !== undefined && d > rootRadius(m)) || holdOff(this, m, p.x, p.y))) {
          // it is coming down (or round) to us, or about to send a boulder from its feet: out of its mark or lane,
          // hold the ground rather than walk back in (Monsters 7: nor into a whirl of silt, nor into a bank of smoke)
          if (!this.keys.x && !this.keys.y) this.path = [];
        } else if (d > reach) {
          if (!this.path.length || this.r.chance(0.08)) {
            if (!this.walkTo(Math.floor(m.x), Math.floor(m.y))) {
              const ap = this.world.approachTile(Math.floor(m.x), Math.floor(m.y), p.x, p.y);
              if (ap) this.walkTo(ap[0], ap[1]);
            }
          }
        } else {
          this.path = [];
          this.face = Math.sign(m.x - p.x) || this.face;
          if (this.atkTimer <= 0) {
            const spd = this.buffs.trance > this.now ? 1.5 : 1;
            this.atkTimer = this.stats.atkInterval / spd;
            this.playerHit(m, 1, true);
          }
        }
        break;
      }
    }
  }

  private quietMask: Uint8Array | null = null;
  /**
   * New-player safety: the trodden ground around tier-1 gathering nodes and just outside the town gates is "quiet" —
   * aggressive monsters never *start* a fight with the player there (they still fight back if attacked). On a chunked
   * realm: the clearing of a place whose act asks for all of one's attention (data/wildlands.ts `still`).
   */
  quietGround(x: number, y: number): boolean {
    const w = this.world;
    if (this.delve && w === this.delve.floor.world) return false;
    if (this.chunked) return stillAt(w, x, y);
    if (!this.quietMask) {
      const mask = new Uint8Array(w.mapW * w.mapH);
      const mark = (cx: number, cy: number, r: number) => {
        for (let yy = Math.floor(cy - r); yy <= Math.ceil(cy + r); yy++)
          for (let xx = Math.floor(cx - r); xx <= Math.ceil(cx + r); xx++)
            if (w.inBounds(xx, yy) && Math.hypot(xx - cx, yy - cy) <= r) mask[w.idx(xx, yy)] = 1;
      };
      for (const n of w.nodes) if (n.def.tier === 1) mark(n.x, n.y, 4);
      mark(TOWN_X, TOWN_Y, TOWN_R + 6);
      // and about the stockade out in the fen
      if (w.outpost) mark(w.outpost.bx + w.outpost.w / 2, w.outpost.by + w.outpost.h / 2, 10);
      for (const o of w.outposts ?? []) if (o !== w.outpost) mark(o.bx + o.w / 2, o.by + o.h / 2, 10);
      this.quietMask = mask;
    }
    const tx = Math.floor(x), ty = Math.floor(y);
    return w.inBounds(tx, ty) && this.quietMask[w.idx(tx, ty)] === 1;
  }

  /**
   * S3.2: may monster `m` start a fight with player `a` (aggro, an ambush, a waking stump)? Not while they are
   * invulnerable (just woken), in a safe place or on quiet ground, nor more than 12 levels over their combat level.
   * Reads the player without acting as them (the realm's monster phase asks it for every player).
   */
  engageable(a: Actor, m: Monster): boolean {
    const c = charOf(this, a);
    return this.fitToFight(a, m) && !this.quietGround(c.x, c.y);
  }

  /** `engageable`, quiet ground or not: nobody starts a fight there, but one who does may be fought. */
  fitToFight(a: Actor, m: Monster): boolean {
    const c = charOf(this, a);
    return a.rt.invuln <= 0 && !this.world.safeAt(c.x, c.y) && m.level <= levelForXp(c.xp.combat) + 12;
  }

  /**
   * S3.2: the player monster `m` would pick as its quarry: the nearest within `r` tiles that it may engage
   * (`engageable`), ties to the earlier joiner; undefined if none. Solo: the player, exactly when the old
   * "within range and may engage" test held. No allocation (hot: every idle aggressive monster, every tick).
   */
  quarry(m: Monster, r: number): Actor | undefined {
    const list = this.roster;
    let best: Actor | undefined;
    let bd = r;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      const c = charOf(this, a);
      // Reject the usual distant candidate before doing the radial test.
      // Keep the original distance and strict comparison for near ties.
      if (Math.abs(m.x - c.x) >= bd || Math.abs(m.y - c.y) >= bd) continue;
      const d = dist(m.x, m.y, c.x, c.y);
      if (d < bd && this.engageable(a, m)) {
        bd = d;
        best = a;
      }
    }
    return best;
  }

  updateMonsters(dt: number) {
    for (const m of this.monsters) {
      if (m.dead) continue;
      if (m.flash > 0) m.flash -= dt;
      m.atkTimer -= dt;
      if (m.elite) eliteTick(m, dt);
      // S3.2: a grown non-boss whose players are all gone (left, or dead and woken far away) gives its growth back
      // as at a leash, before anything heals it (never solo: nothing grows with one player)
      if (m.scaledFor !== undefined && m.scaledFor > 1 && !m.target && !m.boss && !fightGoesOn(this, m)) {
        unscale(m);
        m.hp = m.maxHp;
        m.contrib.clear();
      }
      if ((m.def.behavior || m.summoned) && behaviorTick(this, m, dt)) continue;
      // S3.2: an idle aggressive monster picks the nearest player it may engage (solo: the player, as before)
      if (!m.target && m.def.aggro > 0) {
        const q = this.quarry(m, m.def.aggro);
        if (q) m.target = q.ref;
      }
      let tgt = m.target ? this.posOf(m.target) : null;
      if (m.target && !tgt) m.target = null;
      if (tgt && (dist(m.x, m.y, m.homeX, m.homeY) > (m.boss ? 10 : LEASH_R) || this.world.safeAt(tgt.x, tgt.y))) {
        m.target = null;
        tgt = null;
        if (!m.boss) {
          if (m.scaledFor !== undefined) unscale(m);
          m.hp = m.maxHp;
          m.contrib.clear();
        }
      }
      if (tgt && m.target) {
        const d = dist(m.x, m.y, tgt.x, tgt.y);
        const reach = m.def.ranged ? 5 : blowReach(m);
        if (d > reach) {
          const sp = m.def.speed * monsterSlowMul(this, m) * dt;
          this.beastStep(m, tgt.x, tgt.y, d, sp, m.target);
          m.face = Math.sign(tgt.x - m.x) || m.face;
        } else if (m.atkTimer <= 0) {
          m.atkTimer = (m.boss ? 1.3 : 1.6) * (m.elite?.atkMul ?? 1);
          const dmg = m.dmg * this.r.range(0.8, 1.2) * ambushMul(m) * biteMul(this, m, tgt.x, tgt.y);
          if (m.def.behavior) behaviorOnAttack(this, m);
          if (m.elite) eliteOnHit(m, dmg);
          if (m.def.ranged) this.projectiles.push({ x: m.x, y: m.y - 0.4, tx: tgt.x, ty: tgt.y - 0.4, t: 0, dur: 0.3, color: m.accent, kind: 'spit' });
          const pa = this.byRef.get(m.target);
          if (pa) {
            // S3.2: the blow lands as its player; a boss's quake then shakes every player close by
            const ref = m.target;
            this.withActor(pa, () => {
              this.hurtPlayer(dmg * (this.sim.parties?.takenMul(ref) ?? 1), m.level, m.name);
              powerOnHurt(this, m, dmg);
            });
            if (m.boss && this.r.chance(0.3)) {
              this.addFx('quake', m.x, m.y);
              forPlayersNear(this, m.x, m.y, 3, () => this.hurtPlayer(dmg * 0.6, m.level, m.name));
            }
          } else if (m.target === CARAVAN_REF) hurtCaravan(this, dmg);
          else if (!(this.delve && hurtAlly(this, m.target, dmg, m))) this.sim.hurtAgent(m.target, dmg, m);
        }
      } else {
        if (this.now > m.wanderAt) {
          m.wanderAt = this.now + this.r.range(3, 8);
          m.wx = m.homeX + this.r.range(-3, 3);
          m.wy = m.homeY + this.r.range(-3, 3);
        }
        const d = dist(m.x, m.y, m.wx, m.wy);
        if (d > 0.2) {
          const sp = m.def.speed * 0.35 * dt;
          this.beastStep(m, m.wx, m.wy, d, sp, '');
          m.face = Math.sign(m.wx - m.x) || m.face;
        }
        if (m.hp < m.maxHp && !m.boss) {
          m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.05 * dt);
          // (whole again: whoever wounded it and lost has no part in its death later. The realm's rule; solo's clock hangs on the old one)
          if (this.chunked && m.hp >= m.maxHp) m.contrib.clear();
        }
      }
    }
  }

  zoneName(): string {
    if (this.delve) return delveZoneLabel(this);
    if (this.world.placeName) return this.world.placeName(this.p.x, this.p.y);
    return ZONES[this.world.zoneAt(this.p.x, this.p.y)].name;
  }

  freeSlots() {
    return freeSlots(this.p.inv);
  }
}

