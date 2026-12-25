// The Marchbook's news and what has been read (docs/design/wiki.md §3.4, §5): what counts as newly opened, one look in 2 s and one
// toast in 20, ranks and goods, and a reader's storage that is missing or broken.
import { describe, expect, it } from 'vitest';
import { STEPS, type ArticleKind } from '../src/data/wikidefs';
import type { Game } from '../src/game/game';
import type { Haul } from '../src/game/spoils';
import type { ArticleHead } from '../src/game/wiki';
import type { NewsStore } from '../src/ui/news';
import { BookNews, diff, NEWLY_KEPT, newsSource, type NewsSource } from '../src/ui/wikinews';

const head = (id: string, have: number, row: string, name = id): ArticleHead => {
  const [kind, key] = id.split('.') as [ArticleKind, string];
  return { id, kind, key, name, group: '', have, steps: STEPS[row] };
};
const wolf = (have: number) => head('beast.wolf', have, 'common', 'Grey Wolf');

/** A table of `kills` with things first found at the given kills. */
const haul = (kills: number, finds: Record<string, number>): Haul => ({
  key: '',
  kills,
  coin: 0,
  coinEach: 0,
  sinceNew: 0,
  gear: 0,
  before: [],
  finds: Object.entries(finds).map(([id, first]) => ({ what: 'good', id, name: id, icon: '', times: 1, qty: 1, rate: 0, first })),
});

function memory(at: Record<string, string> = {}): NewsStore & { at: Record<string, string> } {
  return { at, getItem: (k) => at[k] ?? null, setItem: (k, v) => void (at[k] = v) };
}

function world(store: NewsStore | null = memory(), ...start: ArticleHead[]) {
  const state = { heads: start, tables: {} as Record<string, (Haul | null)[]> };
  const source: NewsSource = { reader: () => 'Tam', heads: () => state.heads, tables: (a) => state.tables[a.id] ?? [] };
  const toasts: [string, string][] = [];
  let sounds = 0;
  const make = () => new BookNews(source, store, { toast: (text, id) => void toasts.push([text, id]), sound: () => void sounds++ });
  return { state, make, toasts, sounds: () => sounds };
}

describe('two worlds', () => {
  const inWorld = (store: NewsStore, at: string, heads: ArticleHead[]) =>
    new BookNews({ reader: () => 'Tam', world: () => at, heads: () => heads, tables: () => [] }, store, { toast: () => {}, sound: () => {} });
  it('keep their own marks, and start from those of before', () => {
    const store = memory({ 'hm.book.Tam': JSON.stringify({ read: { 'beast.wolf': [5, 0, 0] } }) });
    const realm = inWorld(store, '@7', [wolf(40)]);
    expect(realm.unread()).toBe(true);
    realm.read('beast.wolf');
    expect(realm.unread()).toBe(false);
    expect(inWorld(store, '@7', [wolf(40)]).unread()).toBe(false);
    expect(inWorld(store, '', [wolf(40)]).unread()).toBe(true);
    expect(inWorld(store, '@8', [wolf(40)]).unread()).toBe(true);
  });
});

describe('the page the book opens on', () => {
  const reader = (store: NewsStore, state: { holds: Record<string, number> }) =>
    new BookNews({ reader: () => 'Tam', heads: () => [], tables: () => [], holds: () => new Map(Object.entries(state.holds)) }, store, { toast: () => {}, sound: () => {} });
  it('is the last page read or the thing last come by, the newest first, and it is remembered', () => {
    const store = memory(), state = { holds: { 'item.log': 3, 'item.ore': 2 } as Record<string, number> };
    const news = reader(store, state);
    news.tick(10);
    expect(news.last()).toEqual([]); // (what they had at the start is not come by)
    news.read('list.food');
    news.read('beast.wolf');
    expect(news.last()).toEqual([['beast.wolf', 'read']]);
    state.holds = { 'item.log': 5, 'item.herb': 1, 'item.ore': 9 };
    news.tick(20);
    expect(news.last()).toEqual([['item.herb', 'got'], ['beast.wolf', 'read']]); // (a new thing before more of the same)
    state.holds = { 'item.log': 1, 'item.herb': 1 };
    news.tick(30);
    expect(news.last()[0]).toEqual(['item.herb', 'got']); // (nor is less of a thing)
    news.read('item.herb');
    expect(news.last()).toEqual([['item.herb', 'read']]);
    expect(reader(store, state).last()).toEqual([['item.herb', 'read']]);
    store.setItem('hm.book.Tam', JSON.stringify({ read: {}, last: ['x', [3, 'got'], ['item.a', 'stolen']] }));
    expect(reader(store, state).last()).toEqual([]);
  });
});

