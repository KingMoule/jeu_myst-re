// The second box at the foot of a page (docs/design/wiki2.md §2.6) and what a batch costs and leaves (§2.5).
import { describe, expect, it } from 'vitest';
import { NAV_ROWS } from '../src/data/wiki/folk';
import { FACTS, NONE, SAY } from '../src/data/wiki/site';
import { BANK_LOG, WARE } from '../src/data/kiln';
import { PLAYER_RECIPES } from '../src/data/recipes';
import type { Game } from '../src/game/game';
import { refOf } from '../src/game/actor';
import { addMat } from '../src/game/inventory';
import { MARKET_TAX } from '../src/game/market';
import { costOf, counterOf, killWorth, marginOf, OLD_AFTER } from '../src/game/wikicost';
import { craftSecs, soldOf } from '../src/game/wikikit';
import { known } from '../src/game/wikiknown';
import { listPage } from '../src/game/wikilists';
import { page } from '../src/game/wikipages';
import type { Page } from '../src/game/wikitypes';
import { faultsOf, field, inRealm, strangersIn, veteran } from './fixtures/wikifield';

const WORLDS: [string, (g: Game) => Game][] = [['alone', (g) => g], ['in a realm', inRealm]];
const ids = (p: Page, box: number) => p.nav[box].rows.flatMap((r) => r.refs.map((x) => x.id));

describe.each(WORLDS)('the second box, %s', (_, world) => {
  it('holds pages that are open alone, and none of its rows is the first box over again', () => {
    for (const g of [world(field()), world(veteran())]) {
      const k = known(g);
      let boxes = 0;
      for (const e of k.listed) {
        const p = page(g, e.id, k);
        if (!p) continue;
        expect(p.nav.length, e.id).toBeLessThanOrEqual(2);
        expect(faultsOf(k, p), e.id).toEqual([]);
        if (p.nav.length < 2) continue;
        boxes++;
        expect(p.nav[0].title, e.id).not.toBe(p.nav[1].title);
        const first = new Set([e.id, ...ids(p, 0)]);
        for (const r of p.nav[1].rows) expect(r.refs.some((x) => !first.has(x.id)), `${e.id} ${r.label}`).toBe(true);
        for (const r of p.see) expect(ids(p, 1), e.id).not.toContain(r.id);
      }
      expect(boxes).toBeGreaterThan(0);
    }
  });
  it('is of the land for a creature, of the trade for gear, and names nobody unmet', () => {
    const g = world(field());
    g.p.beasts = { ...g.p.beasts, wolf: 30, boar: 30 };
    const k = known(g);
    const wolf = page(g, 'beast.wolf', k)!;
    expect(wolf.nav.at(-1)!.title).toBe('The Greenwood');
    expect(strangersIn(g, k, wolf)).toEqual([]);
    const sword = page(g, 'gear.sword', k)!;
    expect(sword.nav[1].title).toBe('Smithing');
    expect(sword.nav[1].rows.map((r) => r.label)).toContain(NAV_ROWS.goods);
    expect(strangersIn(g, k, sword)).toEqual([]);
  });
});

describe.each(WORLDS)('what a kill gives, %s', (_, world) => {
  const hunt = (row: [number, number, number?, number?], spoils: Record<string, [number, number, number]>) => {
    const g = world(field());
    g.s.time = OLD_AFTER * 3;
    g.s.market.history = {};
    g.p.beasts = { wolf: row[0] };
    g.p.felled = { wolf: row };
    g.p.spoils = { wolf: spoils };
    return g;
  };
  const says = (g: Game) => Object.fromEntries(page(g, 'beast.wolf')!.facts.map((f) => [f.label, f.value]));
  const listed = (g: Game) => {
    const t = listPage(g, 'list.beasts')!.table;
    const row = t.rows.find((r) => r.id === 'beast.wolf')!;
    return { row, at: (key: string) => row.cells[t.cols.findIndex((c) => c.key === key)] };
  };
  it('is what the player had: the XP, the coin and the goods at their prices', () => {
    const g = hunt([40, 80, 480, 40], { hide: [20, 40, 1] });
    g.s.market.history.hide = [{ t: g.now - 60, p: 3, q: 1 }];
    expect(killWorth(g, 'wolf')).toEqual({ gold: 5, old: false, least: false });
    expect(says(g)).toMatchObject({ [FACTS.xpEach]: 12, [FACTS.worth]: SAY.worth('5 g', false) });
    expect([listed(g).at('xpEach'), listed(g).at('worth')]).toEqual([12, 5]);
    g.s.market.history.hide = [{ t: g.now - OLD_AFTER - 1, p: 3, q: 1 }];
    expect(says(g)[FACTS.worth]).toBe(SAY.oldPrice(SAY.worth('5 g', false)));
    expect(listed(g).row.old).toEqual(['worth']);
  });
  it('says at least when some of it has no price, and nothing after too few kills or none counted', () => {
    const g = hunt([40, 80], { hide: [20, 40, 1] });
    expect(says(g)[FACTS.worth]).toBe(SAY.worth('2 g', true));
    expect(FACTS.xpEach in says(g)).toBe(false);
    expect(listed(g).at('xpEach')).toBeNull();
    expect(NONE.xpEach).toBeTruthy();
    expect(killWorth(hunt([24, 80, 240, 24], {}), 'wolf')).toBeNull();
    expect(FACTS.worth in says(hunt([24, 80, 240, 24], {}))).toBe(false);
  });
});

