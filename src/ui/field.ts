import { fmtDuration } from '../core/util';
import { CROPS } from '../data/crops';
import { MAT } from '../data/items';
import { levelProgress } from '../data/skills';
import { harvest, harvestAll, plant, plantAll, plotViews } from '../game/farming';
import type { Game } from '../game/game';
import { countMat } from '../game/inventory';
import { canFill, ensureGranary, fillOrder, PLAYER_HEAD_START } from '../game/granary';

/** Seed the player last chose for planting (UI only). */
let chosen: string | null = null;

const STAGE_NAMES = ['Sprouting', 'Growing', 'Flowering', 'Ripe'];

export function fieldTitle(g: Game): string {
  const lp = levelProgress(g.p.xp.cultivation ?? 0);
  return `Tilled Field <span class="dim" style="font-size:12px;margin-left:10px">Cultivation ${lp.level} · ${Math.floor(lp.pct * 100)}%</span>`;
}

export function fieldHtml(g: Game): string {
  const lvl = g.level('cultivation');
  const owned = CROPS.filter((c) => countMat(g.p.inv, c.seed) > 0 && c.level <= lvl);
  if (!chosen || !owned.some((c) => c.seed === chosen)) chosen = owned[0]?.seed ?? null;
  const views = plotViews(g);
  const plots = views
    .map((v) => {
      if (!v.unlocked) return `<div class="recipe locked"><span class="ic">🔒</span><div style="flex:1">Plot ${v.i + 1}</div><span class="dim">Cultivation ${v.unlockAt}</span></div>`;
      if (!v.plot || !v.crop) {
        const seed = chosen ? MAT[chosen] : null;
        return `<div class="recipe"><span class="ic">🟫</span><div style="flex:1">Plot ${v.i + 1} <span class="dim">— bare soil</span></div><button data-plant="${v.i}" ${seed ? '' : 'disabled'}>${seed ? `Plant ${seed.name.replace(' Seeds', '')}` : 'No seeds'}</button></div>`;
      }
      const stage = v.ripe ? 3 : v.pct >= 0.6 ? 2 : v.pct >= 0.25 ? 1 : 0;
      const bar = `<div style="height:4px;background:#2a2218;margin-top:3px"><div style="height:4px;width:${Math.floor(v.pct * 100)}%;background:${v.ripe ? '#7dff9a' : '#c9a15a'}"></div></div>`;
      return `<div class="recipe"><span class="ic">${MAT[v.crop.id].icon}</span><div style="flex:1">Plot ${v.i + 1}: ${v.crop.name} <span class="dim">— ${STAGE_NAMES[stage]}${v.ripe ? '' : `, ripe in ${fmtDuration(v.left)}`}</span>${bar}</div><button data-harvest="${v.i}" ${v.ripe ? '' : 'disabled'}>Harvest</button></div>`;
    })
    .join('');
  const seeds = CROPS.map((c) => {
    const n = countMat(g.p.inv, c.seed);
    const locked = c.level > lvl;
    if (locked && c.level > lvl + 15) return '';
    return `<button data-seed="${c.seed}" ${locked || n < 1 ? 'disabled' : ''} style="${chosen === c.seed ? 'outline:1px solid #ffd47a' : ''}" title="Ripens in ${fmtDuration(c.grow)}">${MAT[c.id].icon} ${c.name} (${n})${locked ? ` · Lv ${c.level}` : ''}</button>`;
  }).join(' ');
  const ripe = views.filter((v) => v.ripe).length;
  const empty = views.filter((v) => v.unlocked && !v.plot).length;
  return `<div class="row" style="flex-wrap:wrap;gap:4px;margin-bottom:6px">${seeds}</div>
    <div class="row" style="margin-bottom:6px"><button id="harvestall" ${ripe ? '' : 'disabled'}>Harvest all (${ripe})</button><button id="plantall" ${chosen && empty ? '' : 'disabled'}>Plant all empty (${empty})</button></div>
    ${plots}
    ${ordersHtml(g)}
    <p class="dim" style="font-size:11px">Crops keep growing while you are away, and ripe crops wait for you. Seeds are sold at General Goods; harvests sometimes return a seed. The rows on the right belong to the realm's other growers.</p>`;
}

function ordersHtml(g: Game): string {
  const b = ensureGranary(g.s);
  const rows = b.open
    .map((o) => {
      const m = MAT[o.mat];
      const have = countMat(g.p.inv, o.mat);
      const held = PLAYER_HEAD_START - (g.now - o.postedAt);
      const note = held > 0 ? `held for you ${fmtDuration(held)}` : 'open to all growers';
      return `<div class="recipe"><span class="ic">${m.icon}</span><div style="flex:1">${o.qty} × ${m.name} <span class="dim">for ${o.patron}</span><div class="dim" style="font-size:11px">Pays <span style="color:#ffd700">${o.gold}g</span> · ${o.xp} Cultivation xp · ${o.seeds.qty} ${MAT[o.seeds.id].name} · you have ${have} · ${note}</div></div><button data-order="${o.id}" ${canFill(g, o) ? '' : 'disabled'}>Deliver</button></div>`;
    })
    .join('');
  return `<div style="margin:8px 0 4px;color:#e8c87a">Granary orders <span class="dim" style="font-size:11px">· filled by you: ${b.byPlayer}</span></div>
    ${rows || '<p class="dim" style="font-size:11px">The order post is bare. The town\'s kitchens pin new orders here every so often.</p>'}
    <p class="dim" style="font-size:11px">Orders never expire. Each fresh order is held for you a while; after that any adventurer with the goods may fill it, and a new one goes up.</p>`;
}

export function bindField(el: HTMLElement, g: Game, refresh: () => void) {
  el.querySelectorAll<HTMLElement>('[data-order]').forEach((b) => (b.onclick = () => (fillOrder(g, +b.dataset.order!), refresh())));
  el.querySelectorAll<HTMLElement>('[data-seed]').forEach((b) => (b.onclick = () => ((chosen = b.dataset.seed!), refresh())));
  el.querySelectorAll<HTMLElement>('[data-plant]').forEach((b) => (b.onclick = () => (chosen && plant(g, +b.dataset.plant!, chosen), refresh())));
  el.querySelectorAll<HTMLElement>('[data-harvest]').forEach((b) => (b.onclick = () => (harvest(g, +b.dataset.harvest!), refresh())));
  const ha = el.querySelector<HTMLElement>('#harvestall');
  if (ha) ha.onclick = () => (harvestAll(g), refresh());
  const pa = el.querySelector<HTMLElement>('#plantall');
  if (pa) pa.onclick = () => (chosen && plantAll(g, chosen), refresh());
}
