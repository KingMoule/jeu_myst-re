import { RNG } from '../core/rng';
import { CROP } from '../data/crops';
import { MAT } from '../data/items';
import type { Game } from './game';
import { countMat, removeMat } from './inventory';
import type { AgentState, GameState } from './state';
import { seasonAt, seasonDef } from './seasons';
import { refOf } from './actor';

/**
 * Granary Orders: the town's kitchens and storehouses pin crop orders on the post by the Tilled Field.
 * Orders never expire and never cost anything. The player gets a quiet head start on each fresh order; after that,
 * any adventurer who walks into the trading post with the goods may fill it instead (and a new one is posted).
 * Rewards are gold (ledger "granary"), Cultivation xp and a few seeds. Crops handed in leave the economy (a sink).
 */

export interface CropOrder {
  id: number;
  patron: string;
  mat: string;
  qty: number;
  gold: number;
  xp: number;
  /** Seeds handed over with the payment. */
  seeds: { id: string; qty: number };
  postedAt: number;
  /** Seasonal orders only: the season index they belong to (they are taken down when it turns). */
  season?: number;
  /** Seasonal orders only: the call's title. */
  title?: string;
}

/** One line of the board's recent history (read by the Chronicle). */
export interface GranaryNote {
  t: number;
  kind: 'post' | 'fill';
  /** Who filled it (player name or adventurer name). */
  who?: string;
  mat: string;
  qty: number;
  gold: number;
  patron: string;
  /** Seasonal call: its title and the season's short name. */
  title?: string;
  season?: string;
}

export interface GranaryState {
  open: CropOrder[];
  nextId: number;
  /** World time when the next order may be posted. */
  nextAt: number;
  /** Orders filled by anyone. */
  filled: number;
  /** Orders the player filled. */
  byPlayer: number;
  /** Orders posted (optional; counted since Cultivation 3.0). */
  posted?: number;
  /** The season's special call (optional): one at a time, taken down when the season turns. */
  seasonal?: CropOrder | null;
  /** World time when the next seasonal call may go up (optional). */
  nextSeasonalAt?: number;
  /** Seasonal calls answered by anyone (optional). */
  seasonalFilled?: number;
  /** Recent fills and seasonal postings, newest last (optional, capped). */
  log?: GranaryNote[];
}

/** World seconds a fresh seasonal call is held for the player. */
export const SEASONAL_HEAD_START = 3600;
/** World seconds between one seasonal call being answered and the next going up (min, max). */
const SEASONAL_GAP: [number, number] = [5400, 10800];
/** No new seasonal call when the season has less than this left. */
const SEASONAL_MIN_LEFT = 3 * 3600;
export const GRANARY_LOG_CAP = 40;

/**
 * Seasonal calls: each season the Granary asks for something particular, in bulk, and pays handsomely for it.
 * `goods` lists what the call may ask for (weights `w`); Moonbarley runs through every season as the realm's staple grain.
 */
export const SEASONAL_CALLS: Record<string, { title: string; patron: string; flavor: string; goods: { mat: string; w: number }[] }> = {
  sapwake: {
    title: 'Seed-Bread for the Saplings',
    patron: 'the Sapwake millers',
    flavor: 'For every sapling set along the north road, the mill bakes a loaf of seed-bread and leaves it at the roots.',
    goods: [{ mat: 'crop_moonbarley', w: 3 }, { mat: 'crop_hearthroot', w: 1.5 }, { mat: 'food_harvestpie', w: 1 }],
  },
  cinderwane: {
    title: 'Pepper Strings for the Kiln Watch',
    patron: "the kiln-keepers' guild",
    flavor: 'The kiln never sleeps in the Cinderwane, and neither do its keepers. They live on peppered barley and strong broth.',
    goods: [{ mat: 'crop_cinderpepper', w: 2.5 }, { mat: 'crop_moonbarley', w: 2 }, { mat: 'food_rootstew', w: 1 }],
  },
  greyrun: {
    title: 'Mistloaves for the Ferrymen',
    patron: 'the Greyrun ferrymen',
    flavor: 'The ferries pole blind through the mist for days on end; the Granary packs them barley loaves and root broth.',
    goods: [{ mat: 'crop_moonbarley', w: 3 }, { mat: 'crop_hearthroot', w: 1.5 }, { mat: 'food_rootstew', w: 1 }],
  },
  stillwhite: {
    title: 'Stocking the Cold Cellars',
    patron: 'the Stillwhite cellarers',
    flavor: 'Before the deep frost, every cellar under Brindlehollow is packed tight against the long white.',
    goods: [{ mat: 'crop_frostgourd', w: 2 }, { mat: 'crop_moonbarley', w: 2.5 }, { mat: 'food_harvestpie', w: 1 }],
  },
};

