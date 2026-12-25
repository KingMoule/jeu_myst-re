// The Trading Post's window, dressed with the interface kit (docs/design/look2-ui.md): first what is shown (`marketShown`,
// `gearShown`: plain data, tested), then its html from the kit's pieces, then what its buttons do. Its css (market.css) is
// layout only.
import './market.css';
import { act } from '../../game/ops';
import { bindCaravanBoard, caravanBoardHtml, caravanBoardOpen } from '../caravan';
import { escapeHtml, fmtDuration, fmtGold } from '../../core/util';
import { BASE, MAT, SLOTS, SLOT_NAMES, type Item, type Slot } from '../../data/items';
import { shutHere } from '../../game/bookfolk';
import { countMat } from '../../game/inventory';
import { itemPower } from '../../game/loot';
import { isBroken } from '../../game/repair';
import { LISTING_TAX, MARKET_TAX, avgPrice, bestAsk, bestBid, lastPrice } from '../../game/market';
import { itemColor } from '../../game/sets';
import type { Listing } from '../../game/state';
import { MARKET_GROUPS } from '../marketgroups';
import { phoneLayout } from '../menusheet';
import { bindCells, emptyHtml, filterHtml, found, gearCell, goodCell, goodIcon, headHtml, rowHtml, sectHtml, tagHtml } from '../kit/kit';
import { $, keyHints } from './shared';
import type { UI } from '../ui';

// ---- what is shown
export type GoodGroups = readonly (readonly [title: string, ids: readonly string[]])[];
/** The goods of the list that pass the choice (`carried`: only what is in the bags) and the search; no empty group. */
export function marketShown(groups: GoodGroups, carried: ReadonlySet<string>, pick: string, typed: string): GoodGroups {
  return groups
    .map(([title, ids]) => [title, ids.filter((id) => (pick !== 'carried' || carried.has(id)) && found(MAT[id].name, typed))] as const)
    .filter(([, ids]) => ids.length);
}
/** The gear for sale in one slot (or all) that passes the search, from the lowest item level up, the cheaper first. */
export const gearShown = (list: readonly Listing[], slot: Slot | 'all', typed: string): Listing[] =>
  list.filter((l) => (slot === 'all' || BASE[l.item.base].slot === slot) && found(l.item.name, typed)).sort((a, b) => a.item.ilvl - b.item.ilvl || a.price - b.price);

/** What the lists show now: the goods' choice and search, and the search over the gear (its slot is `ui.mk.slot`). */
const view = { pick: '', find: '', gear: '' };

