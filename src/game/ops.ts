// S2.3 (docs/SERVER.md "S2.3"): every state-changing action the panels take, as a named `op` with typed arguments.
// The solo game runs each one at once on its own Game (`act` is a plain call there, nothing else changes). On the realm
// server's client (`?realm=server`) the Game has a `remoteOp` (src/net/realmview.ts `bindGame`): the op travels to the
// server instead (`op { o, a, x }`), which checks its arguments' shapes here (`opArgs`), where the player stands
// (`at`), that the bag and vault slots still hold what the client saw (`x`, `opExpect`), then runs the same function
// on its authoritative Game and acks with a reason. The panel gets `sent` back at once (an answer that says "on its
// way": the server's patch and events bring the outcome, a refusal comes as a toast).
// Game methods that are ops (`method: true`) keep their name, so the panels call `g.equip(i)` as always: the realm
// client replaces those methods on its Game instance. Functions are called through `act(g, 'name', ...args)`.
// S2.4 (docs/design/s24-ops.md): the homestead's, the guild's and the party's panels as ops too (`home*`, `guild*`,
// `party*`); a croft op needs the player at their croft (`near`), and the guild's founding and joining wait for S3.2.
// DOM-free (the server imports it).
import { LANDS } from '../data/lands';
import { landAct } from './firstlands';
import { fmtDuration } from '../core/util';
import { MAT, SLOTS, type InvEntry, type Slot } from '../data/items';
import { DECORS, STRUCTS, UPGRADES, type HomeStructId, type UpgradeId } from '../data/homestead';
import type { Game } from './game';
import { refOf } from './actor';
import type { Station } from './world';
import { pickAttunement, pickGatherAttunement, resetAttunements, resetGatherAttunements, type GatherGroup, type WeaponFamily } from './attune';
import { barterBuy, barterSell } from './campbarter';
import { sponsorCaravan } from './caravans';
import { collectHunt, takeHunt } from './realm/wildhunt';
import { grandDeliver, playerGearHandIn, playerHandIn, setPlayerTitle } from './contracts';
import { inviteAlly } from './delveallies';
import { beginDelve } from './dungeon';
import { playerDisenchant, playerEnchant, type EnchantOp } from './enchanting';
import { factorBuy, factorSell } from './factor';
import { harvest, harvestAll, plant, plantAll } from './farming';
import { playerGive, sponsorGathering } from './gatherings';
import { fillOrder } from './granary';
import {
  buildCoop,
  build as buildStruct,
  buildUpgrade,
  claimCroft,
  clearStall,
  collectEggs,
  hangRack,
  harvestBed,
  harvestGarden,
  homefire,
  moveDecor,
  placeDecor,
  sendToPost,
  setStallPrice,
  setupHive,
  sowAll,
  sowBed,
  stockStall,
  storeAll,
  storeMat,
  swapMount,
  takeDown,
  takeHoney,
  takeMat,
  nearCroft,
} from './homestead';
import { atOwnCroft, lookAtCroft } from './croftvisit';
import { HALL, type HallLine } from './guilds';
import type { PartyResult } from './parties';
import { guildAccept, guildDecline, guildLeave, partyAccept, partyDecline } from './socialops';
import { abandon, accept, claim, handOverTo, markSeen, pinQuest, readWelcome, talkTo, wearTitle } from './quests';
import { QUEST } from '../data/quests';
import { sellToCollector, setOnShelf, takeFromShelf } from './lore';
import { setAim } from './aims';
import { FIRST_LOGS } from '../data/kiln';
import { kilnBank, kilnClear, kilnDraw, kilnFeed, kilnSet, logsCarried } from './kiln';
import { playerFill } from './needs';
import { isNotice } from './notices';
import { playerRepairAll, playerRepairCost, playerRepairables, repairEverything } from './repair';
import { playerOffer, wearFlourish, weaveFlourish } from './seasons';
import { deliverBlocks, deliverFittings } from './works';
import { callCrew, takeRope } from './raising';
import { giveSeason, giveSeasonGood } from './seasonwork';
import { atSeasonSite, nearSeasonWork } from './worksite';
import { SEASON_REFUSED } from '../data/seasonworktext';
import { buyGearListing, cancelMyOrder, claimMailbox, delistMine, destroySlot, listGear, lookPrice, marketBuy, marketSell, sawPrice, sellCommonGear, sortBags } from './playerops';
import { BOONS } from '../data/items';
import { MARK_IDS, MARKS, PERSON, POT_BOON, type MarkId, type PersonId } from '../data/townsfolk';
import { parcelTake } from './parcels';
import { tallyPay, tallyTake } from './tally';
import { weigh } from './weigh';
import { PATRON_BY_ID, playerRep } from './contracts';
import { addMat, canAddMat, countMat, removeMat } from './inventory';
import { ORDERS_FULL, ordersFor, placeOrder } from './market';
import { realmDay, untilNextDay } from './ruins';
import { beltPlan } from './townanswers/gear';
import { MARK_STANDING } from './townkit';
import { waysideSwap } from './townanswers/wayside';
import { giveToTown } from './townnews';
import { newTown, potEat, potWorth } from './townwork';

