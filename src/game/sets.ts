import type { RNG } from '../core/rng';
import { AFFIXES, BASE, RARITY_COLORS, RARITY_NAMES, type Affix, type Item, type Slot, type StatId } from '../data/items';
import { POWERS, SET, SETS, SET_COLOR, UNIQUE, UNIQUES, UNIQUE_COLOR, type PowerId, type SetDef, type UniqueDef } from '../data/uniques';
import { dist } from '../core/util';
import { affixValue, makeItem, tierForIlvl } from './loot';
import type { Game, Monster } from './game';
import { refOf, type Actor } from './actor';

/**
 * Uniques and sets: creation, drop gating, set bonuses and special powers.
 * Pure-ish rules; Game calls the small hooks at the bottom.
 */

export type Powers = Partial<Record<PowerId, number>>;

export const isSpecial = (it: Item) => !!(it.uniqueId || it.setId);
export const itemColor = (it: Item) => (it.uniqueId ? UNIQUE_COLOR : it.setId ? SET_COLOR : RARITY_COLORS[it.rarity]);
export const itemRarityName = (it: Item) => (it.uniqueId ? 'Unique' : it.setId ? 'Set' : RARITY_NAMES[it.rarity]);

const tierFor = (base: string, ilvl: number) => {
  const s = BASE[base].slot;
  return s === 'ring' || s === 'amulet' ? 0 : tierForIlvl(ilvl);
};

function fixedAffixes(list: { stat: StatId; q: number }[], ilvl: number, mul = 1): Affix[] {
  return list.map(({ stat, q }) => {
    const def = AFFIXES.find((a) => a.stat === stat)!;
    return { stat, value: affixValue(def, ilvl, q) * mul };
  });
}

export function makeUnique(r: RNG, def: UniqueDef, ilvl: number): Item {
  const it = makeItem(r, def.base, tierFor(def.base, ilvl), ilvl, 4);
  it.affixes = fixedAffixes(def.affixes, ilvl, 1.1);
  it.name = def.name;
  it.uniqueId = def.id;
  return it;
}

export function makeSetPiece(r: RNG, set: SetDef, piece: number, ilvl: number): Item {
  const p = set.pieces[piece];
  const it = makeItem(r, p.base, tierFor(p.base, ilvl), ilvl, 3);
  it.affixes = fixedAffixes(p.affixes, ilvl);
  it.name = p.name;
  it.setId = set.id;
  return it;
}

export type SpecialSource = 'elite' | 'chest' | 'warden' | 'rift';
/** Per-roll odds of a unique / a set piece by source. Deliberately rare. */
export const SPECIAL_ODDS: Record<SpecialSource, { u: number; s: number }> = {
  elite: { u: 0.01, s: 0.025 },
  chest: { u: 0.008, s: 0.02 },
  warden: { u: 0.015, s: 0.035 },
  rift: { u: 0.05, s: 0.08 },
};

/** Maybe roll a unique or set piece; only items whose minimum item level is met can appear. */
export function rollSpecialDrop(r: RNG, ilvl: number, src: SpecialSource, magicFind = 0): Item | null {
  const odds = SPECIAL_ODDS[src];
  const mf = 1 + Math.min(150, magicFind) / 300;
  const x = r.next();
  if (x < odds.u * mf) {
    const pool = UNIQUES.filter((u) => u.minIlvl <= ilvl && u.campZone === undefined && !u.place && !u.quest && !u.regional);
    if (pool.length) return makeUnique(r, r.pick(pool), ilvl);
  } else if (x < (odds.u + odds.s) * mf) {
    const pool = SETS.filter((s) => s.minIlvl <= ilvl);
    if (pool.length) {
      const set = r.pick(pool);
      return makeSetPiece(r, set, r.int(0, set.pieces.length - 1), ilvl);
    }
  }
  return null;
}

// ---------------------------------------------------------------- sets
/** Equipped pieces per set id. */
/** Broken gear (durability 0, see repair.ts) gives nothing: no stats, no set count, no power. */
const broken = (it: Item) => it.dur !== undefined && it.dur <= 0;

export function setCounts(equip: Partial<Record<Slot, Item>>): Record<string, number> {
  const c: Record<string, number> = {};
  for (const it of Object.values(equip)) if (it?.setId && SET[it.setId] && !broken(it)) c[it.setId] = (c[it.setId] ?? 0) + 1;
  return c;
}

/** Add active set bonus stats into the affix totals (used by computeStats). */
export function applySetBonuses(add: Record<StatId, number>, equip: Partial<Record<Slot, Item>>) {
  for (const [id, n] of Object.entries(setCounts(equip)))
    for (const b of SET[id].bonuses) if (n >= b.n) for (const [k, v] of Object.entries(b.stats)) add[k as StatId] += v!;
}

/** Special powers granted by equipped uniques and full sets. */
export function computePowers(equip: Partial<Record<Slot, Item>>): Powers {
  const p: Powers = {};
  const give = (id: PowerId, v: number) => (p[id] = (p[id] ?? 0) + v);
  for (const it of Object.values(equip)) {
    const u = it?.uniqueId && !broken(it) ? UNIQUE[it.uniqueId] : undefined;
    if (u) give(u.power, u.value);
  }
  for (const [id, n] of Object.entries(setCounts(equip))) for (const b of SET[id].bonuses) if (n >= b.n && b.power) give(b.power.id, b.power.value);
  return p;
}

