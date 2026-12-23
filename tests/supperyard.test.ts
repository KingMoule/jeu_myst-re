// The Hearth's yard at supper: the furniture, and who may stand where (src/game/supperyard.ts; people.md §8).
import { describe, expect, it } from 'vitest';
import type { Folk } from '../src/game/realm/folk';
import type { Body } from '../src/game/realm/folkkit';
import { yardSeats, yardThings, yardTiles, type Look } from '../src/game/supperyard';
import { SUPPER_SIT } from '../src/game/townkit';
import { Supper } from '../src/render/supper';
import { peopled } from './r2live-kit';

const LOOKS: Look[] = [0, 1, 2];
type Own = {
  table: [number, number][];
  places: [number, number][][];
  meets: { tiles: [number, number][] }[];
  benches: Map<string, [number, number][]>;
  stalls: [number, number][];
  guest: WeakMap<Body, unknown>;
};
function town(n: number) {
  const g = peopled(n);
  const f = g.sim.folk as Folk;
  const t = g.world.towns![0];
  const [yx, yy] = t.plan.meet.hearth_yard;
  /** From the yard's meeting tile. */
  const at = (x: number, y: number): [number, number] => [Math.floor(x) - t.x - yx, Math.floor(y) - t.y - yy];
  return { g, f, own: f as unknown as Own, t, at, X: t.x + yx, Y: t.y + yy };
}

describe('the yard', () => {
  it('has a place for everybody who sits, each evening: beside a table, looking to it, clear of all that stands there', () => {
    for (const look of LOOKS) {
      const seats = yardSeats(look);
      const shut = yardTiles(look).map(String);
      expect(new Set(seats.map((s) => `${s.x},${s.y}`)).size).toBe(seats.length);
      expect(shut.length).toBeGreaterThan(2);
      const tables = yardThings(look).filter((t) => t.w > 1.2 && t.d > 0.6);
      for (const s of seats) {
        expect(shut).not.toContain(`${s.x},${s.y}`);
        const mine = tables.find((t) => Math.abs(s.x - t.x) < 1.6 && Math.abs(s.y + 0.5 - t.y) < 1.2)!;
        expect(mine, `evening ${look}: ${s.x},${s.y}`).toBeDefined();
        expect((mine.x - s.x) * s.face).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('is drawn so: one who stands at a place looks to the table, anybody else as they did', () => {
    const { t, X, Y } = town(0);
    for (const look of LOOKS) {
      const s = new Supper();
      expect(s.faceAt(X, Y)).toBe(0);
      s.update(t, { at: 0, look, names: [] }, 100, 5);
      for (const p of yardSeats(look)) expect(s.faceAt(X + p.x + 0.5, Y + p.y + 0.5)).toBe(p.face);
      expect(s.faceAt(X + 0.5, Y - 5.5)).toBe(0);
    }
  });
});

describe('the bodies in it', () => {
  it('every evening has its places on open ground one can walk to; no errand, meeting or wait ends in the furniture', () => {
    const { g, f, own, t, at } = town(3);
    LOOKS.forEach((look) => {
      expect(own.places[look].length).toBeGreaterThanOrEqual(SUPPER_SIT[look]);
      for (const [x, y] of own.places[look]) {
        expect(g.world.walkable(Math.floor(x), Math.floor(y))).toBe(true);
        const way = f.w.big.findPathLocal(t.x - 1.5, t.y + 6.5, x, y, 3000, 16);
        expect(way && way.length ? way[way.length - 1] : null, `${at(x, y)}`).toEqual([Math.floor(x), Math.floor(y)]);
      }
    });
    const shut = new Set(LOOKS.flatMap((l) => yardTiles(l).map(String)));
    for (const tiles of [own.table, own.stalls, ...own.benches.values(), ...own.meets.map((m) => m.tiles)]) {
      expect(tiles.length).toBeGreaterThan(0);
      for (const [x, y] of tiles) expect(shut.has(String(at(x, y))), `${at(x, y)}`).toBe(false);
    }
  });

  it('the guests of each evening sit at its own tables, each at a place of their own', () => {
    for (const look of LOOKS) {
      const { g, f, own, t } = town(14);
      g.s.agents.forEach((a) => {
        a.quitAt = 1e12;
        g.sim.setOnline(a, true);
        g.sim.schedule(a, g.now + 1e9);
        [a.x, a.y] = [t.x + 0.5, t.y + 6.5];
        a.bag = {};
        g.sim.grid.move(a);
      });
      f.bodies.clear();
      [g.p.x, g.p.y] = [t.x + 0.5, t.y + 6.5];
      const send = (f as unknown as { send(a: unknown, act: string, at: [number, number], y: string): Body }).send.bind(f);
      const guests = g.s.agents.slice(0, SUPPER_SIT[look]);
      for (const a of g.s.agents) send(a, 'idle', [t.x + 0.5, t.y + 6.5], '');
      f.sup(guests.map((a) => a.id), g.now + 300, look);
      for (let i = 0; i < 40 * 20; i++) {
        g.s.time += 0.05;
        f.tick(0.05);
      }
      const places = own.places[look].map(String);
      const sat = guests.map((a) => (expect(own.guest.has(f.body(a)!)).toBe(true), String([Math.floor(a.x) + 0.5, Math.floor(a.y) + 0.5])));
      for (const s of sat) expect(places, `evening ${look}`).toContain(s);
      expect(new Set(sat).size).toBe(SUPPER_SIT[look]);
    }
  });
});
