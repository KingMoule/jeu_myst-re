/**
 * Where the hover tooltip goes (pure, unit-tested). Every value is in the same units (the UI's zoomed pixels).
 * The tooltip sits to the right of the pointer; when it does not fit there it flips to the left side instead of being
 * pushed back over the pointer (which hid the hovered item and its neighbours on wide screens and right-docked panels).
 * Vertically it is centred on the pointer, then kept inside the window. It never leaves the window.
 */
export const TIP_GAP = 16;
export const TIP_MARGIN = 8;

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
