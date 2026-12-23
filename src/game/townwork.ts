// What the town remembers (docs/design/town/people.md §5, §6): the common pot, the three marks, the fair price of what
// Dorcas buys. The rules only, on the saved record: no Game, no gold, no goods moved (the callers do: ops for the players,
// ticket P10; the bodies at a counter, ticket P8; the minute's tick, ticket P9). Ticket P5. Pure, no clock, no dice.
import { MAT } from '../data/items';
import { FAIR_MATS, MARK_IDS, MARKS, POT_TAKES, type MarkId } from '../data/townsfolk';
import { BASE_MOST, BOWL, MARK_FLOOR, MARK_SOUND, POT_FULL, POT_KEPT, SLATE_NAMES, SLATE_PLAYERS, bowlsIn, markLacks, type MarkSave, type PlayerTown, type Stage, type TownSave } from './townkit';

/** Goods an adventurer brings a mark at once; meals or fish into the pot. */
export const FOLK_GIFT: Readonly<Record<MarkId | 'pot', number>> = { gate: 2, awnings: 2, lamps: 1, pot: 2 };
/** Names kept while a first mending lasts, and once it is done. */
export const NAMES_WHILE = 24;
export const NAMES_KEPT = 8;

/** A town nobody touched yet: the pot empty, each mark at its `start` with a third of its whole for adventurers to give. */
export function newTown(): TownSave {
  const mark = (id: MarkId): MarkSave => ({ pts: MARKS[id].start, names: [], npc: MARKS[id].whole * MARK_FLOOR });
  return { pot: { pts: 0, by: [] }, marks: Object.fromEntries(MARK_IDS.map((id) => [id, mark(id)])) as Record<MarkId, MarkSave>, day: -1, fair: {} };
}

// The record comes from disk: every rule below reads it through these, which put right a missing or damaged field on the
// way, never in anybody's favour, and leave a sound one as it was.
const isRecord = (v: unknown): boolean => typeof v === 'object' && v !== null && !Array.isArray(v);
const held = (v: unknown, lo: number, hi: number, or: number): number => Math.min(hi, Math.max(lo, typeof v === 'number' && Number.isFinite(v) ? v : or));
/** Whole goods out of what was asked: none for nonsense. */
const goods = (n: number): number => (n >= 1 ? Math.floor(n) : 0);
/** A list of names off the disk: what is no name is left out. */
const namesIn = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

function potOf(save: TownSave): TownSave['pot'] {
  if (!isRecord(save.pot)) save.pot = { pts: 0, by: [] };
  const pot = save.pot;
  pot.pts = held(pot.pts, 0, POT_FULL, 0);
  if (!Array.isArray(pot.by)) pot.by = [];
  return pot;
}

/** A mark that is not there at all is a new town's; one with a `first` of any sort has been whole once. */
function markOf(save: TownSave, id: MarkId): MarkSave {
  if (!isRecord(save.marks)) save.marks = newTown().marks;
  if (!isRecord(save.marks[id])) save.marks[id] = newTown().marks[id];
  const m = save.marks[id];
  const { whole, start } = MARKS[id];
  const mended = m.first !== undefined;
  m.pts = held(m.pts, 0, whole, mended ? whole * MARK_FLOOR : start);
  m.npc = held(m.npc, 0, mended ? whole / 6 : whole * MARK_FLOOR, 0);
  if (!Array.isArray(m.names)) m.names = [];
  return m;
}

/** The points one of these is worth in the pot: its base value; 0 for what the pot does not take (POT_TAKES). */
export function potWorth(mat: string): number {
  return POT_TAKES.includes(mat) ? MAT[mat].baseValue : 0;
}

/**
 * The names on the pot's slate at realm day `day`, for the wire: the players who gave that day (`pot.players`, while `pot.day`
 * is `day`), newest first, then `pot.by`, each name once, SLATE_NAMES at most: a player is read there till the day turns, however
 * many adventurers give after them.
 */
export function slateOf(save: TownSave, day: number): string[] {
  const pot: Partial<TownSave['pot']> = isRecord(save.pot) ? save.pot : {};
  const today = pot.day === day ? namesIn(pot.players).slice(0, SLATE_PLAYERS) : [];
  return [...new Set([...today, ...namesIn(pot.by)])].slice(0, SLATE_NAMES);
}

/**
 * Put up to `n` of a good in the pot: whole ones, while the pot is under POT_FULL (the last may run over: the points stop at
 * POT_FULL). The giver goes first in `pot.by` (each name once, five at most). Returns how many it took: 0 when it takes none
 * of that good or is full, and then nothing changes. `day`: a player's gift, on that realm day: the name also goes first in
 * `pot.players` (each once, SLATE_PLAYERS at most; a list of another day is started again).
 */
export function potGive(save: TownSave, mat: string, n: number, name: string, day?: number): number {
  const pot = potOf(save);
  const worth = potWorth(mat);
  const took = worth > 0 ? Math.min(goods(n), Math.ceil((POT_FULL - pot.pts) / worth)) : 0;
  if (!took) return 0;
  pot.pts = Math.min(POT_FULL, pot.pts + took * worth);
  pot.by = [name, ...pot.by.filter((x) => typeof x === 'string' && x !== name)].slice(0, SLATE_NAMES);
  if (day !== undefined && Number.isFinite(day)) {
    const today = pot.day === day ? namesIn(pot.players) : [];
    pot.players = [name, ...today.filter((x) => x !== name)].slice(0, SLATE_PLAYERS);
    pot.day = day;
  }
  return took;
}

