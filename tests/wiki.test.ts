// The Marchbook's reading (src/game/wiki.ts, docs/design/wiki.md §1, §2.2, §3.2, §7.1) and its numbers (src/data/wikidefs.ts).
import { afterEach, describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { BEAST_AT, beastAt, DROP_HINTS } from '../src/data/beastlore';
import { MAT } from '../src/data/items';
import { FIELD_LORE_AT, LORE_AT } from '../src/data/lore';
import { MONSTER } from '../src/data/monsters';
import { PLACE_LORE } from '../src/data/places';
import { BOSSES, isRare, rateLine, STEPS } from '../src/data/wikidefs';
import { SOLO_REF, mine } from '../src/game/actor';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { ensurePlaces } from '../src/game/places';
import { article, articleOf, openArticles, type ArticleView } from '../src/game/wiki';

const added: string[] = [];
afterEach(() => {
  for (const id of added.splice(0)) delete MONSTER[id];
});

const game = () => new Game(newGame('Wick', 4102), 4102);
const ids = (g: Game) => openArticles(g).map((h) => h.id);
const view = (g: Game, id: string): ArticleView => {
  const v = article(g, id);
  expect(v, id).not.toBeNull();
  return v!;
};
const noteOf = (v: ArticleView, title: string) => v.notes.find((n) => n.title === title);
const texts = (v: ArticleView, title: string) => noteOf(v, title)?.lines.map((l) => l.text) ?? [];
/** Every word a view puts on the page. */
const said = (v: ArticleView) =>
  [v.name, v.under, v.motto, v.opening, ...v.notes.flatMap((n) => [n.title, ...n.lines.map((l) => l.text)]), ...(v.spoils ?? []).flatMap((h) => [...h.finds, ...h.before].map((f) => f.name))].join('\n');

describe('the numbers', () => {
  const at = (row: string, what: string) => STEPS[row].filter((s) => s.what === what).map((s) => s.at);
  const row = (name: string) => STEPS[name].map((s) => s.at);

  it('the steps of §1.3', () => {
    expect(row('common')).toEqual([1, 5, 15, 35, 60, 120, 200]);
    expect(row('quick')).toEqual([1, 5, 15, 35, 60, 80, 100]);
    expect(row('camp')).toEqual([1, 3, 8, 18, 30, 60, 100]);
    expect(row('named')).toEqual([1, 2, 3, 5, 8, 13, 20]);
    expect(row('boss')).toEqual([1, 2, 3, 6, 12]);
    // (his den is empty for good once he is beaten: a page nobody could finish otherwise)
    expect(row('once')).toEqual([1, 1, 1, 1, 1]);
    expect(BOSSES.filter((b) => b.once).map((b) => b.key)).toEqual(['gw_den']);
    expect(row('node')).toEqual([1, 10, 30, 80, 150, 300, 500, 1500, 1500]);
    expect(row('crop')).toEqual([1, 3, 8, 18, 30, 60, 90, 240, 240]);
    expect(row('warren')).toEqual([1, 10, 25, 60, 100, 200, 300, 800, 800]);
    expect(row('plain')).toEqual([1, 10, 40, 120, 400]);
    expect(row('skill')).toEqual([1, 5, 15, 30, 60]);
    // (the Whitewold holds fifteen in solo play: the last word leaves two to spare)
    expect(row('land')).toEqual([1, 3, 6, 9, 13]);
    expect([row('item'), row('rare'), row('place')]).toEqual([[1, 50], [1, 5], [1]]);
  });
  it('the ranks keep their thresholds', () => {
    for (const [name, marks] of Object.entries(BEAST_AT)) expect([...at(name, 'look'), ...at(name, 'ground'), ...at(name, 'badge'), ...at(name, 'truth')]).toEqual(marks.slice(1));
    expect(at('node', 'perk')).toEqual(LORE_AT.slice(1));
    expect(at('crop', 'perk')).toEqual(FIELD_LORE_AT.cultivation.slice(1));
    expect(at('warren', 'perk')).toEqual(FIELD_LORE_AT.trapping.slice(1));
  });
  it('a row says its rate from 25 kills and 3 times, the count alone before', () => {
    expect([1, 2, 3].map((n) => rateLine(n, 10))).toEqual(['once', 'twice', '3 times']);
    expect(rateLine(9, 24)).toBe('9 times');
    expect(rateLine(2, 500)).toBe('twice');
    expect(rateLine(3, 25)).toBe('3 of 25, about 1 in 8');
    expect(rateLine(41, 97)).toBe('41 of 97, about 2 in 5');
    expect(rateLine(96, 97)).toBe('96 of 97, nearly every time');
  });
  it('twelve great ones, and curios and rare critters are rare', () => {
    expect(BOSSES.length).toBe(12);
    expect(new Set(BOSSES.map((b) => b.key)).size).toBe(12);
    expect([isRare('cur_coin'), isRare('trap_silverquill'), isRare('trap_quill'), isRare('hide')]).toEqual([true, true, false, false]);
  });
});

describe('what is open', () => {
  it('a new game has an empty copy', () => {
    const g = game();
    expect(openArticles(g)).toEqual([]);
    expect(article(g, 'beast.wolf')).toBeNull();
    for (const id of ['', 'beast', 'beast.constructor', 'item.toString', 'land.0', 'nothing.wolf']) expect(article(g, id), id).toBeNull();
    expect(articleOf(g, { mob: 'wolf', node: 'tree_pine', mat: 'hide', place: 'gw_den', skill: 'combat', boss: 'rb_maw' })).toBeNull();
  });

  it('each kind opens by its own record, and a thing of the world finds its page', () => {
    const g = game();
    g.p.beasts = { wolf: 22 };
    g.p.felled = { wb_mossback: [3, 0], crag_field: [12, 0], rock_star: [9, 0] };
    g.p.lore = { n: { tree_pine: 44, crag_slate: 99 }, dry: {}, found: [] };
    g.p.xp.mining = 500;
    g.p.got = { hide: 7 };
    ensurePlaces(mine(g)).found.push('gw_lookout');
    // (a vein felled but never harvested by the lore is not there; a crag's count is the record's, never the lore's)
    expect(ids(g)).toEqual(['beast.wolf', 'boss.wb_mossback', 'res.tree_pine', 'res.crag_field', 'skill.mining', 'item.hide', 'land.1', 'place.gw_lookout']);
    const have = Object.fromEntries(openArticles(g).map((h) => [h.id, h.have]));
    expect(have).toMatchObject({ 'beast.wolf': 22, 'boss.wb_mossback': 3, 'res.tree_pine': 44, 'res.crag_field': 12, 'item.hide': 7, 'land.1': 5 });
    expect(openArticles(g).find((h) => h.id === 'beast.wolf')).toMatchObject({ name: MONSTER.wolf.name, group: 'The Greenwood', steps: STEPS.quick });
    expect(articleOf(g, { mob: 'wolf' })).toBe('beast.wolf');
    expect(articleOf(g, { boss: 'wb_mossback', mob: 'wolf' })).toBe('boss.wb_mossback');
    expect(articleOf(g, { node: 'tree_pine' })).toBe('res.tree_pine');
    expect(articleOf(g, { node: 'tree_oak', mat: 'hide' })).toBe('item.hide');
    expect(articleOf(g, { place: 'gw_lookout' })).toBe('place.gw_lookout');
    expect(articleOf(g, { skill: 'mining' })).toBe('skill.mining');
    expect(articleOf(g, { mob: 'boar' })).toBeNull();
    // every open article has its page, and every link and "see also" of it leads to another
    const open = new Set(ids(g));
    for (const id of open) {
      const v = view(g, id);
      expect(v.see.length).toBeLessThanOrEqual(6);
      for (const to of [...v.see, ...v.notes.flatMap((n) => n.lines.flatMap((l) => (l.link ? [l.link] : [])))]) expect(open.has(to) && to !== id, `${id} to ${to}`).toBe(true);
    }
  });

  it('a kind added by its row alone reads whole', () => {
    const g = game();
    MONSTER.test_newt = { ...MONSTER.toad, id: 'test_newt', name: 'Test Newt', drops: [] };
    added.push('test_newt');
    g.p.beasts = { test_newt: 60 };
    const v = view(g, 'beast.test_newt');
    expect(v).toMatchObject({ name: 'Test Newt', group: 'Mirefen', rank: 3, unit: 'marks', steps: STEPS.common });
    expect(v.under).toMatch(/^A beast of Mirefen\. Level \d+ and up\.$/);
    expect(beastAt(MONSTER.test_newt)).toBe(BEAST_AT.common);
  });
});

describe('the pages', () => {
  it('a beast: its trick at once, its ground at the second rank, its elites apart', () => {
    const g = game();
    g.p.beasts = { wolf: 14 };
    let v = view(g, 'beast.wolf');
    expect(v).toMatchObject({ under: 'A beast of the Greenwood.', rank: 1, color: MONSTER.wolf.color, spoils: undefined });
    expect(v.notes).toHaveLength(1);
    expect(v.notes[0]).toMatchObject({ after: 'look', title: '' });
    g.p.beasts.wolf = 15;
    v = view(g, 'beast.wolf');
    expect(v.under).toMatch(/^A beast of the Greenwood\. Level \d+ and up\.$/);
    expect(noteOf(v, 'Its ground')!.after).toBe('life');
    expect(noteOf(v, 'Its ground')!.lines[0]).toEqual({ text: 'The Greenwood', link: 'land.1' });
    g.p.felled = { 'wolf*': [2, 40] };
    g.p.spoils = { 'wolf*': { hide: [2, 4, 1] } };
    v = view(g, 'beast.wolf');
    expect(v.spoils!.map((h) => [h.key, h.kills])).toEqual([['wolf', 0], ['wolf*', 2]]);
    g.p.felled.wolf = [30, 90];
    expect(view(g, 'beast.wolf').spoils!.map((h) => [h.key, h.kills])).toEqual([['wolf', 30], ['wolf*', 2]]);
  });

  it('a resource: what the hands know with the next perk, and rows only at a level the player has', () => {
    const g = game();
    g.p.lore = { n: { tree_pine: 40 }, dry: {}, found: ['cur_sapbeetle'] };
    g.p.xp.woodcraft = 1;
    let v = view(g, 'res.tree_pine');
    expect(v).toMatchObject({ name: 'Pine Tree', group: 'Logging', under: 'Logging, in the Greenwood.', rank: 1, unit: 'harvests' });
    expect(texts(v, 'What your hands know')).toEqual(['Acquainted: +6% gathering speed at pines', 'Next, at 150 harvests: +5% chance of a double harvest at pines']);
    const rows = noteOf(v, 'What it goes into')!;
    expect(rows.after).toBe('life');
    expect(rows.lines.length).toBeGreaterThan(0);
    // (a row leads to its trade's page when that one is open, and nowhere otherwise)
    for (const l of rows.lines) expect(l.link, l.text).toBe(l.text.endsWith('(Woodcraft)') ? 'skill.woodcraft' : undefined);
    g.p.got = { plank_pine: 2 };
    v = view(g, 'res.tree_pine');
    expect(noteOf(v, 'What it goes into')!.lines.some((l) => l.link === 'item.plank_pine')).toBe(true);
  });

  it('a trade: the standing, only the goods had, and the shelf row once a curio is found', () => {
    const g = game();
    g.p.xp.logging = 2000;
    g.p.got = { log_pine: 30, ore_copper: 4 };
    g.p.felled = { tree_pine: [40, 0] };
    g.p.spoils = { tree_pine: { honeycomb: [1, 1, 3] } };
    g.p.got.honeycomb = 1;
    let v = view(g, 'skill.logging');
    expect(v).toMatchObject({ unit: 'level', have: g.level('logging') });
    expect(texts(v, 'Your standing')[0]).toBe(`Level ${g.level('logging')}`);
    expect(texts(v, 'Works of your hands').sort()).toEqual([MAT.honeycomb.name, MAT.log_pine.name].sort());
    expect(v.notes.some((n) => n.after === 'life')).toBe(false);
    g.p.lore = { n: {}, dry: {}, found: ['cur_sapbeetle'] };
    v = view(g, 'skill.logging');
    expect(v.notes.find((n) => n.after === 'life')!.lines).toEqual([{ text: MAT.cur_sapbeetle.name }]);
  });

  it('a good: its own words, where it was had, and its hint as the motto', () => {
    const g = game();
    g.p.got = { hide: 3, log_pine: 1 };
    g.p.beasts = { wolf: 5 };
    g.p.felled = { wolf: [5, 0], 'wolf*': [1, 0], camp1: [1, 0] };
    g.p.spoils = { wolf: { hide: [2, 2, 1] }, 'wolf*': { hide: [1, 2, 1] }, camp1: { hide: [1, 1, 1] } };
    const v = view(g, 'item.hide');
    expect(v).toMatchObject({ opening: MAT.hide.desc, motto: DROP_HINTS.hide, under: 'Monster parts', group: 'Monster parts', unit: 'got' });
    expect(noteOf(v, 'Where you had it')!.lines).toEqual([{ text: MONSTER.wolf.name, link: 'beast.wolf' }]);
    // a riddle of who carries it is not told to one who made or gathered it
    const made = game();
    made.p.got = { hide: 3, bar_iron: 2, log_iron: 1 };
    made.p.felled = { tree_oak: [4, 0] };
    made.p.spoils = { tree_oak: { log_iron: [1, 1, 1] } }; // (turned up at a lesser tree)
    for (const id of ['hide', 'bar_iron', 'log_iron']) expect(view(made, `item.${id}`).motto, id).toBeUndefined();
    g.p.lore = { n: { tree_pine: 1 }, dry: {}, found: [] };
    expect(noteOf(view(g, 'item.log_pine'), 'Where you had it')!.lines).toEqual([{ text: 'Pine Tree', link: 'res.tree_pine' }]);
  });

  it('a land lists its open pages only, and a place says what was said of it', () => {
    const g = game();
    g.p.beasts = { wolf: 1 };
    g.p.lore = { n: { tree_pine: 1, tree_oak: 1 }, dry: {}, found: [] };
    ensurePlaces(mine(g)).found.push('gw_lookout');
    const v = view(g, 'land.1');
    expect(v.have).toBe(3);
    expect(v.notes.map((n) => [n.title, n.lines.map((l) => l.link)])).toEqual([['Met there', ['beast.wolf']], ['Gathered there', ['res.tree_pine']], ['Found there', ['place.gw_lookout']]]);
    expect(view(g, 'place.gw_lookout')).toMatchObject({ opening: PLACE_LORE.gw_lookout, under: 'In the Greenwood.', unit: '' });
  });

  it('after real kills of every kind, no beast, boss or land page names a good that has not fallen', () => {
    const g = game();
    g.monsters = [];
    g.checkGoals = () => {};
    for (const a of g.s.agents) a.online = false;
    g.r = new RNG(7);
    for (const def of Object.values(MONSTER)) {
      for (let i = 0; i < 12; i++) {
        const m = g.spawnLoose(def, 12, g.p.x, g.p.y);
        m.contrib.set(g.actor.ref, m.maxHp);
        g.killMonster(m, SOLO_REF);
      }
      g.loot = [];
      g.floaters = [];
      g.monsters = [];
    }
    // (what another told of is no find of this player's)
    g.p.beastSeen = { wolf: { champion_fang: 'Wren Tallow' } } as never;
    const unfound = Object.values(MAT).filter((m) => !g.p.got?.[m.id]).map((m) => m.name);
    // (a good had may carry another's name inside its own: Moonbarley Seeds)
    const had = Object.keys(g.p.got ?? {}).map((id) => MAT[id].name).sort((a, b) => b.length - a.length);
    const pages = openArticles(g).filter((h) => h.kind === 'beast' || h.kind === 'boss' || h.kind === 'land');
    expect(pages.filter((h) => h.kind === 'beast').length).toBe(Object.keys(MONSTER).length);
    for (const h of pages) {
      const text = had.reduce((t, name) => t.split(name).join(''), said(view(g, h.id)));
      for (const name of unfound) expect(new RegExp(`\\b${name}\\b`).test(text), `${h.id} names ${name}`).toBe(false);
    }
  });
});
