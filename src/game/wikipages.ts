import type { Game } from './game';
import type { Known } from './wikiknown';
import type { Page } from './wikitypes';

/** The page of a known thing (docs/design/wiki2.md §4); null for what is not known, and for a list (wikilists.ts). Reads only. */
export function page(_g: Game, _id: string, _k?: Known): Page | null {
  return null;
}
