// The Marchbook's own words (docs/design/wiki2.md §2 to §5): src/data/wiki/site.ts and guides.ts. No empty pattern, no
// percent sign, no name of a thing, lengths that fit a phone; and every number of a guide held to the code it speaks of.
import { describe, expect, it } from 'vitest';
import { BASE, MAT, NODE_DEFS, RARITY_AFFIXES, RARITY_NAMES, SLOTS } from '../src/data/items';
import { MONSTER, RIFT_BOSSES } from '../src/data/monsters';
import { PLACES } from '../src/data/places';
import { PLAYER_RECIPES, STATION_NAMES, craftedIlvl } from '../src/data/recipes';
import { SKILLS, SKILL_BY_ID } from '../src/data/skills';
import { UNIQUES } from '../src/data/uniques';
import * as GUIDE_FILE from '../src/data/wiki/guides';
import * as SITE_FILE from '../src/data/wiki/site';
import { WORLD_BOSSES } from '../src/data/worldbosses';
import { ATTUNE_TIER_LEVELS } from '../src/game/attune';
import { ABILITIES } from '../src/game/game';
import { LISTING_TAX, MARKET_TAX, PLAYER_ORDERS } from '../src/game/market';
import { DEATH_WEAR } from '../src/game/repair';
import { STASH_TAB_COST, STASH_TAB_SIZE } from '../src/game/state';

const { GUIDES } = GUIDE_FILE;
const S = SITE_FILE;
const HERE = '[[res.x|Xx]]';

/** What the functions say, called with short, plain values. */
const SAID: Record<string, string> = {
  pages: S.HOME.pages(102, 41), onePage: S.HOME.pages(1, 1), brought: S.HOME.brought(3), sections: S.HOME.sections(2),
  startTrade: S.START.trade('Smithing', 12), all: S.SEARCH.all('copper'), results: S.SEARCH.results('copper'),
  underBeast: S.UNDER.beast('The Greenwood'), underBeast0: S.UNDER.beast(), underPlace: S.UNDER.place('Mirefen'), underPlace0: S.UNDER.place(),
  beast: S.LEAD.beast({ title: 'Xx', land: HERE }), beast0: S.LEAD.beast({ title: 'Xx' }),
  great: S.LEAD.great({ title: 'Xx', land: HERE }), greatRift: S.LEAD.great({ title: 'Xx', rift: true }), great0: S.LEAD.great({ title: 'Xx' }),
  ...Object.fromEntries((Object.keys(S.RES_DO) as SITE_FILE.ResWord[]).map((word) => [`res ${word}`, S.LEAD.res({ title: 'Xx', word, trade: 'Mining', level: 15, gives: HERE })])),
  resAlone: S.LEAD.res({ title: 'Xx', word: 'crop', trade: 'Cultivation', level: 1 }),
  made: S.LEAD.good({ title: 'Xx', from: { how: 'made', station: 'the Forge', trade: 'Smithing', level: 1 }, uses: 9 }),
  gathered: S.LEAD.good({ title: 'Xx', from: { how: 'gathered', by: HERE }, uses: 1 }),
  left: S.LEAD.good({ title: 'Xx', from: { how: 'left', by: HERE }, uses: 0 }),
  sold: S.LEAD.good({ title: 'Xx', from: { how: 'sold', by: 'General Goods' }, uses: 0 }),
  unknown: S.LEAD.good({ title: 'Xx', from: { how: 'unknown' }, uses: 2 }),
  gear: S.LEAD.gear({ title: 'Xx', what: S.SLOT_IS.weapon, station: 'the Forge', trade: 'Smithing', level: 1 }),
  trade: S.LEAD.trade({ title: 'Smithing', at: S.TRADE_AT.smithing, level: 12 }),
  land: S.LEAD.land({ title: 'Xx', from: 1, to: 14 }), place: S.LEAD.place({ title: 'Xx', land: HERE }), place0: S.LEAD.place({ title: 'Xx' }),
  station: S.LEAD.station({ title: 'Forge', trade: 'Smithing', where: S.STATION_WHERE.forge }),
  stubMake: S.STUB.good({ how: 'make', station: 'the Forge', trade: 'Smithing', level: 5, have: 9 }),
  stubMakeLow: S.STUB.good({ how: 'make', station: 'the Forge', trade: 'Smithing', level: 15, have: 9 }),
  stubGather: S.STUB.good({ how: 'gather', from: 'Xx', trade: 'Mining', level: 5, have: 9 }),
  stubGatherLow: S.STUB.good({ how: 'gather', from: 'Xx', trade: 'Mining', level: 15, have: 9 }),
  stubBuy: S.STUB.good({ how: 'buy', from: 'General Goods' }), stubNone: S.STUB.good({ how: 'none' }),
  stubRes: S.STUB.res({ do: S.RES_DO.vein, trade: 'Mining', level: 1, have: 9 }), stubResLow: S.STUB.res({ do: S.RES_DO.vein, trade: 'Mining', level: 15, have: 9 }),
  stubGear: S.STUB.gear({ station: 'the Forge', trade: 'Smithing', level: 1, have: 9 }), stubGearLow: S.STUB.gear({ station: 'the Forge', trade: 'Smithing', level: 15, have: 9 }),
  stubTrade: S.STUB.trade({ do: S.TRADE_BEGIN.mining }),
  notNoted: S.SAY.notNoted('up to 4 kills'), listed: S.SAY.listed('Xx', 'Hides'), inVault: S.SAY.inVault(12), onward: S.SAY.onward(10), plots: S.SAY.plots(4), snares: S.SAY.snares(2),
  sayNext: S.SAY.next('Xx'), health: S.SAY.health(1200, 30), trust: S.SAY.trust('Xx', 'Xx'),
  at: S.AT_LEVEL(4), more: S.OR_MORE(50), howSold: S.HOW.sold('14 g'), asked: S.HOW.asked('12 g'),
  felled: S.FELLED_LINE(97, '7 g'), felled0: S.FELLED_LINE(3), dash: S.NOTES.dash('Price', S.NONE.price), behind: S.SITE.showBehind(9), bidAt: S.SAY.bidAt('14 g'), withA: S.SAY.withA('Xx'), withSome: S.SAY.withSome('Xx'), you: S.NOTES.you(12),
  eachCombat: S.EACH_LEVEL.combat(12, 2), eachGather: S.EACH_LEVEL.gather(), eachMake: S.EACH_LEVEL.make(), eachGear: S.EACH_LEVEL.gear(2),
  eachGrow: S.EACH_LEVEL.grow(), eachSnare: S.EACH_LEVEL.snare(), eachEnchant: S.EACH_LEVEL.enchant(40),
};

