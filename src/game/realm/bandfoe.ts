// Company on the realm (docs/design/realm-parties.md §2.4, rules 1 to 4): whom a mate strikes. Pure. Ticket B1.3.
import type { Monster, Ref } from '../game';
import type { Key } from './bandkit';

/** Rule 1: s after the player last fought in which a tally's beasts may still be struck. */
const FOUGHT = 10;
/** Rule 2: levels a beast may be over a mate for them to take it. */
const OVER = 4;

/**
 * A living beast within 16 tiles, as band.ts saw it. `d`: tiles to the mate; `at`: whom it is after; `byPlayer`: the company's
 * player struck it; `byOther`: a player outside did; `kind`: the outing's (for a tally, within BAND.reach of the player too);
 * `taken`: another mate is on it.
 */
export interface Foe { m: Monster; d: number; at: Ref | null; byPlayer: boolean; byOther: boolean; kind: boolean; taken: boolean }

/**
 * Whom mate `me` (`other`: the second one with the player) strikes now, or null: they never start a fight the player did not
 * choose. `p`: the player, their health (0
 * to 1), seconds since they last fought, the beast they are on. Order: what strikes the player when they are under half
 * health (rule 3); one nobody has taken, at most 4 levels over the mate (rule 2); the player's. Never rule 4's. Nearest first.
 */
export function pickFoe(me: { id: Ref; cl: number; other?: Ref | null; low?: boolean }, p: { ref: Ref; hp: number; fought: number; foe: Monster | null }, list: readonly Foe[], key: Key): Monster | null {
  const tally = key === 'tally';
  let onPlayer: Foe | null = null;
  let free: Foe | null = null;
  let theirs: Monster | null = null;
  for (const f of list) {
    // rule 4: a player outside's, or an elite the player has not struck (the outing's named beast like any other)
    if (f.byOther || (!f.byPlayer && (f.m.elite || f.m.boss || f.m.def.regional))) continue;
    // rule 5: with nothing left to eat, hurt: only what is after them
    if (me.low && f.at !== me.id) continue;
    // rule 1
    if (!(f.at === p.ref || f.at === me.id || (!!me.other && f.at === me.other) || f.byPlayer || (tally && f.kind && p.fought <= FOUGHT))) continue;
    if (f.at === p.ref && (!onPlayer || f.d < onPlayer.d)) onPlayer = f;
    if (f.m === p.foe) theirs = f.m;
    else if (!f.taken && f.m.level <= me.cl + OVER && (!free || f.d < free.d)) free = f;
  }
  if (p.hp < 0.5 && onPlayer) return onPlayer.m;
  return free ? free.m : theirs;
}
