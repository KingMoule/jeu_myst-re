import { cut, fan, gouge, hand, path, type Pt } from '../knife';
import { CHALK, INK, INK2, KEY, layers, p, type Sheet } from '../sheets';

/** The fire's side in colour, breaking out over the top; the rest is black, and the anvil comes out of the black. */
const FORGE_L = 268, BRICK = 'var(--i-brick)';
/** How wide the fire stands: it draws itself in when the window is narrow, so that the list keeps its line. */
const fireWidth = (w: number): number => (w < 740 ? 204 : FORGE_L);
/** Where the anvil's face lies: higher in a low window, so that what the piece asks for is read whole under it. */
const anvilAt = (h: number): number => Math.round(Math.max(150, Math.min(336, h - 246)));
/** One tongue of the fire, broad, from its foot up to `top`: it leans, and lets go of one lick on its lee side. */
const tongue = (x: number, half: number, top: number, lean: number, foot: number): Pt[] => {
  const H = foot - top;
  return [[x - half, foot], [x - half * 1.02, foot - H * 0.34], [x - half * 0.62 + lean * 0.2, foot - H * 0.62], [x - half * 0.3 + lean * 0.7, foot - H * 0.82], [x + lean, top], [x + half * 0.2 + lean * 0.6, foot - H * 0.74], [x + half * 0.5 + lean * 0.2, foot - H * 0.55], [x + half * 0.92, foot - H * 0.66], [x + half * 0.86, foot - H * 0.38], [x + half, foot]];
};
export const forge: Sheet = ({ w, h }) => {
  const r = hand(23), L = FORGE_L, ay = anvilAt(h), foot = ay + 58;
  const k = fireWidth(w) / L, narrow = (s: string): string => (k < 1 ? `<g transform="scale(${k.toFixed(3)} 1)">${s}</g>` : s);
  const under = p(path(cut([[-8, 6], [40, -10], [L * k, -2], [w * 0.7, -7], [w + 8, 0], [w + 5, h * 0.5], [w + 10, h + 6], [w * 0.5, h + 10], [-4, h + 7], [-9, h * 0.6]], r, 80, 2.6)), KEY);
  const flames = (list: readonly [number, number, number, number][], c: string): string => list.map(([x, half, top, lean]) => p(path(cut(tongue(x, half, top, lean, foot), r, 60, 1.6)), c)).join('');
  const ink = narrow(
    p(path([[1, ay - 70], [L - 5, ay - 60], [L - 8, foot], [2, foot + 3]]), BRICK)
    + flames([[44, 46, 2, -10], [132, 74, -42, 16], [222, 42, 6, 14]], BRICK)
    + flames([[72, 52, 42, 10], [176, 62, 14, -12]], INK)
    + flames([[132, 66, ay - 150, 12]], INK2));
  // the anvil: face, horn out over the edge, waist, and the black it stands in
  let key = p(path([[-26, ay - 3], [18, ay - 14], [232, ay - 16], [L + 4, ay - 12], [L + 4, ay + 8], [222, ay + 14], [196, ay + 30], [192, ay + 46], [L + 2, ay + 60], [L + 2, h + 4], [-4, h + 3], [-6, ay + 62], [66, ay + 47], [64, ay + 30], [40, ay + 16], [4, ay + 10]]), KEY);
  key += p(gouge(6, ay - 5, 226, ay - 9, 4, 0.7), CHALK) + p(gouge(-16, ay - 1, 30, ay + 6, 3, 0.6), CHALK) + p(fan([74, ay + 22], [88, ay + 22], [72, ay + 48], [82, ay + 48], 3, 3, r), INK) + p(fan([176, ay + 20], [190, ay + 20], [180, ay + 46], [190, ay + 46], 3, 3, r), INK);
  key = narrow(key);
  // the plain edge, down the far side
  // (printed the other way round: the list where one starts to read, the fire beside the sack, clear of the health frame)
  return `<g transform="translate(${w}) scale(-1 1)">${layers(under, ink, key)}</g>`;
};
forge.vars = (w, h) => ({ '--piece': `${anvilAt(h) > 290 ? 176 : 128}px`, '--title': `${w < 740 ? 66 : 84}px`, '--fire': `${fireWidth(w)}px`, '--anvil': `${anvilAt(h)}px` });
