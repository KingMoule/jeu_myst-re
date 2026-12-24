import type { SkillId } from '../data/skills';
import type { Game } from './game';
import type { Entry, Ref } from './wikitypes';

/** What the reader may see: lists, search, navboxes, links, cards and counts read this and nothing else (docs/design/wiki2.md §3, §6). */
export interface Known {
  /** Every page, those behind the door `named` too. */
  entries: ReadonlyMap<string, Entry>;
  /** Without those: what is listed, counted and offered. In reading order. */
  listed: readonly Entry[];
  /** The lists with a page in them, in the order of the navigation column. */
  lists: readonly Entry[];
}

export function known(_g: Game, _seen: readonly string[] = []): Known {
  return { entries: new Map(), listed: [], lists: [] };
}

/** The page of a thing in the world or a window; null when it has none. */
export function pageOf(_k: Known, _what: { mob?: string; boss?: string; node?: string; mat?: string; gear?: string; place?: string; skill?: string; station?: string }): string | null {
  return null;
}

/** A link to a page, its title as the text; null for what is not known: the row is left out. */
export function ref(_k: Known, _id: string, _more?: { text?: string; row?: string; chip?: string }): Ref | null {
  return null;
}

/** The pages a trade's level brought ("Smithing 12: 3 new pages"). */
export function broughtBy(_g: Game, _skill: SkillId, _level?: number): Entry[] {
  return [];
}
