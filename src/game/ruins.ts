import { MAT } from '../data/items';
import { BOONS } from '../data/items';
import { RNG } from '../core/rng';
import { dist, fmtGold } from '../core/util';
import { DAY_CYCLE_MS, dayPhase, timeOfDay } from '../render/daylight';
import { countMat } from './inventory';
import { stepSeeks } from './places';
import type { Game } from './game';
import type { GameState } from './state';
import type { LandmarkSite } from './world';
import { everyBelow, mine, type Actor } from './actor';

/**
 * Landmarks 3: the old realm's ruins and the moon over the standing stones.
 *
 * Ruins: each broken-pillar site (World.ruins) may be searched once per realm day (world time). The roll is a pure
 * function of the realm seed, the site and the day (its own RNG stream), so reloading never rerolls a search and the
 * sim's streams are untouched. Most days turn up a little coin and goods of the zone's tier; now and then a Graven
 * Lintel-Shard (ruin_relic), and the odds of that climb with every dry search.
 *
 * The moon: a deterministic cycle on the same wall clock as the day/night light (render/daylight.ts): one night in
 * MOON_CYCLE is a full moon. On a full-moon night the stone rings (World.rings) glow brighter, and the player who
 * stands within one receives the Moonlit Vigil boon, once per full moon.
 *
 * S3.3 (docs/design/server-s3.md "Build plan S3.3"): the searches (`d`, `dry`, `n`, `relics`) and the moon's boon
 * (`moon`) are each player's (`mine(g).ruins`); the adventurers' picks (`by`, and the days they write in `d`,
 * ruinwalks.ts) stay on `g.s.ruins`. Solo both are the same object, so an adventurer's pick still closes the ruin to
 * the player for the day; a joiner's own `d` never sees it (each player searches each ruin once a realm day). The
 * moonrise line is the realm's; the boon and the rings' quest step are looked at per player.
 */

/** One realm day of world time: each ruin can be searched once per day. */
export const RUIN_DAY = 86400;
/** Base chance of the rare find, plus RELIC_PITY per dry search before it (capped at RELIC_MAX). */
export const RELIC_BASE = 0.06;
export const RELIC_PITY = 0.035;
export const RELIC_MAX = 0.5;
/** How close (tiles) the player must stand to a ruin's centre to search it. */
export const RUIN_REACH = 2.3;
/** Q11b: the id of a `use` or a `search` of old-realm ruins (Game.act), whichever ruins they are. */
export const RUIN_ACT = 'ruin';
/** Q11b: after this many dry searches, a player whose quest step asks for a lintel-shard they do not carry finds one. */
export const SHARD_SURE = 3;
/** Wall-clock days (DAY_CYCLE_MS each) in one cycle of the moon; the moon is full on day FULL_AGE of the cycle. */
export const MOON_CYCLE = 6;
export const FULL_AGE = 3;
/** The part of the day the full moon is up (dusk to the edge of dawn, see daylight.ts DAY_KEYS). */
export const MOON_RISE = 0.64;
export const MOON_SET = 0.98;
/** Within this many tiles of a ring's centre counts as standing in the ring (the stones stand ~2.6 out). */
export const RING_REACH = 3.2;
export const MOON_BOON = 'boon_moonvigil';

export interface RuinsSave {
  /** Ruin index (World.ruins) -> realm day it was last searched. */
  d: Record<string, number>;
  /** Searches since the last rare find (bad-luck protection). */
  dry: number;
  /** Total searches and rare finds. */
  n: number;
  relics: number;
  /** Ruin index -> the adventurer who picked it over on its day in `d` (ruinwalks.ts; the player's own search clears it). */
  by?: Record<string, string>;
  /** Index of the last full moon whose boon the player received. */
  moon?: number;
}

export function ensureRuins(s: Pick<GameState, 'ruins'>): RuinsSave {
  if (!s.ruins || typeof s.ruins !== 'object' || Array.isArray(s.ruins)) s.ruins = { d: {}, dry: 0, n: 0, relics: 0 };
  const r = s.ruins;
  if (!r.d || typeof r.d !== 'object' || Array.isArray(r.d)) r.d = {};
  for (const k in r.d) if (!Number.isFinite(r.d[k])) delete r.d[k];
  if (!(r.dry >= 0)) r.dry = 0;
  if (!(r.n >= 0)) r.n = 0;
  if (!(r.relics >= 0)) r.relics = 0;
  if (r.moon !== undefined && !Number.isFinite(r.moon)) delete r.moon;
  if (r.by !== undefined) {
    if (!r.by || typeof r.by !== 'object') delete r.by;
    else for (const k in r.by) if (typeof r.by[k] !== 'string' || r.d[k] === undefined) delete r.by[k];
  }
  return r;
}

