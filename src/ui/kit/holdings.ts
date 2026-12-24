/**
 * What is held (bags, Vault), sorted for the eye: the kinds a filter offers and which cells it leaves lit. The cells
 * never move: a filter dims (`off`) what is not looked for, so the hand still finds the rest where it was.
 */
import { MAT, type InvEntry } from '../../data/items';
import { found, type Choice } from './kit';

export type HoldKind = 'gear' | 'use' | 'goods';
/** Gear; what is eaten, drunk or spent on oneself; everything else. */
export function holdKind(e: InvEntry): HoldKind {
  if (e.kind === 'item') return 'gear';
  const m = MAT[e.id];
  return m.heal || m.buff || m.edge || m.mend ? 'use' : 'goods';
}
const NAMES: Readonly<Record<HoldKind, string>> = { gear: 'Gear', use: 'Food and draughts', goods: 'Goods' };
/** All, then each kind that is there. */
export function holdChoices(held: readonly (InvEntry | null)[]): Choice[] {
  const n = (k: HoldKind) => held.filter((e) => e && holdKind(e) === k).length;
  return [{ id: '', name: 'All', n: held.filter(Boolean).length }, ...(Object.keys(NAMES) as HoldKind[]).map((k) => ({ id: k, name: NAMES[k], n: n(k) })).filter((c) => c.n)];
}
/** Is this cell dimmed by the filter? */
export const holdOff = (e: InvEntry, pick: string, typed: string): boolean =>
  (!!pick && holdKind(e) !== pick) || !found(e.kind === 'item' ? e.item.name : MAT[e.id].name, typed);
