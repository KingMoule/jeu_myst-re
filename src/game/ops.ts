// S2.3 (docs/SERVER.md "S2.3"): every state-changing action the panels take, as a named `op` with typed arguments.
// The solo game runs each one at once on its own Game (`act` is a plain call there, nothing else changes). On the realm
// server's client (`?realm=server`) the Game has a `remoteOp` (src/net/realmview.ts `bindGame`): the op travels to the
// server instead (`op { o, a, x }`), which checks its arguments' shapes here (`opArgs`), where the player stands
// (`at`), that the bag and vault slots still hold what the client saw (`x`, `opExpect`), then runs the same function
// on its authoritative Game and acks with a reason. The panel gets `sent` back at once (an answer that says "on its
// way": the server's patch and events bring the outcome, a refusal comes as a toast).
// Game methods that are ops (`method: true`) keep their name, so the panels call `g.equip(i)` as always: the realm
// client replaces those methods on its Game instance. Functions are called through `act(g, 'name', ...args)`.
// DOM-free (the server imports it).
import { SLOTS, type InvEntry, type Slot } from '../data/items';
import type { Game } from './game';
import type { Station } from './world';
import { pickAttunement, pickGatherAttunement, resetAttunements, resetGatherAttunements, type GatherGroup, type WeaponFamily } from './attune';
import { barterBuy, barterSell } from './campbarter';
import { sponsorCaravan } from './caravans';
import { grandDeliver, playerGearHandIn, playerHandIn, setPlayerTitle } from './contracts';
import { inviteAlly } from './delveallies';
import { beginDelve } from './dungeon';
import { playerDisenchant, playerEnchant, type EnchantOp } from './enchanting';
import { factorBuy, factorSell } from './factor';
import { harvest, harvestAll, plant, plantAll } from './farming';
import { playerGive, sponsorGathering } from './gatherings';
import { fillOrder } from './granary';
import { storeMat, swapMount } from './homestead';
import { abandon, accept, claim, handOverTo, markSeen, pinQuest, readWelcome, wearTitle } from './quests';
import { QUEST } from '../data/quests';
import { sellToCollector, setOnShelf, takeFromShelf } from './lore';
import { playerFill } from './needs';
import { playerRepairAll } from './repair';
import { playerOffer, wearFlourish, weaveFlourish } from './seasons';
import { deliverBlocks } from './works';
import { buyGearListing, cancelMyOrder, claimMailbox, delistMine, destroySlot, listGear, marketBuy, marketSell, sellCommonGear, sortBags } from './playerops';

/**
 * Argument kinds (a trailing `?` makes one optional: absent or null):
 * - `bag` / `stash`: a slot of the player's own bags / vault (in range; `x` says what the client saw in it)
 * - `idx`: a non-negative integer (an order, a notice, a plot); `qty`: a positive integer; `all`: a quantity or null
 *   (everything); `price`: a positive number
 * - `id`: a content or record id (letters, digits, `_ : . -`); `text`: free text up to 64 characters
 * - `bool`; `gear`: an equipment slot; `where`: a worn talisman slot or a bag slot
 * - `enum:a|b|c`: one of those words
 * - `quest`: a quest id this build knows; `quests`: a list of them (at most 32, no repeats)
 */
export type ArgKind = string;

export interface OpDef {
  args: readonly ArgKind[];
  run: (g: Game, ...a: any[]) => unknown;
  /** Where the player must stand (the server checks): any of these stations, within this many tiles. */
  at?: readonly [readonly Station['id'][], number];
  /** The return value read as a refusal code (null: it was done). Without it, the server looks at what changed. */
  ok?: (r: any) => string | null;
  /** The return value's words for the player when it refused (a `{ ok, msg }` answer's message). */
  msg?: (r: any) => string | undefined;
  /** What the panel gets back at once in the realm (the server's answer comes later). */
  sent?: unknown;
  /** A Game method of this name: the realm client replaces it on its Game. */
  method?: boolean;
  /** Not in the realm yet (S2.3): refused on the client with a word, never sent. */
  solo?: boolean;
}

const VENDOR: OpDef['at'] = [['vendor'], 4.5];
const VAULT: OpDef['at'] = [['vault'], 4.5];
const MARKET: OpDef['at'] = [['market'], 4.5];
const RUNES: OpDef['at'] = [['runestone'], 4.5];
const BOARD: OpDef['at'] = [['contracts'], 4.5];
const FACTOR: OpDef['at'] = [['scorch_factor'], 4.5];
const okWord = (r: unknown) => (r === 'ok' ? null : typeof r === 'string' ? r : 'refused');
const okFlag = (r: { ok: boolean } | null | undefined) => (r && r.ok ? null : 'said');
const msgOf = (r: { msg?: string; text?: string } | null | undefined) => r?.msg ?? r?.text;
const truthy = (r: unknown) => (r ? null : 'refused');

