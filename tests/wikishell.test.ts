import { describe, expect, it } from 'vitest';
import { HOME, NO_PAGE, SEARCH } from '../src/data/wiki/site';
import type { Known } from '../src/game/wikiknown';
import type { Entry } from '../src/game/wikitypes';
import { bandLine, featuredOf, homeHtml, mainLists, opening, type HomeOpts } from '../src/ui/wiki/home';
import { find, forms, indexOf, lit, look, pagesHtml, plain, resultsHtml, suggestHtml } from '../src/ui/wiki/search';
import { navGroups, navHtml, readNow, RECENT, stopKey, Track } from '../src/ui/wiki/shell';
import { slips, slipsTo } from '../src/ui/wiki/typo';
import { FIXTURE_KNOWN } from './fixtures/wikipages';

/** The frame of the Marchbook: search, column, main page, back and forward. Pages: tests/fixtures/wikipages.ts. */
const pic = () => '';
const ix = indexOf(FIXTURE_KNOWN);
const ids = (typed: string) => find(ix, typed).map((h) => h.entry.id);
const NOBODY: Known = { entries: new Map(), listed: [], lists: [], had: new Set() };
const known = (...e: Entry[]): Known => ({ entries: new Map(e.map((x) => [x.id, x])), listed: e.filter((x) => x.door !== 'named'), lists: e.filter((x) => x.kind === 'list'), had: new Set() });
const entry = (id: string, title: string, more: Partial<Entry> = {}): Entry => ({ id, kind: id.split('.')[0] as Entry['kind'], key: id.slice(id.indexOf('.') + 1), title, under: '', door: 'yours', cats: [], alias: [], ...more });
const home = (k: Known, more: Partial<HomeOpts> = {}) => homeHtml({ reader: 'Aldwin', known: k, trades: [], newly: [], brought: [], near: [], pic, ...more });

describe('search', () => {
  it('compares names without case, accents and apostrophes, and takes a plural for its word', () => {
    expect(plain('  Mason’s  YARD, é ')).toBe('masons yard e');
    expect(forms('wolves')).toContain('wolf');
    expect(forms('berries')).toContain('berry');
    expect(forms('swords')).toContain('sword');
    expect(forms('moss')).toEqual(['moss']);
  });

  it('ranks: the title itself, titles that begin so, a word of the title, another name', () => {
    const k = known(
      entry('item.a', 'Iron', { door: 'yours' }), entry('item.b', 'Ironwood'), entry('item.c', 'Bent Iron'), entry('gear.d', 'Sword', { alias: [{ text: 'Iron Sword', row: 'r2' }] }), entry('item.e', 'Copper Bar'),
    );
    const shuffled: Known = { ...k, entries: new Map([...k.entries].reverse()) };
    for (const x of [k, shuffled]) expect(find(indexOf(x), 'iron').map((h) => h.entry.id)).toEqual(['item.a', 'item.b', 'item.c', 'gear.d']);
  });

  it('finds words in any order, and a line of a page by its own name', () => {
    expect(ids('wolf grey')[0]).toBe('beast.wolf');
    expect(ids('wolves')).toContain('beast.wolf');
    const iron = find(ix, 'iron sword')[0];
    expect(iron).toMatchObject({ as: 'Iron Sword', row: 'smith_sword_2' });
    expect(iron.entry.id).toBe('gear.sword');
    expect(suggestHtml([iron], 'iron sword', { at: 0, max: 8, pic })).toContain('data-row="smith_sword_2"');
  });

  it('knows everyday words, whole and begun, and offers no page that is not there', () => {
    expect(ids('eat')[0]).toBe('list.food');
    expect(ids('monsters')[0]).toBe('list.beasts');
    expect(ids('hung')).toContain('list.food');
    expect(find(indexOf(known(entry('beast.wolf', 'Grey Wolf'))), 'eat')).toEqual([]);
  });

  it('says one and the same for a thing not known and one that does not exist', () => {
    const none = (t: string) => [suggestHtml(find(ix, t), t, { at: 0, max: 8, pic }), resultsHtml(find(ix, t), [], t, pic).replaceAll(t, '')];
    expect(none('starmetal')).toEqual(none('zzzzz'));
    expect(none('starmetal')[0]).toContain(SEARCH.none);
    expect(suggestHtml([], ' ', { at: 0, max: 8, pic })).toBe('');
  });

  it('puts pages that only a recipe names last, and writes what is typed as text', () => {
    const k = known(entry('item.a', 'Boar Tusk', { door: 'named' }), entry('beast.b', 'Boar Tusker'));
    expect(find(indexOf(k), 'boar').map((h) => h.entry.id)).toEqual(['beast.b', 'item.a']);
    expect(resultsHtml([], [], '<img src=x>', pic)).not.toContain('<img');
    expect(lit('Copper & Bar', 'cop')).toBe('<b>Cop</b>per &amp; Bar');
  });

  it('answers a letter at once, over a thousand pages', () => {
    const many = indexOf(known(...Array.from({ length: 1000 }, (_, i) => entry(`item.${i}`, `Thing ${i} of the march`, { alias: [{ text: `things ${i}` }] }))));
    find(many, 'th');
    const t = performance.now();
    for (let i = 0; i < 10; i++) find(many, 'thing 9');
    expect((performance.now() - t) / 10).toBeLessThan(50);
  });
});

