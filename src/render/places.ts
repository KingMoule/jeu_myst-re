/**
 * The places (game/places.ts) as pixel-art sprites: they stand in the world as decor pieces, so in 3D each becomes a
 * voxel model and in classic 2D a crisp sprite. One sprite pixel is 1/16 tile, anchored at the bottom centre.
 * The look follows the place's state: the cairn grows with the realm's stones, the stump loses its sack once searched,
 * the wallow's bracken lies flat once Old Rootgrubber is beaten, the shrine's reeds thin with each clearing, the
 * forge's coals dim once read for the day, the sleeper's page leaves his hand and his cloak is drawn over his face,
 * the beacon fills with Ashwood and burns once lit (or flares on its own for an omen), the harp's strings come back.
 */
import { FIRST_LAND } from '../data/firstlands';
import { landPlate } from '../game/firstlands';
import { LAND_HEIGHT, landSprite } from './firstlands';
import { MAT } from '../data/items';
import { BEE_SMOKE, BEACON_FLAME, BEACON_FUEL, BEACON_LIT, HARP_STAGES, HARP_STRING, LANTERN_OIL, LANTERN_STAGES, PLACE, SHRINE_STAGES, SLEEPER_PAGES, placeDef } from '../data/places';
import type { Game } from '../game/game';
import { countMat } from '../game/inventory';
import { CAIRN_TIERS, cairnDoneToday, cairnStones, omenReady, pagesFound, placeFound, placeOmen, placeStage, rootgrubber, usedToday, lampHung, lampLit, thirdLight, type Omen } from '../game/places';
import { currentSeason } from '../game/seasons';
import { untilNextDay } from '../game/ruins';
import type { PlaceSite } from '../game/world';
import { fromMatrix } from './sprites';
import { poolBadge, poolPiece } from './keepingpool';
import { coatBy } from './props';

/** What the places are made of (props.ts `coatBy`). Earth, moss, reeds, bone, snow, water, paper and all that burns stay flat. */
const LOOKOUT_COAT = coatBy({ wood: 'rRpbPD' }); // (legs, braces and ladder, a pixel wide, speckled: flat; its lamp too)
const CAIRN_COAT = coatBy({ stone: 'sSdc', wood: 'k', cloth: 'r' });
const STUMP_COAT = coatBy({ wood: 'TtBbr', cloth: 'kKy' });
const DEN_COAT = coatBy({ wood: 'R' });
const SHRINE_COAT = coatBy({ stone: 'sSd', metal: 'bBt' });
const SKIFF_COAT = coatBy({ wood: 'Hhjl', cloth: 'kKy' });
const FORGE_COAT = coatBy({ stone: 'sSdc', metal: 'Aa' });
const SLEEPER_COAT = coatBy({ stone: 'Kk', cloth: 'Ccm', wood: 'l' });
const PAGE_COAT = coatBy({ stone: 'kK' });
const BEACON_COAT = coatBy({ stone: 'sSdc', metal: 'iI', wood: 'lL' });
const HARP_COAT = coatBy({ wood: 'bBPpkK', cloth: 'r' });
const LANTERN_COAT = coatBy({ wood: 'Pp', metal: 'hfF', cloth: 'r' });
const HIVE_COAT = coatBy({ wood: 'bBr' });
const CHEST_COAT = coatBy({ wood: 'HhKk', metal: 'by', cloth: 'r' });
const FLAGSTONE_COAT = coatBy({ stone: 'LSkd' });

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

/**
 * The lookout in 3D, built from LOOKOUT's rows so both views match: four braced faces (the ladder on the front one),
 * a plank deck and a gabled roof, so it stands as a tower from every side instead of one board (renderer.ts).
 * Heights are sprite rows: the legs, then the deck on them, the posts and rail on the deck, the roof on the posts.
 */
export const LOOKOUT_ROOF = LOOKOUT.slice(0, 6);
export const LOOKOUT_RAIL = LOOKOUT.slice(6, 10);
export const LOOKOUT_DECK = LOOKOUT.slice(10, 12);
export const LOOKOUT_LEGS = LOOKOUT.slice(12);
export const LOOKOUT_LEGS_BACK = LOOKOUT_LEGS.map((r) => r.replace(/L/g, '.'));
export const LOOKOUT_SIDE_RAIL = ['.p...........p.', '.p...........p.', '.pbbbbbbbbbbbp.', '.p..b..b..b..p.'];
/** A side face's legs and braces (no ladder): as wide as the tower is deep. */
export function lookoutSideLegs(): string[] {
  const W = 17;
  const L = LOOKOUT_LEGS.length;
  const GIRTS = [6, 14];
  const rows: string[] = [];
  for (let j = 0; j < L; j++) {
    const c = new Array<string>(W).fill('.');
    const lx = 2 - Math.floor((j * 3) / L);
    const rx = W - 1 - lx;
    if (GIRTS.includes(j)) for (let x = lx + 1; x < rx; x++) c[x] = 'b';
    else if (j < L - 1) {
      const top = j < GIRTS[0] ? 0 : j < GIRTS[1] ? GIRTS[0] + 1 : GIRTS[1] + 1;
      const bot = j < GIRTS[0] ? GIRTS[0] - 1 : j < GIRTS[1] ? GIRTS[1] - 1 : L - 2;
      const t = bot > top ? (j - top) / (bot - top) : 0;
      const bx = Math.round(lx + 1 + t * (7 - lx - 1));
      c[bx] = 'x';
      c[W - 1 - bx] = 'x';
    }
    c[lx] = 'l';
    c[rx] = 'l';
    rows.push(c.join(''));
  }
  return rows;
}
export const LOOKOUT_SIDE_LEGS = lookoutSideLegs();
/** The lamp of `q_light_past_the_wall`: a star-iron hook off the right post, four panes under it. */
export const LOOKOUT_LAMP = ['ss.', '.s.', 'sss', 'sgs', 'sgs', 'sss'];
const LAMP_PAL = [{ s: '#8c88a8', g: '#5f7a78' }, { s: '#b6b0d8', g: '#ffe08a' }];
/** The third light of `q_three_lights`: a bead on a pin off the left post, across from the lamp, clear of the eaves and in a
 * colder colour. */
