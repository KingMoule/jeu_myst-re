import { escapeHtml, fmtDuration, fmtNum } from '../core/util';
import { AMBUSH_COLOR, CARAVAN_COLOR, CARAVAN_HUD_RANGE, CARAVAN_NAME } from '../data/caravans';
import type { Game } from '../game/game';
import { MIN_SHARE, activeCaravan, caravanDest, caravanTelegraph, guardsNear, playerShare } from '../game/caravans';

const DIRS = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
const dirTo = (fx: number, fy: number, tx: number, ty: number) => DIRS[Math.round((Math.atan2(ty - fy, tx - fx) / (Math.PI * 2)) * 8 + 8) % 8];

/**
 * Caravans 2: a top-centre banner under the rift's and the world boss's while the trade caravan is near (or the player
 * has a share in it): where it is bound, its health, where it stands, its guards, the player's share so far, and a
 * warning while an ambush is telegraphed.
 */
export function updateCaravanHud(g: Game, el: HTMLElement, above: HTMLElement[]) {
  const cv = g.delve ? null : activeCaravan(g);
  const d = cv ? Math.hypot(g.p.x - cv.x, g.p.y - cv.y) : Infinity;
  const share = cv ? playerShare(cv) : 0;
  if (!cv || (d > CARAVAN_HUD_RANGE && share <= 0)) {
    if (el.style.display !== 'none') el.style.display = 'none';
    return;
  }
  el.style.display = 'block';
  let top = 10;
  for (const a of above) if (a.style.display !== 'none') top = Math.max(top, a.offsetTop + a.offsetHeight + 6);
  el.style.top = `${top}px`;
  const where = caravanDest(cv);
  const what = cv.phase === 'muster' ? `mustering for ${where}` : cv.phase === 'trade' ? (cv.dest === 'stockade' ? `unloading at ${where}` : `trading in ${where}`) : cv.phase === 'back' ? (cv.turned ? 'turned back, homeward' : 'homeward') : `bound for ${where}`;
  const n = guardsNear(g, cv);
  const pct = Math.round(share * 100);
  const mine = cv.phase === 'muster' && share < MIN_SHARE ? 'walk with it to earn a share' : `your share ${pct}%`;
  const tele = caravanTelegraph(g);
  const warn = tele
    ? `<div class="fs-xs" style="color:${AMBUSH_COLOR}">Ambush ahead! The brush stirs by the road.</div>`
    : cv.phase === 'muster'
      ? `<div class="dim fs-xs">Rolls out in ${fmtDuration(Math.max(0, cv.until - g.now))}</div>`
      : '';
  el.innerHTML = `<div class="title" style="color:${CARAVAN_COLOR}">${escapeHtml(CARAVAN_NAME)}, ${escapeHtml(what)} <span class="dim">Lv ${cv.level}</span></div>
      <div class="bar" style="margin:4px 0"><i style="width:${(Math.max(0, cv.hp) / cv.maxHp) * 100}%"></i><span>${fmtNum(Math.max(0, cv.hp))} / ${fmtNum(cv.maxHp)}</span></div>
      <div class="dim fs-xs">${d < 3 ? 'beside you' : `${Math.round(d)} tiles ${dirTo(g.p.x, g.p.y, cv.x, cv.y)}`} · ${n} guard${n === 1 ? '' : 's'} · ${mine}</div>${warn}`;
}
