// The lists of goods and of gear (docs/design/wiki2.md §2.5): one table each, with its chips.
import { describe, expect, it } from 'vitest';
import { BASE } from '../src/data/items';
import { RECIPES } from '../src/data/recipes';
import type { Game } from '../src/game/game';
import { addMat } from '../src/game/inventory';
import { MADE, recipeState } from '../src/game/recipebook';
import { noteGot } from '../src/game/spoils';
import { gearList, known, takenDoor, type Known } from '../src/game/wikiknown';
import { listPage } from '../src/game/wikilists';
import { figures } from '../src/game/wikirows';
import type { ListPage, Row } from '../src/game/wikitypes';
import { FIXTURE_LISTS } from './fixtures/wikipages';
import { CI_SLACK } from './fixtures/slack';
import { asPage, faultsOf, field, inRealm, levels, strangersIn, veteran } from './fixtures/wikifield';

const GOODS = ['list.goods', 'list.materials', 'list.finds'];
const DISHES = ['list.food', 'list.draughts'];
const GEAR = ['list.gear.weapon', 'list.gear.offhand', 'list.gear.armour', 'list.gear.jewel'];
const MINE = [...GOODS, ...DISHES, ...GEAR];

const list = (g: Game, id: string): ListPage => listPage(g, id)!;
const row = (l: ListPage, id: string): Row | undefined => l.table.rows.find((r) => r.id === id);
const cell = (l: ListPage, id: string, key: string) => row(l, id)!.cells[l.table.cols.findIndex((c) => c.key === key)];
const tagged = (l: ListPage, tag: string): string[] => l.table.rows.filter((r) => r.tags?.includes(tag)).map((r) => r.id!);
const mine = (k: Known): string[] => k.lists.map((e) => e.id).filter((id) => MINE.includes(id));
const strip = (g: Game): Game => (g.p.inv.fill(null), g.p.stash.fill(null), g);
const median = (ms: number[]): number => ms.sort((a, b) => a - b)[ms.length >> 1];
const timed = (run: () => void): number => {
  const at = performance.now();
  run();
  return performance.now() - at;
};

/** Every list of mine that has a page, without a fault and without a stranger's name. */
function sound(g: Game): number {
  const k = known(g);
  for (const id of mine(k)) {
    const l = listPage(g, id, k)!;
    const p = asPage(l);
    expect(faultsOf(k, p), id).toEqual([]);
    expect(strangersIn(g, k, p), id).toEqual([]);
    expect(l.table.rows.length, id).toBeGreaterThan(0);
    for (const c of l.chips) expect(c.n, `${id} ${c.id}`).toBe(tagged(l, c.id).length);
    for (const c of l.chips) expect(c.n, `${id} ${c.id}`).toBeGreaterThan(0);
  }
  return mine(k).length;
}

