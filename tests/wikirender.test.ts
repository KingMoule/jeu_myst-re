import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EMPTY, NO_WORDS, NOTES, SITE } from '../src/data/wiki/site';
import type { Page, Table } from '../src/game/wikitypes';
import { pageHtml } from '../src/ui/wiki/page';
import { iconHtml, pictureHtml } from '../src/ui/wiki/pictures';
import { firstSentence, previewHtml } from '../src/ui/wiki/preview';
import { cellHtml, lineHtml, nextSort, numberIn, numHtml, sortAtFirst, sortRows, SORTS_FROM, tableHtml } from '../src/ui/wiki/table';
import { FIXTURE_LISTS, FIXTURES } from './fixtures/wikipages';

const PAGES = Object.entries({ ...FIXTURES, ...FIXTURE_LISTS });
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const table = (over: Partial<Table> = {}): Table => ({
  id: 't',
  cols: [{ key: 'name', title: 'Thing' }, { key: 'n', title: 'Came', num: true }],
  rows: [
    { id: 'a', cells: [{ id: 'item.bar_copper', text: 'Copper Bar' }, 3] },
    { id: 'b', cells: [{ id: '', text: 'Nameless' }, null] },
    { id: 'c', cells: [{ id: 'item.food_trout', text: 'A trout' }, 12] },
  ],
  sort: 'name',
  ...over,
});
const names = (t: Table, sort: string) => sortRows(t.cols, t.rows, sort).map((r) => r.id).join('');
const order = (html: string) => [...html.matchAll(/<tr[^>]*data-id="(\w+)"/g)].map((m) => m[1]).join('');

