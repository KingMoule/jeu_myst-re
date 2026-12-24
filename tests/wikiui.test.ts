import { describe, expect, it } from 'vitest';
import { STEPS, type Words } from '../src/data/wikidefs';
import { MONSTER } from '../src/data/monsters';
import type { Haul } from '../src/game/spoils';
import type { ArticleHead, ArticleView } from '../src/game/wiki';
import { closest, contents, contentsHtml, haulHtml, headingOf, homeHtml, leftLine, neighbours, nextLine, nextStep, openSections, pageHtml, plainWords, search, Trail, wordsHtml } from '../src/ui/wiki';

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
const wolf = (have: number, more: Partial<ArticleView> = {}): ArticleView => ({
  id: 'beast.wolf', kind: 'beast', key: 'wolf', name: 'Grey Wolf', group: 'The Greenwood', have, steps: STEPS.common, under: 'A beast of the Greenwood.', unit: 'marks', rank: 2, notes: [], see: [], ...more,
});
const good: ArticleView = { id: 'item.hide', kind: 'item', key: 'hide', name: 'Hide', group: 'Hides', have: 21, steps: STEPS.item, under: 'A material.', unit: 'got', motto: 'The boar was using it.', opening: 'Rough hide.', notes: [], see: [] };
const smith: ArticleHead = { id: 'skill.smithing', kind: 'skill', key: 'smithing', name: 'Smithing', group: 'Crafts', have: 12, steps: STEPS.skill };
const all = (): boolean => true;
const none = (): boolean => false;
const only = (...ids: string[]) => (id: string) => ids.includes(id);
const name = (id: string): string => id;

const hide = { what: 'good' as const, id: 'hide', name: 'Hide', icon: 'h' };
const haul = (kills: number, more: Partial<Haul> = {}): Haul => ({ key: 'wolf', kills, coin: kills * 7, coinEach: 7, sinceNew: 0, finds: [], gear: 0, before: [], ...more });
const fell = (times: number, kills: number, qty = times) => ({ ...hide, times, qty, rate: times / kills, first: 1 });

