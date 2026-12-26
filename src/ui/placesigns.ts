// What stands before each act of a place's card (waysidecard.ts), drawn: no two acts of one place share a picture. Where
// a place asks "which one?" (holes, reeds, cairns) the picture is the whole row of them with the act's own lit, so it says
// where that one stands and nothing about what is there.
import type { LandKind } from '../data/lands';
import { MAT, MATERIALS } from '../data/items';
import { draw, matIcon, signPicture } from './maticon';

const SIZE = 16;
/** An empty picture, and `put`: letters laid on it at (x, y), a dot leaving what is under. */
function sheet() {
  const rows = Array.from({ length: SIZE }, () => Array<string>(SIZE).fill('.'));
  return {
    put(x: number, y: number, shape: readonly string[]) {
      shape.forEach((row, dy) => [...row].forEach((c, dx) => c !== '.' && rows[y + dy]?.[x + dx] !== undefined && (rows[y + dy][x + dx] = c)));
    },
    rows: () => rows.map((r) => r.join('')),
  };
}

const LOG_END = ['..ooooo.', '.obbbbbo', 'obhhhbbo', 'obhbhbbo', 'obhhhbbo', 'obbbbbbo', '.oooooo.'];
function logPile(): string {
  const s = sheet();
  for (const [x, y] of [[4, 2], [0, 8], [8, 8]]) s.put(x, y, LOG_END);
  return draw(s.rows(), { o: '#4a2f1a', b: '#c08a50', h: '#e8bd80' });
}

/** The bank and its three holes. */
function holes(n: number): string {
  const s = sheet();
  s.put(0, 3, ['...oooooooooo...', '.oogggggggggoo..', 'ogggggggggggggo.', ...Array<string>(7).fill('obbbbbbbbbbbbbbo'), 'oooooooooooooooo']);
  for (let i = 0; i < 3; i++) s.put(i * 5 + 1, 6, i === n ? ['.yy.', 'yddy', 'yddy', 'yddy', 'yddy', 'yddy'] : ['....', '.ss.', 'ssss', 'ssss', 'ssss', '....']);
  return draw(s.rows(), { o: '#3c2a1c', g: '#6a9a44', b: '#a07a50', s: '#7c5a38', d: '#120c08', y: '#ffd95a' });
}

/** The three reeds, the low one longest. */
function reeds(n: number): string {
  const s = sheet();
  [14, 11, 8].forEach((h, i) => {
    const [e, f, l] = i === n ? 'obh' : 'qss';
    const cane = `${e}${l}${f}${e}`, joint = e.repeat(4);
    s.put(i * 5 + 1, 15 - h, [`..${e}${e}`, `.${e}${f}${e}`, cane, cane, joint, ...Array<string>(h - 5).fill(cane)]);
  });
  s.put(0, 14, ['w'.repeat(SIZE), 'v'.repeat(SIZE)]);
  return draw(s.rows(), { o: '#4a3410', b: '#d09a30', h: '#f4d070', q: '#8c887a', s: '#bcb8a8', w: '#5c9cc0', v: '#3a6c90' });
}

/** The row of seven: pebbles, and the act's cairn standing. */
function cairns(n: number): string {
  const s = sheet();
  for (let i = 0; i < 7; i++) s.put(i * 2 + 1, 11, ['q', 'q']);
  s.put(n * 2 - 1, 3, ['..oo..', '.ohbo.', '..oo..', '.ohho.', '.obbo.', '.oooo.', 'ohhbbo', 'ohbbbo', 'obbbbo', 'oooooo']);
  s.put(0, 13, ['g'.repeat(SIZE)]);
  return draw(s.rows(), { o: '#2c3038', h: '#d4dae0', b: '#8c98a4', q: '#7c7a70', g: '#6a9a44' });
}

const NOTES = draw(
  ['................', '.....oooooooooo.', '.....obbbbbbbbo.', '.....obbbbbbbbo.', '.....oboooooobo.', ...Array<string>(4).fill('.....obo....obo.'), '..oooobo.oooobo.', '.obbbbboobbbbbo.', '.obbbbboobbbbbo.', '.obbbbboobbbbbo.', '..ooooo...ooooo.', '................', '................'],
  { o: '#4a3410', b: '#e0ac40' },
);

