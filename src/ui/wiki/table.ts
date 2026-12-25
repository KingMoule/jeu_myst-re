/**
 * The Marchbook's tables (docs/design/wiki2.md §2.5, §4): one renderer for every page and list. Html from plain data, and
 * nothing else: the frame keeps the state (`TableState`) and reads the clicks from data-* (list in page.ts).
 */
import { escapeHtml, fmtNum } from '../../core/util';
import { MAT } from '../../data/items';
import { EMPTY, NOTES, SITE } from '../../data/wiki/site';
import type { Act, Cell, Col, Need, Ref, Row, Table } from '../../game/wikitypes';
import { goodIcon } from '../kit/kit';
import { iconHtml, type PlacePainter } from './pictures';

export interface TableState {
  /** The heading that was clicked: a column's key, `-key` from the most down. None: as the table came. */
  sort?: string;
  /** "Show all" was pressed. */
  whole?: boolean;
  /** Only the rows with this tag (`Chip.id`). */
  chip?: string;
  /** The line a link or an alias led to (`Row.id`): marked, and never folded away. */
  at?: string;
  /** The page it stands on: its own name is no link. */
  here?: string;
  /** The element id of the heading it stands under. */
  by?: string;
  place?: PlacePainter;
}

const cls = (...c: (string | false | undefined)[]): string => {
  const s = c.filter(Boolean).join(' ');
  return s && ` class="${s}"`;
};

// ------------------------------------------------------------------ what a cell is

const isRef = (c: Cell): c is Ref => !!c && typeof c === 'object' && 'id' in c;
const isChips = (c: Cell): c is { chips: Need[] } => !!c && typeof c === 'object' && 'chips' in c;
const isLine = (c: Cell): c is { line: string } => !!c && typeof c === 'object' && 'line' in c;
const isAct = (c: Cell): c is Act => !!c && typeof c === 'object' && 'act' in c;
/** Nothing in it: neither a value nor a word. */
export const isBlank = (c: Cell | undefined): boolean => c === null || c === undefined || c === '' || (Array.isArray(c) && !c.length) || (isChips(c) && !c.chips.length);

// ------------------------------------------------------------------ sorting

/** The number a text begins with, or stands at behind one word: "131 of 312", "3 times", "Smithing 12", "2.1 s". */
const LEADS = /^(?:\p{Lu}\p{L}+ )?(\d[\d,]*(?:\.\d+)?)(?=$|\s)/u;
const COUNTS: Readonly<Record<string, number>> = { once: 1, twice: 2, 'every time': Infinity };
export function numberIn(text: string): number | null {
  const odds = /^about (\d+) in (\d+)$/.exec(text);
  if (odds) return +odds[1] / +odds[2];
  if (text in COUNTS) return COUNTS[text];
  const m = LEADS.exec(text);
  return m && +m[1].replace(/,/g, '');
}
const plainOf = (line: string): string => line.replace(/\*\*|\[\[[^\]|]*\||\]\]/g, '');
const wordsOf = (c: Cell): string => (Array.isArray(c) ? (c[0]?.text ?? '') : isRef(c) ? c.text : isLine(c) ? plainOf(c.line) : typeof c === 'string' ? c : typeof c === 'number' ? String(c) : '');

