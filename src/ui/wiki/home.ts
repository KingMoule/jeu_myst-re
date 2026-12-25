/** The main page of the Marchbook (docs/design/wiki2.md §2.3): the page it opens on, large; what is new; the index. Pure html. */
import { escapeHtml } from '../../core/util';
import { HOME, NO_PAGE, START } from '../../data/wiki/site';
import type { Known } from '../../game/wikiknown';
import type { Entry } from '../../game/wikitypes';
import type { Words } from '../../data/wikidefs';
import type { Pic } from './search';
import { navGroups } from './shell';

/** One trade with the reader's level in it. */
export interface Trade {
  id: string;
  name: string;
  icon: string;
  level: number;
}
/** A page's section close to opening. */
export interface Near {
  id: string;
  title: string;
  /** The section it would be. */
  what: string;
  /** "up to 4 more kills". */
  left: string;
  /** 0 to 1. */
  done: number;
}
/** A page shown before it is turned to: its picture (html), its opening words, and of the first page two or three facts (html). */
export interface Featured {
  entry: Entry;
  picture: string;
  text: string;
  facts?: readonly (readonly [label: string, value: string])[];
}
/** The page the book opens on. `why`: the last one read, the thing last come by, the page of the day, the best trade. */
export interface Lead extends Featured {
  why: 'read' | 'got' | 'featured' | 'best';
}
export interface HomeOpts {
  reader: string;
  known: Known;
  trades: readonly Trade[];
  /** What opened last, newest first; `say` is the section's heading, '' for a page that is new altogether. */
  newly: readonly { id: string; say: string }[];
  /** Pages a level brought, one line for each level: "Smithing 12: 3 new pages". */
  brought: readonly { skill: string; level: number; n: number }[];
  near: readonly Near[];
  lead?: Lead | null;
  /** The other of the last page read and the thing last come by. */
  also?: { entry: Entry; why: 'read' | 'got' } | null;
  featured?: Featured | null;
  pic: Pic;
  /** The reader asked for a thing that has no page. */
  missing?: boolean;
  ferry?: boolean;
}

/** What the index counts. */
export const bandLine = (n: number, own: number): string => HOME.pages(n, own).replace(/\*\*(.*)\*\*/, '<b>$1</b>');

/**
 * The page of the day, of those with words of Pell's that this reader's own record has opened: none for a new character. Each page draws a number for the day
 * and the highest is shown: a page that opens at noon changes the choice only when it is the choice.
 */
