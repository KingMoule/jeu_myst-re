// The page of a beast and of a great one (docs/design/wiki2.md §4.1): what it has left you, where it is, how often.
import { describe, expect, it } from 'vitest';
import { BEAST_AT, QUICK_STUDY } from '../src/data/beastlore';
import { MAT } from '../src/data/items';
import { CAMP_KINDS, MONSTER, monsterStats } from '../src/data/monsters';
import { DELVE_NAME } from '../src/game/dungeon';
import type { Game } from '../src/game/game';
import { noteGot } from '../src/game/spoils';
import { setTownWire, townWire } from '../src/game/townkit';
import { levelFloor } from '../src/game/wiki';
import { known, landOf } from '../src/game/wikiknown';
import { page } from '../src/game/wikipages';
import type { Page, Ref, Row, Section } from '../src/game/wikitypes';
import { CI_SLACK } from './fixtures/slack';
import { faultsOf, fell, field, inRealm, levels, strangersIn, veteran } from './fixtures/wikifield';

const beast = (g: Game, id: string): Page => page(g, `beast.${id}`)!;
const great = (g: Game, id: string): Page => page(g, `boss.${id}`)!;
const part = (p: Page, id: string): Section | undefined => p.sections.find((s) => s.id === id);
const rows = (p: Page, id: string): Row[] => part(p, id)?.table?.rows ?? [];
const fact = (p: Page, label: string) => p.facts.find((f) => f.label === label)?.value;
const strip = (g: Game): Game => (g.p.inv.fill(null), g.p.stash.fill(null), g);
/** A record written by hand: `marks` in the notes, `kills` felled and nothing left. */
const noted = (g: Game, id: string, marks: number, kills = marks): Game => {
  (g.p.beasts ??= {})[id] = marks;
  (g.p.felled ??= {})[id] = [kills, 0];
  return g;
};
const hunt = (g: Game, id: string): void =>
  setTownWire(g, { ...townWire(g), hunts: { [id]: [['North of the Old Lookout', 1, 1, 7, 9, 40]] } });
const GREATS = ['wb_mossback', 'rb_maw', 'gw_den', 'stair_warden'];
const withGreats = (g: Game): Game => {
  for (const id of GREATS) (g.p.felled ??= {})[id] = [4, 1680];
  return g;
};
const kinds = (k: ReturnType<typeof known>) => [...k.entries.values()].filter((e) => e.kind === 'beast' || e.kind === 'boss');

describe('every beast and great one', () => {
  const cases: [string, () => Game, number][] = [
    ['a new character', () => field(), 0],
    ['a new character in the realm', () => inRealm(field()), 0],
    ['one of level 45 with no record', () => strip(levels(field(), 45)), 0],
    ['one of level 45 with 30 kills a kind', () => withGreats(veteran()), 40],
    ['the same in the realm', () => inRealm(withGreats(veteran())), 40],
  ];
  for (const [who, make, least] of cases) {
    it(`has a page without a fault and without a stranger's name (${who})`, () => {
      const g = make();
      const k = known(g);
      const all = kinds(k);
      for (const e of all) {
        const p = page(g, e.id, k)!;
        expect(faultsOf(k, p), e.id).toEqual([]);
        expect(strangersIn(g, k, p), e.id).toEqual([]);
        expect(part(p, 'left'), e.id).toBeTruthy();
        expect(!!part(p, 'where'), e.id).toBe(e.kind === 'beast');
      }
      expect(all.length).toBeGreaterThanOrEqual(least);
      if (!least) expect(all).toEqual([]);
    });
  }
  it('stands without a record but its marks, and without a market, as in a realm page that has just opened', () => {
    const g = inRealm(veteran());
    for (const f of ['spoils', 'felled', 'got', 'beastSeen', 'lore'] as const) delete (g.p as unknown as Record<string, unknown>)[f];
    g.s.market.history = {};
    g.s.market.orders = [];
    const k = known(g);
    const all = kinds(k);
    expect(all.length).toBeGreaterThan(30);
    for (const e of all) expect(faultsOf(k, page(g, e.id, k)!), e.id).toEqual([]);
    expect(fact(beast(g, 'wolf'), 'Felled')).toBeNull();
    expect(part(beast(g, 'wolf'), 'left')!.stub).toBeTruthy();
  });
  it('is there for a known one alone', () => {
    const g = field();
    for (const id of ['beast.wolf', 'beast.nothing', 'boss.wb_mossback', 'boss.nothing']) expect(page(g, id), id).toBeNull();
  });
  it('is built in under 5 ms at level 45', () => {
    const g = withGreats(veteran());
    const k = known(g);
    const ms = kinds(k).map((e) => {
      const at = performance.now();
      page(g, e.id, k);
      return performance.now() - at;
    });
    expect(ms.sort((a, b) => a - b)[ms.length >> 1]).toBeLessThan(5 * CI_SLACK);
  });
});

