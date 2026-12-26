// Q11b: chapters 1 to 3A play the same. Slice A's two quests by each of their deeds, with every wrong guess (lines, counts,
// the saved book's bytes, the pay), the cards of the twelve shipped quests, and the v1 save's book: pinned on slice A's
// last commit BEFORE the first edit of slice B. The fixture is never written again for slice B: a difference is a bug.
import './before-kiln'; // the pins are older than Kilncraft
import { readFileSync } from 'fs';
import { join } from 'path';
import { expect, it } from 'vitest';
import { oldLand } from './before-names'; // and than the places' words
import { said } from './pinwords';
import { pinSession3a } from './questpin3a';
import { oldOdds } from './before-odds';

it('a scripted session of slice A, the shipped cards and the v1 save give the pinned lines, bytes, pay and HTML', () => {
  const want = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'questpin3a.json'), 'utf8'));
  const got = oldOdds(JSON.parse(JSON.stringify(pinSession3a()), (_k, v) => (typeof v === 'string' ? oldLand(v) : v)), want); // the reward chest's words moved, and no other
  for (const [i, r] of got.runs.entries()) {
    expect(r.lines, `run ${i}`).toEqual(want.runs[i].lines);
    expect(r, `run ${i}`).toEqual(want.runs[i]);
    expect(r.reloaded, `run ${i}: saved and loaded, the same bytes`).toBe(true);
  }
  expect(got.v1).toEqual(want.v1);
  expect(got.pity).toEqual(want.pity);
  // (the cards are dressed with the interface kit since: their words and buttons are held to the fixture, not their tags)
  expect(said(got.onOffer)).toEqual(said(want.onOffer));
  expect(said(got.done)).toEqual(said(want.done));
});