// ---- its html
export function renderMarket(ui: UI) {
  const g = ui.g;
  const m = g.s.market;
  const mk = ui.mk;
  const mb = m.mailbox;
  const mailCount = mb.items.length + Object.keys(mb.mats).length + (mb.gold > 0 ? 1 : 0);
  const myOrders = m.orders.filter((o) => o.owner === 'player');
  const myListings = m.listings.filter((l) => l.seller === 'player');
  // (a listing a card asked to see must not be hidden by what was typed before)
  if (ui.asked?.kind === 'market' && !ui.asked.seen) view.gear = '';
  const tabs = `<div class="tabs2"><button data-mt="commodities" class="${mk.tab === 'commodities' ? 'on' : ''}">Materials</button><button data-mt="gear" class="${mk.tab === 'gear' ? 'on' : ''}">Equipment (${m.listings.length})</button><button data-mt="mine" class="${mk.tab === 'mine' ? 'on' : ''}">My orders (${myOrders.length + myListings.length})</button>${caravanBoardOpen(g) ? `<button data-mt="caravan" class="${mk.tab === 'caravan' ? 'on' : ''}">Caravan</button>` : ''}${mailCount ? `<span class="spacer"></span><button class="primary" id="claim">📬 Collect mailbox (${mailCount})</button>` : ''}</div>`;
  let body = '';
  if (mk.tab === 'commodities') body = marketCommodities(ui);
  else if (mk.tab === 'gear') body = marketGear(ui);
  else if (mk.tab === 'caravan') body = caravanBoardHtml(g);
  else body = marketMine(ui);
  const factor = ui.outpostStation();
  const el = ui.stationShell(
    headHtml({ crest: '⚖', title: factor ? escapeHtml(factor.name) : 'Trading Post', sub: `${factor ? "the town's order book, by cart · " : ''}${Math.round(MARKET_TAX * 100)}% fee on material sales · ${Math.round(LISTING_TAX * 100)}% on gear` }),
    tabs + body,
  );

  // ---- what its buttons do
  el.querySelectorAll<HTMLElement>('[data-mt]').forEach((b) => (b.onclick = () => ((mk.tab = b.dataset.mt as any), ui.renderMarket())));
  const claim = $('#claim', el);
  if (claim) claim.onclick = () => claimMailbox(ui);
  el.querySelectorAll<HTMLElement>('[data-cancel]').forEach((b) => (b.onclick = () => (act(g, 'cancelMyOrder', +b.dataset.cancel!), ui.renderMarket())));
  el.querySelectorAll<HTMLElement>('[data-delist]').forEach((b) => (b.onclick = () => (act(g, 'delistMine', +b.dataset.delist!), ui.renderMarket())));
  el.querySelectorAll<HTMLElement>('[data-mat]').forEach((b) => (b.onclick = () => {
    ui.pickGood(b.dataset.mat!);
    ui.renderMarket();
    // (a phone has the good's book under the list, out of sight: it comes up)
    if (phoneLayout()) $('.mk .detail', el)?.scrollIntoView({ block: 'start' });
  }));
  el.querySelectorAll<HTMLElement>('[data-mpick]').forEach((b) => (b.onclick = () => ((view.pick = b.dataset.mpick!), (view.find = ''), ui.renderMarket())));
  el.querySelectorAll<HTMLElement>('[data-slot]').forEach((b) => (b.onclick = () => ((mk.slot = b.dataset.slot as any), (view.gear = ''), ui.hideTip(), ui.renderMarket())));
  const search = (attr: string, set: (typed: string) => void) =>
    el.querySelectorAll<HTMLInputElement>(`[data-${attr}]`).forEach((box) => {
      box.oninput = () => (set(box.value), ui.hideTip(), ui.renderMarket());
      // (the page's own keys walk and open the chat; Escape still closes)
      box.onkeydown = (e) => { if (e.key !== 'Escape') e.stopPropagation(); };
    });
  search('mfind', (typed) => (view.find = typed));
  search('gfind', (typed) => (view.gear = typed));
  el.querySelectorAll<HTMLElement>('[data-buyl]').forEach(
    (b) =>
      (b.onclick = () => {
        const l = m.listings.find((x) => x.id === +b.dataset.buyl!);
        if (!l) return;
        if (g.p.gold < l.price) return ui.toast('Not enough gold', '#ff8080');
        if (g.freeSlots() < 1) return ui.toast('Your bags are full!', '#ff8080');
        act(g, 'buyGearListing', l.id);
        ui.toast(`Bought ${l.item.name}`, itemColor(l.item));
        ui.hideTip();
        ui.renderMarket();
      }),
  );
  if (mk.tab === 'commodities') {
    bindTrade(ui, el);
    bindCells($('.mk .list', el));
  }
  if (mk.tab === 'caravan') bindCaravanBoard(el, g, () => (ui.hideTip(), ui.renderMarket()));
}

/** A good picked in the Trading Post's list: its book and price show, and the first look counts for the goal there. */
export function pickGood(ui: UI, mat: string) {
  Object.assign(ui.mk, { mat, buyP: 0, sellP: 0 });
  if (!ui.g.p.stats.priced && !ui.g.p.goalsDone.includes('post')) act(ui.g, 'lookPrice', mat);
}

export function claimMailbox(ui: UI) {
  act(ui.g, 'claimMailbox');
  ui.renderMarket();
}

export function sparkData(ui: UI, mat: string): number[] {
  const h = ui.g.s.market.history[mat] ?? [];
  return h.slice(-80).map((t) => t.p);
}

/** A good's line in the list: picture, name, how many are carried, its last price and the hour's change. */
function goodRowHtml(ui: UI, id: string): string {
  const g = ui.g;
  const m = g.s.market;
  const now = avgPrice(m, id, g.now, 1800);
  const old = avgPrice(m, id, g.now - 3600, 3600);
  const ch = old ? ((now - old) / old) * 100 : 0;
  const have = countMat(g.p.inv, id);
  const change = ch > 1 ? `▲ ${ch.toFixed(0)}%` : ch < -1 ? `▼ ${(-ch).toFixed(0)}%` : `${ch > 0 ? '+' : ''}${ch.toFixed(0)}%`;
  return rowHtml({
    pic: goodIcon(id),
    name: `${MAT[id].name}${have ? ` <span class="k-n">${have}</span>` : ''}`,
    right: `<span class="mk-price">${lastPrice(m, id).toFixed(1)}g</span><span class="mk-ch ${ch > 1 ? 'good' : ch < -1 ? 'bad' : 'dim'}">${change}</span>`,
    data: { mat: id },
    press: true,
    state: ui.mk.mat === id ? 'mk-on' : '',
  });
}

