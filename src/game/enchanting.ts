import { keepsName } from './bookgear';
import type { RNG } from '../core/rng';
import { AFFIXES, BASE, MAT, RARITY_AFFIXES, RARITY_NAMES, type Affix, type AffixDef, type InvEntry, type Item, type Rarity } from '../data/items';
import { levelForXp } from '../data/skills';
import { affixValue, itemName } from './loot';
import type { Game } from './game';
import type { AgentState } from './state';
import { refOf } from './actor';

/**
 * Enchanting: break gear down into motes at the Runestone Circle, then spend motes
 * (and rift embers for the strongest work) to re-shape the affixes of other gear.
 * Pure rules live here; the Game/Sim only call in.
 */

export const MOTES = ['mote_faint', 'mote_bright', 'mote_radiant'] as const;

export type EnchantOp = 'temper' | 'reforge' | 'inscribe' | 'ascend';
export interface EnchantOpDef {
  id: EnchantOp;
  name: string;
  level: number;
  desc: string;
}
export const ENCHANT_OPS: EnchantOpDef[] = [
  { id: 'temper', name: 'Temper', level: 1, desc: 'Re-roll the strength of one affix.' },
  { id: 'reforge', name: 'Reforge', level: 12, desc: 'Re-roll every affix. Rarity stays the same.' },
  { id: 'inscribe', name: 'Inscribe', level: 25, desc: 'Etch one new affix, up to the rarity\'s limit.' },
  { id: 'ascend', name: 'Ascend', level: 40, desc: 'Try to raise the item one rarity. Motes are spent either way.' },
];
export const ENCHANT_OP: Record<EnchantOp, EnchantOpDef> = Object.fromEntries(ENCHANT_OPS.map((o) => [o.id, o])) as Record<EnchantOp, EnchantOpDef>;

/** Motes, dearest first: what the act bus says an operation spent (data/quests.ts ActKind). */
const DEAREST = ['mote_radiant', 'mote_bright', 'mote_faint'];
/** Highest rarity Ascend can reach (Mythic only drops). */
export const ASCEND_MAX: Rarity = 4;
const ASCEND_BASE = [0.55, 0.38, 0.22, 0.08];

export type Cost = { id: string; qty: number }[];

/** Affixes allowed on an item's slot. */
export function affixPool(it: Item): AffixDef[] {
  const slot = BASE[it.base].slot;
  return AFFIXES.filter((a) => !a.slots || a.slots.includes(slot));
}

function rollValue(r: RNG, def: AffixDef, ilvl: number, rarity: Rarity): number {
  const roll = rarity >= 4 ? 0.4 + r.next() * 0.6 : r.next();
  return affixValue(def, ilvl, roll) * (rarity === 5 ? 1.25 : 1);
}

function newAffix(r: RNG, it: Item): Affix | null {
  const used = new Set(it.affixes.map((a) => a.stat));
  const free = affixPool(it).filter((d) => !used.has(d.stat));
  if (!free.length) return null;
  const def = r.pick(free);
  return { stat: def.stat, value: rollValue(r, def, it.ilvl, it.rarity) };
}

/** Motes (and Enchanting XP) from breaking an item down. */
export function disenchantYield(r: RNG, it: Item): { mats: Record<string, number>; xp: number } {
  const m: Record<string, number> = {};
  const add = (id: string, q: number) => q > 0 && (m[id] = (m[id] ?? 0) + q);
  switch (it.rarity) {
    case 0: add('mote_faint', 1); break;
    case 1: add('mote_faint', r.int(1, 3)); break;
    case 2: add('mote_faint', r.int(2, 3)); add('mote_bright', r.chance(0.5) ? 2 : 1); if (r.chance(0.08)) add('mote_radiant', 1); break;
    case 3: add('mote_bright', r.int(2, 4)); if (r.chance(0.35)) add('mote_radiant', 1); break;
    case 4: add('mote_bright', r.int(3, 5)); add('mote_radiant', r.int(1, 2)); break;
    default: add('mote_radiant', r.int(3, 5));
  }
  // deep gear holds a little more
  if (it.ilvl >= 40 && it.rarity >= 2) add('mote_bright', 1);
  const xp = Math.round(18 * (1 + it.rarity * 1.6) * (1 + it.ilvl / 25));
  return { mats: m, xp };
}

export function opCost(op: EnchantOp, it: Item): Cost {
  const r = it.rarity;
  const c: Cost = [];
  const add = (id: string, qty: number) => qty > 0 && c.push({ id, qty });
  if (op === 'temper') {
    add('mote_faint', 2 + r);
    add('mote_bright', r >= 2 ? 1 : 0);
  } else if (op === 'reforge') {
    add('mote_faint', 4 + 2 * r);
    add('mote_bright', r >= 2 ? r - 1 : 0);
    add('mote_radiant', r >= 4 ? 1 : 0);
  } else if (op === 'inscribe') {
    add('mote_faint', 4);
    add('mote_bright', 1 + r);
    add('mote_radiant', r >= 3 ? 1 : 0);
  } else {
    if (r === 0) (add('mote_faint', 8), add('mote_bright', 2));
    else if (r === 1) (add('mote_bright', 4), add('mote_radiant', 1));
    else if (r === 2) (add('mote_bright', 4), add('mote_radiant', 1), add('mote_faint', 6));
    else (add('mote_radiant', 3), add('rift_ember', 1));
  }
  return c;
}

