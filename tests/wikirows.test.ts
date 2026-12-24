import { describe, expect, it } from 'vitest';
import { MONSTER } from '../src/data/monsters';
import { RECIPES, STATION_NAMES, type StationId } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { craftKind, recipesAt, recipeState } from '../src/game/recipebook';
import { known, visibleRows } from '../src/game/wikiknown';
import { beastRank, dashNote, figures, FOUND_COLS, knownLevel, leftBy, mainFigure, sureStat } from '../src/game/wikirows';
import type { Ref } from '../src/game/wikitypes';
import { fell, field, inRealm, levels, veteran } from './fixtures/wikifield';

// (what two kinds of page of the Marchbook share)

const BEAST = Object.values(MONSTER).find((d) => d.zone === 1 && !d.regional && !d.realm)!;

describe('what a beast has left', () => {
  it('is nothing before the first kill', () => {
    const g = field();
    expect(leftBy(g, known(g), BEAST.id, 'left')).toBeNull();
  });
  it('tells a count, and no odds, of a few kills', () => {
    const g = field();
    for (let i = 0; i < 5; i++) fell(g, BEAST);
    const l = leftBy(g, known(g), BEAST.id, 'left')!;
    expect(l.kills).toBe(5);
    expect(l.line).toContain('5');
    for (const r of l.table.rows) {
      expect(r.cells).toHaveLength(FOUND_COLS.length);
      expect(r.cells[1]).toMatch(/^(once|twice|\d+ times)$/);
      expect(r.cells[2]).toBeNull();
    }
    if (l.table.rows.length) expect(l.table.note).toBeTruthy();
  });
  it('tells how often, of many: goods by their pages, the most frequent first, never a percentage', () => {
    const g = veteran(60);
    const l = leftBy(g, known(g), BEAST.id, 'left')!;
    const goods = l.table.rows.filter((r) => !r.gilt);
    expect(goods.length).toBeGreaterThan(0);
    expect((goods[0].cells[0] as Ref).id).toMatch(/^item\./);
    expect(goods[0].cells[1]).toMatch(/^\d+ of \d+$/);
    expect(goods[0].cells[2]).toBeTruthy();
    const came = goods.map((r) => parseInt(String(r.cells[1]), 10)).filter((n) => n > 2);
    expect(came).toEqual([...came].sort((a, b) => b - a));
    expect(JSON.stringify(l)).not.toMatch(/\d%/);
    expect(l.table.rows.findIndex((r) => !r.gilt)).toBe(l.table.rows.filter((r) => r.gilt).length);
  });
});

describe('a beast\'s level', () => {
  it('is a dash until its ground is noted', () => {
    const g = field();
    expect(knownLevel(g, BEAST.id)).toBeNull();
    const v = veteran(60);
    expect(beastRank(v, BEAST.id)).toBeGreaterThanOrEqual(2);
    expect(knownLevel(v, BEAST.id)).toBeGreaterThan(0);
    expect(knownLevel(inRealm(v), BEAST.id)).toBeGreaterThan(0);
  });
});

describe('a bench', () => {
  const stations = Object.keys(STATION_NAMES) as StationId[];
  it('lists what is in sight, by level, each in a group', () => {
    const g = levels(field(), 45);
    for (const st of stations) {
      const rows = recipesAt(g, st);
      expect(rows.map((r) => r.level)).toEqual(rows.map((r) => r.level).sort((a, b) => a - b));
      for (const r of rows) {
        expect(recipeState(g, r)).not.toBe('hidden');
        expect(craftKind(r)).toBeTruthy();
      }
    }
  });
  it('leaves out a pack no bigger than the bags', () => {
    const g = levels(field(), 45);
    const packs = () => stations.flatMap((st) => recipesAt(g, st)).filter((r) => craftKind(r) === 'Packs');
    const before = packs().length;
    expect(before).toBeGreaterThan(0);
    while (g.p.inv.length < 200) g.p.inv.push(null);
    expect(packs()).toEqual([]);
  });
});

describe('the figures of a piece', () => {
  it('are those of a Common one, at the recipe\'s level until the player is past it', () => {
    const g = field();
    const swords = RECIPES.filter((r) => r.outGear?.base === 'sword').sort((a, b) => a.level - b.level);
    const f = swords.map((r) => figures(g, r));
    for (let i = 1; i < f.length; i++) expect(f[i].dmg).toBeGreaterThan(f[i - 1].dmg);
    expect(f[0].dmg).toBeGreaterThan(0);
    g.p.xp[swords[0].skill] = xpForLevel(swords[0].level + 10);
    expect(figures(g, swords[0]).ilvl).toBe(f[0].ilvl + 5);
    expect([mainFigure('sword'), mainFigure('cuirass'), mainFigure('ring')].slice(0, 2)).toEqual(['dmg', 'armor']);
  });
});

it('a named pattern says what it always carries, a plain piece nothing', () => {
  const named = visibleRows(levels(field(), 120)).filter((r) => r.outGear);
  const said = named.map(sureStat).filter((s): s is string => s !== null);
  expect(said.length).toBeGreaterThan(10);
  for (const s of said) expect(s).toMatch(/^[A-Z][A-Za-z ]+$/);
  expect(sureStat(RECIPES.find((r) => r.id === 'smith_sword_1')!)).toBeNull();
});

it('a dash has its line under the table, and no table without one has it', () => {
  expect(dashNote([{ cells: [1, null] }]).note).toBeTruthy();
  expect(dashNote([{ cells: [1, 2] }])).toEqual({});
});
