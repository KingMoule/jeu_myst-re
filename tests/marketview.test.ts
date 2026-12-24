// What the Trading Post's two lists show (src/ui/panels/market.ts): the choice and the search over the goods, the slot and
// the search over the gear for sale. The look is checked by eye: npm run shot -- --views ui --only station-market
import { describe, expect, it } from 'vitest';
import type { Listing } from '../src/game/state';
import { MARKET_GROUPS } from '../src/ui/marketgroups';
import { gearShown, marketShown, type GoodGroups } from '../src/ui/panels/market';

const groups: GoodGroups = [
  ['Ore', ['ore_copper', 'ore_iron']],
  ['Bars', ['bar_copper', 'bar_iron']],
  ['Logs', ['log_pine']],
];
const none = new Set<string>();

describe('the goods the list shows', () => {
  it('everything, in its groups, with nothing chosen or typed', () => {
    expect(marketShown(groups, none, '', '')).toEqual(groups);
    expect(marketShown(MARKET_GROUPS, none, '', '').flatMap(([, ids]) => ids)).toHaveLength(MARKET_GROUPS.flatMap(([, ids]) => ids).length);
  });
  it('"Carried" keeps what is in the bags; a group left empty goes', () => {
    expect(marketShown(groups, new Set(['bar_iron', 'log_pine']), 'carried', '')).toEqual([
      ['Bars', ['bar_iron']],
      ['Logs', ['log_pine']],
    ]);
    expect(marketShown(groups, none, 'carried', '')).toEqual([]);
  });
  it('a search finds words in any order, together with the choice', () => {
    expect(marketShown(groups, none, '', 'ore copp')).toEqual([['Ore', ['ore_copper']]]);
    expect(marketShown(groups, new Set(['bar_copper']), 'carried', 'copper')).toEqual([['Bars', ['bar_copper']]]);
    expect(marketShown(groups, none, '', 'no such thing')).toEqual([]);
  });
});

describe('the gear for sale', () => {
  const listing = (id: number, base: string, name: string, ilvl: number, price: number) => ({ id, price, item: { base, name, ilvl } }) as unknown as Listing;
  const list = [listing(1, 'sword', 'Keen Blade', 9, 50), listing(2, 'sword', 'Old Blade', 3, 90), listing(3, 'sword', 'Plain Blade', 9, 20), listing(4, 'ring', 'Keen Band', 1, 5)];
  const ids = (l: Listing[]) => l.map((x) => x.id);
  it('from the lowest item level up, the cheaper first; the list given is left as it is', () => {
    expect(ids(gearShown(list, 'all', ''))).toEqual([4, 2, 3, 1]);
    expect(ids(list)).toEqual([1, 2, 3, 4]);
  });
  it('one slot, and a search on the name', () => {
    expect(ids(gearShown(list, 'ring', ''))).toEqual([4]);
    expect(ids(gearShown(list, 'all', 'keen'))).toEqual([4, 1]);
    expect(ids(gearShown(list, 'weapon', 'keen'))).toEqual([1]);
  });
});
