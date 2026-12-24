// Attunements: a small talent tree per weapon family (sword / bow / staff), plus one per gathering craft group.
// Combat points come at ATTUNE_TIER_LEVELS (10/20/30, then 45/60); tier t needs point t+1. One node per tier, in order.
// Picks are saved per family (optional `player.attune`), so swapping weapons swaps the active tree.
// Re-picking a family's tree costs gold (ledger out: `attune`).
import { refOf, type Actor } from './actor';
import type { Game, Monster } from './game';
import type { AgentState, PlayerState, SkillXp, Stats } from './state';
import type { GatherNode } from './world';
import { MAT, NODE_DEFS } from '../data/items';
import type { SkillId } from '../data/skills';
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
        { id: 'edge_thirst', name: 'Fresh Heart', icon: '❤', desc: 'Each kill restores 5% of your maximum health.' },
      ],
      [
        { id: 'edge_tally', name: "Reaper's Tally", icon: '💀', desc: 'Each kill takes 2s off every technique cooldown.' },
        { id: 'edge_unyield', name: 'Unyielding', icon: '⛰', desc: 'Battle Trance lasts 10s and Second Wind heals 50% of maximum health.' },
      ],
      [
        { id: 'edge_riposte', name: 'Riposte', icon: '↩', desc: 'After you are struck, your next basic attack within 3s deals +50% damage.' },
        { id: 'edge_headsman', name: 'Headsman', icon: '🪓', desc: '+30% damage against enemies below 30% health.' },
      ],
      [
        { id: 'edge_titan', name: "Titan's Grip", icon: '💪', desc: '+10% maximum health and +8% damage.' },
        { id: 'edge_cleave', name: 'Cleaving Strikes', icon: '⚔', desc: 'Basic attacks also strike one other enemy within 1.5 tiles for 35% damage.' },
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
      [
        { id: 'string_split', name: 'Split Arrow', icon: '⑂', desc: 'Basic attacks have a 25% chance to also strike another enemy within 3 tiles for 50% damage.' },
        { id: 'string_wind', name: 'Windrunner', icon: '🍃', desc: '+12% movement speed and +6% attack speed.' },
      ],
      [
        { id: 'string_mark', name: "Hunter's Mark", icon: '🔻', desc: 'Rending Blow marks its target for 6s: it takes 25% more damage from you.' },
        { id: 'string_dead', name: 'Deadeye', icon: '◎', desc: '+5% critical chance and +25% critical damage.' },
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
      [
        { id: 'rod_siphon', name: 'Ember Siphon', icon: '🩸', desc: 'Your hits heal you for 2% of the damage dealt (at most 3% of maximum health per hit).' },
        { id: 'rod_static', name: 'Gathering Storm', icon: '⚡', desc: 'Every 4th basic attack strikes for +120% damage.' },
      ],
      [
        { id: 'rod_nova', name: 'Kindled Nova', icon: '💥', desc: 'Arc Sweep hits for 200% damage instead of 140%.' },
        { id: 'rod_ever', name: 'Everflame', icon: '♾', desc: 'Technique cooldowns are 15% shorter (stacks with Quickened Mind).' },
      ],
    ],
  },
};

export const ATTUNE_LEVEL_STEP = 10;
/** Combat level that grants each tier's point (tiers 4 and 5 arrived later, at a slower pace). */
export const ATTUNE_TIER_LEVELS = [10, 20, 30, 45, 60];
export const ATTUNE_MAX_POINTS = ATTUNE_TIER_LEVELS.length;

/** Attunement points from combat level. */
export function attunePoints(combatLevel: number): number {
  return ATTUNE_TIER_LEVELS.filter((l) => combatLevel >= l).length;
}

/** Gold to clear a family's picks (scales with combat level). */
export function attuneResetCost(combatLevel: number): number {
  return 150 + combatLevel * 30;
}

/** Saved picks for a family (sanitised; index = tier). */
export function attunePicks(p: PlayerState, fam: WeaponFamily): string[] {
  return cleanPicks(p.attune?.[fam], ATTUNE_TREES[fam].tiers);
}

