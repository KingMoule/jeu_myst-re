// Company on the realm (docs/design/realm-parties.md): who may come and why (§2.1), who is paid and how much (§2.5), the
// steps of a bond (§2.6). Pure: no game, no roll.
import type { AgentState } from '../state';
import { BAND, OTHERS, type Drawn, type Key, type Why } from './bandkit';

/**
 * §2.1's bars. `cl`: Combat either way of the player's; `beast`: levels a named beast may be over them; `left`: s before they
 * log off that are always enough, `fight`: that are when the ground is close by (and there and back again on foot); `worst`: durability; `bond`: the lowest. Then its table: `way`: tiles from their errand to the ground; `over`:
 * levels they may be over a beast they want; `friend`: bond; `coin`: gold under which they are short.
 */
const BAR = { cl: 8, beast: 4, left: 900, fight: 480, worst: 0.25, bond: 0, way: 60, over: 8, friend: 25, coin: 60 } as const;
/** The table's rows, the first shown first. */
const ROWS: readonly Why[] = ['way', 'beast', 'friend', 'before', 'fight', 'coin', 'goods', 'save'];
/** More tiles than any world is across: a row always counts before a distance. */
const ROW = 1e6;

const isBeast = (g: Ground) => g.key.startsWith('beast:');

/** Where an outing goes: the tally's nearest ground or the beast's haunt (world tiles), the monster id, its level. */
export interface Ground { key: Key; at: [number, number]; mob: string; lv: number }
/**
 * One adventurer as band.ts measured them. `cl`: Combat level; `idle`: `BandBodies.idle`; `near`: live and within 40 tiles;
 * `left`: s before they log off; `worst`: their worst piece's durability, 0 to 1; `bond`: with this player; `before`: a row of
 * `PlayerState.company`; `drawn`: null while it has not been drawn; `lacks`: a good they need that such a beast often leaves
 * (sim.ts `shortOf`), asked last: most have another reason;
 * `bare`: at a bench they would find nothing to make.
 */
export interface Candidate { a: AgentState; cl: number; idle: boolean; near: boolean; left: number; worst: number; bond: number; before: boolean; drawn: Drawn | null; lacks?: (mob: string) => string | undefined; bare?: () => boolean }

/**
 * Could they come: every bar of §2.1's first list that `c` can tell (online, alive, `idle` or `near`, level, the beast's level,
 * time left, gear, bond). Places in the realm and "not with somebody" are band.ts's.
 */
export function mayCome(c: Candidate, g: Ground, playerLv: number): boolean {
  return c.a.online && c.a.hp > 0 && (c.idle || c.near) && Math.abs(c.cl - playerLv) <= BAR.cl
    && (!isBeast(g) || g.lv - c.cl <= BAR.beast) && c.left >= Math.min(BAR.left, BAR.fight + Math.hypot(c.a.x - g.at[0], c.a.y - g.at[1]) / 2) && c.worst >= BAR.worst && c.bond >= BAR.bond;
}

/**
 * Why they would: the first true row of §2.1's table, null when none is (or, for a row about their errand, `drawn` is null).
 * "Within 60 tiles of that ground" is from `drawn.at` to `g.at`; hunter and grinder are `a.personality`.
 */
export function whyCome(c: Candidate, g: Ground): Why | null {
  const d = c.drawn;
  const afield = d?.act === 'fight' || d?.act === 'gather';
  if (afield && d.at && Math.hypot(d.at[0] - g.at[0], d.at[1] - g.at[1]) <= BAR.way) return 'way';
  if (isBeast(g) && (c.a.personality === 'hunter' || c.a.personality === 'grinder') && c.cl - g.lv <= BAR.over) return 'beast';
  if (c.bond >= BAR.friend) return 'friend';
  if (c.before) return 'before';
  if (d?.act === 'fight') return 'fight';
  // (to sell is a 'trade' errand, to rest an 'idle' one: folk.ts `errand`)
  if (c.a.gold < BAR.coin && (d?.act === 'trade' || d?.act === 'idle' || (d?.act === 'craft' && c.bare?.()))) return 'coin';
  if (c.lacks?.(g.mob)) return 'goods';
  // (their own long-term goal, bonds.ts: the one their profile and their chat tell)
  if (c.a.goal?.kind === 'gear' && c.a.gold < (c.a.goal.gold ?? 0)) return 'save';
  return null;
}

/** The order of names (§2.1): by the table's row first, whatever the distance (`dist`: tiles to the player), then the nearest. Smaller first. */
export function rank(why: Why, dist: number): number {
  return ROWS.indexOf(why) * ROW + dist;
}

/**
 * Do they count among the `n` of a kill (§2.5): within BAND.near tiles of it (`d`), alive, and they struck it (`struck`) or their
 * `lastBlow` is of the last BAND.active s? A mate's is one given or taken, a player's one given: to stand and be struck earns nothing.
 */
export function isActive(struck: boolean, now: number, lastBlow: number, d: number, hp: number): boolean {
  return hp > 0 && d <= BAND.near && (struck || now - lastBlow <= BAND.active);
}

/** The weight of one of the `n` who are paid (§2.5), who struck `part` of what they all did: that part whole, and `OTHERS` of the rest. 1 for one or none. */
export function weightOf(n: number, part = 1 / Math.max(n, 1)): number {
  return n < 2 ? 1 : part + (1 - part) * OTHERS;
}

/** Under this part of their company's blows, somebody has not fought a named beast: one blow and a seat in the grass pays by the weight. */
export const TOKEN = 0.1;
/** Is somebody of level `lv` who struck `part` of their company's blows paid whole for it (§2.5): a named beast less than 6 levels over them? All else goes by the weight. */
export function wholeFor(m: { regional: boolean; level: number }, lv: number, part = 1): boolean {
  return m.regional && m.level - lv < 6 && part >= TOKEN;
}

const STEPS: readonly [at: number, name: string][] = [[8, 'warm'], [25, 'friend'], [60, 'devoted']];
/** The next step of a bond and how many outings of 8 lead there (§2.6); null past the last. The names are the code's own: the card has its words. */
export function nextStep(bond: number): { name: string; more: number } | null {
  const step = STEPS.find(([at]) => bond < at);
  return step ? { name: step[1], more: Math.ceil((step[0] - bond) / 8) } : null;
}
