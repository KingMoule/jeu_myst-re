import { describe, expect, it } from 'vitest';

/**
 * Windows 10 (still a common desktop) draws Emoji 13+ as empty boxes: the game's icons must stay within what it
 * shows. Emoji 12 from the U+1FA70 block render there (checked on Windows 10 22H2); anything newer must not be used.
 */
const SOURCES = import.meta.glob<string>(['../src/**/*.ts', '../index.html'], { query: '?raw', import: 'default', eager: true });
const OK_IN_BLOCK = new Set([0x1fa70, 0x1fa71, 0x1fa72, 0x1fa73, 0x1fa78, 0x1fa79, 0x1fa7a, 0x1fa80, 0x1fa81, 0x1fa82, 0x1fa90, 0x1fa91, 0x1fa92, 0x1fa93, 0x1fa94, 0x1fa95]);
const NEWER_ELSEWHERE = new Set([0x1f972, 0x1f977, 0x1f978, 0x1f6d6, 0x1f6d7, 0x1f9cb, 0x1f90c, 0x1f6fb, 0x1f6fc]);

describe('icons', () => {
  it('use no emoji that Windows 10 cannot draw', () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(50);
    const bad: string[] = [];
    for (const [f, s] of Object.entries(SOURCES)) {
      for (const ch of s) {
        const c = ch.codePointAt(0)!;
        if ((c >= 0x1fa70 && c <= 0x1faff && !OK_IN_BLOCK.has(c)) || NEWER_ELSEWHERE.has(c)) bad.push(`${f}: U+${c.toString(16)}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
