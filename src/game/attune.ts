// Attunements: a small talent tree per weapon family (sword / bow / staff).
// One point per 10 combat levels (max 3); tier t needs point t+1. One node per tier, picked in order.
// Picks are saved per family (optional `player.attune`), so swapping weapons swaps the active tree.
// Re-picking a family's tree costs gold (ledger out: `attune`).
import type { Game, Monster } from './game';
import type { PlayerState, Stats } from './state';
import { levelForXp } from '../data/skills';
import { dist } from '../core/util';

export type WeaponFamily = Stats['weapon'];

export interface AttuneNode {
  /** Immutable content id. */
  id: string;
  name: string;
  icon: string;
  desc: string;
}

export interface AttuneTree {
  family: WeaponFamily;
  name: string;
  /** tiers[t] = the two choices of tier t. */
  tiers: [AttuneNode, AttuneNode][];
}

export const ATTUNE_TREES: Record<WeaponFamily, AttuneTree> = {
  sword: {
    family: 'sword',
    name: 'Tempered Edge',
    tiers: [
      [
        { id: 'edge_deep', name: 'Deep Cut', icon: '🩸', desc: 'Rending Blow strikes for 300% damage instead of 220%.' },
        { id: 'edge_bulwark', name: 'Bulwark Stance', icon: '🛡', desc: 'Take 12% less damage from every source.' },
      ],
      [
        { id: 'edge_wide', name: 'Wide Arc', icon: '🌀', desc: 'Arc Sweep reaches 50% farther and hits for 170% damage.' },
        { id: 'edge_thirst', name: 'Red Thirst', icon: '❤', desc: 'Each kill restores 5% of your maximum health.' },
      ],
      [
        { id: 'edge_tally', name: "Reaper's Tally", icon: '💀', desc: 'Each kill takes 2s off every technique cooldown.' },
        { id: 'edge_unyield', name: 'Unyielding', icon: '⛰', desc: 'Battle Trance lasts 10s and Second Wind heals 50% of maximum health.' },
      ],
    ],
  },
  bow: {
    family: 'bow',
    name: 'Taut String',
    tiers: [
      [
        { id: 'string_pin', name: 'Pinning Shot', icon: '📌', desc: 'Rending Blow slows its target by 50% for 4s.' },
        { id: 'string_eye', name: "Hawk's Patience", icon: '👁', desc: '+8% critical chance.' },
      ],
      [
        { id: 'string_quick', name: 'Quick Draw', icon: '➶', desc: '+15% attack speed.' },
        { id: 'string_barb', name: 'Barbed Tips', icon: '✦', desc: '+35% critical damage.' },
      ],
      [
        { id: 'string_quiver', name: 'Refilled Quiver', icon: '🏹', desc: "Kills reset Rending Blow's cooldown." },
        { id: 'string_first', name: 'Opening Volley', icon: '🎯', desc: 'Basic attacks deal +40% damage to enemies above 80% health.' },
      ],
    ],
  },
  staff: {
    family: 'staff',
    name: 'Kindled Rod',
    tiers: [
      [
        { id: 'rod_well', name: 'Deep Well', icon: '💧', desc: 'Second Wind heals 55% of maximum health.' },
        { id: 'rod_frost', name: 'Rime Sweep', icon: '❄', desc: 'Arc Sweep slows every enemy it hits by 40% for 3s.' },
      ],
      [
        { id: 'rod_flow', name: 'Quickened Mind', icon: '⏳', desc: 'Technique cooldowns are 20% shorter.' },
        { id: 'rod_calm', name: 'Calm Focus', icon: '🕯', desc: '+20% damage while above 90% health.' },
      ],
      [
        { id: 'rod_pyre', name: 'Funeral Pyre', icon: '🔥', desc: 'Slain enemies burst, dealing 60% of your damage to foes within 2 tiles.' },
        { id: 'rod_ward', name: 'Ember Ward', icon: '🔆', desc: 'After using a technique, take 25% less damage for 3s.' },
      ],
    ],
  },
};

export const ATTUNE_LEVEL_STEP = 10;
export const ATTUNE_MAX_POINTS = 3;

/** Attunement points from combat level: one per 10 levels, max 3. */
export function attunePoints(combatLevel: number): number {
  return Math.max(0, Math.min(ATTUNE_MAX_POINTS, Math.floor(combatLevel / ATTUNE_LEVEL_STEP)));
}

/** Gold to clear a family's picks (scales with combat level). */
export function attuneResetCost(combatLevel: number): number {
  return 150 + combatLevel * 30;
}

/** Saved picks for a family (sanitised; index = tier). */
export function attunePicks(p: PlayerState, fam: WeaponFamily): string[] {
  const raw = p.attune?.[fam];
  if (!Array.isArray(raw)) return [];
  const tree = ATTUNE_TREES[fam];
  const out: string[] = [];
  for (let t = 0; t < tree.tiers.length; t++) {
    const id = raw[t];
    if (!tree.tiers[t].some((n) => n.id === id)) break; // unknown/missing: stop (picks are in order)
    out.push(id);
  }
  return out;
}

/** Node ids active right now (current weapon family, limited by points). */
export function activeAttunements(p: PlayerState, fam: WeaponFamily): Set<string> {
  return new Set(attunePicks(p, fam).slice(0, attunePoints(levelForXp(p.xp.combat))));
}

export function hasAttune(g: Game, id: string): boolean {
  return activeAttunements(g.p, g.stats.weapon).has(id);
}

