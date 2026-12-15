import { RNG } from '../core/rng';
import { dist } from '../core/util';
import { MAT, MATERIALS } from '../data/items';
import { CAMP_KIND, ZONES } from '../data/monsters';
import { TALE_COLOR, TALE_LINES, TALE_PIN_NOTE } from '../data/camptales';
import { WORLD_BOSS } from '../data/worldbosses';
import type { Game } from './game';
import type { AgentState } from './state';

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
    if (best) out.push({ key: `mk:${best.m}:${now.t}`, kind: 'market', score: 4, vars: { mat: MAT[best.m].name, now: Math.round(now.prices[best.m]), was: Math.round(was.prices[best.m]) } });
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
  if (tale.pin) {
    rt.pin = { ...tale.pin, until: g.now + TALE_PIN_FOR };
    g.system(tell(TALE_PIN_NOTE, { a: a.name, label: tale.pin.label }), TALE_COLOR);
  }
  return tale;
}
