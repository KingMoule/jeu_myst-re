import type { Game } from './game';
import { beastPage } from './wikibeast';
import { gearPage } from './wikigear';
import { goodPage } from './wikigood';
import { known, type Known } from './wikiknown';
import { personPage, shopPage } from './wikifolk';
import { guidePage } from './wikiguide';
import { landPage } from './wikiland';
import { secondNav } from './wikinav';
import { questPage } from './wikiquest';
import { resPage } from './wikires';
import { tradePage } from './wikitrade';
import { setPage, uniquePage } from './wikiunique';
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
  quest: questPage,
  person: personPage,
  shop: shopPage,
  unique: uniquePage,
  set: setPage,
};

/** The page of a known thing (docs/design/wiki2.md §4); null for what is not known, and for a list (wikilists.ts). Reads only. */
export function page(g: Game, id: string, k: Known = known(g)): Page | null {
  const e = k.entries.get(id);
  const p = (e && BUILD[e.kind]?.(g, k, e)) ?? null;
  const more = p && secondNav(g, k, p);
  if (!more) return p;
  // (a page in the box is not under See also as well)
  const there = new Set(more.rows.flatMap((r) => r.refs.map((x) => x.id)));
  return { ...p, nav: [...p.nav, more], see: p.see.filter((x) => !there.has(x.id)) };
}
