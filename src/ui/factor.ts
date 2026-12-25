import { act } from '../game/ops';
import { escapeHtml, fmtGold } from '../core/util';
import { MAT } from '../data/items';
import { FACTOR_SAYS } from '../data/outpost';
import { factorPurse, factorQuotes, PURSE_CAP, type Quote } from '../game/factor';
import type { Game } from '../game/game';
import { goodCell, headHtml, rowHtml, sectHtml, unitHtml } from './kit/kit';
import './panels/factor.css';

/**
 * Scorchwell's Factor's Counter (game/factor.ts): the board of its own prices, each beside the town's going price,
 * with an arrow when trade has pushed a price off its usual level. Minimal hook; the UI/UX pass polishes it.
 */
export function factorTitle(): string {
  return headHtml({ crest: '🔘', title: "Factor's Counter" });
}

function arrow(q: Quote): string {
  const d = q.m - q.base;
  if (Math.abs(d) < 0.02) return '';
  return d > 0 ? ' <span class="bad" title="Pushed up by recent buying">▲</span>' : ' <span class="good" title="Pushed down by recent selling">▼</span>';
}

function row(q: Quote): string {
  const pct = Math.round((q.buy / q.town - 1) * 100);
  const fig = (n: number, title: string) => `<span class="fig" title="${title}">${unitHtml(fmtGold(n))}</span>`;
  // (what is not carried cannot be sold: no button for it)
  return rowHtml({
    pic: goodCell(q.good, q.have),
    name: escapeHtml(MAT[q.good].name),
    small: `<div class="dim fs-xs">Town ${fmtGold(q.town)} · here ${pct >= 0 ? '+' : ''}${pct}%${arrow(q)}</div>`,
    right: `<span class="fc-side">${fig(q.buy, 'The factor sells one at')}<span class="k-acts"><button data-fb="${q.good}" data-n="1" aria-label="Buy one">1</button><button data-fb="${q.good}" data-n="10" aria-label="Buy ten">10</button></span></span>
    <span class="fc-side">${fig(q.sell, 'The factor pays for one')}<span class="k-acts">${q.have ? `<button data-fs="${q.good}" data-n="1" aria-label="Sell one">1</button><button data-fs="${q.good}" data-n="${q.have}" aria-label="Sell all">All</button>` : '<span class="fc-none">none</span>'}</span></span>`,
    state: 'k-does',
  });
}

export function factorHtml(g: Game): string {
  const qs = factorQuotes(g);
  const purse = factorPurse(g);
  const sides = '<span class="fc-heads" aria-hidden="true"><span>Buy at</span><span>Sell at</span></span>';
  return `<div class="fc-gold"><span>Factor's purse: <b>${fmtGold(purse)}</b>${purse >= PURSE_CAP ? ' <span class="dim fs-xs">(full: the surplus rides to town)</span>' : ''}</span><span>Your gold: <b>${fmtGold(g.p.gold)}</b></span></div>
    ${sectHtml(`Goods of the Reach <span class="fs-xs">cheap here</span>${sides}`)}${qs.filter((q) => q.ash).map(row).join('')}
    ${sectHtml(`Goods off the road <span class="fs-xs">dear here</span>${sides}`)}${qs.filter((q) => !q.ash).map(row).join('')}
    <p class="dim fs-xs">${FACTOR_SAYS.greet} The board drifts back within the hour. No market fee at the counter.</p>`;
}

export function bindFactor(el: HTMLElement, g: Game, refresh: () => void) {
  el.querySelectorAll<HTMLElement>('[data-fb]').forEach((b) => (b.onclick = () => (act(g, 'factorBuy', b.dataset.fb!, +b.dataset.n!), refresh())));
  el.querySelectorAll<HTMLElement>('[data-fs]').forEach((b) => (b.onclick = () => (act(g, 'factorSell', b.dataset.fs!, +b.dataset.n!), refresh())));
}
