import { dist } from '../core/util';
import { MONSTER, monsterStats, type MonsterDef } from '../data/monsters';
import { levelForXp } from '../data/skills';
import { charOf, isPlayerRef } from './actor';
import { eliteOnHit } from './elites';
import type { Ember, FireRing, Game, Lane, Monster, Pulse, Ref, Smoke, Sweep, Wave, Web } from './game';
import { scaleForCompany, unscale } from './shares';
import { halfOf } from './spoils';
import { T } from './world';
import { wildHit, wildTaken, wildTick } from './wildbeasts';
import { STOMP_R, stompWindup } from './wild/cairn';
import { CHAIN_SPEED, chainWindup, inChain, sprawling } from './wild/yoked';
import type { WorldLike } from './worldlike';

/**
 * Monster behaviours (MonsterDef.behavior), all runtime only:
 * - pack: when one is struck, kin of the same kind (or the same camp) within earshot join the fight;
 * - skittish: at low health it bolts away for a moment, then comes back a little mended (once per life);
 * - ambush: it lies low (dim, half sunk) and ignores the world until someone steps right next to it, then strikes
 *   first with a heavy blow. Struck while hidden, it wakes without the bonus: scouting pays.
 * - shield: in a fight it guards its front (blows from the side it faces deal GUARD_MUL); right after it swings its
 *   guard is open for GUARD_OPEN seconds. Blows from behind always land in full: flanking and timing pay.
 * - mend: in a fight it channels a mend on its most wounded kin nearby (capped per life); any blow breaks the
 *   channel. Killing (or harrying) the mender first pays.
 * - burrow: when its quarry stands off, or once when badly hurt, it dives underground (cannot be struck), tunnels
 *   after its target and bursts out with a strike. Never longer than BURROW_TIME, so no fight stalls.
 * - leap (Monsters 5.0): every LEAP_CD in a fight it marks the spot where its quarry stands (a ring on the ground) and
 *   crouches for LEAP_WIND, then crashes down there: everyone inside the ring takes LEAP_MUL of a blow. Step out of
 *   the ring; if it lands on nobody it is winded for WINDED_TIME (no swings, blows land for WINDED_MUL).
 * - scorch (Monsters 5.0): in a fight it leaves embers behind it as it moves; an ember glows harmlessly for
 *   EMBER_KINDLE, then burns whoever stands in it (EMBER_MUL of a blow every EMBER_TICK) until EMBER_LIFE. Every
 *   DART_CD, right after a swing, it darts through its quarry to the far side, laying a line of embers under its feet:
 *   step off before they catch. Its embers go out when it dies.
 * - hurl (Monsters 5.1): every HURL_CD in a fight it heaves a boulder overhead for HURL_WIND while a lane lights up on
 *   the ground, from its feet through the spot where its quarry stands and HURL_PAST beyond (never through a wall or
 *   into town, never down a lane its quarry has no room to step out of). Then the boulder rolls down the lane at
 *   HURL_SPEED: whoever is still in it is struck once for HURL_MUL of a blow. Step out to the side (backing away along
 *   the lane does not help). It stands still while it heaves and follows through for HURL_REST after the throw.
 *   Monsters 5.2: the lane is as wide as the boulder (HURL_BODY), so it never squeezes past a wall's corner on a
 *   diagonal. An elite hurler's boulder splits in two as it is thrown: a second lane forks HURL_SPLIT off the first,
 *   to the side its quarry has least room on (both lit while it heaves); step out on the far side of the fork.
 * - swoop (Monsters 6): SWOOP_FIRST into a fight it takes wing (no blow reaches it in the air), circles its quarry,
 *   then marks the spot where its quarry stands (a ring on the ground) and dives on it SWOOP_WIND later: everyone in
 *   the ring takes SWOOP_MUL of a blow. It stays on the ground SWOOP_CD after a dive (pecking like any beast), and is
 *   winded first after one that found nobody. Step out of the ring, then strike while it is down.
 * - web (Monsters 6): every WEB_CD in a fight it rears for WEB_WIND (a ring marks its quarry's spot) and spits a glob
 *   that lands there as a web for WEB_LIFE: whoever stands in a web moves at WEB_SLOW, and its bite on prey standing in
 *   its silk is WEB_BITE. Walk out of the web. Its webs blow away when it dies.
 * - root (Monsters 6): it sleeps as a stump until someone passes within WAKE_R (or strikes it); it wakes with its
 *   roots creeping in round it, and every ROOT_CD after when its quarry is close: a ring round its feet that closes
 *   ROOT_WIND later. Whoever is still inside is held fast for ROOT_HOLD (no step) and struck for ROOT_MUL of a blow.
 *   Step back out while the roots creep, then go back in. Back home at full health it settles into a stump again.
 *   (Monsters 7: a near pass, within NEAR_WAKE, wakes it even on the quiet ground round the beginners' nodes, with no
 *   quarry: only whoever is still in the ring when it closes is caught, and the fight is on with them.)
 * - drag (Monsters 7, the Mirefen): every DRAG_CD in a fight, with its quarry close, it churns a whirl of silt round
 *   itself for DRAG_WIND: everyone in the whirl (dragRadius) is pulled toward its jaws at DRAG_PULL, slower than a walk;
 *   then its jaws snap: everyone within jawRadius takes DRAG_MUL of a blow. Walk out of the whirl (standing still, you
 *   are drawn in); if it snaps on nobody it is winded.
 * - smoke (Monsters 7, the Ashen Reach): every SMOKE_CD in a fight, with its quarry close, it draws a breath for
 *   SMOKE_WIND (a ring marks the bank to come), then belches a bank of smoke round itself that lasts SMOKE_LIFE: it
 *   chokes whoever stands in it (SMOKE_MUL of a blow every SMOKE_TICK), and blows on its maker while it stands in its
 *   own smoke land for SMOKE_SHROUD. Back out of the smoke and let it come to you. Its smoke thins when it dies.
 * - split (Monsters 7, the Whitewold): under SPLIT_WARN of its health it cracks (a warning); slain, it bursts into two
 *   lesser halves (SPLIT_HP of its health and SPLIT_DMG of its blow each, no trophies) that form for SPLIT_FORM and go
 *   for its killer. A half with nobody left to fight melts away after SPLIT_MELT.
 * - charge (Realm 2.0, map2 §2.12: the Stonebrow Ram; any land's charger): CHARGE_FIRST into a fight and every
 *   CHARGE_CD after (backing up for a run first when its quarry is closer than CHARGE_ROOM), it paws the ground for
 *   CHARGE_WIND, head down, while a line lights up from its feet through its quarry's spot and CHARGE_PAST
 *   beyond (cut short by anything solid; never into a hub; never down a line its quarry has no room to step out of).
 *   Then it runs the line at CHARGE_SPEED: whoever is still in it is struck once for CHARGE_MUL of a blow. A line that
 *   ends on a rock, a trunk or a wall ends with a crash: it stands stunned for CHARGE_STUN (no step, no swing, blows
 *   land for WINDED_MUL). Step out to the side; better, with something solid at your back.
 * - rally (Realm 2.0: Wat Coppersmile; any land's caller): under RALLY_AT of its health, it backs off a step and
 *   sounds a call for RALLY_WIND (rings roll out from it, and the spots its kin will come from are marked). Blows that
 *   take RALLY_BREAK of its health during the call, in one or added up, break it (it reels for RALLY_STAGGER; a gauge
 *   round its feet fills with the damage so far, and the rings redden); chip blows do not. Broken, it tries once more
 *   under RALLY_RETRY_AT (RALLY_TRIES calls a fight at most). Unbroken, RALLY_N of its `rally` kin come running from the
 *   marked spots, a little below its level; they slip away once nobody is left to fight. Strike it while it calls.
 * - volley (Realm 2.0, land C: the Shingle Urchin; any land's spine-thrower): VOLLEY_FIRST into a fight and every
 *   VOLLEY_CD after, with its quarry within VOLLEY_RANGE, it curls up for VOLLEY_WIND while SPINE_N spokes light up
 *   round it (one through its quarry; VOLLEY_LEN long, cut short by anything solid), then looses spines down every
 *   spoke at SPINE_SPEED: whoever stands on one is struck once (SPINE_MUL of a blow). Every VOLLEY_ECHO_EVERY-th
 *   volley a second set of spokes, turned to fill the gaps, shows from the start and looses VOLLEY_ECHO after the
 *   first: step into a gap, then onto a spent spoke. Out of reach is safe too.
 * - surge (Realm 2.0, land C: Old Clatterjack; any land's wave-caller): SURGE_FIRST into a fight and every SURGE_CD
 *   after, it braces and drums for SURGE_WIND while a band of ground lights up from its quarry's side (SURGE_BACK
 *   before it to SURGE_PAST beyond, SURGE_HALF to either side), then a wave rolls down the band at SURGE_SPEED,
 *   striking everyone in it once (SURGE_MUL of a blow; SURGE_FIRST_MUL for the first wave of a fight), but it breaks round its maker: the lee behind it (surgeLee to
 *   either side, SURGE_LEE_LEN deep) stays dry. It holds still, no swing, until the water is spent. Every
 *   SURGE_WASH_EVERY-th wave the backwash rolls back the other way SURGE_WASH_GAP later (its lee is on the near side:
 *   change sides). Shelter in the lee, or get clear to the side.
 * - sweep (Realm 2.0, land E: the Hollin Stag; any land's antler-sweeper): SWEEP_FIRST into a fight and every SWEEP_CD
 *   after, with its quarry within SWEEP_RANGE, it lowers its head for SWEEP_WIND while an arc lights up in front of it
 *   (sweepRadius deep, SWEEP_ARC wide, centred on its quarry), then sweeps it: everyone in the arc is struck once
 *   (SWEEP_MUL of a blow). It holds still, no swing, while its head is down. Stand behind it, or out of reach. Every
 *   SWEEP_WIDE_EVERY-th sweep of a fight it rears and swings wide: a SWEEP_WIDE_ARC arc, SWEEP_WIDE_REACH deeper, lit
 *   wide from the start over a longer SWEEP_WIDE_WIND (its flanks are no shelter then: truly behind, or out of reach).
 * - thorns (Realm 2.0, land E: Hackthorn; any land's briar-coat): THORN_FIRST into a fight and every THORN_CD after, it
 *   bristles for THORN_WIND (a green flash), then its coat is up for THORN_COAT: every blow on it from within
 *   THORN_REACH pricks the striker back (THORN_MUL of its blow, at most once each THORN_GAP). It keeps fighting all
 *   along. Step off and wait the coat out, or strike from afar. Every THORN_BURST_EVERY-th coat of a fight bursts as it
 *   falls: a wider ring (THORN_BURST_R) shows faint all through that coat and fills over its last THORN_BURST_WIND,
 *   then the thorns fly, striking everyone inside once (THORN_BURST_MUL of a blow). Be outside it when the coat falls.
 * - shellup (Realm 2.0, land B: the Reedback Snapper): once it has lost SHELL_LOSS of its health since it last
 *   opened, it shuts its shell for SHELL_TIME (a glint; a blow before, its shell creaks): blows on it deal SHELL_MUL and
 *   it holds still, no bite. Health, not blows: a fast weapon shuts it no more often than a slow one.
 *   Hold off and let it open. Every SNAP_EVERY-th shutting of a fight (never the first) it opens with a snap: a ring
 *   SNAP_R round it shows faint from the shutting and fills over the shell's last SNAP_WIND, then everyone inside is
 *   struck once (SNAP_MUL of a blow). Step out of the ring before it opens.
 * - dust (Realm 2.0, land D: the Lampmoth): DUST_FIRST into a fight and every DUST_CD after, with its quarry within
 *   DUST_RANGE, it sheds dust for DUST_WIND, drifting back from its quarry at DUST_DRIFT with the ring (DUST_R) round it;
 *   then the dust settles: whoever is in the ring is struck (DUST_MUL of a blow) and slowed to DUST_SLOW for DUST_TIME,
 *   but for the pool of light right under its lamp (DUST_LIGHT). Keep up with the lamp, or get out of the ring. The dust
 *   blows off when the moth dies.
 * - thrum (Realm 2.0, land D: Thrumgill): THRUM_FIRST into a fight and every THRUM_CD after, its throat swells for
 *   THRUM_WIND, then a pulse rolls out from it at THRUM_SPEED to THRUM_R: whoever its front passes is struck once
 *   (THRUM_MUL of a blow; THRUM_FIRST_MUL for the first pulse of a fight) and thrown back THRUM_THROW, unless something
 *   solid stands between (a trunk, a rock, a wall; water does not stop it). Shelter, or run clear. Every
 *   THRUM_TWICE_EVERY-th pulse sounds a second beat THRUM_GAP after the first is spent: stay put.
 * - ringfire (Realm 2.0, land G: the Ashrunner): RING_FIRST into a fight and every RING_CD after, it takes its place on a
 *   circle round its quarry's spot (RING_WIND, the whole circle showing), then runs it in RING_RUN, fire in its wake;
 *   when the circle closes all of it burns (RING_MUL of a blow; RING_FIRST_MUL for the first of a fight). Get out of it,
 *   or stand on the line ahead of the runner: it trips over whoever is in its way (within RING_TRIP), the fire goes out
 *   and it lies winded for RING_FALL.
 * - banner (Realm 2.0, land G: Ashbanner Vell): BANNER_FIRST into a fight and BANNER_CD after each one falls, it plants a
 *   banner (BANNER_WIND) at its back, away from its quarry. While it stands (BANNER_LIFE at most), blows on its bearer
 *   and on the bearer's kin (`rally`) within BANNER_R of it land for BANNER_GUARD. Whoever stands at its foot
 *   (BANNER_FOOT) pulls it down in BANNER_TEAR (a gauge; it does not slip back): its bearer reels for BANNER_REEL. Or
 *   draw them out from under it.
 * - wary, pilfer, cairn, yoked (the wild between the towns, docs/design/wild2.md): one file each in `wild/`, met through
 *   wildbeasts.ts.
 * Adventurers (and companions below) read the ground too: most step out of a mark, a lane or off embers (sidestep).
 */

/** How near its quarry a melee monster strikes. */
export const blowReach = (m: Monster): number => 0.9 + m.size * 0.35;

export const PACK_RANGE = 7;
export const PACK_MAX = 4;
export const FLEE_AT = 0.3;
export const FLEE_TIME = 2.5;
export const FLEE_MEND = 0.25;
export const AMBUSH_RANGE = 2.4;
export const AMBUSH_MUL = 1.6;
export const GUARD_MUL = 0.35;
export const GUARD_OPEN = 0.9;
export const MEND_EVERY = 4;
export const MEND_CAST = 0.9;
export const MEND_RANGE = 6;
export const MEND_PCT = 0.15;
export const MEND_AT = 0.7;
export const MEND_MAX = 6;
export const BURROW_TIME = 1.4;
export const BURROW_CD = 9;
export const BURROW_RANGE = 4.5;
export const BURROW_HURT = 0.5;
export const BURROW_MUL = 1.4;
export const BURROW_SPEED = 2;
export const LEAP_CD = 7;
export const LEAP_FIRST = 1.5;
export const LEAP_MAX = 7;
export const LEAP_WIND = 1;
export const LEAP_AIR = 0.45;
export const LEAP_MUL = 1.6;
export const LEAP_PEAK = 1.1;
export const WINDED_TIME = 1.6;
export const WINDED_MUL = 1.35;
export const EMBER_STEP = 0.5;
export const EMBER_R = 0.45;
export const EMBER_KINDLE = 0.6;
export const EMBER_LIFE = 3.6;
export const EMBER_TICK = 0.5;
export const EMBER_MUL = 0.3;
export const EMBER_MAX = 14;
export const DART_CD = 4.5;
export const DART_FIRST = 1.5;
/** A dart's pace: quick for its kind (tiles/s), never a blur nor a crawl. */
export const dartSpeed = (m: Monster) => Math.max(3.5, Math.min(6, m.def.speed * 1.8));
export const DART_MAX = 1.2;
/** How far to the side of its quarry a dart passes (tiles): the embers still lie under its feet. */
export const DART_SIDE = 0.25;
export const HURL_CD = 8;
export const HURL_FIRST = 2;
/** The farthest quarry it hurls at (tiles). */
export const HURL_RANGE = 7;
/** Heaving the boulder overhead: the lane fills (seconds). */
export const HURL_WIND = 1.2;
/** The boulder's pace down the lane (tiles/s). */
export const HURL_SPEED = 6.5;
/** How far past its quarry's spot the lane runs, and the longest and shortest lanes (tiles). */
export const HURL_PAST = 3;
export const HURL_LEN = 9;
export const HURL_MIN = 1.5;
/** Half the lane's width: the boulder strikes whoever stands this close to its path (tiles). */
export const HURL_HALF = 0.55;
export const HURL_MUL = 1.5;
/** The follow-through after the throw: no step, no swing (seconds). */
export const HURL_REST = 0.5;
/** Monsters 5.2: the boulder's own half-width (tiles): its lane stops before a wall it would graze, corners too. */
export const HURL_BODY = 0.3;
/** Monsters 5.2: the angle (radians) between an elite hurler's two lanes once its boulder splits. */
export const HURL_SPLIT = 0.6;
/** Monsters 6, swoop: the first take-off into a fight, and the time on the ground after a dive (seconds). */
export const SWOOP_FIRST = 1;
export const SWOOP_CD = 3;
/** Taking wing (seconds), and the height it circles at (tiles). */
export const SKY_RISE = 0.45;
export const SKY_H = 1.25;
/** Its circle round its quarry: radius (tiles) and turn (radians a second). */
export const CIRCLE_R = 2.2;
export const CIRCLE_W = 2.1;
/** Circling before it marks the spot, the mark filling, the dive (seconds). */
export const SWOOP_CIRCLE = 1;
export const SWOOP_WIND = 0.9;
export const SWOOP_DIVE = 0.3;
export const SWOOP_MUL = 1.5;
/** The farthest quarry it takes wing for (tiles). */
export const SWOOP_MAX = 8;
/** The radius of a swooper's mark (tiles). */
export const swoopRadius = (m: Monster) => 0.7 + 0.25 * m.size;
/** Its pace in the air (tiles/s): quicker than on its feet. */
export const flySpeed = (m: Monster) => Math.max(3.5, m.def.speed * 1.6);
/** Monsters 6, web. */
export const WEB_FIRST = 1.5;
export const WEB_CD = 6.5;
/** The farthest quarry it spits at (tiles). */
export const WEB_RANGE = 6;
/** Rearing to spit (the mark fills), and the glob's flight at the end of it (seconds). */
export const WEB_WIND = 0.9;
export const WEB_FLIGHT = 0.35;
/** A web's radius (tiles) and life (seconds); the pace in one; its maker's bite on prey standing in one. */
export const WEB_R = 0.95;
export const WEB_LIFE = 5;
export const WEB_SLOW = 0.45;
export const WEB_BITE = 1.4;
export const WEB_MAX = 3;
/** Monsters 6, root: how close passing by wakes a sleeping one (tiles). */
export const WAKE_R = 2.2;
export const ROOT_FIRST = 2;
export const ROOT_CD = 7;
/** The roots creeping in (seconds) before the ring closes; how long they hold; their blow. */
export const ROOT_WIND = 1.2;
export const ROOT_HOLD = 1.4;
export const ROOT_MUL = 0.7;
/** The radius of a snagroot's ring round its feet (tiles). */
export const rootRadius = (m: Monster) => 1.5 + 0.5 * m.size;
/** Monsters 6 follow-up (Monsters 7): a pass this close wakes a sleeper even on quiet ground (tiles), if the passer is
 * no more than NEAR_LEAGUE levels under it. */
