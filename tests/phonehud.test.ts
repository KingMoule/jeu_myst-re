import { describe, expect, it } from 'vitest';
import { PHONE_Q, phoneLayout, rollUpBadges } from '../src/ui/menusheet';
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

describe('phone HUD: menu badge roll-up', () => {
  it('shows nothing when no entry has a badge', () => {
    expect(rollUpBadges([])).toBeNull();
    expect(rollUpBadges([null, undefined, null])).toBeNull();
    expect(rollUpBadges(['0'])).toBeNull();
  });
  it('sums counts, capped at 9+', () => {
    expect(rollUpBadges(['2', null, '3'])).toBe('5');
    expect(rollUpBadges(['7', '4'])).toBe('9+');
  });
  it('a count wins over notices; notices alone make a dot', () => {
    expect(rollUpBadges(['!', '2'])).toBe('2');
    expect(rollUpBadges(['!', null])).toBe('');
    expect(rollUpBadges([''])).toBe('');
  });
});

describe('phone HUD: layout switch', () => {
  it('follows the phone breakpoint', () => {
    const seen: string[] = [];
    const mm = (m: boolean) => (q: string) => (seen.push(q), { matches: m });
    expect(phoneLayout(mm(true))).toBe(true);
    expect(phoneLayout(mm(false))).toBe(false);
    expect(seen[0]).toBe(PHONE_Q);
    expect(phoneLayout(undefined)).toBe(false);
  });
});

describe('phone HUD: locked hotbar slots', () => {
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
