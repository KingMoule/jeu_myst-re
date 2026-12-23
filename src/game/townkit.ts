// The residents of a drawn town: the shapes their parts share, and the few sums everyone must do alike
// (docs/design/town/people.md). Who they are: src/data/townsfolk.ts. Where they stand: realm/townsfolk.ts. What they
// answer: townanswers.ts. What the town remembers: townwork.ts (rules), realm/townview.ts (the server's side).
// DOM-free, and part of the solo bundle: nothing here may import realm/guide.ts, realm/folk.ts or realm/content.ts.
import { MAT } from '../data/items';
import type { Facts } from '../data/townlines';
import { MARKS, TOWNSFOLK_HUB, type MarkId, type SeatId } from '../data/townsfolk';
import type { XY } from '../data/towns/types';
import type { Game } from './game';
import type { Band, PlannedTown } from './worldlike';
import type { Station } from './world';

// ------------------------------------------------------------------------------------------------ what is saved
/** What one mark holds. */
export interface MarkSave {
  /** Goods in it, 0 to `whole`. Not a whole number once it has worn. */
  pts: number;
  /** The realm day it was first made whole (absent: never yet, and until then it does not wear). */
  first?: number;
  /**
   * The Dusk last settled when that was (DAY_CYCLE_MS counted on the server's wall clock, which runs on while the realm is
   * shut): they gather there on the later ones of that day only (realm/townview.ts writes it). Absent: not known.
   */
  dusk?: number;
  /** Who gave during the first mending, most first: [name, how many]. 24 at most while it lasts, the best 8 afterwards. */
  names: [string, number][];
  /** What adventurers may still give (people.md §5): a third of `whole` at first, then half of each day's wear, added up. */
  npc: number;
}

/** `GameState.town`: what the town remembers. Absent until first used (`newTown`, townwork.ts); solo never has it. */
export interface TownSave {
  /** The common pot: points in it (0 to POT_FULL), and the last five who gave, newest first, each once. */
  pot: { pts: number; by: string[] };
  marks: Record<MarkId, MarkSave>;
  /** The realm day whose wear is counted (a day no player was in the realm is skipped). -1: none yet. */
  day: number;
  /** The fair price of each of FAIR_MATS, a day's average. */
  fair: Record<string, number>;
}

/** `PlayerState.town`: a player's own part. */
export interface PlayerTown {
  /** The realm day of their last bowl. */
  bowl?: number;
}

// ------------------------------------------------------------------------------------------------ what a page is told
export type NewsKind = 'craft' | 'gave' | 'beast' | 'fall' | 'mark';
/** What the residents have heard: the last NEWS_KEEP rows of the last NEWS_LIFE seconds, oldest first. */
export interface NewsRow {
  /** Counts up; the same row keeps it (what a bubble is chosen by). */
  id: number;
  /** Game time. */
  t: number;
  kind: NewsKind;
  /**
   * craft: 'forge' or 'alembic'. gave: 'pot' or a MarkId. beast: the monster id. fall: '' . mark: the MarkId.
   */
  at: string;
  /** craft: the piece's or the draught's name. gave: the material id. beast: its title. fall: the killer's kind by name. mark: 'whole' or 'worn'. */
  what: string;
  /** Who: the maker, the giver, the killer or killers, the fallen; for a mark turned whole its givers, three at most. */
  who: string[];
  /** gave: how many. */
  n?: number;
}
export const NEWS_KEEP = 8;
export const NEWS_LIFE = 600;

/** A mark's look: 0 broken (before its first mending only), 1 worn, 2 sound. */
export type Stage = 0 | 1 | 2;
/** A named beast: 0 fallen, 1 up, 2 due back within ten minutes. */
export type BeastState = 0 | 1 | 2;

