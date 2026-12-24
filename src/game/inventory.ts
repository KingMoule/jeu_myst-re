import type { InvEntry, Item } from '../data/items';
import { pouched } from '../data/itembook';
import { INV_SIZE } from './state';

export const STACK_MAX = 1000;

/**
 * The pouch (docs/design/items2.md, "The pouch"): parts, finds and spoils (`pouched`) are entries of the same list, marked
 * `pouch`, behind the last bag slot. So everything that counts or takes a good reads them, and they take no room. Never an
 * empty slot among them: the last of a stack takes its entry out (`clearSlot`).
 */
export function bagSize(inv: readonly (InvEntry | null)[]): number {
  let n = inv.length;
  while (n > 0 && isPouched(inv[n - 1])) n--;
  return n;
}
export const isPouched = (e: InvEntry | null | undefined): boolean => e?.kind === 'mat' && e.pouch === 1;

/** Empties a slot of the bags, or takes an entry out of the pouch. */
export function clearSlot(inv: (InvEntry | null)[], i: number): void {
  if (isPouched(inv[i])) inv.splice(i, 1);
  else inv[i] = null;
}

export function countMat(inv: (InvEntry | null)[], id: string): number {
  let n = 0;
  for (const e of inv) if (e && e.kind === 'mat' && e.id === id) n += e.qty;
  return n;
}

/** Room for `qty` of a material? */
export function canAddMat(inv: (InvEntry | null)[], id: string, qty: number): boolean {
  if (pouched(id)) return true;
  let room = 0;
  for (const e of inv) {
    if (!e) room += STACK_MAX;
    else if (e.kind === 'mat' && e.id === id) room += STACK_MAX - e.qty;
    if (room >= qty) return true;
  }
  return false;
}

/** Adds what fits; returns the amount that did NOT fit. `bag` false: a store without a pouch (the Vault), where every stack takes a slot. */
export function addMat(inv: (InvEntry | null)[], id: string, qty: number, bag = true): number {
  for (const e of inv) {
    if (qty <= 0) break;
    if (e && e.kind === 'mat' && e.id === id && e.qty < STACK_MAX) {
      const n = Math.min(qty, STACK_MAX - e.qty);
      e.qty += n;
      qty -= n;
    }
  }
  if (bag && pouched(id)) {
    for (; qty > 0; qty -= STACK_MAX) inv.push({ kind: 'mat', id, qty: Math.min(qty, STACK_MAX), pouch: 1 });
    return 0;
  }
  for (let i = 0; i < inv.length && qty > 0; i++) {
    if (!inv[i]) {
      const n = Math.min(qty, STACK_MAX);
      inv[i] = { kind: 'mat', id, qty: n };
      qty -= n;
    }
  }
  return qty;
}

export function removeMat(inv: (InvEntry | null)[], id: string, qty: number): boolean {
  if (countMat(inv, id) < qty) return false;
  for (let i = inv.length - 1; i >= 0 && qty > 0; i--) {
    const e = inv[i];
    if (e && e.kind === 'mat' && e.id === id) {
      const n = Math.min(qty, e.qty);
      e.qty -= n;
      qty -= n;
      if (e.qty <= 0) clearSlot(inv, i);
    }
  }
  return true;
}

export function addItem(inv: (InvEntry | null)[], item: Item): boolean {
  const i = inv.findIndex((e) => !e);
  if (i < 0) return false;
  inv[i] = { kind: 'item', item };
  return true;
}

export function freeSlots(inv: (InvEntry | null)[]): number {
  return inv.filter((e) => !e).length;
}

export function newInventory(): (InvEntry | null)[] {
  return new Array(INV_SIZE).fill(null);
}
