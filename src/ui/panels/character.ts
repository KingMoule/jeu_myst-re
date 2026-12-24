import { act } from '../../game/ops';
import { escapeHtml, fmtDuration, fmtGold, fmtNum } from '../../core/util';
import { BASE, EVASION_CAP, SLOT_NAMES, type Slot } from '../../data/items';
import { SKILL_BY_ID } from '../../data/skills';
import { favourLine } from '../beastlore';
import { favouring } from '../../game/beastlore';
import { itemColor } from '../../game/sets';
import { ATTUNE_TIER_LEVELS, ATTUNE_TREES, GATHER_TIER_LEVELS, GATHER_TREES, attunePicks, attunePoints, attuneResetCost, gatherGroupLevel, gatherPicks, gatherPoints, gatherResetCost, type AttuneNode, type GatherGroup } from '../../game/attune';
import { shownTitle } from '../../game/quests';
import { $, cellX, keyHints } from './shared';
import type { UI } from '../ui';

export function renderChar(ui: UI) {
  ui.dirty.char = false;
  const g = ui.g;
  const st = g.stats;
  const el = $('#char');
  const order: Slot[] = ['head', 'amulet', 'ring', 'weapon', 'chest', 'offhand', 'hands', 'legs', 'feet'];
  const cells = order
    .map((s) => {
      const it = g.p.equip[s];
      if (!it) {
        // monster lore: an empty slot tells which beasts are known to favour a piece for it
        const favour = favourLine(favouring(g.p, s));
        const hint = favour ? ` data-tip="${ui.regTip(() => `<div class="nm">${SLOT_NAMES[s]}</div>${favour}`)}"` : '';
        return `<div class="cell empty"${hint}><span class="lbl">${SLOT_NAMES[s]}</span></div>`;
      }
      const tip = ui.regTip(() => ui.itemTip(it, `${favourLine(favouring(g.p, s))}<div class="dim" style="margin-top:4px">Click: unequip</div>`));
      // worn gear reads at a glance: its name (in its rarity's colour) under the icon; empty slots keep the slot's name
      return `<div class="cell r${it.rarity}${cellX(it)}" data-s="${s}" data-tip="${tip}"><span class="ic">${BASE[it.base].icon}</span><span class="nm" style="color:${itemColor(it)}">${escapeHtml(it.name)}</span></div>`;
    })
    .join('');
  const rows: [string, string][] = [
    ['Combat level', String(g.level('combat'))],
    ['Max health', String(st.maxHp)],
    ['Damage per hit', st.dmg.toFixed(1)],
    ['Attack interval', st.atkInterval.toFixed(2) + 's'],
    ['Damage / second', (st.dmg / st.atkInterval).toFixed(1)],
    ['Weapon', `${st.weapon} (range ${st.range})`],
    ['Armor', String(Math.round(st.armor))],
    ['Critical chance', st.crit.toFixed(1) + '%'],
    ['Critical damage', '+' + st.critDmg.toFixed(0) + '%'],
  ];
  const opt: [string, number, string][] = [
    ['Life per hit', st.lifeOnHit, ''],
    ['Health / sec', st.regen, ''],
    ['Movement speed', st.moveSpeed, '%'],
    ['Gold found', st.goldFind, '%'],
    ['Item rarity', st.magicFind, '%'],
    ['Experience', st.xpGain, '%'],
    ['Gathering speed', st.gatherSpeed, '%'],
    ['Double harvest', st.gatherYield, '%'],
    ['Save materials', st.craftSave, '%'],
    ['Evasion', Math.min(EVASION_CAP, st.evasion ?? 0), '%'],
  ];
  for (const [k, v, u] of opt) if (v) rows.push([k, '+' + (Math.round(v * 10) / 10) + u]);
  const s = g.p.stats;
  const ttl = shownTitle(g.s);
  el.innerHTML = `<h2 class="title">${escapeHtml(g.p.name)}${ttl ? ` <span class="sub" style="color:#ffcf6a">✦ ${escapeHtml(ttl)}</span>` : ''}<button class="x" data-close>✕</button></h2>
    <div class="equip">${cells}</div>
    <div class="statlist">${rows.map(([k, v]) => `<span class="dim">${k}</span><span>${v}</span>`).join('')}</div>
    ${attuneHtml(ui)}
    <hr>
    <div class="statlist">
      <span class="dim">Monsters slain</span><span>${fmtNum(s.kills)}</span>
      <span class="dim">Deaths</span><span>${s.deaths}</span>
      <span class="dim">Resources gathered</span><span>${fmtNum(s.gathered)}</span>
      <span class="dim">Items crafted</span><span>${fmtNum(s.crafted)}</span>
      <span class="dim">Rifts sealed</span><span>${s.rifts}</span>
      <span class="dim">Deepest descent</span><span>${g.p.deepest ? `depth ${g.p.deepest}` : '—'}</span>
      <span class="dim">Stair checkpoint</span><span>${g.p.checkpoint ? `depth ${g.p.checkpoint}` : '—'}</span>
      <span class="dim">Gold earned</span><span>${fmtGold(s.goldEarned)}</span>
      <span class="dim">Time played</span><span>${fmtDuration(s.playSeconds)}</span>
    </div>`;
  ($('[data-close]', el) as HTMLElement).onclick = () => ui.toggle('char', false);
  el.querySelectorAll<HTMLElement>('[data-s]').forEach((c) => (c.onclick = () => (g.unequip(c.dataset.s as Slot), ui.hideTip())));
  el.querySelectorAll<HTMLElement>('[data-attune]').forEach(
    (b) =>
      (b.onclick = () => {
        if (act(g, 'pickAttunement', st.weapon, b.dataset.attune!) === 'ok') g.toast('Attunement chosen.', '#c9a0ff');
        ui.hideTip();
        ui.renderChar();
      }),
  );
  const rb = el.querySelector<HTMLElement>('[data-attune-reset]');
  if (rb)
    rb.onclick = () => {
      if (!act(g, 'resetAttunements', st.weapon)) g.toast('Not enough gold.', '#ff8080');
      else g.toast('Attunements cleared.', '#c9a0ff');
      ui.renderChar();
    };
  el.querySelectorAll<HTMLElement>('[data-gattune]').forEach(
    (b) =>
      (b.onclick = () => {
        const [grp, id] = b.dataset.gattune!.split(':');
        if (act(g, 'pickGatherAttunement', grp as GatherGroup, id) === 'ok') g.toast('Attunement chosen.', '#9fe0a0');
        ui.hideTip();
        ui.renderChar();
      }),
  );
  el.querySelectorAll<HTMLElement>('[data-gattune-reset]').forEach(
    (b) =>
      (b.onclick = () => {
        if (!act(g, 'resetGatherAttunements', b.dataset.gattuneReset as GatherGroup)) g.toast('Not enough gold.', '#ff8080');
        else g.toast('Attunements cleared.', '#9fe0a0');
        ui.renderChar();
      }),
  );
}

