import { act } from '../../game/ops';
import { bindCaravanBoard, caravanBoardHtml, caravanBoardOpen } from '../caravan';
import { escapeHtml, fmtDuration, fmtGold } from '../../core/util';
import { BASE, MAT, SLOTS, SLOT_NAMES } from '../../data/items';
import { matIcon } from '../maticon';
import { countMat } from '../../game/inventory';
import { itemPower } from '../../game/loot';
import { isBroken } from '../../game/repair';
import { LISTING_TAX, MARKET_TAX, avgPrice, bestAsk, bestBid, lastPrice } from '../../game/market';
import { itemColor } from '../../game/sets';
import { MARKET_GROUPS } from '../marketgroups';
import { phoneLayout } from '../menusheet';
import { $, keyHints } from './shared';
import type { UI } from '../ui';

export function renderMarket(ui: UI) {
  const g = ui.g;
  const m = g.s.market;
  const mk = ui.mk;
  const mb = m.mailbox;
  const mailCount = mb.items.length + Object.keys(mb.mats).length + (mb.gold > 0 ? 1 : 0);
  const myOrders = m.orders.filter((o) => o.owner === 'player');
  const myListings = m.listings.filter((l) => l.seller === 'player');
  const tabs = `<div class="tabs2"><button data-mt="commodities" class="${mk.tab === 'commodities' ? 'on' : ''}">Materials</button><button data-mt="gear" class="${mk.tab === 'gear' ? 'on' : ''}">Equipment (${m.listings.length})</button><button data-mt="mine" class="${mk.tab === 'mine' ? 'on' : ''}">My orders (${myOrders.length + myListings.length})</button>${caravanBoardOpen(g) ? `<button data-mt="caravan" class="${mk.tab === 'caravan' ? 'on' : ''}">Caravan</button>` : ''}${mailCount ? `<span class="spacer"></span><button class="primary" id="claim">📬 Collect mailbox (${mailCount})</button>` : ''}</div>`;
  let body = '';
  if (mk.tab === 'commodities') body = marketCommodities(ui);
  else if (mk.tab === 'gear') body = marketGear(ui);
  else if (mk.tab === 'caravan') body = caravanBoardHtml(g);
  else {
    body = `<div class="title sect">Buy & sell orders</div><table><tr><th>Side</th><th>Material</th><th>Qty left</th><th>Price</th><th></th></tr>${
      myOrders.map((o) => `<tr><td class="${o.side === 'buy' ? 'good' : 'bad'}">${o.side.toUpperCase()}</td><td>${matIcon(o.mat)} ${MAT[o.mat].name}</td><td>${o.qty}</td><td>${o.price}g</td><td><button data-cancel="${o.id}">Cancel</button></td></tr>`).join('') || '<tr><td colspan="5" class="dim">No open orders.</td></tr>'
    }</table><div class="title sect">Equipment listings</div><table><tr><th>Item</th><th>Price</th><th>Listed</th><th></th></tr>${
      myListings.map((l) => `<tr><td style="color:${itemColor(l.item)}" data-tip="${ui.regTip(() => ui.itemTip(l.item))}">${BASE[l.item.base].icon} ${escapeHtml(l.item.name)}</td><td>${fmtGold(l.price)}</td><td class="dim">${fmtDuration(g.now - l.created)} ago</td><td><button data-delist="${l.id}">Remove</button></td></tr>`).join('') || `<tr><td colspan="4" class="dim">${keyHints('Nothing listed. Right-click gear in your bags to list it.')}</td></tr>`
    }</table>`;
  }
  const factor = ui.outpostStation();
  const el = ui.stationShell(`${factor ? escapeHtml(factor.name) : 'Trading Post'} <span class="sub">${factor ? "the town's order book, by cart · " : ''}${Math.round(MARKET_TAX * 100)}% fee on material sales · ${Math.round(LISTING_TAX * 100)}% on gear</span>`, tabs + body);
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
  el.querySelectorAll<HTMLElement>('[data-slot]').forEach((b) => (b.onclick = () => ((mk.slot = b.dataset.slot as any), ui.renderMarket())));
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
  if (mk.tab === 'commodities') bindTrade(ui, el);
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

export function marketCommodities(ui: UI): string {
  const g = ui.g;
  const m = g.s.market;
  const mk = ui.mk;
  const list = MARKET_GROUPS
    .map(
      ([title, ids]) =>
        `<tr><th colspan="4">${title}</th></tr>` +
        ids
          .map((id) => {
            const now = avgPrice(m, id, g.now, 1800);
            const old = avgPrice(m, id, g.now - 3600, 3600);
            const ch = old ? ((now - old) / old) * 100 : 0;
            const have = countMat(g.p.inv, id);
            return `<tr class="click ${mk.mat === id ? 'me' : ''}" data-mat="${id}"><td>${matIcon(id)} ${MAT[id].name}${have ? ` <span class="dim">(${have})</span>` : ''}</td><td style="text-align:right">${lastPrice(m, id).toFixed(1)}g</td><td style="text-align:right" class="${ch > 1 ? 'good' : ch < -1 ? 'bad' : 'dim'}">${ch > 0 ? '+' : ''}${ch.toFixed(0)}%</td></tr>`;
          })
          .join(''),
    )
    .join('');
  const id = mk.mat;
  const asks = m.orders.filter((o) => o.mat === id && o.side === 'sell').sort((a, b) => a.price - b.price);
  const bids = m.orders.filter((o) => o.mat === id && o.side === 'buy').sort((a, b) => b.price - a.price);
  const agg = (os: typeof asks) => {
    const map = new Map<number, number>();
    for (const o of os) map.set(o.price, (map.get(o.price) ?? 0) + o.qty);
    return [...map.entries()].slice(0, 7);
  };
  const ba = bestAsk(m, id);
  const bb = bestBid(m, id);
  if (!mk.buyP) mk.buyP = ba ? ba.price : Math.round(avgPrice(m, id, g.now) * 10) / 10;
  if (!mk.sellP) mk.sellP = bb ? bb.price : Math.round(avgPrice(m, id, g.now) * 10) / 10;
  const have = countMat(g.p.inv, id);
  const vol = (m.history[id] ?? []).filter((t) => t.t > g.now - 3600).reduce((s, t) => s + t.q, 0);
  const detail = `<div class="row"><span style="font-size:22px">${matIcon(id)}</span><div><div class="title fs-lg" data-tip="${ui.regTip(() => ui.matTip(id))}">${MAT[id].name}</div><div class="dim fs-xs">Avg (1h) ${avgPrice(m, id, g.now).toFixed(1)}g · traded last hour: ${vol} · you have ${have}</div></div></div>
    <canvas class="chart" id="chart" width="420" height="120"></canvas>
    <div class="book"><div><div class="bad">Sellers (asks)</div><table>${agg(asks).map(([p, q]) => `<tr><td>${p}g</td><td style="text-align:right">${q}</td></tr>`).join('') || '<tr><td class="dim">none</td></tr>'}</table></div>
    <div><div class="good">Buyers (bids)</div><table>${agg(bids).map(([p, q]) => `<tr><td>${p}g</td><td style="text-align:right">${q}</td></tr>`).join('') || '<tr><td class="dim">none</td></tr>'}</table></div></div>
    <div style="margin-top:10px" class="row"><b class="good" style="width:40px">Buy</b> qty <input id="bq" type="number" min="1" value="${mk.buyQ}" style="width:70px"> at <input id="bp" type="number" min="0.1" step="0.1" value="${mk.buyP}" style="width:80px">g <span class="dim" id="bcost"></span><span class="spacer"></span><button class="primary" id="dobuy">Place buy</button></div>
    <div style="margin-top:6px" class="row"><b class="bad" style="width:40px">Sell</b> qty <input id="sq" type="number" min="1" value="${Math.min(mk.sellQ, Math.max(1, have))}" style="width:70px"> at <input id="sp" type="number" min="0.1" step="0.1" value="${mk.sellP}" style="width:80px">g <button id="sall" ${have ? '' : 'disabled'}>max</button><span class="spacer"></span><button class="primary" id="dosell" ${have ? '' : 'disabled'}>Place sell</button></div>
    <p class="dim fs-xs">Orders that match fill instantly at the best available price. The rest waits on the book until another adventurer accepts it. Unfilled buy orders keep your gold reserved.</p>`;
  return `<div class="mk"><div class="list"><table>${list}</table></div><div class="detail">${detail}</div></div>`;
}

export function bindTrade(ui: UI, el: HTMLElement) {
  const g = ui.g;
  const mk = ui.mk;
  const id = mk.mat;
  const chart = $<HTMLCanvasElement>('#chart', el);
  if (chart) drawChart(ui, chart, sparkData(ui, id));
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

export function drawChart(ui: UI, c: HTMLCanvasElement, data: number[]) {
  const ctx = c.getContext('2d')!;
  const W = c.width;
  const H = c.height;
  ctx.clearRect(0, 0, W, H);
  if (data.length < 2) {
    ctx.fillStyle = '#6a604c';
    ctx.font = '12px sans-serif';
    ctx.fillText('Not enough trades yet', 10, H / 2);
    return;
  }
  const mn = Math.min(...data) * 0.95;
  const mx = Math.max(...data) * 1.05;
  const y = (v: number) => H - 8 - ((v - mn) / (mx - mn || 1)) * (H - 16);
  ctx.strokeStyle = 'rgba(107,83,50,0.4)';
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(0, (H / 4) * i);
    ctx.lineTo(W, (H / 4) * i);
    ctx.stroke();
  }
  ctx.strokeStyle = '#ffd75a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  data.forEach((v, i) => {
    const x = (i / (data.length - 1)) * (W - 40);
    if (i) ctx.lineTo(x, y(v));
    else ctx.moveTo(x, y(v));
  });
  ctx.stroke();
  ctx.fillStyle = '#9a8c74';
  ctx.font = '10px sans-serif';
  ctx.fillText(mx.toFixed(1), W - 36, 12);
  ctx.fillText(mn.toFixed(1), W - 36, H - 4);
}

