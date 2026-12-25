import { GUIDES, type Until } from '../data/wiki/guides';
import type { Game } from './game';
import { bookOpen } from './quests';
import { catsOf, crumbs, once, refs } from './wikikit';
import { ref, type Known } from './wikiknown';
import type { Entry, Page } from './wikitypes';

/** A guide's page (docs/design/wiki2.md §4.11): its words and its table, less what speaks of a thing the reader has not met. DOM-free; reads only. */

const GUIDE = new Map(GUIDES.map((x) => [x.id, x]));

/** The best quality of the pieces the reader has: worn, carried, in the Vault. A named piece once found counts for good. */
function bestHeld(g: Game): number {
  const p = g.p;
  const kept = [...p.inv, ...p.stash].flatMap((e) => (e && e.kind !== 'mat' ? [e.item.rarity] : []));
  return Math.max(0, ...kept, ...Object.values(p.equip).flatMap((it) => (it ? [it.rarity] : [])));
}
function met(g: Game, k: Known, until: Until): boolean {
  if (until === 'questbook') return bookOpen(g);
  if (until === 'legendary') return bestHeld(g) >= 4;
  if (until === 'mythic') return bestHeld(g) >= 5;
  return k.entries.has(until);
}

export function guidePage(g: Game, k: Known, e: Entry): Page | null {
  const x = GUIDE.get(e.key);
  if (!x) return null;
  const shut = Object.entries(x.until ?? {}).filter(([, until]) => !met(g, k, until)).map(([says]) => says);
  const said = (t: string) => !shut.some((s) => t.startsWith(s));
  const text = x.text.filter(said);
  const rows = x.table.rows.filter(([first]) => said(first));
  const at = x.lead.indexOf(x.title);
  return {
    entry: e,
    crumbs: crumbs(k, 'list.guides'),
    picture: { kind: 'none', key: '' },
    facts: [],
    lead: at < 0 ? `**${x.title}**. ${x.lead}` : x.lead.replace(x.title, `**${x.title}**`),
    sections: [
      { id: 'how', title: '', text: text.join('\n') },
      ...(rows.length ? [{ id: 'table', title: x.table.title, table: { id: 'table', cols: x.table.cols.map((title, i) => ({ key: `c${i}`, title })), rows: rows.map((r) => ({ cells: [...r] })) } }] : []),
    ],
    nav: [],
    see: once(refs(...x.see.map((id) => ref(k, id)))),
    cats: catsOf(k, e),
  };
}
