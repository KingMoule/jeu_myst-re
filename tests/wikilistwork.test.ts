// The lists of work (docs/design/wiki2.md §2.5): what a trade gathers, and what a station makes.
import { describe, expect, it } from 'vitest';
import { BANK_LOG, WARE } from '../src/data/kiln';
import { PACK } from '../src/data/leather';
import { PLAYER_RECIPES, type StationId } from '../src/data/recipes';
import { SAY, STATION_WHERE, STATION_WHERE_REALM } from '../src/data/wiki/site';
import type { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { packOf } from '../src/game/leatherwork';
import { AHEAD, recipesAt } from '../src/game/recipebook';
import { noteHarvest } from '../src/game/spoils';
import { craftSecs, workSecs } from '../src/game/wikikit';
import { known, RESOURCE, WARE_ROWS } from '../src/game/wikiknown';
import { listPage } from '../src/game/wikilists';
import type { Cell, ListPage, Row } from '../src/game/wikitypes';
import { FIXTURE_LISTS } from './fixtures/wikipages';
import { CI_SLACK } from './fixtures/slack';
import { asPage, faultsOf, field, inRealm, levels, strangersIn, veteran } from './fixtures/wikifield';

const STATIONS = Object.keys(STATION_WHERE) as StationId[];
const list = (g: Game, id: string): ListPage => listPage(g, `list.${id}`)!;
const rows = (g: Game, id: string): Row[] => list(g, id).table.rows;
const cell = (l: ListPage, r: Row, key: string): Cell => r.cells[l.table.cols.findIndex((c) => c.key === key)];
const tagged = (l: ListPage, tag: string): string[] => l.table.rows.filter((r) => r.tags?.includes(tag)).map((r) => r.id!);
const strip = (g: Game): Game => (g.p.inv.fill(null), g.p.stash.fill(null), g);
const fact = (l: ListPage, label: string) => l.facts.find((f) => f.label === label)?.value;
const mine = (g: Game) => known(g).lists.filter((e) => /^list\.(res|making)\./.test(e.id));
/** Every ware within reach has a row at the Kiln. */
const wares = (g: Game, st: StationId): string[] => (st === 'kiln' ? WARE_ROWS.filter((w) => w.level <= g.level('kilncraft') + AHEAD).map((w) => w.id) : []);

describe('every list of work', () => {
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
      const lists = mine(g);
      expect(lists.length).toBeGreaterThan(10);
      for (const e of lists) {
        const l = listPage(g, e.id, k)!;
        expect(faultsOf(k, asPage(l)), e.id).toEqual([]);
        expect(strangersIn(g, k, asPage(l)), e.id).toEqual([]);
        expect(l.table.rows.length, e.id).toBeGreaterThan(0);
        for (const c of l.chips) expect(c.n, `${e.id} ${c.id}`).toBe(tagged(l, c.id).length);
        for (const r of l.table.rows) for (const t of r.tags ?? []) expect(l.chips.map((c) => c.id), `${e.id} ${r.id}`).toContain(t);
      }
    });
  }
  it('stands without a record and without a market, as in a realm page that has just opened', () => {
    const g = inRealm(field());
    for (const f of ['spoils', 'felled', 'got', 'beasts', 'beastSeen', 'lore'] as const) delete (g.p as unknown as Record<string, unknown>)[f];
    g.s.market.history = {};
    g.s.market.orders = [];
    const k = known(g);
    for (const e of mine(g)) expect(faultsOf(k, asPage(listPage(g, e.id, k)!)), e.id).toEqual([]);
  });
  it('is there for a list with something in it alone', () => {
    const g = field();
    expect(listPage(g, 'list.making.nothing')).toBeNull();
    expect(listPage(g, 'list.res.nothing')).toBeNull();
    expect(listPage(g, 'res.tree_pine')).toBeNull();
  });
  it('is built in under 5 ms at level 45', () => {
    const g = veteran();
    const k = known(g);
    const ms = mine(g).map((e) => {
      const at = performance.now();
      listPage(g, e.id, k);
      return performance.now() - at;
    });
    expect(ms.sort((a, b) => a - b)[ms.length >> 1]).toBeLessThan(5 * CI_SLACK);
  });
});

