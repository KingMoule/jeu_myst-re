/**
 * Unpicking a curio at the Runestone Circle (docs/design/items2.md §5.3): the second one of a kind, taken apart for the
 * motes in it. An operation, not a row: like breaking gear down it is done at once. The Circle never takes the last one:
 * its like must stand on the player's own curio shelf already. No roll at all: what a curio gives goes by its tier.
 * Adventurers of the craft buy one that is on sale for less than its motes, one a visit to the post, and unpick it.
 */
import { ITEMS } from '../data/itembook';
import { MAT } from '../data/items';
import { CURIO_IDS, isCurio } from '../data/lore';
import { UNPICK_LINES } from '../data/namesaid';
import { levelForXp } from '../data/skills';
import { mine, refOf } from './actor';
import type { Game } from './game';
import { canAddMat } from './inventory';
import { avgPrice, bestAsk, placeOrder } from './market';
import type { AgentState } from './state';

export interface Unpicked {
  /** Enchanting. */
  level: number;
  gives: Readonly<Record<string, number>>;
  xp: number;
}
/** By the curio's tier. */
const YIELD: Readonly<Record<number, Unpicked>> = {
  1: { level: 8, gives: { mote_faint: 3 }, xp: 40 },
  2: { level: 18, gives: { mote_bright: 2 }, xp: 90 },
  3: { level: 28, gives: { mote_bright: 4 }, xp: 180 },
  4: { level: 45, gives: { mote_radiant: 1, mote_bright: 2 }, xp: 380 },
};
export const unpickOf = (id: string): Unpicked | undefined => (isCurio(id) ? YIELD[MAT[id].tier] : undefined);

/** Why the acting player cannot unpick this curio now ('' when they can). The first reason but the last is why it is not even offered. */
export function unpickBlock(g: Game, id: string): string {
  const u = unpickOf(id);
  if (!u) return 'Only a curio can be unpicked.';
  if (!mine(g).homestead?.shelf?.includes(id)) return 'The Circle takes a curio only when its like stands on your shelf.';
  if (g.craftHave(id) < 1) return `You have no ${MAT[id].name} to spare.`;
  const lvl = g.level('enchanting');
  return lvl < u.level ? `Requires Enchanting ${u.level}` : '';
}
/** The spare curios the Circle would take from them, those above their level too. */
export const spareCurios = (g: Game): string[] => {
  const shelf = mine(g).homestead?.shelf;
  return shelf?.length ? CURIO_IDS.filter((id) => shelf.includes(id) && g.craftHave(id) > 0) : [];
};

export function unpickCurio(g: Game, id: string): boolean {
  const no = (why: string) => (g.toast(why, '#ff8080'), false);
  if (!g.nearStation('runestone', 4.5)) return no('You must stand at the Runestone Circle.');
  const why = unpickBlock(g, id);
  if (why) return no(why);
  const u = unpickOf(id)!;
  const goods = Object.entries(u.gives);
  if (goods.some(([mat, n]) => !canAddMat(g.p.inv, mat, n))) return no('Your bags are full!');
  g.takeCraftMat(id, 1);
  for (const [mat, n] of goods) g.giveMat(refOf(g), mat, n);
  g.addXp('enchanting', u.xp);
  g.toast(`Unpicked the ${MAT[id].name}: ${goods.map(([mat, n]) => `${n} ${MAT[mat].name}`).join(', ')}`, '#c9a8ff');
  g.emit('sfx', 'craft');
  g.emit('inv');
  g.act('enchant', 'unpick', 1);
  return true;
}

/** Closed without the wave of the item book it came with. */
const OPEN = ITEMS.some((e) => e.id === 'charm_motelamp');
/** An adventurer pays at most this share of what the motes fetch. */
const PAYS = 0.8;
/** At the post (Sim.tradeAtPost): the curio that leaves the most, bought and unpicked. */
export function agentUnpick(g: Game, a: AgentState): void {
  const lvl = levelForXp(a.xp.enchanting ?? 0);
  if (!OPEN || lvl < YIELD[1].level) return;
  const m = g.s.market;
  const now = g.now;
  const worth: Record<number, number> = {};
  let best: { id: string; price: number } | undefined;
  let most = 0;
  for (const id of CURIO_IDS) {
    const u = unpickOf(id);
    if (!u || lvl < u.level) continue;
    const ask = bestAsk(m, id, a.id);
    if (!ask || ask.price > a.gold / 4) continue;
    const { tier } = MAT[id];
    worth[tier] ??= Object.entries(u.gives).reduce((s, [mat, n]) => s + n * avgPrice(m, mat, now, 7200), 0);
    const left = PAYS * worth[tier] - ask.price;
    if (left > most) (best = { id, price: ask.price }), (most = left);
  }
  if (!best) return;
  const had = a.bag[best.id] ?? 0;
  a.gold -= best.price;
  placeOrder(m, g.settlement, now, a.id, 'buy', best.id, best.price, 1, false);
  if (!((a.bag[best.id] ?? 0) > had)) return;
  if (--a.bag[best.id] <= 0) delete a.bag[best.id];
  const u = unpickOf(best.id)!;
  for (const [mat, n] of Object.entries(u.gives)) a.bag[mat] = (a.bag[mat] ?? 0) + n;
  g.sim.addXp(a, 'enchanting', u.xp);
  g.sim.sayNamed(a, UNPICK_LINES, { curio: MAT[best.id].name });
}
