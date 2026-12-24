/**
 * The Marchbook's window (docs/design/wiki.md §3): Archivist Pell's prose in one column, the player's own notes in the margin beside it.
 * What is open, counted and linked comes from game/wiki.ts and is only laid out here: this file never learns of a thing that is not open, so it
 * cannot give one away. The upper half is pure (tests/wikiui.test.ts); `Marchbook` at the end is the page's side.
 */
import { escapeHtml, fmtNum } from '../core/util';
import { hash2 } from '../core/rng';
import { ELITE_MARKS } from '../data/beastlore';
import { CROP } from '../data/crops';
import { BASE, MAT, NODE_DEFS } from '../data/items';
import { LORE_RANK_NAMES } from '../data/lore';
import { MONSTER, RIFT_BOSSES } from '../data/monsters';
import { PEATMAW } from '../data/keepingpool';
import { PLAYER_RECIPES } from '../data/recipes';
import { ROOTGRUBBER } from '../data/places';
import { levelForXp, SKILL_BY_ID, SKILLS } from '../data/skills';
import { TRAP_TIERS } from '../data/trapping';
import { WORLD_BOSS } from '../data/worldbosses';
import { HOME, NAV_GROUPS } from '../data/wiki/site';
import { HEADINGS, rateLine, type ArticleKind, type SectionId, type Step, type Words } from '../data/wikidefs';
import type { Game } from '../game/game';
import { placeSite } from '../game/places';
import type { Find, Haul } from '../game/spoils';
import { openArticles, type ArticleHead, type ArticleView, type Line, type Note } from '../game/wiki';
import { known, type Known } from '../game/wikiknown';
import { listPage } from '../game/wikilists';
import { page } from '../game/wikipages';
import type { Act, Entry, ListPage, Page, Table } from '../game/wikitypes';
import { stairwellSprite } from '../render/delveprops';
import { clodSprite } from '../render/kiln';
import { placeSprite } from '../render/places';
import { cragSprite, cropSprite, herbSprite, lookOfMonster, monsterSprite, rockSprite, snareSprite, treeSprite, warrenSprite } from '../render/sprites';
import { gearIcon, goodIcon, focusKey } from './kit/kit';
import { matIcon } from './maticon';
import { recipeMakes } from './text';
import { homeHtml as mainHtml, type Near, type Trade } from './wiki/home';
import { beforeHtml, find, indexOf, plain, resultsHtml, suggestHtml, type Hit as Found, type Index, type Said } from './wiki/search';
import { pageHtml as leafHtml } from './wiki/page';
import { iconHtml } from './wiki/pictures';
import { previewHtml } from './wiki/preview';
import { nextSort, type TableState } from './wiki/table';
import { frameHtml, listPic, navGroups, navHtml, readNow, stopKey, Track, waysHtml, type Stop } from './wiki/shell';
import './wiki.css';

// ------------------------------------------------------------------ what the window is given

/** One thing opened: an article, and which of its sections. */
export interface Opened {
  id: string;
  what: SectionId;
}
/** Everything the window reads and does. `bookOf(g)` makes one for a game; what news and reading add (ui/wikinews.ts) is passed in by its owner. */
export interface BookSource {
  /** The player's name, on the main page. */
  reader(): string;
  /** The pages there are (game/wikiknown.ts): the window learns of nothing else. */
  known(): Known;
  page(id: string, k: Known): Page | null;
  list(id: string, k: Known): ListPage | null;
  words(): Promise<Words>;
  /** Every trade with the reader's level. */
  trades(): readonly Trade[];
  /** What is near to opening, for the main page. */
  closest?(words: Words): readonly Near[];
  /** Pages whose open text has what was typed. */
  said?(typed: string, words: Words): readonly Said[];
  /** What of an article is new since it was last read: section ids, and ids of things in its table. */
  fresh?(id: string): ReadonlySet<string>;
  /** The page of an article was left (or the book closed over it). */
  read?(id: string): void;
  /** The last sections opened, newest first. */
  newly?(): readonly Opened[];
  /** Levels that brought pages, newest first: one line each on the main page. */
  brought?(): readonly { skill: string; level: number; n: number }[];
  /** "Mark on map" for a kind. */
  mark?(kind: string): void;
  /** A button of a page: a recipe at its bench, the way to a thing. `mark` comes here when there is no `mark` above. */
  act?(a: Pick<Act, 'act' | 'arg'>): void;
  /** The card of a good, as the bags show it (html); null: the page's own card. */
  tip?(id: string): string | null;
  /** A place as it stands in the world. */
  place?(key: string): HTMLCanvasElement | null;
  /** The ferryman's box. */
  ferry?(): void;
}

export function bookOf(g: Game, more: Partial<BookSource> = {}): BookSource {
  return {
    reader: () => g.p.name,
    known: () => known(g),
    page: (id, k) => page(g, id, k),
    list: (id, k) => listPage(g, id, k),
    words: () => import('../data/wiki').then((m) => m.WORDS),
    trades: () => SKILLS.map((s) => ({ id: s.id, name: s.name, icon: s.icon, level: levelForXp(g.p.xp[s.id]) })),
    closest: (words) => closest(openArticles(g), words).map((c) => ({ id: c.head.id, title: c.head.name, what: headingOf(c.head, c.what), left: leftLine(c.head, c.left), done: c.done })),
    said: (typed, words) => search(openArticles(g), words, typed, 400).flatMap((h) => (h.said ? [{ id: h.head.id, line: h.said }] : [])),
    place: (key) => {
      const site = placeSite(g, key);
      return site ? placeSprite(g, site) : null;
    },
    ...more,
  };
}

// ------------------------------------------------------------------ the words

export const SECTIONS: readonly SectionId[] = ['look', 'signs', 'life', 'tale', 'truth'];
const LINK = /\[\[([^|\]]+)\|([^\]]+)\]\]/g;
/** The words as they are read, without their links. */
export const plainWords = (text: string): string => text.replace(LINK, '$2');

const linkHtml = (id: string, text: string): string => `<span class="mb-link" role="link" tabindex="0" data-go="${escapeHtml(id)}">${escapeHtml(text)}</span>`;
/** The words with their links; one whose article is not open is plain text, and nothing tells it from the rest. */
export function wordsHtml(text: string, open: (id: string) => boolean): string {
  let out = '';
  let from = 0;
  for (const m of text.matchAll(LINK)) {
    out += escapeHtml(text.slice(from, m.index)) + (open(m[1]) ? linkHtml(m[1], m[2]) : escapeHtml(m[2]));
    from = m.index + m[0].length;
  }
  return out + escapeHtml(text.slice(from));
}

/** The words of a section, '' when none are written. A good's own text and a place's come with the view. */
function textOf(a: { id: string; opening?: string }, what: SectionId, words: Words): string {
  return words[a.id]?.[what] ?? (what === 'look' ? (a.opening ?? '') : '');
}
const isSection = (what: Step['what']): what is SectionId => (SECTIONS as readonly string[]).includes(what);

/** The written sections that are open, in reading order. */
export function openSections(a: Pick<ArticleHead, 'id' | 'have' | 'steps'> & { opening?: string }, words: Words): { what: SectionId; text: string }[] {
  return SECTIONS.flatMap((what) => {
    const text = textOf(a, what, words);
    return text && a.steps.some((s) => s.what === what && s.at <= a.have) ? [{ what, text }] : [];
  });
}