export const realmDay = (t: number) => Math.floor(Math.max(0, t) / RUIN_DAY);

/** World seconds until the next realm day starts. */
export const untilNextDay = (t: number) => RUIN_DAY - (Math.max(0, t) % RUIN_DAY);

/**
 * A ruin's key in the save and in its rolls: its index in World.ruins (solo), or its own id on a chunked realm, whose
 * list grows as chunks wake (map2 R1.9: `A_ruin_2`, hashed for the roll).
 */
export function ruinKey(site: LandmarkSite | undefined, i: number): string {
  return site?.key ?? String(i);
}
function ruinSeedOf(site: LandmarkSite | undefined, i: number): number {
  if (!site?.key) return i;
  let h = 0x811c9dc5;
  for (const ch of site.key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h & 0x3fffffff;
}

/** Has the acting player searched ruin `i` today (solo: or an adventurer picked it over)? */
export function ruinSearched(g: Game, i: number): boolean {
  return mine(g).ruins?.d[ruinKey(g.world.ruins?.[i], i)] === realmDay(g.now);
}

/** The ruin whose pillars or centre are at tile (tx, ty), if any (index into World.ruins). */
export function ruinAt(g: Game, tx: number, ty: number): number {
  const list = g.world.ruins ?? [];
  for (let i = 0; i < list.length; i++) if (Math.abs(list[i].x - tx) <= 1 && Math.abs(list[i].y - ty) <= 1) return i;
  return -1;
}

/** What a search of ruin `i` on `day` turns up: a pure roll (seed, site, day) with the given dry streak. */
export function rollRuin(seed: number, i: number, day: number, z: number, dry: number) {
  const r = new RNG((seed ^ 0x7a11c3 ^ Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(day + 1, 0x85ebca6b)) >>> 0);
  r.next();
  const tier = Math.max(2, Math.min(4, z));
  const chance = Math.min(RELIC_MAX, RELIC_BASE + RELIC_PITY * dry);
  const relic = r.next() < chance;
  const gold = tier * r.int(12, 28);
  const pool = RUIN_GOODS[tier] ?? RUIN_GOODS[2];
  const pick = pool[Math.floor(r.next() * pool.length)];
  const qty = r.int(pick.q[0], pick.q[1]);
  return { relic, gold, mat: pick.id, qty };
}

/** Modest finds by tier: the goods an older realm's cellar might still hold. */
export const RUIN_GOODS: Record<number, { id: string; q: [number, number] }[]> = {
  2: [
    { id: 'ore_iron', q: [2, 4] },
    { id: 'essence', q: [1, 2] },
    { id: 'herb_mirewort', q: [2, 4] },
    { id: 'bar_iron', q: [1, 1] },
  ],
  3: [
    { id: 'ore_cobalt', q: [2, 3] },
    { id: 'essence', q: [2, 3] },
    { id: 'herb_emberthistle', q: [2, 3] },
    { id: 'bar_cobalt', q: [1, 1] },
  ],
  4: [
    { id: 'ore_star', q: [1, 3] },
    { id: 'essence', q: [2, 4] },
    { id: 'herb_rimebell', q: [1, 3] },
  ],
};

/** Q11b: does a running quest ask for a lintel-shard at the ruins (The Looping Hand) while the player carries none? */
const wantsShard = (g: Game): boolean => stepSeeks(g, 'use', RUIN_ACT) && countMat(g.p.inv, 'ruin_relic') < 1;

/**
 * Search ruin `i` (the player must be standing by it). The click is a `use` of the ruins first (Q11b), searched today or
 * not: so whoever came before never bars a riddle's answer, and a shard found by this very search does not answer it.
 */
export function searchRuin(g: Game, i: number): 'found' | 'relic' | 'done' | 'far' | 'none' {
  const site = g.world.ruins?.[i];
  if (!site || g.delve) return 'none';
  if (dist(g.p.x, g.p.y, site.x + 0.5, site.y + 0.5) > RUIN_REACH) return 'far';
  const asked = stepSeeks(g, 'use', RUIN_ACT);
  g.act('use', RUIN_ACT);
  const answered = asked && !stepSeeks(g, 'use', RUIN_ACT);
  const save = ensureRuins(mine(g));
  const day = realmDay(g.now);
  const k = ruinKey(site, i);
  if (save.d[k] === day) {
    const h = Math.ceil(untilNextDay(g.now) / 3600);
    const by = save.by?.[k];
    // (a click that answered a riddle is not told it came for nothing)
    if (!answered) g.toast(by ? `Already picked over today by ${by}. New finds in ${h}h.` : `You have already searched these ruins today. New finds in ${h}h.`, '#cccccc');
    return 'done';
  }
  const res = rollRuin(g.s.seed, ruinSeedOf(site, i), day, site.z, save.dry);
  // the roll is not drawn again: a player whose riddle asks for a shard is only never kept waiting past SHARD_SURE
  if (save.dry >= SHARD_SURE && wantsShard(g)) res.relic = true;
  save.d[k] = day;
  if (save.by) delete save.by[k];
  save.n++;
  g.p.gold += res.gold;
  g.ledger('in', 'ruins', res.gold);
  g.giveFound('ruins', res.mat, res.qty);
  g.addFx('levelup', site.x + 0.5, site.y + 0.5);
  g.float(site.x + 0.5, site.y - 0.4, `+${res.gold}g`, '#ffd47a');
  if (res.relic) {
    save.dry = 0;
    save.relics++;
    g.giveFound('ruins', 'ruin_relic', 1);
    g.toast(`Under a fallen lintel: a ${MAT.ruin_relic.name}!`, '#ffcf6a');
    g.say('', `You unearth a [${MAT.ruin_relic.name}] in the old-realm ruins.`, 'loot', '#ffcf6a');
    g.emit('sfx', 'rare');
  } else {
    save.dry++;
    g.toast(`You search the ruins: ${fmtGold(res.gold)} and ${res.qty} ${MAT[res.mat].name}.`, '#e8d8a8');
    g.emit('sfx', 'pickup');
  }
  g.emit('inv');
  g.act('search', RUIN_ACT, 1, k);
  return res.relic ? 'relic' : 'found';
}

// ------------------------------------------------------------------ the moon

const moonDay = (nowMs: number) => Math.floor(nowMs / DAY_CYCLE_MS);
/** Day of the moon's cycle (0..MOON_CYCLE-1); FULL_AGE is the full moon. */
export const moonAge = (nowMs = Date.now()) => ((moonDay(nowMs) % MOON_CYCLE) + MOON_CYCLE) % MOON_CYCLE;
/** Which full moon this is (one per cycle). */
export const moonIndex = (nowMs = Date.now()) => Math.floor(moonDay(nowMs) / MOON_CYCLE);
export const isFullMoon = (nowMs = Date.now()) => moonAge(nowMs) === FULL_AGE;
/** A full moon is up: the full-moon day, between moonrise and moonset. */
export function isFullMoonNight(nowMs = Date.now()): boolean {
  if (!isFullMoon(nowMs)) return false;
  const ph = dayPhase(nowMs);
  return ph >= MOON_RISE && ph < MOON_SET;
}
/** Nights until the next full moon (0 = tonight). */
export const nightsToFull = (nowMs = Date.now()) => (FULL_AGE - moonAge(nowMs) + MOON_CYCLE) % MOON_CYCLE;

/** A short line about the moon, for the standing stones' hover badge. */
export function moonLine(nowMs = Date.now()): string {
  if (isFullMoonNight(nowMs)) return 'The moon is full: stand within the ring';
  const n = nightsToFull(nowMs);
  if (n === 0) return 'The moon will rise full tonight';
  return `Full moon in ${n} night${n > 1 ? 's' : ''}`;
}

/** The ring the player stands in, if any. */
export function ringAt(g: Game, x: number, y: number): LandmarkSite | undefined {
  return (g.world.rings ?? []).find((r) => dist(x, y, r.x + 0.5, r.y + 0.5) <= RING_REACH);
}

/** Per game (two games in one page must not share these): the last check time and the last moon announced. */
const moonSeen = new WeakMap<Game, { check: number; announced: number }>();

/**
 * Per-frame (throttled): the full moon's announcement (the realm's, once), then for each player the boon for standing
 * within a ring and the rings' quest step (S3.3 pattern P3). True when a player received the boon.
 */
export function moonTick(g: Game, nowMs = Date.now(), force = false): boolean {
  if (everyBelow(g)) return false;
  let seen = moonSeen.get(g);
  if (!seen) moonSeen.set(g, (seen = { check: -1, announced: -1 }));
  if (!force && Math.abs(g.now - seen.check) < 1) return false;
  seen.check = g.now;
  const full = isFullMoonNight(nowMs);
  if (full) {
    const idx = moonIndex(nowMs);
    if (seen.announced !== idx) {
      seen.announced = idx;
      g.system('The moon rises full. Out in the wilds, the standing stones are singing.', '#cfe6ff');
    }
  }
  let boon = false;
  g.eachPlayer(() => {
    if (g.delve) return;
    if (full && moonBoonTick(g, nowMs)) boon = true;
    ringQuestTick(g, nowMs);
  });
  return boon;
}

/** The acting player, on a full-moon night: the boon if they stand within a ring and have not had this moon's. */
function moonBoonTick(g: Game, nowMs: number): boolean {
  const idx = moonIndex(nowMs);
  const save = ensureRuins(mine(g));
  if (save.moon === idx || !ringAt(g, g.p.x, g.p.y)) return false;
  save.moon = idx;
  const b = BOONS[MOON_BOON];
  const list = (g.p.tonics ??= []).filter((t) => t.id !== MOON_BOON);
  list.push({ id: MOON_BOON, until: g.now + b.buff.dur });
  g.p.tonics = list;
  g.recalc();
  g.addFx('heal', g.p.x, g.p.y);
  g.float(g.p.x, g.p.y - 1, b.name, b.color, true);
  g.toast(`${b.name}: +${b.buff.value}% experience for ${Math.round(b.buff.dur / 60)} minutes.`, b.color);
  g.system('Moonlight pools within the ring of stones and settles on your shoulders.', '#cfe6ff');
  g.emit('sfx', 'levelup');
  g.emit('equip');
  return true;
}

// ------------------------------------------------------------------ Quests Q9: company for the stones (R4)

/** R4 `q_ring_company` step 2 asks for `use` on this id: standing within any stone ring at Night, a talisman worn. */
export const RING_ACT = 'ring';
/** Said (once per visit) to a player on that step who stands in a ring wearing no talisman. */
export const RING_BARE = 'The stones keep their own counsel. They want to see something you carved yourself, worn where they can see it.';
/** The Moonlit Vigil's length when the ring's step is done under a full moon (the camp tale's promise). */
export const RING_VIGIL_MUL = 2;

/** Per game (runtime): the last ring visit seen (ring, day part, talisman): the act fires once for each. */
const ringSeen = new WeakMap<Actor, string>();

/** Is the player wearing a talisman (a ring or amulet carved at the Trophy Lodge: it carries its trophy's virtue)? */
export const wearsTalisman = (g: Game): boolean => Object.values(g.p.equip).some((it) => !!it?.virtue);

/**
 * Quests Q9 (R4): a player whose quest step asks for the old rings' company, standing within a ring, fires `use ring`
 * once per visit, day part and talisman worn or not (the quest answers by day with its near-miss line; waiting in the
 * ring until Night counts). Without a talisman the stones say so instead. Done under a full moon, the Moonlit Vigil is
 * granted at RING_VIGIL_MUL times its length. Only listens: no rng, nothing saved but the quest's own step.
 */
export function ringQuestTick(g: Game, nowMs = Date.now()): void {
  if (g.delve || !stepSeeks(g, 'use', RING_ACT)) {
    ringSeen.delete(g.actor);
    return;
  }
  const ring = ringAt(g, g.p.x, g.p.y);
  if (!ring) {
    ringSeen.delete(g.actor);
    return;
  }
  const worn = wearsTalisman(g);
  const key = `${ring.key ?? `${ring.x},${ring.y}`}|${timeOfDay(dayPhase(nowMs)).part}|${worn ? 1 : 0}`;
  if (ringSeen.get(g.actor) === key) return;
  ringSeen.set(g.actor, key);
  if (!worn) {
    g.toast(RING_BARE, '#cfc0a0');
    return;
  }
  g.act('use', RING_ACT);
  if (stepSeeks(g, 'use', RING_ACT) || !isFullMoonNight(nowMs)) return;
  // the full moon's company: the vigil, twice as long (and this moon's boon is spent)
  const b = BOONS[MOON_BOON];
  ensureRuins(mine(g)).moon = moonIndex(nowMs);
  const list = (g.p.tonics ??= []).filter((t) => t.id !== MOON_BOON);
  list.push({ id: MOON_BOON, until: g.now + b.buff.dur * RING_VIGIL_MUL });
  g.p.tonics = list;
  g.recalc();
  g.float(g.p.x, g.p.y - 1, b.name, b.color, true);
  g.toast(`${b.name}, twice over: +${b.buff.value}% experience for ${Math.round((b.buff.dur * RING_VIGIL_MUL) / 60)} minutes.`, b.color);
  g.emit('equip');
}
