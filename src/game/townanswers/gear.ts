// Dorcas Venn and Hilde Toll (docs/design/town/people.md §2, §6): the belt before the road, the next piece to wear.
// Ticket P4. The worked example of an answer, with its tests, is `linus` in trade.ts.
import { BASE, MAT, SLOTS, type Item, type Slot } from '../../data/items';
import { RECIPES, STATION_NAMES, craftedIlvl, type Recipe } from '../../data/recipes';
import { SKILL_BY_ID } from '../../data/skills';
import type { FactsOf } from '../../data/townlines';
import { BELT_DRAUGHTS, BELT_MEALS } from '../../data/townsfolk';
import { fmtGold } from '../../core/util';
import { mine, refOf } from '../actor';
import { playerKnowsRecipe, qtyName } from '../contracts';
import type { Game } from '../game';
import { canAddMat, countMat } from '../inventory';
import { itemPower } from '../loot';
import { ordersFor } from '../market';
import { durability, maxDurability, playerRepairCost, playerRepairables } from '../repair';
import type { Listing } from '../state';
import { ceilingOf, fitTier, type CardRow, type SeatAnswer } from '../townkit';
import { BELT_EACH, SLOT_WORDS, atGoal, fitting, goldWord, hourFacts, markFacts, markRow, questFacts, slotName, type BeltKind } from './common';

export { BELT_EACH };

/** One half of the belt: what is held, what would be bought. */
export interface BeltHalf {
  kind: BeltKind;
  /** The good she sells for the player's level (BELT_DRAUGHTS / BELT_MEALS at `fitTier(g.level('combat'))`). */
  mat: string;
  /** Fitting ones held, bags and Vault together; `vault` of them are in the Vault. */
  have: number;
  vault: number;
  /** BELT_EACH less `have`, never under 0. */
  lack: number;
  /** What would be bought: [material, price of one, how many]. */
  buys: [mat: string, price: number, qty: number][];
  /** Why `buys` holds less than `lack`: the purse, sellers all over the ceiling, or no seller at all. Absent when it holds enough. */
  short?: 'purse' | 'dear' | 'none';
}
/** What `townBelt` buys. The server makes it again when the op comes: same state, same basket. */
export interface BeltPlan {
  halves: [draughts: BeltHalf, meals: BeltHalf];
  /** Units bought, and their price together, rounded up to a whole coin. */
  qty: number;
  total: number;
  /** The purse does not cover the whole basket: this is what it does cover. */
  part: boolean;
}

type Offer = BeltHalf['buys'][number];
/** Gold for a point of healing: the less, the better spent. */
const perHeal = ([mat, price]: Offer): number => price / MAT[mat].heal!;

/**
 * Dorcas's basket. For each half: tier `t = fitTier(g.level('combat'))`; `have` counts in the bags and the Vault every
 * fitting good of the game (`fitting`: tier `t - 1` or more, not only those she sells); the lack is filled from the
 * standing sell orders of others (`ordersFor`, side 'sell', owner not `refOf(g)`), cheapest first (a tie: the lower order
 * id), first of tier `t`, then, if some is still lacking and `t > 1`, of tier `t - 1`. **An order above `ceilingOf(g, mat)`
 * is never counted**, not even in a sum. When the purse does not cover all of that, the basket is what it does cover:
 * draughts first, inside a half the most healing for the gold first; a purse that covers not one unit leaves the whole
 * basket standing (the card and the op say what is short). `short`: with part of the lack left, 'purse' when the gold is
 * what stopped it, else 'none' when none of the goods looked at has a seller, else 'dear'. Units of one material at one
 * price are one entry of `buys`.
 */
