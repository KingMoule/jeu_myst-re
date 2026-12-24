import { act } from '../../game/ops';
import { fmtGold } from '../../core/util';
import { MAT } from '../../data/items';
import { COLLECTOR_NAME, COLLECTOR_SHARE, CURIO_IDS, LORE_COLOR } from '../../data/lore';
import { collectorPrice } from '../../game/lore';
import { matIcon } from '../maticon';
import { countMat } from '../../game/inventory';
import { playerRepairCost, playerRepairables } from '../../game/repair';
import { $, keyHints } from './shared';
import type { UI } from '../ui';

export function renderVendor(ui: UI) {
  const g = ui.g;
  const stock = g.vendorStock()
    .map((s) => `<div class="recipe"><span class="ic">${matIcon(s.id)}</span><div style="flex:1">${MAT[s.id].name} <span class="dim">${MAT[s.id].heal ? `(heals ${MAT[s.id].heal})` : `(${MAT[s.id].desc})`}</span></div><span class="gold">${s.price}g</span><button data-b="${s.id}" data-n="1">Buy 1</button><button data-b="${s.id}" data-n="10">Buy 10</button></div>`)
    .join('');
  const rItems = playerRepairables(g);
  const rcost = playerRepairCost(g, rItems);
  const sutler = ui.outpostStation();
  const el = ui.stationShell(
    sutler?.name ?? 'General Goods',
    `<p class="dim">${sutler ? '"Out here I buy what you can\'t carry home. Don\'t expect town prices."' : '"I\'ll buy anything you drag in here. Not for much, mind."'} — ${keyHints('Click an item in your bags to sell it.')}</p>${stock}
     <div class="row" style="margin-top:10px"><button id="selljunk">Sell all Common gear</button><span class="dim fs-xs">Rarer gear usually sells for far more at the Trading Post.</span></div>${sutler ? '' : collectorHtml(ui)}
     <div class="row" style="margin-top:10px"><button id="repairall"${rcost > 0 && g.p.gold >= rcost ? '' : ' disabled'}>Repair all${rcost > 0 ? ` (${fmtGold(rcost)})` : ''}</button><span class="dim fs-xs">${rcost > 0 ? `${rItems.length} worn item${rItems.length > 1 ? 's' : ''}. Broken gear gives no stats.` : 'Your gear is in good shape.'}</span></div>`,
  );
  const rb = $('#repairall', el) as HTMLElement | null;
  if (rb) rb.onclick = () => act(g, 'playerRepairAll');
  el.querySelectorAll<HTMLElement>('[data-b]').forEach((b) => (b.onclick = () => g.buyFromVendor(b.dataset.b!, +b.dataset.n!)));
  el.querySelectorAll<HTMLElement>('[data-coll]').forEach((b) => (b.onclick = () => act(g, 'sellToCollector', b.dataset.coll!, b.dataset.n ? +b.dataset.n : Infinity)));
  ($('#selljunk', el) as HTMLElement).onclick = () => act(g, 'sellCommonGear');
}

/** Gathering 2: the curio collector at the town's General Goods, buying the curios in the bags (lore.ts). */
export function collectorHtml(ui: UI): string {
  const g = ui.g;
  const have = CURIO_IDS.filter((id) => countMat(g.p.inv, id) > 0);
  const rows = have
    .map((id) => {
      const n = countMat(g.p.inv, id);
      const tip = ui.regTip(() => ui.matTip(id));
      return `<div class="recipe" data-tip="${tip}"><span class="ic">${matIcon(id)}</span><div style="flex:1">${MAT[id].name} <span class="dim">× ${n}</span></div><span class="gold">${collectorPrice(id)}g</span><button data-coll="${id}" data-n="1">Sell 1</button>${n > 1 ? `<button data-coll="${id}">Sell all</button>` : ''}</div>`;
    })
    .join('');
  return `<div style="margin:12px 0 4px;color:${LORE_COLOR}">🔍 ${COLLECTOR_NAME}, collector of oddments</div>
    <p class="dim fs-xs" style="margin:0 0 4px">"Curios from the wilds: beetles in amber, coins grown into rock, anything the water gave back. I pay better than the counter does." (${Math.round(COLLECTOR_SHARE * 100)}% of a curio's worth; the Trading Post may pay more, or nothing.)</p>
    ${rows || '<p class="dim fs-xs">You carry no curios. They turn up now and then while gathering.</p>'}`;
}