describe('every list of goods and gear', () => {
  const cases: [string, () => Game][] = [
    ['a new character', () => field()],
    ['a new character in the realm', () => inRealm(field())],
    ['one of level 45 with no record', () => strip(levels(field(), 45))],
    ['one of level 45 with 30 kills a kind', () => veteran()],
    ['the same in the realm', () => inRealm(veteran())],
  ];
  for (const [who, make] of cases) {
    it(`has a page without a fault and without a stranger's name (${who})`, () => {
      expect(sound(make())).toBeGreaterThanOrEqual(8);
    });
  }
  it('stands without a record and without a market, as in a realm page that has just opened', () => {
    const g = inRealm(field());
    for (const f of ['spoils', 'felled', 'got', 'beasts', 'beastSeen', 'lore'] as const) delete (g.p as unknown as Record<string, unknown>)[f];
    g.s.market.history = {};
    g.s.market.orders = [];
    sound(g);
    const l = list(g, 'list.goods');
    expect(cell(l, 'item.bar_copper', 'price')).toBeNull();
    expect(cell(l, 'item.bar_copper', 'had')).toBeNull();
  });
  it('is there for a known one alone', () => {
    const g = field();
    expect(listPage(g, 'list.nothing')).toBeNull();
    expect(listPage(g, 'list.finds')).toBeNull();
    expect(listPage(g, 'item.bar_copper')).toBeNull();
  });
  it('is built in under 5 ms at level 45, all goods in under 15 ms', () => {
    const g = veteran();
    for (const id of MADE.keys()) noteGot(g, id, 3);
    const k = known(g);
    const each = mine(k).map((id) => median([1, 2, 3, 4, 5].map(() => timed(() => listPage(g, id, k)))));
    expect(median(each)).toBeLessThan(5 * CI_SLACK);
    expect(list(g, 'list.goods').table.rows.length).toBeGreaterThan(150);
    expect(median(Array.from({ length: 15 }, () => timed(() => listPage(g, 'list.goods', k))))).toBeLessThan(15 * CI_SLACK);
  });
  it('has the columns of the fixtures', () => {
    const g = veteran();
    for (const id of ['list.food', 'list.gear.weapon']) {
      const made = list(g, id), fixture = FIXTURE_LISTS[id];
      const shape = (l: ListPage) => l.table.cols.map((c) => [c.key, !!c.num, c.p ?? 1]);
      expect(shape(made), id).toEqual(shape(fixture));
      expect([made.table.id, made.table.sort]).toEqual([fixture.table.id, fixture.table.sort]);
      expect(made.crumbs.map((r) => r.id)).toEqual(fixture.crumbs.map((r) => r.id));
      expect(made.picture).toEqual(fixture.picture);
    }
  });
});

describe('the lists of goods', () => {
  it('hold no good that a recipe alone names', () => {
    for (const g of [field(), strip(levels(field(), 45))]) {
      const k = known(g);
      const named = [...k.entries.values()].filter((e) => e.door === 'named');
      expect(named.length).toBeGreaterThan(0);
      expect(named.every((e) => takenDoor(e.key) === 'named')).toBe(true);
      for (const id of mine(k)) for (const r of listPage(g, id, k)!.table.rows) expect(named.map((e) => e.id), id).not.toContain(r.id);
    }
  });
  it('have food and draughts among all goods too', () => {
    const g = veteran();
    const all = list(g, 'list.goods').table.rows.map((r) => r.id);
    for (const id of DISHES) for (const r of list(g, id).table.rows) expect(all).toContain(r.id);
    for (const id of ['list.materials', 'list.goods']) expect(list(g, id).table.rows.length).toBeGreaterThan(0);
  });
  it('stand by kind, with a chip for each of the groups in the Trading Post’s order', () => {
    const l = list(field(), 'list.goods');
    const kinds = l.table.rows.map((r) => r.cells[1] as string);
    expect(kinds).toEqual([...kinds].sort((a, b) => a.localeCompare(b, 'en')));
    expect(l.chips.reduce((n, c) => n + c.n, 0)).toBe(l.table.rows.length);
    expect(l.chips.map((c) => c.id).indexOf('Logs')).toBeLessThan(l.chips.map((c) => c.id).indexOf('Bars'));
    expect(row(l, 'item.bar_copper')!.tags).toEqual(['Bars']);
  });
  it('say where a good comes from, what takes it and how many came to you', () => {
    const g = strip(field());
    const before = list(g, 'list.goods');
    expect(cell(before, 'item.ore_copper', 'from')).toMatchObject({ id: 'res.rock_copper' });
    expect(cell(before, 'item.ore_copper', 'uses')).toBeGreaterThan(0);
    expect(cell(before, 'item.ore_copper', 'had')).toBeNull();
    noteGot(g, 'ore_copper', 7);
    expect(cell(list(g, 'list.goods'), 'item.ore_copper', 'had')).toBe(7);
    noteGot(g, 'ore_copper', 43);
    expect(cell(list(g, 'list.goods'), 'item.ore_copper', 'had')).toBe('50 or more');
  });
});