/** Chance that Ascend succeeds; grows with Enchanting level above the requirement. */
export function ascendChance(it: Item, level: number): number {
  if (it.rarity >= ASCEND_MAX) return 0;
  const b = ASCEND_BASE[it.rarity];
  const over = Math.max(0, level - ENCHANT_OP.ascend.level);
  return Math.min(0.6, b * 2, b * (1 + over / 50));
}

export function opXp(op: EnchantOp, it: Item): number {
  const m = { temper: 10, reforge: 22, inscribe: 40, ascend: 70 }[op];
  return Math.round(m * (1 + it.rarity) * (1 + it.ilvl / 40));
}

/** Why an operation can't be done on this item at this level (ignoring costs), or null. */
export function opBlocked(op: EnchantOp, it: Item, level: number): string | null {
  if (level < ENCHANT_OP[op].level) return `Requires Enchanting ${ENCHANT_OP[op].level}`;
  if (op !== 'temper' && (it.uniqueId || it.setId)) return `${it.uniqueId ? 'Unique' : 'Set'} items resist reshaping; only Temper takes hold`;
  if ((op === 'temper' || op === 'reforge') && it.affixes.length === 0) return 'No affixes to work with';
  if (op === 'inscribe') {
    if (it.affixes.length >= RARITY_AFFIXES[it.rarity][1]) return `${RARITY_NAMES[it.rarity]} items hold at most ${RARITY_AFFIXES[it.rarity][1]} affixes`;
    if (affixPool(it).length <= it.affixes.length) return 'No affix left that fits this slot';
  }
  if (op === 'ascend' && it.rarity >= ASCEND_MAX) return 'Already as rare as enchanting allows';
  return null;
}

export function canAfford(bag: (id: string) => number, cost: Cost): boolean {
  return cost.every((c) => bag(c.id) >= c.qty);
}

/**
 * Apply an operation to the item (mutates it). Costs are NOT handled here.
 * Returns success (Ascend can fail) and a short description.
 */
export function applyOp(r: RNG, op: EnchantOp, it: Item, level: number, affixIdx = 0): { ok: boolean; text: string } {
  if (op === 'temper') {
    const i = Math.max(0, Math.min(it.affixes.length - 1, affixIdx | 0));
    const a = it.affixes[i];
    const def = AFFIXES.find((d) => d.stat === a.stat)!;
    const before = a.value;
    a.value = rollValue(r, def, it.ilvl, it.rarity);
    const word = a.value > before ? 'stronger' : a.value < before ? 'weaker' : 'unchanged';
    return { ok: true, text: `Tempered: ${def.name.replace('{v}', String(Math.round(a.value * 10) / 10))} (${word})` };
  }
  if (op === 'reforge') {
    const n = it.affixes.length;
    // a talisman's trophy virtue is carved in, a leather piece's grain worked in, not inscribed: the runes reroll the rest
    it.affixes = it.affixes.filter((a) => a.stat === it.virtue || a.stat === it.grain);
    while (it.affixes.length < n) {
      const a = newAffix(r, it);
      if (!a) break;
      it.affixes.push(a);
    }
    if (!keepsName(it)) it.name = itemName(r, it);
    return { ok: true, text: it.virtue ? `Reforged ${it.name}: its virtue holds` : it.grain ? `Reforged into ${it.name}: its grain holds` : `Reforged into ${it.name}` };
  }
  if (op === 'inscribe') {
    const a = newAffix(r, it);
    if (!a) return { ok: false, text: 'Nothing would take' };
    it.affixes.push(a);
    if (it.affixes.length === 1 && !keepsName(it)) it.name = itemName(r, it);
    const def = AFFIXES.find((d) => d.stat === a.stat)!;
    return { ok: true, text: `Inscribed ${def.name.replace('{v}', String(Math.round(a.value * 10) / 10))}` };
  }
  // ascend
  if (!r.chance(ascendChance(it, level))) return { ok: false, text: 'The runes flare and fade. The item is unchanged.' };
  const from = it.rarity;
  const to = (from + 1) as Rarity;
  const k = (1 + to * 0.06) / (1 + from * 0.06);
  it.dmg = Math.round(it.dmg * k);
  it.armor = Math.round(it.armor * k);
  it.hp = Math.round(it.hp * k);
  it.rarity = to;
  while (it.affixes.length < RARITY_AFFIXES[to][0]) {
    const a = newAffix(r, it);
    if (!a) break;
    it.affixes.push(a);
  }
  if (!keepsName(it)) it.name = itemName(r, it); // a talisman keeps its pattern's name
  return { ok: true, text: `Ascended to ${RARITY_NAMES[to]}: ${it.name}` };
}