/** Valid in-order prefix of a saved pick list (unknown/missing id stops it: picks are in order). */
export function cleanPicks(raw: unknown, tiers: [AttuneNode, AttuneNode][], max = tiers.length): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (let t = 0; t < Math.min(max, tiers.length); t++) {
    const id = raw[t];
    if (!tiers[t].some((n) => n.id === id)) break;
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
  if (!(g.p.gold >= cost)) return false;
  g.p.gold -= cost;
  g.ledger('out', 'attune', cost);
  g.emit('gold');
  if (g.p.attune) g.p.attune[fam] = [];
  g.recalc();
  g.emit('equip');
  return true;
}

// ---------------------------------------------------------------- effects (hooks called from game.ts)

// S3.1b sweep, worked example W: the acting player's own (ward, riposte, the static count), keyed by the actor
const runtime = new WeakMap<Actor, { wardUntil: number; busy: boolean; riposteUntil: number; basics: number }>();
const rt = (g: Game) => {
  let s = runtime.get(g.actor);
  if (!s) runtime.set(g.actor, (s = { wardUntil: -1, busy: false, riposteUntil: -1, basics: 0 }));
  return s;
};

/** Flat stat changes for a set of active combat nodes (player and adventurers). Mutates and returns `st`. */
export function applyAttuneSet(st: Stats, a: Set<string>): Stats {
  if (a.has('string_eye')) st.crit += 8;
  if (a.has('string_quick')) st.atkInterval /= 1.15;
  if (a.has('string_barb')) st.critDmg += 35;
  if (a.has('string_wind')) (st.moveSpeed += 12), (st.atkInterval /= 1.06);
  if (a.has('string_dead')) (st.crit += 5), (st.critDmg += 25);
  if (a.has('edge_titan')) (st.maxHp = Math.round(st.maxHp * 1.1)), (st.dmg *= 1.08);
  return st;
}

/** Flat stat changes (called at the end of recalc). Mutates and returns `st`. */
export function applyAttunements(st: Stats, p: PlayerState): Stats {
  return applyAttuneSet(st, activeAttunements(p, st.weapon));
}

/** Technique tuning: damage multipliers, radius, heal and buff durations. */
export function techniqueTuning(g: Game) {
  const has = (id: string) => hasAttune(g, id);
  return {
    rendMul: has('edge_deep') ? 3.0 : 2.2,
    sweepMul: has('edge_wide') ? 1.7 : has('rod_nova') ? 2.0 : 1.4,
    sweepRad: has('edge_wide') ? 2.6 * 1.5 : 2.6,
    windHeal: has('rod_well') ? 0.55 : has('edge_unyield') ? 0.5 : 0.35,
    tranceDur: has('edge_unyield') ? 10 : 6,
    cdMul: (has('rod_flow') ? 0.8 : 1) * (has('rod_ever') ? 0.85 : 1),
  };
}

/** Slow a monster (runtime only). */
export function slowMonster(g: Game, m: Monster, pct: number, dur: number) {
  m.slowUntil = g.now + dur;
  m.slowPct = pct;
  g.floatSeen(m.x, m.y - 1.1, 'Slowed', '#9fd0ff');
}

/** Movement multiplier for a monster (1 = normal). */
export function monsterSlowMul(g: Game, m: Monster): number {
  return m.slowUntil !== undefined && m.slowUntil > g.now ? 1 - (m.slowPct ?? 0) / 100 : 1;
}

/** After a technique is used. */
export function onTechnique(g: Game, abId: string, target: Monster | null, hit: Monster[]) {
  if (abId === 'rend' && target && !target.dead && hasAttune(g, 'string_pin')) slowMonster(g, target, 50, 4);
  if (abId === 'rend' && target && !target.dead && hasAttune(g, 'string_mark')) {
    target.markUntil = g.now + 6;
    g.floatSeen(target.x, target.y - 1.3, 'Marked', '#ff9a6a');
  }
  if (abId === 'sweep' && hasAttune(g, 'rod_frost')) for (const m of hit) if (!m.dead) slowMonster(g, m, 40, 3);
  if (hasAttune(g, 'rod_ward')) rt(g).wardUntil = g.now + 3;
}