export type PickResult = 'ok' | 'locked' | 'taken' | 'order' | 'bad';

/** Pick a node for the given family. Tiers fill in order; a filled tier needs a reset. */
export function pickAttunement(g: Game, fam: WeaponFamily, id: string): PickResult {
  const tree = ATTUNE_TREES[fam];
  const tier = tree?.tiers.findIndex((pair) => pair.some((n) => n.id === id)) ?? -1;
  if (tier < 0) return 'bad';
  const picks = attunePicks(g.p, fam);
  if (picks.length > tier) return 'taken';
  if (picks.length < tier) return 'order';
  if (attunePoints(g.level('combat')) <= tier) return 'locked';
  picks.push(id);
  (g.p.attune ??= {})[fam] = picks;
  g.recalc();
  g.emit('equip');
  return 'ok';
}

/** Clear a family's picks for gold. Returns false if nothing to clear or too poor. */
export function resetAttunements(g: Game, fam: WeaponFamily): boolean {
  if (!attunePicks(g.p, fam).length) return false;
  const cost = attuneResetCost(g.level('combat'));
  if (g.p.gold < cost) return false;
  g.p.gold -= cost;
  g.ledger('out', 'attune', cost);
  g.emit('gold');
  if (g.p.attune) g.p.attune[fam] = [];
  g.recalc();
  g.emit('equip');
  return true;
}

// ---------------------------------------------------------------- effects (hooks called from game.ts)

const runtime = new WeakMap<Game, { wardUntil: number; busy: boolean }>();
const rt = (g: Game) => {
  let s = runtime.get(g);
  if (!s) runtime.set(g, (s = { wardUntil: -1, busy: false }));
  return s;
};

/** Flat stat changes (called at the end of recalc). Mutates and returns `st`. */
export function applyAttunements(st: Stats, p: PlayerState): Stats {
  const a = activeAttunements(p, st.weapon);
  if (a.has('string_eye')) st.crit += 8;
  if (a.has('string_quick')) st.atkInterval /= 1.15;
  if (a.has('string_barb')) st.critDmg += 35;
  return st;
}

/** Technique tuning: damage multipliers, radius, heal and buff durations. */
export function techniqueTuning(g: Game) {
  const has = (id: string) => hasAttune(g, id);
  return {
    rendMul: has('edge_deep') ? 3.0 : 2.2,
    sweepMul: has('edge_wide') ? 1.7 : 1.4,
    sweepRad: has('edge_wide') ? 2.6 * 1.5 : 2.6,
    windHeal: has('rod_well') ? 0.55 : has('edge_unyield') ? 0.5 : 0.35,
    tranceDur: has('edge_unyield') ? 10 : 6,
    cdMul: has('rod_flow') ? 0.8 : 1,
  };
}

/** Slow a monster (runtime only). */
export function slowMonster(g: Game, m: Monster, pct: number, dur: number) {
  m.slowUntil = g.now + dur;
  m.slowPct = pct;
  g.float(m.x, m.y - 1.1, 'Slowed', '#9fd0ff');
}

/** Movement multiplier for a monster (1 = normal). */
export function monsterSlowMul(g: Game, m: Monster): number {
  return m.slowUntil !== undefined && m.slowUntil > g.now ? 1 - (m.slowPct ?? 0) / 100 : 1;
}

/** After a technique is used. */
export function onTechnique(g: Game, abId: string, target: Monster | null, hit: Monster[]) {
  if (abId === 'rend' && target && !target.dead && hasAttune(g, 'string_pin')) slowMonster(g, target, 50, 4);
  if (abId === 'sweep' && hasAttune(g, 'rod_frost')) for (const m of hit) if (!m.dead) slowMonster(g, m, 40, 3);
  if (hasAttune(g, 'rod_ward')) rt(g).wardUntil = g.now + 3;
}

/** Outgoing damage multiplier for a player hit. */
export function attuneHitMul(g: Game, m: Monster, basic: boolean): number {
  let mul = 1;
  if (basic && hasAttune(g, 'string_first') && m.hp > m.maxHp * 0.8) mul *= 1.4;
  if (hasAttune(g, 'rod_calm') && g.p.hp > g.stats.maxHp * 0.9) mul *= 1.2;
  return mul;
}

/** Incoming damage multiplier. */
export function attuneDamageTakenMul(g: Game): number {
  let mul = 1;
  if (hasAttune(g, 'edge_bulwark')) mul *= 0.88;
  if (hasAttune(g, 'rod_ward') && rt(g).wardUntil > g.now) mul *= 0.75;
  return mul;
}

/** After a credited player kill. */
export function attuneOnKill(g: Game, m: Monster) {
  if (hasAttune(g, 'edge_thirst')) g.healPlayer(g.stats.maxHp * 0.05, false);
  if (hasAttune(g, 'edge_tally')) for (const k of Object.keys(g.cooldowns)) g.cooldowns[k] -= 2;
  if (hasAttune(g, 'string_quiver')) g.cooldowns['rend'] = 0;
  if (hasAttune(g, 'rod_pyre')) {
    const s = rt(g);
    if (s.busy) return; // no chain reactions
    s.busy = true;
    try {
      g.addFx('sweep', m.x, m.y);
      for (const o of g.monsters) if (!o.dead && o !== m && dist(m.x, m.y, o.x, o.y) < 2) g.hitMonster(o, g.stats.dmg * 0.6, 'player');
    } finally {
      s.busy = false;
    }
  }
}