describe('a slip of the finger', () => {
  const k = known(entry('item.bar', 'Copper Bar'), entry('item.ore', 'Copper Ore'), entry('beast.wolf', 'Grey Wolf', { alias: [{ text: 'grey wolves' }] }), entry('gear.sword', 'Sword', { alias: [{ text: 'Iron Sword', row: 'iron' }] }));
  const at = indexOf(k), found = (typed: string) => look(at, typed).map((h) => h.entry.id);
  it('is a letter wrong, left out, one too many, or two the wrong way round', () => {
    for (const typed of ['coppar', 'coper', 'coppper', 'copepr']) expect(slipsTo(typed, 'copper', 2), typed).toBe(1);
    expect(slipsTo('copper', 'copper', 2)).toBe(0);
    expect(slipsTo('stone', 'copper', 2)).toBe(3);
    // (the beginning of a word is enough, as in the search itself)
    expect(slipsTo('grenw', 'greenwood', 1)).toBe(1);
    expect([3, 4, 7, 8].map(slips)).toEqual([0, 1, 1, 2]);
  });
  it('still finds the page, and says that it is only close', () => {
    for (const typed of ['coppar bar', 'Coper Bar', 'copepr bar']) expect(found(typed)[0], typed).toBe('item.bar');
    expect(found('wofl')).toEqual(['beast.wolf']);
    expect(look(at, 'irom sword')[0]).toMatchObject({ as: 'Iron Sword', row: 'iron', near: true });
    const hits = look(at, 'coppar');
    expect(suggestHtml(hits, 'coppar', { at: 0, max: 8, pic })).toContain(SEARCH.near);
    expect(resultsHtml(hits, [], 'coppar', pic)).toContain(SEARCH.near);
  });
  it('is looked for only when nothing goes by what was typed', () => {
    expect(look(at, 'copper')).toEqual(find(at, 'copper'));
    expect(resultsHtml(look(at, 'copper'), [], 'copper', pic)).not.toContain(SEARCH.near);
    expect(look(at, '')).toEqual([]);
  });
  it('guesses at no short word, and tells an unknown thing from nothing at all in no way', () => {
    expect(found('bax')).toEqual([]);
    const without = indexOf(known(entry('item.bar', 'Copper Bar')));
    expect(look(without, 'wofl')).toEqual([]);
    expect(suggestHtml(look(without, 'wolf'), 'wolf', { at: 0, max: 8, pic })).toBe(suggestHtml(look(without, 'xyzz'), 'xyzz', { at: 0, max: 8, pic }));
  });
  it('answers at once too, over a thousand pages', () => {
    const many = indexOf(known(...Array.from({ length: 1000 }, (_, i) => entry(`item.${i}`, `Thing ${i} of the march`, { alias: [{ text: `things ${i}` }] }))));
    look(many, 'thimg');
    const t = performance.now();
    for (let i = 0; i < 10; i++) look(many, 'thimg marhc');
    expect((performance.now() - t) / 10).toBeLessThan(50);
  });
});

