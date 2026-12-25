// What the Marchbook's second edition knows (docs/design/wiki2.md §3, acceptance 1, 2, 5 and 7): the doors decide it, and nothing else does.
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { CROP } from '../src/data/crops';
import { BASES, MAT, NODE_DEF, type Rarity } from '../src/data/items';
import { MONSTER } from '../src/data/monsters';
import { PLAYER_RECIPES } from '../src/data/recipes';
import { SKILLS, xpForLevel } from '../src/data/skills';
import { UNIQUES } from '../src/data/uniques';
import { isRare } from '../src/data/wikidefs';
import { shutHere } from '../src/game/bookfolk';
import type { Game } from '../src/game/game';
import { addMat } from '../src/game/inventory';
import { baseNumbers, makeItem } from '../src/game/loot';
import { hasRiddle, recipeState } from '../src/game/recipebook';
import { noteGot } from '../src/game/spoils';
import { openArticles } from '../src/game/wiki';
import { AIM_ROWS, broughtBy, CATCH_AHEAD, CROFT_GOODS, GROUP_OF, known, levelNews, LIST_ORDER, otherNumber, pageOf, ref, RESOURCES, takenDoor, visibleRows, WARE_ROWS, type Known } from '../src/game/wikiknown';
import { CI_SLACK } from './fixtures/slack';
import { fell, field, inRealm, levels, veteran } from './fixtures/wikifield';

const typed = (k: Known, word: string): string[] =>
  [...k.entries.values()].filter((e) => [e.title, ...e.alias.map((a) => a.text)].some((t) => t.toLowerCase().includes(word))).map((e) => e.id);
const strip = (g: Game) => {
  g.p.inv.fill(null);
  g.p.stash.fill(null);
};

describe('a new character', () => {
  for (const [where, make] of [['solo', () => field()], ['the shared realm', () => inRealm(field())]] as const) {
    it(`has ninety pages or more, and every list has a row (${where})`, () => {
      const g = make();
      const k = known(g);
      expect(k.listed.length).toBeGreaterThanOrEqual(90);
      expect(k.lists.length).toBeGreaterThan(15);
      const rows = visibleRows(g);
      for (const l of k.lists) {
        const n = l.key === 'ready' ? rows.length : l.key.startsWith('making.')
          ? rows.filter((r) => `making.${r.station}` === l.key).length + (l.key === 'making.kiln' ? WARE_ROWS.length : 0)
          : k.listed.filter((e) => e.cats.includes(l.id)).length;
        expect(n, l.id).toBeGreaterThan(0);
      }
    });
    it(`finds the bar and the vein by "copper", in either number (${where})`, () => {
      const k = known(make());
      expect(typed(k, 'copper')).toEqual(expect.arrayContaining(['item.bar_copper', 'res.rock_copper']));
      expect(typed(k, 'copper bars')).toContain('item.bar_copper');
    });
    it(`knows no beast, great one, land, place, curio or unique (${where})`, () => {
      const k = known(make());
      for (const e of k.entries.values()) {
        expect(['beast', 'boss', 'land', 'place'], e.id).not.toContain(e.kind);
        expect(GROUP_OF.get(e.key), e.id).not.toBe('Curios');
      }
      const words = [...k.entries.values()].flatMap((e) => [e.title, e.under, ...e.alias.map((a) => a.text)]).join('|');
      for (const u of UNIQUES) expect(words).not.toContain(u.name);
    });
  }
});

