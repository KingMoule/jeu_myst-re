/** A name to write on the map: its mark's middle, and how far the mark reaches (`gap`). `w`: how wide the words are, in pixels.
 *  `first`: laid before every other (you and your goal); `ground`: its slip's colour when it is not black. */
export interface MapName { text: string; x: number; y: number; gap: number; w: number; first?: boolean; ground?: string }

/**
 * Where each name of the map goes, as the top left of its slip: over its mark, else under, at a side or at a corner, inside
 * the sheet. No two ever lie on each other: the name nearest to (x0, y0), the player, takes its spot first, and one that has
 * no room left is not written (its mark stays).
 */
export function layNames(names: MapName[], x0: number, y0: number, W: number, H: number, h: number): { n: MapName; x: number; y: number }[] {
  const far = (n: MapName) => (n.x - x0) ** 2 + (n.y - y0) ** 2;
  const laid: { n: MapName; x: number; y: number }[] = [];
  for (const n of [...names].sort((a, b) => +!!b.first - +!!a.first || far(a) - far(b))) {
    const { w, gap: g } = n, L = n.x - g - w, R = n.x + g, U = n.y - g - h, D = n.y + g;
    for (const [px, py] of [[n.x - w / 2, U], [n.x - w / 2, D], [R, n.y - h / 2], [L, n.y - h / 2], [R, U], [L, U], [R, D], [L, D]]) {
      const x = Math.max(4, Math.min(W - w - 4, px)), y = Math.max(4, Math.min(H - h - 4, py));
      // (two slips keep a hair of land between them)
      if (laid.some((o) => x < o.x + o.n.w + 2 && x + w + 2 > o.x && y < o.y + h + 2 && y + h + 2 > o.y)) continue;
      // (nor does one hide your mark or your goal's)
      if (laid.some(({ n: o }) => o.first && x < o.x + o.gap / 2 && x + w > o.x - o.gap / 2 && y < o.y + o.gap / 2 && y + h > o.y - o.gap / 2)) continue;
      laid.push({ n, x, y });
      break;
    }
  }
  return laid;
}
