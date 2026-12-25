// The bags: what is shown (`bagsFilter`, `thingRow`: plain data and html, tested), the window, then its two dialogs.
// Its css (bags.css) is layout only; the look is the kit's (docs/design/look2-ui.md).
import './bags.css';
import { act } from '../../game/ops';
import { escapeHtml, fmtGold } from '../../core/util';
import { MAT, type InvEntry } from '../../data/items';
import { noteStore } from '../deeds';
import { isCurio } from '../../data/lore';
import { collectorPrice, nearCollector, shelfBlock } from '../../game/lore';
import { itemValue, vendorPrice } from '../../game/loot';
import { bagSize } from '../../game/inventory';
import { LISTING_TAX } from '../../game/market';
import { itemColor } from '../../game/sets';
import { nearCroft, storeRoom } from '../../game/homestead';
import { holdChoices, holdOff } from '../kit/holdings';
import { bindCells, type Choice, emptyCell, filterHtml, findHtml, gearCell, goodCell, keepFocus, rowHtml, sectHtml, winHead } from '../kit/kit';
import { $ } from './shared';
import type { UI } from '../ui';
import { signs } from '../kit/signs';
import { stationWaits } from '../cut/safe';
import { dress, gridBlock } from '../cut/sheets';
import { bags } from '../cut/sheets/bags';

// ---- what is shown
/** The choices show from this many full slots, the search box from that many. */
const CHOICES_AT = 16;
const FIND_AT = 24;

export interface BagsFilter {
  /** Empty: no line of choices. */
  choices: Choice[];
  find: boolean;
  /** The choice and the words that stand: what has gone from the window is forgotten. */
  pick: string;
  typed: string;
  /** Slot by slot: is it dimmed? (the cells never move) */
  off: boolean[];
}
/** `box`: the search box is up whatever the count (the Vault's, while it holds a word). */
export function bagsFilter(inv: readonly (InvEntry | null)[], pick: string, typed: string, box = false): BagsFilter {
  const full = inv.filter(Boolean).length;
  const choices = full >= CHOICES_AT ? holdChoices(inv) : [];
  const find = box || full >= FIND_AT;
  const on = choices.some((c) => c.id === pick) ? pick : '';
  const words = find ? typed : '';
  return { choices, find, pick: on, typed: words, off: inv.map((e) => !!e && holdOff(e, on, words)) };
}
/** The thing a dialog is about, as a row: its cell (with its count) and its name in its rarity's colour. */
export function thingRow(e: InvEntry): string {
  const pic = e.kind === 'item' ? gearCell(e.item) : goodCell(e.id, e.qty);
  const name = e.kind === 'item' ? `<span style="color:${itemColor(e.item)}">${escapeHtml(e.item.name)}</span>` : escapeHtml(MAT[e.id].name);
  return rowHtml({ pic, name, state: 'bg-thing' });
}

/** What the grid is narrowed to. */
const view = { pick: '', find: '' };
/** How far the grid is scrolled, kept as it moves: read from the page, it would lay out the bags about to be written anew. */
let scrolled = 0;

