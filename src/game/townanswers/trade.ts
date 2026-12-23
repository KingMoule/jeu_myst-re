// Sabeth Crane and Linus Thrupp (docs/design/town/people.md §2): what to sell, and what somebody wants of yours.
// `linus` is the worked example of every answer (ticket P1); `sabeth` and `priceEvents` are ticket P3.
import { BASE, MAT } from '../../data/items';
import { PLAYER_RECIPES } from '../../data/recipes';
import type { FactsOf } from '../../data/townlines';
import { fmtGold } from '../../core/util';
import { mine, refOf } from '../actor';
import { playerKnowsRecipe, qtyName } from '../contracts';
import type { Game } from '../game';
import { canAddMat, countMat, freeSlots } from '../inventory';
import { mailboxOf } from '../mail';
import { MARKET_TAX, avgPrice, bestAsk, bestBid, ordersFor } from '../market';
import { ROWS_MAX, each, type CardRow, type PriceEvent, type SeatAnswer } from '../townkit';
import { beginner, goldWord, hourFacts, keptBack, markFacts, markRow, questFacts, wantsOf } from './common';

/** A good Sabeth would sell: `q` at the best bid `price` (`net` of tax), against General Goods' `shop`. */
interface Sale {
  mat: string;
  q: number;
  price: number;
  shop: number;
  net: number;
  gain: number;
}

/** The others' orders for a good on one side, the best for the player first: bids dearest first, asks cheapest first. */
function bookOf(g: Game, mat: string, side: 'buy' | 'sell') {
  const me = refOf(g);
  const way = side === 'buy' ? -1 : 1;
  return ordersFor(g.s.market, mat).filter((o) => o.side === side && o.owner !== me).sort((a, b) => way * (a.price - b.price));
}
type Book = ReturnType<typeof bookOf>;
const depthOf = (book: Book): number => book.reduce((n, o) => n + o.qty, 0);
/** The gold that `n` units come to, walked down the book (which holds that many). */
function walk(book: Book, n: number): number {
  let gold = 0;
  for (const o of book) {
    const take = Math.min(n, o.qty);
    gold += take * o.price;
    if (!(n -= take)) break;
  }
  return gold;
}

/**
 * What a raw good is worth once made, by the best recipe the player can work: as many makes as the `q` units allow, the
 * bids for the product take and the asks for the other inputs supply, every unit at the price the book has for it. `net`:
 * what one raw unit brings unmade.
 */
function madeOf(g: Game, mat: string, q: number, net: number): { items: string; worth: number } | undefined {
  let best: { items: string; worth: number } | undefined;
  for (const r of PLAYER_RECIPES) {
    const out = r.outMat;
    const input = r.inputs.find((x) => x.id === mat);
    if (!out || !input || g.level(r.skill) < r.level || !playerKnowsRecipe(mine(g), r)) continue;
    const bids = bookOf(g, out.id, 'buy');
    const others = r.inputs.filter((x) => x !== input).map((x) => ({ qty: x.qty, asks: bookOf(g, x.id, 'sell') }));
    const times = Math.min(Math.floor(q / input.qty), Math.floor(depthOf(bids) / out.qty), ...others.map((x) => Math.floor(depthOf(x.asks) / x.qty)));
    if (!times) continue;
    const made = times * out.qty;
    let worth = walk(bids, made) * (1 - MARKET_TAX);
    for (const x of others) worth -= walk(x.asks, times * x.qty);
    // (under a tenth over the raw goods it uses: nothing to say; the hair's breadth so exactly a tenth is not lost to floats)
    if (worth < 1.1 * times * input.qty * net - 1e-9) continue;
    if (!best || worth > best.worth) best = { items: qtyName(out.id, made), worth };
  }
  return best;
}

