// Where the residents are (docs/design/town/people.md §4, ticket P2): `whereIs` and `seatNear`, src/game/realm/townsfolk.ts.
// The spots and the ways themselves are checked in townsfolk.test.ts.
import { describe, expect, it } from 'vitest';
import { TOWNSFOLK_HUB, TOWN_BODIES } from '../src/data/townsfolk';
import type { XY } from '../src/data/towns/types';
import { cellBlocks, insideTown, townOf } from '../src/game/realm/town';
import { DAWN_AT, DUSK_AT, NIGHT_AT, TOWNSFOLK_PACE, seatNear, whereIs, type Whereabouts } from '../src/game/realm/townsfolk';
import { SEASONS } from '../src/data/seasons';
import { DAY_CYCLE_MS, timeOfDay } from '../src/render/daylight';

const town = townOf(TOWNSFOLK_HUB)!;
const { plan } = town;
const CYCLE_S = DAY_CYCLE_MS / 1000;
/** The wall clock at a phase of some day, `s` seconds on. */
const at = (phase: number, s = 0) => 800_000 * DAY_CYCLE_MS + phase * DAY_CYCLE_MS + s * 1000;
const keys = TOWN_BODIES.map((b) => b.body.key);
const seasons = SEASONS.map((s) => s.id);
/** Well Square, and a second gathering before the Mason's Yard. */
const gathers: XY[] = [plan.meet.well, plan.seats.mason.work[0]];
const doorOf = (key: string) => plan.plots.find((p) => p.key === plan.seats[key].home)!.door!;
const taken = [...plan.plots.map((p) => p.door), ...plan.props.map((p) => p.stand)].filter((p): p is XY => !!p);
const spot = (w: Whereabouts): XY => [w.x, w.y];
const tile = (w: Whereabouts): XY => [Math.floor(w.x + 0.5), Math.floor(w.y + 0.5)];

/** A whole day of a body, a second at a time. */
const day = (key: string, season: string, gather?: XY, from = 0) =>
  Array.from({ length: CYCLE_S + 1 }, (_, s) => whereIs(town, key, at(from, s), season, gather));
/** Every body, every season, without a gathering and with each. */
const everyDay = () => keys.flatMap((key) => seasons.flatMap((season) => [undefined, ...gathers].map((g) => ({ key, season, list: day(key, season, g) }))));
let DAYS: ReturnType<typeof everyDay> | undefined;
const days = () => (DAYS ??= everyDay());

