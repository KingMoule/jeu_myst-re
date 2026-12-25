/**
 * The map: the land as one block, with the knife's own edges.
 * 1. Everything is cut from the black: water stays black, the land rises out of it in two inks by how hard it is, the far cold is bare chalk.
 * 2. Woods, ash and ice are strokes in groups that follow the slope toward the town; roads are cut clean through.
 * 3. Large: the town and the place you go to. All other names wait in small words beside their marks.
 */
import { gouge, hand, path, type Pt } from '../knife';

/** Which cells are of one kind, as outlines cut straight: every staircase of tiles becomes one stroke of the knife. */
export function outlines(inside: (x: number, y: number) => boolean, w: number, h: number, slack = 1.1, least = 6): Pt[][] {
  // walk the edges with the inside on the left
  const next = new Map<number, number[]>(), W = w + 1, id = (x: number, y: number) => y * W + x;
  const edge = (a: number, b: number) => { const l = next.get(a); if (l) l.push(b); else next.set(a, [b]); };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!inside(x, y)) continue;
      if (y === 0 || !inside(x, y - 1)) edge(id(x, y), id(x + 1, y));
      if (x === w - 1 || !inside(x + 1, y)) edge(id(x + 1, y), id(x + 1, y + 1));
      if (y === h - 1 || !inside(x, y + 1)) edge(id(x + 1, y + 1), id(x, y + 1));
      if (x === 0 || !inside(x - 1, y)) edge(id(x, y + 1), id(x, y));
    }
  const out: Pt[][] = [];
  for (const [from, list] of next)
    while (list.length) {
      const pts: Pt[] = [];
      let a = from;
      do {
        pts.push([a % W, Math.floor(a / W)]);
        a = next.get(a)!.pop()!;
      } while (a !== from);
      if (pts.length < least) continue;
      const s = straighten(pts, slack);
      if (s.length > 2) out.push(s);
    }
  return out;
}
/** Fewer, straighter strokes: no point further than `slack` from where it was. */
export function straighten(ring: readonly Pt[], slack: number): Pt[] {
  // (a ring is cut at its two far ends)
  let far = 0, best = 0;
  ring.forEach(([x, y], i) => { const d = Math.hypot(x - ring[0][0], y - ring[0][1]); if (d > best) { best = d; far = i; } });
  const keep = new Set<number>([0, far]), go: [number, number][] = [[0, far], [far, ring.length]];
  while (go.length) {
    const [a, b] = go.pop()!, [ax, ay] = ring[a], [bx, by] = ring[b % ring.length], l = Math.hypot(bx - ax, by - ay) || 1;
    let at = -1, d0 = slack;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((bx - ax) * (ring[i][1] - ay) - (by - ay) * (ring[i][0] - ax)) / l; if (d > d0) { d0 = d; at = i; } }
    if (at > 0) { keep.add(at); go.push([a, at], [at, b]); }
  }
  return [...keep].sort((a, b) => a - b).map((i) => ring[i]);
}

export interface Land { w: number; h: number; zone(x: number, y: number): number; water(x: number, y: number): boolean; road(x: number, y: number): boolean; wood(x: number, y: number): boolean; fire(x: number, y: number): boolean; roof(x: number, y: number): boolean; heart: Pt }
/** The plates of the land, first to last: `ink` names one of the page's inks, `d` is in tiles. */
export function cutLand(l: Land): { ink: 'soot' | 'chalk' | 'ink' | 'ink2' | 'deep'; d: string }[] {
  const all = (f: (x: number, y: number) => boolean, slack?: number, least?: number) => outlines(f, l.w, l.h, slack, least).map(path).join('');
  const r = hand(l.w), dry = (x: number, y: number) => !l.water(x, y);
  // strokes where a thing stands thick: one for each patch of cells, lying across the way to the town
  const strokes = (f: (x: number, y: number) => boolean, step: number, len: number, w: number, turn: number) => {
    let d = '';
    for (let y = 1; y < l.h - step; y += step)
      for (let x = 1; x < l.w - step; x += step) {
        let k = 0;
        for (let v = 0; v < step; v++) for (let u = 0; u < step; u++) if (f(x + u, y + v)) k++;
        if (k < step * step * 0.3) continue;
        const cx = x + step * (0.5 + (r() - 0.5) * 0.7), cy = y + step * (0.5 + (r() - 0.5) * 0.7), a = Math.atan2(cy - l.heart[1], cx - l.heart[0]) + turn + (r() - 0.5) * 0.3, q = (len / 2) * (0.7 + (k / (step * step)) * 0.5);
        d += gouge(cx - Math.cos(a) * q, cy - Math.sin(a) * q, cx + Math.cos(a) * q, cy + Math.sin(a) * q, w * (0.7 + r() * 0.6), 0.35);
      }
    return d;
  };
  // a yard laid wide is a built place, not a way: what four by four road tiles cover
  const yard = new Uint8Array(l.w * l.h);
  for (let y = 0; y < l.h - 3; y++)
    for (let x = 0; x < l.w - 3; x++) {
      let full = true;
      for (let k = 0; k < 16 && full; k++) full = l.road(x + (k & 3), y + (k >> 2));
      if (full) for (let k = 0; k < 16; k++) yard[(y + (k >> 2)) * l.w + x + (k & 3)] = 1;
    }
  const built = (x: number, y: number) => l.roof(x, y) || yard[y * l.w + x] === 1;
  const zone = (...n: number[]) => all((x, y) => dry(x, y) && n.includes(l.zone(x, y)), 1.2, 14);
  const at = (f: (x: number, y: number) => boolean, ...n: number[]) => (x: number, y: number) => dry(x, y) && n.includes(l.zone(x, y)) && f(x, y);
  return [
    { ink: 'chalk', d: all(dry, 1.2, 14) },
    { ink: 'deep', d: strokes(at(l.wood, 4), 4, 5, 1.6, 0.9) },
    { ink: 'ink2', d: zone(3) },
    { ink: 'soot', d: strokes(at((x, y) => l.wood(x, y) || l.fire(x, y), 3), 3, 4.6, 1.8, 0.35) },
    { ink: 'deep', d: zone(2) },
    { ink: 'soot', d: strokes(at(l.wood, 2), 4, 5.4, 1.8, 0.9) },
    { ink: 'ink', d: zone(0, 1) },
    { ink: 'soot', d: strokes(at(l.wood, 0, 1), 4, 4.8, 1.5, 0.9) },
    { ink: 'chalk', d: all((x, y) => l.road(x, y) && !yard[y * l.w + x], 1.05, 8) },
    { ink: 'soot', d: all(built, 0.7, 4) },
  ];
}
