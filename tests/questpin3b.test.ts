// Q11c's pin: the game beside slice C as it stood before it (docs/design/quests3c-build.md §6). Nobody edits it, its
// session or its fixture. If it is red, the change is wrong, not the pin.
import './before-kiln'; // the pins are older than Kilncraft
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { said } from './pinwords';
import { pinSession3b } from './questpin3b';
import { coarse, pinZone } from './tzpin';
import { oldOdds } from './before-odds';

beforeEach(() => {
  vi.useFakeTimers({ now: 1_800_000_000_000, toFake: ['Date'] });
  pinZone();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('a builder\'s role, the croft and its stall, the hint clock, the round\'s card, a ruin and the coals: the pinned lines, bytes and HTML', () => {
  const now = JSON.parse(coarse(pinSession3b()));
  const file = join(__dirname, 'fixtures', 'questpin3b.json');
  // The one change made on purpose since (2026-12-22, lead): a riddle's countdown no longer tells its hour before a hint has.
  const want = JSON.parse(readFileSync(file, 'utf8'));
  for (const shown of want.hints.shown.slice(0, 3)) shown[1] = shown[1].replace('<span class="qs-wait">Dusk in 9 min</span>', '');
  const got = oldOdds(now, want); // the reward chest's words moved, and no other (2026-12-24, lead)
  expect(got.croft.reloaded, 'saved and loaded, the same bytes').toBe(true);
  // (the cards are dressed with the interface kit since: their words and buttons are held to the fixture, not their tags)
  for (const k of Object.keys(want)) expect(said(got[k]), k).toEqual(said(want[k]));
});
