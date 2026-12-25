// The Marchbook tells only what the reader may know (docs/design/wiki2.md §10, line 1): no coded chance and nothing that is neither had nor
// behind an open door, on any view, whatever has been killed; and what an older character is credited with.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { BEAST_AT } from '../src/data/beastlore';
import { MAT } from '../src/data/items';
import { ALL_LORES } from '../src/data/lore';
import { MONSTER, type MonsterDef } from '../src/data/monsters';
import { PLACES } from '../src/data/places';
import { SET, UNIQUES } from '../src/data/uniques';
import { headingOf, HEADINGS, type SectionId, type Words } from '../src/data/wikidefs';
import { WORDS } from '../src/data/wiki';
import { BEFORE_COUNT } from '../src/data/wiki/site';
import { SOLO_REF, charOf, mine } from '../src/game/actor';
import { beastBadge } from '../src/game/beastlore';
import { applyElite } from '../src/game/elites';
import { Game, type Monster } from '../src/game/game';
import { addMat } from '../src/game/inventory';
import { ensurePlaces } from '../src/game/places';
import { migrate, newGame, saveJson } from '../src/game/save';
import { fellFrom, gotCount, haulOf } from '../src/game/spoils';
import { tele } from '../src/game/telemetry';
import { article, openArticles, sourcesOf } from '../src/game/wiki';
import { leftLine } from '../src/game/wikikit';
import { known, type Known } from '../src/game/wikiknown';
import { listPage } from '../src/game/wikilists';
import { page as leaf } from '../src/game/wikipages';
import type { ListPage, Page, Ref } from '../src/game/wikitypes';
import { closest, plainWords, search, wordsFor } from '../src/ui/wiki';
import { homeHtml } from '../src/ui/wiki/home';
import { pageHtml } from '../src/ui/wiki/page';
import { previewHtml } from '../src/ui/wiki/preview';
import { find, indexOf, resultsHtml, suggestHtml } from '../src/ui/wiki/search';
import { navGroups, navHtml } from '../src/ui/wiki/shell';

const added: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const id of added.splice(0)) delete MONSTER[id];
});

const KINDS = Object.values(MONSTER);
function field(seed = 4102, state = newGame('Wick', seed)): Game {
  const g = new Game(state, seed);
  g.monsters = [];
  g.checkGoals = () => {};
  for (const a of g.s.agents) a.online = false;
  g.r = new RNG(seed);
  return g;
}
function fell(g: Game, def: MonsterDef, o: { elite?: boolean; by?: string[] } = {}): Monster {
  const m = g.spawnLoose(def, 30, g.p.x, g.p.y);
  if (o.elite && !m.elite) applyElite(m, ['hardened'], 'X the Stubborn');
  const by = o.by ?? [SOLO_REF];
  for (const ref of by) m.contrib.set(ref, m.maxHp / by.length);
  g.killMonster(m, by[0]);
  g.floaters.length = 0;
  return m;
}
const sweep = (g: Game) => ((g.loot = []), (g.monsters = []));

const isList = (p: Page | ListPage): p is ListPage => 'table' in p;
const leaves = (g: Game, k: Known): (Page | ListPage)[] => [...k.entries.values()].map((e) => (e.kind === 'list' ? listPage(g, e.id, k)! : leaf(g, e.id, k)!));
const tables = (p: Page | ListPage) => (isList(p) ? [p.table] : p.sections.flatMap((s) => s.table ?? []));
const pic = () => '';
/** Every view of the book as the window draws it, all unrolled, by page id ('' for the column and the main page). */
function views(g: Game, words: Words = WORDS, k = known(g)): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of leaves(g, k)) {
    const whole = Object.fromEntries(tables(p).map((t) => [t.id, { whole: true }]));
    out.set(p.entry.id, pageHtml(p, { words: wordsFor(p.entry.id, words[p.entry.id], k), tables: whole }) + previewHtml(p));
  }
  const near = closest(openArticles(g), words, 99).map((c) => ({ id: c.head.id, title: c.head.name, what: headingOf(c.head, c.what), left: leftLine(c.head, c.left), done: c.done }));
  out.set('', navHtml(navGroups(k, k.listed.map((e) => e.id)), null) + homeHtml({ reader: 'Wick', known: k, trades: [], newly: [...k.entries.keys()].map((id) => ({ id, say: '' })), brought: [], near, pic, ferry: true }));
  return out;
}
const pageOf = (g: Game, id: string, words: Words = WORDS): string => {
  const k = known(g), p = leaf(g, id, k)!;
  return pageHtml(p, { words: wordsFor(id, words[id], k), tables: Object.fromEntries(tables(p).map((t) => [t.id, { whole: true }])) });
};

