/**
 * The search of the Marchbook (docs/design/wiki2.md §2.4): what the box suggests while it is typed in, and the results page. It reads the
 * known pages (game/wikiknown.ts) and nothing else, so it cannot tell a thing that is not known from one that does not exist. Pure
 * (tests/wikishell.test.ts). The index is made once for a set of known pages; a letter typed is then a walk over a few hundred names.
 */
import { escapeHtml } from '../../core/util';
import { EVERYDAY, NAV_GROUPS, SEARCH } from '../../data/wiki/site';
import type { Known } from '../../game/wikiknown';
import type { Entry } from '../../game/wikitypes';
import { near } from './typo';

/** Lower case, no accent, no apostrophe, single spaces: how names and what is typed are compared. */
export const plain = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** A word as typed, and what it may be the plural of ("wolves", "berries", "swords"). */
export function forms(word: string): string[] {
  if (word.length < 4 || !word.endsWith('s') || word.endsWith('ss')) return [word];
  const out = [word, word.slice(0, -1)];
  if (word.endsWith('ies')) out.push(`${word.slice(0, -3)}y`);
  else if (word.endsWith('ves')) out.push(`${word.slice(0, -3)}f`);
  else if (word.endsWith('es')) out.push(word.slice(0, -2));
  return out;
}

interface Name {
  /** As it reads. */
  said: string;
  text: string;
  words: string[];
  row?: string;
}
interface Item {
  e: Entry;
  title: Name;
  alias: Name[];
  under: string[];
}
export interface Index {
  items: Item[];
  by: ReadonlyMap<string, Entry>;
}
const nameOf = (said: string, row?: string): Name => {
  const text = plain(said);
  return { said, text, words: text.split(' '), row };
};
/** Those behind the door `named` too, after the others: a search is one of the ways to them. */
export function indexOf(k: Known): Index {
  const all = [...k.entries.values()];
  const item = (e: Entry): Item => ({ e, title: nameOf(e.title), alias: e.alias.map((a) => nameOf(a.text, a.row)), under: plain(e.under).split(' ') });
  return { items: [...all.filter((e) => e.door !== 'named'), ...all.filter((e) => e.door === 'named')].map(item), by: k.entries };
}

export interface Hit {
  entry: Entry;
  /** The name it was found by, when that is the name of a line on its page ("Iron Sword" on the Sword's). */
  as?: string;
  row?: string;
  /** Nothing goes by what was typed; this is a slip or two from it. */
  near?: true;
}

/** The first page an everyday word leads to: `whole` typed out, or its first three letters and more. */
function everyday(ix: Index, words: readonly string[]): { entry: Entry; whole: boolean } | null {
  for (const whole of [true, false])
    for (const d of EVERYDAY) {
      const entry = ix.by.get(d.to) ?? ix.by.get(d.or ?? '');
      if (!entry) continue;
      const is = (w: string, x: string) => (whole ? forms(w).includes(x) : w.length >= 3 && x.startsWith(w));
      if (whole ? words.some((w) => d.words.some((x) => is(w, x))) : words.length === 1 && d.words.some((x) => is(words[0], x))) return { entry, whole };
    }
  return null;
}

/** Best first. The order of the spec: title equal, title begins, words of it begin, another name of it, what kind of thing it is. */
export function find(ix: Index, typed: string): Hit[] {
  const q = plain(typed);
  if (!q) return [];
  const words = q.split(' ').map(forms);
  const wholes = words.length === 1 ? words[0] : [q, ...words.at(-1)!.slice(1).map((w) => [...q.split(' ').slice(0, -1), w].join(' '))];
  const begins = (w: readonly string[], among: readonly string[]) => w.some((f) => among.some((x) => x.startsWith(f)));
  /** 0 equal, 1 begins, 2 every word typed begins one of its words, in any order; -1 not it. */
  const fit = (n: Name): number => (wholes.includes(n.text) ? 0 : wholes.some((w) => n.text.startsWith(w)) ? 1 : words.every((w) => begins(w, n.words)) ? 2 : -1);
  const hits: { hit: Hit; rank: number; at: number }[] = [];
  ix.items.forEach((it, at) => {
    const own = fit(it.title);
    if (own >= 0) return void hits.push({ hit: { entry: it.e }, rank: own, at });
    let best = 9, by: Name | undefined;
    for (const a of it.alias) {
      const f = fit(a);
      if (f >= 0 && f < best) [best, by] = [f, a];
    }
    if (by) return void hits.push({ hit: { entry: it.e, ...(by.row && { as: by.said, row: by.row }) }, rank: 3 + best / 10, at });
    if (words.every((w) => begins(w, it.under) || begins(w, it.title.words))) hits.push({ hit: { entry: it.e }, rank: 4, at });
  });
  const day = everyday(ix, q.split(' '));
  if (day) {
    // (a word typed out in full means its page, before all but a page of that very name; the beginning of one waits behind names that begin so)
    const rank = day.whole ? 0.5 : 1.5;
    const had = hits.find((h) => h.hit.entry.id === day.entry.id);
    if (had) had.rank = Math.min(had.rank, rank);
    else hits.push({ hit: { entry: day.entry }, rank, at: -1 });
  }
  return hits.sort((a, b) => a.rank - b.rank || +(a.hit.entry.door === 'named') - +(b.hit.entry.door === 'named') || a.at - b.at).map((h) => h.hit);
}