/** The first step still to come. One whose words do not exist is not there, and is not promised. */
export function nextStep(a: Pick<ArticleHead, 'id' | 'have' | 'steps'>, words: Words): Step | null {
  return a.steps.find((s) => s.at > a.have && (!isSection(s.what) || !!textOf(a, s.what, words))) ?? null;
}
/** What an article counts, in the word that fits `n`. A beast's marks are its kills, but for an elite's (ELITE_MARKS): see `leftLine`. */
export function unitWord(a: Pick<ArticleHead, 'kind' | 'key'>, n: number): string {
  const [one, many] =
    a.kind === 'beast' ? ['mark', 'marks']
    : a.kind === 'boss' ? ['kill', 'kills']
    : a.kind === 'res' ? (a.key.startsWith('warren_') ? ['catch', 'catches'] : ['harvest', 'harvests'])
    : a.kind === 'skill' ? ['level', 'levels']
    : a.kind === 'item' ? ['piece', 'pieces']
    : ['page', 'pages'];
  return n === 1 ? one : many;
}
/** Has the kind elites, whose kills count for more? (a named beast has none) */
const hasElites = (a: Pick<ArticleHead, 'kind' | 'key'>): boolean => a.kind === 'beast' && !MONSTER[a.key]?.regional;
/** How far the next section is: "4 more harvests". A beast's in kills, which everybody knows: no more than so many, for an elite is worth several. */
export function leftLine(a: Pick<ArticleHead, 'kind' | 'key'>, left: number): string {
  if (a.kind !== 'beast') return `${fmtNum(left)} more ${unitWord(a, left)}`;
  return `${left > 1 && hasElites(a) ? 'up to ' : ''}${fmtNum(left)} more ${left === 1 ? 'kill' : 'kills'}`;
}
/** Under the title: what opens next, and where the reader stands. It promises prose or a rank, never a thing. */
export function nextLine(a: Pick<ArticleHead, 'have' | 'kind' | 'key'>, next: Step): string {
  const at = a.kind === 'skill' ? `level ${fmtNum(next.at)}` : `${fmtNum(next.at)} ${unitWord(a, next.at)}${a.kind === 'land' ? ' on this land' : ''}`;
  const what = isSection(next.what) ? `The next section opens at ${at}.` : next.what === 'ground' ? `Its ground is yours at ${at}.` : `The next rank comes at ${at}.`;
  const marks = a.kind === 'beast' ? ` A kill is one mark${hasElites(a) ? `, an elite is ${ELITE_MARKS}` : ''}.` : '';
  return `${what} You are at ${fmtNum(a.have)}.${marks}`;
}

/** The heading of a section, '' for the first (it opens the article and needs none). Stone does not grow. */
export const headingOf = (a: Pick<ArticleHead, 'kind' | 'key'>, what: SectionId): string =>
  a.kind === 'res' && what === 'life' && /^(rock|crag|clay)_/.test(a.key) ? 'How it lies' : (HEADINGS[a.kind][what] ?? '');

// ------------------------------------------------------------------ the contents, the first page, the search

export interface Shelf {
  title: string;
  groups: { name: string; list: ArticleHead[] }[];
}
const SHELVES: readonly (readonly [title: string, kinds: readonly ArticleKind[]])[] = [
  ['Creatures', ['beast']],
  ['The great ones', ['boss']],
  ['What is dug and grown', ['res']],
  ['Trades', ['skill']],
  ['Goods', ['item']],
  ['Lands and places', ['land', 'place']],
];
/** The open articles by shelf and group, in the order they are given. An empty shelf is not there. */
export function contents(heads: readonly ArticleHead[]): Shelf[] {
  return SHELVES.flatMap(([title, kinds]) => {
    const groups: Shelf['groups'] = [];
    for (const h of heads) {
      if (!kinds.includes(h.kind)) continue;
      const g = groups.find((x) => x.name === h.group);
      if (g) g.list.push(h);
      else groups.push({ name: h.group, list: [h] });
    }
    return groups.length ? [{ title, groups }] : [];
  });
}
/** The pages before and after an article on its own shelf, in the order of the contents: the reader's own pages, so nothing shows a gap. */
export function neighbours(heads: readonly ArticleHead[], id: string): [before?: ArticleHead, after?: ArticleHead] {
  const shelf = contents(heads)
    .map((s) => s.groups.flatMap((g) => g.list))
    .find((l) => l.some((h) => h.id === id));
  const i = shelf?.findIndex((h) => h.id === id) ?? -1;
  return shelf ? [shelf[i - 1], shelf[i + 1]] : [];
}
/** A shelf this long is folded by group too. */
const LONG = 30;
const sizeOf = (s: Shelf): number => s.groups.reduce((n, g) => n + g.list.length, 0);

/** The articles nearest their next section, by the share of the way that is done. */
export function closest(heads: readonly ArticleHead[], words: Words, n = 3): { head: ArticleHead; what: SectionId; left: number; done: number }[] {
  return heads
    .flatMap((head) => {
      const s = head.steps.find((x) => x.at > head.have && isSection(x.what) && !!textOf(head, x.what, words));
      return s ? [{ head, what: s.what as SectionId, left: s.at - head.have, done: head.have / s.at }] : [];
    })
    .sort((a, b) => b.done - a.done || a.left - b.left)
    .slice(0, n);
}

export interface Hit {
  head: ArticleHead;
  /** Where the words were found, for one whose name has not got them. */
  said?: string;
}
/** Names of open articles (those that begin with what was typed first), then the words of open sections. */
export function search(heads: readonly ArticleHead[], words: Words, typed: string, max = 40): Hit[] {
  const q = typed.trim().toLowerCase();
  if (!q) return [];
  const names = heads.filter((h) => h.name.toLowerCase().includes(q));
  const starts = (h: ArticleHead) => +h.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q));
  const out: Hit[] = names.sort((a, b) => starts(b) - starts(a)).map((head) => ({ head }));
  if (q.length < 3) return out.slice(0, max);
  for (const head of heads) {
    if (names.includes(head)) continue;
    for (const s of openSections(head, words)) {
      const text = plainWords(s.text);
      const i = text.toLowerCase().indexOf(q);
      if (i < 0) continue;
      const from = i < 28 ? 0 : text.indexOf(' ', i - 28) + 1;
      const end = text.indexOf(' ', i + q.length + 36);
      out.push({ head, said: `${from ? '… ' : ''}${text.slice(from, end < 0 ? undefined : end)}${end < 0 ? '' : ' …'}` });
      break;
    }
  }
  return out.slice(0, max);
}

/** Where the reader has been: back and forward, 30 pages deep. '' is the first page. */
export class Trail {
  static readonly DEEP = 30;
  private past: string[] = [];
  private ahead: string[] = [];
  constructor(public at = '') {}
  go(id: string): void {
    if (id === this.at) return;
    this.past = [...this.past, this.at].slice(-Trail.DEEP);
    this.ahead = [];
    this.at = id;
  }
  get canBack(): boolean {
    return this.past.length > 0;
  }
  get canForward(): boolean {
    return this.ahead.length > 0;
  }
  back(): boolean {
    if (!this.canBack) return false;
    this.ahead.push(this.at);
    this.at = this.past.pop()!;
    return true;
  }
  forward(): boolean {
    if (!this.canForward) return false;
    this.past.push(this.at);
    this.at = this.ahead.pop()!;
    return true;
  }
}

// ------------------------------------------------------------------ the margin: what the player has had and counted

/** Rows shown before "the rest". */
const ROWS = 9;
/** The same for a list of names. */
const LINES = 12;
const MORE = '<button type="button" class="mb-more" data-more>Read on down the list</button>';
/** "1,284 felled." For what is dug or grown, harvests. */
const doneWord = (kind: ArticleKind, n: number): string => (kind === 'res' ? `${fmtNum(n)} ${n === 1 ? 'harvest' : 'harvests'}` : `${fmtNum(n)} felled`);

function findRow(f: Find, kills: number, open: (id: string) => boolean, fresh: ReadonlySet<string>): string {
  const id = `item.${f.id}`;
  const often = rateLine(f.times, kills).replace(/\d{4,}/g, (n) => (+n).toLocaleString('en-US'));
  // a rate is a line of its own; a count alone, or how many that made, ends the name's line
  const rate = often.includes(',');
  const all = f.qty > f.times ? `${fmtNum(f.qty)} in all` : '';
  const right = rate ? all : often;
  const under = rate ? often : all;
  const name = f.what === 'good' && open(id) ? linkHtml(id, f.name) : escapeHtml(f.name);
  const own = f.what === 'unique' || f.what === 'set' ? ' gilt' : '';
  const picture = f.what === 'good' && MAT[f.id] ? matIcon(f.id) : escapeHtml(f.icon);
  return `<li class="mb-find${own}${fresh.has(f.id) ? ' new' : ''}"><span class="mb-ic" aria-hidden="true">${picture}</span><span class="mb-what">${name}${right ? `<span class="mb-few">${right}</span>` : ''}${under ? `<span class="mb-rate">${under}</span>` : ''}</span></li>`;
}

