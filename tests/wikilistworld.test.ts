// The lists of the world (docs/design/wiki2.md §2.5): beasts, great ones, trades, lands and places.
import { describe, expect, it } from 'vitest';
import { beastAt } from '../src/data/beastlore';
import { MONSTER, ZONES } from '../src/data/monsters';
import { SKILLS } from '../src/data/skills';
import { FACTS } from '../src/data/wiki/site';
import { mine } from '../src/game/actor';
import type { Game } from '../src/game/game';
import { ensurePlaces } from '../src/game/places';
import { levelFloor } from '../src/game/wiki';
import { known, landOf } from '../src/game/wikiknown';
import { listPage } from '../src/game/wikilists';
import { page } from '../src/game/wikipages';
import type { ListPage, Ref, Row } from '../src/game/wikitypes';
import { CI_SLACK } from './fixtures/slack';
import { asPage, faultsOf, fell, field, inRealm, levels, strangersIn, veteran } from './fixtures/wikifield';

const LISTS = ['list.beasts', 'list.greats', 'list.trades', 'list.lands', 'list.places'];
const list = (g: Game, id: string): ListPage => listPage(g, id)!;
const names = (l: ListPage) => l.table.rows.map((r) => (r.cells[0] as Ref).id);
const at = (l: ListPage, id: string): Row => l.table.rows.find((r) => r.id === id)!;
const cell = (l: ListPage, id: string, key: string) => at(l, id).cells[l.table.cols.findIndex((c) => c.key === key)];

/** A character with something in every list of the world. */
function travelled(): Game {
  const g = veteran();
  for (const key of ['wb_mossback', 'rb_maw', 'stair_warden']) (g.p.felled ??= {})[key] = [2, 0];
  g.p.felled!.wb_mossback = [5, 0];
  ensurePlaces(mine(g)).found.push('mf_shrine', 'gw_lookout');
  return g;
}

describe('every list of the world', () => {
  const cases: [string, () => Game][] = [
    ['a new character', () => field()],
    ['a new character in the realm', () => inRealm(field())],
    ['one of level 45 with no record', () => {
      const g = levels(field(), 45);
      g.p.inv.fill(null);
      g.p.stash.fill(null);
      return g;
    }],
    ['one of level 45 with 30 kills a kind', () => travelled()],
    ['the same in the realm', () => inRealm(travelled())],
  ];
  for (const [who, make] of cases) {
    it(`is there when it has a row, without a fault and without a stranger's name (${who})`, () => {
      const g = make();
      const k = known(g);
      for (const id of LISTS) {
        const l = listPage(g, id, k);
        expect(!!l, id).toBe(k.lists.some((x) => x.id === id));
        if (!l) continue;
        expect(l.table.rows.length, id).toBeGreaterThan(0);
        expect(faultsOf(k, asPage(l)), id).toEqual([]);
        expect(strangersIn(g, k, asPage(l)), id).toEqual([]);
        for (const r of l.table.rows) expect((r.cells[0] as Ref).id, id).toBe(r.id);
      }
    });
  }
  it('stands without a record and without a market, as in a realm page that has just opened', () => {
    const g = inRealm(field());
    for (const f of ['spoils', 'felled', 'got', 'beasts', 'beastSeen', 'lore'] as const) delete (g.p as unknown as Record<string, unknown>)[f];
    g.s.market.history = {};
    g.s.market.orders = [];
    const k = known(g);
    for (const id of LISTS) {
      const l = listPage(g, id, k);
      if (l) expect(faultsOf(k, asPage(l)), id).toEqual([]);
    }
  });
  it('is there for a known one alone', () => {
    const g = field();
    expect(listPage(g, 'list.beasts')).toBeNull();
    expect(listPage(g, 'list.nothing')).toBeNull();
    expect(listPage(g, 'skill.mining')).toBeNull();
  });
  it('is built in under 5 ms at level 45', () => {
    const g = travelled();
    const k = known(g);
    for (const id of LISTS) {
      const ms = Array.from({ length: 9 }, () => {
        const from = performance.now();
        listPage(g, id, k);
        return performance.now() - from;
      });
      expect(ms.sort((a, b) => a - b)[4], id).toBeLessThan(5 * CI_SLACK);
    }
  });
});

describe('a new character', () => {
  it('has the trades alone, all of them, by level', () => {
    const g = field();
    expect(known(g).lists.map((l) => l.id).filter((id) => LISTS.includes(id))).toEqual(['list.trades']);
    const l = list(g, 'list.trades');
    expect(l.table.rows.map((r) => r.id).sort()).toEqual(SKILLS.map((s) => `skill.${s.id}`).sort());
    expect(l.table.sort).toBe('-level');
    const lv = l.table.rows.map((r) => r.cells[1] as number);
    expect(lv).toEqual([...lv].sort((a, b) => b - a));
    expect(l.table.note).toBeUndefined();
  });
});

