// The page of a land and of a place (docs/design/wiki2.md §4.6): what was met, gathered and found there, by the record alone.
import { describe, expect, it } from 'vitest';
import { MONSTER, ZONES } from '../src/data/monsters';
import { PLACE_LORE, PLACES, placeZone } from '../src/data/places';
import { mine } from '../src/game/actor';
import type { Game } from '../src/game/game';
import { ensurePlaces } from '../src/game/places';
import { article } from '../src/game/wiki';
import { known } from '../src/game/wikiknown';
import { page } from '../src/game/wikipages';
import type { Page, Ref, Row, Section } from '../src/game/wikitypes';
import { CI_SLACK } from './fixtures/slack';
import { faultsOf, field, inRealm, levels, linksOf, strangersIn, textOf, veteran } from './fixtures/wikifield';

const part = (p: Page, id: string): Section | undefined => p.sections.find((s) => s.id === id);
const rows = (p: Page, id: string): Row[] => part(p, id)?.table?.rows ?? [];
const fact = (p: Page, label: string) => p.facts.find((f) => f.label === label)?.value;
const strip = (g: Game): Game => (g.p.inv.fill(null), g.p.stash.fill(null), g);
const find = (g: Game, ...ids: string[]): Game => (ensurePlaces(mine(g)).found.push(...ids), g);
/** Its own family: the first box (the second is wikinav.ts's). */
const names = (p: Page): string[] => p.nav.slice(0, 1).flatMap((n) => n.rows.flatMap((r) => r.refs.map((x) => x.id)));
const isHere = (kind: string) => kind === 'land' || kind === 'place';
const allPlaces = PLACES.map((p) => p.id).filter((id) => PLACE_LORE[id]);

describe('every land and place', () => {
  const cases: [string, () => Game, boolean][] = [
    ['a new character', () => field(), false],
    ['a new character in the realm', () => inRealm(field()), false],
    ['one of level 45 with no record', () => strip(levels(field(), 45)), false],
    ['one of level 45 with 30 kills a kind', () => find(veteran(), ...allPlaces), true],
    ['the same in the realm', () => inRealm(find(veteran(), ...allPlaces)), true],
  ];
  for (const [who, make, some] of cases) {
    it(`has a page without a fault and without a stranger's name (${who})`, () => {
      const g = make();
      const k = known(g);
      const seen = new Set<string>();
      for (const e of k.entries.values()) {
        if (!isHere(e.kind)) continue;
        const p = page(g, e.id, k)!;
        seen.add(e.kind);
        expect(faultsOf(k, p), e.id).toEqual([]);
        expect(strangersIn(g, k, p), e.id).toEqual([]);
      }
      expect([...seen].sort()).toEqual(some ? ['land', 'place'] : []);
    });
  }
  it('stands without a record and without a market, as in a realm page that has just opened', () => {
    const g = inRealm(find(field(), 'gw_lookout'));
    for (const f of ['spoils', 'felled', 'got', 'beasts', 'beastSeen', 'lore'] as const) delete (g.p as unknown as Record<string, unknown>)[f];
    g.s.market.history = {};
    g.s.market.orders = [];
    const k = known(g);
    for (const e of k.entries.values()) if (isHere(e.kind)) expect(faultsOf(k, page(g, e.id, k)!), e.id).toEqual([]);
    expect(page(g, 'land.1', k)).not.toBeNull();
  });
  it('is there for a known one alone', () => {
    const g = find(field(), 'gw_lookout');
    for (const id of ['land.0', 'land.2', 'land.99', 'place.gw_cairn', 'place.nothing', 'list.lands']) expect(page(g, id), id).toBeNull();
  });
  it('is built in under 5 ms at level 45', () => {
    const g = find(veteran(), ...allPlaces);
    const k = known(g);
    const ms = [...k.entries.values()].filter((e) => isHere(e.kind)).map((e) => {
      const at = performance.now();
      page(g, e.id, k);
      return performance.now() - at;
    });
    expect(ms.sort((a, b) => a - b)[ms.length >> 1]).toBeLessThan(5 * CI_SLACK);
  });
});

