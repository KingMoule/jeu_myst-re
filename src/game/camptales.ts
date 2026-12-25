import { RNG } from '../core/rng';
import { dist } from '../core/util';
import { MAT, MATERIALS } from '../data/items';
import { CAMP_KIND, ZONES } from '../data/monsters';
import { FIRE_TRADE_LINES, RUMOUR_DOING, RUMOUR_LINES, TALE_COLOR, TALE_LINES, TALE_PIN_NOTE } from '../data/camptales';
import { WORLD_BOSS } from '../data/worldbosses';
import { RIVAL, affinity } from './bonds';
import type { Game } from './game';
import type { RoadCamp } from './roadcamps';
import type { AgentState } from './state';
import { startTrip } from './travel';
import { taleNudge } from './notices';

/**
 * Adventurers × map 3: traveller's tales by the roadside fires.
 * When the player stands by a lit road camp (roadcamps.ts) while someone there is still sitting up, one of them tells
 * a short rumour, drawn only from what really happened in the realm lately: an open rift, a world boss kill, an elite
 * slain, a monster camp cleared, a caravan plundered or brought home, a relic out of the ruins, a fire held against a
 * raider, a rare find, someone fallen, a price spike on the post. With no news, they point at a real spot nearby (old
 * ruins, a stone ring). A tale about a place marks it on the player's map for a while (a runtime pin, not saved).
 * One tale per camp, and a realm-wide pause between two tales; the same news is not told twice.
 *
 * Saved: nothing. Told tales, the pause and the pin are runtime only.
 *
 * Adventurers × map 4: tales that send adventurers. At dawn, campers who heard a rumour by the fire (the one told
 * aloud there, else the best real news from that fire) may set off to see for themselves: an open rift, a cleared
 * camp, ruins that gave up a relic, a quiet-night spot; a price spike sends those carrying the good back to sell.
 * Their walk shows its purpose like any trip (travel.ts); a crowd per rumour and a realm-wide count are capped.
 * Campers also strike bargains by the fire: one sells a few of a good to another who believes it is worth more, at
 * the middle of their beliefs (gold moves agent to agent through Sim.onTrade, nothing is created).
 * Saved: nothing new. Walkers carry task.ref RUMOUR_REF (released when the runtime is missing).
 */

/** The player must stand this close (tiles) to the fire for a while before a tale. */
export const TALE_RANGE = 4.5;
export const TALE_AFTER = 4;
/** Realm-wide pause (world seconds) between two tales. */
export const TALE_GAP = 240;
/** How far back (world seconds) the news may reach. */
export const TALE_WINDOW = 3 * 3600;
/** A tale's map pin lasts this long (world seconds), or until the player walks up to it. */
export const TALE_PIN_FOR = 1200;
export const TALE_PIN_REACH = 4;
/** A price that rose at least this much over the last half hour or so is news. */
export const SPIKE = 1.35;
/** A quiet-night tale points at ruins or a stone ring at most this far (tiles) from the fire. */
const PLACE_RANGE = 70;

export type TaleKind = keyof typeof TALE_LINES;

export interface Tale {
  /** What the news is about (never told twice). */
  key: string;
  kind: TaleKind;
  /** Higher first. */
  score: number;
  vars: Record<string, string | number>;
  /** The adventurer it is about (not told by them). */
  who?: string;
  /** Where it points (marks the player's map). */
  pin?: { x: number; y: number; label: string };
  /** A price spike: the material. */
  mat?: string;
}

export interface TalePin {
  x: number;
  y: number;
  label: string;
  until: number;
}

interface TaleRuntime {
  r: RNG;
  told: Set<string>;
  nextAt: number;
  pin: TalePin | null;
  tales: number;
}

const RUNTIME = new WeakMap<Game, TaleRuntime>();

export function taleRuntime(g: Game): TaleRuntime {
  let rt = RUNTIME.get(g);
  if (!rt) RUNTIME.set(g, (rt = { r: new RNG((Math.floor(g.s.time) ^ 0x7a1e5) >>> 0), told: new Set(), nextAt: 0, pin: null, tales: 0 }));
  return rt;
}

