import { MAT } from '../data/items';
import { levelForXp } from '../data/skills';
import { SNARE_CAP, SNARE_UNLOCKS, TRAP_TIER, TRAP_TIERS, type TrapTierDef } from '../data/trapping';
import { dist } from '../core/util';
import type { Game } from './game';
import { addMat, canAddMat } from './inventory';
import type { SnareState } from './state';
import type { Warren } from './world';

/**
 * Trapping: the player sets snares at warrens in the wilds. A set snare fills with catches over real time (ms
 * timestamps, so it keeps working while the game is closed) up to SNARE_CAP, and never loses what it holds.
 */

export function snareSlots(trappingXp: number): number {
  const l = levelForXp(trappingXp);
  return SNARE_UNLOCKS.filter((u) => l >= u).length;
}

export function warrenTier(w: Warren): TrapTierDef {
  return TRAP_TIER[w.tier] ?? TRAP_TIERS[0];
}

/** Catches waiting in a snare at real time `nowMs`. */
export function snareCatches(s: SnareState, tier: TrapTierDef, nowMs: number): number {
  const el = (nowMs - s.at) / 1000;
  if (!(el > 0)) return 0;
  return Math.min(SNARE_CAP, Math.floor(el / tier.every));
}

/** Seconds until the next catch (0 when full). */
export function snareNext(s: SnareState, tier: TrapTierDef, nowMs: number): number {
  if (snareCatches(s, tier, nowMs) >= SNARE_CAP) return 0;
  const el = Math.max(0, (nowMs - s.at) / 1000);
  return tier.every - (el % tier.every);
}

export function playerSnares(g: Game): SnareState[] {
  return (g.p.snares ??= []);
}

export function snareAt(g: Game, warren: number): SnareState | undefined {
  return playerSnares(g).find((s) => s.w === warren);
}

export type SnareView = { s: SnareState; warren: Warren; tier: TrapTierDef; catches: number; next: number; full: boolean };

export function snareViews(g: Game, nowMs = Date.now()): SnareView[] {
  const out: SnareView[] = [];
  for (const s of playerSnares(g)) {
    const warren = g.world.warrens[s.w];
    if (!warren) continue;
    const tier = warrenTier(warren);
    const catches = snareCatches(s, tier, nowMs);
    out.push({ s, warren, tier, catches, next: snareNext(s, tier, nowMs), full: catches >= SNARE_CAP });
  }
  return out;
}

const fmtLeft = (sec: number) => (sec >= 60 ? `${Math.ceil(sec / 60)}m` : `${Math.ceil(sec)}s`);

/**
 * Interact with a warren (the player must stand next to it): set a snare, empty a snare that holds catches
 * (it stays set), or lift an empty snare so it can go elsewhere. Returns what happened.
 */
export function tendWarren(g: Game, wi: number, nowMs = Date.now()): 'set' | 'collect' | 'lift' | 'none' {
  const w = g.world.warrens[wi];
  if (!w) return 'none';
  if (dist(g.p.x, g.p.y, w.x + 0.5, w.y + 0.5) > 1.9) return (g.toast('Stand next to the warren.', '#ff8080'), 'none');
  const tier = warrenTier(w);
  const snares = playerSnares(g);
  const mine = snares.find((s) => s.w === wi);
  if (!mine) {
    if (g.level('trapping') < tier.level) return (g.toast(`Requires Trapping level ${tier.level}`, '#ff8080'), 'none');
    const slots = snareSlots(g.p.xp.trapping ?? 0);
    if (snares.length >= slots) return (g.toast(`All ${slots} of your snares are set. Lift an empty one first.`, '#ff8080'), 'none');
    snares.push({ w: wi, at: nowMs });
    g.addXp('trapping', Math.round(tier.xp * 0.15));
    g.float(w.x + 0.5, w.y - 0.2, 'Snare set', '#e8d8a8');
    g.toast(`Snare set at the ${tier.name}. A catch every ${fmtLeft(tier.every)}.`, '#e8d8a8');
    g.emit('sfx', 'gather', 'herbalism');
    g.emit('snares');
    return 'set';
  }
  const n = snareCatches(mine, tier, nowMs);
  if (n <= 0) {
    snares.splice(snares.indexOf(mine), 1);
    g.float(w.x + 0.5, w.y - 0.2, 'Snare lifted', '#cccccc');
    g.toast(`You lift your snare (next catch was due in ${fmtLeft(snareNext(mine, tier, nowMs))}).`, '#cccccc');
    g.emit('snares');
    return 'lift';
  }
  let qty = 0;
  for (let k = 0; k < n; k++) qty += g.r.int(tier.yield[0], tier.yield[1]);
  // a better trapper wastes less of the catch
  if (g.r.chance(Math.min(0.5, (g.level('trapping') - tier.level) * 0.02))) qty++;
  if (!canAddMat(g.p.inv, tier.good, qty)) return (g.toast('Your bags are full!', '#ff7070'), 'none');
  addMat(g.p.inv, tier.good, qty);
  // keep partial progress toward the next catch unless the snare had filled up
  mine.at = n >= SNARE_CAP ? nowMs : mine.at + n * tier.every * 1000;
  g.p.stats.gathered += qty;
  g.float(w.x + 0.5, w.y - 0.2, `+${qty} ${MAT[tier.good].name}`, MAT[tier.good].color);
  g.addXp('trapping', tier.xp * n);
  g.emit('sfx', 'gather', 'herbalism');
  g.emit('inv');
  g.emit('snares');
  g.checkGoals();
  return 'collect';
}

// ------------------------------------------------------------------ simulated adventurers
/** Best warren tier an adventurer can work at this Trapping level. */
export function bestTrapTierFor(level: number): TrapTierDef {
  let best = TRAP_TIERS[0];
  for (const t of TRAP_TIERS) if (t.level <= level) best = t;
  return best;
}

/**
 * A trap line walked for `seconds` (live and offline): adventurers run many cheap snares along a line rather than a
 * few set ones, so their pace is comparable to wild gathering at the same tier.
 */
export function agentTrapYield(level: number, seconds: number, roll: number): { tier: TrapTierDef; qty: number; xp: number } {
  const t = bestTrapTierFor(level);
  // ~one good per 16 s of checking snares at the tier, a bit faster with skill
  const rate = (1 / 16) * (1 + Math.min(0.4, (level - t.level) * 0.01));
  const qty = Math.floor(seconds * rate * (0.6 + roll * 0.4));
  return { tier: t, qty, xp: qty * t.xp * 0.06 };
}