/** Is it a column of numbers, though some are written out? Names never are, whatever stands in them. */
function counts(col: Col, i: number, rows: readonly Row[]): boolean {
  if (col.num) return true;
  const said = rows.map((r) => r.cells[i]).filter((c) => !isBlank(c));
  return i > 0 && said.length > 0 && said.every((c) => typeof c === 'number' || typeof c === 'string') && said.filter((c) => typeof c === 'number' || numberIn(c as string) !== null).length * 2 > said.length;
}
const byName = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** The rows by one heading (`key`, or `-key` from the most down). What is not noted, or no number among numbers, stays last either way, and what is marked (old, short) just over it; equals keep their order. */
export function sortRows(cols: readonly Col[], rows: readonly Row[], sort: string): Row[] {
  const down = sort.startsWith('-'), i = cols.findIndex((c) => c.key === (down ? sort.slice(1) : sort));
  if (i < 0) return [...rows];
  const num = counts(cols[i], i, rows);
  const value = (r: Row): number | string | null => {
    const c = r.cells[i];
    if (isBlank(c)) return null;
    return !num ? wordsOf(c) : typeof c === 'number' ? c : numberIn(wordsOf(c));
  };
  return rows
    .map((r) => [r, value(r), Number(!!markOf(r, cols[i].key))] as const)
    .sort(([, a, x], [, b, y]) => {
      if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
      if (x !== y) return x - y;
      const d = typeof a === 'number' ? (a === b ? 0 : a - (b as number)) : byName.compare(a, b as string);
      return down ? -d : d;
    })
    .map(([r]) => r);
}

/** By which heading the rows stand as they came. The core may order them finer than a heading can say (nearest your level first): then none is claimed. */
export function sortAtFirst(t: Table): string {
  if (!t.sort) return '';
  const rows = t.rows.filter((r) => !r.gilt && !r.lit), other = t.sort.startsWith('-') ? t.sort.slice(1) : `-${t.sort}`;
  return [t.sort, other].find((s) => sortRows(t.cols, rows, s).every((r, i) => r === rows[i])) ?? '';
}
/** What a click on a heading asks for: the other way round when it is the one; else the table's own way, numbers from the most down. */
export function nextSort(t: Table, now: string | undefined, key: string): string {
  const at = now ?? sortAtFirst(t);
  if (at === key) return `-${key}`;
  if (at === `-${key}`) return key;
  if (t.sort === key || t.sort === `-${key}`) return t.sort;
  const i = t.cols.findIndex((c) => c.key === key);
  return i >= 0 && counts(t.cols[i], i, t.rows) ? `-${key}` : key;
}

// ------------------------------------------------------------------ cells

/** A name: a link, plain text when it has no page, bold on its own page. */
export function refHtml(r: Ref, here = ''): string {
  const text = escapeHtml(r.text);
  if (!r.id) return text;
  const [id, chip = r.chip] = r.id.split('#');
  if (id === here && !chip) return `<strong class="wp-here" aria-current="page">${text}</strong>`;
  const at = (k: string, v?: string) => (v ? ` data-${k}="${escapeHtml(v)}"` : '');
  return `<a class="wp-a" role="link" tabindex="0"${at('go', id)}${at('row', r.row)}${at('chip', chip)}>${text}</a>`;
}
/** One line of text: `**bold**` and `[[id|text]]`, all else as it is. */
export function lineHtml(text: string, here = ''): string {
  return text
    .split(/(\*\*.+?\*\*|\[\[[^\]|]*\|[^\]]*\]\])/)
    .map((part) => {
      const link = /^\[\[([^\]|]*)\|([^\]]*)\]\]$/.exec(part);
      if (link) return refHtml({ id: link[1], text: link[2] }, here);
      const bold = /^\*\*(.+?)\*\*$/.exec(part);
      return bold ? `<b>${escapeHtml(bold[1])}</b>` : escapeHtml(part);
    })
    .join('');
}
export const actHtml = (a: Act): string => `<button type="button" class="small wp-act" data-act="${a.act}" data-arg="${escapeHtml(a.arg)}">${escapeHtml(a.text)}</button>`;
const dashHtml = (none: string = EMPTY.cell): string => {
  const said = escapeHtml(none[0].toUpperCase() + none.slice(1));
  return `<span class="wp-dash" role="img" title="${said}" aria-label="${said}">–</span>`;
};

