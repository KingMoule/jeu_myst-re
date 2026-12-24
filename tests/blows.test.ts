import { describe, expect, it } from 'vitest';
import { ARMS, BODIES, bodyBlow, mixOf, newStage, stage, WIND_MOST, type Blow } from '../src/render/blows';
import { newGait } from '../src/render/bodylang';

const DT = 1 / 60;
const all: [string, Blow][] = [...Object.entries(ARMS), ...Object.entries(BODIES)];

describe('blows', () => {
  it('draw back, hold still, then go the other way the moment the damage lands', () => {
    for (const [name, k] of all) {
      const b = newGait(0, 0), seen: number[] = [];
      for (let left = 0.6; left > 0; left -= DT) seen.push(stage(k, b, left, 9, 1.6, DT, newStage()).back);
      expect([name, seen[0], seen.at(-1)]).toEqual([name, 0, 1]);
      // held: the last three tenths of the draw do not move
      expect([name, seen.filter((v) => v === 1).length >= Math.floor((k.wind * 0.3) / DT)]).toEqual([name, true]);
      const hit = stage(k, b, 1.6, k.in, 1.6, DT, newStage());
      expect([name, hit.back, hit.hit]).toEqual([name, 0, 1]);
      const s = newStage();
      const lean = (since: number) => mixOf(k, stage(k, b, 1.6, since, 1.6, DT, s), 'lean');
      if (name !== 'bow') expect([name, lean(0) < 0, lean(k.in) > 0]).toEqual([name, true, true]);
      expect([name, stage(k, b, 1.6, k.in + k.hold + k.out, 1.6, DT, newStage())]).toEqual([name, { back: 0, hit: 0, lift: 0 }]);
    }
  });
  it('leave time between two of them, however fast', () => {
    const b = newGait(0, 0);
    expect(stage(ARMS.axe, b, 0.4 * WIND_MOST + 0.01, 9, 0.4, DT, newStage()).back).toBe(0);
    for (const [name, k] of all) expect([name, k.wind + k.in + k.hold + k.out < 1.15]).toEqual([name, true]);
  });
  it('are let down in a moment when the quarry gets away, and not begun when none is to come', () => {
    const b = newGait(0, 0);
    expect(stage(ARMS.sword, b, Infinity, 9, 1.6, DT, newStage()).back).toBe(0);
    stage(ARMS.sword, b, 0.01, 9, 1.6, DT, newStage());
    expect(stage(ARMS.sword, b, Infinity, 9, 1.6, DT, newStage()).back).toBeCloseTo(1 - 8 * DT);
    expect(stage(ARMS.sword, b, Infinity, 9, 1.6, 0.2, newStage()).back).toBe(0);
  });
  it('fit the body', () => {
    expect(bodyBlow('golem', false)).toBe(BODIES.smash);
    expect(bodyBlow('wolf', false)).toBe(BODIES.pounce);
    expect(bodyBlow('wolf', true)).toBe(BODIES.spit);
  });
});
