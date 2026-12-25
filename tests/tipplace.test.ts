import { describe, expect, it } from 'vitest';
import { besideMenu, placeMenu, placeTip, TIP_GAP, TIP_MARGIN } from '../src/ui/tipplace';

describe('placeTip', () => {
  it('sits right of the pointer when it fits', () => {
    expect(placeTip(100, 300, 200, 100, 1366, 768)).toEqual({ left: 100 + TIP_GAP, top: 250 });
  });
  it('flips to the left of the pointer near the right edge instead of covering it', () => {
    const at = placeTip(1900, 600, 300, 400, 2048, 1050);
    expect(at.left + 300).toBeLessThanOrEqual(1900 - TIP_GAP);
    expect(at.left).toBe(1900 - TIP_GAP - 300);
  });
  it('stays inside the window vertically', () => {
    expect(placeTip(100, 10, 200, 300, 1366, 768).top).toBe(TIP_MARGIN);
    expect(placeTip(100, 760, 200, 300, 1366, 768).top).toBe(768 - 300 - TIP_MARGIN);
  });
  it('keeps a wide tooltip on a narrow phone screen', () => {
    const at = placeTip(200, 400, 340, 80, 390, 844);
    expect(at.left).toBeGreaterThanOrEqual(TIP_MARGIN);
    expect(at.left + 340).toBeLessThanOrEqual(390 - TIP_MARGIN);
  });
  it('never goes off the left edge even when wider than the window', () => {
    expect(placeTip(50, 100, 500, 80, 390, 844).left).toBe(TIP_MARGIN);
  });
});

describe('placeMenu', () => {
  it('is on screen and never under the pointer, wherever the click was: desktop, small window, phone', () => {
    for (const [vw, vh] of [[1366, 768], [800, 500], [390, 844], [320, 568]])
      for (const [w, h] of [[165, 90], [220, 170], [250, 215]])
        for (let px = 1; px < vw; px += 7)
          for (let py = 1; py < vh; py += 7) {
            const { left, top } = placeMenu(px, py, w, h, vw, vh);
            const under = px >= left && px <= left + w && py >= top && py <= top + h;
            expect(under, `${vw}x${vh} ${w}x${h} at ${px},${py}`).toBe(false);
            expect(left >= 0 && top >= 0 && left + w <= vw && top + h <= vh, `on screen, ${vw}x${vh} ${w}x${h} at ${px},${py}`).toBe(true);
          }
  });
});

it('a tooltip beside a menu leaves the menu free, above it or below it', () => {
  expect(besideMenu(500, 200, 300, 844)).toEqual({ menu: 500, tip: 500 - TIP_MARGIN - 300 });
  expect(besideMenu(60, 200, 300, 844)).toEqual({ menu: 60, tip: 260 + TIP_MARGIN });
  // no room on either side: the menu goes down under it
  const mid = besideMenu(300, 200, 380, 844);
  expect(mid.menu).toBeGreaterThanOrEqual(mid.tip + 380);
  // more than the screen holds: the menu is still whole
  expect(besideMenu(300, 200, 800, 844).menu + 200).toBeLessThanOrEqual(844);
});
