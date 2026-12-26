import { describe, expect, it } from 'vitest';
import type { ChainRun, Monster } from '../src/game/game';
import { YOKE_ROWS } from '../src/render/foes';
import { CHAIN_LINKS, chainWindup, linkAt, posed, type LinkAt } from '../src/render/hazards';
import { CHAIN_WIDE } from '../src/game/wild/yoked';

const run = (off: number, wind = 1): ChainRun => ({ lead: 1, x0: 0, y0: 0, ux: 1, uy: 0, len: 8, off, wind, at: 0, hit: [] });
const beast = (o: Partial<Monster> = {}): Monster => ({ id: 1, def: { shape: 'yoke' }, ...o }) as Monster;

describe('the look of a yoked pair', () => {
  it('has five frames of one size', () => {
    expect(YOKE_ROWS).toHaveLength(5);
    for (const f of YOKE_ROWS) {
      expect(f).toHaveLength(YOKE_ROWS[0].length);
      for (const r of f) expect(r).toHaveLength(YOKE_ROWS[0][0].length);
    }
  });

  it('walks, then runs with its head down, then lies on its chin', () => {
    expect(posed(beast(), 10, 0)).toBe(-1);
    expect(posed(beast({ chain: run(11) }), 10, 0)).toBe(-1); // (walking apart still)
    const c = beast({ chain: run(10) });
    expect(new Set([0, 0.1, 0.2, 0.3].map((t) => posed(c, 10, t + 0.01)))).toEqual(new Set([2, 3]));
    expect(posed(c, 10, 0.11, true)).toBe(2); // (held still, its legs do not run on)
    expect(posed(beast({ sprawlUntil: 12, chain: run(10) }), 11, 0)).toBe(4);
    expect(posed(beast({ sprawlUntil: 12 }), 12, 0)).toBe(-1);
  });

  it('fills the lane while they walk apart, and no longer', () => {
    expect(chainWindup(5, beast())).toBe(-1);
    const m = beast({ chain: run(10, 2) });
    expect(chainWindup(7, m)).toBe(0);
    expect(chainWindup(9, m)).toBeCloseTo(0.5);
    expect(chainWindup(10, m)).toBe(-1);
  });

  it('hangs its chain to the ground between two that stand near, and pulls it straight as they run', () => {
    const at = (i: number, d: number, taut = false): LinkAt => linkAt(i, 0, 0, d, 0, 0.4, 0.4, taut, { x: 0, y: 0, h: 0, yaw: 0 });
    const mid = CHAIN_LINKS / 2;
    expect(at(mid, 1.5).h).toBeLessThan(0.05);
    for (const [d, taut] of [[CHAIN_WIDE, false], [CHAIN_WIDE - 1, true], [CHAIN_WIDE + 1, false]] as const)
      for (let i = 0; i < CHAIN_LINKS; i++) {
        const l = at(i, d, taut);
        expect(l.h).toBeCloseTo(0.4);
        expect(l.y).toBeCloseTo(0);
        expect(l.yaw).toBeCloseTo(0);
      }
    for (const d of [0, 0.5, 1.5, 3, 4.9]) {
      for (let i = 0; i < CHAIN_LINKS; i++) for (const v of Object.values(at(i, d))) expect(Number.isFinite(v)).toBe(true);
      // (its ends keep to the two collars)
      expect(Math.abs(at(0, d).y)).toBeLessThan(0.25);
      expect(at(0, d).x).toBeLessThan(at(CHAIN_LINKS - 1, d).x + 1e-9);
    }
  });
});
