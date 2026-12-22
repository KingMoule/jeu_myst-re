// Q11c's pin: the game beside slice C as it stood before it (docs/design/quests3c-build.md §6). Nobody edits it, its
// session or its fixture. If it is red, the change is wrong, not the pin.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { pinSession3b } from './questpin3b';
import { coarse, pinZone } from './tzpin';

beforeEach(() => {
  vi.useFakeTimers({ now: 1_800_000_000_000, toFake: ['Date'] });
  pinZone();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('a builder\'s role, the croft and its stall, the hint clock, the round\'s card, a ruin and the coals: the pinned lines, bytes and HTML', () => {
  const got = JSON.parse(coarse(pinSession3b()));
  const file = join(__dirname, 'fixtures', 'questpin3b.json');
  const want = JSON.parse(readFileSync(file, 'utf8'));
  expect(got.croft.reloaded, 'saved and loaded, the same bytes').toBe(true);
  for (const k of Object.keys(want)) expect(got[k], k).toEqual(want[k]);
});
