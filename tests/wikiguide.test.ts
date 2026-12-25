// The guides as pages (docs/design/wiki2.md §4.11): open from the first day, silent on what the reader has not met, found by everyday words.
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { GUIDES } from '../src/data/wiki/guides';
import type { Game } from '../src/game/game';
import { makeItem } from '../src/game/loot';
import { bookOpen } from '../src/game/quests';
import { known } from '../src/game/wikiknown';
import { listPage } from '../src/game/wikilists';
import { page } from '../src/game/wikipages';
import { homeHtml, mainLists } from '../src/ui/wiki/home';
import { find, indexOf, resultsHtml, suggestHtml } from '../src/ui/wiki/search';
import { asPage, faultsOf, field, inRealm, linksOf, strangersIn, textOf, veteran } from './fixtures/wikifield';

const guide = (g: Game, id: string) => page(g, `guide.${id}`, known(g))!;
const says = (g: Game, id: string) => textOf(guide(g, id));

describe('the guides', () => {
  for (const [who, make] of [['a new character', () => field()], ['the same in the realm', () => inRealm(field())], ['one of level 45', () => veteran()]] as const)
    it(`are pages without a fault or a stranger's name (${who})`, () => {
      const g = make();
      const k = known(g);
      for (const x of GUIDES) {
        const p = page(g, `guide.${x.id}`, k)!;
        expect(faultsOf(k, p), x.id).toEqual([]);
        expect(strangersIn(g, k, p), x.id).toEqual([]);
      }
      const l = listPage(g, 'list.guides', k)!;
      expect(faultsOf(k, asPage(l))).toEqual([]);
      expect(l.table.rows.map((r) => r.id)).toEqual(GUIDES.map((x) => `guide.${x.id}`));
    });

  it('keep the best qualities, the Questbook and the kits to themselves until they are met', () => {
    const g = field();
    expect(bookOpen(g)).toBe(false);
    expect(says(g, 'quality')).not.toMatch(/Legendary|Mythic|Runestone/);
    expect(says(g, 'goals')).not.toContain('Questbook');
    const it = makeItem(new RNG(3), 'sword', 1, 10, 4);
    g.p.inv[0] = { kind: 'item', item: it };
    expect(says(g, 'quality')).toMatch(/Legendary/);
    expect(says(g, 'quality')).toContain('Runestone Circle');
    expect(says(g, 'quality')).not.toContain('Mythic');
    g.p.goalsDone.push('gear');
    expect(bookOpen(g)).toBe(true);
    expect(says(g, 'goals')).toContain('Questbook');
  });

  it('are what everyday words lead to', () => {
    const g = field();
    const ix = indexOf(known(g));
    const first = (typed: string) => find(ix, typed)[0]?.entry.id;
    expect(['quest', 'quests', 'sell', 'xp', 'vault', 'bank', 'how do i level', 'how to sell', 'help'].map(first))
      .toEqual(['guide.goals', 'guide.goals', 'guide.trading', 'guide.levels', 'guide.vault', 'guide.vault', 'guide.levels', 'guide.trading', 'guide.book']);
  });

  it('are linked from the main page, and from where a good comes from', () => {
    const g = field();
    const k = known(g);
    const html = homeHtml({ reader: 'Wick', known: k, trades: [], newly: [], brought: [], near: [], pic: () => '' });
    expect(html).toContain('data-go="list.guides"');
    const item = k.listed.find((e) => e.kind === 'item')!;
    expect(linksOf(page(g, item.id, k)!).map((r) => r.id)).toContain('guide.trading');
  });
});

describe('a search that finds nothing', () => {
  it('leads on to the main lists', () => {
    const k = known(field());
    const lists = mainLists(k);
    expect(lists.length).toBeGreaterThan(4);
    for (const html of [suggestHtml([], 'zzzz', { at: 0, max: 8, pic: () => '', lists }), resultsHtml([], [], 'zzzz', () => '', lists)]) for (const e of lists) expect(html).toContain(`data-go="${e.id}"`);
  });
});
