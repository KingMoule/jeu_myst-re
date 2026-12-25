import { describe, expect, it } from 'vitest';
import { lieOf, stacked } from '../src/ui/cut/safe';
import { UI_SCALES, autoUiScale, nearDesktop, uiScaleFor, uiScaleLabel } from '../src/ui/uiscale';

// (the kit's sheet and the panels' own)
const css = Object.values(import.meta.glob(['../src/ui/kit/kit.css', '../src/ui/style.css', '../src/ui/panels/*.css'], { query: '?raw', import: 'default', eager: true })).join('\n');

describe('interface size', () => {
  it('stays at 100% on common windows and grows on big ones', () => {
    expect(autoUiScale(1280, 720)).toBe(1);
    expect(autoUiScale(1920, 960)).toBe(1); // a 1080p screen with the browser's bars
    expect(autoUiScale(2560, 1300)).toBe(1.25); // 1440p
    expect(autoUiScale(3840, 2000)).toBeGreaterThanOrEqual(1.9); // 4K at 100%
    expect(autoUiScale(390, 844)).toBe(1); // a phone
    expect(autoUiScale(0, 0)).toBe(1);
  });
  it('uses the chosen size, clamped, and auto when unset', () => {
    expect(uiScaleFor(1.3, 1280, 720)).toBe(1.3);
    expect(uiScaleFor(undefined, 2560, 1300)).toBe(1.25);
    expect(uiScaleFor(0, 1280, 720)).toBe(1);
    expect(uiScaleFor(9, 1280, 720)).toBe(2);
    expect(uiScaleFor(NaN, 1280, 720)).toBe(1);
    expect(UI_SCALES[0]).toBe(0);
    expect(uiScaleLabel(0, 2560, 1300)).toBe('Auto (125%)');
    expect(uiScaleLabel(1.15, 1280, 720)).toBe('115%');
  });
  it('every viewport unit in the UI styles goes through --vh/--vw (they undo the zoom)', () => {
    expect(css.length).toBeGreaterThan(1000); // the stylesheet really was read (vite.config: test.css.include)
    const raw = css.replace(/--v[hw]: calc\(1v[hw] \/ var\(--uiz\)\);/g, '');
    expect(raw.match(/(?<![\w-])\d+(\.\d+)?v[hw]\b/g)).toBeNull();
  });
});

describe('two windows at once', () => {
  it('step aside for each other on a small screen only', () => {
    expect([[1280, 720, 1], [1366, 768, 1], [1920, 1080, 1], [1920, 1080, 1.5], [1280, 720, 1.25], [1440, 900, 1]].map(([w, h, k]) => nearDesktop(w, h, k))).toEqual([true, true, false, true, false, false]);
  });
  it('the one opened last lies on top, over the map too; one alone says nothing', () => {
    const both = stacked(['char'], ['char', 'realm']), back = stacked(both, ['realm']), again = stacked(back, ['char', 'realm']);
    expect([both, back, again]).toEqual([['char', 'realm'], ['realm'], ['realm', 'char']]);
    expect(again.map((id) => lieOf(id, again))).toEqual(['under', 'top']);
    expect([lieOf('realm', back), lieOf('inv', ['bigmap', 'inv']), lieOf('bigmap', ['inv', 'bigmap'])]).toEqual([null, 'over', 'over']);
  });
  it('every window that is opened beside another has its places (panels/pairs.css)', () => {
    const rules = css.slice(css.indexOf('Two windows at once'));
    expect(['char', 'skills', 'realm', 'quests', 'station', 'marchbook'].filter((id) => !new RegExp(`data-near\\][^{]*#${id}\\b[^{]*\\{ (--under|--top|--w|left|right|top)`).test(rules))).toEqual([]);
  });
});

describe('rarity without colour', () => {
  it('item cells carry one knife stroke per rarity step above Common', () => {
    for (let r = 1; r <= 5; r++) {
      const rule = css.match(new RegExp(`\\.cell\\.r${r}::after \\{ content: '([^']*)'`));
      expect(rule).not.toBeNull();
      expect(rule![1]).toBe('/'.repeat(r));
    }
  });
});
