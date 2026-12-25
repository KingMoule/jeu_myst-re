import { escapeHtml, fmtDuration, fmtNum } from '../core/util';
import { ZONES } from '../data/monsters';
import { WB_COLOR, WORLD_BOSS } from '../data/worldbosses';
import type { Game } from '../game/game';
import { WB_REF, WB_WARN, activeWorldBoss, ensureWorldBoss, nextWorldBoss } from '../game/worldboss';
import { rowHtml } from './kit/kit';
import { foldAttr } from './panels/shared';

const DIRS = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
const dirTo = (fx: number, fy: number, tx: number, ty: number) => DIRS[Math.round((Math.atan2(ty - fy, tx - fx) / (Math.PI * 2)) * 8 + 8) % 8];

/** Top-centre banner: the live boss (HP, where, time left) or a short warning before one wakes. */
export function updateWorldBossHud(g: Game, el: HTMLElement, rift: HTMLElement) {
  // a chunked realm (Realm 2.0) runs no world bosses yet (game.ts update): no countdown to one that never comes
  const wb = g.chunked ? null : activeWorldBoss(g);
  const nx = wb || g.chunked ? null : nextWorldBoss(g);
  if (!wb && (!nx || nx.at - g.now > WB_WARN)) {
    el.style.display = 'none';
    return;
  }
  el.style.display = 'block';
  el.style.top = rift.style.display === 'none' ? '10px' : `${rift.offsetTop + rift.offsetHeight + 6}px`;
  if (wb) {
    const m = wb.boss;
    const d = Math.hypot(g.p.x - m.x, g.p.y - m.y);
    const where = g.delve ? ZONES[wb.def.zone].name : `${ZONES[wb.def.zone].name} · ${Math.round(d)} tiles ${dirTo(g.p.x, g.p.y, m.x, m.y)}`;
    const fighters = g.s.agents.filter((a) => a.online && a.task.ref === WB_REF).length;
    el.innerHTML = `<div class="title" style="color:${WB_COLOR}">World boss: ${escapeHtml(wb.def.name)} <span class="dim">Lv ${m.level}</span></div>
      <div class="bar" style="margin:4px 0"><i style="width:${(Math.max(0, m.hp) / m.maxHp) * 100}%"></i><span>${fmtNum(Math.max(0, m.hp))} / ${fmtNum(m.maxHp)}</span></div>
      <div class="dim fs-xs">${where} · ${fighters} answering · leaves in ${fmtDuration(wb.leavesAt - g.now)}</div>`;
  } else if (nx) {
    el.innerHTML = `<div class="title" style="color:${WB_COLOR}">Something stirs in ${ZONES[nx.def.zone].name}</div>
      <div class="dim fs-xs">${escapeHtml(nx.def.name)} wakes in ${fmtDuration(nx.at - g.now)}</div>`;
  }
}

/** Card for the Realm panel: the live boss or the next one; unfolded, its place and the last few kills. */
export function worldBossRealmHtml(g: Game): string {
  // R2-live: no world bosses on a realm's page
  if (g.sim.mirrored) return '';
  const wb = activeWorldBoss(g);
  const boss = (name: string) => `<b style="color:${WB_COLOR}">${escapeHtml(name)}</b>`;
  let head: { name: string; when: string; more: string };
  if (wb) {
    const health = Math.round((Math.max(0, wb.boss.hp) / wb.boss.maxHp) * 100);
    head = { name: boss(wb.def.name), when: `Awake · ${ZONES[wb.def.zone].name} · ${health}% health`, more: `${escapeHtml(wb.def.epithet)}, leaves in ${fmtDuration(wb.leavesAt - g.now)}.` };
  } else {
    const nx = nextWorldBoss(g);
    head = { name: boss(nx.def.name), when: `World boss in about ${fmtDuration(nx.at - g.now)}`, more: `In ${ZONES[nx.def.zone].name}. <span class="dim">${escapeHtml(nx.def.flavor)}</span>` };
  }
  const kills = ensureWorldBoss(g.s).kills.slice(0, 3);
  const log = kills
    .map((k) => `<div class="dim fs-xs" title="In ${ZONES[k.zone]?.name ?? '?'}${k.top.length ? `. Hardest hits: ${k.top.map(escapeHtml).join(', ')}` : ''}">${escapeHtml(WORLD_BOSS[k.boss]?.name ?? '?')} fell ${fmtDuration(g.now - k.t)} ago</div>`)
    .join('');
  const row = rowHtml({ pic: '🐉', name: head.name, small: `<div class="rl-when">${head.when}</div>` });
  return `<div class="wb-realm"><details class="card rl-card"${foldAttr('boss')} style="--tc:${WB_COLOR}"><summary>${row}</summary><div class="fs-xs">${head.more}</div>${log ? `<div class="k-part">${log}</div>` : ''}</details></div>`;
}
