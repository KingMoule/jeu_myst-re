import { escapeHtml, fmtGold, fmtNum } from '../../core/util';
import { BASE, MAT } from '../../data/items';
import { noteStore } from '../deeds';
import { matIcon } from '../maticon';
import { isTouchDevice } from '../touch';
import { STASH_NAME_MAX, STASH_TAB_SIZE } from '../../game/state';
import { $, cellX, keyHints } from './shared';
import type { UI } from '../ui';

export function renderVault(ui: UI) {
  const g = ui.g;
  const p = g.p;
  if (ui.vaultTab >= p.stashTabs) ui.vaultTab = 0;
  const start = ui.vaultTab * STASH_TAB_SIZE;
  const used = p.stash.filter(Boolean).length;
  const cells = p.stash
    .slice(start, start + STASH_TAB_SIZE)
    .map((e, k) => {
      const i = start + k;
      if (!e) return `<div class="cell"></div>`;
      if (e.kind === 'mat') {
        const tip = ui.regTip(() => ui.matTip(e.id, `<div class="dim" style="margin-top:4px">Click: take to bags</div>`));
        return `<div class="cell" draggable="true" data-s="${i}" data-tip="${tip}">${matIcon(e.id)}<span class="q">${fmtNum(e.qty)}</span><span class="tier">${MAT[e.id].tier}</span></div>`;
      }
      const tip = ui.regTip(() => ui.itemTip(e.item, `<div class="dim" style="margin-top:4px">Click: take to bags</div>`));
      return `<div class="cell r${e.item.rarity}${cellX(e.item)}" draggable="true" data-s="${i}" data-tip="${tip}">${BASE[e.item.base].icon}<span class="tier">${e.item.ilvl}</span></div>`;
    })
    .join('');
  // phones have no hover titles nor double-click: long-press renames (the touch layer turns it into a contextmenu)
  const renameHint = isTouchDevice() ? 'Long-press to rename' : 'Double-click or right-click to rename';
  const tabs = Array.from({ length: p.stashTabs }, (_, t) => `<button data-vt="${t}" class="${t === ui.vaultTab ? 'on' : ''}" title="${renameHint}">${escapeHtml(p.stashNames?.[t] || (['I', 'II', 'III', 'IV', 'V'][t] ?? String(t + 1)))}</button>`).join('');
  const cost = g.stashTabCost();
  const buy = cost !== null ? `<span class="spacer"></span><button id="vbuy" ${p.gold < cost ? 'disabled' : ''}>Open chamber ${['I', 'II', 'III', 'IV', 'V'][p.stashTabs]} — ${fmtGold(cost)}</button>` : '';
  const el = ui.stationShell(
    `Vault <span class="sub">${used} / ${p.stash.length} slots used</span>`,
    `<p class="dim">"What's stored here stays here. Even when you don't." — ${keyHints('Click or drag items between your bags and the Vault.')} Town crafting stations draw on these shelves.</p>
     <div class="tabs2">${tabs}${buy}</div>
     <div class="grid" id="vgrid">${cells}</div>
     <div class="row vault-acts"><button id="vmats">Store all materials</button><button id="vsort">Sort</button><button id="vren">Rename chamber</button><span class="dim fs-xs">Food stays in your bags.</span></div>`,
  );
  const rename = (t: number) => {
    const name = window.prompt(`Name this chamber (max ${STASH_NAME_MAX} characters, empty = default):`, p.stashNames?.[t] ?? '');
    if (name !== null && g.renameStashTab(t, name)) ui.dirty.station = true;
  };
  el.querySelectorAll<HTMLElement>('[data-vt]').forEach((b) => {
    b.onclick = () => ((ui.vaultTab = +b.dataset.vt!), ui.renderVault());
    b.ondblclick = () => rename(+b.dataset.vt!);
    b.oncontextmenu = (ev) => (ev.preventDefault(), rename(+b.dataset.vt!));
  });
  ($('#vren', el) as HTMLElement).onclick = () => rename(ui.vaultTab);
  el.querySelectorAll<HTMLElement>('.cell[data-s]').forEach((c) => {
    c.onclick = () => (g.stashWithdraw(+c.dataset.s!), ui.hideTip());
    c.ondragstart = (ev) => (ui.hideTip(), ev.dataTransfer?.setData('text/hm-vault', c.dataset.s!));
  });
  const vg = $('#vgrid', el) as HTMLElement;
  vg.ondragover = (ev) => ev.dataTransfer?.types.includes('text/hm-bag') && ev.preventDefault();
  vg.ondrop = (ev) => {
    const i = ev.dataTransfer?.getData('text/hm-bag');
    if (!i) return;
    ev.preventDefault();
    noteStore(g, +i);
    g.stashDeposit(+i);
  };
  ($('#vmats', el) as HTMLElement).onclick = () => (noteStore(g), g.stashDepositMats());
  ($('#vsort', el) as HTMLElement).onclick = () => g.stashSort();
  const vb = $('#vbuy', el);
  if (vb) vb.onclick = () => g.buyStashTab() && ((ui.vaultTab = p.stashTabs - 1), (ui.dirty.station = true));
}
