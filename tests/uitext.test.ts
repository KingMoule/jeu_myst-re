import { describe, expect, it } from 'vitest';
import { fmtGold } from '../src/core/util';
import { unitHtml } from '../src/ui/kit/kit';
import { coinHtml, keepTogether, plural, urgentSummary } from '../src/ui/text';

describe('interface wording helpers (polish-ui1)', () => {
  it('plural: the count and the word that fits it', () => {
    expect(plural(1, 'guest')).toBe('1 guest');
    expect(plural(0, 'guest')).toBe('0 guests');
    expect(plural(3, 'death')).toBe('3 deaths');
    expect(plural(1204, 'kill')).toBe('1,204 kills');
    expect(plural(2, 'wolf', 'wolves')).toBe('2 wolves');
  });

  it('keepTogether: no ordinary space is left to break on', () => {
    const s = keepTogether('2d 17h left');
    expect(s).toBe('2d 17h left');
    expect(s.includes(' ')).toBe(false);
  });

  it('urgentSummary: quiet without urgent notices, else the count and the soonest end', () => {
    expect(urgentSummary([], 0)).toBe('');
    expect(urgentSummary([{ expiresAt: 100 }], 0)).toBe('');
    expect(urgentSummary([{ from: 'camp', expiresAt: 100 }, { expiresAt: 10 }], 0)).toBe('1 urgent · ends in 1m 40s');
    expect(urgentSummary([{ from: 'camp', expiresAt: 8000 }, { from: 'boss', expiresAt: 725 }], 0)).toBe('2 urgent · first ends in 12m 5s');
    expect(urgentSummary([{ from: 'camp', expiresAt: 5 }], 60)).toBe('1 urgent · ends in 0s');
  });
  it('an amount of gold never reads as a weight', () => {
    expect(fmtGold(950)).toBe('950g');
    expect(fmtGold(26_012.4)).toBe('26,012g');
    expect(fmtGold(999_999)).toBe('999,999g');
    expect(fmtGold(1_250_000)).toBe('1.25M gold');
    for (const n of [0, 5, 999, 26e3, 999_999.4, 999_999.6, 3e6, 4.2e9]) expect(fmtGold(n), String(n)).not.toMatch(/[A-Z]g/);
    expect(coinHtml(26_012)).toBe('26,012<i>g</i>');
    expect(coinHtml(1_250_000)).toBe('1.25M<i>gold</i>');
    expect(unitHtml(fmtGold(26_012)), 'in the big capitals the unit stays small').toBe('26,012<i class="k-g">g</i>');
    expect(unitHtml(fmtGold(1_250_000))).toBe('1.25M<i class="k-g">gold</i>');
  });
});
