import { describe, expect, it } from 'vitest';
import { FAST_FOR, HOLD_FOR, MAX_UPS, qualityStep, SLOW_FOR, type QualityState } from '../src/render/three/quality';

const fresh = (): QualityState => ({ quality: 3, slow: 0, fast: 0, ups: 0, sinceUp: Infinity });
function run(s: QualityState, dt: number, secs: number) {
  const changes: number[] = [];
  for (let t = 0; t < secs; t += dt) {
    const c = qualityStep(s, dt);
    if (c) changes.push(c);
  }
  return changes;
}

describe('adaptive quality', () => {
  it('steps down after a few seconds of slow frames, one step at a time, never below 0', () => {
    const s = fresh();
    expect(run(s, 1 / 25, SLOW_FOR - 0.5)).toEqual([]);
    expect(run(s, 1 / 25, 1)).toEqual([-1]);
    run(s, 1 / 20, 60);
    expect(s.quality).toBe(0);
  });

  it('ignores hitches and keeps quality on fast frames at the top', () => {
    const s = fresh();
    for (let i = 0; i < 50; i++) qualityStep(s, 0.5);
    expect(s.quality).toBe(3);
    expect(run(s, 1 / 60, 60)).toEqual([]);
  });

  it('climbs all the way back after a long fast run (a passing load never costs the picture for good)', () => {
    const s = fresh();
    run(s, 1 / 20, 60); // down to 0
    expect(s.quality).toBe(0);
    expect(run(s, 1 / 60, FAST_FOR - 1)).toEqual([]);
    expect(run(s, 1 / 60, 2)).toEqual([1]);
    run(s, 1 / 60, FAST_FOR * 3);
    expect(s.quality).toBe(3);
    // and again after another slow spell: climbs that held are not counted
    run(s, 1 / 60, HOLD_FOR);
    run(s, 1 / 20, 60);
    expect(s.quality).toBe(0);
    run(s, 1 / 60, FAST_FOR * 4);
    expect(s.quality).toBe(3);
  });

  it('gives up climbing after MAX_UPS climbs that did not hold (a device on the edge never seesaws)', () => {
    const s = fresh();
    run(s, 1 / 20, 5);
    expect(s.quality).toBe(2);
    for (let i = 0; i < 6; i++) (run(s, 1 / 60, FAST_FOR + 1), s.quality === 3 && run(s, 1 / 20, 5));
    expect(s.ups).toBe(MAX_UPS);
    expect(s.quality).toBe(2);
    expect(run(s, 1 / 60, FAST_FOR * 4)).toEqual([]);
  });

  it('a middling device (45 fps) neither drops nor climbs', () => {
    const s = fresh();
    s.quality = 2;
    expect(run(s, 1 / 45, 120)).toEqual([]);
  });
});
