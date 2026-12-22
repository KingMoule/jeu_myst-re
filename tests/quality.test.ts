import { describe, expect, it } from 'vitest';
import { FAST_FOR, FORGET, MAX_WAIT, qualityStep, SLOW_FOR, type QualityState } from '../src/render/three/quality';

const fresh = (): QualityState => ({ quality: 3, slow: 0, fast: 0, ups: 0, sinceUp: Infinity, spell: { t: 0, n: 0, slow: 0, fast: 0 } });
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
    // and again after another slow spell: the first step waits twice as long, the next ones do not
    run(s, 1 / 20, 60);
    expect(s.quality).toBe(0);
    expect(run(s, 1 / 60, FAST_FOR * 2 - 2)).toEqual([]);
    run(s, 1 / 60, FAST_FOR * 2 + 4);
    expect(s.quality).toBe(3);
  });

  it('a load that keeps coming back costs the picture only while it lasts', () => {
    const s = fresh();
    // 6 s at 30 fps every 40 s for ten minutes (it used to stay at 0 for the rest of the session)
    for (let i = 0; i < 15; i++) (run(s, 1 / 30, 6), run(s, 1 / 60, 34));
    expect(s.quality).toBeLessThan(3);
    run(s, 1 / 60, MAX_WAIT + FAST_FOR * 3);
    expect(s.quality).toBe(3);
  });

  it('waits longer after each climb that failed, however late it failed (a device on the edge seldom seesaws)', () => {
    const s = fresh();
    run(s, 1 / 20, 5);
    expect(s.quality).toBe(2);
    const waits: number[] = [];
    for (let i = 0; i < 6; i++) {
      let t = 0;
      for (; s.quality < 3 && t < 1000; t += 1) run(s, 1 / 60, 1);
      waits.push(t);
      run(s, 1 / 60, 70); // it holds for over a minute, then fails
      run(s, 1 / 20, 5);
      expect(s.quality).toBe(2);
    }
    for (let i = 0; i < 6; i++) expect(Math.abs(waits[i] - Math.min(MAX_WAIT, FAST_FOR * 2 ** i))).toBeLessThan(6);
    // one that held for ten minutes wipes the slate
    run(s, 1 / 60, MAX_WAIT + 5 + FORGET);
    run(s, 1 / 20, 5);
    expect(s.ups).toBe(1);
  });

  it('stalls among fast frames never cost quality (another program on the same graphics card)', () => {
    const s = fresh();
    // every third frame waits 50 ms, the rest are fast: the old per-frame count dropped a level within seconds
    for (let i = 0; i < 6000; i++) expect(qualityStep(s, i % 3 ? 1 / 100 : 0.05)).toBe(0);
    expect(s.quality).toBe(3);
  });

  it('a middling device (45 fps) neither drops nor climbs', () => {
    const s = fresh();
    s.quality = 2;
    expect(run(s, 1 / 45, 120)).toEqual([]);
  });
});