export function beltPlan(g: Game): BeltPlan {
  const tier = fitTier(g.level('combat'));
  const me = refOf(g);
  const look = (kind: BeltKind, shelf: readonly string[]) => {
    const mat = shelf[tier - 1];
    let bag = 0;
    let vault = 0;
    for (const id of fitting(g, kind)) {
      bag += countMat(g.p.inv, id);
      vault += countMat(g.p.stash, id);
    }
    const offers: Offer[] = [];
    let unsold = false;
    for (const id of tier > 1 ? [mat, shelf[tier - 2]] : [mat]) {
      const ceiling = ceilingOf(g, id) + 1e-9;
      const asks = ordersFor(g.s.market, id).filter((o) => o.side === 'sell' && o.owner !== me).sort((a, b) => a.price - b.price || a.id - b.id);
      for (const o of asks) {
        // one she will not pay: it counts only if some is still lacking at the end
        if (o.price > ceiling) unsold = true;
        else offers.push([id, o.price, o.qty]);
      }
    }
    return { kind, mat, have: bag + vault, vault, lack: Math.max(0, BELT_EACH - bag - vault), offers, unsold };
  };
  const looks = [look('draught', BELT_DRAUGHTS), look('meal', BELT_MEALS)];
  /** What `purse` buys of the offers, the draughts' first. */
  const take = (purse: number, order: (offers: Offer[]) => Offer[]) => {
    let qty = 0;
    let gold = 0;
    const halves = looks.map((h) => {
      const buys: Offer[] = [];
      let got = 0;
      for (const [mat, price, has] of order(h.offers)) {
        const n = Math.min(h.lack - got, has, Math.floor((purse - gold + 1e-6) / price));
        if (n <= 0) continue;
        const last = buys[buys.length - 1];
        if (last && last[0] === mat && last[1] === price) last[2] += n;
        else buys.push([mat, price, n]);
        got += n;
        qty += n;
        gold += price * n;
      }
      return { buys, got };
    });
    return { halves, qty, total: wholeGold(gold) };
  };
  const full = take(Infinity, (offers) => offers);
  const some = full.total > g.p.gold ? take(Math.floor(g.p.gold), (offers) => [...offers].sort((a, b) => perHeal(a) - perHeal(b) || a[1] - b[1])) : undefined;
  const chosen = some?.qty ? some : full;
  const [draughts, meals] = looks.map(({ offers: _, unsold, ...h }, i): BeltHalf => {
    const { buys, got } = chosen.halves[i];
    const out: BeltHalf = { ...h, buys };
    if (got < h.lack) out.short = got < full.halves[i].got ? 'purse' : unsold ? 'dear' : 'none';
    return out;
  });
  return { halves: [draughts, meals], qty: chosen.qty, total: chosen.total, part: chosen !== full };
}

/** A sum of prices in tenths, rounded up to a whole coin. */
const wholeGold = (gold: number): number => Math.ceil(gold - 1e-6);

const short = (gold: number, cost: number): string => `You have ${goldWord(Math.floor(gold))} gold. This is ${goldWord(cost)}.`;

function beltRow(h: BeltHalf): CardRow {
  const meal = h.kind === 'meal';
  // (what is in the Vault is not carried: the words must not say it is)
  let sub = `You ${h.vault ? 'have' : 'carry'} ${h.have}`;
  if (h.lack) sub += ` of ${BELT_EACH}`;
  if (h.vault) sub += `, ${h.vault} in your Vault`;
  if (h.lack) {
    let bought = 0;
    let sum = 0;
    for (const [, price, n] of h.buys) {
      bought += n;
      sum += price * n;
    }
    if (bought) sub += ` · ${fmtGold(wholeGold(sum))}`;
    if (h.short) {
      if (bought) sub += ` for ${bought}`;
      if (h.short === 'dear') sub += ' · the rest at foolish prices';
      else if (h.short === 'none') sub += bought ? ' · nobody sells the rest' : ' · nobody is selling any';
    }
  }
  return { id: `belt:${h.kind}`, icon: MAT[h.mat].icon, text: h.lack ? qtyName(h.mat, h.lack) : `${meal ? 'Meals' : 'Draughts'} enough`, sub };
}

/** Room in the bags for one half of the basket, a good at a time. */
const fits = (g: Game, h: BeltHalf): boolean => h.buys.every(([mat]) => canAddMat(g.p.inv, mat, h.buys.reduce((n, b) => (b[0] === mat ? n + b[2] : n), 0)));

