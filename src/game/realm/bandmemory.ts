// Company on the realm (docs/design/realm-parties.md §2.6): what is remembered of an outing. The only writer of
// `PlayerState.company` and `companyDay`. In the save's own reach (save.ts mends the rows), so nothing of the realm's map is taken in. Ticket B1.9.
import { RNG, hash2 } from '../../core/rng';
import { bandLine } from '../../data/bandlines';
import { plural } from '../../data/caravans';
import { MONSTER } from '../../data/monsters';
import { refOf } from '../actor';
import { BOND, adjustBond, affinity, opinionLabel } from '../bonds';
import type { Game } from '../game';
import { realmDay } from '../ruins';
import type { AgentState } from '../state';
import type { Key } from './bandkit';
import { nextStep } from './bandrules';

/** `who`: the number in 'a<n>'; `runs`: outings with them; the last one's `key`, `mob` (a monster id) and realm `day` (ruins.ts `realmDay`); `told`: they have greeted the player since. */
export type CompanyRow = [who: number, runs: number, key: 'tally' | 'beast', mob: string, day: number, told: 0 | 1];
/** Rows kept, newest last: the oldest goes. */
export const COMPANY_ROWS = 12;
/** People a day whose bond an outing warms (an outing is three minutes or a named beast: nobody gets there); past it, none is. */
export const COMPANY_DAY = 500;

const whole = (v: unknown): boolean => Number.isSafeInteger(v) && (v as number) >= 0;
const isRow = (r: unknown): r is CompanyRow =>
  Array.isArray(r) && r.length === 6 && whole(r[0]) && whole(r[1]) && (r[2] === 'tally' || r[2] === 'beast') &&
  typeof r[3] === 'string' && r[3] !== '' && whole(r[4]) && (r[5] === 0 || r[5] === 1);
const whoOf = (a: AgentState): number => Number(a.id.slice(1));

/** A list from disk (save.ts): COMPANY_ROWS at most, each `who` once, a bad row dropped, anything that is no list: none. */
export function mendCompany(raw: unknown): CompanyRow[] {
  if (!Array.isArray(raw)) return [];
  const rows: CompanyRow[] = [];
  for (const r of raw) {
    if (!isRow(r)) continue;
    const i = rows.findIndex((x) => x[0] === r[0]);
    if (i >= 0) rows.splice(i, 1); // (newest last: the later row of a pair stands)
    rows.push(r);
  }
  return rows.slice(-COMPANY_ROWS);
}

/** The day's list from disk (save.ts): the day, then each number once, COMPANY_DAY of them at most; anything else: none. */
export function mendCompanyDay(raw: unknown): number[] | undefined {
  if (!Array.isArray(raw) || !whole(raw[0])) return undefined;
  return [raw[0], ...[...new Set(raw.slice(1).filter(whole))].slice(0, COMPANY_DAY)];
}

/** The first time today for this pair? Then it is written down; the rows forget somebody at the thirteenth, this list does not. */
function firstToday(g: Game, who: number, day: number): boolean {
  const { p } = g;
  if (p.companyDay?.[0] !== day) p.companyDay = [day];
  const seen = p.companyDay;
  if (seen.length > COMPANY_DAY || seen.indexOf(who, 1) > 0) return false;
  seen.push(who);
  return true;
}

/**
 * An outing ended that is worth remembering (band.ts judges), the player acting: bond +BOND.partyPlayer once a realm day for
 * this pair, the row (last in the list, `told` 0), for a named beast a line of the mate's `deeds` (`Sim.recordDeed`). `done`:
 * they were there as it reached its end; if not, nothing says it did: no deed, and the row is written as already told.
 * Returns what the end card says: `label` (bonds.ts `opinionLabel`), and bandrules.ts `nextStep` of the bond as it is now.
 */
export function remember(g: Game, a: AgentState, key: Key, mob: string, now: number, done: boolean): { label: string; next: string | null; more: number } {
  const ref = refOf(g);
  const who = whoOf(a);
  const day = realmDay(now);
  const rows = (g.p.company ??= []);
  const i = rows.findIndex((r) => r[0] === who);
  const had = i >= 0 ? rows.splice(i, 1)[0] : undefined;
  // (a row of today: from a save older than the day's list)
  if (firstToday(g, who, day) && had?.[4] !== day) adjustBond(a, ref, BOND.partyPlayer);
  rows.push([who, (had?.[1] ?? 0) + 1, key === 'tally' ? 'tally' : 'beast', mob, day, done ? 0 : 1]);
  if (rows.length > COMPANY_ROWS) rows.splice(0, rows.length - COMPANY_ROWS);
  if (done && key !== 'tally') g.sim.recordDeed(a, `Brought down ${MONSTER[mob].regional?.title ?? MONSTER[mob].name} with ${g.p.name}.`);
  const bond = affinity(a, ref);
  const step = nextStep(bond);
  return { label: opinionLabel(bond), next: step?.name ?? null, more: step?.more ?? 0 };
}

/**
 * Once a second for the acting player, 5 s in the town (the caller counts), `here`: the live adventurers within 10 tiles. One
 * of them with a row of an earlier realm day, not `told`, and a bond of 0 or more whispers once (data/bandlines.ts `greetTally`,
 * `greetBeast`; `Sim.queueLine`), and the row is `told`. One a visit in all is the caller's to keep.
 */
export function greet(g: Game, here: readonly AgentState[], now: number): void {
  const rows = g.p.company;
  if (!rows?.length || g.sim.isQuiet) return;
  const ref = refOf(g);
  const today = realmDay(now);
  for (const a of here) {
    const who = whoOf(a);
    const row = rows.find((r) => r[0] === who);
    if (!row || row[5] || row[4] >= today || affinity(a, ref) < 0) continue;
    const def = MONSTER[row[3]];
    if (!def) continue;
    // (its own roll, from the seed and the row: no stream of the game's moves)
    const r = new RNG(hash2(who, row[4], g.s.seed) * 4294967296);
    const slots = { p: g.p.name, mobs: plural(def.name), beast: def.regional?.title ?? def.name };
    g.sim.queueLine(a.name, bandLine(r, row[2] === 'tally' ? 'greetTally' : 'greetBeast', a.personality, slots), 1, 'whisper');
    row[5] = 1;
    return;
  }
}
