import { act } from '../game/ops';
import { escapeHtml, fmtDuration, fmtNum } from '../core/util';
import { AMBUSH_COLOR, AXLE_COLOR, CARAVAN_COLOR, CARAVAN_HUD_RANGE, CARAVAN_NAME } from '../data/caravans';
import type { Game } from '../game/game';
import { MIN_SHARE, SPONSOR_SHARE, activeCaravan, caravanAxleLeft, caravanDest, caravanTelegraph, cargoChoices, guardsNear, playerShare, sponsorBlock, sponsorFee, sponsorOnBook } from '../game/caravans';
import { MAT } from '../data/items';
import { OUTPOST_ID, OUTPOST_NAME } from '../data/outpost';
import { outpostFound } from '../game/outpost';
import { goodIcon } from './kit/kit';

const DIRS = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
const dirTo = (fx: number, fy: number, tx: number, ty: number) => DIRS[Math.round((Math.atan2(ty - fy, tx - fx) / (Math.PI * 2)) * 8 + 8) % 8];

/**
 * Caravans 2: a top-centre banner under the rift's and the world boss's while the trade caravan is near (a share in it
 * is paid from afar too, but its news then is the chat's): where it is bound, its health, where it stands, its guards, the player's share so far, and a
 * warning while an ambush is telegraphed.
 */
export function updateCaravanHud(g: Game, el: HTMLElement, above: HTMLElement[]) {
  // (R2-live: no caravans on a realm's page)
  const cv = g.delve || g.sim.mirrored ? null : activeCaravan(g);
  const d = cv ? Math.hypot(g.p.x - cv.x, g.p.y - cv.y) : Infinity;
  const share = cv ? playerShare(cv) : 0;
  if (!cv || d > CARAVAN_HUD_RANGE) {
    if (el.style.display !== 'none') el.style.display = 'none';
    return;
  }
  el.style.display = 'block';
  let top = 10;
  for (const a of above) if (a.style.display !== 'none') top = Math.max(top, a.offsetTop + a.offsetHeight + 6);
  el.style.top = `${top}px`;
  const where = caravanDest(cv);
  const what = cv.phase === 'muster' ? `mustering for ${where}` : cv.phase === 'trade' ? (cv.dest !== 'far' ? `unloading at ${where}` : `trading in ${where}`) : cv.phase === 'back' ? (cv.turned ? 'turned back, homeward' : 'homeward') : `bound for ${where}`;
  const n = guardsNear(g, cv);
  const pct = Math.round(share * 100);
  const mine = cv.phase === 'muster' && share < MIN_SHARE ? 'walk with it to earn a share' : `your share ${pct}%`;
  const tele = caravanTelegraph(g);
  const axle = caravanAxleLeft(g);
  const warn = axle > 0
    ? `<div class="fs-xs" style="color:${AXLE_COLOR}">Cracked axle! Hold the ring round the wagon: mended in ${Math.ceil(axle)}s.</div>`
    : tele
    ? `<div class="fs-xs" style="color:${AMBUSH_COLOR}">Ambush ahead! The brush stirs by the road.</div>`
    : cv.phase === 'muster'
      ? `<div class="dim fs-xs">Rolls out in ${fmtDuration(Math.max(0, cv.until - g.now))}</div>`
      : '';
  el.innerHTML = `<div class="title" style="color:${CARAVAN_COLOR}">${escapeHtml(CARAVAN_NAME)}, ${escapeHtml(what)} <span class="dim">Lv ${cv.level}</span></div>
      <div class="bar" style="margin:4px 0"><i style="width:${(Math.max(0, cv.hp) / cv.maxHp) * 100}%"></i><span>${fmtNum(Math.max(0, cv.hp))} / ${fmtNum(cv.maxHp)}</span></div>
      <div class="dim fs-xs">${d < 3 ? 'beside you' : `${Math.round(d)} tiles ${dirTo(g.p.x, g.p.y, cv.x, cv.y)}`} · ${n} guard${n === 1 ? '' : 's'} · ${mine}</div>${warn}`;
}

/** Caravans 3: the caravan board shows once the stockade is found (a tab of the Trading Post and the factor). */
export const caravanBoardOpen = (g: Game): boolean => !g.sim.mirrored && outpostFound(g, OUTPOST_ID);