export const powerText = (id: PowerId, v: number) => POWERS[id].text.replace('{v}', String(v));

// ---------------------------------------------------------------- combat & gathering hooks (player)
interface PowerRuntime {
  hits: number;
  hasteUntil: number;
  busy: boolean;
}
const runtimes = new WeakMap<Actor, PowerRuntime>();
function rt(g: Game): PowerRuntime {
  let s = runtimes.get(g.actor);
  if (!s) runtimes.set(g.actor, (s = { hits: 0, hasteUntil: 0, busy: false }));
  return s;
}
const pw = (g: Game, id: PowerId) => g.stats.powers?.[id] ?? 0;

/** Outgoing damage multiplier against this monster. */
export function powerDamageMul(g: Game, m: Monster): number {
  const ex = pw(g, 'executioner');
  return ex && m.hp < m.maxHp * 0.3 ? 1 + ex / 100 : 1;
}

/** After the player lands a hit (not from a power). */
export function powerOnHit(g: Game, m: Monster, amount: number) {
  const s = rt(g);
  if (s.busy) return;
  s.busy = true;
  try {
    const nova = pw(g, 'nova');
    if (nova && ++s.hits % 5 === 0) {
      g.addFx('sweep', m.x, m.y);
      for (const o of g.monsters) if (!o.dead && dist(m.x, m.y, o.x, o.y) < 2.4) g.hitMonster(o, g.stats.dmg * (nova / 100), refOf(g));
    }
    const echo = pw(g, 'echoStrike');
    if (echo && !m.dead && g.r.chance(echo / 100)) g.hitMonster(m, amount * 0.5, refOf(g));
  } finally {
    s.busy = false;
  }
}

/** Player was credited with a kill. */
export function powerOnKill(g: Game, m: Monster) {
  const mend = pw(g, 'killMend');
  if (mend) g.healPlayer((g.stats.maxHp * mend) / 100, false);
  const haste = pw(g, 'killHaste');
  if (haste) rt(g).hasteUntil = g.now + 4;
  const shower = pw(g, 'goldShower');
  if (shower && g.r.chance(shower / 100)) {
    const gold = Math.round(m.gold * 3 * (1 + g.stats.goldFind / 100)) + 1;
    g.dropLoot(m.x, m.y, null, gold);
    g.float(m.x, m.y - 1.2, 'Gold spills!', '#ffd700');
  }
}

/** Incoming damage multiplier. */
export function powerDamageTakenMul(g: Game): number {
  const ls = pw(g, 'lastStand');
  return ls && g.p.hp < g.stats.maxHp * 0.35 ? 1 - ls / 100 : 1;
}

/** A monster hit the player in melee for `dmg` (pre-armor). */
export function powerOnHurt(g: Game, m: Monster, dmg: number) {
  const th = pw(g, 'thorns');
  if (!th || m.def.ranged || m.dead) return;
  const s = rt(g);
  if (s.busy) return;
  s.busy = true;
  try {
    g.hitMonster(m, (dmg * th) / 100, refOf(g));
  } finally {
    s.busy = false;
  }
}

/** Extra units from one gathering action. */
export function powerHarvestBonus(g: Game): number {
  const e = pw(g, 'harvestEcho');
  return e && g.r.chance(e / 100) ? 1 : 0;
}

/** Movement speed multiplier. */
export function powerMoveMul(g: Game): number {
  const h = pw(g, 'killHaste');
  return h && rt(g).hasteUntil > g.now ? 1 + h / 100 : 1;
}

// ---------------------------------------------------------------- tooltip
export interface SetTipPiece {
  name: string;
  state: 'equipped' | 'owned' | 'missing';
}
/** Pieces of the item's set with their status, plus bonus lines (active or not). */
export function setTip(it: Item, equip: Partial<Record<Slot, Item>>, owned: Item[]): { name: string; pieces: SetTipPiece[]; bonuses: { n: number; active: boolean; lines: string[] }[] } | null {
  const set = it.setId ? SET[it.setId] : undefined;
  if (!set) return null;
  const n = setCounts(equip)[set.id] ?? 0;
  const pieces = set.pieces.map((p) => {
    const match = (x?: Item) => !!x && x.setId === set.id && x.base === p.base;
    const state: SetTipPiece['state'] = match(equip[BASE[p.base].slot]) ? 'equipped' : owned.some(match) ? 'owned' : 'missing';
    return { name: p.name, state };
  });
  const bonuses = set.bonuses.map((b) => {
    const lines = Object.entries(b.stats).map(([k, v]) => (AFFIXES.find((a) => a.stat === k)?.name ?? k).replace('{v}', String(v)));
    if (b.power) lines.push(powerText(b.power.id, b.power.value));
    return { n: b.n, active: n >= b.n, lines };
  });
  return { name: set.name, pieces, bonuses };
}

export function uniqueTip(it: Item): { power: string; lore: string } | null {
  const u = it.uniqueId ? UNIQUE[it.uniqueId] : undefined;
  return u ? { power: powerText(u.power, u.value), lore: u.lore } : null;
}

export const setLore = (it: Item) => (it.setId ? SET[it.setId]?.lore ?? '' : '');