export const LOOKOUT_BEAD = ['.s.', 'ccc', 'cCc', 'ccc'];
const BEAD_PAL = { s: '#b6b0d8', c: '#4aa8ff', C: '#e4f6ff' };
/** The 2D tower with the lamp on it: hung off the right post, down to the deck. `bead`: with the third light's bead, off the left. */
function lookoutLampRows(bead = false): string[] {
  const at = { x: 16, y: LOOKOUT_ROOF.length };
  return LOOKOUT.map((r, j) => {
    const l = LOOKOUT_LAMP[j - at.y];
    const row = l ? r.slice(0, at.x) + [...l].map((c, i) => (c === '.' ? r[at.x + i] : c)).join('') + r.slice(at.x + l.length) : r;
    const b = bead ? LOOKOUT_BEAD[j - at.y - 1] : undefined;
    return b ? [...b].map((c, i) => (c === '.' ? row[i] : c)).join('') + row.slice(b.length) : row;
  });
}
export const lookoutLamp = (lit: boolean): HTMLCanvasElement => fromMatrix(`place:lookoutlamp:${+lit}`, LOOKOUT_LAMP, LAMP_PAL[+lit]);
/** The bead alone, for 3D. */
export const lookoutBead = (): HTMLCanvasElement => fromMatrix('place:lookoutbead', LOOKOUT_BEAD, BEAD_PAL);
/** Rows (sprite pixels) under each part's base, and how far (tiles) the faces stand from the centre. */
export const LOOKOUT_LIFT = { deck: LOOKOUT_LEGS.length, rail: LOOKOUT_LEGS.length + 2, roof: LOOKOUT_LEGS.length + 6 };
export const LOOKOUT_HALF = 0.375;
const LOOKOUT_PAL = { r: '#6e3b2a', R: '#93523a', p: '#5a3e26', b: '#8a6440', P: '#a8804f', D: '#4a3220', l: '#5f4128', L: '#b8925e', x: '#4e3520' };
const LOOKOUT_PARTS: Record<string, string[]> = { roof: LOOKOUT_ROOF, rail: LOOKOUT_RAIL, deck: LOOKOUT_DECK, legs: LOOKOUT_LEGS, back: LOOKOUT_LEGS_BACK, srail: LOOKOUT_SIDE_RAIL, slegs: LOOKOUT_SIDE_LEGS };
export function lookoutPart(part: keyof typeof LOOKOUT_PARTS & string): HTMLCanvasElement {
  return fromMatrix(`place:lookout:${part}`, LOOKOUT_PARTS[part], LOOKOUT_PAL, undefined, false, part === 'deck' ? undefined : LOOKOUT_COAT); // (two rows of planks: a coat adds half as many corners again, for nothing seen)
}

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

/** `lamp`: 0 none, 1 the player's lamp hangs dark on the rail, 2 it burns (places.ts `lampHung`, `lampLit`), 3 it burns and the third light shows (`thirdLight`). */
export function lookoutSprite(lamp: 0 | 1 | 2 | 3 = 0): HTMLCanvasElement {
  if (lamp) return fromMatrix(`place:lookout:lamp${lamp}`, () => lookoutLampRows(lamp === 3), { ...LOOKOUT_PAL, ...(lamp === 3 && BEAD_PAL), ...LAMP_PAL[Math.min(lamp, 2) - 1] }, undefined, false, LOOKOUT_COAT);
  return fromMatrix('place:lookout', LOOKOUT, LOOKOUT_PAL, undefined, false, LOOKOUT_COAT);
}

export function cairnSprite(tier: number): HTMLCanvasElement {
  const k = Math.max(0, Math.min(CAIRNS.length - 1, tier | 0));
  return fromMatrix(`place:cairn:${k}`, CAIRNS[k], { s: '#8c877d', S: '#b0aa9e', d: '#625d55', c: '#d8cfa8', m: '#56703e', r: '#b8403a', k: '#6a4a2a' }, undefined, false, CAIRN_COAT);
}

export function stumpSprite(full: boolean): HTMLCanvasElement {
  return fromMatrix(`place:stump:${full ? 1 : 0}`, STUMPS[full ? 1 : 0], { T: '#c4a070', t: '#8a6a44', H: '#24160c', B: '#4a3220', b: '#6a4a2e', r: '#5a3e26', k: '#c8b080', K: '#9a8458', y: '#7a4a2a' }, undefined, false, STUMP_COAT);
}

/** The wallow; once its boar is beaten the bracken lies flat and yellowed. */
export function denSprite(empty: boolean): HTMLCanvasElement {
  return fromMatrix(`place:den:${empty ? 1 : 0}`, DEN, { e: '#5e4a32', E: '#7e6444', d: '#3a2c1e', r: '#4a3220', R: '#8a6a44', h: '#120a06', w: '#e8e0c8', g: empty ? '#8a8048' : '#3f6e2a', G: empty ? '#b0a060' : '#78a848' }, undefined, false, DEN_COAT);
}

/** Rows padded to one width (so hand-drawn rows never shear). */
const even = (rows: string[]) => {
  const w = Math.max(...rows.map((r) => r.length));
  return rows.map((r) => r.padEnd(w, '.'));
};
/** A grid of '.' to draw into. */
const grid = (w: number, h: number) => Array.from({ length: h }, () => new Array<string>(w).fill('.'));
const rowsOf = (g: string[][]) => {
  while (g.length && g[0].every((c) => c === '.')) g.shift();
  return g.map((r) => r.join(''));
};

