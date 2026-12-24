// The item book's words (src/data/book/): a player learns where a thing comes from by getting it, never from its text,
// which the market shows to all. Every source of every entry is read from its own `from` rows.
import { describe, expect, it } from 'vitest';
import { type From, ITEMS } from '../src/data/itembook';
import { MAT, NODE_DEF } from '../src/data/items';
import { PEATMAW } from '../src/data/keepingpool';
import { MONSTER, RIFT_BOSSES } from '../src/data/monsters';
import { ROOTGRUBBER } from '../src/data/places';
import { TRAP_TIERS } from '../src/data/trapping';
import { WORLD_BOSSES } from '../src/data/worldbosses';

const BEAST = new Map([...Object.values(MONSTER), PEATMAW, ROOTGRUBBER].map((m) => [m.id, m.name]));
const last = (name: string) => name.split(' ').pop()!;
/** "Copper" of Copper Ore, "Minnow" of Raw Minnow. */
const plain = (id: string) => MAT[id].name.replace(/^Raw /, '').replace(/ (Log|Ore)$/, '');

/** The names that would give a source away. */
function namesOf(f: From): string[] {
  if ('beast' in f) return [BEAST.get(f.beast)!, last(BEAST.get(f.beast)!)];
  if ('boss' in f) {
    if (f.boss === 'warden') return ['warden', 'Hollow Stair'];
    if (f.boss.startsWith('camp:')) return ['captain', 'camp', 'warlord'];
    const world = WORLD_BOSSES.filter((b) => b.id === f.boss).map((b) => b.name);
    const rift = RIFT_BOSSES.filter((b) => f.boss === 'rift' || f.boss === `rift:${b.name}`).map((b) => b.name);
    return [...(world.length ? world : rift.length ? rift : ['']), 'boss', 'colossus', 'rift'];
  }
  if ('shop' in f) return ['shop'];
  const at = 'find' in f ? f.find : f.node;
  const warren = TRAP_TIERS.find((t) => at === `warren_${t.critter}`);
  if (warren) return [warren.critter, warren.name];
  return NODE_DEF[at] ? [NODE_DEF[at].name, plain(NODE_DEF[at].yields)] : [plain(at)];
}
/** Texts still to be judged: a good leaves this list when its words change. */
const OPEN_CASE: ReadonlySet<string> = new Set(['fd_verdigris']);
const says = (text: string, name: string) => new RegExp(`\\b${name}(?:e?s|'s)?\\b`, 'i').test(text);

describe("the item book's words", () => {
  const found = ITEMS.filter((e) => e.from?.length);

  it('knows a name for every source', () => {
    expect(found.length).toBeGreaterThan(20);
    expect(found.flatMap((e) => e.from!.filter((f) => namesOf(f).some((n) => !n)).map(() => e.id))).toEqual([]);
    expect(says('Dug up by thistlehogs.', namesOf({ find: 'warren_thistlehog' })[0])).toBe(true);
  });

  it('never name what gives a thing', () => {
    const faults = found.filter((e) => !OPEN_CASE.has(e.id)).flatMap((e) => [...new Set(e.from!.flatMap(namesOf))].filter((n) => says(MAT[e.id].desc, n)).map((n) => `${e.id}: "${n}" in "${MAT[e.id].desc}"`));
    expect(faults).toEqual([]);
  });
});