// ---- the window
export function renderInv(ui: UI) {
  ui.dirty.inv = false;
  const g = ui.g;
  const el = $('#inv');
  const f = bagsFilter(g.p.inv, view.pick, view.find);
  view.pick = f.pick;
  view.find = f.typed;
  const cells = g.p.inv
    .map((e, i) => {
      if (!e) return emptyCell({ i });
      const state = f.off[i] ? 'off' : '';
      if (e.kind === 'mat') {
        const tip = ui.regTip(() => ui.matTip(e.id, `<div class="dim">${MAT[e.id].buff ? 'Click: drink · ' : MAT[e.id].edge ? 'Click: hone your weapon · ' : MAT[e.id].mend ? 'Click: mend your worn gear · ' : MAT[e.id].heal ? (e.id.startsWith('pot_') ? 'Click: drink · ' : 'Click: eat · ') : ''}Right-click: options</div>`));
        return goodCell(e.id, e.qty, { tip, data: { i }, press: true, drag: true, state });
      }
      const tip = ui.regTip(() => ui.itemTip(e.item, `<div class="dim">${g.level('combat') < g.equipReq(e.item) ? '' : 'Click: equip · '}Right-click: options</div>`));
      return gearCell(e.item, { tip, data: { i }, press: true, drag: true, state });
    });
  // (the pouch's goods stand behind the last bag slot)
  const size = bagSize(g.p.inv);
  const pouch = cells.length > size ? `<div class="bg-pouch">${sectHtml('Pouch', cells.length - size)}</div>${cells.slice(size).join('')}` : '';
  const find = f.find ? { attr: 'bfind', value: view.find, label: 'Find…' } : undefined;
  // (the filters fill their line: the box stands at the foot, where there is room)
  keepFocus(el, () => {
    el.innerHTML = signs(`${winHead({ crest: '🎒', title: 'Bags', sub: `<b>${g.freeSlots()}</b>free` })}
    ${f.choices.length ? filterHtml('bk', f.choices, view.pick) : ''}
    <div class="cut-scroll"><div class="grid" id="bgrid">${cells.slice(0, size).join('')}${pouch}</div></div>
    <div class="row bg-foot"><span class="gold">${fmtGold(Math.floor(g.p.gold)).replace(/ ?g(old)?$/, "")} <small>gold</small></span><span class="spacer"></span>${find ? findHtml(find) : ''}<button id="sortinv">Sort</button></div>`);
    bindCells($('#bgrid', el));
  });
  dress(el, bags);
  gridBlock($('#bgrid', el));
  const area = $('.cut-scroll', el);
  if (scrolled) area.scrollTop = scrolled;
  area.onscroll = () => (scrolled = area.scrollTop);

  // ---- what its buttons do
  ($('[data-close]', el) as HTMLElement).onclick = () => ui.toggle('inv', false);
  el.querySelectorAll<HTMLElement>('[data-bk]').forEach((b) => (b.onclick = () => ((view.pick = b.dataset.bk!), (view.find = ''), ui.hideTip(), ui.renderInv())));
  el.querySelectorAll<HTMLInputElement>('[data-bfind]').forEach((box) => {
    box.oninput = () => ((view.find = box.value), ui.renderInv());
    // (the page's own keys walk and open the chat; Escape still closes)
    box.onkeydown = (e) => { if (e.key !== 'Escape') e.stopPropagation(); };
  });
  ($('#sortinv', el) as HTMLElement).onclick = () => {
    act(g, 'sortBags');
    ui.dirty.inv = true;
  };
  /** The window the bags answer to: none while it waits unseen, or a click would store or sell with nothing on screen to say so. */
  const counter = () => (stationWaits(ui.root?.dataset?.on ?? '', ui.root?.hasAttribute?.('data-roomy') ?? false) ? null : ui.stationKind);
  const bg = $('#bgrid', el) as HTMLElement;
  bg.ondragover = (ev) => counter() === 'vault' && ev.dataTransfer?.types.includes('text/hm-vault') && ev.preventDefault();
  bg.ondrop = (ev) => {
    const s = ev.dataTransfer?.getData('text/hm-vault');
    if (!s || counter() !== 'vault') return;
    ev.preventDefault();
    g.stashWithdraw(+s);
  };
  el.querySelectorAll<HTMLElement>('.cell[data-i]').forEach((c) => {
    const i = +c.dataset.i!;
    c.ondragstart = (ev) => {
      if (counter() !== 'vault' || !g.p.inv[i]) return ev.preventDefault();
      ui.hideTip();
      ev.dataTransfer?.setData('text/hm-bag', String(i));
    };
    c.onclick = (ev) => {
      const e = g.p.inv[i];
      if (!e) return;
      if (ev.shiftKey && counter() === 'vendor') return g.sellToVendor(i);
      // at a counter a click asks what to do with it (sell it, first of all); a log used to do nothing, and food was eaten
      if (counter() === 'vendor' || counter() === 'market') return c.oncontextmenu!(ev);
      if (counter() === 'vault') return (noteStore(g, i), g.stashDeposit(i), ui.hideTip());
      if (counter() === 'homestead' && e.kind === 'mat' && isCurio(e.id) && !shelfBlock(g, e.id)) return (act(g, 'setOnShelf', e.id), ui.hideTip());
      if (counter() === 'homestead' && e.kind === 'mat' && storeRoom(g, e.id) > 0) return (act(g, 'storeMat', e.id), ui.hideTip());
      if (counter() === 'runestone' && e.kind === 'item') return (ui.enchant.select(i), ui.hideTip());
      if (e.kind === 'item') g.equip(i);
      else if (MAT[e.id].heal || MAT[e.id].buff || MAT[e.id].edge || MAT[e.id].mend) g.useConsumable(i);
      ui.hideTip();
    };
    c.oncontextmenu = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      ui.hideTip();
      const e = g.p.inv[i];
      if (!e) return;
      const opts: [string, () => void][] = [];
      if (e.kind === 'item') opts.push(['Equip', () => g.equip(i)]);
      if (e.kind === 'mat' && MAT[e.id].heal) opts.push(['Eat', () => g.eat(i)]);
      if (e.kind === 'mat' && MAT[e.id].buff) opts.push([MAT[e.id].verb ?? 'Drink', () => g.drink(i)]);
      if (e.kind === 'mat' && MAT[e.id].edge) opts.push(['Hone weapon', () => g.useConsumable(i)]);
      if (e.kind === 'mat' && MAT[e.id].mend) opts.push(['Mend gear', () => g.useConsumable(i)]);
      // (the shop stands within reach of the Vault: its own business comes first)
      if (g.nearStation('vendor', 3.5)) {
        if (e.kind === 'item') opts.push([`Sell to vendor (${vendorPrice(e.item)}g)`, () => g.sellToVendor(i)]);
        else {
          opts.push([`Sell stack to vendor (${g.matVendorPrice(e.id) * e.qty}g)`, () => g.sellToVendor(i)]);
          opts.push([`Sell all to vendor`, () => g.sellToVendor(i, true)]);
        }
      }
      if (g.nearStation('vault', 4.5)) opts.push(['Store in Vault', () => (noteStore(g, i), g.stashDeposit(i))]);
      if (e.kind === 'mat' && isCurio(e.id) && nearCroft(g) && !shelfBlock(g, e.id)) opts.push(['Set on the curio shelf', () => act(g, 'setOnShelf', e.id)]);
      if (e.kind === 'mat' && nearCroft(g) && storeRoom(g, e.id) > 0) opts.push(['Store in storehouse', () => act(g, 'storeMat', e.id)]);
      if (e.kind === 'mat' && isCurio(e.id) && nearCollector(g)) opts.push([`Sell to the collector (${collectorPrice(e.id)}g)`, () => act(g, 'sellToCollector', e.id, 1)]);
      if (g.nearStation('market', 4)) {
        if (e.kind === 'item') opts.push(['List on Trading Post…', () => ui.listDialog(i)]);
        else
          opts.push([
            'Sell on Trading Post…',
            () => {
              ui.mk.tab = 'commodities';
              ui.pickGood(e.id);
              ui.dirty.station = true;
            },
          ]);
      }
      opts.push(...ui.lookLine(e.kind === 'mat' ? { mat: e.id } : { gear: e.item.base }));
      opts.push(['Destroy', () => ui.confirmDestroy(i)]);
      // (a click made with the keyboard has no place of its own: the item's)
      const at = c.getBoundingClientRect();
      ui.ctxMenu(ev.clientX || at.left + at.width / 2, ev.clientY || at.top + at.height / 2, opts);
    };
  });
}

