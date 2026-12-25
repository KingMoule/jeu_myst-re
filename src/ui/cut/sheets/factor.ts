/**
 * The Factor's Counter: a pair of scales stands on the counter, over the prices.
 * One row a good: its name and the town price, then what the factor asks and what he pays.
 * The large figures are the two prices of a row, one column each.
 */
import { cut, fan, gouge, hand, path, round } from '../knife';
import { INK, INK2, KEY, layers, p, type Sheet } from '../sheets';

export const factor: Sheet = ({ w, h }) => {
  const r = hand(229), cx = w * 0.66, arm = Math.min(140, w * 0.22), by = -58;
  const box = p(path(cut([[-7, 2], [w * 0.5, -5], [w + 7, 1], [w + 5, h * 0.5], [w + 8, h + 5], [w * 0.5, h + 9], [-6, h + 5], [-9, h * 0.5]], r, 90, 2.2)), KEY);
  const pan = (x: number, y: number, g: number): string => path([[x - 46 - g, y - g], [x + 46 + g, y - g], [x + 30 + g, y + 17 + g], [x - 30 - g, y + 17 + g]]);
  const [lx, ly, rx, ry] = [cx - arm, 12, cx + arm, -2];
  const beam = (g: number): string => path([[lx - 9 - g, by + 13 - g], [cx - 8, by - 4 - g], [cx + 8, by - 5 - g], [rx + 9 + g, by - 6 - g], [rx + 9 + g, by + 2 + g], [cx, by + 10 + g], [lx - 9 - g, by + 21 + g]]);
  const post = (g: number): string => path([[cx - 7 - g, 60], [cx - 5 - g, by], [cx, by - 20 - g], [cx + 5 + g, by], [cx + 7 + g, 60]]);
  const cords = (g: number): string => gouge(lx, by + 15, lx - 42, ly, 4 + g, 0.5) + gouge(lx, by + 15, lx + 42, ly, 4 + g, 0.5) + gouge(rx, by - 1, rx - 42, ry, 4 + g, 0.5) + gouge(rx, by - 1, rx + 42, ry, 4 + g, 0.5);
  const under = box + p(beam(7) + post(7) + pan(lx, ly, 7) + pan(rx, ry, 7) + cords(12), KEY);
  const load = path([[lx - 28, ly - 2], [lx - 20, ly - 24], [lx + 2, ly - 30], [lx + 22, ly - 20], [lx + 30, ly - 2]]);
  const coins = [0, 1, 2].map((i) => path([[rx - 19 + i * 2, ry - 9 - i * 8], [rx + 17 + i, ry - 10 - i * 8], [rx + 18 + i, ry - 3 - i * 8], [rx - 20 + i * 2, ry - 2 - i * 8]])).join('');
  return layers(under, p(load, KEY) + p(load, INK2) + p(coins, INK2) + p(beam(0) + post(0) + pan(lx, ly, 0) + pan(rx, ry, 0) + cords(0), INK), p(gouge(lx - 34, ly + 6, lx + 30, ly + 7, 4, 0.4) + gouge(rx - 34, ry + 6, rx + 30, ry + 7, 4, 0.4) + fan([lx - 14, ly - 22], [lx + 14, ly - 22], [lx - 10, ly - 4], [lx + 18, ly - 4], 4, 4, r) + path(round(cx, by + 2, 4, 6, r)), KEY));
};
