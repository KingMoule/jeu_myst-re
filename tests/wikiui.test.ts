// What the Marchbook's window reads out of Pell's words and of the record (docs/design/wiki2.md §2.3, §2.4). The pages: wikirender; the frame: wikishell.
import { describe, expect, it } from 'vitest';
import { STEPS, headingOf, type Words } from '../src/data/wikidefs';
import { MONSTER } from '../src/data/monsters';
import type { ArticleHead } from '../src/game/wiki';
import { leftLine } from '../src/game/wikikit';
import type { Known } from '../src/game/wikiknown';
import type { Entry, Page } from '../src/game/wikitypes';
import { closest, openSections, plainWords, search, wordsFor } from '../src/ui/wiki';
import { pageHtml } from '../src/ui/wiki/page';

const words: Words = {
  'beast.wolf': {
    look: 'Grey, lean and never quite alone.',
    signs: 'A track like a dog’s, but in a straight line. It follows [[beast.boar|boars]] and [[boss.wb_mossback|something older]].',
    life: 'They keep to the wood in fives.',
    tale: 'A wolf will not cross red wool.',
    truth: 'I measured how far the call carries.',
  },
  'skill.smithing': { look: 'Heat and patience.', signs: 'It is begun with copper.', life: 'Ore is argued with.' },
};
const wolf = (have: number): ArticleHead => ({ id: 'beast.wolf', kind: 'beast', key: 'wolf', name: 'Grey Wolf', group: 'The Greenwood', have, steps: STEPS.common });
const good = { id: 'item.hide', kind: 'item', key: 'hide', name: 'Hide', group: 'Hides', have: 21, steps: STEPS.item, opening: 'Rough hide.' } as ArticleHead & { opening: string };
const smith: ArticleHead = { id: 'skill.smithing', kind: 'skill', key: 'smithing', name: 'Smithing', group: 'Crafts', have: 12, steps: STEPS.skill };
const only = (...ids: string[]): Pick<Known, 'entries'> => ({ entries: new Map(ids.map((id) => [id, { door: 'yours' } as Entry])) });

describe('the words', () => {
  it('a link that is not open is plain text, with no trace that it is one', () => {
    const page = { entry: { id: 'beast.wolf', title: 'Grey Wolf' }, crumbs: [], picture: { kind: 'beast', key: 'wolf' }, facts: [], lead: '', sections: [{ id: 'signs', title: 'Signs', words: 'signs' }], nav: [], see: [], cats: [] } as unknown as Page;
    const html = pageHtml(page, { words: wordsFor('beast.wolf', words['beast.wolf'], only('beast.wolf', 'beast.boar')) });
    expect(html).toMatch(/data-go="beast.boar"[^>]*>boars</);
    expect(html).toContain('and something older.');
    expect(html).not.toContain('mossback');
    expect(plainWords(words['beast.wolf'].signs!)).toContain('It follows boars and something older.');
    expect(wordsFor('beast.wolf', undefined, only('beast.wolf'))).toBeUndefined();
    for (const door of ['shown', 'named']) expect(wordsFor('beast.wolf', words['beast.wolf'], { entries: new Map([['beast.wolf', { door } as Entry]]) }), door).toBeUndefined();
  });

  it('opens each section at its step, and leaves out what is not written', () => {
    const at = (n: number) => openSections(wolf(n), words).map((s) => s.what);
    expect(at(1)).toEqual(['look']);
    expect(at(22)).toEqual(['look', 'signs']);
    expect(at(200)).toEqual(['look', 'signs', 'life', 'tale', 'truth']);
    expect(openSections({ ...smith, have: 99 }, words).map((s) => s.what)).toEqual(['look', 'signs', 'life']);
    expect(openSections(good, {})).toEqual([{ what: 'look', text: 'Rough hide.' }]);
  });

  it('says what is left, in the word that fits', () => {
    const left = (kind: ArticleHead['kind'], key: string, n: number) => leftLine({ kind, key }, n);
    expect([left('res', 'tree_pine', 4), left('res', 'tree_pine', 1), left('res', 'warren_quill', 3), left('skill', 'mining', 3), left('skill', 'mining', 1), left('land', '1', 2), left('boss', 'x', 1)])
      .toEqual(['4 more harvests', '1 more harvest', '3 more catches', '3 more levels', '1 more level', '2 more pages', '1 more kill']);
  });

  it('a beast is told in kills: no more than so many, for an elite is worth several; a named one, who has none, exactly', () => {
    const named = Object.values(MONSTER).find((d) => d.regional)!;
    expect(leftLine({ kind: 'beast', key: 'wolf' }, 4)).toBe('up to 4 more kills');
    expect(leftLine({ kind: 'beast', key: 'wolf' }, 1)).toBe('1 more kill');
    expect(leftLine({ kind: 'beast', key: named.id }, 3)).toBe('3 more kills');
  });

  it('stone lies, a tree grows', () => {
    expect(headingOf({ kind: 'res', key: 'rock_iron' }, 'life')).toBe('How it lies');
    expect(headingOf({ kind: 'res', key: 'tree_oak' }, 'life')).toBe('How it grows');
    expect(headingOf({ kind: 'beast', key: 'wolf' }, 'look')).toBe('');
  });
});

describe('the search and what is near', () => {
  const heads: ArticleHead[] = [wolf(22), { ...wolf(33), id: 'beast.boar', key: 'boar', name: 'Thornback Boar' }, { ...wolf(1), id: 'beast.toad', key: 'toad', name: 'Mire Toad' }, smith, good];

  it('finds names, then the words of open sections, and nothing that is closed', () => {
    expect(search(heads, words, 'WOLF').map((h) => h.head.id)).toEqual(['beast.wolf']);
    expect(search(heads, words, 'dog')[0].said).toContain('dog');
    expect(search(heads, words, 'red wool')).toEqual([]);
    expect(search(heads, words, 'troll')).toEqual([]);
  });

  it('shows the three nearest their next section', () => {
    expect(closest(heads, words).map((c) => [c.head.id, c.what, c.left])).toEqual([['skill.smithing', 'life', 3], ['beast.wolf', 'life', 13]]);
    // (a rank on the way there is not a section)
    expect(closest([wolf(8)], words).map((c) => c.left)).toEqual([27]);
  });
});