export const NEAR_WAKE = 1.5;
export const NEAR_LEAGUE = 5;
/** Monsters 7, drag: the first whirl into a fight, and the time between whirls (seconds). */
export const DRAG_FIRST = 2;
export const DRAG_CD = 8;
/** Churning the whirl (seconds): the pull runs all through it, then the jaws snap. */
export const DRAG_WIND = 1.5;
/** The whirl's pull toward its jaws (tiles/s): a walk out beats it, standing still does not. */
export const DRAG_PULL = 1.4;
export const DRAG_MUL = 1.6;
/** It churns only for a quarry this close (tiles). */
export const DRAG_RANGE = 2.6;
/** The whirl's reach, and its jaws' (tiles). */
export const dragRadius = (m: Monster) => 2.4 + 0.5 * m.size;
export const jawRadius = (m: Monster) => 0.85 + 0.3 * m.size;
/** Monsters 7, smoke: the first breath into a fight, and the time between breaths (seconds). */
export const SMOKE_FIRST = 1.5;
export const SMOKE_CD = 9;
/** Drawing the breath (seconds): a ring marks the bank to come. */
export const SMOKE_WIND = 1;
/** A bank's life, its choke (share of a blow) every SMOKE_TICK, and blows on its maker standing in it. */
export const SMOKE_LIFE = 6;
export const SMOKE_TICK = 0.6;
export const SMOKE_MUL = 0.22;
export const SMOKE_SHROUD = 0.5;
/** It belches only with its quarry this close (tiles). */
export const SMOKE_RANGE = 3;
/** A bank's radius (tiles). */
export const smokeRadius = (m: Monster) => 1.5 + 0.4 * m.size;
/** How far past a bank's edge a fighter who noticed it waits while its maker still sulks inside (tiles). */
export const SMOKE_CLEAR = 1.6;
/** Monsters 7, split: the share of health it cracks at; its halves' share of its health, blow, xp and gold, and size. */
export const SPLIT_WARN = 0.4;
export const SPLIT_HP = 0.32;
export const SPLIT_DMG = 0.55;
export const SPLIT_REWARD = 0.3;
export const SPLIT_SIZE = 0.62;
/** A half forming (seconds: it neither moves nor strikes), and melting away with nobody to fight. */
export const SPLIT_FORM = 0.8;
export const SPLIT_MELT = 6;
/** A half's gear roll, against a whole kill's. */
export const SPLIT_GEAR = 0.25;
/** Share of the marks and embers an adventurer notices in time (they step out); the rest catch them. */
export const SIDESTEP_WITS = 0.75;
// Realm 2.0: charge and rally (map2 §2.12)
/** Its first charge comes this soon into a fight (from where it stands: a ram opens with one), the next CHARGE_CD on. */
export const CHARGE_FIRST = 0.5;
export const CHARGE_CD = 7;
/** Closer than this to its quarry, it backs up for a run (at most CHARGE_BACK seconds) before it paws. */
export const CHARGE_ROOM = 2.2;
export const CHARGE_BACK = 0.8;
/** It charges a quarry within this many tiles. */
export const CHARGE_RANGE = 7;
/** Pawing the ground while its line shows (seconds): the time to step aside. */
export const CHARGE_WIND = 1.5;
/** Running the line (tiles/s). */
export const CHARGE_SPEED = 8;
/** The line runs this far past its quarry's spot, and never longer than CHARGE_LEN in all (tiles). */
export const CHARGE_PAST = 3;
export const CHARGE_LEN = 10;
export const CHARGE_MUL = 1.7;
/** Stunned this long after running into something solid. */
export const CHARGE_STUN = 2;
/** Pulling up at the end of a line that ends in the open (no swing). */
export const CHARGE_REST = 0.6;
/** Every CHARGE_FAST_EVERY-th charge of a fight runs this much faster (the same pawing: just as fair). */
export const CHARGE_FAST_EVERY = 3;
export const CHARGE_FAST = 1.15;
/** It calls under this share of its health (once a fight). */
export const RALLY_AT = 0.5;
/** After a broken call it tries once more under this share (RALLY_TRIES calls a fight at most). */
export const RALLY_RETRY_AT = 0.25;
export const RALLY_TRIES = 2;
/** The call breaks once the blows it takes while calling add up to this share of its health (one big blow, or several). */
export const RALLY_BREAK = 0.06;
export const RALLY_WIND = 1.5;
/** How many answer the call, how far off they come from (tiles), and their level against the caller's. */
export const RALLY_N = 2;
export const RALLY_DIST = 3;
export const RALLY_LEVEL = -3;
/** The first part of the call, spent backing off from its quarry. */
export const RALLY_BACK = 0.4;
/** Reeling after a blow broke its call (no swing). */
export const RALLY_STAGGER = 1;
/** A kin that answered slips away this long after nobody is left to fight. */
export const RALLY_MELT = 8;
// Realm 2.0, land C: volley and surge (map2 §2.12)
/** Its first volley comes this soon into a fight, the next VOLLEY_CD on, with its quarry within VOLLEY_RANGE. */
export const VOLLEY_FIRST = 1.2;
export const VOLLEY_CD = 6;
export const VOLLEY_RANGE = 3.4;
/** Curled up while its spokes light (seconds): the time to find a gap. */
export const VOLLEY_WIND = 1.2;
/** Its spokes: how many, how long (tiles), how wide (to either side of the middle), how fast the spines fly. */
export const SPINE_N = 4;
export const VOLLEY_LEN = 3.6;
export const SPINE_HALF = 0.3;
export const SPINE_SPEED = 12;
export const SPINE_MUL = 1.3;
/** Every VOLLEY_ECHO_EVERY-th volley a second set, turned into the gaps, looses this long after the first. */
export const VOLLEY_ECHO_EVERY = 3;
export const VOLLEY_ECHO = 0.8;
/** Uncurling after a volley (no swing). */
export const VOLLEY_REST = 0.5;
/** Its first wave comes this soon into a fight (it lets you close in first), the next SURGE_CD on, within SURGE_RANGE. */
export const SURGE_FIRST = 3;
export const SURGE_CD = 10;
export const SURGE_RANGE = 6;
/** Drumming while the band lights (seconds): the time to reach the lee or the side. */
export const SURGE_WIND = 1.6;
/** The wave rolls at this speed (tiles/s), from SURGE_BACK before its maker to SURGE_PAST beyond, SURGE_HALF wide each side. */
export const SURGE_SPEED = 7;
export const SURGE_BACK = 5.5;
export const SURGE_PAST = 3.5;
export const SURGE_HALF = 3.5;
/** How far (tiles) from its maker a wave minds who it has come past (nobody farther gets into the band while it rolls). */
const SURGE_NEAR = 16;
/** The dry lee behind its maker: this deep (tiles), and surgeLee to either side (its shell's breadth). */
export const SURGE_LEE_LEN = 3;
export const surgeLee = (m: Monster) => 0.45 + 0.4 * m.size;
export const SURGE_MUL = 1.5;
/** The first wave of a fight is gentler (a lesson before the full blow). */
export const SURGE_FIRST_MUL = 1.3;
/** Every SURGE_WASH_EVERY-th wave washes back the other way, SURGE_WASH_GAP after the first is spent. */
export const SURGE_WASH_EVERY = 3;
export const SURGE_WASH_GAP = 0.6;
/** Settling after its waves (no swing). */
export const SURGE_REST = 0.5;
// Realm 2.0, land E: sweep and thorns (map2 §2.12)
/** Its first sweep comes this soon into a fight, the next SWEEP_CD on, with its quarry within SWEEP_RANGE. */
export const SWEEP_FIRST = 1.5;
export const SWEEP_CD = 5;
export const SWEEP_RANGE = 2.6;
/** Head down while its arc lights (seconds): the time to get behind it. */
export const SWEEP_WIND = 1;
/** The arc: this wide in all (radians, 120°), sweepRadius deep. */
export const SWEEP_ARC = (Math.PI * 2) / 3;
export const sweepRadius = (m: Monster) => 1.6 + 0.6 * m.size;
export const SWEEP_MUL = 1.4;
/** The swept arc stays shown this long after the sweep; then it raises its head (no swing). */
export const SWEEP_SHOW = 0.3;
export const SWEEP_REST = 0.4;
/**
 * Every this many sweeps a fight, a wide one: SWEEP_WIDE_ARC wide (radians, 200°: the flanks are in it, only the
 * 160° behind is safe), SWEEP_WIDE_REACH deeper, its head down SWEEP_WIDE_WIND (a little longer: further to go).
 */
export const SWEEP_WIDE_EVERY = 3;
export const SWEEP_WIDE_ARC = (Math.PI * 10) / 9;
export const SWEEP_WIDE_REACH = 0.5;
export const SWEEP_WIDE_WIND = 1.25;
/** Its first bristling comes this soon into a fight, the next THORN_CD after its coat falls. */
export const THORN_FIRST = 2.5;
export const THORN_CD = 7;
/** Bristling (seconds, a flash: the time to step off), then its coat stays up THORN_COAT. */
export const THORN_WIND = 1;
export const THORN_COAT = 3;
/** A blow from within this far (tiles) is a close one and gets pricked, for THORN_MUL of its blow, once per THORN_GAP. */
export const THORN_REACH = 2.2;
export const THORN_MUL = 0.6;
export const THORN_GAP = 0.35;
/**
 * Every this many coats a fight, the coat bursts as it falls: everyone within THORN_BURST_R (tiles) is struck once for
 * THORN_BURST_MUL of a blow; its ring fills over the coat's last THORN_BURST_WIND (it shows faint from the bristling).
 */
export const THORN_BURST_EVERY = 3;
/** The same with two or more of a company on it (docs/design/realm-parties.md §2.6). */
export const THORN_BURST_COMPANY = 2;
export const THORN_BURST_R = 3.4;
export const THORN_BURST_WIND = 1;
export const THORN_BURST_MUL = 0.8;
// Realm 2.0, land B: shellup (map2 §2.12)
/** This share of its health lost (outside its shell) shuts its shell for SHELL_TIME seconds, blows dealing SHELL_MUL. */
export const SHELL_LOSS = 0.22;
/** Its shell creaks (the warning) at this much of SHELL_LOSS. */
export const SHELL_CREAK = 0.6;
export const SHELL_TIME = 3;
export const SHELL_MUL = 0.2;
/** Every this many shuttings a fight it opens with a snap: everyone within SNAP_R struck once, SNAP_MUL of a blow. */
export const SNAP_EVERY = 3;
export const SNAP_R = 1.9;
/** The snap's ring fills over the shell's last SNAP_WIND seconds (it shows faint from the shutting). */
export const SNAP_WIND = 1;
export const SNAP_MUL = 1.5;
/**
 * Land B: lunge. LUNGE_FIRST into a fight and every LUNGE_CD after, it sinks (unseen, unstruck) while ripples ring its
 * quarry's spot for LUNGE_WIND, then bursts up there (or, its quarry dead, gone or safe by then, just surfaces), striking everyone within lungeRadius once: the first lunge of a
 * fight LUNGE_FIRST_MUL of a blow, the rest LUNGE_MUL; every LUNGE_WIDE_EVERY-th rings LUNGE_WIDE_R wide.
 */
export const LUNGE_FIRST = 2;
export const LUNGE_CD = 6;
export const LUNGE_WIND = 1.5;
export const LUNGE_R = 1.4;
export const LUNGE_WIDE_EVERY = 3;
export const LUNGE_WIDE_R = 2.3;
export const LUNGE_FIRST_MUL = 1.1;
export const LUNGE_MUL = 1.5;
export const lungeRadius = (m: Monster) => (m.lungeWide ? LUNGE_WIDE_R : LUNGE_R);
/** Land D: dust (see above). Its drift is slower than any walk; standing still leaves its quarry in the ring. */
export const DUST_FIRST = 1.8;
export const DUST_CD = 7;
export const DUST_RANGE = 2.6;
export const DUST_WIND = 1.4;
export const DUST_DRIFT = 0.9;
export const DUST_R = 3.3;
export const DUST_LIGHT = 1;
export const DUST_MUL = 0.6;
export const DUST_SLOW = 0.5;
export const DUST_TIME = 3;
/** Land D: thrum. */
export const THRUM_FIRST = 3;
export const THRUM_CD = 8;
export const THRUM_RANGE = 4;
export const THRUM_WIND = 2;
export const THRUM_R = 5;
export const THRUM_SPEED = 6;
export const THRUM_MUL = 1.5;
export const THRUM_FIRST_MUL = 1.2;
export const THRUM_THROW = 2;
export const THRUM_TWICE_EVERY = 3;
export const THRUM_GAP = 1.2;
export const THRUM_REST = 0.5;
/** Land G: ringfire (a smaller circle, RING_R_TIGHT, where the wide one does not fit). */
export const RING_FIRST = 2;
export const RING_CD = 8;
export const RING_RANGE = 5;
export const RING_WIND = 0.6;
export const RING_RUN = 1.6;
export const RING_R = 2.6;
export const RING_R_TIGHT = 2;
/** It scrambles over this many trunks and rocks on its way round (of 24 spots; never a wall or water). */
export const RING_OVER = 6;
export const RING_MUL = 1.6;
export const RING_FIRST_MUL = 1.2;
export const RING_TRIP = 0.75;
export const RING_FALL = 2;
/** Land G: banner. */
export const BANNER_FIRST = 2.5;
export const BANNER_CD = 7;
export const BANNER_WIND = 1;
export const BANNER_BACK = 2.5;
export const BANNER_LIFE = 14;
export const BANNER_R = 5;
export const BANNER_GUARD = 0.5;
export const BANNER_FOOT = 1.1;
export const BANNER_TEAR = 1.4;
export const BANNER_REEL = 2;
/** A monster gives up its quarry this far from home (Game.updateMonsters); a leap never lands past it. */
const LEASH = 13;

/** Underground right now (cannot be struck or picked as a target). */
export const burrowed = (m: Monster) => m.burrowUntil !== undefined || m.dennedUntil !== undefined;

/** Is this shield-bearer's guard up against a blow from `src` (its front, guard not open)? */
export function guarding(g: Game, m: Monster, src?: Ref): boolean {
  if (m.def.behavior !== 'shield' || !m.target || g.now < (m.guardOpenUntil ?? 0)) return false;
  const p = src === undefined || src === m.target ? null : g.posOf(src);
  if (!p) return true; // its own quarry: it turns to face it
  const t = g.posOf(m.target);
  const front = t ? Math.sign(t.x - m.x) || m.face || 1 : m.face || 1;
  const dx = p.x - m.x;
  return Math.abs(dx) < 0.3 || Math.sign(dx) === front;
}

/** Multiplier on a blow from `src` (hook from Game.hitMonster, before armour). 0 = the blow cannot land. */
export function behaviorTakenMul(g: Game, m: Monster, src: Ref): number {
  if (burrowed(m) || aloft(m)) return 0;
  if (m.def.wild) return wildTaken(g, m);
  if (shellShut(g.now, m)) {
    if (g.now >= (m.guardFxAt ?? 0)) {
      m.guardFxAt = g.now + 0.7;
      g.floatSeen(m.x, m.y - 1.1 * m.size, 'glances off the shell', '#d8e0b0', false, true);
    }
    return SHELL_MUL;
  }
  if (winded(g, m)) return WINDED_MUL;
  if (underBanner(g, m)) {
    if (g.now >= (m.guardFxAt ?? 0)) {
      m.guardFxAt = g.now + 1.2;
      g.floatSeen(m.x, m.y - 1.1 * m.size, 'the banner holds', '#ff9a7a', false, true);
    }
    return BANNER_GUARD;
  }
  if (shrouded(g, m)) {
    // lost in its own smoke (Monsters 7): the blow finds it only half the time
    if (g.now >= (m.guardFxAt ?? 0)) {
      m.guardFxAt = g.now + 1.2;
      g.floatSeen(m.x, m.y - 1.1 * m.size, 'lost in the smoke', '#c8c0b8', false, true);
    }
    return SMOKE_SHROUD;
  }
  if (guarding(g, m, src)) {
    if (g.now >= (m.guardFxAt ?? 0)) {
      m.guardFxAt = g.now + 0.7;
      const p = g.posOf(src);
      g.addFx('guard', m.x, m.y, p && p.x < m.x ? 'L' : 'R');
    }
    return GUARD_MUL;
  }
  return 1;
}

/** Hook from Game.updateMonsters right after the monster swings. */
export function behaviorOnAttack(g: Game, m: Monster) {
  if (m.def.behavior === 'shield') m.guardOpenUntil = g.now + GUARD_OPEN;
  else if (m.def.behavior === 'scorch' && m.dartAt !== undefined && g.now >= m.dartAt) startDart(g, m);
}

/** The most wounded kin a mender would tend (in a fight, under MEND_AT, within MEND_RANGE), or null. */
export function mendTarget(g: Game, m: Monster): Monster | null {
  let best: Monster | null = null;
  let bf = MEND_AT;
  for (const o of g.monsters) {
    if (o === m || o.dead || o.boss || o.worldBoss || !o.target || burrowed(o)) continue;
    if (dist(o.x, o.y, m.x, m.y) > MEND_RANGE) continue;
    const f = o.hp / o.maxHp;
    if (f < bf) {
      bf = f;
      best = o;
    }
  }
  return best;
}

function mendTick(g: Game, m: Monster): boolean {
  if (m.mendCast !== undefined) {
    if (g.now < m.mendCast) return true; // channelling: stands still
    m.mendCast = undefined;
    m.mendAt = g.now + MEND_EVERY;
    const o = mendTarget(g, m);
    if (o) {
      const heal = Math.min(o.maxHp - o.hp, o.maxHp * MEND_PCT);
      if (heal > 0 && Number.isFinite(heal)) {
        o.hp += heal;
        m.mends = (m.mends ?? 0) + 1;
        g.addFx('heal', o.x, o.y);
        g.floatSeen(o.x, o.y - 0.9 * o.size, '+' + Math.round(heal), '#8fe08a', false, true);
      }
    }
    return false;
  }
  if (!m.target || (m.mends ?? 0) >= MEND_MAX || g.now < (m.mendAt ?? 0)) return false;
  if (!mendTarget(g, m)) {
    m.mendAt = g.now + 0.5;
    return false;
  }
  m.mendCast = g.now + MEND_CAST;
  g.addFx('mendcast', m.x, m.y);
  g.floatSeen(m.x, m.y - 1, 'mending…', '#8fe08a', false, true);
  return true;
}

function dive(g: Game, m: Monster) {
  m.burrowUntil = g.now + BURROW_TIME;
  m.flash = 0;
  g.addFx('dig', m.x, m.y);
  g.floatSeen(m.x, m.y - 1, 'burrows!', '#d9b27a', false, true);
}

/** Come up out of the ground; with a quarry in reach, the first swing comes at once and hits harder. */
export function surface(g: Game, m: Monster) {
  if (!burrowed(m)) return;
  m.burrowUntil = undefined;
  m.burrowAt = g.now + BURROW_CD;
  g.addFx('dig', m.x, m.y);
  if (m.target) {
    m.atkTimer = 0;
    m.ambushHit = true;
    g.floatSeen(m.x, m.y - 1, 'Erupts!', '#ff9a4a', true);
  }
}

function burrowTick(g: Game, m: Monster, dt: number): boolean {
  const t = m.target ? g.posOf(m.target) : null;
  if (burrowed(m)) {
    if (!t || g.now >= m.burrowUntil!) {
      surface(g, m);
      return false;
    }
    const d = dist(m.x, m.y, t.x, t.y);
    const reach = 0.8 + m.size * 0.35;
    if (d <= reach) {
      surface(g, m);
      return false;
    }
    const sp = Math.min(d - reach * 0.8, m.def.speed * BURROW_SPEED * dt);
    g.moveEntity(m, ((t.x - m.x) / d) * sp, ((t.y - m.y) / d) * sp);
    m.face = Math.sign(t.x - m.x) || m.face;
    return true;
  }
  if (!t || g.now < (m.burrowAt ?? 0)) return false;
  const hurt = !m.dug && m.hp < m.maxHp * BURROW_HURT;
  if (hurt || dist(m.x, m.y, t.x, t.y) > BURROW_RANGE) {
    if (hurt) m.dug = true;
    dive(g, m);
    return true;
  }
  return false;
}

/** Fresh spawn: ambushers start hidden, snagroots asleep (a stump like any other). */
export function initBehavior(m: Monster) {
  if (m.def.behavior === 'ambush' || m.def.behavior === 'root') m.lurk = true;
}

/** Hook from Game.hitMonster (after the target is set). `fresh` = this blow started the fight. */
export function behaviorOnHit(g: Game, m: Monster, src: Ref, fresh: boolean, dealt = 0) {
  if (m.lurk) {
    if (m.def.behavior === 'root') wake(g, m);
    else {
      m.lurk = false;
      g.floatSeen(m.x, m.y - 1, 'Revealed!', '#c8e0ff', false, true);
    }
  }
  if (fresh && m.def.behavior === 'pack') callPack(g, m, src);
  if (m.mendCast !== undefined) {
    m.mendCast = undefined;
    m.mendAt = g.now + MEND_EVERY / 2;
    g.floatSeen(m.x, m.y - 1, 'interrupted!', '#ffd27a', false, true);
  }
  if (m.def.regional) scaleForCompany(g, m);
  if (m.def.wild) wildHit(g, m, src, fresh);
  if (m.def.behavior === 'thorns') prick(g, m, src);
  if (m.def.behavior === 'shellup') shellCount(g, m, dealt);
  if (m.rallyOff !== undefined) {
    // the call holds against chip blows: it breaks once what it takes while calling adds up to RALLY_BREAK
    m.rallyHurt = (m.rallyHurt ?? 0) + (Number.isFinite(dealt) ? Math.max(0, dealt) : 0);
    if (callBreak(m) >= 1) breakCall(g, m);
  }
}

/** Kin within earshot answer the call (same kind, or the same camp). Returns how many came. */
export function callPack(g: Game, m: Monster, src: Ref): number {
  let n = 0;
  for (const o of g.monsters) {
    if (n >= PACK_MAX) break;
    if (o === m || o.dead || o.boss || o.target) continue;
    if (o.def.id !== m.def.id && (m.camp === undefined || o.camp !== m.camp)) continue;
    if (dist(o.x, o.y, m.x, m.y) > PACK_RANGE) continue;
    o.target = src;
    o.lurk = false;
    g.floatSeen(o.x, o.y - 0.9 * o.size, '!', '#ffcc66');
    n++;
  }
  if (n) g.addFx('howl', m.x, m.y);
  return n;
}

/** The ambusher's opening blow multiplier (spent once). Hook from Game.updateMonsters. */
export function ambushMul(m: Monster): number {
  if (!m.ambushHit) return 1;
  m.ambushHit = false;
  return m.def.behavior === 'burrow' ? BURROW_MUL : AMBUSH_MUL;
}

/** Spring the ambush on `ref`. */
export function springAmbush(g: Game, m: Monster, ref: Ref) {
  m.lurk = false;
  m.target = ref;
  m.atkTimer = 0;
  m.ambushHit = true;
  g.floatSeen(m.x, m.y - 1, 'Ambush!', '#ff7a3d', true);
}

