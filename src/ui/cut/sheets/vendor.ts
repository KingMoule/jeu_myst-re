/**
 * General Goods: the shelf with what is always on it, the name on the painted board under it.
 * One row a good: name, price, buy; then what the player may sell, repair, or bring to the collector.
 * The large figure of a row is its price.
 */
import { cut, fan, gouge, hand, path, type Pt } from '../knife';
import { INK, INK2, KEY, layers, p, type Sheet } from '../sheets';
import { brindle } from './station';

export const vendor: Sheet = ({ w, h }) => {
  const r = hand(239), s = 2;
  const box = p(path(cut([[-14, s - 6], [w + 14, s - 7], [w + 15, s + 12], [w + 5, s + 16], [w + 4, h * 0.5], [w + 7, h + 5], [w * 0.5, h + 8], [-6, h + 5], [-5, h * 0.5], [-5, s + 16], [-15, s + 12]], r, 90, 1.8)), KEY);
  const things: string[] = [], tint: string[] = [], line: string[] = [];
  const put = (x: number, shape: Pt[], ink: string, marks = '') => { const q = shape.map(([a, b]) => [x + a, s - 5 + b] as Pt); things.push(path(q)); tint.push(p(path(q.map(([a, b]) => [x + (a - x) * 0.84, s - 7 + (b - s + 5) * 0.88] as Pt)), ink)); line.push(marks); };
  const at = (k: number) => w * k;
  const jar = (x: number, hh: number, ink: string) => put(x, [[-17, 2], [-20, -hh * 0.6], [-13, -hh * 0.78], [-15, -hh], [15, -hh], [13, -hh * 0.78], [20, -hh * 0.6], [17, 2]], ink, gouge(x - 14, s - hh * 0.82, x + 14, s - hh * 0.82, 5, 0.5) + gouge(x + 9, s - hh * 0.5, x + 9, s - 14, 4, 0.4));
  jar(at(0.5), 48, INK2); jar(at(0.5) + 40, 38, INK); 
  put(at(0.5) + 96, [[-26, 2], [-33, -24], [-27, -52], [27, -53], [33, -24], [26, 2]], INK, gouge(at(0.5) + 66, s - 21, at(0.5) + 126, s - 22, 6, 0.5) + gouge(at(0.5) + 70, s - 46, at(0.5) + 122, s - 46, 5, 0.5) + gouge(at(0.5) + 88, s - 44, at(0.5) + 88, s - 10, 4, 0.4) + gouge(at(0.5) + 104, s - 44, at(0.5) + 104, s - 10, 4, 0.4));
  put(at(0.5) + 164, [[-30, 2], [-34, -18], [-20, -36], [-7, -40], [-14, -56], [0, -50], [13, -57], [8, -40], [22, -35], [33, -17], [29, 2]], INK2, gouge(at(0.5) + 154, s - 44, at(0.5) + 176, s - 44, 5, 0.5) + fan([at(0.5) + 150, s - 36], [at(0.5) + 178, s - 36], [at(0.5) + 144, s - 14], [at(0.5) + 184, s - 14], 4, 4, r));
  if (w * 0.5 > 250) put(at(0.5) + 226, [[-20, 2], [-22, -6], [-15, -9], [-16, -40], [-8, -48], [-9, -60], [9, -60], [8, -48], [16, -40], [15, -9], [22, -6], [20, 2]], INK2, gouge(at(0.5) + 226, s - 38, at(0.5) + 227, s - 14, 9, 0.6));
  const board = p(path(cut([[-4, s + 16], [w + 4, s + 15], [w + 2, 92], [w * 0.5, 96], [-3, 91]], r, 90, 1.6)), INK);
  return layers(box + p(things.join(''), KEY) + `<g stroke="var(--soot)" stroke-width="7" stroke-linejoin="bevel">${p(things.join(''), KEY)}</g>`, tint.join('') + board, p(line.join('') + gouge(20, 86, w * 0.7, 89, 4, 0.4), KEY) + p(gouge(-6, s + 4, w * 0.8, s + 2, 4, 0.3), INK) + p(brindle(-5, h * 0.42), INK));
};