/** An open ground that has a good: its district, the point a pin leads to (world tiles), its level, tiles by road from the town. */
export type GroundRow = [district: string, x: number, y: number, band: Band, road: number];
/** Where a named beast haunts: world tiles, its level, tiles by road from the town. */
export type HauntRow = [x: number, y: number, level: number, road: number];

/**
 * What the town tells everybody, made by the server (realm/townview.ts) once a minute at most, the same object for all.
 * On the wire it is `gs.town`. It is **not** `GameState.town`: read it with `townWire(g)`, on the server and on a page.
 */
export interface TownWire {
  beasts: [id: string, state: BeastState][];
  pot: [pts: number, by: string[]];
  /** Rounded down to whole goods; `names`: MarkSave.names without the numbers, 8 at most. */
  marks: [id: MarkId, pts: number, stage: Stage, names: string[]][];
  /** People at the Hearth now. */
  heads: number;
  news: NewsRow[];
  fair: Record<string, number>;
  /**
   * Where they all stand this Dusk instead of their own round (an offset from the hub's middle): the well on a season's
   * first Dusk, a mark or the Waystone on the day it was finished. Changed only as a Dusk begins; kept until the next.
   */
  gather?: XY;
  /** The snapshot only (the plan's, so they never change while a page is open): by good, nearest by road first, 3 at most; by beast. */
  grounds?: Record<string, GroundRow[]>;
  haunts?: Record<string, HauntRow>;
}
const NOTHING: TownWire = Object.freeze({ beasts: [], pot: [0, []] as [number, string[]], marks: [], heads: 0, news: [], fair: {} });
const WIRES = new WeakMap<Game, TownWire>();
/** What the town tells everybody (nothing in the solo game, or before the server said it). Read only. */
export const townWire = (g: Game): Readonly<TownWire> => WIRES.get(g) ?? NOTHING;
/** The server's townview.ts sets it on its game, the page's realmview.ts on its own. */
export const setTownWire = (g: Game, w: TownWire): void => void WIRES.set(g, w);

/** The town whose residents these are, where it stands; null in the solo game and in a realm without it. */
export function residentsTown(g: Game): PlannedTown | null {
  for (const t of g.world.towns ?? []) if (t.plan.hub === TOWNSFOLK_HUB) return t;
  return null;
}

/** A price that moved, or a good with no seller left (townanswers/trade.ts `priceEvents`). Prices of one unit, in gold. */
export interface PriceEvent {
  kind: 'up' | 'down' | 'none';
  mat: string;
  price: number;
  was: number;
}

// ------------------------------------------------------------------------------------------------ the card
/** One line somebody says; `who` only where two speak (the wardens: 'Wilf', 'Tib'). */
export interface CardLine {
  who?: string;
  text: string;
}
/**
 * What a row's button does. The first seven are ops (ops.ts, ticket P10), sent to the realm:
 * - `townSell` [mat, qty, price]: sells to standing orders at `price` or better; nothing stays on the book.
 * - `townFetch` [mat, qty]: from the Vault to the bags.
 * - `townBelt` [total]: Dorcas's basket, made again on the server; refused if it now costs more than `total`.
 * - `townRepair` [total]: everything mended; refused if the bill is now more than `total`.
 * - `potGive` [mat, qty]. `potEat` []. `markGive` [MarkId, qty].
 * The others are the page's own (the card, ticket U4), nothing is sent:
 * - `pin` [x, y, name, lo, hi]: `g.world.guide.setGround`. `unpin` [].
 * - `show` ['listing', id] or ['recipe', id]: opens the station's panel on that listing or recipe.
 */