/** The Drowned Shrine's stone: a niche with a green bell over a basin. Reeds choke it until it is cleared. */
const SHRINE_BASE = [
  '.......sSs.......',
  '......mSSSs......',
  '.....sSSSSSm.....',
  '....ddddddddd....',
  '....sShhhhhSs....',
  '....sShhBhhSs....',
  '....sShbBbhSs....',
  '....sShbBbhSs....',
  '....sSbbbbbSs....',
  '....sShhthhSs....',
  '....sSLlLlLSs....',
  '...sssssssssss...',
  '..sSSSSSSSSSSSs..',
  '..swwwwwwwwwwws..',
  '...sSSSSSSSSSs...',
  '....ddddddddd....',
];
/** Reeds in front of and around the shrine: [column, height, the clearing that pulls them (1-3)]. */
const SHRINE_REEDS: [number, number, number][] = [
  [2, 11, 1], [6, 13, 1], [9, 12, 1], [12, 11, 1], [15, 9, 1],
  [4, 8, 2], [8, 7, 2], [13, 8, 2],
  [1, 5, 3], [16, 6, 3], [11, 4, 3],
];
/** The shrine after `stage` clearings (0-3): fewer reeds each time, mud gone and letters bright at the end. */
export function shrineRows(stage: number): string[] {
  const W = SHRINE_BASE[0].length;
  const H = SHRINE_BASE.length + 1;
  const g = grid(W, H);
  for (let y = 0; y < SHRINE_BASE.length; y++) for (let x = 0; x < W; x++) g[y + 1][x] = SHRINE_BASE[y][x];
  const base = H - 1;
  if (stage < SHRINE_STAGES) for (const x of [1, 2, 3, 13, 14, 15]) g[base][x] = 'M';
  for (const [x, h, at] of SHRINE_REEDS) {
    if (stage >= at) continue;
    for (let k = 0; k < h; k++) {
      const y = base - k;
      if (y < 0) break;
      // a stalk with a cattail head on the tall ones, and one leaf bending off it halfway up
      g[y][x] = k >= h - 2 && h >= 7 ? 'R' : k === h - 1 ? 'g' : (k + x * 2) % 5 === 0 ? 'g' : 'r';
      if (k === (h >> 1) && h >= 6) {
        const lx = x + (x < W / 2 ? -1 : 1);
        if (lx >= 0 && lx < W) g[y - 1][lx] = 'g';
      }
    }
  }
  return rowsOf(g);
}
export const SHRINES = [0, 1, 2, 3].map(shrineRows);

/** The ferryman's skiff, drawn up into the mud by the water; his satchel sits on the thwart until searched. */
export function skiffRows(full: boolean): string[] {
  const bag = (row: string, cargo: string) => (full ? row.slice(0, 8) + cargo + row.slice(8 + cargo.length) : row);
  return even([
    '..................l.......',
    bag('..................l.......', '.yy.'),
    bag('.................l........', 'kkkK'),
    bag('H................l.......H', 'kKKK'),
    'HHHHHHHHHHHHHHHHHHHHHHHHHH',
    '.hhhhhhhhhhhhhhhhhhhhhhhh.',
    '..jjjjjjjjjjjjjjjjjjjjjj..',
    '....hhhhhhhhhhhhhhhhhh....',
    '.MMwMMMMMwMMMMMMMwMMMMMM..',
  ]);
}
export const SKIFFS = [skiffRows(false), skiffRows(true)];

/** The banked forge: a burnt stone hearth with a broken flue, coals glowing in its mouth, an anvil beside it. */
export const FORGE = even([
  '..sd................',
  '..sSd...............',
  '..sSd...............',
  '..sSSd..............',
  '.sSSSd..............',
  'sSSSSSSSSd..........',
  'sSSSSSSSSSd.........',
  'sSShhhhhSSd.........',
  'sShhEeEhhSd.........',
  'sShEOOOEhSd.....aa..',
  'sShEeOeEhSd..AAAAAAa',
  'sSSddddSSSd...aAAa..',
  'sSSSSSSSSSd....aa...',
  'ssssssssssd...aaaa..',
  'cccccccccccc.cccccc.',
]);

/**
 * The sleeper in the snow: a trapper sitting against a snow-capped rock, a pole across his knees. Stage 0: a page in
 * his mitten; 1: the page taken; 2: laid to rest, his cloak drawn over his face.
 */
export function sleeperRows(stage: number): string[] {
  const W = 21;
  const H = 20;
  const g = grid(W, H);
  const base = H - 1;
  // the rock: a half ellipse behind him, taller than he sits, snow on its crown
  const cx = 13;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const dx = (x - cx) / 7.6;
      const dy = (base + 0.5 - y) / 16.5;
      const m = dx * dx + dy * dy;
      if (m > 1 || dy < 0) continue;
      g[y][x] = dy > 0.72 && m > 0.55 ? 'W' : dy > 0.66 && m > 0.6 ? 'w' : dx > 0.25 ? 'k' : 'K';
    }
  const face = stage >= 2 ? ['..WWWW......', '.WwCCwW.....', '.CCcCCC.....', '.CCCCcC.....', '.CcCCCC.....'] : ['..WWWW......', '.WwCCwW.....', '.CffffC.....', '.CfeefC.....', '.CWWWWC.....'];
  const hand = stage === 0 ? 'Pp' : 'mC';
  const fig = [
    ...face,
    'wCCWWCCw....',
    'CCcCCcCC' + hand + '..',
    'CcCCCCCCm...',
    'CCCCCCCCC...',
    'llllllllllll',
    '.bbCCCCCbb..',
    'WWWWWWWWWWWW',
  ];
  const fx = 1;
  const fy = H - fig.length;
  for (let y = 0; y < fig.length; y++) for (let x = 0; x < fig[y].length; x++) if (fig[y][x] !== '.') g[fy + y][fx + x] = fig[y][x];
  // snow drifted against the rock's foot
  for (let x = 12; x < 20; x++) g[base][x] = 'W';
  return rowsOf(g);
}
export const SLEEPERS = [0, 1, 2].map(sleeperRows);

/** One of his pages, weighted under a stone (two flutter frames); once read, only the stone. */
export const PAGES = [
  even(['......pPP...', '....pPPPPp..', '...pPiPiPp..', '..pPPPPPp...', '..kKKKKKKk..', '.kKKKKKKKKk.', 'kkKKKKKKKKkk', 'WWWWWWWWWWWW']),
  even(['.......pP...', '.....ppPPp..', '...pPiPiPPp.', '..pPPPPPp...', '..kKKKKKKk..', '.kKKKKKKKKk.', 'kkKKKKKKKKkk', 'WWWWWWWWWWWW']),
  even(['..kKKKKKKk..', '.kKKKKKKKKk.', 'kkKKKKKKKKkk', 'WWWWWWWWWWWW']),
];