describe.each(WORLDS)('the cost of a batch, %s', (_, world) => {
  const sold = (g: Game, id: string, price: number, ago = 60) => (g.s.market.history[id] = [{ t: g.now - ago, p: price, q: 1 }]);
  const none = new Map<string, number>();
  const aged = () => {
    const g = world(field());
    g.s.time = OLD_AFTER * 3;
    g.s.market.history = {};
    g.s.market.orders = [];
    return g;
  };
  const ask = (g: Game, id: string, price: number, qty: number, owner = 'someone') => void g.s.market.orders.push({ id: g.s.market.orders.length + 1, owner, side: 'sell', mat: id, price, qty, created: g.now });
  it('is of prices that were paid: with one unknown there is none', () => {
    const g = aged();
    const needs = [{ id: 'ore_copper', qty: 4 }, { id: 'wood_pine', qty: 1 }];
    sold(g, 'ore_copper', 3);
    expect(costOf(g, none, needs)).toEqual({ gold: null, old: false, short: false });
    expect(costOf(g, none, [])).toEqual({ gold: null, old: false, short: false });
    sold(g, 'wood_pine', 2);
    expect(costOf(g, none, needs)).toEqual({ gold: 14, old: false, short: true });
  });
  it('takes the counter where nobody sells for less, whatever the last sale was', () => {
    const g = aged();
    const needs = [{ id: 'ore_copper', qty: 2 }];
    expect(costOf(g, new Map([['ore_copper', 5]]), needs).gold).toBe(10);
    sold(g, 'ore_copper', 3);
    expect(costOf(g, new Map([['ore_copper', 5]]), needs)).toEqual({ gold: 10, old: false, short: false });
    ask(g, 'ore_copper', 3, 2);
    expect(costOf(g, new Map([['ore_copper', 5]]), needs).gold).toBe(6);
    expect(costOf(g, new Map([['ore_copper', 2]]), needs).gold).toBe(4);
    for (const s of g.vendorStock()) expect(counterOf(g).get(s.id)).toBe(s.price);
  });
  it('is what the batch would take from those who sell now, the lowest first', () => {
    const g = aged();
    const needs = [{ id: 'ore_copper', qty: 10 }];
    sold(g, 'ore_copper', 3);
    ask(g, 'ore_copper', 7, 4);
    ask(g, 'ore_copper', 5, 6);
    ask(g, 'ore_copper', 90, 50);
    expect(costOf(g, none, needs)).toEqual({ gold: 6 * 5 + 4 * 7, old: false, short: false });
    // (the counter has no end of it, so nobody pays more than it asks)
    expect(costOf(g, new Map([['ore_copper', 6]]), needs)).toEqual({ gold: 6 * 5 + 4 * 6, old: false, short: false });
  });
  it('marks what is not for sale, or not enough of it, and never counts the rest under the last that is', () => {
    const g = aged();
    const needs = [{ id: 'ore_copper', qty: 10 }];
    sold(g, 'ore_copper', 3);
    expect(costOf(g, none, needs)).toEqual({ gold: 30, old: false, short: true });
    ask(g, 'ore_copper', 5, 6);
    expect(costOf(g, none, needs)).toEqual({ gold: 50, old: false, short: true });
    expect(costOf(g, none, [{ id: 'ore_copper', qty: 6 }]).short).toBe(false);
    sold(g, 'bar_copper', 20);
    expect(marginOf(g, costOf(g, none, needs), { id: 'bar_copper', qty: 1 }).short).toBe(true);
    // (nor is what the reader sells themself something to buy)
    const h = aged();
    sold(h, 'ore_copper', 3);
    ask(h, 'ore_copper', 2, 50, refOf(h));
    expect(costOf(h, none, needs)).toEqual({ gold: 30, old: false, short: true });
  });
  it('says when a price is a day old', () => {
    const g = aged();
    const needs = [{ id: 'ore_copper', qty: 2 }];
    sold(g, 'ore_copper', 3, OLD_AFTER - 1);
    expect(costOf(g, none, needs).old).toBe(false);
    sold(g, 'ore_copper', 3, OLD_AFTER + 1);
    const cost = costOf(g, none, needs);
    expect(cost).toEqual({ gold: 6, old: true, short: true });
    sold(g, 'bar_copper', 20);
    expect(marginOf(g, cost, { id: 'bar_copper', qty: 1 }).old).toBe(true);
    // (the counter's price is today's)
    expect(costOf(g, new Map([['ore_copper', 3]]), needs).old).toBe(false);
  });
  it('counts the logs that bank a ware with its clay, in the list and on its page', () => {
    const g = world(field());
    const w = WARE.ware_flask;
    for (const [id, price] of [[w.clay[0].id, 2], [BANK_LOG, 7], [w.id, 9]] as const) g.s.market.history[id] = [{ t: g.now - 60, p: price, q: 5 }];
    const gold = costOf(g, counterOf(g), [...w.clay, { id: BANK_LOG, qty: w.bank }]).gold!;
    expect(gold).toBeGreaterThan(costOf(g, counterOf(g), w.clay).gold!);
    const l = listPage(g, 'list.making.kiln')!.table, row = l.rows.find((r) => r.id === w.id)!;
    expect(row.cells[l.cols.findIndex((c) => c.key === 'cost')]).toBe(gold);
    const box = page(g, `item.${w.id}`)!.sections.flatMap((s) => s.boxes ?? []).find((b) => b.id === `ware.${w.id}`)!;
    expect(box.facts.map((f) => f.value)).toContain(SAY.wareNote);
    expect(box.facts.find((f) => f.label === 'Takes')!.value).toMatchObject({ chips: [{ id: w.clay[0].id }, { id: BANK_LOG }] });
  });
  it('leaves what is over after the tax, a loss too, and nothing for gear', () => {
    const g = aged();
    sold(g, 'bar_copper', 20);
    expect(marginOf(g, { gold: 6, old: false, short: false }, { id: 'bar_copper', qty: 2 }).gold).toBeCloseTo(40 * (1 - MARKET_TAX) - 6, 1);
    expect(marginOf(g, { gold: 60, old: false, short: false }, { id: 'bar_copper', qty: 1 }).gold).toBeLessThan(0);
    expect(marginOf(g, { gold: 6, old: false, short: false }, undefined).gold).toBeNull();
    expect(marginOf(g, { gold: null, old: false, short: false }, { id: 'bar_copper', qty: 1 }).gold).toBeNull();
  });
  it('is in the list of a station, with its old prices marked', () => {
    const g = aged();
    sold(g, 'ore_copper', 3, OLD_AFTER + 1);
    sold(g, 'bar_copper', 20);
    const t = listPage(g, 'list.making.forge')!.table;
    const row = t.rows.find((r) => r.id === 'smelt_1')!;
    const at = (key: string) => row.cells[t.cols.findIndex((c) => c.key === key)];
    expect(at('cost')).toBeTypeOf('number');
    expect(at('profit')).toBeTypeOf('number');
    if (!counterOf(g).has('ore_copper')) expect(row).toMatchObject({ old: ['cost', 'profit', 'gain'], short: ['cost', 'profit', 'gain'] });
    const smelt = PLAYER_RECIPES.find((r) => r.id === 'smelt_1')!;
    expect(at('gain')).toBe(Math.round(((at('profit') as number) * 60) / craftSecs(g, smelt)));
    expect(at('sold')).toBe(soldOf(g, 'bar_copper'));
    // (gear has no price at the Trading Post and is not sold by the count)
    const sword = t.rows.find((r) => r.id === 'smith_sword_1')!;
    expect(sword.cells.slice(-3)).toEqual([null, null, '']);
    // (out of reach, there is no pace; a profit is still told)
    const far = t.rows.find((r) => r.id === 'smelt_2');
    if (far) expect(far.cells.at(-2)).toBeNull();
    ask(g, 'ore_copper', 3, 500);
    const now = listPage(g, 'list.making.forge')!.table.rows.find((r) => r.id === 'smelt_1')!;
    expect([now.old, now.short]).toEqual([undefined, undefined]);
    // the same profit, with the same mark, where all benches stand together
    addMat(g.p.inv, 'ore_copper', 2);
    const all = listPage(g, 'list.ready')!.table;
    const same = all.rows.find((r) => r.id === 'smelt_1')!;
    expect(same.cells[all.cols.findIndex((c) => c.key === 'profit')]).toBe(now.cells[t.cols.findIndex((c) => c.key === 'profit')]);
  });
});
