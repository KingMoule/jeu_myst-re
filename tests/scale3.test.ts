import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame, packSave, saveJson } from '../src/game/save';
import { REALM_CAP } from '../src/game/sim';

// Scale 3 budgets (docs/SCALING.md, phase 0 step 6): the realm core must hold a much bigger crowd than REALM_CAP
// before the cap may rise. Light versions run in every `npm test`; the full ones with SCALE=1 (about a minute):
//   SCALE=1 npx vitest run tests/scale3.test.ts
// Thresholds are generous (CI machines are slow); the measured numbers are printed to compare runs.
const full = !!(globalThis as any).process?.env?.SCALE;
const SEED = 7;

/** A realm grown past its cap by hand (arrivals stop at REALM_CAP; addAgent itself does not check it). */
function crowd(n: number): Game {
  const g = new Game(newGame('Scale', SEED), SEED);
  while (g.s.agents.length < n) g.sim.addAgent(1 + (g.s.agents.length % 60), true);
  return g;
}

/** Live play at the real fixed step with two in five adventurers online (a busy hour): average and worst ms/step. */
function live(g: Game, steps: number) {
  g.s.agents.forEach((a, i) => {
    if (i % 5 < 2) a.toggleAt = g.now;
  });
  for (let i = 0; i < 60; i++) g.update(1 / 30);
  let worst = 0;
  const t = performance.now();
  for (let i = 0; i < steps; i++) {
    const t0 = performance.now();
    g.update(1 / 30);
    worst = Math.max(worst, performance.now() - t0);
  }
  const avg = (performance.now() - t) / steps;
  return { avg, worst, online: g.s.agents.filter((a) => a.online).length };
}

const time = (f: () => void) => {
  const t = performance.now();
  f();
  return performance.now() - t;
};

describe('Scale 3 budgets', () => {
  it('the budgets test a crowd well past the cap', () => {
    expect(REALM_CAP).toBeLessThan(1000);
  });

  it('live update with 1000 adventurers (400 online) stays cheap', () => {
    const g = crowd(1000);
    const r = live(g, full ? 900 : 150);
    console.log(`[scale3] live, 1000 adventurers (${r.online} online): ${r.avg.toFixed(2)} ms/step avg, worst ${r.worst.toFixed(1)} ms`);
    expect(r.online).toBeGreaterThan(300);
    // measured ~3.5 ms on a dev container; a 60 fps frame is 16.7 ms and runs about two steps
    expect(r.avg).toBeLessThan(25);
  }, 120_000);

  it('offline catch-up with 500 adventurers', () => {
    const g = crowd(500);
    const hours = full ? 24 : 1;
    const ms = time(() => g.sim.catchUp(hours * 3600));
    console.log(`[scale3] catch-up, 500 adventurers, ${hours} h away: ${ms.toFixed(0)} ms`);
    expect(g.s.agents.length).toBe(500);
    // measured ~13 s for 24 h (~2.5 s for 1 h); the plan's target is a week with 1000 under 10 s (cohorts, later)
    expect(ms).toBeLessThan(full ? 90_000 : 20_000);
  }, 180_000);

  it('the packed save of a 1000-adventurer realm fits browser storage', () => {
    const g = crowd(1000);
    const json = saveJson(g.s);
    const packed = packSave(json).length;
    console.log(`[scale3] save, 1000 adventurers: raw ${json.length}, packed ${packed} (${(packed / 1000).toFixed(0)} per adventurer)`);
    // browser local storage holds ~5.2 M UTF-16 units per site, and the backup copy shares it
    expect(packed).toBeLessThan(3_500_000);
  }, 60_000);

  it.skipIf(!full)('a 30-day realm packs under the plan target', () => {
    const g = new Game(newGame('Ages', SEED), SEED);
    const ms = time(() => g.sim.catchUp(30 * 86400, { maxSeconds: 30 * 86400, step: 3600 }));
    const packed = packSave(saveJson(g.s)).length;
    console.log(`[scale3] 30-day realm (${g.s.agents.length} adventurers): packed ${packed}, ${ms.toFixed(0)} ms to grow`);
    expect(g.s.agents.length).toBeGreaterThan(100);
    // docs/SCALING.md: a 30-day realm under ~2 M packed units (measured ~0.65 M)
    expect(packed).toBeLessThan(2_000_000);
  }, 180_000);
});