/** Short season name for news lines ("The Sapwake" -> "Sapwake"). */
const shortSeason = (idx: number) => seasonDef(idx).name.replace(/^The /, '');

export const GRANARY_MAX = 3;
/** World seconds a fresh order is left for the player before adventurers may fill it. */
export const PLAYER_HEAD_START = 1800;
/** World seconds between postings (min, max). */
const POST_GAP: [number, number] = [600, 1200];

export const GRANARY_PATRONS = [
  'the Brindlehollow Granary',
  'the Low Lantern inn',
  "Widow Pell's bakehouse",
  "the Wardens' mess hall",
  'the hedge-school kitchen',
  "Miller Osgood's stores",
  'the riverside soup line',
];

/** What may be ordered: crops, plus a couple of hearth goods made from them. `min`: Cultivation level the board wants. */
export const GRANARY_GOODS: { mat: string; crop: string; w: number; qty: [number, number]; level: number }[] = [
  { mat: 'crop_hearthroot', crop: 'crop_hearthroot', w: 5, qty: [8, 16], level: 1 },
  { mat: 'crop_moonbarley', crop: 'crop_moonbarley', w: 3, qty: [6, 12], level: 15 },
  { mat: 'crop_cinderpepper', crop: 'crop_cinderpepper', w: 2, qty: [4, 8], level: 30 },
  { mat: 'crop_frostgourd', crop: 'crop_frostgourd', w: 1.5, qty: [3, 6], level: 45 },
  { mat: 'food_rootstew', crop: 'crop_hearthroot', w: 1.5, qty: [3, 6], level: 1 },
  { mat: 'food_harvestpie', crop: 'crop_moonbarley', w: 1, qty: [2, 4], level: 15 },
];

export function newGranary(): GranaryState {
  return { open: [], nextId: 1, nextAt: 0, filled: 0, byPlayer: 0 };
}

const GOOD = (mat: string) => GRANARY_GOODS.find((x) => x.mat === mat);

/** Lazily create the board (old saves have none). Cheap: the full repair runs on load (repairGranary). */
export function ensureGranary(s: GameState): GranaryState {
  const b = s.granary;
  if (b && typeof b === 'object' && Array.isArray(b.open)) return b;
  return (s.granary = newGranary());
}

