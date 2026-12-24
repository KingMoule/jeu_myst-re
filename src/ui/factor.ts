import { act } from '../game/ops';
import { escapeHtml, fmtGold } from '../core/util';
import { MAT } from '../data/items';
import { FACTOR_SAYS } from '../data/outpost';
import { factorPurse, factorQuotes, PURSE_CAP, type Quote } from '../game/factor';
import type { Game } from '../game/game';
import { goodIcon } from './kit/kit';

/**
 * Scorchwell's Factor's Counter (game/factor.ts): the board of its own prices, each beside the town's going price,
 * with an arrow when trade has pushed a price off its usual level. Minimal hook; the UI/UX pass polishes it.
 */
export function factorTitle(): string {
  return "Factor's Counter";
}

function arrow(q: Quote): string {
  const d = q.m - q.base;
  if (Math.abs(d) < 0.02) return '';
  return d > 0 ? ' <span class="bad" title="Pushed up by recent buying">▲</span>' : ' <span class="good" title="Pushed down by recent selling">▼</span>';
}

function row(q: Quote): string {
  const d = MAT[q.good];
  const pct = Math.round((q.buy / q.town - 1) * 100);
  return `<div class="recipe"><span class="ic" style="color:${d.color}">${goodIcon(q.good)}</span><div style="flex:1;min-width:0"><div>${escapeHtml(d.name)}${q.have ? ` <span class="dim fs-xs">× ${q.have}</span>` : ''}</div>
    <div class="dim fs-xs">Town ${fmtGold(q.town)} · here ${pct >= 0 ? '+' : ''}${pct}%${arrow(q)}</div></div>
    <span class="gold nw" title="The factor sells one at">${fmtGold(q.buy)}</span><button data-fb="${q.good}" data-n="1">Buy 1</button><button data-fb="${q.good}" data-n="10">Buy 10</button>
    <span class="gold nw" title="The factor pays for one">${fmtGold(q.sell)}</span><button data-fs="${q.good}" data-n="1" ${q.have ? '' : 'disabled'}>Sell 1</button><button data-fs="${q.good}" data-n="${Math.max(1, q.have)}" ${q.have ? '' : 'disabled'}>Sell all</button></div>`;
}

export function factorHtml(g: Game): string {
  const qs = factorQuotes(g);
  const purse = factorPurse(g);
  return `<p class="dim">${FACTOR_SAYS.greet}</p>
    <div class="row"><span class="gold">Factor's purse: ${fmtGold(purse)}</span><span class="dim fs-xs">${purse >= PURSE_CAP ? '(full: the surplus rides to town)' : ''}</span><span class="spacer"></span><span class="gold">Your gold: ${fmtGold(g.p.gold)}</span></div>
    <h3 style="margin:8px 0 4px">Goods of the Reach <span class="dim fs-xs">(cheap here)</span></h3>${qs.filter((q) => q.ash).map(row).join('')}
    <h3 style="margin:10px 0 4px">Goods off the road <span class="dim fs-xs">(dear here)</span></h3>${qs.filter((q) => !q.ash).map(row).join('')}
    <p class="dim fs-xs">Each unit bought nudges the price up, each unit sold nudges it down; the board drifts back within the hour. No market fee at the counter.</p>`;
}

export function bindFactor(el: HTMLElement, g: Game, refresh: () => void) {
  el.querySelectorAll<HTMLElement>('[data-fb]').forEach((b) => (b.onclick = () => (act(g, 'factorBuy', b.dataset.fb!, +b.dataset.n!), refresh())));
  el.querySelectorAll<HTMLElement>('[data-fs]').forEach((b) => (b.onclick = () => (act(g, 'factorSell', b.dataset.fs!, +b.dataset.n!), refresh())));
}
