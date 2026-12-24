/** What the staging page gives the Marchbook instead of a game: the fixture pages, Pell's real words, sixteen trades with a level each. */
import { SKILLS } from '../../src/data/skills';
import type { Entry } from '../../src/game/wikitypes';
import { FIXTURE_KNOWN, FIXTURE_LISTS, FIXTURES } from '../../tests/fixtures/wikipages';

const NOBODY = { entries: new Map<string, Entry>(), listed: [], lists: [] };
const LEVELS = [24, 19, 31, 8, 12, 15, 4, 27, 11, 6, 9, 1, 14, 3, 2, 5];

/** A page for every entry: those the fixtures only name get the bare minimum, so that nothing a list or a portal leads to is a dead end. */
export function fixtureSource(q: URLSearchParams): any {
  const none = q.has('none'), fresh = q.has('new');
  const some = ['beast.boar', 'land.1', 'skill.smithing'].map((id) => FIXTURES[id].entry);
  const known = none ? NOBODY : fresh ? { entries: new Map([...some, FIXTURE_LISTS['list.beasts'].entry].map((e) => [e.id, e])), listed: some, lists: [FIXTURE_LISTS['list.beasts'].entry] } : FIXTURE_KNOWN;
  return {
    reader: () => 'Aldwin',
    known: () => known,
    page: (id: string) => (known.entries.has(id) ? FIXTURES[id] ?? null : null),
    list: (id: string) => (known.entries.has(id) ? FIXTURE_LISTS[id] ?? null : null),
    words: () => import('../../src/data/wiki').then((m) => m.WORDS),
    trades: () => SKILLS.map((s, i) => ({ id: s.id, name: s.name, icon: s.icon, level: fresh || none ? 1 + (i % 3 ? 0 : 2) : LEVELS[i % LEVELS.length] })),
    newly: () => (none ? [] : fresh ? [{ id: 'beast.boar', what: 'signs' }] : [
      { id: 'beast.wolf', what: 'truth' }, { id: 'res.tree_pine', what: 'uses' }, { id: 'item.food_trout', what: 'source' }, { id: 'boss.wb_mossback', what: 'left' },
      { id: 'land.1', what: 'lives' }, { id: 'place.gw_lookout', what: 'place' }, { id: 'item.bar_copper', what: 'uses' }, { id: 'beast.boar', what: 'signs' },
    ]),
    brought: () => (none || fresh ? [] : [{ skill: 'smithing', level: 24, n: 3 }]),
    closest: () => (none ? [] : [{ id: 'beast.boar', title: 'Thornback Boar', what: 'Signs of it', left: 'up to 4 more kills', done: 0.2 }, { id: 'skill.smithing', title: 'Smithing', what: 'Tricks of the trade', left: '1 more level', done: 0.8 }]),
    fresh: (id: string) => new Set(id === 'beast.wolf' ? ['truth'] : []),
    read: () => {},
    act: (a: unknown) => console.info('act', JSON.stringify(a)),
    ferry: () => console.info('ferry'),
  };
}
