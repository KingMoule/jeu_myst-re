import { RNG } from '../core/rng';
import { dist } from '../core/util';
import { MAT, MATERIALS } from '../data/items';
import { SKILL_BY_ID } from '../data/skills';
import { countMat, removeMat } from './inventory';
import { bestAsk, bestBid, placeOrder } from './market';
import { CONTRACT_GOODS, PATRON_BY_ID, PATRONS, REP_TIERS, agentRep, agentRepOf, contractsOf, hasPerk, playerRep, playerRepFor, qtyName, repOf, repTier, type Patron } from './contracts';
import { adjustBond } from './bonds';
import { RECIPE, type Recipe } from '../data/recipes';
import type { AgentState, GameState } from './state';
import type { Game } from './game';
import { SOLO_REF, actorOf, charOf, isPlayerRef, mine, refOf, type PlayerWorld } from './actor';

/**
 * Patron gatherings (Contracts 5.0): now and then a patron hosts an event by the Contract Board — a feast, a
 * bell-raising, a dedication. It is announced ahead, lasts a while, and anyone may come. Adventurers who stand well
 * with the host walk over, bring a gift (from their bags, or bought at the Trading Post on the way) and win a little
 * regard. The player can attend and give too, for standing and a small thank-you. Every line comes from a real arrival.
 */

export interface Gathering {
  id: number;
  /** Host patron id. */
  patron: string;
  /** Where guests gather (a tile near the Contract Board). */
  x: number;
  y: number;
  /** World time it opens (it is announced GATHER_LEAD earlier) and ends. */
  at: number;
  ends: number;
  /** Units of goods given, by guest ('player' or agent id). */
  by: Record<string, number>;
  /** Guests who came (agent ids, 'player'). */
  came: string[];
  /** Gift standing the player earned here so far (before the host perk), toward GATHER_REP_CAP. */
  repGiven?: number;
  /** S3.4b: the same for every other player, by ref (`repGiven` is the solo player's: `giftRepOf`). */
  repBy?: Record<string, number>;
  done?: boolean;
  /** Called early and paid for by this guest: 'player', or an adventurer's id (Contracts 7.0). */
  sponsor?: string;
  /** An adventurer sponsor's name, kept so the toast still names them if they leave the realm (Contracts 7.0). */
  sponsorName?: string;
}

/** A gathering that took place (newest first, capped), for the board and the Chronicle. */
export interface GatheringLog {
  t: number;
  patron: string;
  guests: number;
  gifts: number;
  /** Guest of honour (most generous), by name. */
  top?: string;
  /** The solo player came. */
  you?: boolean;
  /** S3.4b: the other players who came, by ref. */
  who?: string[];
  /** Sponsored by (a name). */
  sponsor?: string;
}

export interface GatheringKind {
  /** Name without the article ("Bell-Raising"); written as "the Bell-Raising". */
  name: string;
  icon: string;
  color: string;
  purpose: string;
  /** Goods the host welcomes as gifts (tier 1-2, so everyone can bring something). The last is `special`. */
  wants: string[];
  /** The crafted gift this host prizes most (Contracts 6.0): worth more standing, and guests bring it first. */
  special: string;
}

export const GATHER_KINDS: Record<string, GatheringKind> = {
  quartermaster: { name: 'Muster Supper', icon: '🍖', color: '#e0b070', purpose: 'The Watch is fed before the long night shift.', wants: ['food_minnow', 'food_trout', 'hide', 'log_pine', 'gift_pasty'], special: 'gift_pasty' },
  wynna: { name: 'Lamp-Lighting', icon: '🏮', color: '#ffb060', purpose: 'Every lamp of the Lamp-House is lit at once.', wants: ['log_pine', 'plank_pine', 'essence', 'fish_minnow', 'gift_taper'], special: 'gift_taper' },
  haldric: { name: 'Barrel-Raising', icon: '🛢️', color: '#c89a6a', purpose: 'A new cooperage store is raised, hoop by hoop.', wants: ['plank_pine', 'plank_oak', 'log_oak', 'bar_iron', 'gift_toastcup'], special: 'gift_toastcup' },
  wardens: { name: 'Parapet Vigil', icon: '🛡️', color: '#9ab8d8', purpose: 'The Wardens keep watch on the walls till dawn, and anyone may stand with them.', wants: ['bar_copper', 'bar_iron', 'hide', 'food_trout', 'gift_taper'], special: 'gift_taper' },
  ressa: { name: 'Long-Table Feast', icon: '🍲', color: '#f0a080', purpose: 'Mother Ressa sets the long table for the whole town.', wants: ['fish_minnow', 'fish_trout', 'food_minnow', 'food_trout', 'gift_pasty'], special: 'gift_pasty' },
  bellfounders: { name: 'Bell-Raising', icon: '🔔', color: '#e8c060', purpose: 'A newly cast bell is hauled up into the tower.', wants: ['ore_copper', 'bar_copper', 'ore_iron', 'bar_iron', 'gift_toastcup'], special: 'gift_toastcup' },
  pell: { name: 'Hall Dedication', icon: '📜', color: '#c8b0f0', purpose: 'Archivist Pell dedicates a new wing of the Hall of Records.', wants: ['essence', 'hide', 'plank_oak', 'log_oak', 'gift_taper'], special: 'gift_taper' },
};

