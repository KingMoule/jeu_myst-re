// Small pieces of the HUD: action icons, locked slots, names in a crowd, the goal above a tip, the side menu along the top.
import { describe, expect, it } from 'vitest';
import { goalFolded, goalKept, goalWords } from '../src/ui/goalcard';
import { tightDesktop } from '../src/ui/uiscale';
import { abilityLockHint, draughtHint } from '../src/ui/hotbarhints';
import { CROWD_DIM, CROWD_FROM, CROWD_FULL, crowdDim, labelFade } from '../src/render/seethrough';
import { ABILITIES } from '../src/game/game';
import { actionIcon } from '../src/ui/actionicons';

it('has distinct pixel icons with text fallbacks and no external graphics', () => {
  const ids = [...ABILITIES.map(a => a.id), 'eat', 'drink'];
  const icons = ids.map(id => actionIcon(id, '?'));
  expect(new Set(icons).size).toBe(ids.length);
  for (const icon of icons) {
    expect(icon).toContain('viewBox="0 0 16 16"');
    expect(icon).toContain('aria-hidden="true"');
    expect(icon).not.toContain('href');
  }
  expect(actionIcon('new-action', '★')).toBe('★');
});

describe('locked hotbar slots', () => {
  it('says how a technique unlocks, from its Combat level', () => {
    const sweep = ABILITIES.find((a) => a.id === 'sweep')!;
    const h = abilityLockHint(sweep, 3)!;
    expect(h).toContain(`Combat level ${sweep.level}`);
    expect(h).toContain('you are level 3');
    expect(abilityLockHint(sweep, sweep.level)).toBeNull();
    // the first technique is never locked
    expect(abilityLockHint(ABILITIES[0], 1)).toBeNull();
  });
  it('the draught slot explains where draughts come from only when there are none', () => {
    expect(draughtHint(0)).toMatch(/Alembic/);
    expect(draughtHint(2)).toBeNull();
  });
});

describe('crowd labels', () => {
  it('dims ordinary names only in a crowd, a little, and never below CROWD_DIM', () => {
    expect(crowdDim(0)).toBe(1);
    expect(crowdDim(CROWD_FROM)).toBe(1);
    expect(crowdDim(CROWD_FULL)).toBeCloseTo(CROWD_DIM);
    expect(crowdDim(200)).toBeCloseTo(CROWD_DIM);
    const mid = crowdDim((CROWD_FROM + CROWD_FULL) / 2);
    expect(mid).toBeLessThan(1);
    expect(mid).toBeGreaterThan(CROWD_DIM);
    expect(CROWD_DIM).toBeGreaterThanOrEqual(0.6);
  });
  it('multiplies the far fade: a near name in a crowd stays more visible than a far one at the usual zoom', () => {
    expect(labelFade(0, 0) * crowdDim(50)).toBeGreaterThan(labelFade(100, 0));
  });
});

it('the side menu lies along the top only where windows would run over it', () => {
  expect(tightDesktop(1366, 1)).toBe(false);
  expect(tightDesktop(1280, 1)).toBe(false);
  expect(tightDesktop(1366, 1.5)).toBe(true);
  expect(tightDesktop(1920, 1.5)).toBe(false);
  // (no room between the player's frame and the map for it)
  expect(tightDesktop(800, 1)).toBe(false);
});

it("a tip leaves the goal's title, count and instruction above it", () => {
  const both = goalKept('🎯', 'First Timber', '2/6', 'Click a <b>pine</b>');
  expect(both).toMatch(/^<div class="g-kept">.*First Timber.*2\/6.*Click a <b>pine<\/b>.*<\/div>$/);
  expect(goalKept('🎯', 'First Timber', '2/6')).toBe('<div class="g-title g-kept">🎯 First Timber <span class="g-n">2/6</span></div>');
  expect(goalKept('📜', "A <b> thing")).not.toMatch(/<b>|g-n/);
});

it('the goal folds to its title only while the bags share the page with a station, and its words are kept for the pointer', () => {
  expect(goalFolded('panel inv station wide')).toBe(true);
  expect(['panel inv', 'panel station wide', '', undefined].map((on) => goalFolded(on))).toEqual([false, false, false, false]);
  // (a large screen has the room; a goal keeps its instruction)
  expect([goalFolded('panel inv station', true), goalFolded('panel inv station', false, true)]).toEqual([false, false]);
  expect(goalWords([[true, ' Pest Control 0/3 '], [false, 'Eat & <rest>'], [false, ' ']])).toBe('<div class="nm gold">Pest Control 0/3</div><div>Eat &amp; &lt;rest&gt;</div>');
});