/**
 * Sabeth: the three stacks in the bags with the most to gain. Ticket P3.
 *
 * Goods: every material in the bags, less what is kept back (`keptBack`: the quests' goods, the notices' that bags and
 * Vault can fill, the belt; `free`; none left: passed over).
 * For each: `bid = bestBid(g.s.market, mat, refOf(g))`; `q` = the smaller of `free` and what all bids of others **at that
 * best price** take together (`ordersFor`); `shop = g.matVendorPrice(mat)`; `net = bid.price * (1 - MARKET_TAX)`;
 * `gain = (net - shop) * q`. A row for each `gain > 0`, the largest first (a tie: by material id), three at most:
 * - id `sell:<mat>`, icon the material's, text `qtyName(mat, q)`, sub `<each(price)> each · the shop pays <shop>g`,
 * - act `{ label: 'Sell 12 · 74g', op: 'townSell', args: [mat, q, price] }`, the gold `fmtGold(Math.floor(net * q))`.
 *   No `cost` (it takes no gold), never a `why`.
 *
 * The crafter's sub-row (decisions.md B8): for each recipe with an `outMat` that has `mat` among its inputs, that the
 * player knows (`playerKnowsRecipe(mine(g), r)`) and whose skill they have the level for (`g.level(r.skill) >= r.level`):
 * `times`: the most that `q`, the bids for the product and the asks for the other inputs all allow, passed over at 0;
 * `made = times * outMat.qty`; its worth is what `made` units fetch walking the bids, dearest first, less the tax, less
 * the other inputs walking their asks, cheapest first (decisions.md: what a sale would pay). When the best such worth is at
 * least 1.1 x what the raw goods it uses would bring (`times * qty * net`), the row's sub becomes `as 6 Iron Bars: 198g` (`qtyName`, `fmtGold(Math.floor(worth))`), nothing else of the row changes.
 *
 * Facts (`FactsOf<'trader'>`): with rows, `sell` { price: each(price), mat, shop: each(shop), qty: q, n: how many goods
 * had a gain }, and `craft` { items: '6 Iron Bars', gold: goldWord(worth) } when the first row has the sub-row. No row:
 * `empty` {} (a beginner: `emptyNew`) when no free goods are carried, else `shop` { shop: each(shop), mat } for the good the shop pays most for
 * (shop x free) if any free good has a bid, else `nobid` {}. `filled` { gold } when `mailboxOf(g).gold >= 1`. `bow` {}
 * when the worn weapon's base is a bow (`BASE[it.base].weapon`). Then `...markFacts(g, 'awnings', now, { worn: 'clothWorn',
 * mending: 'clothMending', sound: 'clothWhole', mine: 'clothMine' })`, `...hourFacts(g, now)`, and last `hour` and `dusk`
 * (this one only if hourFacts had it) with { n: how many orders the book holds }. `mark`: `markRow(g, 'awnings')`.
 */
export function sabeth(g: Game, now: number): SeatAnswer {
  const m = g.s.market;
  const me = refOf(g);
  const kept = keptBack(g, wantsOf(g, now));
  const sales: Sale[] = [];
  let bids = false;
  /** Of the free goods, the one General Goods would pay most for. */
  let atShop: { mat: string; shop: number; all: number } | undefined;
  for (const mat of new Set(g.p.inv.flatMap((e) => (e?.kind === 'mat' ? [e.id] : [])))) {
    const free = countMat(g.p.inv, mat) - kept(mat);
    if (free <= 0) continue;
    const shop = g.matVendorPrice(mat);
    const all = shop * free;
    if (!atShop || all > atShop.all || (all === atShop.all && mat < atShop.mat)) atShop = { mat, shop, all };
    const bid = bestBid(m, mat, me);
    if (!bid) continue;
    bids = true;
    let depth = 0;
    for (const o of ordersFor(m, mat)) if (o.side === 'buy' && o.owner !== me && o.price === bid.price) depth += o.qty;
    const q = Math.min(free, depth);
    const net = bid.price * (1 - MARKET_TAX);
    const gain = (net - shop) * q;
    if (gain > 0) sales.push({ mat, q, price: bid.price, shop, net, gain });
  }
  sales.sort((a, b) => b.gain - a.gain || (a.mat < b.mat ? -1 : 1));

  const facts: FactsOf<'trader'> = {};
  const rows = sales.slice(0, ROWS_MAX).map(({ mat, q, price, shop, net }, i): CardRow => {
    const made = madeOf(g, mat, q, net);
    if (i === 0) {
      facts.sell = { price: each(price), mat, shop: each(shop), qty: q, n: sales.length };
      if (made) facts.craft = { items: made.items, gold: goldWord(Math.floor(made.worth)) };
    }
    return {
      id: `sell:${mat}`,
      icon: MAT[mat].icon,
      text: qtyName(mat, q),
      sub: made ? `as ${made.items}: ${fmtGold(Math.floor(made.worth))}` : `${each(price)} each · the shop pays ${shop}g`,
      act: { label: `Sell ${q} · ${fmtGold(Math.floor(net * q))}`, op: 'townSell', args: [mat, q, price] },
    };
  });
  if (!rows.length) {
    if (!atShop) facts[beginner(g) ? 'emptyNew' : 'empty'] = {};
    else if (bids) facts.shop = { shop: each(atShop.shop), mat: atShop.mat };
    else facts.nobid = {};
  }
  const gold = mailboxOf(g).gold;
  if (gold >= 1) facts.filled = { gold: goldWord(Math.floor(gold)) };
  const weapon = g.p.equip.weapon;
  if (weapon && BASE[weapon.base].weapon === 'bow') facts.bow = {};

  const hour = hourFacts(g, now);
  const open = { n: m.orders.length };
  hour.hour = open;
  if (hour.dusk) hour.dusk = open;
  const cloth = markFacts(g, 'awnings', now, { worn: 'clothWorn', mending: 'clothMending', sound: 'clothWhole', mine: 'clothMine' });
  return { rows, mark: markRow(g, 'awnings'), facts: { ...facts, ...cloth, ...hour, ...questFacts(g, 'trader') } };
}

