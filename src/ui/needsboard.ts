import { act } from '../game/ops';
import { escapeHtml, fmtDuration, fmtGold } from '../core/util';
import { countMat } from '../game/inventory';
import { NEED_LABEL, ensureNeeds, hubName, needMul, needTitle, playerGearCandidate, playerPay, type Need } from '../game/needs';
import type { Game } from '../game/game';
import { QUEST } from '../data/quests';
import { gearIcon, goodCell, needsHtml, plainCell, rowHtml, sectHtml, tagHtml } from './kit/kit';

/** What the needs are (the board tells it with its other words, folded at its foot). */
export const NEEDS_ABOUT = 'Fellow adventurers pin what they lack. They pay from their own purse, and raise the pay while nobody answers.';

/**
 * Needs v1 on the Contract Board: what fellow adventurers lack, paid from their own purse, with a shortage line when
 * one has gone unanswered long enough for its pay to climb, and the last few needs filled.
 */
export function needsBoardHtml(g: Game, apart = false): string {
  const N = ensureNeeds(g.s);
  const now = g.now;
  // a quest's reserved notice first (it waits for the player alone), then the newest
  const list = N.open.slice().sort((a, b) => +!!b.q - +!!a.q || b.postedAt - a.postedAt);
  const short = list.filter((n) => n.short);
  const shortHtml = short.length
    ? `<div class="warn fs-xs">Shortage: ${short
        .map((n) => `${escapeHtml(n.name)}'s ${escapeHtml(needTitle(n))} now pays ${fmtGold(playerPay(n, now))}`)
        .join(' · ')}.</div>`
    : '';
  // (`apart`: those the player can fill now stand in the board's first section, `readyNeeds`)
  const rest = apart ? list.filter((n) => !canFill(g, n)) : list;
  const rows = rest.map((n) => needRow(g, n)).join('');
  const recent = N.log.length
    ? `<div class="dim fs-xs">Recently filled: ${N.log
        .map((l) => `${escapeHtml(l.name)}'s ${escapeHtml(l.title)} by ${l.you ? '<span class="good">you</span>' : escapeHtml(l.by)} (${fmtDuration(Math.max(0, now - l.t))} ago)`)
        .join(' · ')}</div>`
    : '';
  return `${sectHtml("Adventurers' needs", rest.length)}${shortHtml}${rows || (list.length ? '' : '<p class="dim fs-xs">No adventurer has pinned a need right now.</p>')}${recent}`;
}

const canFill = (g: Game, n: Need): boolean => (n.kind === 'gear' ? !!playerGearCandidate(g, n) : countMat(g.p.inv, n.mat!) >= n.qty!);
/** The rows of the needs the player can fill now, a quest's own first. */
export const readyNeeds = (g: Game): string[] =>
  ensureNeeds(g.s).open.filter((n) => canFill(g, n)).sort((a, b) => +!!b.q - +!!a.q).map((n) => needRow(g, n));

function needRow(g: Game, n: Need): string {
  const now = g.now;
  const cand = n.kind === 'gear' ? playerGearCandidate(g, n) : null;
  const have = n.kind === 'gear' ? 0 : countMat(g.p.inv, n.mat!);
  const ok = n.kind === 'gear' ? !!cand : have >= n.qty!;
  const up = Math.round((needMul(n, now) - 1) * 100);
  const bags =
    n.kind === 'gear'
      ? `<div class="fs-xs">${cand ? `<span class="good">Will hand in: ${escapeHtml(cand.item.name)}</span>` : '<span class="bad">Nothing suitable in your bags</span>'}</div>`
      : needsHtml([{ id: n.mat!, need: n.qty!, have }]);
  const why = `${n.kind === 'gear' ? 'outgrew a' : 'for'} ${escapeHtml(n.why ?? '')}`;
  const quest = n.q ? QUEST[n.q] : undefined;
  const tag = quest ? `<div class="nd-quest"><span aria-hidden="true">📖</span> Kept for you: ${escapeHtml(quest.title)}</div>` : '';
  return rowHtml({
    pic: n.kind === 'gear' ? plainCell(gearIcon(n.base!), needTitle(n)) : goodCell(n.mat!),
    name: `${tag}${escapeHtml(needTitle(n))} ${tagHtml(NEED_LABEL[n.kind])}${n.short ? ` ${tagHtml('<span class="warn">Shortage</span>')}` : ''}`,
    small: `${bags}<div class="k-n">for ${escapeHtml(n.name)} · ${why} · at ${escapeHtml(hubName(n.hub))} · ${quest ? 'waits for you' : `expires in ${fmtDuration(Math.max(0, n.expiresAt - now))}`}</div>`,
    right: `<div class="ct-pay"><div class="gold">${fmtGold(playerPay(n, now))}</div><div class="dim fs-xs">${up > 0 ? `pay +${up}%` : 'from their purse'}</div></div>`,
    acts: ok ? `<button data-nd="${n.id}" class="primary">Fill</button>` : '',
    state: quest ? 'nd-reserved' : '',
  });
}

/** Wire the board's Fill buttons; `done` refreshes the panel. */
export function bindNeedsBoard(el: HTMLElement, g: Game, done: () => void) {
  el.querySelectorAll<HTMLElement>('[data-nd]').forEach(
    (b) =>
      (b.onclick = () => {
        const r = act(g, 'playerFill', +b.dataset.nd!);
        if (r === 'missing') g.toast('You do not carry what they need.', '#ff8080');
        else if (r === 'gone') g.toast('That Need has already come down.', '#cccccc');
        done();
      }),
  );
}
