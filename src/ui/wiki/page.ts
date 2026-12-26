/**
 * A page of the Marchbook as html (docs/design/wiki2.md §2.1, §4): path, title, infobox, lead, contents, sections, and at the
 * foot see also, navboxes, categories; and a list with its chips. Pure: the frame (src/ui/wiki.ts) keeps `PageState`,
 * writes the html again when it changes, and reads what was pressed from data-*:
 *
 *   data-go="<entry id>" [data-row] [data-chip]   a link: also with Enter (role="link", tabindex 0)
 *   data-act="mark|goto|way" data-arg             a button of the game's (wikitypes.ts `Act`)
 *   data-to="<section id>"                        a line of the contents: scroll to [data-sec="<section id>"]
 *   data-fold="nav.<n>"                           fold or unfold; the new state is the opposite of its aria-expanded
 *   data-sort="<table id>" data-key="<column>"    a heading: `nextSort` (table.ts) gives the new `TableState.sort`
 *   data-whole="<table id>"                       show all, show fewer
 *   data-pick="<chip id>"                         a list's chip; '' is all
 *   tr[data-id="<row id>"]                        where `Ref.row` and `Alias.row` lead (`TableState.at` marks it)
 */
import { escapeHtml } from '../../core/util';
import { LIST_EMPTY, NO_WORDS, SITE } from '../../data/wiki/site';
import type { ArticleWords } from '../../data/wikidefs';
import type { Box, Fact, ListPage, Navbox, Page, Section } from '../../game/wikitypes';
import { emptyHtml, filterHtml } from '../kit/kit';
import { pictureHtml, type PlacePainter } from './pictures';
import { cellHtml, lineHtml, refHtml, tableHtml, type TableState } from './table';
import './page.css';

export interface PageState {
  /** Pell's words for this entry. */
  words?: ArticleWords;
  /** They did not load: one line at the foot says so. */
  failed?: boolean;
  /** By table id. */
  tables?: Readonly<Record<string, TableState>>;
  /** What the player folded (false) or unfolded (true) in this session: `nav.0`, `nav.1`. */
  folds?: Readonly<Record<string, boolean>>;
  /** A list's chip. */
  chip?: string;
  place?: PlacePainter;
}

// ------------------------------------------------------------------ prose

const proseHtml = (text: string, here: string): string => text.split(/\n+/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${lineHtml(p, here)}</p>`).join('');

// ------------------------------------------------------------------ the parts

const pathHtml = (page: Page | ListPage): string =>
  page.crumbs.length ? `<nav class="wp-path" aria-label="Path">${page.crumbs.map((r) => refHtml(r)).join('<i aria-hidden="true">›</i>')}</nav>` : '';

/** What stands in a fact: a button alone takes the whole line. */
const factsHtml = (facts: readonly Fact[], here: string): string =>
  facts
    .filter((f) => f.value !== '' && !(Array.isArray(f.value) && !f.value.length))
    .map((f) => {
      const wide = f.value && typeof f.value === 'object' && 'chips' in f.value;
      return f.label ? `<div${wide ? ' class="wide"' : ''}><dt>${escapeHtml(f.label)}</dt><dd>${cellHtml(f.value, { here })}</dd></div>` : `<div class="wide do"><dd>${cellHtml(f.value, { here })}</dd></div>`;
    })
    .join('');

function infoHtml(page: Page, here: string, place?: PlacePainter): string {
  const pic = pictureHtml(page.picture, place), facts = factsHtml(page.facts, here), title = escapeHtml(page.entry.title);
  if (!pic && !facts) return '';
  return `<aside class="wp-info${page.gilt ? ' gilt' : ''}" aria-label="${title}"><div class="wp-ih"><div class="title">${title}</div><div class="wp-under-t">${escapeHtml(page.entry.under)}</div></div>${pic}${facts ? `<dl>${facts}</dl>` : ''}</aside>`;
}

/** The parts of the page, on one line. */
function tocHtml(shown: readonly Section[]): string {
  const lines = shown.map((s) => `<li><a class="wp-a" role="link" tabindex="0" data-to="${escapeHtml(s.id)}">${escapeHtml(s.title)}</a></li>`).join('');
  return `<nav class="wp-toc" aria-label="${SITE.contents}"><b>${SITE.contents}</b><ol>${lines}</ol></nav>`;
}

const boxHtml = (b: Box, here: string): string => `<div class="wp-box" data-id="${escapeHtml(b.id)}"><h4>${escapeHtml(b.title)}</h4><dl>${factsHtml(b.facts, here)}</dl></div>`;

function sectionHtml(s: Section, o: PageState, here: string): string {
  const own = s.words && o.words?.[s.words];
  const inner = [
    s.stub && `<p class="wp-none">${escapeHtml(s.stub)}</p>`,
    s.text && proseHtml(s.text, here),
    own && proseHtml(own, here),
    s.boxes?.length && `<div class="wp-boxes">${s.boxes.map((b) => boxHtml(b, here)).join('')}</div>`,
    s.table && tableHtml(s.table, { here, by: s.title ? `wp-s-${s.id}` : 'wp-title', place: o.place, ...o.tables?.[s.table.id] }),
  ].filter(Boolean).join('');
  if (!inner) return '';
  return `<section class="wp-sec${s.table || s.boxes ? ' wide' : ''}${inner.includes(' full"') ? ' whole' : ''}" data-sec="${escapeHtml(s.id)}">${s.title ? `<h3 class="title" id="wp-s-${escapeHtml(s.id)}" tabindex="-1">${escapeHtml(s.title)}</h3>` : ''}${inner}</section>`;
}