/**
 * Per-frame hook from Game.updateMonsters, before the ordinary chase/attack/wander. Returns true when the behaviour
 * owned the monster's frame (hiding or fleeing). S3.2: a monster that springs or wakes on someone picks among every
 * player with `g.quarry` (the nearest it may engage).
 */
export function behaviorTick(g: Game, m: Monster, dt: number): boolean {
  const b = m.def.behavior;
  if (m.summoned && summonTick(g, m)) return true;
  if (m.def.wild) return wildTick(g, m, dt);
  // (what these two do comes with a blow, given or taken: nothing to tick, and most of a realm's beasts are of a pack)
  if (b === 'pack' || b === 'shield') return false;
  if (b === 'charge') return chargeTick(g, m, dt);
  if (b === 'rally') return rallyTick(g, m, dt);
  if (b === 'volley') return volleyTick(g, m);
  if (b === 'surge') return surgeTick(g, m);
  if (b === 'sweep') return sweepTick(g, m);
  if (b === 'thorns') return thornTick(g, m);
  if (b === 'shellup') return shellTick(g, m);
  if (b === 'lunge') return lungeTick(g, m);
  if (b === 'dust') return dustTick(g, m, dt);
  if (b === 'thrum') return thrumTick(g, m);
  if (b === 'ringfire') return ringTick(g, m, dt);
  if (b === 'banner') return bannerTick(g, m, dt);
  if (b === 'drag') return dragTick(g, m, dt);
  if (b === 'smoke') return smokeTick(g, m);
  if (b === 'split') return splitTick(g, m);
  if (b === 'swoop') return swoopTick(g, m, dt);
  if (b === 'web') return webTick(g, m);
  if (b === 'root') return rootTick(g, m, dt);
  if (b === 'leap') return leapTick(g, m);
  if (b === 'hurl') return hurlTick(g, m);
  if (b === 'scorch') return scorchTick(g, m, dt);
  if (b === 'mend') return mendTick(g, m);
  if (b === 'burrow') return burrowTick(g, m, dt);
  if (b === 'ambush') {
    if (m.lurk) {
      const q = g.quarry(m, AMBUSH_RANGE);
      if (q) {
        springAmbush(g, m, q.ref);
        return false;
      }
      if (m.hp < m.maxHp) m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.05 * dt);
      return true;
    }
    // back home and idle: lie low again
    if (!m.target && dist(m.x, m.y, m.homeX, m.homeY) < 1.2 && m.hp >= m.maxHp) {
      m.lurk = true;
      m.ambushHit = false;
    }
    return false;
  }
  if (b === 'skittish') {
    if (m.fleeUntil !== undefined) {
      if (g.now < m.fleeUntil) {
        const t = m.target ? g.posOf(m.target) : null;
        if (t) {
          const d = dist(m.x, m.y, t.x, t.y) || 1;
          const sp = m.def.speed * dt;
          g.moveEntity(m, ((m.x - t.x) / d) * sp, ((m.y - t.y) / d) * sp);
          m.face = Math.sign(m.x - t.x) || m.face;
        }
        return true;
      }
      m.fleeUntil = undefined;
      m.hp = Math.min(m.maxHp, m.hp + m.maxHp * FLEE_MEND);
      m.atkTimer = Math.max(m.atkTimer, 0.6);
      g.floatSeen(m.x, m.y - 1, 'mended', '#8fe08a', false, true);
      return false;
    }
    if (m.target && !m.fled && m.hp > 0 && m.hp < m.maxHp * FLEE_AT) {
      m.fled = true;
      m.fleeUntil = g.now + FLEE_TIME;
      g.floatSeen(m.x, m.y - 1, 'flees!', '#ffe08a');
      return true;
    }
  }
  return false;
}

// ------------------------------------------------------------------ Monsters 5.0: hazards on the ground
/** Monsters with a mark or embers on the ground, per world (the Hollow Stair's floors have their own). */
const HAZARDS = new WeakMap<object, Set<Monster>>();
const NONE: readonly Monster[] = [];
let listed: { world: object; now: number; list: Monster[] } | null = null;

export function markHazard(g: Game, m: Monster) {
  let s = HAZARDS.get(g.world);
  if (!s) HAZARDS.set(g.world, (s = new Set()));
  if (s.has(m)) return;
  s.add(m);
  listed = null;
}

const hasHazard = (m: Monster) =>
  !m.dead &&
  (m.leapOff !== undefined || !!m.embers?.length || m.hurl !== undefined || m.swoopOff !== undefined || m.webOff !== undefined || !!m.webs?.length || m.rootOff !== undefined || m.rootHeld !== undefined || m.dragOff !== undefined || m.smokeOff !== undefined || m.smoke !== undefined || m.charge !== undefined || m.rallyOff !== undefined || m.volley !== undefined || m.surge !== undefined || m.sweep !== undefined || m.thornOff !== undefined || m.thornUntil !== undefined || m.shellUntil !== undefined || m.lungeOff !== undefined || m.dustOff !== undefined || m.dusted !== undefined || m.thrum !== undefined || m.ring !== undefined || m.banner !== undefined || m.stompOff !== undefined || m.chain !== undefined);

/**
 * The monsters of the current world with a leap or swoop mark, a boulder lane, embers, a web (or one on its way), a
 * ring of roots or someone held in their roots, a whirl of silt, a breath or a bank of smoke (cached for the moment).
 */
export function hazardMonsters(g: Game): readonly Monster[] {
  const s = HAZARDS.get(g.world);
  if (!s || !s.size) return NONE;
  if (listed && listed.world === g.world && listed.now === g.now) return listed.list;
  const list: Monster[] = [];
  for (const m of s) {
    if (hasHazard(m)) list.push(m);
    else s.delete(m);
  }
  listed = { world: g.world, now: g.now, list };
  return list;
}

/** The front of whatever rolls (a boulder, a charger, spines, a wave, a pulse) brought up to `now`, by the law it is judged by. */
function rollOn(now: number, m: Monster) {
  const lane = (L: Lane, speed: number) => {
    if (now >= L.off) L.at = Math.max(L.at, Math.min(L.len, (now - L.off) * speed));
  };
  if (m.hurl) {
    lane(m.hurl, HURL_SPEED);
    if (m.hurl.twin) lane(m.hurl.twin, HURL_SPEED);
  }
  if (m.charge) lane(m.charge, CHARGE_SPEED * (m.charge.fast ? CHARGE_FAST : 1));
  if (m.chain) lane(m.chain, CHAIN_SPEED);
  if (m.volley) {
    for (const L of m.volley.spokes) lane(L, SPINE_SPEED);
    if (m.volley.echo) for (const L of m.volley.echo) lane(L, SPINE_SPEED);
  }
  const W = m.surge;
  if (W && now >= W.off) W.at = Math.max(W.at, Math.min(W.to, W.from + (now - W.off) * SURGE_SPEED));
  const P = m.thrum;
  if (P && now >= P.off) P.at = Math.max(P.at, Math.min(THRUM_R, (now - P.off) * THRUM_SPEED));
}

/**
 * A page of the shared realm (net/realmview.ts), each step: no behaviour ticks there to mark anything, so its marks are
 * read off the monsters the server told it of (`list`: all of them, so one that died or left takes its marks along).
 */
export function mirrorHazards(g: Game, list: readonly Monster[]) {
  let s = HAZARDS.get(g.world);
  if (!s) HAZARDS.set(g.world, (s = new Set()));
  s.clear();
  listed = null;
  for (const m of list) {
    if (!hasHazard(m)) continue;
    s.add(m);
    rollOn(g.now, m);
  }
}

/**
 * Everyone who could be standing in harm's way at (x, y) per `test`: every player (join order), then the companions
 * below or the online adventurers up top. Collected first: a blow may end the delve or someone's life.
 */
export function victims(g: Game, test: (x: number, y: number) => boolean): Ref[] {
  const out: Ref[] = [];
  const list = g.roster;
  for (let i = 0; i < list.length; i++) {
    const c = charOf(g, list[i]);
    if (test(c.x, c.y)) out.push(list[i].ref);
  }
  const run = g.delve;
  if (run && g.world === run.floor.world) {
    for (const al of run.allies ?? []) if (!al.down && test(al.x, al.y)) out.push(al.id);
    return out;
  }
  for (const a of g.sim.agents) if (a.online && a.hp > 0 && test(a.x, a.y)) out.push(a.id);
  return out;
}

// ---- leap
/** The radius of a leaper's mark (tiles). */
export const leapRadius = (m: Monster) => 0.9 + 0.35 * m.size;
/** Crouched over its mark or in the air. */
export const leaping = (m: Monster) => m.leapOff !== undefined;
/** Catching its breath after a leap that hit nobody. */
export const winded = (g: Game, m: Monster) => g.now < (m.windedUntil ?? 0);
/** Taken up by a move of its own after its wind-up (in the air, on its line, its wave rolling, its shell shut), or spent by it: it strikes no plain blow. */
export const midMove = (g: Game, m: Monster): boolean =>
  !!(m.leapOff ?? m.skyAt ?? m.dragOff ?? m.charge ?? m.volley ?? m.surge ?? m.sweep ?? m.chain) || winded(g, m) || sprawling(g.now, m) || g.now < (m.shellUntil ?? 0) || g.now < (m.lungeOff ?? 0) || (!!m.hurl && g.now < m.hurl.off + HURL_REST);

/** Is (x, y) inside a leap's mark right now? */
export function inLeapMark(g: Game, x: number, y: number): boolean {
  for (const m of hazardMonsters(g)) if (m.leapX !== undefined && dist(x, y, m.leapX, m.leapY!) <= leapRadius(m)) return true;
  return false;
}

/** How far through its crouch a leaper is (0 just marked .. 1 takes off), or -1 when not crouching. */
export function leapWindup(now: number, m: Monster): number {
  if (m.leapOff === undefined || now >= m.leapOff) return -1;
  return Math.max(0, Math.min(1, 1 - (m.leapOff - now) / LEAP_WIND));
}

/** How high a leaper is (tiles) `now`: an arc over its flight, 0 on the ground. */
export function leapHeight(now: number, m: Monster): number {
  if (m.leapOff === undefined || now < m.leapOff) return 0;
  const u = Math.min(1, (now - m.leapOff) / LEAP_AIR);
  return 4 * u * (1 - u) * LEAP_PEAK;
}

function leapTick(g: Game, m: Monster): boolean {
  const now = g.now;
  if (m.leapOff !== undefined) {
    if (now < m.leapOff) {
      // crouched, eyes on the mark: no swing, no step
      m.face = Math.sign(m.leapX! - m.x) || m.face;
      return true;
    }
    if (m.leapFromX === undefined) {
      m.leapFromX = m.x;
      m.leapFromY = m.y;
    }
    const u = (now - m.leapOff) / LEAP_AIR;
    if (u < 1) {
      m.x = m.leapFromX + (m.leapX! - m.leapFromX) * u;
      m.y = m.leapFromY! + (m.leapY! - m.leapFromY!) * u;
      return true;
    }
    land(g, m);
    return true;
  }
  if (winded(g, m)) return true;
  if (!m.target) {
    m.leapAt = undefined;
    return false;
  }
  if (m.leapAt === undefined) {
    m.leapAt = now + LEAP_FIRST;
    return false;
  }
  if (now < m.leapAt) return false;
  const t = g.posOf(m.target);
  if (!t || dist(m.x, m.y, t.x, t.y) > LEAP_MAX || dist(t.x, t.y, m.homeX, m.homeY) > LEASH - 1 || g.world.safeAt(t.x, t.y)) return false;
  if (!g.world.walkable(Math.floor(t.x), Math.floor(t.y))) return false;
  m.leapX = t.x;
  m.leapY = t.y;
  m.leapOff = now + LEAP_WIND;
  m.leapFromX = m.leapFromY = undefined;
  m.face = Math.sign(t.x - m.x) || m.face;
  markHazard(g, m);
  g.floatSeen(m.x, m.y - 0.9 * m.size, 'crouches…', '#ffb36a', false, true);
  return true;
}

/** Crash down on the mark: everyone in the ring is struck; nobody there and it is winded. */
function land(g: Game, m: Monster) {
  const side = Math.sign((m.leapFromX ?? m.x) - m.leapX!) || 1;
  m.x = m.leapX!;
  m.y = m.leapY!;
  m.leapOff = m.leapX = m.leapY = m.leapFromX = m.leapFromY = undefined;
  m.leapAt = g.now + LEAP_CD * (m.elite?.atkMul ?? 1);
  const r = leapRadius(m);
  const dmg = m.dmg * LEAP_MUL;
  const hit = victims(g, (x, y) => dist(x, y, m.x, m.y) <= r);
  g.addFx('slam', m.x, m.y, r.toFixed(2));
  for (const ref of hit) g.monsterStrike(m, ref, dmg);
  if (hit.length) {
    if (m.elite) eliteOnHit(m, dmg);
    m.atkTimer = Math.max(m.atkTimer, 0.6);
    // a place's own foe (the Peatmaw) slides off whoever it hit, back toward where it jumped from: never hidden under them
    if (m.place) for (const d of [side, -side]) if (g.world.walkable(Math.floor(m.x + d * 1.1), Math.floor(m.y))) { m.x += d * 1.1; break; }
  } else {
    m.windedUntil = g.now + WINDED_TIME;
    m.atkTimer = Math.max(m.atkTimer, WINDED_TIME);
    g.floatSeen(m.x, m.y - 0.9 * m.size, 'winded!', '#c8e0ff', false, true);
  }
}

// ---- scorch
/** Is this ember burning `now` (past its kindle, not yet out)? */
export const emberBurning = (now: number, e: Ember) => now - e.at >= EMBER_KINDLE && now - e.at < EMBER_LIFE;

/** Is (x, y) inside one of `m`'s burning embers? */
export function burningAt(now: number, m: Monster, x: number, y: number): boolean {
  for (const e of m.embers ?? []) if (emberBurning(now, e) && dist(x, y, e.x, e.y) <= EMBER_R) return true;
  return false;
}

function layEmber(g: Game, m: Monster) {
  m.emberX = m.x;
  m.emberY = m.y;
  if (g.world.safeAt(m.x, m.y)) return;
  const E = (m.embers ??= []);
  E.push({ x: m.x, y: m.y, at: g.now });
  if (E.length > EMBER_MAX) E.shift();
  markHazard(g, m);
}

/** On the move in a fight: an ember every EMBER_STEP. */
function trail(g: Game, m: Monster) {
  if (m.emberX === undefined) {
    m.emberX = m.x;
    m.emberY = m.y;
  } else if (dist(m.x, m.y, m.emberX, m.emberY!) >= EMBER_STEP) layEmber(g, m);
}

/** Embers die out; burning ones hurt whoever stands in them, every EMBER_TICK. */
function burn(g: Game, m: Monster) {
  const E = m.embers;
  if (!E || !E.length) return;
  const now = g.now;
  let n = 0;
  while (n < E.length && now - E[n].at >= EMBER_LIFE) n++;
  if (n) E.splice(0, n);
  if (!E.length) return;
  markHazard(g, m);
  // oldest first: if the oldest has not caught yet, none has
  if (now - E[0].at < EMBER_KINDLE || now < (m.burnAt ?? 0)) return;
  m.burnAt = now + EMBER_TICK;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of E) {
    if (e.x < x0) x0 = e.x;
    if (e.x > x1) x1 = e.x;
    if (e.y < y0) y0 = e.y;
    if (e.y > y1) y1 = e.y;
  }
  x0 -= EMBER_R;
  y0 -= EMBER_R;
  x1 += EMBER_R;
  y1 += EMBER_R;
  const hit = victims(g, (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1 && burningAt(now, m, x, y));
  const dmg = m.dmg * EMBER_MUL;
  for (const ref of hit) g.monsterStrike(m, ref, dmg, false);
}

/** Right after a swing: dash through the quarry to its far side (its own reach past it), a touch to one side. */
function startDart(g: Game, m: Monster) {
  m.dartAt = g.now + DART_CD * (m.elite?.atkMul ?? 1);
  const t = m.target ? g.posOf(m.target) : null;
  if (!t) return;
  let dx = t.x - m.x;
  let dy = t.y - m.y;
  let d = Math.hypot(dx, dy);
  if (d < 0.05) {
    dx = m.face || 1;
    dy = 0;
    d = 1;
  }
  const ux = dx / d;
  const uy = dy / d;
  const past = 0.9 + m.size * 0.35;
  const side = (m.id + Math.floor(g.now)) % 2 ? 1 : -1;
  for (const s of [side, -side, 0]) {
    const tx = t.x + ux * past - uy * DART_SIDE * s;
    const ty = t.y + uy * past + ux * DART_SIDE * s;
    if (!g.world.walkable(Math.floor(tx), Math.floor(ty)) || g.world.safeAt(tx, ty)) continue;
    m.dartX = tx;
    m.dartY = ty;
    m.dartUntil = g.now + DART_MAX;
    layEmber(g, m);
    return;
  }
}

/** Is it dashing through its quarry right now? */
export const darting = (m: Monster) => m.dartUntil !== undefined;

function scorchTick(g: Game, m: Monster, dt: number): boolean {
  burn(g, m);
  if (m.dartUntil !== undefined) {
    const dx = m.dartX! - m.x;
    const dy = m.dartY! - m.y;
    const d = Math.hypot(dx, dy);
    let done = g.now >= m.dartUntil || d < 0.05;
    if (!done) {
      const k = Math.min(1, (dartSpeed(m) * dt) / d);
      const ox = m.x;
      const oy = m.y;
      g.moveEntity(m, dx * k, dy * k);
      m.face = Math.sign(dx) || m.face;
      trail(g, m);
      done = k >= 1 || (m.x === ox && m.y === oy);
    }
    if (done) {
      m.dartUntil = m.dartX = m.dartY = undefined;
      m.atkTimer = Math.max(m.atkTimer, 0.5);
      const t = m.target ? g.posOf(m.target) : null;
      if (t) m.face = Math.sign(t.x - m.x) || m.face;
    }
    return true;
  }
  if (!m.target) {
    m.emberX = m.emberY = m.dartAt = undefined;
    return false;
  }
  if (m.dartAt === undefined) m.dartAt = g.now + DART_FIRST;
  trail(g, m);
  return false;
}

// ---- hurl
/** Heaving a boulder overhead, or its boulder still rolling down its lane. */
export const hurling = (m: Monster) => m.hurl !== undefined;

/** How far through its heave a hurler is (0 just lifted .. 1 it throws), or -1 when no boulder is overhead. */
export function heaveWindup(now: number, m: Monster): number {
  const L = m.hurl;
  if (!L || now >= L.off) return -1;
  return Math.max(0, Math.min(1, 1 - (L.off - now) / HURL_WIND));
}

/** Distance from (x, y) to the part of a lane still ahead of its boulder (Infinity once the boulder has passed). */
export function laneDist(L: Lane, x: number, y: number): number {
  const px = x - L.x0;
  const py = y - L.y0;
  const along = px * L.ux + py * L.uy;
  if (along < L.at - HURL_HALF || L.at >= L.len) return Infinity;
  const c = Math.max(L.at, Math.min(L.len, along));
  return Math.hypot(px - L.ux * c, py - L.uy * c);
}

/** A hurler's lanes: the one it aimed, and the fork of an elite's split boulder (Monsters 5.2). */
export const hurlLanes = (m: Monster): Lane[] => (m.hurl ? (m.hurl.twin ? [m.hurl, m.hurl.twin] : [m.hurl]) : []);

/** Is (x, y) in a boulder's lane, ahead of the boulder (within `pad` more of it)? */
export function inHurlLane(g: Game, x: number, y: number, pad = 0): boolean {
  for (const m of hazardMonsters(g)) for (const L of hurlLanes(m)) if (laneDist(L, x, y) <= HURL_HALF + pad) return true;
  return false;
}

/**
 * How far (tiles, in 0.25 steps up to `want`) a boulder rolls from (x0, y0) along (ux, uy) before it would leave the
 * open wilds: its middle into town, or any part of it (HURL_BODY to either side) into a wall, so it never grazes a
 * wall's corner on a narrow diagonal, nor slips between two walls that only touch at a corner (Monsters 5.2).
 */
export function laneReach(g: Game, x0: number, y0: number, ux: number, uy: number, want: number): number {
  const w = g.world;
  const free = (x: number, y: number) => w.walkable(Math.floor(x), Math.floor(y));
  const ox = -uy * HURL_BODY;
  const oy = ux * HURL_BODY;
  let len = 0;
  let px = Math.floor(x0);
  let py = Math.floor(y0);
  for (let k = 1; k * 0.25 <= want + 1e-9; k++) {
    const x = x0 + ux * k * 0.25;
    const y = y0 + uy * k * 0.25;
    if (!free(x, y) || w.safeAt(x, y) || !free(x + ox, y + oy) || !free(x - ox, y - oy)) break;
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    // a diagonal step from tile to tile: both tiles beside the corner it crosses must be open
    if (tx !== px && ty !== py && (!w.walkable(tx, py) || !w.walkable(px, ty))) break;
    px = tx;
    py = ty;
    len = k * 0.25;
  }
  return len;
}

/**
 * The lane a hurler at its spot would send a boulder down at a quarry standing at (tx, ty): from its feet, through
 * that spot and HURL_PAST beyond, cut short by a wall or the town. Null when the quarry stands behind a wall, the lane
 * is too short, or the quarry would have no room to step out of it to either side.
 */
