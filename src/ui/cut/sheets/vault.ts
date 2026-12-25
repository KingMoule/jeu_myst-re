/**
 * The Vault: the strongroom's arch over the cells, its door standing open at the left with a bolt a chamber.
 * The chambers are words under the arch, the cells one black block.
 * The one large thing is how many places are free.
 */
import { cut, gouge, hand, path, ring, round, type Pt } from '../knife';
import { INK, KEY, layers, p, type Sheet } from '../sheets';

export const vault: Sheet = ({ w, h, n }) => {
  const r = hand(233), D = 58;
  const arch = (g: number): Pt[] => [[-8 - g, h + 5 + g], [-9 - g, 60], [w * 0.05 - g, 14 - g], [w * 0.2, -22 - g], [w * 0.4, -42 - g], [w * 0.6, -42 - g], [w * 0.8, -22 - g], [w * 0.95 + g, 14 - g], [w + 9 + g, 60], [w + 8 + g, h + 5 + g]];
  const leaf = (g: number): Pt[] => [[-4, 52 - g], [-D - g, 14 - g], [-D - 4 - g, h * 0.5], [-D - g, h + 8 + g], [-4, h + 4 + g]];
  const under = p(path(cut(arch(6), r, 80, 2)), KEY) + p(path(cut(leaf(6), r, 90, 1.6)), KEY);
  // the arch's stones, parted; the dark inside is the sheet
  const inner: Pt[] = [[w - 10, h + 14], [w - 9, 74], [w * 0.92, 38], [w * 0.77, 8], [w * 0.58, -9], [w * 0.42, -9], [w * 0.23, 8], [w * 0.08, 38], [9, 74], [10, h + 14]];
  let ink = p(path(arch(0)), INK) + p(path(inner), KEY) + p(path(cut(leaf(0), r, 90, 1.4)), INK), key = '';
  for (let i = 1; i < 12; i++) { const a = Math.PI * (1 + i / 12), x = w / 2 + Math.cos(a) * w * 0.53, y = 62 + Math.sin(a) * 108, u = w / 2 + Math.cos(a) * w * 0.44, v = 70 + Math.sin(a) * 76; key += gouge(x, y, u, v, 6, 0.4); }
  for (let y = 120; y < h; y += 62) key += gouge(-9, y, 11, y + 3, 5, 0.5) + gouge(w + 9, y + 24, w - 11, y + 22, 5, 0.5);
  // the door: straps, rivets, the wheel seen from the side
  for (const t of [0.16, 0.5, 0.84]) { const y = 30 + (h - 10) * t; key += path([[-D + 4, y - 9], [-3, y - 4], [-3, y + 7], [-D + 4, y + 10]]); }
  let rivet = '';
  for (const t of [0.16, 0.5, 0.84]) for (const x of [-D + 14, -D + 31, -D + 47]) rivet += path(round(x, 31 + (h - 10) * t, 3.4, 6, r));
  const bolt = Array.from({ length: Math.max(1, Math.min(5, n)) }, (_, i) => path([[-D - 15, h * 0.62 + i * 18], [-D - 1, h * 0.62 + i * 18 - 1], [-D - 1, h * 0.62 + i * 18 + 9], [-D - 14, h * 0.62 + i * 18 + 9]])).join('');
  const wheel = p(ring(-D / 2 - 1, h * 0.33, 19, 6, r), KEY, 'evenodd') + p(path([[-D / 2 - 18, h * 0.33 - 3], [-D / 2 + 16, h * 0.33 - 3], [-D / 2 + 16, h * 0.33 + 3], [-D / 2 - 18, h * 0.33 + 3]]) + path([[-D / 2 - 4, h * 0.33 - 17], [-D / 2 + 2, h * 0.33 - 17], [-D / 2 + 2, h * 0.33 + 17], [-D / 2 - 4, h * 0.33 + 17]]), KEY);
  ink = `${p(bolt, KEY)}${ink}`;
  return layers(under, ink, p(key, KEY) + p(rivet, INK) + wheel);
};
