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

describe('test workers on Windows and by hand', () => {
  it('uses a quarter of the cores on Windows, where the load average is always 0', () => {
    expect(testWorkers(16, 0, 'win32')).toBe(4);
    expect(testWorkers(2, 0, 'win32')).toBe(1);
  });
  it('HM_TEST_WORKERS wins when it is a number of at least 1', () => {
    expect(testWorkers(16, 0, 'win32', '2')).toBe(2);
    expect(testWorkers(8, 0, 'linux', '6')).toBe(6);
    expect(testWorkers(8, 0, 'linux', 'x')).toBe(7);
    expect(testWorkers(8, 0, 'linux', '0')).toBe(7);
  });
});
