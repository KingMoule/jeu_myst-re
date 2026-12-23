// QA of the bodies' language on the shared realm: whose blow is whose, and who has just noticed whom.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { FolkView } from '../src/net/folkview';
import { Q } from '../src/game/realm/wire';
import type { FolkAdd } from '../src/game/realm/folkkit';
import type { Monster } from '../src/game/game';
import { mood, moveOf, newGait, newPose, sinceBlow } from '../src/render/bodylang';
import { strike } from '../src/render/weapons';

const DT = 1 / 60;
const page = () => {
  const cfg = harnessRealm();
  return new Game(harnessState('Page', 7), 7, cfg, buildHarnessWorld(cfg));
};
const row = (n: number, x: number, y: number, to: number): FolkAdd => [n, `W${n}`, x * Q, y * Q, 100, 3, 2, to, '#8b2e2e', '#2b1d0e', '#f1c6a5', 'sword', 0, 0] as unknown as FolkAdd;

/** `secs` of a page's frames; `hits(t)`: health the foe lost by then. The swings of the first body, and its deepest. */
function watch(secs: number, at: [number, number], hits: (t: number) => number) {
  const g = page();
  const v = new FolkView();
  const foe = { id: 42, x: 100, y: 100, hp: 1e6, dead: false } as Monster;
  g.monsters = [foe];
  v.apply({ a: [row(1, at[0], at[1], 42)] }, 10);
  const r = () => g.sim.runtimeOf(g.sim.byId('a1')!);
  v.step(g, 10, DT);
  const b = newGait(0, 0);
  let swings = 0;
  let full = 0;
  let was = 0;
  let last = -9;
  for (let t = 0; t < secs; t += DT) {
    foe.hp = 1e6 - hits(t);
    v.step(g, 10 + t, DT);
    const s = sinceBlow(b, r().timer, true, t);
    if (b.blow !== last) (swings++, (last = b.blow));
    const k = strike(s);
    if (k > 0.98 && was <= 0.98) full++;
    was = k;
  }
  return { swings, full, every: r().stats.atkInterval };
}

describe('QA: whose blow is it', () => {
  it("an adventurer does not swing at the blows of another on the same creature", () => {
    // another strikes it every 0.4 s; this one's own weapon cannot strike more often than its interval
    const w = watch(12, [101, 100], (t) => Math.floor(t / 0.4) * 10);
    expect(w.swings).toBeLessThanOrEqual(Math.ceil(12 / w.every) + 1);
  });

  it('a crowd on one great beast still swings its weapons through', () => {
    const w = watch(12, [101, 100], (t) => Math.floor(t / 0.1) * 10);
    expect(w.swings).toBeLessThanOrEqual(Math.ceil(12 / w.every) + 1);
  });

  it('one still on the way to a foe does not swing at the air when another hits it', () => {
    const w = watch(6, [108, 100], (t) => Math.floor(t / 1.5) * 10);
    expect(w.swings).toBe(0);
  });
});

describe('QA: coming into sight', () => {
  it('a creature already after its quarry does not start as if it had just noticed it', () => {
    expect(mood(newGait(0, 0), moveOf('wolf'), 20, 0, true, 1, newPose()).lift).toBe(0);
    let up = 0;
    const b = newGait(0, 0);
    for (let t = 20; t < 20.4; t += DT) up = Math.max(up, mood(b, moveOf('wolf'), t, 0, true, 1, newPose()).lift);
    expect(up).toBe(0);
  });

  it('no swing for a body that comes back into view with a longer timer than when it left', () => {
    const b = newGait(0, 0);
    sinceBlow(b, 0.1, true, 10);
    // out of view 30 s: its fourth blow since fell a second ago
    expect(strike(sinceBlow(b, 0.6, true, 40))).toBe(0);
    expect(strike(sinceBlow(b, 0.55, true, 40.05))).toBe(0);
  });
});

describe('QA: the blows are shared out', () => {
  /** Two swordsmen beside a creature of size 1: `n` and the page swings of each, losses at the times given. */
  function pair(secs: number, blows: (t: number) => number, at: [number, number] = [101, 100], bow = false) {
    const g = page();
    const v = new FolkView();
    const foe = { id: 42, x: 100, y: 100, size: 1, hp: 1e6, dead: false } as Monster;
    g.monsters = [foe];
    const far = row(2, at[0], at[1] + 0.5, 42);
    if (bow) far[11] = 'bow';
    v.apply({ a: [row(1, 99, 100, 42), far] }, 10);
    v.step(g, 10, DT);
    const rt = ['a1', 'a2'].map((id) => g.sim.runtimeOf(g.sim.byId(id)!));
    const swings = [0, 0];
    for (let t = 0; t < secs; t += DT) {
      foe.hp = 1e6 - blows(t);
      const was = rt.map((r) => r.timer);
      v.step(g, 10 + t, DT);
      rt.forEach((r, i) => void (r.timer > was[i] + 0.05 && swings[i]++));
    }
    return swings;
  }

  it('two on one creature take its losses in turn, one swing a loss', () => {
    // a loss every half interval of a sword: both strikers' blows, one after the other
    const [a, b] = pair(10, (t) => Math.floor(t / 0.5));
    expect(a + b).toBe(19);
    expect(Math.abs(a - b)).toBeLessThanOrEqual(1);
  });

  it('an archer within their shot swings from afar, a swordsman at that distance does not', () => {
    expect(pair(10, (t) => Math.floor(t / 0.5), [105, 100], true)[1]).toBeGreaterThan(5);
    expect(pair(10, (t) => Math.floor(t / 0.5), [105, 100])[1]).toBe(0);
  });
});
