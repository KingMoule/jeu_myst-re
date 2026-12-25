import { describe, expect, it } from 'vitest';
import { UI_SCALES, autoUiScale, uiScaleFor, uiScaleLabel } from '../src/ui/uiscale';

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

describe('rarity without colour', () => {
  it('item cells carry one knife stroke per rarity step above Common', () => {
    for (let r = 1; r <= 5; r++) {
      const rule = css.match(new RegExp(`\\.cell\\.r${r}::after \\{ content: '([^']*)'`));
      expect(rule).not.toBeNull();
      expect(rule![1]).toBe('/'.repeat(r));
    }
  });
});

describe('a station that waits under a sheet', () => {
  it('is no longer what the bags answer to', async () => {
    const { stationWaits } = await import('../src/ui/cut/safe');
    expect(stationWaits('panel inv station wide', false)).toBe(false);
    for (const id of ['char', 'skills', 'realm', 'quests']) expect(stationWaits(`panel inv station ${id} wide`, true), id).toBe(true);
    // (a person's card stands beside it where there is room)
    expect(stationWaits('panel inv station profile', false)).toBe(true);
    expect(stationWaits('panel inv station profile', true)).toBe(false);
  });
});