/** A taper alight in the fork of a bare bough. */
const taperLit = (): string =>
  draw(
    ['.......a........', '......aya.......', '......ywy...e...', '.....aywya..o...', '......yyy..eo...', '.......k...oo...', '......tss..o....', '......tss.eo....', '......tss.oo....', '......tssoo.....', '.eee..tsso......', '.oooeeebboeeeee.', '....oobbbboooooo', '......obbo......', '......obbo......', '......obbo......'],
    { o: '#2a2032', b: '#6d5468', e: '#a3afcb', a: '#e8742c', y: '#ffc848', w: '#fff6d0', k: '#2c1c14', t: '#fff0cc', s: '#dcc088' },
  );

const PEG = ['eeeeeeeeeeeeeeee', 'bbbbbbhhhhbbbbbb', 'oooooohttoooooob', '.......cc....ooo', '.......cc.......'];
/** What is taken down: the good itself, on its cord under a bough's peg. (What goes up in its place stands beside the button.) */
function onPeg(id: string): string {
  const bough = draw(PEG, { e: '#a3afcb', b: '#6d5468', o: '#2a2032', h: '#d8a868', t: '#a87844', c: '#e4d8c0' });
  const at = 'grid-area:1/1;line-height:0';
  return `<span style="display:grid;width:32px;height:32px"><span style="${at}">${bough}</span><span style="${at};transform:translateY(5px) scale(.72)">${matIcon(id)}</span></span>`;
}

type Drawn = () => string;
const sign = (id: string, look: string): Drawn => () => signPicture(`pl-${id}`, look);
const good = (id: string): Drawn => () => matIcon(id);
/** By the kind of place, then its act. */
const ACTS: Partial<Record<LandKind, Readonly<Record<string, Drawn>>>> = {
  hut: { out: sign('out', 'footprints#c8a070'), back: sign('back', 'house#a87848'), taper: good('gift_taper') },
  thorn: { taper: taperLit },
  gauge: { load10: good('log_pine'), load20: logPile },
  weir: { stone: good('st_fieldstone'), lift: sign('lift', 'basket#b98d56') },
  rows: { pull: good('crop_hearthroot'), seed: good('seed_hearthroot') },
  wrecklamp: { light: sign('light', 'lamp#e8a040'), gather: sign('gather', 'lens#8cc0d8') },
  reeds: { listen: () => NOTES, low: () => reeds(0), middle: () => reeds(1), high: () => reeds(2) },
  sett: { door1: () => holes(0), door2: () => holes(1), door3: () => holes(2) },
  cairnrow: Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`cairn${i + 1}`, () => cairns(i)])),
};
/** The thorn has an act for each good that hangs there: `swap:` and the good's id. */
const swapped = (kind: LandKind, act: string): string | undefined => (kind === 'thorn' && act.startsWith('swap:') && Object.hasOwn(MAT, act.slice(5)) ? act.slice(5) : undefined);
const drawnFor = (kind: LandKind, act: string): Drawn | undefined => {
  const id = swapped(kind, act);
  return id ? () => onPeg(id) : ACTS[kind]?.[act];
};
const made = new Map<string, string>();
/** The picture of an act; a plain mark for one that has none yet (tests/placecard.test.ts asks for each). */
export function actSign(kind: LandKind, act: string): string {
  const key = `${kind}.${act}`;
  let html = made.get(key);
  if (html === undefined) made.set(key, (html = (drawnFor(kind, act) ?? sign('any', 'mappin#d04c40'))()));
  return html;
}
export const hasSign = (kind: LandKind, act: string): boolean => !!drawnFor(kind, act);

const priced = new Map<string, string>();
/** The good a cost names ("10 Pine Logs"), small; '' when it names none. */
export function costSign(cost: string): string {
  let html = priced.get(cost);
  if (html !== undefined) return html;
  let best: { id: string; name: string } | undefined;
  for (const m of MATERIALS) if (cost.includes(m.name) && !(best && best.name.length >= m.name.length)) best = m;
  priced.set(cost, (html = /^\d+ gold$/.test(cost) ? signPicture('pl-gold', 'coin#f0c04c') : best ? matIcon(best.id) : ''));
  return html;
}
