import { cut, gouge, hand, path, ring, round, type Pt } from '../knife';
import { INK, KEY, layers, p, type Sheet } from '../sheets';

/** A trunk sawn through: its rings around the total in the head, bark down the left, the rows on its black. `n`: how many
 *  rings it has grown. The way out stands in the corner, right of the rings. */
const HEART: Pt = [132, 46], R = 84, HEAD = 104;
export const skills: Sheet = ({ w, h, n }) => {
  const r = hand(37), [cx, cy] = [w - HEART[0], HEART[1]];
  const crown: Pt[] = [];
  for (let i = 0; i <= 10; i++) { const a = Math.PI * (1.17 + (i / 10) * 0.66); crown.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R]); }
  const bark: Pt[] = [];
  for (let y = h - 14; y > 60; y -= 36 + r() * 34) bark.push([-8 - r() * 8, y], [4, y - 10 - r() * 6]);
  const under = p(path(cut([[-7, 4], [w * 0.4, -3], [w + 5, 2], [w + 4, h * 0.6], [w + 7, h + 5], [w * 0.5, h + 8], [2, h + 5]], r, 90, 2)) + path([...crown.map(([x, y]) => [x + (x - cx) * 0.06 - 3, y + (y - cy) * 0.06] as Pt), [cx + R, HEAD], [cx - R, HEAD]]), KEY);
  const ink = p(path([[-5, 26], [16, 1], [cx - R * 0.8, 5], ...crown, [cx + R * 0.93, 3], [w - 1, 5], [w - 2, HEAD - 14], [w * 0.62, HEAD], [w * 0.3, HEAD - 6], [9, HEAD + 4], [9, h * 0.5], [7, h - 4], ...bark]), INK);
  let key = '', at = 61;
  for (let i = 0; i < n && at < R - 4; i++) { key += p(ring(cx, cy, at, 2.4 + r() * 2.6, r), KEY, 'evenodd'); at += 5 + r() * 3; }
  for (const a of [2.7, 3.7, 5.6]) key += p(gouge(cx + Math.cos(a) * 50, cy + Math.sin(a) * 50, cx + Math.cos(a + 0.05) * (72 + r() * 10), cy + Math.sin(a + 0.05) * (72 + r() * 10), 7, 0.1), KEY);
  key += p(path(round(cx, cy, 54, 14, r, 0.03)), KEY);
  return layers(under, ink, key);
};
