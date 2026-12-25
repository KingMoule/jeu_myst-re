// The Marchbook's door (docs/design/wiki2.md §3.1, §5, §6): the page starts without the book, asks for it once, and finds the page of
// a thing; what was shown keeps its page; the arrow of "Show me the way".
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { NODE_DEFS } from '../src/data/items';
import { PLAYER_RECIPES, RECIPE } from '../src/data/recipes';
import { TRAP_TIERS } from '../src/data/trapping';
import { xpForLevel } from '../src/data/skills';
import { addMat, removeMat } from '../src/game/inventory';
import { lookOf, lookOver, lookTarget } from '../src/game/look';
import { page } from '../src/game/wikipages';
import { known } from '../src/game/wikiknown';
import { doorOf, memory, openDoor, settled } from './fixtures/bookdoor';
import { field, levels, linksOf } from './fixtures/wikifield';

describe('the page without the book', () => {
  /** What a file brings into its bundle: every import and re-export but those of types alone, and none of `import()`. */
  const from = (file: string): string[] => {
    const src = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
    const said = [...src.matchAll(/^\s*(?:import|export)\s+(?!type\b)([^;'"]*?)\s*(?:from\s*)?['"](\.[^'"]+)['"]/gm)];
    return said
      .filter(([, names]) => !/^\{\s*type [^,}]*(?:,\s*type [^,}]*)*,?\s*\}$/.test(names))
      .flatMap(([, , to]) => {
        const at = join(dirname(file), to);
        return [at, `${at}.ts`, join(at, 'index.ts')].filter((p) => p.endsWith('.ts') && existsSync(p)).slice(0, 1);
      });
  };
  const reach = (start: string): Map<string, string> => {
    const seen = new Map([[start, '']]);
    for (const [file] of seen) for (const to of from(file)) if (!seen.has(to)) seen.set(to, file);
    return seen;
  };
  const HEAVY = /^src\/(?:ui\/wiki(?:\.ts|\/)|game\/wiki(?:known|kit|rows|pages|lists|beast|res|gear|good|trade|land|list\w+)\.ts|data\/wiki\/)/;
  const heavy = (start: string) => [...reach(join(process.cwd(), start))].map(([f, by]) => [relative(process.cwd(), f).replaceAll('\\', '/'), relative(process.cwd(), by).replaceAll('\\', '/')]).filter(([f]) => HEAVY.test(f));

  it('brings in nothing of the pages, their builders or their words', () => {
    expect(reach(join(process.cwd(), 'src/main.ts')).size).toBeGreaterThan(200);
    expect(heavy('src/main.ts')).toEqual([]);
    // (and the book does bring them, or the line above would say nothing)
    expect(heavy('src/ui/wiki.ts').length).toBeGreaterThan(20);
  });

  it('asks for the book once, and opens it where it was asked for last', async () => {
    const { door, window, n } = doorOf(field());
    expect([door.isOpen, n.fetched]).toEqual([false, 0]);
    door.open('list.beasts');
    door.open('list.trades');
    expect([door.isOpen, n.fetched]).toEqual([true, 1]);
    await settled();
    expect(window.sent).toEqual(['list.trades']);
    expect(door.isOpen).toBe(true);
    door.close();
    expect(door.isOpen).toBe(false);
  });

  it('does not open a book that was shut while on its way', async () => {
    const { door, window } = doorOf(field());
    door.open();
    door.close();
    await settled();
    expect(window.sent).toEqual([]);
  });

  it('says so when the book does not come, only to who asked for it, and asks again', async () => {
    const { door, window, n } = doorOf(field(), { fail: 2 });
    door.find({ mat: 'hide' });
    await settled();
    expect(n).toEqual({ fetched: 1, failed: 0 });
    door.open('list.beasts');
    await settled();
    expect(n).toEqual({ fetched: 2, failed: 1 });
    expect(door.isOpen).toBe(false);
    door.open('list.beasts');
    await settled();
    expect(window.sent).toEqual(['list.beasts']);
  });
});

describe('the page of a thing', () => {
  it('is not known before the book is here; then a page, its line, or none', async () => {
    const g = field();
    expect(doorOf(g).door.find({ skill: 'mining' })).toBeUndefined();
    const { door } = await openDoor(g);
    expect(door.find({ skill: 'mining' })).toEqual({ id: 'skill.mining' });
    expect(door.find({ id: 'skill.mining', row: 'you' })).toEqual({ id: 'skill.mining', row: 'you' });
    expect(door.find({ station: 'forge' })).toEqual({ id: 'list.making.forge' });
    expect([door.find({ mob: 'wolf' }), door.find({ id: 'beast.wolf' }), door.find({ mat: 'cur_sapbeetle' }), door.find({ place: 'gw_den' })]).toEqual([null, null, null, null]);
    const first = PLAYER_RECIPES.find((r) => r.outMat && r.level === 1 && r.skill === 'smithing')!;
    expect(door.find({ recipe: first.id })).toEqual({ id: `item.${first.outMat!.id}`, row: first.id });
    const gear = PLAYER_RECIPES.find((r) => r.outGear && r.level <= 5 && !r.patron)!;
    expect(door.find({ recipe: gear.id })).toEqual({ id: `gear.${gear.outGear!.base}`, row: gear.id });
    expect(RECIPE[first.id]).toBe(first);
  });

  it('opens at once when looked for, and the main page says so when there is none', async () => {
    const g = field();
    const { door, window } = await openDoor(g);
    door.seek({ mob: 'wolf' });
    g.p.beasts = { wolf: 1 };
    door.touch();
    door.seek({ mob: 'wolf' }); // (known a moment ago, but asked by hand: worked out anew)
    expect(window.sent).toEqual(['main missing', 'beast.wolf']);
  });

  it('stays when the thing is sold, for this character and not for another of the name', async () => {
    const store = memory();
    const rare = 'cur_sapbeetle';
    const g = field();
    addMat(g.p.inv, rare, 1);
    const a = await openDoor(g, store);
    expect(a.door.find({ mat: rare }, true)).toEqual({ id: `item.${rare}` });
    removeMat(g.p.inv, rare, 1);
    a.door.touch();
    expect(a.door.find({ mat: rare }, true)).toEqual({ id: `item.${rare}` });
    // (the browser is closed, and opened again)
    const b = await openDoor(g, store);
    expect(b.door.find({ mat: rare }, true)).toEqual({ id: `item.${rare}` });
    // a character of the same name who has done less than was noted
    g.p.xp.mining = xpForLevel(4);
    await openDoor(g, store);
    const other = await openDoor(field(), store);
    expect(other.door.find({ mat: rare }, true)).toBeNull();
  });
});

describe('"Show me the way"', () => {
  it('has something to look for on every page that offers it', () => {
    const g = levels(field(), 45);
    const k = known(g);
    let n = 0;
    for (const e of k.entries.values()) {
      if (e.kind === 'list') continue;
      for (const [, arg] of JSON.stringify(page(g, e.id, k)).matchAll(/"act":"way","arg":"([^"]*)"/g)) {
        n++;
        expect(lookOf(arg), `${e.id}: ${arg}`).not.toBeNull();
      }
    }
    expect(n).toBeGreaterThan(20);
    expect(linksOf).toBeDefined();
  });

  it('finds a node, a bank, a warren and a bench, and is over when one stands by it', () => {
    const g = field();
    const args = ['node:tree_pine', 'node:clay_red', `node:warren_${TRAP_TIERS[0].critter}`, 'station:forge'];
    for (const arg of args) {
      const look = lookOf(arg)!;
      const t = lookTarget(g, look)!;
      expect(t, arg).not.toBeNull();
      expect(t.dist, arg).toBeGreaterThan(0);
      g.p.x = t.x;
      g.p.y = t.y;
      expect(lookOver(g, look), arg).toBe(true);
    }
    expect([lookOf('node:nothing'), lookOf('station:nowhere'), lookOf('node:clay_none'), lookOf('node:warren_dragon'), lookOf('wolf')]).toEqual([null, null, null, null, null]);
    expect(NODE_DEFS.every((d) => lookOf(`node:${d.id}`))).toBe(true);
  });
});

vi.setConfig({ testTimeout: 30_000 });