describe('the doors', () => {
  /** Told once more, from the tables: what a player with no record may know. */
  function told(g: Game): Map<string, string> {
    const out = new Map<string, string>();
    const shut = shutHere(g.chunked);
    const good = (id: string) => void (!shut.has(id) && out.set(`item.${id}`, 'shown'));
    const taken: string[] = [];
    for (const r of PLAYER_RECIPES) {
      if (recipeState(g, r) === 'hidden') continue;
      if (r.outMat) good(r.outMat.id);
      if (r.outGear) out.set(`gear.${r.outGear.base}`, 'shown');
      taken.push(...r.inputs.map((i) => i.id));
    }
    for (const w of WARE_ROWS) if (w.level <= g.level('kilncraft') + 15) (good(w.id), taken.push(...w.clay.map((c) => c.id)));
    for (const s of g.vendorStock()) good(s.id);
    for (const r of RESOURCES) if (r.level <= g.level(r.skill) + 15 && !CROP[r.key]?.shade) (out.set(`res.${r.key}`, 'shown'), good(r.yields));
    for (const a of AIM_ROWS) if (a.level <= g.level(NODE_DEF[a.node].skill) + CATCH_AHEAD) good(a.id);
    CROFT_GOODS.forEach(good);
    for (const s of SKILLS) out.set(`skill.${s.id}`, 'shown');
    for (const id of taken) if (!out.has(`item.${id}`) && !shut.has(id)) out.set(`item.${id}`, takenDoor(id));
    return out;
  }
  for (const level of [1, 12, 30, 60]) {
    it(`are those of the tables at level ${level}, and what the goals name`, () => {
      const g = levels(field(), level);
      strip(g);
      g.p.equip = {} as typeof g.p.equip;
      const want = told(g);
      const k = known(g);
      const got = new Map([...k.entries.values()].filter((e) => e.kind !== 'list' && e.kind !== 'guide').map((e) => [e.id, e.door as string]));
      for (const h of openArticles(g)) want.set(h.id, 'yours'); // (a trade's article opens by its level)
      // (whatever is there beside them is named by a goal this player has been given)
      const more = [...got].filter(([id, d]) => want.get(id) !== d).map(([id]) => id);
      for (const id of more) expect(got.get(id), id).toBe('shown');
      expect(more.length, more.join(' ')).toBeLessThanOrEqual(6);
      for (const id of want.keys()) expect(got.has(id), id).toBe(true);
    });
  }

  it('know a strange good by name alone while only a recipe takes it, and any other door opens it', () => {
    const g = field();
    strip(g);
    const k = known(g);
    const named = [...k.entries.values()].filter((e) => e.door === 'named');
    expect(named.length).toBeGreaterThan(0);
    for (const e of named) {
      expect(hasRiddle(e.key) || GROUP_OF.get(e.key) === 'Seasons', e.id).toBe(true);
      expect(e.cats).toEqual([]);
      expect(k.listed).not.toContain(e);
      expect(ref(k, e.id)?.text).toBe(e.title);
    }
    const id = named[0].key;
    expect(known(g, [`item.${id}`]).entries.get(`item.${id}`)!.door).toBe('shown');
    addMat(g.p.inv, id, 1);
    expect(known(g).entries.get(`item.${id}`)!.door).toBe('shown');
    noteGot(g, id, 1);
    expect(known(g).entries.get(`item.${id}`)!.door).toBe('yours');
  });
  it('list the everyday goods', () => {
    const k = known(field());
    for (const id of ['hide', 'clay_red', 'ware_flask', 'crop_hearthroot', 'bait_rootmash', 'log_pine', 'food_minnow', ...CROFT_GOODS]) expect(k.entries.get(`item.${id}`)?.door, id).toBe('shown');
  });
  it('keep what was seen, and drop an id the game does not have', () => {
    const g = field();
    strip(g);
    const k = known(g, ['item.bar_star', 'item.nothing', 'beast.wolf', 'gear.none', 'res.none', 'x']);
    expect(k.entries.get('item.bar_star')?.door).toBe('shown');
    expect([...k.entries.keys()].filter((id) => /nothing|none|^beast|^x/.test(id))).toEqual([]);
  });
  it('open a beast, its land and its goods by a kill, never before', () => {
    const g = field();
    fell(g, MONSTER.wolf);
    const k = known(g);
    expect([...k.entries.values()].filter((e) => e.kind === 'beast').map((e) => e.id)).toEqual(['beast.wolf']);
    expect(pageOf(k, { mob: 'wolf' })).toBe('beast.wolf');
    expect(pageOf(k, { mob: 'bandit' })).toBeNull();
    expect(ref(k, 'beast.bandit')).toBeNull();
  });
});