/** So many of the closest, when nothing goes by what was typed. */
const CLOSE = 6;
/** What the box shows: what is found, or else the names closest to what was typed, the fewest slips first. */
export function look(ix: Index, typed: string): Hit[] {
  const hits = find(ix, typed);
  const words = plain(typed).split(' ').filter(Boolean);
  if (hits.length || !words.length) return hits;
  const close = ix.items.flatMap((it, at) => {
    const own = near(words, it.title.words);
    let best = own ?? Infinity, by: Name | undefined;
    for (const a of it.alias) {
      const n = near(words, a.words);
      if (n !== null && n < best) [best, by] = [n, a];
    }
    return best === Infinity ? [] : [{ hit: { entry: it.e, ...(by?.row && { as: by.said, row: by.row }), near: true as const }, best, at }];
  });
  for (const d of EVERYDAY) {
    const entry = ix.by.get(d.to) ?? ix.by.get(d.or ?? ''), n = near(words, d.words);
    if (entry && n !== null && !close.some((c) => c.hit.entry.id === entry.id)) close.push({ hit: { entry, near: true }, best: n + 0.5, at: -1 });
  }
  return close.sort((a, b) => a.best - b.best || a.at - b.at).slice(0, CLOSE).map((c) => c.hit);
}

// ------------------------------------------------------------------ the group of a page: on the results page and in the navigation column

export type GroupId = Exclude<keyof typeof NAV_GROUPS, 'recent'>;
const KIND_GROUP: Partial<Record<Entry['kind'], GroupId>> = { beast: 'creatures', boss: 'creatures', item: 'goods', gear: 'gear', skill: 'trades', res: 'land', land: 'land', place: 'land', guide: 'guides', quest: 'people', person: 'people', shop: 'people', unique: 'gear', set: 'gear' };
const LIST_GROUP: Readonly<Record<string, GroupId>> = { ready: 'making', beasts: 'creatures', greats: 'creatures', trades: 'trades', lands: 'land', places: 'land', guides: 'guides', named: 'gear', quests: 'people', people: 'people' };
export function groupOf(e: Pick<Entry, 'kind' | 'key'>): GroupId {
  if (e.kind !== 'list') return KIND_GROUP[e.kind] ?? 'goods';
  const head = e.key.split('.')[0];
  return head === 'gear' ? 'gear' : head === 'making' ? 'making' : head === 'res' ? 'land' : (LIST_GROUP[head] ?? 'goods');
}

/** Found in Pell's text and not by name. */
export interface Said {
  id: string;
  line: string;
}
/** By group, the group of the best hit first. */
export function grouped(hits: readonly Hit[]): { id: GroupId; hits: Hit[] }[] {
  const out = new Map<GroupId, Hit[]>();
  for (const h of hits) {
    const g = groupOf(h.entry);
    out.set(g, [...(out.get(g) ?? []), h]);
  }
  return [...out].map(([id, list]) => ({ id, hits: list }));
}

// ------------------------------------------------------------------ html

