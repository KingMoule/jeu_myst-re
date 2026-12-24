import type { Game } from './game';
import type { Known } from './wikiknown';
import type { Entry, ListPage } from './wikitypes';

/** The lists of goods and of gear (docs/design/wiki2.md §2.5). Not built yet: docs/design/wiki2.md, "Build plan". */
export function goodsList(_g: Game, _k: Known, _e: Entry): ListPage | null {
  return null;
}
