// What the residents do at their posts (src/render/trades.ts).
import { describe, expect, it } from 'vitest';
import { TOWN_BODIES } from '../src/data/townsfolk';
import { Residents } from '../src/render/townsfolk';
import { BLOWS, hammer, newWork, POSTS, TURN_S, workAt, type Work } from '../src/render/trades';
import { peopled } from './r2live-kit';

const KEYS = TOWN_BODIES.map((b) => b.body.key);
const DT = 1 / 30;
const run = (key: string, secs: number, post = true, calm = false) => {
  const w = newWork(), out: Work[] = [], i = KEYS.indexOf(key);
  for (let t = 3; t < 3 + secs; t += DT) out.push({ ...workAt(key, i, t, 0.5, t - DT, post, calm, w) });
  return out;
};

describe('at their posts', () => {
  it('everybody has two gestures of their own and a rest between; the hand never leaves them, nor jumps', () => {
    for (const key of KEYS) {
      const seen = run(key, 60 * TURN_S);
      expect(new Set(seen.map((w) => w.act)), key).toEqual(new Set([0, 1, 2]));
      for (const act of [1, 2]) expect(seen.some((w) => w.act === act && (Math.abs(w.lean) + Math.abs(w.dip) + Math.abs(w.up) > 0.02 || w.turned || w.tool)), `${key} ${act}`).toBe(true);
      seen.forEach((w, i) => {
        expect(Math.abs(w.lean), key).toBeLessThan(0.15);
        expect(Math.hypot(w.ahead, w.up), key).toBeLessThan(0.65);
        const b = seen[Math.max(0, i - 1)];
        expect(Math.hypot(w.ahead - b.ahead, w.up - b.up), `${key} at ${i}`).toBeLessThan(0.09);
      });
    }
  });
  it('no two begin together', () => {
    const start = KEYS.map((_, i) => (i * 0.37) % 1);
    for (let i = 0; i < start.length; i++) for (let j = 0; j < i; j++) expect(Math.abs(start[i] - start[j])).toBeGreaterThan(0.01);
  });
  it('the hammer strikes once a blow, on the anvil and nowhere else', () => {
    expect([hammer(0), hammer(0.65 / BLOWS), hammer(0.95 / BLOWS)].map((v) => +v.toFixed(2))).toEqual([1, 0, 1]);
    const at = run('smith', 60 * TURN_S);
    expect(at.filter((w) => w.hit).length).toBeGreaterThan(80);
    expect(at.every((w) => !w.hit || w.act === 1)).toBe(true);
    for (const key of Object.keys(POSTS)) expect(run(key, 200, false).every((w) => w.act === 0), key).toBe(true);
  });
  it('with reduced motion they hold still', () => {
    for (const key of KEYS) expect(new Set(run(key, 100, true, true).map((w) => JSON.stringify(w))).size, key).toBe(1);
  });
  it('in town: at their work by day each is at their post; the clock alone says where', () => {
    const g = peopled(0), r = new Residents();
    r.on = true;
    // (their pictures need a page)
    const ctx = { createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }), putImageData: () => undefined };
    (globalThis as { document?: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
    const day = 36 * 60_000, posts = new Set<string>();
    for (let k = 0; k < 72; k++) {
      r.clock = 1_800_000_000_000 + (k * day) / 72;
      r.update(g, k);
      const at = r.list.map((q) => [q.out, q.x, q.y, q.moving].join());
      r.update(g, k + 5.3, true);
      expect(r.list.map((q) => [q.out, q.x, q.y, q.moving].join())).toEqual(at);
      for (const q of r.list) if (q.post && q.out) posts.add(q.body.key);
    }
    expect([...posts].sort()).toEqual([...KEYS].sort());
  });
});
