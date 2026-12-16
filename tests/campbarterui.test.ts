import { describe, expect, it } from 'vitest';
import { barterQtySlots } from '../src/ui/campbarter';

describe('Campfire barter dialog: quantity slots', () => {
  it('keeps one / five / all in fixed columns, leaving a slot empty instead of shifting the others', () => {
    expect(barterQtySlots(1)).toEqual([1, 0, 0]);
    expect(barterQtySlots(3)).toEqual([1, 0, 3]);
    expect(barterQtySlots(5)).toEqual([1, 0, 5]);
    expect(barterQtySlots(6)).toEqual([1, 5, 6]);
    expect(barterQtySlots(10)).toEqual([1, 5, 10]);
  });
});
