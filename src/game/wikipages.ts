import type { Game } from './game';
import { beastPage } from './wikibeast';
import { gearPage } from './wikigear';
import { goodPage } from './wikigood';
import { known, type Known } from './wikiknown';
import { guidePage } from './wikiguide';
import { landPage } from './wikiland';
import { resPage } from './wikires';
import { tradePage } from './wikitrade';
import type { Entry, Page, PageKind } from './wikitypes';

/** A builder for each kind, in a module of its own; a kind without one has no page yet. */
const BUILD: Partial<Record<PageKind, (g: Game, k: Known, e: Entry) => Page | null>> = {
  beast: beastPage,
  boss: beastPage,
  res: resPage,
  item: goodPage,
  gear: gearPage,
  skill: tradePage,
  land: landPage,
  place: landPage,
  guide: guidePage,
};

/** The page of a known thing (docs/design/wiki2.md §4); null for what is not known, and for a list (wikilists.ts). Reads only. */
export function page(g: Game, id: string, k: Known = known(g)): Page | null {
  const e = k.entries.get(id);
  return (e && BUILD[e.kind]?.(g, k, e)) ?? null;
}
