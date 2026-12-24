import { act } from '../../game/ops';
import { escapeHtml } from '../../core/util';
import { BASE, MAT } from '../../data/items';
import { PLAYER_RECIPES, STATION_NAMES, craftedIlvl, type StationId } from '../../data/recipes';
import { SKILL_BY_ID, levelProgress } from '../../data/skills';
import { recipeMakes } from '../text';
import { noteCraft } from '../deeds';
import { lodgeIntroHtml, recarveHtml, talismanRowHtml, talismanTipHtml, type HeldTalisman } from '../lodge';
import { bindWorks, worksHtml } from '../works';
import { KILN_OPEN } from '../../data/kilnopen';
import { leatherRowHtml, leatherTipHtml, packRowHtml, packTipHtml, tanneryIntroHtml } from '../tannery';
import { leatherOf, packOf } from '../../game/leatherwork';
import { talismanOf } from '../../game/talismanry';
import { countMat } from '../../game/inventory';
import { PATRONS, REP_TIERS, SECRET_TIER, playerKnowsRecipe, repOf, repTier } from '../../game/contracts';
import { $ } from './shared';
import type { UI } from '../ui';

/** Talismans the player wears or carries (the Lodge's re-carving bench). */
export function heldTalismans(ui: UI): HeldTalisman[] {
  const p = ui.g.p;
  const out: HeldTalisman[] = [];
  for (const slot of ['ring', 'amulet'] as const) if (p.equip[slot]?.virtue) out.push({ where: slot, item: p.equip[slot]! });
  p.inv.forEach((e, i) => {
    if (e?.kind === 'item' && e.item.virtue) out.push({ where: i, item: e.item });
  });
  return out;
}