describe('nothing that has not fallen', () => {
  it('300 kills of every kind: no page, list, column, card or search names a unique or a set not had, nor a good neither had nor behind an open door, at any time', () => {
    // (told of, in an older save: no find)
    const s = newGame('Wick', 4102);
    s.player.beasts = { wolf: 1 };
    s.player.beastSeen = { wolf: { champion_fang: 'Wren Tallow' } } as never;
    const g = field(4102, migrate(JSON.parse(JSON.stringify(s))));
    const names = [...Object.values(MAT), ...UNIQUES, ...Object.values(SET)].map((x) => ({ id: x.id, name: x.name }));
    const check = (when: string) => {
      const had = new Set([...Object.keys(g.p.got ?? {}), ...Object.values(g.p.spoils ?? {}).flatMap((own) => Object.keys(own))]);
      // (a good had may carry another's name inside its own: Moonbarley Seeds)
      const k = known(g);
      const doors = [...k.entries.values()].flatMap((e) => [e.title, ...e.alias.filter((a) => a.row).map((a) => a.text)]);
      const mask = [...new Set([...doors, ...names.filter((x) => had.has(x.id)).map((x) => x.name)])].sort((a, b) => b.length - a.length);
      const unfound = names.filter((x) => !had.has(x.id) && !k.entries.has(`item.${x.id}`) && !mask.includes(x.name));
      expect(unfound.length, when).toBeGreaterThan(20);
      const heads = openArticles(g);
      const pages = views(g, WORDS, k);
      for (const [id, html] of pages) {
        expect(html, `${when} ${id}`).not.toMatch(/undefined|NaN|\[object|Wren Tallow/);
        // (a chance is never a percentage; what a tool or a level adds may be one)
        if (id.startsWith('beast.') || id.startsWith('boss.')) expect(html, `${when} ${id}`).not.toMatch(/\d%[^;"]/);
        for (const [, to] of html.matchAll(/data-go="([^"]*)"/g)) expect(!to || to === 'home' || k.entries.has(to), `${when}: ${id} leads to ${to}`).toBe(true);
        const text = mask.reduce((t, name) => (t.includes(name) ? t.split(name).join('') : t), html.replace(/<[^>]*>/g, '|'));
        for (const x of unfound) if (text.includes(x.name)) expect(new RegExp(`\\b${x.name}\\b`).test(text), `${when}: ${id || 'the main page'} names ${x.name}`).toBe(false);
      }
      // what only a recipe names is on that recipe's rows and in a search, never on a list, in a navbox or in a count
      const named = (r: Ref | null | undefined) => !!r?.id && k.entries.get(r.id)?.door === 'named';
      expect(k.listed.some((e) => e.door === 'named') || k.lists.some((e) => e.door === 'named'), when).toBe(false);
      for (const p of leaves(g, k)) {
        if (isList(p)) expect(p.table.rows.some((row) => named(row.cells[0] as Ref)), `${when} ${p.entry.id}`).toBe(false);
        else expect(p.nav.flatMap((n) => n.rows.flatMap((row) => row.refs)).some(named), `${when} ${p.entry.id}`).toBe(false);
      }
      const ix = indexOf(k);
      for (const x of unfound) {
        const hits = find(ix, x.name);
        const typed = suggestHtml(hits, '~', { at: 0, max: 99, pic }) + resultsHtml(hits, [], '~', pic);
        expect(mask.reduce((t, name) => t.split(name).join(''), typed.replace(/<[^>]*>/g, '|')).includes(x.name), `${when}: the search gives ${x.name}`).toBe(false);
        expect(search(heads, WORDS, x.name).filter((hit) => !hit.said).map((hit) => hit.head.id).filter((id) => id.startsWith('item.') && !had.has(id.slice(5))), `${when}: search ${x.name}`).toEqual([]);
        expect(sourcesOf(g.p, x.id), `${when}: from ${x.name}`).toEqual([]);
      }
      for (const def of KINDS) {
        const line = beastBadge(g, { def, elite: null } as unknown as Monster);
        for (const [name, times, kills] of [...line.matchAll(/ · ([^·]+), (\d+) of (\d+)$/g)].map((m) => [m[1], +m[2], +m[3]] as const)) {
          expect(haulOf(g.p, def.id)!.finds.some((f) => f.name === name && f.times === times), line).toBe(true);
          expect(kills, line).toBe(haulOf(g.p, def.id)!.kills);
        }
      }
    };
    let done = 0;
    for (const upto of [1, 4, 30, 300]) {
      for (const def of KINDS) {
        for (let i = done; i < upto; i++) fell(g, def, { elite: i % 25 === 24 });
        sweep(g);
      }
      done = upto;
      check(`${upto} kills`);
    }
    for (const def of KINDS) expect(article(g, `beast.${def.id}`)!.rank, def.id).toBe(4);
  }, 240_000);

  it('the rate is the record\'s: a row made twice as likely changes no word until it has fallen more', () => {
    const g = field();
    const def = MONSTER.boar;
    for (let i = 0; i < 24; i++) fell(g, def);
    const page = () => pageOf(g, 'beast.boar');
    expect(page()).not.toMatch(/ of 24|about \d in/);
    for (let i = 24; i < 120; i++) fell(g, def);
    const before = page();
    expect(before).toMatch(/>\d+ of 120</);
    const rows = def.drops;
    try {
      def.drops = rows.map((d) => ({ ...d, chance: Math.min(1, d.chance * 2) }));
      expect(page()).toBe(before);
      expect(beastBadge(g, { def, elite: null } as unknown as Monster)).toMatch(/, \d+ of 120$/);
      for (let i = 0; i < 40; i++) fell(g, def);
      expect(page()).toMatch(/>\d+ of 160</);
    } finally {
      def.drops = rows;
    }
    // had twice in many kills: the count alone
    const [kills] = g.p.felled!.boar;
    g.p.spoils!.boar.mote_faint = [2, 2, 5];
    expect(pageOf(g, 'beast.boar')).not.toContain(`2 of ${kills}`);
  });

  it('two players on one kill: each book holds what fell to its reader, an elite\'s apart, a hoarwisp and its halves once', () => {
    const g = field();
    const ch = newGame('Bryn', 4102).player;
    [ch.x, ch.y] = [g.p.x, g.p.y];
    const b = g.addActor('bryn', 'p:Bryn', ch);
    for (let i = 0; i < 60; i++) fell(g, MONSTER.siltcoil, { by: [SOLO_REF, b.ref], elite: i % 3 === 0 });
    const truth = (ref: string) => {
      const n: Record<string, number> = {};
      for (const { entry: e, owner } of g.loot) {
        if (!e || owner !== ref) continue;
        const id = e.kind === 'mat' ? e.id : (e.item.uniqueId ?? e.item.setId ?? e.item.base);
        n[id] = (n[id] ?? 0) + (e.kind === 'mat' ? e.qty : 1);
      }
      return n;
    };
    const told = (tables: { finds: { id: string; qty: number }[] }[]) => {
      const n: Record<string, number> = {};
      for (const t of tables) for (const f of t.finds) n[f.id] = (n[f.id] ?? 0) + f.qty;
      return n;
    };
    const mineOf = article(g, 'beast.siltcoil')!.spoils!;
    const hers = g.withActor(b, () => article(g, 'beast.siltcoil')!.spoils!);
    for (const t of [mineOf, hers]) expect(t.map((x) => [x.key, x.kills])).toEqual([['siltcoil', 40], ['siltcoil*', 20]]);
    expect(told(mineOf)).toEqual(truth(SOLO_REF));
    expect(told(hers)).toEqual(truth(b.ref));
    expect(told(hers)).not.toEqual(told(mineOf));

    sweep(g);
    const whole = fell(g, MONSTER.hoarwisp);
    const halves = g.monsters.filter((m) => m !== whole && m.half && !m.dead);
    expect(halves).toHaveLength(2);
    for (const m of halves) (m.contrib.set(SOLO_REF, m.maxHp), g.killMonster(m, SOLO_REF));
    expect(haulOf(g.p, 'hoarwisp')!.kills).toBe(1);
    expect(haulOf(charOf(g, b), 'hoarwisp')).toBeNull();
  });
});

describe('an older character', () => {
  const old = () => {
    const s = newGame('Wick', 9);
    const p = s.player;
    Object.assign(tele(s).p.kills, { wolf: 500 });
    Object.assign(tele(s).p.crafts, { smelt_1: 7, plank_1: 900 });
    p.stats.kills = 500;
    p.stats.gathered = 2000;
    p.beasts = { wolf: 100 };
    p.beastSeen = { wolf: { hide: 2, champion_fang: 'Wren Tallow' } } as never;
    p.lore = { n: { tree_pine: 700 }, dry: {}, found: ALL_LORES.slice(0, 5).map((l) => l.curio) };
    addMat(p.inv, 'ore_copper', 40);
    addMat(p.stash, 'log_oak', 12);
    return s;
  };
  const load = (s: object) => {
    const g = new Game(migrate(JSON.parse(JSON.stringify(s))), 9);
    return g;
  };

  it('opens as far as its marks, keeps its perks, shows its old finds as had before, and is the same loaded twice', () => {
    const g = load(old());
    expect(g.p.beastSeen).toEqual({ wolf: { hide: 2 } });
    const wolf = article(g, 'beast.wolf')!;
    expect(wolf).toMatchObject({ have: 100, rank: 4 });
    expect(wolf.spoils).toMatchObject([{ kills: 0, finds: [], before: [{ id: 'hide' }] }]);
    const page = pageOf(g, 'beast.wolf');
    expect(page).toContain(BEFORE_COUNT);
    expect(page).not.toMatch(/\d felled|\d+ of \d+|Champion Fang/);
    expect(article(g, 'res.tree_pine')).toMatchObject({ have: 700, rank: 3 });
    // what the bags, the vault, the curio book, the old notes and the play data hold: one each, and what was made up to the last step
    const bar = 'bar_copper';
    expect([gotCount(g.p, 'ore_copper'), gotCount(g.p, 'log_oak'), gotCount(g.p, 'hide'), gotCount(g.p, bar), gotCount(g.p, 'plank_pine')]).toEqual([1, 1, 1, 7, 50]);
    for (const l of ALL_LORES.slice(0, 5)) expect(gotCount(g.p, l.curio), l.curio).toBe(1);
    expect(gotCount(g.p, 'champion_fang')).toBe(0);
    expect([g.p.felled, g.p.spoils]).toEqual([undefined, undefined]);
    expect(fellFrom(g.p, 'hide')).toEqual(['wolf']);

    const twice = load(JSON.parse(saveJson(g.s)));
    expect([twice.p.got, twice.p.beasts, twice.p.beastSeen, twice.p.felled]).toEqual([g.p.got, g.p.beasts, g.p.beastSeen, g.p.felled]);
    expect(openArticles(twice).map((h) => [h.id, h.have])).toEqual(openArticles(g).map((h) => [h.id, h.have]));
    // a good sold since is not taken back, and one bought since is not credited
    addMat(twice.p.inv, 'ore_star', 3);
    expect(gotCount(load(JSON.parse(saveJson(twice.s))).p, 'ore_star')).toBe(0);
  });

  it('Old Rootgrubber is a kill once his den is found; the Peatmaw\'s pool, only looked into, is none; a new game has none of it', () => {
    const s = old();
    const g0 = load(s);
    ensurePlaces(mine(g0)).found.push('gw_den', 'mf_pool');
    delete g0.p.got;
    const g = load(JSON.parse(saveJson(g0.s)));
    expect(PLACES.some((p) => p.id === 'gw_den')).toBe(true);
    expect(Object.keys(g.p.felled ?? {})).toEqual(['gw_den']);
    expect(article(g, 'boss.gw_den')!.have).toBe(1);
    expect(article(g, 'boss.gw_den')!.steps.every((s) => s.at === 1)).toBe(true);
    expect(article(g, 'boss.mf_pool')).toBeNull();

    const fresh = load(newGame('Wick', 9));
    const save = saveJson(fresh.s);
    for (const k of ['felled', 'spoils', 'got', 'beasts', 'beastSeen', 'beastDry']) expect(save.includes(`"${k}"`), k).toBe(false);
    // a newcomer's own first finds are counted, their bags' first supper never
    fell(fresh, MONSTER.wolf);
    expect(gotCount(load(JSON.parse(saveJson(fresh.s))).p, 'food_minnow')).toBe(0);
  });

  it('a player who joins a realm game is credited the same way', () => {
    const g = field();
    const ch = migrate(JSON.parse(JSON.stringify(old()))).player;
    ch.name = 'Bryn';
    const b = g.addActor('bryn', 'p:Bryn', ch);
    expect(gotCount(charOf(g, b), 'log_oak')).toBe(1);
    expect(g.p.got).toBeUndefined();
  });
});

describe('a new row is a new page', () => {
  it('a kind added by its MONSTER row alone, without a word written, has no empty heading at any rank', () => {
    const g = field();
    MONSTER.test_newt = { ...MONSTER.toad, id: 'test_newt', name: 'Test Newt', carry: undefined, lean: undefined };
    added.push('test_newt');
    const written = Object.values(HEADINGS.beast) as string[];
    for (const at of BEAST_AT.common.slice(1)) {
      for (let i = g.p.beasts?.test_newt ?? 0; i < at; i++) fell(g, MONSTER.test_newt);
      sweep(g);
      const html = pageOf(g, 'beast.test_newt');
      expect(html).toContain('Test Newt');
      for (const h of written) expect(html, `${at}: ${h}`).not.toContain(h);
      expect(html, `${at}`).not.toMatch(/undefined|<h[1-6][^>]*>\s*<\/h|<ul[^>]*><\/ul>/);
    }
    // and with them, each section under its heading
    const five = Object.fromEntries((['look', 'signs', 'life', 'tale', 'truth'] as SectionId[]).map((k) => [k, `Words on the ${k}.`]));
    const html = pageOf(g, 'beast.test_newt', { 'beast.test_newt': five });
    for (const h of [...written, ...Object.values(five).map(plainWords)]) expect(html).toContain(h);
  });
});