describe('what has newly opened', () => {
  it('is the written sections passed since a moment ago, and a new article from its first', () => {
    const got = diff(new Map([['beast.wolf', 5]]), [wolf(40), head('res.tree_pine', 1, 'node')]);
    expect(got.map((n) => `${n.id} ${n.what}`)).toEqual(['beast.wolf life', 'res.tree_pine look']);
    expect(diff(new Map([['beast.wolf', 40]]), [wolf(40)])).toEqual([]);
  });

  it('knows the sections a rank opens', () => {
    const ranked = (h: ArticleHead) => diff(new Map(), [h]).map((n) => `${n.what}${n.rank ? '*' : ''}`);
    expect(ranked(wolf(200))).toEqual(['look*', 'signs', 'life', 'tale', 'truth*']);
    expect(ranked(head('res.tree_pine', 1500, 'node'))).toEqual(['look', 'signs', 'life', 'tale', 'truth*']);
    expect(ranked(head('res.clay_red', 400, 'plain'))).toEqual(['look', 'signs', 'life', 'tale', 'truth']);
  });
});

describe('has the reader had the book open before', () => {
  it('no, for a newcomer, their first page, and a reload before it is read', () => {
    const w = world();
    const news = w.make();
    expect([news.known, news.begun()]).toEqual([false, false]);
    w.state.heads = [wolf(1)];
    news.tick(100);
    expect(news.begun()).toBe(true);
    expect(w.make().known).toBe(false);
  });
  it('yes, once a page was read, and for who comes with their pages', () => {
    const w = world();
    const news = w.make();
    w.state.heads = [wolf(1)];
    news.tick(100);
    news.read('beast.wolf');
    expect(w.make().known).toBe(true);
    expect(world(memory(), wolf(4)).make().known).toBe(true);
  });
  it('no, for a new character with the name of one who read', () => {
    const store = memory();
    world(store, wolf(4)).make();
    expect(world(store).make().known).toBe(false);
  });
});

describe('the news', () => {
  it('toasts a new section once, and what was open already not at all', () => {
    const w = world(memory(), wolf(4));
    const news = w.make();
    expect(news.tick(100)).toEqual([]);
    w.state.heads = [wolf(5)];
    expect(news.tick(102).map((n) => n.what)).toEqual(['signs']);
    expect(w.toasts).toEqual([['📖 Grey Wolf: Signs of it', 'beast.wolf']]);
    expect(news.tick(104)).toEqual([]);
    expect(w.toasts).toHaveLength(1);
  });

  it('looks at most every 2 s', () => {
    const w = world(memory(), wolf(4));
    const news = w.make();
    news.tick(100);
    w.state.heads = [wolf(5)];
    expect(news.tick(101.9)).toEqual([]);
    expect(news.tick(102)).toHaveLength(1);
  });

  it('says one thing in 20 s at most, the rest only lighting the dot', () => {
    const w = world(memory(), wolf(4));
    const news = w.make();
    w.state.heads = [wolf(5)];
    news.tick(100);
    w.state.heads = [wolf(35)];
    expect(news.tick(119)).toHaveLength(1);
    expect(w.toasts).toHaveLength(1);
    expect([...news.fresh('beast.wolf')].sort()).toEqual(['life', 'signs']);
    w.state.heads = [wolf(120)];
    news.tick(121);
    expect(w.toasts.map((t) => t[0])).toEqual(['📖 Grey Wolf: Signs of it', '📖 Grey Wolf: What is said of it']);
  });

  it('adds no toast to a rank, none for goods, and names a first page', () => {
    const w = world();
    const news = w.make();
    w.state.heads = [wolf(1), head('item.hide', 60, 'item', 'Rough Hide')];
    expect(news.tick(100)).toHaveLength(2);
    expect(w.toasts).toEqual([]);
    expect(news.unread()).toBe(true);
    expect([...news.fresh('item.hide')]).toEqual(['look']);
    w.state.heads = [...w.state.heads, head('res.tree_pine', 1, 'node', 'Pine Tree')];
    news.tick(102);
    expect(w.toasts).toEqual([['📖 Pine Tree: A new page', 'res.tree_pine']]);
  });

  it('sounds a last word that no rank has sounded', () => {
    const w = world(memory(), wolf(199), head('res.clay_red', 399, 'plain', 'Red Clay'));
    const news = w.make();
    w.state.heads = [wolf(200), head('res.clay_red', 399, 'plain', 'Red Clay')];
    news.tick(100);
    expect(w.sounds()).toBe(0);
    w.state.heads = [wolf(200), head('res.clay_red', 400, 'plain', 'Red Clay')];
    news.tick(102);
    expect(w.sounds()).toBe(1);
    expect(w.toasts).toEqual([['📖 Red Clay: The last word', 'res.clay_red']]);
  });

  it('keeps the last eight newly opened, newest first, from one visit to the next', () => {
    const store = memory();
    const w = world(store);
    const news = w.make();
    w.state.heads = [wolf(5)];
    news.tick(100);
    w.state.heads = [wolf(35)];
    news.tick(102);
    expect(news.newly().map((n) => n.what)).toEqual(['life', 'look', 'signs']);
    expect(w.make().newly()).toEqual(news.newly());
    w.state.heads = [wolf(35), ...Array.from({ length: 12 }, (_, i) => head(`item.m${i}`, 1, 'item'))];
    news.tick(104);
    expect(news.newly()).toHaveLength(NEWLY_KEPT);
  });
});

