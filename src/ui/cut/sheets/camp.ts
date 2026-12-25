/**
 * A tent by the fire, its flaps drawn back; the trade is in its mouth.
 * First what they carry, then what they would take: one row an offer, three places for one, five, all.
 * The large figure of a row is its price each.
 */
import { cut, fan, gouge, hand, path, type Pt } from '../knife';
import { INK, KEY, layers, p, type Sheet } from '../sheets';

export const camp: Sheet = ({ w, h }) => {
  const r = hand(251), m = w / 2, eave = 116;
  const out = (g: number): Pt[] => [[-22 - g, eave + g], [m - 14, -40 - g], [m + 14, -40 - g], [w + 22 + g, eave + g], [w + 8 + g, eave + 14 + g], [w + 9 + g, h + 5 + g], [-9 - g, h + 5 + g], [-8 - g, eave + 14 + g]];
  const poles = path([[m - 6, -30], [m + 30, -84], [m + 40, -78], [m + 8, -26]]) + path([[m + 6, -30], [m - 30, -88], [m - 40, -81], [m - 8, -26]]);
  const pegs = gouge(-16, eave, -52, eave + 74, 5, 0.3) + gouge(w + 16, eave, w + 52, eave + 74, 5, 0.3) + path([[-58, eave + 70], [-48, eave + 66], [-42, eave + 90], [-48, eave + 92]]) + path([[w + 58, eave + 70], [w + 48, eave + 66], [w + 42, eave + 90], [w + 48, eave + 92]]);
  const under = `<g stroke="var(--soot)" stroke-width="9">${p(poles, KEY)}</g>` + p(pegs, KEY) + p(path(cut(out(6), r, 90, 2.2)), KEY);
  // the cloth, and the dark mouth between its flaps
  const mouth: Pt[] = [[m, -14], [w - 34, eave + 2], [w - 14, eave + 30], [w - 12, h + 9], [12, h + 9], [14, eave + 30], [34, eave + 2]];
  const cloth = p(path(cut(out(0), r, 90, 1.8)), INK);
  let key = path(cut(mouth, r, 90, 1.8));
  for (const s of [-1, 1]) for (let i = 1; i < 6; i++) { const t = i / 6, x = m + s * (m + 16) * t, y = -36 + (eave + 34) * t; key += gouge(x, y, x - s * 7, y + 26 + t * 6, 6, 0.3); }
  return layers(under, p(poles, INK) + cloth, p(key, KEY) + p(fan([m - 24, -22], [m + 24, -22], [m - 16, -36], [m + 16, -36], 5, 4, r), KEY));
};