/**
 * Argument kinds (a trailing `?` makes one optional: absent or null):
 * - `bag` / `stash`: a slot of the player's own bags / vault (in range; `x` says what the client saw in it)
 * - `idx`: a non-negative integer (an order, a notice, a plot); `qty`: a positive integer; `all`: a quantity or null
 *   (everything); `price`: a positive number
 * - `id`: a content or record id (letters, digits, `_ : . -`); `text`: free text up to 64 characters
 * - `bool`; `gear`: an equipment slot; `where`: a worn talisman slot or a bag slot
 * - `enum:a|b|c`: one of those words
 * - `quest`: a quest id this build knows, or a rotating notice's; `quests`: a list of them (at most 64: every quest and notice, no repeats)
 * - `mat`: a material id this build knows (S2.4: never a name an object has of its own, like `constructor`)
 */
export type ArgKind = string;

export interface OpDef {
  args: readonly ArgKind[];
  run: (g: Game, ...a: any[]) => unknown;
  /** Where the player must stand (the server checks): any of these stations, within this many tiles. */
  at?: readonly [readonly Station['id'][], number];
  /** S2.4: the game's own rule for where the player must be (the server checks it with `at`): e.g. at their croft. */
  near?: (g: Game) => boolean;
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

/** `true`, or why not in words (as questHandOver reads it). */
const trueOr = { ok: (r: true | string) => (r === true ? null : 'refused'), msg: (r: true | string) => (typeof r === 'string' ? r : undefined) };

const VENDOR: OpDef['at'] = [['vendor'], 4.5];
const VAULT: OpDef['at'] = [['vault'], 4.5];
const MARKET: OpDef['at'] = [['market'], 4.5];
const RUNES: OpDef['at'] = [['runestone'], 4.5];
const BOARD: OpDef['at'] = [['contracts'], 4.5];
const FACTOR: OpDef['at'] = [['scorch_factor'], 4.5];
const KILN: OpDef['at'] = [['kiln'], 4.5];
const okWord = (r: unknown) => (r === 'ok' ? null : typeof r === 'string' ? r : 'refused');
const okFlag = (r: { ok: boolean } | null | undefined) => (r && r.ok ? null : 'said');
const msgOf = (r: { msg?: string; text?: string } | null | undefined) => r?.msg ?? r?.text;
const truthy = (r: unknown) => (r ? null : 'refused');
/** S2.4: done when the answer is truthy, else the game said why (a toast); if it said nothing the server answers `refused`. */
const said = (r: unknown) => (r ? null : 'said');
/** S2.4: an answer that is null when done, else the game's words (not toasted: the client toasts them). */
const errText = { ok: (r: string | null) => (r == null ? null : 'said'), msg: (r: string | null) => r ?? undefined };
/** S2.4: a party call's answer (`PartyResult`): its reason is the game's words. */
const partyAns = { ok: (r: PartyResult) => (r.ok ? null : 'said'), msg: (r: PartyResult) => (r.ok ? undefined : r.reason || undefined) };
/** What a party op answers at once in the realm (the frame redraws when the mirror brings the party). */
const PARTY_SENT: PartyResult = { ok: true, reason: '', code: 'ok' };
/** An `enum:` kind made of these ids. */
const oneOf = (ids: readonly string[]) => `enum:${ids.join('|')}`;
const STRUCT_IDS = oneOf(STRUCTS.map((s) => s.id));
const UPGRADE_IDS = oneOf(UPGRADES.map((u) => u.id));
const DECOR_IDS = oneOf(DECORS.map((d) => d.id));
const HALL_LINES = oneOf(HALL.map((h) => h.id));

// ---- the residents of the starting town (docs/design/town/people.md §7; their arguments: `CardOp` in townkit.ts). Each is
// done at the person or at their station in their town (`Game.nearSeat`). What a card showed may be gone by now, so each
// looks again, then takes and gives at once: 'ok', or a refusal code with nothing changed.

const byResident = (seat: PersonId) => (g: Game) => g.nearSeat(seat);

/** Goods given away for good, at base value (ledger `matOut`). */
function sunk(g: Game, key: 'pot' | 'marks', mat: string, n: number) {
  const L = (g.s.ledger.matOut ??= {});
  L[key] = (L[key] ?? 0) + n * MAT[mat].baseValue;
}

/** To the standing bids of others at `price` or better, as many as they take now; nothing stays on the book. */
function sellToBids(g: Game, mat: string, qty: number, price: number): string {
  const me = refOf(g);
  const have = countMat(g.p.inv, mat);
  if (!have) return 'missing';
  let depth = 0;
  for (const o of ordersFor(g.s.market, mat)) if (o.side === 'buy' && o.owner !== me && o.price >= price) depth += o.qty;
  const q = Math.min(qty, have, depth);
  if (!q) return 'first';
  removeMat(g.p.inv, mat, q);
  sawPrice(g); // (the trader told them)
  placeOrder(g.s.market, g.settlement, g.now, me, 'sell', mat, price, q, false);
  g.emit('inv');
  g.checkGoals();
  return 'ok';
}

/** From the Vault to the bags, all that was asked (or all the Vault holds), or nothing. */
function fetchFromVault(g: Game, mat: string, qty: number): string {
  const q = Math.min(qty, countMat(g.p.stash, mat));
  if (!q) return 'gone';
  if (!canAddMat(g.p.inv, mat, q)) return 'bags';
  removeMat(g.p.stash, mat, q);
  addMat(g.p.inv, mat, q);
  g.emit('inv');
  return 'ok';
}

/** Dorcas's basket, made again from the book as it is now; refused when it costs more than the `total` shown. */
function fillBelt(g: Game, total: number): string {
  const plan = beltPlan(g);
  if (!plan.qty) return 'stock';
  if (plan.total > total) return 'risen';
  if (g.p.gold < plan.total) return 'gold';
  const buys = plan.halves.flatMap((h) => h.buys);
  const room = g.p.inv.map((e) => e && { ...e });
  if (buys.some(([mat, , n]) => addMat(room, mat, n) > 0)) return 'bags';
  const me = refOf(g);
  for (const [mat, price, n] of buys) {
    g.p.gold -= price * n;
    placeOrder(g.s.market, g.settlement, g.now, me, 'buy', mat, price, n, false);
  }
  g.emit('gold');
  g.emit('inv');
  g.checkGoals();
  return 'ok';
}

/** Hilde's mending, for the bill as it stands; refused when it comes to more than the `total` shown. */
function mendGear(g: Game, total: number): string {
  if (playerRepairCost(g, playerRepairables(g)) > total) return 'risen';
  return repairEverything(g) ? 'ok' : 'said';
}

function putInPot(g: Game, mat: string, qty: number): string {
  if (!potWorth(mat)) return 'bad';
  const n = Math.min(qty, countMat(g.p.inv, mat));
  if (!n) return 'missing';
  const took = giveToTown(g, 'pot', mat, n, g.p.name, false, refOf(g));
  if (!took) return 'full';
  removeMat(g.p.inv, mat, took);
  sunk(g, 'pot', mat, took);
  g.emit('inv');
  g.checkGoals();
  return 'ok';
}

function eatBowl(g: Game): string {
  const mine = g.p.town ?? {};
  const r = potEat((g.s.town ??= newTown()), mine, realmDay(g.now));
  if (r !== 'ok') return r;
  g.p.town = mine;
  const b = BOONS[POT_BOON];
  g.p.tonics = [...(g.p.tonics ?? []).filter((t) => t.id !== POT_BOON), { id: POT_BOON, until: g.now + b.buff.dur }];
  g.recalc();
  g.float(g.p.x, g.p.y - 1, b.name, b.color, true);
  g.toast(`A bowl from the common pot. ${b.name}: +${b.buff.value} health a second for ${Math.round(b.buff.dur / 60)} minutes.`, b.color);
  g.emit('equip');
  return 'ok';
}

/** A gift to a mark: at its own keeper (which one is the argument's, so the range is checked here and not by `near`). */
function mendMark(g: Game, id: MarkId, qty: number): string {
  const { seat, mat, patron } = MARKS[id];
  if (!g.nearSeat(seat)) return 'range';
  const n = Math.min(qty, countMat(g.p.inv, mat));
  if (!n) return 'missing';
  const took = giveToTown(g, id, mat, n, g.p.name);
  if (!took) return 'whole';
  removeMat(g.p.inv, mat, took);
  sunk(g, 'marks', mat, took);
  // (rounded down, so that giving one at a time earns no more than giving all at once)
  const standing = Math.floor((took * MAT[mat].baseValue * MARK_STANDING) / 100);
  if (standing) playerRep(g, PATRON_BY_ID[patron].name, standing);
  g.emit('inv');
  g.checkGoals();
  return 'ok';
}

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
  lookPrice: { args: ['mat'], run: (g: Game, mat: string) => lookPrice(g, mat), at: MARKET, ok: truthy, sent: true },
  marketBuy: { args: ['id', 'price', 'qty'], run: (g: Game, mat: string, p: number, q: number) => marketBuy(g, mat, p, q), at: MARKET, ok: (r: number) => (r >= 0 ? null : r === -2 ? 'refused' : 'gold'), msg: (r: number) => (r === -2 ? ORDERS_FULL : undefined), sent: 0 },
  marketSell: { args: ['id', 'price', 'qty'], run: (g: Game, mat: string, p: number, q: number) => marketSell(g, mat, p, q), at: MARKET, ok: (r: [number, number] | null) => (!r ? 'missing' : r[0] < 0 ? 'refused' : null), msg: (r: [number, number] | null) => (r && r[0] < 0 ? ORDERS_FULL : undefined), sent: [0, 1] },
  cancelMyOrder: { args: ['idx'], run: (g: Game, id: number) => cancelMyOrder(g, id), at: MARKET, ok: (r: boolean) => (r ? null : 'gone'), sent: true },
  delistMine: { args: ['idx'], run: (g: Game, id: number) => delistMine(g, id), at: MARKET, ok: (r: boolean) => (r ? null : 'gone'), sent: true },
  claimMailbox: { args: [], run: (g: Game) => claimMailbox(g), at: MARKET },
  sellCommonGear: { args: [], run: (g: Game) => sellCommonGear(g), at: VENDOR },