/** Hit multipliers that need no runtime state (shared by the player and adventurers). */
export function attuneSetHitMul(a: Set<string>, m: Monster, hp: number, maxHp: number, basic: boolean): number {
  let mul = 1;
  if (basic && a.has('string_first') && m.hp > m.maxHp * 0.8) mul *= 1.4;
  if (a.has('rod_calm') && hp > maxHp * 0.9) mul *= 1.2;
  if (a.has('edge_headsman') && m.hp < m.maxHp * 0.3) mul *= 1.3;
  return mul;
}

/** Outgoing damage multiplier for a player hit. */
export function attuneHitMul(g: Game, m: Monster, basic: boolean): number {
  const a = activeAttunements(g.p, g.stats.weapon);
  let mul = attuneSetHitMul(a, m, g.p.hp, g.stats.maxHp, basic);
  if (a.has('string_mark') && m.markUntil !== undefined && m.markUntil > g.now) mul *= 1.25;
  const s = rt(g);
  if (basic && a.has('edge_riposte') && s.riposteUntil > g.now) {
    mul *= 1.5;
    s.riposteUntil = -1;
  }
  if (basic && a.has('rod_static') && ++s.basics % 4 === 0) {
    mul *= 2.2;
    g.floatSeen(m.x, m.y - 1.2, 'Storm!', '#9fd0ff');
  }
  return mul;
}

/** After the player's hit lands (dmg = the amount sent to hitMonster). */
export function attuneAfterHit(g: Game, m: Monster, dmg: number, basic: boolean) {
  const a = activeAttunements(g.p, g.stats.weapon);
  if (a.has('rod_siphon')) g.healPlayer(Math.min(dmg * 0.02, g.stats.maxHp * 0.03), false);
  if (!basic) return;
  const s = rt(g);
  if (s.busy) return;
  let splash = 0;
  let reach = 0;
  if (a.has('edge_cleave')) (splash = 0.35), (reach = 1.5);
  else if (a.has('string_split') && g.r.chance(0.25)) (splash = 0.5), (reach = 3);
  if (!splash) return;
  let best: Monster | null = null;
  let bd = reach;
  for (const o of g.monsters) {
    if (o.dead || o === m) continue;
    const d = dist(m.x, m.y, o.x, o.y);
    if (d < bd) (bd = d), (best = o);
  }
  if (!best) return;
  s.busy = true;
  try {
    if (g.stats.weapon === 'bow') g.projectiles.push({ x: m.x, y: m.y - 0.4, tx: best.x, ty: best.y - 0.4, t: 0, dur: 0.15, color: '#e8d8a0', kind: 'arrow' });
    else g.addFx('slash', best.x, best.y);
    g.hitMonster(best, dmg * splash, refOf(g)); // (sweep rule R1, the worked example)
  } finally {
    s.busy = false;
  }
}

/** When the player is struck (after damage). */
export function attuneOnHurt(g: Game) {
  if (hasAttune(g, 'edge_riposte')) rt(g).riposteUntil = g.now + 3;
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
      for (const o of g.monsters) if (!o.dead && o !== m && dist(m.x, m.y, o.x, o.y) < 2) g.hitMonster(o, g.stats.dmg * 0.6, refOf(g));
    } finally {
      s.busy = false;
    }
  }
}

// ---------------------------------------------------------------- gathering attunements

export type GatherGroup = 'hew' | 'wild';

export interface GatherTree {
  group: GatherGroup;
  name: string;
  /** Skills whose levels earn this tree's points and whose harvests it affects. */
  skills: SkillId[];
  tiers: [AttuneNode, AttuneNode][];
}

