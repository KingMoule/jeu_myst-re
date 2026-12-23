// "The town writes it down" (docs/design/town/quests2.md §4, ui.md §6): who has done each of the residents' quests, a count and
// the last names, kept in `TownSave.thanks` and told to every page in `TownWire.thanks`. Pure, no Game: ticket T5 calls
// `thank` when a quest is claimed (`thank(g.s.town ??= newTown(), id, name)`), townview.ts `thanksRows`, save.ts `mendThanks`.
// In the solo bundle through save.ts: small, and nothing here imports the cards' words.
import type { TownSave } from './townkit';

/** Names kept for a quest. */
export const THANKS_NAMES = 8;
/** Quests kept at most (a damaged save cannot grow the wire), and characters of a name. */
export const THANKS_QUESTS = 64;
export const THANKS_LETTERS = 24;

/** `n`: how many have done it. `names`: the last THANKS_NAMES of them, newest first, each once. */
export interface ThanksSave {
  n: number;
  names: string[];
}
/** On the wire: sorted by quest id, so that the same thanks always read the same. */
export type ThanksRow = [quest: string, n: number, names: string[]];

const QUEST_KEY = /^q_[a-z0-9_]{1,40}$/;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isName = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= THANKS_LETTERS;

/**
 * Writes a claim down: `n` + 1 and the name first (one already there moves to the front), THANKS_NAMES at most. Makes
 * `town.thanks` and the quest's row when there are none. An empty name counts and is not written.
 */
export function thank(town: TownSave, quest: string, name: string): void {
  const all = (town.thanks ??= {});
  const row = (all[quest] ??= { n: 0, names: [] });
  row.n++;
  if (name) row.names = [name, ...row.names.filter((x) => x !== name)].slice(0, THANKS_NAMES);
}

/** What the pages are told; undefined when nobody was thanked yet (then the wire has no such part). Copies: the wire is frozen. */
export function thanksRows(town: TownSave): ThanksRow[] | undefined {
  const all = town.thanks;
  const ids = all ? Object.keys(all).sort() : [];
  return ids.length ? ids.map((id) => [id, all![id].n, all![id].names.slice()]) : undefined;
}

/** Claims written down so far, all quests together: when it moves, the wire is made anew (townview.ts `wireTick`). */
export function thanksCount(town: TownSave | undefined): number {
  const all = town?.thanks;
  let n = 0;
  for (const id in all) n += all[id].n;
  return n;
}

/**
 * `thanks` off the disk. A key must read /^q_[a-z0-9_]{1,40}$/ (an unknown quest stays: a newer server may have written it),
 * its row be a record; names: non-empty strings of THANKS_LETTERS at most, each once, the first THANKS_NAMES; `n`: a whole
 * number, never under the names there are (else their number). A row left with n 0 goes; THANKS_QUESTS rows at most; no row
 * left, or no record at all: undefined. Never throws.
 */
export function mendThanks(was: unknown): Record<string, ThanksSave> | undefined {
  if (!isRecord(was)) return undefined;
  const out: Record<string, ThanksSave> = {};
  let rows = 0;
  for (const [id, row] of Object.entries(was)) {
    if (rows >= THANKS_QUESTS) break;
    if (!QUEST_KEY.test(id) || !isRecord(row)) continue;
    const names = Array.isArray(row.names) ? [...new Set(row.names.filter(isName))].slice(0, THANKS_NAMES) : [];
    const n = Number.isSafeInteger(row.n) && (row.n as number) >= names.length ? (row.n as number) : names.length;
    if (!n) continue;
    out[id] = { n, names };
    rows++;
  }
  return rows ? out : undefined;
}
