import { describe, expect, it } from 'vitest';

/** HUD layout guards: the goal card used to sit at a fixed `top` and covered the season line under the minimap. */
const raw = (m: Record<string, unknown>) => Object.values(m)[0] as string;
const css = raw(import.meta.glob('../src/ui/style.css', { query: '?raw', import: 'default', eager: true }));
const ui = raw(import.meta.glob('../src/ui/ui.ts', { query: '?raw', import: 'default', eager: true }));
/** Every declaration block for a selector that starts with `sel {` (desktop and media queries). */
const blocks = (sel: string) => [...css.matchAll(new RegExp(`(^|\\n)\\s*${sel.replace('#', '\\#')} \\{([^}]*)\\}`, 'g'))].map((m) => m[2]);

describe('right HUD column', () => {
  it('the minimap box and the goal card share one stacking column, map first', () => {
    const col = ui.slice(ui.indexOf('<div id="hudright">'));
    expect(col.indexOf('id="mapbox"')).toBeGreaterThan(0);
    expect(col.indexOf('id="goals"')).toBeGreaterThan(col.indexOf('id="mapbox"'));
    expect(blocks('#hudright').some((b) => /flex-direction:\s*column/.test(b))).toBe(true);
  });

  it('neither box is pinned at a fixed top of its own (they follow the column)', () => {
    for (const sel of ['#goals', '#mapbox']) {
      const bs = blocks(sel);
      expect(bs.length).toBeGreaterThan(0);
      for (const b of bs) {
        expect(b).not.toMatch(/(^|;)\s*top:/);
        expect(b).not.toMatch(/position:\s*absolute/);
      }
    }
  });
});

describe('phone toasts', () => {
  it('keep to the lane left of the goal card while it is up and no sheet is open', () => {
    const rule = css.split('\n').find((l) => l.includes('#goals[style*="block"]) ~ #toasts {')) ?? '';
    expect(rule).toContain('#ui:not(:has(.panel.open))');
    // the lane ends 8px before the right column: its width and right margin, plus 8px between and 8px on the left
    const col = blocks('#hudright').find((b) => /right: 8px/.test(b) && /width: 124px/.test(b));
    expect(col).toBeTruthy();
    expect(rule).toContain(`100 * var(--vw) - ${124 + 8 + 8 + 8}px`);
    // what the rule leans on: the card is shown by an inline display, and the toasts follow the column in the page
    expect(ui).toContain("el.style.display = 'block'");
    expect(ui.indexOf('<div id="toasts"')).toBeGreaterThan(ui.indexOf('<div id="hudright">'));
  });
});

describe('phone on its side', () => {
  it('keeps the event banners in the lane left of the goal card, as the toasts', () => {
    const side = css.slice(css.indexOf('@media (min-width: 540px) and (pointer: coarse) and (max-height: 500px)'));
    const rule = side.split('\n').find((l) => l.includes('#rift, #wboss, #cvhud {')) ?? '';
    expect(rule).toContain('left: 8px');
    expect(rule).toContain('transform: none');
    // the column's own width (--gw), 8px on its right, 8px between, 8px on the left
    expect(rule).toContain('width: calc(100 * var(--vw) - 24px - var(--gw))');
    expect(side).toContain('#hudright { width: var(--gw);');
  });
});
