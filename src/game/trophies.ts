/**
 * Trophies (docs/design/items2.md §4.1, §4.5): the thing a boss, a camp's leader or a named beast leaves of its own.
 * They fall by bookdrops.ts; here is what becomes of them beside their own row. **Any of them carves into a finished
 * talisman** (`recarve` on its entry, talismanry.ts); adventurers who carve bid for one of their talisman's tier and do so.
 * **Sabeth's collectors**: once a realm day the Trading Post has a buyer for one trophy the player has come by before,
 * at 1.3 times its worth. No dice of the realm's: who asks for what is a hash of the day.
 */
import { BOOK_RECARVE, ITEM } from '../data/itembook';
import { CAMP_KINDS } from '../data/monsters';
import { MAT } from '../data/items';
import { COLLECTOR_ANY, COLLECTOR_LINES, TROPHY_LINES } from '../data/namesaid';
import { levelForXp } from '../data/skills';
import { WORLD_BOSS } from '../data/worldbosses';
import { RNG } from '../core/rng';
import { refOf } from './actor';
import { ownRoll } from './bookdrops';
import { shutHere } from './bookfolk';
import type { Game } from './game';
import { countMat, removeMat } from './inventory';
import { realmDay } from './ruins';
import type { AgentState, PlayerState } from './state';
import { patternOf, recarve, recarveBlock, recarveCost } from './talismanry';

export const isTrophy = (id: string): boolean => Object.hasOwn(BOOK_RECARVE, id);

// ------------------------------------------------------------------ Sabeth's collectors
const PAYS = 1.3;
const SALT = 0x5abe7;

/** The player has come by this good: a trophy is remembered. */
export function noteTrophy(p: PlayerState, id: string): void {
  if (!isTrophy(id)) return;
  const t = (p.trophies ??= { had: [] });
  if (!t.had.includes(id)) t.had.push(id);
}

export const collectorsPay = (id: string): number => Math.round(MAT[id].baseValue * PAYS);
/** What a collector asks the acting player for today, or null: they have had none, or have sold today's. */
export function collectorsAsk(g: Game): { id: string; pay: number; line: string } | null {
  const t = g.p.trophies;
  const day = realmDay(g.now);
  if (!t?.had.length || t.sold === day) return null;
  // (by the day alone, over what they have had: a trophy come by today may change who asks)
  const id = t.had[Math.floor(ownRoll(g.s.seed, refOf(g), day, SALT) * t.had.length)];
  return MAT[id] ? { id, pay: collectorsPay(id), line: (COLLECTOR_LINES[id] ?? COLLECTOR_ANY).replace('{trophy}', MAT[id].name) } : null;
}

/** Hand today's trophy to Sabeth. The gold paid (0: nothing changed hands). */
export function sellTrophy(g: Game, id: string): number {
  const ask = collectorsAsk(g);
  if (!ask || ask.id !== id || !g.nearStation('market', 4.5) || countMat(g.p.inv, id) < 1) return 0;
  removeMat(g.p.inv, id, 1);
  g.p.trophies!.sold = realmDay(g.now);
  g.credit(refOf(g), ask.pay, 'vendor');
  g.ledger('in', 'collector', ask.pay);
  g.float(g.p.x, g.p.y - 1, `+${ask.pay}g`, '#ffd700');
  g.toast(`Sabeth passes your ${MAT[id].name} to the buyer (+${ask.pay}g).`, '#ffd700');
  g.emit('inv');
  g.checkGoals();
  return ask.pay;
}

// ------------------------------------------------------------------ adventurers
/** A purse this many times a trophy's worth, before they bid for one. */
const PURSE = 6;

