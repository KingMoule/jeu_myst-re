import type { Game } from './game';
import type { Known } from './wikiknown';
import type { ListPage } from './wikitypes';

/** A list page (docs/design/wiki2.md §2.5); null when nothing known stands in it. Reads only. */
export function listPage(_g: Game, _id: string, _k?: Known): ListPage | null {
  return null;
}
