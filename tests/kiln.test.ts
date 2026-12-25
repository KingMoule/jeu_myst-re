import { describe, expect, it } from 'vitest';
import { FUELS, WARE } from '../src/data/kiln';
import { xpForLevel } from '../src/data/skills';
import { Game } from '../src/game/game';
import { addMat, countMat, removeMat } from '../src/game/inventory';
import { clayCut, clayLeft, clayMend, digClay, digTime, kilnBank, kilnClear, kilnDraw, kilnFeed, kilnMend, kilnSet, startHeat } from '../src/game/kiln';
import { fireAt, kilnWind } from '../src/game/kilnfire';
import { campNight } from '../src/game/roadcamps';
import { migrate, newGame } from '../src/game/save';
import { seasonAt, SEASON_LEN } from '../src/game/seasons';
import type { KilnSave } from '../src/game/state';

// Ticket 1.2: docs/design/skills-next.md §5.
const SEED = 1122;
const find = <T>(from: number, step: number, at: (n: number) => T, ok: (v: T) => boolean): number => {
  for (let i = 0; i < 2_000_000; i++) if (ok(at(from + i * step))) return from + i * step;
  throw new Error('not found');
};
const DAY = find(0, 600_000, campNight, (n) => !n);
const NIGHT = find(0, 600_000, campNight, (n) => n);
/** The first second of a season of that kind ('' one that neither rains nor snows) where the wind is `wind`. */
function timeOf(season: '' | 'greyrun' | 'stillwhite', wind: number): number {
  const is = (t: number) => {
    const id = seasonAt(t).def.id;
    return season ? id === season : id !== 'greyrun' && id !== 'stillwhite';
  };
  const start = find(0, SEASON_LEN, is, Boolean);
  return find(start + 10, 1, (t) => is(t) && kilnWind(t) === wind, Boolean);
}
/** A dry day with no wind: a fire starts at 22. */
const T0 = timeOf('', 0);

function game(level = 1, time = T0): Game {
  const g = new Game(newGame('Tester', SEED), SEED);
  g.wallClock = () => DAY;
  g.s.time = time;
  g.p.xp.kilncraft = xpForLevel(level);
  g.p.inv.fill(null);
  return g;
}
const give = (g: Game, id: string, qty: number) => addMat(g.p.inv, id, qty);
const have = (g: Game, id: string) => countMat(g.p.inv, id);
/** `kilnSet` with the logs the fire asks to see in the bags, which are then taken out again: the test brings its own. */
const setOn = (g: Game, ware: string) => {
  give(g, 'log_pine', 40);
  const code = kilnSet(g, ware);
  removeMat(g.p.inv, 'log_pine', 40);
  return code;
};
const stock = (g: Game) => {
  for (const id of ['clay_red', 'clay_blue', 'resin_pine', 'log_pine', 'log_oak', 'log_pitch']) give(g, id, 200);
};
/** Everything a refusal must leave alone. */
const snap = (g: Game) => JSON.stringify([g.p.kiln, g.p.inv, g.p.xp.kilncraft, g.p.stats.crafted]);
const refused = (g: Game, run: () => string, code: string) => {
  const before = snap(g);
  expect(run()).toBe(code);
  expect(snap(g)).toBe(before);
};
const fire = (g: Game) => fireAt(g.p.kiln!, WARE[g.p.kiln!.w], g.level('kilncraft'), g.now);
/** Every slot taken by something else, but for `free` of them. */
const stuff = (g: Game, free = 0) => {
  for (let i = 0; i < g.p.inv.length - free; i++) g.p.inv[i] ??= { kind: 'mat', id: 'log_oak', qty: 1000 };
};