/** Task ref of an adventurer on their way to (or at) a gathering. */
export const GATHER_REF = 'gathering';
/** Announced this long before it opens. */
export const GATHER_LEAD = 300;
/** How long a gathering lasts once open. */
export const GATHER_LEN = 1200;
/** Gap between two gatherings (end to next opening). */
const GATHER_GAP: [number, number] = [5400, 10800];
/** Standing for coming at all (player / adventurer). */
export const GATHER_ATTEND_REP = 4;
const AGENT_ATTEND_REP = 2;
/** Most gift standing one guest can earn at one gathering (the host perk doubles it). */
export const GATHER_REP_CAP = 30;
const AGENT_REP_CAP = 15;
/** Most units the player may give at one gathering. */
export const GATHER_PLAYER_CAP = 12;
/** Thanks paid to the player per unit given, as a share of the goods' base value. */
export const GATHER_THANKS = 0.6;
/** Extra standing for the guest of honour. */
export const GATHER_HONOUR_REP = 6;
/** How close the player must be to the gathering to give (tiles). */
export const GATHER_REACH = 8;
const LOG_CAP = 6;
/** Gift standing per unit: the host's prized crafted gift / tier-2 goods / tier-1 goods. */
const SPECIAL_REP = 8;

/** Sponsoring (Contracts 6.0): the player pays to have a patron call a gathering early. */
export const SPONSOR_TIER = 2;
export const SPONSOR_FEE = 600;
/** World seconds between two sponsored gatherings. */
export const SPONSOR_COOLDOWN = 4 * 3600;
/** Standing the sponsor earns when it ends, plus one per guest up to SPONSOR_GUEST_REP. */
export const SPONSOR_REP = 10;
export const SPONSOR_GUEST_REP = 10;
/** Bond an adventurer feels toward the sponsor for a gathering they enjoyed. */
export const SPONSOR_BOND = 2;

/**
 * Adventurers sponsor too (Contracts 7.0): a rich one who stands Trusted with a patron now and then pays the same fee.
 * The cooldown is shared with the player's; on average one tries every AGENT_SPONSOR_MEAN seconds of eligible time.
 */
export const AGENT_SPONSOR_GOLD = 4 * SPONSOR_FEE;
const AGENT_SPONSOR_MEAN = 12 * 3600;
/** Ledger sink for fees paid by adventurers (the player's stay under `sponsorship`). */
export const AGENT_SPONSOR_SINK = 'sponsorship (adventurers)';

/** Gatherings roll their own dice, so they never shift the rest of the simulation's random stream. */
const RNGS = new WeakMap<Game, RNG>();
function rng(g: Game): RNG {
  let r = RNGS.get(g);
  if (!r) RNGS.set(g, (r = new RNG((g.s.seed * 2654435761 + 0x6a7e5) >>> 0)));
  return r;
}

const GOOD = Object.fromEntries(CONTRACT_GOODS.map((x) => [x.mat, x]));

const LINES = {
  bought: ['Two arms, {qty} {mat}, one {event} to get to. Bought and paid for.', 'I nearly forgot the gift. {qty} {mat} off the post, and nobody at the {event} need know.', '{qty} {mat} from the post, for the {event}. It is the thought. The thought cost me.', 'Picked up {qty} {mat} at the post on the way to the {event}. Can\'t come empty-handed.', 'Bought {qty} {mat} as a gift for the {event}. Never greet a host empty-handed.'],
  bag: ['{qty} {mat} out of my own bag and onto the table. That is the {event} for you.', 'Gave {patron} {qty} {mat}. They counted. Politely.', 'Came to the {event} with {qty} {mat}, leaving with a full belly.', 'My {qty} {mat} went to {patron}. I got a nod. A good nod.', '{qty} {mat} is what I had, so {qty} {mat} is what the {event} got.', 'Brought {qty} {mat} for the {event}. Our hosts looked pleased!', '{qty} {mat} for the {event}. Good to see so many faces.', 'Left {qty} {mat} with {patron}. A fine {event}.'],
  none: ['Nothing in my bag for the {event} but crumbs. I brought the crumbs.', 'At the {event}, clapping loudly, so nobody asks what I brought.', 'Came to the {event} with empty hands but a full heart.', 'Just here for the {event}. Who brought the good stuff?'],
};

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
export const gatheringName = (G: { patron: string }) => `the ${GATHER_KINDS[G.patron]?.name ?? 'Gathering'}`;

function ensure(s: GameState) {
  const C = s.contracts;
  if (!Array.isArray(C.gatherLog)) C.gatherLog = [];
  if (!Number.isInteger(C.gatherNextId) || C.gatherNextId! < 1) C.gatherNextId = 1;
  return C;
}

/** The gathering announced or under way (not finished), if any. */
export function currentGathering(s: GameState): Gathering | null {
  const G = s.contracts.gathering;
  return G && !G.done && s.time < G.ends ? G : null;
}

/** The gathering under way right now (opened, not finished). */
export function openGathering(s: GameState): Gathering | null {
  const G = currentGathering(s);
  return G && s.time >= G.at ? G : null;
}

/** A walkable tile near the Contract Board where guests gather. */
function spot(g: Game): [number, number] {
  const st = g.world.stations.find((x) => x.id === 'contracts');
  const bx = st ? st.x : 100;
  const by = st ? st.y : 100;
  for (const [dx, dy] of [[-3, 1], [-3, 2], [-4, 1], [-2, 2], [-4, 2], [-3, 0], [0, 2], [0, 1]]) if (g.world.walkable(bx + dx, by + dy)) return [bx + dx, by + dy];
  return [bx, by];
}

function newGathering(g: Game, id: number, opens: number): Gathering {
  const s = g.s;
  const r = new RNG((s.seed * 2246822519 + id * 3266489917 + 0x6a7e) >>> 0);
  const last = s.contracts.gatherLog?.[0]?.patron;
  const pool = PATRONS.filter((p) => p.id !== last);
  const p = r.pick(pool.length ? pool : PATRONS);
  const [x, y] = spot(g);
  return { id, patron: p.id, x, y, at: opens, ends: opens + GATHER_LEN, by: {}, came: [] };
}

