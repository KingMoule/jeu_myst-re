/**
 * The contract board's sheet: black boards between two posts, under a little roof. The name is on the paper nailed over
 * everything else; `n` older notices hang under the board's edge, where they have been left.
 */
import { cut, gouge, hand, path, round, type Pt } from '../knife';
import { CHALK, INK, KEY, p } from '../sheets';

export function contracts({ w, h }: { w: number; h: number; n: number }): string {
  const r = hand(41);
  const post = (x: number, lean: number): Pt[] => [[x - 11, -30], [x + 10, -33], [x + 12, h * 0.5], [x + 11 + lean, h + 22], [x - 12 + lean, h + 24], [x - 13, h * 0.4]];
  const box: Pt[] = [[-3, -20], [w * 0.5, -22], [w + 4, -20], [w + 2, h * 0.5], [w + 5, h + 3], [w * 0.5, h + 6], [-5, h + 2], [-3, h * 0.6]];
  const under = p(path(cut(post(8, -3), r, 90, 2)) + path(cut(post(w - 8, 3), r, 90, 2)), KEY) + p(path(cut(box, r, 80, 2.2)), KEY);
  // the roof: one plank in ink, its shingles cut out of it, over a black one
  const roof = (d: number): Pt[] => [[-26 + d, -20 - d], [-10 + d, -44 - d], [w * 0.5, -49 - d], [w + 10 - d, -43 - d], [w + 27 - d, -18 - d], [w * 0.5, -23 - d]];
  let ink = p(path(cut(roof(0), r, 80, 2)), INK), key = '';
  for (let x = 6; x < w; x += 27 + r() * 11) key += p(gouge(x, -44 - r() * 3, x + (x - w / 2) * 0.03, -21, 5, 0.6), KEY);
  const eave = p(path(cut([[-31, -13], [-26, -22], [w * 0.5, -26], [w + 27, -21], [w + 32, -11], [w * 0.5, -17]], r, 80, 2)), KEY);
  // the paper: a corner torn, a corner lifting, two nails (contracts.css has the name's size for the narrower one)
  const e = w < 640 ? 364 : 428;
  const paper = (g: number): Pt[] => [[13 - g, 2 - g], [e / 2, -4 - g], [e - 4 + g, 1 - g], [e + g, 40], [e - 9 + g, 60 + g], [e - 32, 69 + g], [e / 2 + 16, 65 + g], [26, 71 + g], [21 - g, 58 + g], [12 - g, 55 + g]];
  ink += `<g class="cut-slip">${p(path(cut(paper(0).map(([x, y]) => [x + 7, y + 7] as Pt), r, 70, 1.8)), INK)}</g>`;
  key += eave + p(path(cut(paper(0), r, 70, 1.6)), CHALK) + p(path([[e - 32, 69], [e - 25, 51], [e - 9, 60]]), KEY) + p(path(round(26, 13, 4.6, 7, r, 0.12)) + path(round(e - 19, 12, 4.6, 7, r, 0.12)), KEY);
  key += p(gouge(6, 96, 8, h - 20, 4, 0.4) + gouge(w - 6, 90, w - 8, h - 30, 4, 0.6), INK);
  return `<g class="cut-under">${under}</g><g class="cut-ink">${ink}</g><g class="cut-key">${key}</g>`;
}
