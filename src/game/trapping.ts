import { MAT } from '../data/items';
import { levelForXp } from '../data/skills';
import { BAIT, BAITS_BY_WORTH, KITS_BY_WORTH, RARE_CATCH, SNARE_CAP, SNARE_KIT, SNARE_KITS, SNARE_UNLOCKS, TRAP_TIER, TRAP_TIERS, type SnareKitDef, type TrapTierDef } from '../data/trapping';
import { dist } from '../core/util';
import { mine as mineOf } from './actor';
import type { Game } from './game';
import { activeGatherAttunements } from './attune';
import { addMat, canAddMat, countMat, removeMat } from './inventory';
import { playerFieldLore, warrenLore, warrenTuning } from './lore';
import { noteHarvest, noteHaul } from './spoils';
import type { SnareState } from './state';
import type { Warren } from './world';
import { catchMul } from './works';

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

/** The crafted kit a snare is built from (undefined = plain snare). */
export function snareKit(s: SnareState): SnareKitDef | undefined {
  return s.k ? SNARE_KIT[s.k] : undefined;
}
/** Real seconds per catch for this snare at this warren tier (`mul`: ML4 works' fill speed at the warren, catchMul). */
export function snareEvery(s: SnareState, tier: TrapTierDef, mul = 1): number {
  return tier.every / (snareKit(s)?.speed ?? 1) / mul;
}
/** Catches this snare holds before it stops filling. */
export function snareCap(s: SnareState): number {
  return snareKit(s)?.cap ?? SNARE_CAP;
}

/** Catches waiting in a snare at real time `nowMs`. */
export function snareCatches(s: SnareState, tier: TrapTierDef, nowMs: number, mul = 1): number {
  const el = (nowMs - s.at) / 1000;
  if (!(el > 0)) return 0;
  return Math.min(snareCap(s), Math.floor(el / snareEvery(s, tier, mul)));
}

/** Seconds until the next catch (0 when full). */
export function snareNext(s: SnareState, tier: TrapTierDef, nowMs: number, mul = 1): number {
  if (snareCatches(s, tier, nowMs, mul) >= snareCap(s)) return 0;
  const el = Math.max(0, (nowMs - s.at) / 1000);
  const every = snareEvery(s, tier, mul);
  return every - (el % every);
}

/** Best snare kit in the bags (most catches per hour), if any. */
export function bestKitIn(g: Game): SnareKitDef | undefined {
  for (let i = KITS_BY_WORTH.length - 1; i >= 0; i--) if (countMat(g.p.inv, KITS_BY_WORTH[i].id) > 0) return KITS_BY_WORTH[i];
  return undefined;
}
/** Strongest bait in the bags, if any. */
function bestBaitIn(g: Game) {
  for (let i = BAITS_BY_WORTH.length - 1; i >= 0; i--) if (countMat(g.p.inv, BAITS_BY_WORTH[i].id) > 0) return BAITS_BY_WORTH[i];
  return undefined;
}
/** Bait the snare from the bags if it has no bait left. Returns the bait used, if any. */
function rebait(g: Game, s: SnareState): string | undefined {
  if (s.b && (s.bn ?? 0) > 0) return undefined;
  delete s.b;
  delete s.bn;
  const b = bestBaitIn(g);
  if (!b) return undefined;
  removeMat(g.p.inv, b.id, 1);
  s.b = b.id;
  s.bn = b.catches;
  return b.id;
}

/**
 * Roll what `n` catches from a snare give: regular goods, plus the rare critter's good now and then. Kit wear and
 * bait are spent. `roll` is the rng. Shared by the player's snares (and tests). `rareMul`: the warren's lore and the
 * curio shelf (Gathering 3).
 */
export function rollCatches(s: SnareState, tier: TrapTierDef, n: number, level: number, roll: { next(): number; int(a: number, b: number): number }, rareMul = 1) {
  const kit = snareKit(s);
  const bait = s.b ? BAIT[s.b] : undefined;
  let qty = 0;
  let rare = 0;
  for (let k = 0; k < n; k++) {
    const baited = !!bait && (s.bn ?? 0) > 0;
    const chance = RARE_CATCH * (kit?.rare ?? 1) * (baited ? bait!.rare : 1) * (1 + Math.min(0.5, (level - tier.level) * 0.01)) * rareMul;
    if (roll.next() < chance) rare++;
    else {
      qty += roll.int(tier.yield[0], tier.yield[1]);
      if (baited && roll.next() < bait!.extra) qty++;
    }
    if (baited) s.bn = (s.bn ?? 0) - 1;
  }
  if (s.b && !((s.bn ?? 0) > 0)) (delete s.b, delete s.bn);
  // a crafted kit wears back into a plain snare
  if (kit) {
    s.u = (s.u ?? kit.uses) - n;
    if (s.u <= 0) (delete s.k, delete s.u);
  }
  return { qty, rare, wornOut: !!kit && !s.k };
}

