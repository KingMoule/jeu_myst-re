/**
 * A material's icon in the page's html: its emoji (items.ts), or a drawing for the goods no emoji shows (the two clays of
 * Kilncraft: two wet lumps, dented by hand; the sinker on its line, the seedpot, the stone crock, the eel and the barbel). For html only; plain text keeps `MAT[id].icon`.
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

/** o edge, h lit, b clay, l shade, d the hole, t the line. */
const SINKER = [
  '.......tt.......',
  '.......tt.......',
  '.......tt.......',
  '.....ooddoo.....',
  '...oohhddbboo...',
  '..ohhhbbbbbbbo..',
  '..ohhbbbbbbbbo..',
  '.ohhbbbbbbbbblo.',
  '.ohbbbbbbbbbblo.',
  '.obbbbbbbbbbllo.',
  '.obbbbbbbbbbllo.',
  '..obbbbbbbblllo.',
  '..olbbbbbblllo..',
  '...oolllllloo...',
  '.....ooddoo.....',
  '.......tt.......',
];
/** o edge, h lit, b clay, l shade, d the earth, g and e the sprout. */
const POT = [
  '................',
  '..ggg...........',
  '.geeeg..ggg.....',
  '.gggeeggeeeg....',
  '....ggegeggg....',
  '.......eg.......',
  '.......eg.......',
  '.oooooooooooo...',
  '.ohdddddddddbo..',
  '.ohhbbbbbbbblo..',
  '..oooooooooo....',
  '..ohhbbbbblo....',
  '...ohbbbbblo....',
  '...ohbbbbllo....',
  '....obbblllo....',
  '....oooooooo....',
];
/** o edge, h lit back, b body, l belly, d the eye. */
const EEL = [
  '................',
  '...oooooo.......',
  '..obbbbbboo.....',
  '.obdbbhhbbbo....',
  '.obbbbbbhhbbo...',
  '..ollloolbhbbo..',
  '...ooo..olbhbo..',
  '........olbhbo..',
  '.....ooolbhbbo..',
  '...oobbbbhbbo...',
  '..obbhhhbbbo....',
  '.obbhbblloo.....',
  '.obhblooo...oo..',
  '.obbbbooooooblo.',
  '..oobbbbbbbbbo..',
  '....ooooooooo...',
];
/** o edge, h lit back, b side, l belly, f fins, d the eye, w the whiskers. */
const BARBEL = [
  '................',
  '................',
  '......ooo.......',
  '.....offfo......',
  '...oohhhhoo...oo',
  '..ohhhhhhhhoooff',
  '.ohdhbbbbbbhhffo',
  'ohbbbbbbbbbbbfo.',
  'obbbbbbbbbbbbfo.',
  '.ollllbbbbllbffo',
  'w.oollllllloooof',
  '.w.ooffoooffo..o',
  'w.w..offo.oo....',
  '...w..oo........',
  '................',
  '................',
];
/** o edge, h lit, b clay, l shade, d the mouth. */
const CROCK = [
  '................',
  '....oooooooo....',
  '...ohddddddbo...',
  '...ohhbbbbblo...',
  '....oooooooo....',
  '..oohhbbbbbloo..',
  '.oohhbbbbbbbloo.',
  'o.ohhbbbbbbblo.o',
  'o.ohbbbbbbbblo.o',
  '.oohbbbbbbbbloo.',
  '..ohbbbbbbbllo..',
  '..ollllllllllo..',
  '..ohbbbbbbbllo..',
  '...obbbbbbllo...',
  '...ollllllllo...',
  '....oooooooo....',
];
/** What is drawn: the picture and its paints. */
const DRAWINGS: Readonly<Record<string, readonly [readonly string[], Readonly<Record<string, string>>]>> = {
  clay_red: [LUMP, PAINTS.clay_red],
  clay_blue: [LUMP, PAINTS.clay_blue],
  ware_sinker: [SINKER, { o: '#4a2016', h: '#e6a27c', b: '#b8694a', l: '#8f4a34', d: '#2c1410', t: '#cfc4a4' }],
  ware_seedpot: [POT, { o: '#4a2016', h: '#e09a70', b: '#b9623c', l: '#8a4630', d: '#3a2a1c', g: '#3f7a34', e: '#7cc858' }],
  ware_crock_stone: [CROCK, { o: '#262c34', h: '#b4c2ce', b: '#7c8c9c', l: '#586674', d: '#14181e' }],
  fish_eel: [EEL, { o: '#262a1c', h: '#8f9a6c', b: '#5f6848', l: '#b0a87c', d: '#f0e0a0' }],
  fish_barbel: [BARBEL, { o: '#3a2c18', h: '#8a7040', b: '#b89860', l: '#e4d2a4', f: '#c0703c', d: '#1c140c', w: '#d8b878' }],
};

function draw(picture: readonly string[], paint: Readonly<Record<string, string>>): string {
  const d: Record<string, string> = {};
  picture.forEach((row, y) => {
    for (const run of row.matchAll(/([a-z])\1*/g)) d[run[1]] = `${d[run[1]] ?? ''}M${run.index} ${y}h${run[0].length}v1h-${run[0].length}z`;
  });
  return `<svg class="mat-ic" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">${Object.keys(d).map((k) => `<path fill="${paint[k]}" d="${d[k]}"/>`).join('')}</svg>`;
}
const DRAWN: ReadonlyMap<string, string> = new Map(Object.keys(DRAWINGS).map((id) => [id, draw(...DRAWINGS[id])]));

export const matIcon = (id: string): string => DRAWN.get(id) ?? MAT[id].icon;

/** The same for a card's row, which names its icon only (townanswers/): the clays' own squares stand for the drawing. */
export const cardIcon = (icon: string): string => {
  for (const id in PAINTS) if (MAT[id]?.icon === icon) return DRAWN.get(id)!;
  return escapeHtml(icon);
};