describe('a beast after one kill', () => {
  it('has the stub, no level, no mark, and says how far the next page is', () => {
    const p = beast(noted(field(), 'boar', 1), 'boar');
    expect(p.lead).toBe('**Thornback Boar** is a beast of [[land.1|the Greenwood]].');
    expect(part(p, 'left')).toMatchObject({ text: '1 felled.', stub: expect.stringContaining('Nothing yet but the coin.') });
    expect(part(p, 'left')!.table).toBeUndefined();
    expect(fact(p, 'Levels')).toBeNull();
    expect(p.facts.some((f) => f.label === '' || f.label === 'Health' || f.label === 'Haunts')).toBe(false);
    expect(part(p, 'where')!.stub).toBe(`Not noted yet: up to ${BEAST_AT.quick[2] - 1} more kills.`);
    expect(fact(p, 'Felled')).toBe(1);
    expect(fact(p, 'Elites felled')).toBeUndefined();
    expect(fact(p, 'Next page of notes')).toMatch(/^up to \d+ more kills$/);
    expect(QUICK_STUDY.has('boar')).toBe(true);
    expect(p.gilt).toBeUndefined();
    expect(p.crumbs.map((r) => r.id)).toEqual(['home', 'list.beasts', 'list.beasts']);
  });
  it('links its land, which its own kill has opened', () => {
    const g = noted(field(), 'boar', 1);
    const p = beast(g, 'boar');
    expect(known(g).entries.has('land.1')).toBe(true);
    expect(fact(p, 'Land')).toEqual({ id: 'land.1', text: 'The Greenwood' });
    expect(p.see[0]).toEqual({ id: 'land.1', text: 'The Greenwood' });
  });
});