/** One record as a table of the margin's (§2.2). `title`: '' for one that stands under another. Elites and captains have their own (its key is starred). */
export function haulHtml(h: Haul, kind: ArticleKind, title: string, open: (id: string) => boolean, fresh: ReadonlySet<string> = new Set(), whole = false): string {
  const coin = h.kills && h.coin ? ` About ${fmtNum(Math.max(1, Math.round(h.coinEach)))} g each.` : '';
  const things = h.finds.filter((f) => f.what === 'good');
  const own = h.finds.filter((f) => f.what === 'unique' || f.what === 'set');
  const gear = h.finds.filter((f) => f.what === 'gear');
  const shown = whole || things.length <= ROWS + 2 ? things : things.slice(0, ROWS);
  const row = (f: Find) => findRow(f, h.kills, open, fresh);
  const list = shown.length || own.length ? `<ul class="mb-finds">${shown.map(row).join('')}</ul>` : '';
  const rest = shown.length < things.length ? MORE : '';
  const gilt = own.length ? `<ul class="mb-finds">${own.map(row).join('')}</ul>` : '';
  const arms = gear.length ? `<p class="mb-arms"><b>Arms and armour</b> ${h.gear === 1 ? 'One piece' : `${fmtNum(h.gear)} pieces`}: ${gear.map((f) => `${escapeHtml(f.name.toLowerCase())} ${fmtNum(f.qty)}`).join(', ')}.</p>` : '';
  const before = h.before.length ? `<p class="mb-before">Had before you began to count: ${h.before.map((t) => (t.what === 'good' && open(`item.${t.id}`) ? linkHtml(`item.${t.id}`, t.name) : escapeHtml(t.name))).join(', ')}.</p>` : '';
  // (the old boar always leaves a first taker something: kills of him with nothing are the credit of an older character, spoils.ts `adoptGoods`)
  const bare = h.key === 'gw_den' ? 'What he left you before you began to count was not written down.' : kind === 'res' ? 'Nothing yet but the plain yield.' : h.coin ? 'Nothing yet but the coin.' : 'Nothing yet.';
  const none = h.kills && !h.finds.length ? `<p class="mb-before">${bare}</p>` : '';
  const count = h.kills ? `<p class="mb-count">${h.key.endsWith('*') ? `From its elites, ${doneWord(kind, h.kills)}.` : `<b>${doneWord(kind, h.kills)}.</b>`}${coin}</p>` : '';
  return `${title ? `<h4>${title}</h4>` : ''}${count}${list}${rest}${gilt}${arms}${none}${before}`;
}

/** On a good's own tip: what has left this player one (game/wiki.ts `sourcesOf`). '' for none. */
export const sourcesLine = (names: readonly string[]): string => (names.length ? `<div class="dim">From: ${names.map(escapeHtml).join(', ')}</div>` : '');

/** A recipe's row goes by what it makes, not by its own name ("Cure tier 1 leather"). */
const MADE: ReadonlyMap<string, string> = new Map(
  PLAYER_RECIPES.map((r) => {
    const trade = ` (${SKILL_BY_ID[r.skill].name})`;
    return [r.name + trade, recipeMakes(r) + trade];
  }),
);
const lineText = (l: Line): string => MADE.get(l.text) ?? l.text;
const lineHtml = (l: Line, open: (id: string) => boolean): string =>
  `<li>${l.link && open(l.link) ? linkHtml(l.link, lineText(l)) : escapeHtml(lineText(l))}${l.mark ? ` <button type="button" class="small mb-mark" data-mark="${escapeHtml(l.mark)}">Mark on map</button>` : ''}</li>`;
function noteHtml(n: Note, open: (id: string) => boolean, whole = false): string {
  if (!n.lines.length) return '';
  // (two recipes of one good read as one line; a remark without a heading is a sentence and ends as one)
  const all = [...new Set(n.lines.map((l) => lineHtml(n.title || /[.!?]$/.test(l.text) ? l : { ...l, text: `${l.text}.` }, open)))];
  const shown = whole || all.length <= LINES + 2 ? all : all.slice(0, LINES);
  return `<aside class="mb-note by-${n.after}">${n.title ? `<h4>${escapeHtml(n.title)}</h4>` : ''}<ul class="mb-lines">${shown.join('')}</ul>${shown.length < all.length ? MORE : ''}</aside>`;
}

// ------------------------------------------------------------------ the pages

export interface PageOpts {
  open: (id: string) => boolean;
  name: (id: string) => string;
  /** Not here yet: the words are on their way. */
  loading?: boolean;
  /** They will not come (no net): offer to try again. */
  failed?: boolean;
  fresh?: ReadonlySet<string>;
  /** The picture's html. */
  picture?: string;
  /** The long lists are unfolded. */
  whole?: boolean;
  /** The pages it lies between (`neighbours`). */
  between?: readonly [before?: ArticleHead, after?: ArticleHead];
}

const pips = (rank: number): string => {
  const max = LORE_RANK_NAMES.length - 1;
  return `<span class="mb-rank"><span class="mb-pips" aria-hidden="true">${'◆'.repeat(rank)}<i>${'◆'.repeat(Math.max(0, max - rank))}</i></span> ${LORE_RANK_NAMES[rank]}</span>`;
};

/** Is its last word earned? (one that is written) */
export const isGilt = (a: Pick<ArticleHead, 'id' | 'have' | 'steps'>, words: Words): boolean => openSections(a, words).some((s) => s.what === 'truth');

export function pageHtml(a: ArticleView, words: Words, o: PageOpts): string {
  const fresh = o.fresh ?? new Set<string>();
  const next = o.loading || o.failed ? null : nextStep(a, words);
  const gilt = isGilt(a, words);
  const way = next
    ? `<div class="mb-way"><span class="mb-ink" aria-hidden="true"><i style="width:${Math.round(Math.min(1, a.have / next.at) * 1000) / 10}%"></i></span><span>${nextLine(a, next)}</span></div>`
    : gilt
      ? '<div class="mb-way"><span class="mb-own">The last word on it is yours.</span></div>'
      : '';
  const head = `<header class="mb-top">${o.picture ? `<div class="mb-pic${gilt ? ' gilt' : ''}">${o.picture}</div>` : ''}<div class="mb-names"><h3 class="mb-name" tabindex="-1">${escapeHtml(a.name)}</h3><p class="mb-under">${escapeHtml(a.under)}</p>${a.rank ? pips(a.rank) : ''}${way}</div></header>`;

  const table = (a.spoils ?? []).map((h, i) => haulHtml(h, a.kind, i ? '' : a.kind === 'res' ? 'What it has given you' : 'What it has left you', o.open, fresh, o.whole)).join('');
  const notes = a.notes.map((n) => noteHtml(n, o.open, o.whole)).join('');
  // (two columns side by side; on a phone wiki.css lays the notes between the sections they belong to)
  const margin = `${table ? `<aside class="mb-note by-look">${table}</aside>` : ''}${notes}`;

  const prose = openSections(a, words)
    .map(({ what, text }) => {
      const heading = headingOf(a, what);
      const isNew = fresh.has(what);
      const tag = isNew ? ' <span class="mb-new">new</span>' : '';
      // (a gilt initial wants a paragraph beside it)
      const short = plainWords(text).length < 90 ? ' short' : '';
      return `<section class="mb-sec mb-${what}${isNew ? ` new${short}` : ''}">${heading ? `<h4>${heading}${tag}</h4>` : tag}${text.split(/\n\n+/).map((p) => `<p>${wordsHtml(p, o.open)}</p>`).join('')}</section>`;
    })
    .join('');
  const motto = a.motto ? `<p class="mb-motto">${escapeHtml(a.motto)}</p>` : '';
  const quiet = o.failed
    ? '<p class="mb-quiet">Pell’s ink will not show just now. <button type="button" class="small" data-again>Try again</button></p>'
    : o.loading
      ? '<p class="mb-quiet">Finding the page …</p>'
      : '';
  const see = a.see.filter(o.open);
  const foot = see.length ? `<footer class="mb-see"><h4>See also</h4><p>${see.map((id) => linkHtml(id, o.name(id))).join('<span aria-hidden="true"> · </span>')}</p></footer>` : '';
  const [before, after] = o.between ?? [];
  const leaf = (h: ArticleHead | undefined, way: 'before' | 'after') =>
    h ? `<button type="button" class="mb-leaf-${way}" data-go="${escapeHtml(h.id)}" data-way="${way}" aria-label="The page ${way}: ${escapeHtml(h.name)}">${way === 'before' ? '<i aria-hidden="true">‹</i>' : ''}<span>${escapeHtml(h.name)}</span>${way === 'after' ? '<i aria-hidden="true">›</i>' : ''}</button>` : '<span></span>';
  const leaves = before || after ? `<nav class="mb-leaves" aria-label="The pages beside this one">${leaf(before, 'before')}${leaf(after, 'after')}</nav>` : '';
  return `${head}<div class="mb-spread${margin ? '' : ' alone'}"><div class="mb-prose">${motto}${prose}${quiet}</div>${margin ? `<div class="mb-margin">${margin}</div>` : ''}</div>${foot}${leaves}`;
}

