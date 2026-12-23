/** Soft 10px inset for outlined text. Leave room for its stroke before any ink appears. */
export function labelOpacity(left: number, top: number, right: number, bottom: number, width: number, height: number): number {
  const margin = Math.min(left, top, width - right, height - bottom);
  return Math.min(1, Math.max(0, (margin - 2) / 10));
}

/** How far a held name stays off the screen's edges (px): there its own fade is over. */
export const HOLD_EDGE = 13;

/**
 * Holds a service's name on the screen while its door is in view, for its roof may be past the edge: moves the box
 * (left, top, right, bottom) inward by `dx`, `dy` and gives the name's opacity. `roof`: a building's, held at the top
 * edge too (a low thing's name is by its foot: it leaves with it). Under a door too near an edge the name fades.
 */
export function holdName(left: number, top: number, right: number, bottom: number, doorX: number, doorY: number, roof: boolean, width: number, height: number, out: { dx: number; dy: number; edge: number }) {
  out.dx = left < HOLD_EDGE ? HOLD_EDGE - left : right > width - HOLD_EDGE ? width - HOLD_EDGE - right : 0;
  out.dy = roof && top < HOLD_EDGE ? HOLD_EDGE - top : 0;
  // (the door must stand clear of the held name)
  const clear = out.dy ? bottom + out.dy + 8 : 0;
  const door = Math.min(doorX, width - doorX, height - doorY, doorY - clear);
  const own = labelOpacity(left, top, right, bottom, width, height);
  const held = Math.min(labelOpacity(left + out.dx, top + out.dy, right + out.dx, bottom + out.dy, width, height), Math.min(1, Math.max(0, (door - 4) / 24)));
  out.edge = Math.max(own, held);
}

/** A name moves this far at most to come out from under the HUD (px; a building is wide, a sign is not), and keeps this gap to it. */
const HUD_MOST = 120;
const HUD_SIGN = 64;
const HUD_GAP = 4;

/**
 * A held name (its box as `holdName` left it, its door at (doorX, doorY)) that lies under a panel of the HUD: the
 * shortest way out, down (a building's name, while its door stands clear under it), up or to a side, added to `out`. No way
 * near enough, one that ends under another panel or off the screen, or a door that is itself under a panel: left where it is.
 */
export function clearHud(left: number, top: number, right: number, bottom: number, doorX: number, doorY: number, roof: boolean, width: number, rects: readonly { x: number; y: number; w: number; h: number }[], out: { dx: number; dy: number }) {
  const under = (dx: number, dy: number, gap: number) => rects.find((r) => left + dx < r.x + r.w + gap && right + dx > r.x - gap && top + dy < r.y + r.h + gap && bottom + dy > r.y - gap);
  const r = under(0, 0, HUD_GAP);
  if (!r || rects.some((q) => doorX > q.x && doorX < q.x + q.w && doorY > q.y && doorY < q.y + q.h)) return;
  let best = roof ? HUD_MOST : HUD_SIGN;
  let bx = 0;
  let by = 0;
  const way = (dx: number, dy: number, fits: boolean) => {
    const far = Math.abs(dx) + Math.abs(dy);
    if (fits && far <= best && !under(dx, dy, 0)) ((best = far), (bx = dx), (by = dy));
  };
  const down = r.y + r.h + HUD_GAP - top;
  way(0, down, roof && bottom + down + 8 <= doorY);
  const up = r.y - HUD_GAP - bottom;
  way(0, up, top + up >= HOLD_EDGE);
  const west = r.x - HUD_GAP - right;
  way(west, 0, left + west >= HOLD_EDGE);
  const east = r.x + r.w + HUD_GAP - left;
  way(east, 0, right + east <= width - HOLD_EDGE);
  out.dx += bx;
  out.dy += by;
}

// On a crowded screen most pairs cannot overlap vertically. Store each rectangle once,
// by its top edge. A query only visits bands that could reach it, even for tall tags.
const BAND = 32;

export class LabelSpace {
  private bands: number[][] = [];
  private tallest = 0;
  tests = 0;

  clear() {
    for (const band of this.bands) if (band) band.length = 0;
    this.tallest = this.tests = 0;
  }

  reserve(x0: number, y0: number, x1: number, y1: number, badge = false) {
    const index = Math.max(0, Math.floor(y0 / BAND));
    const band = (this.bands[index] ??= []);
    band.push(x0, y0, x1, y1, badge ? 1 : 0);
    this.tallest = Math.max(this.tallest, y1 - y0);
  }

  fits(x0: number, y0: number, x1: number, y1: number, ignoreBadges = false) {
    const last = Math.min(this.bands.length - 1, Math.max(0, Math.floor(y1 / BAND)));
    for (let j = Math.max(0, Math.floor((y0 - this.tallest) / BAND)); j <= last; j++) {
      const band = this.bands[j];
      if (!band) continue;
      for (let i = 0; i < band.length; i += 5) {
        if (ignoreBadges && band[i + 4]) continue;
        this.tests++;
        if (x0 < band[i + 2] && x1 > band[i] && y0 < band[i + 3] && y1 > band[i + 1]) return false;
      }
    }
    return true;
  }
}

/**
 * How far (px, whole lines of `step`) a plate goes up (-) or down (+) to lie on nothing booked in `space`, nearest first;
 * `was`, where it was sent the last time, is kept while it does. Nowhere within `most` lines: 0.
 */
export function clearShift(space: LabelSpace, x0: number, y0: number, x1: number, y1: number, step: number, most: number, was: number, height: number): number {
  const clear = (d: number) => y0 + d >= 0 && y1 + d <= height && space.fits(x0, y0 + d, x1, y1 + d);
  if (clear(0)) return 0;
  if (was && Math.abs(was) <= most * step && clear(was)) return was;
  for (let n = 1; n <= most; n++) {
    if (clear(-n * step)) return -n * step;
    if (clear(n * step)) return n * step;
  }
  return 0;
}

/**
 * How far (px) a plate goes sideways so that no panel of the HUD in `rects` cuts its words, nor the screen's edge: away from the panel
 * by the shorter way, if the plate then fits between the edges (it does not: the left end of its words is what stays in sight).
 */
export function slideClear(x0: number, y0: number, x1: number, y1: number, width: number, rects: readonly { x: number; y: number; w: number; h: number }[]): number {
  let lo = 4, hi = width - 4;
  const mid = (x0 + x1) / 2;
  for (const r of rects) {
    if (y0 >= r.y + r.h || y1 <= r.y) continue;
    if (r.x + r.w / 2 > mid) hi = Math.min(hi, r.x - 4);
    else lo = Math.max(lo, r.x + r.w + 4);
  }
  return Math.round(Math.max(lo - x0, Math.min(0, hi - x1)));
}
