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

export function placeTip(px: number, py: number, w: number, h: number, vw: number, vh: number): { left: number; top: number } {
  const maxLeft = vw - w - TIP_MARGIN;
  let left = px + TIP_GAP;
  if (left > maxLeft) {
    const flipped = px - TIP_GAP - w;
    // flip when the left side has room; on a window narrower than both sides (phones) just keep it on screen
    left = flipped >= TIP_MARGIN ? flipped : maxLeft;
  }
  left = Math.max(TIP_MARGIN, Math.min(left, Math.max(TIP_MARGIN, maxLeft)));
  const top = Math.max(TIP_MARGIN, Math.min(vh - h - TIP_MARGIN, py - h / 2));
  return { left: Math.round(left), top: Math.round(top) };
}

/**
 * A tooltip and a menu on one narrow screen (a long press on a phone): the tooltip above the menu, or below it; where
 * neither has the room, the tooltip at the top and the menu under it, as far down as the screen goes. Their tops.
 */
export function besideMenu(top: number, h: number, tipH: number, vh: number): { menu: number; tip: number } {
  if (top - TIP_MARGIN - tipH >= TIP_MARGIN) return { menu: top, tip: top - TIP_MARGIN - tipH };
  if (top + h + TIP_MARGIN + tipH <= vh - TIP_MARGIN) return { menu: top, tip: top + h + TIP_MARGIN };
  return { menu: Math.max(TIP_MARGIN, Math.min(TIP_MARGIN * 2 + tipH, vh - h - TIP_MARGIN)), tip: TIP_MARGIN };
}
