import type { RNG } from '../core/rng';
import { clamp, dist } from '../core/util';
import type { Item } from '../data/items';
import { ELITE_BASE, ELITE_CHANCE, ELITE_COLOR, ELITE_LOOT, ELITE_MIN_LEVEL, ELITE_MOD, ELITE_MODS, eliteFirstName, type EliteModId } from '../data/elites';
import type { MonsterDef } from '../data/monsters';
import { ELITE_FANG, FANG_CHANCE } from '../data/talismans';
import { BEAST_TUNING } from '../data/beastlore';
import { isMe } from './actor';
import { noteDrop, rollCarried } from './beastlore';
import { makeItem, randomDrop } from './loot';
import { seenOnRoad } from './roundseen';
import { rollSpecialDrop } from './sets';
import type { Game, Monster, Ref } from './game';
import { calledBy, fangSure } from './lures';
import { PAY_MIN_SHARE, forPlayersNear, type Payee } from './shares';

/** Runtime elite data attached to a Monster (monsters are not saved, so neither is this). */
export interface EliteInfo {
  mods: EliteModId[];
  title: string;
  /** Current absorb shield (warded). */
  shield: number;
  shieldTimer: number;
  enraged: boolean;
  /** Multiplier on the attack interval. */
  atkMul: number;
  color: string;
  /** World seconds it was called at by a lure (lures.ts): it flares up for a moment. */
  called?: number;
}

export function hasMod(m: Monster, id: EliteModId): boolean {
  return !!m.elite && m.elite.mods.includes(id);
}

/** Pick 1-2 distinct modifiers and a title. Deterministic for a given RNG state. */
export function rollEliteMods(r: RNG): { mods: EliteModId[]; title: string } {
  const n = r.chance(0.35) ? 2 : 1;
  const pool = ELITE_MODS.map((m) => m.id);
  const mods: EliteModId[] = [];
  while (mods.length < n) {
    const id = r.pick(pool);
    if (!mods.includes(id)) mods.push(id);
  }
  const first = eliteFirstName((a) => r.pick(a));
  const title = `${first} the ${r.pick(ELITE_MOD[mods[0]].epithets)}`;
  return { mods, title };
}

/**
 * Rolled elites on Realm 2.0's big map (chunked realms): 1 spawn in 80, not the solo 1 in 25. Its land is ~16 times the
 * solo map with the same haunts per tile, so 1 in 25 put dozens of named elites within sight of a road.
 */
export const REALM2_ELITE_CHANCE = 1 / 80;

/** Should a fresh spawn of this level become an elite? (`chance`: the big map's rate; one roll either way.) */
export function shouldBeElite(r: RNG, level: number, def: MonsterDef, chance = ELITE_CHANCE): boolean {
  if (level < ELITE_MIN_LEVEL || def.shape === 'boss') return false;
  return r.chance(chance);
}

/** Turn a freshly spawned monster into an elite (mutates stats). */
export function applyElite(m: Monster, mods: EliteModId[], title: string) {
  let hpMul = ELITE_BASE.hpMul;
  let dmgMul = ELITE_BASE.dmgMul;
  let armorMul = 1;
  let speedMul = 1;
  let atkMul = 1;
  for (const id of mods) {
    const d = ELITE_MOD[id];
    hpMul *= d.hpMul ?? 1;
    dmgMul *= d.dmgMul ?? 1;
    armorMul *= d.armorMul ?? 1;
    speedMul *= d.speedMul ?? 1;
    atkMul *= d.atkMul ?? 1;
  }
  m.maxHp = Math.round(m.maxHp * hpMul);
  m.hp = m.maxHp;
  m.dmg *= dmgMul;
  m.armor = Math.round(m.armor * armorMul);
  m.xp = Math.round(m.xp * ELITE_BASE.xpMul * (mods.length > 1 ? 1.3 : 1));
  m.gold = Math.round(m.gold * ELITE_BASE.goldMul);
  m.size *= ELITE_BASE.sizeMul;
  // Clone the def so speed/aggro changes never leak into the shared monster data.
  m.def = { ...m.def, speed: m.def.speed * speedMul, aggro: Math.max(m.def.aggro, ELITE_BASE.minAggro) };
  m.name = title;
  m.elite = {
    mods,
    title,
    shield: mods.includes('warded') ? Math.round(m.maxHp * 0.2) : 0,
    shieldTimer: 0,
    enraged: false,
    atkMul,
    color: ELITE_MOD[mods[0]].color,
  };
}

