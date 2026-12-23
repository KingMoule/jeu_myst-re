/**
 * A material's icon in the page's html: its emoji (items.ts), or a drawing for the goods no emoji shows (the two clays of
 * Kilncraft: two wet lumps, dented by hand). For html only; plain text keeps `MAT[id].icon`.
 */
import { escapeHtml } from '../core/util';
import { MAT } from '../data/items';

/** o edge, h lit, b clay, l and r shade, d a dent of the spade or a thumb, s its lit edge. */
const LUMP = [
  '................',
  '.....oooo.......',
  '...oohhhhoo.....',
  '..ohhhhhbbboo...',
  '..ohhbbbbbbbbo..',
  '.ohhbbdddbbbblo.',
  '.ohbbbbbssbbblo.',
  '.obbbbbbbbbbllo.',
  'ohhbbbbbbbooooo.',
  'ohbbbddbbohhhbbo',
  'obbbbbssohhbbblo',
  'obbbbbbbohbddblo',
  'ollbbbbbobbbssro',
  '.orllllloblbblro',
  '..oorrrroorrrro.',
  '....oooo..oooo..',
];
const PAINTS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  clay_red: { o: '#4a2016', h: '#e09a70', b: '#b0563a', l: '#8f4430', r: '#6e3324', d: '#7a3a28', s: '#cc7450' },
  clay_blue: { o: '#25323e', h: '#b4cad6', b: '#6f889c', l: '#586f82', r: '#435767', d: '#495e70', s: '#93acbc' },
};

function draw(paint: Readonly<Record<string, string>>): string {
  const d: Record<string, string> = {};
  LUMP.forEach((row, y) => {
    for (const run of row.matchAll(/([a-z])\1*/g)) d[run[1]] = `${d[run[1]] ?? ''}M${run.index} ${y}h${run[0].length}v1h-${run[0].length}z`;
  });
  return `<svg class="mat-ic" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">${Object.keys(d).map((k) => `<path fill="${paint[k]}" d="${d[k]}"/>`).join('')}</svg>`;
}
const DRAWN: ReadonlyMap<string, string> = new Map(Object.keys(PAINTS).map((id) => [id, draw(PAINTS[id])]));

export const matIcon = (id: string): string => DRAWN.get(id) ?? MAT[id].icon;

/** The same for a card's row, which names its icon only (townanswers/): the clays' own squares stand for the drawing. */
export const cardIcon = (icon: string): string => {
  for (const [id, svg] of DRAWN) if (MAT[id]?.icon === icon) return svg;
  return escapeHtml(icon);
};
