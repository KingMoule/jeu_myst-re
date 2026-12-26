import { describe, expect, it } from 'vitest';
import { goesOn, stopAt } from '../src/ui/kit/more';

const rows = (from: number, high: number, n: number) => Array.from({ length: n }, (_, i) => ({ top: from + i * high, bottom: from + (i + 1) * high }));

describe('a sheet that goes on below', () => {
  it('says so until its last line shows', () => {
    expect(goesOn(0, 300, 500)).toBe(true);
    expect(goesOn(150, 300, 500)).toBe(true);
    expect(goesOn(200, 300, 500)).toBe(false);
    expect(goesOn(190, 300, 500), 'a sliver is not worth a page').toBe(false);
    expect(goesOn(0, 300, 300)).toBe(false);
    expect(goesOn(180, 300, 500, 24), 'only the padding under the last line').toBe(false);
    expect(goesOn(0, 0, 500), 'a closed window').toBe(false);
  });
  it('stops on a whole row', () => {
    expect(stopAt(270, rows(0, 28, 20), 200)).toBe(252);
    expect(stopAt(252, rows(0, 28, 20), 200), 'the line falls between two rows').toBe(252);
    expect(stopAt(270, [], 200)).toBe(270);
  });
  it('where two columns differ, goes up until neither is cut, but not past the least', () => {
    const two = [...rows(0, 28, 20), { top: 230, bottom: 260 }];
    expect(stopAt(270, two, 200)).toBe(224);
    expect(stopAt(270, two, 240)).toBe(252);
  });
  it('never leaves a heading alone over the tab', () => {
    const list = [...rows(0, 28, 8), { top: 224, bottom: 250, head: true }, ...rows(250, 28, 8)];
    expect(stopAt(270, list, 200), 'its rows are below: it goes with them').toBe(224);
    expect(stopAt(290, list, 200), 'one of its rows shows: it stays').toBe(278);
    expect(stopAt(270, [{ top: 196, bottom: 222, head: true }, { top: 222, bottom: 250, head: true }, ...rows(250, 28, 8)], 210), 'nor two of them').toBe(196);
    expect(stopAt(584, [{ top: 459, bottom: 497, head: true }, { top: 505, bottom: 535, head: true }, { top: 538, bottom: 586 }], 512), 'a title and the head of its table go with a first row of two lines').toBe(459);
    expect(stopAt(270, [{ top: 100, bottom: 126, head: true }, { top: 126, bottom: 400 }], 200), 'but no more than a little higher').toBe(270);
  });
  it('a row of the next column does not keep a heading company', () => {
    const list = [{ top: 224, bottom: 250, left: 0, right: 200, head: true }, { top: 250, bottom: 290, left: 0, right: 200 }, { top: 226, bottom: 250, left: 220, right: 400 }];
    expect(stopAt(270, list, 200)).toBe(224);
    expect(stopAt(270, [...list.slice(0, 1), { top: 250, bottom: 268, left: 0, right: 200 }, list[2]], 200)).toBe(270);
  });
  it('keeps a table with its title when a tall row in the box beside it would cut them apart', () => {
    const rows = [
      { top: 257, bottom: 292, left: 0, right: 450, head: true }, { top: 300, bottom: 330, left: 0, right: 450, head: true },
      { top: 330, bottom: 359, left: 0, right: 450 }, { top: 359, bottom: 388, left: 0, right: 450 }, { top: 326, bottom: 394, left: 480, right: 740 },
    ];
    expect(stopAt(392, rows, 320)).toBe(392);
  });
});