export function aimLane(g: Game, m: Monster, tx: number, ty: number): Lane | null {
  const w = g.world;
  let dx = tx - m.x;
  let dy = ty - m.y;
  const d = Math.hypot(dx, dy);
  if (!Number.isFinite(d)) return null;
  if (d < 0.05) {
    dx = m.face || 1;
    dy = 0;
  }
  const n = Math.hypot(dx, dy);
  const ux = dx / n;
  const uy = dy / n;
  const want = Math.min(HURL_LEN, d + HURL_PAST);
  const len = laneReach(g, m.x, m.y, ux, uy, want);
  if (len < HURL_MIN || len < d - 0.3) return null;
  const side = HURL_HALF + 0.5;
  const open = (k: number) => w.walkable(Math.floor(tx - uy * side * k), Math.floor(ty + ux * side * k));
  if (!open(1) && !open(-1)) return null;
  return { x0: m.x, y0: m.y, ux, uy, len, off: g.now + HURL_WIND, at: 0, hit: [] };
}

/**
 * Monsters 5.2: an elite's boulder splits as it is thrown: a second lane forks HURL_SPLIT off `L` (same throw, same
 * blow, and whoever one half strikes the other spares). It forks to the side where the quarry at (tx, ty) has no room
 * to step out, so the open side stays open; with room on both, to either (the game's rng). None when walled in.
 */
export function splitLane(g: Game, L: Lane, tx: number, ty: number): Lane | null {
  const w = g.world;
  const side = HURL_HALF + 0.5;
  const open = (k: number) => w.walkable(Math.floor(tx - L.uy * side * k), Math.floor(ty + L.ux * side * k));
  const first = !open(1) ? 1 : !open(-1) ? -1 : g.r.chance(0.5) ? 1 : -1;
  const c = Math.cos(HURL_SPLIT);
  for (const s of [first, -first]) {
    const sn = Math.sin(HURL_SPLIT) * s;
    const ux = L.ux * c - L.uy * sn;
    const uy = L.uy * c + L.ux * sn;
    const len = laneReach(g, L.x0, L.y0, ux, uy, L.len);
    if (len >= HURL_MIN) return { x0: L.x0, y0: L.y0, ux, uy, len, off: L.off, at: 0, hit: L.hit };
  }
  return null;
}

function hurlTick(g: Game, m: Monster): boolean {
  const now = g.now;
  const L = m.hurl;
  if (L) {
    if (now < L.off) {
      // the boulder overhead, eyes down the lane: no step, no swing
      m.face = Math.sign(L.ux) || m.face;
      return true;
    }
    // (an elite's split boulder: both halves roll on, and the hurler is done when both have broken up)
    let struck = roll(g, m, L);
    if (L.twin) struck = roll(g, m, L.twin) || struck;
    if (struck && m.elite) eliteOnHit(m, m.dmg * HURL_MUL);
    if (L.at >= L.len && (!L.twin || L.twin.at >= L.twin.len)) {
      m.hurl = undefined;
      m.hurlAt = g.now + HURL_CD * (m.elite?.atkMul ?? 1);
    }
    return now < L.off + HURL_REST;
  }
  if (!m.target) {
    m.hurlAt = undefined;
    return false;
  }
  if (m.hurlAt === undefined) {
    m.hurlAt = now + HURL_FIRST;
    return false;
  }
  if (now < m.hurlAt) return false;
  const t = g.posOf(m.target);
  if (!t || dist(m.x, m.y, t.x, t.y) > HURL_RANGE || dist(t.x, t.y, m.homeX, m.homeY) > LEASH - 1 || g.world.safeAt(t.x, t.y)) return false;
  const lane = aimLane(g, m, t.x, t.y);
  if (!lane) {
    m.hurlAt = now + 1;
    return false;
  }
  if (m.elite) lane.twin = splitLane(g, lane, t.x, t.y) ?? undefined;
  m.hurl = lane;
  m.face = Math.sign(lane.ux) || m.face;
  m.atkTimer = Math.max(m.atkTimer, HURL_WIND + HURL_REST + 0.3);
  markHazard(g, m);
  g.floatSeen(m.x, m.y - 1.9 * m.size, 'heaves…', '#ffb36a', false, true);
  return true;
}

/** The boulder rolls on: whoever stands by the stretch it covered this frame is struck (once per throw). True if any. */
function roll(g: Game, m: Monster, L: Lane): boolean {
  const a0 = L.at;
  if (a0 >= L.len) return false;
  const a1 = Math.min(L.len, Math.max(a0, (g.now - L.off) * HURL_SPEED));
  L.at = a1;
  const ax = L.x0 + L.ux * a0;
  const ay = L.y0 + L.uy * a0;
  const bx = L.x0 + L.ux * a1;
  const by = L.y0 + L.uy * a1;
  const r = HURL_HALF;
  const x0 = Math.min(ax, bx) - r;
  const x1 = Math.max(ax, bx) + r;
  const y0 = Math.min(ay, by) - r;
  const y1 = Math.max(ay, by) + r;
  const seg = a1 - a0;
  const hit = victims(g, (x, y) => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false;
    const c = Math.max(0, Math.min(seg, (x - ax) * L.ux + (y - ay) * L.uy));
    return Math.hypot(x - ax - L.ux * c, y - ay - L.uy * c) <= r;
  });
  const dmg = m.dmg * HURL_MUL;
  let struck = false;
  for (const ref of hit) {
    if (L.hit.includes(ref)) continue;
    L.hit.push(ref);
    const p = g.posOf(ref);
    if (p) g.addFx('slam', p.x, p.y, '0.6');
    g.monsterStrike(m, ref, dmg);
    struck = true;
  }
  if (a1 >= L.len) g.addFx('crumble', bx, by, m.color + m.accent);
  return struck;
}

/** Its boulder breaks up where it is (overhead or on its way) and its lane is gone: hook for a hurler's death. */
export function dropBoulder(g: Game, m: Monster) {
  const L = m.hurl;
  if (!L) return;
  m.hurl = undefined;
  if (g.now < L.off) g.addFx('crumble', m.x, m.y, m.color + m.accent);
  else for (const q of [L, L.twin]) if (q && q.at < q.len) g.addFx('crumble', q.x0 + q.ux * q.at, q.y0 + q.uy * q.at, m.color + m.accent);
}

// ------------------------------------------------------------------ Monsters 6: the Greenwood's nesting kinds
/** How a nesting kind caught someone (Sim.caught turns it into a chat line). */
export type Catch = 'swoop' | 'web' | 'root' | 'drag' | 'smoke' | 'split';
const CAUGHT_TEXT: Record<Catch, [string, string]> = {
  swoop: ['Struck from above!', '#ffb36a'],
  web: ['Webbed!', '#e6e8d6'],
  root: ['Rooted!', '#c8a46a'],
  drag: ['Dragged in!', '#d8c46a'],
  smoke: ['Choking!', '#c8c0b8'],
  split: ['It splits!', '#bfe0ff'],
};
/** Tell the realm (an adventurer caught says so, now and then): hook for the nesting kinds' catches. */
export function caught(g: Game, ref: Ref, m: Monster, how: Catch) {
  const [t, c] = CAUGHT_TEXT[how];
  if (!floatOnPlayer(g, ref, t, c)) g.sim.caught?.(ref, m, how);
}

/** A big floater over the player playing as `ref` (not the acting one by default): false when `ref` is no player here. */
export function floatOnPlayer(g: Game, ref: Ref, text: string, color: string): boolean {
  const a = g.byRef.get(ref);
  if (!a) return false;
  const c = charOf(g, a);
  g.floatSeen(c.x, c.y - 1.3, text, color, true);
  return true;
}

// ---- swoop
/** In the air (taking wing, circling, marking or diving): no blow reaches it. */
export const aloft = (m: Monster) => m.skyAt !== undefined;

/** How far through its mark a swooper is (0 just marked .. 1 it dives), or -1 when it has none waiting. */
export function swoopWindup(now: number, m: Monster): number {
  if (m.swoopOff === undefined || now >= m.swoopOff) return -1;
  return Math.max(0, Math.min(1, 1 - (m.swoopOff - now) / SWOOP_WIND));
}

/** How high a swooper is `now` (tiles): rising as it takes wing, circling at SKY_H, falling along its dive; 0 on the ground. */
export function skyLift(now: number, m: Monster): number {
  if (m.skyAt === undefined) return 0;
  if (m.swoopOff !== undefined && now >= m.swoopOff) return SKY_H * Math.max(0, 1 - (now - m.swoopOff) / SWOOP_DIVE);
  const u = (now - m.skyAt) / SKY_RISE;
  return u >= 1 ? SKY_H : SKY_H * Math.max(0, u) * (2 - Math.max(0, u));
}

/** Everything off the ground `now` (tiles): a leaper's arc and a swooper's flight. */
export const airborne = (now: number, m: Monster) => leapHeight(now, m) + skyLift(now, m);

/** Is (x, y) inside a swooper's mark right now? */
export function inSwoopMark(g: Game, x: number, y: number): boolean {
  for (const m of hazardMonsters(g)) if (m.swoopOff !== undefined && m.swoopX !== undefined && dist(x, y, m.swoopX, m.swoopY!) <= swoopRadius(m)) return true;
  return false;
}

/** Fly straight at (tx, ty) over anything (it is in the air), never over the town or the stockade. */
function fly(g: Game, m: Monster, tx: number, ty: number, dt: number): boolean {
  const dx = tx - m.x;
  const dy = ty - m.y;
  const d = Math.hypot(dx, dy);
  if (!(d > 1e-6)) return true;
  const k = Math.min(1, (flySpeed(m) * dt) / d);
  const nx = m.x + dx * k;
  const ny = m.y + dy * k;
  if (g.world.safeAt(nx, ny)) return false;
  m.x = nx;
  m.y = ny;
  if (Math.abs(dx) > 0.05) m.face = Math.sign(dx);
  return k >= 1;
}

function swoopTick(g: Game, m: Monster, dt: number): boolean {
  const now = g.now;
  if (m.skyAt === undefined) {
    // on the ground: a beast like any other (it pecks), winded after a dive that found nobody
    if (winded(g, m)) return true;
    if (!m.target) {
      m.swoopAt = undefined;
      return false;
    }
    if (m.swoopAt === undefined) {
      m.swoopAt = now + SWOOP_FIRST;
      return false;
    }
    if (now < m.swoopAt) return false;
    const t = g.posOf(m.target);
    if (!t || dist(m.x, m.y, t.x, t.y) > SWOOP_MAX || dist(t.x, t.y, m.homeX, m.homeY) > LEASH - 1 || g.world.safeAt(t.x, t.y)) return false;
    m.skyAt = now;
    m.skyA = Math.atan2(m.y - t.y, m.x - t.x);
    m.swoopX = m.swoopY = m.swoopOff = m.swoopFromX = m.swoopFromY = undefined;
    g.floatSeen(m.x, m.y - 0.9 * m.size, 'takes wing!', '#e9d29a', false, true);
    return true;
  }
  if (m.swoopOff !== undefined) {
    if (now < m.swoopOff) {
      // hanging over its mark, eyes on it
      m.face = Math.sign(m.swoopX! - m.x) || m.face;
      return true;
    }
    if (m.swoopFromX === undefined) {
      m.swoopFromX = m.x;
      m.swoopFromY = m.y;
    }
    const u = (now - m.swoopOff) / SWOOP_DIVE;
    if (u < 1) {
      m.x = m.swoopFromX + (m.swoopX! - m.swoopFromX) * u;
      m.y = m.swoopFromY! + (m.swoopY! - m.swoopFromY!) * u;
      return true;
    }
    stoop(g, m);
    return true;
  }
  // circling its quarry, or flying home without one
  const t = m.target ? g.posOf(m.target) : null;
  if (t && (dist(t.x, t.y, m.homeX, m.homeY) > LEASH - 1 || g.world.safeAt(t.x, t.y))) {
    // out of its range or gone to safety: it gives up, mended, like any monster that loses its quarry
    m.target = null;
    if (m.scaledFor !== undefined) unscale(m);
    m.hp = m.maxHp;
    m.contrib.clear();
  } else if (!t) m.target = null;
  if (!m.target || !t) {
    if (fly(g, m, m.homeX, m.homeY, dt) || dist(m.x, m.y, m.homeX, m.homeY) < 0.2) {
      m.skyAt = m.skyA = undefined;
      m.swoopAt = undefined;
    }
    return true;
  }
  m.skyA = (m.skyA ?? 0) + CIRCLE_W * dt * (m.id % 2 ? 1 : -1);
  fly(g, m, t.x + Math.cos(m.skyA) * CIRCLE_R, t.y + Math.sin(m.skyA) * CIRCLE_R, dt);
  if (now - m.skyAt >= SKY_RISE + SWOOP_CIRCLE && g.world.walkable(Math.floor(t.x), Math.floor(t.y))) {
    m.swoopX = t.x;
    m.swoopY = t.y;
    m.swoopOff = now + SWOOP_WIND;
    m.swoopFromX = m.swoopFromY = undefined;
    m.face = Math.sign(t.x - m.x) || m.face;
    markHazard(g, m);
    g.floatSeen(m.x, m.y - 0.9 * m.size - SKY_H, 'screeches!', '#ffb36a', false, true);
  }
  return true;
}

/** The dive comes down on its mark: everyone in the ring is struck; nobody there and it is winded on the ground. */
function stoop(g: Game, m: Monster) {
  m.x = m.swoopX!;
  m.y = m.swoopY!;
  m.skyAt = m.skyA = m.swoopX = m.swoopY = m.swoopOff = m.swoopFromX = m.swoopFromY = undefined;
  const r = swoopRadius(m);
  const dmg = m.dmg * SWOOP_MUL;
  const hit = victims(g, (x, y) => dist(x, y, m.x, m.y) <= r);
  g.addFx('slam', m.x, m.y, r.toFixed(2));
  for (const ref of hit) {
    g.monsterStrike(m, ref, dmg);
    caught(g, ref, m, 'swoop');
  }
  const cd = SWOOP_CD * (m.elite?.atkMul ?? 1);
  if (hit.length) {
    if (m.elite) eliteOnHit(m, dmg);
    m.atkTimer = Math.max(m.atkTimer, 0.6);
    m.swoopAt = g.now + cd;
  } else {
    m.windedUntil = g.now + WINDED_TIME;
    m.atkTimer = Math.max(m.atkTimer, WINDED_TIME);
    m.swoopAt = g.now + WINDED_TIME + cd;
    g.floatSeen(m.x, m.y - 0.9 * m.size, 'grounded!', '#c8e0ff', false, true);
  }
}

// ---- web
/** Is this web still on the ground `now`? */
export const webLive = (now: number, w: Web) => now - w.at < WEB_LIFE;

/** How far through its rearing a weaver is (0 it rears .. 1 the glob lands), or -1 when no glob is on its way. */
export function webWindup(now: number, m: Monster): number {
  if (m.webOff === undefined || now >= m.webOff) return -1;
  return Math.max(0, Math.min(1, 1 - (m.webOff - now) / WEB_WIND));
}

/** Is (x, y) in one of `m`'s webs? */
export function inWebOf(now: number, m: Monster, x: number, y: number): boolean {
  for (const w of m.webs ?? []) if (webLive(now, w) && dist(x, y, w.x, w.y) <= WEB_R) return true;
  return false;
}

/** Its bite on a quarry at (x, y) (hook from Game.updateMonsters): worse on prey standing in its silk. */
export function biteMul(g: Game, m: Monster, x: number, y: number): number {
  return m.webs?.length && inWebOf(g.now, m, x, y) ? WEB_BITE : 1;
}

function webTick(g: Game, m: Monster): boolean {
  const now = g.now;
  const W = m.webs;
  if (W?.length) {
    let n = 0;
    while (n < W.length && !webLive(now, W[n])) n++;
    if (n) W.splice(0, n);
  }
  if (m.webOff !== undefined) {
    if (!m.webSpat && now >= m.webOff - WEB_FLIGHT) {
      m.webSpat = true;
      g.projectiles.push({ x: m.x, y: m.y - 0.3, tx: m.webX!, ty: m.webY!, t: 0, dur: Math.max(0.05, m.webOff - now), color: m.accent, kind: 'spit' });
    }
    if (now < m.webOff) {
      // reared up, eyes on the spot: no step, no bite
      m.face = Math.sign(m.webX! - m.x) || m.face;
      return true;
    }
    const web = { x: m.webX!, y: m.webY!, at: now };
    const L = (m.webs ??= []);
    L.push(web);
    if (L.length > WEB_MAX) L.shift();
    m.webOff = m.webX = m.webY = undefined;
    m.webSpat = false;
    m.webAt = now + WEB_CD * (m.elite?.atkMul ?? 1);
    markHazard(g, m);
    for (const ref of victims(g, (x, y) => dist(x, y, web.x, web.y) <= WEB_R)) caught(g, ref, m, 'web');
    return false;
  }
  if (!m.target) {
    m.webAt = undefined;
    return false;
  }
  if (m.webAt === undefined) {
    m.webAt = now + WEB_FIRST;
    return false;
  }
  if (now < m.webAt) return false;
  const t = g.posOf(m.target);
  if (!t || dist(m.x, m.y, t.x, t.y) > WEB_RANGE || g.world.safeAt(t.x, t.y) || !g.world.walkable(Math.floor(t.x), Math.floor(t.y))) return false;
  m.webX = t.x;
  m.webY = t.y;
  m.webOff = now + WEB_WIND;
  m.webSpat = false;
  m.face = Math.sign(t.x - m.x) || m.face;
  markHazard(g, m);
  g.floatSeen(m.x, m.y - 0.9 * m.size, 'rears…', '#e6e8d6', false, true);
  return true;
}

// ---- root
/** How far its roots have crept in (0 they stir .. 1 the ring closes), or -1 when it is not drawing a ring. */
export function rootWindup(now: number, m: Monster): number {
  if (m.rootOff === undefined || now >= m.rootOff) return -1;
  return Math.max(0, Math.min(1, 1 - (m.rootOff - now) / ROOT_WIND));
}

/** Held fast by roots right now (cannot take a step)? */
export function rooted(g: Game, ref: Ref): boolean {
  for (const m of hazardMonsters(g)) if (m.rootHeld && g.now < m.rootUntil! && m.rootHeld.includes(ref)) return true;
  return false;
}

/** Is (x, y) inside a snagroot's ring that is closing? */
export function inRootRing(g: Game, x: number, y: number, pad = 0): boolean {
  for (const m of hazardMonsters(g)) if (m.rootOff !== undefined && dist(x, y, m.x, m.y) <= rootRadius(m) + pad) return true;
  return false;
}

/**
 * How fast `ref` standing at (x, y) can move (a multiplier on its pace): 0 held fast by roots, WEB_SLOW in a web,
 * DUST_SLOW with a lampmoth's dust clinging to it.
 * Cheap when nothing is on the ground (the hazard list is empty).
 */
export function moveMul(g: Game, ref: Ref, x: number, y: number): number {
  const hz = hazardMonsters(g);
  if (!hz.length) return 1;
  const now = g.now;
  let k = 1;
  for (const m of hz) {
    if (m.rootHeld && now < m.rootUntil! && m.rootHeld.includes(ref)) return 0;
    if (k === 1 && m.webs?.length && inWebOf(now, m, x, y)) k = WEB_SLOW;
    else if (k === 1 && m.dusted && now < m.dustUntil! && m.dusted.includes(ref)) k = DUST_SLOW;
  }
  return k;
}

/** Wake up (passed by, or struck): its roots start creeping in round it at once. */
function wake(g: Game, m: Monster, ref?: Ref) {
  m.lurk = false;
  if (ref) m.target = ref;
  m.atkTimer = Math.max(m.atkTimer, 0.4);
  g.addFx('dig', m.x, m.y);
  g.floatSeen(m.x, m.y - 1.1 * m.size, `${m.def.name} wakes!`, '#c8a46a', true);
  startRoots(g, m);
}

function startRoots(g: Game, m: Monster) {
  m.rootOff = g.now + ROOT_WIND;
  markHazard(g, m);
  g.floatSeen(m.x, m.y - 1.1 * m.size, 'roots stir…', '#c8a46a', false, true);
}

/** The ring closes: whoever is still inside is held fast and struck. */
function closeRoots(g: Game, m: Monster) {
  m.rootOff = undefined;
  m.rootAt = g.now + ROOT_CD * (m.elite?.atkMul ?? 1);
  const r = rootRadius(m);
  const hit = victims(g, (x, y) => dist(x, y, m.x, m.y) <= r);
  g.addFx('slam', m.x, m.y, r.toFixed(2));
  if (!hit.length) return;
  // woken by a near pass with no quarry: whoever stayed in the ring is it
  if (!m.target) m.target = hit[0];
  m.rootHeld = hit;
  m.rootUntil = g.now + ROOT_HOLD;
  markHazard(g, m);
  const dmg = m.dmg * ROOT_MUL;
  for (const ref of hit) {
    g.monsterStrike(m, ref, dmg, false);
    caught(g, ref, m, 'root');
  }
  if (m.elite) eliteOnHit(m, dmg);
}