/** The first page: whose copy it is, what is new in it, and what is close. */
export function homeHtml(o: { reader: string; heads: readonly ArticleHead[]; words: Words; newly: readonly Opened[]; ferry: boolean; missing?: boolean }): string {
  const by = new Map(o.heads.map((h) => [h.id, h]));
  // (an article has one row, however many of its sections have opened)
  const newly = new Map<string, SectionId[]>();
  for (const n of o.newly) if (by.has(n.id)) newly.set(n.id, [...(newly.get(n.id) ?? []), n.what]);
  const opened = (h: ArticleHead, what: readonly SectionId[]) => (what.includes('look') ? 'A new page' : what.length > 1 ? `${what.length} new sections` : headingOf(h, what[0]) || 'A new page');
  const near = closest(o.heads, o.words);
  const row = (h: ArticleHead, right: string, bar = '') =>
    `<li><button type="button" class="mb-row" data-go="${escapeHtml(h.id)}"><span class="mb-rn">${escapeHtml(h.name)}</span><span class="mb-rr">${right}</span>${bar}</button></li>`;
  const news = newly.size ? `<section><h4>Newly opened</h4><ul class="mb-list">${[...newly].slice(0, 8).map(([id, what]) => row(by.get(id)!, opened(by.get(id)!, what))).join('')}</ul></section>` : '';
  const close = near.length
    ? `<section><h4>Close to opening</h4><ul class="mb-list">${near.map((c) => row(c.head, leftLine(c.head, c.left), `<span class="mb-ink" aria-hidden="true"><i style="width:${Math.round(c.done * 1000) / 10}%"></i></span>`)).join('')}</ul></section>`
    : '';
  const blank = o.heads.length ? '' : '<p class="mb-blank">Its pages are empty. Cut a tree, pick a flower, put an end to something that means you harm: whatever you meet with your own hands gets a page here, and the page grows as you come to know it.</p>';
  const ferry = o.ferry ? '<button type="button" class="mb-ferry" data-ferry><span>The ferryman’s box</span><span class="mb-rr">Three airs on a comb of brass</span></button>' : '';
  const missing = o.missing ? '<p class="mb-missing" role="status">Your copy has no page on that yet. The first you fell, gather or make opens one.</p>' : '';
  return `${missing}<div class="mb-title"><h3 class="mb-name" tabindex="-1">The Marchbook</h3><p>being an account of all that lives, lies and grows in the march</p><p class="mb-by">The words by <b>Archivist Pell</b>, who has hardly left his desk. <br>The going there by <b>${escapeHtml(o.reader)}</b>.</p><span class="mb-fleuron" aria-hidden="true"></span></div>${blank}<div class="mb-firsts">${news}${close}</div>${ferry}`;
}

export interface ContentsOpts {
  at: string;
  words: Words;
  typed: string;
  /** Has it something new? */
  lit: (id: string) => boolean;
  /** Folded or not, by the reader's own hand: `shelf` or `shelf/group`. */
  folds: ReadonlyMap<string, boolean>;
}
const DOT = '<span class="mb-dot" role="img" aria-label="something new"></span>';
export function contentsHtml(heads: readonly ArticleHead[], o: ContentsOpts): string {
  const q = o.typed.trim().toLowerCase();
  const found = (said: string): string => {
    const i = said.toLowerCase().indexOf(q);
    return i < 0 ? escapeHtml(said) : `${escapeHtml(said.slice(0, i))}<b>${escapeHtml(said.slice(i, i + q.length))}</b>${escapeHtml(said.slice(i + q.length))}`;
  };
  const row = (h: ArticleHead, said = '') =>
    `<li><button type="button" class="mb-item${h.id === o.at ? ' on' : ''}${isGilt(h, o.words) ? ' gilt' : ''}" data-go="${escapeHtml(h.id)}"${h.id === o.at ? ' aria-current="page"' : ''}><span class="mb-rn"><span class="mb-nm">${escapeHtml(h.name)}</span>${said ? `<span class="mb-said">${found(said)}</span>` : ''}</span>${o.lit(h.id) ? DOT : ''}</button></li>`;
  if (o.typed.trim()) {
    const hits = search(heads, o.words, o.typed);
    return hits.length ? `<ul class="mb-list">${hits.map((h) => row(h.head, h.said)).join('')}</ul>` : '<p class="mb-none">Your copy has nothing under that name.</p>';
  }
  const fold = (key: string, title: string, open: boolean, lit: boolean, cls: string, inner: string) =>
    `<button type="button" class="${cls}" data-fold="${escapeHtml(key)}" aria-expanded="${open}"><span class="mb-tri" aria-hidden="true"></span><span class="mb-rn">${escapeHtml(title)}</span>${lit && !open ? DOT : ''}</button>${open ? inner : ''}`;
  return contents(heads)
    .map((s) => {
      const long = sizeOf(s) > LONG;
      const has = (l: readonly ArticleHead[]) => l.some((h) => h.id === o.at);
      const lit = (l: readonly ArticleHead[]) => l.some((h) => o.lit(h.id));
      const all = s.groups.flatMap((g) => g.list);
      const inner = s.groups
        .map((g) => {
          const list = `<ul class="mb-list">${g.list.map((h) => row(h)).join('')}</ul>`;
          if (s.groups.length === 1 || !g.name) return list;
          const key = `${s.title}/${g.name}`;
          return long ? fold(key, g.name, o.folds.get(key) ?? has(g.list), lit(g.list), 'mb-group', list) : `<div class="mb-group">${escapeHtml(g.name)}</div>${list}`;
        })
        .join('');
      return `<div class="mb-shelf">${fold(s.title, s.title, o.folds.get(s.title) ?? has(all), lit(all), 'mb-shead', inner)}</div>`;
    })
    .join('');
}

// ------------------------------------------------------------------ the pictures: the thing as it stands in the world, on a scrap of paper

