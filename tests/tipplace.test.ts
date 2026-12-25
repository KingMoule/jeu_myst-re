import { describe, expect, it } from 'vitest';
import { heroBox, placeBeside, placeMenu, placeTip, TIP_BESIDE, TIP_FOOT, TIP_GAP, TIP_MARGIN } from '../src/ui/tipplace';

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

describe('placeBeside', () => {
  const bags = { left: 880, top: 330, right: 1260, bottom: 710 };
  it('stands beside the window it speaks of, never on it', () => {
    const at = placeBeside(500, 280, 300, 1280, 720, bags, [])!;
    expect(at.left).toBe(880 - TIP_BESIDE - 280);
    expect(at.top).toBe(720 - TIP_FOOT - 300); // (above the action bar)
  });
  it('takes the side where no other window lies', () => {
    const skills = { left: 700, top: 100, right: 1100, bottom: 600 }, forge = { left: 200, top: 100, right: 690, bottom: 600 };
    expect(placeBeside(300, 280, 200, 1920, 1080, skills, [forge])!.left).toBe(1100 + TIP_BESIDE);
    expect(placeBeside(300, 280, 200, 1300, 1080, skills, [forge])!.left).toBe(700 - TIP_BESIDE - 280);
  });
  it('stays on screen and leaves the action bar free', () => {
    expect(placeBeside(715, 280, 300, 1280, 720, bags, [])!.top).toBe(720 - TIP_FOOT - 300);
    expect(placeBeside(5, 280, 300, 1280, 720, bags, [])!.top).toBe(TIP_MARGIN);
  });
  it('never lies on you, in the middle of the view', () => {
    for (const [vw, vh] of [[1280, 720], [1024, 576], [1600, 900], [1920, 1080]])
      for (const h of [120, 220, 300, 420])
        for (let py = 340; py < vh; py += 20) {
          const own = { ...bags, left: vw - 400, right: vw - 20 }, hero = heroBox(vw, vh), at = placeBeside(py, 262, h, vw, vh, own, [], hero)!;
          const on = at.left < hero.right && at.left + 262 > hero.left && at.top < hero.bottom && at.top + h > hero.top;
          expect(on, `${vw}x${vh}, ${h} high, at ${py}`).toBe(false);
        }
    // (a window that hides you already: the slip keeps its place beside its own)
    expect(placeBeside(500, 280, 300, 1280, 720, bags, [{ left: 560, top: 100, right: 700, bottom: 420 }], heroBox(1280, 720))!.left).toBe(880 - TIP_BESIDE - 280);
  });
  it('gives up where neither side has room', () => {
    expect(placeBeside(300, 280, 200, 800, 600, { left: 100, top: 50, right: 700, bottom: 500 }, [])).toBeNull();
  });
});