export const GATHER_TREES: Record<GatherGroup, GatherTree> = {
  hew: {
    group: 'hew',
    name: "Hewer's Lore",
    skills: ['logging', 'mining'],
    tiers: [
      [
        { id: 'hew_rhythm', name: 'Steady Swing', icon: '🪓', desc: '+15% gathering speed at trees and veins.' },
        { id: 'hew_split', name: 'Clean Split', icon: '✂', desc: '+10% chance of a double harvest at trees and veins.' },
      ],
      [
        { id: 'hew_spare', name: 'Light Touch', icon: '🕊️', desc: 'Each harvest has a 25% chance not to wear down the tree or vein.' },
        { id: 'hew_seam', name: 'Seam Sense', icon: '💎', desc: 'Each harvest has a 5% chance to also turn up one material of the next tier.' },
      ],
      [
        { id: 'hew_heart', name: 'Heartstrike', icon: '💥', desc: 'Each harvest has an 8% chance to yield 3 more.' },
        { id: 'hew_lore', name: 'Old Hands', icon: '📜', desc: '+20% experience from logging and mining.' },
      ],
    ],
  },
  wild: {
    group: 'wild',
    name: 'Wildwise',
    skills: ['fishing', 'herbalism', 'trapping'],
    tiers: [
      [
        { id: 'wild_still', name: 'Still Hands', icon: '🎣', desc: '+15% gathering speed at waters and herb patches.' },
        { id: 'wild_eye', name: 'Keen Eye', icon: '👁', desc: '+10% chance of a double harvest at waters and herb patches.' },
      ],
      [
        { id: 'wild_tend', name: 'Gentle Picking', icon: '🌱', desc: 'Each harvest has a 25% chance not to wear down the water or patch.' },
        { id: 'wild_trove', name: 'Hidden Trove', icon: '🧺', desc: 'Each harvest has a 5% chance to also turn up one material of the next tier.' },
      ],
      [
        { id: 'wild_snare', name: 'Warren Lore', icon: '🕸️', desc: 'Emptied snares hand over 25% more catches (always at least one more).' },
        { id: 'wild_lore', name: 'Field Notes', icon: '📓', desc: '+20% experience from fishing, herbalism and trapping.' },
      ],
    ],
  },
};

/** Skill level that grants each gathering tier's point (matches the node tiers). */
export const GATHER_TIER_LEVELS = [15, 30, 45];

export function gatherGroupOf(skill: SkillId): GatherGroup | null {
  for (const t of Object.values(GATHER_TREES)) if (t.skills.includes(skill)) return t.group;
  return null;
}

/** Highest level among a group's skills. */
export function gatherGroupLevel(xp: SkillXp, group: GatherGroup): number {
  return Math.max(...GATHER_TREES[group].skills.map((s) => levelForXp(xp[s] ?? 0)));
}

export function gatherPoints(groupLevel: number): number {
  return GATHER_TIER_LEVELS.filter((l) => groupLevel >= l).length;
}

export function gatherResetCost(groupLevel: number): number {
  return 100 + groupLevel * 20;
}

export function gatherPicks(p: PlayerState, group: GatherGroup): string[] {
  return cleanPicks(p.gattune?.[group], GATHER_TREES[group].tiers);
}

export function activeGatherAttunements(p: PlayerState, group: GatherGroup): Set<string> {
  return new Set(gatherPicks(p, group).slice(0, gatherPoints(gatherGroupLevel(p.xp, group))));
}

export function pickGatherAttunement(g: Game, group: GatherGroup, id: string): PickResult {
  const tree = GATHER_TREES[group];
  const tier = tree?.tiers.findIndex((pair) => pair.some((n) => n.id === id)) ?? -1;
  if (tier < 0) return 'bad';
  const picks = gatherPicks(g.p, group);
  if (picks.length > tier) return 'taken';
  if (picks.length < tier) return 'order';
  if (gatherPoints(gatherGroupLevel(g.p.xp, group)) <= tier) return 'locked';
  picks.push(id);
  (g.p.gattune ??= {})[group] = picks;
  g.emit('equip');
  return 'ok';
}

export function resetGatherAttunements(g: Game, group: GatherGroup): boolean {
  if (!gatherPicks(g.p, group).length) return false;
  const cost = gatherResetCost(gatherGroupLevel(g.p.xp, group));
  if (!(g.p.gold >= cost)) return false;
  g.p.gold -= cost;
  g.ledger('out', 'attune', cost);
  g.emit('gold');
  if (g.p.gattune) g.p.gattune[group] = [];
  g.emit('equip');
  return true;
}