describe('beasts', () => {
  const [a, b] = ['wolf', 'boar'];
  /** `n` marks of a kind: as many as its rank `rank` asks. */
  const marks = (g: Game, id: string, rank: number) => void ((g.p.beasts ??= {})[id] = beastAt(MONSTER[id])[rank]);

  it('go by what was felled while fewer than two levels are known', () => {
    const g = field();
    fell(g, MONSTER[a]);
    let l = list(g, 'list.beasts');
    expect(l.table.sort).toBe('-felled');
    expect(cell(l, `beast.${a}`, 'level')).toBeNull();
    expect(cell(l, `beast.${a}`, 'felled')).toBe(1);
    // (an elite is worth more marks, and is counted beside them on the creature's own page)
    fell(g, MONSTER[b], true);
    for (let i = 0; i < 3; i++) fell(g, MONSTER[b]);
    g.p.beasts = { [a]: 1, [b]: 7 };
    l = list(g, 'list.beasts');
    expect(names(l)).toEqual([`beast.${b}`, `beast.${a}`]);
    expect(cell(l, `beast.${b}`, 'felled')).toBe(3);
    marks(g, a, 2);
    expect(list(g, 'list.beasts').table.sort).toBe('-felled');
  });
  it('say the same number felled as the creature and its land do, past the last rank and with elites', () => {
    const g = field();
    for (let i = 0; i < 408; i++) fell(g, MONSTER[a], i % 51 === 50);
    expect(g.p.beasts![a]).not.toBe(400);
    const felled = (p: { sections: readonly { id: string; table?: { cols: readonly { key: string }[]; rows: readonly Row[] } }[] }) => {
      const t = p.sections.find((s) => s.id === 'creatures')!.table!;
      return t.rows.find((r) => r.id === `beast.${a}`)!.cells[t.cols.findIndex((c) => c.key === 'felled')];
    };
    expect(cell(list(g, 'list.beasts'), `beast.${a}`, 'felled')).toBe(400);
    expect(page(g, `beast.${a}`)!.facts.find((f) => f.label === FACTS.felled)!.value).toBe(400);
    expect(felled(page(g, `land.${MONSTER[a].zone}`)!)).toBe(400);
  });
  it('have no number for a kind with no record of its kills', () => {
    const g = field();
    fell(g, MONSTER[a]);
    delete g.p.felled;
    expect(cell(list(g, 'list.beasts'), `beast.${a}`, 'felled')).toBeNull();
  });
  it('go by level once two are known, the unknown last, gilt at the last rank', () => {
    const g = field();
    marks(g, a, 4);
    marks(g, b, 2);
    g.p.beasts!.moss_slime = 1;
    const l = list(g, 'list.beasts');
    expect(l.table.sort).toBe('level');
    expect(cell(l, `beast.${a}`, 'level')).toBe(levelFloor(MONSTER[a], false));
    const lv = l.table.rows.map((r) => r.cells[1] as number | null);
    expect(lv.at(-1)).toBeNull();
    expect(lv.slice(0, -1)).toEqual(lv.slice(0, -1).sort((x, y) => x! - y!));
    expect(l.table.rows.filter((r) => r.gilt).map((r) => r.id)).toEqual([`beast.${a}`]);
  });
  it('have a chip for each land, and they add up to the rows', () => {
    const g = veteran();
    const l = list(g, 'list.beasts');
    expect(l.chips.length).toBeGreaterThan(2);
    expect(l.chips.reduce((n, c) => n + c.n, 0)).toBe(l.table.rows.length);
    for (const c of l.chips) {
      // a chip holds the beasts whose Land column says its name, and no other
      const under = l.table.rows.filter((r) => r.tags?.includes(c.id));
      expect(under.length, c.id).toBe(c.n);
      for (const r of under) expect((r.cells[2] as Ref).text, r.id).toBe(c.name);
    }
  });
  it('of a region of the realm name it, without a link', () => {
    const g = inRealm(veteran());
    const l = list(g, 'list.beasts');
    for (const r of l.table.rows) {
      const def = MONSTER[r.id!.slice(6)];
      const land = r.cells[2] as Ref;
      expect(land.text, r.id).toBe(landOf(def.id));
      if (land.text !== ZONES[def.zone].name) expect(land.id, r.id).toBe('');
    }
  });
});

describe('great ones', () => {
  it('say where each is met, and how many are felled, the most first', () => {
    const l = list(travelled(), 'list.greats');
    expect(l.table.sort).toBe('-felled');
    expect(names(l)[0]).toBe('boss.wb_mossback');
    expect(cell(l, 'boss.wb_mossback', 'land')).toMatchObject({ id: 'land.1' });
    expect(cell(l, 'boss.wb_mossback', 'felled')).toBe(5);
    expect(cell(l, 'boss.rb_maw', 'land')).toBe('Any rift');
    expect(cell(l, 'boss.stair_warden', 'land')).toMatchObject({ id: '', text: 'The Hollow Stair' });
    expect(l.table.cols[1].title).toBe('Where');
  });
});

describe('lands and places', () => {
  it('lists the lands in their order, with their levels', () => {
    const l = list(travelled(), 'list.lands');
    const ids = l.table.rows.map((r) => Number(r.id!.slice(5)));
    expect(ids.length).toBeGreaterThan(2);
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
    expect(cell(l, 'land.1', 'levels')).toBe(`${ZONES[1].minLevel} to ${ZONES[1].maxLevel}`);
    expect(l.table.sort).toBeUndefined();
  });
  it('lists the places found, by land', () => {
    const l = list(travelled(), 'list.places');
    expect(l.table.sort).toBe('land');
    expect(names(l)).toEqual(['place.mf_shrine', 'place.gw_lookout']);
    expect(cell(l, 'place.mf_shrine', 'land')).toMatchObject({ id: 'land.2', text: ZONES[2].name });
  });
});
