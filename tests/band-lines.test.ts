// Ticket B1.6 (docs/design/realm-parties.md §4): src/data/bandlines.ts.
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { BAND_LINES, TONE, WHY_WORDS, bandLine, type BandMoment, type BandTone } from '../src/data/bandlines';
import { BASES, MATERIALS, TIER_NAMES, WOOD_TIER_NAMES } from '../src/data/items';
import { MONSTERS, REALM2_MONSTERS } from '../src/data/monsters';
import type { Personality } from '../src/data/names';
import { CLOSED_TALK } from '../src/data/realmclosed';
import { SETS, UNIQUES } from '../src/data/uniques';
import { makeItem } from '../src/game/loot';
import { NAME_MAX } from '../src/game/realm/wire';
import { mobsName } from '../src/game/tally';

const MOMENTS = Object.keys(BAND_LINES) as BandMoment[];
const TONES: BandTone[] = ['easy', 'dry', 'blunt'];
const linesOf = (m: BandMoment) => TONES.flatMap((t) => BAND_LINES[m][t]);
const ALL = MOMENTS.flatMap((m) => linesOf(m).map((line) => ({ m, line })));

/** The slots of each moment, as the comment over `BandMoment` lists them; `{p}` is everybody's. */
const slotsOf = (m: BandMoment): string[] =>
  m === 'joined_goods' || m === 'joined_save' ? ['p', 'mobs', 'of'] : m.startsWith('joined_') || m === 'twelve' || m === 'greetTally' ? ['p', 'mobs'] : m === 'down' || m === 'greetBeast' ? ['p', 'beast'] : m === 'rare' ? ['p', 'item'] : ['p'];

const longest = (l: string[]) => l.reduce((a, b) => (b.length > a.length ? b : a), '');
const KINDS = [...MONSTERS, ...REALM2_MONSTERS];
const TITLES = REALM2_MONSTERS.flatMap((m) => (m.regional ? [m.regional.title] : []));
const MOBS = KINDS.filter((m) => !m.regional).map((m) => mobsName(m.id));

function longestItem(): string {
  const r = new RNG(7);
  const names = [...UNIQUES, ...SETS].map((u) => u.name);
  for (const b of BASES) for (const tier of [1, 2, 3, 4]) for (const rarity of [2, 3, 4] as const) for (let i = 0; i < 25; i++) names.push(makeItem(r, b.id, tier, 40, rarity).name);
  return `[${longest(names)}]`;
}

describe('company: band-lines', () => {
  it('six lines for each moment, two at least of each tone, and none said twice', () => {
    for (const m of MOMENTS) {
      expect(linesOf(m).length, m).toBeGreaterThanOrEqual(6);
      for (const t of TONES) expect(BAND_LINES[m][t].length, `${m} ${t}`).toBeGreaterThanOrEqual(2);
    }
    expect(new Set(ALL.map((x) => x.line)).size).toBe(ALL.length);
  });

  it('every slot is one its moment has, and `bandLine` leaves no brace', () => {
    for (const { m, line } of ALL) for (const [, slot] of line.matchAll(/\{(.*?)\}/g)) expect(slotsOf(m), `${m}: ${line}`).toContain(slot);
    const r = new RNG(3);
    for (const m of MOMENTS) {
      const slots = Object.fromEntries(slotsOf(m).map((k) => [k, 'Wick']));
      for (const pers of Object.keys(TONE) as Personality[]) for (let i = 0; i < 12; i++) expect(bandLine(r, m, pers, slots), m).not.toMatch(/[{}]/);
    }
  });

  it('90 characters at most, filled with the longest names', () => {
    const slots: Record<string, string> = { p: 'W'.repeat(NAME_MAX), mobs: longest([...MOBS, ...TITLES]), beast: longest(TITLES), item: longestItem(), of: longest([...MATERIALS.map((x) => x.name), ...[...TIER_NAMES, ...WOOD_TIER_NAMES].flatMap((t) => BASES.map((b) => `a fine ${t} ${b.name}`))]) };
    for (const { m, line } of ALL) {
      const said = line.replace(/\{(.*?)\}/g, (_, k: string) => slots[k]);
      expect(said.length, `${m}: ${said}`).toBeLessThanOrEqual(90);
    }
  });

  it('none of the words kept off the screen (weight, present, purpose, lead, %)', () => {
    for (const line of [...ALL.map((x) => x.line), ...Object.values(WHY_WORDS)]) expect(line).not.toMatch(/\bweigh|\bpresent|\bpurpose|\blead|%|per ?cent/i);
  });

  it('nothing `CLOSED_TALK` (realmclosed.ts) hides', () => {
    for (const line of [...ALL.map((x) => x.line), ...Object.values(WHY_WORDS)]) expect(CLOSED_TALK.test(line), line).toBe(false);
  });

  it('a greeting claims no twelve and no kill: an outing cut short is remembered too', () => {
    for (const line of [...linesOf('greetTally'), ...linesOf('greetBeast')]) expect(line).not.toMatch(/twelve|\bdown\b|\bfell\b|\bkill|\bslew|\bbeat/i);
  });

  it('a greeting names the player and what they met', () => {
    for (const line of linesOf('greetTally')) expect(line).toMatch(/\{p\}.*\{mobs\}/);
    for (const line of linesOf('greetBeast')) expect(line).toMatch(/\{p\}.*\{beast\}/);
  });
});
