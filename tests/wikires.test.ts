// The page of a resource (docs/design/wiki2.md §4.2): what it gives, what it can be worked for, what the hands know of it.
import { describe, expect, it } from 'vitest';
import { LORE_AT, LORE_BY_KIND } from '../src/data/lore';
import { ACTS, LEAD, RES_DO, SAY, STUB } from '../src/data/wiki/site';
import type { Game } from '../src/game/game';
import { perkLine } from '../src/game/lore';
import { noteHarvest, noteHaul } from '../src/game/spoils';
import { workSecs } from '../src/game/wikikit';
import { AIM_ROWS, known, RESOURCE } from '../src/game/wikiknown';
import { page } from '../src/game/wikipages';
import type { Page, Row, Section } from '../src/game/wikitypes';
import { CI_SLACK } from './fixtures/slack';
import { faultsOf, field, inRealm, levels, strangersIn, veteran } from './fixtures/wikifield';

const res = (g: Game, key: string): Page => page(g, `res.${key}`)!;
const part = (p: Page, id: string): Section | undefined => p.sections.find((s) => s.id === id);
const rows = (p: Page, id: string): Row[] => part(p, id)?.table?.rows ?? [];
const row = (p: Page, id: string, rid: string): Row | undefined => rows(p, id).find((r) => r.id === rid);
const fact = (p: Page, label: string) => p.facts.find((f) => f.label === label)?.value;
const act = (p: Page) => p.facts.find((f) => f.label === '')?.value;
const strip = (g: Game): Game => (g.p.inv.fill(null), g.p.stash.fill(null), g);
/** `n` harvests of the player's own, as the game counts them: in the record and in the lore. */
const harvest = (g: Game, key: string, n: number) => {
  noteHarvest(g, key, n);
  g.p.lore = { n: { ...g.p.lore?.n, [key]: n }, dry: {}, found: [] };
};

describe('every resource', () => {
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
        if (e.kind !== 'res') continue;
        const p = page(g, e.id, k)!;
        n++;
        expect(faultsOf(k, p), e.id).toEqual([]);
        expect(strangersIn(g, k, p), e.id).toEqual([]);
        expect(part(p, 'gives'), e.id).toBeTruthy();
      }
      expect(n).toBeGreaterThan(10);
    });
  }
  it('stands without a record and without a market, as in a realm page that has just opened', () => {
    const g = inRealm(field());
    for (const f of ['spoils', 'felled', 'got', 'beasts', 'beastSeen', 'lore'] as const) delete (g.p as unknown as Record<string, unknown>)[f];
    g.s.market.history = {};
    g.s.market.orders = [];
    const k = known(g);
    for (const e of k.entries.values()) if (e.kind === 'res') expect(faultsOf(k, page(g, e.id, k)!), e.id).toEqual([]);
  });
  it('is there for a known one alone', () => {
    const g = field();
    expect(page(g, 'res.rock_star')).toBeNull();
    expect(page(g, 'res.nothing')).toBeNull();
  });
  it('is built in under 5 ms at level 45', () => {
    const g = veteran();
    const k = known(g);
    const ms = [...k.entries.values()].filter((e) => e.kind === 'res').map((e) => {
      const at = performance.now();
      page(g, e.id, k);
      return performance.now() - at;
    });
    expect(ms.sort((a, b) => a - b)[ms.length >> 1]).toBeLessThan(5 * CI_SLACK);
  });
});

