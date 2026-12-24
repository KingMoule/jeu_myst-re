import { escapeHtml, fmtDuration, fmtGold } from '../../core/util';
import { BASE, BUFF_LABELS, MAT, SLOT_NAMES, type Item } from '../../data/items';
import { SKILL_BY_ID } from '../../data/skills';
import { sourcesLine } from '../beastlore';
import { sourcesOf } from '../../game/beastlore';
import { LORE_BY_CURIO, LORE_COLOR } from '../../data/lore';
import { collectorPrice, curioSkill } from '../../game/lore';
import { matIcon } from '../maticon';
import { compareGear, deltaParts, pickCompareTarget } from '../tooltipcompare';
import { isTouchDevice } from '../touch';
import { itemPower, itemValue } from '../../game/loot';
import { durability, isBroken, maxDurability } from '../../game/repair';
import { avgPrice } from '../../game/market';
import { itemColor, itemRarityName, setLore, setTip, uniqueTip } from '../../game/sets';
import { affixText, keyHints } from './shared';
import type { UI } from '../ui';

export function itemTip(ui: UI, it: Item, extra = ''): string {
  const b = BASE[it.base];
  const pick = pickCompareTarget(it, [ui.g.p.equip[b.slot]]);
  const req = ui.g.equipReq(it);
  const pw = itemPower(it);
  const rc = itemColor(it);
  return `<div class="nm" style="color:${rc}">${escapeHtml(it.name)}</div>
    <div class="tip-sub"><span class="tip-rar" style="color:${rc};border-color:${rc}">${itemRarityName(it)}</span> ${SLOT_NAMES[b.slot]}${b.weapon ? ' · ' + b.weapon : ''} · iLvl ${it.ilvl}</div><hr>
    ${it.dmg ? `<div class="base">${it.dmg} Damage${b.speed ? ` · ${b.speed}s` : ''}${b.range && b.range > 2 ? ` · range ${b.range}` : ''}</div>` : ''}
    ${it.armor ? `<div class="base">${it.armor} Armor</div>` : ''}
    ${it.hp ? `<div class="base">+${it.hp} Max Health</div>` : ''}
    ${it.affixes.map((a) => `<div class="aff">${affixText(a.stat, a.value)}${a.stat === it.virtue ? ' <span class="virtue">✦ virtue</span>' : a.stat === it.grain ? ' <span class="grain">≋ grain</span>' : ''}</div>`).join('')}
    ${isBroken(it) ? '<div class="bad">Broken — gives no stats until repaired</div>' : ''}
    ${specialTip(ui, it)}
    <hr><div class="${ui.g.level('combat') >= req ? 'dim' : 'bad'}">Requires Combat ${req}</div>
    <div class="${isBroken(it) ? 'bad' : durability(it) / maxDurability(it) < 0.25 ? 'bad' : 'dim'}">Durability ${Math.ceil(durability(it))}/${maxDurability(it)}</div>
    <div class="dim">Power ${pw} · Est. value ${fmtGold(itemValue(it))}</div>
    ${it.crafter ? `<div class="dim">Crafted by ${escapeHtml(it.crafter)}</div>` : ''}
    ${pick.isEquipped ? '<div class="dim">Equipped</div>' : compareTip(ui, it, pick.target, pick.why)}${extra ? `<div class="tip-keys">${keyHints(extra)}</div>` : ''}`;
}

/**
 * "vs equipped" block: one-line verdict, then the per-stat gains (green +) and losses (red −) in an aligned
 * value | stat grid. Compact by default; holding Shift (or any touch screen) shows every change and the power swap.
 */
