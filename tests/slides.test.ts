import { describe, expect, it } from 'vitest';
import { moreOf } from '../src/ui/kit/slides';

describe('a line that slides says on which side there is more', () => {
  it('to the right at its start, on both sides midway, to the left at its end', () => {
    expect(moreOf(0, 300, 500)).toBe('right');
    expect(moreOf(100, 300, 500)).toBe('left right');
    expect(moreOf(200, 300, 500)).toBe('left');
  });
  it('a line that fits says nothing, nor does a fraction of a pixel', () => {
    expect(moreOf(0, 300, 300)).toBe('');
    expect(moreOf(0.5, 300, 301)).toBe('');
    expect(moreOf(199.4, 300, 500)).toBe('left');
  });
});