  // ---- other systems' player actions
  playerRepairAll: { args: [], run: (g: Game) => playerRepairAll(g), at: VENDOR, sent: 0 },
  sellToCollector: { args: ['id', 'all'], run: (g: Game, id: string, n: number) => sellToCollector(g, id, n), at: VENDOR, ok: truthy, sent: 0 },
  deliverBlocks: { args: ['id', 'qty'], run: (g: Game, id: string, n: number) => deliverBlocks(g, id, n), ok: truthy, sent: 0 },
  deliverFittings: { args: ['id', 'qty'], run: (g: Game, id: string, n: number) => deliverFittings(g, id, n), ok: truthy, sent: 0 },
  giveSeason: { args: [], run: (g: Game) => giveSeason(g), near: nearSeasonWork, ok: truthy, sent: 0 },
  giveSeasonGood: { args: ['mat', 'qty'], run: (g: Game, mat: string, n: number) => giveSeasonGood(g, mat, n), near: nearSeasonWork, ok: truthy, sent: 0 },
  callCrew: { args: [], run: (g: Game) => callCrew(g), near: nearSeasonWork, ok: okWord, sent: 'ok' },
  takeRope: { args: [], run: (g: Game) => takeRope(g), near: atSeasonSite, ok: okWord, sent: 'ok' },
  pickAttunement: { args: ['enum:sword|bow|staff', 'id'], run: (g: Game, f: WeaponFamily, id: string) => pickAttunement(g, f, id), ok: okWord, sent: 'ok' },
  resetAttunements: { args: ['enum:sword|bow|staff'], run: (g: Game, f: WeaponFamily) => resetAttunements(g, f), ok: (r: boolean) => (r ? null : 'gold'), sent: true },
  pickGatherAttunement: { args: ['enum:hew|wild', 'id'], run: (g: Game, k: GatherGroup, id: string) => pickGatherAttunement(g, k, id), ok: okWord, sent: 'ok' },
  resetGatherAttunements: { args: ['enum:hew|wild'], run: (g: Game, k: GatherGroup) => resetGatherAttunements(g, k), ok: (r: boolean) => (r ? null : 'gold'), sent: true },
  setPlayerTitle: { args: ['id'], run: (g: Game, id: string) => setPlayerTitle(g, id), at: BOARD, ok: truthy, sent: true },
  playerHandIn: { args: ['idx'], run: (g: Game, id: number) => playerHandIn(g, id), at: BOARD, ok: okWord, sent: 'ok' },
  takeHunt: { args: [], run: (g: Game) => takeHunt(g), at: BOARD, ok: okWord, sent: 'ok' },
  collectHunt: { args: [], run: (g: Game) => collectHunt(g), at: BOARD, ok: okWord, sent: 'ok' },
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
  plant: { args: ['idx', 'id', 'bool?'], run: (g: Game, i: number, seed: string, pot?: boolean) => plant(g, i, seed, undefined, !!pot), ok: truthy, sent: true },
  plantAll: { args: ['id', 'bool?'], run: (g: Game, seed: string, pot?: boolean) => plantAll(g, seed, undefined, !!pot), ok: truthy, sent: 0 },
  harvest: { args: ['idx'], run: (g: Game, i: number) => harvest(g, i), ok: truthy, sent: 0 },
  harvestAll: { args: [], run: (g: Game) => harvestAll(g), ok: truthy, sent: 0 },
  setOnShelf: { args: ['id'], run: (g: Game, id: string) => setOnShelf(g, id), near: atOwnCroft, ok: truthy, sent: true },
  takeFromShelf: { args: ['id'], run: (g: Game, id: string) => takeFromShelf(g, id), near: atOwnCroft, ok: truthy, sent: true },
  storeMat: { args: ['id'], run: (g: Game, id: string) => storeMat(g, id), near: atOwnCroft, ok: truthy, sent: 0 },
  swapWall: { args: ['id', 'id'], run: (g: Game, out: string, inn: string) => swapMount(g, out, inn), near: atOwnCroft, ok: truthy, sent: true },
  // ---- the Questbook (Quests Q2, ui/questbook.ts): the runner's own checks (status, the 8-quest cap) still apply; a
  // refused take comes back with the runner's words (the client toasts them)
  questAccept: { args: ['quest'], run: (g: Game, id: string) => accept(g, id), ok: (r: true | string) => (r === true ? null : 'refused'), msg: (r: true | string) => (typeof r === 'string' ? r : undefined), sent: true },
  questAbandon: { args: ['quest'], run: (g: Game, id: string) => abandon(g, id), ok: truthy, sent: true },
  questPin: { args: ['quest?'], run: (g: Game, id?: string | null) => pinQuest(g, id ?? null), ok: truthy, sent: true },
  questClaim: { args: ['quest'], run: (g: Game, id: string) => claim(g, id), ok: truthy, sent: true },
  questTitle: { args: ['text?'], run: (g: Game, t?: string | null) => wearTitle(g, t || null), ok: truthy, sent: true },
  questWelcome: { args: [], run: (g: Game) => readWelcome(g), sent: undefined },
  questSeen: { args: ['quests'], run: (g: Game, ids: string[]) => markSeen(g, ids), ok: () => null, sent: undefined },
  questHandOver: { args: ['quest'], run: (g: Game, id: string) => handOverTo(g, id), ok: (r: true | string) => (r === true ? null : 'refused'), msg: (r: true | string) => (typeof r === 'string' ? r : undefined), sent: true },
  // ---- S2.4: Thistledown Croft (ui/homestead.ts). Every one needs the player at their croft (`near`): the realm's map
  // has no croft yet, so the server answers `range` there until S3.5 brings each player's homestead.
  // S3.5b: another player's croft to look at, by their name (none: back to one's own)
  homeLook: { args: ['text?'], run: (g: Game, name: string | null) => lookAtCroft(g, name ?? null), near: nearCroft, ok: truthy, sent: true },
  homeClaim: { args: [], run: (g: Game) => claimCroft(g), near: atOwnCroft, ok: said, sent: true },
  homeRest: { args: [], run: (g: Game) => homefire(g), near: atOwnCroft, ok: said, sent: true },
  homeBuild: { args: [STRUCT_IDS], run: (g: Game, id: HomeStructId) => buildStruct(g, id), near: atOwnCroft, ok: said, sent: true },
  homeUpgrade: { args: [UPGRADE_IDS], run: (g: Game, id: UpgradeId) => buildUpgrade(g, id), near: atOwnCroft, ok: said, sent: true },
  homeStoreAll: { args: [], run: (g: Game) => storeAll(g), near: atOwnCroft, ok: said, sent: 0 },
  homeTake: { args: ['mat', 'all'], run: (g: Game, id: string, n: number) => takeMat(g, id, n), near: atOwnCroft, ok: said, sent: 0 },
  homeHang: { args: ['mat'], run: (g: Game, raw: string) => hangRack(g, raw), near: atOwnCroft, ok: said, sent: 0 },
  homeTakeDown: { args: [], run: (g: Game) => takeDown(g), near: atOwnCroft, ok: said, sent: 0 },
  homeCart: {
    args: [],
    run: (g: Game) => sendToPost(g),
    near: atOwnCroft,
    ok: (r: { sold: number; listed: number }) => (r.sold + r.listed > 0 ? null : 'said'),
    sent: { sold: 0, listed: 0, gold: 0 },
  },
  homeSow: { args: ['idx', 'mat'], run: (g: Game, i: number, seed: string) => sowBed(g, i, seed), near: atOwnCroft, ok: said, sent: true },
  homeSowAll: { args: ['mat'], run: (g: Game, seed: string) => sowAll(g, seed), near: atOwnCroft, ok: said, sent: 0 },
  homeHarvest: { args: ['idx'], run: (g: Game, i: number) => harvestBed(g, i), near: atOwnCroft, ok: said, sent: 0 },
  homeHarvestAll: { args: [], run: (g: Game) => harvestGarden(g), near: atOwnCroft, ok: said, sent: 0 },
  homeStock: { args: ['mat'], run: (g: Game, id: string) => stockStall(g, id), near: atOwnCroft, ok: said, sent: 0 },
  homePrice: { args: ['price'], run: (g: Game, price: number) => setStallPrice(g, price), near: atOwnCroft, ok: said, sent: true },
  homeUnstall: { args: [], run: (g: Game) => clearStall(g), near: atOwnCroft, ok: said, sent: 0 },
  homeHive: { args: [], run: (g: Game) => setupHive(g), near: atOwnCroft, ok: said, sent: true },
  homeHoney: { args: [], run: (g: Game) => takeHoney(g), near: atOwnCroft, ok: said, sent: 0 },
  homeCoop: { args: [], run: (g: Game) => buildCoop(g), near: atOwnCroft, ok: said, sent: true },
  homeEggs: { args: [], run: (g: Game) => collectEggs(g), near: atOwnCroft, ok: said, sent: 0 },
  homeDecor: { args: [DECOR_IDS, 'idx'], run: (g: Game, id: string, pad: number) => placeDecor(g, id, pad), near: atOwnCroft, ok: said, sent: true },
  homeDecorMove: { args: ['idx', 'idx'], run: (g: Game, from: number, to: number) => moveDecor(g, from, to), near: atOwnCroft, ok: said, sent: true },
  // ---- S2.4: the guild tab (ui/guildui.ts). The realm's guilds know the player as the seat 'player', whoever sits in
  // it: founding and joining wait for S3.2 (a ref per character), so a guild never passes from one player to the next.
  guildFound: { args: ['text'], run: (g: Game, name: string) => g.sim.guilds.found(name), ...errText, sent: null, solo: true },
  guildAccept: { args: [], run: (g: Game) => guildAccept(g), ok: truthy, sent: true, solo: true },
  guildDecline: { args: [], run: (g: Game) => guildDecline(g), ok: truthy, sent: true },
  guildLeave: { args: [], run: (g: Game) => guildLeave(g), ok: truthy, sent: true },
  guildBuild: { args: [HALL_LINES], run: (g: Game, line: HallLine) => g.sim.guilds.playerBuild(line), ...errText, sent: null },
  guildDonate: { args: ['qty'], run: (g: Game, n: number) => g.sim.guilds.donate(n), ok: truthy, sent: true },
  guildDeliver: { args: [], run: (g: Game) => g.sim.guilds.charters.deliver(), ok: truthy, sent: 0 },
  guildWager: { args: [], run: (g: Game) => g.sim.guilds.feuds.acceptWager(), ...errText, sent: null },
  // ---- S2.4: the party frame, its invite card and the profile card's party line (ui/partyapi.ts)
  partyAccept: { args: [], run: (g: Game) => partyAccept(g), ...partyAns, sent: PARTY_SENT },
  partyDecline: { args: [], run: (g: Game) => partyDecline(g), ...partyAns, sent: PARTY_SENT },
  partyLeave: { args: [], run: (g: Game) => g.sim.parties.leave(refOf(g)), ...partyAns, sent: PARTY_SENT },
  partyInvite: { args: ['id'], run: (g: Game, id: string) => g.sim.parties.inviteAgent(id, refOf(g)), ...partyAns, sent: PARTY_SENT },
  partyAsk: { args: ['idx'], run: (g: Game, id: number) => g.sim.parties.askToJoin(id, refOf(g)), ...partyAns, sent: PARTY_SENT },
  partyKick: { args: ['id'], run: (g: Game, ref: string) => g.sim.parties.kick(ref, refOf(g)), ...partyAns, sent: PARTY_SENT },
  partyLead: { args: ['id'], run: (g: Game, ref: string) => g.sim.parties.setLeader(ref, refOf(g)), ...partyAns, sent: PARTY_SENT },
  // not in the realm yet: a delve takes the Game below ground (the view does not follow it there before S3)
  beginDelve: { args: ['idx', 'id?'], run: (g: Game, d: number, sigil?: string) => beginDelve(g, d, sigil ?? undefined), solo: true, sent: null },
  inviteAlly: { args: ['id', 'idx'], run: (g: Game, id: string, depth: number) => inviteAlly(g, g.sim.byId(id)!, depth), solo: true, sent: { ok: false, why: 'realm' } },
  // ---- the residents' cards and slates (a planned town with residents only: nowhere else is anybody near them)
  townSell: { args: ['mat', 'qty', 'price'], run: sellToBids, near: byResident('trader'), ok: okWord, sent: 'ok' },
  townFetch: { args: ['mat', 'qty'], run: fetchFromVault, near: byResident('vault_clerk'), ok: okWord, sent: 'ok' },
  townBelt: { args: ['price'], run: fillBelt, near: byResident('apothecary'), ok: okWord, sent: 'ok' },
  townRepair: { args: ['price'], run: mendGear, near: byResident('smith'), ok: okWord, sent: 'ok' },
  potGive: { args: ['mat', 'qty'], run: putInPot, near: byResident('innkeeper'), ok: okWord, sent: 'ok' },
  potEat: { args: [], run: eatBowl, near: byResident('innkeeper'), ok: okWord, sent: 'ok' },
  markGive: { args: [oneOf(MARK_IDS), 'qty'], run: mendMark, ok: okWord, sent: 'ok' },
  // slice B2 (until their tickets land each refuses; no button sends them)
  tallyTake: { args: [], run: (g: Game) => tallyTake(g), near: byResident('gate_wardens'), ok: okWord, sent: 'ok' },
  tallyPay: { args: [], run: (g: Game) => tallyPay(g), near: byResident('gate_wardens'), ok: okWord, sent: 'ok' },
  parcelTake: { args: ['idx', 'id?'], run: (g: Game, id: number, hub?: string | null) => parcelTake(g, id, hub), near: byResident('courier'), ok: okWord, sent: 'ok' },
  // ---- Kilncraft (kiln.ts) and what one is after at a node (aims.ts); closed: 'bad' or 'range', nothing changes
  kilnSet: { args: ['mat'], run: kilnSet, at: KILN, ok: okWord, sent: 'ok' },
  kilnBank: { args: ['mat'], run: kilnBank, at: KILN, ok: okWord, sent: 'ok' },
  kilnFeed: { args: ['mat'], run: kilnFeed, at: KILN, ok: okWord, sent: 'ok' },
  kilnDraw: { args: [], run: kilnDraw, at: KILN, ok: okWord, sent: 'ok' },
  kilnClear: { args: [], run: kilnClear, at: KILN, ok: okWord, sent: 'ok' },
  setAim: { args: ['id', 'mat'], run: setAim, ok: okWord, sent: 'ok' },
  weigh: { args: ['quest', 'text', 'text', 'text'], run: (g: Game, q: string, place: string, part: string, item: string) => weigh(g, q, { place, part, item }), near: byResident('registrar'), ok: okWord, sent: 'ok' },
  // a button of a first land's card (`landAct` looks: near enough, the goods there, the act open)
  landAct: { args: [oneOf(LANDS.map((l) => l.id)), 'text'], run: (g: Game, id: string, a: string) => landAct(g, id, a), ...trueOr, sent: true },
  // (Marten's swap, on his card: `waysideSwap` looks, too)
  waysideSwap: { args: [], run: (g: Game) => waysideSwap(g), ...trueOr, sent: true },
  // company on the realm (docs/design/realm-parties.md §3.3): who, where and whether is looked up there; closed: 'none'
  bandAsk: { args: ['text', 'idx'], run: (g: Game, key: string, n: number) => g.sim.band?.ask(key, n) ?? 'none', near: byResident('gate_wardens'), ok: okWord, sent: 'ok' },
  bandPart: { args: [], run: (g: Game) => g.sim.band?.part() ?? 'none', ok: okWord, sent: 'ok' },
  bandSeen: { args: ['idx'], run: (g: Game, id: number) => g.sim.band?.seen(id) ?? 'none', ok: okWord, sent: 'ok' },
  // (by the person themselves: `talkTo` looks)
  townTalk: { args: [oneOf(Object.keys(PERSON)), 'quest', 'text?'], run: (g: Game, who: PersonId, q: string, c?: string | null) => talkTo(g, who, q, c || undefined), ok: (r: true | string) => (r === true ? null : 'refused'), msg: (r: true | string) => (typeof r === 'string' ? r : undefined), sent: true },
} satisfies Record<string, OpDef>;

