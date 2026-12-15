import { escapeHtml, fmtGold } from '../core/util';
import { MAT } from '../data/items';
import { CAMP_COLOR } from '../data/roadcamps';
import { BARTER_RANGE, barterBook, barterBuy, barterSell, type BarterOffer } from '../game/campbarter';
import { countMat } from '../game/inventory';
import type { Game } from '../game/game';

/**
 * Adventurers × map 5: the Campfire barter dialog. Two short lists, what the campers carry and what they would take
 * off the player, each at one camper's own price; buttons for one, five or all they will trade.
 */
export function campBarterHtml(g: Game, site: number): string {
  const book = barterBook(g, site);
  const head = `<h2 class="title campbarter" style="color:${CAMP_COLOR}">Campfire barter${book ? ` <span class="sub">${escapeHtml(book.camp.road)}</span>` : ''}</h2>`;
  if (!book) return `${head}<p class="dim">The fire is too far, or nobody by it is in the mood to trade.</p><div class="row"><span class="spacer"></span><button data-no>Close</button></div>`;
  const qtys = (o: BarterOffer, cap: number) => {
    const out = [1, 5].filter((n) => n < o.max).concat(o.max);
    return out.map((n) => `<button data-q="${n}" ${n > cap ? 'disabled' : ''}>${n === o.max && n > 1 ? `All ${n}` : n}</button>`).join('');
  };
  const row = (o: BarterOffer, side: 'buy' | 'sell') => {
    const d = MAT[o.mat];
    const cap = side === 'buy' ? Math.floor(g.p.gold / o.unit) : o.max;
    const note = side === 'sell' ? ` · you have ${countMat(g.p.inv, o.mat)}` : '';
    return `<div class="recipe" data-${side}="${o.mat}" data-ag="${o.agent.id}"><span class="ic" style="color:${d.color}">${d.icon}</span><div style="flex:1;min-width:0"><div>${escapeHtml(d.name)} <span class="gold">${fmtGold(o.unit)}</span><span class="dim fs-xs"> each</span></div>
      <div class="dim fs-xs">${escapeHtml(o.agent.name)} · up to ${o.max}${note}</div></div><div class="row" style="gap:4px">${qtys(o, cap)}</div></div>`;
  };
  const sells = book.sells.length ? book.sells.map((o) => row(o, 'buy')).join('') : '<p class="dim fs-xs">Their packs hold nothing they will part with.</p>';
  const buys = book.buys.length ? book.buys.map((o) => row(o, 'sell')).join('') : '<p class="dim fs-xs">You carry nothing they want, or their purses are thin.</p>';
  return `${head}<p class="dim fs-xs">Each camper names their own price, a little over what they think a thing is worth when selling and a little under when buying. No post, no tax: the coin goes straight from hand to hand.</p>
    <h3 style="margin:8px 0 4px">They carry</h3>${sells}
    <h3 style="margin:10px 0 4px">They would take</h3>${buys}
    <div class="row" style="margin-top:10px"><span class="gold">Your gold: ${fmtGold(g.p.gold)}</span><span class="spacer"></span><button data-no>Close</button></div>`;
}

const WHY: Record<string, string> = {
  gone: 'That offer is gone.',
  gold: 'Not enough gold.',
  room: 'No room in your bags.',
  stock: 'They will not trade that many.',
};

/** Fill and wire the dialog; it redraws after each trade and closes once the player walks off. */
export function bindCampBarter(el: HTMLElement, g: Game, site: number, close: () => void) {
  const draw = () => {
    el.innerHTML = campBarterHtml(g, site);
    el.querySelectorAll<HTMLElement>('[data-no]').forEach((b) => (b.onclick = close));
    el.querySelectorAll<HTMLElement>('[data-ag]').forEach((r) =>
      r.querySelectorAll<HTMLButtonElement>('[data-q]').forEach(
        (b) =>
          (b.onclick = () => {
            const q = Number(b.dataset.q);
            const res = r.dataset.buy ? barterBuy(g, site, r.dataset.ag!, r.dataset.buy, q) : barterSell(g, site, r.dataset.ag!, r.dataset.sell!, q);
            if (res !== 'ok') g.toast(WHY[res] ?? 'No trade.', '#ff8080');
            draw();
          }),
      ),
    );
  };
  draw();
  const watch = window.setInterval(() => {
    if (!el.isConnected) return window.clearInterval(watch);
    const c = barterBook(g, site)?.camp;
    if (!c || Math.hypot(g.p.x - c.x, g.p.y - c.y) > BARTER_RANGE + 0.5) {
      window.clearInterval(watch);
      close();
    }
  }, 500);
}
