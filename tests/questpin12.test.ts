// Q11a: chapters 1 and 2 play the same. A scripted session of every quest shipped before chapter 3 (and the week's riddle
// and the season's rite), pinned on main v0.207.1 BEFORE the first edit of chapter 3: each line, each card's count, the
// saved book's bytes, the pay. The fixture is never written again for chapter 3: a difference is a bug in the change.
// (The one wanted difference, the week's riddle answering a wrong place, is tests/questwrong.test.ts's, not here.)
import './before-kiln'; // the pins are older than Kilncraft
import { readFileSync } from 'fs';
import { join } from 'path';
import { expect, it } from 'vitest';
import { pinSession } from './questpin12';

it('a scripted session of chapters 1 and 2 gives the pinned lines, counts, bytes and pay', () => {
  const want = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'questpin12.json'), 'utf8'));
  const got = pinSession();
  expect(got.lines).toEqual(want.lines);
  expect(got.book).toBe(want.book);
  expect(got.reloaded).toBe(want.book);
  expect(got.pay).toEqual(want.pay);
});
