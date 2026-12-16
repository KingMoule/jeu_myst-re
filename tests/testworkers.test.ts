import { describe, expect, it } from 'vitest';
import { testWorkers } from '../vitest.workers';

describe('load-aware test workers', () => {
  it('uses cores - 1 on an idle machine', () => {
    expect(testWorkers(8, 0)).toBe(7);
    expect(testWorkers(4, 0.4)).toBe(3);
  });
  it('gives up the cores other processes keep busy', () => {
    expect(testWorkers(8, 3.2)).toBe(4);
    expect(testWorkers(4, 2.5)).toBe(1);
  });
  it('never drops below one worker', () => {
    expect(testWorkers(4, 12)).toBe(1);
    expect(testWorkers(1, 0)).toBe(1);
    expect(testWorkers(2, NaN)).toBe(1);
  });
});