describe('a beast well known', () => {
  const hunted = (): Game => {
    const g = field();
    for (let i = 0; i < 60; i++) {
      fell(g, MONSTER.wolf);
      g.loot = [];
    }
    return g;
  };
  it('has its table, its level and ground, its health and blow at the floor', () => {
    const g = hunted();
    hunt(g, 'wolf');
    const p = beast(g, 'wolf');
    const table = part(p, 'left')!.table!;
    expect(table.sort).toBe('-came');
    const hide = table.rows.find((r) => r.id === 'hide')!;
    expect(hide.cells[1]).toMatch(/^\d+ of 60$/);
    expect(hide.cells[0]).toEqual({ id: 'item.hide', text: MAT.hide.name });
    const floor = levelFloor(MONSTER.wolf, false);
    const stats = monsterStats(floor, MONSTER.wolf);
    expect(fact(p, 'Health')).toBe(`${stats.hp.toLocaleString('en-US')} at level ${floor}`);
    expect(fact(p, 'Blow')).toBe(`${Math.round(stats.dmg)} at level ${floor}`);
    expect(fact(p, 'Best count')).toContain(MAT.hide.name);
    expect(fact(p, 'Levels')).toBe(`Level ${floor} and up`);
    expect(fact(p, '')).toMatchObject({ act: 'mark', arg: 'wolf' });
    expect(rows(p, 'where')[0].cells.slice(0, 2)).toEqual([{ id: 'land.1', text: 'The Greenwood' }, `Level ${floor} and up`]);
    expect(part(p, 'where')!.stub).toBeUndefined();
    expect(p.see).toContainEqual({ id: 'item.hide', text: MAT.hide.name });
    expect(p.gilt).toBeUndefined();
    expect(part(p, 'tale')).toBeUndefined();
    expect(part(p, 'signs')?.words).toBe('signs');
  });
  it('offers the mark only where a hunting ground is told', () => {
    const g = noted(field(), 'wolf', 60);
    const acts = () => [fact(beast(g, 'wolf'), ''), rows(beast(g, 'wolf'), 'where')[0].cells[3]];
    expect(acts()).toEqual([undefined, '']);
    hunt(g, 'boar');
    expect(acts()).toEqual([undefined, '']);
    hunt(g, 'wolf');
    const act = { act: 'mark', arg: 'wolf', text: 'Mark on map' };
    expect(acts()).toEqual([act, act]);
  });
  it('does not say there is nothing beside its gear, its own or its elites\'', () => {
    const g = noted(field(), 'wolf', 20);
    g.p.spoils = { wolf: { bow: [2, 2, 1] } };
    const p = beast(g, 'wolf');
    expect(part(p, 'left')).toEqual({ id: 'left', title: 'What it has left you', text: '20 felled.' });
    expect(rows(p, 'gear').map((r) => r.id)).toEqual(['bow']);
    delete g.p.felled!.wolf;
    g.p.felled!['wolf*'] = [3, 0];
    g.p.spoils = { 'wolf*': { ring: [3, 3, 1] } };
    const elite = beast(g, 'wolf');
    expect(part(elite, 'left')).toBeUndefined();
    expect(rows(elite, 'gear').map((r) => r.id)).toEqual(['ring']);
    expect(faultsOf(known(g), elite)).toEqual([]);
  });
  it('is gilt at the last rank, and then has the last word', () => {
    const g = noted(field(), 'wolf', BEAST_AT.quick[4]);
    const p = beast(g, 'wolf');
    expect(p.gilt).toBe(true);
    expect(part(p, 'truth')?.words).toBe('truth');
    expect(fact(p, 'Next page of notes')).toBeUndefined();
  });
  it('tells its elites apart once one is felled', () => {
    const g = hunted();
    expect(part(beast(g, 'wolf'), 'elites')).toBeUndefined();
    fell(g, MONSTER.wolf, true);
    const p = beast(g, 'wolf');
    expect(part(p, 'elites')!.text).toContain('1 felled');
    expect(fact(p, 'Elites felled')).toBe(1);
  });
  it('joins the gear of its elites to its own, by base', () => {
    const g = noted(field(), 'wolf', 20);
    g.p.felled!['wolf*'] = [3, 0];
    g.p.spoils = { wolf: { bow: [2, 2, 1], ring: [1, 1, 2] }, 'wolf*': { ring: [3, 3, 1] } };
    const p = beast(g, 'wolf');
    expect(rows(p, 'gear').map((r) => [r.id, r.cells[1]])).toEqual([['ring', 4], ['bow', 2]]);
  });
  it('keeps a good that has no page, as a name alone', () => {
    const g = noted(field(), 'wolf', 20);
    const id = Object.keys(MAT).find((x) => !known(g).entries.has(`item.${x}`))!;
    g.p.spoils = { wolf: { [id]: [2, 2, 1] } };
    expect(known(g).entries.has(`item.${id}`)).toBe(false);
    const p = beast(g, 'wolf');
    expect(rows(p, 'left')[0].cells[0]).toEqual({ id: '', text: MAT[id].name });
    expect(p.see.some((r) => r.id === `item.${id}`)).toBe(false);
  });
  it('has nobody else\'s beast in its navbox, the lowest first', () => {
    const g = noted(noted(noted(field(), 'wolf', 2), 'moss_slime', 2), 'toad', 2);
    noted(g, 'boar', 2);
    const refs = beast(g, 'wolf').nav[0].rows[0].refs;
    expect(beast(g, 'wolf').nav[0].title).toBe('Beasts of the Greenwood');
    expect(refs.map((r) => r.id)).toEqual(['beast.moss_slime', 'beast.boar', 'beast.wolf']);
    // (alone of its land; what else is of it has a box of its own, wikinav.ts)
    expect(beast(g, 'toad').nav.some((n) => n.title.startsWith('Beasts of'))).toBe(false);
  });
  it('says nothing of the chances it falls by', () => {
    const g = hunted();
    const before = beast(g, 'wolf');
    const drop = MONSTER.wolf.drops.find((d) => d.id === 'hide')!;
    const was = drop.chance;
    drop.chance = was * 2;
    try {
      expect(beast(g, 'wolf')).toEqual(before);
    } finally {
      drop.chance = was;
    }
  });
  it('has for haunts its camps, else the hunt the town tells of', () => {
    const g = noted(noted(field(), 'bandit', 60), 'wolf', 60);
    expect(fact(beast(g, 'bandit'), 'Haunts')).toBe(CAMP_KINDS[0].name);
    expect(fact(beast(g, 'wolf'), 'Haunts')).toBeUndefined();
    expect(rows(beast(g, 'wolf'), 'where')[0].cells[2]).toBe('');
    hunt(g, 'wolf');
    expect(fact(beast(g, 'wolf'), 'Haunts')).toBe('North of the Old Lookout');
  });
  it('of a land of the realm\'s own names it without a link', () => {
    const def = Object.values(MONSTER).find((d) => d.region && landOf(d.id) !== 'The Greenwood')!;
    const p = beast(noted(field(), def.id, 1), def.id);
    expect((fact(p, 'Land') as Ref).id).toBe('');
    expect((fact(p, 'Land') as Ref).text).toBe(landOf(def.id));
    expect(p.lead).not.toContain('[[');
  });
  it('is found by its goods once they are noted as had', () => {
    const g = noted(field(), 'wolf', 20);
    g.p.spoils = { wolf: { hide: [4, 6, 1] } };
    noteGot(g, 'hide', 6);
    expect(rows(beast(g, 'wolf'), 'left')[0].cells.slice(0, 4)).toEqual([{ id: 'item.hide', text: MAT.hide.name }, '4 times', null, 6]);
  });
});

