import { clamp, dist } from '../core/util';
import { RARITY_NAMES } from '../data/items';
import { randomDrop } from './loot';
import type { Game, Monster } from './game';
import type { AgentState } from './state';
import { isMe, refOf } from './actor';

/**
 * Party 2.0 rewards (N4): what a party gives the player, and keeps fair.
 *
 * - Gold purse: monster gold the player picks up in the overworld gives each partymate close by a small cut, and
 *   each kill a partymate makes close to the player gives the player the same cut of its gold. Pure transfers: the
 *   realm's gold only enters once (ledger 'monster gold'), so a party never creates gold. Even groups come out even.
 * - Own rolls: a kill the player is credited for also gives each partymate close by their own gear roll, into their
 *   own bags. The player's drops are untouched (never worse than solo).
 * - Recap: while the player is in a party a tally runs (kills, combat XP, gold in and out, partymates' finds, rolls
 *   won); when the player leaves or the party disbands, a recap line sums it up.
 * Below the Hollow Stair the companions' own cut (delveallies.ts) applies instead.
 */
export const PARTY_SHARE = {
  /** Each partymate close by takes this share of the gold the player picks up; the player gets it of theirs. */
  goldCut: 0.1,
  /** Chance a partymate close by gets a gear roll of their own when the player is credited with a kill. */
  mateGear: 0.12,
  /** Partymates within this distance of the player share (same as kill XP sharing). */
  range: 14,
  /** A recap is only written for a party that lasted this long or saw a kill (seconds). */
  recapMin: 30,
};

export interface PartyTally {
  since: number;
  kills: number;
  /** The player's combat XP when the tally started. */
  xp0: number;
  goldIn: number;
  goldOut: number;
  /** Gear partymates found on their own rolls. */
  mateLoot: number;
  /** Party rolls the player won. */
  won: number;
}

export function newTally(g: Game): PartyTally {
  return { since: g.now, kills: 0, xp0: g.p.xp.combat, goldIn: 0, goldOut: 0, mateLoot: 0, won: 0 };
}

/** The player's partymates standing close to the player in the overworld (none below ground or when down). */
export function matesNearPlayer(g: Game): AgentState[] {
  const P = g.sim?.parties;
  const p = P?.playerParty;
  if (!p || g.delve || g.p.hp <= 0) return [];
  const out: AgentState[] = [];
  for (const id of p.members) {
    if (isMe(g, id)) continue;
    const a = g.sim.byId(id);
    if (a && a.online && a.hp > 0 && dist(a.x, a.y, g.p.x, g.p.y) < PARTY_SHARE.range) out.push(a);
  }
  return out;
}

/** The player picked up `gold`: partymates close by take their cut. Returns the gold given away. */
export function partyGoldCut(g: Game, gold: number): number {
  if (gold <= 0) return 0;
  const mates = matesNearPlayer(g);
  if (!mates.length) return 0;
  const cut = Math.floor(gold * PARTY_SHARE.goldCut);
  if (cut <= 0) return 0;
  for (const a of mates) a.gold += cut;
  const out = cut * mates.length;
  const t = g.sim.parties.playerParty?.tally;
  if (t) t.goldOut += out;
  return out;
}

/** A partymate killed `m` close to the player: the player gets their cut of its gold (a transfer). */
export function mateKillGold(g: Game, k: AgentState, m: Monster) {
  if (g.delve || g.p.hp <= 0 || dist(k.x, k.y, g.p.x, g.p.y) >= PARTY_SHARE.range) return;
  const cut = Math.min(Math.floor(k.gold), Math.floor(m.gold * PARTY_SHARE.goldCut));
  if (cut <= 0) return;
  k.gold -= cut;
  g.credit(refOf(g), cut, 'party');
  g.float(g.p.x, g.p.y - 1, `+${cut}g (party)`, '#ffd700', false, true);
  const t = g.sim.parties.playerParty?.tally;
  if (t) t.goldIn += cut;
}

/** The player was credited with `m`: partymates close by roll for gear of their own (the player's drops stay theirs). */
export function mateOwnRolls(g: Game, m: Monster) {
  // boss spoils are already shared out per contributor
  if (m.boss || m.worldBoss) return;
  const mates = matesNearPlayer(g);
  if (!mates.length) return;
  const t = g.sim.parties.playerParty?.tally;
  for (const a of mates) {
    if (!g.r.chance(PARTY_SHARE.mateGear)) continue;
    const it = randomDrop(g.r, clamp(m.level + g.r.int(-1, 2), 1, 999), g.sim.stats(a).magicFind, 0, m.def.lean);
    if (it.rarity > a.bestDrop) a.bestDrop = it.rarity;
    g.giveItem(a.id, it);
    if (t) t.mateLoot++;
    // a real find, said on the party channel
    if (it.rarity >= 2) g.say(a.name, g.r.pick([`got my own drop: [${it.name}]. ty for the pull!`, `${RARITY_NAMES[it.rarity]} [${it.name}] for me, nice`, `[${it.name}]! partying pays`]), 'party', '#9fd8ff');
  }
}

/** The recap of a tally, or null when nothing happened worth telling. */
export function recapLine(g: Game, t: PartyTally): string | null {
  const secs = g.now - t.since;
  if (secs < PARTY_SHARE.recapMin && t.kills === 0) return null;
  const mins = Math.max(1, Math.round(secs / 60));
  const xp = Math.max(0, Math.round(g.p.xp.combat - t.xp0));
  const bits = [`${t.kills} kill${t.kills === 1 ? '' : 's'}`, `+${xp} combat XP`];
  if (t.goldIn || t.goldOut) bits.push(`${t.goldIn}g shared to you, ${t.goldOut}g shared out`);
  if (t.mateLoot) bits.push(`partymates found ${t.mateLoot} item${t.mateLoot === 1 ? '' : 's'} of their own`);
  if (t.won) bits.push(`you won ${t.won} roll${t.won === 1 ? '' : 's'}`);
  return `Party recap (${mins} min): ${bits.join(', ')}.`;
}
