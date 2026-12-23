// How a resident's line is chosen and written (docs/design/town/voice.md §4: rungs, slots, "Not repeating"). The words and
// their triggers: src/data/townlines.ts. What is true: the answers (`CardModel.facts`), the news and the prices below, and
// what the page remembers (`Memory`). Ticket P7. Pure and DOM-free; no dice: the caller gives a hash.
import { MAT } from '../data/items';
import { LINES, type Bank, type Facts, type Slots } from '../data/townlines';
import type { MarkId, SeatId } from '../data/townsfolk';
import { qtyName } from './contracts';
import { each, type CardLine, type NewsRow, type PriceEvent } from './townkit';

/** The rung of a reply that is a resident's hook: right after the player's business, once a realm day. */
const HOOK = 2;

/** A line chosen: its id (`<trigger>#<index of the variant>`), its rung, and its words, slots filled. */
export interface Said {
  id: string;
  rung: number;
  line: CardLine[];
}

/** What a page remembers of one resident until it is loaded again (never saved, never sent). A new one: `{ last: [], once: [] }`. */
export interface Memory {
  /** The ids of their last three replies, newest first. */
  last: string[];
  /** The `once` triggers already said. */
  once: string[];
  /** When they last spoke (real ms), at which rung, and how many times within a minute. */
  at?: number;
  rung?: number;
  times?: number;
  /** The realm day of their last hook (a reply of rung HOOK). */
  hook?: number;
}

/**
 * Write a variant: null when a slot has no fact, or `{n}` is under 2. `{mat}` prints `MAT[id].name`; `{qty} {mat}` side by side
 * `qtyName(mat, qty)`; everything else as given. The first letter is raised ("the Lamp-Eater is up" at the head of a line). A
 * pair `W: ... T: ...` gives two lines, `who` 'Wilf' and 'Tib' (each one's first letter raised); others one, without `who`.
 * The habit's `*` is never printed. A `{dir}` or a `{beast}` that opens a later sentence is raised too.
 */
export function fill(says: string, slots: Slots, player: string): CardLine[] | null {
  let ok = true;
  const text = says.replace(/\*$/, '').replace(SLOT, (_, name: string | undefined, at: number, all: string) => {
    // (no name: the number and the good side by side)
    const good = !name || name === 'mat' ? MAT[slots.mat] : undefined;
    let v = name === 'player' ? player : slots[name ?? 'qty'];
    if (v === undefined || v === '' || ((!name || name === 'mat') && !good) || (name === 'n' && Number(v) < 2)) {
      ok = false;
      return '';
    }
    if (!name) return qtyName(String(slots.mat), Number(v));
    if (good) return good.name;
    v = String(v);
    return (name === 'dir' || name === 'beast') && OPENS.test(all.slice(0, at)) ? raise(v) : v;
  });
  if (!ok) return null;
  const pair = PAIR.exec(text);
  if (!pair) return [{ text: raise(text) }];
  return [{ who: 'Wilf', text: raise(pair[1]) }, { who: 'Tib', text: raise(pair[2]) }];
}

const SLOT = /\{qty\} \{mat\}|\{(\w+)\}/g;
const OPENS = /(^|[.?!] |[WT]: )$/;
const PAIR = /^W: (.+?) T: (.+)$/;
const raise = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const banksOf = (seat: SeatId): Readonly<Record<string, Bank>> => LINES[seat];
const variantsOf = (bank: Bank): string[] => bank.says.split(' / ');
/** Is the line of this id one with the habit? */
const isHabit = (seat: SeatId, id: string): boolean => {
  const [trigger, i] = id.split('#');
  const bank = banksOf(seat)[trigger];
  return !!bank && !!variantsOf(bank)[Number(i)]?.endsWith('*');
};
/** The variants of a bank that can be written with these slots. */
const written = (trigger: string, bank: Bank, slots: Slots, player: string): Said[] =>
  variantsOf(bank).flatMap((v, i) => {
    const line = fill(v, slots, player);
    return line ? [{ id: `${trigger}#${i}`, rung: bank.rung, line }] : [];
  });
const pick = (from: readonly Said[], hash: number): Said | null => (from.length ? from[(hash >>> 0) % from.length] : null);

/**
 * A reply (banks of kind `r`) for what is true, or null: nothing left to say, a nod. `last3`: the ids they last said, newest
 * first. `above`: only rungs over this one (0: all). Triggers go in LINES order, rung by rung; for each true one, its variants
 * less those `fill` refuses, those in `last3`, and the habit's (`*`) when either of the first two of `last3` was one; the first
 * trigger with a variant left wins, the variant `hash % count`. On rung 4 the variants of all true triggers are one bank.
 */
export function lineFor(seat: SeatId, facts: Facts, hash: number, last3: readonly string[], player: string, above = 0): Said | null {
  const spiced = last3.slice(0, 2).some((id) => isHabit(seat, id));
  const found: Said[] = [];
  for (const [trigger, bank] of Object.entries(banksOf(seat))) {
    // the first trigger with something left has won; only rung 4 goes on gathering
    if (found.length && !(found[0].rung === 4 && bank.rung === 4)) break;
    const slots = facts[trigger];
    if (!slots || bank.kind !== 'r' || bank.rung <= above) continue;
    for (const said of written(trigger, bank, slots, player)) {
      if (!last3.includes(said.id) && !(spiced && isHabit(seat, said.id))) found.push(said);
    }
  }
  return pick(found, hash);
}