describe('a station', () => {
  it('has the columns of the fixture, its trade and the way there', () => {
    const l = list(field(), 'making.forge');
    const shape = (p: ListPage) => p.table.cols.map((c) => [c.key, c.title, c.p ?? 1, !!c.num]);
    expect(shape(l)).toEqual(shape(FIXTURE_LISTS['list.making.forge']));
    expect(l.table).toMatchObject({ id: 'making.forge', sort: 'level', note: [SAY.makeNote, SAY.costNote, SAY.profitNote, SAY.gainNote] });
    expect(l.picture).toEqual({ kind: 'station', key: 'forge' });
    expect(l.crumbs.map((r) => r.id)).toEqual(['home']);
    expect(l.lead).toBe('**Forge** is where [[skill.smithing|Smithing]] is done. It stands in town.');
    expect(fact(l, 'Trade')).toMatchObject({ id: 'skill.smithing' });
    expect(l.facts.at(-1)!.value).toMatchObject({ act: 'way', arg: 'station:forge' });
  });
  it('lists the rows of the crafting window, by level', () => {
    for (const g of [field(), strip(levels(field(), 45)), inRealm(veteran())]) {
      for (const st of STATIONS) {
        const l = list(g, `making.${st}`);
        expect(l.table.rows.map((r) => r.id).sort(), st).toEqual([...recipesAt(g, st).map((r) => r.id), ...wares(g, st)].sort());
        const at = l.table.rows.map((r) => cell(l, r, 'level') as number);
        expect(at, st).toEqual([...at].sort((a, b) => a - b));
      }
    }
  });
  it('has no pack already worn', () => {
    const g = levels(field(), 45);
    const packs = () => rows(g, 'making.tannery').filter((r) => packOf(r.id)).map((r) => r.id);
    expect(packs()).toContain('tan_pack_1');
    while (g.p.inv.length < PACK.tan_pack_1.bags) g.p.inv.push(null);
    expect(packs()).not.toContain('tan_pack_1');
    expect(packs()).toContain('tan_pack_2');
  });
  it('tags what you have all the parts for, first among the chips', () => {
    const g = strip(field());
    let l = list(g, 'making.forge');
    expect(tagged(l, 'ready')).toEqual([]);
    expect(l.chips.map((c) => c.id)).not.toContain('ready');
    const bar = PLAYER_RECIPES.find((r) => r.station === 'forge' && r.outMat?.id === 'bar_copper' && r.level === 1)!;
    for (const i of bar.inputs) addMat(g.p.inv, i.id, i.qty);
    l = list(g, 'making.forge');
    const can = recipesAt(g, 'forge').filter((r) => r.level <= g.level(r.skill) && r.inputs.every((i) => bar.inputs.some((b) => b.id === i.id && b.qty >= i.qty))).map((r) => r.id);
    expect(tagged(l, 'ready')).toEqual(can);
    expect(can).toContain(bar.id);
    expect(l.chips[0]).toEqual({ id: 'ready', name: 'Ready', n: can.length });
  });
  it('puts its groups in the order of their lowest level', () => {
    const l = list(strip(levels(field(), 45)), 'making.forge');
    const groups = l.chips.map((c) => c.id);
    expect(groups.length).toBeGreaterThan(2);
    expect(groups).toEqual([...new Set(l.table.rows.map((r) => r.tags![0]))]);
  });
  it('gives no rate above your level, and the game’s own time below it', () => {
    const g = field();
    const l = list(g, 'making.forge');
    let open = 0, locked = 0;
    for (const r of recipesAt(g, 'forge')) {
      const row = l.table.rows.find((x) => x.id === r.id)!;
      if (r.level > g.level(r.skill)) locked++, expect(cell(l, row, 'rate'), r.id).toBeNull();
      else open++, expect(cell(l, row, 'rate'), r.id).toBe(Math.round((r.xp * 60) / craftSecs(g, r)));
      expect(cell(l, row, 'xp')).toBe(r.xp);
    }
    expect(open).toBeGreaterThan(0);
    expect(locked).toBeGreaterThan(0);
  });
  it('has the Kiln’s wares, of their clay and the logs that bank them, without a rate', () => {
    const g = field();
    const l = list(g, 'making.kiln');
    expect(l.table.rows.map((r) => r.id)).toContain('ware_flask');
    const flask = l.table.rows.find((r) => r.id === 'ware_flask')!;
    expect(cell(l, flask, 'makes')).toMatchObject({ id: 'item.ware_flask' });
    expect(cell(l, flask, 'takes')).toMatchObject({ chips: [{ id: 'clay_red', need: WARE.ware_flask.clay[0].qty }, { id: BANK_LOG, need: WARE.ware_flask.bank }] });
    expect(l.table.note).toContain(SAY.wareNote);
    expect(list(g, 'making.forge').table.note).not.toContain(SAY.wareNote);
    expect(cell(l, flask, 'rate')).toBeNull();
    expect(fact(l, 'Trade')).toMatchObject({ id: 'skill.kilncraft' });
  });
  it('stands where it does in each game', () => {
    for (const st of STATIONS) {
      expect(fact(list(field(), `making.${st}`), SAY.stands), st).toBe(STATION_WHERE[st]);
      expect(fact(list(inRealm(field()), `making.${st}`), SAY.stands), st).toBe(STATION_WHERE_REALM[st]);
    }
  });
});

