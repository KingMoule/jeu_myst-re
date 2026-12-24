import { act } from '../../game/ops';
import { escapeHtml, fmtGold } from '../../core/util';
import { MAT } from '../../data/items';
import { noteStore } from '../deeds';
import { isCurio } from '../../data/lore';
import { collectorPrice, nearCollector, shelfBlock } from '../../game/lore';
import { itemValue, vendorPrice } from '../../game/loot';
import { LISTING_TAX } from '../../game/market';
import { itemColor } from '../../game/sets';
import { nearCroft, storeRoom } from '../../game/homestead';
import { articleOf } from '../../game/wiki';
import { bindCells, emptyCell, gearCell, goodCell, headHtml, keepFocus } from '../kit/kit';
import { $ } from './shared';
import type { UI } from '../ui';

export function renderInv(ui: UI) {
  ui.dirty.inv = false;
  const g = ui.g;
  const el = $('#inv');
  const cells = g.p.inv
    .map((e, i) => {
      if (!e) return emptyCell({ i });
      if (e.kind === 'mat') {
        const tip = ui.regTip(() => ui.matTip(e.id, `<div class="dim" style="margin-top:4px">${MAT[e.id].buff ? 'Click: drink · ' : MAT[e.id].edge ? 'Click: hone your weapon · ' : MAT[e.id].mend ? 'Click: mend your worn gear · ' : MAT[e.id].heal ? (e.id.startsWith('pot_') ? 'Click: drink · ' : 'Click: eat · ') : ''}Right-click: options</div>`));
        return goodCell(e.id, e.qty, { tip, data: { i }, press: true, drag: true });
      }
      const tip = ui.regTip(() => ui.itemTip(e.item, `<div class="dim" style="margin-top:4px">Click: equip · Right-click: options</div>`));
      return gearCell(e.item, { tip, data: { i }, press: true, drag: true });
    })
    .join('');
  keepFocus(el, () => {
    el.innerHTML = `<h2 class="title">${headHtml({ crest: '🎒', title: 'Bags', sub: `${g.freeSlots()} free` })}<button class="x" data-close>✕</button></h2>
    <div class="grid" id="bgrid">${cells}</div>
    <div class="row" style="margin-top:8px"><span class="gold">💰 ${fmtGold(Math.floor(g.p.gold))}</span><span class="spacer"></span><button id="sortinv">Sort</button></div>`;
    bindCells($('#bgrid', el));
  });
  ($('[data-close]', el) as HTMLElement).onclick = () => ui.toggle('inv', false);
  ($('#sortinv', el) as HTMLElement).onclick = () => {
    act(g, 'sortBags');
    ui.dirty.inv = true;
  };
  const bg = $('#bgrid', el) as HTMLElement;
  bg.ondragover = (ev) => ui.stationKind === 'vault' && ev.dataTransfer?.types.includes('text/hm-vault') && ev.preventDefault();
  bg.ondrop = (ev) => {
    const s = ev.dataTransfer?.getData('text/hm-vault');
    if (!s || ui.stationKind !== 'vault') return;
    ev.preventDefault();
    g.stashWithdraw(+s);
  };
  el.querySelectorAll<HTMLElement>('.cell[data-i]').forEach((c) => {
    const i = +c.dataset.i!;
    c.ondragstart = (ev) => {
      if (ui.stationKind !== 'vault' || !g.p.inv[i]) return ev.preventDefault();
      ui.hideTip();
      ev.dataTransfer?.setData('text/hm-bag', String(i));
    };
    c.onclick = (ev) => {
      const e = g.p.inv[i];
      if (!e) return;
      if (ev.shiftKey && ui.stationKind === 'vendor') return g.sellToVendor(i);
      // at a counter a click asks what to do with it (sell it, first of all); a log used to do nothing, and food was eaten
      if (ui.stationKind === 'vendor' || ui.stationKind === 'market') return c.oncontextmenu!(ev);
      if (ui.stationKind === 'vault') return (noteStore(g, i), g.stashDeposit(i), ui.hideTip());
      if (ui.stationKind === 'homestead' && e.kind === 'mat' && isCurio(e.id) && !shelfBlock(g, e.id)) return (act(g, 'setOnShelf', e.id), ui.hideTip());
      if (ui.stationKind === 'homestead' && e.kind === 'mat' && storeRoom(g, e.id) > 0) return (act(g, 'storeMat', e.id), ui.hideTip());
      if (ui.stationKind === 'runestone' && e.kind === 'item') return (ui.enchant.select(i), ui.hideTip());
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
      if (e.kind === 'mat' && MAT[e.id].buff) opts.push(['Drink', () => g.drink(i)]);
      if (e.kind === 'mat' && MAT[e.id].edge) opts.push(['Hone weapon', () => g.useConsumable(i)]);
      if (e.kind === 'mat' && MAT[e.id].mend) opts.push(['Mend gear', () => g.useConsumable(i)]);
      if (g.nearStation('vault', 4.5)) opts.push(['Store in Vault', () => (noteStore(g, i), g.stashDeposit(i))]);
      if (e.kind === 'mat' && isCurio(e.id) && nearCroft(g) && !shelfBlock(g, e.id)) opts.push(['Set on the curio shelf', () => act(g, 'setOnShelf', e.id)]);
      if (e.kind === 'mat' && nearCroft(g) && storeRoom(g, e.id) > 0) opts.push(['Store in storehouse', () => act(g, 'storeMat', e.id)]);
      if (e.kind === 'mat' && isCurio(e.id) && nearCollector(g)) opts.push([`Sell to the collector (${collectorPrice(e.id)}g)`, () => act(g, 'sellToCollector', e.id, 1)]);
      if (g.nearStation('vendor', 3.5)) {
        if (e.kind === 'item') opts.push([`Sell to vendor (${vendorPrice(e.item)}g)`, () => g.sellToVendor(i)]);
        else {
          opts.push([`Sell stack to vendor (${g.matVendorPrice(e.id) * e.qty}g)`, () => g.sellToVendor(i)]);
          opts.push([`Sell all to vendor`, () => g.sellToVendor(i, true)]);
        }
      }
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
      const page = e.kind === 'mat' ? articleOf(g, { mat: e.id }) : null;
      if (page) opts.push(['Read about it', () => ui.readAbout(page)]);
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
  const name = e.kind === 'item' ? e.item.name : `${e.qty}x ${MAT[e.id].name}`;
  ui.modal(`<h2 class="title">Destroy?</h2><p>Permanently destroy <b>${escapeHtml(name)}</b>?</p><div class="row"><span class="spacer"></span><button data-no>Cancel</button><button class="danger" data-yes>Destroy</button></div>`, (m, close) => {
    ($('[data-no]', m) as HTMLElement).onclick = close;
    ($('[data-yes]', m) as HTMLElement).onclick = () => {
      act(ui.g, 'destroySlot', i);
      close();
    };
  });
}

export function listDialog(ui: UI, i: number) {
  const e = ui.g.p.inv[i];
  if (!e || e.kind !== 'item') return;
  const it = e.item;
  const similar = ui.g.s.market.listings.filter((l) => l.item.base === it.base && l.item.rarity === it.rarity && Math.abs(l.item.ilvl - it.ilvl) <= 5).map((l) => l.price);
  const sug = similar.length ? Math.round(similar.sort((a, b) => a - b)[Math.floor(similar.length / 2)]) : itemValue(it);
  ui.modal(
    `<h2 class="title">List on the Trading Post</h2><p style="color:${itemColor(it)}">${escapeHtml(it.name)}</p>
    <p class="dim">Similar listings: ${similar.length ? `${similar.length}, median ${fmtGold(sug)}` : 'none'} · Estimated value ${fmtGold(itemValue(it))}<br>A ${Math.round(LISTING_TAX * 100)}% fee is taken when it sells.</p>
    <div class="row">Price <input type="number" id="lp" value="${sug}" min="1" style="width:120px"><span class="spacer"></span><button data-no>Cancel</button><button class="primary" data-yes>List</button></div>`,
    (m, close) => {
      ($('[data-no]', m) as HTMLElement).onclick = close;
      ($('[data-yes]', m) as HTMLElement).onclick = () => {
        const raw = +($('#lp', m) as HTMLInputElement).value;
        if (!Number.isFinite(raw) || raw <= 0) return ui.toast('Enter a valid price', '#ff8080');
        const price = Math.max(1, Math.round(raw));
        if (ui.g.p.inv[i] !== e) return close();
        act(ui.g, 'listGear', i, price);
        ui.toast(`Listed for ${fmtGold(price)}`);
        close();
      };
    },
  );
}
