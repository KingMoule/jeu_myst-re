// The Runestone Circle's window, dressed from the interface kit (docs/design/look2-ui.md): the pieces in the bags on one
// side, the chosen one and what can be worked on it on the other. Its css (panels/enchant.css) is layout only.
import './panels/enchant.css';
import { act } from '../game/ops';
import { escapeHtml } from '../core/util';
import { AFFIXES, BASE, MAT, RARITY_AFFIXES, RARITY_NAMES, SLOT_NAMES, type Item } from '../data/items';
import { MAX_LEVEL, levelProgress } from '../data/skills';
import type { Game } from '../game/game';
import { countMat } from '../game/inventory';
import { affixValue } from '../game/loot';
import { ENCHANT_OPS, MOTES, affixPool, ascendChance, canAfford, disenchantYield, opBlocked, opCost, opXp, type EnchantOp, type EnchantOpDef } from '../game/enchanting';
import { RNG } from '../core/rng';
import { gridBlock } from './cut/sheets';
import { bindCells, emptyHtml, gearCell, gearTipHead, goodCell, goodIcon, headHtml, needsHtml, rowHtml, sectHtml, tipHtml, wayHtml } from './kit/kit';
import type { UI } from './ui';

const fmtV = (v: number) => String(Math.round(v * 10) / 10);
const affLine = (stat: string, v: string) => (AFFIXES.find((d) => d.stat === stat)?.name ?? stat).replace('{v}', v);
const OP_SIGN: Record<EnchantOp, string> = { temper: '🔨', reforge: '🔁', inscribe: '✒️', ascend: '⬆️' };
const xpFig = (xp: number) => `${xp}<small> xp</small>`;

/** The Runestone Circle panel: pick an item from your bags, then disenchant it or work an enchantment. */
export class EnchantPanel {
  slot: number | null = null;
  affixIdx = 0;
  private uid: string | null = null;
  /** Destroying Epic+ gear takes a second click. */
  private armed = false;
  private last: { text: string; ok: boolean } | null = null;

  constructor(
    private ui: UI,
    private g: Game,
  ) {}

  /** Clicking an item in the bags while the circle is open selects it. */
  select(slot: number) {
    const e = this.g.p.inv[slot];
    if (!e || e.kind !== 'item') return;
    this.slot = slot;
    this.uid = e.item.uid;
    this.affixIdx = 0;
    this.armed = false;
    this.last = null;
    this.render();
  }

  /** The selected item, followed by uid so sorting the bags doesn't swap it. */
  private item(): Item | null {
    if (!this.uid) return null;
    const i = this.g.p.inv.findIndex((e) => e?.kind === 'item' && e.item.uid === this.uid);
    this.slot = i >= 0 ? i : null;
    const e = i >= 0 ? this.g.p.inv[i] : null;
    return e && e.kind === 'item' ? e.item : null;
  }

  private pieceHtml(it: Item): string {
    const b = BASE[it.base];
    const affixes = it.affixes
      .map((a, k) => {
        const def = AFFIXES.find((d) => d.stat === a.stat)!;
        const lo = affixValue(def, it.ilvl, it.rarity >= 4 ? 0.4 : 0) * (it.rarity === 5 ? 1.25 : 1);
        const hi = affixValue(def, it.ilvl, 1) * (it.rarity === 5 ? 1.25 : 1);
        const mark = a.stat === it.virtue ? ' <span class="virtue fs-xs">✦ virtue</span>' : a.stat === it.grain ? ' <span class="grain fs-xs">≋ grain</span>' : '';
        return `<label class="en-aff"><input type="radio" name="eaff" data-ea="${k}" ${k === this.affixIdx ? 'checked' : ''}/><span>${affLine(a.stat, fmtV(a.value))}${mark} <span class="dim fs-xs">(${fmtV(lo)}–${fmtV(hi)})</span></span></label>`;
      })
      .join('');
    const base = `${it.dmg ? `<div>${it.dmg} Damage${b.speed ? ` · ${b.speed}s` : ''}${b.range && b.range > 2 ? ` · range ${b.range}` : ''}</div>` : ''}${it.armor ? `<div>${it.armor} Armor</div>` : ''}${it.hp ? `<div>+${it.hp} Max Health</div>` : ''}`;
    return `<div class="en-piece card">${tipHtml({
      ...gearTipHead(it, `${SLOT_NAMES[b.slot]} · iLvl ${it.ilvl}${it.crafter ? ` · crafted by ${escapeHtml(it.crafter)}` : ''}`),
      parts: [base, affixes || '<span class="dim">No affixes.</span>'],
    })}</div>`;
  }

  private opHtml(o: EnchantOpDef, it: Item, lvl: number): string {
    const g = this.g;
    const ui = this.ui;
    const why = opBlocked(o.id, it, lvl);
    const cost = opCost(o.id, it);
    const locked = lvl < o.level;
    let extra = '';
    if (o.id === 'ascend' && !why) extra = `<b>${Math.round(ascendChance(it, lvl) * 100)}% chance</b> → ${RARITY_NAMES[it.rarity + 1]}`;
    if (o.id === 'inscribe' && !why) extra = `${affixPool(it).length - it.affixes.length} possible affixes · ${it.affixes.length}/${RARITY_AFFIXES[it.rarity][1]}`;
    if (o.id === 'temper' && !why) extra = 'selected affix';
    // (a level waited for is said by its tag, a mote short by its red chip: only the other reasons are written out)
    if (why && !locked) extra = `<span class="bad">${escapeHtml(why)}</span>`;
    const needs = needsHtml(cost.map((c) => ({ id: c.id, need: c.qty, have: g.craftHave(c.id), vault: g.craftHave(c.id) - countMat(g.p.inv, c.id), tip: ui.regTip(() => ui.matTip(c.id)) })));
    const short = cost.find((c) => g.craftHave(c.id) < c.qty);
    return rowHtml({
      pic: OP_SIGN[o.id],
      name: `${o.name} <span class="dim fs-xs">${o.desc}</span>`,
      small: `${needs}${extra ? `<div class="fs-xs">${extra}</div>` : ''}`,
      fig: xpFig(opXp(o.id, it)),
      why: locked ? `Lv ${o.level}` : !why && short ? `Need ${short.qty - g.craftHave(short.id)} ${escapeHtml(MAT[short.id].name)}` : undefined,
      acts: why || !canAfford((id) => g.craftHave(id), cost) ? '' : `<button data-eo="${o.id}">${o.name}</button>`,
      state: locked ? 'locked' : '',
    });
  }

