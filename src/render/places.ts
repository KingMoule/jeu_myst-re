/**
 * The Greenwood places (game/places.ts) as pixel-art sprites: they stand in the world as decor pieces, so in 3D each
 * becomes a voxel model and in classic 2D a crisp sprite. One sprite pixel is 1/16 tile, anchored at the bottom centre.
 * The look follows the place's state: the cairn grows with the realm's stones, the stump loses its sack once searched,
 * the wallow's bracken lies flat once Old Rootgrubber is beaten.
 */
import { PLACE } from '../data/places';
import type { Game } from '../game/game';
import { CAIRN_TIERS, cairnDoneToday, cairnStones, placeFound, rootgrubber } from '../game/places';
import { untilNextDay } from '../game/ruins';
import type { PlaceSite } from '../game/world';
import { fromMatrix } from './sprites';

/** A watch platform on splayed legs, braced, with a ladder up the middle under a shingled roof (19 x 34 px). */
export function lookoutRows(): string[] {
  const W = 19;
  const rows = [
    '.........r.........',
    '.......rrRrr.......',
    '.....rrRRRRRrr.....',
    '...rrRRRRRRRRRrr...',
    '.rrRRRRRRRRRRRRRrr.',
    'rrrrrrrrrrrrrrrrrrr',
    '..p.............p..',
    '..p.............p..',
    '..pbbbbbbbbbbbbbp..',
    '..p.b..b...b..b.p..',
    '.PPPPPPPPPPPPPPPPP.',
    '..DDDDDDDDDDDDDDD..',
  ];
  const L = 22;
  const GIRTS = [6, 14];
  for (let j = 0; j < L; j++) {
    const c = new Array<string>(W).fill('.');
    const lx = 3 - Math.floor((j * 3) / L); // the legs splay out toward the ground: 3 -> 1
    const rx = W - 1 - lx;
    if (GIRTS.includes(j)) for (let x = lx + 1; x < rx; x++) c[x] = 'b';
    else {
      // one brace per bay on each side, from the leg down to the ladder
      const top = j < GIRTS[0] ? 0 : j < GIRTS[1] ? GIRTS[0] + 1 : GIRTS[1] + 1;
      const bot = j < GIRTS[0] ? GIRTS[0] - 1 : j < GIRTS[1] ? GIRTS[1] - 1 : L - 2;
      const t = bot > top ? (j - top) / (bot - top) : 0;
      const bx = Math.round(lx + 1 + t * (7 - lx - 1));
      if (j < L - 1) {
        c[bx] = 'x';
        c[W - 1 - bx] = 'x';
      }
    }
    c[lx] = 'l';
    c[rx] = 'l';
    c[8] = 'L';
    c[10] = 'L';
    c[9] = j % 3 === 1 ? 'L' : c[9];
    if (j === L - 1) {
      c[lx - 1] = 'l';
      c[rx + 1] = 'l';
    }
    rows.push(c.join(''));
  }
  return rows;
}
export const LOOKOUT = lookoutRows();

/** The cairn: three heights as the realm's stones pile up; the tallest wears a traveller's ribbon on a stick. */
const CAIRN_BASE = [
  '....sSs....',
  '...sSSsd...',
  '...ddddd...',
  '..sSScSsd..',
  '..ddddddd..',
  '.sSSssSSsd.',
  '.ddddsdddd.',
  'sSSsSScSSsd',
  'mmdmmmmdmmm',
];
export const CAIRNS = [
  CAIRN_BASE,
  ['.....S.....', '....sSd....', '....ddd....', ...CAIRN_BASE],
  ['.....rr....', '.....kr....', '.....k.....', '....sSd....', '....ddd....', '.....S.....', '....sSd....', '....ddd....', ...CAIRN_BASE],
];

/** A hollow stump; while the poacher's sack is still in it, the sack sticks out of the hollow. */
const STUMP_LOW = ['.BbbbbbbbbB.', '.BbbbbbbbbB.', 'rBbbbbbbbbBr', 'rrBBbbbbBBrr'];
export const STUMPS = [
  ['..TTtTTtTT..', '.BTtHHHHtTB.', '.BbHHHHHHbB.', '.BbbHHHHbbB.', ...STUMP_LOW],
  ['....kky.....', '...kKkkk....', '..TkKkkkTT..', '.BTkkKkktTB.', '.BbHkkkkHbB.', '.BbbHHHHbbB.', ...STUMP_LOW],
];