export function shrineSprite(stage: number): HTMLCanvasElement {
  const k = Math.max(0, Math.min(SHRINE_STAGES, stage | 0));
  const done = k >= SHRINE_STAGES;
  const letters = k === 0 ? ['#6e766c', '#6e766c'] : done ? ['#eef4d0', '#4e554c'] : ['#9aa48a', '#4e554c'];
  return fromMatrix(`place:shrine:${k}`, SHRINES[k], {
    s: '#5e665c', S: '#8a9286', d: '#40463e', h: '#1c221e', m: '#5a7a3a', M: '#3a3424',
    w: done ? '#8fd0d8' : '#4a5a40', L: letters[0], l: letters[1], b: '#3e6a58', B: '#6aa08a', t: done ? '#3e6a58' : '#b0a858',
    r: '#8a9a48', g: '#5e7030', R: '#6a4a2a',
  }, undefined, false, SHRINE_COAT);
}

export function skiffSprite(full: boolean): HTMLCanvasElement {
  return fromMatrix(`place:skiff:${full ? 1 : 0}`, SKIFFS[full ? 1 : 0], { H: '#8a6a44', h: '#5e4a34', j: '#46362a', M: '#3a3a26', w: '#6a8a80', l: '#9a7a50', k: '#a8986a', K: '#7a6a48', y: '#5a3a22' }, undefined, false, SKIFF_COAT);
}

/** The forge; its coals burn low once they have been read for the day. */
export function forgeSprite(dim: boolean): HTMLCanvasElement {
  return fromMatrix(`place:forge:${dim ? 1 : 0}`, FORGE, {
    s: '#4a4440', S: '#6a625c', d: '#34302c', h: '#1a1210', c: '#3a3430', A: '#5a5e68', a: '#3a3d45',
    E: dim ? '#8a3a1e' : '#ff7a2a', e: dim ? '#4a2418' : '#c03a1a', O: dim ? '#c0602a' : '#ffd27a',
  }, undefined, false, FORGE_COAT);
}

export function sleeperSprite(stage: number): HTMLCanvasElement {
  const k = Math.max(0, Math.min(2, stage | 0));
  return fromMatrix(`place:sleeper:${k}`, SLEEPERS[k], {
    K: '#8a96a2', k: '#5e6a76', W: '#eef4fa', w: '#c8d6e4', C: k >= 2 ? '#3e4a5e' : '#6a4a3a', c: k >= 2 ? '#2e3848' : '#4a3428',
    f: '#d8c0a8', e: '#7a5a48', m: '#5a3a2a', P: '#f4ecd0', p: '#d8ccb0', l: '#7a5a3a', b: '#3a2a20',
  }, undefined, false, SLEEPER_COAT);
}

/** A page under its stone (`frame` 0/1 while it flutters), or the bare stone (2). */
export function pageSprite(frame: number): HTMLCanvasElement {
  const k = Math.max(0, Math.min(2, frame | 0));
  return fromMatrix(`place:page:${k}`, PAGES[k], { p: '#c8b07a', P: '#efdfae', i: '#5a4a3a', k: '#5e6a76', K: '#8a96a2', W: '#eef4fa' }, undefined, false, PAGE_COAT);
}

/**
 * The Old Beacon: an iron fire-basket on a post over a stone plinth with the warden's tally (15 x 28 px). Stage 0: ash
 * and an old nest in the basket; 1: raked out; 2: Ashwood stacked in it; 3: lit (embers among the logs). `flame` 1/2:
 * a flicker frame of flames over the rim (lit, or flaring on its own for an omen), 0: none.
 */
const BEACON_FLAMES = [
  ['.......y.......', '......yOy...y..', '...y.yOWOy..y..', '...yOOWWWOOy...', '..yOOWWWWWOOy..'],
  ['......y........', '..y..yOy.......', '..y.yOWOy.y....', '...yOOWWWOyy...', '..yOOWWWWWOOy..'],
];
const BEACON_BASKET = ['..IiIiIiIiIiI..', '..i.........i..', '...i.......i...', '...i.......i...', '....i.....i....', '.....iIIIi.....'];
const BEACON_POST = ['.....iiIii.....', ...new Array<string>(8).fill('......iIi......')];
const BEACON_PLINTH = ['....sSSSSSd....', '...ddddddddd...', '...sStStStSd...', '...sSSSSSSSd...', '...stStStSSd...', '..ddddddddddd..', '.sSSSSSSSSSSSd.', 'ccccccccccccccc'];
export function beaconRows(stage: number, flame: number): string[] {
  const W = 15;
  const top = BEACON_FLAMES[0].length;
  const rows = [...new Array<string>(top).fill('.'.repeat(W)), ...BEACON_BASKET, ...BEACON_POST, ...BEACON_PLINTH];
  const g = rows.map((r) => r.split(''));
  const rim = top;
  // the basket's inside, row by row (below the rim): the columns between its sides
  for (let k = 1; k <= 4; k++) {
    const row = g[rim + k];
    const l = row.indexOf('i');
    const r = row.lastIndexOf('i');
    for (let x = l + 1; x < r; x++) {
      let c = '.';
      if (stage === 0) c = k >= 3 ? 'a' : k === 2 ? (x >= 5 && x <= 9 ? 'A' : '.') : x >= 6 && x <= 8 ? 'n' : '.';
      else if (stage === 1) c = k === 4 ? 'h' : '.';
      else {
        const log = (x + k * 2) % 3 === 0 ? 'L' : 'l';
        c = stage >= BEACON_LIT ? (log === 'L' ? 'E' : (x + k) % 4 === 0 ? 'e' : 'l') : log;
      }
      // the cage's front bars
      if (x === 5 || x === 9) c = 'i';
      row[x] = c;
    }
  }
  if (stage === 0) for (const x of [6, 8]) g[rim - 1][x] = 'n';
  if (stage >= 2) {
    for (const x of [4, 7, 10]) g[rim - 1][x] = stage >= BEACON_LIT ? 'e' : 'L';
    g[rim - 2][7] = 'l';
  }
  if (flame > 0) {
    const f = BEACON_FLAMES[(flame - 1) & 1];
    for (let y = 0; y < f.length; y++) for (let x = 0; x < W; x++) if (f[y][x] !== '.') g[y][x] = f[y][x];
  }
  return rowsOf(g);
}