/** Repair a loaded board: damaged entries are dropped, broken counters reset. */
export function repairGranary(s: GameState): GranaryState {
  const b = ensureGranary(s);
  b.open = b.open
    .filter((o: any) => o && typeof o === 'object' && GOOD(o.mat) && MAT[o.mat] && Number.isInteger(o.qty) && o.qty > 0 && Number.isFinite(o.gold) && o.gold >= 0 && Number.isFinite(o.postedAt))
    .slice(0, GRANARY_MAX)
    .map((o) => ({
      ...o,
      xp: Number.isFinite(o.xp) ? o.xp : 0,
      // a damaged seed count (string, huge, fractional) falls back to what an order normally pays
      seeds: o.seeds && MAT[o.seeds.id] && Number.isInteger(o.seeds.qty) && o.seeds.qty > 0 && o.seeds.qty <= 10 ? o.seeds : { id: CROP[GOOD(o.mat)!.crop].seed, qty: 1 },
      patron: typeof o.patron === 'string' ? o.patron : GRANARY_PATRONS[0],
    }));
  for (const k of ['nextId', 'nextAt', 'filled', 'byPlayer'] as const) if (!Number.isFinite(b[k])) b[k] = k === 'nextId' ? 1 : 0;
  for (const k of ['posted', 'nextSeasonalAt', 'seasonalFilled'] as const) if (b[k] !== undefined && !Number.isFinite(b[k])) b[k] = 0;
  if (b.log !== undefined) b.log = Array.isArray(b.log) ? b.log.filter((n: any) => n && typeof n === 'object' && Number.isFinite(n.t) && (n.kind === 'post' || n.kind === 'fill') && MAT[n.mat] && Number.isFinite(n.qty) && Number.isFinite(n.gold) && typeof n.patron === 'string').slice(-GRANARY_LOG_CAP) : [];
  const so: any = b.seasonal;
  if (so !== undefined && so !== null) {
    const ok = typeof so === 'object' && GOOD(so.mat) && MAT[so.mat] && Number.isInteger(so.qty) && so.qty > 0 && Number.isFinite(so.gold) && so.gold >= 0 && Number.isFinite(so.postedAt) && Number.isInteger(so.season);
    b.seasonal = ok
      ? { ...so, xp: Number.isFinite(so.xp) ? so.xp : 0, seeds: so.seeds && MAT[so.seeds.id] && Number.isInteger(so.seeds.qty) && so.seeds.qty > 0 && so.seeds.qty <= 10 ? so.seeds : { id: CROP[GOOD(so.mat)!.crop].seed, qty: 2 }, patron: typeof so.patron === 'string' ? so.patron : GRANARY_PATRONS[0], title: typeof so.title === 'string' ? so.title : 'A seasonal call' }
      : null;
  }
  // ids must be unique positive integers (a NaN id made the order impossible to fill and broke the next id)
  const valid = (o: CropOrder, i: number) => Number.isInteger(o.id) && o.id > 0 && b.open.findIndex((x) => x.id === o.id) === i;
  b.nextId = Math.max(Math.floor(b.nextId), 1 + Math.max(0, ...b.open.filter(valid).map((o) => o.id)));
  b.open = b.open.map((o, i) => (valid(o, i) ? o : { ...o, id: b.nextId++ }));
  if (b.seasonal && (!Number.isInteger(b.seasonal.id) || b.seasonal.id <= 0 || b.open.some((o) => o.id === b.seasonal!.id))) b.seasonal.id = b.nextId++;
  if (b.seasonal) b.nextId = Math.max(b.nextId, b.seasonal.id + 1);
  return b;
}

/** Build one order. The board always keeps something within reach of the player's Cultivation level. */
export function makeOrder(r: RNG, id: number, now: number, playerLevel: number, open: CropOrder[]): CropOrder {
  const reachable = open.some((o) => CROP[GOOD(o.mat)!.crop].level <= playerLevel);
  // mostly near the player's reach, sometimes one tier above as something to look forward to
  const pool = GRANARY_GOODS.filter((x) => (reachable ? x.level <= Math.max(15, playerLevel + 15) : x.level <= playerLevel) && !open.some((o) => o.mat === x.mat));
  const list = pool.length ? pool : GRANARY_GOODS.slice(0, 1);
  let roll = r.next() * list.reduce((s, x) => s + x.w, 0);
  let good = list[0];
  for (const x of list) if ((roll -= x.w) <= 0) {
    good = x;
    break;
  }
  const qty = r.int(good.qty[0], good.qty[1]);
  const crop = CROP[good.crop];
  const base = MAT[good.mat].baseValue;
  // pays well above what the goods fetch from the vendor, a bit above their book value
  const gold = Math.round(qty * base * r.range(1.4, 1.7));
  // xp per unit: a share of a harvest's worth (cooked goods carry more crop in them)
  const perUnit = good.mat === good.crop ? crop.xp * 0.12 : crop.xp * 0.3;
  return { id, patron: r.pick(GRANARY_PATRONS), mat: good.mat, qty, gold, xp: Math.round(qty * perUnit), seeds: { id: crop.seed, qty: r.int(1, 3) }, postedAt: now };
}

