// What the Marchbook's pages may say (docs/design/wiki2.md §10, line 1): after a long hunt, nothing that has not fallen is named by a
// page or found by a search; a rate is the record's alone; no heading stands over nothing. HTML strings, no DOM.
// (Took the place of the dark boxes' and the coded odds' tests: the Beasts half of the Lore tab is gone.)
import { afterEach, describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { beastAt } from '../src/data/beastlore';
import { BASE, MAT } from '../src/data/items';
import { MONSTER, type MonsterDef } from '../src/data/monsters';
import { UNIQUE } from '../src/data/uniques';
import { WORDS } from '../src/data/wiki';
import { SOLO_REF, mine } from '../src/game/actor';
import { Game } from '../src/game/game';
import { ensurePlaces } from '../src/game/places';
import { newGame } from '../src/game/save';
import { adoptGoods } from '../src/game/spoils';
import { openArticles } from '../src/game/wiki';
import { known } from '../src/game/wikiknown';
import { listPage } from '../src/game/wikilists';
import { page } from '../src/game/wikipages';
import { sourcesLine } from '../src/ui/kit/links';
import { search, wordsFor } from '../src/ui/wiki';
import { featuredOf, homeHtml } from '../src/ui/wiki/home';
import { pageHtml } from '../src/ui/wiki/page';
import { navGroups, navHtml } from '../src/ui/wiki/shell';
import { inRealm } from './fixtures/wikifield';

const added: string[] = [];
afterEach(() => {
  for (const id of added.splice(0)) delete MONSTER[id];
});

/** What is read on the screen, tags dropped. */
const text = (html: string): string => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const says = (s: string, name: string): boolean => new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(s);
const nameOf = (id: string): string => (UNIQUE[id] ?? BASE[id] ?? MAT[id]).name;
/** All that a kind's own tables name. */
const listed = (d: MonsterDef): string[] => [...d.drops.map((r) => r.id), ...(d.lean ?? []), ...(d.carry ? [d.carry] : [])];
const pageOf = (g: Game, id: string): string => {
  const k = known(g), p = page(g, id, k)!;
  return pageHtml(p, { words: wordsFor(id, WORDS[id], k), tables: Object.fromEntries(p.sections.flatMap((s) => (s.table ? [[s.table.id, { whole: true }]] : []))) });
};

describe.each([['alone', (g: Game) => g], ['in a realm', inRealm]] as const)('what Pell says of a thing only shown, %s', (_, world) => {
  const fresh = () => world(new Game(newGame('Wick', 4102), 4102));
  const YEAR = Array.from({ length: 365 }, (_, d) => d);
  it('is nothing: a new character has pages, none with his words, and no page of the day in a year', () => {
    const g = fresh(), k = known(g);
    const written = k.listed.filter((e) => WORDS[e.id]);
    expect(written.length).toBeGreaterThan(10);
    for (const e of written) {
      expect(e.door, e.id).toBe('shown');
      expect(wordsFor(e.id, WORDS[e.id], k), e.id).toBeUndefined();
    }
    for (const day of YEAR) expect(featuredOf(k, WORDS, day)).toBeNull();
    expect(homeHtml({ reader: 'Wick', known: k, trades: [], newly: [], brought: [], near: [], pic: () => '', featured: null })).not.toContain('wk-feat');
  });
  it('opens with the first of it met or worked, and the day picks among those alone', () => {
    const g = fresh();
    g.p.beasts = { wolf: 1 };
    const k = known(g);
    expect(wordsFor('beast.wolf', WORDS['beast.wolf'], k)?.look).toBeTruthy();
    for (const day of YEAR) expect(k.entries.get(featuredOf(k, WORDS, day)!.id)!.door).toBe('yours');
  });
});

describe('the Marchbook: what a page may say', () => {
  it('300 kills of every kind: no page and no search gives a thing that has not fallen, told of or not', () => {
    const g = new Game(newGame('Wick', 4102), 4102);
    g.r = new RNG(4102);
    const kinds = Object.values(MONSTER);
    for (const def of kinds) {
      for (let i = 0; i < 300; i++) {
        const m = g.spawnLoose(def, 20, g.p.x, g.p.y);
        m.contrib.set(SOLO_REF, m.maxHp);
        g.killMonster(m, SOLO_REF);
        const at = g.monsters.indexOf(m);
        if (at >= 0) g.monsters.splice(at, 1);
      }
      g.loot.length = 0;
      g.floaters.length = 0;
    }
    const had = (d: MonsterDef) => new Set([d.id, `${d.id}*`].flatMap((k) => Object.keys(g.p.spoils?.[k] ?? {})));
    const unfallen = kinds.flatMap((d) => {
      const seen = had(d);
      return listed(d).filter((id) => !seen.has(id)).map((id) => [d, id] as const);
    });
    // (the hunt was recorded, or all below would hold of an empty book)
    expect(g.p.felled!.wolf[0]).toBe(300);
    expect(openArticles(g).filter((h) => h.kind === 'beast').length).toBe(kinds.length);
    expect(had(MONSTER.wolf)).toContain(MONSTER.wolf.drops[0].id);
    expect(unfallen.length).toBeGreaterThan(5);
    const check = () => {
      const heads = openArticles(g);
      for (const [d, id] of unfallen) {
        const page = `beast.${d.id}`;
        if (!heads.some((h) => h.id === page)) continue;
        const name = nameOf(id);
        expect(says(text(pageOf(g, page)), name), `${page} says ${name}`).toBe(false);
        for (const hit of search(heads, WORDS, name)) if (hit.head.id === page) expect(says(hit.said ?? '', name), `search ${name}: ${page}`).toBe(false);
      }
      // a named piece nothing has given is nowhere: not in the column, on a list or on the main page
      const k = known(g);
      const lists = text(
        navHtml(navGroups(k, []), null) + homeHtml({ reader: 'Wick', known: k, trades: [], newly: [], brought: [], near: [], pic: () => '', ferry: true }) +
          k.lists.map((e) => pageHtml(listPage(g, e.id, k)!)).join(''),
      );
      expect(lists).not.toMatch(/undefined|NaN|\$\{|\[\[/);
      for (const id of new Set(unfallen.map(([, id]) => id))) if (UNIQUE[id] && !kinds.some((d) => had(d).has(id))) expect(says(lists, nameOf(id)), id).toBe(false);
    };
    check();
    // (somebody said they had one: the book writes down nothing it is told)
    for (const [d, id] of unfallen) (((g.p.beastSeen ??= {})[d.id] ??= {}) as Record<string, number | string>)[id] = 'Wren Tallow';
    check();
  }, 180_000);

  it('a rate is the record\'s own: a row\'s chance changes not a word, and under 25 kills or 3 times there is none', () => {
    const g = new Game(newGame('Wick', 3), 3);
    const row = MONSTER.wolf.drops[0];
    const chance = row.chance;
    const record = (kills: number, times: number) => {
      g.p.beasts = { wolf: beastAt(MONSTER.wolf)[4] };
      g.p.felled = { wolf: [kills, 0] };
      g.p.spoils = { wolf: { [row.id]: [times, times, 1] } };
      return text(pageOf(g, 'beast.wolf'));
    };
    const before = record(97, 41);
    expect(before).toContain('41 of 97 about 2 in 5');
    try {
      row.chance = Math.min(1, chance * 2);
      expect(record(97, 41)).toBe(before);
    } finally {
      row.chance = chance;
    }
    for (const [kills, times] of [[24, 9], [97, 2]]) {
      const page = record(kills, times);
      // ("Best count" is the hover's own line, a raw count at any number)
      expect(page.replace(/Best count \D*\d+ of \d+/, ''), `${kills} ${times}`).not.toMatch(/ of \d|\d in \d/);
      expect(page).toContain(times === 2 ? 'twice' : '9 times');
    }
    // at every rank, with nothing had: no table, and no word of a thing or of its odds
    delete g.p.spoils;
    delete g.p.felled;
    for (const marks of beastAt(MONSTER.wolf).slice(1)) {
      g.p.beasts = { wolf: marks };
      const page = text(pageOf(g, 'beast.wolf'));
      expect(page, `${marks}`).not.toMatch(/about \d|seldom|rarely|now and then|not seen/);
      for (const id of listed(MONSTER.wolf)) expect(says(page, nameOf(id)), `${marks} ${id}`).toBe(false);
    }
  });

  it('a kind added by its row alone reads whole: no heading over nothing', () => {
    const g = new Game(newGame('Wick', 3), 3);
    MONSTER.test_thing = { ...MONSTER.wolf, id: 'test_thing', name: 'Test Thing' };
    added.push('test_thing');
    for (const marks of [1, 200]) {
      g.p.beasts = { test_thing: marks };
      const html = pageOf(g, 'beast.test_thing');
      expect(html).toContain('Test Thing');
      expect(html).not.toMatch(/<h4>\s*<\/h4>|<\/h4>\s*(<\/section>|<\/aside>)|undefined|NaN|null/);
    }
  });

  it('an older character\'s credited kill with no record says so, not that it left nothing but coin', () => {
    const g = new Game(newGame('Wick', 3), 3);
    g.p.stats.kills = 40;
    ensurePlaces(mine(g)).found.push('gw_den');
    delete g.p.got;
    delete g.p.felled;
    adoptGoods(g);
    const page = text(pageOf(g, 'boss.gw_den'));
    expect(page).toContain('1 felled');
    expect(page).toContain('was not written down');
    expect(page).not.toContain('Nothing yet');
  });

  it('a good\'s tip names who it has been had from, escaped, and nothing for nobody', () => {
    expect(text(sourcesLine(['Siltcoil', 'Mossweaver']))).toContain('From: Siltcoil, Mossweaver');
    expect(sourcesLine(['<img src=x>'])).not.toContain('<img');
    expect(sourcesLine([])).toBe('');
  });
});
