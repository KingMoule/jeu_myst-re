/**
 * The Marchbook's window (docs/design/wiki2.md §2). What may be read comes from game/wikiknown.ts and the pages from game/wiki{pages,lists}.ts;
 * they are only laid out here (ui/wiki/*), so this file cannot give a thing away. Loaded apart from the page, by its door (ui/book.ts): the
 * only one to import it, and what it needs of the core comes with it.
 */
import { LAND } from '../data/lands';
import { BASE, MAT } from '../data/items';
import { levelForXp, SKILLS } from '../data/skills';
import { headingOf, SECTIONS, type ArticleKind, type ArticleWords, type Opened, type SectionId, type Step, type Words } from '../data/wikidefs';
import type { Game } from '../game/game';
import { placeSite } from '../game/places';
import { openArticles, type ArticleHead } from '../game/wiki';
import { leftLine } from '../game/wikikit';
import { known, type Known } from '../game/wikiknown';
import { listPage } from '../game/wikilists';
import { page } from '../game/wikipages';
import type { Act, Entry, ListPage, Page, Table } from '../game/wikitypes';
import { placeSprite } from '../render/places';
import { gearIcon, goodIcon, focusKey } from './kit/kit';
import { signs } from './kit/signs';
import { bestTrade, featuredOf, homeHtml as mainHtml, mainLists, opening, type Featured, type Lead, type Near, type Trade } from './wiki/home';
import { look, indexOf, plain, resultsHtml, suggestHtml, type Hit as Found, type Index, type Said } from './wiki/search';
import { pageHtml as leafHtml, settle } from './wiki/page';
import { iconHtml } from './wiki/pictures';
import { briefFacts, previewHtml } from './wiki/preview';
import { nextSort, type TableState } from './wiki/table';
import { frameHtml, listPic, navGroups, navHtml, readNow, stopKey, Track, waysHtml, type Stop } from './wiki/shell';
import { pictureHtml } from './wiki/pictures';
import { DAY_CYCLE_MS } from '../render/daylight';
import { overChat } from './leafcard';
import { dress } from './cut/sheets';
import { book } from './cut/sheets/marchbook';
import './wiki.css';
import { nameMenu } from './kit/menus';

export { levelNews, pageOf } from '../game/wikiknown';
export { known };

// ------------------------------------------------------------------ what the window is given

/** Everything the window reads and does. `bookOf(g)` makes one for a game; what news and reading add (ui/wikinews.ts) is passed in by its owner. */
export interface BookSource {
  /** The player's name, on the main page. */
  reader(): string;
  /** The pages there are (game/wikiknown.ts): the window learns of nothing else. */
  known(): Known;
  page(id: string, k: Known): Page | null;
  list(id: string, k: Known): ListPage | null;
  words(): Promise<Words>;
  /** The game's day, by its number: the page of the day goes by it. */
  day?(): number;
  /** Every trade with the reader's level. */
  trades(): readonly Trade[];
  /** What is near to opening, for the main page. */
  closest?(words: Words): readonly Near[];
  /** Pages whose open text has what was typed. */
  said?(typed: string, words: Words): readonly Said[];
  /** What of an article is new since it was last read: section ids, and ids of things in its table. */
  fresh?(id: string): ReadonlySet<string>;
  /** The last page read and the thing last come by, the newest first: the main page opens on it. */
  last?(): readonly (readonly [id: string, why: 'read' | 'got'])[];
  /** A page was left (or the book closed over it). */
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
  /** It is dark outside: the page is not the brightest thing on the screen then. */
  night?(): boolean;
}

