/**
 * The places (game/places.ts) as pixel-art sprites: they stand in the world as decor pieces, so in 3D each becomes a
 * voxel model and in classic 2D a crisp sprite. One sprite pixel is 1/16 tile, anchored at the bottom centre.
 * The look follows the place's state: the cairn grows with the realm's stones, the stump loses its sack once searched,
 * the wallow's bracken lies flat once Old Rootgrubber is beaten, the shrine's reeds thin with each clearing, the
 * forge's coals dim once read for the day, the sleeper's page leaves his hand and his cloak is drawn over his face.
 */
import { PLACE, SHRINE_STAGES, SLEEPER_PAGES } from '../data/places';
import type { Game } from '../game/game';
import { CAIRN_TIERS, cairnDoneToday, cairnStones, pagesFound, placeFound, placeStage, rootgrubber, usedToday } from '../game/places';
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
/** Rows (sprite pixels) under each part's base, and how far (tiles) the faces stand from the centre. */
export const LOOKOUT_LIFT = { deck: LOOKOUT_LEGS.length, rail: LOOKOUT_LEGS.length + 2, roof: LOOKOUT_LEGS.length + 6 };
export const LOOKOUT_HALF = 0.375;
const LOOKOUT_PAL = { r: '#6e3b2a', R: '#93523a', p: '#5a3e26', b: '#8a6440', P: '#a8804f', D: '#4a3220', l: '#5f4128', L: '#b8925e', x: '#4e3520' };
const LOOKOUT_PARTS: Record<string, string[]> = { roof: LOOKOUT_ROOF, rail: LOOKOUT_RAIL, deck: LOOKOUT_DECK, legs: LOOKOUT_LEGS, back: LOOKOUT_LEGS_BACK, srail: LOOKOUT_SIDE_RAIL, slegs: LOOKOUT_SIDE_LEGS };
export function lookoutPart(part: keyof typeof LOOKOUT_PARTS & string): HTMLCanvasElement {
  return fromMatrix(`place:lookout:${part}`, LOOKOUT_PARTS[part], LOOKOUT_PAL);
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

export function lookoutSprite(): HTMLCanvasElement {
  return fromMatrix('place:lookout', LOOKOUT, LOOKOUT_PAL);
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
  });
}

export function skiffSprite(full: boolean): HTMLCanvasElement {
  return fromMatrix(`place:skiff:${full ? 1 : 0}`, SKIFFS[full ? 1 : 0], { H: '#8a6a44', h: '#5e4a34', j: '#46362a', M: '#3a3a26', w: '#6a8a80', l: '#9a7a50', k: '#a8986a', K: '#7a6a48', y: '#5a3a22' });
}

/** The forge; its coals burn low once they have been read for the day. */
export function forgeSprite(dim: boolean): HTMLCanvasElement {
  return fromMatrix(`place:forge:${dim ? 1 : 0}`, FORGE, {
    s: '#4a4440', S: '#6a625c', d: '#34302c', h: '#1a1210', c: '#3a3430', A: '#5a5e68', a: '#3a3d45',
    E: dim ? '#8a3a1e' : '#ff7a2a', e: dim ? '#4a2418' : '#c03a1a', O: dim ? '#c0602a' : '#ffd27a',
  });
}

export function sleeperSprite(stage: number): HTMLCanvasElement {
  const k = Math.max(0, Math.min(2, stage | 0));
  return fromMatrix(`place:sleeper:${k}`, SLEEPERS[k], {
    K: '#8a96a2', k: '#5e6a76', W: '#eef4fa', w: '#c8d6e4', C: k >= 2 ? '#3e4a5e' : '#6a4a3a', c: k >= 2 ? '#2e3848' : '#4a3428',
    f: '#d8c0a8', e: '#7a5a48', m: '#5a3a2a', P: '#f4ecd0', p: '#d8ccb0', l: '#7a5a3a', b: '#3a2a20',
  });
}

/** A page under its stone (`frame` 0/1 while it flutters), or the bare stone (2). */
export function pageSprite(frame: number): HTMLCanvasElement {
  const k = Math.max(0, Math.min(2, frame | 0));
  return fromMatrix(`place:page:${k}`, PAGES[k], { p: '#c8b07a', P: '#efdfae', i: '#5a4a3a', k: '#5e6a76', K: '#8a96a2', W: '#eef4fa' });
}

/** How tall the cairn stands for this many stones. */
export const cairnTier = (stones: number) => (stones >= CAIRN_TIERS[1] ? 2 : stones >= CAIRN_TIERS[0] ? 1 : 0);

/** The sprite standing at a place right now (`t`: seconds, for the pages' flutter). */
export function placeSprite(g: Game, site: PlaceSite, t = 0): HTMLCanvasElement {
  switch (PLACE[site.id]?.kind) {
    case 'lookout':
      return lookoutSprite();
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
const HEIGHT: Record<string, number> = { lookout: 2, den: 0.6, cairn: 0.7, stump: 0.55, shrine: 1.05, skiff: 0.55, forge: 0.95, frozen: 1.05, page: 0.4 };
export const placeHeight = (id: string) => HEIGHT[PLACE[id]?.kind ?? ''] ?? 0.55;