const wantsText = (k: GatheringKind) => k.wants.map((m) => MAT[m].name).join(', ');

function announce(g: Game, H: Gathering) {
  const P = PATRON_BY_ID[H.patron];
  const k = GATHER_KINDS[H.patron];
  const mins = Math.max(1, Math.round((H.at - g.s.time) / 60));
  const who = sponsorName(g, H);
  const by = who ? `, sponsored by ${who},` : '';
  g.say('', `${k.icon} ${cap(P.name)} will host the ${k.name}${by} by the Contract Board in ${mins} minute${mins > 1 ? 's' : ''}. ${k.purpose} Guests are welcome; gifts of ${wantsText(k)} win their regard (${MAT[k.special].name} most of all).`, 'event', k.color);
  g.eachPlayer(() => g.toast(`${k.icon} ${cap(P.name)}: the ${k.name} soon`, k.color));
}

/** Schedules, opens and closes gatherings; offline (`quiet`), adventurers arrive abstractly. Called every few seconds. */
export function tickGatherings(g: Game, dt: number, quiet: boolean) {
  const s = g.s;
  const C = ensure(s);
  const now = s.time;
  const G = C.gathering;
  if (G && !G.done && now >= G.ends) closeGathering(g, G, quiet);
  maybeAgentSponsor(g, dt, quiet);
  if (!Number.isFinite(C.gatherNextAt)) C.gatherNextAt = now + new RNG((s.seed ^ 0x6a7e) >>> 0).range(600, 1800);
  if (!currentGathering(s) && now >= C.gatherNextAt! - GATHER_LEAD) {
    const H = newGathering(g, C.gatherNextId!++, Math.max(now, C.gatherNextAt!));
    // an absence longer than the whole event: skip ahead rather than open one already over
    if (H.ends <= now) {
      H.at = now;
      H.ends = now + GATHER_LEN;
    }
    C.gathering = H;
    C.gatherNextAt = H.ends + new RNG((s.seed ^ (H.id * 7919)) >>> 0).range(...GATHER_GAP);
    if (!quiet) announce(g, H);
    g.emit('contracts');
  }
  const O = openGathering(s);
  if (!O) return;
  if (!quiet)
    g.eachPlayer(() => {
      if (!g.delve && !O.came.includes(refOf(g)) && dist(g.p.x, g.p.y, O.x + 0.5, O.y + 0.5) <= 5) playerArrives(g, O);
    });
  if (quiet) {
    // offline: those who would have walked over simply turn up
    const p = Math.min(1, dt / 600);
    for (const a of s.agents) if (a.online && !O.came.includes(a.id) && rng(g).chance(keenness(a, O) * p)) agentArrives(g, a, O, false);
  }
}

/** Who paid for this gathering, by name (a player's or an adventurer's, in the realm or not), or undefined. */
export function sponsorName(g: Game, G: Gathering): string | undefined {
  if (!G.sponsor) return undefined;
  const pa = actorOf(g, G.sponsor);
  return pa ? charOf(g, pa).name : g.sim.byId(G.sponsor)?.name ?? G.sponsorName;
}

function keenness(a: AgentState, G: Gathering): number {
  if (G.sponsor === a.id) return 1;
  const rep = agentRepOf(a, G.patron);
  const base = rep > 0 ? 0.3 + Math.min(0.3, rep / 1000) : 0.04;
  return base + (a.personality === 'casual' ? 0.1 : 0) + (G.sponsor ? 0.08 : 0);
}