export type OpName = keyof typeof OPS;
type Run<K extends OpName> = (typeof OPS)[K]['run'];
type Tail<F> = F extends (g: Game, ...a: infer A) => unknown ? A : never;

/** An op of the player's: run on this Game (solo), or sent to the realm server (the Game's `remoteOp`). */
export function act<K extends OpName>(g: Game, op: K, ...args: Tail<Run<K>>): ReturnType<Run<K>> {
  if (g.remoteOp) return g.remoteOp(op, args) as ReturnType<Run<K>>;
  return (OPS[op].run as (g: Game, ...a: unknown[]) => ReturnType<Run<K>>)(g, ...args);
}

/** The longest list of quests and notices an op takes: well over all there are (65 in v0.270.0, one more than the 64 it was). */
const LIST_MOST = 256;
const ID = /^[A-Za-z0-9_:.-]{1,64}$/;
const isQuest = (v: unknown): v is string => typeof v === 'string' && (Object.prototype.hasOwnProperty.call(QUEST, v) || isNotice(v));
const isMat = (v: unknown): v is string => typeof v === 'string' && Object.prototype.hasOwnProperty.call(MAT, v);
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
    case 'mat':
      return isMat(v) ? { v } : undefined;
    case 'quests':
      return Array.isArray(v) && v.length <= LIST_MOST && v.every(isQuest) && new Set(v).size === v.length ? { v: [...v] } : undefined;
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