/** A bubble (banks of kind `b`): the first true trigger's variant `hash % count`, among those `fill` accepts. The same for every page that gives the same facts and hash. */
export function bubbleFor(seat: SeatId, facts: Facts, hash: number): Said | null {
  for (const [trigger, bank] of Object.entries(banksOf(seat))) {
    const slots = facts[trigger];
    if (!slots || bank.kind !== 'b') continue;
    const said = pick(written(trigger, bank, slots, ''), hash);
    if (said) return said;
  }
  return null;
}

/**
 * What they say when their card opens, or something was just done there (its trigger is in `facts`): `lineFor`, with the
 * memory applied and written. `nowMs`: a page clock. `day`: `realmDay(g.now)`. Before: the `once` triggers in `mem.once` and,
 * when `mem.hook === day`, the hooks are taken out of the facts. Spoken to within 60 s of `mem.at`: the second time
 * `above = mem.rung`, the third and on [] (a nod); a fact named in `did` is new business: then as the first time. After:
 * `last` (three), `once`, `at`, `rung`, `times`, `hook`. No line: [], and only `at` and `times` are written.
 */
export function greet(seat: SeatId, facts: Facts, mem: Memory, nowMs: number, day: number, player: string, hash: number, did?: string): CardLine[] {
  const banks = banksOf(seat);
  const business = did !== undefined && facts[did] !== undefined;
  const again = !business && mem.at !== undefined && nowMs - mem.at < 60_000;
  const times = again ? (mem.times ?? 1) + 1 : 1;
  mem.at = nowMs;
  mem.times = times;
  if (times >= 3) return [];
  const open: Facts = {};
  for (const trigger in facts) {
    const bank = banks[trigger];
    if (bank && !(bank.once && mem.once.includes(trigger)) && !(bank.rung === HOOK && mem.hook === day)) open[trigger] = facts[trigger];
  }
  const said = lineFor(seat, open, hash, mem.last, player, times === 2 ? (mem.rung ?? 0) : 0);
  if (!said) return [];
  const trigger = said.id.split('#')[0];
  mem.last = [said.id, ...mem.last].slice(0, 3);
  if (banks[trigger].once) mem.once.push(trigger);
  mem.rung = said.rung;
  if (said.rung === HOOK) mem.hook = day;
  return said.line;
}

/**
 * Whose bubble a news row is, and what it makes true. One teller a row:
 * craft at 'forge': smith `rare` { who, item: what }; at 'alembic': apothecary `strong` { who, item }. gave to 'pot': innkeeper
 * `gift` { who, mat: what }; to a mark: null (its keeper's reply tells it). beast: gate_wardens `fallen` { beast: what, who }.
 * fall: innkeeper `fall` { who, mob: what }. mark 'whole': gate: smith `gateTurns`; awnings: trader `clothTurns`; lamps:
 * gate_wardens `lampsTurn`, all { who }; 'worn': null. `who` is `row.who[0]`; a row with nobody: null.
 */
export function newsFacts(row: NewsRow): { seat: SeatId; facts: Facts } | null {
  const who = row.who[0];
  if (!who) return null;
  const tell = (seat: SeatId, trigger: string, slots: Slots) => ({ seat, facts: { [trigger]: slots } });
  switch (row.kind) {
    case 'craft':
      if (row.at === 'forge') return tell('smith', 'rare', { who, item: row.what });
      return row.at === 'alembic' ? tell('apothecary', 'strong', { who, item: row.what }) : null;
    case 'gave':
      return row.at === 'pot' ? tell('innkeeper', 'gift', { who, mat: row.what }) : null;
    case 'beast':
      return tell('gate_wardens', 'fallen', { beast: row.what, who });
    case 'fall':
      return tell('innkeeper', 'fall', { who, mob: row.what });
    case 'mark': {
      if (row.what !== 'whole') return null;
      const [seat, trigger] = MARK_TELLER[row.at as MarkId];
      return tell(seat, trigger, { who });
    }
  }
}
/** Who calls a mark turned whole. */
const MARK_TELLER: Readonly<Record<MarkId, [SeatId, string]>> = { gate: ['smith', 'gateTurns'], awnings: ['trader', 'clothTurns'], lamps: ['gate_wardens', 'lampsTurn'] };

/**
 * The same for a price that moved, every teller who could say it, the first by choice. Sabeth always: `up` / `down` { price:
 * each(price), mat, was: each(was) }, `none` { mat }. After her, by the good: 'up' of a `herb_`: apothecary `dear` { mat, price };
 * 'none' of an `ore_` or a `bar_`: smith `noOre` { mat }; 'none' of a `fish_`: innkeeper `noFish` { mat }.
 */
export function priceFacts(e: PriceEvent): { seat: SeatId; facts: Facts }[] {
  const { kind, mat } = e;
  const price = each(e.price);
  const out: { seat: SeatId; facts: Facts }[] = [{ seat: 'trader', facts: { [kind]: kind === 'none' ? { mat } : { price, mat, was: each(e.was) } } }];
  if (kind === 'up' && mat.startsWith('herb_')) out.push({ seat: 'apothecary', facts: { dear: { mat, price } } });
  if (kind === 'none' && (mat.startsWith('ore_') || mat.startsWith('bar_'))) out.push({ seat: 'smith', facts: { noOre: { mat } } });
  if (kind === 'none' && mat.startsWith('fish_')) out.push({ seat: 'innkeeper', facts: { noFish: { mat } } });
  return out;
}
