import { describe, expect, it } from 'vitest';
import { refLabelBelow } from '../src/ui/charts';

describe('chart reference label', () => {
  it('goes under the line when the series runs just above it at the right edge', () => {
    expect(refLabelBelow([92, 95, 96], 100, 10, 200)).toBe(true);
  });
  it('stays above the line when the series runs just below it, or is far away', () => {
    expect(refLabelBelow([104, 108], 100, 10, 200)).toBe(false);
    expect(refLabelBelow([30, 40], 100, 10, 200)).toBe(false);
  });
  it('never leaves the plot: under the line at the top, over it at the bottom', () => {
    expect(refLabelBelow([], 15, 10, 200)).toBe(true);
    expect(refLabelBelow([185, 190], 195, 10, 200)).toBe(false);
  });
});
