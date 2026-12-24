// The Vault's window: what is shown (`vaultShown`: plain data, tested), its html from the kit's pieces, then what its
// buttons do. Its css (vault.css) is layout only; the look is the kit's (docs/design/look2-ui.md).
import './vault.css';
import { escapeHtml, fmtGold } from '../../core/util';
import type { InvEntry } from '../../data/items';
import { noteStore } from '../deeds';
import { isTouchDevice } from '../touch';
import { STASH_NAME_MAX, STASH_TAB_SIZE } from '../../game/state';
import { holdOff } from '../kit/holdings';
import { bindCells, emptyCell, filterHtml, gearCell, goodCell, headHtml } from '../kit/kit';
import { bagsFilter, type BagsFilter } from './bags';
import { $, keyHints } from './shared';
import type { UI } from '../ui';

// ---- what is shown
export interface VaultShown extends BagsFilter {
  /** When a word is typed: how many things it finds in each chamber. */
  hits?: number[];
}
/**
 * The open chamber, narrowed as the bags are. `held`: the search box is already up for a word, so it stays when the
 * player goes to a chamber too empty to have one of its own.
 */
export function vaultShown(stash: readonly (InvEntry | null)[], tab: number, pick: string, typed: string, held: boolean): VaultShown {
  const chamber = (t: number) => stash.slice(t * STASH_TAB_SIZE, (t + 1) * STASH_TAB_SIZE);
  const f = bagsFilter(chamber(tab), pick, typed, held);
  if (!f.typed) return f;
  return { ...f, hits: Array.from({ length: Math.ceil(stash.length / STASH_TAB_SIZE) }, (_, t) => chamber(t).filter((e) => e && !holdOff(e, '', f.typed)).length) };
}

/** What the open chamber is narrowed to. */
const view = { pick: '', find: '', held: false };
const NUMERALS = ['I', 'II', 'III', 'IV', 'V'];

export function renderVault(ui: UI) {
  const g = ui.g;
  const p = g.p;
  if (ui.vaultTab >= p.stashTabs) ui.vaultTab = 0;
  const start = ui.vaultTab * STASH_TAB_SIZE;
  const used = p.stash.filter(Boolean).length;
  const f = vaultShown(p.stash, ui.vaultTab, view.pick, view.find, view.held);
  view.pick = f.pick;
  view.find = f.typed;
  const cells = p.stash
    .slice(start, start + STASH_TAB_SIZE)
    .map((e, k) => {
      const i = start + k;
      if (!e) return emptyCell();
      const state = f.off[k] ? 'off' : '';
      if (e.kind === 'mat') {
        const tip = ui.regTip(() => ui.matTip(e.id, `<div class="dim">Click: take to bags</div>`));
        return goodCell(e.id, e.qty, { tip, data: { s: i }, press: true, drag: true, state });
      }
      const tip = ui.regTip(() => ui.itemTip(e.item, `<div class="dim">Click: take to bags</div>`));
      return gearCell(e.item, { tip, data: { s: i }, press: true, drag: true, state });
    })
    .join('');
  // phones have no hover titles nor double-click: long-press renames (the touch layer turns it into a contextmenu)
  const renameHint = isTouchDevice() ? 'Long-press to rename' : 'Double-click or right-click to rename';
  const tabs = Array.from({ length: p.stashTabs }, (_, t) => `<button data-vt="${t}" class="${t === ui.vaultTab ? 'on' : ''}" title="${renameHint}">${escapeHtml(p.stashNames?.[t] || (NUMERALS[t] ?? String(t + 1)))}${f.hits ? ` <span class="k-n">${f.hits[t]}</span>` : ''}</button>`).join('');
  const cost = g.stashTabCost();
  const buy = cost !== null ? `<button id="vbuy" ${p.gold < cost ? 'disabled' : ''}>Open chamber ${NUMERALS[p.stashTabs]} — ${fmtGold(cost)}</button>` : '';
  const find = f.find ? { attr: 'vfind', value: view.find, label: 'Find…' } : undefined;
  const el = ui.stationShell(
    headHtml({ crest: '🔒', title: 'Vault', sub: `${used} / ${p.stash.length} slots used` }),
    `<p class="dim">"What's stored here stays here. Even when you don't." — ${keyHints('Click or drag items between your bags and the Vault.')} Town crafting stations draw on these shelves.</p>
     <div class="tabs2">${tabs}${buy}</div>
     ${f.choices.length || find ? filterHtml('vk', f.choices, view.pick, find) : ''}
     <div class="grid" id="vgrid">${cells}</div>
     <div class="row vault-acts"><button id="vmats">Store all materials</button><button id="vsort">Sort</button><button id="vren">Rename chamber</button><span class="dim fs-xs">Food stays in your bags.</span></div>`,
  );
  const rename = (t: number) => {
    const name = window.prompt(`Name ui chamber (max ${STASH_NAME_MAX} characters, empty = default):`, p.stashNames?.[t] ?? '');
    if (name !== null && g.renameStashTab(t, name)) ui.dirty.station = true;
  };
  el.querySelectorAll<HTMLElement>('[data-vt]').forEach((b) => {
    b.onclick = () => ((ui.vaultTab = +b.dataset.vt!), (view.held = !!view.find), ui.renderVault());
    b.ondblclick = () => rename(+b.dataset.vt!);
    b.oncontextmenu = (ev) => (ev.preventDefault(), rename(+b.dataset.vt!));
  });
  el.querySelectorAll<HTMLElement>('[data-vk]').forEach((b) => (b.onclick = () => ((view.pick = b.dataset.vk!), (view.find = ''), (view.held = false), ui.hideTip(), ui.renderVault())));
  el.querySelectorAll<HTMLInputElement>('[data-vfind]').forEach((box) => {
    box.oninput = () => ((view.find = box.value), (view.held = true), ui.renderVault());
    // (the page's own keys walk and open the chat; Escape still closes)
    box.onkeydown = (e) => e.key !== 'Escape' && e.stopPropagation();
  });
  ($('#vren', el) as HTMLElement).onclick = () => rename(ui.vaultTab);
  el.querySelectorAll<HTMLElement>('.cell[data-s]').forEach((c) => {
    c.onclick = () => (g.stashWithdraw(+c.dataset.s!), ui.hideTip());
    c.ondragstart = (ev) => (ui.hideTip(), ev.dataTransfer?.setData('text/hm-vault', c.dataset.s!));
  });
  const vg = $('#vgrid', el) as HTMLElement;
  bindCells(vg);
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
