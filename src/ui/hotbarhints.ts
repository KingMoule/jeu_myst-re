// Plain-word hints for the hotbar's locked slots (pure, unit-tested). A technique unlocks at a Combat level
// (Game.castAbility's rule: ABILITIES[i].level); the draught slot is greyed while no draught is in the bags.
import { MAT, type InvEntry } from '../data/items';
import type { Ability } from '../game/game';

/** How a locked technique unlocks, in plain words; null once it is usable. */
export function abilityLockHint(ab: Pick<Ability, 'level'>, combat: number): string | null {
  if (combat >= ab.level) return null;
  const left = ab.level - combat;
  return `Unlocks at Combat level ${ab.level} (you are level ${combat}, ${left} to go). Fighting monsters trains Combat.`;
}

/** The draught slot's hint while the bags hold none; null when there is one to drink. */
export function draughtHint(pots: number): string | null {
  return pots > 0 ? null : 'You have no healing draughts. Brew them at the Alembic (Alchemy), or buy them at the Trading Post.';
}

/** How many foods, or healing draughts, the bags hold: each slot counts what its own key takes first. */
export function healCount(inv: readonly (InvEntry | null)[], draughts: boolean): number {
  let n = 0;
  for (const e of inv) if (e?.kind === 'mat' && MAT[e.id]?.heal && e.id.startsWith('pot_') === draughts) n += e.qty;
  return n;
}