/** What the renderer paints nodes with (render/renderer.ts keeps these to itself: TREE_LOOK, CRAG_LOOK, ROCK_LOOK, HERB_LOOK). */
const TREES: Record<string, [string, string, string]> = { tree_pine: ['pine', '#2f6b35', '#5a3a22'], tree_oak: ['oak', '#3f7f2f', '#6b4423'], tree_ash: ['oak', '#a9a99a', '#6f6f66'], tree_iron: ['pine', '#3e4a52', '#2a2a30'] };
const CRAGS: Record<string, [string, string]> = { crag_field: ['#a8a090', '#6f8a4a'], crag_slate: ['#5e6a6c', '#4f6a48'] };
const ROCKS: Record<string, [string, string]> = { rock_copper: ['#7a6a5c', '#d88a4a'], rock_iron: ['#6a6a70', '#c8c8d0'], rock_cobalt: ['#4f5560', '#4d82ec'], rock_star: ['#3a3a50', '#efe8ff'] };
const HERBS: Record<string, [string, string, string]> = { herb_dawnpetal: ['bloom', '#5f9a3a', '#f2d36b'], herb_mirewort: ['spike', '#4f7a3a', '#9ad07a'], herb_emberthistle: ['spike', '#5a5a3a', '#ff6a3a'], herb_rimebell: ['bell', '#6a8aa0', '#d8e8ff'] };

type Ground = 'town' | 'green' | 'fen' | 'ash' | 'snow' | 'water' | 'dark' | 'bare';
/** A wash of two waters on the paper: what is far, what is near, and a few strokes. */
const WASH: Record<Exclude<Ground, 'bare'>, readonly [far: string, near: string, stroke: string]> = {
  town: ['#cdbb8f', '#b39c6c', '#8d7649'],
  green: ['#c3c494', '#99a566', '#6f8146'],
  fen: ['#b9bd96', '#88926a', '#606c49'],
  ash: ['#cfb08f', '#a1836a', '#6e5546'],
  snow: ['#c9d3d2', '#e9eee9', '#a3b4bb'],
  water: ['#b3c7c2', '#86a9ae', '#e0ebe2'],
  dark: ['#a59a86', '#776c5c', '#544a3f'],
};
const LANDS: readonly Ground[] = ['town', 'green', 'fen', 'ash', 'snow'];

interface Scene {
  ground: Ground;
  /** What stands there: a sprite, how far right (0 to 1), how far down its feet are. */
  stands: readonly (readonly [HTMLCanvasElement, number, number])[];
  /** Html over the paper: what the game shows as an icon. */
  icon?: string;
}

const beast = (d: { id: string; shape: string; color: string; accent: string }) => monsterSprite(lookOfMonster(d.id, d.shape), d.color, d.accent, 0, false);
const alone = (ground: Ground, c: HTMLCanvasElement): Scene => ({ ground, stands: [[c, 0.5, 0.86]] });
const tree = (id: string) => treeSprite(...TREES[id]);

function sceneOf(kind: ArticleKind, key: string, place?: (key: string) => HTMLCanvasElement | null): Scene | null {
  if (kind === 'beast') return MONSTER[key] ? alone(LANDS[MONSTER[key].zone] ?? 'green', beast(MONSTER[key])) : null;
  if (kind === 'boss') {
    const wb = WORLD_BOSS[key];
    if (wb) return alone(LANDS[wb.zone], monsterSprite(wb.shape, wb.color, wb.accent, 0, false));
    const rift = RIFT_BOSSES.find((b) => b.id === key);
    if (rift) return alone('dark', monsterSprite('boss', rift.color, rift.accent, 0, false));
    if (key === 'gw_den') return alone('green', beast(ROOTGRUBBER));
    if (key === 'mf_pool') return alone('fen', beast(PEATMAW));
    return { ground: 'dark', stands: [[stairwellSprite(false), 0.5, 0.84]] };
  }
  if (kind === 'res') {
    if (TREES[key]) return alone(key === 'tree_ash' ? 'ash' : key === 'tree_iron' ? 'snow' : 'green', tree(key));
    if (ROCKS[key]) return alone(LANDS[NODE_DEFS.find((n) => n.id === key)?.tier ?? 1], rockSprite(...ROCKS[key], false));
    if (CRAGS[key]) return alone(key === 'crag_slate' ? 'fen' : 'green', cragSprite(...CRAGS[key], false));
    if (HERBS[key]) return alone(LANDS[NODE_DEFS.find((n) => n.id === key)?.tier ?? 1], herbSprite(...HERBS[key], false));
    if (CROP[key]) return alone('town', cropSprite(3, CROP[key].leaf, CROP[key].fruit));
    const w = TRAP_TIERS.find((x) => `warren_${x.critter}` === key);
    if (w) return { ground: LANDS[w.zone], stands: [[warrenSprite(w.mound), 0.42, 0.8], [snareSprite(w.fur, false), 0.76, 0.92]] };
    if (key === 'clay_red' || key === 'clay_blue') return { ground: 'town', stands: [[clodSprite(key), 0.36, 0.7], [clodSprite(key), 0.62, 0.86]] };
    const fish = NODE_DEFS.find((n) => n.id === key);
    return fish ? { ground: 'water', stands: [], icon: matIcon(fish.yields) } : null;
  }
  if (kind === 'item') return MAT[key] ? { ground: 'bare', stands: [], icon: matIcon(key) } : null;
  if (kind === 'skill') return { ground: 'bare', stands: [], icon: SKILL_BY_ID[key as keyof typeof SKILL_BY_ID]?.icon ?? '' };
  if (kind === 'land') {
    const oak = tree('tree_oak'), pine = tree('tree_pine');
    const dead = treeSprite('dead', '#5a4a3a', '#5b4a3c'), snowy = treeSprite('snowpine', '#4a6a5a', '#5a4632');
    const stone = cragSprite(...CRAGS.crag_slate, false);
    const stands: Record<string, Scene['stands']> = {
      1: [[pine, 0.2, 0.68], [pine, 0.8, 0.7], [oak, 0.5, 0.9]],
      2: [[dead, 0.24, 0.72], [herbSprite(...HERBS.herb_mirewort, false), 0.72, 0.76], [stone, 0.52, 0.92]],
      3: [[dead, 0.22, 0.68], [tree('tree_ash'), 0.76, 0.74], [rockSprite(...ROCKS.rock_cobalt, false), 0.44, 0.92]],
      4: [[snowy, 0.22, 0.7], [snowy, 0.8, 0.74], [snowy, 0.52, 0.92]],
    };
    return { ground: LANDS[+key] ?? 'green', stands: stands[key] ?? [] };
  }
  const site = place?.(key);
  return site ? alone('green', site) : null;
}

/** The scrap's size, in the sprites' own pixels (shown at four times that, three on a phone); double for the great ones. */
const PAPER_W = 40;
const PAPER_H = 34;
function paint(s: Scene, seed: number): string {
  const high = Math.max(0, ...s.stands.map(([c]) => c.height)), wide = Math.max(0, ...s.stands.map(([c]) => c.width));
  const k = high > PAPER_H - 5 || wide > PAPER_W - 4 ? 2 : 1;
  const W = PAPER_W * k, H = PAPER_H * k;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d')!;
  const roll = (a: number, b: number) => hash2(a, b, seed);
  x.fillStyle = '#e6d9b4';
  x.fillRect(0, 0, W, H);
  // the paper's own grain
  for (let i = 0; i < (W * H) / 14; i++) {
    x.fillStyle = roll(i, 3) < 0.5 ? 'rgba(120,88,40,0.09)' : 'rgba(255,250,230,0.22)';
    x.fillRect(Math.floor(roll(i, 1) * W), Math.floor(roll(i, 2) * H), 1 + Math.floor(roll(i, 4) * 3), 1);
  }
  if (s.ground !== 'bare') {
    const [far, near, stroke] = WASH[s.ground];
    // (a brush leaves no straight edge: each line of it ends where it ends)
    const wash = (from: number, to: number, color: string, inset: number) => {
      x.fillStyle = color;
      for (let y = from; y < to; y++) {
        const a = inset + Math.floor(roll(y, 7) * 3 * k), b = inset + Math.floor(roll(y, 8) * 3 * k);
        x.fillRect(a, y, W - a - b, 1);
      }
    };
    const line = Math.round(H * 0.56);
    x.globalAlpha = 0.5;
    wash(Math.round(H * 0.2), line, far, 4 * k);
    x.globalAlpha = 1;
    wash(line, H - 3 * k, near, 2 * k);
    x.fillStyle = stroke;
    for (let i = 0; i < 13 * k; i++) {
      const px = 4 * k + Math.floor(roll(i, 11) * (W - 9 * k)), py = line + 1 + Math.floor(roll(i, 12) * (H - 5 * k - line));
      if (s.ground === 'water') x.fillRect(px, py, 3 + Math.floor(roll(i, 13) * 4), 1);
      else if (s.ground === 'green' || s.ground === 'fen') (x.fillRect(px, py - 1, 1, 2), x.fillRect(px + 1, py, 1, 1));
      else x.fillRect(px, py, 1 + Math.floor(roll(i, 13) * 2), 1);
    }
  }
  for (const [spr, u, v] of s.stands) {
    const left = Math.round(W * u - spr.width / 2), foot = Math.round(H * v);
    x.fillStyle = 'rgba(40,28,14,0.28)';
    const r = Math.round(spr.width * 0.42);
    x.fillRect(Math.round(W * u) - r, foot - 2, r * 2, 2);
    x.fillRect(Math.round(W * u) - r + 2, foot, r * 2 - 4, 1);
    x.drawImage(spr, left, foot - spr.height);
  }
  return c.toDataURL();
}

