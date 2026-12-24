import { act } from '../game/ops';
import { escapeHtml, fmtGold } from '../core/util';
import { MAT } from '../data/items';
import { CAMP_COLOR } from '../data/roadcamps';
import { STALL_SITE } from '../game/croftguests';
import { BARTER_RANGE, barterBook, type BarterOffer } from '../game/campbarter';
import { countMat } from '../game/inventory';
import type { Game } from '../game/game';
import { signs } from './kit/signs';
import { goodIcon } from './kit/kit';

/**
 * Adventurers × map 5: the Campfire barter dialog. Two short lists, what the campers carry and what they would take
 * off the player, each at one camper's own price; buttons for one, five or all they will trade.
 */
export function campBarterHtml(g: Game, site: number): string {
  const book = barterBook(g, site);
  const stall = site === STALL_SITE;
  const head = `<h2 class="title campbarter" style="color:${CAMP_COLOR}">${stall ? 'Barter at the gate' : 'Campfire barter'}${book?.camp ? ` <span class="sub">${escapeHtml(book.place)}</span>` : ''}</h2>`;
  if (!book) return `${head}<p class="dim">${stall ? 'Nobody at the gate stall is in the mood to trade.' : 'The fire is too far, or nobody by it is in the mood to trade.'}</p><div class="row"><span class="spacer"></span><button data-no>Close</button></div>`;
  const qtys = (o: BarterOffer, cap: number, side: 'buy' | 'sell') =>
    barterQtySlots(o.max)
      .map((n, i) => {
        if (!n) return '<span></span>';
        const label = i === 2 ? `All ${n}` : String(n);
        const what = `${side === 'buy' ? 'Buy' : 'Sell'} ${n} for ${fmtGold(n * o.unit)}`;
        return `<button data-q="${n}" title="${what}" aria-label="${what}" ${n > cap ? 'disabled' : ''}>${label}</button>`;
      })
      .join('');
  const row = (o: BarterOffer, side: 'buy' | 'sell') => {
    const d = MAT[o.mat];
    const cap = side === 'buy' ? Math.floor(g.p.gold / o.unit) : o.max;
    const note = side === 'sell' ? ` · you have ${countMat(g.p.inv, o.mat)}` : '';
    return `<div class="recipe cb-row" data-${side}="${o.mat}" data-ag="${o.agent.id}"><span class="ic" style="color:${d.color}">${goodIcon(o.mat)}</span><div style="flex:1;min-width:0"><div>${escapeHtml(d.name)} <span class="nw"><span class="gold">${fmtGold(o.unit)}</span><span class="dim fs-xs"> each</span></span></div>
      <div class="dim fs-xs">${escapeHtml(o.agent.name)} · up to ${o.max}${note}</div></div><div class="cb-q">${qtys(o, cap, side)}</div></div>`;
  };
  const sells = book.sells.length ? book.sells.map((o) => row(o, 'buy')).join('') : '<p class="dim fs-xs">Their packs hold nothing they will part with.</p>';
  const buys = book.buys.length ? book.buys.map((o) => row(o, 'sell')).join('') : '<p class="dim fs-xs">You carry nothing they want, or their purses are thin.</p>';
  return `${head}<p class="dim fs-xs">Each ${stall ? 'guest' : 'camper'} names their own price, a little over what they think a thing is worth when selling and a little under when buying. No post, no tax: the coin goes straight from hand to hand.</p>
    <h3 style="margin:8px 0 4px">They carry</h3>${sells}
    <h3 style="margin:10px 0 4px">They would take</h3>${buys}
    <div class="row" style="margin-top:10px"><span class="gold">Your gold: ${fmtGold(g.p.gold)}</span><span class="spacer"></span><button data-no>Close</button></div>`;
}

/**
 * The quantity buttons of one offer, as three fixed slots [one, five, all] so the columns line up row to row:
 * 0 marks an empty slot. "Five" only when it is less than the whole lot; "all" only when the lot is more than one.
 */
export function barterQtySlots(max: number): [number, number, number] {
  if (max <= 1) return [1, 0, 0];
  return [1, max > 5 ? 5 : 0, max];
}

const WHY: Record<string, string> = {
  gone: 'That offer is gone.',
  gold: 'Not enough gold.',
  room: 'No room in your bags.',
  stock: 'They will not trade that many.',
};

/** Fill and wire the dialog; it redraws after each trade or gold change and closes once the player walks off. */
export function bindCampBarter(el: HTMLElement, g: Game, site: number, close: () => void) {
  let shown = g.p.gold;
  const draw = () => {
    shown = g.p.gold;
    el.innerHTML = signs(campBarterHtml(g, site));
    el.querySelectorAll<HTMLElement>('[data-no]').forEach((b) => (b.onclick = close));
    el.querySelectorAll<HTMLElement>('[data-ag]').forEach((r) =>
      r.querySelectorAll<HTMLButtonElement>('[data-q]').forEach(
        (b) =>
          (b.onclick = () => {
            const q = Number(b.dataset.q);
            const mat = (r.dataset.buy ?? r.dataset.sell)!;
            const book = barterBook(g, site);
            const unit = (r.dataset.buy ? book?.sells : book?.buys)?.find((o) => o.agent.id === r.dataset.ag && o.mat === mat)?.unit ?? 0;
            const res = r.dataset.buy ? act(g, 'barterBuy', site, r.dataset.ag!, r.dataset.buy, q) : act(g, 'barterSell', site, r.dataset.ag!, r.dataset.sell!, q);
            if (res !== 'ok') g.toast(WHY[res] ?? 'No trade.', '#ff8080');
            else {
              const name = MAT[mat]?.name ?? 'goods';
              g.toast(`${r.dataset.buy ? 'Bought' : 'Sold'} ${q} ${name} for ${fmtGold(unit * q)}`, '#ffd47a');
            }
            draw();
          }),
      ),
    );
  };
  draw();
  const watch = window.setInterval(() => {
    if (!el.isConnected) return window.clearInterval(watch);
    const c = barterBook(g, site);
    if (!c || Math.hypot(g.p.x - c.x, g.p.y - c.y) > BARTER_RANGE + 0.5) {
      window.clearInterval(watch);
      close();
    } else if (g.p.gold !== shown) draw(); // a goal reward or loot elsewhere: keep "Your gold" and the buttons true
  }, 500);
}