/** Flame colours: the beacon's own fire, and the colours it flares in for an omen (a rift, a colossus). */
const FLAME_PAL: Record<string, { y: string; O: string; W: string }> = {
  fire: { y: '#e0501a', O: '#ff9a3a', W: '#ffe08a' },
  rift: { y: '#8a3ad8', O: '#c070ff', W: '#f0d0ff' },
  boss: { y: '#c02010', O: '#ff5a2a', W: '#ffc070' },
};
export function beaconSprite(stage: number, flame: number, tint: 'fire' | 'rift' | 'boss' = 'fire'): HTMLCanvasElement {
  const k = Math.max(0, Math.min(BEACON_LIT, stage | 0));
  const f = flame > 0 ? 1 + ((flame - 1) & 1) : 0;
  return fromMatrix(`place:beacon:${k}:${f}:${f ? tint : ''}`, () => beaconRows(k, f), () => ({
    s: '#5a524c', S: '#7a706a', d: '#3a3430', t: '#c8b8a0', c: '#4a4440', i: '#2e2c2c', I: '#4a4644',
    a: '#8a8680', A: '#b0aca4', n: '#6a5a3a', h: '#1a1412', l: '#a8a296', L: '#8a8478', e: '#c0401a', E: '#ff8a3a',
    ...FLAME_PAL[tint],
  }), undefined, false, BEACON_COAT);
}

/**
 * The Windharp: two posts crowned with antlers, a beam across, a weathered sounding-board between them with six hide
 * strings over it (the board keeps the strings readable: bare gaps would fill with the sprite's outline), snow at
 * their feet (20 x 27 px). `strung` (0-3): how many of the three snapped strings are restrung (the new ones paler).
 * `hum`: the strings shimmer in an omen's colour.
 */
const HARP_ANTLER = ['a..a..', 'a..a.a', '.a.aa.', '.aaA..', '..aA..', '..AA..'];
const HARP_SNAPPED = [7, 11, 15];
export function harpRows(strung: number): string[] {
  const W = 20;
  const H = 27;
  const g = grid(W, H);
  for (let y = 0; y < HARP_ANTLER.length; y++)
    for (let x = 0; x < 6; x++) {
      const c = HARP_ANTLER[y][x];
      if (c === '.') continue;
      g[y][x] = c;
      g[y][W - 1 - x] = c;
    }
  const beam = HARP_ANTLER.length;
  for (let x = 1; x <= W - 2; x++) g[beam][x] = x === 1 || x === W - 2 ? 'b' : 'B';
  for (let x = 4; x <= W - 5; x++) g[beam + 1][x] = 'b';
  const bar = H - 4;
  for (let y = beam + 1; y <= H - 2; y++) {
    g[y][2] = 'P';
    g[y][3] = 'p';
    g[y][W - 4] = 'p';
    g[y][W - 3] = 'P';
  }
  for (let x = 4; x <= W - 5; x++) g[bar][x] = 'b';
  // the sounding-board, darker at its edges and in a few weathered streaks
  for (let y = beam + 2; y < bar; y++) for (let x = 4; x <= W - 5; x++) g[y][x] = x === 4 || x === W - 5 || y === beam + 2 || (x * 7 + y * 3) % 11 === 0 ? 'K' : 'k';
  // a herder's rag knotted on the left post
  g[beam + 6][1] = 'r';
  g[beam + 7][1] = 'r';
  g[beam + 8][1] = 'r';
  for (const x of [5, 7, 9, 11, 13, 15]) {
    const k = HARP_SNAPPED.indexOf(x);
    if (k < 0 || k < strung) {
      for (let y = beam + 2; y < bar; y++) g[y][x] = k < 0 ? 'g' : 'G';
      continue;
    }
    // snapped: a curl hanging from the beam, a stub standing up from the bar
    for (let y = beam + 2; y < beam + 5; y++) g[y][x] = 'g';
    g[beam + 5][x === 15 ? x - 1 : x + 1] = 'g';
    g[bar - 1][x] = 'g';
    g[bar - 2][x - 1] = 'g';
  }
  // snow drifted at its feet
  for (let x = 0; x < W; x++) if (x % 7 !== 6) g[H - 1][x] = x % 3 === 0 ? 'w' : 'W';
  for (const x of [1, 4, 15, 18]) g[H - 2][x] = 'W';
  return rowsOf(g);
}
export const HARPS = [0, 1, 2, 3].map(harpRows);

export function harpSprite(strung: number, hum: 'rift' | 'boss' | '' = ''): HTMLCanvasElement {
  const k = Math.max(0, Math.min(HARP_STAGES, strung | 0));
  const str = hum === 'rift' ? ['#d8a0ff', '#f0d0ff'] : hum === 'boss' ? ['#ff8a5a', '#ffc090'] : ['#d8ccaa', '#fff2d0'];
  return fromMatrix(`place:harp:${k}:${hum}`, HARPS[k], {
    a: '#ece4cc', A: '#b8ae94', b: '#5a4630', B: '#7a6044', P: '#4a3a2a', p: '#6a5238', r: '#a83a2a', W: '#eef4fa', w: '#c8d6e4', g: str[0], G: str[1],
    k: '#6e604c', K: '#5a4e3e',
  }, undefined, false, HARP_COAT);
}

/**
 * The Stilt Lantern: a crooked pole on three splayed stilts in fen water, a tin lantern hanging from its crook
 * (16 x 30 px). `stage` 0: panes green with moss; 1: scraped clean (dark glass); 2: its well full of Mirewort; 3: lit.
 * `flick` 0/1: the flame's two frames when lit (or glowing for an omen).
 */