describe('kiln', () => {
  it('every line of the start table, the clamps at 6 and 60, two fires in a row', () => {
    const at = (time: number, night = false, e?: [number, number]) => {
      const g = game(1, time);
      if (night) g.wallClock = () => NIGHT;
      if (e) g.p.kiln = { w: '', at: 0, h: 0, e };
      return startHeat(g);
    };
    expect(at(T0)).toEqual({ heat: 22, why: [] });
    expect(at(timeOf('greyrun', 0))).toEqual({ heat: 17, why: ['Rain on the brick.'] });
    expect(at(timeOf('stillwhite', 0))).toEqual({ heat: 14, why: ['Snow on the brick: it will start cold.'] });
    expect(at(T0, true)).toEqual({ heat: 18, why: ['A cold night for it.'] });
    for (const wind of [-3, -2, -1, 1, 2, 3]) {
      const why = wind >= 2 ? ['The wind pulls at the chimney.'] : wind <= -2 ? ['Dead air: it draws badly.'] : [];
      expect(at(timeOf('', wind))).toEqual({ heat: 22 + wind, why });
    }
    // warm brick: (E - 22) * 3 * (480 - d) / 2400, E in degrees (saved in thirds)
    const warm = 'Still warm from your last fire.';
    expect(at(T0, false, [T0, 150])).toEqual({ heat: 38, why: [warm] });
    expect(at(T0, false, [T0 - 240, 150])).toEqual({ heat: 30, why: [warm] });
    expect(at(T0, false, [T0 - 480, 150])).toEqual({ heat: 22, why: [] });
    expect(at(T0, false, [T0 - 5000, 150])).toEqual({ heat: 22, why: [] });
    expect(at(T0, false, [T0, 30])).toEqual({ heat: 22, why: [] });
    // every line at once, in the table's order
    const all = at(timeOf('stillwhite', -3), true, [timeOf('stillwhite', -3), 150]);
    expect(all.why).toEqual(['Snow on the brick: it will start cold.', 'A cold night for it.', 'Dead air: it draws badly.', warm]);
    expect(all.heat).toBe(22 - 8 - 4 - 3 + 16);
    expect(at(timeOf('stillwhite', -3), true).heat).toBe(7);
    expect(at(T0, false, [T0, 300]).heat).toBe(60);
    // (the floor of 6 is under the coldest the table can make, 7)

    const g = game();
    give(g, 'clay_red', 16);
    expect(setOn(g, 'ware_flask')).toBe('ok');
    expect(g.p.kiln).toEqual({ w: 'ware_flask', at: T0, h: 66 });
    g.p.kiln!.q = WARE.ware_flask.hold;
    g.p.kiln!.h = 150;
    expect(kilnDraw(g)).toBe('ok');
    expect(g.p.kiln!.e).toEqual([T0, 150]);
    expect(startHeat(g).heat).toBe(38);
    expect(setOn(g, 'ware_flask')).toBe('ok');
    expect(g.p.kiln!.h).toBe(38 * 3);
  });

  it('kilnSet: each refusal changes nothing; clay and resin go in at once', () => {
    const g = game(1);
    stock(g);
    refused(g, () => kilnSet(g, 'ware_nothing'), 'bad');
    refused(g, () => kilnSet(g, 'toString'), 'bad');
    refused(g, () => kilnSet(g, 'ware_flask_glazed'), 'locked');
    g.p.kiln = { w: '', at: 0, h: 0, b: [['ware_flask', T0 + 1]] };
    refused(g, () => kilnSet(g, 'ware_flask'), 'lit');
    delete g.p.kiln;
    g.p.inv.fill(null);
    give(g, 'clay_red', 7);
    refused(g, () => kilnSet(g, 'ware_flask'), 'missing');
    g.p.stash[0] = { kind: 'mat', id: 'clay_red', qty: 50 };
    refused(g, () => kilnSet(g, 'ware_flask'), 'missing'); // from the bags only

    const h = game(16);
    stock(h);
    expect(kilnSet(h, 'ware_flask_glazed')).toBe('ok');
    expect([have(h, 'clay_blue'), have(h, 'resin_pine'), have(h, 'log_pine')]).toEqual([192, 196, 200]);
    refused(h, () => kilnSet(h, 'ware_flask'), 'lit');
    h.p.kiln!.q = WARE.ware_flask_glazed.hold; // rung, not drawn
    refused(h, () => kilnSet(h, 'ware_flask'), 'lit');
  });

  it('kilnFeed: burning on seconds 1 to 5 of a pine log, taken on the 6th; cold; rung; missing', () => {
    const g = game();
    give(g, 'log_pine', 3);
    refused(g, () => kilnFeed(g, 'clay_red'), 'bad');
    refused(g, () => kilnFeed(g, 'log_pine'), 'cold');
    give(g, 'clay_red', 8);
    expect(setOn(g, 'ware_flask')).toBe('ok');
    refused(g, () => kilnFeed(g, 'log_oak'), 'missing');
    expect(kilnFeed(g, 'log_pine')).toBe('ok');
    expect(g.p.kiln).toEqual({ w: 'ware_flask', at: T0, h: 66, q: 0, o: 0, f: 1 });
    for (let s = 1; s <= 5; s++) {
      g.s.time = T0 + s + 0.4;
      refused(g, () => kilnFeed(g, 'log_pine'), 'burning');
    }
    g.s.time = T0 + 6.4;
    expect(kilnFeed(g, 'log_pine')).toBe('ok');
    expect([g.p.kiln!.at, g.p.kiln!.h, have(g, 'log_pine')]).toEqual([T0 + 6, 66 + 6 * 5, 1]);
    g.p.kiln!.q = WARE.ware_flask.hold;
    g.s.time = T0 + 60;
    refused(g, () => kilnFeed(g, 'log_pine'), 'rung');
  });

  type Row = [name: string, ware: string, fuel: string, start: number, throws: number[], rings: number, off: number];
  it.each<Row>([
    ['cherry, pine, good', 'ware_flask', 'log_pine', 22, [0, 6, 13, 27, 43], 50, 0],
    ['cherry, pine, late by 1 s', 'ware_flask', 'log_pine', 22, [0, 6, 16, 32, 48], 59, 9],
    ['cherry, pine, careless', 'ware_flask', 'log_pine', 22, [0, 6, 19, 35, 51, 67], 78, 28],
    ['cherry, pine, from 8', 'ware_flask', 'log_pine', 8, [0, 6, 12, 18, 29, 45], 59, 0],
    ['cherry, pine, from 50', 'ware_flask', 'log_pine', 50, [0, 23, 39], 40, 0],
    ['cherry, oak, good', 'ware_flask', 'log_oak', 22, [0, 7, 27], 46, 1],
    ['cherry, oak, careless', 'ware_flask', 'log_oak', 22, [0, 11, 35, 59], 63, 18],
    ['orange, pine, good', 'ware_crucible', 'log_pine', 22, [0, 6, 12, 18, 27, 43, 59], 70, 0],
    ['orange, pine, late by 1 s', 'ware_crucible', 'log_pine', 22, [0, 6, 12, 18, 32, 48, 64, 80], 82, 12],
    ['orange, pine, careless', 'ware_crucible', 'log_pine', 22, [0, 6, 12, 18, 35, 51, 67, 83, 99], 105, 35],
    ['orange, oak, good', 'ware_crucible', 'log_oak', 22, [0, 6, 13, 35, 59], 62, 1],
  ])('the exact fires of the table, through kilnSet and kilnFeed on a Game: %s', (_, ware, fuel, start, throws, rings, off) => {
    const g = game(WARE[ware].level);
    stock(g);
    expect(kilnSet(g, ware)).toBe('ok');
    g.p.kiln!.h = start * 3; // (the table's starts; 22 is what kilnSet just gave)
    const logs = have(g, fuel);
    let s = 0;
    for (; s < 200; s++) {
      g.s.time = T0 + s + 0.4;
      if (fire(g).done) break;
      if (throws.includes(s)) expect(kilnFeed(g, fuel), `second ${s}`).toBe('ok');
    }
    expect([s, fire(g).off, fire(g).trueFired]).toEqual([rings, off, off <= 10]);
    expect(have(g, fuel)).toBe(logs - throws.length);
    expect(FUELS.some((f) => f.id === fuel)).toBe(true);
  });

  it('kilnDraw: off 10 gives ten pieces and a quarter more xp, off 11 eight', () => {
    const draw = (off: number) => {
      const g = game();
      const said: string[] = [];
      g.on('toast', (t: string) => said.push(t));
      give(g, 'clay_red', 8);
      setOn(g, 'ware_flask');
      refused(g, () => kilnDraw(g), 'raw');
      Object.assign(g.p.kiln!, { q: WARE.ware_flask.hold, o: off });
      const xp = g.p.xp.kilncraft;
      const crafted = g.p.stats.crafted;
      expect(kilnDraw(g)).toBe('ok');
      expect(g.p.kiln).toMatchObject({ w: '', h: 0, n: 1 });
      expect(g.p.kiln!.q ?? g.p.kiln!.o ?? g.p.kiln!.f).toBeUndefined();
      expect(g.p.stats.crafted).toBe(crafted + 1);
      refused(g, () => kilnDraw(g), 'cold');
      return { n: have(g, 'ware_flask'), xp: g.p.xp.kilncraft - xp, t: g.p.kiln!.t?.ware_flask, said };
    };
    const good = draw(10);
    const plain = draw(11);
    expect([good.n, plain.n, good.t, plain.t]).toEqual([10, 8, 1, undefined]);
    expect(good.xp).toBeCloseTo(plain.xp * 1.25);
    expect(good.said).toContain('True-fired. Ten Clay Flasks.');
    expect(plain.said).toContain('Eight Clay Flasks.');
  });

  it('a day away then one log: it wakes, the seconds held are never lost, and it rings', () => {
    // one log, then a day away: it has rung by itself
    const g = game();
    stock(g);
    kilnSet(g, 'ware_flask');
    Object.assign(g.p.kiln!, { q: WARE.ware_flask.hold - 3, h: 150 });
    expect(kilnFeed(g, 'log_pine')).toBe('ok');
    g.s.time += 86400;
    expect(fire(g).done).toBe(true);
    expect(kilnDraw(g)).toBe('ok');

    // a day away from an unfinished fire: cold, waiting; one log wakes it
    const h = game();
    stock(h);
    kilnSet(h, 'ware_flask');
    Object.assign(h.p.kiln!, { q: 39, h: 118 });
    h.s.time += 86400;
    expect(fire(h)).toMatchObject({ heat: 0, held: 39, done: false });
    refused(h, () => kilnDraw(h), 'raw');
    expect(kilnFeed(h, 'log_oak')).toBe('ok');
    h.s.time += 6;
    expect(fire(h).heat).toBeGreaterThan(0);
    expect(fire(h).held).toBe(39);
    // one more while it is warm, and it is there
    expect(kilnFeed(h, 'log_oak')).toBe('ok');
    let s = 0;
    for (; s < 200 && !fire(h).done; s++, h.s.time++) if (!fire(h).burning) kilnFeed(h, 'log_oak');
    expect(fire(h).done).toBe(true);
    expect(kilnDraw(h)).toBe('ok');
    expect(have(h, 'ware_flask')).toBe(8);
  });

  it('kilnBank: not done at 239 s, done at 240 s; one after another; shelf places by level; never beside a tended ware', () => {
    const g = game();
    stock(g);
    refused(g, () => kilnBank(g, 'ware_nothing'), 'bad');
    refused(g, () => kilnBank(g, 'ware_crock'), 'locked');
    g.s.time = T0 + 0.6;
    expect(kilnBank(g, 'ware_flask')).toBe('ok');
    expect(g.p.kiln!.b).toEqual([['ware_flask', T0 + 240]]);
    expect([have(g, 'clay_red'), have(g, 'log_pine')]).toEqual([192, 196]);
    refused(g, () => kilnSet(g, 'ware_flask'), 'lit');
    g.s.time = T0 + 239.9;
    refused(g, () => kilnDraw(g), 'raw');
    g.s.time = T0 + 240;
    refused(g, () => kilnBank(g, 'ware_flask'), 'shelf'); // done, not drawn: it still stands
    // a done batch stands beside a tended ware; a tended ware takes no banked one beside it
    expect(kilnSet(g, 'ware_flask')).toBe('ok');
    refused(g, () => kilnBank(g, 'ware_flask'), 'lit');
    expect(kilnDraw(g)).toBe('ok');
    expect([have(g, 'ware_flask'), g.p.kiln!.b, g.p.kiln!.w]).toEqual([8, [], 'ware_flask']);

    for (const [level, slots] of [[9, 1], [10, 2], [20, 3], [29, 3], [30, 4], [40, 5], [50, 6], [59, 6], [60, 8], [70, 8]] as const) {
      const h = game(level);
      stock(h);
      for (let i = 0; i < slots; i++) expect(kilnBank(h, 'ware_flask')).toBe('ok');
      refused(h, () => kilnBank(h, 'ware_flask'), 'shelf');
      expect(h.p.kiln!.b!.map((b) => b[1])).toEqual(Array.from({ length: slots }, (_, i) => T0 + 240 * (i + 1)));
    }

    const m = game();
    give(m, 'clay_red', 8);
    give(m, 'log_pine', 3);
    refused(m, () => kilnBank(m, 'ware_flask'), 'missing');
  });

  it('9 true firings then 10: banked 8, then 10, at the xp of 8', () => {
    const g = game();
    stock(g);
    g.p.kiln = { w: '', at: 0, h: 0, t: { ware_flask: 9 } };
    const banked = () => {
      const n = have(g, 'ware_flask');
      expect(kilnBank(g, 'ware_flask')).toBe('ok');
      g.s.time += 240;
      const xp = g.p.xp.kilncraft;
      expect(kilnDraw(g)).toBe('ok');
      return [have(g, 'ware_flask') - n, g.p.xp.kilncraft - xp];
    };
    const [n9, xp9] = banked();
    expect(n9).toBe(8);
    expect(kilnSet(g, 'ware_flask')).toBe('ok');
    g.p.kiln!.q = WARE.ware_flask.hold;
    kilnDraw(g);
    expect(g.p.kiln!.t!.ware_flask).toBe(10);
    const [n10, xp10] = banked();
    expect(n10).toBe(10);
    expect(xp10).toBeCloseTo(xp9);
    expect(g.p.kiln!.t!.ware_flask).toBe(10);
  });

  it('full bags draw nothing, clear nothing and lose nothing', () => {
    const g = game();
    stock(g);
    kilnBank(g, 'ware_flask');
    g.p.inv.fill(null); // (no half stack of clay left for it to go on)
    stuff(g);
    refused(g, () => kilnClear(g), 'bags');
    g.s.time += 240;
    refused(g, () => kilnDraw(g), 'bags');
    g.p.inv.fill(null);
    expect(kilnDraw(g)).toBe('ok');

    const h = game(16);
    stock(h);
    kilnSet(h, 'ware_flask_glazed');
    h.p.inv.fill(null);
    stuff(h, 1); // room for the clay or for the resin, not for both
    refused(h, () => kilnClear(h), 'bags');
    h.p.kiln!.q = WARE.ware_flask_glazed.hold;
    stuff(h);
    refused(h, () => kilnDraw(h), 'bags');
  });

  it('kilnClear gives clay and resin back, never the logs', () => {
    const g = game(16);
    stock(g);
    refused(g, () => kilnClear(g), 'cold');
    kilnSet(g, 'ware_flask_glazed');
    kilnFeed(g, 'log_pine');
    g.s.time += 3;
    expect(kilnClear(g)).toBe('ok');
    expect([have(g, 'clay_blue'), have(g, 'resin_pine'), have(g, 'log_pine')]).toEqual([200, 200, 199]);
    expect(g.p.kiln).toEqual({ w: '', at: 0, h: 0 });

    // the last batch not done, never one that is
    g.p.xp.kilncraft = xpForLevel(20);
    kilnBank(g, 'ware_flask');
    g.s.time += 240;
    kilnBank(g, 'ware_crock');
    kilnBank(g, 'ware_flask');
    const logs = have(g, 'log_pine');
    expect(kilnClear(g)).toBe('ok');
    expect(g.p.kiln!.b!.map((b) => b[0])).toEqual(['ware_flask', 'ware_crock']);
    expect(kilnClear(g)).toBe('ok');
    expect([have(g, 'clay_red'), have(g, 'log_pine')]).toEqual([192, logs]);
    refused(g, () => kilnClear(g), 'cold');

    // a ware that has rung is not cleared
    kilnDraw(g);
    kilnSet(g, 'ware_flask');
    g.p.kiln!.q = WARE.ware_flask.hold;
    refused(g, () => kilnClear(g), 'cold');
  });

  it('kilnMend: unknown ware, broken numbers, a moment in the future, nine banked: clay back', () => {
    const mend = (k: unknown, g = game()) => {
      g.p.kiln = k as KilnSave;
      kilnMend(g.p, 1000.5);
      return g;
    };
    for (const k of [null, 7, 'x', []]) expect(mend(k).p.kiln).toBeUndefined();

    let g = mend({ w: 'ware_lost', at: 5, h: 90, q: 3, f: 1, b: [['ware_lost', 9]], t: { ware_lost: 4, ware_flask: 2.7, ware_crock: -3, ware_crucible: 'x' }, n: -2 });
    expect(g.p.kiln).toEqual({ w: '', at: 0, h: 0, b: [], t: { ware_flask: 2, ware_crock: 0 }, n: 0 });
    expect(g.p.inv.every((e) => !e)).toBe(true);

    for (const bad of [{ at: NaN }, { h: null }, { q: 'x' }, { o: Infinity }, { f: 9 }]) {
      g = mend({ w: 'ware_flask', at: 5, h: 90, ...bad });
      expect(g.p.kiln, JSON.stringify(bad)).toEqual({ w: '', at: 0, h: 0 });
      expect(have(g, 'clay_red')).toBe(8);
    }
    g = mend({ w: '', at: 0, h: 0, b: [['ware_crucible', null]], e: [1, 'x'], t: 4, n: 'x' });
    expect(g.p.kiln).toEqual({ w: '', at: 0, h: 0, b: [] });
    expect(have(g, 'clay_red')).toBe(12);

    g = mend({ w: 'ware_flask', at: 9000, h: 999, q: 400.5, o: -4, e: [9000, -7], n: 3.9 });
    expect(g.p.kiln).toEqual({ w: 'ware_flask', at: 1000, h: 300, q: 40, o: 0, e: [1000, 0], n: 3 });

    // eight stand whole, more than this level may bank: none is taken off, and no other is taken
    const eight = Array.from({ length: 8 }, (): [string, number] => ['ware_flask', 9000]);
    const whole = eight.map((_, i) => ['ware_flask', 1000 + 240 * (i + 1)]);
    g = mend({ w: '', at: 0, h: 0, b: structuredClone(eight) });
    expect(g.p.kiln!.b).toEqual(whole);
    expect(g.p.inv.every((e) => !e)).toBe(true);
    give(g, 'clay_red', 8);
    give(g, 'log_pine', 4);
    refused(g, () => kilnBank(g, 'ware_flask'), 'shelf');

    g = mend({ w: '', at: 0, h: 0, b: [...structuredClone(eight), ['ware_crock', 9000]] });
    expect(g.p.kiln!.b).toEqual(whole);
    expect(have(g, 'clay_red')).toBe(16);

    // no room in the bags: to the Vault
    const full = game();
    stuff(full);
    full.p.stash.fill(null);
    mend({ w: 'ware_flask', at: NaN, h: 0 }, full);
    expect(countMat(full.p.stash, 'clay_red')).toBe(8);
  });

  it('a save round trip in mid-fire: the same second, the same result', () => {
    const g = game();
    stock(g);
    kilnSet(g, 'ware_flask');
    kilnFeed(g, 'log_pine');
    g.s.time = T0 + 6.4;
    kilnFeed(g, 'log_pine');
    g.s.time = T0 + 9.4;
    const loaded = new Game(migrate(JSON.parse(JSON.stringify(g.s))), SEED);
    expect(loaded.p.kiln).toEqual(g.p.kiln);
    for (const a of [g, loaded]) {
      for (const s of [13, 27, 43]) {
        a.s.time = T0 + s + 0.4;
        expect(kilnFeed(a, 'log_pine')).toBe('ok');
      }
      a.s.time = T0 + 50.4;
      expect(fire(a)).toMatchObject({ done: true, off: 0, trueFired: true });
    }
    expect(fire(loaded)).toEqual(fire(g));
  });

  it('what was dug is saved, kept to the last 300 s, and mended', () => {
    const g = game();
    const [one, two] = g.world.nodes.flatMap((n) => clayCut(g.world, n) ?? []).filter((c) => c.clay === 'clay_red');
    g.p.inv.fill(null);
    for (let i = 0; i < 4; i++) digClay(g, one.node);
    const s = migrate(JSON.parse(JSON.stringify(g.s)));
    expect(clayLeft(new Game(s, 1), one.node)).toBe(28);
    g.s.time = T0 + 301;
    digClay(g, two.node);
    expect(Object.keys(g.s.clay!)).toHaveLength(1);

    const mended = (clay: unknown) => {
      const o = { clay } as Parameters<typeof clayMend>[0];
      clayMend(o, T0);
      return o.clay;
    };
    expect(mended({ 5: [3.5, T0 - 10], 6: [99, T0 + 1000], 7: [4, T0 - 300], 8: ['x', T0], 9: null, x: [1, T0], 10: [0, T0] })).toEqual({ 5: [3, T0 - 10], 6: [32, T0] });
    for (const bad of [[], 'x', 5, null, {}]) expect(mended(bad)).toBeUndefined();
  });

  it('digClay: 32 lumps a player, full again 300 s after the last; locked, bags; two players at one cut', () => {
    const g = game();
    const cuts = g.world.nodes.flatMap((n) => clayCut(g.world, n) ?? []);
    const red = cuts.find((c) => c.clay === 'clay_red')!;
    const blue = cuts.find((c) => c.clay === 'clay_blue')!;
    const tree = g.world.nodes.find((n) => n.def.skill !== 'fishing')!;
    refused(g, () => digClay(g, tree), 'gone');
    refused(g, () => digClay(g, blue.node), 'locked');
    stuff(g);
    refused(g, () => digClay(g, red.node), 'bags');
    g.p.inv.fill(null);

    const xp = g.p.xp.kilncraft;
    const gathered = g.p.stats.gathered;
    expect(clayLeft(g, red.node)).toBe(32);
    expect(digClay(g, red.node)).toBe('ok');
    expect([clayLeft(g, red.node), have(g, 'clay_red'), g.p.stats.gathered - gathered]).toEqual([31, 1, 1]);
    expect(g.p.xp.kilncraft - xp).toBeCloseTo(10 * (1 + g.stats.xpGain / 100));
    for (let i = 1; i < 32; i++) expect(digClay(g, red.node)).toBe('ok');
    refused(g, () => digClay(g, red.node), 'empty');

    // another player's cut is their own
    const ch = newGame('Bryn', SEED).player;
    const b = g.addActor('bryn', 'p:Bryn', ch);
    g.withActor(b, () => {
      expect(clayLeft(g, red.node)).toBe(32);
      for (let i = 0; i < 32; i++) expect(digClay(g, red.node)).toBe('ok');
      expect(digClay(g, red.node)).toBe('empty');
    });

    g.s.time = T0 + 299;
    refused(g, () => digClay(g, red.node), 'empty');
    g.s.time = T0 + 300;
    expect(clayLeft(g, red.node)).toBe(32);
    expect(digClay(g, red.node)).toBe('ok');
    expect(clayLeft(g, red.node)).toBe(31);

    const slow = game(1);
    expect(digTime(slow, 'clay_red')).toBeCloseTo(2.4 / (1 + slow.stats.gatherSpeed / 100));
    const quick = game(11);
    expect(digTime(quick, 'clay_red')).toBeCloseTo((2.4 * 0.88) / (1 + quick.stats.gatherSpeed / 100));
    const master = game(99);
    expect(digTime(master, 'clay_blue')).toBeCloseTo((2.8 * 0.55) / (1 + master.stats.gatherSpeed / 100));
  });
});
