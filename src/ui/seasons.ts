import { act } from '../game/ops';
import { escapeHtml, fmtDuration } from '../core/util';
import { MAT } from '../data/items';
import { SEASONS } from '../data/seasons';
import { mine } from '../game/actor';
import type { Game } from '../game/game';
import { countMat } from '../game/inventory';
import { FEST_GOAL, FEST_MIN, activeFestival, keepsakesFree, currentSeason, festivalAt, festivalGoods, festivalTop, offerValue, ownSeason, seasonDef, seasonMods } from '../game/seasons';
import { goodIcon, rowHtml } from './kit/kit';
import { signs } from './kit/signs';
import { foldAttr } from './panels/shared';
import { keepTogether } from './text';

/** One-line HUD label under the minimap (tooltip lists the modifiers). */
export function updateSeasonHud(g: Game, el: HTMLElement) {
  const { def, end } = currentSeason(g);
  // R2-live: a realm's page names the season, and says nothing of its turn or its feast
  const sighted = g.sim.mirrored;
  const fest = sighted ? null : festivalAt(g.now);
  const f = fest && activeFestival(g);
  const text = f ? `${def.icon} ${def.fest.name} · ${Math.min(100, Math.floor((f.pts / FEST_GOAL) * 100))}% · ${keepTogether(fmtDuration(fest.end - g.now))}` : sighted ? `${def.icon} ${def.name}` : `${def.icon} ${def.name} · ${keepTogether(`${fmtDuration(end - g.now)} left`)}`;
  if (el.dataset.says !== text) {
    el.dataset.says = text;
    el.innerHTML = signs(escapeHtml(text));
    el.style.color = def.color;
    el.title = `${def.flavor}\n• ${seasonMods(def).join('\n• ')}${f ? `\n\nFestival: ${def.fest.name}. ${def.fest.purpose}` : ''}`;
  }
}

function festivalHtml(g: Game): string {
  const fest = festivalAt(g.now);
  const f = activeFestival(g);
  if (!fest || !f) return '';
  const def = fest.def;
  const pct = Math.min(100, (f.pts / FEST_GOAL) * 100);
  const mine = Math.round(f.by.player ?? 0);
  const goods = festivalGoods(def);
  const held = goods.filter((m) => countMat(g.p.inv, m) > 0);
  const top = festivalTop(g, f, 3);
  const inTown = g.vaultInReach();
  return `<div class="festival k-part">
    <div><b style="color:${def.color}">${def.icon} Festival: ${escapeHtml(def.fest.name)}</b> <span class="k-n">— ${fmtDuration(fest.end - g.now)} left</span></div>
    <div class="fs-xs">${escapeHtml(def.fest.purpose)}</div>
    <div class="bar thin rl-goal" style="--fill:${def.color}"><i style="width:${pct.toFixed(1)}%"></i></div>
    <div class="fs-xs">${Math.round(f.pts)} / ${FEST_GOAL} offered${f.pts >= FEST_GOAL ? ' — <span class="good">goal met!</span>' : ''} · yours: ${mine}${mine < FEST_MIN ? ` <span class="dim">(give ${FEST_MIN}+ to share the thanks)</span>` : ''}</div>
    ${top.length ? `<div class="dim fs-xs">Most generous: ${top.map((t) => `${escapeHtml(t.name)} (${Math.round(t.pts)})`).join(', ')}</div>` : ''}
    <div class="dim fs-xs">Accepted: ${goods.map((m) => `${goodIcon(m)} ${escapeHtml(MAT[m].name)} (${offerValue(m)})`).join(', ')}</div>
    <div class="rl-acts fs-xs">${held.length ? `${held.map((m) => `<button class="small" data-fest-offer="${m}" title="Offer all ${escapeHtml(MAT[m].name)} you carry">${goodIcon(m)} ${countMat(g.p.inv, m)}</button>`).join(' ')} <button class="small primary" data-fest-offer="">Offer all</button>${inTown ? '' : ' <span class="dim">(in town only)</span>'}` : '<span class="dim">You carry nothing the festival accepts.</span>'}</div>
    <div class="dim fs-xs">If the goal is met, generous givers are thanked with ${escapeHtml(MAT[def.tonic].name)}s and a ${escapeHtml(def.fest.keepsake)}.</div>
  </div>`;
}