const LANTERN_BOX = ['..h..', '.fFf.', 'fpppf', 'fpppf', 'fpppf', 'fwwwf', '.fff.'];
export function lanternRows(stage: number, flick: number): string[] {
  const W = 16;
  const H = 30;
  const g = grid(W, H);
  // the pole, leaning a little, and its crook over to the right
  for (let y = 2; y <= 23; y++) {
    const x = y < 12 ? 4 : 3;
    g[y][x] = 'P';
    g[y][x + 1] = 'p';
  }
  for (let x = 4; x <= 12; x++) g[2][x] = x === 12 ? 'p' : 'P';
  g[1][5] = 'P';
  g[3][6] = 'p';
  // a strip of red cloth knotted under the crook (the cutters' mark)
  g[4][6] = 'r';
  g[5][6] = 'r';
  // the lantern
  const lx = 9;
  const ly = 3;
  for (let y = 0; y < LANTERN_BOX.length; y++)
    for (let x = 0; x < 5; x++) {
      let c = LANTERN_BOX[y][x];
      if (c === '.') continue;
      if (c === 'p') c = stage === 0 ? ((x + y) % 2 ? 'm' : 'M') : stage >= LANTERN_STAGES ? (x === 2 && y === 3 ? (flick ? 'Y' : 'W') : 'L') : x === 2 && y === 3 ? 'k' : 'q';
      if (c === 'w') c = stage >= 2 ? 'o' : 'f';
      g[ly + y][lx + x] = c;
    }
  // stilts: three legs splayed into the mud, a cross-brace
  for (let k = 0; k <= 5; k++) {
    g[23 + k][Math.max(0, 3 - Math.floor(k / 2))] = 'P';
    g[23 + k][4] = 'p';
    g[23 + k][Math.min(W - 1, 5 + Math.floor(k / 2))] = 'P';
  }
  for (let x = 2; x <= 6; x++) g[25][x] = 'p';
  // fen water around its feet, a few reeds
  for (let x = 0; x < W; x++) g[H - 1][x] = x % 4 === 1 ? 'v' : 'V';
  for (let x = 0; x < W; x++) if (x < 1 || x > 7) g[H - 2][x] = x % 3 === 0 ? 'v' : '.';
  for (const [x, h] of [[11, 5], [13, 3], [14, 6], [9, 2]] as const) for (let y = H - 2 - h; y < H - 1; y++) g[y][x] = y === H - 2 - h ? 'R' : 'e';
  return rowsOf(g);
}
export const LANTERNS = [0, 1, 2, 3].map((st) => lanternRows(st, 0));

export function lanternSprite(stage: number, flick = 0, hum: 'rift' | 'boss' | '' = ''): HTMLCanvasElement {
  const k = Math.max(0, Math.min(LANTERN_STAGES, stage | 0));
  const f = k >= LANTERN_STAGES || hum ? flick & 1 : 0;
  // an omen lights even a dark lantern's glass, in the threat's colour
  const lit = k >= LANTERN_STAGES ? ['#e8f0a0', '#fff6c8', '#ffe070'] : ['#d8ecb0', '#fff6d0', '#f0e080'];
  const pane = hum === 'rift' ? ['#c070ff', '#f0d0ff', '#e0a8ff'] : hum === 'boss' ? ['#ff6a3a', '#ffd0a0', '#ffa060'] : lit;
  return fromMatrix(`place:lantern:${k}:${f}:${hum}`, () => (hum && k < LANTERN_STAGES ? lanternRows(LANTERN_STAGES, f) : lanternRows(k, f)), () => ({
    P: '#4a3c2a', p: '#6a5638', r: '#a8402a', h: '#2a2a28', f: '#5a5e5a', F: '#7a807a', m: '#4a6a32', M: '#5e8040',
    q: '#2a3a3e', k: '#3a4a4e', o: '#6fae5a', L: pane[0], W: pane[1], Y: pane[2], V: '#2e4a44', v: '#3e5e54', R: '#8a9a5a', e: '#5a7a3a',
  }), undefined, false, LANTERN_COAT);
}

/**
 * The Bee Tree: a lightning-split oak, leafy on one side and bare on the other, a golden comb hanging in the split and
 * bees about it (17 x 30 px). `frame` moves the bees; `cross` (taken today) sends more of them buzzing.
 */
export function beeTreeRows(frame: number, cross: boolean): string[] {
  const W = 17;
  const H = 30;
  const g = grid(W, H);
  // the leafy crown on the left half, a few dead twigs on the right
  for (let y = 0; y < 13; y++)
    for (let x = 0; x < W; x++) {
      const dx = (x - 5) / 5.6;
      const dy = (y - 6) / 6.2;
      if (dx * dx + dy * dy <= 1) g[y][x] = (x * 7 + y * 3) % 5 === 0 ? 'L' : dx + dy < -0.3 ? 'L' : 'l';
    }
  for (const [x, y] of [[11, 4], [12, 3], [13, 2], [12, 6], [13, 6], [14, 5]] as const) g[y][x] = 'b';
  // the trunk: two halves leaning apart from the split, roots at the foot
  for (let y = 8; y < H - 1; y++) {
    const gap = y < 12 ? 2 : y < 22 ? 3 : 1;
    const lean = y < 14 ? Math.floor((14 - y) / 3) : 0;
    for (let k = 0; k < 3; k++) g[y][5 - lean + k] = k === 0 ? 'B' : 'b';
    for (let k = 0; k < 3; k++) g[y][8 + gap - 1 + lean + k - 1] = k === 2 ? 'B' : 'b';
    for (let x = 8 - lean; x < 7 + gap + lean; x++) if (g[y][x] === '.') g[y][x] = 'h';
  }
  // the comb hanging in the split: hex rows of gold
  for (let y = 14; y < 21; y++) for (let x = 7; x <= 9; x++) g[y][x] = (x + y) % 2 ? 'C' : 'c';
  g[21][8] = 'c';
  // roots and the foot
  for (let x = 2; x < W - 2; x++) g[H - 1][x] = x === 2 || x === W - 3 ? 'r' : 'B';
  g[H - 2][3] = 'r';
  g[H - 2][W - 4] = 'r';
  // bees (they swirl round the split; a crowd when crossed)
  const spots = cross
    ? [[2, 14], [13, 12], [3, 18], [14, 17], [1, 22], [15, 21], [12, 9], [4, 11]]
    : [[3, 15], [13, 13], [14, 19]];
  for (const [x, y] of spots) {
    const yy = y + ((frame + x) & 1 ? 1 : 0);
    if (g[yy]?.[x] === '.') g[yy][x] = 'y';
  }
  return rowsOf(g);
}

export function beeTreeSprite(frame: number, cross: boolean): HTMLCanvasElement {
  const f = frame & 1;
  return fromMatrix(`place:hive:${f}:${cross ? 1 : 0}`, () => beeTreeRows(f, cross), {
    l: '#4f7e34', L: '#6e9e46', b: '#6a4a2e', B: '#4a3220', h: '#1e140a', r: '#5a3e26', c: '#e0a030', C: '#f4c850', y: '#f6d23a',
  }, undefined, false, HIVE_COAT);
}