/** Every op. Names never change once released (a client of another build is refused at hello anyway). */
export const OPS = {
  // ---- Game methods (the panels call them as before)
  craftStart: { args: ['id', 'qty'], run: (g: Game, id: string, n: number) => g.craftStart(id, n), method: true },
  sellToVendor: { args: ['bag', 'bool?'], run: (g: Game, i: number, all?: boolean) => g.sellToVendor(i, !!all), at: VENDOR, method: true },
  buyFromVendor: { args: ['id', 'qty'], run: (g: Game, id: string, n: number) => g.buyFromVendor(id, n), at: VENDOR, method: true },
  equip: { args: ['bag'], run: (g: Game, i: number) => g.equip(i), method: true },
  unequip: { args: ['gear'], run: (g: Game, s: Slot) => g.unequip(s), method: true },
  eat: { args: ['bag'], run: (g: Game, i: number) => g.eat(i), method: true },
  drink: { args: ['bag'], run: (g: Game, i: number) => g.drink(i), method: true },
  stashDeposit: { args: ['bag'], run: (g: Game, i: number) => g.stashDeposit(i), at: VAULT, ok: truthy, sent: true, method: true },
  stashWithdraw: { args: ['stash'], run: (g: Game, i: number) => g.stashWithdraw(i), at: VAULT, ok: truthy, sent: true, method: true },
  stashDepositMats: { args: [], run: (g: Game) => g.stashDepositMats(), at: VAULT, ok: truthy, sent: 0, method: true },
  stashSort: { args: [], run: (g: Game) => g.stashSort(), at: VAULT, method: true },
  renameStashTab: { args: ['idx', 'text'], run: (g: Game, t: number, name: string) => g.renameStashTab(t, name), at: VAULT, ok: truthy, sent: true, method: true },
  buyStashTab: { args: [], run: (g: Game) => g.buyStashTab(), at: VAULT, ok: truthy, sent: true, method: true },
  recarveTalisman: { args: ['where', 'id'], run: (g: Game, w: 'ring' | 'amulet' | number, t: string) => g.recarveTalisman(w, t), ok: truthy, sent: true, method: true },

  // ---- the panels' own actions (playerops.ts)
  sortBags: { args: [], run: (g: Game) => sortBags(g) },
  destroySlot: { args: ['bag'], run: (g: Game, i: number) => destroySlot(g, i), ok: truthy, sent: true },
  listGear: { args: ['bag', 'price'], run: (g: Game, i: number, p: number) => listGear(g, i, p), at: MARKET, ok: truthy, sent: null },
  buyGearListing: { args: ['idx'], run: (g: Game, id: number) => buyGearListing(g, id), at: MARKET, ok: (r: unknown) => (r ? null : 'gone'), sent: null },
  marketBuy: { args: ['id', 'price', 'qty'], run: (g: Game, mat: string, p: number, q: number) => marketBuy(g, mat, p, q), at: MARKET, ok: (r: number) => (r >= 0 ? null : 'gold'), sent: 0 },
  marketSell: { args: ['id', 'price', 'qty'], run: (g: Game, mat: string, p: number, q: number) => marketSell(g, mat, p, q), at: MARKET, ok: (r: unknown) => (r ? null : 'missing'), sent: [0, 1] },
  cancelMyOrder: { args: ['idx'], run: (g: Game, id: number) => cancelMyOrder(g, id), at: MARKET, ok: (r: boolean) => (r ? null : 'gone'), sent: true },
  delistMine: { args: ['idx'], run: (g: Game, id: number) => delistMine(g, id), at: MARKET, ok: (r: boolean) => (r ? null : 'gone'), sent: true },
  claimMailbox: { args: [], run: (g: Game) => claimMailbox(g), at: MARKET },
  sellCommonGear: { args: [], run: (g: Game) => sellCommonGear(g), at: VENDOR },

  // ---- other systems' player actions
  playerRepairAll: { args: [], run: (g: Game) => playerRepairAll(g), at: VENDOR, sent: 0 },
  sellToCollector: { args: ['id', 'all'], run: (g: Game, id: string, n: number) => sellToCollector(g, id, n), at: VENDOR, ok: truthy, sent: 0 },
  deliverBlocks: { args: ['id', 'qty'], run: (g: Game, id: string, n: number) => deliverBlocks(g, id, n), ok: truthy, sent: 0 },
  pickAttunement: { args: ['enum:sword|bow|staff', 'id'], run: (g: Game, f: WeaponFamily, id: string) => pickAttunement(g, f, id), ok: okWord, sent: 'ok' },
  resetAttunements: { args: ['enum:sword|bow|staff'], run: (g: Game, f: WeaponFamily) => resetAttunements(g, f), ok: (r: boolean) => (r ? null : 'gold'), sent: true },
  pickGatherAttunement: { args: ['enum:hew|wild', 'id'], run: (g: Game, k: GatherGroup, id: string) => pickGatherAttunement(g, k, id), ok: okWord, sent: 'ok' },
  resetGatherAttunements: { args: ['enum:hew|wild'], run: (g: Game, k: GatherGroup) => resetGatherAttunements(g, k), ok: (r: boolean) => (r ? null : 'gold'), sent: true },
  setPlayerTitle: { args: ['id'], run: (g: Game, id: string) => setPlayerTitle(g, id), at: BOARD, ok: truthy, sent: true },
  playerHandIn: { args: ['idx'], run: (g: Game, id: number) => playerHandIn(g, id), at: BOARD, ok: okWord, sent: 'ok' },
  playerGearHandIn: { args: ['idx'], run: (g: Game, id: number) => playerGearHandIn(g, id), at: BOARD, ok: okWord, sent: 'ok' },
  grandDeliver: { args: ['id'], run: (g: Game, mat: string) => grandDeliver(g, mat), at: BOARD, ok: (r: string) => (r === 'ok' || r === 'done' ? null : r), sent: 'ok' },
  playerFill: { args: ['idx'], run: (g: Game, id: number) => playerFill(g, id), at: BOARD, ok: okWord, sent: 'ok' },
  sponsorGathering: { args: ['id'], run: (g: Game, id: string) => sponsorGathering(g, id), at: BOARD, ok: okFlag, msg: msgOf, sent: { ok: true, msg: '' } },
  playerGive: { args: ['id'], run: (g: Game, mat: string) => playerGive(g, mat), ok: okFlag, msg: msgOf, sent: { ok: true, msg: '' } },
  playerOffer: { args: ['id?'], run: (g: Game, mat?: string) => playerOffer(g, mat ?? undefined), ok: okFlag, msg: msgOf, sent: { ok: true, pts: 0, msg: '' } },
  weaveFlourish: { args: [], run: (g: Game) => weaveFlourish(g), ok: okFlag, msg: msgOf, sent: { ok: true, msg: '' } },
  wearFlourish: { args: ['id?'], run: (g: Game, id: string | null) => wearFlourish(g, id ?? null), ok: truthy, sent: true },
  playerEnchant: {
    args: ['bag', 'enum:temper|reforge|inscribe|ascend', 'idx?'],
    run: (g: Game, i: number, op: EnchantOp, a?: number) => playerEnchant(g, i, op, a ?? 0),
    at: RUNES,
    ok: okFlag,
    msg: msgOf,
    sent: null,
  },
  playerDisenchant: { args: ['bag'], run: (g: Game, i: number) => playerDisenchant(g, i), at: RUNES, ok: truthy, sent: false },
  factorBuy: { args: ['id', 'qty'], run: (g: Game, id: string, n: number) => factorBuy(g, id, n), at: FACTOR, ok: truthy, sent: 0 },
  factorSell: { args: ['id', 'qty'], run: (g: Game, id: string, n: number) => factorSell(g, id, n), at: FACTOR, ok: truthy, sent: 0 },
  barterBuy: { args: ['idx', 'id', 'id', 'qty'], run: (g: Game, s: number, ag: string, mat: string, q: number) => barterBuy(g, s, ag, mat, q), ok: okWord, sent: 'ok' },
  barterSell: { args: ['idx', 'id', 'id', 'qty'], run: (g: Game, s: number, ag: string, mat: string, q: number) => barterSell(g, s, ag, mat, q), ok: okWord, sent: 'ok' },
  sponsorCaravan: { args: ['id'], run: (g: Game, mat: string) => sponsorCaravan(g, mat), at: MARKET, ok: (r: unknown) => (typeof r === 'string' ? r : null), sent: null },
  fillOrder: { args: ['idx'], run: (g: Game, id: number) => fillOrder(g, id), ok: truthy, sent: true },
  plant: { args: ['idx', 'id'], run: (g: Game, i: number, seed: string) => plant(g, i, seed), ok: truthy, sent: true },
  plantAll: { args: ['id'], run: (g: Game, seed: string) => plantAll(g, seed), ok: truthy, sent: 0 },
  harvest: { args: ['idx'], run: (g: Game, i: number) => harvest(g, i), ok: truthy, sent: 0 },
  harvestAll: { args: [], run: (g: Game) => harvestAll(g), ok: truthy, sent: 0 },
  setOnShelf: { args: ['id'], run: (g: Game, id: string) => setOnShelf(g, id), ok: truthy, sent: true },
  takeFromShelf: { args: ['id'], run: (g: Game, id: string) => takeFromShelf(g, id), ok: truthy, sent: true },
  storeMat: { args: ['id'], run: (g: Game, id: string) => storeMat(g, id), ok: truthy, sent: 0 },
  swapWall: { args: ['id', 'id'], run: (g: Game, out: string, inn: string) => swapMount(g, out, inn), ok: truthy, sent: true },
  // ---- the Questbook (Quests Q2, ui/questbook.ts): the runner's own checks (status, the 8-quest cap) still apply; a
  // refused take comes back with the runner's words (the client toasts them)
  questAccept: { args: ['quest'], run: (g: Game, id: string) => accept(g, id), ok: (r: true | string) => (r === true ? null : 'refused'), msg: (r: true | string) => (typeof r === 'string' ? r : undefined), sent: true },
  questAbandon: { args: ['quest'], run: (g: Game, id: string) => abandon(g, id), ok: truthy, sent: true },
  questPin: { args: ['quest?'], run: (g: Game, id?: string | null) => pinQuest(g, id ?? null), ok: truthy, sent: true },
  questClaim: { args: ['quest'], run: (g: Game, id: string) => claim(g, id), ok: truthy, sent: true },
  questTitle: { args: ['text?'], run: (g: Game, t?: string | null) => wearTitle(g, t || null), ok: truthy, sent: true },
  questWelcome: { args: [], run: (g: Game) => readWelcome(g), sent: undefined },
  questSeen: { args: ['quests'], run: (g: Game, ids: string[]) => markSeen(g, ids), sent: undefined },
  questHandOver: { args: ['quest'], run: (g: Game, id: string) => handOverTo(g, id), ok: (r: true | string) => (r === true ? null : 'refused'), msg: (r: true | string) => (typeof r === 'string' ? r : undefined), sent: true },
  // not in the realm yet: a delve takes the Game below ground (the view does not follow it there before S3)
  beginDelve: { args: ['idx', 'id?'], run: (g: Game, d: number, sigil?: string) => beginDelve(g, d, sigil ?? undefined), solo: true, sent: null },
  inviteAlly: { args: ['id', 'idx'], run: (g: Game, id: string, depth: number) => inviteAlly(g, g.sim.byId(id)!, depth), solo: true, sent: { ok: false, why: 'realm' } },
} satisfies Record<string, OpDef>;

