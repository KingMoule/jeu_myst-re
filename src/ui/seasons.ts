import { escapeHtml, fmtDuration } from '../core/util';
import { MAT } from '../data/items';
import type { Game } from '../game/game';
import { currentSeason, seasonDef, seasonMods } from '../game/seasons';

/** One-line HUD label under the minimap (tooltip lists the modifiers). */
export function updateSeasonHud(g: Game, el: HTMLElement) {
  const { def, end } = currentSeason(g);
  const text = `${def.icon} ${def.name} · ${fmtDuration(end - g.now)} left`;
  if (el.textContent !== text) {
    el.textContent = text;
    el.style.color = def.color;
    el.title = `${def.flavor}\n• ${seasonMods(def).join('\n• ')}`;
  }
}

/** Realm panel block: the current season, its modifiers and what comes next. */
export function seasonRealmHtml(g: Game): string {
  const { def, idx, end } = currentSeason(g);
  const next = seasonDef(idx + 1);
  return `<div class="season-realm" style="margin:4px 0 8px;border-left:3px solid ${def.color};padding-left:8px">
    <b style="color:${def.color}">${def.icon} ${escapeHtml(def.name)}</b> <span class="dim">— ${fmtDuration(end - g.now)} left · then ${next.icon} ${escapeHtml(next.name)}</span>
    <div class="dim" style="font-size:11px;font-style:italic">${escapeHtml(def.flavor)}</div>
    <div style="font-size:11px">${seasonMods(def).map((m) => `• ${escapeHtml(m)}`).join('<br>')}</div>
    <div class="dim" style="font-size:11px">Seasonal find: <span style="color:${MAT[def.mat].color}">${MAT[def.mat].icon} ${escapeHtml(MAT[def.mat].name)}</span> (brewed at the Alembic)</div>
  </div>`;
}
