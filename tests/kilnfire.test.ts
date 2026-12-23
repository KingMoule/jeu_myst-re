import { describe, expect, it } from 'vitest';
import { FUELS, WARE, WARES, type Ware } from '../src/data/kiln';
import { fireAt, kilnWind, wareEdges, wordAt, type Fire } from '../src/game/kilnfire';
import type { KilnSave } from '../src/game/state';

/** The straw of the exact fires (60 s), with a level of its own: the ware that wants straw is ware_crucible_blue. */
const STRAW: Ware = { ...WARE.ware_flask_glazed, id: 'straw', colour: 'straw', hold: 60 };
type Throw = [second: number, fuel: 1 | 2 | 3];
const all = (fuel: 1 | 2 | 3, ...at: number[]): Throw[] => at.map((s) => [s, fuel]);

/** Plays a list of throws as `kilnFeed` does (the state moves to the throw), from second T0, and asks at every second. */
const T0 = 1000;
function play(ware: Ware, start: number, throws: Throw[], level = ware.level, until = 900): { at: number; fire: Fire } {
  let k: KilnSave = { w: ware.id, at: T0, h: start * 3 };
  for (let s = 0; s <= until; s++) {
    const f = fireAt(k, ware, level, T0 + s + 0.4);
    if (f.done) return { at: s, fire: f };
    const t = throws.find(([at]) => at === s);
    if (!t) continue;
    expect(f.burning, `a log still burns at ${s}`).toBe(0);
    k = { w: ware.id, at: T0 + s, h: f.heat, q: f.held, o: f.off, f: t[1] };
  }
  return { at: -1, fire: fireAt(k, ware, level, T0 + until) };
}

describe('the fire of the Kiln', () => {
  const { ware_flask: flask, ware_crucible: crucible } = WARE;
  it.each<[string, Ware, number, Throw[], number, number]>([
    ['cherry, pine, good', flask, 22, all(1, 0, 6, 13, 27, 43), 50, 0],
    ['cherry, pine, late by 1 s', flask, 22, all(1, 0, 6, 16, 32, 48), 59, 9],
    ['cherry, pine, careless', flask, 22, all(1, 0, 6, 19, 35, 51, 67), 78, 28],
    ['cherry, pine, from 8', flask, 8, all(1, 0, 6, 12, 18, 29, 45), 59, 0],
    ['cherry, pine, from 50', flask, 50, all(1, 0, 23, 39), 40, 0],
    ['cherry, oak, good', flask, 22, all(2, 0, 7, 27), 46, 1],
    ['cherry, oak, careless', flask, 22, all(2, 0, 11, 35, 59), 63, 18],
    ['orange, pine, good', crucible, 22, all(1, 0, 6, 12, 18, 27, 43, 59), 70, 0],
    ['orange, pine, late by 1 s', crucible, 22, all(1, 0, 6, 12, 18, 32, 48, 64, 80), 82, 12],
    ['orange, pine, careless', crucible, 22, all(1, 0, 6, 12, 18, 35, 51, 67, 83, 99), 105, 35],
    ['orange, oak, good', crucible, 22, all(2, 0, 6, 13, 35, 59), 62, 1],
    ['straw, pine, good', STRAW, 22, all(1, 0, 6, 12, 18, 24, 31, 43, 59, 75), 90, 1],
    ['straw, pine, late by 1 s', STRAW, 22, all(1, 0, 6, 12, 18, 24, 32, 48, 64, 80, 96), 104, 15],
    ['straw, oak, at "sinking"', STRAW, 22, all(2, 0, 6, 12, 19, 43, 67, 91), 94, 18],
    ['straw, oak, word lost', STRAW, 22, all(2, 0, 6, 12, 23, 47, 71), 82, 6],
    ['straw, oak then pitch', STRAW, 22, [...all(2, 0, 6, 12), ...all(3, 18, 48)], 76, 0],
  ])('%s', (_, ware, start, throws, rings, off) => {
    const r = play(ware, start, throws);
    expect([r.at, r.fire.off]).toEqual([rings, off]);
    expect(r.fire.trueFired).toBe(off <= 10);
  });

  it('a hand that throws the second after "sinking" shows is true from every start', () => {
    for (const ware of WARES)
      for (let start = 6; start <= 60; start++) {
        let k: KilnSave = { w: ware.id, at: 0, h: start * 3 };
        let sank = false;
        let f = fireAt(k, ware, ware.level, 0);
        for (let s = 0; s < 400 && !f.done; s++) {
          f = fireAt(k, ware, ware.level, s);
          if (!f.done && !f.burning && (sank || f.cue === 'low')) k = { w: ware.id, at: s, h: f.heat, q: f.held, o: f.off, f: 1 };
          sank = f.cue === 'sinking';
        }
        expect(f.trueFired, `${ware.id} from ${start}`).toBe(true);
      }
  });

  it('a log whenever it may, and the fire goes white and never rings', () => {
    const r = play(STRAW, 22, Array.from({ length: 150 }, (_, i): Throw => [i * 6, 1]));
    expect([r.at, r.fire.word]).toEqual([-1, 'white']);
  });

  it('says the ware\'s own colour in both overlaps, and widens downwards with practice', () => {
    for (const heat of [56, 59, 62]) {
      expect(wordAt(flask, 1, heat * 3)).toBe('cherry');
      expect(wordAt(crucible, 7, heat * 3)).toBe('orange');
    }
    for (const heat of [72, 76]) {
      expect(wordAt(crucible, 7, heat * 3)).toBe('orange');
      expect(wordAt(STRAW, 16, heat * 3)).toBe('straw');
    }
    expect(wareEdges(flask, 1)).toEqual([120, 186]);
    expect(wareEdges(flask, 25)).toEqual([96, 186]);
    expect(wareEdges(flask, 90)).toEqual([96, 186]);
  });

  it('left alone it sinks and waits; a day later nothing is lost and one log wakes it', () => {
    const k: KilnSave = { w: flask.id, at: 0, h: 150, q: 5, o: 0, f: 1 };
    const day = fireAt(k, flask, 1, 86400);
    expect(day).toMatchObject({ heat: 0, word: 'dull', cue: 'low', done: false, burning: 0 });
    expect(day.held).toBeGreaterThan(5);
    expect(day.held + day.off).toBe(86405);
    expect(fireAt({ ...k, at: 86400, h: day.heat, q: day.held, o: day.off }, flask, 1, 86406).heat).toBe(6 * (FUELS[0].add - 3));
  });

  it('the wind pulls by three at most, either way', () => {
    const seen = new Set(Array.from({ length: 2000 }, (_, t) => kilnWind(t)));
    expect([...seen].sort((a, b) => a - b)).toEqual([-3, -2, -1, 0, 1, 2, 3]);
  });
});
