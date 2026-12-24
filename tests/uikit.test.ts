// The interface kit (docs/design/look2-ui.md): its html, the keyboard in a grid, what a tooltip may tell, and its worked
// example, the crafting stations' list. The look is checked by eye: npm run shot -- --views kit
import { describe, expect, it } from 'vitest';
import { ITEMS } from '../src/data/itembook';
import { MAT } from '../src/data/items';
import { PLAYER_RECIPES, type StationId } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { filterHtml, focusKey, found, gearCell, goodCell, gridStep, headHtml, needsHtml, rowHtml, tipHtml } from '../src/ui/kit/kit';
import { askedLine, linksHtml, linksOf, madeAt, recipeState } from '../src/ui/kit/links';
import { sheetHtml } from '../src/ui/kit/sheet';
import { recipeMakes } from '../src/ui/text';
import { ensureNeeds, type Need } from '../src/game/needs';
import { needsBoardHtml, readyNeeds } from '../src/ui/needsboard';
import { craftChoices, craftKind, craftRows, craftShown } from '../src/ui/panels/crafting';

const fresh = () => new Game(newGame('Kit', 5));
const css = import.meta.glob(['../src/ui/panels/*.css'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('the kit', () => {
  it('a cell says its count, its tier and, when it can be pressed, its name', () => {
    const c = goodCell('ore_copper', 1284, { tip: 't1', data: { i: 3 }, press: true });
    for (const part of ['data-i="3"', 'data-tip="t1"', 'role="button"', 'aria-label="Copper Ore, 1284"', '<span class="q">', '<span class="tier">1</span>']) expect(c).toContain(part);
    expect(goodCell('ore_copper')).not.toContain('role=');
    expect(goodCell('ore_copper')).not.toContain('class="q"');
  });
  it('gear wears its rarity, and a name cannot break out of its label', () => {
    const it0 = { base: 'sword', name: 'A "B" <i>', ilvl: 9, rarity: 3, affixes: [] } as never;
    expect(gearCell(it0, { press: true })).toContain('class="cell r3"');
    expect(gearCell(it0, { press: true })).not.toContain('<i>');
  });
  it('what is short is marked, what is there is ticked, what lies in the Vault is told', () => {
    const h = needsHtml([{ id: 'bar_copper', need: 2, have: 12, vault: 5 }, { id: 'hide', need: 4, have: 1 }]);
    expect(h).toMatch(/k-chip ok[^]*12\/2[^]*5 in vault[^]*k-chip no[^]*1\/4/);
  });
  it('a row: a plate for an icon, none for a cell; no empty tooltip', () => {
    expect(rowHtml({ pic: '📜', name: 'x' })).toContain('<span class="ic">📜</span>');
    expect(rowHtml({ pic: goodCell('hide'), name: 'x' })).not.toContain('class="ic"');
    expect(rowHtml({ pic: '📜', name: 'x' })).not.toContain('data-tip');
    expect(tipHtml({ cell: '', name: 'x', color: '#fff', sub: '', parts: ['', 'a', ' ', 'b'] }).match(/k-part/g)).toHaveLength(1);
  });
  it('a row that can be pressed takes the focus, the others do not', () => {
    expect(rowHtml({ pic: '📜', name: 'x', press: true, data: { mat: 'hide' } })).toContain('role="button" tabindex="0" data-mat="hide"');
    expect(rowHtml({ pic: '📜', name: 'x' })).not.toContain('tabindex');
  });
  it('the header keeps its bar between nothing and full', () => {
    expect(headHtml({ title: 'x', pct: 1.4 })).toContain('width:100%');
    expect(headHtml({ title: 'x' })).not.toContain('k-prog');
  });
  it('the choices say which one is on', () => {
    const h = filterHtml('ck', [{ id: '', name: 'All', n: 4 }, { id: 'a', name: 'Arms' }], 'a');
    expect(h.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(h).toContain('data-ck="a" class="on"');
  });
  it('a search finds words in any order', () => {
    expect(found('Copper Sword', 'sw cop')).toBe(true);
    expect(found('Copper Sword', '')).toBe(true);
    expect(found('Copper Sword', 'iron')).toBe(false);
  });
  it('arrows stay on the grid', () => {
    expect([gridStep('ArrowRight', 7, 11, 8), gridStep('ArrowDown', 2, 11, 8), gridStep('ArrowDown', 5, 11, 8), gridStep('ArrowUp', 5, 11, 8), gridStep('End', 0, 11, 8)]).toEqual([8, 10, 5, 5, 10]);
    expect(gridStep('b', 0, 11, 8)).toBeUndefined();
  });
  it('a control is found again by its data, never by its tooltip', () => {
    const el = { tagName: 'BUTTON', id: '', attributes: [{ name: 'class', value: 'on' }, { name: 'data-c', value: 'a"b' }, { name: 'data-tip', value: 't9' }] };
    expect(focusKey(el)).toBe('button[data-c="a\\"b"]');
    expect(focusKey({ tagName: 'DIV', attributes: [] })).toBe('');
    // ("All (36)" is "All (35)" by the next redraw)
    const make = (n: string) => ({ tagName: 'BUTTON', attributes: [{ name: 'data-c', value: 'smelt' }, { name: 'data-n', value: n }] });
    expect(focusKey(make('36'))).toBe(focusKey(make('35')));
    expect(focusKey({ tagName: 'I', attributes: [{ name: 'data-n', value: '3' }] })).toBe('i[data-n="3"]');
  });
  it('the sheet draws', () => expect(sheetHtml().length).toBeGreaterThan(4000));
  it("a panel's css is layout: no colour, face or size of its own", () => {
    expect(Object.keys(css).length).toBeGreaterThan(0);
    for (const [file, text] of Object.entries(css)) {
      expect(text.length, file).toBeGreaterThan(50);
      expect(text.replace(/\/\*[^]*?\*\//g, '').match(/#[0-9a-f]{3,8}\b(?=[;\s,)])|rgba?\(|font-family|font-size:\s*\d/gi), file).toBeNull();
    }
  });
});

describe('where a good comes from and what it is for', () => {
  it('a recipe is named once it is on its list, not before', () => {
    const g = fresh();
    const far = PLAYER_RECIPES.filter((r) => r.level > 20);
    for (const r of far) expect(recipeState(g, r)).toBe('hidden');
    const bar = linksOf(g, 'bar_copper');
    expect(bar.made.map((r) => r.id)).toEqual(PLAYER_RECIPES.filter((r) => r.outMat?.id === 'bar_copper' && recipeState(g, r) !== 'hidden').map((r) => r.id));
    expect(linksHtml(bar)).toContain('Made at the Forge:');
    expect(linksHtml(bar)).toContain('Used for:');
    expect(linksOf(g, 'bar_star')).toEqual({ beasts: [], made: [], uses: [] });
  });
  const text = (html: string) => html.replace(/<\/div>/g, '\n').replace(/<[^>]+>/g, '').split('\n').filter(Boolean);
  const locket = PLAYER_RECIPES.find((r) => recipeMakes(r) === 'Green Eye Locket')!;
  it('a product stands with its station and level', () => {
    expect(madeAt(locket)).toBe('Green Eye Locket (Trophy Lodge, Talismanry 13)');
    expect(text(linksHtml({ made: [], uses: [locket] }))).toEqual(['Used for:Green Eye Locket (Trophy Lodge, Talismanry 13)']);
    for (const r of PLAYER_RECIPES) expect(madeAt(r), r.id).toMatch(/^[^_]+ \([A-Z][^()]+, [A-Z][a-z]+ \d+\)$/);
  });
  it('a long list is cut, never for one product; a thing made in two ways has one line, the nearest', () => {
    const uses = [...new Map(PLAYER_RECIPES.map((r) => [recipeMakes(r), r])).values()];
    expect(text(linksHtml({ made: [], uses: uses.slice(0, 4) }))).toHaveLength(4);
    const cut = text(linksHtml({ made: [], uses: uses.slice(0, 6) }));
    expect(cut).toHaveLength(4);
    expect(cut[3]).toBe('and 3 more');
    const again = { ...locket, level: 40 };
    expect(text(linksHtml({ made: [], uses: [locket, uses[0], again] }))).toEqual([`Used for:${madeAt(locket)}`, madeAt(uses[0])]);
  });
  it('a good the board may ask for says so, and neither who asks nor where it comes from', () => {
    const asked = ITEMS.filter((e) => e.ask);
    expect(asked.length).toBeGreaterThan(0);
    for (const e of asked) expect(text(askedLine(e.id))).toEqual(['Sometimes asked for on the Contract Board']);
    expect(askedLine('bar_copper')).toBe('');
    expect(askedLine('no_such_good')).toBe('');
  });
});

describe('the crafting list', () => {
  const at = (lvl: number) => {
    const g = fresh();
    for (const k of Object.keys(g.p.xp)) g.p.xp[k as keyof typeof g.p.xp] = xpForLevel(lvl);
    return g;
  };
  it('every recipe has a group with a name', () => {
    for (const r of PLAYER_RECIPES) expect(craftKind(r), r.id).not.toBe('Other goods');
  });
  it('groups stand whole, each from its lowest level up; the choices count them', () => {
    const g = at(48);
    for (const st of ['forge', 'hearth', 'workbench', 'alembic', 'lodge', 'tannery', 'yard'] as StationId[]) {
      const rows = craftRows(g, st);
      const kinds = rows.map((x) => x.kind).filter((k, i, a) => k !== a[i - 1]);
      expect(new Set(kinds).size, st).toBe(kinds.length);
      rows.forEach((x, i) => i && rows[i - 1].kind === x.kind && expect(x.r.level).toBeGreaterThanOrEqual(rows[i - 1].r.level));
      expect(craftChoices(rows)[0].n).toBe(rows.length);
    }
  });
  it('"Ready" is what can be made now; a search looks at what goes in too', () => {
    const g = fresh();
    expect(craftShown(craftRows(g, 'forge'), 'ready', '')).toEqual([]);
    g.giveMat('player', 'ore_copper', 6);
    const rows = craftRows(g, 'forge');
    expect(craftShown(rows, 'ready', '').map((x) => [x.name, x.max])).toEqual([['Copper Bar', 3]]);
    expect(craftShown(rows, '', 'rough hide').length).toBeGreaterThan(0);
    expect(craftShown(rows, '', 'rough hide').every((x) => x.r.inputs.some((i) => MAT[i.id].name === 'Rough Hide'))).toBe(true);
  });
});

describe("the Contract Board's needs", () => {
  it('one the player can fill stands with what is ready, and only there', () => {
    const g = fresh();
    const need = (id: number, mat: string): Need => ({ id, kind: 'supplies', by: 'x', name: 'Mirel', hub: 'town', mat, qty: 3, pay0: 20, postedAt: g.now, expiresAt: g.now + 900 });
    ensureNeeds(g.s).open = [need(901, 'hide'), need(902, 'ore_iron')];
    expect(readyNeeds(g)).toEqual([]);
    g.giveMat('player', 'hide', 3);
    expect(readyNeeds(g).join('')).toContain('data-nd="901"');
    const rest = needsBoardHtml(g, true);
    expect(rest).not.toContain('Rough Hide');
    expect(rest).toContain('0/3');
    expect(needsBoardHtml(g)).toContain('data-nd="901"');
  });
});