/**
 * Dorcas. Rows, from `beltPlan`:
 * 1. id `belt:draught`: icon of its `mat`, text `6 Mending Draughts` (`qtyName(mat, lack)`; nothing lacking: `Draughts
 *    enough`), sub `You carry 4 of 10 · 240g` (the half's own sum, rounded up; nothing lacking: `You carry 12`); with some
 *    in the Vault `You have 4 of 10, 3 in your Vault · 240g`; cut by the purse, `· 96g for 6` and no more; when short of
 *    sellers, in place of the sum: `nobody is selling any`, or `the rest at foolish prices`, after the sum if some is bought
 *    (`You carry 4 of 10 · 120g for 3 · the rest at foolish prices`; with 'none': `... · nobody sells the rest`).
 * 2. id `belt:meal`: the same for meals (`Meals enough`).
 * 3. id `belt:fill`, only when `qty > 0`: icon '🎒', text `All of it, bought for you` (`part`: `What your purse covers`), act `{ label: 'Fill my belt · 84g', op:
 *    'townBelt', args: [total], cost: total }`; `why`, the first that holds: `You have 40 gold. This is 84.` (gold rounded
 *    down); `Your bags are full.` when `canAddMat` refuses either half (the two halves tried on their own is enough).
 * Facts (`FactsOf<'apothecary'>`): lack in either half: `short` { n: both lacks together } when `qty > 0`, else `foolish` {}
 * if either half is 'dear', else `noSeller` {}; no lack: `ready` {}. `petals` {} at the goal `brew` with the
 * Dawnpetals for it. `mirewort` {} when the bags hold `herb_mirewort`. Then
 * `...hourFacts(g, now)`. No `mark`.
 */
export function dorcas(g: Game, now: number): SeatAnswer {
  const { halves, qty, total, part } = beltPlan(g);
  const rows: CardRow[] = halves.map(beltRow);
  if (qty > 0) {
    const row: CardRow = { id: 'belt:fill', icon: '🎒', text: part ? 'What your purse covers' : 'All of it, bought for you', act: { label: `Fill my belt · ${fmtGold(total)}`, op: 'townBelt', args: [total], cost: total } };
    if (g.p.gold < total) row.why = short(g.p.gold, total);
    else if (!halves.every((h) => fits(g, h))) row.why = 'Your bags are full.';
    rows.push(row);
  }
  const facts: FactsOf<'apothecary'> = {};
  const lack = halves[0].lack + halves[1].lack;
  if (!lack) facts[halves.some((h) => h.vault) ? 'inVault' : 'ready'] = {};
  else if (qty > 0) facts.short = { n: lack };
  else if (halves.some((h) => h.short === 'dear')) facts.foolish = {};
  else facts.noSeller = {};
  if (atGoal(g, 'brew') && countMat(g.p.inv, 'herb_dawnpetal') >= 2) facts.petals = {};
  if (countMat(g.p.inv, 'herb_mirewort')) facts.mirewort = {};
  return { rows, facts: { ...facts, ...hourFacts(g, now), ...questFacts(g, 'apothecary') } };
}

/** Hilde's advice: one slot, what is worn there, and the two ways to better it. */
export interface NextPiece {
  slot: Slot;
  worn: Item | null;
  /** The best piece on the Post the player can pay for. */
  listing?: Listing;
  /** The best recipe they know that would beat what is worn, and why it cannot be made now ('' : it can). */
  recipe?: Recipe;
  recipeWhy?: string;
}

/**
 * The slots are taken in order: empty ones first (in SLOTS order), then by item level, lowest first (a tie: SLOTS order).
 * The first one with a `listing` or a `recipe` is the answer; none has either: the first slot, bare.
 * - `listing`: of `g.s.market.listings` with `BASE[item.base].slot === slot`, the seller not `refOf(g)`, `price <=
 *   g.p.gold` and `itemPower(item) > itemPower(worn)` (an empty slot is beaten by anything): the highest itemPower (a tie:
 *   the cheaper, then the lower id). Nothing dearer than the purse is ever offered.
 * - `recipe`: of RECIPES with an `outGear` whose base goes in that slot, known (`playerKnowsRecipe(mine(g), r)`), with
 *   `r.level <= lvl + 5` (`lvl = g.level(r.skill)`) and `craftedIlvl(r.outGear.tier, Math.max(lvl, r.level)) >` the worn
 *   item level (0 when empty): the highest such item level (a tie: the lower level, then RECIPES order). `recipeWhy`:
 *   `Needs Smithing 14. You have 11.` (SKILL_BY_ID name) when `r.level > lvl`; else `You lack 3 Iron Bars.` for the first
 *   input `g.craftHave` is short of; else ''.
 * A weapon is only bettered by one of the worn weapon's kind (`BASE[...].weapon`); an empty hand takes any.
 * Only what the player can equip now: a listing, or a recipe's piece at today's skill, that `g.equipReq` puts above
 * their Combat level is not offered.
 */