describe('column', () => {
  it('has only lists with a page in them, and no group without one', () => {
    expect(navGroups(NOBODY)).toEqual([]);
    const groups = navGroups(known(entry('list.beasts', 'Beasts', { door: 'shown' }), entry('skill.smithing', 'Smithing')));
    expect(groups.map((g) => [g.id, g.links.map((l) => l.id)])).toEqual([['creatures', ['list.beasts']], ['trades', ['skill.smithing']]]);
  });
  it('marks the page open now, and the list a page stands in', () => {
    const groups = navGroups(FIXTURE_KNOWN);
    expect(navHtml(groups, 'list.beasts').match(/aria-current/g)).toHaveLength(1);
    const inside = navHtml(groups, 'beast.wolf', 'list.beasts');
    expect(inside).not.toContain('aria-current');
    expect(inside).toMatch(/class="wk-nl in" data-go="list.beasts"/);
  });
  it('keeps the last pages read, each once', () => {
    let r: string[] = [];
    for (const id of ['a', 'b', 'a', 'c', 'd', 'e', 'f', 'g']) r = readNow(r, id);
    expect(r).toHaveLength(RECENT);
    expect(r.slice(0, 2)).toEqual(['g', 'f']);
    expect(new Set(r).size).toBe(RECENT);
  });
});

describe('back and forward', () => {
  it('goes back the way it came, results and chips too', () => {
    const t = new Track();
    expect(t.back()).toBe(false);
    t.go({ id: 'list.food' });
    t.at = { ...t.at, chip: 'can' };
    t.go({ id: '', find: 'bar' });
    t.go({ id: 'item.bar_copper' });
    t.back();
    expect(stopKey(t.at)).toBe('?bar');
    t.back();
    expect(t.at).toEqual({ id: 'list.food', chip: 'can' });
    t.forward();
    t.go({ id: 'beast.wolf' });
    expect(t.canForward).toBe(false);
  });
  it('takes the same page at another line for the same stop, and is 30 deep', () => {
    const t = new Track();
    t.go({ id: 'gear.sword' });
    t.go({ id: 'gear.sword', row: 'smith_sword_2' });
    t.back();
    expect(t.at.id).toBe('');
    for (let i = 0; i < 50; i++) t.go({ id: `item.${i}` });
    let n = 0;
    while (t.back()) n++;
    expect(n).toBe(Track.DEEP);
  });
});

describe('the page of the day', () => {
  const some = Array.from({ length: 12 }, (_, i) => entry(`beast.${i}`, `Beast ${i}`));
  const words = Object.fromEntries([...some.map((e) => [e.id, { look: `About ${e.title}.` }]), ['item.unseen', { look: 'A secret.' }], ['item.named', { look: 'Hearsay.' }]]);
  const k = known(...some, entry('item.mute', 'Mute'), entry('item.named', 'Named', { door: 'named' }));
  const days = Array.from({ length: 200 }, (_, d) => featuredOf(k, words, d)!.id);
  it('is one that is listed and has words, the same all day', () => {
    expect(new Set(days).size).toBe(some.length);
    for (const id of days) expect(some.map((e) => e.id)).toContain(id);
    expect(featuredOf(k, words, 7)!.id).toBe(days[7]);
    expect(featuredOf(NOBODY, words, 7)).toBeNull();
    expect(featuredOf(k, {}, 7)).toBeNull();
  });
  it('gives way to none but the new page itself when one opens', () => {
    const more = known(...some, entry('land.new', 'New'));
    for (const [d, id] of days.entries()) expect([id, 'land.new']).toContain(featuredOf(more, { ...words, 'land.new': { look: 'New.' } }, d)!.id);
  });
  it('opens with whole sentences, one at least', () => {
    expect(opening('One. Two! Three?', 9)).toBe('One. Two!');
    expect(opening('A long first sentence. Two.', 5)).toBe('A long first sentence.');
    expect(opening('**Bold** and no stop')).toBe('Bold and no stop');
  });
  it('stands on the main page with a way to it, escaped', () => {
    const html = home(k, { featured: { entry: entry('beast.1', 'A <b>'), picture: '', text: '1 < 2.' } });
    expect(html).toContain(HOME.featured);
    expect(html).toContain('A &lt;b&gt;');
    expect(html).toContain('1 &lt; 2.');
    expect(home(k)).not.toContain(HOME.featured);
  });
});

