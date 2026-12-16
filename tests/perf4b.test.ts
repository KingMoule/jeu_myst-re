import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { MATERIALS } from '../src/data/items';
import { CURIO_WISH_SPAN, curioWants, richCurioWish } from '../src/game/lore';
import { CURIO_IDS, CURIO_RICH_GOLD } from '../src/data/lore';

describe('Perf 4b: offline catch-up shortcuts stay exact', () => {
  it("a buyer's holdings keep their cap when trades grow lines they already hold", () => {
    const g = new Game(newGame('Perf4bHeld'));
    const [b, s] = g.s.agents;
    const real = MATERIALS.slice(0, 14).map((m) => m.id);
    expect(real.length).toBeGreaterThan(10);
    for (let k = 0; k < 3; k++) for (const m of real) g.sim.onTrade(m, 10, 2, b.id, s.id);
    const h = b.spec!.held!;
    expect(Object.keys(h).length).toBeLessThanOrEqual(10);
    expect(Object.values(h).every((v) => Number.isFinite(v) && v > 0)).toBe(true);
    // a line already held grows in place
    const k = Object.keys(h)[0];
    const before = h[k];
    g.sim.onTrade(k, 10, 3, b.id, s.id);
    expect(b.spec!.held![k]).toBe(before + 3);
  });

  it("a wealthy adventurer's wished-for curio moves on after a while (no bid sits for good)", () => {
    const g = new Game(newGame('Perf4b'));
    const a = g.s.agents[0];
    a.personality = 'grinder';
    a.gold = CURIO_RICH_GOLD + 10;
    const at = (now: number) => {
      const n: Record<string, number> = {};
      curioWants(a, n, now);
      return Object.keys(n);
    };
    const t0 = CURIO_WISH_SPAN * 10;
    expect(at(t0)).toEqual([richCurioWish(a, t0)]);
    expect(at(t0 + CURIO_WISH_SPAN - 1)).toEqual(at(t0));
    const next = at(t0 + CURIO_WISH_SPAN)[0];
    expect(next).not.toBe(at(t0)[0]);
    expect(CURIO_IDS.indexOf(next)).toBe((CURIO_IDS.indexOf(at(t0)[0]) + 1) % CURIO_IDS.length);
    // over a long stretch every curio gets its turn with someone
    const seen = new Set<string>();
    for (let i = 0; i < CURIO_IDS.length; i++) seen.add(richCurioWish(a, i * CURIO_WISH_SPAN));
    expect(seen.size).toBe(CURIO_IDS.length);
  });

});
