import { RNG } from '../core/rng';
import { AFTERMATH, AFTERMATH_COLOR, AFTERMATH_EVENT, AFTERMATH_GAP, AFTERMATH_LIFE, AFTERMATH_MAX, AFTERMATH_POST, AFTERMATH_PREMIUM, AFTERMATH_QTY, type AftermathKind } from '../data/aftermath';
import { ZONES } from '../data/monsters';
import { MAX_CONTRACTS, PATRON_BY_ID, contractTitle, noticesSeen, priced, type Contract } from './contracts';
import type { Game } from './game';

/**
 * Aftermath orders (loops ML1): combat events turn into crafting demand. When a world boss falls, a monster camp is
 * cleared or a caravan is plundered, the town posts an urgent order for crafted goods (food, draughts, planks, bars
 * of the event zone's tier) on the Contract Board for a few hours, paid like a request with a small premium.
 * Adventurers look at these more often than at plain requests (contracts.ts agentsTakeContracts), so the realm
 * reacts. Hooks: worldboss.ts recordKill, camps.ts clearCamp, caravans.ts plunder / coarseTrip (live and offline).
 *
 * Saved: the order itself is a plain Contract with `from`/`why`; ContractsState.aftermathAt/aftermaths/aftermathFilled
 * (all optional). Faucet guard: one posting per AFTERMATH_GAP realm-wide, at most AFTERMATH_MAX open, and an open
 * order takes a board slot a plain request would have used.
 */

/** The goods asked for an event of `kind` in `zone` (tier = the zone's, 1..4). Exported for tests. */
export function aftermathGoods(kind: AftermathKind, zone: number, pick: number): { mat: string; why: string; patron: string } {
  const def = AFTERMATH[kind];
  const need = def.needs[pick % def.needs.length];
  const tier = Math.max(1, Math.min(4, zone | 0));
  return { mat: need.goods[tier - 1], why: need.why, patron: need.patron };
}

/**
 * An event happened: maybe post an aftermath order. `name` names the boss / camp / raiders for the board line.
 * Returns the order, or null (rate-limited, board full, or the roll said no). Its own rng: no other stream moves.
 */
export function postAftermath(g: Game, kind: AftermathKind, zone: number, name: string): Contract | null {
  const s = g.s;
  const C = s.contracts;
  const now = g.now;
  if (now < (C.aftermathAt ?? 0)) return null;
  let open = 0;
  for (const c of C.open) if (c.from) open++;
  if (open >= AFTERMATH_MAX || noticesSeen(C.open, g.roster) > MAX_CONTRACTS) return null;
  const r = new RNG((s.seed * 2654435761 + Math.floor(now) * 40503 + C.nextId * 97 + 0xaf7e) >>> 0);
  if (!r.chance(AFTERMATH[kind].chance)) return null;
  const { mat, why, patron } = aftermathGoods(kind, zone, r.int(0, 7));
  const p = PATRON_BY_ID[patron];
  if (!p) return null;
  const id = C.nextId++;
  const base = priced(s, r, id, p.name, mat, now, AFTERMATH_LIFE[0], AFTERMATH_LIFE[1]);
  const qty = Math.max(2, Math.round(base.qty * AFTERMATH_QTY));
  const c: Contract = {
    ...base,
    qty,
    gold: Math.round((base.gold / base.qty) * qty * AFTERMATH_PREMIUM),
    xp: Math.round((base.xp / base.qty) * qty),
    from: kind,
    why,
  };
  C.open.push(c);
  C.aftermathAt = now + AFTERMATH_GAP;
  C.aftermaths = (C.aftermaths ?? 0) + 1;
  if (!g.sim.isQuiet) {
    const zn = ZONES[zone]?.name ?? 'the wilds';
    const event = AFTERMATH_EVENT[kind].replace('{name}', name).replace('{zone}', zn);
    const text = AFTERMATH_POST.replace('{Patron}', p.name.charAt(0).toUpperCase() + p.name.slice(1)).replace('{goods}', contractTitle(c)).replace('{why}', why).replace('{event}', event);
    g.say('', text, 'event', AFTERMATH_COLOR);
  }
  g.emit('contracts');
  return c;
}