describe('main page', () => {
  it('counts what is listed, and of it the reader’s own', () => {
    const k = known(entry('beast.a', 'A'), entry('item.b', 'B', { door: 'shown' }), entry('item.c', 'C', { door: 'named' }));
    expect(home(k)).toContain(bandLine(2, 1));
    expect(bandLine(2, 1)).toBe('<b>2 pages</b>, 1 of them from your own work');
    expect(bandLine(40, 0)).toBe('<b>40 pages</b>, none of them from your own work');
    expect(bandLine(0, 0)).toBe('<b>No pages yet</b>');
  });
  it('opens on a page, large, with a way to it, and says why; with none, that there is none', () => {
    const lead = { entry: entry('beast.1', 'A <b>'), why: 'read' as const, picture: '<i class="p"></i>', text: '1 < 2.', facts: [['Health', '30']] as const };
    const html = home(FIXTURE_KNOWN, { lead, also: { entry: entry('item.x', 'Xx'), why: 'got' } });
    expect(html).toMatch(/<h1[^>]*>A &lt;b&gt;<\/h1>/);
    for (const s of [HOME.read, '1 &lt; 2.', 'data-go="beast.1"', `${HOME.got}: `, 'data-go="item.x"', 'class="p"', '<dd>30</dd>']) expect(html).toContain(s);
    expect(home(FIXTURE_KNOWN, { lead, featured: lead })).not.toContain('wk-feat');
    expect(home(NOBODY)).toContain(HOME.empty);
  });
  it('has an index only of what is there, each line to a page that is, a number where pages stand in it', () => {
    expect(mainLists(NOBODY)).toEqual([]);
    for (const e of mainLists(FIXTURE_KNOWN)) expect(FIXTURE_KNOWN.entries.has(e.id), e.id).toBe(true);
    const k = known(entry('list.food', 'Food'), entry('item.a', 'A', { cats: ['list.food#raw', 'list.food#all'] }), entry('item.b', 'B', { door: 'named' }), entry('skill.smithing', 'Smithing'));
    expect(home(k)).toMatch(/data-go="list\.food"><span>[^<]+<\/span><b>1<\/b>/);
    expect(home(k, { trades: [{ id: 'smithing', name: 'Smithing', icon: '', level: 12 }] })).toMatch(/data-go="skill\.smithing" aria-label="Smithing, level 12"><span>Smithing<\/span><b>12<\/b>/);
    const html = home(FIXTURE_KNOWN);
    for (const [, id] of html.matchAll(/data-go="([^"]+)"/g)) expect(FIXTURE_KNOWN.entries.has(id), id).toBe(true);
  });
  it('has what can be made now first, and where to begin above the index for a newcomer', () => {
    const k = known(entry('list.food', 'Food'), entry('list.ready', 'What can I make?'));
    expect(mainLists(k)[0].id).toBe('list.ready');
    const html = home(k);
    expect(html).toContain(HOME.start);
    expect(html.indexOf(HOME.start)).toBeLessThan(html.indexOf('wk-index'));
  });
  it('gives what a level brought one line, and a page one line for all its news', () => {
    const k = known(entry('skill.smithing', 'Smithing'), entry('beast.wolf', 'Grey Wolf'));
    const html = home(k, { brought: [{ skill: 'smithing', level: 12, n: 3 }], newly: [{ id: 'beast.wolf', say: 'Signs' }, { id: 'beast.wolf', say: 'Ground' }, { id: 'beast.gone', say: 'x' }] });
    expect(html).toMatch(/Smithing 12<.*3 new pages/);
    expect(html).toContain('2 new sections');
    expect(html).not.toContain('beast.gone');
  });
  it('says so when the thing asked for has no page', () => {
    expect(home(FIXTURE_KNOWN, { missing: true })).toContain(NO_PAGE);
    expect(home(FIXTURE_KNOWN)).not.toContain(NO_PAGE);
  });
});

describe('a search that found nothing', () => {
  it('has rows to pages, or none', () => {
    expect(pagesHtml([], pic)).toBe('');
    const html = pagesHtml([entry('beast.a', 'A <b>')], pic);
    expect(html).toContain('data-go="beast.a"');
    expect(html).toContain('A &lt;b&gt;');
  });
});