/**
 * A player's bowl: 'had' when `mine.bowl` is `day`, 'empty' under one bowl, else 'ok': BOWL points leave the pot and
 * `mine.bowl = day`. Refused, nothing changes.
 */
export function potEat(save: TownSave, mine: PlayerTown, day: number): 'ok' | 'had' | 'empty' {
  // (nowhere to write the bowl down, or no day to write: it counts as had)
  if (!isRecord(mine) || !Number.isFinite(day) || mine.bowl === day) return 'had';
  const pot = potOf(save);
  if (bowlsIn(pot.pts) < 1) return 'empty';
  pot.pts -= BOWL;
  mine.bowl = day;
  return 'ok';
}

/**
 * An adventurer at the Hearth gives, then eats: `took` as `potGive`; `ate` when they gave something and more than POT_KEPT
 * bowls are in the pot after the gift (the bowl leaves it). There is no other way for an adventurer to eat.
 */
export function folkPot(save: TownSave, mat: string, n: number, name: string): { took: number; ate: boolean } {
  const took = potGive(save, mat, n, name);
  const ate = took > 0 && bowlsIn(save.pot.pts) > POT_KEPT;
  if (ate) save.pot.pts -= BOWL;
  return { took, ate };
}

/** A mark's look: under MARK_FLOOR of whole 0, up to MARK_SOUND (included) 1, above it 2, both within 1e-6 (wear is no whole number). (After its first mending a mark never goes under the floor.) */
export function stageOf(id: MarkId, pts: number): Stage {
  const whole = MARKS[id]?.whole;
  if (!(pts >= whole * MARK_FLOOR - 1e-6)) return 0;
  return pts > whole * MARK_SOUND + 1e-6 ? 2 : 1;
}

/**
 * Give up to `n` goods to a mark. Returns how many it took, whole goods, never past `whole` (the last one may be worth less
 * than one point: `markLacks`); whole takes 0. An adventurer's gift (`folk`) is held under `floor(npc)` too and comes off `npc`.
 * Before the first mending the giver's count in `names` grows (kept most first, a tie as they were; past NAMES_WHILE the last
 * goes). When it becomes whole for the first time: `first = day`, `names` cut to NAMES_KEPT, `npc = 0`. Later gifts name nobody
 * there. Every gift it takes writes `last`, whoever gave it.
 */
export function markGive(save: TownSave, id: MarkId, n: number, name: string, folk: boolean, day: number): number {
  if (!MARK_IDS.includes(id)) return 0;
  const m = markOf(save, id);
  let took = Math.min(goods(n), markLacks(id, m.pts));
  if (folk) took = Math.min(took, Math.floor(m.npc + 1e-9));
  if (!took) return 0;
  if (folk) m.npc = Math.max(0, m.npc - took);
  m.pts = Math.min(MARKS[id].whole, m.pts + took);
  m.last = name;
  if (m.first !== undefined) return took;
  const names = m.names.filter((x) => Array.isArray(x) && typeof x[0] === 'string' && Number.isFinite(x[1]));
  const i = names.findIndex((x) => x[0] === name);
  if (i < 0) names.push([name, took]);
  else names[i] = [name, names[i][1] + took];
  names.sort((a, b) => b[1] - a[1]);
  const whole = !markLacks(id, m.pts);
  m.names = names.slice(0, whole ? NAMES_KEPT : NAMES_WHILE);
  if (whole) {
    m.first = day;
    m.npc = 0;
  }
  return took;
}

/**
 * The day's wear. Called every minute **while a player is in the realm**, so a day nobody came has none: nothing when
 * `save.day === day`; else `save.day = day` and, but for the very first call (`day` was -1), each mark that has been whole once
 * loses `whole / 30`, never under `whole * MARK_FLOOR`, and its `npc` gains half of what it really lost, `whole / 6` at most.
 * One step however many days went by. A mark not yet mended once does not wear. Returns the marks that went from sound to worn.
 */
export function markWear(save: TownSave, day: number): MarkId[] {
  const worn: MarkId[] = [];
  if (!Number.isFinite(day) || save.day === day) return worn;
  const first = save.day === -1;
  save.day = day;
  if (first) return worn;
  for (const id of MARK_IDS) {
    const m = markOf(save, id);
    if (m.first === undefined) continue;
    const { whole } = MARKS[id];
    const before = m.pts;
    m.pts = Math.min(before, Math.max(whole * MARK_FLOOR, before - whole / 30));
    m.npc = Math.min(whole / 6, m.npc + (before - m.pts) / 2);
    if (stageOf(id, before) === 2 && stageOf(id, m.pts) === 1) worn.push(id);
  }
  return worn;
}

/**
 * A minute's step of the fair prices: each of FAIR_MATS goes 1/1440 of the way to `avg(mat)`, the last hour's average trade
 * price; undefined (no trade in the hour): it stays. The first price known is taken whole, held between a half of base value
 * and BASE_MOST x base value.
 */
export function fairStep(save: TownSave, avg: (mat: string) => number | undefined): void {
  if (!isRecord(save.fair)) save.fair = {};
  const sound = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
  for (const mat of FAIR_MATS) {
    if (!sound(save.fair[mat])) delete save.fair[mat];
    const price = avg(mat);
    if (!sound(price)) continue;
    const base = MAT[mat].baseValue;
    const known = save.fair[mat];
    save.fair[mat] = known === undefined ? Math.min(BASE_MOST * base, Math.max(base / 2, price)) : known + (price - known) / 1440;
  }
}
