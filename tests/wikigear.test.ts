// The page of a gear base (docs/design/wiki2.md §4.4): its pieces by tier, its named patterns, what they take and give.
import { describe, expect, it } from 'vitest';
import { BASES } from '../src/data/items';
import { craftedIlvl, PLAYER_RECIPES } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import type { Game } from '../src/game/game';
import { addMat } from '../src/game/inventory';
import { baseNumbers } from '../src/game/loot';
import { recipeState } from '../src/game/recipebook';
import { known } from '../src/game/wikiknown';
import { page } from '../src/game/wikipages';
import type { Page, Row, Section } from '../src/game/wikitypes';
import { CI_SLACK } from './fixtures/slack';
import { faultsOf, field, inRealm, levels, strangersIn, veteran } from './fixtures/wikifield';

const gear = (g: Game, base: string): Page => page(g, `gear.${base}`)!;
const part = (p: Page, id: string): Section | undefined => p.sections.find((s) => s.id === id);
const rows = (p: Page, id: string): Row[] => part(p, id)?.table?.rows ?? [];
const cell = (p: Page, id: string, rid: string, key: string) => {
  const t = part(p, id)!.table!;
  return t.rows.find((r) => r.id === rid)!.cells[t.cols.findIndex((c) => c.key === key)];
};
const fact = (p: Page, label: string) => p.facts.find((f) => f.label === label)?.value;
const strip = (g: Game): Game => (g.p.inv.fill(null), g.p.stash.fill(null), g);
const recipe = (id: string) => PLAYER_RECIPES.find((r) => r.id === id)!;

describe('every gear base', () => {
  const cases: [string, () => Game][] = [
    ['a new character', () => field()],
    ['a new character in the realm', () => inRealm(field())],
    ['one of level 45 with no record', () => strip(levels(field(), 45))],
    ['one of level 45 with 30 kills a kind', () => veteran()],
    ['the same in the realm', () => inRealm(veteran())],
  ];
  for (const [who, make] of cases) {
    it(`has a page without a fault and without a stranger's name (${who})`, () => {
      const g = make();
      const k = known(g);
      let n = 0;
      for (const e of k.entries.values()) {
        if (e.kind !== 'gear') continue;
        const p = page(g, e.id, k)!;
        n++;
        expect(faultsOf(k, p), e.id).toEqual([]);
        expect(strangersIn(g, k, p), e.id).toEqual([]);
        expect(part(p, 'quality'), e.id).toBeTruthy();
        expect(rows(p, 'metal').length + rows(p, 'named').length, e.id).toBeGreaterThan(0);
      }
      expect(n).toBe(BASES.length);
    });
  }
  it('stands without a record and without a market, as in a realm page that has just opened', () => {
    const g = inRealm(field());
    for (const f of ['spoils', 'felled', 'got', 'beasts', 'beastSeen', 'lore'] as const) delete (g.p as unknown as Record<string, unknown>)[f];
    g.s.market.history = {};
    g.s.market.orders = [];
    const k = known(g);
    for (const e of k.entries.values()) if (e.kind === 'gear') expect(faultsOf(k, page(g, e.id, k)!), e.id).toEqual([]);
  });
  it('is there for a known one alone', () => {
    const g = field();
    expect(page(g, 'gear.nothing')).toBeNull();
    expect(page(g, 'gear.smith_sword_1')).toBeNull();
  });
  it('is built in under 5 ms at level 45', () => {
    const g = veteran();
    const k = known(g);
    const ms = [...k.entries.values()].filter((e) => e.kind === 'gear').map((e) => {
      const at = performance.now();
      page(g, e.id, k);
      return performance.now() - at;
    });
    expect(ms.sort((a, b) => a - b)[ms.length >> 1]).toBeLessThan(5 * CI_SLACK);
  });
});