export function nextPiece(g: Game): NextPiece {
  // empty slots count as below any piece; the sort is stable, so a tie keeps SLOTS order
  const slots = [...SLOTS].sort((a, b) => (g.p.equip[a]?.ilvl ?? -1) - (g.p.equip[b]?.ilvl ?? -1));
  for (const slot of slots) {
    const worn = g.p.equip[slot] ?? null;
    const listing = bestListing(g, slot, worn);
    const recipe = bestRecipe(g, slot, worn);
    if (listing || recipe) return { slot, worn, ...(listing && { listing }), ...(recipe && { recipe, recipeWhy: whyNot(g, recipe) }) };
  }
  return { slot: slots[0], worn: g.p.equip[slots[0]] ?? null };
}

/** Could the player put on a piece of this item level today? By the equip action's own rule. */
const canWear = (g: Game, ilvl: number): boolean => g.level('combat') >= g.equipReq({ ilvl } as Item);

/** May a piece of this base better what is worn in the slot? A weapon only one of the kind wielded. */
function goesIn(base: string, slot: Slot, worn: Item | null): boolean {
  const b = BASE[base];
  if (b?.slot !== slot) return false;
  const kind = slot === 'weapon' && worn ? BASE[worn.base]?.weapon : undefined;
  return !kind || b.weapon === kind;
}

/** `wearable` false: of the pieces the player cannot put on yet. */
function bestListing(g: Game, slot: Slot, worn: Item | null, wearable = true): Listing | undefined {
  const me = refOf(g);
  const least = worn ? itemPower(worn) : -Infinity;
  let best: Listing | undefined;
  let power = least;
  for (const l of g.s.market.listings) {
    if (l.seller === me || l.price > g.p.gold || !goesIn(l.item.base, slot, worn) || canWear(g, l.item.ilvl) !== wearable) continue;
    const p = itemPower(l.item);
    if (p <= least) continue;
    if (!best || p > power || (p === power && (l.price < best.price || (l.price === best.price && l.id < best.id)))) {
      best = l;
      power = p;
    }
  }
  return best;
}

function bestRecipe(g: Game, slot: Slot, worn: Item | null, wearable = true): Recipe | undefined {
  let best: Recipe | undefined;
  let top = worn?.ilvl ?? 0;
  for (const r of RECIPES) {
    if (!r.outGear || !goesIn(r.outGear.base, slot, worn) || !playerKnowsRecipe(mine(g), r)) continue;
    const lvl = g.level(r.skill);
    if (r.level > lvl + 5) continue;
    const ilvl = craftedIlvl(r.outGear.tier, Math.max(lvl, r.level));
    if (canWear(g, ilvl) === wearable && (ilvl > top || (best && ilvl === top && r.level < best.level))) {
      best = r;
      top = ilvl;
    }
  }
  return best;
}

/** Why the recipe cannot be made now; '' when it can. */
function whyNot(g: Game, r: Recipe): string {
  const lvl = g.level(r.skill);
  if (r.level > lvl) return `Needs ${SKILL_BY_ID[r.skill].name} ${r.level}. You have ${lvl}.`;
  for (const i of r.inputs) {
    const have = g.craftHave(i.id);
    if (have < i.qty) return `You lack ${qtyName(i.id, i.qty - have)}.`;
  }
  return '';
}