/** Draws the small picture of a page (ui/wiki.ts `thumbHtml`). */
export type Pic = (e: Pick<Entry, 'kind' | 'key'>) => string;
/** `text` with what was typed of it in bold; html. */
export function lit(text: string, typed: string): string {
  const words = plain(typed).split(' ').filter(Boolean).flatMap(forms).sort((a, b) => b.length - a.length);
  if (!words.length) return escapeHtml(text);
  return text
    .split(/(\s+)/)
    .map((w) => {
      const by = words.find((x) => plain(w).startsWith(x));
      if (!by) return escapeHtml(w);
      // (an apostrophe or a bracket in the word is not counted by `plain`)
      let n = 0, seen = 0;
      while (seen < by.length && n < w.length) seen += plain(w[n++]).length;
      return `<b>${escapeHtml(w.slice(0, n))}</b>${escapeHtml(w.slice(n))}`;
    })
    .join('');
}
const href = (h: Hit): string => `data-go="${escapeHtml(h.entry.id)}"${h.row ? ` data-row="${escapeHtml(h.row)}"` : ''}`;
const names = (h: Hit, typed: string): string => `<span class="wk-hn">${lit(h.as ?? h.entry.title, typed)}</span><span class="wk-hu">${escapeHtml(h.as ? `${h.entry.title} · ${h.entry.under}` : h.entry.under)}</span>`;

/** The rows under the box. The last leads to the results page; with nothing found there is only that sentence. */
export function suggestHtml(hits: readonly Hit[], typed: string, o: { at: number; max: number; pic: Pic; lists?: readonly Entry[] }): string {
  if (!plain(typed)) return '';
  if (!hits.length) return `<p class="wk-nohit" role="status"><b>${SEARCH.none}</b> ${SEARCH.noneNext}</p>${beforeHtml('', o.lists ?? [], o.pic)}`;
  const row = (i: number, attrs: string, inner: string, cls = '') =>
    `<button type="button" class="wk-hit${cls}${i === o.at ? ' on' : ''}" role="option" id="wk-hit-${i}" tabindex="-1" aria-selected="${i === o.at}" ${attrs}>${inner}</button>`;
  const some = hits.slice(0, o.max);
  const line = hits[0].near ? `<p class="wk-nohit" role="status">${SEARCH.near}</p>` : '';
  return line + some.map((h, i) => row(i, href(h), `${o.pic(h.entry)}${names(h, typed)}`)).join('') + row(some.length, 'data-all', `<span class="wk-hn">${escapeHtml(SEARCH.all(typed.trim()))}</span><span class="k-n">${hits.length}</span>`, ' all');
}

/** Before a letter is typed, on a phone, where the search is a sheet of its own: pages to go straight to, under their heading. */
export function beforeHtml(title: string, entries: readonly Entry[], pic: Pic): string {
  if (!entries.length) return '';
  return `${title && `<p class="wk-hh">${title}</p>`}${entries.map((e) => `<button type="button" class="wk-hit" role="option" aria-selected="false" ${href({ entry: e })}>${pic(e)}<span class="wk-hn">${escapeHtml(e.title)}</span><span class="wk-hu">${escapeHtml(e.under)}</span></button>`).join('')}`;
}

/** The results page; with nothing found, the main lists (`lists`) to go on from. */
export function resultsHtml(hits: readonly Hit[], said: readonly (Said & { entry: Entry })[], typed: string, pic: Pic, lists: readonly Entry[] = []): string {
  const row = (h: Hit, line = '') => `<li><button type="button" class="wk-res" ${href(h)}>${pic(h.entry)}<span class="wk-hx">${names(h, typed)}${line ? `<span class="wk-line">${lit(line, typed)}</span>` : ''}</span></button></li>`;
  const sect = (title: string, rows: string) => `<section><h3>${title}</h3><ul class="wk-ress">${rows}</ul></section>`;
  const body = grouped(hits).map((g) => sect(NAV_GROUPS[g.id], g.hits.map((h) => row(h)).join(''))).join('') + (said.length ? sect(SEARCH.said, said.map((s) => row({ entry: s.entry }, s.line)).join('')) : '');
  const line = hits[0]?.near ? `<p class="wk-lead" role="status">${SEARCH.near}</p>` : '';
  return `<h1 class="wk-name" tabindex="-1">${escapeHtml(SEARCH.results(typed.trim()))}</h1>${line}${body || `<p class="wk-lead" role="status">${SEARCH.none} ${SEARCH.noneNext}</p>${lists.length ? `<ul class="wk-ress">${lists.map((entry) => row({ entry })).join('')}</ul>` : ''}`}`;
}
