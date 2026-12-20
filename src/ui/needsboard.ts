import { act } from '../game/ops';
import { escapeHtml, fmtDuration, fmtGold } from '../core/util';
import { BASE, MAT } from '../data/items';
import { countMat } from '../game/inventory';
import { NEED_LABEL, ensureNeeds, hubName, needMul, needTitle, playerGearCandidate, playerPay, type Need } from '../game/needs';
import type { Game } from '../game/game';
import { QUEST } from '../data/quests';

/**
 * Needs v1 on the Contract Board: what fellow adventurers lack, paid from their own purse, with a shortage line when
 * one has gone unanswered long enough for its pay to climb, and the last few needs filled.
 */
export function needsBoardHtml(g: Game): string {
  const N = ensureNeeds(g.s);
  const now = g.now;
  // a quest's reserved notice first (it waits for the player alone), then the newest
  const list = N.open.slice().sort((a, b) => +!!b.q - +!!a.q || b.postedAt - a.postedAt);
  const short = list.filter((n) => n.short);
  const shortHtml = short.length
    ? `<div class="fs-xs" style="color:#ffad5a;margin:2px 0 4px">Shortage: ${short
        .map((n) => `${escapeHtml(n.name)}'s ${escapeHtml(needTitle(n))} now pays ${fmtGold(playerPay(n, now))}`)
        .join(' · ')}.</div>`
    : '';
  const rows = list.map((n) => needRow(g, n)).join('');
  const recent = N.log.length
    ? `<div class="dim fs-xs" style="margin-top:2px">Recently filled: ${N.log
        .map((l) => `${escapeHtml(l.name)}'s ${escapeHtml(l.title)} by ${l.you ? '<span class="good">you</span>' : escapeHtml(l.by)} (${fmtDuration(Math.max(0, now - l.t))} ago)`)
        .join(' · ')}</div>`
    : '';
  return `<div class="title sect">Adventurers' needs</div><div class="dim fs-xs" style="margin-bottom:4px">Fellow adventurers pin what they lack. They pay from their own purse, and raise the pay while nobody answers.</div>${shortHtml}${
    rows || '<p class="dim fs-xs">No adventurer has pinned a need right now.</p>'
  }${recent}`;
}

function needRow(g: Game, n: Need): string {
  const now = g.now;
  const cand = n.kind === 'gear' ? playerGearCandidate(g, n) : null;
  const have = n.kind === 'gear' ? 0 : countMat(g.p.inv, n.mat!);
  const ok = n.kind === 'gear' ? !!cand : have >= n.qty!;
  const icon = n.kind === 'gear' ? BASE[n.base!].icon : MAT[n.mat!].icon;
  const up = Math.round((needMul(n, now) - 1) * 100);
  const bags =
    n.kind === 'gear'
      ? cand
        ? `<span class="good">Will hand in: ${escapeHtml(cand.item.name)}</span>`
        : '<span class="bad">Nothing suitable in your bags</span>'
      : `<span class="${ok ? 'good' : 'bad'}">In bags: ${have} / ${n.qty}</span>`;
  const why = `${n.kind === 'gear' ? 'outgrew a' : 'for'} ${escapeHtml(n.why ?? '')}`;
  const quest = n.q ? QUEST[n.q] : undefined;
  const tag = quest ? `<div class="nd-quest"><span aria-hidden="true">📖</span> Kept for you: ${escapeHtml(quest.title)}</div>` : '';
  return `<div class="recipe${quest ? ' nd-reserved' : ''}"><span class="ic">${icon}</span><div style="flex:1">${tag}<div>${escapeHtml(needTitle(n))} <span class="dim fs-xs">for ${escapeHtml(n.name)}</span> <span class="fs-xs" style="color:#9fd0ff">${NEED_LABEL[n.kind]}</span>${n.short ? ' <span class="fs-xs" style="color:#ffad5a">Shortage</span>' : ''}</div>
    <div class="fs-xs">${bags} · <span class="dim">${why} · at ${escapeHtml(hubName(n.hub))} · ${quest ? 'waits for you' : `expires in ${fmtDuration(Math.max(0, n.expiresAt - now))}`}</span></div></div>
    <div style="text-align:right;width:110px"><div class="gold">${fmtGold(playerPay(n, now))}</div><div class="dim fs-xs">${up > 0 ? `pay +${up}%` : 'from their purse'}</div></div>
    <button data-nd="${n.id}" ${ok ? '' : 'disabled'}>Fill</button></div>`;
}

/** Wire the board's Fill buttons; `done` refreshes the panel. */
export function bindNeedsBoard(el: HTMLElement, g: Game, done: () => void) {
  el.querySelectorAll<HTMLElement>('[data-nd]').forEach(
    (b) =>
      (b.onclick = () => {
        const r = act(g, 'playerFill', +b.dataset.nd!);
        if (r === 'missing') g.toast('You do not carry what they need.', '#ff8080');
        else if (r === 'gone') g.toast('That notice has already come down.', '#cccccc');
        done();
      }),
  );
}
