/**
 * Blows that read as blows (docs/design/look3.md, S1): drawn back and held a moment, thrown forward the instant the damage
 * lands, stopped there, then brought home. How far, how high and how long is a row of the tables below, by the weapon a
 * person holds and by the kind of body a creature has. Pure numbers for the pose both views already bend their pictures by
 * (bodylang.ts); nothing here knows or changes when a blow lands.
 */
import { WIND_UP, type Gait } from './bodylang';

/** What a body does at one end of a blow: lean (tiles a tile of height, + forward), growth, a step forward and the hand's place (tiles). */
export interface Bent { lean: number; grow: number; step: number; reach: number; raise: number; swing: number }
/** One kind of blow: seconds drawn back, thrown, held and brought home; the two ends; `rise`: how high it leaves the ground on the way. */
export interface Blow { wind: number; in: number; hold: number; out: number; back: Bent; hit: Bent; rise: number; dust?: boolean }
/** (lean, grow, step, swing, reach, raise) */
const at = (lean: number, grow: number, step: number, swing = 0, reach = 0, raise = 0): Bent => ({ lean, grow, step, reach, raise, swing });

/** By what a person holds. `swing` is weapons.ts's phase: below 0 the weapon goes back past its rest, 1 is the end of its arc. */
export const ARMS = {
  sword: { wind: 0.26, in: 0.07, hold: 0.06, out: 0.24, back: at(-0.16, -0.03, -0.08, -0.6, -0.12, 0.14), hit: at(0.22, -0.05, 0.18, 1.05, 0.1, -0.02), rise: 0 },
  axe: { wind: 0.34, in: 0.08, hold: 0.1, out: 0.32, back: at(-0.18, 0.06, -0.05, -0.5, -0.08, 0.14), hit: at(0.28, -0.12, 0.16, 1.1, 0.08, -0.08), rise: 0 },
  staff: { wind: 0.32, in: 0.08, hold: 0.09, out: 0.28, back: at(-0.1, 0.05, -0.04, -0.35, -0.04, 0.14), hit: at(0.16, -0.03, 0.06, 0.8, 0.14, 0.04), rise: 0 },
  bow: { wind: 0.34, in: 0.04, hold: 0.06, out: 0.22, back: at(-0.16, 0.03, -0.05, -0.3, 0.09, 0.05), hit: at(0.06, -0.04, -0.08, 0.6, 0.02, 0.06), rise: 0 },
  fist: { wind: 0.2, in: 0.06, hold: 0.05, out: 0.2, back: at(-0.12, -0.05, -0.06), hit: at(0.26, -0.04, 0.24), rise: 0.03 },
} satisfies Record<string, Blow>;

/** By how a creature's body goes for you. */
export const BODIES = {
  pounce: { wind: 0.28, in: 0.07, hold: 0.06, out: 0.22, back: at(-0.1, -0.16, -0.18), hit: at(0.14, 0.05, 0.36), rise: 0.12 },
  smash: { wind: 0.38, in: 0.09, hold: 0.12, out: 0.36, back: at(-0.22, 0.16, -0.1), hit: at(0.26, -0.18, 0.2), rise: 0, dust: true },
  hop: { wind: 0.26, in: 0.09, hold: 0.05, out: 0.22, back: at(-0.06, -0.28, -0.08), hit: at(0.1, 0.16, 0.34), rise: 0.26 },
  swoop: { wind: 0.3, in: 0.08, hold: 0.05, out: 0.3, back: at(-0.24, 0.06, -0.14), hit: at(0.32, -0.04, 0.38), rise: 0 },
  whip: { wind: 0.3, in: 0.07, hold: 0.06, out: 0.28, back: at(-0.24, 0.12, -0.08), hit: at(0.36, -0.1, 0.24), rise: 0 },
  arm: { wind: 0.28, in: 0.07, hold: 0.07, out: 0.26, back: at(-0.16, 0.03, -0.1), hit: at(0.26, -0.06, 0.26), rise: 0 },
  spit: { wind: 0.32, in: 0.05, hold: 0.05, out: 0.24, back: at(-0.18, 0.08, -0.06), hit: at(0.14, -0.08, -0.05), rise: 0 },
} satisfies Record<string, Blow>;
export type BodyBlow = keyof typeof BODIES;
const OF: Record<string, BodyBlow> = {};
const kinds: Partial<Record<BodyBlow, string>> = {
  smash: 'urchin golem brute bear yoke colossus treeling troll heaver bulwark boss mossback kilnheart maw gorrath bell',
  hop: 'slime toad gulper leaper',
  swoop: 'wraith wisp moth bird shepherd',
  whip: 'serpent bog murkmother tender hollowbone pike newt',
  arm: 'humanoid captain warlord husk raider bandit veyr mole drift',
};
for (const [k, list] of Object.entries(kinds)) for (const s of list!.split(' ')) OF[s] = k as BodyBlow;
/** The blow of a creature of this look: beasts pounce, and so does whatever is not named above. */
export const bodyBlow = (look: string, ranged: boolean): Blow => BODIES[ranged ? 'spit' : (OF[look] ?? 'pounce')];

/** Where a blow stands: how far drawn back and how far thrown (0..1 each), and how high off the ground (tiles). */
export interface Stage { back: number; hit: number; lift: number }
export const newStage = (): Stage => ({ back: 0, hit: 0, lift: 0 });
/** No blow takes more of the time between two of them than this to draw back for. */
export const WIND_MOST = 0.4;

/**
 * Into `out`: a blow `left` seconds before it lands (`Infinity`: none to come) and `since` after the last one did, struck
 * every `every` seconds. A blow given up (its quarry gone) is let down, not dropped: `b.back` remembers it.
 */
export function stage(k: Blow, b: Gait, left: number, since: number, every: number, dt: number, out: Stage): Stage {
  out.back = out.hit = out.lift = 0;
  if (since >= 0 && since < k.in + k.hold + k.out) {
    b.back = 0;
    const u = Math.min(1, since / k.in), e = 1 - (1 - u) * (1 - u), v = Math.max(0, (since - k.in - k.hold) / k.out);
    out.back = 1 - e;
    out.hit = e * (1 - v) * (1 - v);
    if (k.rise) out.lift = k.rise * Math.sin(Math.PI * Math.min(1, since / (k.in + k.hold)));
    if (since > k.in + k.hold) out.back = 0;
    return out;
  }
  const wind = Math.min(k.wind, every * WIND_MOST), w = left > 0 && left < wind ? Math.min(1, (1 - left / wind) / 0.7) : 0;
  // (drawn back over the first seven tenths, then held: the still moment is what the eye reads)
  b.back = Math.max(w * w * (3 - 2 * w), b.back - dt * 8);
  out.back = b.back;
  return out;
}
/** One number of the pose at a stage. */
export const mixOf = (k: Blow, s: Stage, what: keyof Bent): number => k.back[what] * s.back + k.hit[what] * s.hit;
/** (bodylang.ts's own wind-up, for what still uses it) */
export { WIND_UP };