function rootTick(g: Game, m: Monster, dt: number): boolean {
  const now = g.now;
  if (m.rootHeld && now >= m.rootUntil!) m.rootHeld = m.rootUntil = undefined;
  if (m.lurk) {
    // asleep: a stump like any other, until someone walks right past
    const q = g.quarry(m, WAKE_R);
    if (q) {
      wake(g, m, q.ref);
      return true;
    }
    // (Monsters 7) brushing right past it wakes it even on quiet ground: its roots stir with no quarry, and only
    // whoever stays in the ring is caught (a beginner far under it, or someone standing still at work, is let be)
    for (const a of g.roster) {
      const c = charOf(g, a);
      if (dist(m.x, m.y, c.x, c.y) < NEAR_WAKE && a.rt.moving && a.rt.invuln <= 0 && !g.world.safeAt(c.x, c.y) && m.level <= levelForXp(c.xp.combat) + NEAR_LEAGUE) {
        wake(g, m);
        return true;
      }
    }
    if (m.hp < m.maxHp) m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.05 * dt);
    return true;
  }
  if (m.rootOff !== undefined) {
    if (now < m.rootOff) {
      // the roots creep in: it stands still, braced
      const t = m.target ? g.posOf(m.target) : null;
      if (t) m.face = Math.sign(t.x - m.x) || m.face;
      return true;
    }
    closeRoots(g, m);
    return false;
  }
  if (!m.target) {
    m.rootAt = undefined;
    // back home and idle at full health: it settles into a stump again
    if (dist(m.x, m.y, m.homeX, m.homeY) < 1.2 && m.hp >= m.maxHp) m.lurk = true;
    return false;
  }
  if (m.rootAt === undefined) {
    m.rootAt = now + ROOT_FIRST;
    return false;
  }
  if (now < m.rootAt) return false;
  // only when its quarry has come close (it is slow on its roots; it walks after anyone farther off)
  const t = g.posOf(m.target);
  if (!t || dist(m.x, m.y, t.x, t.y) > rootRadius(m) + 0.3 || g.world.safeAt(t.x, t.y)) return false;
  startRoots(g, m);
  return true;
}

// ------------------------------------------------------------------ Monsters 7: the outer zones' nesting kinds
// ---- drag
/** How far through its whirl a siltcoil is (0 it starts churning .. 1 its jaws snap), or -1 when it is not churning. */
export function dragWindup(now: number, m: Monster): number {
  if (m.dragOff === undefined || now >= m.dragOff) return -1;
  return Math.max(0, Math.min(1, 1 - (m.dragOff - now) / DRAG_WIND));
}

/** Is (x, y) in a siltcoil's whirl right now? */
export function inWhirl(g: Game, x: number, y: number): boolean {
  for (const m of hazardMonsters(g)) if (m.dragOff !== undefined && dist(x, y, m.x, m.y) <= dragRadius(m)) return true;
  return false;
}

function dragTick(g: Game, m: Monster, dt: number): boolean {
  const now = g.now;
  if (m.dragOff !== undefined) {
    if (now < m.dragOff) {
      // coiled, churning: no step, no bite; the silt drags everyone in the whirl toward its jaws
      pull(g, m, dt);
      const t = m.target ? g.posOf(m.target) : null;
      if (t) m.face = Math.sign(t.x - m.x) || m.face;
      return true;
    }
    snap(g, m);
    return true;
  }
  if (winded(g, m)) return true;
  if (!m.target) {
    m.dragAt = undefined;
    return false;
  }
  if (m.dragAt === undefined) {
    m.dragAt = now + DRAG_FIRST;
    return false;
  }
  if (now < m.dragAt) return false;
  const t = g.posOf(m.target);
  if (!t || dist(m.x, m.y, t.x, t.y) > DRAG_RANGE || g.world.safeAt(t.x, t.y) || g.world.safeAt(m.x, m.y)) return false;
  m.dragOff = now + DRAG_WIND;
  m.face = Math.sign(t.x - m.x) || m.face;
  markHazard(g, m);
  g.floatSeen(m.x, m.y - 0.9 * m.size, 'churns the silt…', '#d8c46a', false, true);
  return true;
}

/** The whirl pulls everyone in it toward its jaws (never into the water, nor out of safe ground). */
function pull(g: Game, m: Monster, dt: number) {
  const R = dragRadius(m);
  // (drawn up to its jaws, not under it)
  const stop = jawRadius(m) * 0.5;
  for (const ref of victims(g, (x, y) => dist(x, y, m.x, m.y) <= R)) {
    const p = g.posOf(ref);
    if (!p || g.world.safeAt(p.x, p.y)) continue;
    const d = dist(p.x, p.y, m.x, m.y);
    if (d <= stop) continue;
    const k = Math.min(DRAG_PULL * dt, d - stop) / d;
    g.moveEntity(p, (m.x - p.x) * k, (m.y - p.y) * k);
  }
}

/** Its jaws snap: everyone within reach of them is struck; nobody there and it is winded. */
function snap(g: Game, m: Monster) {
  m.dragOff = undefined;
  m.dragAt = g.now + DRAG_CD * (m.elite?.atkMul ?? 1);
  const r = jawRadius(m);
  const dmg = m.dmg * DRAG_MUL;
  const hit = victims(g, (x, y) => dist(x, y, m.x, m.y) <= r);
  g.addFx('slam', m.x, m.y, r.toFixed(2));
  for (const ref of hit) {
    g.monsterStrike(m, ref, dmg);
    caught(g, ref, m, 'drag');
  }
  if (hit.length) {
    if (m.elite) eliteOnHit(m, dmg);
    m.atkTimer = Math.max(m.atkTimer, 0.6);
  } else {
    m.windedUntil = g.now + WINDED_TIME;
    m.atkTimer = Math.max(m.atkTimer, WINDED_TIME);
    g.floatSeen(m.x, m.y - 0.9 * m.size, 'gulps silt!', '#c8e0ff', false, true);
  }
}

// ---- smoke
/** How far through its breath a sootshell is (0 it draws .. 1 it belches), or -1 when it is not drawing one. */
export function smokeWindup(now: number, m: Monster): number {
  if (m.smokeOff === undefined || now >= m.smokeOff) return -1;
  return Math.max(0, Math.min(1, 1 - (m.smokeOff - now) / SMOKE_WIND));
}

/** Is this bank of smoke still hanging `now`? */
export const smokeLive = (now: number, S: Smoke) => now - S.at < SMOKE_LIFE;
/** Is (x, y) inside this bank? */
export const inSmoke = (S: Smoke, x: number, y: number) => dist(x, y, S.x, S.y) <= S.r;

/** Its maker stands in its own smoke right now (blows find it poorly). */
export function shrouded(g: Game, m: Monster): boolean {
  const S = m.smoke;
  return !!S && smokeLive(g.now, S) && inSmoke(S, m.x, m.y);
}

/** Is (x, y) in a bank of smoke right now? */
export function inSmokeAt(g: Game, x: number, y: number): boolean {
  for (const m of hazardMonsters(g)) if (m.smoke && smokeLive(g.now, m.smoke) && inSmoke(m.smoke, x, y)) return true;
  return false;
}

function smokeTick(g: Game, m: Monster): boolean {
  const now = g.now;
  if (m.smoke && !smokeLive(now, m.smoke)) m.smoke = m.chokeAt = undefined;
  if (m.smoke) choke(g, m, m.smoke);
  if (m.smokeOff !== undefined) {
    if (now < m.smokeOff) {
      // drawing the breath, swelling: no step, no bite
      const t = m.target ? g.posOf(m.target) : null;
      if (t) m.face = Math.sign(t.x - m.x) || m.face;
      return true;
    }
    belch(g, m);
    return false;
  }
  if (!m.target) {
    m.smokeAt = undefined;
    return false;
  }
  if (m.smokeAt === undefined) {
    m.smokeAt = now + SMOKE_FIRST;
    return false;
  }
  if (now < m.smokeAt) return false;
  const t = g.posOf(m.target);
  if (!t || dist(m.x, m.y, t.x, t.y) > SMOKE_RANGE || g.world.safeAt(t.x, t.y) || g.world.safeAt(m.x, m.y)) return false;
  m.smokeOff = now + SMOKE_WIND;
  m.face = Math.sign(t.x - m.x) || m.face;
  markHazard(g, m);
  g.floatSeen(m.x, m.y - 0.9 * m.size, 'draws a breath…', '#c8c0b8', false, true);
  return true;
}

/** Out comes the smoke: a bank round its feet (a fresh one blows the last away). */
function belch(g: Game, m: Monster) {
  const now = g.now;
  const S = { x: m.x, y: m.y, at: now, r: smokeRadius(m) };
  m.smoke = S;
  m.smokeOff = undefined;
  m.chokeAt = now + SMOKE_TICK;
  m.smokeAt = now + SMOKE_CD * (m.elite?.atkMul ?? 1);
  markHazard(g, m);
  g.addFx('puff', m.x, m.y, S.r.toFixed(2));
  g.floatSeen(m.x, m.y - 0.9 * m.size, 'belches smoke!', '#c8c0b8', false, true);
  for (const ref of victims(g, (x, y) => inSmoke(S, x, y))) caught(g, ref, m, 'smoke');
}

/** The bank chokes whoever stands in it, every SMOKE_TICK. */
function choke(g: Game, m: Monster, S: Smoke) {
  if (g.now < (m.chokeAt ?? 0)) return;
  m.chokeAt = g.now + SMOKE_TICK;
  const dmg = m.dmg * SMOKE_MUL;
  for (const ref of victims(g, (x, y) => inSmoke(S, x, y))) g.monsterStrike(m, ref, dmg, false);
}

// ---- split
/** A split kind's halves (made once per kind): smaller, weaker, no trophies, never splitting again. */
const HALVES = new WeakMap<MonsterDef, MonsterDef>();
export function halfDef(def: MonsterDef): MonsterDef {
  let h = HALVES.get(def);
  if (!h) HALVES.set(def, (h = { ...def, name: `Lesser ${def.name}`, hpMul: def.hpMul * SPLIT_HP, dmgMul: def.dmgMul * SPLIT_DMG, size: (def.size ?? 1) * SPLIT_SIZE, drops: [] }));
  return h;
}

function splitTick(g: Game, m: Monster): boolean {
  if (m.half) {
    if (m.formUntil !== undefined) {
      // still forming out of the shards: no step, no blow
      if (g.now < m.formUntil) return true;
      m.formUntil = undefined;
    }
    if (m.target) {
      m.meltAt = undefined;
      return false;
    }
    // nobody left to fight: it melts away (no spoils: nobody slew it)
    m.meltAt ??= g.now + SPLIT_MELT;
    if (g.now < m.meltAt) return false;
    m.dead = true;
    g.addFx('shatter', m.x, m.y, m.color + m.accent);
    return true;
  }
  const low = m.hp < m.maxHp * SPLIT_WARN;
  if (low && !m.cracked && m.target && m.hp > 0) g.floatSeen(m.x, m.y - 1.1 * m.size, 'cracks…', '#bfe0ff', false, true);
  m.cracked = low;
  return false;
}

/**
 * Slain, it bursts into two halves (hook from Game.killMonster): one to each side of the line to its killer, forming
 * for SPLIT_FORM, then going for its killer (or whoever it was fighting). They answer to its haunt.
 */
export function splitApart(g: Game, m: Monster, killer: Ref) {
  const quarry = g.posOf(killer) ? killer : m.target && g.posOf(m.target) ? m.target : null;
  const t = quarry ? g.posOf(quarry) : null;
  let ux = m.face || 1;
  let uy = 0;
  if (t) {
    const d = dist(m.x, m.y, t.x, t.y);
    if (d > 0.05) {
      ux = (t.x - m.x) / d;
      uy = (t.y - m.y) / d;
    }
  }
  const def = halfDef(m.def);
  const base = monsterStats(m.level, m.def);
  g.addFx('shatter', m.x, m.y, m.color + m.accent);
  for (const s of [1, -1]) {
    let x = m.x - uy * s * 0.55;
    let y = m.y + ux * s * 0.55;
    if (!g.world.walkable(Math.floor(x), Math.floor(y)) || g.world.safeAt(x, y)) {
      x = m.x;
      y = m.y;
    }
    const h = g.spawnLoose(def, m.level, x, y);
    h.half = true;
    halfOf(g, m, h);
    h.xp = Math.round(base.xp * SPLIT_REWARD);
    h.gold = Math.round(base.gold * SPLIT_REWARD);
    h.homeX = h.wx = m.homeX;
    h.homeY = h.wy = m.homeY;
    h.target = quarry;
    h.formUntil = g.now + SPLIT_FORM;
    h.atkTimer = SPLIT_FORM + 0.4;
    h.face = s;
  }
  if (isPlayerRef(killer)) g.floatSeen(m.x, m.y - 1.1 * m.size, 'It splits!', '#bfe0ff', true);
  else caught(g, killer, m, 'split');
}

// ------------------------------------------------------------------ Realm 2.0: the lands' own kinds (map2 §2.12)
// ---- charge
/** How far through its pawing a charger is (0 its line just lit .. 1 it runs), or -1 when it is not pawing. */
export function chargeWindup(now: number, m: Monster): number {
  const L = m.charge;
  if (!L || now >= L.off) return -1;
  return Math.max(0, Math.min(1, 1 - (L.off - now) / CHARGE_WIND));
}

/** Running its line right now (after the pawing). */
export const charging = (now: number, m: Monster) => !!m.charge && now >= m.charge.off;

/** Is (x, y) in a charger's line, ahead of it (within `pad` more of it)? */
export function inChargeLine(g: Game, x: number, y: number, pad = 0): boolean {
  for (const m of hazardMonsters(g)) if (m.charge && laneDist(m.charge, x, y) <= HURL_HALF + pad) return true;
  return false;
}

/** Something solid at (x, y) a charger runs into (a rock, a trunk, a wall): not water, nor the edge of a hub. */
export function solidAt(g: Game, x: number, y: number): boolean {
  const w = g.world;
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  if (w.walkable(tx, ty) || !w.inBounds(tx, ty) || w.safeAt(x, y)) return false;
  const t = w.tile(tx, ty);
  return t !== T.WATER && t !== T.DEEP && t !== T.LAVA;
}

/**
 * The line a charger at its spot would run at a quarry standing at (tx, ty): from its feet, through that spot and
 * CHARGE_PAST beyond (CHARGE_LEN at most), as wide as a boulder's lane and cut short like one (laneReach). `wall`: it
 * ends on something solid. Null when the quarry stands behind something, or has no room to step out to either side.
 */
export function aimCharge(g: Game, m: Monster, tx: number, ty: number): Lane | null {
  let dx = tx - m.x;
  let dy = ty - m.y;
  const d = Math.hypot(dx, dy);
  if (!Number.isFinite(d)) return null;
  if (d < 0.05) {
    dx = m.face || 1;
    dy = 0;
  }
  const n = Math.hypot(dx, dy);
  const ux = dx / n;
  const uy = dy / n;
  const want = Math.min(CHARGE_LEN, d + CHARGE_PAST);
  const len = laneReach(g, m.x, m.y, ux, uy, want);
  if (len < HURL_MIN || len < d - 0.3) return null;
  const side = HURL_HALF + 0.5;
  const open = (k: number) => g.world.walkable(Math.floor(tx - uy * side * k), Math.floor(ty + ux * side * k));
  if (!open(1) && !open(-1)) return null;
  // cut short: by something solid just ahead (in its middle or under its flanks) it runs into; else it pulls up
  let wall = false;
  if (len < want - 1e-9) {
    const k = len + 0.25;
    const x = m.x + ux * k;
    const y = m.y + uy * k;
    wall = solidAt(g, x, y) || solidAt(g, x - uy * HURL_BODY, y + ux * HURL_BODY) || solidAt(g, x + uy * HURL_BODY, y - ux * HURL_BODY);
  }
  return { x0: m.x, y0: m.y, ux, uy, len, off: g.now + CHARGE_WIND, at: 0, hit: [], wall };
}

function chargeTick(g: Game, m: Monster, dt: number): boolean {
  const now = g.now;
  const L = m.charge;
  if (L) {
    if (now < L.off) {
      // pawing the ground, head down, eyes down its line: no step, no swing
      m.face = Math.sign(L.ux) || m.face;
      return true;
    }
    run(g, m, L);
    if (L.at >= L.len) {
      m.charge = undefined;
      m.chargeAt = now + CHARGE_CD * (m.elite?.atkMul ?? 1);
      if (L.wall) {
        // headlong into the rock: it stands stunned
        m.windedUntil = now + CHARGE_STUN;
        m.atkTimer = Math.max(m.atkTimer, CHARGE_STUN);
        g.addFx('slam', m.x + L.ux * 0.45, m.y + L.uy * 0.45, '0.7');
        g.floatSeen(m.x, m.y - 0.9 * m.size, 'Stunned!', '#c8e0ff', true);
      } else m.atkTimer = Math.max(m.atkTimer, CHARGE_REST);
    }
    return true;
  }
  if (winded(g, m)) return true;
  if (!m.target) {
    m.chargeAt = m.chargeBack = m.charges = undefined;
    return false;
  }
  if (m.chargeAt === undefined) {
    m.chargeAt = now + CHARGE_FIRST;
    return false;
  }
  if (now < m.chargeAt) return false;
  const t = g.posOf(m.target);
  if (!t || dist(m.x, m.y, t.x, t.y) > CHARGE_RANGE || dist(t.x, t.y, m.homeX, m.homeY) > LEASH - 1 || g.world.safeAt(t.x, t.y)) return false;
  const d = dist(m.x, m.y, t.x, t.y);
  if (d < CHARGE_ROOM && d > 0.05 && (m.chargeBack === undefined || now < m.chargeBack)) {
    // too close for a run: it backs up a few steps, facing its quarry (no swing; never into a hub)
    m.chargeBack ??= now + CHARGE_BACK;
    const sp = m.def.speed * dt;
    const nx = m.x + ((m.x - t.x) / d) * sp;
    const ny = m.y + ((m.y - t.y) / d) * sp;
    if (!g.world.safeAt(nx, ny)) g.moveEntity(m, nx - m.x, ny - m.y);
    m.face = Math.sign(t.x - m.x) || m.face;
    return true;
  }
  m.chargeBack = undefined;
  const lane = aimCharge(g, m, t.x, t.y);
  if (!lane) {
    m.chargeAt = now + 1;
    return false;
  }
  m.charges = (m.charges ?? 0) + 1;
  if (m.charges % CHARGE_FAST_EVERY === 0) lane.fast = true;
  m.charge = lane;
  m.face = Math.sign(lane.ux) || m.face;
  m.atkTimer = Math.max(m.atkTimer, CHARGE_WIND + 0.3);
  markHazard(g, m);
  g.floatSeen(m.x, m.y - 0.9 * m.size, lane.fast ? 'paws hard…' : 'paws the ground…', '#ffb36a', false, true);
  return true;
}

/** It runs on down its line: whoever stands by the stretch it covered this frame is struck (once per charge). */
function run(g: Game, m: Monster, L: Lane) {
  const a0 = L.at;
  const a1 = Math.min(L.len, Math.max(a0, (g.now - L.off) * CHARGE_SPEED * (L.fast ? CHARGE_FAST : 1)));
  L.at = a1;
  m.x = L.x0 + L.ux * a1;
  m.y = L.y0 + L.uy * a1;
  const ax = L.x0 + L.ux * a0;
  const ay = L.y0 + L.uy * a0;
  const seg = a1 - a0;
  const r = HURL_HALF;
  const hit = victims(g, (x, y) => {
    if (Math.abs(x - ax) > seg + r + 0.01 || Math.abs(y - ay) > seg + r + 0.01) return false;
    const c = Math.max(0, Math.min(seg, (x - ax) * L.ux + (y - ay) * L.uy));
    return Math.hypot(x - ax - L.ux * c, y - ay - L.uy * c) <= r;
  });
  const dmg = m.dmg * CHARGE_MUL;
  let struck = false;
  for (const ref of hit) {
    if (L.hit.includes(ref)) continue;
    L.hit.push(ref);
    const p = g.posOf(ref);
    if (p) g.addFx('slam', p.x, p.y, '0.5');
    floatOnPlayer(g, ref, 'Bowled over!', '#ffb36a');
    g.monsterStrike(m, ref, dmg);
    struck = true;
  }
  if (struck && m.elite) eliteOnHit(m, dmg);
}

// ---- rally
/** How far through its call a rallier is (0 it lifts the horn .. 1 its kin come), or -1 when it is not calling. */
export function rallyWindup(now: number, m: Monster): number {
  if (m.rallyOff === undefined || now >= m.rallyOff) return -1;
  return Math.max(0, Math.min(1, 1 - (m.rallyOff - now) / RALLY_WIND));
}

/**
 * Where its kin will come from: RALLY_DIST off to either side of the line to its quarry at (tx, ty) (turning further
 * round when that ground is blocked), on open ground out of any hub. Up to RALLY_N spots, none when boxed in.
 */
export function rallySpots(g: Game, m: Monster, tx: number, ty: number): { x: number; y: number }[] {
  const d = dist(m.x, m.y, tx, ty);
  const ux = d > 0.05 ? (tx - m.x) / d : m.face || 1;
  const uy = d > 0.05 ? (ty - m.y) / d : 0;
  const w = g.world;
  const out: { x: number; y: number }[] = [];
  for (const s of [1, -1]) {
    // (square off to the side first, then swing round behind it, away from its quarry; last, a little toward it)
    const px = -uy * s;
    const py = ux * s;
    for (const a of [0, 0.6, 1.2, -0.6]) {
      const vx = px * Math.cos(a) - ux * Math.sin(a);
      const vy = py * Math.cos(a) - uy * Math.sin(a);
      const x = m.x + vx * RALLY_DIST;
      const y = m.y + vy * RALLY_DIST;
      if (!w.walkable(Math.floor(x), Math.floor(y)) || w.safeAt(x, y)) continue;
      out.push({ x: Math.floor(x) + 0.5, y: Math.floor(y) + 0.5 });
      break;
    }
    if (out.length >= RALLY_N) break;
  }
  return out;
}