export function compareTip(ui: UI, it: Item, eq: Item | undefined, why = ''): string {
  const c = compareGear(it, eq);
  const cls = c.verdict === 'upgrade' ? 'good' : c.verdict === 'downgrade' ? 'bad' : 'dim';
  const mark = c.verdict === 'upgrade' ? '▲' : c.verdict === 'downgrade' ? '▼' : '◆';
  const who = eq ? `<span style="color:${itemColor(eq)}">${escapeHtml(eq.name)}</span>` : `<span class="dim">nothing equipped</span>`;
  const touch = isTouchDevice();
  const full = ui.tipShift || touch;
  const max = full ? Infinity : 4;
  const rows = c.deltas
    .slice(0, max)
    .map((d) => {
      const p = deltaParts(d.stat, d.delta);
      const c = d.delta > 0 ? 'good' : 'bad';
      return `<span class="${c}">${d.delta > 0 ? '▲' : '▼'}</span><span class="cv ${c}">${p.value}</span><span class="cl">${escapeHtml(p.label)}</span>`;
    })
    .join('');
  const hidden = c.deltas.length - Math.min(c.deltas.length, max);
  const pw = full && eq ? `<div class="dim">Power ${Math.round(itemPower(eq))} → ${Math.round(itemPower(it))}</div>` : '';
  const hint = touch ? '' : full ? '<div class="tip-hint">Shift held · tooltip pinned</div>' : `<div class="tip-hint">${hidden ? `…${hidden} more · ` : ''}Hold Shift: full comparison</div>`;
  const tag = why ? ` <span class="dim">(${why})</span>` : '';
  return `<div class="tip-cmp${full ? ' full' : ''}"><div class="dim">vs ${who}${tag}</div><div class="${cls}"><b>${mark} ${escapeHtml(c.summary)}</b></div>${rows ? `<div class="tip-deltas">${rows}</div>` : ''}${pw}${hint}</div>`;
}

/** Unique power + lore, or set pieces and bonuses. */
export function specialTip(ui: UI, it: Item): string {
  const u = uniqueTip(it);
  if (u) return `<div class="good" style="color:#f5d76e">✦ ${escapeHtml(u.power)}</div><div class="dim" style="font-style:italic">${escapeHtml(u.lore)}</div>`;
  const owned = [...ui.g.p.inv, ...ui.g.p.stash].flatMap((e) => (e && e.kind === 'item' ? [e.item] : []));
  const st = setTip(it, ui.g.p.equip, owned);
  if (!st) return '';
  const mark = { equipped: ['✔', '#a6f04a'], owned: ['◇', '#d8d8d8'], missing: ['·', '#777'] } as const;
  return `<hr><div style="color:#a6f04a">${escapeHtml(st.name)}</div>
    ${st.pieces.map((p) => `<div style="color:${mark[p.state][1]}">${mark[p.state][0]} ${escapeHtml(p.name)}${p.state === 'owned' ? ' <span class="dim">(in bags/vault)</span>' : ''}</div>`).join('')}
    ${st.bonuses.map((b) => `<div style="color:${b.active ? '#a6f04a' : '#777'}">(${b.n}) ${b.lines.map(escapeHtml).join(', ')}</div>`).join('')}
    <div class="dim" style="font-style:italic">${escapeHtml(setLore(it))}</div>`;
}

export function matTip(ui: UI, id: string, extra = ''): string {
  const m = MAT[id];
  const mk = ui.g.s.market;
  const heal = (m.heal ? `<div class="good">Heals ${m.heal} health</div>` : '') + (m.buff ? `<div class="good">${BUFF_LABELS[m.buff.stat].replace('{v}', String(m.buff.value))} for ${fmtDuration(m.buff.dur)}</div>` : '') + (m.edge ? `<div class="good">Edge: +${m.edge.value}% Damage for ${fmtDuration(m.edge.dur)} (+${m.edge.value * 2}% against elites and bosses)</div>` : '');
  const lore = LORE_BY_CURIO[id];
  const curio = lore
    ? `<div class="fs-xs" style="color:${LORE_COLOR};margin-top:4px">A curio from ${lore.from}. Set it on the curio shelf under your croft's trophy wall, or sell it to the collector at General Goods (${collectorPrice(id)}g).</div>`
    : '';
  return `<div class="nm" style="color:${m.color}">${matIcon(m.id)} ${m.name}</div><div class="dim">${lore ? `Curio · ${SKILL_BY_ID[curioSkill(id) ?? 'logging'].name}` : `Tier ${m.tier} material`}</div><hr>
    <div>${m.desc}</div>${heal}${curio}${sourcesLine(sourcesOf(ui.g.p, id))}<hr>
    <div class="dim">Market: ~${fmtGold(Math.round(avgPrice(mk, id, ui.g.now) * 10) / 10)} · Vendor: ${ui.g.matVendorPrice(id)}g</div>${keyHints(extra)}`;
}
