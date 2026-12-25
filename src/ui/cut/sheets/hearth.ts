/**
 * The Hearth: the list at the left on soot, dishes in one column, what they ask under each name.
 * The plate is the pot itself, looked into: the dish in hand swims in the broth, its name and needs on the black under it.
 * The one large thing is the title; the fire licks up its foot, over the words.
 */
import { cut, gouge, path, type Pt } from '../knife';
import { CHALK, INK, INK2, KEY, p, type Sheet } from '../sheets';
import { plateVars, station } from './station';

export const hearth: Sheet = (room) =>
  station(room, 101, (h, r) => {
    const rim: Pt[] = [[-8, 62], [4, 22], [44, -6], [100, -18], [168, -18], [224, -6], [262, 22], [278, 62]];
    // the pot swells past the window's edge; its bail stands over it, on a hook
    const under =
      p(path(cut([...rim, [292, 104], [296, h * 0.52], [288, h * 0.8], [262, h + 6], [0, h + 6], [0, 60]], r, 80, 2)), KEY) +
      p(path([[8, 26], [24, -22], [66, -58], [118, -72], [150, -72], [202, -58], [246, -22], [262, 26], [248, 26], [232, -14], [194, -45], [148, -58], [120, -58], [74, -45], [38, -14], [22, 26]]), KEY) +
      p(path([[34, h], [70, h], [62, h + 24], [46, h + 25]]) + path([[204, h], [240, h], [230, h + 25], [214, h + 24]]), KEY);
    const broth: Pt[] = [[20, 150], [18, 94], [48, 50], [96, 28], [172, 28], [220, 50], [252, 94], [250, 160], [222, 214], [172, 240], [96, 240], [46, 212]];
    // the fire's broad tongues lick up both sides of the pot, over a bed that parts it from the words
    let ink = p(path([[2, 302], [-4, 262], [8, 214], [24, 246], [36, 226], [52, 262], [78, 236], [98, 268], [134, 252], [168, 268], [192, 232], [216, 262], [234, 222], [246, 246], [262, 208], [272, 262], [266, 302], [134, 297]]), INK);
    ink += p(path([[22, 301], [30, 270], [44, 288], [66, 262], [84, 299]]) + path([[110, 298], [134, 272], [156, 298]]) + path([[180, 299], [200, 258], [220, 286], [238, 262], [248, 301]]), INK2);
    // the lip, then what simmers in it, with the light on the far side
    ink += p(path(broth.map(([x, y]) => [134 + (x - 134) * 1.06, 136 + (y - 136) * 1.07] as Pt)), KEY) + p(path(cut(broth, r, 60, 2)), INK2) + p(path(broth.map(([x, y]) => [134 + (x - 134) * 0.93, 136 + (y - 136) * 0.92] as Pt)), KEY) + p(path(cut(broth.map(([x, y]) => [134 + (x - 134) * 0.86, 142 + (y - 136) * 0.82] as Pt), r, 50, 2.4)), INK);
    let key = '';
    for (const [rad, from, n] of [[82, 0.5, 5], [80, 3.5, 5]] as const) for (let i = 0; i < n; i++) { const a = from + i * 0.42; key += gouge(134 + Math.cos(a) * rad * 1.12, 142 + Math.sin(a) * rad, 134 + Math.cos(a + 0.34) * rad * 1.12, 142 + Math.sin(a + 0.34) * rad, 5, 0.4); }
    const shine = gouge(286, 110, 285, h * 0.46, 5, 0.3) + gouge(16, 14, 58, -9, 4, 0.5) + gouge(80, -50, 128, -66, 4, 0.5);
    return [under, ink, p(key, KEY) + p(shine, CHALK)];
  });
hearth.vars = plateVars(316);