export function marketGear(ui: UI): string {
  const g = ui.g;
  const m = g.s.market;
  const mk = ui.mk;
  const cl = g.level('combat');
  const filters = `<div class="row" style="flex-wrap:wrap;margin-bottom:6px"><button data-slot="all" class="${mk.slot === 'all' ? 'on' : ''}">All</button>${SLOTS.map((s) => `<button data-slot="${s}" class="${mk.slot === s ? 'on' : ''}">${SLOT_NAMES[s]}</button>`).join('')}</div>`;
  const list = m.listings.filter((l) => mk.slot === 'all' || BASE[l.item.base].slot === mk.slot).sort((a, b) => a.item.ilvl - b.item.ilvl || a.price - b.price);
  const rows = list
    .slice(0, 150)
    .map((l) => {
      const req = g.equipReq(l.item);
      const tip = ui.regTip(() => ui.itemTip(l.item, `<div class="dim">Seller: ${escapeHtml(l.sellerName)}</div>${l.seller === 'player' ? '' : '<div class="dim">Buy: purchase to your bags</div>'}`));
      return `<tr data-tip="${tip}"><td style="color:${itemColor(l.item)}">${BASE[l.item.base].icon} ${escapeHtml(l.item.name)}${isBroken(l.item) ? ' <span class="bad">(broken)</span>' : ''}</td><td class="${req > cl ? 'bad' : 'dim'}">${req}</td><td>${itemPower(l.item)}</td><td class="dim nx">${escapeHtml(l.sellerName)}</td><td class="gold" style="text-align:right">${fmtGold(l.price)}</td><td>${l.seller === 'player' ? '<span class="dim">yours</span>' : `<button data-buyl="${l.id}" ${g.p.gold < l.price ? 'disabled' : ''}>Buy</button>`}</td></tr>`;
    })
    .join('');
  return `${filters}<table><tr><th>Item</th><th>Req</th><th>Power</th><th class="nx">Seller</th><th style="text-align:right">Price</th><th></th></tr>${rows || '<tr><td colspan="6" class="dim">Nothing for sale.</td></tr>'}</table>`;
}