function closeGathering(g: Game, G: Gathering, quiet: boolean) {
  G.done = true;
  const C = ensure(g.s);
  C.gatherings = (C.gatherings ?? 0) + 1;
  const P = PATRON_BY_ID[G.patron];
  const k = GATHER_KINDS[G.patron];
  const ranked = Object.entries(G.by).filter(([id, q]) => q > 0 && (isPlayerRef(id) || g.sim.byId(id))).sort((x, y) => y[1] - x[1]);
  const gifts = Object.values(G.by).reduce((t, q) => t + q, 0);
  let top: string | undefined;
  const id = ranked[0]?.[0];
  const pt = actorOf(g, id);
  if (id && P) {
    if (isPlayerRef(id)) {
      top = pt ? charOf(g, pt).name : (id === G.sponsor && G.sponsorName) || 'an absent wayfarer';
      playerRepFor(g, id, P.name, GATHER_HONOUR_REP);
    } else {
      const a = g.sim.byId(id)!;
      top = a.name;
      agentRep(g, a, P.name, GATHER_HONOUR_REP, !quiet);
      g.sim.recordDeed(a, `Was guest of honour at ${P.name}'s ${k.name}.`);
    }
  }
  const sponsor = sponsorName(g, G);
  if (G.sponsor && isPlayerRef(G.sponsor) && P) {
    const pts = SPONSOR_REP + Math.min(SPONSOR_GUEST_REP, G.came.filter((x) => x !== G.sponsor).length);
    playerRepFor(g, G.sponsor, P.name, pts);
    const ps = actorOf(g, G.sponsor);
    if (!quiet && ps) g.withActor(ps, () => g.toast(`${k.icon} ${cap(P.name)} thanks you for sponsoring the ${k.name} (+${pts} standing)`, k.color));
  } else if (G.sponsor && P) {
    const a = g.sim.byId(G.sponsor);
    if (a) {
      const pts = SPONSOR_REP + Math.min(SPONSOR_GUEST_REP, G.came.filter((x) => x !== a.id).length);
      agentRep(g, a, P.name, pts, !quiet);
      g.sim.recordDeed(a, `Sponsored ${P.name}'s ${k.name} (${G.came.length} guest${G.came.length === 1 ? '' : 's'}).`);
    }
  }
  const who = G.came.filter((x) => x !== SOLO_REF && isPlayerRef(x));
  C.gatherLog!.unshift({ t: Math.round(g.now), patron: G.patron, guests: G.came.length, gifts, ...(top ? { top } : {}), ...(G.came.includes(SOLO_REF) ? { you: true } : {}), ...(sponsor ? { sponsor } : {}), ...(who.length ? { who } : {}) });
  if (C.gatherLog!.length > LOG_CAP) C.gatherLog!.length = LOG_CAP;
  if (!quiet && P) {
    // (said once for everyone: "you" only when nobody else is there to read it; else a toast of their own)
    const alone = g.roster.length === 1;
    g.say('', `${k.icon} The ${k.name} ends: ${G.came.length} guest${G.came.length === 1 ? '' : 's'}, ${gifts} gift${gifts === 1 ? '' : 's'}.${sponsor ? ` Raise a cup to ${sponsor}, who paid for it all.` : ''}${top ? ` A toast from ${P.name}: to ${pt && alone ? 'you' : top}, the most generous guest.` : ''}`, 'event', k.color);
    if (pt && !alone) g.withActor(pt, () => g.toast(`${k.icon} A toast to you, the most generous guest (+${GATHER_HONOUR_REP} standing)`, k.color));
    if (id && !isPlayerRef(id)) {
      const a = g.sim.byId(id);
      if (a?.online && rng(g).chance(0.6)) g.sim.queueLine(a.name, rng(g).pick([`Guest of honour at the ${k.name}? I only brought what I had!`, `Thank you, ${P.name}. Same time next year.`]), 3);
    }
  }
  g.emit('contracts');
}

/** Gift standing for `q` units of `mat` (before the cap). */
function giftRep(mat: string, q: number, G?: Gathering): number {
  if (G && GATHER_KINDS[G.patron]?.special === mat) return q * SPECIAL_REP;
  return q * (MAT[mat].tier >= 2 ? 5 : 3);
}

function playerArrives(g: Game, G: Gathering) {
  G.came.push(refOf(g));
  const P = PATRON_BY_ID[G.patron];
  const k = GATHER_KINDS[G.patron];
  g.toast(`${k.icon} You join the ${k.name} (+${GATHER_ATTEND_REP} standing)`, k.color);
  g.system(`You join ${P.name}'s ${k.name}. Gifts of ${wantsText(k)} can be given at the Contract Board while it lasts.`, k.color);
  playerRep(g, P.name, GATHER_ATTEND_REP);
  g.emit('contracts');
}

/** Units a player (`me`, a player's ref; the UI's own player by default) may still give at this gathering. */
export function playerGiftRoom(G: Gathering, me: string = SOLO_REF): number {
  return Math.max(0, GATHER_PLAYER_CAP - (G.by[me] ?? 0));
}

/** Gift standing player `me` earned at this gathering so far (before the host perk). */
const giftRepOf = (G: Gathering, me: string): number => (me === SOLO_REF ? G.repGiven : G.repBy?.[me]) ?? 0;

/** Standing the player's next `q` units would earn (per-gathering cap and host perk included). */
export function playerGiftRep(s: PlayerWorld, G: Gathering, mat: string, q: number, me: string = SOLO_REF): number {
  const left = Math.max(0, GATHER_REP_CAP - giftRepOf(G, me));
  return Math.min(left, giftRep(mat, q, G)) * (hasPerk(s, G.patron, 'host') ? 2 : 1);
}

/** Gold thanks for `q` units (host perk: +50%). */
export function playerGiftThanks(s: PlayerWorld, G: Gathering, mat: string, q: number): number {
  return Math.round(MAT[mat].baseValue * q * GATHER_THANKS * (hasPerk(s, G.patron, 'host') ? 1.5 : 1));
}

export type GiveResult = { ok: boolean; msg: string; rep?: number; gold?: number };