export function bookOf(g: Game, more: Partial<BookSource> = {}): BookSource {
  return {
    reader: () => g.p.name,
    known: () => known(g),
    page: (id, k) => page(g, id, k),
    list: (id, k) => listPage(g, id, k),
    words: () => import('../data/wiki').then((m) => m.WORDS),
    day: () => Math.floor(g.wallClock() / DAY_CYCLE_MS),
    trades: () => SKILLS.map((s) => ({ id: s.id, name: s.name, icon: s.icon, level: levelForXp(g.p.xp[s.id]) })),
    closest: (words) => closest(openArticles(g), words).map((c) => ({ id: c.head.id, title: c.head.name, what: headingOf(c.head, c.what), left: leftLine(c.head, c.left), done: c.done })),
    said: (typed, words) => search(openArticles(g), words, typed, 400).flatMap((h) => (h.said ? [{ id: h.head.id, line: h.said }] : [])),
    place: (key) => {
      // (a place of the lands whose chunk sleeps still has its picture: the painter asks for its id alone)
      const site = placeSite(g, key) ?? (LAND[key] ? { id: key, x: 0, y: 0 } : undefined);
      return site ? placeSprite(g, site) : null;
    },
    ...more,
  };
}

// ------------------------------------------------------------------ the words

const LINK = /\[\[([^|\]]+)\|([^\]]+)\]\]/g;
/** The words as they are read, without their links. */
export const plainWords = (text: string): string => text.replace(LINK, '$2');
/** Pell's words for one page, as this reader may have them: none for a thing they have only been shown (§3.1); what they name without a page of the reader's is plain text, with no trace of a link. */
export const wordsFor = (id: string, words: ArticleWords | undefined, k: Pick<Known, 'entries'>): ArticleWords | undefined =>
  words && k.entries.get(id)?.door === 'yours' ? (Object.fromEntries(Object.entries(words).map(([sec, text]) => [sec, text.replace(LINK, (link, id: string, name: string) => (k.entries.has(id) ? link : name))])) as ArticleWords) : undefined;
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

// ------------------------------------------------------------------ the main page and the search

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

export function thumbHtml(e: Pick<Entry, 'kind' | 'key'>, place?: (key: string) => HTMLCanvasElement | null): string {
  const p = e.kind === 'list' ? listPic(e.key) : e.kind === 'guide' ? { sign: '📖' } : e.kind === 'quest' ? { sign: '📜' } : null;
  const inner = !p ? iconHtml(`${e.kind}.${e.key}`, '', '', place) : p.good && MAT[p.good] ? goodIcon(p.good) : p.gear && BASE[p.gear] ? gearIcon(p.gear) : (p.sign ?? '📖');
  return `<span class="wk-pic" aria-hidden="true">${inner}</span>`;
}

// ------------------------------------------------------------------ the window