function navHtml(n: Navbox, i: number, here: string, open: boolean): string {
  const rows = n.rows.filter((r) => r.refs.length);
  if (!rows.length) return '';
  const inner = rows.map((r) => `<div class="wp-nr${r.label ? '' : ' one'}">${r.label ? `<div class="wp-nl">${escapeHtml(r.label)}</div>` : ''}<ul>${r.refs.map((x) => `<li>${refHtml(x, here)}</li>`).join('')}</ul></div>`).join('');
  return `<nav class="wp-nav" aria-label="${escapeHtml(n.title)}"><button type="button" class="wp-nh" data-fold="nav.${i}" aria-expanded="${open}"><span class="title">${escapeHtml(n.title)}</span><span class="wp-fw">${open ? SITE.hide : SITE.show}</span></button>${open ? inner : ''}</nav>`;
}

// ------------------------------------------------------------------ a page, a list

const isList = (p: Page | ListPage): p is ListPage => 'table' in p;

export function pageHtml(page: Page | ListPage, o: PageState = {}): string {
  if (isList(page)) return listHtml(page, o);
  const here = page.entry.id, folds = o.folds ?? {};
  const sections = page.sections.map((s) => [s, sectionHtml(s, o, here)] as const).filter(([, html]) => html);
  const titled = sections.map(([s]) => s).filter((s) => s.title);
  const look = o.words?.look ?? page.desc;
  const see = page.see.filter((r) => r.id !== here);
  const foot = [
    o.failed && page.sections.some((s) => s.words) && `<p class="wp-none">${NO_WORDS}</p>`,
    see.length && `<section class="wp-sec wp-see"><h3 class="title">${SITE.see}</h3><ul>${see.map((r) => `<li>${refHtml(r)}</li>`).join('')}</ul></section>`,
    ...page.nav.slice(0, 2).map((n, i) => navHtml(n, i, here, folds[`nav.${i}`] ?? true)),
    page.cats.length && `<div class="wp-cats"><b>${SITE.cats}</b><ul>${page.cats.map((r) => `<li>${refHtml(r)}</li>`).join('')}</ul></div>`,
  ].filter(Boolean).join('');
  const info = infoHtml(page, here, o.place);
  return `<div class="wp${info && ' beside'}">${pathHtml(page)}<h1 class="title wp-h" id="wp-title" tabindex="-1">${escapeHtml(page.entry.title)}</h1><div class="wp-body">${info}<div class="wp-lead"><p>${lineHtml(page.lead, here)}</p>${look ? proseHtml(look, here) : ''}</div>${
    page.stub ? `<p class="wp-stub">${escapeHtml(page.stub)}</p>` : ''
  }${titled.length >= 3 ? tocHtml(titled) : ''}${sections.map(([, html]) => html).join('')}</div>${foot ? `<footer class="wp-foot">${foot}</footer>` : ''}</div>`;
}

function listHtml(page: ListPage, o: PageState): string {
  const here = page.entry.id, facts = factsHtml(page.facts, here), pic = pictureHtml(page.picture, o.place);
  const on = page.chips.some((c) => c.id === o.chip) ? o.chip! : '';
  const chips = page.chips.length ? filterHtml('pick', [{ id: '', name: SITE.all, n: page.table.rows.length }, ...page.chips.map((c) => ({ ...c, name: escapeHtml(c.name) }))], on) : '';
  const table = tableHtml(page.table, { here, by: 'wp-title', place: o.place, ...o.tables?.[page.table.id], chip: on });
  const none = LIST_EMPTY[on in LIST_EMPTY ? (on as keyof typeof LIST_EMPTY) : 'any'];
  return `<div class="wp wp-list">${pathHtml(page)}<h1 class="title wp-h" id="wp-title" tabindex="-1">${escapeHtml(page.entry.title)}</h1><div class="wp-body"><div class="wp-lh">${pic}<div class="wp-lead"><p>${lineHtml(page.lead, here)}</p>${facts ? `<dl class="wp-lf">${facts}</dl>` : ''}</div></div>${chips}${table || (page.table.rows.length ? emptyHtml('🔍', escapeHtml(none), on ? `<button type="button" data-pick="">${SITE.showAll}</button>` : '') : '')}</div></div>`;
}

/** The most of the infobox (px) that a wide section may lose by starting under it. */
const LAST = 40;
/**
 * A wide section stays as narrow as the room beside the infobox down to its last row. When it would begin beside no more
 * than the box's last lines (or its margin), all the page under the box stays empty: such a one starts under the box, at
 * the whole width. `page` is the width it would have there.
 */
export function underBox(page: number, box: { bottom: number }, sec: { top: number; bottom: number; width: number }): boolean {
  const beside = box.bottom - sec.top;
  return sec.width < page - 1 && beside <= LAST && sec.bottom - box.bottom > 2 * beside;
}
/** Laid on the page that stands there: once it is written, and when its width has changed. */
export function settle(sheet: HTMLElement): void {
  const box = sheet.querySelector('.wp-info');
  const wide = [...sheet.querySelectorAll('.wp-sec.wide')];
  for (const s of wide) s.classList.remove('under');
  if (!box || !wide.length || getComputedStyle(box).float === 'none') return;
  const at = box.getBoundingClientRect();
  const page = wide[0].parentElement!.getBoundingClientRect().width;
  // (one at most: those after it follow it down)
  wide.find((s) => underBox(page, at, s.getBoundingClientRect()))?.classList.add('under');
}