export type CardOp = 'townSell' | 'townFetch' | 'townBelt' | 'townRepair' | 'potGive' | 'potEat' | 'markGive' | 'pin' | 'unpin' | 'show';
export interface CardAct {
  label: string;
  op: CardOp;
  args: (string | number)[];
  /** Gold it takes: the card asks twice. */
  cost?: number;
}
export interface CardRow {
  /** The same thing keeps its id from one redraw to the next; unique in the card. */
  id: string;
  icon: string;
  text: string;
  sub?: string;
  act?: CardAct;
  /** With `act`: why its button cannot be pressed now, in words. */
  why?: string;
  /** A place or a beast too strong for the player: said in red under the row; its button still works. */
  danger?: string;
}
/** A resident's card, and the slate of the same answer in their station (ui.md §4). Plain text: the UI escapes it. */
export interface CardModel {
  seat: SeatId;
  name: string;
  trade: string;
  place: string;
  question: string;
  /** What they say: filled by the card from `greet` (townvoice.ts), empty here and on a slate. */
  line: CardLine[];
  /** The answer, 3 at most. */
  rows: CardRow[];
  /** A keeper's fourth, thin row: the mark they keep. */
  mark?: CardRow;
  /** B2: a quest to give or a step to hand in. */
  quest?: { label: string; id: string };
  station: Station['id'];
  /** What is true now, for the words: never shown. */
  facts: Facts;
}
/** What a seat's own function gives; `townAnswer` puts the rest round it. */
export type SeatAnswer = Pick<CardModel, 'rows' | 'mark' | 'facts'>;
export const ROWS_MAX = 3;

// ------------------------------------------------------------------------------------------------ what a town body owes
/** The counter work a town body has not done yet (people.md §3), in steps of the book-keeping. */
export interface Owed {
  craft: number;
  trade: number;
  self: number;
}
export type OwedKind = keyof Owed;
/** Steps of each kind kept at most. */
export const OWED_MAX: Readonly<Owed> = { craft: Infinity, trade: 3, self: 3 };

// ------------------------------------------------------------------------------------------------ the numbers
/** Points of a bowl; bowls the pot holds; points when full; bowls adventurers never eat into. */
export const BOWL = 24;
export const POT_BOWLS = 40;
export const POT_FULL = BOWL * POT_BOWLS;
export const POT_KEPT = 20;
export const bowlsIn = (pts: number): number => Math.floor(pts / BOWL + 1e-9);
/** A sound mark holds more than this share of whole; it never wears below the other. */
export const MARK_SOUND = 2 / 3;
export const MARK_FLOOR = 1 / 3;
/** Standing a gift earns with the mark's patron, per 100 g of goods at base value. */
export const MARK_STANDING = 10;
/** Dorcas pays no more than this many times the fair price, nor than this many times base value. */
export const FAIR_MOST = 1.25;
export const BASE_MOST = 3;

/** The most Dorcas pays for one: 1.25 x its fair price (base value until one is known), 3 x base, General Goods' price. */
export function ceilingOf(g: Game, mat: string): number {
  const base = MAT[mat].baseValue;
  const shop = g.vendorStock().find((s) => s.id === mat)?.price ?? Infinity;
  return Math.min(FAIR_MOST * (townWire(g).fair[mat] ?? base), BASE_MOST * base, shop);
}

/** The tier of goods fit for a Combat level (the tiers of gear: 1 to 15, to 30, to 45, beyond). */
export const fitTier = (combat: number): 1 | 2 | 3 | 4 => (combat < 16 ? 1 : combat < 31 ? 2 : combat < 46 ? 3 : 4);

const COMPASS = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
/** `{dir}`: the word for a direction (x to the east, y to the south). */
export const compass = (dx: number, dy: number): string => COMPASS[((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8];
/** `{far}`: how a resident says a road's length (tiles). */
export const farWord = (road: number): string => (road < 150 ? 'Not far' : road < 400 ? 'A fair walk' : 'A long road');

/** A price a unit as the rows say it: "6.2g", "14g". */
export const each = (price: number): string => `${Math.round(price * 10) / 10}g`;

/** Points a mark still lacks to be whole, in goods. */
export const markLacks = (id: MarkId, pts: number): number => Math.max(0, Math.ceil(MARKS[id].whole - pts - 1e-9));
