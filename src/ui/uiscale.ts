/**
 * Interface size: the whole DOM UI (#ui) is drawn larger or smaller with CSS `zoom`, so text, panels and click targets
 * grow together on big screens. "Auto" (0, the default) follows the window: 100% up to about a 1080p window, larger
 * on a 1440p or 4K one. Viewport units inside the UI go through `--vh`/`--vw` (style.css), which undo the zoom: a
 * panel capped at 80% of the window stays at 80% whatever the size.
 */

/** The choices offered in the settings (0 = auto). */
export const UI_SCALES: readonly number[] = [0, 0.9, 1, 1.15, 1.3, 1.5];

/** The automatic size for a window of `w` × `h` CSS pixels: 1 on common screens, up to 2 on very large windows. */
export function autoUiScale(w: number, h: number): number {
  if (!(w > 0 && h > 0)) return 1;
  const k = Math.min(h / 1040, w / 1850);
  return Math.max(1, Math.min(2, Math.floor(k * 20) / 20));
}

/** The size actually used for a setting (`undefined`/0: auto); out-of-range settings are clamped. */
export function uiScaleFor(setting: number | undefined, w: number, h: number): number {
  if (!setting || !Number.isFinite(setting)) return autoUiScale(w, h);
  return Math.max(0.75, Math.min(2, setting));
}

/**
 * Is the window too narrow, at this interface size, for the side menu to stand clear of the open windows? A station's (760 wide, in the
 * middle) runs under the menu's column (254 from the right edge) below 1268. The menu lies along the top then (style.css `data-tight`),
 * which wants room between the player's frame and the map.
 */
export const tightDesktop = (w: number, scale: number): boolean => w / scale < 1268 && w / scale >= 850;

/** A small screen (1280x720, 1366x768) at its own size: the menu's column has its place, two large windows have not. They step aside for each other then (panels/pairs.css `data-near`). */
export const nearDesktop = (w: number, h: number, scale: number): boolean => w / scale >= 1268 && w / scale < 1400 && h / scale < 780;

let current = 1;

/** The size in use (for code that places UI elements at pointer positions: divide window pixels by it). */
export const uiScale = () => current;

/** Apply a setting to the page now (and remember it for `uiScale`). */
export function applyUiScale(root: HTMLElement, setting: number | undefined) {
  current = uiScaleFor(setting, window.innerWidth, window.innerHeight);
  root.style.setProperty('zoom', String(current));
  document.documentElement.style.setProperty('--uiz', String(current));
  root.toggleAttribute('data-tight', tightDesktop(window.innerWidth, current));
  root.toggleAttribute('data-near', nearDesktop(window.innerWidth, window.innerHeight, current));
}

/** A label for a choice in the settings. */
export const uiScaleLabel = (s: number, w: number, h: number) =>
  s ? `${Math.round(s * 100)}%` : `Auto (${Math.round(autoUiScale(w, h) * 100)}%)`;
