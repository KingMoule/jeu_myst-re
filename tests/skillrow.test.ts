import { describe, expect, it } from 'vitest';
import { levelProgress, xpForLevel, MAX_LEVEL } from '../src/data/skills';
import { skillPctLabel, skillXpLine } from '../src/ui/skillrow';

const fmt = (n: number) => String(Math.floor(n));

describe('skills panel progress labels', () => {
  it('stays quiet on an untouched level', () => {
    expect(skillPctLabel(levelProgress(0))).toBe('');
    expect(skillPctLabel(levelProgress(xpForLevel(5)))).toBe('');
  });
  it('shows the whole percent toward the next level, never 100% early', () => {
    const base = xpForLevel(5);
    const need = xpForLevel(6) - base;
    expect(skillPctLabel(levelProgress(base + need / 2))).toBe('50%');
    expect(skillPctLabel(levelProgress(base + need - 0.01))).toBe('99%');
  });
  it('never prints NaN', () => {
    expect(skillPctLabel({ level: 1, cur: NaN, need: 10, pct: NaN })).toBe('');
    expect(skillPctLabel({ level: 1, cur: 5, need: 10, pct: NaN })).toBe('');
  });
  it('reads max at the cap, with no xp fraction in the tooltip', () => {
    const lp = levelProgress(xpForLevel(MAX_LEVEL));
    expect(skillPctLabel(lp)).toBe('max');
    expect(skillXpLine(lp, fmt)).toBe('Highest level reached.');
  });
  it('tooltip line names what is left to the next level', () => {
    const base = xpForLevel(2);
    const lp = levelProgress(base + 10);
    expect(skillXpLine(lp, fmt)).toContain(`<b>${fmt(lp.need - 10)}</b> to level 3`);
  });
});

// polish-ui1 §5 (docs/design/polish-ui1.md): filled by swarm ticket polish-ui1-W1.3
describe('XP per hour (XpRate, xpRateLine)', () => {
  it.todo('is 0 until 60 s of history, then the gain over the kept span per hour');
  it.todo('keeps one sample per stepS and drops samples older than windowS');
  it.todo('starts over after a gap longer than gapS or when the clock goes back');
  it.todo('is 0 for a skill without gain and when the last sample is stale');
  it.todo('xpRateLine: empty without a rate, the ETA before the cap, no ETA at the cap');
});
