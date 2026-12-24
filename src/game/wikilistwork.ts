import type { Game } from './game';
import type { Known } from './wikiknown';
import type { Entry, ListPage } from './wikitypes';

/** The lists of what a trade gathers and of what a station makes (docs/design/wiki2.md §2.5). Not built yet: docs/design/wiki2.md, "Build plan". */
export function workList(_g: Game, _k: Known, _e: Entry): ListPage | null {
  return null;
}