describe("a new character's pine tree", () => {
  it('is shown, with a stub, nothing taken and the way to one', () => {
    const g = field();
    const p = res(g, 'tree_pine');
    expect(p.entry.door).toBe('shown');
    expect(p.stub).toBe(STUB.res({ do: RES_DO.tree, trade: 'Logging', level: 1, have: 1 }));
    expect(p.lead).toBe(LEAD.res({ title: 'Pine Tree', word: 'tree', trade: '[[skill.logging|Logging]]', level: 1, gives: '[[item.log_pine|Pine Log]]' }));
    expect(fact(p, 'Taken')).toBe(0);
    expect(fact(p, 'Land')).toBe('The Greenwood');
    expect(act(p)).toEqual({ act: 'way', arg: 'node:tree_pine', text: ACTS.way });
    expect(rows(p, 'gives').map((r) => r.id)).toEqual(['log_pine']);
    expect(rows(p, 'gives')[0].cells.slice(1, 4)).toEqual([SAY.everyTime, '', '']);
    expect(part(p, 'signs')).toBeUndefined();
    expect(p.crumbs.map((r) => r.id)).toEqual(['home', 'list.res.logging']);
  });
  it('has its perks once harvested, and the next one', () => {
    const g = field();
    const l = LORE_BY_KIND.tree_pine;
    expect(rows(res(g, 'tree_pine'), 'hands').map((r) => r.cells)).toEqual([[LORE_AT[1], SAY.next(perkLine(l, 1))]]);
    harvest(g, 'tree_pine', 40);
    const p = res(g, 'tree_pine');
    expect(p.entry.door).toBe('yours');
    expect(p.stub).toBeUndefined();
    expect(fact(p, 'Taken')).toBe(40);
    expect(rows(p, 'hands').map((r) => r.cells)).toEqual([[LORE_AT[1], perkLine(l, 1)], [LORE_AT[2], SAY.next(perkLine(l, 2))]]);
    expect(String(rows(p, 'hands')[1].cells[1])).toMatch(/^Next: /);
    expect(part(p, 'signs')?.words).toBe('signs');
    expect(fact(p, 'Next page of notes')).toBeTruthy();
  });
  it('counts what else has turned up, the plain good staying first', () => {
    const g = field();
    harvest(g, 'tree_pine', 40);
    noteHaul(g, 'tree_pine', 'resin_pine', 30, 30);
    const table = part(res(g, 'tree_pine'), 'gives')!.table!;
    expect(table.sort).toBeUndefined();
    expect(table.rows.map((r) => r.id)).toEqual(['log_pine', 'resin_pine']);
  });
});

describe('what a node can be worked for', () => {
  const ids = (g: Game, key: string) => rows(res(g, key), 'aims').map((r) => r.id);
  const rate = (g: Game, key: string, rid: string) => row(res(g, key), 'aims', rid)!.cells[2];

  it('lists those within reach, the plain good first', () => {
    const g = field();
    expect(ids(g, 'tree_pine')).toEqual(['log_pine', 'resin_pine', 'log_pitch']);
    expect(part(res(g, 'tree_oak'), 'aims')).toBeUndefined();
    g.p.xp.logging = levels(field(), 10).p.xp.logging;
    expect(ids(g, 'tree_oak')).toEqual(['log_oak', 'bark_oak']);
    const none = Object.values(RESOURCE).find((r) => known(g).entries.has(`res.${r.key}`) && !AIM_ROWS.some((a) => a.node === r.key))!;
    expect(part(res(g, none.key), 'aims')).toBeUndefined();
  });
  it('has a rate at the levels you have, a dash above them', () => {
    const g = field();
    expect(typeof rate(g, 'tree_pine', 'log_pine')).toBe('number');
    expect(rate(g, 'tree_pine', 'resin_pine')).toBeNull();
    expect(rate(g, 'tree_pine', 'log_pitch')).toBeNull();
    const six = levels(field(), 6);
    expect(typeof rate(six, 'tree_pine', 'resin_pine')).toBe('number');
    expect(rate(six, 'tree_pine', 'log_pitch')).toBeNull();
  });
  it('rises with the level', () => {
    const low = levels(field(), 1);
    const high = levels(field(), 20);
    expect(rate(high, 'tree_pine', 'log_pine') as number).toBeGreaterThan(rate(low, 'tree_pine', 'log_pine') as number);
    expect(workSecs(high, RESOURCE.tree_pine)!).toBeLessThan(workSecs(low, RESOURCE.tree_pine)!);
  });
  it('names the gear a catch takes', () => {
    const g = levels(field(), 11);
    expect(row(res(g, 'fish_minnow'), 'aims', 'fish_eel')!.cells[5]).toMatchObject({ id: 'item.ware_sinker' });
  });
});

describe('the other kinds', () => {
  it('a crop has no way to show, nor a land', () => {
    const g = field();
    const crop = [...known(g).entries.values()].find((e) => e.kind === 'res' && RESOURCE[e.key].word === 'crop')!;
    const p = res(g, crop.key);
    expect(act(p)).toBeUndefined();
    expect(fact(p, 'Land')).toBeUndefined();
  });
  it('a clay keeps no lore', () => {
    const p = res(field(), 'clay_red');
    expect(part(p, 'hands')).toBeUndefined();
    expect(part(p, 'aims')).toBeUndefined();
  });
  it('the realm without lore breaks nothing', () => {
    const g = inRealm(levels(field(), 20));
    delete g.p.lore;
    delete g.p.felled;
    const k = known(g);
    const p = page(g, 'res.tree_pine', k)!;
    expect(faultsOf(k, p)).toEqual([]);
    expect(rows(p, 'hands')).toHaveLength(1);
    expect(fact(p, 'Taken')).toBe(0);
  });
});