  private disenchantHtml(it: Item): string {
    // expected disenchant outcome (deterministic preview from a throwaway RNG; real rolls vary)
    const dy = disenchantYield(new RNG(1), it);
    const dyText = Object.keys(dy.mats).map((id) => `${goodIcon(id)} ${MAT[id].name}`).join(', ');
    return rowHtml({
      pic: '💥',
      name: 'Disenchant <span class="dim fs-xs">Destroy the item for motes.</span>',
      small: `<div class="fs-xs">Yields ${dyText}</div>`,
      fig: xpFig(dy.xp),
      acts: `<button data-ed="1" class="${this.armed ? 'danger' : ''}">${this.armed ? 'Really?' : 'Disenchant'}</button>`,
    });
  }

  render() {
    const g = this.g;
    const ui = this.ui;
    const lvl = g.level('enchanting');
    const lp = levelProgress(g.p.xp.enchanting);
    const it = this.item();
    if (!it) this.uid = null;
    const motes = [...MOTES, 'rift_ember'].map((id) => goodCell(id, g.craftHave(id), { tip: ui.regTip(() => ui.matTip(id)) })).join('');
    const cells = g.p.inv
      .map((e, i) => {
        if (!e || e.kind !== 'item') return '';
        const tip = ui.regTip(() => ui.itemTip(e.item, '<div class="dim">Click: select</div>'));
        return gearCell(e.item, { press: true, tip, data: { es: i }, state: i === this.slot ? 'sel' : '' });
      })
      .join('');
    const choose = 'Choose an item from your bags, here or in the bag panel: disenchant it into motes, or spend motes to work on it. Equipped gear must be unequipped first.';
    const detail = it
      ? `${this.pieceHtml(it)}<div class="en-works">${this.disenchantHtml(it)}${sectHtml('Enchantments')}${ENCHANT_OPS.map((o) => this.opHtml(o, it, lvl)).join('')}</div>`
      : emptyHtml('✨', choose);
    const res = this.last ? `<div class="en-last${this.last.ok ? ' good' : ''}">${escapeHtml(this.last.text)}</div>` : '';
    // (the line of pieces slides on a phone: it stays where it was when the window is written anew)
    const at = document.querySelector('#station .en-pieces')?.scrollLeft ?? 0;
    const el = ui.stationShell(
      headHtml({ crest: '✨', title: 'Runestone Circle', sub: `Enchanting ${lvl}`, pct: lp.pct, way: lvl < MAX_LEVEL ? wayHtml(lp.cur, lp.need, lvl + 1) : undefined }),
      `<div class="en-motes">${motes}</div>
      ${cells ? `<div class="en"><div class="en-pieces">${cells}</div><div class="en-side">${res}${detail}</div></div>` : `${res}${emptyHtml('✨', 'No gear in bags.', `<p class="dim fs-xs">${choose}</p>`)}`}
      <p class="dim fs-xs">Motes come from disenchanting gear, or from other adventurers at the Trading Post.</p>`,
    );

    const line = el.querySelector<HTMLElement>('.en-pieces');
    if (line) {
      line.scrollLeft = at;
      const sel = line.querySelector<HTMLElement>('.cell.sel');
      const left = sel ? sel.offsetLeft - line.offsetLeft : 0;
      if (sel && (left < line.scrollLeft || left + sel.offsetWidth > line.scrollLeft + line.clientWidth)) line.scrollLeft = left;
      bindCells(line);
      gridBlock(line);
    }
    el.querySelectorAll<HTMLElement>('[data-es]').forEach((c) => (c.onclick = () => (this.select(+c.dataset.es!), ui.hideTip())));
    el.querySelectorAll<HTMLInputElement>('[data-ea]').forEach((r) => (r.onchange = () => (this.affixIdx = +r.dataset.ea!)));
    el.querySelectorAll<HTMLElement>('[data-eo]').forEach(
      (b) =>
        (b.onclick = () => {
          if (this.slot == null) return;
          const r = act(g, 'playerEnchant', this.slot, b.dataset.eo as EnchantOp, this.affixIdx);
          if (r) this.last = r;
          this.render();
        }),
    );
    const d = el.querySelector<HTMLElement>('[data-ed]');
    if (d)
      d.onclick = () => {
        const cur = this.item();
        if (this.slot == null || !cur) return;
        if (cur.rarity >= 3 && !this.armed) return ((this.armed = true), this.render());
        const name = cur.name;
        if (act(g, 'playerDisenchant', this.slot)) this.last = { ok: true, text: `${name} crumbled into motes.` };
        this.slot = null;
        this.uid = null;
        this.armed = false;
        ui.hideTip();
        this.render();
      };
  }
}
