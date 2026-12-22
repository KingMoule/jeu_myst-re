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
