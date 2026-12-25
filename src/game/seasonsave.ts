import { CROWNS_KEPT, LINE_FULL, OWED_KEPT, RAISE_EVERY, ROPES_MAX, SEASON_WORK } from '../data/seasonwork';
import { SEASONS } from '../data/seasons';
import { SOLO_REF, isPlayerRef } from './actor';
import type { Game, Ref } from './game';

/**
 * The season's work: what is saved of it (inside `WorksSave`), how it is mended on load, and what of it travels to a realm's
 * page (docs/design/works2.md section 8). Rules: seasonwork.ts and raising.ts. All fields optional: no save version.
 */

/** The work that stands now: the realm's. */
export interface SeasonWorkSave {
  /** Work index (seasonwork.ts `workIndex`). */
  idx: number;
  /** When `pts` were counted: what lies there now is `pts * 2^(-(now - at) / USE_HALF)`. */
  at: number;
  /** Points on each of the four lines, at `at`. */
  pts: [number, number, number, number];
  /** Highest stage ready to raise, and the stage raised (0-3; `ready` is never under `raised`). */
  ready: number;
  raised: number;
  /** Gold for the next raising. */
  chest: number;
  /** When a raising comes by itself, and when the last one began (0: none yet). */
  next: number;
  lastRaise: number;
  /** Who brought the last load; whose load made the crown ready (names, 24 characters at most). */
  last?: string;
  by?: string;
  /** Realm: players whose name is down for the next Dusk. As a raising begins they become the first of its `ropes`. */
  called?: Ref[];
  /** The raising that is on: `crew` the adventurers' ids, `ropes` the players who hold one (or had put their name down). */
  raise?: SeasonRaise;
}
export interface SeasonRaise {
  at: number;
  until: number;
  crew: string[];
  ropes: Ref[];
}

/** A player's own part: marks on the work `idx`, their ribbon there (1 earned, 2 gilded) and all ribbons by season id. */
export interface SeasonOwnWork {
  idx: number;
  marks: number;
  ribbon?: 1 | 2;
  /** [earned, of which gilded] */
  ribbons: Record<string, [number, number]>;
}

/** Realm: marks for a player who was gone as a raising ended, paid when they are back: [ref, work index, marks]. */
export type SeasonOwed = [ref: Ref, idx: number, marks: number];

export const NAME_MAX = 24;

/** The switch for the game `g` runs. Every function of the season's work asks it first: off, no branch is taken and no field written. */
export const seasonOn = (g: Game): boolean => (g.chunked ? SEASON_WORK.realm : SEASON_WORK.solo);

/** The saved work as it stands, or null (off, or none begun yet: seasonwork.ts `seasonWorkTick` makes it). */
export const seasonSave = (g: Game): SeasonWorkSave | null => (seasonOn(g) ? g.s.works?.season ?? null : null);

// ------------------------------------------------------------------------------------------------ mending
const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const num = (v: unknown, max: number): number => (fin(v) && v > 0 ? Math.min(v, max) : 0);
const int = (v: unknown, max: number): number => Math.floor(num(v, max));
const isIdx = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const nameOf = (v: unknown): string | undefined => (typeof v === 'string' && v ? v.slice(0, NAME_MAX) : undefined);
const refsOf = (v: unknown): Ref[] => (Array.isArray(v) ? [...new Set(v.filter((r): r is Ref => typeof r === 'string' && isPlayerRef(r)))].slice(0, ROPES_MAX) : []);
/** `fixed` with its keys in the order `raw` had them (a save loaded and saved again is the same text), undefined ones left out. */
function inOrder<T extends object>(raw: Record<string, unknown>, fixed: T): T {
  const out = {} as Record<string, unknown>;
  const f = fixed as Record<string, unknown>;
  for (const k of [...Object.keys(raw), ...Object.keys(f)]) if (Object.prototype.hasOwnProperty.call(f, k) && f[k] !== undefined) out[k] = f[k];
  return out as T;
}