/** Build the season's special call: more goods than a regular order, paid about half again as well. */
export function makeSeasonalOrder(r: RNG, id: number, now: number, playerLevel: number): CropOrder {
  const sz = seasonAt(now);
  const call = SEASONAL_CALLS[sz.def.id] ?? SEASONAL_CALLS.sapwake;
  // whatever the player can grow (or is about to), never anything far beyond
  const reach = Math.max(15, playerLevel + 10);
  const list = call.goods.filter((x) => GOOD(x.mat) && CROP[GOOD(x.mat)!.crop].level <= reach);
  const pool = list.length ? list : [{ mat: 'crop_moonbarley', w: 1 }];
  let roll = r.next() * pool.reduce((t, x) => t + x.w, 0);
  let pick = pool[0];
  for (const x of pool) if ((roll -= x.w) <= 0) {
    pick = x;
    break;
  }
  const good = GOOD(pick.mat)!;
  const crop = CROP[good.crop];
  const qty = Math.round(r.int(good.qty[0], good.qty[1]) * r.range(1.6, 2));
  const gold = Math.round(qty * MAT[good.mat].baseValue * r.range(2.0, 2.4));
  const perUnit = good.mat === good.crop ? crop.xp * 0.18 : crop.xp * 0.45;
  return { id, patron: call.patron, mat: good.mat, qty, gold, xp: Math.round(qty * perUnit), seeds: { id: crop.seed, qty: r.int(2, 4) }, postedAt: now, season: sz.idx, title: call.title };
}

function note(b: GranaryState, n: GranaryNote) {
  const log = (b.log ??= []);
  log.push(n);
  if (log.length > GRANARY_LOG_CAP) log.splice(0, log.length - GRANARY_LOG_CAP);
}

/** World seconds an order is held for the player. */
export const headStart = (o: CropOrder) => (o.season !== undefined ? SEASONAL_HEAD_START : PLAYER_HEAD_START);

/**
 * Post new orders when there is room and the time has come, and keep the season's call current.
 * `live`: announce a new seasonal call in chat (off during the offline catch-up). Returns true when the board changed.
 */
export function tickGranary(g: Game, r: RNG, live = true): boolean {
  const b = ensureGranary(g.s);
  let changed = false;
  const sz = seasonAt(g.now);
  // a call from a season gone by is taken down; the new season's call follows shortly
  if (b.seasonal && b.seasonal.season !== sz.idx) {
    b.seasonal = null;
    b.nextSeasonalAt = Math.min(b.nextSeasonalAt ?? 0, g.now + 600);
    changed = true;
  }
  if (!b.seasonal && g.now >= (b.nextSeasonalAt ?? 0) && sz.end - g.now > SEASONAL_MIN_LEFT) {
    const o = (b.seasonal = makeSeasonalOrder(r, b.nextId++, g.now, g.level('cultivation')));
    b.posted = (b.posted ?? 0) + 1;
    const season = shortSeason(sz.idx);
    note(b, { t: g.now, kind: 'post', mat: o.mat, qty: o.qty, gold: o.gold, patron: o.patron, title: o.title, season });
    if (live) g.say('', `${sz.def.icon} The Granary posts its ${season} call, "${o.title}": ${o.qty} ${MAT[o.mat].name} wanted by ${o.patron}, paying ${o.gold}g — Tilled Field.`, 'system', '#c8e07a');
    changed = true;
  }
  if (b.open.length >= GRANARY_MAX || g.now < b.nextAt) return changed;
  b.open.push(makeOrder(r, b.nextId++, g.now, g.level('cultivation'), b.open));
  b.posted = (b.posted ?? 0) + 1;
  b.nextAt = g.now + r.range(POST_GAP[0], POST_GAP[1]);
  return true;
}

/** All orders on the post: the season's call first. */
export function allOrders(b: GranaryState): CropOrder[] {
  return b.seasonal ? [b.seasonal, ...b.open] : b.open;
}