/**
 * Prices that moved, for the bubbles (Sabeth, and by the good Dorcas, Hilde and Ressa: townvoice.ts `priceFacts`), the
 * most striking first, five at most. Ticket P3. Read from the book's own history: no memory of its own.
 * For each material with a trade in the last 600 s (the units traded there: five at least): `price = avgPrice(m, mat, now,
 * 600)`, `was = avgPrice(m, mat, now, 7200)`; `up` when `price >= 1.25 * was`, `down` when `price <= 0.8 * was`. `none`: a
 * material with a trade in the last 7200 s and no sell order, and then never `up` nor `down`. Order: up and down by how far the ratio is from 1 (1.5 and
 * 1 / 1.5 are as far), then `none` by base value, dearest first; a tie by material id. Cheap enough for once in ten seconds:
 * one pass over `m.history`, no sort of the book.
 */
export function priceEvents(g: Game, now: number): PriceEvent[] {
  const m = g.s.market;
  const moved: { e: PriceEvent; far: number }[] = [];
  const none: PriceEvent[] = [];
  for (const mat in m.history) {
    const h = m.history[mat];
    if (!MAT[mat] || !h.length || h[h.length - 1].t < now - 7200) continue;
    let units = 0;
    for (let i = h.length - 1; i >= 0 && h[i].t >= now - 600; i--) units += h[i].q;
    const unsold = !bestAsk(m, mat);
    if (units < 5 && !unsold) continue;
    const price = avgPrice(m, mat, now, 600);
    const was = avgPrice(m, mat, now, 7200);
    if (unsold) none.push({ kind: 'none', mat, price, was });
    else {
      const kind = price >= 1.25 * was ? 'up' : price <= 0.8 * was ? 'down' : null;
      if (kind) moved.push({ e: { kind, mat, price, was }, far: Math.max(price / was, was / price) });
    }
  }
  moved.sort((a, b) => b.far - a.far || (a.e.mat < b.e.mat ? -1 : 1));
  none.sort((a, b) => MAT[b.mat].baseValue - MAT[a.mat].baseValue || (a.mat < b.mat ? -1 : 1));
  return moved.map((x) => x.e).concat(none).slice(0, 5);
}

/**
 * Linus: the notices, needs and quest steps the Vault and the bags can fill now, quests first, then the best paid. Goods
 * are counted once: what the first row takes, the next can no longer use. Of gear he says nothing (B1). No row: `nothing`,
 * a beginner: `nothingNew`.
 */
export function linus(g: Game, now: number): SeatAnswer {
  const rows: CardRow[] = [];
  const facts: FactsOf<'vault_clerk'> = {};
  /** By material, what no row has used yet: in the bags, in the Vault. */
  const left = new Map<string, [bag: number, vault: number]>();
  let n = 0;
  for (const w of wantsOf(g, now)) {
    if (w.quiet) continue;
    let have = left.get(w.mat);
    if (!have) left.set(w.mat, (have = [countMat(g.p.inv, w.mat), countMat(g.p.stash, w.mat)]));
    if (have[0] + have[1] < w.qty) continue;
    const bag = Math.min(have[0], w.qty);
    const vault = w.qty - bag;
    have[0] -= bag;
    have[1] -= vault;
    n++;
    if (rows.length >= ROWS_MAX) continue;
    const pay = w.pay === undefined ? 'for your quest' : fmtGold(w.pay);
    const row: CardRow = { id: w.id, icon: MAT[w.mat].icon, text: `${qtyName(w.mat, w.qty)} for ${w.by}`, sub: vault ? pay : `${pay} · all in your bags` };
    if (vault) {
      row.act = { label: `Fetch ${vault}`, op: 'townFetch', args: [w.mat, vault] };
      if (!canAddMat(g.p.inv, w.mat, vault)) row.why = 'Your bags are full.';
    }
    if (!rows.length) {
      if (w.kind === 'quest') facts.errand = { qty: w.qty, mat: w.mat };
      if (bag && vault) facts.together = { qty: w.qty };
    }
    rows.push(row);
  }
  if (!n) facts[beginner(g) ? 'nothingNew' : 'nothing'] = {};
  else if (n === 1) facts.one = {};
  else facts.many = { n };
  const free = freeSlots(g.p.stash);
  if (free < 10) facts.full = { n: free };
  const guild = g.sim.guilds.guildOf(refOf(g));
  if (guild) facts.guild = { guild: guild.name, gold: goldWord(guild.bank) };
  return { rows, facts: { ...facts, ...hourFacts(g, now), ...questFacts(g, 'vault_clerk') } };
}
