/** The main page of the Marchbook (docs/design/wiki2.md §2.3): the band with the large search, the tiles, the trades, what is new. Pure html. */
import { escapeHtml } from '../../core/util';
import { HOME, NO_PAGE, PORTALS, SITE, START } from '../../data/wiki/site';
import type { Known } from '../../game/wikiknown';
import type { Entry } from '../../game/wikitypes';
import type { Words } from '../../data/wikidefs';
import type { Pic } from './search';
import { navGroups, type NavGroup } from './shell';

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
/** The page of the day: its picture (html) and the first of Pell's words. */
export interface Featured {
  entry: Entry;
  picture: string;
  text: string;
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
  featured?: Featured | null;
  pic: Pic;
  /** The reader asked for a thing that has no page. */
  missing?: boolean;
  ferry?: boolean;
}

/** What the band counts. */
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

interface Tile {
  id: keyof typeof PORTALS;
  /** Where the tile itself leads. */
  to: string;
  pic: string;
  links: NavGroup['links'];
}
/** The tiles there are: what can be made now, a group of the column with a page in it, Food. */
export function tilesOf(k: Known): Tile[] {
  const groups = new Map(navGroups(k).map((g) => [g.id, g.links]));
  const has = (id: string) => k.lists.some((e) => e.id === id);
  const FIRST = { creatures: 'beasts', goods: 'goods', gear: 'gear.weapon', trades: 'trades', making: 'making.forge', land: 'lands', guides: 'guides' } as const;
  const out = (Object.keys(FIRST) as (keyof typeof FIRST)[]).flatMap((id): Tile[] => {
    const links = groups.get(id) ?? [];
    const own = `list.${FIRST[id]}`;
    const to = has(own) ? own : links[0]?.id;
    return to ? [{ id, to, pic: FIRST[id], links: id === 'trades' ? [] : links }] : [];
  });
  const quick = (id: 'ready' | 'food'): Tile[] => (has(`list.${id}`) ? [{ id, to: `list.${id}`, pic: id, links: [] }] : []);
  return [...quick('ready'), ...out, ...quick('food')];
}

/** Where to look when a search found nothing: where the tiles lead. */
export const mainLists = (k: Known): Entry[] => tilesOf(k).flatMap((t) => k.entries.get(t.to) ?? []);

const LINKS = 5;
function tileHtml(t: Tile, pic: Pic): string {
  const p = PORTALS[t.id];
  // (the tile's own page is not said twice; one link alone would only repeat it)
  const links = t.links.length > 1 ? t.links.slice(0, LINKS) : [];
  const more = links.map((l) => `<button type="button" class="wk-a" ${go(l.id)}>${escapeHtml(l.name)}</button>`).join('');
  return `<li class="wk-tile"><button type="button" class="wk-tb" ${go(t.to)}>${pic({ kind: 'list', key: t.pic })}<span><b>${p.name}</b><small>${p.line}</small></span></button>${more ? `<div class="wk-tl">${more}</div>` : ''}</li>`;
}

const box = (title: string, rows: string, cls = ''): string => (rows ? `<section class="wk-box ${cls}"><h3>${title}</h3><ul>${rows}</ul></section>` : '');
const rowHtml = (id: string, pic: string, name: string, right = '', bar = '', chip = ''): string =>
  `<li><button type="button" class="wk-row" ${go(id, chip)}>${pic}<span class="wk-rn">${escapeHtml(name)}</span>${right ? `<span class="wk-rr">${escapeHtml(right)}</span>` : ''}${bar}</button></li>`;

export function homeHtml(o: HomeOpts): string {
  const { known: k, pic } = o;
  const own = k.listed.filter((e) => e.door === 'yours').length;
  const band = `<header class="wk-band"><h1 class="wk-name" tabindex="-1">${HOME.welcome}</h1><p class="wk-count">${bandLine(k.listed.length, own)}</p><button type="button" class="wk-big" data-find><i class="wk-lens"></i><span>${SITE.search}</span><kbd aria-hidden="true">/</kbd></button><p class="wk-sub">${HOME.sub}</p></header>`;
  const tiles = tilesOf(k).map((t) => tileHtml(t, pic)).join('');
  const trades = o.trades
    .filter((t) => k.entries.has(`skill.${t.id}`))
    .map((t) => `<li><button type="button" class="wk-trade" ${go(`skill.${t.id}`)} aria-label="${escapeHtml(t.name)}, level ${t.level}" title="${escapeHtml(t.name)}">${`<span class="wk-pic" aria-hidden="true">${t.icon}</span>`}<b>${t.level}</b></button></li>`)
    .join('');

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

  const doors = `${tiles ? `<section class="wk-tiles"><h3>${HOME.portals}</h3><ul>${tiles}</ul></section>` : ''}${trades ? `<section class="wk-trades"><h3>${HOME.trades}</h3><ul>${trades}</ul></section>` : ''}`;
  const featured = o.featured ? featuredHtml(o.featured) : '';
  const news = boxes ? `<div class="wk-boxes">${boxes}</div>` : '';
  // (where to begin, what is new and what is close stand first, once there is any)
  return `${o.missing ? `<p class="wk-missing" role="status">${NO_PAGE}</p>` : ''}${band}${news}${doors}${featured}${o.ferry ? `<p class="wk-last"><button type="button" class="wk-a" data-ferry>${HOME.ferry}</button></p>` : ''}`;
}

/** A newcomer's box: the best trade, food, the forge, how the book works; each only when it has a page. */
function startHtml(o: HomeOpts): string {
  const e = (id: string): Entry | undefined => o.known.entries.get(id);
  const best = o.trades.filter((t) => t.id !== 'combat' && e(`skill.${t.id}`)).reduce<Trade | null>((a, t) => (!a || t.level > a.level ? t : a), null);
  const places: [Entry | undefined, string][] = [
    [best ? e(`skill.${best.id}`) : undefined, best ? START.trade(best.name, best.level) : ''],
    [e('list.food'), START.food],
    [e('list.making.forge'), START.forge],
    [e('guide.book'), START.book],
  ];
  return box(HOME.start, places.map(([at, text]) => (at ? rowHtml(at.id, o.pic(at), text) : '')).join(''));
}
