// The page of a trade (docs/design/wiki2.md §4.5): where you stand, what each level opens, what it feeds, your own works.
import { describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { MAX_LEVEL, SKILLS, xpForLevel, type SkillId } from '../src/data/skills';
import { COLS, EACH_LEVEL, OR_MORE } from '../src/data/wiki/site';
import { ENCHANT_OPS } from '../src/game/enchanting';
import { ABILITIES, type Game } from '../src/game/game';
import { recipeState } from '../src/game/recipebook';
import { noteGot } from '../src/game/spoils';
import { computeStats } from '../src/game/state';
import { outRef } from '../src/game/wikikit';
import { AIM_ROWS, CATCH_AHEAD, known, RESOURCE, visibleRows, WARE_ROWS } from '../src/game/wikiknown';
import { page } from '../src/game/wikipages';
import type { Page, Ref, Row, Section } from '../src/game/wikitypes';
import { PLAYER_RECIPES } from '../src/data/recipes';
import { CI_SLACK } from './fixtures/slack';
import { faultsOf, field, inRealm, levels, strangersIn, veteran } from './fixtures/wikifield';

const trade = (g: Game, s: SkillId): Page => page(g, `skill.${s}`)!;
const part = (p: Page, id: string): Section | undefined => p.sections.find((x) => x.id === id);
const rows = (p: Page, id: string): Row[] => part(p, id)?.table?.rows ?? [];
const fact = (p: Page, label: string) => p.facts.find((f) => f.label === label)?.value;
const strip = (g: Game): Game => (g.p.inv.fill(null), g.p.stash.fill(null), g);
const at = (level: number): Game => strip(levels(field(), level));
/** The level table without the reader's own rule. */
const opened = (p: Page): { level: number; refs: Ref[]; kind: string }[] =>
  rows(p, 'levels').filter((r) => r.id !== 'you').map((r) => ({ level: r.cells[0] as number, refs: r.cells[1] as Ref[], kind: r.cells[2] as string }));
const names = (p: Page): string[] => opened(p).flatMap((r) => r.refs.map((x) => x.text));

describe('every trade', () => {
  const cases: [string, () => Game][] = [
    ['a new character', () => field()],
    ['a new character in the realm', () => inRealm(field())],
    ['one of level 45 with no record', () => at(45)],
    ['one of level 45 with 30 kills a kind', () => veteran()],
    ['the same in the realm', () => inRealm(veteran())],
  ];
  for (const [who, make] of cases) {
    it(`has a page without a fault and without a stranger's name (${who})`, () => {
      const g = make();
      const k = known(g);
      for (const s of SKILLS) {
        const p = page(g, `skill.${s.id}`, k)!;
        expect(faultsOf(k, p), s.id).toEqual([]);
        expect(strangersIn(g, k, p), s.id).toEqual([]);
        expect(rows(p, 'levels').filter((r) => r.lit).length, s.id).toBe(1);
      }
    });
  }
  it('stands without a record and without a market, as in a realm page that has just opened', () => {
    const g = inRealm(field());
    for (const f of ['spoils', 'felled', 'got', 'beasts', 'beastSeen', 'lore'] as const) delete (g.p as unknown as Record<string, unknown>)[f];
    g.s.market.history = {};
    g.s.market.orders = [];
    const k = known(g);
    for (const s of SKILLS) expect(faultsOf(k, page(g, `skill.${s.id}`, k)!), s.id).toEqual([]);
  });
  it('is there for a known one alone', () => {
    const g = field();
    expect(page(g, 'skill.nothing')).toBeNull();
  });
  it('is built in under 5 ms at level 45', () => {
    const g = veteran();
    const k = known(g);
    const ms = SKILLS.map((s) => {
      const t = performance.now();
      page(g, `skill.${s.id}`, k);
      return performance.now() - t;
    });
    expect(ms.sort((a, b) => a - b)[ms.length >> 1]).toBeLessThan(5 * CI_SLACK);
  });
});

describe('Smithing at level 12', () => {
  const g = at(12);
  const p = trade(g, 'smithing');

  it('has every recipe in sight once, and none that is hidden', () => {
    const k = known(g);
    const key = (level: number, r: Ref) => `${level} ${r.id} ${r.row ?? ''}`;
    const there = opened(p).flatMap((o) => o.refs.map((r) => key(o.level, r)));
    const seen = PLAYER_RECIPES.filter((r) => r.skill === 'smithing' && recipeState(g, r) !== 'hidden').map((r) => key(r.level, outRef(k, r)!));
    expect(seen.length).toBeGreaterThan(10);
    expect([...there].sort()).toEqual([...seen].sort()); // (two ways to one good are two rows, told apart by what they take)
    expect(visibleRows(g).filter((r) => r.skill === 'smithing').length).toBe(seen.length);
  });
  it('has the rule between level 11 and level 12, and nothing past level 27', () => {
    const all = rows(p, 'levels');
    const you = all.findIndex((r) => r.id === 'you');
    expect(all[you].lit).toBe(true);
    expect(all[you].cells).toEqual([12, 'You are here: level 12', '', '']);
    expect(all[you - 1].cells[0]).toBeLessThanOrEqual(12);
    expect(all[you + 1].cells[0]).toBeGreaterThan(12);
    // what each row above asks still, and nothing behind
    const away = part(p, 'levels')!.table!.cols.findIndex((c) => c.title === COLS.away);
    expect(all.slice(0, you).every((r) => r.cells[away] === '')).toBe(true);
    for (const r of all.slice(you + 1)) expect(r.cells[away]).toBe(Math.ceil(xpForLevel(r.cells[0] as number) - g.p.xp.smithing));
    // the last three behind me are in sight
    expect(part(p, 'levels')!.table!.behind).toBe(all.filter((r, i) => i < you && (r.cells[0] as number) < 12).length - 3);
    const lv = opened(p).map((r) => r.level);
    expect(lv).toEqual([...lv].sort((a, b) => a - b));
    expect(Math.max(...lv)).toBeLessThanOrEqual(27);
    expect(new Set(opened(p).map((r) => `${r.level} ${r.kind}`)).size).toBe(opened(p).length);
    expect(part(p, 'levels')!.table!.note).toBe('Shown up to 15 levels past your own.');
  });
  it('says where the reader stands, in its infobox', () => {
    expect(p.lead).toBe('**Smithing** is worked at the Forge. You stand at level 12.');
    expect(fact(p, 'Your level')).toBe(12);
    expect(fact(p, 'XP to the next')).toBe(xpForLevel(13) - xpForLevel(12));
    expect(fact(p, 'Where')).toMatchObject({ id: 'list.making.forge' });
    const best = fact(p, 'Best you can make') as Ref;
    expect(opened(p).some((o) => o.level <= 12 && o.refs.some((r) => r.id === best.id && r.row === best.row))).toBe(true);
    expect(fact(p, 'Next page of notes')).toBe('3 more levels');
    expect(p.stub).toBeUndefined();
    expect(p.sections.map((s) => s.id).filter((id) => id === 'signs' || id === 'life')).toEqual(['signs']);
  });
  it('feeds the other trades with what it makes, the most goods first', () => {
    const fed = rows(p, 'feeds');
    expect(fed.length).toBeGreaterThan(0);
    expect(fed.map((r) => r.id)).not.toContain('smithing');
    for (const r of fed) {
      const goods = r.cells[1] as Ref[];
      expect(goods.length).toBeGreaterThan(0);
      expect(goods.length).toBeLessThanOrEqual(6);
      for (const x of goods) expect(names(p), x.id).toContain(x.text);
    }
  });
  it('leads on to its bench and to the trades it feeds', () => {
    const see = p.see.map((r) => r.id);
    expect(see).toContain('list.making.forge');
    expect(see).toContain(`skill.${rows(p, 'feeds')[0].id}`);
    expect(see.length).toBeLessThanOrEqual(6);
  });
  it('has all sixteen trades in its navbox', () => {
    expect(p.nav[0].rows.map((r) => r.label)).toEqual(['Gathering', '', 'Making']);
    expect(p.nav[0].rows.flatMap((r) => r.refs)).toHaveLength(16);
    expect(p.nav[0].rows[1].refs.map((r) => r.id)).toEqual(['skill.combat']);
  });
  it('sorts the navbox by the kind of a trade, recipes or none', () => {
    const [gathering, , making] = p.nav[0].rows.map((r) => r.refs.map((x) => x.id));
    expect(making).toEqual(expect.arrayContaining(['skill.enchanting', 'skill.kilncraft', 'skill.stonewright']));
    expect(gathering).toEqual(SKILLS.filter((s) => s.kind === 'gathering').map((s) => `skill.${s.id}`));
  });
});

describe('what every level gives', () => {
  it('is what a combat level adds', () => {
    const stats = (level: number) => computeStats({ ...field().p.xp, combat: xpForLevel(level) }, {});
    const hp = stats(2).maxHp - stats(1).maxHp;
    const dmg = stats(2).dmg - stats(1).dmg;
    expect(part(trade(field(), 'combat'), 'levels')!.text).toBe(EACH_LEVEL.combat(hp, dmg));
  });
  it('is one line for each thing', () => {
    expect(part(trade(field(), 'smithing'), 'levels')!.text!.split('\n')).toHaveLength(2);
  });
});

describe('the other sources of a level', () => {
  it('gives Combat its four techniques and no resource', () => {
    const p = trade(at(12), 'combat');
    expect(names(p)).toEqual(ABILITIES.map((a) => a.name));
    for (const r of opened(p)) expect(r.kind).toBe('Technique');
    expect(p.facts.map((f) => f.label)).not.toContain('Best you can work');
    expect(part(p, 'works')).toBeUndefined();
  });
  it('gives Enchanting its four works', () => {
    const p = trade(at(30), 'enchanting');
    expect(names(p)).toEqual(ENCHANT_OPS.map((o) => o.name));
    for (const r of opened(p)) expect(r.kind).toBe('At the runes');
  });
  it('gives Trapping room for a third snare, and Cultivation for a fourth plot', () => {
    expect(opened(trade(field(), 'trapping')).find((r) => r.kind === 'Room for more')).toMatchObject({ level: 10, refs: [{ id: '', text: '3 snares set at once' }] });
    expect(opened(trade(field(), 'cultivation')).find((r) => r.kind === 'Room for more')).toMatchObject({ level: 8, refs: [{ id: '', text: '4 plots on the Tilled Field' }] });
  });
  it('names the catches in reach', () => {
    let checked = 0;
    for (const s of ['mining', 'logging', 'fishing', 'herbalism'] as const) {
      const g = at(20);
      const p = trade(g, s);
      for (const a of AIM_ROWS) {
        if (RESOURCE[a.node].skill !== s || a.level > 20 + CATCH_AHEAD) continue;
        checked++;
        expect(opened(p).find((r) => r.level === a.level && r.kind === 'To work')?.refs.map((x) => x.id), a.id).toContain(`item.${a.id}`);
      }
    }
    expect(checked).toBeGreaterThan(5);
    expect(names(trade(at(20), 'mining'))).toContain('Copper Vein');
  });
  it('has the wares of the Kiln under Kilncraft', () => {
    const p = trade(at(20), 'kilncraft');
    expect(opened(p).flatMap((r) => r.refs.map((x) => x.id))).toContain('item.ware_crucible');
  });
});

describe('the Kiln, for Kilncraft', () => {
  it('is where it is worked, and leads on to its list', () => {
    const p = trade(at(20), 'kilncraft');
    expect(fact(p, 'Where')).toMatchObject({ id: 'list.making.kiln' });
    expect(p.see.map((r) => r.id)).toEqual(expect.arrayContaining(['list.res.stone', 'list.making.kiln']));
  });
  it('has the highest ware within your level as the best you can make', () => {
    for (const level of [1, 20]) {
      const p = trade(at(level), 'kilncraft');
      const best = fact(p, 'Best you can make') as Ref;
      const top = Math.max(...WARE_ROWS.filter((w) => w.level <= level).map((w) => w.level));
      expect(WARE_ROWS.find((w) => `item.${w.id}` === best.id)?.level, String(level)).toBe(top);
      expect(fact(p, 'Best you can work')).toBeUndefined();
    }
  });
});

describe('a new character', () => {
  it('has a stub that says how to begin, until there is XP', () => {
    const g = field();
    expect(trade(g, 'mining').stub).toContain('Click a vein');
    g.p.xp.mining = 1;
    expect(trade(g, 'mining').stub).toBeUndefined();
  });
  it('has a line where its works will be, in a trade with recipes alone', () => {
    const g = strip(field());
    delete g.p.got;
    expect(part(trade(g, 'smithing'), 'works')!.stub).toBeTruthy();
    expect(part(trade(g, 'mining'), 'works')).toBeUndefined();
  });
  it('has the best vein to work', () => {
    expect(fact(trade(field(), 'mining'), 'Best you can work')).toMatchObject({ id: 'res.rock_copper' });
    expect(fact(trade(field(), 'mining'), 'Where')).toBeUndefined();
  });
});

describe('the works of your hands', () => {
  it('lists what you have had of the trade, the most first', () => {
    const g = strip(field());
    delete g.p.got;
    noteGot(g, 'bar_copper', 3);
    noteGot(g, 'ore_copper', 50);
    expect(rows(trade(g, 'smithing'), 'works')).toEqual([{ id: 'bar_copper', cells: [{ id: 'item.bar_copper', text: MAT.bar_copper.name }, 3] }]);
    expect(rows(trade(g, 'mining'), 'works')[0].cells[1]).toBe(OR_MORE(50));
  });
});

describe('at the top', () => {
  it('has no XP to the next', () => {
    const p = trade(at(MAX_LEVEL), 'smithing');
    expect(fact(p, 'XP to the next')).toBeUndefined();
    expect(rows(p, 'levels').at(-1)!.id).toBeDefined();
    expect(fact(p, 'Your level')).toBe(MAX_LEVEL);
  });
});