describe('whereIs', () => {
  it('DAWN_AT, DUSK_AT and NIGHT_AT are where daylight.ts changes part', () => {
    for (const [phase, before, after] of [[DAWN_AT, 'Night', 'Dawn'], [DUSK_AT, 'Day', 'Dusk'], [NIGHT_AT, 'Dusk', 'Night']] as const) {
      expect([timeOfDay(phase - 1e-9).part, timeOfDay(phase).part]).toEqual([before, after]);
    }
  });

  it('36 minutes at 1 Hz in the four seasons: every place walked is open ground inside the outline (indoors aside)', () => {
    expect(seasons).toHaveLength(4);
    const bad: string[] = [];
    for (const { key, season, list } of days())
      for (const w of list) {
        if (w.home) continue;
        const [x, y] = tile(w);
        const c = town.cell(x, y);
        if (!(c > 0 && !cellBlocks(c) && insideTown(town, x, y))) bad.push(`${key} ${season} ${x},${y}`);
      }
    expect([...new Set(bad)]).toEqual([]);
  });

  it('standing, nobody is on a door tile or a stand', () => {
    const bad: string[] = [];
    for (const { key, list } of days())
      for (const w of list) if (!w.home && !w.moving && taken.some((t) => t[0] === w.x && t[1] === w.y)) bad.push(`${key} ${w.x},${w.y}`);
    expect([...new Set(bad)]).toEqual([]);
  });

  it('no step of a second is longer than TOWNSFOLK_PACE and a hair, but out of or into a home', () => {
    for (const { key, season, list } of days()) {
      let most = 0;
      for (let s = 1; s < list.length; s++) {
        const [a, b] = [list[s - 1], list[s]];
        if (!a.home && !b.home) most = Math.max(most, Math.hypot(b.x - a.x, b.y - a.y));
        if (b.moving) expect(Math.hypot(b.fx, b.fy)).toBeCloseTo(1, 9);
        else expect([b.fx, b.fy]).toEqual([0, 1]);
        if (b.home) expect(spot(b), `${key} ${season}`).toEqual(doorOf(key));
      }
      expect(most, `${key} ${season}`).toBeLessThanOrEqual(TOWNSFOLK_PACE + 1e-6);
    }
  });

  it('the same answer whatever was asked before, and into an `out` that held another', () => {
    const asks = keys.flatMap((key) =>
      seasons.flatMap((season) => [undefined, ...gathers].flatMap((g) => [0.1, DUSK_AT + 0.02, NIGHT_AT + 0.005, 0.8, 0.95].map((p) => ({ key, season, g, ms: at(p, 7) })))),
    );
    const first = asks.map((a) => whereIs(town, a.key, a.ms, a.season, a.g));
    // (a town of its own, so nothing is kept from the asks above)
    const other = { ...town };
    const out = whereIs(town, keys[0], at(0.3), seasons[0]);
    for (let i = asks.length - 1; i >= 0; i--) {
      const a = asks[i];
      expect(whereIs(other, a.key, a.ms, a.season, a.g, out)).toBe(out);
      expect(out).toEqual(first[i]);
    }
  });

  it('one minute into Day everybody is at work; a round spends the same time at each of its spots', () => {
    for (const key of keys) {
      const w = whereIs(town, key, at(0.06, 60), seasons[0]);
      expect([w.x, w.y, w.moving, w.home], key).toEqual([...plan.seats[key].work[0], false, false]);
    }
    const list = day('courier', seasons[0], undefined, DAWN_AT).slice(0, Math.round(((1 - DAWN_AT + DUSK_AT) * CYCLE_S)));
    const out = list.map((w, s) => (w.moving && !list[s - 1]?.moving ? s : -1)).filter((s) => s >= 0);
    expect(out).toHaveLength(plan.seats.courier.work.length);
    const part = (list.length - out[0]) / out.length;
    expect(Math.abs(out[1] - out[0] - part)).toBeLessThan(2);
    expect(Math.abs(out[2] - out[1] - part)).toBeLessThan(2);
    const last = (i: number) => spot(list[(out[i + 1] ?? list.length) - 1]);
    expect(out.map((_, i) => last(i))).toEqual(plan.seats.courier.work);
  });

  it('Night: the wardens, Kit and Ressa are out, the others home, at their own door', () => {
    const out: string[] = [];
    for (const key of keys) {
      const w = whereIs(town, key, at(0.8), seasons[0]);
      expect(w.moving, key).toBe(false);
      if (!w.home) out.push(key);
      expect(spot(w), key).toEqual(w.home ? doorOf(key) : plan.seats[key].night);
    }
    expect(out).toEqual(['gate_warden_1', 'gate_warden_2', 'courier', 'innkeeper']);
  });

  it('the greyrun: each on their rain spot by Day, the wardens at Night too', () => {
    for (const key of keys) {
      expect(spot(whereIs(town, key, at(0.3), 'greyrun')), key).toEqual(plan.seats[key].rain);
      const w = whereIs(town, key, at(0.8), 'greyrun');
      expect(spot(w), key).toEqual(w.home ? doorOf(key) : plan.seats[key].rain);
      expect(w.home, key).toBe(!plan.seats[key].night);
    }
  });

  it('a gather: as many different open tiles as there are bodies round it at Dusk, and home or on watch from there', () => {
    for (const g of gathers) {
      const tiles = keys.map((key) => {
        const w = whereIs(town, key, at(DUSK_AT, 120), seasons[0], g);
        expect([w.moving, w.home], key).toEqual([false, false]);
        expect(Math.max(Math.abs(w.x - g[0]), Math.abs(w.y - g[1])), key).toBeGreaterThan(0);
        expect(Math.max(Math.abs(w.x - g[0]), Math.abs(w.y - g[1])), key).toBeLessThanOrEqual(3);
        const c = town.cell(w.x, w.y);
        expect(c > 0 && !cellBlocks(c) && insideTown(town, w.x, w.y), key).toBe(true);
        expect(taken.some((t) => t[0] === w.x && t[1] === w.y), key).toBe(false);
        // they set out for the night from that tile
        expect(spot(whereIs(town, key, at(NIGHT_AT), seasons[0], g)), key).toEqual(spot(w));
        const night = whereIs(town, key, at(0.8), seasons[0], g);
        expect(spot(night), key).toEqual(night.home ? doorOf(key) : plan.seats[key].night);
        return `${w.x},${w.y}`;
      });
      expect(new Set(tiles).size).toBe(TOWN_BODIES.length);
    }
  });

  it('the two wardens set out in the same second', () => {
    for (const season of seasons)
      for (const g of [undefined, ...gathers]) {
        const setOut = (key: string) => {
          const list = day(key, season, g);
          return list.map((w, s) => (w.moving && s > 0 && !list[s - 1].moving ? s : -1)).filter((s) => s >= 0);
        };
        const one = setOut('gate_warden_1');
        expect(one.length).toBeGreaterThanOrEqual(2);
        expect(setOut('gate_warden_2')).toEqual(one);
      }
  });
});

describe('seatNear', () => {
  it('the nearest body within r; nobody who is home; either warden gives gate_wardens', () => {
    const noon = at(0.3);
    const near = (p: XY, r: number, ms = noon) => seatNear(town, p[0], p[1], r, ms, seasons[0]);
    for (const { seat, body } of TOWN_BODIES) expect(near(spot(whereIs(town, body.key, noon, seasons[0])), 1.5), body.key).toBe(seat);
    const [x, y] = plan.seats.smith.work[0];
    expect(near([x, y - 2], 30)).toBe('smith');
    expect(near([x, y - 2], 2)).toBe('smith');
    expect(near([x, y - 2], 1.9)).toBeNull();
    expect(near(doorOf('trader'), 0.5, at(0.8))).toBeNull();
    expect(near(plan.seats.gate_warden_2.night!, 1.5, at(0.8))).toBe('gate_wardens');
  });
});