/** Realm panel card: the current season and what comes next; unfolded, what it changes, its find and its festival. */
export function seasonRealmHtml(g: Game): string {
  const { def, idx, end } = currentSeason(g);
  const next = seasonDef(idx + 1);
  const ks = ownSeason(g).keepsakes ?? 0;
  // R2-live: a realm's page names the season, and says nothing of its turn or its feast
  const sighted = g.sim.mirrored;
  const fest = sighted ? '' : festivalHtml(g);
  const head = rowHtml({
    pic: def.icon,
    name: `<b style="color:${def.color}">${escapeHtml(def.name)}</b>`,
    small: sighted ? '' : `<div class="rl-when">${fmtDuration(end - g.now)} left<span class="rl-next"> · </span>${fest ? '<span class="gold">its festival is on</span>' : `<span class="rl-next">then ${next.icon} ${escapeHtml(next.name)}</span>`}</div>`,
  });
  return `<details class="season-realm card rl-card"${foldAttr('season')} style="--tc:${def.color}">
    <summary>${head}</summary>
    <div class="dim fs-xs">${escapeHtml(def.flavor)}</div>
    <div class="k-chips">${seasonMods(def).map((m) => `<span class="k-chip">${escapeHtml(m)}</span>`).join('')}</div>
    <div class="dim fs-xs">Seasonal find: <span style="color:${MAT[def.mat].color}">${goodIcon(def.mat)} ${escapeHtml(MAT[def.mat].name)}</span> (brewed at the Alembic into ${escapeHtml(MAT[def.tonic].name)})${ks && !sighted ? ` · Festival keepsakes: ${ks}` : ''}</div>
    ${fest}
    ${sighted ? '' : flourishHtml(g)}
  </details>`;
}

/** Festival flourishes: weave a spare keepsake into this season's cosmetic, and pick which one to wear. */
function flourishHtml(g: Game): string {
  const sv = ownSeason(g);
  const owned = sv.flair?.owned ?? [];
  const free = keepsakesFree(mine(g));
  if (!owned.length && !free) return '';
  const def = currentSeason(g).def;
  const worn = sv.flair?.worn;
  const canWeave = free > 0 && !owned.includes(def.id);
  const chips = SEASONS.filter((d) => owned.includes(d.id))
    .map((d) => `<button data-flourish="${d.id}" title="${escapeHtml(d.fest.flourish.desc)}" class="${worn === d.id ? 'small on' : 'small'}">${d.icon} ${escapeHtml(d.fest.flourish.name)}${worn === d.id ? ' ✓' : ''}</button>`)
    .join(' ');
  return `<div class="flourishes k-part fs-xs">
    <b>Flourishes</b> <span class="dim">— keepsakes woven into something to wear${free ? ` · ${free} keepsake${free > 1 ? 's' : ''} to weave` : ''}</span>
    <div class="rl-acts">${chips}${worn ? ' <button class="small" data-flourish="">Wear none</button>' : ''}</div>
    ${canWeave ? `<div class="rl-acts"><button class="small" data-weave title="${escapeHtml(def.fest.flourish.desc)}">${def.icon} Weave the ${escapeHtml(def.fest.flourish.name)}</button> <span class="dim">(only while ${escapeHtml(def.name)} lasts)</span></div>` : free > 0 ? `<div class="dim">Keep your keepsake for another season's flourish.</div>` : ''}
  </div>`;
}

/** Wire the festival offering buttons of the Realm block. */
export function bindSeason(el: HTMLElement, g: Game, rerender: () => void) {
  el.querySelectorAll<HTMLElement>('[data-fest-offer]').forEach(
    (b) =>
      (b.onclick = () => {
        const r = act(g, 'playerOffer', b.dataset.festOffer || undefined);
        if (!r.ok) g.system(r.msg);
        rerender();
      }),
  );
  el.querySelectorAll<HTMLElement>('[data-flourish]').forEach(
    (b) =>
      (b.onclick = () => {
        act(g, 'wearFlourish', b.dataset.flourish || null);
        rerender();
      }),
  );
  el.querySelectorAll<HTMLElement>('[data-weave]').forEach(
    (b) =>
      (b.onclick = () => {
        const r = act(g, 'weaveFlourish');
        if (!r.ok) g.system(r.msg);
        rerender();
      }),
  );
}
