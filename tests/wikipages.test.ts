import { describe, expect, it } from 'vitest';
import type { Game } from '../src/game/game';
import { known } from '../src/game/wikiknown';
import { listPage } from '../src/game/wikilists';
import { page } from '../src/game/wikipages';
import type { Cell, Ref } from '../src/game/wikitypes';
import { field, inRealm, levels, veteran } from './fixtures/wikifield';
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

describe('every page and every list', () => {
  const cases: [string, () => Game][] = [
    ['a new character', () => field()],
    ['a new character in the realm', () => inRealm(field())],
    ['one of level 45 with no record', () => levels(field(), 45)],
    ['one of level 45 with 30 kills a kind', () => veteran()],
    ['the same in the realm', () => inRealm(veteran())],
  ];
  for (const [who, make] of cases) {
    it(`is built for what is known (${who})`, () => {
      const g = make();
      const k = known(g);
      expect(k.lists.length).toBeGreaterThan(3);
      const lists = new Set(k.lists.map((e) => e.id));
      for (const e of k.entries.values()) {
        if (lists.has(e.id)) continue;
        expect(page(g, e.id, k)?.entry.id, e.id).toBe(e.id);
      }
      for (const e of k.lists) {
        const l = listPage(g, e.id, k);
        expect(l?.entry.id, e.id).toBe(e.id);
        for (const r of l!.table.rows) expect(r.cells.length, `${e.id}: ${r.id}`).toBe(l!.table.cols.length);
      }
    });
  }
});
