// What the first lands' handlers share. A handler never touches another place's fields.
import { MAT } from '../../data/items';
import type { LandDef } from '../../data/lands';
import { qtyName } from '../contracts';
import { countMat, removeMat } from '../inventory';
import { SOLO_REF } from '../actor';
import type { Game } from '../game';
import { ensurePlaces } from '../places';
import { mine } from '../actor';
import { realmDay } from '../ruins';

/** The player's own number at a place (`places.n`), 0 when it has none. */
export const landNum = (g: Game, id: string): number => mine(g).places?.n?.[id] ?? 0;
export function setLandNum(g: Game, id: string, v: number): void {
  (ensurePlaces(mine(g)).n ??= {})[id] = v;
}
/** Is the quest of the place's `after` done? */
export const afterQuest = (g: Game, def: LandDef): boolean => !!def.after && !!g.p.quests?.d.includes(def.after.quest);
/** The plate's second line while there is something to do: the hint, or what stands there since its quest. */
export const plateLine = (g: Game, def: LandDef): string => (afterQuest(g, def) ? def.after!.line : def.hint);
/** The daily act: done today? Mark it done. */
export const doneToday = (g: Game, id: string): boolean => mine(g).places?.d[id] === realmDay(g.now);
export function markToday(g: Game, id: string): void {
  ensurePlaces(mine(g)).d[id] = realmDay(g.now);
}
/** The place is found (and so on the map) from the first act done there. True the first time. */
export function markFound(g: Game, id: string): boolean {
  const save = ensurePlaces(mine(g));
  if (!save.seen.includes(id)) save.seen.push(id);
  if (save.found.includes(id)) return false;
  save.found.push(id);
  return true;
}
/** "4 Raw Minnows". */
export const goods = (id: string, qty: number): string => qtyName(id, qty);
export const carried = (g: Game, id: string): number => countMat(g.p.inv, id);
/** Takes goods the row's `why` has already looked for; told in the ledger as `matOut.firstlands`, at base value. */
export function take(g: Game, id: string, qty: number): void {
  removeMat(g.p.inv, id, qty);
  const L = (g.s.ledger.matOut ??= {});
  L.firstlands = (L.firstlands ?? 0) + MAT[id].baseValue * qty;
  g.emit('inv');
}
/** Gives goods (ledger `matIn.firstlands`): what does not fit waits in the Trading Post's mailbox, and the player is told. */
export function give(g: Game, id: string, qty: number): void {
  const had = carried(g, id);
  g.giveFound('firstlands', id, qty);
  const left = qty - (carried(g, id) - had);
  if (left > 0) g.system(`Your bags are full: ${goods(id, left)} went to your Trading Post mailbox.`);
}
/**
 * A number of the player's own for the day, 0 to n - 1: no rng, the same whenever it is asked. Not by their ref: a page
 * of the server calls its player 'player' and the server `p:<n>`, and what a card shows must be what the act then finds.
 */
export function dayRoll(g: Game, id: string, n: number): number {
  let h = 0x811c9dc5;
  for (const ch of `${SOLO_REF}|${g.p.name}|${id}|${realmDay(g.now)}`) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
  h ^= h >>> 15;
  return ((Math.imul(h, 0x2c1b3c6d) ^ (h >>> 12)) >>> 0) % n;
}
