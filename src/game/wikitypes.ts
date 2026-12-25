import type { ArticleKind, SectionId } from '../data/wikidefs';

/**
 * The shapes of the Marchbook, second edition (docs/design/wiki2.md §6): what the core hands the interface. Plain data, no
 * html, no words of Pell's (a section only says which of them it wants). Built by wikiknown.ts, wikipages.ts, wikilists.ts.
 */

/** `yours`: open by the player's own record. `shown`: a window of the game names it. `named`: only a recipe's row does (§3.1): in no list, navbox, box or count. */
export type Door = 'yours' | 'shown' | 'named';
export type PageKind = ArticleKind | 'gear' | 'list' | 'guide' | 'quest' | 'person' | 'shop' | 'unique' | 'set';

/** Another word the search takes for a page; `row`: the line of its table it means ("Iron Sword" on the Sword's page). */
export interface Alias {
  text: string;
  row?: string;
}

/** A known thing: one page. */
export interface Entry {
  /** `<kind>.<key>`. */
  id: string;
  kind: PageKind;
  key: string;
  title: string;
  /** What it is, in a word or three, under its name in a suggestion or a card: "Food", "Beast of the Greenwood". */
  under: string;
  door: Door;
  /** The lists it stands in, each `list.<id>` or `list.<id>#<chip>`. Always empty behind the door `named`. */
  cats: string[];
  alias: Alias[];
}

/** A name. `id` '': plain text, for what the player's own record names and that has no page. */
export interface Ref {
  id: string;
  text: string;
  /** The line of a table to scroll to (`Row.id`). */
  row?: string;
  /** The chip a list opens with (`Chip.id`). */
  chip?: string;
}

/** What something asks for, as `needsHtml` (ui/kit/kit.ts) takes it. */
export interface Need {
  id: string;
  need: number;
  /** In the bags and the Vault. */
  have: number;
  /** How many of them are in the Vault. */
  vault?: number;
}

/**
 * A button. `mark`: a kind of beast on the map (MONSTER id). `goto`: a recipe's row at its bench (PLAYER_RECIPES id).
 * `way`: the goal arrow (goalmarker.ts `findTarget`), `node:<NODE_DEFS id>` or `station:<StationId>`.
 */
export interface Act {
  act: 'mark' | 'goto' | 'way';
  arg: string;
  text: string;
}

/** null: not noted yet, or not known here. An en dash, never a zero. */
/** `line`: a sentence, with the markup of a lead (`**bold**`, `[[id|text]]`). */
export type Cell = string | number | null | Ref | Ref[] | { chips: Need[] } | { line: string } | Act;

export interface Fact {
  label: string;
  value: Cell;
}

export interface Col {
  key: string;
  title: string;
  /** Right-aligned, sorted as a number, best first. */
  num?: boolean;
  /** 1: at every width; 2: from 420 px of the page column; 3: from 560 px; 4: from 860 px (its good's own page has it as well). None: 1. */
  p?: 1 | 2 | 3 | 4;
  /** What a dash (null) means in it: "no price just now". None: not noted yet. */
  none?: string;
}

export interface Row {
  /** Its own within the table; `Ref.row` and `Alias.row` lead to it. A recipe's row has the recipe's id. */
  id?: string;
  /** One for each column. */
  cells: Cell[];
  gilt?: boolean;
  /** A rule across the table: the player's own level. */
  lit?: boolean;
  /** The chips it answers to (`Chip.id`). */
  tags?: string[];
  /** Columns (`Col.key`) whose number comes of an old price: the word stands beside it. */
  old?: string[];
  /** Columns whose number counts on something that is not for sale now: marked too, and never above one that is not. */
  short?: string[];
}

export interface Table {
  id: string;
  cols: Col[];
  /** In the order they are to be read before a heading is clicked. */
  rows: Row[];
  /** The heading they are sorted by to begin with: a column's key, `-key` from the most down. None: the headings do not sort. */
  sort?: string;
  /** So many, then "Show all". */
  first?: number;
  /** The first so many are behind the reader: folded away, with "Show all" over the table. */
  behind?: number;
  /** The lines under it: what a dash stands for, what a column counts ("XP a minute: ..." goes with that column). */
  note?: string | string[];
}

/** A framed box in a section: one way to make a thing. */
export interface Box {
  id: string;
  title: string;
  facts: Fact[];
}

export interface Section {
  id: string;
  /** '' has no heading, and no line in the contents. */
  title: string;
  /** One of Pell's, from the lazy words (`WORDS[page.entry.id][words]`). Without words there the section is left out. */
  words?: SectionId;
  /** Worked-out prose; plain text. */
  text?: string;
  boxes?: Box[];
  table?: Table;
  /** The one plain sentence where a reader expects something and nothing is noted (§3.2). */
  stub?: string;
}

/** What to draw at the head of the infobox and in a card: `kind` and `key` as an entry has them; a list's is a station's or a trade's. */
export interface Picture {
  kind: PageKind | 'station' | 'none';
  key: string;
}

export interface Navbox {
  title: string;
  /** `label` '' for a family of one row. This page is among the refs: the renderer sets it in bold. */
  rows: { label: string; refs: Ref[] }[];
}

export interface Page {
  entry: Entry;
  /** Main page (id `home`), portal (a list or plain text), list. Not the page itself. */
  crumbs: Ref[];
  picture: Picture;
  /** The gilt frame of a beast known to the last rank. */
  gilt?: boolean;
  facts: Fact[];
  /** One sentence with links; the title is `**bold**`, a link `[[id|text]]`. Pell's `look` or `desc` comes after it. */
  lead: string;
  /** The good's own description, a place's text, a trade's. Plain text; none where Pell's `look` stands in its place. */
  desc?: string;
  /** The line at the head of a page that is not `yours`. */
  stub?: string;
  sections: Section[];
  nav: Navbox[];
  see: Ref[];
  /** Links to lists, their chips set. */
  cats: Ref[];
}

export interface Chip {
  id: string;
  name: string;
  /** Rows it lets through. */
  n: number;
}

/** A list: one table with its chips. */
export interface ListPage {
  entry: Entry;
  crumbs: Ref[];
  picture: Picture;
  lead: string;
  /** Beside the lead: a station's trade and where it stands. */
  facts: Fact[];
  /** "All" is the interface's own, before them. Only those that let a row through. */
  chips: Chip[];
  table: Table;
}
