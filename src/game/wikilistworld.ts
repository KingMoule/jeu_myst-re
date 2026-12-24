import type { Game } from './game';
import type { Known } from './wikiknown';
import type { Entry, ListPage } from './wikitypes';

/** The lists of beasts, great ones, trades, lands and places (docs/design/wiki2.md §2.5). Not built yet: docs/design/wiki2.md, "Build plan". */
export function worldList(_g: Game, _k: Known, _e: Entry): ListPage | null {
  return null;
}
