import { describe, expect, it } from 'vitest';
import { CLOSE, REACH_FADE, REACH_LEAST, SIGN_SEE, crowdFar, crowdReach, drawBack, easeSign, houseFronts, liftOver, nameGap, onRects } from '../src/render/nameroom';
import { TAG_RADIUS, takePlace } from '../src/render/crowdlod';
import { LabelSpace } from '../src/render/labelspace';
import { TOWN_PLANS } from '../src/data/towns';

describe('who gives way when names meet a town', () => {
  it("a small group's names reach as far as ever, a crowd's less far, without a step", () => {
    for (const d of [0, 9, TAG_RADIUS]) expect(crowdFar(d, crowdReach(5))).toBe(1);
    expect(crowdReach(200)).toBe(REACH_LEAST);
    expect(crowdFar(REACH_LEAST - REACH_FADE, REACH_LEAST)).toBe(1);
    expect(crowdFar(REACH_LEAST, REACH_LEAST)).toBe(0);
    for (let n = 0; n < 60; n += 0.25) expect(crowdReach(n) - crowdReach(n + 0.25)).toBeLessThan(0.11);
    for (let d = 0; d < 20; d += 0.1) {
      const step = crowdFar(d, 12) - crowdFar(d + 0.1, 12);
      expect(step).toBeGreaterThanOrEqual(0);
      expect(step).toBeLessThan(0.06);
    }
  });

  it('close people come up wherever there is room, farther ones ask for some, and a name on screen for less', () => {
    expect(nameGap(false, CLOSE)).toBe(0);
    expect(nameGap(false, 8)).toBeGreaterThan(nameGap(true, 8));
    expect(nameGap(true, 8)).toBeGreaterThan(nameGap(true, 5));
    // 6 px beside a name: held there, not let in there
    const at = (held: boolean, d: number) => {
      const space = new LabelSpace();
      space.reserve(0, 0, 100, 20);
      return takePlace(space, 100 + 6 + 42, 14, 80, 14, false, d, true, 0, 24, nameGap(held, d));
    };
    expect([at(false, 3), at(true, 9), at(false, 9)]).toEqual([true, true, false]);
  });

  it("a station's name over the player turns see-through and comes back, and ends exactly", () => {
    let a = 1;
    for (let i = 0; i < 60; i++) {
      const n = easeSign(a, true, 1 / 60);
      expect(a - n).toBeLessThan(0.12);
      a = n;
    }
    expect(a).toBe(SIGN_SEE);
    for (let i = 0; i < 60; i++) a = easeSign(a, false, 1 / 60);
    expect(a).toBe(1);
  });

  it("the goal's arrow draws back off a station's name, and stays put when it is clear or could not be", () => {
    const sign = { x: 580, y: 45, w: 80, h: 30 };
    const back = drawBack(640, 360, 640, 44, [sign], 18, 110);
    expect(onRects(640 - 18, 44 + back - 18, 640 + 18, 44 + back + 18, [sign])).toBe(false);
    expect(back).toBeLessThan(60);
    expect(drawBack(640, 360, 300, 44, [sign], 18, 110)).toBe(0);
    expect(drawBack(640, 360, 640, 44, [{ x: 0, y: 0, w: 1280, h: 720 }], 18, 110)).toBe(0);
    expect(drawBack(640, 44, 640, 44, [sign], 18, 110)).toBe(0);
  });

  it("the goal's mark goes up over the name it would lie on, and over the next one", () => {
    const low = { x: 100, y: 100, w: 80, h: 16 }, high = { x: 100, y: 76, w: 80, h: 16 };
    expect(liftOver(140, 150, 24, 14, [low])).toBe(0);
    expect(liftOver(140, 110, 24, 14, [low])).toBe(14);
    const up = liftOver(140, 110, 24, 14, [low, high]);
    expect(onRects(128, 110 - up - 14, 152, 110 - up, [low, high])).toBe(false);
  });

  it('knows the house fronts of a starter town and of a drawn one, and looks again when a station comes', () => {
    const solo = { stations: [{ bx: 10, by: 5, w: 4, h: 3 }, { bx: 20, by: 5, w: 2, h: 1 }] };
    const house = (s: { w: number }) => s.w > 2;
    expect(houseFronts(solo, house)).toEqual([{ x0: 10, x1: 14, y: 8, up: 1.1 }]);
    expect(houseFronts(solo, house)).toBe(houseFronts(solo, house));
    solo.stations.push({ bx: 30, by: 5, w: 3, h: 3 });
    expect(houseFronts(solo, house).length).toBe(2);
    const plan = TOWN_PLANS.brindlehollow;
    const drawn = houseFronts({ stations: [{ bx: 0, by: 0, w: 4, h: 3, plot: 'x' }], towns: [{ x: 500, y: 400, plan }] }, house);
    expect(drawn.length).toBe(plan.plots.length);
    const [x, y, w, h] = plan.plots[0].rect;
    expect(drawn[0]).toMatchObject({ x0: 500 + x, x1: 500 + x + w, y: 400 + y + h });
  });
});