/** The player gives up to the room left of `mat` from their bags at the gathering. */
export function playerGive(g: Game, mat: string): GiveResult {
  const s = g.s;
  const G = openGathering(s);
  if (!G) return { ok: false, msg: 'No gathering is under way.' };
  const k = GATHER_KINDS[G.patron];
  if (!k.wants.includes(mat)) return { ok: false, msg: `That is not wanted at the ${k.name}.` };
  if (g.delve || dist(g.p.x, g.p.y, G.x + 0.5, G.y + 0.5) > GATHER_REACH) return { ok: false, msg: `Go to the ${k.name}, by the Contract Board.` };
  const q = Math.min(countMat(g.p.inv, mat), playerGiftRoom(G, refOf(g)));
  if (q <= 0) return { ok: false, msg: playerGiftRoom(G, refOf(g)) <= 0 ? 'You have given all you can at this gathering.' : 'You carry none of that.' };
  if (!G.came.includes(refOf(g))) playerArrives(g, G);
  const rep = playerGiftRep(mine(g), G, mat, q, refOf(g));
  const gold = playerGiftThanks(mine(g), G, mat, q);
  removeMat(g.p.inv, mat, q);
  G.by[refOf(g)] = (G.by[refOf(g)] ?? 0) + q;
  const total = giftRepOf(G, refOf(g)) + giftRep(mat, q, G);
  if (refOf(g) === SOLO_REF) G.repGiven = total;
  else (G.repBy ??= {})[refOf(g)] = total;
  const own = contractsOf(mine(g));
  own.gatherGifts = (own.gatherGifts ?? 0) + q;
  const P = PATRON_BY_ID[G.patron];
  if (rep > 0) playerRep(g, P.name, rep);
  g.credit(refOf(g), gold, 'contract');
  g.ledger('in', 'contracts', gold);
  const good = GOOD[mat];
  const xp = good ? Math.round(good.unitXp * q * 0.3) : 0;
  if (good && xp > 0) g.addXp(good.skill, xp);
  g.toast(`${k.icon} Gift: ${qtyName(mat, q)} — +${rep} standing, +${gold}g${xp ? `, +${xp} ${SKILL_BY_ID[good.skill].name} xp` : ''}`, k.color);
  g.say('', `${g.p.name} brought ${qtyName(mat, q)} to ${P.name}'s ${k.name}.`, 'event', k.color);
  // a guest nearby notices
  const near = g.sim.online().filter((a) => G.came.includes(a.id) && g.now - (a.lastChat ?? 0) > 60);
  if (near.length && q >= 3 && rng(g).chance(0.5)) {
    const a = rng(g).pick(near);
    a.lastChat = g.now;
    g.sim.queueLine(a.name, rng(g).pick([`Well given, ${g.p.name}!`, `${g.p.name} came bearing ${MAT[mat].name}. Now it's a proper ${k.name}.`]), rng(g).range(1.5, 4));
  }
  g.emit('inv');
  g.emit('contracts');
  g.act('give', mat, q, 'gathering');
  return { ok: true, msg: '', rep, gold };
}

/**
 * An adventurer turns up: brings a gift from their bag, or buys one at the Trading Post if they have the coin
 * (real demand on the order book), wins a little regard with the host, remembers it and may say so.
 */
export function agentArrives(g: Game, a: AgentState, G: Gathering, live: boolean) {
  if (G.came.includes(a.id)) return;
  G.came.push(a.id);
  const P: Patron = PATRON_BY_ID[G.patron];
  const k = GATHER_KINDS[G.patron];
  const r = rng(g);
  let mat: string | null = null;
  let bought = false;
  // the host's prized crafted gift first, then whatever they carry most of
  const inBag = k.wants.filter((m) => (a.bag[m] ?? 0) > 0).sort((x, y) => +(y === k.special) - +(x === k.special) || (a.bag[y] ?? 0) - (a.bag[x] ?? 0));
  if (inBag.length) mat = inBag[0];
  else if (r.chance(0.7)) {
    const m = g.s.market;
    const o = r.int(0, k.wants.length - 1);
    const plain = k.wants.filter((w) => w !== k.special);
    for (const w of [k.special, ...plain.map((_, i) => plain[(i + o) % plain.length])]) {
      const ask = bestAsk(m, w);
      if (!ask || ask.owner === a.id || ask.price > MAT[w].baseValue * 1.8) continue;
      const q = Math.min(ask.qty, r.int(1, 3));
      if (a.gold < ask.price * q * 3) continue;
      const before = a.bag[w] ?? 0;
      a.gold -= ask.price * q;
      const got = placeOrder(m, g.settlement, g.now, a.id, 'buy', w, ask.price, q, false);
      if (got > 0 && (a.bag[w] ?? 0) > before) {
        mat = w;
        bought = true;
        break;
      }
    }
  }
  let q = 0;
  if (mat) {
    q = Math.min(a.bag[mat] ?? 0, bought ? a.bag[mat] ?? 0 : r.int(1, 4));
    a.bag[mat] -= q;
    if (a.bag[mat] <= 0) delete a.bag[mat];
    G.by[a.id] = (G.by[a.id] ?? 0) + q;
  }
  const rep = AGENT_ATTEND_REP + (mat && q > 0 ? Math.min(AGENT_REP_CAP, giftRep(mat, q, G)) : 0);
  agentRep(g, a, P.name, rep, live);
  // a good evening out: guests think a little better of whoever paid for it
  if (G.sponsor && G.sponsor !== a.id) adjustBond(a, G.sponsor, SPONSOR_BOND);
  g.sim.recordDeed(a, `Attended ${P.name}'s ${k.name}${mat && q > 0 ? `, bringing ${qtyName(mat, q)}` : ''}.`);
  if (!live || g.sim.isQuiet || !a.online || g.now - (a.lastChat ?? 0) < 40 || !r.chance(0.55)) return;
  a.lastChat = g.now;
  const pool = mat && q > 0 ? (bought ? LINES.bought : LINES.bag) : LINES.none;
  const tpl = (r.pick(pool), g.sim.chatter.own(pool)); // (its own draw stays)
  const text = tpl
    .split('{qty}').join(String(q))
    .split('{mat}').join(mat ? MAT[mat].name : '')
    .split('{event}').join(k.name)
    .split('{Patron}').join(cap(P.name))
    .split('{patron}').join(P.name);
  g.sim.queueLine(a.name, text, r.range(0.5, 3));
}

/** Hook from Sim.chooseTask: an adventurer may decide to walk to the gathering. */
export function gatheringCall(g: Game, a: AgentState): boolean {
  const G = currentGathering(g.s);
  if (!G || G.came.includes(a.id) || g.now > G.ends - 120 || g.now < G.at - GATHER_LEAD * 0.6) return false;
  if (g.sim.rt.get(a.id)?.crafting) return false;
  if (!rng(g).chance(keenness(a, G))) return false;
  const [tx, ty] = nearSpot(g, G);
  if (!g.sim.walk(a, tx, ty)) return false;
  a.task = { kind: 'idle', ref: GATHER_REF, until: Math.min(G.ends, g.now + rng(g).range(420, 780)), tx: G.x, ty: G.y };
  return true;
}