describe('an old character', () => {
  const g = veteran();
  it('loses no article of today', () => {
    for (const game of [g, inRealm(g)]) {
      const k = known(game);
      for (const h of openArticles(game)) expect(k.entries.get(h.id)?.door, h.id).toBe('yours');
    }
  });
  it('has a title, a line under it and lists that are there on every page', () => {
    const k = known(g);
    for (const e of k.entries.values()) {
      expect(`${e.title}|${e.under}|${e.alias.map((a) => a.text).join('|')}`, e.id).not.toMatch(/undefined|NaN|\{|_/);
      for (const c of e.cats) expect(LIST_ORDER, e.id).toContain(c.split('#')[0]);
    }
    expect(new Set(k.listed).size).toBe(k.listed.length);
  });
  it('is told of no curio it has not had, and of a rare good only by what it can be made into', () => {
    const k = known(g);
    const taken = new Set(visibleRows(g).flatMap((r) => r.inputs.map((i) => i.id)));
    for (const id of Object.keys(MAT)) {
      const e = k.entries.get(`item.${id}`);
      if (!e || !isRare(id) || e.door === 'yours') continue;
      expect(GROUP_OF.get(id), id).not.toBe('Curios');
      expect(taken.has(id), id).toBe(true);
      expect(e.door, id).toBe(takenDoor(id));
    }
  });
  it('is answered in under 3 ms', () => {
    const ms: number[] = [];
    for (let i = 0; i < 60; i++) {
      const at = performance.now();
      known(g);
      ms.push(performance.now() - at);
    }
    expect(ms.sort((a, b) => a - b)[30]).toBeLessThan(3 * CI_SLACK);
  });
});

describe('what a level brings', () => {
  it('is one row for each trade that brought a page, and only shown ones', () => {
    const g = levels(field(), 12);
    strip(g);
    const news = levelNews(g, SKILLS.map((s) => [s.id, 12, 6] as const));
    expect(news.length).toBeGreaterThan(0);
    for (const n of news) {
      expect(n.name).toBeTruthy();
      expect(n.entries.length).toBeGreaterThan(0);
      for (const e of n.entries) expect(e.door).toBe('shown');
    }
  });
  it('adds up over several levels, and is not there twice', () => {
    const g = levels(field(), 1);
    strip(g);
    const before = new Set(known(g).listed.map((e) => e.id));
    g.p.xp.smithing = xpForLevel(12);
    const now = known(g).listed.filter((e) => !before.has(e.id)).map((e) => e.id);
    expect(now.length).toBeGreaterThan(0);
    expect(broughtBy(g, 'smithing', 12, 1).map((e) => e.id)).toEqual(now);
    expect(levelNews(g, [['cooking', 1, 1]])).toEqual([]);
  });
});

describe('small tools', () => {
  it('say the other number of a name', () => {
    expect(['Copper Bar', 'Snares', 'Berry', 'Mossy Wolf', 'Cutlass', 'Quarterstaff'].map(otherNumber)).toEqual(['copper bars', 'snare', 'berries', 'mossy wolves', 'cutlasses', 'quarterstaffs']);
  });
  it('give the numbers makeItem gives a piece', () => {
    const r = new RNG(7);
    for (const b of BASES) {
      for (const ilvl of [1, 17, 45, 80]) {
        for (const rarity of [0, 2, 4] as Rarity[]) {
          const it = makeItem(r, b.id, 1, ilvl, rarity);
          expect({ dmg: it.dmg, armor: it.armor, hp: it.hp }).toEqual(baseNumbers(b.id, ilvl, rarity));
        }
      }
    }
  });
});