describe('the words', () => {
  it('a link that is not open is plain text, with no trace that it is one', () => {
    const html = wordsHtml(words['beast.wolf'].signs!, only('beast.boar'));
    expect(html).toContain('data-go="beast.boar">boars<');
    expect(html).toContain('and something older.');
    expect(html).not.toContain('mossback');
    expect(plainWords(words['beast.wolf'].signs!)).toContain('It follows boars and something older.');
  });

  it('escapes what is written', () => {
    expect(wordsHtml('a <b> & [[x.y|<i>]]', all)).toBe('a &lt;b&gt; &amp; <span class="mb-link" role="link" tabindex="0" data-go="x.y">&lt;i&gt;</span>');
  });

  it('opens each section at its step, and leaves out what is not written', () => {
    const at = (n: number) => openSections(wolf(n), words).map((s) => s.what);
    expect(at(1)).toEqual(['look']);
    expect(at(22)).toEqual(['look', 'signs']);
    expect(at(200)).toEqual(['look', 'signs', 'life', 'tale', 'truth']);
    expect(openSections({ ...smith, have: 99 }, words).map((s) => s.what)).toEqual(['look', 'signs', 'life']);
    expect(openSections(good, {})).toEqual([{ what: 'look', text: 'Rough hide.' }]);
  });

  it('promises the next step, never one whose words do not exist', () => {
    expect(nextLine(wolf(22), nextStep(wolf(22), words)!)).toBe('The next section opens at 35 marks. You are at 22. A kill is one mark, an elite is 5.');
    expect(nextLine(wolf(8), nextStep(wolf(8), words)!)).toBe('Its ground is yours at 15 marks. You are at 8. A kill is one mark, an elite is 5.');
    expect(nextLine(wolf(40), nextStep(wolf(40), words)!)).toBe('The next rank comes at 60 marks. You are at 40. A kill is one mark, an elite is 5.');
    expect(nextLine(smith, nextStep(smith, words)!)).toBe('The next section opens at level 15. You are at 12.');
    expect(nextStep({ ...smith, have: 15 }, words)).toBeNull();
    expect(nextStep(good, words)).toBeNull();
  });

  it('says what it counts, in the word that fits', () => {
    const at = (kind: ArticleHead['kind'], key: string, have: number, row: string): ArticleHead => ({ id: `${kind}.${key}`, kind, key, name: key, group: '', have, steps: STEPS[row] });
    const line = (a: ArticleHead) => nextLine(a, a.steps.find((s) => s.at > a.have)!);
    expect(line(at('res', 'tree_pine', 6, 'node'))).toBe('The next section opens at 10 harvests. You are at 6.');
    expect(line(at('res', 'warren_quill', 6, 'warren'))).toBe('The next section opens at 10 catches. You are at 6.');
    expect(line(at('boss', 'wb_mossback', 1, 'boss'))).toBe('The next section opens at 2 kills. You are at 1.');
    expect(line(at('land', '1', 4, 'land'))).toBe('The next section opens at 6 pages on this land. You are at 4.');
    const left = (kind: ArticleHead['kind'], key: string, n: number) => leftLine({ kind, key }, n);
    expect([left('res', 'tree_pine', 4), left('res', 'tree_pine', 1), left('res', 'warren_quill', 3), left('skill', 'mining', 3), left('skill', 'mining', 1), left('land', '1', 2), left('boss', 'x', 1)])
      .toEqual(['4 more harvests', '1 more harvest', '3 more catches', '3 more levels', '1 more level', '2 more pages', '1 more kill']);
  });

  it('a beast is told in kills: no more than so many, for an elite is worth several; a named one, who has none, exactly', () => {
    const named = Object.values(MONSTER).find((d) => d.regional)!;
    expect(leftLine({ kind: 'beast', key: 'wolf' }, 4)).toBe('up to 4 more kills');
    expect(leftLine({ kind: 'beast', key: 'wolf' }, 1)).toBe('1 more kill');
    expect(leftLine({ kind: 'beast', key: named.id }, 3)).toBe('3 more kills');
    expect(nextLine({ kind: 'beast', key: named.id, have: 1 }, { at: 2, what: 'signs' })).toBe('The next section opens at 2 marks. You are at 1. A kill is one mark.');
    const html = homeHtml({ reader: 'Tam', heads: [wolf(31)], words, newly: [], ferry: false });
    expect(html).toContain('>up to 4 more kills<');
    expect(html).not.toContain('to go<');
  });

  it('stone lies, a tree grows', () => {
    expect(headingOf({ kind: 'res', key: 'rock_iron' }, 'life')).toBe('How it lies');
    expect(headingOf({ kind: 'res', key: 'tree_oak' }, 'life')).toBe('How it grows');
    expect(headingOf({ kind: 'beast', key: 'wolf' }, 'look')).toBe('');
  });
});

describe('the table in the margin', () => {
  it('counts under 25 kills, and says the rate with the count from there on', () => {
    expect(haulHtml(haul(24, { finds: [fell(12, 24)] }), 'beast', 'T', all)).toContain('>12 times<');
    const html = haulHtml(haul(97, { finds: [fell(41, 97, 58)] }), 'beast', 'T', all);
    expect(html).toContain('41 of 97, about 2 in 5');
    expect(html).toContain('58 in all');
    expect(html).toContain('97 felled.</b> About 7 g each.');
    expect(html).not.toMatch(/%|still|more to/);
  });

  it('says so when there is nothing but the coin, and counts one piece as one', () => {
    expect(haulHtml(haul(3), 'beast', 'T', all)).toContain('Nothing yet but the coin.');
    const boots = { ...fell(1, 9), what: 'gear' as const, id: 'boots', name: 'Boots' };
    expect(haulHtml(haul(9, { finds: [boots], gear: 1 }), 'beast', 'T', all)).toContain('One piece: boots 1.');
  });

  it('names what was had before the count, without a rate', () => {
    const html = haulHtml(haul(0, { coin: 0, before: [hide] }), 'beast', 'T', none);
    expect(html).toContain('Had before you began to count: Hide.');
    expect(html).not.toContain('felled');
  });

  it('folds a long table, and never says how long it is', () => {
    const finds = Array.from({ length: 20 }, (_, i) => ({ ...fell(20 - i, 40), id: `x${i}`, name: `Thing ${i}` }));
    const short = haulHtml(haul(40, { finds }), 'beast', 'T', all);
    expect(short.match(/<li/g)).toHaveLength(9);
    expect(short).toContain('data-more');
    expect(short).not.toContain('11');
    const whole = haulHtml(haul(40, { finds }), 'beast', 'T', all, new Set(), true);
    expect(whole.match(/<li/g)).toHaveLength(20);
    expect(whole).not.toContain('data-more');
  });
});