describe('a great one', () => {
  const felled = (): Game => {
    const g = withGreats(field());
    g.p.spoils = { wb_mossback: { mote_bright: [2, 9, 1] } };
    noteGot(g, 'mote_bright', 9);
    return g;
  };
  it('has its land, what it has left and Pell\'s sections, and no level, health or haunts', () => {
    const p = great(felled(), 'wb_mossback');
    expect(p.lead).toBe('**Old Mossback** is a great one of [[land.1|the Greenwood]].');
    expect(p.facts.map((f) => f.label)).toEqual(['Land', 'Felled', 'Next page of notes']);
    expect(fact(p, 'Land')).toEqual({ id: 'land.1', text: 'The Greenwood' });
    expect(fact(p, 'Felled')).toBe(4);
    expect(p.sections.map((s) => s.id)).toEqual(['signs', 'left', 'life']);
    expect(part(p, 'signs')!.title).toBe('How it comes');
    expect(rows(p, 'left')[0].cells[0]).toMatchObject({ id: 'item.mote_bright' });
    expect(p.see.map((r) => r.id)).toEqual(['land.1', 'item.mote_bright']);
    expect(p.crumbs.map((r) => r.id)).toEqual(['home', 'list.greats']);
    expect(p.nav[0].rows[0].refs.map((r) => r.id)).toContain('boss.rb_maw');
  });
  it('has the gear it has left, and then does not say there is nothing', () => {
    const g = withGreats(field());
    g.p.spoils = { rb_maw: { bow: [1, 1, 1], ring: [3, 3, 2] } };
    const p = great(g, 'rb_maw');
    expect(p.sections.map((s) => s.id).slice(0, 3)).toEqual(['signs', 'left', 'gear']);
    expect(part(p, 'left')!.stub).toBeUndefined();
    expect(part(p, 'gear')!.title).toBe('Arms and armour');
    expect(rows(p, 'gear').map((r) => [r.id, r.cells[1]])).toEqual([['ring', 3], ['bow', 1]]);
    expect(faultsOf(known(g), p)).toEqual([]);
    expect(part(great(g, 'wb_mossback'), 'gear')).toBeUndefined();
  });
  it('without a land says so', () => {
    const g = felled();
    const maw = great(g, 'rb_maw');
    expect(fact(maw, 'Land')).toBe('Any rift');
    expect(maw.lead).toContain('met in rifts in any land');
    expect(part(maw, 'left')!.stub).toBeTruthy();
    const warden = great(g, 'stair_warden');
    expect(fact(warden, 'Land')).toBe(DELVE_NAME);
    expect(warden.lead).toContain(`of ${DELVE_NAME}.`);
  });
});
