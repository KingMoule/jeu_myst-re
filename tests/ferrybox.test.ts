import { describe, expect, it } from 'vitest';
import { AIRS, BEATS, columns, hint, homeward, remember, remembered, score, turn } from '../src/ui/ferrybox';
import { RATE, STEP_MS, windBox } from '../src/audio/ferrybox';
import type { PlayerState } from '../src/game/state';

const home = [0, 0, 0];
describe('the ferryman’s box', () => {
  for (const air of AIRS) it(air.name + ' has one restoration and a playable score at every offset', () => {
    const goal = columns(air, home);
    expect(columns(air, air.start)).not.toEqual(goal);
    const solutions = [];
    let mismatches = 0;
    for (let n = 0; n < BEATS ** 3; n++) {
      const d = [n % 8, (n >> 3) % 8, n >> 6];
      const c = columns(air, d);
      if (c.every((v, i) => v === goal[i])) solutions.push(d);
      if (score(air, d).some((chord, i) => chord.length !== c[i] || !chord.every(Number.isFinite))) mismatches++;
    }
    expect(solutions).toEqual([home]);
    expect(mismatches).toBe(0);
  });

  it('gives an exact shortest correction in either direction, including wraparound', () => {
    expect(turn(0, -1)).toBe(7);
    expect(turn(7, 1)).toBe(0);
    expect(hint([0, 7, 5])).toBe('Turn the middle roll right 1 step.');
    expect(hint([0, 0, 4])).toBe('Turn the bottom roll left 4 steps.');
    for (const air of AIRS) {
      const d = [...air.start];
      for (let i = 0; i < 3 && d.some(Boolean); i++) {
        const [, row, dir, n] = hint(d).match(/the (\w+) roll (\w+) (\d+)/)!;
        const r = ['top', 'middle', 'bottom'].indexOf(row);
        d[r] = turn(d[r], Number(n) * (dir === 'left' ? -1 : 1));
      }
      expect(d).toEqual(home);
    }
  });

  it('uses the actual leading kind per trade without mutating old or tied records', () => {
    const p = {} as PlayerState;
    const first = homeward(p);
    expect(first.sources).toEqual([]);
    expect(first.beats).toHaveLength(8);
    expect(p).toEqual({});
    p.lore = { n: { tree_pine: 3, tree_oak: 3, fish_trout: 2, fake: 999 }, dry: {}, found: [] };
    const before = JSON.stringify(p);
    expect(homeward(p).sources).toEqual(['Pine lore', 'Trout lore']);
    expect(homeward(p).beats).not.toEqual(first.beats);
    expect(JSON.stringify(p)).toBe(before);
    p.lore.n.tree_oak++;
    expect(homeward(p).sources[0]).toBe('Oak lore');
  });

  it('renders audible, finite plucks with headroom and a quiet ending', () => {
    for (const beats of [...AIRS.map(a => score(a, home)), homeward({} as PlayerState).beats]) {
      const samples = windBox(beats);
      expect(samples.length).toBeGreaterThan(RATE * STEP_MS * BEATS / 1000);
      const peak = samples.reduce((p, x) => Math.max(p, Math.abs(x)), 0);
      expect(peak).toBeGreaterThan(0.02);
      expect(peak).toBeLessThan(0.8);
      expect(Math.abs(samples[samples.length - 1])).toBeLessThan(0.001);
    }
  });

  it('only unions replay marks and tolerates unavailable, full or corrupted storage', () => {
    let raw = '4';
    const store = { getItem: () => raw, setItem: (_: string, v: string) => { raw = v; } };
    expect(remember(store, 1)).toBe(true);
    expect(remembered(store)).toBe(5);
    for (raw of ['-1', '8', '1.5', 'undefined']) expect(remembered(store)).toBe(0);
    const fail = (): never => { throw Error('refused'); };
    for (const s of [null, { getItem: fail, setItem: fail }]) {
      expect(remembered(s)).toBe(0);
      expect(remember(s, 1)).toBe(false);
    }
  });
});