describe('a page', () => {
  it('has no heading over nothing, and tells nothing of what is closed', () => {
    const html = pageHtml(wolf(1), words, { open: none, name });
    expect(html).toContain('never quite alone');
    for (const s of ['Signs of it', 'How it lives', 'What is said', 'last word', 'red wool', 'See also', '<aside']) expect(html).not.toContain(s);
  });

  it('puts the elites’ table under the kind’s, and lights what is new', () => {
    const html = pageHtml(wolf(40, { spoils: [haul(30, { finds: [fell(9, 30)] }), haul(6, { key: 'wolf*', finds: [fell(4, 6)] })] }), words, { open: all, name, fresh: new Set(['life', 'hide']) });
    expect(html).toMatch(/What it has left you.*30 felled.*From its elites, 6 felled/s);
    expect(html).toContain('How it lives <span class="mb-new">new</span>');
    expect(html).toContain('mb-find new');
  });

  it('is gilt once the last word is earned', () => {
    const html = pageHtml(wolf(200), words, { open: all, name, picture: 'P' });
    expect(html).toContain('mb-pic gilt');
    expect(html).toContain('The last word on it is yours.');
  });

  it('a good opens with its hint and its own text, before any words have come', () => {
    const html = pageHtml(good, {}, { open: none, name, loading: true });
    expect(html).toContain('The boar was using it.');
    expect(html).toContain('Rough hide.');
  });

  it('sees also only what is open', () => {
    const html = pageHtml(wolf(1, { see: ['beast.boar', 'beast.troll'] }), words, { open: only('beast.boar'), name });
    expect(html).toContain('beast.boar');
    expect(html).not.toContain('troll');
  });
});