/** How tall the cairn stands for this many stones. */
export const cairnTier = (stones: number) => (stones >= CAIRN_TIERS[1] ? 2 : stones >= CAIRN_TIERS[0] ? 1 : 0);

/** The sprite standing at a place right now (`t`: seconds, for the pages' flutter). */
export function placeSprite(g: Game, site: PlaceSite, t = 0): HTMLCanvasElement {
  if (FIRST_LAND[site.id]) return landSprite(g, site, t);
  switch (placeDef(site)?.kind) {
    case 'lookout':
      return lookoutSprite(lampHung(g) ? (lampLit(g) ? (thirdLight(g) ? 3 : 2) : 1) : 0);
    case 'cairn':
      return cairnSprite(cairnTier(cairnStones(g)));
    case 'stump':
      return stumpSprite(!placeFound(g, site.id));
    case 'shrine':
      return shrineSprite(placeStage(g, site.id));
    case 'skiff':
      return skiffSprite(!placeFound(g, site.id));
    case 'forge':
      return forgeSprite(usedToday(g, site.id));
    case 'frozen':
      return sleeperSprite(placeStage(g, site.id));
    case 'page':
      return pageSprite(placeFound(g, site.id) ? 2 : Math.floor(t * 2.5 + site.x * 0.7) & 1);
    case 'beacon': {
      // lit, it burns; cold, it still flares on its own while an omen is live (in the omen's colour); a realm beacon
      // site burns while the realm keeps it lit (map2 R1.9)
      const stage = site.realm ? (g.world.siteInfo?.(site)?.lit ? BEACON_LIT : 0) : placeStage(g, site.id);
      const om = liveOmen(g, site.id);
      const burning = stage >= BEACON_LIT || !!om;
      return beaconSprite(stage, burning ? 1 + (Math.floor(t * 6 + site.x) & 1) : 0, om ? om.kind : 'fire');
    }
    case 'harp':
      return harpSprite(placeStage(g, site.id), liveOmen(g, site.id)?.kind ?? '');
    case 'lantern':
      return lanternSprite(placeStage(g, site.id), Math.floor(t * 5 + site.x) & 1, liveOmen(g, site.id)?.kind ?? '');
    case 'hive':
      return beeTreeSprite(Math.floor(t * 4 + site.x), usedToday(g, site.id));
    case 'pool':
      return poolPiece(g, site, t);
    default:
      return denSprite(placeFound(g, site.id));
  }
}

/** The omen at a place while its threat is still abroad (the glow, the flaring beacon, the humming harp). */
export const liveOmen = (g: Game, id: string): Omen | undefined => {
  const om = placeOmen(g, id);
  return om && om.endAt === 0 ? om : undefined;
};

/** An omen's glow colour (r,g,b), and how strong it is now: full while the threat is abroad, fading once it passed. */
export function omenGlow(g: Game, id: string): { rgb: string; css: string; k: number } | null {
  const om = placeOmen(g, id);
  if (!om) return null;
  const rift = om.kind === 'rift';
  const k = om.endAt === 0 ? 1 : om.claimed ? 0 : 0.45;
  if (k <= 0) return null;
  return { rgb: rift ? '200,120,255' : '255,120,70', css: rift ? '#c878ff' : '#ff7846', k };
}

/** Is Old Rootgrubber asleep in this wallow (the z's drift up)? */
export const denAsleep = (g: Game, site: PlaceSite) => placeDef(site)?.kind === 'den' && !placeFound(g, site.id) && !rootgrubber(g);

