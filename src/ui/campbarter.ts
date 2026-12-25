import { act } from '../game/ops';
import { escapeHtml, fmtGold } from '../core/util';
import { MAT } from '../data/items';
import { STALL_SITE } from '../game/croftguests';
import { BARTER_RANGE, barterBook, type BarterOffer } from '../game/campbarter';
import { countMat } from '../game/inventory';
import type { Game } from '../game/game';
import { signs } from './kit/signs';
import { goodCell, rowHtml, sectHtml, winHead } from './kit/kit';
import { dress } from './cut/sheets';
import { camp } from './cut/sheets/camp';
import './panels/camp.css';

/**
 * Adventurers × map 5: the Campfire barter dialog. Two short lists, what the campers carry and what they would take
 * off the player, each at one camper's own price; buttons for one, five or all they will trade.
 */
export function campBarterHtml(g: Game, site: number): string {
  const book = barterBook(g, site);
  const stall = site === STALL_SITE;
  const head = winHead({ cls: 'campbarter', title: stall ? 'Barter at the gate' : 'Campfire barter', sub: book?.camp ? escapeHtml(book.place) : undefined });
  if (!book) return `${head}<p class="dim">${stall ? 'Nobody at the gate stall is in the mood to trade.' : 'The fire is too far, or nobody by it is in the mood to trade.'}</p>`;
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
    const cap = side === 'buy' ? Math.floor(g.p.gold / o.unit) : o.max;
    const note = side === 'sell' ? ` · you have ${countMat(g.p.inv, o.mat)}` : '';
    return rowHtml({
      pic: goodCell(o.mat),
      name: escapeHtml(MAT[o.mat].name),
      small: `<div class="dim fs-xs">${escapeHtml(o.agent.name)} · up to ${o.max}${note}</div>`,
      right: cap < 1 ? `<span class="cb-short">Need ${fmtGold(o.unit - g.p.gold)} more</span>` : '',
      fig: `${fmtGold(o.unit)}`,
      acts: cap < 1 ? '' : `<span class="cb-q">${qtys(o, cap, side)}</span>`,
      data: { [side]: o.mat, ag: o.agent.id },
    });
  };
  const sells = book.sells.length ? book.sells.map((o) => row(o, 'buy')).join('') : '<p class="dim fs-xs">Their packs hold nothing they will part with.</p>';
  const buys = book.buys.length ? book.buys.map((o) => row(o, 'sell')).join('') : '<p class="dim fs-xs">You carry nothing they want, or their purses are thin.</p>';
  return `${head}<div class="cb-body cut-scroll"><p class="dim fs-xs" title="A little over what they think a thing is worth when selling, a little under when buying. The coin goes straight from hand to hand.">Each ${stall ? 'guest' : 'camper'} names their own price. No post, no tax.</p>
    ${sectHtml('They carry <span class="cb-each">each</span>')}${sells}
    ${sectHtml('They would take <span class="cb-each">each</span>')}${buys}</div>
    <div class="cb-gold">Your gold: <b>${fmtGold(g.p.gold)}</b></div>`;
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
    dress(el, camp);
    el.querySelectorAll<HTMLElement>('[data-close]').forEach((b) => (b.onclick = close));
    el.querySelectorAll<HTMLElement>('[data-ag]').forEach((r) =>
      r.querySelectorAll<HTMLButtonElement>('[data-q]').forEach(
        (b) =>
          (b.onclick = () => {
            const q = Number(b.dataset.q);
            const mat = (r.dataset.buy ?? r.dataset.sell)!;
            const book = barterBook(g, site);
            const unit = (r.dataset.buy ? book?.sells : book?.buys)?.find((o) => o.agent.id === r.dataset.ag && o.mat === mat)?.unit ?? 0;
            const res = r.dataset.buy ? act(g, 'barterBuy', site, r.dataset.ag!, r.dataset.buy, q) : act(g, 'barterSell', site, r.dataset.ag!, r.dataset.sell!, q);
            if (res !== 'ok') g.toast(WHY[res] ?? 'No trade.', 'var(--bad)');
            else {
              const name = MAT[mat]?.name ?? 'goods';
              g.toast(`${r.dataset.buy ? 'Bought' : 'Sold'} ${q} ${name} for ${fmtGold(unit * q)}`, 'var(--gilt)');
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