export function confirmDestroy(ui: UI, i: number) {
  const e = ui.g.p.inv[i];
  if (!e) return;
  ui.modal(`${winHead({ title: 'Destroy?' })}${thingRow(e)}<p>It will be gone <b class="bad">for good</b>.</p><div class="row"><span class="spacer"></span><button data-no class="primary">Keep it</button><button data-yes>Destroy</button></div>`, (m, close) => {
    ($('[data-no]', m) as HTMLElement).onclick = close;
    ($('[data-yes]', m) as HTMLElement).onclick = () => {
      act(ui.g, 'destroySlot', i);
      close();
    };
  }, undefined, 'destroy');
}

export function listDialog(ui: UI, i: number) {
  const e = ui.g.p.inv[i];
  if (!e || e.kind !== 'item') return;
  const it = e.item;
  const similar = ui.g.s.market.listings.filter((l) => l.item.base === it.base && l.item.rarity === it.rarity && Math.abs(l.item.ilvl - it.ilvl) <= 5).map((l) => l.price);
  const sug = similar.length ? Math.round(similar.sort((a, b) => a - b)[Math.floor(similar.length / 2)]) : itemValue(it);
  ui.modal(
    `${winHead({ title: 'List for sale' })}${thingRow(e)}
    <p class="dim">Similar listings: ${similar.length ? `${similar.length}, median ${fmtGold(sug)}` : 'none'} · Estimated value ${fmtGold(itemValue(it))}<br>A ${Math.round(LISTING_TAX * 100)}% fee is taken when it sells.</p>
    <div class="row">Price <input type="number" id="lp" value="${sug}" min="1"><span class="spacer"></span><button data-no>Cancel</button><button class="primary" data-yes>List</button></div>`,
    (m, close) => {
      ($('[data-no]', m) as HTMLElement).onclick = close;
      ($('[data-yes]', m) as HTMLElement).onclick = () => {
        const raw = +($('#lp', m) as HTMLInputElement).value;
        if (!Number.isFinite(raw) || raw <= 0) return ui.toast('Enter a valid price', 'var(--bad)');
        const price = Math.max(1, Math.round(raw));
        if (ui.g.p.inv[i] !== e) return close();
        act(ui.g, 'listGear', i, price);
        ui.toast(`Listed for ${fmtGold(price)}`);
        close();
      };
    },
    undefined,
    'list',
  );
}
