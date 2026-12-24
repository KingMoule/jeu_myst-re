import { act } from '../game/ops';
import { escapeHtml } from '../core/util';
import { AFFIXES, BASE, MAT, RARITY_AFFIXES, RARITY_COLORS, RARITY_NAMES, type Item } from '../data/items';
import { levelProgress } from '../data/skills';
import type { Game } from '../game/game';
import { affixValue } from '../game/loot';
import { ENCHANT_OPS, MOTES, affixPool, ascendChance, canAfford, disenchantYield, opBlocked, opCost, opXp, type EnchantOp } from '../game/enchanting';
import { RNG } from '../core/rng';
import type { UI } from './ui';
import { bindCircle, circleHtml } from './circle';

const fmtV = (v: number) => String(Math.round(v * 10) / 10);
const affLine = (stat: string, v: string) => (AFFIXES.find((d) => d.stat === stat)?.name ?? stat).replace('{v}', v);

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

  render() {
    const g = this.g;
    const ui = this.ui;
    const lvl = g.level('enchanting');
    const lp = levelProgress(g.p.xp.enchanting);
    const it = this.item();
    if (!it) this.uid = null;
    const motes = MOTES.map((id) => `<span style="color:${MAT[id].color}">${MAT[id].icon} ${g.craftHave(id)}</span>`).join(' · ') + ` · <span style="color:${MAT.rift_ember.color}">${MAT.rift_ember.icon} ${g.craftHave('rift_ember')}</span>`;
    const cells = g.p.inv
      .map((e, i) => {
        if (!e || e.kind !== 'item') return '';
        const tip = ui.regTip(() => ui.itemTip(e.item, '<div class="dim" style="margin-top:4px">Click: select</div>'));
        const sel = i === this.slot ? 'outline:2px solid #c9a8ff;' : '';
        return `<div class="cell r${e.item.rarity}" data-es="${i}" data-tip="${tip}" style="${sel}">${BASE[e.item.base].icon}<span class="tier">${e.item.ilvl}</span></div>`;
      })
      .join('');
    let detail = `<p class="dim">Choose an item from your bags (here or in the bag panel). Equipped gear must be unequipped first.</p>`;
    if (it) {
      const aff = it.affixes
        .map((a, k) => {
          const def = AFFIXES.find((d) => d.stat === a.stat)!;
          const lo = affixValue(def, it.ilvl, it.rarity >= 4 ? 0.4 : 0) * (it.rarity === 5 ? 1.25 : 1);
          const hi = affixValue(def, it.ilvl, 1) * (it.rarity === 5 ? 1.25 : 1);
          return `<label class="row" style="gap:6px;cursor:pointer"><input type="radio" name="eaff" data-ea="${k}" ${k === this.affixIdx ? 'checked' : ''}/> <span class="aff">${affLine(a.stat, fmtV(a.value))}</span> <span class="dim fs-xs">(${fmtV(lo)}–${fmtV(hi)})</span></label>`;
        })
        .join('');
      // expected disenchant outcome (deterministic preview from a throwaway RNG; real rolls vary)
      const dy = disenchantYield(new RNG(1), it);
      const dyText = Object.keys(dy.mats).map((id) => `${MAT[id].icon} ${MAT[id].name}`).join(', ');
      const ops = ENCHANT_OPS.map((o) => {
        const why = opBlocked(o.id, it, lvl);
        const cost = opCost(o.id, it);
        const afford = canAfford((id) => g.craftHave(id), cost);
        const costTxt = cost.map((c) => `<span class="${g.craftHave(c.id) >= c.qty ? '' : 'bad'}">${c.qty}× ${MAT[c.id].name}</span>`).join(', ');
        let extra = '';
        if (o.id === 'ascend' && !why) extra = ` · <span class="gold">${Math.round(ascendChance(it, lvl) * 100)}% chance</span> → ${RARITY_NAMES[it.rarity + 1]}`;
        if (o.id === 'inscribe' && !why) extra = ` · ${affixPool(it).length - it.affixes.length} possible affixes · ${it.affixes.length}/${RARITY_AFFIXES[it.rarity][1]}`;
        if (o.id === 'temper' && !why) extra = ` · selected affix`;
        return `<div class="recipe ${why && lvl < o.level ? 'locked' : ''}"><div style="flex:1"><div>${o.name} <span class="dim fs-xs">${o.desc}</span></div>
          <div class="fs-xs">${costTxt}${extra}${why ? ` · <span class="bad">${escapeHtml(why)}</span>` : ''}</div></div>
          <span class="dim" style="width:60px;text-align:right">${lvl < o.level ? `Lv ${o.level}` : `${opXp(o.id, it)} xp`}</span>
          <button data-eo="${o.id}" ${why || !afford ? 'disabled' : ''}>${o.name}</button></div>`;
      }).join('');
      detail = `<div class="nm" style="color:${RARITY_COLORS[it.rarity]};font-weight:bold">${escapeHtml(it.name)}</div>
        <div class="dim fs-xs">${RARITY_NAMES[it.rarity]} · iLvl ${it.ilvl}${it.crafter ? ` · crafted by ${escapeHtml(it.crafter)}` : ''}</div>
        <div style="margin:4px 0">${aff || '<span class="dim">No affixes.</span>'}</div>
        ${ops}
        <div class="recipe"><div style="flex:1"><div>Disenchant <span class="dim fs-xs">Destroy the item for motes.</span></div><div class="fs-xs">Yields ${dyText}</div></div>
          <span class="dim" style="width:60px;text-align:right">${dy.xp} xp</span><button data-ed="1" class="${this.armed ? 'danger' : ''}">${this.armed ? 'Really?' : 'Disenchant'}</button></div>`;
    }
    const res = this.last ? `<div style="margin:4px 0;color:${this.last.ok ? '#c9a8ff' : '#cccccc'}">${escapeHtml(this.last.text)}</div>` : '';
    const el = document.querySelector<HTMLElement>('#station')!;
    ui.keepScroll(el, 'runestone', () => {
      el.innerHTML = `<h2 class="title">Runestone Circle <span class="sub">Enchanting ${lvl} · ${Math.floor(lp.pct * 100)}%</span><button class="x" data-close>✕</button></h2>
      <div class="body">${ui.introSubHtml('runestone')}<div class="row fs-sm" style="margin-bottom:6px">${motes}</div>
      <div class="row" style="align-items:flex-start;gap:12px"><div class="grid" style="grid-template-columns:repeat(5,38px);flex:none">${cells || '<span class="dim">No gear in bags.</span>'}</div>
      <div style="flex:1">${res}${detail}</div></div>
      ${circleHtml(g, lvl)}
      <p class="dim fs-xs">Motes come from disenchanting gear, or from other adventurers at the Trading Post.</p></div>`;
    });
    (el.querySelector('[data-close]') as HTMLElement).onclick = () => ui.openStation(null);
    bindCircle(el, g, () => this.render());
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
