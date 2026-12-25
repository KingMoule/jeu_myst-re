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
});