export function featuredOf(k: Known, words: Words, day: number): Entry | null {
  let best: Entry | null = null, top = -1;
  for (const e of k.listed) {
    if (e.door !== 'yours' || !words[e.id]?.look) continue;
    let h = 2166136261;
    for (const c of `${day}/${e.id}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
    if (h > top) [best, top] = [e, h];
  }
  return best;
}
/** The first sentences that fit, whole ones; one at least. */
export function opening(text: string, max = 240): string {
  const said = text.replace(/\*\*/g, '').trim();
  const all = said.match(/[^]*?[.!?]+(?=\s|$)\s*/g) ?? [said];
  let out = all[0];
  for (const s of all.slice(1)) {
    if ((out + s).trimEnd().length > max) break;
    out += s;
  }
  return out.trimEnd();
}
function featuredHtml(f: Featured): string {
  const name = escapeHtml(f.entry.title);
  return `<section class="wk-feat"><h3>${HOME.featured}</h3><div>${f.picture}<div><button type="button" class="wk-a wk-ft" ${go(f.entry.id)}>${name}</button><p>${escapeHtml(f.text)} <button type="button" class="wk-a" ${go(f.entry.id)} aria-label="${HOME.readOn}: ${name}">${HOME.readOn}</button></p></div></div></section>`;
}

/** So few pages of one's own, and the left box tells where to begin instead of what is new. */
const NEWCOMER = 8;
const NEW_ROWS = 5;

/** An action's data: a page, and the chip its list opens with. */
const go = (id: string, chip = ''): string => `data-go="${escapeHtml(id)}"${chip ? ` data-chip="${chip}"` : ''}`;

/** Where to look when a search found nothing: what can be made now, the first list of each group, food. */
export function mainLists(k: Known): Entry[] {
  const FIRST = { creatures: 'beasts', goods: 'goods', gear: 'gear.weapon', trades: 'trades', making: 'making.forge', land: 'lands', guides: 'guides' };
  const groups = new Map(navGroups(k).map((g): [string, string | undefined] => [g.id, g.links[0]?.id]));
  const ids = ['list.ready', ...Object.entries(FIRST).map(([id, list]) => (k.entries.has(`list.${list}`) ? `list.${list}` : (groups.get(id) ?? ''))), 'list.food'];
  return [...new Set(ids)].flatMap((id) => k.entries.get(id) ?? []);
}

/** The last leaf of a printed book: every list by its heading, with how many pages of this copy stand in it, and every trade with the reader's level. */
function indexHtml(o: HomeOpts, own: number): string {
  const { known: k } = o;
  const count = new Map<string, number>();
  for (const e of k.listed) for (const id of new Set(e.cats.map((c) => c.split('#')[0]))) count.set(id, (count.get(id) ?? 0) + 1);
  const level = new Map(o.trades.map((t) => [`skill.${t.id}`, t.level]));
  const HEAD: Readonly<Record<string, string>> = { trades: 'list.trades', guides: 'list.guides' };
  const groups = navGroups(k).map((g) => {
    const to = HEAD[g.id] && k.entries.has(HEAD[g.id]) ? HEAD[g.id] : '';
    const rows = g.links.map((l) => {
      const n = level.get(l.id) ?? count.get(l.id);
      return `<li><button type="button" class="wk-ix" ${go(l.id)}${level.has(l.id) ? ` aria-label="${escapeHtml(l.name)}, level ${n}"` : ''}><span>${escapeHtml(l.name)}</span>${n ? `<b>${n}</b>` : ''}</button></li>`;
    });
    return `<section><h4>${to ? `<button type="button" class="wk-a" ${go(to)}>${g.title}</button>` : g.title}</h4><ul>${rows.join('')}</ul></section>`;
  });
  return `<section class="wk-index"><h3>${HOME.index}</h3><p class="wk-count">${bandLine(k.listed.length, own)}</p><div>${groups.join('')}</div></section>`;
}

/** The page it opens on: a picture, what it is, how it begins. */
function leadHtml(o: HomeOpts): string {
  const f = o.lead;
  if (!f) return `<header class="wk-lead bare"><h1 class="wk-name" tabindex="-1">${HOME.empty}</h1><p>${HOME.sub}</p></header>`;
  const { entry: e } = f;
  const facts = f.facts?.length ? `<dl>${f.facts.map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${value}</dd></div>`).join('')}</dl>` : '';
  const also = o.also ? `<span>${HOME[o.also.why]}: <button type="button" class="wk-a" ${go(o.also.entry.id)}>${escapeHtml(o.also.entry.title)}</button></span>` : '';
  return `<header class="wk-lead">${f.picture}<div class="wk-lt"><p class="wk-why">${HOME[f.why]}</p><h1 class="wk-name" tabindex="-1">${escapeHtml(e.title)}</h1><p class="wk-open">${escapeHtml(f.text)}</p>${facts}<p class="wk-on"><button type="button" class="wk-go" ${go(e.id)} aria-label="${HOME.readOn}: ${escapeHtml(e.title)}">${HOME.readOn}</button>${also}</p></div></header>`;
}

const box = (title: string, rows: string, cls = ''): string => (rows ? `<section class="wk-box ${cls}"><h3>${title}</h3><ul>${rows}</ul></section>` : '');
const rowHtml = (id: string, pic: string, name: string, right = '', bar = '', chip = ''): string =>
  `<li><button type="button" class="wk-row" ${go(id, chip)}>${pic}<span class="wk-rn">${escapeHtml(name)}</span>${right ? `<span class="wk-rr">${escapeHtml(right)}</span>` : ''}${bar}</button></li>`;

export function homeHtml(o: HomeOpts): string {
  const { known: k, pic } = o;
  const own = k.listed.filter((e) => e.door === 'yours').length;
  // a page has one line, however much of it opened; what a level brought is one line too
  const said = new Map<string, string[]>();
  for (const n of o.newly) if (k.entries.has(n.id)) said.set(n.id, [...(said.get(n.id) ?? []), n.say]);
  const levels = o.brought.flatMap((b) => {
    const e = k.entries.get(`skill.${b.skill}`);
    return e && b.n > 0 ? [rowHtml(e.id, pic(e), `${e.title} ${b.level}`, HOME.brought(b.n))] : [];
  });
  const fresh = [...levels, ...[...said].map(([id, what]) => rowHtml(id, pic(k.entries.get(id)!), k.entries.get(id)!.title, what.includes('') ? HOME.newPage : what.length > 1 ? HOME.sections(what.length) : what[0]))].slice(0, NEW_ROWS);

  const near = o.near
    .filter((n) => k.entries.has(n.id))
    .map((n) => rowHtml(n.id, pic(k.entries.get(n.id)!), n.title, n.left, `<span class="wk-ink" aria-hidden="true"><i style="width:${Math.round(Math.min(1, n.done) * 1000) / 10}%"></i></span>`));
  const start = own < NEWCOMER ? startHtml(o) : '';
  const boxes = start + box(HOME.fresh, fresh.slice(0, start ? 4 : NEW_ROWS).join('')) + box(HOME.near, near.join(''));

  const featured = o.featured && o.featured.entry.id !== o.lead?.entry.id ? featuredHtml(o.featured) : '';
  const news = boxes ? `<div class="wk-boxes">${boxes}</div>` : '';
  return `${o.missing ? `<p class="wk-missing" role="status">${NO_PAGE}</p>` : ''}${leadHtml(o)}${news}${indexHtml(o, own)}${featured}${o.ferry ? `<p class="wk-last"><button type="button" class="wk-a" data-ferry>${HOME.ferry}</button></p>` : ''}`;
}

export const bestTrade = (k: Known, trades: readonly Trade[]): Trade | null =>
  trades.filter((t) => t.id !== 'combat' && k.entries.has(`skill.${t.id}`)).reduce<Trade | null>((a, t) => (!a || t.level > a.level ? t : a), null);

/** A newcomer's box: the best trade, food, the forge, how the book works; each only when it has a page. */
function startHtml(o: HomeOpts): string {
  const e = (id: string): Entry | undefined => o.known.entries.get(id);
  const best = bestTrade(o.known, o.trades);
  const places: [Entry | undefined, string][] = [
    [best && o.lead?.entry.id !== `skill.${best.id}` ? e(`skill.${best.id}`) : undefined, best ? START.trade(best.name, best.level) : ''],
    [e('list.food'), START.food],
    [e('list.making.forge'), START.forge],
    [e('guide.book'), START.book],
  ];
  return box(HOME.start, places.map(([at, text]) => (at ? rowHtml(at.id, o.pic(at), text) : '')).join(''));
}