describe('food and draughts', () => {
  it('go by what they heal, and by the level that makes them', () => {
    const g = veteran();
    const heals = list(g, 'list.food').table.rows.map((r) => r.cells[1] as number);
    expect(heals).toEqual([...heals].sort((a, b) => b - a));
    const levels = list(g, 'list.draughts').table.rows.map((r) => (r.cells[3] as number | null) ?? Infinity);
    expect(levels).toEqual([...levels].sort((a, b) => a - b));
    for (const r of list(g, 'list.draughts').table.rows) expect(r.cells[1], r.id).toBeTruthy();
  });
  it('tag what can be made now, and nothing else', () => {
    for (const g of [field(), veteran()]) {
      for (const id of DISHES) {
        const l = list(g, id);
        for (const r of l.table.rows) {
          const open = (MADE.get(r.id!.slice('item.'.length)) ?? []).some((x) => recipeState(g, x) === 'open');
          expect(tagged(l, 'can').includes(r.id!), r.id).toBe(open);
        }
      }
    }
    expect(tagged(list(field(), 'list.food'), 'can')).toContain('item.food_minnow');
  });
  it('tag what is carried', () => {
    const g = strip(field());
    expect(list(g, 'list.food').chips.map((c) => c.id)).not.toContain('carried');
    expect(row(list(g, 'list.food'), 'item.food_trout')!.tags).toBeUndefined();
    addMat(g.p.inv, 'food_trout', 2);
    const l = list(g, 'list.food');
    expect(tagged(l, 'carried')).toEqual(['item.food_trout']);
    expect(l.chips.find((c) => c.id === 'carried')!.n).toBe(1);
  });
});

describe('the gear lists', () => {
  it('hold no hidden recipe, and every one in sight', () => {
    for (const g of [field(), veteran()]) {
      for (const id of GEAR) {
        const rows = list(g, id).table.rows.map((r) => r.id!);
        const seen = RECIPES.filter((r) => r.outGear && gearList(BASE[r.outGear.base].slot) === id && recipeState(g, r) !== 'hidden').map((r) => r.id);
        expect([...rows].sort(), id).toEqual([...seen].sort());
        expect(tagged(list(g, id), 'can').sort(), id).toEqual(seen.filter((x) => recipeState(g, RECIPES.find((r) => r.id === x)!) === 'open').sort());
      }
    }
  });
  it('give the figures of a Common piece made at your level, a blank for none', () => {
    const g = field();
    const l = list(g, 'list.gear.weapon');
    const r = RECIPES.find((x) => x.id === 'smith_sword_1')!;
    const f = figures(g, r);
    expect(cell(l, r.id, 'level')).toBe(r.level);
    expect(cell(l, r.id, 'dmg')).toBe(f.dmg);
    expect(cell(l, r.id, 'hp')).toBe(f.hp || '');
    expect(cell(l, r.id, 'name')).toMatchObject({ id: 'gear.sword', row: r.id });
    const levels = l.table.rows.map((x) => x.cells[2] as number);
    expect(levels).toEqual([...levels].sort((a, b) => a - b));
  });
  it('chip the slots only where there are two or more', () => {
    const g = veteran();
    expect(list(g, 'list.gear.weapon').chips.map((c) => c.id)).toEqual(['can']);
    expect(list(g, 'list.gear.armour').chips.map((c) => c.id)).toEqual(['head', 'chest', 'legs', 'hands', 'feet', 'can']);
    expect(list(g, 'list.gear.jewel').chips.map((c) => c.id)).toEqual(['ring', 'amulet', 'can']);
    for (const r of list(g, 'list.gear.armour').table.rows) expect(r.tags![0], r.id).toBe(BASE[RECIPES.find((x) => x.id === r.id)!.outGear!.base].slot);
    expect(list(g, 'list.gear.jewel').table.cols.map((c) => c.key)).toEqual(['name', 'slot', 'level', 'at', 'hp']);
  });
});
