import { describe, expect, it } from 'vitest';
import { iconLabel, isIconOnly, labelFromTitle } from '../src/ui/a11y';

const raw = (m: Record<string, unknown>) => Object.values(m)[0] as string;
const ui = raw(import.meta.glob('../src/ui/ui.ts', { query: '?raw', import: 'default', eager: true }));

describe('icon-only controls get an English name', () => {
  it('tells icons from words', () => {
    expect(isIconOnly('✕')).toBe(true);
    expect(isIconOnly('🎒B')).toBe(true);
    expect(isIconOnly('⚙')).toBe(true);
    expect(isIconOnly('◀ 12')).toBe(true);
    expect(isIconOnly('Sort')).toBe(false);
    expect(isIconOnly('▲ Chat')).toBe(false);
    expect(isIconOnly('Buy 10')).toBe(false);
  });

  it('drops the key hint from a hover title', () => {
    expect(labelFromTitle('Bags (B)')).toBe('Bags');
    expect(labelFromTitle('Open map (M)')).toBe('Open map');
    expect(labelFromTitle('Report a bug or give feedback')).toBe('Report a bug or give feedback');
  });

  it('labels close buttons and titled icons, leaves worded or labelled ones alone', () => {
    expect(iconLabel({ text: '✕', close: true })).toBe('Close');
    expect(iconLabel({ text: '🛡', title: 'Character (C)' })).toBe('Character');
    expect(iconLabel({ text: 'Sort', title: 'Sort your bags' })).toBe('');
    expect(iconLabel({ text: '✕', close: true, aria: 'Close the vault' })).toBe('');
    expect(iconLabel({ text: '◆' })).toBe('');
  });

  it('every menubar button carries its own aria-label and a phone caption', () => {
    const bar = ui.slice(ui.indexOf('<div id="menubar">'), ui.indexOf('<div id="hudright">'));
    const buttons = bar.match(/<button[^>]*>.*?<\/button>/g) ?? [];
    expect(buttons.length).toBeGreaterThanOrEqual(7);
    for (const b of buttons) {
      expect(b).toMatch(/aria-label="[A-Z][a-z]/);
      expect(b).toMatch(/<span class="lb">\w+<\/span>/);
    }
  });
});
