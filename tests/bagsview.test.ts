// The bags (ui/panels/bags.ts, look2-ui ticket A1): when its choices and search show, what they dim, and the thing a
// dialog is about; and the Vault's chambers, narrowed the same way (vault.ts, A2).
// The look is checked by eye: npm run shot -- --views ui --only bags,destroy,list,station-vault --rich
import { describe, expect, it } from 'vitest';
import type { InvEntry } from '../src/data/items';
import { bagsFilter, thingRow } from '../src/ui/panels/bags';
import { vaultShown } from '../src/ui/panels/vault';

const mat = (id: string, qty = 1): InvEntry => ({ kind: 'mat', id, qty });
const sword: InvEntry = { kind: 'item', item: { base: 'sword', name: 'Old <Blade>', ilvl: 9, rarity: 3, affixes: [] } as never };
/** Forty slots, `full` of them holding copper ore, but for the first two: gear and a meal. */
const bags = (full: number): (InvEntry | null)[] => Array.from({ length: 40 }, (_, i) => (i >= full ? null : i === 0 ? sword : i === 1 ? mat('food_trout') : mat('ore_copper')));

describe('the bags, narrowed', () => {
  it('no choices under 16 full slots, no search box under 24', () => {
    expect(bagsFilter(bags(15), '', '').choices).toEqual([]);
    expect(bagsFilter(bags(16), '', '').choices.map((c) => [c.id, c.n])).toEqual([['', 16], ['gear', 1], ['use', 1], ['goods', 14]]);
    expect(bagsFilter(bags(23), '', '').find).toBe(false);
    expect(bagsFilter(bags(24), '', '').find).toBe(true);
  });
  it('dims what is not looked for, slot by slot, and never an empty slot', () => {
    const f = bagsFilter(bags(16), 'gear', '');
    expect(f.off).toHaveLength(40);
    expect(f.off.flatMap((off, i) => (off ? [i] : []))).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
    expect(bagsFilter(bags(24), '', 'blade').off.filter(Boolean)).toHaveLength(23);
  });
  it('forgets a choice whose kind is gone, and words with no box to hold them', () => {
    const noGear = bags(20).map((e) => (e === sword ? mat('hide') : e));
    expect(bagsFilter(noGear, 'gear', '')).toMatchObject({ pick: '' });
    expect(bagsFilter(noGear, 'gear', '').off).not.toContain(true);
    expect(bagsFilter(bags(10), 'goods', 'blade')).toMatchObject({ pick: '', typed: '' });
    expect(bagsFilter(bags(10), 'goods', 'blade').off).not.toContain(true);
  });
});

describe('the thing a dialog is about', () => {
  it('a good in its cell with its count, and its name', () => {
    const h = thingRow(mat('ore_copper', 12));
    expect(h).toContain('<span class="q">12</span>');
    expect(h).toContain('Copper Ore');
    expect(h).not.toContain('class="ic"');
  });
  it('gear in its rarity, its name on the slip of its rarity and escaped', () => {
    const h = thingRow(sword);
    expect(h).toContain('class="cell r3"');
    expect(h).toContain('<span class="k-slip r3">Old &lt;Blade&gt;</span>');
    expect(h).not.toContain('<Blade>');
  });
});

describe('the Vault, chamber by chamber', () => {
  // chamber I: a full one (gear, a meal, copper ore); chamber II: two things
  const stash: (InvEntry | null)[] = [...bags(30), ...bags(2)];
  it('the open chamber is narrowed, not the whole Vault', () => {
    const f = vaultShown(stash, 0, 'goods', '', false);
    expect(f.off).toHaveLength(40);
    expect(f.off.filter(Boolean)).toHaveLength(2);
    expect(f.hits).toBeUndefined();
    expect(vaultShown(stash, 1, 'goods', '', false)).toMatchObject({ choices: [], pick: '', find: false });
  });
  it('a word counts what every chamber holds of it, and its box follows to an emptier chamber', () => {
    expect(vaultShown(stash, 0, '', 'blade', true).hits).toEqual([1, 1]);
    expect(vaultShown(stash, 0, '', 'copper', true).hits).toEqual([28, 0]);
    const f = vaultShown(stash, 1, '', 'blade', true);
    expect(f).toMatchObject({ find: true, typed: 'blade' });
    expect(f.off.slice(0, 3)).toEqual([false, true, false]);
  });
});