describe('what can be made now', () => {
  it('is one list over all benches, the best rate first, each row leading to its bench', () => {
    const g = strip(field());
    addMat(g.p.inv, 'log_pine', 9);
    addMat(g.p.inv, 'ore_copper', 20);
    const l = list(g, 'ready');
    const ready = STATIONS.flatMap((st) => recipesAt(g, st)).filter((r) => l.table.rows.some((x) => x.id === r.id));
    expect(ready.length).toBe(l.table.rows.length);
    expect(ready.length).toBeGreaterThan(0);
    for (const r of ready) for (const i of r.inputs) expect(countMat(g.p.inv, i.id), r.id).toBeGreaterThanOrEqual(i.qty);
    for (const r of l.table.rows) expect(cell(l, r, 'where'), r.id).toMatchObject({ row: r.id });
    expect(new Set(ready.map((r) => r.station)).size).toBeGreaterThan(1);
    const rates = l.table.rows.map((r) => (cell(l, r, 'rate') as number | null) ?? 0);
    expect(rates).toEqual([...rates].sort((a, b) => b - a));
  });
  it('says so when nothing is, and shows what is closest', () => {
    const l = list(strip(field()), 'ready');
    expect(l.lead).toBe(SAY.readyNone);
    expect(l.table.rows.length).toBeGreaterThan(0);
    expect(l.table.rows.length).toBeLessThanOrEqual(10);
  });
  it('shows a high level what is worth its while, when all is lacking alike', () => {
    const l = list(strip(levels(field(), 45)), 'ready');
    for (const r of l.table.rows) expect(cell(l, r, 'level') as number, r.id).toBeGreaterThan(20);
  });
  it('tells how many one making gives, and two ways to one good apart', () => {
    const g = levels(field(), 45);
    for (const st of STATIONS) {
      if (!known(g).entries.has(`list.making.${st}`)) continue;
      const l = list(g, `making.${st}`);
      const names = l.table.rows.map((r) => (cell(l, r, 'makes') as { text: string }).text);
      expect(new Set(names).size, `${st}: ${names.filter((n, i) => names.indexOf(n) !== i)}`).toBe(names.length);
    }
    const many = PLAYER_RECIPES.find((r) => r.station === 'forge' && (r.outMat?.qty ?? 0) > 1)!;
    const l = list(g, 'making.forge');
    const row = l.table.rows.find((r) => r.id === many.id);
    if (row) expect((cell(l, row, 'makes') as { text: string }).text).toContain(`×${many.outMat!.qty}`);
  });
});