/** Gathering tuning for a harvest of `skill` with the given active gathering nodes. */
export function gatherTuning(a: Set<string>, skill: SkillId) {
  const grp = gatherGroupOf(skill);
  const has = (id: string) => grp !== null && id.startsWith(grp + '_') && a.has(id);
  return {
    speed: has('hew_rhythm') || has('wild_still') ? 15 : 0,
    yieldPct: has('hew_split') || has('wild_eye') ? 10 : 0,
    spare: has('hew_spare') || has('wild_tend') ? 0.25 : 0,
    find: has('hew_seam') || has('wild_trove') ? 0.05 : 0,
    heart: has('hew_heart') ? 0.08 : 0,
    xpMul: has('hew_lore') || has('wild_lore') ? 1.2 : 1,
  };
}

/** The player's active gathering nodes across both groups. */
export function playerGatherSet(p: PlayerState): Set<string> {
  return new Set([...activeGatherAttunements(p, 'hew'), ...activeGatherAttunements(p, 'wild')]);
}

/** Material one tier above a node's yield, in the same skill (the top tier finds its own yield). */
export function nextTierFind(node: GatherNode): string {
  const up = NODE_DEFS.find((d) => d.skill === node.def.skill && d.tier === node.def.tier + 1);
  return up && MAT[up.yields] ? up.yields : node.def.yields;
}

// ---------------------------------------------------------------- adventurers

function strHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Which side of a pair an adventurer leans to: fighters favour offence (0), the cautious favour the other. */
function agentSide(a: AgentState, key: string, t: number): 0 | 1 {
  const lean = a.personality === 'grinder' || a.personality === 'hunter' ? 0.65 : a.personality === 'casual' ? 0.35 : 0.5;
  return (strHash(`${a.id}|${key}|${t}`) % 1000) / 1000 < lean ? 0 : 1;
}

/** An adventurer's combat attunements for their current weapon family (derived, so nothing extra is saved). */
export function agentAttunePicks(a: AgentState, fam: WeaponFamily): string[] {
  const pts = attunePoints(levelForXp(a.xp.combat ?? 0));
  return ATTUNE_TREES[fam].tiers.slice(0, pts).map((pair, t) => pair[agentSide(a, fam, t)].id);
}

/** An adventurer's gathering attunements for one group. */
export function agentGatherPicks(a: AgentState, group: GatherGroup): string[] {
  const pts = gatherPoints(gatherGroupLevel(a.xp, group));
  return GATHER_TREES[group].tiers.slice(0, pts).map((pair, t) => pair[agentSide(a, group, t)].id);
}

export function agentGatherSet(a: AgentState): Set<string> {
  return new Set([...agentGatherPicks(a, 'hew'), ...agentGatherPicks(a, 'wild')]);
}

/** Look up any attunement node (combat or gathering) by id. */
export function attuneNode(id: string): AttuneNode | undefined {
  for (const t of [...Object.values(ATTUNE_TREES), ...Object.values(GATHER_TREES)]) for (const pair of t.tiers) for (const n of pair) if (n.id === id) return n;
  return undefined;
}

// ---------------------------------------------------------------- save repair

/** Repair saved picks on load: unknown families/ids are dropped and picks above the unlocked tier are trimmed. */
export function sanitizeAttuneSave(p: any) {
  const fix = (key: 'attune' | 'gattune', trees: Record<string, { tiers: [AttuneNode, AttuneNode][] }>, pts: (k: string) => number) => {
    const raw = p[key];
    if (raw === undefined) return;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return void delete p[key];
    for (const k of Object.keys(raw)) {
      if (!trees[k]) delete raw[k];
      else raw[k] = cleanPicks(raw[k], trees[k].tiers, pts(k));
    }
  };
  const xp = p.xp ?? {};
  fix('attune', ATTUNE_TREES, () => attunePoints(levelForXp(xp.combat ?? 0)));
  fix('gattune', GATHER_TREES, (k) => gatherPoints(gatherGroupLevel(xp, k as GatherGroup)));
}
