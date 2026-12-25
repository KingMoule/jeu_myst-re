// The General Goods window, dressed with the interface kit (docs/design/look2-ui.md): what is for sale, the collector of
// oddments, and what the counter does for your gear. Its css (vendor.css) is layout only.
import './vendor.css';
import { act } from '../../game/ops';
import { escapeHtml, fmtGold } from '../../core/util';
import { MAT } from '../../data/items';
import { COLLECTOR_NAME, COLLECTOR_SHARE, CURIO_IDS } from '../../data/lore';
import { collectorPrice } from '../../game/lore';
import { countMat } from '../../game/inventory';
import { playerRepairCost, playerRepairables } from '../../game/repair';
import { emptyHtml, goodCell, headHtml, rowHtml, sectHtml } from '../kit/kit';
import { $ } from './shared';
import type { UI } from '../ui';

export function renderVendor(ui: UI) {
  const g = ui.g;
  const buy = (id: string, n: number, cost: number) => `<button data-b="${id}" data-n="${n}"${g.p.gold < cost ? ' disabled' : ''}>${n} for ${fmtGold(cost)}</button>`;
  const stock = g.vendorStock();
  const goods = stock
    .map((s) =>
      rowHtml({
        pic: goodCell(s.id),
        name: MAT[s.id].name,
        small: `<div class="dim fs-xs">${MAT[s.id].heal ? `<span class="good">Heals ${MAT[s.id].heal} health.</span> ` : ''}${MAT[s.id].heal ? MAT[s.id].desc.replace(/ ?Restores [a-z ]*health\.$/, '') : MAT[s.id].desc}</div>`,
        fig: `${s.price}g`,
        right: g.p.gold < s.price ? `<span class="vd-short">Need ${s.price - g.p.gold}g more</span>` : '',
        acts: g.p.gold < s.price ? '' : `${buy(s.id, 1, s.price)}${buy(s.id, 10, s.price * 10)}`,
        tip: ui.regTip(() => ui.matTip(s.id)),
      }),
    )
    .join('');
  const rItems = playerRepairables(g);
  const rcost = playerRepairCost(g, rItems);
  const sutler = ui.outpostStation();
  if (!sutler) ui.marchbook?.met('shop.counter');
  const gear =
    rowHtml({
      pic: '🗑',
      name: 'Rarer gear usually sells for far more at the Trading Post.',
      acts: '<button id="selljunk">Sell all Common gear</button>',
    }) +
    rowHtml({
      pic: '🔧',
      name: rcost > 0 ? `${rItems.length} worn item${rItems.length > 1 ? 's' : ''}. Broken gear gives no stats.` : 'Your gear is in good shape.',
      acts: `<button id="repairall"${rcost > 0 && g.p.gold >= rcost ? '' : ' disabled'}>Repair all${rcost > 0 ? ` (${fmtGold(rcost)})` : ''}</button>`,
    });
  const el = ui.stationShell(
    headHtml({ crest: '🧺', title: escapeHtml(sutler?.name ?? 'General Goods') }),
    `<p class="dim">${sutler ? '"Don\'t expect town prices."' : '"I\'ll buy anything. Not for much, mind."'} Click an item in your bags to sell it.</p>
    ${sectHtml('For sale', stock.length)}<div class="vd-goods">${goods}</div>
    ${sutler ? '' : collectorHtml(ui)}
    ${sectHtml('Your gear')}<div class="vd-gear">${gear}</div>`,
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
      return rowHtml({
        pic: goodCell(id, n),
        name: MAT[id].name,
        fig: `${collectorPrice(id)}g`,
        acts: `<button data-coll="${id}" data-n="1">Sell for ${fmtGold(collectorPrice(id))}</button>${n > 1 ? `<button data-coll="${id}">All for ${fmtGold(collectorPrice(id) * n)}</button>` : ''}`,
        tip: ui.regTip(() => ui.matTip(id)),
      });
    })
    .join('');
  return `${sectHtml(`${COLLECTOR_NAME}, collector of oddments`, have.length)}
    <p class="dim fs-xs">"Curios from the wilds: beetles in amber, coins grown into rock, anything the water gave back. I pay better than the counter does." (${Math.round(COLLECTOR_SHARE * 100)}% of a curio's worth; the Trading Post may pay more, or nothing.)</p>
    <div class="vd-goods">${rows || emptyHtml('🔍', 'You carry no curios. They turn up now and then while gathering.')}</div>`;
}
