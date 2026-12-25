// The Tilled Field's window: seeds, plots, and the granary's orders, in rows of the interface kit
// (docs/design/look2-ui.md B2). panels/croft.css is layout only.
import './panels/croft.css';
import { act } from '../game/ops';
import { emptyHtml, goodCell, goodIcon, headHtml, needsHtml, rowHtml, sectHtml, tagHtml, wayHtml } from './kit/kit';
import { matIcon } from './maticon';
import { fmtDuration } from '../core/util';
import { CROPS } from '../data/crops';
import { MAT } from '../data/items';
import { MAX_LEVEL, levelProgress } from '../data/skills';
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
  return headHtml({ crest: '🌱', title: 'Tilled Field', sub: `Cultivation ${lp.level}`, pct: lp.pct, way: lp.level < MAX_LEVEL ? wayHtml(lp.cur, lp.need, lp.level + 1) : undefined });
}

export function fieldHtml(g: Game): string {
  const lvl = g.level('cultivation');
  const owned = CROPS.filter((c) => countMat(g.p.inv, c.seed) > 0 && c.level <= lvl);
  if (!chosen || !owned.some((c) => c.seed === chosen)) chosen = owned[0]?.seed ?? null;
  const views = plotViews(g);
  const plots = views
    .map((v) => {
      const name = `Plot ${v.i + 1}`;
      if (!v.unlocked) return rowHtml({ pic: '🔒', name, right: tagHtml(`Cultivation ${v.unlockAt}`, 'lock'), state: 'locked' });
      if (!v.plot || !v.crop) {
        const seed = chosen ? MAT[chosen] : null;
        return rowHtml({
          pic: '🟫',
          name,
          why: seed ? 'bare soil' : 'No seeds',
          acts: seed ? `<button data-plant="${v.i}" class="primary">Plant ${seed.name.replace(' Seeds', '')}</button>` : '',
        });
      }
      const stage = v.ripe ? 3 : v.pct >= 0.6 ? 2 : v.pct >= 0.25 ? 1 : 0;
      return rowHtml({
        pic: goodCell(v.crop.id),
        name: `${name}: ${v.crop.name}`,
        small: `<div class="${v.ripe ? 'good' : 'dim'} fs-xs">${STAGE_NAMES[stage]}</div><div class="bar cr-grown${v.ripe ? '' : ' cr-growing'}"${v.ripe ? '' : ` title="Ripe in ${fmtDuration(v.left)}"`}><i style="width:${Math.floor(v.pct * 100)}%"></i></div>`,
        fig: v.ripe ? 'Ripe' : fmtDuration(v.left),
        acts: v.ripe ? `<button data-harvest="${v.i}" class="primary">Harvest</button>` : '',
      });
    })
    .join('');
  const seeds = CROPS.map((c) => {
    const n = countMat(g.p.inv, c.seed);
    const locked = c.level > lvl;
    if (locked && c.level > lvl + 15) return '';
    // (Gathering 3: the crop's lore, and the head start it gives, in the hint)
    const hs = Math.min(0.5, cropTuning(g.s, c.id).headStart);
    const lore = kindLoreBadge(g, cropLore(c.id));
    const hint = `Ripens in ${fmtDuration(Math.round(c.grow * (1 - hs)))}${lore ? ` · ${lore}` : ''}`;
    const words = `${goodIcon(c.id)} ${c.name} (${n})${locked ? ` · Lv ${c.level}` : ''}`;
    // (no seed to sow: a tag, not a button that cannot be pressed)
    if (locked || n < 1) return tagHtml(words, 'lock', hint);
    return `<button data-seed="${c.seed}" class="${chosen === c.seed ? 'on' : ''}" title="${hint}">${words}</button>`;
  }).join('');
  const pots = countMat(g.p.inv, 'ware_seedpot');
  const potRow = pots ? `<div class="cr-acts"><button id="seedpots"${potted ? ' class="on"' : ''} aria-pressed="${potted}" title="One seedpot for each seed sown">${matIcon('ware_seedpot')} Sow in seedpots (${pots})</button><span class="dim fs-xs">a seed sown in one is already a quarter grown</span></div>` : '';
  const ripe = views.filter((v) => v.ripe).length;
  const empty = views.filter((v) => v.unlocked && !v.plot).length;
  return `<div class="cr-acts cr-seeds">${seeds}</div>
    ${potRow}    <div class="cr-acts"><button id="harvestall" ${ripe ? 'class="primary"' : 'disabled'}>Harvest all (${ripe})</button><button id="plantall" ${chosen && empty ? (ripe ? '' : 'class="primary"') : 'disabled'}>Plant all empty (${empty})</button></div>
    ${plots}
    ${g.sim.mirrored ? '' : ordersHtml(g)}
    <p class="dim fs-xs">Crops keep growing while you are away, and ripe crops wait for you. Seeds are sold at General Goods; harvests sometimes return a seed. The rows on the right belong to the realm's other growers.</p>`;
}

function orderRow(g: Game, o: CropOrder, extra = ''): string {
  const m = MAT[o.mat];
  const have = countMat(g.p.inv, o.mat);
  const held = headStart(o) - (g.now - o.postedAt);
  const note = held > 0 ? `held for you ${fmtDuration(held)}` : 'open to all growers';
  return rowHtml({
    pic: goodCell(o.mat),
    name: `${o.qty} × ${m.name} <span class="dim">for ${o.patron}</span>`,
    small: `${needsHtml([{ id: o.mat, need: o.qty, have }])}<div class="dim fs-xs">Pays ${o.xp} Cultivation xp · ${o.seeds.qty} ${MAT[o.seeds.id].name} · ${note}${extra}</div>`,
    fig: `${o.gold}g`,
    acts: canFill(g, o) ? `<button data-order="${o.id}" class="primary">Deliver</button>` : '',
  });
}

function seasonalHtml(g: Game): string {
  const b = ensureGranary(g.s);
  const sz = seasonAt(g.now);
  const call = SEASONAL_CALLS[sz.def.id];
  const head = `${sectHtml(`${sz.def.icon} ${sz.def.name} call${b.seasonal?.title ? `: ${b.seasonal.title}` : ''}`)}<div class="dim fs-xs">answered: ${b.seasonalFilled ?? 0}</div>`;
  if (!b.seasonal) {
    const wait = (b.nextSeasonalAt ?? 0) - g.now;
    const fits = sz.end - Math.max(g.now, b.nextSeasonalAt ?? 0) > 3 * 3600;
    const soon = !fits ? 'No new call this season; the next season brings its own.' : wait > 0 ? `The next call goes up in about ${fmtDuration(wait)}.` : 'A new call goes up shortly.';
    return `${head}<p class="dim fs-xs">${soon}</p>`;
  }
  return `${head}${call ? `<p class="cr-sign fs-xs dim">${call.flavor}</p>` : ''}${orderRow(g, b.seasonal, ` · until the season turns (${fmtDuration(sz.end - g.now)})`)}`;
}

function ordersHtml(g: Game): string {
  const b = ensureGranary(g.s);
  const rows = b.open.map((o) => orderRow(g, o)).join('');
  return `${seasonalHtml(g)}${sectHtml('Granary orders', b.open.length)}<div class="dim fs-xs">filled by you: ${b.byPlayer}</div>
    ${rows || emptyHtml('📌', "The order post is bare. The town's kitchens pin new orders here every so often.")}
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
