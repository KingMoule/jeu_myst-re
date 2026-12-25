import type { Game } from './game';
import { known, type Known } from './wikiknown';
import { goodsList } from './wikilistgoods';
import { workList } from './wikilistwork';
import { worldList } from './wikilistworld';
import type { Entry, ListPage } from './wikitypes';

const WORLD: readonly string[] = ['beasts', 'greats', 'trades', 'lands', 'places', 'guides', 'named', 'quests', 'people'];
/** The builder of a list, by its key: they stand together by what their rows are. */
const builderOf = (key: string): ((g: Game, k: Known, e: Entry) => ListPage | null) => (WORLD.includes(key) ? worldList : /^(ready$|res\.|making\.)/.test(key) ? workList : goodsList);

/** A list page (docs/design/wiki2.md §2.5); null when nothing known stands in it. Reads only. */
export function listPage(g: Game, id: string, k: Known = known(g)): ListPage | null {
  const e = k.entries.get(id);
  return e?.kind === 'list' ? builderOf(e.key)(g, k, e) : null;
}
