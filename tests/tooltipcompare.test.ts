import { describe, expect, it } from 'vitest';
import type { Item } from '../src/data/items';
import { compareGear, deltaParts, deltaText, itemStatTotals, pickCompareTarget } from '../src/ui/tooltipcompare';

const item = (over: Partial<Item>): Item => ({ uid: 'u' + Math.random(), base: 'x', tier: 1, ilvl: 5, rarity: 1, affixes: [], dmg: 0, armor: 0, hp: 0, name: 'Thing', ...over });

describe('tooltip gear comparison', () => {
  it('folds implicit stats into the matching affix stats', () => {
    const t = itemStatTotals(item({ dmg: 6, armor: 3, hp: 10, affixes: [{ stat: 'dmgFlat', value: 2 }, { stat: 'hp', value: 5 }, { stat: 'crit', value: 3 }] }));
    expect(t).toEqual({ dmgFlat: 8, armor: 3, hp: 15, crit: 3 });
  });

  it('broken gear adds nothing', () => {
    expect(itemStatTotals(item({ armor: 9, dur: 0 }))).toEqual({});
    expect(itemStatTotals(undefined)).toEqual({});
  });

  it('formats signed deltas with the affix wording', () => {
    expect(deltaText('armor', 4)).toBe('+4 Armor');
    expect(deltaText('crit', -2)).toBe('-2% Critical Chance');
    expect(deltaText('regen', 0.25)).toBe('+0.3 Health per Second');
  });

  it('lists gains and losses, in a stable order, and calls the upgrade', () => {
    const eq = item({ armor: 10, affixes: [{ stat: 'goldFind', value: 10 }] });
    const cand = item({ armor: 20, hp: 30, affixes: [{ stat: 'crit', value: 3 }] });
    const c = compareGear(cand, eq);
    expect(c.deltas.map((d) => [d.stat, d.delta])).toEqual([
      ['hp', 30],
      ['armor', 10],
      ['crit', 3],
      ['goldFind', -10],
    ]);
    expect(c.gains).toBe(3);
    expect(c.losses).toBe(1);
    expect(c.verdict).toBe('upgrade');
    expect(c.powerDelta).toBeGreaterThan(0);
    expect(c.summary).toMatch(/^Upgrade: \+\d+ power · 3 better, 1 worse$/);
  });

  it('the reverse swap is a downgrade with mirrored deltas', () => {
    const a = item({ armor: 20, hp: 30 });
    const b = item({ armor: 10 });
    const up = compareGear(a, b);
    const down = compareGear(b, a);
    expect(down.verdict).toBe('downgrade');
    expect(down.powerDelta).toBe(-up.powerDelta);
    expect(down.deltas.map((d) => d.delta)).toEqual(up.deltas.map((d) => -d.delta));
  });

  it('near-equal items are a sidegrade; identical items show no stat lines', () => {
    const a = item({ armor: 20 });
    const c = compareGear(a, item({ armor: 20 }));
    expect(c.verdict).toBe('sidegrade');
    expect(c.deltas).toEqual([]);
    expect(c.summary).toBe('Sidegrade: +0 power · 0 better, 0 worse');
  });

  it('an empty slot counts everything as a gain', () => {
    const c = compareGear(item({ dmg: 5, affixes: [{ stat: 'atkSpeed', value: 4 }] }), undefined);
    expect(c.emptySlot).toBe(true);
    expect(c.losses).toBe(0);
    expect(c.summary).toMatch(/^Empty slot: \+\d+ power$/);
  });

  it('replacing broken equipped gear is measured against nothing', () => {
    const c = compareGear(item({ armor: 5 }), item({ armor: 50, dur: 0 }));
    expect(c.verdict).toBe('upgrade');
    expect(c.deltas).toEqual([{ stat: 'armor', delta: 5, text: '+5 Armor' }]);
  });
});

describe('tooltip comparison target (Tooltips 2)', () => {
  const weak = item({ name: 'Weak', ilvl: 2, affixes: [{ stat: 'hp', value: 4 }] });
  const strong = item({ name: 'Strong', ilvl: 30, rarity: 3, affixes: [{ stat: 'hp', value: 60 }, { stat: 'crit', value: 8 }] });
  const cand = item({ name: 'Cand', ilvl: 10 });

  it('single slot: compares with what is worn, no extra label', () => {
    expect(pickCompareTarget(cand, [strong])).toMatchObject({ target: strong, index: 0, copies: 1, isEquipped: false, why: '' });
    expect(pickCompareTarget(cand, [undefined])).toMatchObject({ target: undefined, index: -1, why: '' });
  });

  it('two copies: compares with the weaker one, whatever the order', () => {
    expect(pickCompareTarget(cand, [strong, weak])).toMatchObject({ target: weak, index: 1, copies: 2, why: 'weaker of 2' });
    expect(pickCompareTarget(cand, [weak, strong])).toMatchObject({ target: weak, index: 0 });
  });

  it('a free copy is a pure gain; broken gear counts as nothing', () => {
    expect(pickCompareTarget(cand, [strong, undefined])).toMatchObject({ target: undefined, why: 'free slot' });
    const broken = item({ ...strong, uid: 'b', dur: 0 });
    expect(pickCompareTarget(cand, [weak, broken]).target).toBe(broken);
  });

  it('an equipped copy is recognised as itself', () => {
    expect(pickCompareTarget(strong, [weak, strong])).toMatchObject({ target: strong, index: 1, isEquipped: true });
  });

  it('splits deltas into an aligned value and label, with a real minus sign', () => {
    expect(deltaParts('armor', 4)).toEqual({ value: '+4', label: 'Armor' });
    expect(deltaParts('crit', -2)).toEqual({ value: '−2%', label: 'Critical Chance' });
  });
});
