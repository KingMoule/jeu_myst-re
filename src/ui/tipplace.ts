/**
 * Where the hover tooltip goes (pure, unit-tested). Every value is in the same units (the UI's zoomed pixels).
 * The tooltip sits to the right of the pointer; when it does not fit there it flips to the left side instead of being
 * pushed back over the pointer (which hid the hovered item and its neighbours on wide screens and right-docked panels).
 * Vertically it is centred on the pointer, then kept inside the window. It never leaves the window.
 */
export const TIP_GAP = 16;
export const TIP_MARGIN = 8;

/** A menu opened by a click keeps this far from it, and takes no click for this long (ms): the second of a double-click. */
export const MENU_GAP = 12;
export const MENU_CALM = 250;

/**
 * Where a menu opened at (px, py) goes: beside the pointer, below it or above, never under it, so that a second click in
 * the same place cannot hit a line of it. It flips to the left at the right edge, and on a window too narrow for either
 * side it goes wholly below the pointer or above.
 */
export function placeMenu(px: number, py: number, w: number, h: number, vw: number, vh: number): { left: number; top: number } {
  const right = px + MENU_GAP, left = px - MENU_GAP - w, below = py + MENU_GAP, above = py - MENU_GAP - h;
  const inX = (x: number) => Math.max(TIP_MARGIN, Math.min(x, vw - w - TIP_MARGIN));
  const inY = (y: number) => Math.max(TIP_MARGIN, Math.min(y, vh - h - TIP_MARGIN));
  if (right + w + TIP_MARGIN <= vw) return { left: right, top: inY(py) };
  if (left >= TIP_MARGIN) return { left, top: inY(py) };
  return { left: inX(px - w / 2), top: below + h + TIP_MARGIN <= vh || above < TIP_MARGIN ? below : above };
}

export interface Box { left: number; top: number; right: number; bottom: number }
/** A slip stands this far from the window it speaks of, and leaves this much free under it (the action bar). */
export const TIP_BESIDE = 9;
export const TIP_FOOT = 84;
/**
 * The place of a slip about something in the window `own`: beside that window, level with the pointer, on the side where it
 * fits and lies on no other window (`others`); else on a side where it fits; none has room: null (then `placeTip`).
 * It never lies on `hero` (you, in the middle of the view): over or under them where that has room, else past them.
 */
export function placeBeside(py: number, w: number, h: number, vw: number, vh: number, own: Box, others: readonly Box[], hero: Box | null = null): { left: number; top: number } | null {
  const sides = [own.left - TIP_BESIDE - w, own.right + TIP_BESIDE].filter((x) => x >= TIP_MARGIN && x + w + TIP_MARGIN <= vw);
  if (!sides.length) return null;
  const top = Math.max(TIP_MARGIN, Math.min(vh - TIP_FOOT - h, py - h / 2));
  const on = (b: Box, x: number, y: number) => x < b.right && x + w > b.left && y < b.bottom && y + h > b.top;
  const left = sides.find((x) => !others.some((b) => on(b, x, top))) ?? sides[0];
  const at = (x: number, y: number) => ({ left: Math.round(x), top: Math.round(y) });
  // (a window over the middle hides you already)
  if (!hero || !on(hero, left, top) || others.some((b) => b.left < hero.right && b.right > hero.left && b.top < hero.bottom && b.bottom > hero.top)) return at(left, top);
  const over = hero.top - TIP_BESIDE - h, under = hero.bottom + TIP_BESIDE;
  if (over >= TIP_MARGIN) return at(left, over);
  if (under + h <= vh - TIP_FOOT) return at(left, under);
  const past = left < own.left ? hero.left - TIP_BESIDE - w : hero.right + TIP_BESIDE;
  return at(past >= TIP_MARGIN && past + w + TIP_MARGIN <= vw ? past : left, top);
}
/** Where you stand on the screen: the view is centred on you. */
export const heroBox = (vw: number, vh: number): Box => ({ left: vw / 2 - 30, right: vw / 2 + 30, top: vh / 2 - 66, bottom: vh / 2 + 24 });

export function placeTip(px: number, py: number, w: number, h: number, vw: number, vh: number): { left: number; top: number } {
  const maxLeft = vw - w - TIP_MARGIN;
  let left = px + TIP_GAP;
  if (left > maxLeft) {
    const flipped = px - TIP_GAP - w;
    // flip when the left side has room; on a window narrower than both sides just keep it on screen
    left = flipped >= TIP_MARGIN ? flipped : maxLeft;
  }
  left = Math.max(TIP_MARGIN, Math.min(left, Math.max(TIP_MARGIN, maxLeft)));
  const top = Math.max(TIP_MARGIN, Math.min(vh - h - TIP_MARGIN, py - h / 2));
  return { left: Math.round(left), top: Math.round(top) };
}
