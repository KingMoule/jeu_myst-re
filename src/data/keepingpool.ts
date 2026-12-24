import { beastRows } from './itembook';
import type { MonsterDef } from './monsters';
import type { SkillId } from './skills';

/**
 * The Keeping Pool (docs/design/keeping-pool.md; the place's row is in data/places.ts, its rules in
 * game/keepingpool.ts): sink one bundle, haul it up on a later realm day. The longer it lies (up to POOL_RIPE days)
 * the more it gives, and it never spoils; but a bundle left the full count has been found by the Peatmaw, which comes
 * up with it. What you carry the most full bundles of goes down (ties: the first listed).
 */
export interface PoolBundle {
  /** What goes down, and what comes up after 1, 2 and 3 realm days (the last holds from then on). */
  put: { id: string; qty: number };
  out: { id: string; qty: readonly [number, number, number] };
  /** The craft it teaches, `xp` for each day it lay. */
  skill: SkillId;
  xp: number;
  /** Said as it goes down, and as it comes up. */
  sink: string;
  haul: string;
}
/** Realm days after which a bundle has given all it will (and has been found). */
export const POOL_RIPE = 3;
/** Added to the saved stage once the old knot has come up (a stage below it is the sunk bundle's index + 1). */
export const POOL_KNOT = 100;
/** Saved by index: only append, never reorder. */
export const POOL_BUNDLES: readonly PoolBundle[] = [
  {
    put: { id: 'hide', qty: 4 }, out: { id: 'leather_miretan', qty: [1, 3, 4] }, skill: 'leatherwork', xp: 40,
    sink: 'You roll the hides flesh side out, lash them to the rope and let the black water have them.',
    haul: 'The hides come up brown as tea and supple as a glove. No tanner could have done it slower, or better.',
  },
  {
    put: { id: 'log_oak', qty: 6 }, out: { id: 'plank_oak', qty: [3, 5, 6] }, skill: 'woodcraft', xp: 40,
    sink: 'The oak goes down grudgingly, end first, and the pool closes over it without a ripple.',
    haul: 'The oak comes up dark and dense, and splits along the grain into boards at the first tap of a wedge.',
  },
  {
    put: { id: 'trap_mirevole', qty: 3 }, out: { id: 'food_fenjerky', qty: [1, 2, 3] }, skill: 'cooking', xp: 40,
    sink: 'You wrap the haunches in reed and moss and lower them until the rope stops pulling.',
    haul: 'The meat has gone dark, firm and salty-sweet. The fen cured it for you.',
  },
  {
    put: { id: 'crop_moonbarley', qty: 3 }, out: { id: 'pot_bark', qty: [1, 2, 3] }, skill: 'alchemy', xp: 40,
    sink: 'You stopper the barley in a crock with a cup of pool water and send it down to think things over.',
    haul: 'The crock comes up fizzing. Whatever the barley has become, it is brown and bitter, and it toughens the skin.',
  },
];
export const POOL_TALE = {
  want: 'The rope would take one full bundle',
  knot:
    "Another line comes up snarled in yours, tied with a knot you did not tie. On its end hangs a waxed parcel, and on the parcel a slate tag: 'KEEP IT DARK. KEEP IT DOWN. THREE NIGHTS AND IT KNOWS THE ROPE.'",
  maw: 'The rope goes taut the wrong way. Something broad and patient has been sitting on your bundle, and it comes up too!',
};
/** The other bundle, snarled in the first one hauled up (once per character). */
export const POOL_KNOT_GOLD = 60;
export const POOL_KNOT_GOODS: readonly { id: string; qty: number }[] = [
  { id: 'essence', qty: 2 },
  { id: 'pot_heal_2', qty: 1 },
];

/** What has learned the rope: it comes up with a bundle left the full count. Slow: walking away is a fair answer. */
export const PEATMAW: MonsterDef = {
  id: 'mf_peatmaw',
  name: 'Peatmaw',
  shape: 'toad',
  color: '#2e2418',
  accent: '#c8a24a',
  zone: 2,
  levelOffset: 0,
  hpMul: 1.6,
  dmgMul: 0.7,
  speed: 1.7,
  aggro: 8,
  behavior: 'leap',
  drops: [
    { id: 'hide', chance: 1, min: 1, max: 2 },
    { id: 'essence', chance: 0.6, min: 1, max: 2 },
    ...beastRows('mf_peatmaw'),
  ],
  size: 1.35,
};
export const PEATMAW_LEVEL = 20;