/** The hover badge over a place: [title, line, line colour]. */
export function placeBadge(g: Game, site: PlaceSite): [string, string, string] {
  // a realm prop (map2 R1.9: a beacon site, a work): what the world says of its state
  if (site.realm) {
    const info = g.world.siteInfo?.(site);
    return info ? [info.name, info.lines[0] ?? '', info.color] : ['', '', '#cfc6b0'];
  }
  const def = placeDef(site);
  if (!def) return ['', '', '#cfc6b0'];
  const spent = '#a8a090';
  const land = landPlate(g, site.id);
  if (land) return [land.name, land.line, land.spent ? spent : '#cfc6b0'];
  const om = placeOmen(g, site.id);
  if (om && om.endAt === 0) return [def.name, `Restless: ${om.threat} is near`, om.kind === 'rift' ? '#d8a8ff' : '#ffb090'];
  if (omenReady(g, site.id)) return [def.name, 'The omen has passed. Click to read what it left', '#e0c8ff'];
  const back = () => ` · back in ${Math.ceil(untilNextDay(g.now) / 3600)}h`;
  switch (def.kind) {
    case 'beacon': {
      const stage = placeStage(g, site.id);
      if (stage === 0) return [def.name, def.hint, '#cfc6b0'];
      if (stage === 1) return [def.name, `Raked clean · wants ${BEACON_FUEL.qty} ${MAT[BEACON_FUEL.id].name} (you have ${countMat(g.p.inv, BEACON_FUEL.id)})`, '#cfc6b0'];
      if (stage === 2) return [def.name, `Stacked with Ashwood · wants a live ${MAT[BEACON_FLAME.id].name} to light it`, '#cfc6b0'];
      return usedToday(g, site.id) ? [def.name, `${def.spent}${back()}`, spent] : [def.name, 'Click to tend the beacon for Beaconwatch', '#cfc6b0'];
    }
    case 'harp': {
      const stage = placeStage(g, site.id);
      if (stage >= HARP_STAGES) return usedToday(g, site.id) ? [def.name, `${def.spent}${back()}`, spent] : [def.name, `Click to listen: the harp's ${currentSeason(g).def.name.replace(/^The /, '')} tune`, '#cfc6b0'];
      if (usedToday(g, site.id)) return [def.name, `Your new string is settling in the cold${back()}`, spent];
      if (!placeFound(g, site.id)) return [def.name, def.hint, '#cfc6b0'];
      return [def.name, `${stage}/${HARP_STAGES} restrung · a string wants ${HARP_STRING.qty} ${MAT[HARP_STRING.id].name} (you have ${countMat(g.p.inv, HARP_STRING.id)})`, '#cfc6b0'];
    }
    case 'lantern': {
      const stage = placeStage(g, site.id);
      if (stage >= LANTERN_STAGES) return usedToday(g, site.id) ? [def.name, `${def.spent}${back()}`, spent] : [def.name, "It burns Mirewort. Click to trim the wick for Lampwright's Path", '#cfc6b0'];
      if (usedToday(g, site.id)) return [def.name, `The wick is still drinking${back()}`, spent];
      if (stage === 0) return [def.name, def.hint, '#cfc6b0'];
      if (stage === 1) return [def.name, `1/${LANTERN_STAGES} · its well wants ${LANTERN_OIL.qty} ${MAT[LANTERN_OIL.id].name} (you have ${countMat(g.p.inv, LANTERN_OIL.id)})`, '#cfc6b0'];
      return [def.name, `2/${LANTERN_STAGES} · the wick is ready. Click to light it`, '#cfc6b0'];
    }
    case 'pool':
      return poolBadge(g, site, def);
    case 'hive': {
      if (usedToday(g, site.id)) return [def.name, `${def.spent}${back()}`, spent];
      const have = countMat(g.p.inv, BEE_SMOKE.id);
      const smoke = have >= BEE_SMOKE.qty ? `you have ${BEE_SMOKE.qty} ${MAT[BEE_SMOKE.id].name} for smoke` : `bring ${BEE_SMOKE.qty} ${MAT[BEE_SMOKE.id].name} for smoke, or get stung (you have ${have})`;
      return [def.name, `${def.hint} · ${smoke}`, '#cfc6b0'];
    }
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
    case 'shrine': {
      const stage = placeStage(g, site.id);
      const back = ` · back in ${Math.ceil(untilNextDay(g.now) / 3600)}h`;
      if (stage >= SHRINE_STAGES) return usedToday(g, site.id) ? [def.name, `You rang the bell today${back}`, spent] : [def.name, "Click to ring the bell for a Keeper's Blessing", '#cfc6b0'];
      return usedToday(g, site.id) ? [def.name, `${def.spent}${back}`, spent] : [def.name, `${def.hint} · ${stage}/${SHRINE_STAGES} cleared`, '#cfc6b0'];
    }
    case 'forge':
      return usedToday(g, site.id) ? [def.name, `${def.spent} · back in ${Math.ceil(untilNextDay(g.now) / 3600)}h`, spent] : [def.name, def.hint, '#cfc6b0'];
    case 'frozen': {
      const stage = placeStage(g, site.id);
      if (stage >= 2) return [def.name, def.spent ?? '', spent];
      if (stage === 0) return [def.name, def.hint, '#cfc6b0'];
      const n = pagesFound(g);
      return [def.name, n >= SLEEPER_PAGES.length ? 'Click to give him back his pages' : `His pages found: ${n}/${SLEEPER_PAGES.length} · the rest lie in the snow`, '#cfc6b0'];
    }
    case 'skiff':
    case 'page':
      return placeFound(g, site.id) ? [def.name, def.spent ?? '', spent] : [def.name, def.hint, '#cfc6b0'];
    default:
      return [def.name, def.hint, '#cfc6b0'];
  }
}

/** How high (tiles) a place's piece stands: badges go above it, the goal chevron over it. */
const HEIGHT: Record<string, number> = { lookout: 2, den: 0.6, cairn: 0.7, stump: 0.55, shrine: 1.05, skiff: 0.55, forge: 0.95, frozen: 1.05, page: 0.4, beacon: 1.75, harp: 1.65, lantern: 1.8, hive: 1.8, pool: 1.45 };
export const placeHeight = (id: string) => HEIGHT[PLACE[id]?.kind ?? ''] ?? LAND_HEIGHT[FIRST_LAND[id]?.kind] ?? 0.55;

/**
 * Quests Q4: the Sunk Chest, half swallowed by the fen mud at the Stilt Lantern's foot, its lid tilted up out of the
 * black water: iron bands, a brass hasp, a rope handle, mud lapping its sides (16 x 9 px; a low voxel model in 3D).
 * `glint` 0/1: the hasp catches the lantern light.
 */
export function sunkChestRows(glint: number): string[] {
  return even([
    '...hhhhhhh......',
    '..hHHbHHHHbh....',
    '.hHHHbHHHHbHHh..',
    '.kKKKbKKKKbKKKk.',
    'r.kKKbK' + (glint ? 'Y' : 'y') + 'KKbKKk.r',
    '.rkKKbKKKKbKkr..',
    'MMMkKbKKKKbkMMM.',
    'mMMMMMMMMMMMMMMm',
    '.mwMMmMMMwMMmm..',
  ]);
}
export function sunkChestSprite(glint = 0): HTMLCanvasElement {
  const f = glint & 1;
  return fromMatrix(`hidden:sunkchest:${f}`, () => sunkChestRows(f), {
    H: '#6e5236', h: '#4a3622', K: '#5a4228', k: '#3a2a1a', b: '#34363c', y: '#b08a38', Y: '#f0d27a', r: '#8a7a52',
    M: '#2a2a1e', m: '#3a3a28', w: '#4e6a5e',
  }, undefined, false, CHEST_COAT);
}
/**
 * Quests Q9: the loose flagstone on Hollow Stair depth 12, rocked up at its back edge out of its bed: a worn grey
 * slab with a crack across it, its raised lip catching the torchlight (14 x 4 px; a low slab in 3D; the grit and dust
 * from its seam are the ground mark, Renderer.flagstoneGround).
 */
export function flagstoneRows(): string[] {
  return even([
    '..LLLLLLLLLL..',
    '.LSSSScSSSSSL.',
    'kSSSScccSSSSSk',
    'dkkkkkkckkkkkd',
  ]);
}
export function flagstoneSprite(): HTMLCanvasElement {
  return fromMatrix('hidden:flagstone', flagstoneRows, { L: '#d2d0c8', S: '#a3a39c', c: '#1c1a1c', k: '#6c6c68', d: '#38363a' }, undefined, false, FLAGSTONE_COAT);
}
/** A hidden thing's sprite, by id (the Sunk Chest, the loose flagstone). */
export function hiddenSprite(id: string, t = 0): HTMLCanvasElement | null {
  if (id === 'mf_sunkchest') return sunkChestSprite(Math.floor(t * 0.7) % 5 === 0 ? 1 : 0);
  if (id === 'dg_flagstone') return flagstoneSprite();
  return null;
}
