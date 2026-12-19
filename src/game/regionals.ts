// Realm 2.0's own kinds (docs/design/map2.md §2.12): each land's signature monster and its regional elite. Their data
// is REALM2_MONSTERS (data/monsters.ts), region-tagged and kept out of MONSTERS, so nothing in the solo game ever
// places them. Realm 2.0's chunk content (R1.3) spawns them through spawnRealm2 by `region` and `band`; until then the
// only caller is dev staging (an `npm run shot --eval` imports this module in the page).
import { ELITE_BASE } from '../data/elites';
import { MONSTER, REALM2_MONSTERS, type MonsterDef } from '../data/monsters';
import { initBehavior } from './behaviors';
import type { Game, Monster } from './game';

/** A regional elite's glow (its aura, and its 3D tint): copper, unlike the rolled elites' affix colours. */
export const REGIONAL_COLOR = '#e0a05a';

/** The Realm 2.0 kinds of a land (its map2 sketch letter), signature monster first. */
export const realm2Kinds = (region: string): MonsterDef[] => REALM2_MONSTERS.filter((d) => d.region === region);

/** The level a kind spawns at by default: a regional elite at its band's top, any other in the middle of its band. */
export function realm2Level(def: MonsterDef): number {
  const [lo, hi] = def.band ?? [1, 1];
  return def.regional ? hi : Math.round((lo + hi) / 2);
}

/**
 * Make a fresh spawn of a regional elite what it is: named (its title; its kind stays its def's name), a copper glow,
 * elite spoils and the elite announcement on its death (elites.ts onEliteDeath), with no rolled affixes: its own trick
 * (its behaviour) is its affix. Its health and blow come from its def, set for a land's band top +2 (map2 §2.12).
 */
export function makeRegional(m: Monster) {
  const r = m.def.regional;
  if (!r) return;
  m.name = r.title;
  m.xp = Math.round(m.xp * ELITE_BASE.xpMul);
  m.gold = Math.round(m.gold * ELITE_BASE.goldMul);
  m.elite = { mods: [], title: r.title, shield: 0, shieldTimer: 0, enraged: false, atkMul: 1, color: REGIONAL_COLOR };
}

/** Spawn the Realm 2.0 kind `id` at (x, y), at `level` (default: realm2Level). Throws for a solo kind. */
export function spawnRealm2(g: Game, id: string, x: number, y: number, level?: number): Monster {
  const def = MONSTER[id];
  if (!def || def.realm !== 'realm2') throw new Error(`not a Realm 2.0 kind: ${id}`);
  const m = g.spawnLoose(def, level ?? realm2Level(def), x, y);
  initBehavior(m);
  makeRegional(m);
  return m;
}