export function marketCommodities(ui: UI): string {
  const g = ui.g;
  const m = g.s.market;
  const mk = ui.mk;
  // (the item book's goods of the other game's beasts stay off the list)
  const shut = shutHere(g.chunked);
  const here = MARKET_GROUPS.map(([title, ids]) => [title, ids.filter((id) => !shut.has(id))] as const);
  const all = here.flatMap(([, ids]) => ids);
  const carried = new Set(all.filter((id) => countMat(g.p.inv, id) > 0));
  const filters = filterHtml('mpick', [{ id: '', name: 'All', n: all.length }, { id: 'carried', name: 'Carried', n: carried.size }], view.pick, { attr: 'mfind', value: view.find, label: 'Find…' });
  const list = marketShown(here, carried, view.pick, view.find)
    .map(([title, ids]) => sectHtml(title, ids.length) + ids.map((id) => goodRowHtml(ui, id)).join(''))
    .join('');
  const none = emptyHtml('🔍', view.find ? 'Nothing by that name.' : 'You carry none of these.', '<button data-mpick="">Show all</button>');
  const id = mk.mat;
  const asks = m.orders.filter((o) => o.mat === id && o.side === 'sell').sort((a, b) => a.price - b.price);
  const bids = m.orders.filter((o) => o.mat === id && o.side === 'buy').sort((a, b) => b.price - a.price);
  const agg = (os: typeof asks) => {
    const map = new Map<number, number>();
    for (const o of os) map.set(o.price, (map.get(o.price) ?? 0) + o.qty);
    return [...map.entries()].slice(0, 7);
  };
  const [askLines, bidLines] = [agg(asks), agg(bids)];
  // (both sides to one scale: the longest line of either is the whole width)
  const deep = Math.max(1, ...askLines.map(([, q]) => q), ...bidLines.map(([, q]) => q));
  const lines = (side: [number, number][], none: string) =>
    side.map(([p, q]) => `<div class="mk-line" style="--w:${Math.round((q / deep) * 100)}%"><span>${p}g</span><span>${q}</span></div>`).join('') || `<div class="mk-none dim">${none}</div>`;
  const ba = bestAsk(m, id);
  const bb = bestBid(m, id);
  if (!mk.buyP) mk.buyP = ba ? ba.price : Math.round(avgPrice(m, id, g.now) * 10) / 10;
  if (!mk.sellP) mk.sellP = bb ? bb.price : Math.round(avgPrice(m, id, g.now) * 10) / 10;
  const have = countMat(g.p.inv, id);
  const vol = (m.history[id] ?? []).filter((t) => t.t > g.now - 3600).reduce((s, t) => s + t.q, 0);
  const good = rowHtml({
    pic: goodCell(id),
    name: `<span class="title fs-lg">${MAT[id].name}</span>`,
    small: `<div class="dim fs-xs">Avg (1h) ${avgPrice(m, id, g.now).toFixed(1)}g · traded last hour: ${vol} · you have ${have}</div>`,
    tip: ui.regTip(() => ui.matTip(id)),
  });
  const detail = `${good}
    <canvas class="chart" id="chart" width="420" height="120"></canvas>
    <div class="mk-book"><div class="mk-asks"><div class="mk-h bad"><span>Sellers ask</span><span>Units</span></div>${lines(askLines, 'No sellers yet.')}</div>
    <div class="mk-bids"><div class="mk-h good"><span>Buyers offer</span><span>Units</span></div>${lines(bidLines, 'No buyers yet.')}</div></div>
    <div class="card mk-trade"><b class="good">Buy</b><label>qty <input id="bq" type="number" min="1" value="${mk.buyQ}"></label><label>at <input id="bp" type="number" min="0.1" step="0.1" value="${mk.buyP}">g</label><span class="dim" id="bcost"></span><button class="primary" id="dobuy">Place buy</button></div>
    <div class="card mk-trade"><b class="bad">Sell</b><label>qty <input id="sq" type="number" min="1" value="${Math.min(mk.sellQ, Math.max(1, have))}"></label><label>at <input id="sp" type="number" min="0.1" step="0.1" value="${mk.sellP}">g</label><button id="sall" ${have ? '' : 'disabled'}>max</button><button class="primary" id="dosell" ${have ? '' : 'disabled'}>Place sell</button></div>
    <p class="dim fs-xs">Orders that match fill instantly at the best available price. The rest waits on the book until another adventurer accepts it. Unfilled buy orders keep your gold reserved.</p>`;
  return `<div class="mk"><div class="mk-side">${filters}<div class="list">${list || none}</div></div><div class="detail">${detail}</div></div>`;
}

