/**
 * Goods this build does not know (a save from a newer one, or a damaged entry): taken out of the bags, the Vault and the gear
 * worn when a save is read, so nothing here meets them, and kept with the character (`PlayerState.aside`) in every save it
 * writes. So are those of their mailbox and what they had up at the Trading Post (save.ts `sanitizeMarket`, mail.ts `collectAway`). The build that knows them puts them back into the bags, or into the Vault, as far as there is room. DOM-free.
 */
import { BASE, MAT, type InvEntry } from '../data/items';
import { addItem, addMat, isPouched } from './inventory';
import type { PlayerState } from './state';

const record = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null && !Array.isArray(v);
const count = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
const worn = (it: unknown): boolean => record(it) && typeof it.base === 'string' && Object.hasOwn(BASE, it.base) && Array.isArray(it.affixes);

/** More than this in one stack is damage, not goods: never handed out (it would fill the pouch without end). */
const MOST = 1e6;

/** Can this build use the entry: a good or a piece of gear it knows, in an amount it can count? */
export function known(e: InvEntry | null | undefined): e is InvEntry {
  if (!record(e)) return false;
  return e.kind === 'mat' ? typeof e.id === 'string' && Object.hasOwn(MAT, e.id) && count(e.qty) : e.kind === 'item' && worn(e.item);
}

/** Worth keeping though not known: whatever says what it is. A stack of nothing, or of no number, is not. */
const names = (e: unknown): boolean => record(e) && (e.kind === 'mat' ? typeof e.id === 'string' && count(e.qty) : e.kind === 'item' ? record(e.item) && typeof e.item.base === 'string' : typeof e.kind === 'string');

/** Goods that lay elsewhere than in the bags (a mailbox, the Trading Post): those this build does not know wait aside with `p`. */
export function setAside(p: PlayerState, goods: readonly unknown[]): void {
  const left = goods.filter((e) => names(e) && !known(e as InvEntry)) as InvEntry[];
  if (left.length) p.aside = [...(Array.isArray(p.aside) ? p.aside : []), ...left];
}

/** What a mailbox holds, as bag entries. */
export const boxed = (mats: unknown, items: unknown): unknown[] => [
  ...Object.entries(record(mats) ? mats : {}).map(([id, qty]) => ({ kind: 'mat', id, qty })),
  ...(Array.isArray(items) ? items : []).map((item) => ({ kind: 'item', item })),
];

/** The uniques among what waits. */
export const asideUniques = (p: PlayerState): string[] => (p.aside ?? []).flatMap((e) => (e.kind === 'item' && e.item?.uniqueId ? [e.item.uniqueId] : []));

/** The line for a player who comes in while things of theirs wait; null when nothing does. */
export function asideLine(p: PlayerState): string | null {
  const n = p.aside?.length ?? 0;
  if (!n) return null;
  return n === 1 ? 'One of your things is put by for now. It is safe, and will come back to your bags.' : `${n} of your things are put by for now. They are safe, and will come back to your bags.`;
}

/** A character just read from a save: bags, Vault and gear with only what is `known`; the rest aside, and back from there what now is. */
export function mendGoods(p: PlayerState): void {
  const was: unknown[] = Array.isArray(p.aside) ? p.aside : [];
  const aside: unknown[] = was.filter(names);
  for (const list of [p.inv, p.stash]) {
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      if (e === null || known(e)) continue;
      if (names(e)) aside.push(e);
      // (never an empty slot among the pouch's)
      if (isPouched(e)) list.splice(i, 1);
      else list[i] = null;
    }
  }
  if (!record(p.equip)) p.equip = {};
  for (const [slot, it] of Object.entries(p.equip)) {
    if (worn(it)) continue;
    if (names({ kind: 'item', item: it })) aside.push({ kind: 'item', item: it });
    delete p.equip[slot as keyof PlayerState['equip']];
  }
  const left = aside.filter((v) => {
    const e = v as InvEntry;
    if (!known(e) || (e.kind === 'mat' && e.qty > MOST)) return true;
    if (e.kind === 'item') return !addItem(p.inv, e.item) && !addItem(p.stash, e.item);
    e.qty = addMat(p.stash, e.id, addMat(p.inv, e.id, e.qty), false);
    return e.qty > 0;
  });
  if (left.length) p.aside = left as InvEntry[];
  else delete p.aside;
}