const PAPERS = new Map<string, string>();
/** The picture of an article ('' without a page to draw on). */
export function pictureHtml(a: Pick<ArticleHead, 'id' | 'kind' | 'key'>, place?: (key: string) => HTMLCanvasElement | null): string {
  if (typeof document === 'undefined') return '';
  const s = sceneOf(a.kind, a.key, place);
  if (!s) return '';
  let src = a.kind === 'place' ? undefined : PAPERS.get(a.id);
  if (!src) PAPERS.set(a.id, (src = paint(s, [...a.id].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) | 0, 7))));
  return `<img src="${src}" alt="" draggable="false">${s.icon ? `<span class="mb-thing" aria-hidden="true">${s.icon}</span>` : ''}`;
}

/** A page's picture small enough for a row (wiki/pictures.ts); a list has a sign of its own. */
export function thumbHtml(e: Pick<Entry, 'kind' | 'key'>, place?: (key: string) => HTMLCanvasElement | null): string {
  const p = e.kind === 'list' ? listPic(e.key) : e.kind === 'guide' ? { sign: '📖' } : null;
  const inner = !p ? iconHtml(`${e.kind}.${e.key}`, '', '', place) : p.good && MAT[p.good] ? goodIcon(p.good) : p.gear && BASE[p.gear] ? gearIcon(p.gear) : (p.sign ?? '📖');
  return `<span class="wk-pic" aria-hidden="true">${inner}</span>`;
}

// ------------------------------------------------------------------ the window

/** The full sheet of a phone (wiki.css has the same line). */
const PHONE = '(max-width: 700px), (pointer: coarse) and (max-height: 500px)';
/** Rows under the search box. */
const HITS = 8;
const HITS_PHONE = 6;
/** What is known is asked for again at most this often while the window stands open, in ms. */
const AGAIN = 1000;
/** The pointer rests on a link this long before its card shows. */
const REST = 250;

const tablesOf = (p: Page | ListPage): Table[] => ('table' in p ? [p.table] : p.sections.flatMap((s) => s.table ?? []));

export class Marchbook {
  readonly el: HTMLElement;
  private track = new Track();
  private words: Words = {};
  private state: 'none' | 'loading' | 'here' | 'failed' = 'none';
  private known: Known = { entries: new Map(), listed: [], lists: [] };
  private index: Index = { items: [], by: new Map() };
  /** The page or list open now, as the core gave it. */
  private leaf: Page | ListPage | null = null;
  private asked = 0;
  private later = 0;
  /** The search: what it found, the row the arrows are on, and whether the rows show. */
  private hits: Found[] = [];
  private on = 0;
  private seeking = false;
  private drawer = false;
  /** What the reader folded, sorted and unrolled: for the session. */
  private folds: Record<string, boolean> = {};
  private tables = new Map<string, Record<string, TableState>>();
  private recent: string[] = [];
  /** Asked for the page of a thing that has none yet: the main page says so. */
  private missing = false;
  /** What was new on this page when it was opened, and since: it stays lit until the page is left. */
  private lit = new Set<string>();
  /** How far down each page was left. */
  private down = new Map<string, number>();
  private drawn: { ways?: string; nav?: string; page?: string; hits?: string } = {};
  private opener: Element | null = null;
  private resting = 0;
  /** A phone's own back button leads here while the window has an entry in the browser's history. */
  private pushed = false;