export function playerSnares(g: Game): SnareState[] {
  return (g.p.snares ??= []);
}

export function snareAt(g: Game, warren: number): SnareState | undefined {
  return playerSnares(g).find((s) => s.w === warren);
}

export type SnareView = { s: SnareState; warren: Warren; tier: TrapTierDef; catches: number; cap: number; next: number; full: boolean };

export function snareViews(g: Game, nowMs = Date.now()): SnareView[] {
  const out: SnareView[] = [];
  for (const s of playerSnares(g)) {
    const warren = g.world.warrens[s.w];
    if (!warren) continue;
    const tier = warrenTier(warren);
    const cm = catchMul(g, warren.x, warren.y);
    const catches = snareCatches(s, tier, nowMs, cm);
    const cap = snareCap(s);
    out.push({ s, warren, tier, catches, cap, next: snareNext(s, tier, nowMs, cm), full: catches >= cap });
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
  const cm = catchMul(g, w.x, w.y);
  const snares = playerSnares(g);
  const mine = snares.find((s) => s.w === wi);
  if (!mine) {
    if (g.level('trapping') < tier.level) return (g.toast(`Requires Trapping level ${tier.level}`, '#ff8080'), 'none');
    const slots = snareSlots(g.p.xp.trapping ?? 0);
    if (snares.length >= slots) return (g.toast(`All ${slots} of your snares are set. Lift an empty one first.`, '#ff8080'), 'none');
    const s: SnareState = { w: wi, at: nowMs };
    const kit = bestKitIn(g);
    if (kit) {
      removeMat(g.p.inv, kit.id, 1);
      s.k = kit.id;
      s.u = kit.uses;
    }
    const bait = rebait(g, s);
    snares.push(s);
    g.addXp('trapping', Math.round(tier.xp * 0.15));
    g.float(w.x + 0.5, w.y - 0.2, kit ? MAT[kit.id].name : 'Snare set', '#e8d8a8');
    g.toast(`${kit ? MAT[kit.id].name : 'Snare'} set at the ${tier.name}${bait ? `, baited with ${MAT[bait].name}` : ''}. A catch every ${fmtLeft(snareEvery(s, tier, cm))}.`, '#e8d8a8');
    g.emit('inv');
    g.emit('sfx', 'gather', 'herbalism');
    g.emit('snares');
    return 'set';
  }
  const n = snareCatches(mine, tier, nowMs, cm);
  if (n <= 0) {
    // an untouched kit (no catches taken yet) folds back into the bags, bait and all
    const kit = snareKit(mine);
    const fresh = kit && (mine.u ?? kit.uses) >= kit.uses;
    if (fresh && !canAddMat(g.p.inv, kit.id, 1)) return (g.toast('Your bags are full!', '#ff7070'), 'none');
    if (fresh) addMat(g.p.inv, kit.id, 1);
    const bait = mine.b && BAIT[mine.b] && (mine.bn ?? 0) >= BAIT[mine.b].catches ? mine.b : undefined;
    if (bait && canAddMat(g.p.inv, bait, 1)) addMat(g.p.inv, bait, 1);
    snares.splice(snares.indexOf(mine), 1);
    g.float(w.x + 0.5, w.y - 0.2, 'Snare lifted', '#cccccc');
    g.toast(`You lift your ${kit ? MAT[kit.id].name : 'snare'}${fresh ? ' and pack it away' : ''} (next catch was due in ${fmtLeft(snareNext(mine, tier, nowMs, cm))}).`, '#cccccc');
    g.emit('inv');
    g.emit('snares');
    return 'lift';
  }
  if (!canAddMat(g.p.inv, tier.good, n * (tier.yield[1] + 1) + 1) || !canAddMat(g.p.inv, tier.rareGood, n)) return (g.toast('Your bags are full!', '#ff7070'), 'none');
  const every = snareEvery(mine, tier, cm);
  const full = n >= snareCap(mine);
  const kitName = mine.k ? MAT[mine.k].name : '';
  const lt = warrenTuning(g.s, tier.tier, mineOf(g));
  const r = rollCatches(mine, tier, n, g.level('trapping'), g.r, lt.rareMul);
  let qty = r.qty;
  // a better trapper wastes less of the catch
  if (g.r.chance(Math.min(0.5, (g.level('trapping') - tier.level) * 0.02))) qty++;
  // Gathering 3: one who knows the warren gets a little more out of each catch (room allowing)
  if (lt.extra > 0) {
    let more = 0;
    for (let k = 0; k < n; k++) if (g.r.chance(lt.extra)) more++;
    if (more && canAddMat(g.p.inv, tier.good, qty + more)) qty += more;
  }
  const wild = activeGatherAttunements(g.p, 'wild');
  if (wild.has('wild_snare') && qty > 0) {
    const extra = Math.max(1, Math.floor(qty * 0.25));
    if (canAddMat(g.p.inv, tier.good, qty + extra)) qty += extra;
  }
  if (qty > 0) addMat(g.p.inv, tier.good, qty);
  const kind = warrenLore(tier.tier)?.node ?? '';
  noteHarvest(g, kind, n);
  if (r.rare > 0) {
    noteHaul(g, kind, tier.rareGood, r.rare, r.rare);
    addMat(g.p.inv, tier.rareGood, r.rare);
    g.say('', `A ${tier.rareCritter} was in your snare! +${r.rare} ${MAT[tier.rareGood].name}`, 'loot', MAT[tier.rareGood].color);
    g.float(w.x + 0.5, w.y - 0.9, `+${r.rare} ${MAT[tier.rareGood].name}`, MAT[tier.rareGood].color);
  }
  // keep partial progress toward the next catch unless the snare had filled up
  mine.at = full ? nowMs : mine.at + n * every * 1000;
  if (r.wornOut) {
    // the worn kit becomes a plain snare: restart its timer so the slower pace never eats into a waiting catch
    mine.at = nowMs;
    g.toast(`Your ${kitName} wore out; a plain snare stays set.`, '#cccccc');
  }
  const bait = rebait(g, mine);
  if (bait) g.toast(`Snare re-baited with ${MAT[bait].name}.`, '#e8d8a8');
  g.p.stats.gathered += qty + r.rare;
  if (qty > 0) g.float(w.x + 0.5, w.y - 0.2, `+${qty} ${MAT[tier.good].name}`, MAT[tier.good].color);
  g.addXp('trapping', Math.round((tier.xp * n + r.rare * tier.xp * 3) * (wild.has('wild_lore') ? 1.2 : 1) * lt.xpMul));
  playerFieldLore(g, warrenLore(tier.tier), n, w.x, w.y);
  if (qty > 0) g.act('gather', tier.good, qty);
  if (r.rare > 0) g.act('gather', tier.rareGood, r.rare);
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
  if (!(seconds > 0)) return { tier: t, qty: 0, xp: 0 };
  // ~one good per 16 s of checking snares at the tier, a bit faster with skill
  const rate = (1 / 16) * (1 + Math.min(0.4, (level - t.level) * 0.01));
  const qty = Math.floor(seconds * rate * (0.6 + roll * 0.4));
  return { tier: t, qty, xp: qty * t.xp * 0.06 };
}

/** Best snare kit an adventurer would buy at this Trapping level (sturdier wire for the harder dens). */
export function agentKitWant(level: number): SnareKitDef {
  return level >= 30 ? SNARE_KITS[2] : level >= 15 ? SNARE_KITS[1] : SNARE_KITS[0];
}

/**
 * An adventurer's trap line for `seconds` with what is in their bag: the best kit carried speeds the line up (and
 * wears out over about half an hour of checking), bait carried sweetens it (a portion lasts a couple of minutes).
 * Rare critter goods turn up like the player's. Mutates the bag; returns what was caught and what was used up.
 */
export function agentTrapLine(
  bag: Record<string, number>,
  level: number,
  seconds: number,
  r: { next(): number; chance(p: number): boolean },
): { tier: TrapTierDef; qty: number; rare: number; xp: number; kitWorn?: string; bait?: string } {
  let kit: SnareKitDef | undefined;
  for (const k of KITS_BY_WORTH) if ((bag[k.id] ?? 0) > 0) kit = k;
  let bait: (typeof BAITS_BY_WORTH)[number] | undefined;
  for (const b of BAITS_BY_WORTH) if ((bag[b.id] ?? 0) > 0) bait = b;
  const y = agentTrapYield(level, seconds * (kit?.speed ?? 1), r.next());
  const take = (id: string) => {
    bag[id]--;
    if (bag[id] <= 0) delete bag[id];
  };
  let qty = y.qty;
  if (bait && qty > 0) qty += Math.floor(qty * bait.extra * 0.5 + r.next());
  const exp = y.qty * RARE_CATCH * 0.5 * (kit?.rare ?? 1) * (bait?.rare ?? 1);
  const rare = Math.floor(exp + r.next());
  let kitWorn: string | undefined;
  if (!(seconds > 0)) seconds = 0;
  if (kit && r.chance(Math.min(1, seconds / 1800))) (take(kit.id), (kitWorn = kit.id));
  let used: string | undefined;
  if (bait && r.chance(Math.min(1, seconds / 120))) (take(bait.id), (used = bait.id));
  if (qty > 0) bag[y.tier.good] = (bag[y.tier.good] ?? 0) + qty;
  if (rare > 0) bag[y.tier.rareGood] = (bag[y.tier.rareGood] ?? 0) + rare;
  return { tier: y.tier, qty, rare, xp: y.xp * (qty / Math.max(1, y.qty)) + rare * y.tier.xp * 0.2, kitWorn, bait: used };
}