/** Where the op must be done from: true if the player stands within range of one of its stations (and `near` holds). */
export function opAt(def: OpDef, g: Game): boolean {
  if (def.near && !def.near(g)) return false;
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
  first: 'Somebody was first. Your goods are still yours.',
  risen: 'The price has gone up. Nothing was taken.',
  had: 'You have had your bowl today.',
  empty: 'The pot is empty.',
  full: 'The pot is full.',
  whole: 'That is whole already.',
  burning: 'The last log is still catching.',
  cold: 'Nothing stands in the kiln.',
  lit: 'The kiln is already at work.',
  rung: 'It has rung. Draw it.',
  raw: 'It has not rung yet.',
  shelf: 'No room for another banked batch.',
  logs: 'Too few logs: the fire would go out before the ware is done.',
};

/** The refusals of the town's cards that need words of their own. */
function ownWords(g: Game, op: string, code: string): string | undefined {
  if (op === 'tallyTake' || op === 'tallyPay') return code === 'missing' ? 'Not twelve yet.' : code === 'none' ? REFUSAL.refused : undefined;
  // (the riddle was solved, dropped or made ready since the card was drawn)
  if (op === 'weigh') return code === 'none' ? 'There is nothing left to weigh in that one.' : undefined;
  if (op === 'bandAsk') return code === 'gone' || code === 'none' ? 'They have just left.' : code === 'full' ? 'Nobody else can come along now.' : undefined;
  if (op === 'kilnSet' && code === 'logs') return `Too few logs: the fire would go out before the ware is done. Bring ${Math.max(FIRST_LOGS, logsCarried(g) + 1)} Pine Logs.`;
  if (op === 'bandPart') return code === 'none' ? 'Nobody is with you.' : undefined;
  if (SEASON_REFUSED[op]) return SEASON_REFUSED[op][code];
  if (op !== 'parcelTake') return undefined;
  if (code === 'gone') return 'Somebody was first.';
  if (code === 'had') return `Three today. The next in ${fmtDuration(untilNextDay(g.now))}.`;
  return code === 'locked' ? 'Its road is too hard for you yet.' : undefined;
}

/** What a refused op tells the player, in a card and in a toast alike. */
export const refusalOf = (g: Game, op: string, code: string): string => ownWords(g, op, code) || REFUSAL[code] || REFUSAL.refused;
