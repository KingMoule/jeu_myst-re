import { describe, expect, it } from 'vitest';
import { placeTip, TIP_GAP, TIP_MARGIN } from '../src/ui/tipplace';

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
