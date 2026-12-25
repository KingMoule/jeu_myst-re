import { act } from '../game/ops';
import { escapeHtml, fmtDuration, fmtNum } from '../core/util';
import { MAT } from '../data/items';
import { countMat } from '../game/inventory';
import { NEED_LABEL, ensureNeeds, needMul, needTitle, playerGearCandidate, playerPay, type Need } from '../game/needs';
import type { Game } from '../game/game';
import { coinHtml } from './text';
import { QUEST } from '../data/quests';
import { gearIcon, goodCell, plainCell, rowHtml, sectHtml, tagHtml } from './kit/kit';

/** What the needs are (the board tells it with its other words, folded at its foot). */
export const NEEDS_ABOUT = 'Fellow adventurers pin what they lack. They pay from their own purse, and raise the pay while nobody answers.';

/**
 * Needs v1 on the Contract Board: what fellow adventurers lack, paid from their own purse, a shortage marked on its row
 * when it has gone unanswered long enough for its pay to climb, and the last few needs filled.
 */
export function needsBoardHtml(g: Game, apart = false): string {
  const N = ensureNeeds(g.s);
  const now = g.now;
  // a quest's reserved notice first (it waits for the player alone), then the newest
  const list = N.open.slice().sort((a, b) => +!!b.q - +!!a.q || b.postedAt - a.postedAt);
  // (`apart`: those the player can fill now stand in the board's first section, `readyNeeds`)
  const rest = apart ? list.filter((n) => !canFill(g, n)) : list;
  const rows = rest.map((n) => needRow(g, n)).join('');
  const recent = N.log.length
    ? `<div class="dim fs-xs">Recently filled: ${N.log
        .map((l) => `${escapeHtml(l.name)}'s ${escapeHtml(l.title)} by ${l.you ? '<span class="good">you</span>' : escapeHtml(l.by)} (${fmtDuration(Math.max(0, now - l.t))} ago)`)
        .join(' · ')}</div>`
    : '';
  return `${sectHtml("Adventurers' needs", rest.length)}${rows || (list.length ? '' : '<p class="dim fs-xs">No adventurer has pinned a need right now.</p>')}${recent}`;
}

/** How much of what is asked is in the bags: "3/5", beside the name of the good. */
export const haveHtml = (have: number, need: number): string => `<b class="ct-have${have >= need ? ' good' : ''}">${fmtNum(have)}/${fmtNum(need)}</b>`;

const canFill = (g: Game, n: Need): boolean => (n.kind === 'gear' ? !!playerGearCandidate(g, n) : countMat(g.p.inv, n.mat!) >= n.qty!);
/** The rows of the needs the player can fill now, a quest's own first. */
export const readyNeeds = (g: Game): string[] =>
  ensureNeeds(g.s).open.filter((n) => canFill(g, n)).sort((a, b) => +!!b.q - +!!a.q).map((n) => needRow(g, n));

/** A row's second line: who asks, and how long there is (a narrow board cuts the first, never the second). */
export const whoWhen = (who: string, when: string): string => `<div class="k-n ct-who"><span>${who}</span><span> · ${when}</span></div>`;

function needRow(g: Game, n: Need): string {
  const now = g.now;
  const cand = n.kind === 'gear' ? playerGearCandidate(g, n) : null;
  const have = n.kind === 'gear' ? 0 : countMat(g.p.inv, n.mat!);
  const ok = n.kind === 'gear' ? !!cand : have >= n.qty!;
  const up = Math.round((needMul(n, now) - 1) * 100);
  const bags =
    n.kind === 'gear'
      ? cand ? `<div class="fs-xs"><span class="good">Will hand in: ${escapeHtml(cand.item.name)}</span></div>` : ''
      : '';
  const why = `${n.kind === 'gear' ? 'who outgrew a' : 'for'} ${escapeHtml(n.why ?? '')}`;
  const quest = n.q ? QUEST[n.q] : undefined;
  const tag = quest ? `<div class="nd-quest"><span aria-hidden="true">📖</span> Kept for you: ${escapeHtml(quest.title)}</div>` : '';
  return rowHtml({
    pic: n.kind === 'gear' ? plainCell(gearIcon(n.base!), needTitle(n)) : goodCell(n.mat!),
    name: `${tag}${n.kind === 'gear' ? escapeHtml(needTitle(n)) : `${escapeHtml(MAT[n.mat!].name)} ${haveHtml(have, n.qty!)}`} ${tagHtml(NEED_LABEL[n.kind])}${n.short ? ` ${tagHtml('<span class="warn">Shortage</span>', '', 'Nobody has answered: the pay climbs')}` : ''}`,
    small: `${bags}${whoWhen(`${escapeHtml(n.name)}, ${why}`, quest ? 'waits for you' : `${fmtDuration(Math.max(0, n.expiresAt - now))} left`)}`,
    right: `<div class="ct-pay"><div class="gold ct-gold">${coinHtml(playerPay(n, now))}</div><div class="dim fs-xs">${up > 0 ? `pay +${up}%` : 'from their purse'}</div></div>`,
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
        if (r === 'missing') g.toast('You do not carry what they need.', 'var(--bad)');
        else if (r === 'gone') g.toast('That Need has already come down.', 'var(--soft)');
        done();
      }),
  );
}