  /** `host`: where windows live (`#ui`). The window is hidden until `open`. */
  constructor(private src: BookSource, host: HTMLElement = document.getElementById('ui')!) {
    const el = (this.el = document.createElement('div'));
    el.id = 'marchbook';
    el.className = 'panel frame';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'The Marchbook');
    el.innerHTML = `${frameHtml()}<div class="wk-card" role="tooltip" hidden></div>`;
    host.appendChild(el);
    el.addEventListener('click', (e) => this.click(e));
    el.addEventListener('keydown', (e) => this.key(e));
    this.box.addEventListener('input', () => this.type());
    this.box.addEventListener('focus', () => this.seek(true));
    // (a press on a row must not take the caret first: the rows would be gone before the click)
    this.part('.wk-hits').addEventListener('pointerdown', (e) => e.pointerType === 'mouse' && e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      if (this.seeking && !this.phone && !(e.target as HTMLElement).closest('.wk-find,[data-find]')) this.seek(false);
    });
    el.addEventListener('pointerover', (e) => this.hover(e));
    this.part('.mb-page').addEventListener('scroll', () => this.card(null), { passive: true });
    window.addEventListener('keydown', (e) => this.slash(e), true);
    window.addEventListener('popstate', () => this.wayBack());
  }

  get isOpen(): boolean {
    return this.el.classList.contains('open');
  }
  /** The page being read, '' on the main page and on the results of a search. */
  get at(): string {
    return this.track.at.id;
  }

  /** At a page; at the main page when none is given or it is not known to this reader. `missing`: say there that it has no page yet. */
  open(id = '', missing = false): void {
    this.go({ id }, missing);
  }
  /** The same, at a chip of a list or a line of a table. */
  go(to: Stop & { text?: string }, missing = false): void {
    if (!this.isOpen) {
      this.opener = document.activeElement;
      this.el.classList.add('open');
      if (this.state !== 'here') void this.load();
      if (this.phone) window.setTimeout(() => this.push(), 150); // (the menu's own entry in the history is on its way out)
    }
    this.look();
    const id = this.known.entries.has(to.id) ? to.id : '';
    this.turn(() => this.track.go(id ? { id, chip: to.chip, row: to.row } : { id: '' }), missing);
  }
  /** To the page before, where it was left, with the link that was followed under the hand. */
  back(): void {
    const from = this.track.at.id;
    if (!this.track.canBack) return;
    this.turn(() => void this.track.back(), false, true);
    if (from) this.el.querySelector<HTMLElement>(`.mb-page [data-go="${CSS.escape(from)}"]`)?.focus({ preventScroll: true });
  }
  forward(): void {
    if (this.track.canForward) this.turn(() => void this.track.forward(), false, true);
  }
  close(): void {
    if (!this.isOpen) return;
    this.leave();
    this.box.value = '';
    this.seek(false);
    this.drawer = false;
    clearTimeout(this.later);
    this.later = 0;
    const back = this.el.contains(document.activeElement);
    this.el.classList.remove('open');
    if (this.pushed) {
      this.pushed = false;
      if (history.state?.hmBook) history.back();
    }
    if (back) {
      (document.activeElement as HTMLElement).blur();
      if (this.opener instanceof HTMLElement && this.opener.isConnected && this.opener !== document.body) this.opener.focus({ preventScroll: true });
    }
  }

  /** The game has moved on: what is known is asked for again, at most once a second, and what changed is written. Nothing when it is closed. */
  render(): void {
    if (!this.isOpen) return;
    const wait = this.asked + AGAIN - performance.now();
    if (wait <= 0) this.look();
    else this.later ||= window.setTimeout(() => ((this.later = 0), this.render()), wait);
    this.draw();
  }

  // ---- what stands in it

  private get phone(): boolean {
    return matchMedia(PHONE).matches;
  }
  private get box(): HTMLInputElement {
    return this.part<HTMLInputElement>('.wk-in');
  }
  private part<T extends HTMLElement = HTMLElement>(sel: string): T {
    return this.el.querySelector<T>(sel)!;
  }
  private pic = (e: Pick<Entry, 'kind' | 'key'>): string => thumbHtml(e, this.src.place);

  /** Asks the core for what is known, and for the page open now. */
  private look(): void {
    this.asked = performance.now();
    const now = this.src.known();
    if (now !== this.known) ((this.known = now), (this.index = indexOf(now)));
    this.take();
  }
  private take(): void {
    this.leaf = this.leafOf(this.track.at.id);
  }

  private leafOf(id: string): Page | ListPage | null {
    return !id ? null : id.startsWith('list.') ? this.src.list(id, this.known) : this.src.page(id, this.known);
  }

  /** Writes what has changed. Asks the core for nothing: a letter typed or a fold never waits for it. */
  private draw(): void {
    const { at } = this.track;
    const { leaf } = this;
    const home = !leaf && at.find === undefined;
    this.el.classList.toggle('home', home);
    this.el.classList.toggle('finding', this.seeking);
    this.el.classList.toggle('drawer', this.drawer);
    this.put('ways', '.wk-ways', waysHtml(this.track.canBack, this.track.canForward, this.drawer));
    this.put('nav', '.mb-nav', navHtml(navGroups(this.known, this.recent.filter((id) => id !== at.id)), at.find === undefined ? at.id : null, this.known.entries.get(at.id)));
    this.put('page', '.mb-page', leaf ? this.leafHtml(leaf) : home ? this.homeHtml() : this.resultsHtml(at.find!));
    if (leaf && 'sections' in leaf) {
      for (const f of this.src.fresh?.(at.id) ?? []) this.lit.add(f);
      for (const s of leaf.sections) if (s.words && this.lit.has(s.words)) this.el.querySelector(`.mb-page [data-sec="${CSS.escape(s.id)}"]`)?.toggleAttribute('data-new', true);
    }
    this.drawHits();
  }
  private drawHits(): void {
    const typed = this.box.value;
    const max = this.phone ? HITS_PHONE : HITS;
    const html = !this.seeking ? '' : plain(typed) ? suggestHtml(this.hits, typed, { at: this.on, max, pic: this.pic }) : this.phone ? this.beforeHtml() : '';
    this.put('hits', '.wk-hits', html);
    this.part('.wk-hits').hidden = !html;
    this.box.setAttribute('aria-expanded', String(!!html));
    if (html && this.hits.length) this.box.setAttribute('aria-activedescendant', `wk-hit-${this.on}`);
    else this.box.removeAttribute('aria-activedescendant');
  }

  /** What stands on a phone's search sheet before a letter: what was read last, or the lists. */
  private beforeHtml(): string {
    const read = this.recent.flatMap((id) => (id === this.track.at.id ? [] : (this.known.entries.get(id) ?? [])));
    return read.length ? beforeHtml(NAV_GROUPS.recent, read, this.pic) : beforeHtml(HOME.portals, this.known.lists, this.pic);
  }

  private homeHtml(): string {
    const newly = (this.src.newly?.() ?? []).flatMap((n) => {
      const e = this.known.entries.get(n.id);
      return e ? [{ id: n.id, say: n.what === 'look' ? '' : headingOf({ kind: e.kind as ArticleKind, key: e.key }, n.what) }] : [];
    });
    return mainHtml({
      reader: this.src.reader(), known: this.known, trades: this.src.trades(), newly, brought: this.src.brought?.() ?? [], near: this.src.closest?.(this.words) ?? [],
      pic: this.pic, missing: this.missing, ferry: !!this.src.ferry,
    });
  }
  private resultsHtml(typed: string): string {
    const hits = find(this.index, typed);
    const had = new Set(hits.map((h) => h.entry.id));
    const said = plain(typed).length < 3 ? [] : (this.src.said?.(typed, this.words) ?? []).flatMap((s) => (this.known.entries.has(s.id) && !had.has(s.id) ? [{ ...s, entry: this.known.entries.get(s.id)! }] : []));
    return resultsHtml(hits, said, typed, this.pic);
  }
  private leafHtml(leaf: Page | ListPage): string {
    const { at } = this.track, phone = this.phone;
    const had = this.tables.get(at.id);
    const tables = Object.fromEntries(tablesOf(leaf).map((t) => [t.id, { ...had?.[t.id], at: at.row }]));
    return leafHtml(leaf, { words: this.words[at.id], failed: this.state === 'failed', tables, folds: this.folds, low: innerHeight < 800, phone, chip: at.chip, place: this.src.place });
  }

  private async load(): Promise<void> {
    if (this.state === 'loading') return;
    this.state = 'loading';
    try {
      this.words = await this.src.words();
      this.state = 'here';
    } catch {
      this.state = 'failed';
    }
    if (this.isOpen) this.draw();
  }

  /** Html into its part, only when it is not what stands there: a redraw must not take the focus or the place. */
  private put(part: keyof Marchbook['drawn'], sel: string, html: string): void {
    if (this.drawn[part] === html) return;
    this.drawn[part] = html;
    const el = this.part(sel);
    const had = document.activeElement as HTMLElement | null;
    const key = had && el !== had && el.contains(had) ? focusKey(had) || had.tagName.toLowerCase() : '';
    const nth = key ? [...el.querySelectorAll(key)].indexOf(had!) : -1;
    const top = el.scrollTop;
    el.innerHTML = html;
    el.scrollTop = top;
    if (!key) return;
    const like = el.querySelectorAll<HTMLElement>(key);
    (like[nth] ?? like[like.length - 1])?.focus({ preventScroll: true });
  }

  // ---- from page to page

  private leave(): void {
    const { at } = this.track;
    this.down.set(stopKey(at), this.part('.mb-page').scrollTop);
    if (this.leaf && 'sections' in this.leaf) this.src.read?.(at.id);
    this.lit.clear();
    this.card(null);
  }
  /** To another page: `move` moves the track. Its top, the line that was asked for, or (`again`) where it was left. */
  private turn(move: () => void, missing = false, again = false): void {
    const from = stopKey(this.track.at);
    this.leave();
    this.missing = missing;
    this.drawer = false;
    this.box.value = '';
    this.seek(false);
    move();
    const { at } = this.track;
    this.take();
    if (from !== stopKey(at)) this.drawn.page = undefined;
    if (this.leaf) this.recent = readNow(this.recent, at.id);
    this.draw();
    const sheet = this.part('.mb-page');
    sheet.scrollTop = again ? (this.down.get(stopKey(at)) ?? 0) : 0;
    sheet.querySelector<HTMLElement>('h1, .wp-h')?.focus({ preventScroll: true });
    if (at.row && !again) sheet.querySelector(`tr[data-id="${CSS.escape(at.row)}"]`)?.scrollIntoView({ block: 'center' });
    this.part('.mb-nav .on, .mb-nav .in, .mb-nav li').scrollIntoView({ block: 'nearest' });
  }

  // ---- the search

  private type(): void {
    this.hits = find(this.index, this.box.value);
    this.on = 0;
    this.seeking = true;
    this.drawHits();
  }
  /** Into the search, or out of it. On a phone it is a sheet of its own. */
  private seek(on: boolean): void {
    if (on === this.seeking) return;
    this.seeking = on;
    if (on) ((this.drawer = false), (this.hits = find(this.index, this.box.value)), (this.on = 0));
    else if (document.activeElement === this.box) this.box.blur();
    if (this.isOpen) this.draw();
  }
  private take1(i: number): void {
    const n = Math.min(this.hits.length, this.phone ? HITS_PHONE : HITS);
    const h = this.hits[i];
    if (i < n && h) this.go({ id: h.entry.id, row: h.row });
    else if (plain(this.box.value)) this.results(this.box.value.trim());
  }
  private results(find: string): void {
    this.turn(() => this.track.go({ id: '', find }));
  }

  // ---- hands

  private click(e: Event): void {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-go],[data-all],[data-back],[data-fwd],[data-close],[data-menu],[data-shade],[data-find],[data-ferry],[data-act],[data-to],[data-fold],[data-sort],[data-whole],[data-pick]');
    if (!t || !this.el.contains(t)) return;
    const d = t.dataset;
    if (d.go !== undefined) this.go({ id: d.go, chip: d.chip, row: d.row });
    else if (d.all !== undefined) this.results(this.box.value.trim());
    else if (d.back !== undefined) this.back();
    else if (d.fwd !== undefined) this.forward();
    else if (d.close !== undefined) this.seeking && this.phone ? this.seek(false) : this.close();
    else if (d.menu !== undefined || d.shade !== undefined) {
      this.drawer = d.menu !== undefined && !this.drawer;
      this.draw();
      if (this.drawer) this.part('.mb-nav button').focus({ preventScroll: true });
    } else if (d.find !== undefined) {
      this.seek(true);
      this.box.focus();
    } else if (d.ferry !== undefined) this.src.ferry?.();
    else if (d.act) this.act(d.act as Act['act'], d.arg ?? '');
    else if (d.to) {
      const to = this.el.querySelector<HTMLElement>(`.mb-page [data-sec="${CSS.escape(d.to)}"]`);
      to?.scrollIntoView({ block: 'start' });
      to?.querySelector<HTMLElement>('[tabindex="-1"]')?.focus({ preventScroll: true });
    } else if (d.fold) {
      this.folds[d.fold] = t.getAttribute('aria-expanded') !== 'true';
      this.draw();
    } else if (d.sort) {
      const table = this.leaf && tablesOf(this.leaf).find((x) => x.id === d.sort);
      if (table) this.table(d.sort, (now) => ({ sort: nextSort(table, now.sort, d.key!) }));
    } else if (d.whole) this.table(d.whole, (now) => ({ whole: !now.whole }));
    else if (d.pick !== undefined) {
      this.track.at = { ...this.track.at, chip: d.pick || undefined, row: undefined };
      this.draw();
    }
  }

  private table(id: string, change: (now: TableState) => TableState): void {
    const page = this.track.at.id, all = this.tables.get(page) ?? {};
    this.tables.set(page, { ...all, [id]: { ...all[id], ...change(all[id] ?? {}) } });
    this.draw();
  }
  private act(act: Act['act'], arg: string): void {
    if (act === 'mark' && this.src.mark) this.src.mark(arg);
    else this.src.act?.({ act, arg });
  }

  /** "/" and Ctrl+F from anywhere, while the window is open: the caret goes to the search. */
  private slash(e: KeyboardEvent): void {
    if (!this.isOpen || e.isComposing || e.altKey) return;
    const f = (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'f';
    if (!f && (e.key !== '/' || e.ctrlKey || e.metaKey)) return;
    const t = e.target as HTMLElement;
    if (t.closest?.('.modal, .modal-back') || (!f && t.matches?.('input, textarea, select, [contenteditable]')) || document.querySelector('.modal-back')) return;
    e.preventDefault();
    e.stopPropagation();
    this.seek(true);
    this.box.focus();
    this.box.select();
  }

  /** The book's own keys. The rest go on to the game: one may walk with it open. */
  private key(e: KeyboardEvent): void {
    if (e.isComposing) return;
    const t = e.target as HTMLElement;
    const typing = t === this.box;
    const done = () => (e.preventDefault(), e.stopPropagation());
    if (e.key === 'Escape') {
      done();
      if (this.box.value) {
        this.box.value = '';
        this.type();
        this.seeking = typing;
        this.draw();
      } else if (this.drawer) ((this.drawer = false), this.draw());
      else if (this.phone && this.seeking) this.seek(false);
      else if (!e.repeat) this.close();
      return;
    }
    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      done();
      if (e.key === 'ArrowLeft') this.back();
      else this.forward();
      return;
    }
    if (typing) {
      e.stopPropagation(); // (letters are not the game's while they are typed here)
      const n = this.hits.length ? Math.min(this.hits.length, this.phone ? HITS_PHONE : HITS) + 1 : 0;
      if (n && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault();
        this.seeking = true;
        this.on = (this.on + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
        this.drawHits();
        this.part('.wk-hit.on').scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') (e.preventDefault(), this.take1(this.on));
      else if (e.key === 'Tab') this.seek(false);
      return;
    }
    const nav = this.part('.mb-nav');
    if (nav.contains(t) && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      done();
      const all = [...nav.querySelectorAll<HTMLElement>('button')];
      all[Math.max(0, Math.min(all.length - 1, all.indexOf(t) + (e.key === 'ArrowDown' ? 1 : -1)))].focus();
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      // (a button presses itself; a link in the words is a span)
      e.stopPropagation();
      if (t.getAttribute('role') === 'link') (e.preventDefault(), t.click());
      else if (!t.matches('button, summary, a, input, select') && e.key === ' ') (e.preventDefault(), this.scroll(e.shiftKey ? -0.85 : 0.85));
      return;
    }
    const step = { ArrowDown: 0.12, ArrowUp: -0.12, PageDown: 0.85, PageUp: -0.85, Home: -1e6, End: 1e6 }[e.key];
    if (step === undefined) return;
    done();
    this.scroll(step);
  }
  private scroll(screens: number): void {
    const s = this.part('.mb-page');
    s.scrollTop += screens * s.clientHeight;
  }

  // ---- a card over a link that is pointed at

  private hover(e: PointerEvent): void {
    if (e.pointerType !== 'mouse') return;
    const t = (e.target as HTMLElement).closest<HTMLElement>('.mb-page [data-go]');
    clearTimeout(this.resting);
    if (!t?.dataset.go || t.closest('.wk-tile, .wk-trade') || t.dataset.go === this.track.at.id) return this.card(null);
    this.resting = window.setTimeout(() => this.card(t), REST);
  }
  private card(over: HTMLElement | null): void {
    clearTimeout(this.resting);
    const card = this.part('.wk-card');
    card.hidden = true;
    if (!over?.isConnected || !this.isOpen) return;
    const id = over.dataset.go!;
    const leaf = this.known.entries.has(id) ? this.leafOf(id) : null;
    const html = (id.startsWith('item.') && this.src.tip?.(id.slice(5))) || (leaf && previewHtml(leaf, this.src.place));
    if (!html) return;
    card.innerHTML = html;
    card.hidden = false;
    // under the link, or over it where there is no room; never past the window's edge (in the interface's own pixels)
    const all = this.el.getBoundingClientRect(), at = over.getBoundingClientRect(), k = all.width / this.el.offsetWidth || 1;
    const x = (at.left - all.left) / k, under = (at.bottom - all.top) / k + 6, above = (at.top - all.top) / k - card.offsetHeight - 6;
    card.style.left = `${Math.max(8, Math.min(x, this.el.clientWidth - card.offsetWidth - 8))}px`;
    card.style.top = `${under + card.offsetHeight > this.el.clientHeight - 8 && above > 0 ? above : under}px`;
  }

  // ---- a phone's own back button

  private push(): void {
    if (!this.isOpen || this.pushed) return;
    this.pushed = true;
    if (!history.state?.hmBook) history.pushState({ ...(history.state ?? {}), hmBook: 1 }, '');
  }
  private wayBack(): void {
    // (another sheet above this one was closed: its entry is gone, ours still stands)
    if (!this.pushed || history.state?.hmBook) return;
    this.pushed = false;
    if (!this.isOpen) return;
    if (this.seeking) this.seek(false);
    else if (this.drawer) ((this.drawer = false), this.draw());
    else if (this.track.canBack) this.back();
    else return this.close();
    this.push();
  }
}
