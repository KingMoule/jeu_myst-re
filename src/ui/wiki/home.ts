/** The main page of the Marchbook (docs/design/wiki2.md §2.3): the band with the large search, the tiles, the trades, what is new. Pure html. */
import { escapeHtml, fmtNum } from '../../core/util';
import { HOME, NO_PAGE, PORTALS, SITE, START } from '../../data/wiki/site';
import type { Known } from '../../game/wikiknown';
import type { Entry } from '../../game/wikitypes';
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
export interface HomeOpts {
  reader: string;
  known: Known;
  trades: readonly Trade[];
  /** What opened last, newest first; `say` is the section's heading, '' for a page that is new altogether. */
  newly: readonly { id: string; say: string }[];
  /** Pages a level brought, one line for each level: "Smithing 12: 3 new pages". */
  brought: readonly { skill: string; level: number; n: number }[];
  near: readonly Near[];
  pic: Pic;
  /** The reader asked for a thing that has no page. */
  missing?: boolean;
  ferry?: boolean;
}

// (two lines src/data/wiki/site.ts has no words for yet)
/** What the band counts: pages there are, and of them the reader's own. Never of how many. */
export const bandLine = (n: number, own: number): string => !n ? '<b>No pages yet</b>' : `<b>${fmtNum(n)} ${n === 1 ? 'page' : 'pages'}</b>, ${own === n ? (n === 1 ? 'from your own work' : 'all from your own work') : `${own ? fmtNum(own) : 'none'} of them from your own work`}`;
const NEAR = 'Close to opening';

/** So few pages of one's own, and the left box tells where to begin instead of what is new. */
const NEWCOMER = 8;
const NEW_ROWS = 8;

/** An action's data: a page, and the chip its list opens with. */
const go = (id: string, chip = ''): string => `data-go="${escapeHtml(id)}"${chip ? ` data-chip="${chip}"` : ''}`;

interface Tile {
  id: keyof typeof PORTALS;
  /** Where the tile itself leads. */
  to: string;
  chip?: string;
  pic: string;
  links: NavGroup['links'];
}
/** The tiles there are: a group of the column with a page in it, then Food, Weapons and what can be made now. */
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
  const quick: Tile[] = [{ id: 'food', to: 'list.food', pic: 'food', links: [] }, { id: 'weapons', to: 'list.gear.weapon', pic: 'gear.weapon', links: [] }];
  const bench = k.lists.find((e) => e.key.startsWith('making.'));
  if (bench) quick.push({ id: 'ready', to: bench.id, chip: 'ready', pic: 'ready', links: [] });
  return [...out, ...quick.filter((t) => has(t.to))];
}

const LINKS = 5;
function tileHtml(t: Tile, pic: Pic): string {
  const p = PORTALS[t.id];
  // (the tile's own page is not said twice; one link alone would only repeat it)
  const links = t.links.length > 1 ? t.links.slice(0, LINKS) : [];
  const more = links.map((l) => `<button type="button" class="wk-a" ${go(l.id)}>${escapeHtml(l.name)}</button>`).join('');
  return `<li class="wk-tile"><button type="button" class="wk-tb" ${go(t.to, t.chip)}>${pic({ kind: 'list', key: t.pic })}<span><b>${p.name}</b><small>${p.line}</small></span></button>${more ? `<div class="wk-tl">${more}</div>` : ''}</li>`;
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
    return e && b.n > 0 ? [rowHtml(e.id, pic(e), `${e.title} ${b.level}`, b.n === 1 ? '1 new page' : `${b.n} new pages`)] : [];
  });
  const fresh = [...levels, ...[...said].map(([id, what]) => rowHtml(id, pic(k.entries.get(id)!), k.entries.get(id)!.title, what.includes('') ? 'New page' : what.length > 1 ? `${what.length} new sections` : what[0]))].slice(0, NEW_ROWS);

  const near = o.near
    .filter((n) => k.entries.has(n.id))
    .map((n) => rowHtml(n.id, pic(k.entries.get(n.id)!), n.title, n.left, `<span class="wk-ink" aria-hidden="true"><i style="width:${Math.round(Math.min(1, n.done) * 1000) / 10}%"></i></span>`));
  const start = own < NEWCOMER ? startHtml(o) : '';
  // (release 2 puts the featured page here, over `near`)
  const boxes = start + box(HOME.fresh, fresh.slice(0, start ? 4 : NEW_ROWS).join('')) + box(NEAR, near.join(''));

  return `${o.missing ? `<p class="wk-missing" role="status">${NO_PAGE}</p>` : ''}${band}${tiles ? `<section class="wk-tiles"><h3>${HOME.portals}</h3><ul>${tiles}</ul></section>` : ''}${trades ? `<section class="wk-trades"><h3>${HOME.trades}</h3><ul>${trades}</ul></section>` : ''}${boxes ? `<div class="wk-boxes">${boxes}</div>` : ''}${o.ferry ? '<p class="wk-last"><button type="button" class="wk-a" data-ferry>The ferryman’s box</button></p>' : ''}`;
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
