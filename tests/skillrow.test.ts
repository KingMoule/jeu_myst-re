import { describe, expect, it } from 'vitest';
import { levelProgress, xpForLevel, MAX_LEVEL, SKILLS } from '../src/data/skills';
import { migrate, newGame } from '../src/game/save';
import { howtoOpen, hudSkill, savedPin, skillBarWords, skillPctLabel, skillSections, skillXpLine, togglePin, XpRate, xpRateLine } from '../src/ui/skillrow';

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
  it('the bar says what fills it, also while it is empty, and the cap', () => {
    expect(skillBarWords(levelProgress(0), fmt)).toBe(`0 / ${xpForLevel(2)} xp to level 2`);
    expect(skillBarWords(levelProgress(xpForLevel(2) + 10), fmt)).toBe(`10 / ${xpForLevel(3) - xpForLevel(2)} xp to level 3`);
    expect(skillBarWords({ level: 1, cur: NaN, need: 10, pct: NaN }, fmt)).toBe('0 / 10 xp to level 2');
    expect(skillBarWords(levelProgress(xpForLevel(MAX_LEVEL)), fmt)).toBe('Highest level');
  });
  it('tooltip line names what is left to the next level', () => {
    const base = xpForLevel(2);
    const lp = levelProgress(base + 10);
    expect(skillXpLine(lp, fmt)).toContain(`<b>${fmt(lp.need - 10)}</b> to level 3`);
  });
});

// polish-ui1 §5 (docs/design/polish-ui1.md)
describe('XP per hour (XpRate, xpRateLine)', () => {
  it('is 0 until 60 s of history, then the gain over the kept span per hour', () => {
    const r = new XpRate();
    r.sample({ logging: 0 }, 0);
    r.sample({ logging: 100 }, 30);
    expect(r.perHour('logging', 30)).toBe(0);
    r.sample({ logging: 200 }, 60);
    expect(r.perHour('logging', 60)).toBe(12000);
  });
  it('keeps one sample per stepS and drops samples older than windowS', () => {
    const r = new XpRate();
    r.sample({ logging: 0 }, 0);
    r.sample({ logging: 500 }, 5); // ignored: 5 s after the last
    r.sample({ logging: 100 }, 60);
    expect(r.perHour('logging', 60)).toBe(6000);
    const q = new XpRate();
    for (let t = 0; t <= 700; t += 10) q.sample({ logging: t }, t);
    // the window is 600 s: the first kept sample is at t=100, so 600 xp over 600 s
    expect(q.perHour('logging', 700)).toBe(3600);
    const samples = (q as unknown as { samples: { t: number }[] }).samples;
    expect(700 - samples[0].t).toBeLessThanOrEqual(600);
  });
  it('starts over after a gap longer than gapS or when the clock goes back', () => {
    const r = new XpRate();
    r.sample({ logging: 0 }, 0);
    r.sample({ logging: 100 }, 60);
    expect(r.perHour('logging', 60)).toBeGreaterThan(0);
    r.sample({ logging: 5000 }, 180); // 120 s gap
    expect(r.perHour('logging', 180)).toBe(0);
    r.sample({ logging: 5100 }, 240);
    expect(r.perHour('logging', 240)).toBe(6000);
    r.sample({ logging: 0 }, 10); // the clock went back (a new game)
    expect(r.perHour('logging', 10)).toBe(0);
  });
  it('is 0 for a skill without gain and when the last sample is stale', () => {
    const r = new XpRate();
    r.sample({ logging: 10, mining: 5 }, 0);
    r.sample({ logging: 110, mining: 5 }, 60);
    expect(r.perHour('mining', 60)).toBe(0);
    expect(r.perHour('fishing', 60)).toBe(0);
    expect(r.perHour('logging', 60)).toBe(6000);
    expect(r.perHour('logging', 60 + 61)).toBe(0);
  });
  it('xpRateLine: empty without a rate, the ETA before the cap, no ETA at the cap', () => {
    expect(xpRateLine(12000, 6000, fmt)).toBe('12000 xp/h lately · next level in about 30m 0s');
    expect(xpRateLine(0, 10, fmt)).toBe('');
    expect(xpRateLine(NaN, 10, fmt)).toBe('');
    expect(xpRateLine(500, 0, fmt)).toBe('500 xp/h lately');
  });
});

describe('skill pin (Polish: UI 2)', () => {
  it('the health frame follows the pinned skill, else the last one trained', () => {
    expect(hudSkill(null, 'mining')).toBe('mining');
    expect(hudSkill('fishing', 'mining')).toBe('fishing');
  });
  it('a tap pins a skill, a second tap on it unpins, a tap on another moves the pin', () => {
    expect(togglePin(null, 'mining')).toBe('mining');
    expect(togglePin('mining', 'mining')).toBeNull();
    expect(togglePin('mining', 'fishing')).toBe('fishing');
  });
  it('the pin survives a save and a load; an old save has none; an unknown skill is ignored', () => {
    const s = newGame('Pin');
    expect(savedPin(migrate(JSON.parse(JSON.stringify(s))).settings.hudSkill)).toBeNull();
    s.settings.hudSkill = 'fishing';
    expect(savedPin(migrate(JSON.parse(JSON.stringify(s))).settings.hudSkill)).toBe('fishing');
    // unpinned: nothing is left in the save
    s.settings.hudSkill = undefined;
    expect(JSON.stringify(s)).not.toContain('hudSkill');
    for (const bad of ['juggling', 'toString', '', 3, null, {}]) expect(savedPin(bad)).toBeNull();
  });
});

describe('skills panel sections (look 2)', () => {
  it('every skill stands once, under fighting, gathering or crafting', () => {
    const xp = newGame('Sections').player.xp;
    xp.mining = xpForLevel(5) + (xpForLevel(6) - xpForLevel(5)) / 2;
    const sections = skillSections(xp);
    expect(sections.map((s) => s.title)).toEqual(['Fighting', 'Gathering', 'Crafting']);
    expect(sections.flatMap((s) => s.rows.map((r) => r.def.id)).sort()).toEqual(SKILLS.map((s) => s.id).sort());
    for (const s of sections) for (const r of s.rows) expect(r.def.kind).toBe(s.kind);
    expect(sections[1].rows.find((r) => r.def.id === 'mining')).toMatchObject({ level: 5, label: '50%' });
  });
  it('the how-to is open early on, and stays as the player left it', () => {
    expect(howtoOpen(15)).toBe(true);
    expect(howtoOpen(40)).toBe(false);
    expect(howtoOpen(40, true)).toBe(true);
    expect(howtoOpen(15, false)).toBe(false);
  });
});