function nearSpot(g: Game, G: Gathering): [number, number] {
  const r = rng(g);
  for (let i = 0; i < 6; i++) {
    const x = G.x + r.int(-2, 2);
    const y = G.y + r.int(-1, 1);
    if (g.world.walkable(x, y)) return [x, y];
  }
  return [G.x, G.y];
}

/** Hook from Sim.updateAgent (idle task with GATHER_REF): walk over, arrive, then mill about until it is time to go. */
export function gatheringAct(g: Game, a: AgentState) {
  const G = currentGathering(g.s);
  const rt = g.sim.rt.get(a.id);
  if (!G || !rt) {
    a.task.until = 0;
    return;
  }
  if (rt.path.length) return;
  const d = dist(a.x, a.y, G.x + 0.5, G.y + 0.5);
  if (d > 3.5) {
    if (rt.think > 0) return;
    rt.think = 3;
    const [tx, ty] = nearSpot(g, G);
    if (!g.sim.walk(a, tx, ty)) a.task.until = 0;
    return;
  }
  if (g.now >= G.at && !G.came.includes(a.id)) agentArrives(g, a, G, true);
  if (rt.think <= 0) {
    rt.think = rng(g).range(5, 14);
    if (rng(g).chance(0.5)) {
      const [tx, ty] = nearSpot(g, G);
      g.sim.walk(a, tx, ty);
    }
  }
}

/** Gatherings that ended since `since`, for the Chronicle. */
export function gatheringStories(s: GameState, since: number): { stories: string[]; lead: { score: number; kind: string; vars: Record<string, string | number> } | null } {
  const done = (s.contracts.gatherLog ?? []).filter((l) => l.t > since && PATRON_BY_ID[l.patron]);
  const stories: string[] = [];
  let lead: { score: number; kind: string; vars: Record<string, string | number> } | null = null;
  for (const l of done.slice(0, 2)) {
    const P = PATRON_BY_ID[l.patron];
    const k = GATHER_KINDS[l.patron];
    stories.push(`Gatherings — ${cap(P.name)} hosted the ${k.name}${l.sponsor ? ` (sponsored by ${l.sponsor})` : ''}: ${l.guests} guest${l.guests === 1 ? '' : 's'} brought ${l.gifts} gift${l.gifts === 1 ? '' : 's'}${l.top ? `, and ${l.top} was toasted as the most generous` : ''}.`);
    if (!lead || l.guests > (lead.vars.n as number)) lead = { score: 8 + Math.min(24, l.guests * 1.5 + l.gifts * 0.3), kind: 'gathering', vars: { Event: k.name, Patron: cap(P.name), n: l.guests, Name: l.top ?? cap(P.name) } };
  }
  return { stories, lead };
}

/** Repair Contracts 5.0 fields on load (all optional): anything malformed is dropped and rebuilt lazily. */
export function sanitizeContracts5(raw: any) {
  const C = raw?.contracts;
  if (!C || typeof C !== 'object') return;
  const G = C.gathering;
  if (G !== undefined) {
    const ok =
      G && typeof G === 'object' && PATRON_BY_ID[G.patron] && GATHER_KINDS[G.patron] && [G.id, G.x, G.y, G.at, G.ends].every(Number.isFinite) &&
      G.by && typeof G.by === 'object' && !Array.isArray(G.by) && Array.isArray(G.came);
    if (!ok) delete C.gathering;
    else {
      G.came = G.came.filter((x: any, i: number, arr: any[]) => typeof x === 'string' && arr.indexOf(x) === i);
      for (const id of Object.keys(G.by)) if (!(Number.isFinite(G.by[id]) && G.by[id] >= 0)) delete G.by[id];
      if (G.repGiven !== undefined && !(Number.isFinite(G.repGiven) && G.repGiven >= 0)) G.repGiven = 0;
      if (G.repBy !== undefined && (!G.repBy || typeof G.repBy !== 'object' || Array.isArray(G.repBy))) delete G.repBy;
      for (const id of Object.keys(G.repBy ?? {})) if (!(Number.isFinite(G.repBy[id]) && G.repBy[id] >= 0)) delete G.repBy[id];
      if (G.sponsor !== undefined && typeof G.sponsor !== 'string') delete G.sponsor;
      if (G.sponsorName !== undefined && typeof G.sponsorName !== 'string') delete G.sponsorName;
    }
  }
  if (C.gatherNextAt !== undefined && !Number.isFinite(C.gatherNextAt)) delete C.gatherNextAt;
  const top = 1 + (C.gathering && Number.isFinite(C.gathering.id) ? C.gathering.id : 0);
  if (C.gatherNextId !== undefined || top > 1) C.gatherNextId = Number.isInteger(C.gatherNextId) && C.gatherNextId >= top ? C.gatherNextId : top;
  if (C.gatherLog !== undefined)
    C.gatherLog = Array.isArray(C.gatherLog)
      ? C.gatherLog.filter((l: any) => l && PATRON_BY_ID[l.patron] && [l.t, l.guests, l.gifts].every(Number.isFinite)).slice(0, LOG_CAP)
      : [];
  for (const l of C.gatherLog ?? []) if (l.sponsor !== undefined && typeof l.sponsor !== 'string') delete l.sponsor;
  // Contracts 6.0: sponsoring
  if (C.sponsorAt !== undefined && !Number.isFinite(C.sponsorAt)) delete C.sponsorAt;
  if (C.guestSponsorAt !== undefined && !Number.isFinite(C.guestSponsorAt)) delete C.guestSponsorAt;
  // a cooldown stamped after the realm's own clock (a damaged save) would block sponsoring for ever: it restarts now
  const clock = Number.isFinite(raw.time) ? raw.time : 0;
  for (const f of ['sponsorAt', 'agentSponsorAt', 'guestSponsorAt']) if (Number.isFinite(C[f]) && C[f] > clock) C[f] = clock;
  if (C.sponsored !== undefined && !(Number.isFinite(C.sponsored) && C.sponsored >= 0)) C.sponsored = 0;
  // Contracts 7.0: adventurers sponsor too
  if (C.agentSponsorAt !== undefined && !Number.isFinite(C.agentSponsorAt)) delete C.agentSponsorAt;
  if (C.agentSponsored !== undefined && !(Number.isFinite(C.agentSponsored) && C.agentSponsored >= 0)) C.agentSponsored = 0;
  for (const f of ['gatherings', 'gatherGifts']) if (C[f] !== undefined && !(Number.isFinite(C[f]) && C[f] >= 0)) C[f] = 0;
}