/** An earthen mound under roots and bracken with a dark opening: Old Rootgrubber's wallow (24 x 13 px). */
export function denRows(): string[] {
  const W = 24;
  const H = 14;
  const base = H - 1;
  const cx = (W - 1) / 2;
  const g: string[][] = [];
  for (let y = 0; y < H; y++) g.push(new Array<string>(W).fill('.'));
  const top = new Array<number>(W).fill(H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      // the mound: a half ellipse on the ground row, lit from the upper left
      const dx = (x - cx) / (W / 2);
      const dy = (base - y) / (H - 4);
      const m = dx * dx + dy * dy;
      if (m > 1) continue;
      top[x] = Math.min(top[x], y);
      g[y][x] = m > 0.8 ? 'e' : dx < 0.15 && dy > 0.45 ? 'E' : 'e';
      if (y >= base - 1 && m > 0.55) g[y][x] = 'd';
      // the opening, with a rim of packed earth and roots
      const ox = (x - cx) / 4.6;
      const oy = (base + 0.5 - y) / 5.2;
      const o = ox * ox + oy * oy;
      if (o <= 1) g[y][x] = o > 0.62 ? 'r' : 'h';
    }
  // roots over the mound
  for (const [x, y] of [[5, 6], [6, 6], [7, 5], [16, 5], [17, 6], [18, 6], [19, 7]]) if (g[y][x] !== '.') g[y][x] = 'R';
  // bracken fronds standing on the mound and at its feet
  for (const [x, h] of [[4, 2], [7, 3], [9, 1], [13, 2], [15, 3], [18, 2], [20, 1], [1, 2], [22, 2]]) {
    const t = Math.min(top[x], base);
    for (let k = 1; k <= h; k++) if (t - k >= 0) g[t - k][x] = k === h ? 'G' : 'g';
    if (t < H && g[t][x] !== 'h' && g[t][x] !== 'r') g[t][x] = 'g';
  }
  // old bones by the way in
  g[base][3] = 'w';
  g[base][4] = 'w';
  g[base - 1][20] = 'w';
  while (g.length && g[0].every((c) => c === '.')) g.shift();
  return g.map((r) => r.join(''));
}
export const DEN = denRows();

export function lookoutSprite(): HTMLCanvasElement {
  return fromMatrix('place:lookout', LOOKOUT, { r: '#6e3b2a', R: '#93523a', p: '#5a3e26', b: '#8a6440', P: '#a8804f', D: '#4a3220', l: '#5f4128', L: '#b8925e', x: '#4e3520' });
}

export function cairnSprite(tier: number): HTMLCanvasElement {
  const k = Math.max(0, Math.min(CAIRNS.length - 1, tier | 0));
  return fromMatrix(`place:cairn:${k}`, CAIRNS[k], { s: '#8c877d', S: '#b0aa9e', d: '#625d55', c: '#d8cfa8', m: '#56703e', r: '#b8403a', k: '#6a4a2a' });
}

export function stumpSprite(full: boolean): HTMLCanvasElement {
  return fromMatrix(`place:stump:${full ? 1 : 0}`, STUMPS[full ? 1 : 0], { T: '#c4a070', t: '#8a6a44', H: '#24160c', B: '#4a3220', b: '#6a4a2e', r: '#5a3e26', k: '#c8b080', K: '#9a8458', y: '#7a4a2a' });
}

/** The wallow; once its boar is beaten the bracken lies flat and yellowed. */
export function denSprite(empty: boolean): HTMLCanvasElement {
  return fromMatrix(`place:den:${empty ? 1 : 0}`, DEN, { e: '#5e4a32', E: '#7e6444', d: '#3a2c1e', r: '#4a3220', R: '#8a6a44', h: '#120a06', w: '#e8e0c8', g: empty ? '#8a8048' : '#3f6e2a', G: empty ? '#b0a060' : '#78a848' });
}

/** How tall the cairn stands for this many stones. */
export const cairnTier = (stones: number) => (stones >= CAIRN_TIERS[1] ? 2 : stones >= CAIRN_TIERS[0] ? 1 : 0);

/** The sprite standing at a place right now. */
export function placeSprite(g: Game, site: PlaceSite): HTMLCanvasElement {
  switch (PLACE[site.id]?.kind) {
    case 'lookout':
      return lookoutSprite();
    case 'cairn':
      return cairnSprite(cairnTier(cairnStones(g)));
    case 'stump':
      return stumpSprite(!placeFound(g, site.id));
    default:
      return denSprite(placeFound(g, site.id));
  }
}

/** Is Old Rootgrubber asleep in this wallow (the z's drift up)? */
export const denAsleep = (g: Game, site: PlaceSite) => PLACE[site.id]?.kind === 'den' && !placeFound(g, site.id) && !rootgrubber(g);

/** The hover badge over a place: [title, line, line colour]. */
export function placeBadge(g: Game, site: PlaceSite): [string, string, string] {
  const def = PLACE[site.id];
  if (!def) return ['', '', '#cfc6b0'];
  const spent = '#a8a090';
  switch (def.kind) {
    case 'cairn': {
      const title = `${def.name} · ${cairnStones(g)} stones`;
      if (cairnDoneToday(g)) return [title, `${def.spent} · back in ${Math.ceil(untilNextDay(g.now) / 3600)}h`, spent];
      return [title, `${def.hint} for a Safe Road`, '#cfc6b0'];
    }
    case 'stump':
      return placeFound(g, site.id) ? [def.name, def.spent ?? '', spent] : [def.name, def.hint, '#cfc6b0'];
    case 'den':
      if (placeFound(g, site.id)) return [def.name, def.spent ?? '', spent];
      if (rootgrubber(g)) return [def.name, 'Old Rootgrubber is awake!', '#ffb070'];
      return [def.name, `${def.hint} · Combat 6+`, '#cfc6b0'];
    default:
      return [def.name, def.hint, '#cfc6b0'];
  }
}

/** How high (tiles) a place's piece stands: badges go above it, the goal chevron over it. */
export const placeHeight = (id: string) => (PLACE[id]?.kind === 'lookout' ? 2 : PLACE[id]?.kind === 'den' ? 0.6 : PLACE[id]?.kind === 'cairn' ? 0.7 : 0.55);