describe('a sword', () => {
  it('of a new character has its copper row, with what the bags and the Vault hold of what it takes', () => {
    const g = strip(field());
    addMat(g.p.inv, 'bar_copper', 3);
    addMat(g.p.stash, 'bar_copper', 4);
    const p = gear(g, 'sword');
    expect(cell(p, 'metal', 'smith_sword_1', 'piece')).toBe('Copper Sword');
    expect(cell(p, 'metal', 'smith_sword_1', 'takes')).toEqual({ chips: recipe('smith_sword_1').inputs.map((i) => ({ id: i.id, need: i.qty, have: 7, vault: 4 })) });
    expect(p.lead).toBe('**Sword** is a weapon, made at the [[list.making.forge|Forge]] from Smithing level 2.');
    expect(gear(levels(field(), 45), 'lth_gloves').lead).toMatch(/^\*\*Gloves\*\* are armour for the hands, made at /);
  });
  it('is a stub only while no sword is worn, in the bags or in the Vault', () => {
    const g = strip(field());
    const sword = g.p.equip.weapon!;
    expect(sword.base).toBe('sword');
    expect(gear(g, 'sword').stub).toBeUndefined();
    delete g.p.equip.weapon;
    expect(gear(g, 'sword').stub).toContain('Smithing level 2');
    for (const bag of [g.p.inv, g.p.stash]) {
      bag[0] = { kind: 'item', item: sword };
      expect(gear(g, 'sword').stub).toBeUndefined();
      bag[0] = null;
    }
  });
  it('says its slot, reach, speed and bench, and where to go on', () => {
    const p = gear(field(), 'sword');
    expect(fact(p, 'Slot')).toEqual({ id: 'list.gear.weapon', text: 'Weapon' });
    expect(fact(p, 'Reach')).toBe('1.3 tiles');
    expect(fact(p, 'Speed')).toBe('0.9 s');
    expect(fact(p, 'Made at')).toMatchObject({ id: 'list.making.forge' });
    expect(p.crumbs.map((r) => r.id)).toEqual(['home', 'list.gear.weapon']);
    expect(p.nav[0].rows[0].refs.map((r) => r.text)).toEqual(['Bow', 'Greataxe', 'Staff', 'Sword']);
    // (the bar is in the box of the trade, wikinav.ts, and so not said twice)
    expect(p.see.map((r) => r.id)).toEqual(['skill.smithing', 'list.making.forge']);
    expect(p.nav[1].rows[0].refs.map((r) => r.id)).toContain('item.bar_copper');
  });
  it('has the damage of a Common piece made at your level', () => {
    for (const level of [1, 20, 45]) {
      const g = levels(field(), level);
      const p = gear(g, 'sword');
      for (const r of rows(p, 'metal')) {
        const x = recipe(r.id!);
        const ilvl = craftedIlvl(x.outGear!.tier, Math.max(x.level, level));
        expect(cell(p, 'metal', x.id, 'ilvl'), x.id).toBe(ilvl);
        expect(cell(p, 'metal', x.id, 'dmg'), x.id).toBe(baseNumbers('sword', ilvl, 0).dmg);
      }
    }
  });
  it('rises by 5 item levels at most with 10 levels of the trade, and never past its tier', () => {
    const g = field();
    for (let level = 1; level <= 80; level++) {
      g.p.xp.smithing = xpForLevel(level);
      const before = gear(g, 'sword');
      g.p.xp.smithing = xpForLevel(level + 10);
      const after = gear(g, 'sword');
      for (const r of rows(before, 'metal')) {
        const was = cell(before, 'metal', r.id!, 'ilvl') as number;
        const now = cell(after, 'metal', r.id!, 'ilvl') as number;
        expect(now - was, `${r.id} at ${level}`).toBeGreaterThanOrEqual(0);
        expect(now - was, `${r.id} at ${level}`).toBeLessThanOrEqual(5);
        expect(now, r.id).toBeLessThanOrEqual(craftedIlvl(recipe(r.id!).outGear!.tier, 999));
      }
    }
  });
  it('keeps a named pattern apart, with its stat in words', () => {
    const p = gear(levels(field(), 45), 'sword');
    expect(rows(p, 'named').map((r) => r.id)).toContain('pat_rosesword');
    expect(rows(p, 'metal').map((r) => r.id)).not.toContain('pat_rosesword');
    expect(cell(p, 'named', 'pat_rosesword', 'does')).toMatch(/^[A-Z][A-Za-z ]+$/);
    expect(part(p, 'metal')!.table!.cols.map((c) => c.key)).not.toContain('does');
  });
});

describe('the rows of a base', () => {
  it('keep the tannages of leather gear by leather, and its patterns apart', () => {
    const p = gear(levels(field(), 45), 'lth_hood');
    expect(part(p, 'metal')!.title).toBe('By leather');
    expect(rows(p, 'metal').map((r) => r.id)).toEqual(['tan_hood_1', 'tan_hood_2', 'tan_hood_3', 'tan_hood_4']);
    const named = rows(p, 'named').map((r) => r.id);
    expect(named).toContain('pat_ruffhood');
    expect(named.filter((id) => !id?.startsWith('pat_'))).toEqual([]);
  });
  it('are its recipes in sight, and no hidden one', () => {
    for (const g of [field(), inRealm(field()), levels(field(), 30)]) {
      for (const b of BASES) {
        const p = gear(g, b.id);
        const at = [...rows(p, 'metal'), ...rows(p, 'named')].map((r) => r.id).sort();
        expect(at, b.id).toEqual(PLAYER_RECIPES.filter((r) => r.outGear?.base === b.id && recipeState(g, r) !== 'hidden').map((r) => r.id).sort());
      }
    }
  });
  it('have no table of named patterns for a base without one', () => {
    const g = levels(field(), 45);
    const bare = BASES.filter((b) => !rows(gear(g, b.id), 'named').length);
    for (const b of bare) expect(part(gear(g, b.id), 'named'), b.id).toBeUndefined();
    expect(part(gear(g, 'greaves'), 'metal')!.title).toBe('By metal');
  });
  it('are by wood for a bow, and armour has its slot as a chip and its own figure', () => {
    const g = field();
    expect(part(gear(g, 'bow'), 'metal')!.title).toBe('By wood');
    expect(fact(gear(g, 'helm'), 'Slot')).toEqual({ id: 'list.gear.armour', text: 'Head', chip: 'head' });
    expect(fact(gear(g, 'helm'), 'Reach')).toBeUndefined();
    expect(part(gear(g, 'helm'), 'metal')!.table!.cols.at(-1)!.key).toBe('armor');
    expect(part(gear(g, 'ring'), 'named')!.table!.cols.map((c) => c.key)).toContain('hp');
  });
});