export function renderCrafting(ui: UI, st: StationId) {
  const g = ui.g;
  const list = PLAYER_RECIPES.filter((r) => r.station === st);
  const skill = list[0].skill;
  const lvl = g.level(skill);
  const busy = g.action?.type === 'craft' ? g.action : null;
  const rows = list
    .map((r) => {
      const secret = !playerKnowsRecipe(g.s, r);
      // a patron's trade secret is only listed once that patron knows your name
      if (secret && repTier(repOf(g.s, r.patron!)) < 1) return '';
      const locked = lvl < r.level || secret;
      if (locked && r.level > lvl + 15) return '';
      const max = g.maxCraftable(r);
      const out = r.outMat ? MAT[r.outMat.id] : null;
      const pack = packOf(r.id);
      const lea = leatherOf(r.id);
      // a pack you already wear, or one too big for now, is not worth a row
      if (pack && g.p.inv.length >= pack.bags) return '';
      const icon = out ? out.icon : pack ? '🎒' : BASE[r.outGear!.base].icon;
      const pname = r.patron ? PATRONS.find((p) => p.id === r.patron)?.name ?? '' : '';
      const tal = talismanOf(r.id);
      const name = (r.patron && out ? `${r.name} → ${r.outMat!.qty} ${out.name}` : out ? out.name + (r.outMat!.qty > 1 ? ` <span class="dim">×${r.outMat!.qty}</span>` : '') : tal ? tal.name : r.name.replace(/(\w+)$/, (w) => BASE[w]?.name ?? w)) + (r.patron ? ` <span class="fs-xs" style="color:#ffcf6a" title="A trade secret of ${escapeHtml(pname)}">✦ ${secret ? `needs ${REP_TIERS[SECRET_TIER].name} with ${escapeHtml(pname)}` : 'patron secret'}</span>` : '');
      const inputs = r.inputs
        .map((i) => {
          const have = g.craftHave(i.id);
          const vault = have - countMat(g.p.inv, i.id);
          return `<span class="${have >= i.qty ? '' : 'bad'}">${i.qty}× ${MAT[i.id].name} <span class="dim">(${have}${vault > 0 ? ` · ${vault} in vault` : ''})</span></span>`;
        })
        .join(', ');
      const tip = tal ? ui.regTip(() => talismanTipHtml(tal, lvl)) : lea ? ui.regTip(() => leatherTipHtml(lea, lvl)) : pack ? ui.regTip(() => packTipHtml(pack, g.p.inv.length)) : r.outGear ? ui.regTip(() => `<div class="nm">${name}</div><div class="dim">Crafted gear: item level ${craftedIlvl(r.outGear!.tier, lvl)} at your skill.<br>Higher skill = better chance of rarer quality.</div>`) : out ? ui.regTip(() => ui.matTip(out.id)) : '';
      return `<div class="recipe ${locked ? 'locked' : ''}" data-tip="${tip}"><span class="ic">${icon}</span><div style="flex:1"><div>${name} ${busy?.recipe === r ? '<span class="gold">— crafting…</span>' : ''}</div><div class="fs-xs">${inputs}</div>${tal ? talismanRowHtml(tal, lvl) : lea ? leatherRowHtml(lea, lvl) : pack ? packRowHtml(pack, g.p.inv.length) : ''}</div>
        <span class="dim rc-req">${lvl < r.level ? `Lv ${r.level}` : secret ? 'Secret' : `${r.xp} xp`}</span>
        ${pack ? `<button data-c="${r.id}" data-n="1" ${locked || max < 1 ? 'disabled' : ''}>Sew</button></div>` : `<button data-c="${r.id}" data-n="1" ${locked || max < 1 ? 'disabled' : ''}>1</button><button data-c="${r.id}" data-n="5" ${locked || max < 5 ? 'disabled' : ''}>5</button><button data-c="${r.id}" data-n="${max}" ${locked || max < 1 ? 'disabled' : ''}>All (${max})</button></div>`}`;
    })
    .join('');
  const lp = levelProgress(g.p.xp[skill]);
  const el = ui.stationShell(
    `${ui.outpostStation()?.name ?? STATION_NAMES[st]} <span class="sub">${SKILL_BY_ID[skill].name} ${lvl} · ${Math.floor(lp.pct * 100)}%</span>`,
    `${KILN_OPEN ? ui.yardTabs() : ''}${st === 'lodge' ? lodgeIntroHtml(lvl) : st === 'tannery' ? tanneryIntroHtml(lvl, g.p.inv.length) : ''}${busy ? `<div class="row" style="margin-bottom:6px"><span class="gold">Crafting ${escapeHtml(recipeMakes(busy.recipe))} (${busy.left} left)</span><span class="spacer"></span><button id="stopc">Stop</button></div>` : ''}${rows}${st === 'lodge' ? recarveHtml(heldTalismans(ui), lvl, g.p.gold, (id) => g.craftHave(id)) : ''}${st === 'yard' ? worksHtml(g) : ''}
    <p class="dim fs-xs">Missing materials? Gather them yourself, or buy them from other adventurers at the Trading Post. Materials in your Vault are used too while you are in town.</p>`,
  );
  el.querySelectorAll<HTMLElement>('[data-c]').forEach((b) => (b.onclick = () => (noteCraft(g, b.dataset.c!), g.craftStart(b.dataset.c!, +b.dataset.n!), (ui.dirty.station = true))));
  if (st === 'yard') bindWorks(el, (id, n, fit) => (act(g, fit ? 'deliverFittings' : 'deliverBlocks', id, n), (ui.dirty.station = true)));
  if (KILN_OPEN) ui.bindYardTabs(el);
  el.querySelectorAll<HTMLElement>('[data-rc]').forEach((b) => {
    const w = b.dataset.rc!;
    b.onclick = () => (g.recarveTalisman(w === 'ring' || w === 'amulet' ? w : +w, b.dataset.rt!), (ui.dirty.station = true));
  });
  const stop = $('#stopc', el);
  if (stop) stop.onclick = () => (g.stopAction(), (ui.dirty.station = true));
}