/** Every string of a value, with where it stands. */
function strings(x: unknown, at: string): [string, string][] {
  if (typeof x === 'string') return [[at, x]];
  if (x && typeof x === 'object') return Object.entries(x).flatMap(([k, v]) => strings(v, `${at}.${k}`));
  return [];
}
/** Two sums that no ban below is about: what a thing does, and the way to the next level. */
const SUMS = [S.SAY.edge(4), S.SAY.xpTo(1230, 'Smithing', 13)];
const SITE_TEXT = [...Object.entries(S).flatMap(([k, v]) => (k === 'EVERYDAY' ? [] : strings(v, k))), ...strings(SAID, 'said')];
const GUIDE_TEXT = GUIDES.flatMap((g) => strings(g, g.id)).filter(([at]) => !/\.(see|id|until)\b/.test(at));
const TEXT = [...SITE_TEXT, ...GUIDE_TEXT];
const faults = (test: (text: string) => boolean, from = TEXT) => from.filter(([, t]) => test(t)).map(([at, t]) => `${at}: ${t}`);
const words = (t: string) => t.split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length;
const plain = (t: string) => t.replace(/\[\[[^|\]]*\|([^\]]*)\]\]/g, '$1').replace(/\*\*/g, '');

describe('the words of the site', () => {
  it('leaves no pattern empty or unfilled', () => {
    expect(TEXT.length).toBeGreaterThan(300);
    expect(faults((t) => !t.trim() || t !== t.trim() || /undefined|NaN|\{|\}| {2}|\.\.|\s[.,;:]/.test(t))).toEqual([]);
  });

  it('calls every function of the file above', () => {
    const src = Object.entries(S).flatMap(([k, v]) => (typeof v === 'object' ? Object.entries(v).filter(([, f]) => typeof f === 'function').map(([n]) => `${k}.${n}`) : []));
    expect(src.sort()).toEqual(
      ['EACH_LEVEL.combat', 'EACH_LEVEL.enchant', 'EACH_LEVEL.gather', 'EACH_LEVEL.gear', 'EACH_LEVEL.grow', 'EACH_LEVEL.make', 'EACH_LEVEL.snare', 'HOME.brought', 'HOME.pages', 'HOME.sections', 'HOW.asked', 'HOW.sold',
        'LEAD.beast', 'LEAD.gear', 'LEAD.good', 'LEAD.great', 'LEAD.land', 'LEAD.place', 'LEAD.res', 'LEAD.station', 'LEAD.trade', 'NOTES.dash', 'NOTES.you', 'SAY.batch', 'SAY.bidAt', 'SAY.edge', 'SAY.health', 'SAY.inVault', 'SAY.listed', 'SAY.next', 'SAY.notNoted', 'SAY.oldPrice', 'SAY.onward', 'SAY.plots', 'SAY.snares', 'SAY.trust', 'SAY.unsold', 'SAY.withA', 'SAY.withSome', 'SAY.worth', 'SAY.xpTo', 'SEARCH.all', 'SEARCH.results', 'SITE.showBehind', 'START.trade',
        'STUB.gear', 'STUB.good', 'STUB.res', 'STUB.trade', 'UNDER.beast', 'UNDER.place'],
    );
  });

  it('writes the numbers of a sum out', () => {
    expect(SUMS).toEqual(['+4% Damage, twice that against elites and bosses', '1,230 more to Smithing 13']);
  });

  it('says no percentage, no odds and nothing of what is missing', () => {
    expect(faults((t) => /%|\bper ?cent\b|\bone (?:in|out of)\b|\bpity\b|\b(?:drops?|loot|respawn)\b|—/i.test(t))).toEqual([]);
    expect(faults((t) => /\b\d+ (?:more|left|missing)\b|\bcomplete[ds]?\b/i.test(t.replace(S.NO_WORDS, '')))).toEqual([]);
  });

  it('names no beast, great one, good, resource, unique or place', () => {
    const names = [
      ...Object.values(MAT), ...Object.values(MONSTER), ...WORLD_BOSSES, ...RIFT_BOSSES, ...NODE_DEFS, ...PLACES, ...(Object.values(UNIQUES) as { name: string }[]),
    ].map((x) => x.name);
    expect(names.length).toBeGreaterThan(250);
    const res = names.map((n) => new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`));
    expect(faults((t) => res.some((re) => re.test(t)))).toEqual([]);
  });

  it('fits: short words in the frame, a sentence or two elsewhere', () => {
    const over = (o: unknown, name: string, max: number) => faults((t) => plain(t).length > max, strings(o, name));
    expect(over({ ...S.NAV_GROUPS, h: S.NAV_HOME, ...Object.values(S.LISTS).map((l) => l.name) }, 'nav', 22)).toEqual([]);
    expect(over([S.FACTS, S.COLS, S.CHIPS, S.ACTS, S.MARKET, S.LOOK_IT_UP], 'label', 21)).toEqual([]);
    expect(over(S.TITLES, 'title', 26)).toEqual([]);
    expect(over(Object.values(S.PORTALS).map((p) => p.line), 'portal', 44)).toEqual([]);
    expect(over([Object.values(S.LISTS).map((l) => l.lead), S.LIST_EMPTY, S.EMPTY, SAID, S.HOW_QUALITY, S.NOTES], 'line', 170)).toEqual([]);
  });

  it('has the words of every trade, slot and station', () => {
    for (const s of SKILLS) {
      expect(S.TRADE_AT[s.id], s.id).toBeTruthy();
      expect(S.TRADE_BEGIN[s.id], s.id).toMatch(/^[A-Z].*\.$/);
      expect(S.EACH_LEVEL_OF[s.id].length, s.id).toBeGreaterThan(0);
    }
    expect(Object.keys(S.SLOT_IS).sort()).toEqual([...SLOTS].sort());
    for (const [id, name] of Object.entries(STATION_NAMES)) {
      expect(S.LISTS[`making.${id}`]?.name.replace('’', "'"), id).toBe(name);
      expect(S.STATION_WHERE[id as keyof typeof S.STATION_WHERE], id).toBeTruthy();
      expect(S.STATION_WHERE_REALM[id as keyof typeof S.STATION_WHERE], id).toBeTruthy();
    }
    // (a trade that makes gear says so, and no other)
    const gear = new Set(PLAYER_RECIPES.filter((r) => r.outGear).map((r) => r.skill));
    for (const s of SKILLS) expect(S.EACH_LEVEL_OF[s.id].includes('gear'), s.id).toBe(gear.has(s.id));
  });

  it('sends each everyday word to one list or guide that exists', () => {
    const all = S.EVERYDAY.flatMap((e) => e.words);
    expect(new Set(all).size).toBe(all.length);
    expect(all.filter((w) => w !== w.toLowerCase() || !w.trim())).toEqual([]);
    const to = new Set([...Object.keys(S.LISTS).map((k) => `list.${k}`), ...GUIDES.map((g) => `guide.${g.id}`)]);
    expect(S.EVERYDAY.filter((e) => !to.has(e.to)).map((e) => e.to)).toEqual([]);
    expect(S.EVERYDAY.length).toBeGreaterThanOrEqual(15);
  });

  it('writes a teaching card as the others are: 90 characters, the key, the menu', () => {
    expect(S.BOOK_CARD.card).toContain('Press L');
    expect(S.BOOK_CARD.touch).toContain('Menu, then ');
    for (const t of [S.BOOK_CARD.card, S.BOOK_CARD.touch]) expect(t.length, t).toBeLessThanOrEqual(90);
  });

  it('puts the article back in the middle of a sentence', () => {
    expect(S.UNDER.beast('The Greenwood')).toBe('Beast of the Greenwood');
    expect(S.linked({ id: '', text: 'Xx' })).toBe('Xx');
    expect(S.LEAD.trade({ title: 'Smithing', at: S.TRADE_AT.smithing, level: 12 })).toBe('**Smithing** is worked at the Forge. You stand at level 12.');
  });
});

describe('the guides', () => {
  const guide = (id: string) => GUIDES.find((g) => g.id === id)!;
  const row = (id: string, first: string) => guide(id).table.rows.find((r) => r[0] === first)?.[1];

  // (goals and vault came with the first readers: "quest" and "vault" are typed early)
  it('are eight, of 80 to 150 words, each with one small table', () => {
    expect(GUIDES.map((g) => g.id)).toEqual(['trading', 'quality', 'mending', 'rest', 'levels', 'goals', 'vault', 'book']);
    for (const g of GUIDES) {
      const n = words([g.lead, ...g.text].join(' '));
      expect(n, `${g.id}: ${n} words`).toBeGreaterThanOrEqual(80);
      expect(n, `${g.id}: ${n} words`).toBeLessThanOrEqual(150);
      expect(g.table.rows.length, g.id).toBeLessThanOrEqual(6);
      for (const r of g.table.rows) expect(r, g.id).toHaveLength(g.table.cols.length);
      for (const id of g.see) {
        const [kind, key] = [id.slice(0, id.indexOf('.')), id.slice(id.indexOf('.') + 1)];
        expect(kind === 'list' ? !!S.LISTS[key] : kind === 'guide' ? !!guide(key) : kind === 'skill' && key in SKILL_BY_ID, id).toBe(true);
      }
    }
  });

  it('give the numbers of the Trading Post', () => {
    expect(row('trading', 'Tax on goods sold')).toBe(`${MARKET_TAX * 100} coins in every 100`);
    expect(row('trading', 'Tax on gear sold')).toBe(`${LISTING_TAX * 100} coins in every 100`);
    expect(row('trading', 'Orders you can have waiting')).toBe(String(PLAYER_ORDERS));
  });

  it('give the size and the price of the Vault', () => {
    expect(guide('vault').text.join(' ')).toContain(`chambers of ${STASH_TAB_SIZE} places`);
    expect(guide('vault').table.rows.map((r) => r[1])).toEqual(STASH_TAB_COST.map((c) => (c ? c.toLocaleString('en-US') : 'none')));
  });

  it('keep back what the reader has not met: every key is the beginning of something said', () => {
    for (const g of GUIDES) for (const key of Object.keys(g.until ?? {})) expect([...g.text, ...g.table.rows.map((r) => r[0])].some((t) => t.startsWith(key)), `${g.id}: ${key}`).toBe(true);
  });

  it('give the affixes of every quality, and the rule of item level', () => {
    const span = ([a, b]: [number, number]) => (b === 0 ? 'none' : a === b ? String(a) : `${a} to ${b}`);
    expect(guide('quality').table.rows).toEqual(RARITY_NAMES.map((n, i) => [n, span(RARITY_AFFIXES[i])]));
    // site.ts: every second level past a tier's start adds one
    expect(craftedIlvl(1, 11) - craftedIlvl(1, 1)).toBe(5);
    expect(craftedIlvl(1, 120)).toBe(craftedIlvl(1, 60));
    expect(Object.keys(BASE).length).toBeGreaterThan(0);
  });

  it('name the trades that make a mending kit, and their levels', () => {
    expect(DEATH_WEAR).toBe(0.1);
    const kits = PLAYER_RECIPES.filter((r) => r.outMat && MAT[r.outMat.id].mend);
    const said = guide('mending').table.rows.map((r) => r[1]).join(' ');
    // (where a trade has two ways to a kit, the guide gives the earlier one)
    const first = (k: (typeof kits)[number]) => Math.min(...kits.filter((o) => o.skill === k.skill && o.outMat!.id === k.outMat!.id).map((o) => o.level));
    for (const k of kits) expect(said).toContain(`${SKILL_BY_ID[k.skill].name} ${first(k)}`);
    const at = (best: string) => [...new Set(kits.filter((k) => MAT[k.outMat!.id].mend!.best === best).map((k) => k.skill))].sort();
    expect([at('metal'), at('leather'), at('arms')]).toEqual([['smithing'], ['leatherwork'], ['leatherwork', 'stonewright', 'woodcraft']]);
  });

  it('give the levels of Combat', () => {
    expect(guide('levels').table.rows.slice(0, 4).map((r) => Number(r[0]))).toEqual(ABILITIES.map((a) => a.level));
    expect(guide('levels').table.rows[4][0]).toBe(ATTUNE_TIER_LEVELS.join(', '));
    expect(SKILLS).toHaveLength(16);
  });
});