export function bindTrade(ui: UI, el: HTMLElement) {
  const g = ui.g;
  const mk = ui.mk;
  const id = mk.mat;
  const chart = $<HTMLCanvasElement>('#chart', el);
  if (chart) {
    const data = sparkData(ui, id);
    drawChart(ui, chart, data);
    // (again when its width changes under it: the bags closed beside it, a phone turned)
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => drawChart(ui, chart, data)).observe(chart);
  }
  const bq = $<HTMLInputElement>('#bq', el);
  const bp = $<HTMLInputElement>('#bp', el);
  const sq = $<HTMLInputElement>('#sq', el);
  const sp = $<HTMLInputElement>('#sp', el);
  // NaN guard: empty / garbage / non-positive inputs keep the last valid value instead of poisoning the order
  const num = (v: string, min: number, prev: number, int = false) => {
    const n = int ? Math.floor(+v) : +v;
    return Number.isFinite(n) && n > 0 ? Math.max(min, n) : prev;
  };
  const valid = (raw: string, int = false) => {
    const n = int ? Math.floor(+raw) : +raw;
    return Number.isFinite(n) && n > 0;
  };
  const upd = () => {
    mk.buyQ = num(bq.value, 1, mk.buyQ || 1, true);
    mk.buyP = num(bp.value, 0.1, mk.buyP || 0.1);
    mk.sellQ = num(sq.value, 1, mk.sellQ || 1, true);
    mk.sellP = num(sp.value, 0.1, mk.sellP || 0.1);
    $('#bcost', el).textContent = `= ${fmtGold(Math.ceil(mk.buyQ * mk.buyP))}`;
  };
  [bq, bp, sq, sp].forEach((i) => {
    i.oninput = upd;
    i.onkeydown = (e) => {
      e.stopPropagation();
    };
  });
  upd();
  ($('#sall', el) as HTMLElement).onclick = () => ((sq.value = String(countMat(g.p.inv, id))), upd());
  ($('#dobuy', el) as HTMLElement).onclick = () => {
    upd();
    if (!valid(bq.value, true) || !valid(bp.value)) return ui.toast('Enter a valid quantity and price', '#ff8080');
    const cost = mk.buyQ * mk.buyP;
    if (g.p.gold < cost) return ui.toast('Not enough gold', '#ff8080');
    const f = act(g, 'marketBuy', id, mk.buyP, mk.buyQ);
    ui.toast(f === mk.buyQ ? `Bought ${f} ${MAT[id].name}` : f ? `Bought ${f}, ${mk.buyQ - f} on order` : `Buy order placed`, '#7dff9a');
    ui.renderMarket();
  };
  ($('#dosell', el) as HTMLElement).onclick = () => {
    upd();
    if (!valid(sq.value, true) || !valid(sp.value)) return ui.toast('Enter a valid quantity and price', '#ff8080');
    const q = Math.min(mk.sellQ, countMat(g.p.inv, id));
    if (q <= 0) return;
    const f = act(g, 'marketSell', id, mk.sellP, q)?.[0] ?? 0;
    ui.toast(f === q ? `Sold ${f} ${MAT[id].name}` : f ? `Sold ${f}, ${q - f} listed` : `Sell order placed`, '#ffd700');
    ui.renderMarket();
  };
}

/** Room at the chart's right for its highest and lowest price. */
const AXIS = 48;
export function drawChart(ui: UI, c: HTMLCanvasElement, data: number[]) {
  const ctx = c.getContext('2d')!;
  // (drawn at the size it is shown, so that its words are never squeezed)
  const W = c.clientWidth || c.width;
  const H = c.clientHeight || c.height;
  const dpr = window.devicePixelRatio || 1;
  c.width = Math.round(W * dpr);
  c.height = Math.round(H * dpr);
  ctx.scale(dpr, dpr);
  if (data.length < 2) {
    ctx.fillStyle = '#c6b798';
    ctx.font = "12px 'Segoe UI', Tahoma, sans-serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Not enough trades yet', W / 2, H / 2);
    return;
  }
  const [lo, hi] = [Math.min(...data), Math.max(...data)];
  const mn = lo * 0.95;
  const mx = hi * 1.05;
  const y = (v: number) => H - 8 - ((v - mn) / (mx - mn || 1)) * (H - 16);
  ctx.strokeStyle = 'rgba(107,83,50,0.4)';
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(0, (H / 4) * i);
    ctx.lineTo(W - AXIS, (H / 4) * i);
    ctx.stroke();
  }
  ctx.strokeStyle = '#ffd75a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  data.forEach((v, i) => {
    const x = (i / (data.length - 1)) * (W - AXIS);
    if (i) ctx.lineTo(x, y(v));
    else ctx.moveTo(x, y(v));
  });
  ctx.stroke();
  ctx.fillStyle = '#c6b798';
  ctx.font = "11px 'Segoe UI', Tahoma, sans-serif";
  ctx.textAlign = 'right';
  ctx.fillText(`${hi.toFixed(1)}g`, W - 6, y(hi) + 4);
  if (y(lo) - y(hi) > 12) ctx.fillText(`${lo.toFixed(1)}g`, W - 6, y(lo) + 4);
}