/** Maybe promote a spawn; returns true if it became an elite. */
export function maybeElite(r: RNG, m: Monster, chance = ELITE_CHANCE, calm = false): boolean {
  if (!shouldBeElite(r, m.level, m.def, chance)) return false;
  const { mods, title } = rollEliteMods(r);
  // (on ground where none may rise the roll is still made, so everyone else's luck stays as it was)
  if (calm) return false;
  applyElite(m, mods, title);
  return true;
}

/** Warded shield soaks damage first. Returns the damage that reaches HP. */
export function eliteAbsorb(m: Monster, amount: number): number {
  const e = m.elite;
  if (!e || e.shield <= 0) return amount;
  const soak = Math.min(e.shield, amount);
  e.shield -= soak;
  if (e.shield <= 0) e.shieldTimer = 9;
  return amount - soak;
}

/** Per-frame behaviour: frenzy and shield regeneration. */
export function eliteTick(m: Monster, dt: number) {
  const e = m.elite;
  if (!e) return;
  if (e.mods.includes('frenzied') && !e.enraged && m.hp < m.maxHp * 0.4) {
    e.enraged = true;
    m.dmg *= 1.5;
    e.atkMul *= 0.7;
  } else if (e.enraged && m.hp >= m.maxHp) {
    // leashed back home and fully healed: calm down
    e.enraged = false;
    m.dmg /= 1.5;
    e.atkMul /= 0.7;
  }
  if (e.mods.includes('warded') && e.shield <= 0) {
    e.shieldTimer -= dt;
    if (e.shieldTimer <= 0) e.shield = Math.round(m.maxHp * 0.2);
  }
}

/** Called after an elite lands a hit for `dmg`. */
export function eliteOnHit(m: Monster, dmg: number) {
  if (hasMod(m, 'vampiric')) m.hp = Math.min(m.maxHp, m.hp + dmg * 0.35);
}

/** Extra gear for a player elite kill: first piece is at least magic. `w` under 1: each piece past the first by that chance. */
export function eliteLoot(r: RNG, level: number, magicFind: number, lean?: readonly string[], w = 1): Item[] {
  const out: Item[] = [];
  for (let i = 0; i < ELITE_LOOT.items; i++) {
    if (i > 0 && w < 1 && !r.chance(w)) continue;
    const ilvl = clamp(level + r.int(0, 2), 1, 999);
    let it = randomDrop(r, ilvl, magicFind, ELITE_LOOT.rarityBonus, lean);
    if (i === 0 && it.rarity < 1) it = makeItem(r, it.base, it.tier, it.ilvl, 1);
    out.push(it);
  }
  return out;
}

/** The Long Round's card (roundseen.ts): the adventurer who struck the elite down, else the one with the biggest share. No rng. */
function seenOnElites(g: Game, m: Monster, killer: Ref) {
  let a = g.sim.byId(killer);
  if (!a) {
    let total = 0;
    for (const v of m.contrib.values()) total += v;
    let top = total * PAY_MIN_SHARE;
    for (const [ref, v] of m.contrib) {
      const other = v >= top ? g.sim.byId(ref) : undefined;
      if (other) (a = other), (top = v);
    }
  }
  if (a) seenOnRoad(g, 'edge', a.name);
}

/**
 * Death hook: volatile burst, extra loot and the announcement. Called from Game.killMonster with the paid players
 * (shares.ts `killPayees`; solo: the player, or nobody). The burst hurts every player within 2.5 tiles; each payee
 * gets the whole spoils block as the acting player (Build plan S3.2 section 4); the player of a company (`got`) the first
 * piece whole and each other part by the chance of their weight (docs/design/realm-parties.md §2.5).
 */
