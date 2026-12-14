import type { InvEntry, Item } from '../data/items';
import { INV_SIZE } from './state';

export const STACK_MAX = 1000;

export function countMat(inv: (InvEntry | null)[], id: string): number {
  let n = 0;
  for (const e of inv) if (e && e.kind === 'mat' && e.id === id) n += e.qty;
  return n;
}

/** Room for `qty` of a material? */
export function canAddMat(inv: (InvEntry | null)[], id: string, qty: number): boolean {
  let room = 0;
  for (const e of inv) {
    if (!e) room += STACK_MAX;
    else if (e.kind === 'mat' && e.id === id) room += STACK_MAX - e.qty;
    if (room >= qty) return true;
  }
  return false;
}

/** Adds what fits; returns the amount that did NOT fit. */
export function addMat(inv: (InvEntry | null)[], id: string, qty: number): number {
  for (const e of inv) {
    if (qty <= 0) break;
    if (e && e.kind === 'mat' && e.id === id && e.qty < STACK_MAX) {
      const n = Math.min(qty, STACK_MAX - e.qty);
      e.qty += n;
      qty -= n;
    }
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
      if (e.qty <= 0) inv[i] = null;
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
