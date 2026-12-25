/**
 * The first page: Brindlehollow at the end of its road, printed in the season's two inks. The whole screen is the block.
 * 1. The name stands across the sky; under it the town is black against a low sun, one window in five lit.
 * 2. The road comes down the black foreground to whoever is reading, and stops at the slip where a name is written.
 * 3. While the realm is made ready the same page stays up, and the thick mark fills along the slip's foot.
 */
import { cut, fan, gouge, hand, path, round, type Pt } from '../knife';
import { CHALK, INK, INK2, KEY, layers, p, type Sheet } from '../sheets';

export const title: Sheet = ({ w, h }) => {
  const r = hand(101), u = h / 720, gy = h * 0.66, sx = w * 0.66, sy = gy - 96 * u, R = 118 * u;
  const sky = p(`M0 0H${w}V${h}H0Z`, INK);
  // a low sun, and the brindle of the town's walls across a wide sky: a few groups of slanted strokes, all leaning one way
  let light = '';
  for (const [x, y, n, high] of [[0.07, 0.43, 4, 74], [0.27, 0.36, 5, 96], [0.44, 0.47, 3, 60], [0.85, 0.35, 5, 92]])
    for (let i = 0; i < n; i++) {
      const k = high * u * (0.6 + 0.4 * Math.sin(((i + 0.8) / (n + 0.6)) * Math.PI)), bx = w * x + (i - (n - 1) / 2) * 27 * u + r() * 5 * u, by = h * y + r() * 8 * u;
      light += gouge(bx - k * 0.42, by + k * 0.5, bx + k * 0.42, by - k * 0.5, (14 + r() * 5) * u, 0.36);
    }
  const sun = p(light, INK2) + p(path(round(sx, sy, R, 22, r, 0.018)), CHALK);
  // two ridges, each cut with the grain of its slope
  const ridge = (base: number, amp: number, n: number, seed: number): Pt[] => {
    const q = hand(seed), pts: Pt[] = [[-10, h]];
    for (let i = 0; i <= n; i++) pts.push([(i / n) * (w + 20) - 10 + (q() - 0.5) * (w / n) * 0.5, base - amp * (0.25 + q() * 0.75) * (i % 2 ? 1 : 0.45)]);
    return [...pts, [w + 60, base], [w + 60, h]];
  };
  const far = ridge(gy - 58 * u, 104 * u, 9, 7), near = ridge(gy - 22 * u, 66 * u, 13, 19);
  let hills = p(path(far), INK2);
  for (let i = 1; i < far.length - 2; i++) hills += p(fan(far[i], [(far[i][0] + far[i + 1][0]) / 2, (far[i][1] + far[i + 1][1]) / 2], [far[i][0] + 26 * u, gy], [far[i][0] + 90 * u, gy], 5, 9 * u, r), INK);
  hills += p(path(near), KEY);
  // the town: gables shoulder to shoulder, the bell tower, the forge's stack
  let town = '', lit = '';
  const T0 = sx - 250 * u, T1 = sx + 270 * u;
  const window = (x: number, y: number, s = 1) => { lit += path([[x - 4 * u * s, y - 6 * u * s], [x + 4.4 * u * s, y - 7 * u * s], [x + 4 * u * s, y + 6 * u * s], [x - 4.6 * u * s, y + 5 * u * s]]); };
  for (let x = T0, i = 0; x < T1; i++) {
    const b = (46 + r() * 40) * u, t = 1 - Math.abs((x + b / 2 - sx) / (290 * u)), e = (26 + t * 40 + r() * 14) * u, g = (22 + r() * 18) * u, lean = (r() - 0.5) * 10 * u;
    town += path([[x - 3 * u, gy + 8], [x, gy - e], [x - 7 * u, gy - e + 2 * u], [x + b / 2 + lean, gy - e - g], [x + b + 6 * u, gy - e + 1 * u], [x + b - 1 * u, gy - e], [x + b + 2 * u, gy + 8]]);
    if (i % 3 === 1) town += path([[x + b * 0.7, gy - e - g * 0.2], [x + b * 0.71, gy - e - g - 7 * u], [x + b * 0.86, gy - e - g - 8 * u], [x + b * 0.86, gy - e]]);
    if (r() < 0.62) window(x + b * 0.35, gy - e * 0.55);
    if (r() < 0.4) window(x + b * 0.68, gy - e * 0.5);
    x += b * 0.92;
  }
  const bx = sx - 34 * u;
  town += path([[bx - 21 * u, gy], [bx - 17 * u, gy - 150 * u], [bx - 27 * u, gy - 152 * u], [bx - 24 * u, gy - 164 * u], [bx + 2 * u, gy - 212 * u], [bx + 25 * u, gy - 163 * u], [bx + 27 * u, gy - 151 * u], [bx + 17 * u, gy - 150 * u], [bx + 20 * u, gy]]) + gouge(bx + 2 * u, gy - 208 * u, bx + 3 * u, gy - 244 * u, 5 * u, 0.1) + path([[bx + 3 * u, gy - 242 * u], [bx + 30 * u, gy - 235 * u], [bx + 22 * u, gy - 230 * u], [bx + 31 * u, gy - 223 * u], [bx + 3 * u, gy - 222 * u]]);
  window(bx - 1 * u, gy - 128 * u, 1.7);
  // the ground, and the road that comes down it
  const ground: Pt[] = [[-10, gy - 4 * u], [w * 0.22, gy + 6 * u], [w * 0.5, gy - 2 * u], [w * 0.8, gy + 4 * u], [w + 10, gy - 6 * u], [w + 10, h + 10], [-10, h + 10]];
  let key = p(town, KEY) + p(path(cut(ground, r, 110, 3)), KEY) + p(lit, INK2);
  const mouth = sx - 6 * u, fx = w * 0.5, bend = sx - 90 * u;
  key += p(path([[mouth - 5 * u, gy + 2 * u], [mouth + 7 * u, gy + 2 * u], [bend + 34 * u, gy + 74 * u], [fx + 128 * u, gy + 150 * u], [fx + 210 * u, h + 10], [fx - 190 * u, h + 10], [fx - 64 * u, gy + 152 * u], [bend - 28 * u, gy + 78 * u]]), INK2);
  for (let i = 0; i < 7; i++) { const t = 0.12 + i * 0.125 + r() * 0.04, y = gy + (h - gy) * t, x = mouth + (fx - mouth) * Math.min(1, t * 1.5), l = 14 * u + 120 * u * t; key += p(gouge(x - l + r() * 20, y, x + l * 0.5, y + 6 * u, (3 + t * 8) * u, 0.4), KEY); }
  // the fields either side: rows cut toward the town
  for (const [a, b, c, d] of [[0.02, 0.17, 0.30, 0.38], [0.19, 0.30, 0.42, 0.46], [0.76, 0.86, 0.60, 0.64], [0.88, 1.0, 0.68, 0.76]]) key += p(fan([w * c, gy + 26 * u], [w * d, gy + 26 * u], [w * a, h - 26 * u], [w * b, h - 26 * u], 5, 7 * u, r), INK);
  return layers(sky + sun, hills, key);
};