export function onEliteDeath(g: Game, m: Monster, killer: Ref, pay: readonly Payee[]) {
  const e = m.elite;
  if (!e) return;
  seenOnElites(g, m, killer);
  if (e.mods.includes('volatile')) {
    g.addFx('quake', m.x, m.y);
    const dmg = m.dmg * 1.4;
    forPlayersNear(g, m.x, m.y, 2.5, () => g.hurtPlayer(dmg, m.level, m.name));
    for (const a of g.sim.agents) if (a.online && a.hp > 0 && dist(m.x, m.y, a.x, a.y) < 2.5) g.sim.hurtAgent(a.id, dmg, m);
  }
  for (const { a, part: w = 1, got } of pay) {
    const part = () => w >= 1 || g.r.chance(w); // (whole: no roll)
    g.withActor(a, () => {
      const pieces = eliteLoot(g.r, m.level, g.stats.magicFind, m.def.lean, w);
      for (const it of pieces) {
        g.dropLoot(m.x + g.r.range(-0.7, 0.7), m.y + g.r.range(-0.7, 0.7), { kind: 'item', item: it }, 0);
        noteDrop(g, m, it.base);
      }
      const sp = part() ? rollSpecialDrop(g.r, clamp(m.level + 1, 1, 999), 'elite', g.stats.magicFind) : null;
      if (sp) g.dropLoot(m.x, m.y + 0.5, { kind: 'item', item: sp }, 0);
      // the unique its kind may carry (monster lore), rolled after today's; no roll, no dry kill
      const carried = part() ? rollCarried(g, m) : null;
      if (carried) g.dropLoot(m.x, m.y + 0.5, { kind: 'item', item: carried }, 0);
      // (noted after both rolls: a carried unique that fell leaves the kind's dry count at 0, whatever the roll above added)
      if (sp) noteDrop(g, m, sp.uniqueId ?? sp.base);
      if (carried) noteDrop(g, m, carried.uniqueId ?? carried.base);
      if (got) got.gear += pieces.length + (sp ? 1 : 0) + (carried ? 1 : 0);
      // its goods: the first row (and every row while eliteRow is 0, and a named beast's) sure, at twice its most
      const again = m.def.regional ? 0 : BEAST_TUNING.eliteRow;
      for (let i = 0; i < m.def.drops.length; i++) {
        const d = m.def.drops[i];
        if (d.late) continue; // (rolled once, with the kill: bookdrops.ts)
        const sure = i === 0 || !again;
        if (sure ? !part() : !g.r.chance(d.chance * again * w)) continue;
        g.dropLoot(m.x + g.r.range(-0.5, 0.5), m.y + g.r.range(-0.5, 0.5), { kind: 'mat', id: d.id, qty: sure ? d.max * ELITE_LOOT.matMul : g.r.int(d.min, d.max) }, 0);
        noteDrop(g, m, d.id);
      }
      // its fang, for the Trophy Lodge (Talismanry 2)
      // (an elite they called for a quest that waits on it: sure; the roll is made all the same)
      if (g.r.chance(FANG_CHANCE * w) || fangSure(g, m)) {
        g.dropLoot(m.x + g.r.range(-0.4, 0.4), m.y + 0.4, { kind: 'mat', id: ELITE_FANG, qty: 1 }, 0);
        noteDrop(g, m, ELITE_FANG);
      }
      const who = isMe(g, killer) ? 'You slew' : 'You helped slay';
      g.say('', `${who} the elite ${m.def.name}, ${m.name}!`, 'event', ELITE_COLOR, true);
      g.p.stats.eliteKills = (g.p.stats.eliteKills ?? 0) + 1;
      g.sim.reactToPlayerElite(m);
      if (calledBy(g, m)) g.act('kill', 'lured');
    });
  }
}
