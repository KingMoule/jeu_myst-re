import { describe, expect, it, vi } from 'vitest';
import { BRINDLEHOLLOW as plan } from '../src/data/towns/brindlehollow';
import { TOWN_BODIES, TOWNSFOLK } from '../src/data/townsfolk';
import { townOf } from '../src/game/realm/town';
import { DUSK_AT, NIGHT_AT, whereIs } from '../src/game/realm/townsfolk';
import { DAY_CYCLE_MS } from '../src/render/daylight';
import { EVENINGS, Supper, type GlowHost, type SupperHost } from '../src/render/supper';
import { residentSprite } from '../src/render/townsfolk';

// a canvas that keeps the size it is given and forgets the rest
vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ({ createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }) }) });

interface Seen { spr: Set<unknown>; at: [number, number, number][]; lights: number; halos: number }
const town = { plan, x: 0, y: 0 }, wire = (look: 0 | 1 | 2, at = 0) => ({ at, look, names: [] });
/** Everything an evening draws in a frame. */
function frame(s: Supper, three: boolean, inView = () => true): Seen & { list: { y: number; f: () => void }[]; host: SupperHost } {
  const seen: Seen = { spr: new Set(), at: [], lights: 0, halos: 0 };
  const host: SupperHost = { three, t: 1, night: 0.6, draw: (c, x, y) => (seen.spr.add(c), seen.at.push([x, y, c.width / 16])), shadow() {}, light: () => seen.lights++ };
  const halo: GlowHost = { glow: () => seen.halos++ }, list: { y: number; f: () => void }[] = [];
  s.drawables(list, host, halo, inView);
  for (const d of list) d.f();
  return { ...seen, lights: seen.lights, halos: seen.halos, list, host };
}
const evening = (look: 0 | 1 | 2) => { const s = new Supper(); s.update(town, wire(look), 100, 5); return s; };

describe('the Hearth at supper', () => {
  it('has three evenings that differ in all there is to see, in both views', () => {
    for (const three of [true, false]) {
      const [thin, half, full] = ([0, 1, 2] as const).map((l) => frame(evening(l), three));
      expect(full.at.length).toBeGreaterThan(half.at.length * 1.4);
      expect(half.at.length).toBeGreaterThan(thin.at.length * 1.4);
      expect([thin, half, full].map((e) => e.halos)).toEqual(EVENINGS.map((e) => e.strings * (e.lanterns + 1)));
      expect(thin.lights).toBe(2); // one lamp, and the fire under the pot
      expect(full.lights).toBeLessThanOrEqual(8);
      // each is laid at another y: nothing flickers in the sorting
      expect(new Set(full.list.map((d) => d.y)).size).toBeGreaterThan(8);
    }
  });
  it('stands on open yard, in nobody’s way', () => {
    const t = townOf(plan.hub)!, tiles = new Set<string>();
    for (const [x, y, w] of frame(evening(2), true).at) for (let i = Math.floor(x - w / 2 + 0.2); i <= Math.floor(x + w / 2 - 0.2); i++) tiles.add(`${i},${Math.floor(y - 0.1)}`);
    for (const k of tiles) {
      const [x, y] = k.split(',').map(Number);
      expect(plan.legend[plan.rows[y - plan.origin[1]][x - plan.origin[0]]], k).toMatch(/yard|cobble/);
      expect(y, k).toBeGreaterThanOrEqual(17);
      expect(plan.lamps.some(([a, b]) => a === x && b === y), `lamp ${k}`).toBe(false);
    }
    const tables = [...tiles].filter((k) => Number(k.split(',')[1]) >= 18), keys = TOWN_BODIES.map((b) => b.body.key);
    for (const key of keys) for (let p = DUSK_AT; p < NIGHT_AT; p += 0.0005) {
      const w = whereIs(t, key, p * DAY_CYCLE_MS, 'sapwake');
      if (!w.home) expect(tables, `${key} at ${p.toFixed(3)}`).not.toContain(`${Math.floor(w.x + 0.5)},${Math.floor(w.y + 0.5)}`);
    }
  });
  it('is laid a thing at a time, kept, and cleared; a page that comes late finds it laid', () => {
    const s = new Supper(), n = () => frame(s, true).list.length;
    s.update(town, undefined, 0, 0);
    expect(n()).toBe(0);
    const w = wire(2, 10);
    s.update(town, w, 10, 1);
    const early = n();
    for (let i = 1; i <= 80; i++) s.update(town, w, 10 + i / 10, 1 + i / 10);
    const laid = n();
    expect(early).toBeLessThan(laid / 4);
    expect(laid).toBe(frame(evening(2), true).list.length);
    for (let i = 1; i <= 30; i++) s.update(town, undefined, 20, 9 + i / 10);
    expect(n()).toBeLessThan(laid);
    for (let i = 1; i <= 60; i++) s.update(town, undefined, 20, 12 + i / 10);
    expect(n()).toBe(0);
    s.update(null, w, 100, 20);
    expect(n()).toBe(0);
  });
  it('makes nothing anew from one frame to the next, and nothing out of sight', () => {
    const s = evening(2), a: { y: number; f: () => void }[] = [], b: typeof a = [], { host } = frame(s, true), halo: GlowHost = { glow() {} };
    s.drawables(a, host, halo, () => true);
    s.update(town, wire(2), 100, 5.02);
    s.drawables(b, host, halo, () => true);
    expect(a.length).toBeGreaterThan(20);
    expect(b.every((d, i) => d === a[i])).toBe(true);
    expect(frame(s, true, () => false).list).toHaveLength(0);
  });
});

describe('Archivist Pell', () => {
  it('has a body, unlike the others’', () => {
    const [body] = TOWNSFOLK.registrar.bodies, [a, b] = [0, 1].map((n) => residentSprite(body, n)!);
    expect([a.width, a.height]).toEqual([b.width, b.height]);
    expect(a).not.toBe(b);
    expect(TOWN_BODIES.filter((t) => t.body.key !== body.key).every((t) => residentSprite(t.body, 0) !== a)).toBe(true);
  });
});