/** `dec`: decimals of its whole column, so that the points stand under each other. */
export function numHtml(n: number, dec?: number): string {
  if (!Number.isFinite(n)) return dashHtml();
  if (Math.abs(n) >= 1e5) return fmtNum(n);
  const d = Math.abs(n) >= 1000 ? 0 : dec;
  return n.toLocaleString('en-US', d === undefined ? { maximumFractionDigits: 2 } : { minimumFractionDigits: d, maximumFractionDigits: d });
}
const needName = (n: Need): string => MAT[n.id]?.name ?? n.id;
/** The kit's chip ("✓ 14/2 Copper Bar"), its name a link. */
const chipHtml = (n: Need, here: string): string =>
  `<span class="k-chip ${n.have >= n.need ? 'ok' : 'no'}"><span class="k-i">${MAT[n.id] ? goodIcon(n.id) : ''}</span><b>${fmtNum(n.have)}/${fmtNum(n.need)}</b> ${refHtml({ id: `item.${n.id}`, text: needName(n) }, here)}${n.vault ? `<span class="k-far">${fmtNum(n.vault)} in vault</span>` : ''}</span>`;

export function cellHtml(c: Cell, o: { here?: string; dec?: number; none?: string } = {}): string {
  if (c === null || c === undefined) return dashHtml(o.none);
  if (typeof c === 'number') return numHtml(c, o.dec);
  // (a figure and its unit never part: "1.6 s")
  if (typeof c === 'string') return escapeHtml(c.replace(/(\d) (?=(?:s|g|min|h)\b)/g, '$1\u00a0'));
  if (Array.isArray(c)) return c.map((r) => refHtml(r, o.here)).join(', ');
  if (isChips(c)) return `<div class="k-chips">${c.chips.map((n) => chipHtml(n, o.here ?? '')).join('')}</div>`;
  if (isAct(c)) return actHtml(c);
  if (isLine(c)) return lineHtml(c.line, o.here);
  return refHtml(c, o.here);
}

/** The words beside a number that is not to be taken at its face. */
const MARKS = [['short', NOTES.shortMark, NOTES.short], ['old', NOTES.oldMark, NOTES.old]] as const;
const markOf = (r: Row, key: string): string => MARKS.flatMap(([is, word]) => (r[is]?.includes(key) ? [word] : [])).join(', ');

// ------------------------------------------------------------------ the table

/** A heading over figures breaks where it reads well: a short word stays with the next ("XP a minute", "at the bench"). */
const held = (title: string): string => title.replace(/(?<=(?:^| )\S{1,3}) /g, '\u00a0');

/** Name and picture; several of them one after the other. */
function namedHtml(c: Cell, r: Row, s: TableState, slot = '', none?: string): string {
  // (a name without a picture among names with one keeps its line)
  const one = (ref: Ref) => `<span class="wp-who">${iconHtml(ref.id, ref.row ?? (Array.isArray(c) ? '' : r.id), ref.text, s.place) || slot}<span>${refHtml(ref, s.here)}</span></span>`;
  if (Array.isArray(c)) return c.map(one).join('');
  if (isRef(c)) return one(c);
  return typeof c === 'string' && c ? one({ id: '', text: c }) : cellHtml(c, { here: s.here, none });
}

/** From so many rows on a table can be sorted by its headings (docs/design/wiki2.md §4.1). */
export const SORTS_FROM = 8;