/** Take an order off the board and write it down. */
function take(g: Game, b: GranaryState, o: CropOrder, who: string) {
  if (o === b.seasonal) {
    b.seasonal = null;
    b.seasonalFilled = (b.seasonalFilled ?? 0) + 1;
    b.nextSeasonalAt = g.now + g.sim.r.range(SEASONAL_GAP[0], SEASONAL_GAP[1]);
  } else b.open.splice(b.open.indexOf(o), 1);
  b.filled++;
  note(b, { t: g.now, kind: 'fill', who, mat: o.mat, qty: o.qty, gold: o.gold, patron: o.patron, ...(o.season !== undefined ? { title: o.title, season: shortSeason(o.season) } : {}) });
}

export function canFill(g: Game, o: CropOrder): boolean {
  return countMat(g.p.inv, o.mat) >= o.qty;
}

/** The player hands in an order (from the Tilled Field panel). */
export function fillOrder(g: Game, id: number): boolean {
  const b = ensureGranary(g.s);
  const o = allOrders(b).find((x) => x.id === id);
  if (!o) return false;
  if (!g.nearStation('field', 6)) return (g.toast('The order post stands at the Tilled Field.', '#ff8080'), false);
  if (!canFill(g, o)) return (g.toast(`You need ${o.qty} ${MAT[o.mat].name}.`, '#ff8080'), false);
  removeMat(g.p.inv, o.mat, o.qty);
  take(g, b, o, g.p.name);
  b.byPlayer++;
  g.credit(refOf(g), o.gold, 'granary');
  g.ledger('in', 'granary', o.gold);
  g.addXp('cultivation', o.xp);
  // seeds that do not fit in the bags go to the market mailbox (never lost)
  const seeds = o.seeds.qty;
  g.giveMat(refOf(g), o.seeds.id, seeds);
  // the next order follows soon after one is filled
  b.nextAt = Math.min(b.nextAt, g.now + 120);
  g.toast(`Order filled: +${o.gold}g${seeds ? `, +${seeds} ${MAT[o.seeds.id].name}` : ''}`, '#ffd700');
  if (o.season !== undefined) g.say('', `🌾 ${g.p.name} answered the Granary's call, "${o.title}": ${o.qty} ${MAT[o.mat].name} for ${o.patron}.`, 'system', '#c8e07a');
  g.system(`You filled ${o.patron}'s order for ${o.qty} ${MAT[o.mat].name} (+${o.gold}g, +${o.xp} Cultivation xp).`, '#c8e07a');
  g.emit('inv');
  g.emit('field');
  return true;
}

/**
 * An adventurer at the trading post fills an order from their bag, once the player's head start is over.
 * Returns the filled order so the caller can tell the realm about it.
 */
export function agentFillGranary(g: Game, a: AgentState): CropOrder | null {
  const b = ensureGranary(g.s);
  const o = allOrders(b).find((x) => g.now - x.postedAt >= headStart(x) && (a.bag[x.mat] ?? 0) >= x.qty);
  if (!o) return null;
  a.bag[o.mat] -= o.qty;
  if (a.bag[o.mat] <= 0) delete a.bag[o.mat];
  a.gold += o.gold;
  g.ledger('in', 'granary', o.gold);
  take(g, b, o, a.name);
  return o;
}

/**
 * What an adventurer means to gather for the post, if anything: growers keep (and top up) the crop an open order
 * wants instead of selling it. Returns the want and the most they would pay apiece.
 */
export function agentGranaryWant(g: Game, a: AgentState, cultivation: number): { mat: string; qty: number; pay: number } | null {
  const b = ensureGranary(g.s);
  let best: { mat: string; qty: number; pay: number; margin: number } | null = null;
  for (const o of allOrders(b)) {
    const good = GOOD(o.mat);
    if (!good) continue;
    // only growers already holding some of the crop: a standing buy want made bidders ratchet the price to the cap
    const grower = good.mat === good.crop && cultivation >= CROP[good.crop].level && (a.bag[o.mat] ?? 0) > 0;
    if (!grower) continue;
    // they only start chasing it once it is close to opening up to all
    if (g.now - o.postedAt < headStart(o) * 0.5) continue;
    const unit = o.gold / o.qty;
    const margin = unit / Math.max(1, a.beliefs[o.mat] ?? MAT[o.mat].baseValue);
    if (margin < 1.1) continue;
    // never chase it far past the goods' book value (the order is a prize, not a reason to corner the post)
    if (!best || margin > best.margin) best = { mat: o.mat, qty: o.qty, pay: Math.min(unit * 0.8, MAT[o.mat].baseValue * 1.5), margin };
  }
  return best && { mat: best.mat, qty: best.qty, pay: best.pay };
}

