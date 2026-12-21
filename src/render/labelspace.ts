/** Soft 10px inset for outlined text. Leave room for its stroke before any ink appears. */
export function labelOpacity(left: number, top: number, right: number, bottom: number, width: number, height: number): number {
  const margin = Math.min(left, top, width - right, height - bottom);
  return Math.min(1, Math.max(0, (margin - 2) / 10));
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