/**
 * Hilde. Rows, from `nextPiece`:
 * 1. `listing`: id `wear:<listing id>`, icon the base's, text `<item name> · 240g`, sub `<slotName(slot)> · 41 power, yours has
 *    28` (itemPower; empty: `<slotName(slot)> · you wear nothing there`), act `{ label: 'Show it', op: 'show', args:
 *    ['listing', id] }`.
 * 2. `recipe`: id `make:<recipe id>`, icon the base's, text the recipe's `name`, sub `at the <STATION_NAMES[r.station]> · <the
 *    inputs, "3 Iron Bars, 1 Rough Hide">`, act `{ label: 'Make it', op: 'show', args: ['recipe', id] }`, `why` recipeWhy
 *    when not ''.
 * 3. id `repair`, when `playerRepairables(g)` is not empty: icon '🔨', text `Repair everything`, sub `3 pieces worn`, act
 *    `{ label: 'Repair all · 62g', op: 'townRepair', args: [cost], cost }` with `cost = playerRepairCost(g, those)`; `why` `You
 *    have 40 gold. This is 62.` when short.
 * Facts (`FactsOf<'smith'>`), the ones that hold: `worn` { item } for the equipped piece of the lowest `durability / max`
 * under one half; `emptySlot` { slot: SLOT_WORDS[slot] } when the advised slot is empty; `better` { item, price:
 * fmtGold(price) }; `make` { item: recipe name } when recipeWhy is ''; `weakest` { item: the worn piece's name } when there is
 * one and a listing or a recipe betters it; when the advice is bare and the slot is not empty, `notYet` {} if some slot has
 * a better listing or recipe the player cannot equip yet, else `nothing` {}; `copper` {} at the goal `smelt`, with some. Then
 * `...markFacts(g, 'gate', now, { broken: 'gateBroken', worn: 'gateWorn', mending: 'gateMending', sound: 'gateWhole', mine:
 * 'barsMine' })` and `...hourFacts(g, now)`. `mark`: `markRow(g, 'gate')`.
 */
export function hilde(g: Game, now: number): SeatAnswer {
  const { slot, worn, listing, recipe, recipeWhy } = nextPiece(g);
  const rows: CardRow[] = [];
  const facts: FactsOf<'smith'> = {};
  if (listing) {
    const { item } = listing;
    const sub = worn ? `${slotName(slot)} · ${itemPower(item)} power, yours has ${itemPower(worn)}` : `${slotName(slot)} · you wear nothing there`;
    rows.push({ id: `wear:${listing.id}`, icon: BASE[item.base].icon, text: `${item.name} · ${fmtGold(listing.price)}`, sub, act: { label: 'Show it', op: 'show', args: ['listing', listing.id] } });
    facts.better = { item: item.name, price: fmtGold(listing.price) };
  }
  if (recipe) {
    const sub = `at the ${STATION_NAMES[recipe.station]} · ${recipe.inputs.map((i) => qtyName(i.id, i.qty)).join(', ')}`;
    const row: CardRow = { id: `make:${recipe.id}`, icon: BASE[recipe.outGear!.base].icon, text: recipe.name, sub, act: { label: 'Make it', op: 'show', args: ['recipe', recipe.id] } };
    if (recipeWhy) row.why = recipeWhy;
    else facts.make = { item: recipe.name };
    rows.push(row);
  }
  const mend = playerRepairables(g);
  if (mend.length) {
    const cost = playerRepairCost(g, mend);
    const row: CardRow = {
      id: 'repair', icon: '🔨', text: 'Repair everything', sub: `${mend.length} ${mend.length > 1 ? 'pieces' : 'piece'} worn`,
      act: { label: `Repair all · ${fmtGold(cost)}`, op: 'townRepair', args: [cost], cost },
    };
    if (g.p.gold < cost) row.why = short(g.p.gold, cost);
    rows.push(row);
  }
  let worst: Item | undefined;
  let share = 0.5;
  for (const s of SLOTS) {
    const it = g.p.equip[s];
    if (!it) continue;
    const left = durability(it) / maxDurability(it);
    if (left < share) {
      worst = it;
      share = left;
    }
  }
  if (atGoal(g, 'smelt') && (countMat(g.p.inv, 'ore_copper') || countMat(g.p.inv, 'bar_copper'))) facts.copper = {};
  if (worst) facts.worn = { item: worst.name };
  if (!worn) facts.emptySlot = { slot: SLOT_WORDS[slot] };
  else if (listing || recipe) facts.weakest = { item: worn.name };
  else if (SLOTS.some((s) => bestListing(g, s, g.p.equip[s] ?? null, false) || bestRecipe(g, s, g.p.equip[s] ?? null, false))) facts.notYet = {};
  else facts.nothing = {};
  const gate = markFacts(g, 'gate', now, { broken: 'gateBroken', worn: 'gateWorn', mending: 'gateMending', sound: 'gateWhole', mine: 'barsMine' });
  return { rows, mark: markRow(g, 'gate'), facts: { ...facts, ...gate, ...hourFacts(g, now), ...questFacts(g, 'smith') } };
}
