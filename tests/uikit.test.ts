// The interface kit (docs/design/look2-ui.md): its html, the keyboard in a grid, what a tooltip may tell, and its worked
// example, the crafting stations' list. The look is checked by eye: npm run shot -- --views kit
import { describe, expect, it } from 'vitest';
import { ITEMS } from '../src/data/itembook';
import { MAT } from '../src/data/items';
import { PLAYER_RECIPES, type StationId } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { barHtml, filterHtml, focusKey, found, gearCell, goodCell, gridStep, headHtml, needsHtml, rowHtml, rowStep, tabsHtml, tipHtml } from '../src/ui/kit/kit';
import { MENUS } from '../src/ui/kit/menus';
import { askedLine, linksHtml, linksOf, madeAt, recipeState } from '../src/ui/kit/links';
import { sheetHtml } from '../src/ui/kit/sheet';
import { recipeMakes } from '../src/ui/text';
import { ensureNeeds, type Need } from '../src/game/needs';
import { needsBoardHtml, readyNeeds } from '../src/ui/needsboard';
import { craftChoices, craftKind, craftRows, craftShown } from '../src/ui/panels/crafting';

const fresh = () => new Game(newGame('Kit', 5));
const css = import.meta.glob(['../src/ui/panels/*.css'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
/** The other sheets, and the windows that write css or inline styles from their code. */
const sheets = import.meta.glob(['../src/ui/*.css', '../src/ui/wiki/*.css'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const code = import.meta.glob(['../src/main.ts', '../src/ui/*.ts', '../src/ui/panels/*.ts', '../src/ui/kit/*.ts'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const wiki = import.meta.glob(['../src/ui/wiki/*.ts'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('the kit', () => {
  it('a cell says its count and, when it can be pressed, its name', () => {
    const c = goodCell('ore_copper', 1284, { tip: 't1', data: { i: 3 }, press: true });
    for (const part of ['data-i="3"', 'data-tip="t1"', 'role="button"', 'aria-label="Copper Ore, 1284"', '<span class="q">']) expect(c).toContain(part);
    expect(c).not.toContain('class="tier"'); // (one figure a cell: The Cut, law 7)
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
  it('arrows go from a recipe to the next, over those that cannot be made, and come back to the same button', () => {
    const stops = [3, 1, 1, 3]; // (1, 5, All; two that lack something; 1, 5, All)
    expect(rowStep('ArrowDown', stops, 0, 2)).toEqual([1, 0, 2]);
    expect(rowStep('ArrowDown', stops, 1, 0, 2)).toEqual([2, 0, 2]);
    expect(rowStep('ArrowDown', stops, 2, 0, 2), 'All again').toEqual([3, 2, 2]);
    expect(rowStep('ArrowUp', stops, 3, 1, 2), 'the button stood on now is the one kept').toEqual([2, 0, 1]);
    expect([rowStep('ArrowUp', stops, 0, 1), rowStep('ArrowDown', stops, 3, 1)], 'the ends hold').toEqual([[0, 1, 1], [3, 1, 1]]);
    expect([rowStep('End', stops, 0, 0), rowStep('Home', stops, 3, 2)]).toEqual([[3, 0, 0], [0, 2, 2]]);
    expect([rowStep('ArrowRight', stops, 0, 0), rowStep('ArrowRight', stops, 0, 2), rowStep('ArrowLeft', stops, 1, 0)]).toEqual([[0, 1, 1], [0, 2, 2], [1, 0, 0]]);
    for (const key of ['Enter', ' ', 'Tab', 'Escape', 'w']) expect(rowStep(key, stops, 1, 0), key).toBeUndefined();
  });
  it('a row that cannot be done is a stop that says why, not a button', () => {
    const h = rowHtml({ pic: goodCell('bar_copper'), name: 'Copper Bar', why: 'Need 3 Ore', stop: 'Copper Bar, cannot be made: Need 3 "Ore"' });
    expect(h).toMatch(/^<div class="recipe" role="group" tabindex="-1" aria-label="Copper Bar, cannot be made: Need 3 &quot;Ore&quot;"/);
    expect(h).not.toContain('role="button"');
    expect(rowHtml({ pic: '', name: 'a' })).not.toContain('tabindex');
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

describe('the look lives in kit.css', () => {
  const bare = (t: string) => t.replace(/\/\*[^]*?\*\//g, '');
  it('no sheet outside the kit writes a colour, a family or a text size: tokens only', () => {
    expect(Object.keys(sheets).length).toBeGreaterThan(8);
    for (const [file, text] of Object.entries(sheets)) {
      const found = bare(text).match(/#[0-9a-f]{3,8}\b(?=[;\s,)])|rgba?\([^)]*\)|hsla?\([^)]*\)|font-family:(?!\s*(?:var\(|inherit))[^;]+|font-size:\s*[\d.]+(?!%|em)[^;]*|\bfont:[^;]*?\d+px(?!\s*var)[^;/]*(?=[;/])/gi);
      expect(found, file).toBeNull();
    }
  });
  it("nor does a window's inline style (a colour that comes from the data goes through)", () => {
    for (const [file, text] of Object.entries(code)) {
      const found = text.match(/(?:color|background|border[\w-]*|shadow):\s*[^;"'`${}]*(?:#[0-9a-f]{3,8}\b|rgba?\()|font-size:\s*\d+px|font-family:(?!\s*(?:var\(|inherit))\s*['\w]/gi);
      // (what is drawn on a canvas or as a picture keeps its paints)
      if (!/(kit\/sheet|charts|realmmap\w*|ferryscene|dayhud|maticon|actionicons)\.ts$/.test(file)) expect(found, file).toBeNull();
    }
  });
  it('every token used is one the kit has', () => {
    const kit = import.meta.glob(['../src/ui/kit/kit.css'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    const known = new Set(Object.values(kit).join('').match(/--[\w-]+(?=:)/g));
    const role = /var\((--(?:fs|font|sp|r|rift|great|red|green|ember|arcane|lore|gilt|good|bad|sky|teal|soft|bright|ink|shade|shine|notice|silver|frost|whisper|violet|deep|night|gold|brass|wood|well|ground|text|dim|border|line|lit|bg|blue|amber)(?:-[\w-]+)?)\)/g;
    for (const [file, text] of Object.entries({ ...css, ...sheets, ...code })) for (const m of text.matchAll(role)) expect(known.has(m[1]!), `${file} ${m[1]}`).toBe(true);
  });
});

describe('one door for each piece', () => {
  // (the Marchbook's header holds its search bar: it is written in wiki/shell.ts, and is no `code` here)
  it('a header, its close mark, a line of tabs and a dialog are written by the kit alone', () => {
    for (const [file, text] of Object.entries(code)) {
      if (file.includes('/kit/')) continue;
      expect(text.match(/<h[12] class="title|class="tabs2|<button[^>]*class="x[ "]|className = 'modal-back'/g), file).toBeNull();
    }
  });
  it('every window says its name once for the sheets, and each name is on a window', () => {
    const all = Object.entries(code).filter(([f]) => !f.endsWith('/menus.ts')).map(([, t]) => t).join('\n') + Object.values(wiki).join('\n');
    for (const [, name] of all.matchAll(/data-menu="([\w-]+)"/g)) expect(MENUS as readonly string[]).toContain(name);
    for (const m of MENUS) expect(new RegExp(`data-menu="${m}"|'${m}'`).test(all), m).toBe(true);
    expect(new Set(MENUS).size).toBe(MENUS.length);
  });
  it('a header holds its crest, its name, a smaller word and the way to the next level, then the close mark', () => {
    const html = barHtml(headHtml({ crest: '⚒️', title: 'Forge', sub: 'Smithing 3', pct: 0.5 }), { color: 'red' });
    expect(html).toMatch(/^<h2 class="title k-head[^>]*--own:\s*red/);
    for (const part of ['k-crest', 'k-title">Forge<', 'class="sub">Smithing 3<', 'width:50%', 'data-close aria-label="Close"']) expect(html).toContain(part);
    expect(barHtml('Hail', { close: false })).not.toContain('data-close');
    const tabs = tabsHtml('mt', [{ id: 'a', name: 'Goods' }, { id: 'b', name: 'Gear' }], 'b');
    expect(tabs.match(/role="tab"/g)).toHaveLength(2);
    expect(tabs).toMatch(/aria-selected="true" data-mt="b"/);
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