// ---------- Contracts 6.0: sponsoring, and the hosts' prized gifts ----------

/** Why the player cannot sponsor this patron's gathering now ('' = they can). */
export function sponsorBlock(g: Game, patronId: string): string {
  const s = g.s;
  const P = PATRON_BY_ID[patronId];
  if (!P || !GATHER_KINDS[patronId]) return 'Nobody to host it.';
  if (g.delve) return 'Climb back up to the Contract Board first.';
  if (repTier(repOf(mine(g), patronId)) < SPONSOR_TIER) return `Reach ${REP_TIERS[SPONSOR_TIER].name} standing with ${P.name} first.`;
  if (currentGathering(s)) return 'A gathering is already announced.';
  const wait = sponsorWait(s, mine(g));
  if (wait > 0) return 'The patrons need time before another sponsored gathering.';
  if (g.p.gold < SPONSOR_FEE) return `Sponsoring costs ${SPONSOR_FEE}g.`;
  return '';
}

/** World seconds left before the player of `w` may sponsor (again): since their own last one, or an adventurer's. */
export function sponsorWait(s: GameState, w: PlayerWorld = s): number {
  const C = s.contracts;
  const own = w.contracts?.sponsorAt;
  const at = Math.max(Number.isFinite(own) ? own! : -Infinity, Number.isFinite(C.agentSponsorAt) ? C.agentSponsorAt! : -Infinity);
  return Number.isFinite(at) ? Math.max(0, at + SPONSOR_COOLDOWN - s.time) : 0;
}

/** The player pays a patron to host their gathering soon (a gold sink). It is announced at once, opens after the usual lead. */
export function sponsorGathering(g: Game, patronId: string): { ok: boolean; msg: string } {
  const why = sponsorBlock(g, patronId);
  if (why) return { ok: false, msg: why };
  const s = g.s;
  const C = ensure(s);
  const now = s.time;
  g.p.gold -= SPONSOR_FEE;
  g.ledger('out', 'sponsorship', SPONSOR_FEE);
  const [x, y] = spot(g);
  const id = C.gatherNextId!++;
  const H: Gathering = { id, patron: patronId, x, y, at: now + GATHER_LEAD, ends: now + GATHER_LEAD + GATHER_LEN, by: {}, came: [], sponsor: refOf(g), ...(refOf(g) === SOLO_REF ? {} : { sponsorName: g.p.name }) };
  C.gathering = H;
  const own = contractsOf(mine(g));
  own.sponsorAt = now;
  if (refOf(g) !== SOLO_REF) C.guestSponsorAt = now; // (the adventurers wait even once this player has left)
  own.sponsored = (own.sponsored ?? 0) + 1;
  C.gatherNextAt = Math.max(C.gatherNextAt ?? 0, H.ends + new RNG((s.seed ^ (id * 7919)) >>> 0).range(...GATHER_GAP));
  announce(g, H);
  g.system(`You paid ${SPONSOR_FEE}g to sponsor ${PATRON_BY_ID[patronId].name}'s ${GATHER_KINDS[patronId].name}. Its host will thank you when it ends.`, GATHER_KINDS[patronId].color);
  g.emit('gold');
  g.emit('contracts');
  return { ok: true, msg: '' };
}

/** Hook from the sim's shopping list: a guest-to-be with coin wants a gift the host will prize. */
export function gatheringWants(g: Game, a: AgentState, needs: Record<string, number>) {
  const G = currentGathering(g.s);
  if (!G || G.came.includes(a.id) || a.gold < 150 || agentRepOf(a, G.patron) <= 0) return;
  const sp = GATHER_KINDS[G.patron].special;
  needs[sp] = Math.max(needs[sp] ?? 0, 2);
}

const SPECIAL_RECIPES: Recipe[] = Object.values(RECIPE).filter((r) => r.outMat && Object.values(GATHER_KINDS).some((k) => k.special === r.outMat!.id));
/** Perf 3f: is this one of the gift recipes gatheringRecipe looks for (without one among the options it answers null)? */
const SPECIAL_SET = new Set(SPECIAL_RECIPES);
export const isGatheringGift = (r: Recipe) => SPECIAL_SET.has(r);