export function tableHtml(t: Table, s: TableState = {}): string {
  const start = sortAtFirst(t), sort = s.sort ?? start;
  const kept = s.chip ? t.rows.filter((r) => r.lit || r.tags?.includes(s.chip!)) : t.rows;
  if (!kept.some((r) => !r.lit)) return '';
  // (the rule at the player's level says something only while the rows go by level)
  const rows = sort === start ? kept : sortRows(t.cols, kept.filter((r) => !r.lit), sort);
  // a heading over nothing but dashes or blanks is no column; the first always stands
  const cols = t.cols.map((c, i) => ({ c, i })).filter(({ i }) => !i || kept.some((r) => !r.lit && !isBlank(r.cells[i])));
  const named = cols.find(({ c, i }) => !c.num && kept.some((r) => { const x = r.cells[i]; return !r.lit && !isBlank(x) && (isRef(x) || Array.isArray(x) || !i); }))?.i ?? -1;
  const dec = new Map(cols.map(({ i }) => [i, kept.some((r) => typeof r.cells[i] === 'number' && !Number.isInteger(r.cells[i])) ? 1 : 0]));
  const slot = named >= 0 && kept.some((r) => !r.lit && namedHtml(r.cells[named] ?? null, r, s).includes('class="wp-i"')) ? '<span class="wp-i"></span>' : '';
  // (what the reader has left behind is folded away at the top; none of it that they were led to)
  const past = t.behind && sort === start && !s.chip ? t.behind : 0;
  const from = past && !s.whole && !rows.slice(0, past).some((r) => r.id !== undefined && r.id === s.at) ? past : 0;
  const cut = !s.whole && t.first && rows.length > t.first + 1 && !rows.slice(t.first).some((r) => r.id !== undefined && r.id === s.at) ? t.first : rows.length;

  const sorts = !!t.sort && kept.filter((r) => !r.lit).length >= SORTS_FROM;
  const barred = new Set(cols.filter(({ c, i }) => !c.title || kept.some((r) => isChips(r.cells[i]) || isAct(r.cells[i]))).map(({ i }) => i));
  const head = cols
    .map(({ c, i }) => {
      const p = `p${c.p ?? 1}`;
      if (!c.title) return `<td${cls(p)}></td>`;
      const title = escapeHtml(c.num ? held(c.title) : c.title);
      if (!sorts || barred.has(i)) return `<th scope="col"${cls(p, c.num && 'num')}>${title}</th>`;
      const way = sort === c.key ? 'ascending' : sort === `-${c.key}` ? 'descending' : 'none';
      return `<th scope="col"${cls(p, c.num && 'num', way !== 'none' && 'by')} aria-sort="${way}"><button type="button" class="wp-sort" data-sort="${escapeHtml(t.id)}" data-key="${escapeHtml(c.key)}">${title}<i aria-hidden="true">${way === 'ascending' ? '▲' : '▼'}</i></button></th>`;
    })
    .join('');

  // what a phone has no column for but a maker needs: what it takes, under the name
  const takes = cols.filter(({ c, i }) => (c.p ?? 1) > 1 && kept.some((r) => isChips(r.cells[i])));
  // (and what the rows go by, when that is a column it has no room for)
  const by = cols.find(({ c, i }) => sort && sort !== start && (c.p ?? 1) > 1 && !barred.has(i) && (sort === c.key || sort === `-${c.key}`));
  const under = (r: Row): string =>
    (by && !isBlank(r.cells[by.i]) ? `<span class="wp-under u${by.c.p}">${escapeHtml(by.c.title)} ${cellHtml(r.cells[by.i], { dec: dec.get(by.i) })}${markOf(r, by.c.key) && ` (${markOf(r, by.c.key)})`}</span>` : '') +
    takes.map(({ c, i }) => {
      const x = r.cells[i];
      return isChips(x) && x.chips.length ? `<span class="wp-under u${c.p}">${x.chips.map((n) => `<span${cls(n.have < n.need && 'no')}>${fmtNum(n.have)}/${fmtNum(n.need)} ${escapeHtml(needName(n))}</span>`).join(', ')}</span>` : '';
    }).join('');

  const body = rows
    .slice(from, cut)
    .map((r) => {
      if (r.lit) {
        const n = Math.max(0, cols.findIndex(({ i }) => typeof r.cells[i] !== 'number'));
        const words = r.cells.filter((c) => typeof c === 'string' && c).join(' ');
        return `<tr class="wp-lit"${r.id ? ` data-id="${escapeHtml(r.id)}"` : ''}>${cols.slice(0, n).map(({ c, i }) => `<td class="num p${c.p ?? 1}">${cellHtml(r.cells[i])}</td>`).join('')}<td colspan="${cols.length - n}"><span>${escapeHtml(words)}</span></td></tr>`;
      }
      const cells = cols
        .map(({ c, i }, at) => {
          const x = r.cells[i] ?? null, tag = at ? 'td' : 'th scope="row"';
          const inner = i === named ? namedHtml(x, r, s, slot, c.none) + under(r) : cellHtml(x, { here: s.here, dec: dec.get(i), none: c.none }) + (markOf(r, c.key) && `<small class="wp-old">${markOf(r, c.key)}</small>`);
          return `<${tag}${cls(`p${c.p ?? 1}`, c.num && 'num', i === named && 'wp-name', isAct(x) && 'wp-do')}>${inner}</${at ? 'td' : 'th'}>`;
        })
        .join('');
      return `<tr${cls(r.gilt && 'gilt', !!s.at && r.id === s.at && 'at')}${r.id ? ` data-id="${escapeHtml(r.id)}"` : ''}>${cells}</tr>`;
    })
    .join('');

  const folds = !!t.first && rows.length > t.first + 1;
  const more = !folds ? '' : `<button type="button" class="wp-more" data-whole="${escapeHtml(t.id)}" aria-expanded="${cut === rows.length}">${cut < rows.length ? SITE.showAll : SITE.showLess}</button>`;
  const over = !past || (!from && !s.whole) ? '' : `<button type="button" class="wp-more over" data-whole="${escapeHtml(t.id)}" aria-expanded="${!from}">${from ? SITE.showBehind(past) : SITE.showLess}</button>`;
  // (the line on dashes goes with the columns that have some)
  const lines = [t.note ?? []].flat();
  const dashes = lines.some((x) => /\bdash\b/i.test(x)) ? [] : cols.filter(({ i }) => rows.slice(from, cut).some((r) => !r.lit && r.cells[i] === null)).map(({ c }) => `<span class="p${c.p ?? 1}">${escapeHtml(NOTES.dash(c.title, c.none ?? EMPTY.cell))}</span>`);
  // (a line that explains one column, "XP a minute: ...", goes with it)
  const noteOf = (line: string): string => {
    const told = t.cols.findIndex((c) => c.title && line.startsWith(`${c.title}:`));
    const of = cols.find(({ i }) => i === told);
    return told >= 0 && !of ? '' : of && (of.c.p ?? 1) > 1 ? `<span class="p${of.c.p}">${escapeHtml(line)}</span>` : escapeHtml(line);
  };
  const marks = MARKS.map(([is, , line]) => {
    const on = cols.filter(({ c }) => rows.slice(from, cut).some((r) => r[is]?.includes(c.key)));
    return on.length ? `<span class="p${Math.min(...on.map(({ c }) => c.p ?? 1))}">${escapeHtml(line)}</span>` : '';
  });
  const notes = [...lines.map(noteOf), ...marks, ...dashes].filter(Boolean);
  // under the width at which some columns go, a list of all of them to sort by takes the place of the headings that are gone
  const open = cols.filter(({ i }) => !barred.has(i)), now = sort.replace(/^-/, '');
  const picks = !sorts || open.every(({ c }) => (c.p ?? 1) === 1) ? '' : `<div class="wp-by p${Math.max(...open.map(({ c }) => c.p ?? 1))}"><label>${SITE.sortBy} <select data-by="${escapeHtml(t.id)}">${open.some(({ c }) => c.key === now) ? '' : '<option value="" selected></option>'}${open.map(({ c }) => `<option value="${escapeHtml(c.key)}"${c.key === now ? ' selected' : ''}>${escapeHtml(c.title)}</option>`).join('')}</select></label>${now ? `<button type="button" class="wp-turn" data-sort="${escapeHtml(t.id)}" data-key="${escapeHtml(now)}" aria-label="${SITE.sortTurn}" title="${SITE.sortTurn}">${sort.startsWith('-') ? '▼' : '▲'}</button>` : ''}</div>`;
  return `<div class="wp-tw${cols.length < 4 ? ' few' : ''}">${picks}${over}<table class="wp-t"${s.by ? ` aria-labelledby="${escapeHtml(s.by)}"` : ''}><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>${more}${notes.length ? `<p class="wp-note">${notes.join(' ')}</p>` : ''}</div>`;
}
