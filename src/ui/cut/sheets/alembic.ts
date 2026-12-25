/**
 * The Alembic: the list at the left on soot, draughts by group.
 * The plate is the flask, its beak out over the edge; the draught in hand is what the glass holds.
 * The one large thing is the title; the needs stand under the flask.
 */
import { gouge, path, ring, type Pt } from '../knife';
import { CHALK, INK, KEY, p, type Sheet } from '../sheets';
import { plateVars, station } from './station';

export const alembic: Sheet = (room) =>
  station(room, 127, (_h, r) => {
    const belly = (g: number): Pt[] => {
      const out: Pt[] = [[108 - g, 74], [110 - g, 10], [104 - g, -34 - g], [128, -60 - g], [172, -62 - g], [212, -44 - g], [264, 14 - g], [294 + g, 74], [286 + g, 84 + g], [270, 80 + g], [240, 34 + g], [196, -14 + g], [172, -26 + g], [158 + g, -20 + g], [160 + g, 74]];
      for (let i = 1; i < 14; i++) { const a = -Math.PI * 0.42 + (i / 14) * Math.PI * 1.84; out.push([134 + Math.cos(a) * (112 + g), 180 + Math.sin(a) * (110 + g)]); }
      return out;
    };
    const under = p(path(belly(9)), KEY);
    const glass = p(path(belly(0)), CHALK) + p(path(belly(-6)), KEY);
    // what it holds, up to its line, and what has come over the neck
    const fill: Pt[] = [[30, 158], [70, 150], [104, 158], [150, 149], [192, 157], [238, 150]];
    for (let i = 0; i <= 12; i++) { const a = -0.24 + (i / 12) * (Math.PI + 0.46); fill.push([134 + Math.cos(a) * 101, 180 + Math.sin(a) * 99]); }
    const ink = glass + p(path(fill) + path([[262, 38], [280, 76], [272, 72], [246, 36]]) + path([[288, 96], [296, 114], [289, 124], [281, 113]]), INK);
    let key = '';
    for (const [x, y, s] of [[74, 236, 9], [204, 214, 7], [186, 252, 11], [96, 262, 6], [58, 196, 6]] as const) key += ring(x, y, s, 3, r);
    const shine = gouge(46, 132, 62, 108, 7, 0.5) + gouge(116, 62, 117, -14, 5, 0.4) + gouge(222, 260, 238, 220, 6, 0.4);
    // the stand
    const foot = p(path([[36, 286], [232, 286], [240, 300], [28, 300]]), CHALK) + p(gouge(40, 293, 226, 293, 5, 0.5), KEY);
    return [under, ink, p(key, KEY) + p(shine, CHALK) + foot];
  });
alembic.vars = plateVars();