describe('what has been read', () => {
  it('is everything open, when nothing is remembered', () => {
    const store = memory();
    const w = world(store, wolf(200), head('item.hide', 3, 'item'));
    w.state.tables['beast.wolf'] = [haul(200, { hide: 1 }), null];
    const news = w.make();
    expect(news.unread()).toBe(false);
    expect(news.fresh('beast.wolf').size).toBe(0);
    expect(Object.keys(JSON.parse(store.at['hm.book.Tam']).read)).toEqual(['beast.wolf', 'item.hide']);
  });

  it('lights a new section and a new row until the page is left, over a reload too', () => {
    const store = memory();
    const w = world(store, wolf(20));
    w.state.tables['beast.wolf'] = [haul(20, { hide: 1 }), null];
    const news = w.make();
    w.state.heads = [wolf(35)];
    w.state.tables['beast.wolf'] = [haul(35, { hide: 1, coil_skin: 30 }), haul(2, { essence: 1 })];
    news.tick(100);
    expect([...news.fresh('beast.wolf')].sort()).toEqual(['coil_skin', 'essence', 'life']);
    const again = w.make();
    expect([...again.fresh('beast.wolf')].sort()).toEqual(['coil_skin', 'essence', 'life']);
    expect(again.unread()).toBe(true);
    again.read('beast.wolf');
    expect(again.unread()).toBe(false);
    expect(w.make().fresh('beast.wolf').size).toBe(0);
  });

  it('lights a new row where nothing else has moved', () => {
    const w = world(memory(), wolf(200));
    w.state.tables['beast.wolf'] = [haul(200, { hide: 1 }), null];
    const news = w.make();
    w.state.tables['beast.wolf'] = [haul(201, { hide: 1, coil_skin: 201 }), null];
    expect(news.tick(100)).toEqual([]);
    expect(news.unread()).toBe(true);
    expect([...news.fresh('beast.wolf')]).toEqual(['coil_skin']);
  });

  it('reads what stands open the moment the page is left, not at the last look', () => {
    const w = world(memory(), wolf(4));
    const news = w.make();
    w.state.heads = [wolf(5)];
    news.read('beast.wolf');
    expect(news.fresh('beast.wolf').size).toBe(0);
    expect(news.tick(100)).toHaveLength(1);
    expect(news.fresh('beast.wolf').size).toBe(0);
  });

  it('is forgotten for an article that stands behind its mark: another character of the name', () => {
    const store = memory({ 'hm.book.Tam': JSON.stringify({ read: { 'beast.wolf': [200, 200, 0] } }) });
    const w = world(store);
    const news = w.make();
    w.state.heads = [wolf(5)];
    news.tick(100);
    expect([...news.fresh('beast.wolf')].sort()).toEqual(['look', 'signs']);
  });

  it('bears a storage that is missing, broken or full of junk', () => {
    const broken: NewsStore = {
      getItem: () => {
        throw new Error('no');
      },
      setItem: () => {
        throw new Error('no');
      },
    };
    for (const store of [null, broken, memory({ 'hm.book.Tam': '{oh' }), memory({ 'hm.book.Tam': '7' })]) {
      const w = world(store, wolf(4));
      const news = w.make();
      expect(news.unread()).toBe(false);
      w.state.heads = [wolf(5)];
      expect(news.tick(100)).toHaveLength(1);
      expect(news.unread()).toBe(true);
      news.read('beast.wolf');
      expect(news.unread()).toBe(false);
    }
    const odd = world(memory({ 'hm.book.Tam': JSON.stringify({ read: { 'beast.wolf': 'x' }, newly: [null, { id: 3 }] }) }), wolf(4)).make();
    expect([...odd.fresh('beast.wolf')]).toEqual(['look']);
    expect(odd.newly()).toEqual([]);
  });
});

describe('newsSource', () => {
  it('reads a kind’s two tables and a boss’s own', () => {
    const g = { p: { name: 'Tam', felled: { wolf: [9, 0], 'wolf*': [2, 0], wb_mossback: [1, 0] } } } as unknown as Game;
    const tables = (id: string) => newsSource(g).tables(head(id, 1, 'item')).map((h) => h?.kills ?? null);
    expect(tables('beast.wolf')).toEqual([9, 2]);
    expect(tables('boss.wb_mossback')).toEqual([1]);
    expect(tables('res.tree_pine')).toEqual([null]);
    expect(tables('skill.mining')).toEqual([]);
    expect(newsSource(g).reader()).toBe('Tam');
  });
});
