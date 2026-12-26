// The posted hunt on a realm's Contract Board (realm/wildhunt.ts): the beast, where it is, both towns and the pay; under it
// what the player is owed for those they slew. Taking it pins the way there, and on to the far town.
import { escapeHtml, fmtDuration, fmtNum } from '../core/util';
import { MONSTER } from '../data/monsters';
import { HUNT_DUE_MAX } from '../data/wildlands';
import type { Game } from '../game/game';
import { act } from '../game/ops';
import { huntEnds, openHunt, paidHere, type HuntPosting } from '../game/realm/wildhunt';
import { plainCell, rowHtml, sectHtml, tagHtml } from './kit/kit';
import { whoWhen } from './needsboard';
import { coinHtml } from './text';

const pay = (gold: number, under: string) => `<div class="ct-pay"><div class="gold ct-gold">${coinHtml(gold)}</div><div class="dim fs-xs">${under}</div></div>`;

/** So many levels over the player's, a posting says so and its button no longer calls. */
const FAR_ABOVE = 5;

/** The board's section; '' where nothing is posted (solo). */
export function huntBoardHtml(g: Game): string {
  const { hunt: h, wildHunt: own } = g.s.contracts;
  const rows: string[] = [];
  for (const d of own?.due ?? []) {
    const at = paidHere(g, d);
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
  if (h && MONSTER[h.kind]) rows.push(postingHtml(h, own?.took === h.slot, Math.max(0, huntEnds(h) - g.now), g));
  return rows.length ? sectHtml('Posted hunt', rows.length) + rows.join('') : '';
}

function postingHtml(h: HuntPosting, took: boolean, left: number, g: Game): string {
  const kind = `Level ${h.level} ${escapeHtml(MONSTER[h.kind].name)}`;
  const pic = plainCell('🐾', MONSTER[h.kind].name);
  if (h.by)
    return rowHtml({
      pic,
      name: `<span class="dim">${escapeHtml(h.name)}</span>`,
      small: `<div class="k-n">${took ? 'Someone was there before you. ' : ''}Slain by <b>${escapeHtml(h.by)}</b>. This hunt is over; the next goes up in ${fmtDuration(left)}.</div>`,
      state: 'locked',
    });
  // (the beast's own level, not the pay, says whether it is for them; and the road between the two towns is not their way)
  const own = g.level('combat');
  const above = h.level > own + FAR_ABOVE;
  const away = Math.round(Math.hypot(h.x - g.p.x, h.y - g.p.y) / 10) * 10;
  return rowHtml({
    pic,
    name: `${escapeHtml(h.name)}${took ? ` ${tagHtml('Taken', 'gold')}` : ''}`,
    small: `<div class="k-n">${kind}, tougher than its kin.${above ? ` <span class="warn">Far above you: you are Lv ${own}.</span>` : ''}</div><div class="k-n">Seen ${escapeHtml(h.spot)}, about ${fmtNum(away)} tiles from here.</div>${whoWhen(`${escapeHtml(h.fromName)} to <b>${escapeHtml(h.toName)}</b>, which pays`, `${fmtDuration(left)} left`)}`,
    right: pay(h.gold, `${fmtNum(h.road)} tiles of road`),
    acts: took ? '<button data-hunt="pin">Pin the way</button>' : `<button data-hunt="take"${above ? '' : ' class="primary"'}>Take the hunt</button>`,
  });
}

/** The arrow leads to its ground, then to the town that pays. The page's own: nothing is saved of it (`repinHunt`). */
function leadToHunt(g: Game, h: HuntPosting): boolean {
  const { guide } = g.world;
  if (!guide) return false;
  guide.setTarget(h.to);
  guide.setGround?.({ x: h.x, y: h.y, name: h.name, band: [h.level, h.level] });
  guide.update(g.p.x, g.p.y, g.now);
  return true;
}

function pinHunt(g: Game, h: HuntPosting): void {
  if (leadToHunt(g, h)) g.toast(`Pinned: ${h.name}, then ${h.toName}. Follow the gold arrow.`);
}

/** A page just opened: the arrow leads again to the hunt its player has taken, while it can still be slain. */
export function repinHunt(g: Game): void {
  const h = openHunt(g);
  if (h && g.s.contracts.wildHunt?.took === h.slot) leadToHunt(g, h);
}

/** Its player fell and woke far from its ground, whose pin ended on arrival: the way there again, unless they pinned elsewhere since. */
export function repinFallen(g: Game): void {
  const pin = g.world.guide?.pin;
  if (pin && !pin.ground && pin.name === openHunt(g)?.toName) repinHunt(g);
}

export function bindHuntBoard(el: HTMLElement, g: Game, done: () => void): void {
  el.querySelectorAll<HTMLElement>('[data-hunt]').forEach(
    (b) =>
      (b.onclick = () => {
        const h = g.s.contracts.hunt;
        if (b.dataset.hunt === 'collect') act(g, 'collectHunt');
        else if (h && !h.by) {
          // (a page has its answer before the realm's: what is owed is asked of its own copy first)
          const owed = (g.s.contracts.wildHunt?.due?.length ?? 0) >= HUNT_DUE_MAX;
          const r = b.dataset.hunt !== 'take' ? 'ok' : owed ? 'owed' : act(g, 'takeHunt');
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