export type OpName = keyof typeof OPS;
type Run<K extends OpName> = (typeof OPS)[K]['run'];
type Tail<F> = F extends (g: Game, ...a: infer A) => unknown ? A : never;

/** An op of the player's: run on this Game (solo), or sent to the realm server (the Game's `remoteOp`). */
export function act<K extends OpName>(g: Game, op: K, ...args: Tail<Run<K>>): ReturnType<Run<K>> {
  if (g.remoteOp) return g.remoteOp(op, args) as ReturnType<Run<K>>;
  return (OPS[op].run as (g: Game, ...a: unknown[]) => ReturnType<Run<K>>)(g, ...args);
}

const ID = /^[A-Za-z0-9_:.-]{1,64}$/;
const isQuest = (v: unknown): v is string => typeof v === 'string' && Object.prototype.hasOwnProperty.call(QUEST, v);
const isInt = (v: unknown): v is number => Number.isInteger(v) && Math.abs(v as number) <= 1e9;

/** One argument checked against its kind (the player's state for slots), or `undefined` when it does not fit. */
function argOf(kind: string, v: unknown, g: Game): { v: unknown } | undefined {
  const opt = kind.endsWith('?');
  const k = opt ? kind.slice(0, -1) : kind;
  if (v === undefined || v === null) return opt ? { v: undefined } : k === 'all' ? { v: Infinity } : undefined;
  if (k.startsWith('enum:')) return typeof v === 'string' && k.slice(5).split('|').includes(v) ? { v } : undefined;
  switch (k) {
    case 'bag':
      return isInt(v) && v >= 0 && v < g.p.inv.length ? { v } : undefined;
    case 'stash':
      return isInt(v) && v >= 0 && v < g.p.stash.length ? { v } : undefined;
    case 'idx':
      return isInt(v) && v >= 0 ? { v } : undefined;
    case 'qty':
    case 'all':
      return isInt(v) && v >= 1 && v <= 1e6 ? { v } : undefined;
    case 'price':
      return typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 1e9 ? { v } : undefined;
    case 'id':
      return typeof v === 'string' && ID.test(v) ? { v } : undefined;
    case 'text':
      return typeof v === 'string' && v.length <= 64 ? { v } : undefined;
    case 'bool':
      return typeof v === 'boolean' ? { v } : undefined;
    case 'gear':
      return typeof v === 'string' && (SLOTS as readonly string[]).includes(v) ? { v } : undefined;
    case 'where':
      return v === 'ring' || v === 'amulet' ? { v } : isInt(v) && v >= 0 && v < g.p.inv.length ? { v } : undefined;
    case 'quest':
      return isQuest(v) ? { v } : undefined;
    case 'quests':
      return Array.isArray(v) && v.length <= 32 && v.every(isQuest) && new Set(v).size === v.length ? { v: [...v] } : undefined;
  }
  return undefined;
}