// ---------------------------------------------------------------- player actions
const nearCircle = (g: Game) => g.nearStation('runestone', 4.5);

function invItem(inv: (InvEntry | null)[], slot: number): Item | null {
  const e = inv[slot];
  return e && e.kind === 'item' ? e.item : null;
}

export function playerDisenchant(g: Game, slot: number): boolean {
  if (!nearCircle(g)) return (g.toast('You must stand at the Runestone Circle.', '#ff8080'), false);
  const it = invItem(g.p.inv, slot);
  if (!it) return false;
  const y = disenchantYield(g.r, it);
  g.p.inv[slot] = null;
  for (const [id, q] of Object.entries(y.mats)) g.giveMat(refOf(g), id, q);
  g.addXp('enchanting', y.xp);
  const got = Object.entries(y.mats).map(([id, q]) => `${q} ${MAT[id].name}`).join(', ');
  g.toast(`Disenchanted ${it.name}: ${got}`, '#c9a8ff');
  g.emit('sfx', 'craft');
  g.emit('inv');
  return true;
}

export function playerEnchant(g: Game, slot: number, op: EnchantOp, affixIdx = 0): { ok: boolean; text: string } | null {
  if (!nearCircle(g)) return (g.toast('You must stand at the Runestone Circle.', '#ff8080'), null);
  const it = invItem(g.p.inv, slot);
  if (!it) return null;
  const lvl = g.level('enchanting');
  const why = opBlocked(op, it, lvl);
  if (why) return (g.toast(why, '#ff8080'), null);
  const cost = opCost(op, it);
  if (!canAfford((id) => g.craftHave(id), cost)) return (g.toast('Not enough motes.', '#ff8080'), null);
  for (const c of cost) g.takeCraftMat(c.id, c.qty);
  const res = applyOp(g.r, op, it, lvl, affixIdx);
  g.addXp('enchanting', res.ok ? opXp(op, it) : Math.round(opXp(op, it) * 0.6));
  g.toast(res.text, res.ok ? '#c9a8ff' : '#cccccc');
  if (res.ok && op === 'ascend' && it.rarity >= 3) g.say('', `${g.p.name} ascended an item to ${RARITY_NAMES[it.rarity]}: [${it.name}]`, 'loot', '#c9a8ff');
  g.emit('sfx', res.ok ? 'craft' : 'click');
  g.emit('inv');
  // the dearest mote spent (an Ascend's cost may end on Faint Motes or a Rift Ember)
  if (res.ok) g.act('enchant', op, 1, DEAREST.find((id) => cost.some((c) => c.id === id)));
  return res;
}

// ---------------------------------------------------------------- agents (abstract)
const bagOf = (a: AgentState) => (id: string) => a.bag[id] ?? 0;
const alv = (a: AgentState) => levelForXp(a.xp.enchanting ?? 0);

/** Agents that practise enchanting break down junk instead of vendoring it (sometimes). */
export function agentWouldDisenchant(r: RNG, a: AgentState, it: Item): boolean {
  if (a.personality !== 'crafter' && a.personality !== 'merchant') return false;
  if (it.uniqueId || it.setId) return false;
  return r.chance([0.3, 0.25, 0.15, 0.12][it.rarity] ?? 0);
}

export function agentDisenchant(r: RNG, a: AgentState, it: Item): { mats: Record<string, number>; xp: number } {
  const y = disenchantYield(r, it);
  for (const [id, q] of Object.entries(y.mats)) a.bag[id] = (a.bag[id] ?? 0) + q;
  return y;
}

/** An agent works one enchantment on a worn item if it can afford it. Returns what happened, or null. */
export function agentEnchant(r: RNG, a: AgentState): { op: EnchantOp; ok: boolean; item: Item; xp: number } | null {
  const lvl = alv(a);
  const worn = Object.values(a.gear).filter((x): x is Item => !!x);
  if (!worn.length) return null;
  const it = r.pick(worn);
  const order: EnchantOp[] = ['ascend', 'inscribe', 'reforge', 'temper'];
  for (const op of order) {
    if (opBlocked(op, it, lvl)) continue;
    const cost = opCost(op, it);
    if (!canAfford(bagOf(a), cost)) continue;
    // agents don't gamble embers lightly
    if (op === 'ascend' && it.rarity >= 3 && !r.chance(0.3)) continue;
    for (const c of cost) {
      a.bag[c.id] -= c.qty;
      if (a.bag[c.id] <= 0) delete a.bag[c.id];
    }
    // tempering keeps the better roll (an agent would just try again until happy)
    const snap = it.affixes.map((x) => ({ ...x }));
    const idx = r.int(0, Math.max(0, it.affixes.length - 1));
    const res = applyOp(r, op, it, lvl, idx);
    if (op === 'temper' && it.affixes[idx] && it.affixes[idx].value < snap[idx].value) it.affixes[idx].value = snap[idx].value;
    const xp = res.ok ? opXp(op, it) : Math.round(opXp(op, it) * 0.6);
    return { op, ok: res.ok, item: it, xp };
  }
  return null;
}
