/**
 * What the sheets of the stations and the town's windows share (docs/design/menus-cut.md): the inks, the three layers, the
 * calm sheet of soot with a station's tool at its right (`PLATE` wide, the piece in hand 128 px about `PIECE`), and the
 * brindle of an edge. One window, one file beside this one, each a pure function of the window's size.
 */
import { cut, gouge, hand, path, type Pt, type Rnd } from '../knife';
import { KEY, layers, p, type Room } from '../sheets';

export const PLATE = 268;
export const PIECE: Pt = [134, 176];
/** In a low window the tool stands lower and narrower, so that what a piece asks for is read whole under it. */
export const plateWidth = (w: number, h: number): number => (w < 740 || h < 440 ? 204 : PLATE);
export const squash = (h: number): number => Math.max(0.6, Math.min(1, (h - 158) / 360));
/** What the css asks of a station's drawing: `foot` is where its words begin, in the drawing's own measures. */
export const plateVars = (foot = 336) => (w: number, h: number): Record<string, string> => {
  const k = squash(h), piece = k > 0.85 ? 128 : 96, mid = PIECE[1] * k;
  return { '--fire': `${plateWidth(w, h)}px`, '--piece': `${piece}px`, '--anvil': `${Math.round(mid + piece / 2 + 18)}px`, '--foot': `${Math.round(foot * k)}px`, '--squash': k.toFixed(3) };
};

/** The sheet of soot, calm at its edges; `tool` lays its own things at the right: what goes under, in ink, in black. */
export function station({ w, h }: Room, seed: number, tool: (h: number, r: Rnd) => [under: string, ink: string, key: string]): string {
  const r = hand(seed), L = plateWidth(w, h), k = L / PLATE, ky = squash(h);
  const at = (s: string) => `<g transform="translate(${w - L} 0) scale(${k.toFixed(3)} ${ky.toFixed(3)})">${s}</g>`;
  const sheet = p(path(cut([[-8, 1], [w * 0.3, -6], [w - L, -2], [w + 3, 0], [w + 5, h * 0.5], [w + 3, h + 5], [w * 0.5, h + 9], [-6, h + 5], [-10, h * 0.6]], r, 90, 2.2)), KEY);
  const [under, ink, key] = tool(h / ky, r);
  return layers(sheet + at(under), at(ink), at(key));
}

/** The brindle of an edge: three broad slanted strokes, on the two windows whose tool is drawn above and not at the side (field, vendor). */
export const brindle = (x: number, y: number, d = 1): string => [0, 1, 2].map((i) => gouge(x, y + i * 17, x + d * (19 - i * 2), y + i * 17 + 25, 8, 0.3)).join('');
