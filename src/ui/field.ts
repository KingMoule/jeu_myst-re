import { act } from '../game/ops';
import { matIcon } from './maticon';
import { fmtDuration } from '../core/util';
import { CROPS } from '../data/crops';
import { MAT } from '../data/items';
import { levelProgress } from '../data/skills';
import { plotViews } from '../game/farming';
import type { Game } from '../game/game';
import { countMat } from '../game/inventory';
import { cropLore, cropTuning, kindLoreBadge } from '../game/lore';
import { canFill, ensureGranary, headStart, SEASONAL_CALLS, type CropOrder } from '../game/granary';
import { seasonAt } from '../game/seasons';

/** Seed the player last chose for planting (UI only). */
let chosen: string | null = null;
/** Do seeds go in seedpots, while there are any (UI only)? */
let potted = false;

const STAGE_NAMES = ['Sprouting', 'Growing', 'Flowering', 'Ripe'];

export function fieldTitle(g: Game): string {
  const lp = levelProgress(g.p.xp.cultivation ?? 0);
  return `Tilled Field <span class="sub">Cultivation ${lp.level} · ${Math.floor(lp.pct * 100)}%</span>`;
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
    // (Gathering 3: the crop's lore, and the head start it gives, in the hint)
    const hs = Math.min(0.5, cropTuning(g.s, c.id).headStart);
    const lore = kindLoreBadge(g, cropLore(c.id));
    return `<button data-seed="${c.seed}" ${locked || n < 1 ? 'disabled' : ''} class="${chosen === c.seed ? 'on' : ''}" title="Ripens in ${fmtDuration(Math.round(c.grow * (1 - hs)))}${lore ? ` · ${lore}` : ''}">${MAT[c.id].icon} ${c.name} (${n})${locked ? ` · Lv ${c.level}` : ''}</button>`;
  }).join(' ');
  const pots = countMat(g.p.inv, 'ware_seedpot');
  const potRow = pots ? `<div class="row" style="margin-bottom:6px"><button id="seedpots"${potted ? ' class="on"' : ''} aria-pressed="${potted}" title="One seedpot for each seed sown">${matIcon('ware_seedpot')} Sow in seedpots (${pots})</button><span class="dim fs-xs">a seed sown in one is already a quarter grown</span></div>` : '';
  const ripe = views.filter((v) => v.ripe).length;
  const empty = views.filter((v) => v.unlocked && !v.plot).length;
  return `<div class="row" style="flex-wrap:wrap;gap:4px;margin-bottom:6px">${seeds}</div>
    ${potRow}    <div class="row" style="margin-bottom:6px"><button id="harvestall" ${ripe ? '' : 'disabled'}>Harvest all (${ripe})</button><button id="plantall" ${chosen && empty ? '' : 'disabled'}>Plant all empty (${empty})</button></div>
    ${plots}
    ${g.sim.mirrored ? '' : ordersHtml(g)}
    <p class="dim fs-xs">Crops keep growing while you are away, and ripe crops wait for you. Seeds are sold at General Goods; harvests sometimes return a seed. The rows on the right belong to the realm's other growers.</p>`;
}

function orderRow(g: Game, o: CropOrder, extra = ''): string {
  const m = MAT[o.mat];
  const have = countMat(g.p.inv, o.mat);
  const held = headStart(o) - (g.now - o.postedAt);
  const note = held > 0 ? `held for you ${fmtDuration(held)}` : 'open to all growers';
  return `<div class="recipe"><span class="ic">${m.icon}</span><div style="flex:1">${o.qty} × ${m.name} <span class="dim">for ${o.patron}</span><div class="dim fs-xs">Pays <span style="color:#ffd700">${o.gold}g</span> · ${o.xp} Cultivation xp · ${o.seeds.qty} ${MAT[o.seeds.id].name} · you have ${have} · ${note}${extra}</div></div><button data-order="${o.id}" ${canFill(g, o) ? '' : 'disabled'}>Deliver</button></div>`;
}

function seasonalHtml(g: Game): string {
  const b = ensureGranary(g.s);
  const sz = seasonAt(g.now);
  const call = SEASONAL_CALLS[sz.def.id];
  const head = `<div style="margin:8px 0 4px;color:${sz.def.color}">${sz.def.icon} ${sz.def.name} call${b.seasonal?.title ? `: ${b.seasonal.title}` : ''} <span class="dim fs-xs">· answered: ${b.seasonalFilled ?? 0}</span></div>`;
  if (!b.seasonal) {
    const wait = (b.nextSeasonalAt ?? 0) - g.now;
    const fits = sz.end - Math.max(g.now, b.nextSeasonalAt ?? 0) > 3 * 3600;
    const soon = !fits ? 'No new call this season; the next season brings its own.' : wait > 0 ? `The next call goes up in about ${fmtDuration(wait)}.` : 'A new call goes up shortly.';
    return `${head}<p class="dim fs-xs">${soon}</p>`;
  }
  return `${head}${call ? `<p class="dim fs-xs" style="font-style:italic;margin:0 0 4px">${call.flavor}</p>` : ''}${orderRow(g, b.seasonal, ` · until the season turns (${fmtDuration(sz.end - g.now)})`)}`;
}

function ordersHtml(g: Game): string {
  const b = ensureGranary(g.s);
  const rows = b.open.map((o) => orderRow(g, o)).join('');
  return `${seasonalHtml(g)}<div style="margin:8px 0 4px;color:#e8c87a">Granary orders <span class="dim fs-xs">· filled by you: ${b.byPlayer}</span></div>
    ${rows || '<p class="dim fs-xs">The order post is bare. The town\'s kitchens pin new orders here every so often.</p>'}
    <p class="dim fs-xs">Orders never expire. Each fresh order is held for you a while; after that any adventurer with the goods may fill it, and a new one goes up. The season's call pays best, but comes down when the season turns.</p>`;
}

export function bindField(el: HTMLElement, g: Game, refresh: () => void) {
  el.querySelectorAll<HTMLElement>('[data-order]').forEach((b) => (b.onclick = () => (act(g, 'fillOrder', +b.dataset.order!), refresh())));
  el.querySelectorAll<HTMLElement>('[data-seed]').forEach((b) => (b.onclick = () => ((chosen = b.dataset.seed!), refresh())));
  el.querySelectorAll<HTMLElement>('[data-plant]').forEach((b) => (b.onclick = () => (chosen && act(g, 'plant', +b.dataset.plant!, chosen, potted), refresh())));
  el.querySelectorAll<HTMLElement>('[data-harvest]').forEach((b) => (b.onclick = () => (act(g, 'harvest', +b.dataset.harvest!), refresh())));
  const ha = el.querySelector<HTMLElement>('#harvestall');
  if (ha) ha.onclick = () => (act(g, 'harvestAll'), refresh());
  const pa = el.querySelector<HTMLElement>('#plantall');
  if (pa) pa.onclick = () => (chosen && act(g, 'plantAll', chosen, potted), refresh());
  const sp = el.querySelector<HTMLElement>('#seedpots');
  if (sp) sp.onclick = () => ((potted = !potted), refresh());
}
