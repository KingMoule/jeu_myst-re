// The posted hunt on a realm's Contract Board (realm/wildhunt.ts): the beast, where it is, both towns and the pay; under it
// what the player is owed for those they slew. Taking it pins the way there, and on to the far town.
import { escapeHtml, fmtDuration, fmtNum } from '../core/util';
import { MONSTER } from '../data/monsters';
import type { Game } from '../game/game';
import { act } from '../game/ops';
import { huntEnds, huntHub, type HuntPosting } from '../game/realm/wildhunt';
import { plainCell, rowHtml, sectHtml, tagHtml } from './kit/kit';
import { whoWhen } from './needsboard';
import { coinHtml } from './text';

const pay = (gold: number, under: string) => `<div class="ct-pay"><div class="gold ct-gold">${coinHtml(gold)}</div><div class="dim fs-xs">${under}</div></div>`;

/** The board's section; '' where nothing is posted (solo). */
export function huntBoardHtml(g: Game): string {
  const { hunt: h, wildHunt: own } = g.s.contracts;
  const rows: string[] = [];
  const here = huntHub(g);
  for (const d of own?.due ?? []) {
    const at = d.to === here;
    rows.push(
      rowHtml({
        pic: plainCell('🐾', d.name),
        name: `${escapeHtml(d.name)} ${tagHtml('Slain', 'gold')}`,
        small: `<div class="k-n">${at ? 'This board owes you for it.' : `Collect at the Contract Board of <b>${escapeHtml(d.toName)}</b>.`}</div>`,
        right: pay(d.gold, 'owed'),
        acts: at ? '<button data-hunt="collect" class="primary">Collect</button>' : `<button data-hunt-to="${escapeHtml(d.to)}">Pin ${escapeHtml(d.toName)}</button>`,
      }),
    );
  }
  if (h && MONSTER[h.kind]) rows.push(postingHtml(h, own?.took === h.slot, Math.max(0, huntEnds(h) - g.now)));
  return rows.length ? sectHtml('Posted hunt', rows.length) + rows.join('') : '';
}

function postingHtml(h: HuntPosting, took: boolean, left: number): string {
  const kind = `Level ${h.level} ${escapeHtml(MONSTER[h.kind].name)}`;
  const pic = plainCell('🐾', MONSTER[h.kind].name);
  if (h.by)
    return rowHtml({
      pic,
      name: `<span class="dim">${escapeHtml(h.name)}</span>`,
      small: `<div class="k-n">${took ? 'Someone was there before you. ' : ''}Slain by <b>${escapeHtml(h.by)}</b>. This hunt is over; the next goes up in ${fmtDuration(left)}.</div>`,
      state: 'locked',
    });
  return rowHtml({
    pic,
    name: `${escapeHtml(h.name)}${took ? ` ${tagHtml('Taken', 'gold')}` : ''}`,
    small: `<div class="k-n">${kind}, tougher than its kin.</div><div class="k-n">Seen ${escapeHtml(h.spot)}.</div>${whoWhen(`${escapeHtml(h.fromName)} to <b>${escapeHtml(h.toName)}</b>, which pays`, `${fmtDuration(left)} left`)}`,
    right: pay(h.gold, `${fmtNum(h.road)} tiles of road`),
    acts: took ? '<button data-hunt="pin">Pin the way</button>' : '<button data-hunt="take" class="primary">Take the hunt</button>',
  });
}

/** The arrow leads to its ground, then to the town that pays. The page's own; a reload loses it, any board gives it again. */
function pinHunt(g: Game, h: HuntPosting): void {
  const { guide } = g.world;
  if (!guide) return;
  guide.setTarget(h.to);
  guide.setGround?.({ x: h.x, y: h.y, name: h.name, band: [h.level, h.level] });
  guide.update(g.p.x, g.p.y, g.now);
  g.toast(`Pinned: ${h.name}, then ${h.toName}. Follow the gold arrow.`);
}

export function bindHuntBoard(el: HTMLElement, g: Game, done: () => void): void {
  el.querySelectorAll<HTMLElement>('[data-hunt]').forEach(
    (b) =>
      (b.onclick = () => {
        const h = g.s.contracts.hunt;
        if (b.dataset.hunt === 'collect') act(g, 'collectHunt');
        else if (h && !h.by) {
          const r = b.dataset.hunt === 'take' ? act(g, 'takeHunt') : 'ok';
          if (r === 'ok') pinHunt(g, h);
          else g.toast(r === 'owed' ? 'Collect what you are owed first.' : 'That hunt has come down.', 'var(--soft)');
        }
        done();
      }),
  );
  el.querySelectorAll<HTMLElement>('[data-hunt-to]').forEach(
    (b) =>
      (b.onclick = () => {
        const { guide } = g.world;
        guide?.setGround?.(null);
        if (guide?.setTarget(b.dataset.huntTo!)) g.toast('Pinned. Follow the gold arrow.');
        guide?.update(g.p.x, g.p.y, g.now);
        done();
      }),
  );
}
