import './panels/banners.css';
import type { Game } from '../game/game';
import { activeWorldBoss } from '../game/worldboss';

/**
 * One line under each event banner's name on what the event is and what helping gives. The banners rewrite their inside
 * ten times a second, so the tooltip and the keyboard focus sit on the containers, which stay.
 */
export type BannerTip = 'ev:rift' | 'ev:wboss' | 'ev:caravan';
const BANNERS: [el: string, tip: BannerTip][] = [
  ['rift', 'ev:rift'],
  ['wboss', 'ev:wboss'],
  ['cvhud', 'ev:caravan'],
];

/** The event's name and its hint, as it stands now (a world boss has one for before it wakes). */
export function bannerHint(tip: BannerTip, g: Game): [name: string, hint: string] {
  if (tip === 'ev:rift') return ['Rift', 'Help bring its boss down before it closes: everyone who does their part shares the spoils.'];
  if (tip === 'ev:caravan') return ['Trade caravan', 'Walk with the wagon and drive off raiders: the more you help, the more it pays on arrival.'];
  return activeWorldBoss(g)
    ? ['World boss', 'A foe for the whole realm: land your share of the blows before it leaves and you are paid in loot.']
    : ['World boss', 'One is about to wake there: be close by for the first blow.'];
}

/** The three containers' attributes, for the HUD's layout. */
export const bannerAttrs = (el: string) => `data-tip="${BANNERS.find((b) => b[0] === el)![1]}" tabindex="0" role="group"`;

/** Registers the tips (hover and tap go through the HUD's own `data-tip` route) and shows them on keyboard focus. */
export function mountBannerHints(g: Game, root: HTMLElement, tips: Map<string, () => string>, show: (id: string, x: number, y: number) => void, hide: () => void) {
  for (const [id, tip] of BANNERS) {
    tips.set(tip, () => {
      const [name, hint] = bannerHint(tip, g);
      return `<div class="nm gold">${name}</div><div>${hint}</div>`;
    });
    const el = root.querySelector<HTMLElement>('#' + id)!;
    el.addEventListener('focus', () => {
      // (a click focuses it too: the pointer's own tip is up already)
      if (!el.matches(':focus-visible')) return;
      const r = el.getBoundingClientRect();
      // beside the banner, clear of its health bar
      show(tip, r.right, r.top + r.height / 2);
    });
    el.addEventListener('blur', hide);
  }
}

/** After the banners' refresh: their names for a screen reader, and no tip left over a banner that has gone. */
export function syncBannerHints(g: Game, root: HTMLElement, shown: string | undefined, hide: () => void) {
  for (const [id, tip] of BANNERS) {
    const el = root.querySelector<HTMLElement>('#' + id)!;
    if (el.style.display === 'none') {
      if (shown === tip) hide();
      continue;
    }
    const [name, hint] = bannerHint(tip, g);
    if (el.getAttribute('aria-description') === hint) continue;
    el.setAttribute('aria-label', name);
    el.setAttribute('aria-description', hint);
  }
}
