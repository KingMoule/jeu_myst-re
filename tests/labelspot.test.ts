import { describe, expect, it } from 'vitest';
import { labelSpot } from '../src/render/labelspot';
import { edgePoint } from '../src/game/goalmarker';

const HH = 8, R = 19;
/** Whether the label's box stays off the arrow's disc (as a square: stricter). */
const clear = (x: number, y: number, ex: number, ey: number, hw: number) => Math.abs(x - ex) >= hw + R - 0.1 || Math.abs(y - ey) >= HH + R - 0.1;

describe('the off-screen marker and its label', () => {
  it('the label never lies over the arrow nor off the screen, in any direction, on a phone or a desktop', () => {
    for (const [w, h, pad] of [[320, 568, 30], [360, 844, 30], [812, 375, 44], [1280, 720, 44]])
      for (const hw of [20, 42, 75, 110])
        for (let a = 0; a < 360; a += 3) {
          const ang = (a * Math.PI) / 180;
          const [ex, ey] = edgePoint(w / 2, h / 2, Math.cos(ang), Math.sin(ang), w, h, pad)!;
          const [x, y] = labelSpot(ex, ey, ang, hw, HH, R, w, h);
          const what = `${w}x${h} hw ${hw} at ${a}`;
          expect(clear(x, y, ex, ey, hw), what).toBe(true);
          expect(x - hw >= 0 && x + hw <= w && y - HH >= 0 && y + HH <= h, what).toBe(true);
        }
  });

  it('sits beside a sideways arrow, and moves above or below when a HUD panel is there', () => {
    expect(labelSpot(330, 450, 0, 42, HH, R, 360, 844)).toEqual([330 - 42 - R, 450]);
    const panel = { x: 200, y: 436, w: 80, h: 40 };
    const [x, y] = labelSpot(330, 450, 0, 42, HH, R, 360, 844, [panel]);
    expect([x, y]).toEqual([360 - 42 - 4, 450 - HH - R]);
    // everything covered: still clear of the arrow
    const [cx, cy] = labelSpot(330, 450, 0, 42, HH, R, 360, 844, [{ x: 0, y: 0, w: 360, h: 844 }]);
    expect(clear(cx, cy, 330, 450, 42)).toBe(true);
  });
});
