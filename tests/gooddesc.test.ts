// A player learns where a thing comes from by getting it, never from its text (matTip and specialTip show these words on
// the market too, for things never had). Read from the loot rows, so a new row or a new good is held to it as well.
import { describe, expect, it } from 'vitest';
import { NODE_AIMS } from '../src/data/aims';
import { MAT, MATERIALS, NODE_DEF } from '../src/data/items';
import { PEATMAW } from '../src/data/keepingpool';
import { ALL_LORES } from '../src/data/lore';
import { MONSTERS, RIFT_BOSSES, ZONES } from '../src/data/monsters';
import { PLACE, PLACES, ROOTGRUBBER } from '../src/data/places';
import { SEASONS } from '../src/data/seasons';
import { BOSS_HORN, ELITE_FANG } from '../src/data/talismans';
import { TRAP_TIERS } from '../src/data/trapping';
import { SETS, UNIQUES } from '../src/data/uniques';
import { WB_TROPHY, WORLD_BOSSES } from '../src/data/worldbosses';

const BEASTS = [...MONSTERS, PEATMAW, ROOTGRUBBER];
const BOSSES = [...WORLD_BOSSES, ...RIFT_BOSSES];

/** The name as a whole ("Grey Wolf") and its last word ("wolf"), one or many. */
const calls = (name: string) => [name, name.split(' ').pop()!];
const says = (text: string, word: string) =>
  new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:e?s|'s)?\\b`, 'i').test(text);
/** The words of `banned` that the text says. */
const told = (text: string, banned: string[]) => [...new Set(banned)].filter((w) => says(text, w));

/** Every good that some creature or boss gives, with the names that give it. */
const givers = new Map<string, string[]>();
const give = (id: string, names: string[]) => givers.set(id, [...(givers.get(id) ?? []), ...names]);
for (const m of BEASTS) for (const d of m.drops) give(d.id, calls(m.name));
give(ELITE_FANG, ['elite', 'champion', ...BEASTS.flatMap((m) => calls(m.name))]);
give(BOSS_HORN, ['boss', 'tyrant', ...BOSSES.map((b) => b.name)]);
give(WB_TROPHY, ['boss', 'colossus', ...WORLD_BOSSES.map((b) => b.name)]);
give('rift_ember', ['rift', 'boss', ...RIFT_BOSSES.map((b) => b.name)]);
give('warden_shard', ['warden', 'Hollow Stair']);
for (const t of TRAP_TIERS) {
  give(t.good, [t.critter, t.name]);
  give(t.rareGood, [t.critter, t.rareCritter, t.name]);
}

describe('the text of a thing never says where it comes from', () => {
  it('reads the loot rows', () => {
    expect(givers.get('kite_pinion')).toContain('Bramblekite');
    expect(told('A stiff flight feather from a Bramblekite.', givers.get('kite_pinion')!)).toEqual(['Bramblekite']);
    expect(told('Torn off grey wolves? No: off one Grey Wolf.', calls('Grey Wolf'))).toEqual(['Grey Wolf', 'Wolf']);
    expect(givers.size).toBeGreaterThan(15);
  });

  it('goods: no creature or boss that gives them', () => {
    const faults = [...givers].flatMap(([id, names]) => told(MAT[id]?.desc ?? '', names).map((w) => `${id}: "${w}" in "${MAT[id].desc}"`));
    expect(faults).toEqual([]);
  });

  it('curios, second yields and season goods: not the kind that holds them, nor its plain good', () => {
    const faults: string[] = [];
    const check = (id: string, banned: string[]) => faults.push(...told(MAT[id].desc, banned).map((w) => `${id}: "${w}"`));
    const plain = (node: string) => {
      const n = NODE_DEF[node];
      return n ? [n.name, n.name.split(' ')[0], MAT[n.yields].name] : [];
    };
    for (const l of ALL_LORES) check(l.curio, [l.from.replace(/^(an?|the) /, ''), l.name.replace(/ lore$/, ''), ...plain(l.node)]);
    for (const a of NODE_AIMS) if (MAT[a.id]) check(a.id, plain(a.node));
    for (const s of SEASONS) check(s.mat, [s.name.replace(/^The /, '')]);
    expect(faults).toEqual([]);
  });

  it('no good names a land', () => {
    const lands = ZONES.filter((z) => z.id > 0).map((z) => z.name.replace(/^The /, ''));
    expect(MATERIALS.flatMap((m) => told(m.desc, lands).map((w) => `${m.id}: "${w}"`))).toEqual([]);
  });

  it('uniques and sets: no creature, boss, land or landmark', () => {
    const banned = [
      ...BEASTS.map((m) => m.name), ...BOSSES.map((b) => b.name), ...ZONES.filter((z) => z.id > 0).map((z) => z.name.replace(/^The /, '')),
      ...PLACES.map((p) => p.name.replace(/^The /, '')),
    ];
    const faults = [...UNIQUES, ...SETS].flatMap((u) => told(u.lore, banned).map((w) => `${u.id}: "${w}"`));
    for (const u of UNIQUES) if (u.place) faults.push(...told(u.lore, calls(PLACE[u.place].name)).map((w) => `${u.id}: "${w}"`));
    expect(faults).toEqual([]);
  });
});