/** A piece's name in its rarity's colour (the classes of its cell). */
const gearName = (it: Item): string => `<span class="mk-nm r${it.rarity}${it.uniqueId ? ' uq' : it.setId ? ' st' : ''}">${escapeHtml(it.name)}</span>`;

export function marketGear(ui: UI): string {
  const g = ui.g;
  const mk = ui.mk;
  const cl = g.level('combat');
  const filters = filterHtml('slot', [{ id: 'all', name: 'All' }, ...SLOTS.map((s) => ({ id: s, name: SLOT_NAMES[s] }))], mk.slot, { attr: 'gfind', value: view.gear, label: 'Find…' });
  const rows = gearShown(g.s.market.listings, mk.slot, view.gear)
    .slice(0, 150)
    .map((l) => {
      const req = g.equipReq(l.item);
      const tip = ui.regTip(() => ui.itemTip(l.item, `<div class="dim">Seller: ${escapeHtml(l.sellerName)}</div>${l.seller === 'player' ? '' : '<div class="dim">Buy: purchase to your bags</div>'}`));
      return rowHtml({
        pic: gearCell(l.item),
        name: `${gearName(l.item)}${isBroken(l.item) ? ' <span class="bad">(broken)</span>' : ''}`,
        small: `<div class="dim fs-xs">Power ${itemPower(l.item)} · ${escapeHtml(l.sellerName)}</div>`,
        right: `${tagHtml(`Lv ${req}`, req > cl ? 'lock' : '')}<span class="mk-price ${g.p.gold < l.price && l.seller !== 'player' ? 'bad' : 'gold'}">${fmtGold(l.price)}</span>`,
        acts: l.seller === 'player' ? '<span class="dim">yours</span>' : `<button data-buyl="${l.id}"${g.p.gold < l.price ? ' disabled' : ''}>Buy</button>`,
        tip,
      });
    })
    .join('');
  const none = emptyHtml('⚖', 'Nothing for sale.', mk.slot !== 'all' || view.gear ? '<button data-slot="all">Show all</button>' : '');
  return `${filters}<div class="mk-gear">${rows || none}</div>`;
}

/** The player's own orders and listings. */
function marketMine(ui: UI): string {
  const g = ui.g;
  const m = g.s.market;
  const orders = m.orders.filter((o) => o.owner === 'player');
  const listings = m.listings.filter((l) => l.seller === 'player');
  const orderRows = orders
    .map((o) =>
      rowHtml({
        pic: goodCell(o.mat),
        name: MAT[o.mat].name,
        small: `<div class="fs-xs"><span class="${o.side === 'buy' ? 'good' : 'bad'}">${o.side.toUpperCase()}</span> <span class="k-n">${o.qty} left</span></div>`,
        right: `<span class="mk-price">${o.price}g</span>`,
        acts: `<button data-cancel="${o.id}">Cancel</button>`,
        tip: ui.regTip(() => ui.matTip(o.mat)),
      }),
    )
    .join('');
  const listingRows = listings
    .map((l) =>
      rowHtml({
        pic: gearCell(l.item),
        name: gearName(l.item),
        small: `<div class="dim fs-xs">Listed ${fmtDuration(g.now - l.created)} ago</div>`,
        right: `<span class="mk-price">${fmtGold(l.price)}</span>`,
        acts: `<button data-delist="${l.id}">Remove</button>`,
        tip: ui.regTip(() => ui.itemTip(l.item)),
      }),
    )
    .join('');
  return `${sectHtml('Buy & sell orders', orders.length)}<div class="mk-mine">${orderRows || emptyHtml('📜', 'No open orders.')}</div>
    ${sectHtml('Equipment listings', listings.length)}<div class="mk-mine">${listingRows || emptyHtml('🏷', keyHints('Nothing listed. Right-click gear in your bags to list it.'))}</div>`;
}