function rallyTick(g: Game, m: Monster, dt: number): boolean {
  const now = g.now;
  if (m.rallyOff !== undefined) {
    const t = m.target ? g.posOf(m.target) : null;
    if (now < m.rallyOff) {
      // the horn to its lips: a step or two back from its quarry first, then it stands and blows (no swing)
      if (t) {
        const d = dist(m.x, m.y, t.x, t.y);
        if (now < m.rallyOff - RALLY_WIND + RALLY_BACK && d > 0.05) {
          const sp = m.def.speed * 1.5 * dt;
          const nx = m.x + ((m.x - t.x) / d) * sp;
          const ny = m.y + ((m.y - t.y) / d) * sp;
          if (!g.world.safeAt(nx, ny)) g.moveEntity(m, nx - m.x, ny - m.y);
        }
        m.face = Math.sign(t.x - m.x) || m.face;
      }
      return true;
    }
    callKin(g, m);
    return false;
  }
  if (!m.target) {
    // back home and mended: a new fight, new calls
    if (m.hp >= m.maxHp) m.rallied = m.rallyTries = m.rallyAt = undefined;
    return false;
  }
  // its kin came already, or it has tried its calls this fight; a retry waits out the stagger and a deeper wound
  const tries = m.rallyTries ?? 0;
  if (m.rallied || tries >= RALLY_TRIES || now < (m.rallyAt ?? 0)) return false;
  if (!(m.hp > 0) || m.hp > m.maxHp * (tries ? RALLY_RETRY_AT : RALLY_AT) || !m.def.rally || !MONSTER[m.def.rally]) return false;
  const t = g.posOf(m.target);
  if (!t || g.world.safeAt(m.x, m.y)) return false;
  const spots = rallySpots(g, m, t.x, t.y);
  if (!spots.length) {
    m.rallyAt = now + 1;
    return false;
  }
  m.rallyTries = tries + 1;
  m.rallyHurt = 0;
  m.rallyOff = now + RALLY_WIND;
  m.rallySpots = spots;
  m.atkTimer = Math.max(m.atkTimer, RALLY_WIND + 0.3);
  markHazard(g, m);
  g.floatSeen(m.x, m.y - 1.1 * m.size, 'sounds the rally horn…', '#ffd27a', false, true);
  return true;
}

/** How close the blows taken during a call are to breaking it (0 .. 1 = broken): the gauge round a caller's feet. */
export function callBreak(m: Monster): number {
  if (!(m.maxHp > 0)) return 0;
  return Math.max(0, Math.min(1, (m.rallyHurt ?? 0) / (m.maxHp * RALLY_BREAK)));
}

/** Blows broke the call (hook from behaviorOnHit): nobody comes, it reels a moment, and may try again later. */
function breakCall(g: Game, m: Monster) {
  m.rallyOff = undefined;
  m.rallySpots = undefined;
  m.rallyHurt = undefined;
  m.rallyAt = g.now + RALLY_STAGGER;
  m.atkTimer = Math.max(m.atkTimer, RALLY_STAGGER);
  g.floatSeen(m.x, m.y - 1.1 * m.size, 'Horn broken!', '#ffd27a', true);
}

/** The call is answered: its kin come running from the marked spots, after its quarry (they keep to its haunt). */
function callKin(g: Game, m: Monster) {
  const spots = m.rallySpots ?? [];
  m.rallyOff = undefined;
  m.rallySpots = undefined;
  m.rallyHurt = undefined;
  // its kin came: no more calls this fight
  m.rallied = true;
  const def = MONSTER[m.def.rally!];
  const quarry = m.target && g.posOf(m.target) ? m.target : null;
  const level = Math.max(1, m.level + RALLY_LEVEL);
  for (const s of spots) {
    const k = g.spawnLoose(def, level, s.x, s.y);
    initBehavior(k);
    k.summoned = true;
    k.homeX = k.wx = m.homeX;
    k.homeY = k.wy = m.homeY;
    k.target = quarry;
    k.lurk = false;
    k.atkTimer = 0.8;
    k.face = Math.sign(m.x - s.x) || 1;
    g.addFx('dig', s.x, s.y);
  }
  g.addFx('howl', m.x, m.y);
  if (spots.length) g.floatSeen(m.x, m.y - 1.1 * m.size, `${def.name}s answer the horn!`, '#ffd27a', true);
}

/** A kin that answered a call: once nobody is left to fight, it slips away after RALLY_MELT (no spoils). */
function summonTick(g: Game, m: Monster): boolean {
  if (m.target) {
    m.meltAt = undefined;
    return false;
  }
  m.meltAt ??= g.now + RALLY_MELT;
  if (g.now < m.meltAt) return false;
  m.dead = true;
  g.addFx('dig', m.x, m.y);
  return true;
}

// ------------------------------------------------------------------ Realm 2.0, land C (map2 §2.12)
// ---- volley
/** How far through its curl a volleyer is (0 its spokes just lit .. 1 it looses), or -1 when it is not curled. */
export function volleyWindup(now: number, m: Monster): number {
  const V = m.volley;
  if (!V || now >= V.off) return -1;
  return Math.max(0, Math.min(1, 1 - (V.off - now) / VOLLEY_WIND));
}

/** A volleyer's spokes still to loose or in flight: the first set, then the echo (every third volley). */
export function volleyLanes(m: Monster): Lane[] {
  const V = m.volley;
  if (!V) return [];
  const out = V.spokes.filter((L) => L.at < L.len);
  if (V.echo) for (const L of V.echo) if (L.at < L.len) out.push(L);
  return out;
}

/** Is (x, y) on one of a volleyer's spokes still to loose (within `pad` more of it)? */
export function onSpoke(g: Game, x: number, y: number, pad = 0): boolean {
  for (const m of hazardMonsters(g)) for (const L of volleyLanes(m)) if (laneDist(L, x, y) <= SPINE_HALF + pad) return true;
  return false;
}

/** SPINE_N spokes from its feet, the first along angle `a0` (one shared `hit` list: struck once a set). */
function fan(g: Game, m: Monster, a0: number, off: number): Lane[] {
  const hit: Ref[] = [];
  const out: Lane[] = [];
  for (let k = 0; k < SPINE_N; k++) {
    const a = a0 + (k / SPINE_N) * Math.PI * 2;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    const len = laneReach(g, m.x, m.y, ux, uy, VOLLEY_LEN);
    if (len < 0.5) continue;
    out.push({ x0: m.x, y0: m.y, ux, uy, len, off, at: 0, hit });
  }
  return out;
}

function volleyTick(g: Game, m: Monster): boolean {
  const now = g.now;
  const V = m.volley;
  if (V) {
    // curled up while its spokes light (no step, no swing), then the spines fly
    if (now >= V.off) loose(g, m, V.spokes, V.off);
    if (V.echo && V.echoOff !== undefined && now >= V.echoOff) loose(g, m, V.echo, V.echoOff);
    const spent = (set: Lane[]) => set.every((L) => L.at >= L.len);
    if (now >= V.off && spent(V.spokes) && (!V.echo || (now >= (V.echoOff ?? 0) && spent(V.echo)))) {
      m.volley = undefined;
      m.volleyAt = now + VOLLEY_CD;
      m.atkTimer = Math.max(m.atkTimer, VOLLEY_REST);
    }
    return true;
  }
  if (!m.target) {
    m.volleyAt = m.volleys = undefined;
    return false;
  }
  if (m.volleyAt === undefined) {
    m.volleyAt = now + VOLLEY_FIRST;
    return false;
  }
  if (now < m.volleyAt) return false;
  const t = g.posOf(m.target);
  if (!t || dist(m.x, m.y, t.x, t.y) > VOLLEY_RANGE || g.world.safeAt(t.x, t.y) || g.world.safeAt(m.x, m.y)) return false;
  const d = dist(m.x, m.y, t.x, t.y);
  // one spoke runs straight through its quarry: standing still is standing on it
  const a0 = d > 0.05 ? Math.atan2(t.y - m.y, t.x - m.x) : (m.face || 1) > 0 ? 0 : Math.PI;
  const off = now + VOLLEY_WIND;
  const spokes = fan(g, m, a0, off);
  if (!spokes.length) {
    m.volleyAt = now + 1;
    return false;
  }
  m.volleys = (m.volleys ?? 0) + 1;
  const echo = m.volleys % VOLLEY_ECHO_EVERY === 0;
  m.volley = echo ? { off, spokes, echo: fan(g, m, a0 + Math.PI / SPINE_N, off + VOLLEY_ECHO), echoOff: off + VOLLEY_ECHO } : { off, spokes };
  m.face = Math.sign(t.x - m.x) || m.face;
  m.atkTimer = Math.max(m.atkTimer, VOLLEY_WIND + (echo ? VOLLEY_ECHO : 0) + 0.3);
  markHazard(g, m);
  g.floatSeen(m.x, m.y - 0.9 * m.size, echo ? 'curls up tight…' : 'curls up…', '#ffb36a', false, true);
  return true;
}

/** Spines fly down a set of spokes: whoever stands by the stretch they covered this frame is struck (once a set). */
function loose(g: Game, m: Monster, set: Lane[], off: number) {
  const dmg = m.dmg * SPINE_MUL;
  let struck = false;
  for (const L of set) {
    const a0 = L.at;
    const a1 = Math.min(L.len, Math.max(a0, (g.now - off) * SPINE_SPEED));
    if (a1 <= a0 && a0 > 0) continue;
    L.at = a1;
    const ax = L.x0 + L.ux * a0;
    const ay = L.y0 + L.uy * a0;
    const seg = a1 - a0;
    const r = SPINE_HALF;
    const hit = victims(g, (x, y) => {
      if (Math.abs(x - ax) > seg + r + 0.01 || Math.abs(y - ay) > seg + r + 0.01) return false;
      const c = Math.max(0, Math.min(seg, (x - ax) * L.ux + (y - ay) * L.uy));
      return Math.hypot(x - ax - L.ux * c, y - ay - L.uy * c) <= r;
    });
    for (const ref of hit) {
      if (L.hit.includes(ref)) continue;
      L.hit.push(ref);
      floatOnPlayer(g, ref, 'Spined!', '#ffb36a');
      g.monsterStrike(m, ref, dmg, false);
      struck = true;
    }
  }
  if (struck && m.elite) eliteOnHit(m, dmg);
}

// ---- surge
/** How far through its drumming a surger is (0 it braces .. 1 the wave rolls), or -1 when it is not drumming. */
export function surgeWindup(now: number, m: Monster): number {
  const W = m.surge;
  if (!W || now >= W.off) return -1;
  return Math.max(0, Math.min(1, 1 - (W.off - now) / SURGE_WIND));
}

/** (x, y) in a wave's own frame: tiles along its roll from its maker's spot, and to its side. */
function waveFrame(W: Wave, x: number, y: number): [along: number, side: number] {
  const px = x - W.x;
  const py = y - W.y;
  return [px * W.ux + py * W.uy, -px * W.uy + py * W.ux];
}

/** Is (x, y) in the dry lee behind a wave's maker? */
export function inLee(W: Wave, x: number, y: number): boolean {
  const [a, l] = waveFrame(W, x, y);
  return a >= -0.1 && a <= SURGE_LEE_LEN && Math.abs(l) <= W.lee;
}

/** Will the wave still sweep (x, y) (ahead of its front, in its band, out of the lee; `pad` more to the sides)? */
export function inSurge(W: Wave, x: number, y: number, pad = 0): boolean {
  const [a, l] = waveFrame(W, x, y);
  return a >= W.at && a <= W.to && Math.abs(l) <= W.half + pad && !inLee(W, x, y);
}

/** Is (x, y) in the way of a wave on its way, of any surger about? */
export function inSurgePath(g: Game, x: number, y: number): boolean {
  for (const m of hazardMonsters(g)) if (m.surge && inSurge(m.surge, x, y)) return true;
  return false;
}

/**
 * The wave a surger at its spot would call on a quarry at (tx, ty): rolling from the quarry's side through its maker
 * and on (the lee behind it), starting `off`.
 */
export function aimSurge(m: Monster, tx: number, ty: number, off: number): Wave {
  const d = dist(m.x, m.y, tx, ty);
  const ux = d > 0.05 ? (m.x - tx) / d : -(m.face || 1);
  const uy = d > 0.05 ? (m.y - ty) / d : 0;
  return { x: m.x, y: m.y, ux, uy, off, at: -SURGE_BACK, from: -SURGE_BACK, to: SURGE_PAST, half: SURGE_HALF, lee: surgeLee(m), hit: [] };
}

/** The backwash of wave W: the same band rolling back the other way, once W is spent (SURGE_WASH_GAP later). */
function washOf(W: Wave): Wave {
  const off = W.off + (W.to - W.from) / SURGE_SPEED + SURGE_WASH_GAP;
  return { ...W, ux: -W.ux, uy: -W.uy, off, at: W.from, hit: [], back: undefined, wash: true };
}

function surgeTick(g: Game, m: Monster): boolean {
  const now = g.now;
  const W = m.surge;
  if (W) {
    // braced (no step, no swing) while it drums and while its water runs, facing the way the wave comes from
    m.face = Math.sign(-W.ux) || m.face;
    if (now >= W.off) rollWave(g, m, W);
    if (W.at >= W.to) {
      if (W.back) m.surge = W.back;
      else {
        m.surge = undefined;
        m.surgeAt = now + SURGE_CD;
        m.atkTimer = Math.max(m.atkTimer, SURGE_REST);
      }
    }
    return true;
  }
  if (!m.target) {
    m.surgeAt = m.surges = undefined;
    return false;
  }
  if (m.surgeAt === undefined) {
    m.surgeAt = now + SURGE_FIRST;
    return false;
  }
  if (now < m.surgeAt) return false;
  const t = g.posOf(m.target);
  if (!t || dist(m.x, m.y, t.x, t.y) > SURGE_RANGE || g.world.safeAt(t.x, t.y) || g.world.safeAt(m.x, m.y)) return false;
  const wave = aimSurge(m, t.x, t.y, now + SURGE_WIND);
  m.surges = (m.surges ?? 0) + 1;
  if (m.surges % SURGE_WASH_EVERY === 0) wave.back = washOf(wave);
  m.surge = wave;
  m.atkTimer = Math.max(m.atkTimer, SURGE_WIND + 0.3);
  markHazard(g, m);
  g.floatSeen(m.x, m.y - 1.1 * m.size, wave.back ? 'drums hard on the shingle…' : 'drums on the shingle…', '#9fe0ff', false, true);
  return true;
}

/**
 * The wave rolls on: whoever its front has come past, in its band and out of the lee, is struck. Each is judged once,
 * the first time they are behind it (`hit`: struck, or dry), so running into it is no way through and stepping into the
 * band once it has gone by is safe.
 */
function rollWave(g: Game, m: Monster, W: Wave) {
  const a1 = Math.min(W.to, Math.max(W.at, W.from + (g.now - W.off) * SURGE_SPEED));
  W.at = a1;
  const hit = victims(g, (x, y) => dist(W.x, W.y, x, y) <= SURGE_NEAR && waveFrame(W, x, y)[0] <= a1);
  const dmg = m.dmg * (m.surges === 1 && !W.wash ? SURGE_FIRST_MUL : SURGE_MUL);
  let struck = false;
  for (const ref of hit) {
    if (W.hit.includes(ref)) continue;
    W.hit.push(ref);
    const p = g.posOf(ref);
    if (!p || g.world.safeAt(p.x, p.y) || inLee(W, p.x, p.y)) continue;
    const [a, l] = waveFrame(W, p.x, p.y);
    if (a < W.from || Math.abs(l) > W.half) continue;
    g.addFx('slam', p.x, p.y, '0.5');
    floatOnPlayer(g, ref, 'Swept!', '#9fe0ff');
    g.monsterStrike(m, ref, dmg, false);
    struck = true;
  }
  if (struck && m.elite) eliteOnHit(m, dmg);
}

// ------------------------------------------------------------------ Realm 2.0, land E (map2 §2.12)
// ---- sweep
/** How far through lowering its head a sweeper is (0 its arc just lit .. 1 it sweeps), or -1 when it is not. */
export function sweepWindup(now: number, m: Monster): number {
  const S = m.sweep;
  if (!S || now >= S.off) return -1;
  return Math.max(0, Math.min(1, 1 - (S.off - now) / (S.wind ?? SWEEP_WIND)));
}

/** Is (x, y) in a sweep's arc (`pad` more of it)? */
export function inArc(S: Sweep, x: number, y: number, pad = 0): boolean {
  const d = dist(S.x, S.y, x, y);
  if (d > S.r + pad) return false;
  if (d < 0.35) return true; // under its antlers
  let da = Math.atan2(y - S.y, x - S.x) - S.a;
  da = Math.atan2(Math.sin(da), Math.cos(da));
  return Math.abs(da) <= S.half + (pad > 0 ? pad / Math.max(1, d) : 0);
}

/** Is (x, y) in the arc of a sweep still to come, of any sweeper about? */
export function inSweepArc(g: Game, x: number, y: number, pad = 0): boolean {
  for (const m of hazardMonsters(g)) if (m.sweep && g.now < m.sweep.off && inArc(m.sweep, x, y, pad)) return true;
  return false;
}

function sweepTick(g: Game, m: Monster): boolean {
  const now = g.now;
  const S = m.sweep;
  if (S) {
    // head down (no step, no swing) until it sweeps, then the arc shows a moment
    if (now >= S.off && !S.done) {
      S.done = true;
      const dmg = m.dmg * SWEEP_MUL;
      let struck = false;
      for (const ref of victims(g, (x, y) => inArc(S, x, y) && !g.world.safeAt(x, y))) {
        S.hit.push(ref);
        const p = g.posOf(ref);
        if (p) g.addFx('slam', p.x, p.y, '0.5');
        floatOnPlayer(g, ref, 'Swept aside!', '#ffd27a');
        g.monsterStrike(m, ref, dmg, false);
        struck = true;
      }
      if (struck && m.elite) eliteOnHit(m, dmg);
    }
    if (now >= S.off + SWEEP_SHOW) {
      m.sweep = undefined;
      m.sweepAt = now + SWEEP_CD;
      m.atkTimer = Math.max(m.atkTimer, SWEEP_REST);
    }
    return true;
  }
  if (!m.target) {
    m.sweepAt = m.sweeps = undefined;
    return false;
  }
  if (m.sweepAt === undefined) {
    m.sweepAt = now + SWEEP_FIRST;
    return false;
  }
  if (now < m.sweepAt) return false;
  const t = g.posOf(m.target);
  if (!t || dist(m.x, m.y, t.x, t.y) > SWEEP_RANGE || g.world.safeAt(t.x, t.y) || g.world.safeAt(m.x, m.y)) return false;
  const d = dist(m.x, m.y, t.x, t.y);
  const a = d > 0.05 ? Math.atan2(t.y - m.y, t.x - m.x) : (m.face || 1) > 0 ? 0 : Math.PI;
  // every third sweep a fight it rears and swings wide (the flanks too), its head down a little longer
  m.sweeps = (m.sweeps ?? 0) + 1;
  const wide = m.sweeps % SWEEP_WIDE_EVERY === 0;
  const wind = wide ? SWEEP_WIDE_WIND : SWEEP_WIND;
  m.sweep = { x: m.x, y: m.y, a, r: sweepRadius(m) + (wide ? SWEEP_WIDE_REACH : 0), half: (wide ? SWEEP_WIDE_ARC : SWEEP_ARC) / 2, off: now + wind, hit: [], ...(wide ? { wide: true, wind } : {}) };
  m.face = Math.sign(t.x - m.x) || m.face;
  m.atkTimer = Math.max(m.atkTimer, wind + 0.3);
  markHazard(g, m);
  g.floatSeen(m.x, m.y - 1.1 * m.size, wide ? 'rears, antlers wide…' : 'lowers its antlers…', '#ffd27a', false, true);
  return true;
}

// ---- thorns
/** How far through its bristling a thorn-coat is (0 .. 1 its coat is up), or -1 when it is not bristling. */
export function thornWindup(now: number, m: Monster): number {
  if (m.thornOff === undefined || now >= m.thornOff) return -1;
  return Math.max(0, Math.min(1, 1 - (m.thornOff - now) / THORN_WIND));
}

/** Is its coat of thorns up (close blows get pricked back)? */
export const thornCoat = (now: number, m: Monster) => m.thornUntil !== undefined && now < m.thornUntil && (m.thornOff === undefined || now >= m.thornOff);