describe('a land', () => {
  const opened = (): Game => {
    const g = find(field(), 'gw_lookout');
    g.p.beasts = { wolf: 15, boar: 1 };
    g.p.felled = { gw_den: [1, 0], wolf: [11, 0], boar: [1, 0] };
    g.p.lore = { n: { tree_pine: 44 }, dry: {}, found: [] };
    return g;
  };

  it('is not there for a new character', () => {
    expect(page(field(), 'land.1')).toBeNull();
  });
  it('lists exactly the pages the record opened there, each once', () => {
    const g = opened();
    const p = page(g, 'land.1')!;
    const linked = article(g, 'land.1')!.notes.flatMap((n) => n.lines.map((l) => l.link!));
    const there = p.sections.flatMap((s) => (s.table?.rows ?? []).map((r) => r.id!));
    expect([...there].sort()).toEqual([...linked].sort());
    expect(new Set(there).size).toBe(there.length);
    expect(there.sort()).toEqual(['beast.boar', 'beast.wolf', 'boss.gw_den', 'place.gw_lookout', 'res.tree_pine']);
    expect(p.sections.map((s) => s.id).slice(0, 3)).toEqual(['creatures', 'grows', 'places']);
    expect(fact(p, 'Pages open')).toBe(5);
    expect(fact(p, 'Levels')).toBe(`${ZONES[1].minLevel} to ${ZONES[1].maxLevel}`);
    expect(p.lead).toContain('**The Greenwood**');
    expect(p.desc).toBe(ZONES[1].desc);
    expect(p.crumbs.map((r) => r.id)).toEqual(['home', 'list.lands']);
    expect(p.see).toEqual([]);
  });
  it('has no beast of its own that was not felled', () => {
    const g = opened();
    const k = known(g);
    const p = page(g, 'land.1', k)!;
    expect(textOf(p)).not.toContain(MONSTER.bandit.name);
    expect(linksOf(p).map((r) => r.id)).not.toContain('beast.bandit');
  });
  it('leaves out a resource that is only shown', () => {
    const g = opened();
    expect(known(g).entries.get('res.rock_copper')?.door).toBe('shown');
    expect(rows(page(g, 'land.1')!, 'grows').map((r) => r.id)).toEqual(['res.tree_pine']);
  });
  it('gives what each row knows: a dash for a level not noted, the lowest first', () => {
    const g = opened();
    const t = part(page(g, 'land.1')!, 'creatures')!.table!;
    const of = (id: string) => t.rows.find((r) => r.id === id)!.cells;
    expect(of('beast.wolf')[1]).toEqual(expect.any(Number));
    expect(of('beast.wolf')[3]).toBe(11);
    expect(of('beast.boar')[1]).toBeNull();
    expect(of('boss.gw_den').slice(1)).toEqual([null, '', 1]);
    expect(t.rows[0].id).toBe('beast.wolf');
    const pine = rows(page(g, 'land.1')!, 'grows')[0].cells;
    expect((pine[1] as Ref).id).toBe('skill.logging');
    expect([pine[2], pine[4]]).toEqual([1, 44]);
  });
  it('has Pell only from the step that opens it, and names the lands you know in its navbox', () => {
    const g = opened();
    let p = page(g, 'land.1')!;
    expect(p.sections.filter((s) => s.words).map((s) => s.words)).toEqual(['signs']);
    expect(p.nav.map((n) => n.title)).toEqual(['The Greenwood']);
    // (a sixth page of the Greenwood, and one of the Mirefen)
    Object.assign(g.p.beasts!, { bandit: 1, toad: 1 });
    p = page(g, 'land.1')!;
    expect(p.sections.filter((s) => s.words).map((s) => s.words)).toEqual(['signs', 'life']);
    expect(names(p)).toEqual(['land.1', 'land.2']);
  });
});

describe('a place', () => {
  it('has its text, its land, and only found places in the navbox', () => {
    const far = allPlaces.find((id) => placeZone(PLACES.find((p) => p.id === id)) === 2)!;
    const g = find(field(), 'gw_lookout', 'gw_cairn', far);
    const p = page(g, 'place.gw_lookout')!;
    expect(p.desc).toBe(PLACE_LORE.gw_lookout);
    expect(fact(p, 'Land')).toEqual({ id: 'land.1', text: 'The Greenwood' });
    expect(p.lead).toContain('[[land.1|the Greenwood]]');
    expect(p.sections).toEqual([]);
    expect(p.facts).toHaveLength(1);
    expect(p.nav[0].title).toBe('Places of the Greenwood');
    expect(names(p)).toEqual(['place.gw_lookout', 'place.gw_cairn']);
    expect(p.see.map((r) => r.id)).toEqual(['land.1']);
    expect(p.crumbs.map((r) => r.id)).toEqual(['home', 'list.places']);
  });
  it('alone in its land has no navbox', () => {
    expect(page(find(field(), 'gw_lookout'), 'place.gw_lookout')!.nav.some((n) => n.title.startsWith('Places of'))).toBe(false);
  });
});
