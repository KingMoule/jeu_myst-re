// The page of a good (docs/design/wiki2.md §4.3): where it comes from, how it is made, what it is for, who sells it.
import { describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { MONSTER } from '../src/data/monsters';
import { RECIPES } from '../src/data/recipes';
import { SAY } from '../src/data/wiki/site';
import type { Game } from '../src/game/game';
import { addMat } from '../src/game/inventory';
import { noteGot } from '../src/game/spoils';
import { known, takenDoor } from '../src/game/wikiknown';
import { page } from '../src/game/wikipages';
import type { Page, Ref, Row, Section } from '../src/game/wikitypes';
import { CI_SLACK } from './fixtures/slack';
import { faultsOf, fell, field, inRealm, levels, strangersIn, textOf, veteran } from './fixtures/wikifield';

const good = (g: Game, id: string): Page => page(g, `item.${id}`)!;
const part = (p: Page, id: string): Section | undefined => p.sections.find((s) => s.id === id);
const rows = (p: Page, id: string): Row[] => part(p, id)?.table?.rows ?? [];
const row = (p: Page, id: string, rid: string): Row | undefined => rows(p, id).find((r) => r.id === rid);
const fact = (p: Page, label: string) => p.facts.find((f) => f.label === label)?.value;
const strip = (g: Game): Game => (g.p.inv.fill(null), g.p.stash.fill(null), g);
const ask = (g: Game, id: string, price: number) => {
  g.s.market.orders.push({ id: g.s.market.nextId++, owner: g.s.agents[0].id, side: 'sell', mat: id, price, qty: 5, created: g.now });
};

describe('every good', () => {
  const cases: [string, () => Game][] = [
    ['a new character', () => field()],
    ['a new character in the realm', () => inRealm(field())],
    ['one of level 45 with no record', () => strip(levels(field(), 45))],
    ['one of level 45 with 30 kills a kind', () => veteran()],
    ['the same in the realm', () => inRealm(veteran())],
  ];
  for (const [who, make] of cases) {
    it(`has a page without a fault and without a stranger's name (${who})`, () => {
      const g = make();
      const k = known(g);
      let n = 0;
      for (const e of k.entries.values()) {
        if (e.kind !== 'item') continue;
        const p = page(g, e.id, k)!;
        n++;
        expect(faultsOf(k, p), e.id).toEqual([]);
        expect(strangersIn(g, k, p), e.id).toEqual([]);
        expect(part(p, 'from'), e.id).toBeTruthy();
      }
      expect(n).toBeGreaterThan(80);
    });
  }
  it('stands without a record and without a market, as in a realm page that has just opened', () => {
    const g = inRealm(field());
    for (const f of ['spoils', 'felled', 'got', 'beasts', 'beastSeen', 'lore'] as const) delete (g.p as unknown as Record<string, unknown>)[f];
    g.s.market.history = {};
    g.s.market.orders = [];
    const k = known(g);
    for (const e of k.entries.values()) if (e.kind === 'item') expect(faultsOf(k, page(g, e.id, k)!), e.id).toEqual([]);
  });
  it('is there for a known one alone', () => {
    const g = field();
    expect(page(g, 'item.bar_star')).toBeNull();
    expect(page(g, 'item.nothing')).toBeNull();
    expect(page(g, 'list.goods')).toBeNull();
  });
  it('is built in under 5 ms at level 45', () => {
    const g = veteran();
    const k = known(g);
    const ms = [...k.entries.values()].filter((e) => e.kind === 'item').map((e) => {
      const at = performance.now();
      page(g, e.id, k);
      return performance.now() - at;
    });
    expect(ms.sort((a, b) => a - b)[ms.length >> 1]).toBeLessThan(5 * CI_SLACK);
  });
});

describe('a copper bar', () => {
  it('is made at the Forge, of its ore', () => {
    const p = good(field(), 'bar_copper');
    expect(p.lead).toMatch(/^\*\*Copper Bar\*\* /);
    expect(p.lead).toContain('[[list.making.');
    expect(rows(p, 'from')[0].cells.slice(1, 3)).toEqual(['Made', 'Smithing 1']);
    const box = part(p, 'made')!.boxes![0];
    const takes = box.facts.find((f) => f.value && typeof f.value === 'object' && 'chips' in f.value)!.value as { chips: { id: string }[] };
    expect(takes.chips.map((c) => c.id)).toContain('ore_copper');
    expect(p.crumbs.map((r) => r.id)).toEqual(['home', 'list.goods', 'list.goods']);
  });
  it('goes into what is in sight, the nearest to your level first', () => {
    for (const level of [1, 30]) {
      const g = strip(levels(field(), level));
      const at = rows(good(g, 'bar_copper'), 'for').map((r) => Math.abs(Number(/\d+$/.exec(String(r.cells[1]))![0]) - level));
      expect(at.length).toBeGreaterThan(3);
      expect(at).toEqual([...at].sort((a, b) => a - b));
      for (const r of rows(good(g, 'bar_copper'), 'for')) expect(RECIPES.some((x) => x.id === r.id && x.level <= level + 15) || r.id!.startsWith('ware.'), r.id).toBe(true);
    }
  });
  it('says how many are to the next level, once it can be made', () => {
    const xp = (g: Game) => part(good(g, 'bar_copper'), 'made')!.boxes![0].facts.find((f) => f.label === 'XP')!.value;
    expect(String(xp(field()))).toMatch(/^\d+ \(\d+ more to Smithing 2\)$/);
    const far = Object.keys(MAT).find((id) => known(field()).entries.has(`item.${id}`) && RECIPES.some((r) => r.outMat?.id === id && r.level > 5 && r.level < 15))!;
    expect(typeof part(good(field(), far), 'made')!.boxes!.at(-1)!.facts.find((f) => f.label === 'XP')!.value).toBe('number');
  });
  it('counts what is held in the bags and in the Vault', () => {
    const g = strip(field());
    addMat(g.p.inv, 'bar_copper', 3);
    addMat(g.p.stash, 'bar_copper', 4);
    expect(fact(good(g, 'bar_copper'), 'Held')).toBe('7 (4 in the Vault)');
  });
  it('has the prices of the Trading Post, and says when there are none', () => {
    const g = field();
    g.s.market.orders.length = 0;
    delete g.s.market.history.bar_copper;
    let p = good(g, 'bar_copper');
    expect(part(p, 'trade')!.stub).toBeTruthy();
    expect(fact(p, 'Price now')).toBe(SAY.noPrice);
    ask(g, 'bar_copper', 12);
    p = good(g, 'bar_copper');
    expect(row(p, 'trade', 'now')!.cells.slice(0, 3)).toEqual([null, 12, null]);
    expect(row(p, 'from', 'post')!.cells[1]).toBe('Asked from 12 g');
  });
});

describe('where it comes from', () => {
  it('names a vein in reach, and counts what it gave', () => {
    const g = field();
    expect(row(good(g, 'ore_copper'), 'from', 'res.rock_copper')!.cells).toMatchObject([{ id: 'res.rock_copper' }, 'Mined', 'Mining 1', null]);
    (g.p.felled ??= {}).rock_copper = [8, 0];
    expect(row(good(g, 'ore_copper'), 'from', 'res.rock_copper')!.cells[3]).toBe('8 times');
  });
  it('names a beast only once it has left the good to you', () => {
    const drops = Object.values(MONSTER).flatMap((d) => (d.drops ?? []).map((x) => [d, x.id] as const));
    const g = veteran(0);
    const [def, id] = drops.find(([, x]) => known(g).entries.has(`item.${x}`))!;
    expect(textOf(good(g, id))).not.toContain(def.name);
    ((g.p.spoils ??= {})[def.id] ??= {})[id] = [2, 3, 1] as never;
    (g.p.felled ??= {})[def.id] = [5, 0];
    noteGot(g, id, 3);
    fell(g, def);
    const r = row(good(g, id), 'from', `beast.${def.id}`)!;
    expect((r.cells[0] as Ref).text).toContain(def.name);
    expect(String(r.cells[3])).toMatch(/twice|times/);
  });
  it('of a strange good is not found yet, and somebody who sells it is still named', () => {
    const g = strip(field());
    g.s.market.orders.length = 0;
    const e = [...known(g).entries.values()].find((x) => x.door === 'named')!;
    expect(takenDoor(e.key)).toBe('named');
    let p = good(g, e.key);
    expect(p.stub).toBeTruthy();
    expect(part(p, 'from')!.stub).toMatch(/not found|\w/);
    expect(rows(p, 'from').map((r) => r.id)).toEqual(['post']);
    expect(rows(p, 'from')[0].cells[1]).toBe('Nobody is selling one now');
    expect(p.nav).toEqual([]);
    expect(p.cats).toEqual([]);
    ask(g, e.key, 40);
    p = good(g, e.key);
    expect(rows(p, 'from')[0].cells[1]).toBe('Asked from 40 g');
  });
  it('is the counter for what it sells', () => {
    const r = row(good(field(), 'food_minnow'), 'from', 'counter')!;
    expect(r.cells[1]).toBe('Sold at 14 g');
  });
});

describe('the head of the page', () => {
  it('is a stub until the good is yours', () => {
    const g = strip(field());
    expect(good(g, 'bar_copper').stub).toBeTruthy();
    addMat(g.p.inv, 'bar_copper', 1);
    expect(good(g, 'bar_copper').stub).toContain('You hold some');
    noteGot(g, 'bar_copper', 1);
    const p = good(g, 'bar_copper');
    expect(p.stub).toBeUndefined();
    expect(fact(p, 'Next page of notes')).toBe('49 more pieces');
    expect(part(p, 'tale')).toBeUndefined();
    noteGot(g, 'bar_copper', 49);
    expect(part(good(g, 'bar_copper'), 'tale')?.words).toBe('tale');
    expect(fact(good(g, 'bar_copper'), 'Next page of notes')).toBeUndefined();
  });
});