/** The worn talisman of theirs a trophy of its tier would carve into, now. */
function toCarve(a: AgentState): { slot: 'amulet' | 'ring'; tier: number; cost: number } | null {
  const lvl = levelForXp(a.xp.talismanry);
  for (const slot of ['amulet', 'ring'] as const) {
    const it = a.gear[slot];
    const t = it?.virtue ? patternOf(it) : undefined;
    // (the fee as their fangs' re-carving asks it: a quarter of the purse at most)
    if (it && t && recarveBlock(it, lvl, a.gold / 4, 1) === null) return { slot, tier: t.tier, cost: recarveCost(it) };
  }
  return null;
}
const OF_TIER: Record<number, string[]> = {};
for (const id in BOOK_RECARVE) (OF_TIER[ITEM[id].tier] ??= []).push(id);
const ANY = Object.keys(BOOK_RECARVE).length > 0;

/** Before they trade: one who holds a trophy of their talisman's tier carves it in (Sim.tradeAtPost). */
export function agentCarveTrophy(g: Game, a: AgentState): void {
  const c = ANY ? toCarve(a) : null;
  const id = c && OF_TIER[c.tier]?.find((x) => a.bag[x] > 0);
  if (!c || !id) return;
  const it = a.gear[c.slot]!;
  if (--a.bag[id] <= 0) delete a.bag[id];
  a.gold -= c.cost;
  g.ledger('out', 'recarve', c.cost);
  recarve(new RNG(Math.floor(ownRoll(g.s.seed, a.id, g.now, SALT + 2) * 4294967296)), it, levelForXp(a.xp.talismanry), id);
  g.sim.restat(a);
  g.sim.recordDeed(a, `Re-carved the virtue of [${it.name}] with a ${MAT[id].name}.`);
}

/** They bid for one trophy, up to its worth, onto the maps Sim.tradeAtPost is filling: one on sale first, else one of the day's choice. */
export function trophyWants(g: Game, a: AgentState, needs: Record<string, number>, priceCap: Record<string, number>, onSale: (mat: string) => boolean): void {
  const c = ANY ? toCarve(a) : null;
  if (!c) return;
  const shut = shutHere(g.chunked);
  const ids = (OF_TIER[c.tier] ?? []).filter((id) => !shut.has(id) && a.gold >= PURSE * MAT[id].baseValue);
  if (!ids.length) return;
  const id = ids.find(onSale) ?? ids[Math.floor(ownRoll(g.s.seed, a.id, realmDay(g.now), SALT + 4) * ids.length)];
  needs[id] = Math.max(needs[id] ?? 0, 1);
  priceCap[id] = Math.max(priceCap[id] ?? 0, MAT[id].baseValue);
}

const SAID = new WeakMap<Game, number>();
/** An adventurer came by a boss's own thing: told where it is heard, once in a while (bookdrops.ts agentSpoils; `boss` as itembook.ts writes it). */
export function tellTrophy(g: Game, a: AgentState, id: string, boss: string): void {
  if (!isTrophy(id) || g.sim.isQuiet || g.now - (SAID.get(g) ?? -Infinity) < 150) return;
  const name = boss.startsWith('camp:') ? CAMP_KINDS.find((k) => `camp:${k.zone}` === boss)?.leaderName : boss.startsWith('rift:') ? boss.slice(5) : WORLD_BOSS[boss]?.name;
  SAID.set(g, g.now);
  g.sim.sayNamed(a, TROPHY_LINES, { boss: name ?? 'the warden', trophy: MAT[id].name });
}

/** Repairs what a loaded player holds of this module's and of lures.ts: ids this build knows, sound numbers. */
export function sanitizeTrophies(p: PlayerState): void {
  const t = p.trophies as unknown as { had?: unknown; sold?: unknown } | undefined;
  if (t !== undefined) {
    const had = t && typeof t === 'object' && Array.isArray(t.had) ? [...new Set(t.had.filter((x): x is string => typeof x === 'string' && isTrophy(x)))] : [];
    if (had.length) p.trophies = { had, ...(Number.isFinite(t.sold) && { sold: t.sold as number }) };
    else delete p.trophies;
  }
  if (p.lureAt !== undefined && !Number.isFinite(p.lureAt)) delete p.lureAt;
}