/** Prized gifts someone is bidding for on the order book (cached per world tick: offline crafting asks often). */
const GIFT_MATS = MATERIALS.filter((m) => m.id.startsWith('gift_')).map((m) => m.id);
const BIDS = new WeakMap<Game, { t: number; mats: Set<string> }>();
function bidsFor(g: Game): Set<string> {
  let c = BIDS.get(g);
  if (!c || c.t !== g.now) {
    // (R2.1: the book's index, gift by gift, not a walk of the whole book; only `has` is asked of the set)
    const mats = new Set<string>();
    for (const id of GIFT_MATS) if (bestBid(g.s.market, id)) mats.add(id);
    BIDS.set(g, (c = { t: g.now, mats }));
  }
  return c.mats;
}

/**
 * Hook from the sim's recipe choice: while a gathering is announced, crafters who can make its host's prized gift
 * often do; between gatherings, they make one when buyers are bidding for it. Own dice (no shift of the sim stream).
 */
export function gatheringRecipe(g: Game, opts: Recipe[]): Recipe | null {
  // (perf 3e: asked on every offline recipe pick, and mostly nobody can make a gift: no list is built then)
  let can: Recipe[] | undefined;
  for (const r of SPECIAL_RECIPES) if (opts.includes(r)) (can ??= []).push(r);
  if (!can) return null;
  const G = currentGathering(g.s);
  const want = G ? can.find((r) => r.outMat!.id === GATHER_KINDS[G.patron].special) : undefined;
  if (want && rng(g).chance(0.45)) return want;
  const bids = bidsFor(g);
  const bid = can.filter((r) => bids.has(r.outMat!.id));
  if (bid.length && rng(g).chance(0.3)) return rng(g).pick(bid);
  return rng(g).chance(0.04) ? rng(g).pick(can) : null;
}

// ---------- Contracts 7.0: adventurers sponsor gatherings too ----------

/** Adventurer sponsoring rolls its own dice too, so it never shifts the gatherings' stream. */
const SRNGS = new WeakMap<Game, RNG>();
function srng(g: Game): RNG {
  let r = SRNGS.get(g);
  if (!r) SRNGS.set(g, (r = new RNG((g.s.seed * 2246822519 + 0x5b0a7) >>> 0)));
  return r;
}

/** The patron an adventurer would sponsor (their best standing at Trusted or above, with a gathering), if any. */
export function agentSponsorPatron(a: AgentState): string | null {
  let best: string | null = null;
  for (const p of PATRONS) {
    if (!GATHER_KINDS[p.id] || repTier(agentRepOf(a, p.id)) < SPONSOR_TIER) continue;
    if (!best || agentRepOf(a, p.id) > agentRepOf(a, best)) best = p.id;
  }
  return best;
}

/** Online adventurers rich and well-regarded enough to sponsor a gathering. */
export function agentSponsorCandidates(g: Game): AgentState[] {
  return g.s.agents.filter((a) => a.online && a.gold >= AGENT_SPONSOR_GOLD && agentSponsorPatron(a) !== null);
}

/**
 * Now and then (own dice, rate scaled by `dt`) a rich adventurer pays a patron to host their gathering, exactly as the
 * player can: same fee, shared cooldown, announced at once (live). Offline (`quiet`) it happens silently and the fee
 * still leaves through the ledger. Returns the sponsor, if one paid.
 */
export function maybeAgentSponsor(g: Game, dt: number, quiet: boolean): AgentState | null {
  const s = g.s;
  // (adventurers wait after any player's gathering, in the game or not, and after their own: all on the realm's record)
  if (currentGathering(s) || sponsorWait(s) > 0 || s.time < (s.contracts.guestSponsorAt ?? -Infinity) + SPONSOR_COOLDOWN) return null;
  if (!srng(g).chance(Math.min(1, dt / AGENT_SPONSOR_MEAN))) return null;
  const pool = agentSponsorCandidates(g);
  if (!pool.length) return null;
  const a = srng(g).pick(pool);
  agentSponsor(g, a, agentSponsorPatron(a)!, quiet);
  return a;
}

/** An adventurer pays the fee and the host announces the gathering (the agent's counterpart of `sponsorGathering`). */
export function agentSponsor(g: Game, a: AgentState, patronId: string, quiet: boolean) {
  const s = g.s;
  const C = ensure(s);
  const now = s.time;
  const P = PATRON_BY_ID[patronId];
  const k = GATHER_KINDS[patronId];
  a.gold -= SPONSOR_FEE;
  g.ledger('out', AGENT_SPONSOR_SINK, SPONSOR_FEE);
  const [x, y] = spot(g);
  const id = C.gatherNextId!++;
  const H: Gathering = { id, patron: patronId, x, y, at: now + GATHER_LEAD, ends: now + GATHER_LEAD + GATHER_LEN, by: {}, came: [], sponsor: a.id, sponsorName: a.name };
  C.gathering = H;
  C.agentSponsorAt = now;
  C.agentSponsored = (C.agentSponsored ?? 0) + 1;
  C.gatherNextAt = Math.max(C.gatherNextAt ?? 0, H.ends + new RNG((s.seed ^ (id * 7919)) >>> 0).range(...GATHER_GAP));
  g.sim.recordDeed(a, `Paid ${SPONSOR_FEE}g for ${P.name} to host the ${k.name}.`);
  if (!quiet) {
    announce(g, H);
    if (!g.sim.isQuiet) {
      a.lastChat = g.now;
      g.sim.queueLine(a.name, srng(g).pick([`The ${k.name} is on me tonight. Come one, come all!`, `I've paid for ${P.name}'s ${k.name}. Bring a gift and a good appetite.`, `${cap(P.name)} has been good to me. Least I can do is fund the ${k.name}.`]), srng(g).range(1.5, 4));
    }
  }
  g.emit('contracts');
}