describe('every fixture page', () => {
  it.each(PAGES)('%s: whole, no heading without a text, no value that leaked', (_id, p) => {
    const html = pageHtml(p);
    expect(html).not.toMatch(/undefined|NaN|\[object|\[\[|\*\*/);
    for (const m of html.matchAll(/<(h\d|dt|th)\b[^>]*>(.*?)<\/\1>/g)) expect(text(m[2]), m[0]).not.toBe('');
    expect(html).not.toMatch(/<(section|dl|ul|ol|tbody|tr)[^>]*><\/\1>/);
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    for (const tag of ['div', 'table', 'tr', 'td', 'th', 'section', 'nav', 'button', 'a', 'span']) expect(html.match(new RegExp(`<${tag}[ >]`, 'g'))?.length ?? 0, tag).toBe(html.match(new RegExp(`</${tag}>`, 'g'))?.length ?? 0);
  });
  it.each(PAGES)('%s: a card with its title and a sentence, nothing to press', (_id, p) => {
    const html = previewHtml(p);
    expect(html).toContain(text(p.entry.title).replace(/'/g, '&#39;'));
    expect(html).not.toMatch(/<a |<button|undefined|\[\[|\*\*/);
    expect((html.match(/<dt>/g) ?? []).length).toBeLessThanOrEqual(3);
  });
  it('is written in a few milliseconds', () => {
    pageHtml(FIXTURES['beast.wolf']);
    const t = performance.now();
    for (let i = 0; i < 20; i++) pageHtml(FIXTURES['beast.wolf']);
    expect((performance.now() - t) / 20).toBeLessThan(5);
  });
});

describe('a number that is not to be taken at its face', () => {
  const marked = table({
    cols: [{ key: 'name', title: 'Thing' }, { key: 'n', title: 'Profit', num: true }],
    rows: [{ id: 'a', cells: ['A', 90], short: ['n'] }, { id: 'b', cells: ['B', 5] }, { id: 'c', cells: ['C', null] }, { id: 'd', cells: ['D', 50], old: ['n'] }, { id: 'e', cells: ['E', -3] }, { id: 'f', cells: ['F', 70], short: ['n'], old: ['n'] }],
  });
  it('never stands above one that is, whichever way the list goes', () => {
    expect(names(marked, '-n')).toBe('beafdc');
    expect(names(marked, 'n')).toBe('ebdfac');
    expect(names(marked, 'name')).toBe('abcdef');
  });
  it('has its word beside it and a line under the table, each only when it is there', () => {
    const html = tableHtml(marked);
    expect(html).toContain('<small class="wp-old">short, old</small>');
    for (const line of [NOTES.short, NOTES.old]) expect(html).toContain(line);
    expect(tableHtml(table())).not.toContain(NOTES.short);
  });
});

describe('text', () => {
  it('is escaped wherever it comes from', () => {
    const evil = '<img src=x onerror="a()">', ref = { id: `item.${evil}`, text: evil, row: evil, chip: evil };
    const t = table({ note: evil, rows: [{ id: evil, cells: [ref, evil] }, { cells: [evil, 1] }], cols: [{ key: evil, title: evil }, { key: 'n', title: evil }] });
    const wolf = FIXTURES['beast.wolf'];
    const p: Page = {
      ...wolf, entry: { ...wolf.entry, title: evil, under: evil }, crumbs: [ref], lead: `${evil} **${evil}** [[${evil}|${evil}]]`, desc: evil, stub: evil,
      facts: [{ label: evil, value: evil }, { label: '', value: { act: 'mark', arg: evil, text: evil } }],
      sections: [{ id: evil, title: evil, text: evil, stub: evil, table: t, boxes: [{ id: evil, title: evil, facts: [{ label: evil, value: [ref] }] }] }],
      nav: [{ title: evil, rows: [{ label: evil, refs: [ref] }] }], see: [ref], cats: [ref],
    };
    const l = FIXTURE_LISTS['list.food'];
    for (const html of [pageHtml(p, { words: { look: evil } }), previewHtml(p), pageHtml({ ...l, table: t, lead: evil, chips: [{ id: 'x', name: evil, n: 1 }] })]) expect(html).not.toContain('<img src=x');
  });
  it('knows bold and links, and prints a name without a page as it is', () => {
    expect(lineHtml('**Wolf** eats [[item.meat|meat]].')).toBe('<b>Wolf</b> eats <a class="wp-a" role="link" tabindex="0" data-go="item.meat">meat</a>.');
    expect(cellHtml({ id: '', text: 'Thorn' })).toBe('Thorn');
    expect(cellHtml({ id: 'list.food#can', text: 'Food' })).toContain('data-go="list.food" data-chip="can"');
    expect(cellHtml({ id: 'beast.wolf', text: 'Wolf' }, { here: 'beast.wolf' })).not.toContain('data-go');
    expect(firstSentence('**Ash** is a [[item.x|log]]. It burns.')).toBe('Ash is a log.');
  });
  it('writes numbers so that they stand under each other', () => {
    expect([numHtml(1234), numHtml(12, 1), numHtml(3.46, 1), numHtml(0)]).toEqual(['1,234', '12.0', '3.5', '0']);
    expect(cellHtml(null)).toMatch(new RegExp(`aria-label="${EMPTY.cell}"`, 'i'));
  });
});

describe('sorting', () => {
  it('reads the numbers people write', () => {
    expect(['131 of 312', '3 times', 'Smithing 12', '2.1 s', '1,234', 'once', 'twice', 'about 1 in 4', 'before you counted'].map(numberIn)).toEqual([131, 3, 12, 2.1, 1234, 1, 2, 0.25, null]);
  });
  it('keeps what is not noted last, both ways', () => {
    const t = table();
    expect([names(t, 'n'), names(t, '-n'), names(t, 'name'), names(t, '-name')]).toEqual(['acb', 'cab', 'cab', 'bac']);
    expect(names(t, 'nothing')).toBe('abc');
  });
  it('keeps the order of equals and leaves the rows it was given alone', () => {
    const t = table({ rows: ['a', 'b', 'c'].map((id) => ({ id, cells: [id, 1] })) });
    expect([names(t, 'n'), names(t, '-n')]).toEqual(['abc', 'abc']);
    expect(t.rows.map((r) => r.id).join('')).toBe('abc');
  });
  it('a second click turns it round; numbers begin from the most', () => {
    const t = table();
    expect(nextSort(t, undefined, 'n')).toBe('-n');
    expect(nextSort(t, '-n', 'n')).toBe('n');
    expect(nextSort(t, 'n', 'name')).toBe('name');
    expect(nextSort(t, 'name', 'name')).toBe('-name');
  });
  it('claims no order the rows do not have', () => {
    expect(sortAtFirst(table())).toBe('');
    const t = table({ sort: 'n', rows: [{ id: 'g', cells: ['z', 1], gilt: true }, { id: 'a', cells: ['a', 9] }, { id: 'b', cells: ['b', 2] }] });
    expect(sortAtFirst(t)).toBe('-n');
    expect(order(tableHtml(t))).toBe('gab');
    expect(order(tableHtml(t, { sort: 'n' }))).toBe('gba');
  });
});

describe('a table', () => {
  it('has headings a reader hears: scope, and aria-sort on those that sort', () => {
    const rows = Array.from({ length: SORTS_FROM }, (_, i) => ({ id: `r${i}`, cells: [`r${i}`, i] }));
    const html = tableHtml(table({ rows }), { sort: '-n' });
    expect(html.match(/<th scope="col"/g)).toHaveLength(2);
    expect(html.match(/<th scope="row"/g)).toHaveLength(SORTS_FROM);
    expect(html).toContain('aria-sort="descending"');
    expect(html).toContain('aria-sort="none"');
    expect(html).toContain('data-sort="t" data-key="n"');
    expect(tableHtml(table({ rows, sort: undefined }))).not.toMatch(/aria-sort|<button/);
    // (a short one is read at a glance: nothing to press)
    expect(tableHtml(table({ rows: rows.slice(1) }), { sort: '-n' })).not.toMatch(/aria-sort|<button/);
  });
  it('offers every column to sort by where some of them do not fit, with the one in use picked', () => {
    const cols = [{ key: 'name', title: 'Name' }, { key: 'n', title: 'Number', num: true, p: 3 as const }];
    const lines = Array.from({ length: SORTS_FROM }, (_, i) => ({ id: `r${i}`, cells: [`Row ${i}`, i] }));
    const html = tableHtml(table({ cols, rows: lines }), { sort: '-n' });
    expect(html).toMatch(/<div class="wp-by p3">/);
    expect(html.match(/<option value="[^"]+"/g)).toHaveLength(2);
    expect(html).toMatch(/<option value="n" selected>/);
    expect(html).toMatch(/class="wp-turn"[^>]*data-key="n"/);
    // (all of them fit at every width: the headings do)
    expect(tableHtml(table({ cols: cols.map((c) => ({ ...c, p: 1 as const })), rows: lines }), { sort: '-n' })).not.toContain('wp-by');
  });
  it('keeps a note on one column with that column', () => {
    const rate = (rows: Table['rows'], p?: 2) => tableHtml(table({ cols: [{ key: 'n', title: 'Name' }, { key: 'r', title: 'Rate', num: true, ...(p && { p }) }], rows, note: 'Rate: at your level.' }));
    expect(rate([{ cells: ['A', 3] }])).toContain('Rate: at your level.');
    expect(rate([{ cells: ['A', 3] }], 2)).toContain('<span class="p2">Rate: at your level.</span>');
    expect(rate([{ cells: ['A', null] }])).not.toContain('Rate: at your level.');
  });

  it('explains its dashes in one line, unless its note does', () => {
    // (which column, and what it means there)
    const cols = table().cols;
    const told = tableHtml(table({ cols: cols.map((c) => ({ ...c, none: 'none came to you' })) }));
    expect(told).toContain('A dash under ');
    expect(told).toContain('none came to you.');
    expect(tableHtml(table({ rows: table().rows.slice(0, 1) }))).not.toContain('A dash under');
    const own = tableHtml(table({ note: 'A dash is a day off.' }));
    expect(own).toContain('A dash is a day off.');
    expect(own).not.toContain('A dash under');
  });
  it('folds behind its first rows without a count, and opens where a link led', () => {
    const t = table({ first: 10, rows: Array.from({ length: 30 }, (_, i) => ({ id: `r${i}`, cells: [`r${i}`, i] })) });
    const rows = (html: string) => html.match(/<tr[^>]*data-id/g)!.length;
    expect(rows(tableHtml(t))).toBe(10);
    expect(text(tableHtml(t)).endsWith(SITE.showAll)).toBe(true);
    expect(rows(tableHtml(t, { whole: true }))).toBe(30);
    expect(tableHtml(t, { whole: true })).toContain(SITE.showLess);
    expect(rows(tableHtml(t, { at: 'r3' }))).toBe(10);
    expect(tableHtml(t, { at: 'r20' })).toContain('class="at" data-id="r20"');
    // one row more is shown, not folded
    expect(tableHtml({ ...t, rows: t.rows.slice(0, 11) })).not.toContain('data-whole');
  });
  it('folds what lies behind the reader, unless a link led there', () => {
    const t = table({ behind: 6, rows: Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, cells: [`r${i}`, i] })) });
    const rows = (html: string) => html.match(/<tr[^>]*data-id/g)!.length;
    expect(rows(tableHtml(t))).toBe(6);
    expect(tableHtml(t)).toContain(SITE.showBehind(6));
    expect(rows(tableHtml(t, { whole: true }))).toBe(12);
    expect(rows(tableHtml(t, { at: 'r2' }))).toBe(12);
    expect(rows(tableHtml(t, { at: 'r8' }))).toBe(6);
  });
  it('drops a heading over nothing, and itself when it has no row', () => {
    const t = table({ rows: [{ cells: ['a', null] }, { cells: ['b', null] }] });
    expect(tableHtml(t)).not.toContain('Came');
    expect(tableHtml(t)).not.toContain('A dash under');
    expect(tableHtml(table({ rows: [] }))).toBe('');
  });
  it('marks named finds, and the reader’s level only while the rows go by level', () => {
    const t: Table = { id: 'l', sort: 'level', cols: [{ key: 'level', title: 'Level', num: true }, { key: 'what', title: 'Opens' }], rows: [{ cells: [1, 'a'] }, { id: 'you', lit: true, cells: [12, 'You are here'] }, { cells: [20, 'b'], gilt: true }] };
    expect(tableHtml(t)).toMatch(/<tr class="wp-lit" data-id="you"><td class="num p1">12<\/td><td colspan="1"><span>You are here/);
    expect(tableHtml(t)).toContain('<tr class="gilt">');
    expect(tableHtml(t, { sort: '-level' })).not.toContain('You are here');
  });
  it('keeps the rows of a chip', () => {
    const t = table({ rows: table().rows.map((r, i) => ({ ...r, tags: i ? ['x'] : [] })) });
    expect(order(tableHtml(t, { chip: 'x' }))).toBe('bc');
    expect(tableHtml(t, { chip: 'y' })).toBe('');
  });
  it('has the button that marks the map', () => {
    expect(cellHtml({ act: 'way', arg: 'forge', text: 'Show me the way' })).toBe('<button type="button" class="small wp-act" data-act="way" data-arg="forge">Show me the way</button>');
  });
});

describe('a page', () => {
  const wolf = FIXTURES['beast.wolf'];
  it('has contents from three sections up; folded they are a line of links still', () => {
    expect(pageHtml(wolf)).toContain('data-fold="toc" aria-expanded="true"');
    for (const o of [{ low: true }, { phone: true }]) expect(pageHtml(wolf, o)).toContain('class="wp-toc folded"');
    expect(pageHtml(wolf, { low: true, folds: { toc: true } })).toContain('data-fold="toc" aria-expanded="true"');
    expect(pageHtml({ ...wolf, sections: wolf.sections.filter((s) => s.table).slice(0, 2) })).not.toContain('wp-toc');
  });
  it('leaves out a section that waits for its words, and says when they will not come', () => {
    const p: Page = { ...wolf, sections: [{ id: 'told', title: 'What is told', words: 'tale' }] };
    expect(pageHtml(p)).not.toContain('What is told');
    expect(pageHtml(p, { words: { tale: 'Old Pell says so.' } })).toMatch(/What is told<\/h3><p>Old Pell/);
    expect(pageHtml(p, { failed: true })).toContain(NO_WORDS);
  });
  it('has its navboxes folded on a phone, and never links itself', () => {
    expect(pageHtml(wolf, { phone: true })).not.toContain('wp-nr');
    const foot = pageHtml(wolf).split('wp-foot')[1];
    expect(foot).toContain('aria-current="page"');
    expect(foot).not.toContain('data-go="beast.wolf"');
  });
});

describe('pictures', () => {
  it('icons need no page to draw on; a sprite gives nothing without one', () => {
    expect(iconHtml('item.bar_copper')).toContain('wp-i');
    expect(iconHtml('beast.wolf')).toBe('');
    expect(pictureHtml({ kind: 'item', key: 'bar_copper' })).toContain('wp-thing');
    expect(pictureHtml({ kind: 'none', key: '' })).toBe('');
    expect(iconHtml('item.<b>')).toBe('');
  });
});

it('page.css keeps to the tokens', () => {
  const css = readFileSync('src/ui/wiki/page.css', 'utf8');
  expect(css.match(/#[0-9a-f]{3,8}\b(?=[;\s,)])|rgba?\(|font-family|font-size:\s*\d/g)).toBeNull();
});

it('keeps a figure and its unit on one line', () => {
  expect(cellHtml('1.6 s')).toBe('1.6\u00a0s');
  expect(cellHtml('4 min a batch')).toBe('4\u00a0min a batch');
  expect(cellHtml('12 of 27 sheets')).toBe('12 of 27 sheets');
});