/** An op's arguments as the server takes them (null: a shape that does not fit, or more than its arguments). */
export function opArgs(def: OpDef, raw: unknown, g: Game): unknown[] | null {
  if (!Array.isArray(raw) || raw.length > def.args.length) return null;
  const out: unknown[] = [];
  for (let i = 0; i < def.args.length; i++) {
    const a = argOf(def.args[i], raw[i], g);
    if (!a) return null;
    out.push(a.v);
  }
  return out;
}

/** What a bag or vault slot holds, in a word the server compares (a piece of gear's id, a material's). */
export function entryKey(e: InvEntry | null | undefined): string {
  return !e ? '' : e.kind === 'item' ? e.item.uid : `m:${e.id}`;
}

/** What the slots an op names held when the client sent it (by argument index), so the server acts on the same. */
export function opExpect(def: OpDef, args: readonly unknown[], g: Game): Record<number, string> | undefined {
  let out: Record<number, string> | undefined;
  def.args.forEach((k, i) => {
    const v = args[i];
    if (!isInt(v)) return;
    const kk = k.replace('?', '');
    if (kk === 'bag' || kk === 'where') (out ??= {})[i] = entryKey(g.p.inv[v]);
    else if (kk === 'stash') (out ??= {})[i] = entryKey(g.p.stash[v]);
  });
  return out;
}

