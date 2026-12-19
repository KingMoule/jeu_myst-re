// Phone HUD: on phones the side menu folds into one Menu button whose sheet holds the same entries (same icons, same
// badges). Desktop keeps its column of buttons: there the sheet is `display: contents` and the Menu button is hidden
// (style.css). Badges are a `data-badge` on a menu entry: a count ("3"), a notice ("!"), or none.

/** The phone breakpoint, the same as the phone HUD in style.css (partyui and touch use it too). */
export const PHONE_Q = '(max-width: 700px), (pointer: coarse) and (max-height: 500px)';

/** Whether the phone layout is on: the menu is folded into the Menu button there. */
export function phoneLayout(mm: ((q: string) => { matches: boolean }) | undefined = globalThis.matchMedia?.bind(globalThis)): boolean {
  return !!mm?.(PHONE_Q).matches;
}

/**
 * The Menu button's badge from the badges of the entries it hides: the sum of their counts ("9+" past nine), else
 * a dot ("") when only notices are up, else null (no badge).
 */
export function rollUpBadges(badges: readonly (string | null | undefined)[]): string | null {
  let n = 0;
  let notice = false;
  for (const b of badges) {
    if (b == null) continue;
    const v = parseInt(b, 10);
    if (v > 0) n += v;
    else if (b !== '0') notice = true;
  }
  if (n > 0) return n > 9 ? '9+' : String(n);
  return notice ? '' : null;
}

/** Set (or clear, with null) a menu entry's badge; touches the DOM only when it changes. */
export function setBadge(el: Element | null, v: string | null) {
  if (!el || el.getAttribute('data-badge') === v) return;
  if (v == null) el.removeAttribute('data-badge');
  else el.setAttribute('data-badge', v);
}

/**
 * Wire the Menu button and its sheet. Closes on an entry tap, an outside tap, Escape (through `close`, which the UI's
 * closeAll calls) and the phone's back gesture (a history entry pushed while it is open).
 */
export function mountMenuSheet(bar: HTMLElement) {
  const btn = bar.querySelector<HTMLButtonElement>('#btn-menu');
  const sheet = bar.querySelector<HTMLElement>('#menusheet');
  if (!btn || !sheet) return { close: () => false, sync: () => {} };
  const isOpen = () => bar.classList.contains('open');
  const set = (open: boolean, fromBack = false) => {
    if (open === isOpen()) return;
    bar.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', String(open));
    if (open) history.pushState({ ...(history.state ?? {}), hmMenu: 1 }, '');
    else if (!fromBack && history.state?.hmMenu) history.back();
  };
  btn.onclick = (e) => {
    e.stopPropagation();
    set(!isOpen());
  };
  // an entry opens its panel (its own handler) and folds the sheet
  sheet.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('button') && phoneLayout()) set(false);
  });
  const outside = (e: Event) => {
    if (isOpen() && !bar.contains(e.target as Node)) set(false);
  };
  document.addEventListener('pointerdown', outside, true);
  window.addEventListener('popstate', () => isOpen() && set(false, true));
  return {
    /** Fold the sheet; true if it was open (Escape closes it before anything else). */
    close: () => {
      const was = isOpen();
      set(false);
      return was;
    },
    /** Roll the entries' badges up to the Menu button. */
    sync: () => setBadge(btn, rollUpBadges([...sheet.querySelectorAll('button')].map((b) => b.getAttribute('data-badge')))),
  };
}