function thornTick(g: Game, m: Monster): boolean {
  const now = g.now;
  if (!m.target) {
    m.thornAt = m.thornOff = m.thornUntil = m.thornPricked = m.thornCoats = m.thornBurst = undefined;
    return false;
  }
  if (m.thornUntil !== undefined) {
    if (m.thornOff !== undefined && now >= m.thornOff) m.thornOff = undefined;
    if (now >= m.thornUntil) {
      if (m.thornBurst) thornBurst(g, m);
      m.thornUntil = m.thornPricked = m.thornBurst = undefined;
      m.thornAt = now + THORN_CD;
    }
    return false; // it keeps fighting under its coat
  }
  if (m.thornAt === undefined) {
    m.thornAt = now + THORN_FIRST;
    return false;
  }
  if (now < m.thornAt || g.world.safeAt(m.x, m.y)) return false;
  m.thornOff = now + THORN_WIND;
  m.thornUntil = m.thornOff + THORN_COAT;
  // every third coat a fight (every second against a company) bursts as it falls (its wider ring shows from now)
  m.thornCoats = (m.thornCoats ?? 0) + 1;
  if (m.thornCoats % ((g.sim.band?.strikers(m) ?? 0) >= 2 ? THORN_BURST_COMPANY : THORN_BURST_EVERY) === 0) m.thornBurst = true;
  markHazard(g, m);
  g.floatSeen(m.x, m.y - 1.1 * m.size, m.thornBurst ? 'bristles, thorns swelling…' : 'bristles…', '#b6e07a', false, true);
  return false;
}

/** How far a bursting coat's ring has filled: 0 until its last THORN_BURST_WIND, then 0..1 as it falls; -1 if none. */
export function burstWindup(now: number, m: Monster): number {
  if (!m.thornBurst || m.thornUntil === undefined || now >= m.thornUntil) return -1;
  return Math.max(0, Math.min(1, 1 - (m.thornUntil - now) / THORN_BURST_WIND));
}

/** Is (x, y) within the ring of a coat that will burst, of any thorn-coat about? */
export function inBurstRing(g: Game, x: number, y: number, pad = 0): boolean {
  for (const m of hazardMonsters(g)) if (m.thornBurst && m.thornUntil !== undefined && g.now < m.thornUntil && dist(x, y, m.x, m.y) <= THORN_BURST_R + pad) return true;
  return false;
}

/** A bursting coat falls: its thorns fly, striking everyone within THORN_BURST_R once. */
function thornBurst(g: Game, m: Monster) {
  const dmg = m.dmg * THORN_BURST_MUL;
  let struck = false;
  g.addFx('shatter', m.x, m.y, m.color + m.accent);
  for (const ref of victims(g, (x, y) => dist(x, y, m.x, m.y) <= THORN_BURST_R && !g.world.safeAt(x, y))) {
    const p = g.posOf(ref);
    if (p) g.addFx('slam', p.x, p.y, '0.5');
    floatOnPlayer(g, ref, 'Thorns!', '#b6e07a');
    g.monsterStrike(m, ref, dmg, false);
    struck = true;
  }
  if (struck && m.elite) eliteOnHit(m, dmg);
}

/** A blow on a thorn-coat with its coat up: a close striker is pricked back (once each THORN_GAP). */
function prick(g: Game, m: Monster, src: Ref) {
  const now = g.now;
  if (!thornCoat(now, m)) return;
  const p = g.posOf(src);
  if (!p || dist(m.x, m.y, p.x, p.y) > THORN_REACH) return;
  const last = (m.thornPricked ??= {});
  if (now - (last[src] ?? -Infinity) < THORN_GAP) return;
  last[src] = now;
  floatOnPlayer(g, src, 'Pricked!', '#b6e07a');
  g.monsterStrike(m, src, m.dmg * THORN_MUL, false);
}

// ---- shellup (land B)
/** Is its shell shut (blows glance off, no bite)? */
export const shellShut = (now: number, m: Monster) => m.shellUntil !== undefined && now < m.shellUntil;

/** How far a snapping shell's ring has filled: 0 until its last SNAP_WIND, then 0..1 as it opens; -1 if none. */
export function snapWindup(now: number, m: Monster): number {
  if (!m.shellSnap || !shellShut(now, m)) return -1;
  return Math.max(0, Math.min(1, 1 - (m.shellUntil! - now) / SNAP_WIND));
}

/** Is (x, y) within the ring of a shell that will open with a snap, of any snapper about? */
export function inSnapRing(g: Game, x: number, y: number, pad = 0): boolean {
  for (const m of hazardMonsters(g)) if (m.shellSnap && shellShut(g.now, m) && dist(x, y, m.x, m.y) <= SNAP_R + pad) return true;
  return false;
}

/** A blow of `dealt` landed on an open shell-up: it creaks (a warning), and a later blow, past SHELL_LOSS, shuts it. */
function shellCount(g: Game, m: Monster, dealt: number) {
  // (QA12: not on the blow that kills it: no shell shuts, no snap ring marks, on a corpse)
  if (m.dead || m.hp <= 0 || shellShut(g.now, m) || g.world.safeAt(m.x, m.y)) return;
  m.shellLost = (m.shellLost ?? 0) + Math.max(0, dealt);
  if (!m.shellCreaked) {
    // (always the warning first: one heavy blow past the whole share still only creaks it)
    if (m.shellLost < m.maxHp * SHELL_LOSS * SHELL_CREAK) return;
    m.shellCreaked = true;
    g.floatSeen(m.x, m.y - 1.1 * m.size, 'its shell creaks…', '#d8e0b0', false, true);
    return;
  }
  if (m.shellLost < m.maxHp * SHELL_LOSS) return;
  m.shellLost = 0;
  m.shellCreaked = undefined;
  m.shellUntil = g.now + SHELL_TIME;
  m.shellShuts = (m.shellShuts ?? 0) + 1;
  m.shellSnap = m.shellShuts % SNAP_EVERY === 0 || undefined;
  markHazard(g, m);
  g.addFx('guard', m.x, m.y, 'R');
  g.floatSeen(m.x, m.y - 1.1 * m.size, m.shellSnap ? 'shell shut, jaws working…' : 'shell shut!', '#e8f0c0', false, true);
}

function shellTick(g: Game, m: Monster): boolean {
  if (!m.target) {
    m.shellLost = m.shellCreaked = m.shellUntil = m.shellShuts = m.shellSnap = undefined;
    return false;
  }
  if (m.shellUntil === undefined) return false;
  if (g.now < m.shellUntil) return true; // shut: it holds still, no bite
  if (m.shellSnap) shellSnap(g, m);
  m.shellUntil = m.shellSnap = undefined;
  return false;
}

/** A snapping shell opens: everyone within SNAP_R is struck once. */
function shellSnap(g: Game, m: Monster) {
  const dmg = m.dmg * SNAP_MUL;
  let struck = false;
  g.addFx('slam', m.x, m.y, '0.6');
  for (const ref of victims(g, (x, y) => dist(x, y, m.x, m.y) <= SNAP_R && !g.world.safeAt(x, y))) {
    floatOnPlayer(g, ref, 'Snap!', '#e8f0c0');
    g.monsterStrike(m, ref, dmg, true);
    struck = true;
  }
  if (struck && m.elite) eliteOnHit(m, dmg);
}

// ---- lunge (land B)
/** How far through its rippling a lunger is (0 .. 1 as it bursts), or -1 when it is not under. */
export function lungeWindup(now: number, m: Monster): number {
  if (m.lungeOff === undefined || now >= m.lungeOff) return -1;
  return Math.max(0, Math.min(1, 1 - (m.lungeOff - now) / LUNGE_WIND));
}

/** Is (x, y) within the ripples of a lunger about to burst? */
export function inRipples(g: Game, x: number, y: number, pad = 0): boolean {
  for (const m of hazardMonsters(g)) if (m.lungeOff !== undefined && dist(x, y, m.lungeX!, m.lungeY!) <= lungeRadius(m) + pad) return true;
  return false;
}

/** Where a lunger's quarry stands, or null when there is none to lunge at: dead, gone, out of its leash or somewhere safe. */
function quarryUp(g: Game, m: Monster): { x: number; y: number } | null {
  const t = g.posOf(m.target!);
  return t && !g.world.safeAt(t.x, t.y) && dist(m.x, m.y, t.x, t.y) <= LEASH ? t : null;
}

/** The quarry slipped away while it was under: it comes up where it sank, strikes nobody, and waits out the cooldown. */
function lungeDrop(g: Game, m: Monster) {
  m.burrowUntil = m.lungeOff = m.lungeX = m.lungeY = m.lungeWide = undefined;
  m.lungeAt = g.now + LUNGE_CD;
}

function lungeTick(g: Game, m: Monster): boolean {
  const now = g.now;
  if (!m.target) {
    if (m.lungeOff !== undefined) m.burrowUntil = undefined;
    m.lungeAt = m.lungeOff = m.lungeX = m.lungeY = m.lunges = m.lungeWide = undefined;
    return false;
  }
  if (m.lungeOff !== undefined) {
    if (now < m.lungeOff) return true; // under: it holds, unseen, unstruck
    if (quarryUp(g, m)) lungeBurst(g, m);
    else lungeDrop(g, m);
    return false;
  }
  if (m.lungeAt === undefined) {
    m.lungeAt = now + LUNGE_FIRST;
    return false;
  }
  const t = now < m.lungeAt || g.world.safeAt(m.x, m.y) ? null : quarryUp(g, m);
  if (!t) return false;
  m.lunges = (m.lunges ?? 0) + 1;
  m.lungeWide = m.lunges % LUNGE_WIDE_EVERY === 0 || undefined;
  m.lungeOff = now + LUNGE_WIND;
  m.lungeX = t.x;
  m.lungeY = t.y;
  m.burrowUntil = m.lungeOff + 1; // out of sight (a stirring in the water) until it bursts
  markHazard(g, m);
  g.floatSeen(m.x, m.y - 1.1 * m.size, m.lungeWide ? 'sinks deep, the water heaves…' : 'sinks…', '#bfe0e8', false, true);
  return true;
}

/** It bursts up at the ringed spot: everyone within its ripples is struck once. */
function lungeBurst(g: Game, m: Monster) {
  const [x, y] = [m.lungeX!, m.lungeY!];
  const dmg = m.dmg * ((m.lunges ?? 1) === 1 ? LUNGE_FIRST_MUL : LUNGE_MUL);
  const R = lungeRadius(m);
  m.burrowUntil = undefined;
  if (g.world.walkable(x, y)) {
    m.x = x;
    m.y = y;
  }
  g.addFx('slam', x, y, String(R / 2));
  let struck = false;
  for (const ref of victims(g, (vx, vy) => dist(vx, vy, x, y) <= R && !g.world.safeAt(vx, vy))) {
    floatOnPlayer(g, ref, 'Lunge!', '#bfe0e8');
    g.monsterStrike(m, ref, dmg, true);
    struck = true;
  }
  if (struck && m.elite) eliteOnHit(m, dmg);
  m.lungeOff = m.lungeX = m.lungeY = m.lungeWide = undefined;
  m.lungeAt = g.now + LUNGE_CD;
}

// ------------------------------------------------------------------ Realm 2.0, land D (map2 §2.12)
// ---- dust
/** How far through its shedding a duster is (0 .. 1 the dust settles), or -1 when it is not. */
export function dustWindup(now: number, m: Monster): number {
  if (m.dustOff === undefined || now >= m.dustOff) return -1;
  return Math.max(0, Math.min(1, 1 - (m.dustOff - now) / DUST_WIND));
}

/** Is (x, y) where this duster's dust will settle (in its ring, out of the light under its lamp)? */
export function inDustOf(m: Monster, x: number, y: number): boolean {
  const d = dist(x, y, m.x, m.y);
  return d <= DUST_R && d > DUST_LIGHT;
}

function dustTick(g: Game, m: Monster, dt: number): boolean {
  const now = g.now;
  if (m.dusted && now >= m.dustUntil!) m.dusted = m.dustUntil = undefined;
  if (!m.target) {
    m.dustAt = m.dustOff = undefined;
    return false;
  }
  const t = g.posOf(m.target);
  if (m.dustOff !== undefined) {
    if (now < m.dustOff) {
      // it drifts back from its quarry, the ring and the lamplight with it
      const d = t ? dist(m.x, m.y, t.x, t.y) : 0;
      if (t && d > 1e-3) {
        const k = (DUST_DRIFT * dt) / d;
        g.moveEntity(m, (m.x - t.x) * k, (m.y - t.y) * k);
        m.face = Math.sign(t.x - m.x) || m.face;
      }
      return true;
    }
    settleDust(g, m);
    return false;
  }
  if (m.dustAt === undefined) {
    m.dustAt = now + DUST_FIRST;
    return false;
  }
  if (now < m.dustAt || !t || dist(m.x, m.y, t.x, t.y) > DUST_RANGE || g.world.safeAt(t.x, t.y) || g.world.safeAt(m.x, m.y)) return false;
  m.dustOff = now + DUST_WIND;
  m.atkTimer = Math.max(m.atkTimer, DUST_WIND + 0.3);
  markHazard(g, m);
  g.floatSeen(m.x, m.y - 1.1 * m.size, 'drifts back, shedding dust…', '#ffe08a', false, true);
  return true;
}

/** The dust settles: it clings to everyone in the ring but those under the lamp. */
function settleDust(g: Game, m: Monster) {
  m.dustOff = undefined;
  m.dustAt = g.now + DUST_CD;
  const hit = victims(g, (x, y) => inDustOf(m, x, y) && !g.world.safeAt(x, y));
  if (!hit.length) return;
  m.dusted = hit;
  m.dustUntil = g.now + DUST_TIME;
  const dmg = m.dmg * DUST_MUL;
  for (const ref of hit) {
    floatOnPlayer(g, ref, 'Dusted!', '#ffe08a');
    g.monsterStrike(m, ref, dmg, false);
  }
  if (m.elite) eliteOnHit(m, dmg);
}

// ---- thrum
/** How far a thrummer's throat has swelled (0 .. 1 it booms), or -1 when it is not swelling. */
export function thrumWindup(now: number, m: Monster): number {
  const P = m.thrum;
  if (!P || now >= P.off) return -1;
  return Math.max(0, Math.min(1, 1 - (P.off - now) / P.wind));
}

/** Does something solid (a trunk, a rock, a wall: not water) stand on tile (tx, ty)? */
function stands(w: WorldLike, tx: number, ty: number): boolean {
  if (w.walkable(tx, ty)) return false;
  const t = w.tile(tx, ty);
  return t !== T.WATER && t !== T.DEEP && t !== T.LAVA;
}

/** How far a pulse from (x, y) rolls along (ux, uy), up to `want` tiles, before something solid stops it. */
export function pulseReach(w: WorldLike, x: number, y: number, ux: number, uy: number, want: number): number {
  const ox = Math.floor(x);
  const oy = Math.floor(y);
  for (let d = 0.15; d < want; d += 0.15) {
    const tx = Math.floor(x + ux * d);
    const ty = Math.floor(y + uy * d);
    if ((tx !== ox || ty !== oy) && stands(w, tx, ty)) return d;
  }
  return want;
}

/** Will the pulse find (x, y): within its reach, with nothing solid between? */
export function inPulse(w: WorldLike, P: Pulse, x: number, y: number, pad = 0): boolean {
  const d = dist(P.x, P.y, x, y);
  if (d > THRUM_R + pad) return false;
  if (d < 1e-3) return true;
  return pulseReach(w, P.x, P.y, (x - P.x) / d, (y - P.y) / d, d) >= d;
}

function thrumTick(g: Game, m: Monster): boolean {
  const now = g.now;
  const P = m.thrum;
  if (P) {
    // it braces (no step, no swing) while its throat swells and until the pulse is spent
    if (now < P.off) {
      const t = m.target ? g.posOf(m.target) : null;
      if (t) m.face = Math.sign(t.x - m.x) || m.face;
      return true;
    }
    rollPulse(g, m, P);
    if (P.at < THRUM_R) return true;
    if (P.again && m.target) {
      m.thrum = { x: P.x, y: P.y, off: now + THRUM_GAP, wind: THRUM_GAP, at: 0, hit: [] };
      g.floatSeen(m.x, m.y - 1.1 * m.size, 'and again…', '#f0c08a', false, true);
      return true;
    }
    m.thrum = undefined;
    m.thrumAt = now + THRUM_CD;
    m.atkTimer = Math.max(m.atkTimer, THRUM_REST);
    return false;
  }
  if (!m.target) {
    m.thrumAt = m.thrums = undefined;
    return false;
  }
  if (m.thrumAt === undefined) {
    m.thrumAt = now + THRUM_FIRST;
    return false;
  }
  const t = g.posOf(m.target);
  if (now < m.thrumAt || !t || dist(m.x, m.y, t.x, t.y) > THRUM_RANGE || g.world.safeAt(t.x, t.y) || g.world.safeAt(m.x, m.y)) return false;
  m.thrums = (m.thrums ?? 0) + 1;
  const again = m.thrums % THRUM_TWICE_EVERY === 0;
  m.thrum = { x: m.x, y: m.y, off: now + THRUM_WIND, wind: THRUM_WIND, at: 0, hit: [], ...(again ? { again } : {}) };
  markHazard(g, m);
  g.floatSeen(m.x, m.y - 1.1 * m.size, again ? 'its throat swells, twice over…' : 'its throat swells…', '#f0c08a', false, true);
  return true;
}

/**
 * The pulse rolls on: whoever its front has come past, with nothing solid between, is struck and thrown back. Each is
 * judged once, the first time they are behind it (`hit`: struck or sheltered), so running into it is no way through.
 */
function rollPulse(g: Game, m: Monster, P: Pulse) {
  const a0 = P.at;
  const a1 = Math.min(THRUM_R, Math.max(a0, (g.now - P.off) * THRUM_SPEED));
  P.at = a1;
  const dmg = m.dmg * (m.thrums === 1 ? THRUM_FIRST_MUL : THRUM_MUL);
  let struck = false;
  for (const ref of victims(g, (x, y) => dist(P.x, P.y, x, y) <= a1)) {
    if (P.hit.includes(ref)) continue;
    P.hit.push(ref);
    const p = g.posOf(ref);
    if (!p || g.world.safeAt(p.x, p.y) || !inPulse(g.world, P, p.x, p.y)) continue;
    throwBack(g, P, p);
    floatOnPlayer(g, ref, 'Thrown back!', '#f0c08a');
    g.monsterStrike(m, ref, dmg, false);
    struck = true;
  }
  if (struck && m.elite) eliteOnHit(m, dmg);
}

/** Thrown THRUM_THROW tiles straight away from the pulse's heart, or until something is in the way. */
function throwBack(g: Game, P: Pulse, p: { x: number; y: number }) {
  const d = dist(P.x, P.y, p.x, p.y);
  const ux = d > 1e-3 ? (p.x - P.x) / d : 1;
  const uy = d > 1e-3 ? (p.y - P.y) / d : 0;
  for (let k = 0; k < THRUM_THROW / 0.2 - 1e-9; k++) g.moveEntity(p, ux * 0.2, uy * 0.2);
}

// ------------------------------------------------------------------ Realm 2.0, land G (map2 §2.12)
// ---- ringfire
/** How far round its circle a ring-runner is (0 not off yet .. 1 it closes). */
export const ringRun = (now: number, R: FireRing) => Math.max(0, Math.min(1, (now - R.off) / (R.end - R.off)));

/** The point of the circle `u` (0..1) of the way round. */
export function ringPoint(R: FireRing, u: number): [number, number] {
  const a = R.a0 + R.dir * u * Math.PI * 2;
  return [R.x + Math.cos(a) * R.r, R.y + Math.sin(a) * R.r];
}

/** Is (x, y) inside a circle about to burn, of any ring-runner about? */
export function inFireRing(g: Game, x: number, y: number, pad = 0): boolean {
  for (const m of hazardMonsters(g)) if (m.ring && dist(x, y, m.ring.x, m.ring.y) <= m.ring.r + pad) return true;
  return false;
}

/**
 * The circle it would run round (tx, ty), from the point nearest it: the widest on open ground (a few trunks or rocks on
 * the line are no bother, RING_OVER; walls, water and safe ground are); or null.
 */
export function aimRing(g: Game, m: Monster, tx: number, ty: number): FireRing | null {
  const w = g.world;
  const a0 = dist(m.x, m.y, tx, ty) > 0.05 ? Math.atan2(m.y - ty, m.x - tx) : 0;
  const dir = ((m.rings ?? 0) + m.id) % 2 ? 1 : -1;
  for (const r of [RING_R, RING_R_TIGHT]) {
    const R: FireRing = { x: tx, y: ty, r, a0, dir, off: g.now + RING_WIND, end: g.now + RING_WIND + RING_RUN };
    let over = 0;
    for (let k = 0; k < 24 && over <= RING_OVER; k++) {
      const [x, y] = ringPoint(R, k / 24);
      if (w.walkable(Math.floor(x), Math.floor(y)) && !w.safeAt(x, y)) continue;
      const t = w.tile(Math.floor(x), Math.floor(y));
      // (it ends where it starts: that spot must be clear)
      over += !k || t === T.WALL || t === T.WATER || t === T.DEEP || t === T.LAVA || w.safeAt(x, y) ? 99 : 1;
    }
    if (over <= RING_OVER) return R;
  }
  return null;
}