describe('what a trade gathers', () => {
  it('lists the known resources of the list, by level, each row its page', () => {
    const g = veteran();
    const k = known(g);
    for (const e of mine(g).filter((x) => x.id.startsWith('list.res.'))) {
      const l = listPage(g, e.id, k)!;
      expect(l.table.rows.map((r) => r.id).sort(), e.id).toEqual(k.listed.filter((x) => x.cats.includes(e.id)).map((x) => x.id).sort());
      const at = l.table.rows.map((r) => cell(l, r, 'level') as number);
      expect(at, e.id).toEqual([...at].sort((a, b) => a - b));
      expect(l.table).toMatchObject({ sort: 'level' });
      expect(l.picture.kind).toBe('none');
      expect(l.facts).toEqual([]);
    }
  });
  it('lets a new character fell the first trees only', () => {
    const l = list(field(), 'res.logging');
    const can = l.table.rows.filter((r) => cell(l, r, 'level') === 1).map((r) => r.id);
    expect(can.length).toBeGreaterThan(0);
    expect(l.table.rows.length).toBeGreaterThan(can.length);
    expect(tagged(l, 'can')).toEqual(can);
    expect(l.chips).toEqual([{ id: 'can', name: 'Can work', n: can.length }]);
  });
  it('gives the rate within your level, and says whose rate it is', () => {
    const g = field();
    const l = list(g, 'res.logging');
    for (const r of l.table.rows) {
      const res = RESOURCE[r.id!.slice(4)];
      expect(cell(l, r, 'rate'), r.id).toBe(res.level > 1 ? null : Math.round((res.xp * 60) / workSecs(g, res)!));
      expect(cell(l, r, 'gives'), r.id).toMatchObject({ id: `item.${res.yields}` });
    }
    expect(l.table.note).toBe(SAY.rateNote);
    expect(list(levels(field(), 120), 'res.logging').table.note).toBe(SAY.rateNote);
    // (no rate at all, no column of it: nothing to explain)
    expect(list(levels(field(), 120), 'res.cultivation').table.note).toBeUndefined();
  });
  it('counts what you have taken', () => {
    const g = field();
    const taken = () => {
      const l = list(g, 'res.logging');
      return cell(l, l.table.rows.find((r) => r.id === 'res.tree_pine')!, 'taken');
    };
    expect(taken()).toBe(0);
    noteHarvest(g, 'tree_pine', 3);
    g.p.lore = { n: { tree_pine: 3 }, dry: {}, found: [] };
    expect(taken()).toBe(3);
  });
  it('has no rate for what grows or fills by itself', () => {
    const g = levels(field(), 45);
    for (const id of ['res.cultivation', 'res.trapping']) {
      const l = list(g, id);
      for (const r of l.table.rows) expect(cell(l, r, 'rate'), r.id).toBeNull();
    }
  });
  it('holds crags and clays together', () => {
    const g = levels(field(), 45);
    const l = list(g, 'res.stone');
    const trades = new Set(l.table.rows.map((r) => RESOURCE[r.id!.slice(4)].skill));
    expect([...trades].sort()).toEqual(['kilncraft', 'stonewright']);
    for (const r of l.table.rows) expect(typeof cell(l, r, 'rate'), r.id).toBe('number');
  });
});

describe.each([['alone', (g: Game) => g], ['in a realm', inRealm]] as const)('wares among what can be made, %s', (_, world) => {
  const flask = WARE.ware_flask;
  const stocked = (level = 1) => {
    const g = world(strip(levels(field(), level)));
    for (const c of flask.clay) addMat(g.p.inv, c.id, c.qty * 2);
    addMat(g.p.inv, BANK_LOG, flask.bank * 2);
    return g;
  };
  it('has a batch when its clay and its logs are in the bags, with its time and no pace', () => {
    const g = stocked(), l = list(g, 'ready'), row = l.table.rows.find((r) => r.id === flask.id)!;
    expect(cell(l, row, 'enough')).toBe(2);
    expect(cell(l, row, 'time')).toBe(SAY.batch('4 min'));
    expect(cell(l, row, 'rate')).toBeNull();
    expect(cell(l, row, 'where')).toMatchObject({ id: 'list.making.kiln', row: flask.id });
    expect(l.table.note).toContain(SAY.bankNote);
    expect(faultsOf(known(g), asPage(l))).toEqual([]);
    expect(strangersIn(g, known(g), asPage(l))).toEqual([]);
  });
  it('has none out of reach, by level or by what the Vault holds', () => {
    const g = stocked();
    for (const r of rows(g, 'ready')) if (WARE[r.id!]) expect(WARE[r.id!].level).toBeLessThanOrEqual(g.level('kilncraft'));
    g.p.stash = g.p.inv.splice(0).concat(g.p.stash);
    g.p.inv = Array.from({ length: 40 }, () => null);
    const l = list(g, 'ready'), row = l.table.rows.find((r) => r.id === flask.id);
    if (row) expect(cell(l, row, 'enough')).toBeNull();
  });
  it('says the time of every craft', () => {
    const g = world(levels(field(), 45)), l = list(g, 'ready');
    for (const r of l.table.rows) expect(cell(l, r, 'time'), r.id).toBeTypeOf('string');
  });
});