// ------------------------------------------------------------------ chronicle

/** Counters the Chronicle remembers at the start of each edition. */
export function granaryCounts(s: GameState): { filled: number; posted: number } {
  const b = s.granary;
  return { filled: Number.isFinite(b?.filled) ? b!.filled : 0, posted: Number.isFinite(b?.posted) ? b!.posted! : 0 };
}

export interface GranaryLead {
  kind: 'granary' | 'granaryCall';
  score: number;
  vars: Record<string, string | number>;
}

/**
 * The Granary's lines for a Chronicle edition covering world time since `from`: how many orders were posted and
 * filled (from the counters), who delivered the most, and the season's calls posted or answered (from the log).
 */
export function granaryStories(s: GameState, from: number, base?: { filled: number; posted: number }): { stories: string[]; lead?: GranaryLead } {
  const b = s.granary;
  const out: { stories: string[]; lead?: GranaryLead } = { stories: [] };
  if (!b || !Array.isArray(b.open)) return out;
  const now = granaryCounts(s);
  const log = (b.log ?? []).filter((n) => n.t >= from);
  const fills = log.filter((n) => n.kind === 'fill');
  const nFilled = base ? Math.max(0, now.filled - base.filled) : fills.length;
  const nPosted = base ? Math.max(0, now.posted - base.posted) : log.filter((n) => n.kind === 'post').length;
  if (nFilled) {
    const by = new Map<string, number>();
    for (const n of fills) if (n.who) by.set(n.who, (by.get(n.who) ?? 0) + 1);
    const top = [...by.entries()].sort((x, y) => y[1] - x[1])[0];
    const gold = fills.reduce((t, n) => t + n.gold, 0);
    out.stories.push(
      `Granary — ${nFilled} crop order${nFilled > 1 ? 's were' : ' was'} filled at the post by the Tilled Field${nPosted ? ` and ${nPosted} went up` : ''}` +
        (top ? `; ${top[0]} delivered ${top[1] > 1 ? `${top[1]} of them` : 'one'}` : '') +
        (gold ? ` (${Math.round(gold).toLocaleString()}g paid out on the last ${fills.length})` : '') +
        '.',
    );
  } else if (nPosted) out.stories.push(`Granary — ${nPosted} crop order${nPosted > 1 ? 's' : ''} went up by the Tilled Field, and the kitchens are still waiting.`);
  // the season's calls: answered ones first, then a call still standing
  const answered = fills.filter((n) => n.title);
  for (const n of answered.slice(-2))
    out.stories.push(`${n.season} call — ${n.who} answered "${n.title}", delivering ${n.qty} ${MAT[n.mat].name} to ${n.patron} for ${n.gold.toLocaleString()}g.`);
  const standing = b.seasonal;
  const post = log.filter((n) => n.kind === 'post' && n.title).pop();
  if (standing && post && post.title === standing.title && post.t === standing.postedAt)
    out.stories.push(`${post.season} call — the Granary asks ${post.qty} ${MAT[post.mat].name} for ${post.patron}, "${post.title}", and pays ${post.gold.toLocaleString()}g.`);
  const last = answered[answered.length - 1];
  if (last) out.lead = { kind: 'granary', score: 18 + Math.min(20, last.gold / 60), vars: { Name: last.who ?? 'A Grower', Season: last.season ?? 'Seasonal', Mat: MAT[last.mat].name, q: last.qty, Patron: cap(last.patron), gold: `${last.gold.toLocaleString()}g` } };
  else if (post) out.lead = { kind: 'granaryCall', score: 10, vars: { Season: post.season ?? 'Seasonal', Mat: MAT[post.mat].name, Patron: cap(post.patron) } };
  return out;
}

const cap = (x: string) => x.replace(/(^|\s)([a-z])/g, (_, s, c) => s + c.toUpperCase());