/** The spot the last tale marked on the map, while it lasts. */
export function talePin(g: Game): TalePin | null {
  const rt = RUNTIME.get(g);
  const p = rt?.pin;
  if (!p) return null;
  if (g.now >= p.until || (!g.delve && dist(g.p.x, g.p.y, p.x, p.y) < TALE_PIN_REACH)) {
    rt!.pin = null;
    return null;
  }
  return p;
}

const zn = (z: number) => (ZONES[z]?.name ?? 'the wilds').replace(/^The /, 'the ');

/** "to the north-east" from (fx, fy) toward (tx, ty) (y grows southward). */
export function compass(fx: number, fy: number, tx: number, ty: number): string {
  const a = Math.atan2(ty - fy, tx - fx);
  const dirs = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
  const i = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
  return `to the ${dirs[i]}`;
}

const farWord = (d: number) => (d < 25 ? 'not far' : d < 60 ? 'a fair walk' : 'a long way');

/** Fill {vars}, then capitalise each sentence. */
export function tell(t: string, vars: Record<string, string | number>): string {
  for (const k in vars) t = t.split(`{${k}}`).join(String(vars[k]));
  return t.replace(/(^|[.!?]\s+)([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
}

const where = (fx: number, fy: number, x: number, y: number) => ({ dir: compass(fx, fy, x, y), far: farWord(Math.hypot(x - fx, y - fy)) });

/** The nearest of `sites` matching `ok`, from (x, y). */
function nearest<T extends { x: number; y: number }>(sites: readonly T[], x: number, y: number, ok: (s: T) => boolean = () => true): T | null {
  let best: T | null = null;
  let bd = Infinity;
  for (const s of sites) {
    if (!ok(s)) continue;
    const d = Math.hypot(s.x - x, s.y - y);
    if (d < bd) (bd = d), (best = s);
  }
  return best;
}

/** Everything worth telling by a fire at (fx, fy) right now, from real events only. */
export function gatherTales(g: Game, fx: number, fy: number): Tale[] {
  const s = g.s;
  const w = g.world;
  const since = g.now - TALE_WINDOW;
  const out: Tale[] = [];
  // an open rift
  const rf = s.rift;
  if (rf?.active) out.push({ key: `rift:${rf.opensAt}`, kind: 'rift', score: 9, vars: { zone: zn(rf.zone), boss: rf.bossName, ...where(fx, fy, rf.x, rf.y) }, pin: { x: rf.x, y: rf.y, label: 'a rift' } });
  // a world boss kill
  const wk = s.worldBoss?.kills?.[0];
  if (wk && wk.t >= since && WORLD_BOSS[wk.boss] && wk.top?.length) out.push({ key: `wb:${wk.t}`, kind: 'wboss', score: 8 + wk.t / 1e9, vars: { who: wk.top[0], boss: WORLD_BOSS[wk.boss].name, zone: zn(wk.zone) } });
  // adventurers' deeds
  for (const a of s.agents)
    for (const d of a.deeds ?? []) {
      if (d.t < since) continue;
      const t = deedTale(g, a, d.text, fx, fy);
      if (t) out.push({ ...t, key: `d:${a.id}:${d.t}:${t.kind}`, who: a.id, score: t.score + (d.t - since) / TALE_WINDOW });
    }
  // a price spike on the post
  const snaps = s.history?.snaps ?? [];
  if (snaps.length >= 4) {
    const now = snaps[snaps.length - 1];
    const was = snaps[snaps.length - 4];
    let best: { m: string; r: number } | null = null;
    for (const m of MATERIALS) {
      const p = now.prices[m.id];
      const q = was.prices[m.id];
      if (!(p > 0 && q > 0) || p < 3) continue;
      const r = p / q;
      if (r >= SPIKE && (!best || r > best.r)) best = { m: m.id, r };
    }
    if (best) out.push({ key: `mk:${best.m}:${now.t}`, kind: 'market', mat: best.m, score: 4, vars: { mat: MAT[best.m].name, now: Math.round(now.prices[best.m]), was: Math.round(was.prices[best.m]) } });
  }
  // no news at all: a real spot nearby
  const ring = nearest(w.rings, fx, fy);
  const ruin = nearest(w.ruins, fx, fy);
  const spots: { s: { x: number; y: number }; name: string }[] = [];
  if (ring) spots.push({ s: ring, name: 'standing stones' });
  if (ruin) spots.push({ s: ruin, name: 'old-realm ruins' });
  const spot = spots.sort((a, b) => Math.hypot(a.s.x - fx, a.s.y - fy) - Math.hypot(b.s.x - fx, b.s.y - fy))[0];
  if (!out.length && spot && Math.hypot(spot.s.x - fx, spot.s.y - fy) <= PLACE_RANGE)
    out.push({ key: `pl:${spot.s.x},${spot.s.y}`, kind: 'place', score: 0, vars: { site: spot.name, ...where(fx, fy, spot.s.x, spot.s.y) }, pin: { x: spot.s.x + 0.5, y: spot.s.y + 0.5, label: `the ${spot.name}` } });
  return out;
}

/** What a deed's text tells, if it is news (the deeds are written by the sim on real events). */
function deedTale(g: Game, a: AgentState, text: string, fx: number, fy: number): Omit<Tale, 'key'> | null {
  const w = g.world;
  const who = a.name;
  let m: RegExpMatchArray | null;
  if ((m = text.match(/^Slew the elite (.+)\.$/))) return { kind: 'elite', score: 6, vars: { who, mob: m[1] } };
  if ((m = text.match(/^Cleared the (.+) in (.+)\.$/))) {
    const z = ZONES.findIndex((zz) => zz.name === m![2]);
    const c = nearest(w.camps, fx, fy, (cp) => cp.zone === z && CAMP_KIND[cp.zone]?.name === m![1]);
    return { kind: 'camp', score: 6, vars: { who, camp: m[1], zone: zn(z), ...(c ? where(fx, fy, c.x, c.y) : { dir: 'out there', far: 'somewhere' }) }, ...(c ? { pin: { x: c.x + 0.5, y: c.y + 0.5, label: `the ${m[1]}` } } : {}) };
  }
  if ((m = text.match(/^Lost the caravan to (.+) in (.+)\.$/))) return { kind: 'plunder', score: 6, vars: { who, mob: m[1], zone: m[2].replace(/^The /, 'the ') } };
  if ((m = text.match(/^Guarded the caravan to (.+) and back\.$/))) return { kind: 'convoy', score: 4, vars: { who, zone: m[1].replace(/^The /, 'the ') } };
  if ((m = text.match(/^Unearthed a (.+) in the old-realm ruins of (.+)\.$/))) {
    const z = ZONES.findIndex((zz) => zz.name === m![2]);
    const r = nearest(w.ruins, fx, fy, (rr) => rr.z === z);
    if (!r) return null;
    return { kind: 'relic', score: 6, vars: { who, relic: m[1], zone: zn(z), ...where(fx, fy, r.x, r.y) }, pin: { x: r.x + 0.5, y: r.y + 0.5, label: 'the old-realm ruins' } };
  }
  if ((m = text.match(/^Held a roadside fire on (.+) against a (.+)\.$/))) return { kind: 'held', score: 3, vars: { who, road: m[1], mob: m[2] } };
  if ((m = text.match(/^Found (Epic|Legendary|Mythic) \[(.+)\] on a (.+)\.$/))) return { kind: 'find', score: 4, vars: { who, item: m[2], mob: m[3] } };
  if (text === "Solved the week's riddle on the Contract Board.") return { kind: 'riddle', score: 7, vars: { who } };
  if ((m = text.match(/^Was slain by a (.+)\.$/))) return { kind: 'fell', score: 1, vars: { who, mob: m[1] } };
  return null;
}

/**
 * The player stands by a lit fire with `awake` campers sitting up: one may tell a tale (rate-limited realm-wide).
 * Returns the tale told, or null.
 */
export function campTale(g: Game, fx: number, fy: number, awake: AgentState[]): Tale | null {
  const rt = taleRuntime(g);
  if (g.sim.isQuiet || g.now < rt.nextAt) return null;
  const tellers = awake.filter((a) => a.online && a.hp > 0);
  if (!tellers.length) return null;
  const fresh = gatherTales(g, fx, fy).filter((t) => !rt.told.has(t.key));
  if (!fresh.length) return null;
  fresh.sort((a, b) => b.score - a.score);
  // a little variety among the best few; nobody tells their own news
  const top = fresh.slice(0, 3);
  const tale = top[rt.r.int(0, top.length - 1)];
  const teller = tellers.filter((a) => a.id !== tale.who);
  if (!teller.length) return null;
  const a = rt.r.pick(teller);
  rt.told.add(tale.key);
  rt.nextAt = g.now + TALE_GAP;
  rt.tales++;
  a.lastChat = g.now;
  g.sim.queueLine(a.name, tell(rt.r.pick(TALE_LINES[tale.kind]), tale.vars), rt.r.range(0.5, 1.5));
  // a riddle solve told by the fire: the player's running week's riddle gets its first hint (notices.ts)
  if (tale.kind === 'riddle') taleNudge(g);
  if (tale.pin) {
    rt.pin = { ...tale.pin, until: g.now + TALE_PIN_FOR };
    g.system(tell(TALE_PIN_NOTE, { a: a.name, label: tale.pin.label }), TALE_COLOR);
  }
  return tale;
}

// ------------------------------------------------------------------ Adventurers × map 4: rumours that send people

export const RUMOUR_REF = 'rumour';
/** Chance each free camper sets off at dawn: on the tale told aloud at their fire, on other news, on a quiet spot. */
export const FOLLOW = { heard: 0.7, news: 0.45, place: 0.2, sell: 0.6 };
/** At most this many follow one rumour, and this many walk after rumours realm-wide at once. */
export const RUMOUR_CROWD = 5;
export const RUMOUR_ACTIVE = 8;
/** A rumour walk is given up after this long (world seconds); on arrival they look around this long. */
export const RUMOUR_FOR = 900;
const RUMOUR_LINGER = 25;
const RUMOUR_CHAT_GAP = 60;
/** Fire trades: seconds after the fire is lit, the chance, the belief gap that makes a deal, its size. */
export const TRADE_AFTER = 12;
export const TRADE_CHANCE = 0.6;
export const TRADE_GAP = 1.15;
const TRADE_MAX_QTY = 8;
/** A buyer spends at most this share of their purse on one fireside deal. */
const TRADE_PURSE = 0.25;

interface Follow {
  key: string;
  kind: TaleKind;
  label: string;
  zone: string;
}

interface RumourRuntime {
  r: RNG;
  walkers: Map<string, Follow>;
  crowd: Map<string, number>;
  nextChatAt: number;
  /** Counters (tests / curiosity). */
  sent: number;
  sellers: number;
  arrived: number;
  trades: number;
  tradeGold: number;
}

const RUMOURS = new WeakMap<Game, RumourRuntime>();

export function rumourRuntime(g: Game): RumourRuntime {
  let rt = RUMOURS.get(g);
  if (!rt) RUMOURS.set(g, (rt = { r: new RNG((Math.floor(g.s.time) ^ 0x5e7b31) >>> 0), walkers: new Map(), crowd: new Map(), nextChatAt: 0, sent: 0, sellers: 0, arrived: 0, trades: 0, tradeGold: 0 }));
  return rt;
}

function rumourSay(g: Game, rt: RumourRuntime, a: AgentState, lines: string[], vars: Record<string, string | number>) {
  if (g.sim.isQuiet || !a.online || g.now < rt.nextChatAt) return;
  rt.nextChatAt = g.now + RUMOUR_CHAT_GAP;
  a.lastChat = g.now;
  g.sim.queueLine(a.name, tell((rt.r.pick(lines), g.sim.chatter.own(lines)), vars), rt.r.range(1, 3));
}

/** Is this tale something one can walk to (or sell into) right now? */
function actionable(g: Game, t: Tale): boolean {
  if (t.kind === 'market') return !!t.mat;
  if (!t.pin || (t.kind !== 'rift' && t.kind !== 'camp' && t.kind !== 'relic' && t.kind !== 'place')) return false;
  return t.kind !== 'rift' || (!!g.s.rift.active && t.key === `rift:${g.s.rift.opensAt}`);
}

/** Drop walkers who went on to something else (a new task, logged off). */
function prune(g: Game, rt: RumourRuntime) {
  for (const id of rt.walkers.keys()) {
    const a = g.sim.byId(id);
    if (!a || !a.online || a.task.ref !== RUMOUR_REF) rt.walkers.delete(id);
  }
  if (rt.crowd.size > 64) rt.crowd.clear();
}

/**
 * Dawn at a camp (roadcamps.ts strikeCamp): `free` campers (those with no road of their own to walk on) may set off
 * after the rumour of the night. Returns how many went.
 */
export function followRumour(g: Game, camp: RoadCamp, free: AgentState[]): number {
  if (!free.length || g.sim.isQuiet || !camp.lit) return 0;
  const rt = rumourRuntime(g);
  prune(g, rt);
  let t: Tale | null = camp.tale && actionable(g, camp.tale) ? camp.tale : null;
  const heard = !!t;
  if (!t) for (const c of gatherTales(g, camp.x, camp.y)) if (actionable(g, c) && (!t || c.score > t.score)) t = c;
  if (!t) return 0;
  let went = 0;
  if (t.kind === 'market') {
    const mat = t.mat!;
    for (const a of free) {
      if ((a.bag[mat] ?? 0) < 3 || !rt.r.chance(FOLLOW.sell)) continue;
      a.task = { kind: 'trade', until: g.now + 300 };
      rt.sellers++;
      if (!went++) rumourSay(g, rt, a, RUMOUR_LINES.sell, { mat: MAT[mat].name });
    }
    return went;
  }
  const pin = t.pin!;
  const px = Math.floor(pin.x);
  const py = Math.floor(pin.y);
  const z = g.world.zoneAt(px, py);
  const zone = zn(z);
  const danger = g.world.dangerAt(px, py);
  const chance = heard ? FOLLOW.heard : t.kind === 'place' ? FOLLOW.place : FOLLOW.news;
  for (const a of free) {
    if (rt.walkers.size >= RUMOUR_ACTIVE || (rt.crowd.get(t.key) ?? 0) >= RUMOUR_CROWD) break;
    if (!a.online || a.hp <= 0 || !rt.r.chance(chance)) continue;
    const cl = g.sim.combatLevel(a);
    if (cl < danger - 4 || (t.kind === 'rift' && cl < g.s.rift.level - 10)) continue;
    if (dist(a.x, a.y, pin.x, pin.y) < 6) continue;
    const [tx, ty] = g.world.randomTileInZone(rt.r, z, { x: px, y: py, rad: 2 }) ?? [px, py];
    a.task = { kind: 'idle', ref: RUMOUR_REF, until: g.now + RUMOUR_FOR, tx, ty };
    if (!g.sim.walk(a, tx, ty)) {
      a.task = { kind: 'idle', until: 0 };
      continue;
    }
    const art = g.sim.rt.get(a.id)!;
    art.target = null;
    art.node = null;
    rt.walkers.set(a.id, { key: t.key, kind: t.kind, label: pin.label, zone });
    rt.crowd.set(t.key, (rt.crowd.get(t.key) ?? 0) + 1);
    rt.sent++;
    startTrip(g, a, tell(RUMOUR_DOING, { label: pin.label, zone }).replace(/^./, (c) => c.toUpperCase()), tx, ty, g.now + RUMOUR_FOR);
    if (!went++) rumourSay(g, rt, a, RUMOUR_LINES.go, { label: pin.label, zone });
  }
  return went;
}

/** A rumour walker's idle step (task.ref RUMOUR_REF, from Sim.updateAgent): walk there, then see what is left. */
export function rumourAct(g: Game, a: AgentState) {
  const rt = RUMOURS.get(g);
  const f = rt?.walkers.get(a.id);
  const art = g.sim.rt.get(a.id);
  if (!rt || !f || !art || a.task.tx === undefined || a.task.ty === undefined) {
    a.task = { kind: 'idle', until: 0 };
    return;
  }
  if (art.path.length) return;
  const tx = a.task.tx;
  const ty = a.task.ty;
  if (dist(a.x, a.y, tx + 0.5, ty + 0.5) > 2.5) {
    if (art.think > 0) return;
    art.think = 3;
    if (!g.sim.walk(a, tx, ty)) {
      rt.walkers.delete(a.id);
      a.task = { kind: 'idle', until: 0 };
    }
    return;
  }
  // there: was it true?
  rt.walkers.delete(a.id);
  rt.arrived++;
  const live = f.kind !== 'rift' || (!!g.s.rift.active && f.key === `rift:${g.s.rift.opensAt}`);
  g.sim.recordDeed(a, `Followed a fireside rumour to ${f.label} in ${f.zone}.`);
  if (rt.r.chance(0.5)) rumourSay(g, rt, a, live ? RUMOUR_LINES.true : RUMOUR_LINES.gone, { label: f.label });
  if (f.kind === 'rift' && live) a.task = { kind: 'rift', until: g.s.rift.closesAt };
  else if (f.kind === 'camp') a.task = { kind: 'fight', until: g.now + 150 };
  else {
    a.task = { kind: 'idle', until: g.now + RUMOUR_LINGER };
    art.think = RUMOUR_LINGER;
  }
}

/** How many walk after rumours right now (tests / curiosity). */
export function rumourWalkers(g: Game): number {
  return RUMOURS.get(g)?.walkers.size ?? 0;
}

/**
 * Once per lit camp, a little after the fire is lit: two of the `settled` campers may strike a bargain. The seller
 * parts with a few of a good the buyer believes is worth clearly more, at the middle of their two beliefs; at most
 * a quarter of the buyer's purse. Returns the deal, or null.
 */
export function campTrade(g: Game, settled: AgentState[]): { s: AgentState; b: AgentState; mat: string; q: number; unit: number } | null {
  if (settled.length < 2 || g.sim.isQuiet) return null;
  const rt = rumourRuntime(g);
  if (!rt.r.chance(TRADE_CHANCE)) return null;
  let best: { s: AgentState; b: AgentState; mat: string; q: number; unit: number } | null = null;
  let bs = 0;
  for (const s of settled)
    for (const m in s.bag) {
      const have = s.bag[m];
      const sb = s.beliefs[m];
      if (have < 3 || !MAT[m] || !(sb > 0)) continue;
      for (const b of settled) {
        if (b === s) continue;
        const bb = b.beliefs[m];
        if (!(bb >= sb * TRADE_GAP)) continue;
        const unit = Math.max(1, Math.round((sb + bb) / 2));
        const q = Math.min(Math.floor(have / 2), TRADE_MAX_QTY, Math.floor((b.gold * TRADE_PURSE) / unit));
        if (!(q >= 1)) continue;
        const score = (bb - sb) * q;
        if (score <= bs || affinity(s, b.id) <= RIVAL || affinity(b, s.id) <= RIVAL) continue;
        bs = score;
        best = { s, b, mat: m, q, unit };
      }
    }
  if (!best) return null;
  const { s, b, mat, q, unit } = best;
  const total = unit * q;
  s.bag[mat] -= q;
  if (s.bag[mat] <= 0) delete s.bag[mat];
  b.bag[mat] = (b.bag[mat] ?? 0) + q;
  b.gold -= total;
  s.gold += total;
  g.sim.onTrade(mat, unit, q, b.id, s.id);
  rt.trades++;
  rt.tradeGold += total;
  if (rt.r.chance(0.5)) rumourSay(g, rt, b, FIRE_TRADE_LINES, { s: s.name, q, mat: MAT[mat].name, gold: total });
  return best;
}
