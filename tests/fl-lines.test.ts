// The words of the three people outside the walls (docs/design/first-lands.md §3, ticket F): the lint of their bank.
import { describe, expect, it } from 'vitest';
import { QUESTS } from '../src/data/quests';
import { CLOSED_TALK } from '../src/data/realmclosed';
import type { Bank } from '../src/data/townlines';
import { COUNT_WORDS, WAYSIDE_LINES } from '../src/data/waysidelines';
import { WAYSIDERS, WAYSIDE_IDS } from '../src/data/waysiders';
import { fill } from '../src/game/townvoice';

const BANKS = WAYSIDE_IDS.flatMap((who) => Object.entries(WAYSIDE_LINES[who] as Record<string, Bank>).map(([t, b]) => ({ id: `${who}.${t}`, who, t, b })));
const LINES = BANKS.flatMap((x) => x.b.says.split(' / ').map((v, i) => ({ ...x, id: `${x.id}#${i}`, v })));
/** The longest each slot can be. */
const LONGEST = { qty: 9999, mat: 'log_pine', n: 999, dir: 'south-east', far: 'A fair walk', who: 'W'.repeat(16), count: 'Eleven' };
const words = (v: string, n: number) => v.replace(/\*$/, '').toLowerCase().split(/\s+/).slice(0, n).join(' ').replace(/[.,?:;]/g, '');

describe('the waysiders speak', () => {
  it('a first word for each goal they serve and for no other: a bubble of one variant, no slot, one sentence, no order', () => {
    for (const who of WAYSIDE_IDS) {
      const first = BANKS.filter((x) => x.who === who && x.t.startsWith('first_'));
      expect(first.map((x) => x.t.slice(6)).sort(), who).toEqual([...WAYSIDERS[who].goals].sort());
      for (const { id, b } of first) {
        expect(b, id).toMatchObject({ kind: 'b', rung: 1, slots: '' });
        expect(b.says, id).toMatch(/^[^.?!/*]+\.$/);
        expect(b.says, id).not.toMatch(/^(Go|Take|Try|Get|Use|Keep|Mind|Step|Bring|Start|Stand|Find|Make|Cook|Don't|Never|Always)\b|\b(you must|you should|you need|have to)\b/i);
      }
    }
  });
  it('someone always has an answer: rungs go up, an hour of six variants, every hour and season, slots declared', () => {
    for (const who of WAYSIDE_IDS) {
      const list = BANKS.filter((x) => x.who === who);
      expect(list.map((x) => x.b.rung), who).toEqual(list.map((x) => x.b.rung).sort());
      expect(WAYSIDE_LINES[who].hour.says.split(' / '), who).toHaveLength(6);
      for (const t of ['hour', 'dawn', 'dusk', 'night', 'sapwake', 'cinderwane', 'greyrun', 'stillwhite']) expect(list.find((x) => x.t === t)?.b, `${who}.${t}`).toMatchObject({ kind: 'r', rung: 4, slots: '' });
    }
    for (const { id, b } of BANKS) {
      const used = new Set([...b.says.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((s) => s !== 'player'));
      expect([...used].sort(), id).toEqual(b.slots.split(' ').filter(Boolean).sort());
      // (a bubble is written without the player's name; a hook needs no slot)
      if (b.kind === 'b') expect(b.says, id).not.toContain('{player}');
      if (b.kind === 'r' && b.rung === 2) expect(b.slots, id).toBe('');
    }
  });
  it("their own quests, as many as the data gives them: an ask said once, an end, two memories, a word for a real step at most; a line with one chance has no habit mark", () => {
    for (const who of WAYSIDE_IDS) {
      const banks = WAYSIDE_LINES[who] as Record<string, Bank>;
      const given = QUESTS.filter((d) => 'person' in d.giver && d.giver.person === who);
      expect(given.length, who).toBeGreaterThan(0);
      const left = new Set(Object.keys(banks).filter((t) => t.startsWith('q_')));
      for (const d of given) {
        for (const p of ['ask', 'done', 'end']) expect(left.delete(`${d.id}_${p}`), `${who}: ${d.id}_${p}`).toBe(true);
        expect(banks[`${d.id}_ask`].once, d.id).toBe(true);
        expect(banks[`${d.id}_done`].says.split(' / '), d.id).toHaveLength(2);
        // (while it runs: `_<n>`, step n the last one done, so never the last step's)
        for (let n = 1; n < d.steps.length; n++) if (left.delete(`${d.id}_${n}`)) expect(banks[`${d.id}_${n}`].once, `${d.id}_${n}`).toBe(true);
      }
      expect([...left], who).toEqual([]);
    }
    for (const { id, t, b } of BANKS) if (b.once || /^first_|_end$/.test(t)) expect(b.says, id).not.toMatch(/ \/ |\*/);
  });
  it('filled, 95 characters at most and three sentences', () => {
    for (const { id, v } of LINES) {
      const out = fill(v, LONGEST, 'P'.repeat(16));
      expect(out, id).toHaveLength(1);
      expect(out![0].text.length, `${id}: ${out![0].text}`).toBeLessThanOrEqual(95);
      expect(out![0].text.match(/[.?](?= |$)/g)!.length, id).toBeLessThanOrEqual(3);
    }
  });
  it('nothing closed, no word of the screen, no shout, no invented length of time, no weather but the season\'s', () => {
    for (const { id, t, v } of LINES) {
      expect(CLOSED_TALK.test(v), `${id}: ${v}`).toBe(false);
      expect(v, id).not.toMatch(/!|\b(level|quest|click|tap|server|xp|soon|later)\b/i);
      expect(v, id).not.toMatch(/\b(years?|months?|weeks?|days|hours|minutes?|seconds|winters?|summers?|autumns?|yesterday|ages|all my life)\b/i);
      if (t !== 'greyrun') expect(v, id).not.toMatch(/\b(rain\w*|drizzle|mist)\b/i);
      if (t !== 'stillwhite') expect(v, id).not.toMatch(/\b(frost|snow|ice|frozen)\b/i);
    }
  });
  it('no two begin alike: not in two words anywhere, not in one word of the same person', () => {
    const seen = new Map<string, string>();
    const twice: string[] = [];
    for (const { id, who, v } of LINES) {
      for (const key of [words(v, 2), `${who}: ${words(v, 1)}`]) {
        if (seen.has(key)) twice.push(`${seen.get(key)} and ${id}: "${key}"`);
        else seen.set(key, id);
      }
    }
    expect(twice).toEqual([]);
  });
  it('the habit is under one line in three, for each of them', () => {
    for (const who of WAYSIDE_IDS) {
      const said = LINES.filter((x) => x.who === who);
      const habit = said.filter((x) => x.v.endsWith('*')).length;
      expect(habit, who).toBeGreaterThan(0);
      expect(habit / said.length, who).toBeLessThan(1 / 3);
    }
  });
  it('Dunstan counts in words: twelve of them, the second is Two', () => {
    expect(COUNT_WORDS).toHaveLength(13);
    expect(fill(WAYSIDE_LINES.sparrer.count.says, { count: COUNT_WORDS[2] }, '')).toEqual([{ text: 'Two.' }]);
  });
});
