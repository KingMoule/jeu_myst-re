// Monster lore, the words (docs/design/monster-lore.md, ticket A5).
import { describe, expect, it } from 'vitest';
import { BEAST_LINES, BEAST_TAB, DROP_HINTS, HABITS } from '../src/data/beastlore';
import { MAT } from '../src/data/items';
import { MONSTER, MONSTERS, REALM2_MONSTERS } from '../src/data/monsters';
import { CLOSED_TALK } from '../src/data/realmclosed';
import { UNIQUES } from '../src/data/uniques';

/** Every good of the plan's §3.5, today's rows and release B's. */
const GOODS = (
  'essence herb_dawnpetal seed_hearthroot kite_pinion trap_quill hide weaver_silk log_pine log_oak ore_copper leather_barktan ' +
  'food_minnow snare_braided herb_mirewort fish_trout coil_skin fish_pike mote_bright trap_mirevole ore_iron bar_iron ' +
  'seed_moonbarley cinder herb_emberthistle trap_emberpelt crop_cinderpepper seed_cinderpepper ore_cobalt soot_scute ' +
  'leather_smoke food_pike pot_heal_3 bar_cobalt frost_shard herb_rimebell log_iron fish_glow ore_star bar_star trap_rimedown ' +
  'st_fieldstone fish_minnow'
).split(' ');
/** The nine of §3.3. */
const CARRIED = UNIQUES.filter((u) => u.campZone === undefined && !u.place && !u.quest);
/** Names written as one word, in the halves a player would hear in them. */
const HALVES: Record<string, string[]> = {
  herb_dawnpetal: ['dawn', 'petal'], seed_hearthroot: ['hearth', 'root'], herb_mirewort: ['mire', 'wort'], herb_emberthistle: ['ember', 'thistle'],
  herb_rimebell: ['rime', 'bell'], seed_moonbarley: ['moon', 'barley'], crop_cinderpepper: ['cinder', 'pepper'], seed_cinderpepper: ['cinder', 'pepper'],
  log_iron: ['iron', 'bark'], fish_glow: ['glow'], ore_star: ['star', 'metal'], bar_star: ['star', 'metal'], st_fieldstone: ['field', 'stone'],
  leather_barktan: ['bark'], leather_smoke: ['smoke', 'cured'], coil_skin: ['silt', 'coil'], soot_scute: ['soot', 'shell'], weaver_silk: ['moss', 'weave'],
  trap_quill: ['thistle'], trap_mirevole: ['mire', 'vole'], trap_emberpelt: ['smoulder', 'fox'], trap_rimedown: ['rime', 'owl'], u_mournspike: ['mourn', 'spike'],
  u_hearthstride: ['hearth', 'stride'], u_bramblecoat: ['bramble', 'coat'], u_cairnward: ['cairn', 'ward'], u_whisperwillow: ['whisper', 'willow'],
};
const opening = (s: string, n: number) => s.toLowerCase().replace(/[^a-z{} ]/g, '').split(' ').slice(0, n).join(' ');

describe('monster lore: the words (A5)', () => {
  it('every kind has a habits line of 40 to 110 letters; the realm kinds there or as their lore', () => {
    for (const m of MONSTERS) expect(HABITS[m.id], m.id).toBeDefined();
    for (const m of REALM2_MONSTERS) expect(HABITS[m.id] ?? m.lore, m.id).toBeDefined();
    for (const [id, s] of Object.entries(HABITS)) {
      expect(MONSTER[id], id).toBeDefined();
      expect(s.length, `${id}: ${s.length}`).toBeGreaterThanOrEqual(40);
      expect(s.length, `${id}: ${s.length}`).toBeLessThanOrEqual(110);
    }
  });

  it('every good and every carried unique has a hint of 20 to 90 letters without a word of its name', () => {
    expect(GOODS.length).toBe(42);
    expect(CARRIED.length).toBe(10);
    for (const m of Object.values(MONSTER)) for (const d of m.drops) if (!d.late) expect(GOODS, `${m.id}: ${d.id}`).toContain(d.id);
    const names = new Map<string, string>([...GOODS.map((id): [string, string] => [id, MAT[id].name]), ...CARRIED.map((u): [string, string] => [u.id, u.name])]);
    expect(Object.keys(DROP_HINTS).sort()).toEqual([...names.keys()].sort());
    for (const [id, name] of names) {
      const s = DROP_HINTS[id];
      expect(s.length, `${id}: ${s.length}`).toBeGreaterThanOrEqual(20);
      expect(s.length, `${id}: ${s.length}`).toBeLessThanOrEqual(90);
      const words = [...name.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3), ...(HALVES[id] ?? [])];
      for (const w of words) expect(s.toLowerCase().includes(w.replace(/s$/, '')), `${id} says "${w}"`).toBe(false);
    }
  });

  it('twelve lines for the adventurers: both slots, no count, no "ever"', () => {
    expect(BEAST_LINES.length).toBe(12);
    const item = GOODS.map((id) => MAT[id].name).sort((a, b) => b.length - a.length)[0];
    const mob = Object.values(MONSTER).map((m) => m.name).sort((a, b) => b.length - a.length)[0];
    for (const s of BEAST_LINES) {
      expect([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort(), s).toEqual(['item', 'mob']);
      expect(s, s).not.toMatch(/\d|\b(ever|first|second|third)\b|\ban? \{/i);
      expect(s.replace('{item}', item).replace('{mob}', mob).length, s).toBeLessThan(110);
      expect(CLOSED_TALK.test(s), s).toBe(false);
    }
  });

  it('no two begin alike, and nothing is said twice', () => {
    const habits = Object.values(HABITS);
    const hints = Object.values(DROP_HINTS);
    for (const [list, n] of [[habits, 2], [hints, 2], [BEAST_LINES, 1]] as const) {
      const seen = list.map((s) => opening(s, n));
      expect(seen.filter((s, i) => seen.indexOf(s) !== i)).toEqual([]);
    }
    const all = [...habits, ...hints, ...BEAST_LINES, ...Object.values(BEAST_TAB)];
    expect(new Set(all).size).toBe(all.length);
    for (const s of all) expect(s, s).not.toMatch(/!|—|\s{2}|^\s|\s$/);
  });
});
