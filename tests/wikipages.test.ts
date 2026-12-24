import { describe, expect, it } from 'vitest';
import type { Cell, Ref } from '../src/game/wikitypes';
import { FIXTURE_KNOWN, FIXTURE_LISTS, FIXTURES } from './fixtures/wikipages';

/** The pages of the Marchbook, second edition (docs/design/wiki2.md §4). */

const isRef = (c: Cell): c is Ref => !!c && typeof c === 'object' && !Array.isArray(c) && 'id' in c;

describe('the fixture pages', () => {
  it('have a cell for every column, and sort by a column they have', () => {
    const tables = [...Object.values(FIXTURES).flatMap((p) => p.sections.flatMap((s) => (s.table ? [s.table] : []))), ...Object.values(FIXTURE_LISTS).map((l) => l.table)];
    expect(tables.length).toBeGreaterThan(20);
    for (const t of tables) {
      for (const r of t.rows) expect(r.cells.length, `${t.id}: ${r.id}`).toBe(t.cols.length);
      if (t.sort) expect(t.cols.map((c) => c.key), t.id).toContain(t.sort.replace('-', ''));
    }
  });
  it('keep what only a recipe names out of the lists', () => {
    expect(FIXTURE_KNOWN.entries.has('item.pt_boartusk')).toBe(true);
    expect(FIXTURE_KNOWN.listed.some((e) => e.door === 'named')).toBe(false);
    expect(FIXTURES['item.pt_boartusk'].entry.cats).toEqual([]);
  });
  it('name what the record holds without a page', () => {
    const cells = FIXTURES['beast.wolf'].sections[0].table!.rows.map((r) => r.cells[0]);
    expect(cells.some((c) => isRef(c) && c.id === '')).toBe(true);
  });
});

describe('page(g, id)', () => {
  it.todo('the page of a good');
  it.todo('the page of a beast');
  it.todo('the page of a great one');
  it.todo('the page of a resource');
  it.todo('the page of a gear base');
  it.todo('the page of a trade');
  it.todo('the page of a land and of a place');
});

describe('listPage(g, id)', () => {
  it.todo('beasts and great ones');
  it.todo('goods, food and draughts');
  it.todo('gear by slot');
  it.todo('resources of a trade');
  it.todo('what a station makes');
  it.todo('trades, lands and places');
});