/** Rows of a tier tree (shared by combat and gathering attunements). */
export function treeRows(ui: UI, tiers: [AttuneNode, AttuneNode][], levels: number[], pts: number, picks: string[], color: string, attr: (n: AttuneNode) => string): string {
  return tiers
    .map((pair, t) => {
      const open = pts > t && picks.length === t;
      const nodes = pair
        .map((n) => {
          const chosen = picks[t] === n.id;
          const tip = ui.regTip(() => `<div class="nm" style="color:${color}">${n.icon} ${n.name}</div><div>${n.desc}</div>${chosen ? '<div class="dim">Chosen</div>' : open ? `<div class="dim">${keyHints('Click to attune')}</div>` : ''}`);
          const style = chosen ? `border-color:${color};color:${color}` : picks[t] ? 'opacity:0.45' : '';
          return `<button class="small" style="flex:1;${style}" data-tip="${tip}" ${open ? attr(n) : 'disabled'}>${n.icon} ${n.name}</button>`;
        })
        .join('');
      return `<div class="row" style="gap:4px;margin:3px 0"><span class="dim fs-xs" style="width:34px">${pts > t ? 'T' + (t + 1) : 'Lv' + levels[t]}</span>${nodes}</div>`;
    })
    .join('');
}

/** Gathering attunement trees (one per craft group). */
export function gatherAttuneHtml(ui: UI): string {
  const g = ui.g;
  return (Object.keys(GATHER_TREES) as GatherGroup[])
    .map((grp) => {
      const tree = GATHER_TREES[grp];
      const lvl = gatherGroupLevel(g.p.xp, grp);
      const pts = gatherPoints(lvl);
      const picks = gatherPicks(g.p, grp);
      const cost = gatherResetCost(lvl);
      const reset = picks.length ? `<button class="small" data-gattune-reset="${grp}" ${g.p.gold < cost ? 'disabled' : ''}>Re-attune (${fmtGold(cost)})</button>` : '';
      const skills = tree.skills.map((s) => SKILL_BY_ID[s].name).join(', ');
      return `<div class="row fs-sm" style="margin-top:4px"><b style="color:#9fe0a0">${tree.name}</b><span class="dim fs-xs" style="margin-left:6px">${skills}</span><span class="spacer"></span><span class="dim">${picks.length}/${pts} points</span></div>
        ${treeRows(ui, tree.tiers, GATHER_TIER_LEVELS, pts, picks, '#9fe0a0', (n) => `data-gattune="${grp}:${n.id}"`)}
        <div class="row">${reset}</div>`;
    })
    .join('');
}

/** Attunement tree for the wielded weapon family. */
export function attuneHtml(ui: UI): string {
  const g = ui.g;
  const fam = g.stats.weapon;
  const tree = ATTUNE_TREES[fam];
  const lvl = g.level('combat');
  const pts = attunePoints(lvl);
  const picks = attunePicks(g.p, fam);
  const rows = treeRows(ui, tree.tiers, ATTUNE_TIER_LEVELS, pts, picks, '#c9a0ff', (n) => `data-attune="${n.id}"`);
  const cost = attuneResetCost(lvl);
  const reset = picks.length ? `<button class="small" data-attune-reset ${g.p.gold < cost ? 'disabled' : ''}>Re-attune (${fmtGold(cost)})</button>` : '';
  return `<hr>
    <div class="row fs-sm"><b style="color:#c9a0ff">Attunement: ${tree.name}</b><span class="spacer"></span><span class="dim">${picks.length}/${pts} points</span></div>
    <div class="dim fs-xs">Your ${fam} answers to a path. Points come with combat levels (${ATTUNE_TIER_LEVELS.join(', ')}); each weapon kind keeps its own choices.</div>
    ${rows}
    <div class="row">${reset}</div>
    <hr>
    <div class="dim fs-xs">Gathering attunements: points come with your best level in each group (${GATHER_TIER_LEVELS.join(', ')}).</div>
    ${gatherAttuneHtml(ui)}`;
}