/** The realm's part from disk, put right; undefined when there is nothing to keep (the tick then begins the current work at stage 0). */
export function mendSeason(raw: unknown, now: number): SeasonWorkSave | undefined {
  if (!isRec(raw) || !isIdx(raw.idx)) return undefined;
  const p = Array.isArray(raw.pts) ? raw.pts : [];
  const line = (i: number) => num(p[i], LINE_FULL);
  const raised = int(raw.raised, 3);
  const called = refsOf(raw.called);
  const R = raw.raise;
  let raise: SeasonRaise | undefined;
  if (isRec(R) && fin(R.at) && fin(R.until) && R.at <= now && R.until > R.at) {
    const crew = Array.isArray(R.crew) ? R.crew.filter((x): x is string => typeof x === 'string' && !isPlayerRef(x)).slice(0, ROPES_MAX) : [];
    // (one that ended while the game was shut is still there: the first tick ends it)
    raise = inOrder(R, { at: R.at, until: Math.min(R.until, R.at + 3600), crew, ropes: refsOf(R.ropes) });
  }
  return inOrder<SeasonWorkSave>(raw, {
    idx: raw.idx,
    at: fin(raw.at) ? Math.min(Math.max(0, raw.at), now) : now,
    pts: [line(0), line(1), line(2), line(3)],
    ready: Math.max(raised, int(raw.ready, 3)),
    raised,
    chest: int(raw.chest, 1e12),
    next: fin(raw.next) ? Math.min(Math.max(0, raw.next), now + RAISE_EVERY) : now + RAISE_EVERY,
    lastRaise: num(raw.lastRaise, now),
    last: nameOf(raw.last),
    by: nameOf(raw.by),
    called: called.length ? called : undefined,
    raise,
  });
}

/** The crowned work indexes, oldest first. */
export function mendCrowns(raw: unknown): number[] | undefined {
  const l = Array.isArray(raw) ? raw.filter(isIdx) : [];
  return l.length ? l.slice(-CROWNS_KEPT) : undefined;
}

export function mendOwed(raw: unknown): SeasonOwed[] | undefined {
  const l = Array.isArray(raw)
    ? raw.filter((r) => Array.isArray(r) && typeof r[0] === 'string' && isPlayerRef(r[0]) && isIdx(r[1]) && int(r[2], 1e6) > 0).map((r): SeasonOwed => [r[0], r[1], int(r[2], 1e6)])
    : [];
  return l.length ? l.slice(-OWED_KEPT) : undefined;
}

/** A player's own part from disk, put right (unknown seasons dropped); undefined when there is nothing to keep. */
export function mendOwnSeason(raw: unknown): SeasonOwnWork | undefined {
  if (!isRec(raw)) return undefined;
  const ribbons: Record<string, [number, number]> = {};
  if (isRec(raw.ribbons))
    for (const id of Object.keys(raw.ribbons)) {
      const r = raw.ribbons[id];
      if (!SEASONS.some((s) => s.id === id) || !Array.isArray(r)) continue;
      const n = int(r[0], 1e6);
      if (n) ribbons[id] = [n, int(r[1], n)];
    }
  // (marks of no known work are marks of none, but the ribbons are kept for good)
  const known = isIdx(raw.idx);
  if (!known && !Object.keys(ribbons).length) return undefined;
  const ribbon = known && (raw.ribbon === 1 || raw.ribbon === 2) ? raw.ribbon : undefined;
  return inOrder<SeasonOwnWork>(raw, { idx: known ? (raw.idx as number) : 0, marks: known ? int(raw.marks, 1e9) : 0, ribbon, ribbons });
}

// ------------------------------------------------------------------------------------------------ the wire
/**
 * The work as `me` is told of it: no other player's ref ever leaves the server. In `called` and `raise.ropes` theirs is written as the
 * page's own ref ('player'), so the same reading (`called.includes(refOf(g))`) holds on the page, on the server and in solo.
 */
export function seasonWire(w: SeasonWorkSave, me: Ref): SeasonWorkSave {
  const { called, raise, ...rest } = w;
  const own = (l: Ref[] | undefined): Ref[] => (l?.includes(me) ? [SOLO_REF] : []);
  const out: SeasonWorkSave = rest;
  if (called?.includes(me)) out.called = own(called);
  if (raise) out.raise = { at: raise.at, until: raise.until, crew: raise.crew.filter((x) => !isPlayerRef(x)), ropes: own(raise.ropes) };
  return out;
}