/** The slots still hold what the client saw (`x` from `opExpect`); false if any changed since. */
export function opSame(def: OpDef, args: readonly unknown[], x: unknown, g: Game): boolean {
  if (!x || typeof x !== 'object') return true;
  const want = x as Record<string, unknown>;
  for (const [k, v] of Object.entries(want)) {
    const i = Number(k);
    const kind = def.args[i]?.replace('?', '');
    const a = args[i];
    if (!isInt(a) || typeof v !== 'string') continue;
    const have = kind === 'stash' ? g.p.stash[a] : kind === 'bag' || kind === 'where' ? g.p.inv[a] : undefined;
    if (kind && have !== undefined && entryKey(have) !== v) return false;
  }
  return true;
}

/** Where the op must be done from: true if the player stands within range of one of its stations. */
export function opAt(def: OpDef, g: Game): boolean {
  if (!def.at) return true;
  const [ids, r] = def.at;
  return ids.some((id) => g.nearStation(id as never, r));
}

/** The player's words for an op's refusal codes (the client's toast). */
export const REFUSAL: Record<string, string> = {
  range: 'You are too far away for that.',
  gone: 'That is no longer there.',
  gold: 'Not enough gold.',
  missing: 'You do not carry what that needs.',
  bags: 'Your bags are full!',
  room: 'Your bags are full!',
  moved: 'Your bags changed: try again.',
  stock: 'They have no more of that.',
  bad: 'That cannot be done.',
  not_in: 'You are not in the realm right now.',
  solo: 'That is not part of this realm yet.',
  locked: 'That is still locked.',
  taken: 'That is already chosen.',
  order: 'Choose the earlier tiers first.',
  none: 'That part of the order is closed.',
  cargo: 'That cargo is no longer on offer.',
  blocked: 'That cannot happen right now.',
  refused: 'That did not work.',
  busy: 'Too many actions at once: slow down.',
};