describe('the contents and the first page', () => {
  const heads: ArticleHead[] = [wolf(22), { ...wolf(33), id: 'beast.boar', key: 'boar', name: 'Thornback Boar' }, { ...wolf(1), id: 'beast.toad', key: 'toad', name: 'Mire Toad', group: 'Mirefen' }, smith, good];

  it('shelves what is open and lists no empty shelf', () => {
    expect(contents(heads).map((s) => [s.title, s.groups.map((g) => g.list.length)])).toEqual([['Creatures', [2, 1]], ['Trades', [1]], ['Goods', [1]]]);
    expect(contents([])).toEqual([]);
  });

  it('opens the shelf of the page that is read, and lights a folded one that holds something new', () => {
    const html = contentsHtml(heads, { at: 'beast.wolf', words, typed: '', lit: (id) => id === 'item.hide', folds: new Map() });
    expect(html).toContain('aria-current="page"');
    expect(html).not.toContain('data-go="item.hide"');
    expect(html).toMatch(/Goods<\/span><span class="mb-dot"/);
  });

  it('finds names, then the words of open sections, and nothing that is closed', () => {
    expect(search(heads, words, 'WOLF').map((h) => h.head.id)).toEqual(['beast.wolf']);
    expect(search(heads, words, 'dog')[0].said).toContain('dog');
    expect(search(heads, words, 'red wool')).toEqual([]);
    expect(search(heads, words, 'troll')).toEqual([]);
    const html = contentsHtml(heads, { at: '', words, typed: 'red wool', lit: none, folds: new Map() });
    expect(html).toContain('Your copy has nothing under that name.');
  });

  it('shows the three nearest their next section', () => {
    expect(closest(heads, words).map((c) => [c.head.id, c.what, c.left])).toEqual([['skill.smithing', 'life', 3], ['beast.wolf', 'life', 13]]);
    // (a rank on the way there is not a section)
    expect(closest([wolf(8)], words).map((c) => c.left)).toEqual([27]);
  });

  it('a new copy says how it is filled; a kept one says what is new', () => {
    expect(homeHtml({ reader: 'A <b>', heads: [], words, newly: [], ferry: false })).toMatch(/Its pages are empty/);
    expect(homeHtml({ reader: 'A <b>', heads: [], words, newly: [], ferry: false })).toContain('A &lt;b&gt;');
    const html = homeHtml({ reader: 'A', heads, words, newly: [{ id: 'beast.wolf', what: 'signs' }, { id: 'beast.gone', what: 'look' }], ferry: true });
    expect(html).toContain('Signs of it');
    expect(html).not.toContain('beast.gone');
    expect(html).toContain('data-ferry');
  });

  it('an article has one row among the new, however many of its sections have opened', () => {
    const newly = (...what: ('look' | 'signs' | 'life')[]) => homeHtml({ reader: 'A', heads, words: {}, newly: what.map((w) => ({ id: 'beast.wolf', what: w })), ferry: false });
    expect(newly('life', 'signs').match(/data-go="beast.wolf"/g)).toHaveLength(1);
    expect(newly('life', 'signs')).toContain('2 new sections');
    expect(newly('signs', 'look')).toContain('A new page');
  });

  it('says so when it is asked for a page that is not there yet, and names nothing', () => {
    const at = (missing: boolean) => homeHtml({ reader: 'A', heads: [], words, newly: [], ferry: false, missing });
    expect(at(true)).toContain('no page on that yet');
    expect(at(false)).not.toContain('no page on that yet');
  });

  it('leafs from a page to those beside it on its shelf, and no farther', () => {
    const ids = (id: string) => neighbours(heads, id).map((h) => h?.id);
    expect(ids('beast.wolf')).toEqual([undefined, 'beast.boar']);
    expect(ids('beast.toad')).toEqual(['beast.boar', undefined]);
    expect(ids('beast.gone')).toEqual([]);
    const html = pageHtml(wolf(5), words, { open: all, name, between: neighbours(heads, 'beast.wolf') });
    expect(html).toContain('data-go="beast.boar" data-way="after"');
    expect(html).not.toContain('data-way="before"');
    expect(pageHtml(good, words, { open: all, name, between: neighbours(heads, 'item.hide') })).not.toContain('mb-leaves');
  });

  it('a long list of names is folded until it is read on', () => {
    const lines = Array.from({ length: 20 }, (_, i) => ({ text: `Thing ${i}` }));
    const page = (whole: boolean) => pageHtml(wolf(5, { notes: [{ after: 'life', title: 'Met there', lines }] }), words, { open: all, name, whole });
    expect(page(false)).toContain('data-more');
    expect(page(false)).not.toContain('Thing 19');
    expect(page(true)).toContain('Thing 19');
    expect(page(true)).not.toContain('data-more');
  });
});

describe('back and forward', () => {
  it('goes back the way it came, and forgets what was ahead at a new turn', () => {
    const t = new Trail();
    t.go('a');
    t.go('b');
    t.go('b');
    expect([t.back(), t.at, t.back(), t.at, t.back()]).toEqual([true, 'a', true, '', false]);
    expect([t.forward(), t.at]).toEqual([true, 'a']);
    t.go('c');
    expect(t.canForward).toBe(false);
  });

  it('is 30 pages deep', () => {
    const t = new Trail();
    for (let i = 0; i < 50; i++) t.go(`p${i}`);
    let n = 0;
    while (t.back()) n++;
    expect(n).toBe(30);
  });
});