const g1 = (n: number) => `${Math.round(n * 10) / 10}g`;

/** Caravans 3: the Trading Post's caravan board: sponsor a wagon to the stockade and pick its cargo. */
export function caravanBoardHtml(g: Game): string {
  const fee = sponsorFee();
  const block = sponsorBlock(g);
  const cv = activeCaravan(g);
  const mine = cv?.sponsor ? cv : null;
  const book = sponsorOnBook(g);
  const earned = g.p.stats.sponsorGold ?? 0;
  const intro = `<div class="dim fs-xs" style="margin-bottom:6px">Pay the drovers ${fee}g and a wagon leaves the gate for ${escapeHtml(OUTPOST_NAME)} with a cargo of your choosing, bought off the cheapest asks here. At the stockade it goes up on the factor's book; you take ${Math.round(SPONSOR_SHARE * 100)}% of every sale. Raiders on the road: if the wagon falls before it unloads, the fee and the cargo are lost.</div>`;
  let status = '';
  if (mine) {
    const where = mine.phase === 'muster' ? 'mustering at the gate' : mine.phase === 'out' ? `on the road (${Math.round((mine.hp / mine.maxHp) * 100)}% sound)` : mine.phase === 'trade' ? 'unloading at the stockade' : mine.turned ? 'turned back for town' : 'homeward, cargo delivered';
    status = `<div style="color:${CARAVAN_COLOR}">Your caravan: ${escapeHtml(where)}${mine.cargo ? ` · ${mine.cargo.qty} ${escapeHtml(MAT[mine.cargo.mat].name)} aboard` : ''}</div>`;
  }
  if (book.length) status += `<div class="fs-xs">On the factor's book: ${book.map((b) => `${b.qty} ${escapeHtml(MAT[b.mat].name)} at ${g1(b.price)}`).join(', ')}</div>`;
  if (earned > 0) status += `<div class="dim fs-xs">Earned from your caravans so far: ${fmtNum(Math.floor(earned))}g</div>`;
  const picks = block ? [] : cargoChoices(g);
  const rows = picks
    .map((c) => {
      const d = MAT[c.mat];
      const net = c.net;
      const can = g.p.gold >= fee + c.cap * c.qty;
      return `<tr><td>${goodIcon(c.mat)} ${escapeHtml(d.name)}</td><td>${c.qty}</td><td>${g1(c.ask)}</td><td>${g1(c.price)}</td><td class="${c.need >= 1.1 ? 'good' : 'dim'}">${c.need >= 1 ? '+' : ''}${Math.round((c.need - 1) * 100)}%</td><td class="${net >= 0 ? 'good' : 'bad'}" title="If every crate sells: your share, less the cargo (about ${g1(c.cost)}) and the fee">${net >= 0 ? '+' : ''}${fmtNum(Math.round(net))}g</td><td><button data-sponsor="${c.mat}" ${can ? '' : 'disabled'} title="About ${g1(fee + c.cost)} now: the fee and the cargo (up to ${g1(fee + c.cap * c.qty)} is held while it buys)">Send</button></td></tr>`;
    })
    .join('');
  const table = block
    ? `<div class="dim">${escapeHtml(block)}</div>`
    : rows
      ? `<table><tr><th>Cargo</th><th>Qty</th><th>Ask</th><th>Sells at</th><th>Wanted</th><th>Best case</th><th></th></tr>${rows}</table>`
      : `<div class="dim">Nothing on the book is worth hauling right now. Look again later.</div>`;
  return `<div class="title sect">Caravan board</div>${intro}${status}${table}`;
}

export function bindCaravanBoard(el: HTMLElement, g: Game, refresh: () => void) {
  el.querySelectorAll<HTMLElement>('[data-sponsor]').forEach(
    (b) =>
      (b.onclick = () => {
        const r = act(g, 'sponsorCaravan', b.dataset.sponsor!);
        if (r === 'gold') g.toast('Not enough gold for the fee and the cargo.', 'var(--bad)');
        else if (r === 'cargo') g.toast('That cargo is no longer on offer.', 'var(--soft)');
        else if (r === 'blocked') g.toast('No caravan can leave right now.', 'var(--soft)');
        refresh();
      }),
  );
}