/** Rows under the search box. */
const HITS = 8;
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
  private known: Known = { entries: new Map(), listed: [], lists: [], had: new Set() };
  private index: Index = { items: [], by: new Map() };
  /** The page or list open now, as the core gave it. */
  private leaf: Page | ListPage | null = null;
  private asked = 0;
  private later = 0;
  /** The search: what it found, the row the arrows are on, and whether the rows show. */
  private hits: Found[] = [];
  private on = 0;
  private seeking = false;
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
  /** The hand has moved since this page came up. */
  private moved = false;

  /** `host`: where windows live (`#ui`). The window is hidden until `open`. */
  constructor(private src: BookSource, host: HTMLElement = document.getElementById('ui')!) {
    const el = (this.el = document.createElement('div'));
    el.id = 'marchbook';
    nameMenu(el, 'marchbook');
    el.className = 'panel frame';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'The Marchbook');
    el.innerHTML = `${signs(frameHtml())}<div class="wk-card" role="tooltip" hidden></div>`;
    host.appendChild(el);
    el.addEventListener('click', (e) => this.click(e));
    el.addEventListener('keydown', (e) => this.key(e));
    this.box.addEventListener('input', () => this.type());
    this.box.addEventListener('focus', () => this.seek(true));
    // (a press on a row must not take the caret first: the rows would be gone before the click)
    this.part('.wk-hits').addEventListener('pointerdown', (e) => e.pointerType === 'mouse' && e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      if (this.seeking && !(e.target as HTMLElement).closest('.wk-find,[data-find]')) this.seek(false);
    });
    el.addEventListener('pointerover', (e) => this.hover(e));
    // (a page that comes under a hand at rest shows no card: the first move does)
    el.addEventListener('pointermove', (e) => this.moved || ((this.moved = true), this.hover(e)));
    this.part('.mb-page').addEventListener('scroll', () => this.card(null), { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      let was = 0;
      new ResizeObserver(([{ target }]) => {
        const sheet = target as HTMLElement;
        // (its whole width: a scroll bar that comes or goes with the page's height must not ask again)
        if (sheet.offsetWidth === was || !(was = sheet.offsetWidth)) return;
        settle(sheet);
        // (kit/more.ts has measured the sheet before this: once more, as when something in it unfolds)
        requestAnimationFrame(() => sheet.dispatchEvent(new Event('toggle')));
      }).observe(this.part('.mb-page'));
    }
    window.addEventListener('keydown', (e) => this.slash(e), true);
  }

  get isOpen(): boolean {
    return this.el.classList.contains('open');
  }
  /** The page being read, '' on the main page and on the results of a search. */
  get at(): string {
    return this.track.at.id;
  }

  /** At a page; with none given, where the reader left off this session. At the main page when it is not known to this reader. `missing`: say there that it has no page yet. */
  open(id = '', missing = false): void {
    this.go({ id }, missing);
  }
  /** The same, at a chip of a list or a line of a table. */
  go(to: Stop & { text?: string }, missing = false): void {
    const shut = !this.isOpen;
    if (shut) {
      this.opener = document.activeElement;
      this.el.classList.add('open');
      dress(this.el, book);
      overChat(this.el);
      if (this.state !== 'here') void this.load();
    }
    this.look();
    const { at } = this.track;
    if (shut && !to.id && !missing && (!at.id || this.known.entries.has(at.id))) return this.turn(() => {}, false, true, true);
    const id = this.known.entries.has(to.id) ? to.id : '';
    this.turn(() => this.track.go(id ? { id, chip: to.chip, row: to.row } : { id: '' }), missing, false, shut);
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
    clearTimeout(this.later);
    this.later = 0;
    const back = this.el.contains(document.activeElement);
    this.el.classList.remove('open');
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
    this.el.classList.toggle('night', !!this.src.night?.());
    this.put('ways', '.wk-ways', waysHtml(this.track.canBack, this.track.canForward));
    this.put('nav', '.mb-nav', navHtml(navGroups(this.known, this.recent.filter((id) => id !== at.id)), at.find === undefined ? at.id : null, leaf?.entry.kind === 'list' ? undefined : leaf?.crumbs[1]?.id));
    this.put('page', '.mb-page', leaf ? this.leafHtml(leaf) : home ? this.homeHtml() : this.resultsHtml(at.find!));
    if (leaf && 'sections' in leaf) {
      for (const f of this.src.fresh?.(at.id) ?? []) this.lit.add(f);
      for (const s of leaf.sections) if (s.words && this.lit.has(s.words)) this.el.querySelector(`.mb-page [data-sec="${CSS.escape(s.id)}"]`)?.toggleAttribute('data-new', true);
    }
    this.drawHits();
  }
  private drawHits(): void {
    const typed = this.box.value;
    const html = !this.seeking ? '' : plain(typed) ? suggestHtml(this.hits, typed, { at: this.on, max: HITS, pic: this.pic, lists: mainLists(this.known) }) : '';
    this.put('hits', '.wk-hits', html);
    this.part('.wk-hits').hidden = !html;
    this.box.setAttribute('aria-expanded', String(!!html));
    if (html && this.hits.length) this.box.setAttribute('aria-activedescendant', `wk-hit-${this.on}`);
    else this.box.removeAttribute('aria-activedescendant');
  }

  /** The page of the day, painted once for each choice. */
  private featured(): Featured | null {
    const e = this.src.day ? featuredOf(this.known, this.words, this.src.day()) : null;
    const text = e && wordsFor(e.id, this.words[e.id], this.known)?.look;
    if (!e || !text) return null;
    if (this.shownDay?.id !== e.id) {
      const page = this.src.page(e.id, this.known);
      this.shownDay = { id: e.id, picture: page ? pictureHtml(page.picture, this.src.place) : '' };
    }
    return { entry: e, picture: this.shownDay.picture, text: opening(plainWords(text)) };
  }
  private shownDay: { id: string; picture: string } | null = null;
  /** The page the main page opens on: what the reader last read or came by; else the page of the day, else their best trade. */
  private leads(featured: Featured | null): Pick<Parameters<typeof mainHtml>[0], 'lead' | 'also'> {
    const last = (this.src.last?.() ?? []).flatMap(([id, why]) => (this.known.entries.has(id) ? [{ entry: this.known.entries.get(id)!, why }] : []));
    const best = bestTrade(this.known, this.src.trades());
    const to: { entry: Entry; why: Lead['why'] } | undefined =
      last[0] ?? (featured ? { entry: featured.entry, why: 'featured' } : best ? { entry: this.known.entries.get(`skill.${best.id}`)!, why: 'best' } : undefined);
    if (!to) return {};
    // (a page is asked for once, and its picture painted once, for each thing that stands here)
    if (this.shownLead?.id !== to.entry.id || this.shownLead.known !== this.known) {
      const leaf = this.leafOf(to.entry.id);
      this.shownLead = { id: to.entry.id, known: this.known, picture: leaf ? pictureHtml(leaf.picture, this.src.place) : '', lead: leaf?.lead ?? '', facts: leaf ? briefFacts(leaf) : [] };
    }
    const { picture, facts, lead } = this.shownLead, said = wordsFor(to.entry.id, this.words[to.entry.id], this.known)?.look ?? '';
    return { lead: { ...to, picture, facts, text: opening(`${plainWords(lead)} ${plainWords(said)}`, 300) }, also: last[1] ?? null };
  }
  private shownLead: { id: string; known: Known; picture: string; lead: string; facts: ReturnType<typeof briefFacts> } | null = null;
  private homeHtml(): string {
    const newly = (this.src.newly?.() ?? []).flatMap((n) => {
      const e = this.known.entries.get(n.id);
      return e ? [{ id: n.id, say: n.what === 'look' ? '' : headingOf({ kind: e.kind as ArticleKind, key: e.key }, n.what) }] : [];
    });
    const featured = this.featured();
    return mainHtml({
      ...this.leads(featured),
      reader: this.src.reader(), known: this.known, trades: this.src.trades(), newly, brought: this.src.brought?.() ?? [], near: this.src.closest?.(this.words) ?? [],
      featured, pic: this.pic, missing: this.missing, ferry: !!this.src.ferry,
    });
  }
  private resultsHtml(typed: string): string {
    const hits = look(this.index, typed);
    const had = new Set(hits.map((h) => h.entry.id));
    const said = plain(typed).length < 3 ? [] : (this.src.said?.(typed, this.words) ?? []).flatMap((s) => (this.known.entries.has(s.id) && !had.has(s.id) ? [{ ...s, entry: this.known.entries.get(s.id)! }] : []));
    return resultsHtml(hits, said, typed, this.pic, mainLists(this.known));
  }
  private leafHtml(leaf: Page | ListPage): string {
    const { at } = this.track;
    const had = this.tables.get(at.id);
    const tables = Object.fromEntries(tablesOf(leaf).map((t) => [t.id, { ...had?.[t.id], at: at.row }]));
    return leafHtml(leaf, { words: wordsFor(at.id, this.words[at.id], this.known), failed: this.state === 'failed', tables, folds: this.folds, chip: at.chip, place: this.src.place });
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
    el.innerHTML = signs(html);
    if (part === 'page') settle(el);
    el.scrollTop = top;
    if (!key) return;
    const like = el.querySelectorAll<HTMLElement>(key);
    (like[nth] ?? like[like.length - 1])?.focus({ preventScroll: true });
  }

  // ---- from page to page

  private leave(): void {
    const { at } = this.track;
    this.down.set(stopKey(at), this.part('.mb-page').scrollTop);
    if (this.leaf) this.src.read?.(at.id);
    this.lit.clear();
    this.card(null);
  }
  /** To another page: `move` moves the track. Its top, the line that was asked for, or (`again`) where it was left. `shut`: the book was closed, and that page left, before. */
  private turn(move: () => void, missing = false, again = false, shut = false): void {
    const from = stopKey(this.track.at);
    if (!shut) this.leave();
    this.missing = missing;
    this.moved = false;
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
    this.hits = look(this.index, this.box.value);
    this.on = 0;
    this.seeking = true;
    this.drawHits();
  }
  /** Into the search, or out of it. */
  private seek(on: boolean): void {
    if (on === this.seeking) return;
    this.seeking = on;
    if (on) ((this.hits = look(this.index, this.box.value)), (this.on = 0));
    else if (document.activeElement === this.box) this.box.blur();
    if (this.isOpen) this.draw();
  }
  private take1(i: number): void {
    const n = Math.min(this.hits.length, HITS);
    const h = this.hits[i];
    if (i < n && h) this.go({ id: h.entry.id, row: h.row });
    else if (plain(this.box.value)) this.results(this.box.value.trim());
  }
  private results(find: string): void {
    this.turn(() => this.track.go({ id: '', find }));
  }

  // ---- hands

  private click(e: Event): void {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-go],[data-all],[data-back],[data-fwd],[data-close],[data-find],[data-ferry],[data-act],[data-to],[data-fold],[data-sort],[data-whole],[data-pick]');
    if (!t || !this.el.contains(t)) return;
    const d = t.dataset;
    if (d.go !== undefined) this.go({ id: d.go, chip: d.chip, row: d.row });
    else if (d.all !== undefined) this.results(this.box.value.trim());
    else if (d.back !== undefined) this.back();
    else if (d.fwd !== undefined) this.forward();
    else if (d.close !== undefined) this.close();
    else if (d.find !== undefined) {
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
      } else if (!e.repeat) this.close();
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
      const n = this.hits.length ? Math.min(this.hits.length, HITS) + 1 : 0;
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
    if (!t?.dataset.go || t.closest('.wk-go') || t.dataset.go === this.track.at.id) return this.card(null);
    if (this.moved) this.resting = window.setTimeout(() => this.card(t), REST);
  }
  private card(over: HTMLElement | null): void {
    clearTimeout(this.resting);
    const card = this.part('.wk-card');
    card.hidden = true;
    if (!over?.isConnected || !this.isOpen) return;
    const id = over.dataset.go!;
    const leaf = this.known.entries.has(id) ? this.leafOf(id) : null;
    const slip = id.startsWith('item.') && this.src.tip?.(id.slice(5));
    const html = slip || (leaf && previewHtml(leaf, this.src.place));
    if (!html) return;
    card.classList.toggle('slip', !!slip);
    card.innerHTML = signs(html);
    card.hidden = false;
    // under the link, or over it where there is no room; never past the window's edge (in the interface's own pixels)
    const all = this.el.getBoundingClientRect(), at = over.getBoundingClientRect(), k = all.width / this.el.offsetWidth || 1;
    const x = (at.left - all.left) / k, under = (at.bottom - all.top) / k + 6, above = (at.top - all.top) / k - card.offsetHeight - 6;
    card.style.left = `${Math.max(8, Math.min(x, this.el.clientWidth - card.offsetWidth - 8))}px`;
    const low = this.el.clientHeight - card.offsetHeight - 8;
    card.style.top = `${under <= low ? under : above > 0 ? above : Math.max(8, low)}px`;
  }

}