function ringTick(g: Game, m: Monster, dt: number): boolean {
  const now = g.now;
  const t = m.target ? g.posOf(m.target) : null;
  if (!t) {
    // nobody left to ring: the fire dies down
    m.ring = m.ringAt = m.rings = undefined;
    return clamber(g, m, m.homeX, m.homeY, dt);
  }
  const R = m.ring;
  if (R) {
    if (now < R.off) {
      // out to its place on the circle
      const [sx, sy] = ringPoint(R, 0);
      const k = Math.min(1, dt / Math.max(dt, R.off - now));
      m.x += (sx - m.x) * k;
      m.y += (sy - m.y) * k;
      m.face = Math.sign(R.x - m.x) || m.face;
      return true;
    }
    const u = ringRun(now, R);
    const [x, y] = ringPoint(R, u);
    m.face = Math.sign(x - m.x) || m.face;
    m.x = x;
    m.y = y;
    if (u < 1) {
      const way = victims(g, (vx, vy) => dist(vx, vy, x, y) <= RING_TRIP);
      if (way.length) trip(g, m, way[0]);
      return true;
    }
    closeRing(g, m, R);
    return false;
  }
  if (winded(g, m)) return true;
  if (clamber(g, m, t.x, t.y, dt)) return true;
  if (m.ringAt === undefined) {
    m.ringAt = now + RING_FIRST;
    return false;
  }
  if (now < m.ringAt || dist(m.x, m.y, t.x, t.y) > RING_RANGE || g.world.safeAt(t.x, t.y) || g.world.safeAt(m.x, m.y)) return false;
  const ring = aimRing(g, m, t.x, t.y);
  if (!ring) {
    m.ringAt = now + 1;
    return false;
  }
  m.rings = (m.rings ?? 0) + 1;
  m.ring = ring;
  m.atkTimer = Math.max(m.atkTimer, RING_WIND + RING_RUN + 0.4);
  markHazard(g, m);
  g.floatSeen(m.x, m.y - 1.1 * m.size, 'its back kindles…', '#ffb35a', false, true);
  return true;
}

/**
 * Its run cut short on top of a trunk or a rock (no way out of there for a walk): it clambers on over it, onto the open
 * tile that is least out of its way to (tx, ty). True while it does.
 */
function clamber(g: Game, m: Monster, tx: number, ty: number, dt: number): boolean {
  const w = g.world;
  const [cx, cy] = [Math.floor(m.x), Math.floor(m.y)];
  if (w.walkable(cx, cy)) return false;
  let best = Infinity;
  let bx = m.homeX;
  let by = m.homeY;
  for (let y = cy - 3; y <= cy + 3; y++)
    for (let x = cx - 3; x <= cx + 3; x++) {
      if (!w.walkable(x, y) || w.safeAt(x + 0.5, y + 0.5)) continue;
      const d = dist(m.x, m.y, x + 0.5, y + 0.5) + dist(x + 0.5, y + 0.5, tx, ty);
      if (d < best) [best, bx, by] = [d, x + 0.5, y + 0.5];
    }
  const d = dist(m.x, m.y, bx, by);
  const k = d > 0 ? Math.min(1, (m.def.speed * dt) / d) : 0;
  m.face = Math.sign(bx - m.x) || m.face;
  m.x += (bx - m.x) * k;
  m.y += (by - m.y) * k;
  return true;
}

/** Somebody stood in its way: it goes sprawling, its fire out. */
function trip(g: Game, m: Monster, ref: Ref) {
  m.ring = undefined;
  m.ringAt = g.now + RING_CD;
  m.windedUntil = g.now + RING_FALL;
  m.atkTimer = Math.max(m.atkTimer, RING_FALL);
  g.addFx('dig', m.x, m.y);
  g.floatSeen(m.x, m.y - 1.1 * m.size, 'Tripped!', '#c8e0ff', true);
  floatOnPlayer(g, ref, 'Cut off!', '#ffe0a0');
}

/** The circle closes: everyone inside burns. */
function closeRing(g: Game, m: Monster, R: FireRing) {
  m.ring = undefined;
  m.ringAt = g.now + RING_CD;
  const dmg = m.dmg * (m.rings === 1 ? RING_FIRST_MUL : RING_MUL);
  g.addFx('slam', R.x, R.y, R.r.toFixed(2));
  const hit = victims(g, (x, y) => dist(x, y, R.x, R.y) <= R.r && !g.world.safeAt(x, y));
  for (const ref of hit) {
    floatOnPlayer(g, ref, 'Burned!', '#ff9a4a');
    g.monsterStrike(m, ref, dmg, false);
  }
  if (hit.length && m.elite) eliteOnHit(m, dmg);
}

// ---- banner
/** How far through planting its banner a bearer is (0 .. 1 it stands), or -1 when it is not. */
export function plantWindup(now: number, m: Monster): number {
  const B = m.banner;
  if (!B || now >= B.up) return -1;
  return Math.max(0, Math.min(1, 1 - (B.up - now) / BANNER_WIND));
}

/** The kinds a banner can shield: its bearers and their kin. */
const BANNER_KIN = new Set(Object.values(MONSTER).flatMap((d) => (d.behavior === 'banner' ? [d.id, d.rally ?? d.id] : [])));

/** Does a standing banner shield `m` (its bearer, or the bearer's kin, within BANNER_R of the pole)? */
export function underBanner(g: Game, m: Monster): boolean {
  if (!BANNER_KIN.has(m.def.id)) return false;
  // (the raw list: a blow asks this, and must not settle the moment's cached one before it lands)
  for (const b of HAZARDS.get(g.world) ?? NONE) {
    const B = b.banner;
    if (B && !b.dead && g.now >= B.up && (b === m || b.def.rally === m.def.id) && dist(m.x, m.y, B.x, B.y) <= BANNER_R) return true;
  }
  return false;
}

/** Where it plants: BANNER_BACK behind it, away from its quarry; hemmed in there, the side with the most room. */
function plantSpot(g: Game, m: Monster, t: { x: number; y: number }): [number, number] {
  const back = Math.atan2(m.y - t.y, m.x - t.x);
  let best = 0;
  let spot: [number, number] = [m.x, m.y];
  for (const o of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 2.4, -2.4, Math.PI]) {
    const ux = Math.cos(back + o);
    const uy = Math.sin(back + o);
    const len = laneReach(g, m.x, m.y, ux, uy, BANNER_BACK);
    if (len > best) {
      best = len;
      spot = [m.x + ux * len, m.y + uy * len];
    }
    if (best >= BANNER_BACK - 0.3) break;
  }
  return spot;
}

function bannerTick(g: Game, m: Monster, dt: number): boolean {
  const now = g.now;
  const t = m.target ? g.posOf(m.target) : null;
  if (!t) {
    m.banner = m.bannerAt = undefined;
    return false;
  }
  const B = m.banner;
  if (B) {
    if (now < B.up) return true; // it plants: no step, no swing
    if (now >= B.until) {
      m.banner = undefined;
      m.bannerAt = now + BANNER_CD;
      return false;
    }
    if (victims(g, (x, y) => dist(x, y, B.x, B.y) <= BANNER_FOOT).length) B.torn = Math.min(1, B.torn + dt / BANNER_TEAR);
    if (B.torn < 1) return false; // it fights on under its banner
    m.banner = undefined;
    m.bannerAt = now + BANNER_REEL + BANNER_CD;
    m.windedUntil = now + BANNER_REEL;
    m.atkTimer = Math.max(m.atkTimer, BANNER_REEL);
    g.addFx('dig', B.x, B.y);
    g.floatSeen(B.x, B.y - 1.2, 'The banner is down!', '#ffd27a', true);
    return true;
  }
  if (winded(g, m)) return true;
  if (m.bannerAt === undefined) {
    m.bannerAt = now + BANNER_FIRST;
    return false;
  }
  if (now < m.bannerAt || dist(m.x, m.y, t.x, t.y) > BANNER_R || g.world.safeAt(m.x, m.y)) return false;
  const [x, y] = plantSpot(g, m, t);
  m.banner = { x, y, up: now + BANNER_WIND, until: now + BANNER_WIND + BANNER_LIFE, torn: 0 };
  m.atkTimer = Math.max(m.atkTimer, BANNER_WIND + 0.3);
  markHazard(g, m);
  g.floatSeen(m.x, m.y - 1.1 * m.size, 'plants the ash banner…', '#ff9a7a', false, true);
  return true;
}

// ---- holding off (the player's auto-attack and adventurers)
/**
 * Should a fighter at (x, y), out of reach of `m`, hold its ground rather than close in? While a siltcoil churns (its
 * whirl would drag them to its jaws), and while a sootshell sulks in its own smoke with the fighter outside the bank
 * (it has to come out).
 */
export function holdOff(g: Game, m: Monster, x: number, y: number): boolean {
  if (m.dragOff !== undefined) return true;
  // (Realm 2.0: a charger pawing over its line, or running it: out of the line, let it come)
  if (m.charge && laneDist(m.charge, x, y) > HURL_HALF + 0.3) return true;
  // (land E: a sweeper with its head down, from out of its arc; a thorn-coat bristling or with its coat up)
  if (m.sweep && g.now < m.sweep.off && !inArc(m.sweep, x, y)) return true;
  if (m.thornUntil !== undefined && g.now < m.thornUntil) return true;
  // (land B: a snapping shell, from out of its ring)
  if (m.shellSnap && shellShut(g.now, m) && dist(x, y, m.x, m.y) > SNAP_R) return true;
  // (the wild: a cairn with its foot up, from out of its ring)
  if (m.stompOff !== undefined && dist(x, y, m.x, m.y) > STOMP_R) return true;
  // (a yoked pair about to run or running, from out of its lane)
  if (m.chain && !inChain(m.chain, x, y, 0.3)) return true;
  // (land D: a duster, from out of its ring; a thrummer, from out of its pulse or in shelter)
  if (m.dustOff !== undefined && dist(x, y, m.x, m.y) > DUST_R) return true;
  if (m.thrum && !inPulse(g.world, m.thrum, x, y)) return true;
  // (land G: a ring-runner is never chased; whoever is pulling a banner down stays at it)
  if (m.ring) return true;
  if (m.banner && g.now >= m.banner.up && dist(x, y, m.banner.x, m.banner.y) <= BANNER_FOOT) return true;
  const S = m.smoke;
  return !!S && smokeLive(g.now, S) && inSmoke(S, m.x, m.y) && !inSmoke(S, x, y);
}

// ---- reading the ground (adventurers and companions)
/** A stable 0..1 roll per (who, monster, moment): does `who` notice this mark or ember in time? */
export function noticed(id: string, mid: number, at: number, wits: number): boolean {
  let h = Math.imul(mid + 1, 2654435761) ^ Math.imul(Math.floor(at) + 7, 40503);
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000 < wits;
}

/**
 * An adventurer (or companion) standing in a leap's or a swoop's mark, a boulder's lane, on embers, in a web (or where a
 * glob is bound) or in a closing ring of roots it noticed steps out, at `speed` tiles/s (slower in a web; not at all
 * when held fast). Returns true when it spent the frame stepping (the caller skips its swing and its path).
 * `fights`: they are at it; one who is not leaves a banner standing.
 */
export function sidestep(g: Game, who: { id: string; x: number; y: number }, speed: number, dt: number, wits = SIDESTEP_WITS, fights = true): boolean {
  const hz = hazardMonsters(g);
  if (!hz.length || !(dt > 0)) return false;
  const now = g.now;
  speed *= moveMul(g, who.id, who.x, who.y);
  if (!(speed > 0)) return false;
  let ex = 0;
  let ey = 0;
  let near: Monster | null = null;
  let lane = null as Lane | null;
  const push = (cx: number, cy: number, r: number) => {
    const d = dist(who.x, who.y, cx, cy);
    const w = (r - d) / r;
    if (d > 1e-3) {
      ex += ((who.x - cx) / d) * w;
      ey += ((who.y - cy) / d) * w;
    }
  };
  for (const m of hz) {
    if (m.leapOff !== undefined && m.leapX !== undefined) {
      const r = leapRadius(m) + 0.25;
      if (dist(who.x, who.y, m.leapX, m.leapY!) < r && noticed(who.id, m.id, m.leapOff, wits)) {
        push(m.leapX, m.leapY!, r);
        near = m;
      }
    }
    for (const e of m.embers ?? []) {
      if (now - e.at >= EMBER_LIFE - EMBER_TICK) continue;
      const r = EMBER_R + 0.2;
      if (dist(who.x, who.y, e.x, e.y) < r && noticed(who.id, m.id, e.at, wits)) {
        push(e.x, e.y, r);
        near = m;
      }
    }
    // Monsters 6: a swooper's mark, a glob's spot, its webs, a snagroot's ring (out, away from its feet)
    if (m.swoopOff !== undefined && m.swoopX !== undefined) {
      const r = swoopRadius(m) + 0.25;
      if (dist(who.x, who.y, m.swoopX, m.swoopY!) < r && noticed(who.id, m.id, m.swoopOff, wits)) {
        push(m.swoopX, m.swoopY!, r);
        near = m;
      }
    }
    if (m.webOff !== undefined && m.webX !== undefined) {
      const r = WEB_R + 0.25;
      if (dist(who.x, who.y, m.webX, m.webY!) < r && noticed(who.id, m.id, m.webOff, wits)) {
        push(m.webX, m.webY!, r);
        near = m;
      }
    }
    for (const w of m.webs ?? []) {
      if (now - w.at >= WEB_LIFE - 0.5) continue;
      const r = WEB_R + 0.2;
      if (dist(who.x, who.y, w.x, w.y) < r && noticed(who.id, m.id, w.at, wits)) {
        push(w.x, w.y, r);
        near = m;
      }
    }
    if (m.rootOff !== undefined) {
      const r = rootRadius(m) + 0.3;
      if (dist(who.x, who.y, m.x, m.y) < r && noticed(who.id, m.id, m.rootOff, wits)) {
        push(m.x, m.y, r);
        near = m;
      }
    }
    // Monsters 7: a siltcoil's whirl (out, away from its jaws), a sootshell's breath and its bank of smoke (well clear
    // of the bank while its maker still sulks inside: it has to come out)
    if (m.dragOff !== undefined) {
      const r = dragRadius(m) + 0.2;
      if (dist(who.x, who.y, m.x, m.y) < r && noticed(who.id, m.id, m.dragOff, wits)) {
        push(m.x, m.y, r);
        near = m;
      }
    }
    if (m.smokeOff !== undefined) {
      const r = smokeRadius(m) + 0.25;
      if (dist(who.x, who.y, m.x, m.y) < r && noticed(who.id, m.id, m.smokeOff, wits)) {
        push(m.x, m.y, r);
        near = m;
      }
    }
    const S = m.smoke;
    if (S && now - S.at < SMOKE_LIFE - 0.5) {
      const r = S.r + 0.25 + (inSmoke(S, m.x, m.y) ? SMOKE_CLEAR : 0);
      if (dist(who.x, who.y, S.x, S.y) < r && noticed(who.id, m.id, S.at, wits)) {
        push(S.x, S.y, r);
        near = m;
      }
    }
    // a boulder's lane (or a charger's line: Realm 2.0), ahead of the boulder: out to the side, away from its middle
    const out = (L: Lane) => {
      const r = HURL_HALF + 0.3;
      if (laneDist(L, who.x, who.y) < r && noticed(who.id, m.id, L.off, wits)) {
        const c = Math.max(L.at, Math.min(L.len, (who.x - L.x0) * L.ux + (who.y - L.y0) * L.uy));
        push(L.x0 + L.ux * c, L.y0 + L.uy * c, r);
        near = m;
        lane = L;
      }
    };
    for (const L of hurlLanes(m)) out(L);
    if (m.charge) out(m.charge);
    // the wild: a yoked pair's lane (as wide as their chain; once for the two of them), out by its nearer side
    const C = m.chain;
    if (C && m.id === C.lead && inChain(C, who.x, who.y, 0.3) && noticed(who.id, m.id, C.off, wits)) {
      const s = (who.y - C.y0) * C.ux - (who.x - C.x0) * C.uy >= 0 ? 1 : -1;
      ex -= C.uy * s;
      ey += C.ux * s;
      near = m;
      lane = C;
    }
    // Realm 2.0, land C: a volleyer's spokes still to loose (out to the side), a wave on its way (into its maker's lee)
    if (m.volley) for (const L of volleyLanes(m)) out(L);
    // land E: out of a sweeper's arc (round behind it), back off a thorn-coat that bristles
    const SW = m.sweep;
    if (SW && now < SW.off && inArc(SW, who.x, who.y, 0.3) && noticed(who.id, m.id, SW.off, wits)) {
      const bx = SW.x - Math.cos(SW.a) * 1.2;
      const by = SW.y - Math.sin(SW.a) * 1.2;
      const d = dist(who.x, who.y, bx, by);
      if (d > 1e-3) {
        ex += (bx - who.x) / d;
        ey += (by - who.y) / d;
      }
      near = m;
    }
    // (a coat that will burst: out past its wider ring)
    const TR = (m.thornBurst ? THORN_BURST_R : THORN_REACH) + 0.2;
    if (m.thornUntil !== undefined && now < m.thornUntil && dist(who.x, who.y, m.x, m.y) < TR && noticed(who.id, m.id, m.thornUntil, wits)) {
      push(m.x, m.y, TR);
      near = m;
    }
    // land B: out of a lunger's ripples
    if (m.lungeOff !== undefined && now < m.lungeOff && dist(who.x, who.y, m.lungeX!, m.lungeY!) < lungeRadius(m) + 0.2 && noticed(who.id, m.id, m.lungeOff, wits)) {
      push(m.lungeX!, m.lungeY!, lungeRadius(m) + 0.2);
      near = m;
    }
    // land B: out of a snapping shell's ring
    if (m.shellSnap && m.shellUntil !== undefined && now < m.shellUntil && dist(who.x, who.y, m.x, m.y) < SNAP_R + 0.2 && noticed(who.id, m.id, m.shellUntil, wits)) {
      push(m.x, m.y, SNAP_R + 0.2);
      near = m;
    }
    // the wild: out of the ring of a cairn's foot
    if (m.stompOff !== undefined && now < m.stompOff && dist(who.x, who.y, m.x, m.y) < STOMP_R + 0.2 && noticed(who.id, m.id, m.stompOff, wits)) {
      push(m.x, m.y, STOMP_R + 0.2);
      near = m;
    }
    // land D: with a duster's lamp when close enough to keep up with it, else out of its ring; out of a pulse's reach
    const toward = (x: number, y: number) => {
      const d = dist(who.x, who.y, x, y);
      if (d < 1e-3) return;
      ex += (x - who.x) / d;
      ey += (y - who.y) / d;
      near = m;
    };
    if (m.dustOff !== undefined && now < m.dustOff && noticed(who.id, m.id, m.dustOff, wits)) {
      const d = dist(who.x, who.y, m.x, m.y);
      if (d > DUST_LIGHT * 0.7 && d < DUST_LIGHT + 1) toward(m.x, m.y);
      else if (d >= DUST_LIGHT + 1 && d < DUST_R + 0.2) {
        push(m.x, m.y, DUST_R + 0.2);
        near = m;
      }
    }
    if (m.thrum && inPulse(g.world, m.thrum, who.x, who.y, 0.3) && noticed(who.id, m.id, m.thrum.off, wits)) {
      push(m.thrum.x, m.thrum.y, THRUM_R + 0.3);
      near = m;
    }
    // land G: out of a circle about to burn; to the foot of a banner, to pull it down
    if (m.ring && dist(who.x, who.y, m.ring.x, m.ring.y) < m.ring.r + 0.3 && noticed(who.id, m.id, m.ring.end, wits)) {
      push(m.ring.x, m.ring.y, m.ring.r + 0.3);
      near = m;
    }
    const BN = m.banner;
    if (fights && BN && now >= BN.up && noticed(who.id, m.id, BN.up, wits)) {
      const d = dist(who.x, who.y, BN.x, BN.y);
      if (d > BANNER_FOOT * 0.7 && d <= BANNER_R) toward(BN.x, BN.y);
    }
    const W = m.surge;
    if (W && inSurge(W, who.x, who.y, 0.3) && noticed(who.id, m.id, W.off, wits)) {
      const lx = W.x + W.ux * SURGE_LEE_LEN * 0.4;
      const ly = W.y + W.uy * SURGE_LEE_LEN * 0.4;
      const d = dist(who.x, who.y, lx, ly);
      if (d > 1e-3) {
        ex += (lx - who.x) / d;
        ey += (ly - who.y) / d;
      }
      near = m;
    }
  }
  if (!near) return false;
  let l = Math.hypot(ex, ey);
  if (l < 1e-3) {
    // dead centre (or between two pulls): step to one side of the lane, or of the line to the monster
    const dx = lane ? lane.ux : near.x - who.x;
    const dy = lane ? lane.uy : near.y - who.y;
    const s = noticed(who.id, near.id, 0, 0.5) ? 1 : -1;
    ex = -dy * s || s;
    ey = dx * s;
    l = Math.hypot(ex, ey);
  }
  // a wall in the way: slide along it, to whichever side is open (out of a lane: the other side)
  const step = speed * dt;
  const ux = ex / l;
  const uy = ey / l;
  for (const [dx, dy] of lane ? [[ux, uy], [-ux, -uy], [-uy, ux], [uy, -ux]] : [[ux, uy], [-uy, ux], [uy, -ux]]) {
    const ox = who.x;
    const oy = who.y;
    g.moveEntity(who, dx * step, dy * step);
    if (Math.hypot(who.x - ox, who.y - oy) > step * 0.4) break;
  }
  return true;
}

/** Is `m` gathering itself for any of these blows right now (its mark is on the ground)? */
export const windingUp = (now: number, m: Monster): boolean =>
  [leapWindup, heaveWindup, swoopWindup, webWindup, rootWindup, dragWindup, smokeWindup, chargeWindup, rallyWindup, volleyWindup, surgeWindup, sweepWindup, thornWindup, burstWindup, snapWindup, lungeWindup, dustWindup, thrumWindup, plantWindup, stompWindup, chainWindup].some((up) => up(now, m) >= 0);
