/**
 * Standing props (street lamps, braziers, banners) as pixel-art sprites, so they become voxel models in 3D and stay
 * crisp sprites in classic 2D. One sprite pixel is 1/16 tile; the anchor is the bottom centre of the canvas, so every
 * prop is drawn symmetric around its post.
 */
import type { Coat } from './coat';
import type { MatName } from './icons/materials';
import { fromMatrix, shade } from './sprites';

/** The kit's stuffs without grain for each of a prop's: grain on so few pixels costs a model up to twice the faces. */
const PLAIN = { wood: 'heartwood', stone: 'strap', metal: 'iron', cloth: 'linen' } as const satisfies Record<string, MatName>;
/**
 * A prop's coat (coat.ts): the letters of its palette by the stuff they are, and what has grown on it. A letter left out
 * stays flat: flame, lit glass, water, snow, leaves, carved letters.
 */
export function coatBy(stuffs: Partial<Record<keyof typeof PLAIN, string>>, accents?: Coat['accents'], seed?: number): Coat {
  const mats: Record<string, MatName> = {};
  for (const [stuff, letters] of Object.entries(stuffs)) for (const l of letters) mats[l] = PLAIN[stuff as keyof typeof PLAIN];
  return { mats, accents, seed };
}

// (the street lamps and braziers wear none: shaded, their iron went violet and a lamp's cap as bright as its glass)
const BANNER_COAT = coatBy({ wood: 'q', cloth: 'rRhyt' });
const SIGNPOST_COAT = coatBy({ wood: 'pbB' });
const RAG_COAT = coatBy({ wood: 'p', cloth: 'rR' });
// (the seed: where the moss falls, so that each stone stays within 40% more corners)
const MENHIR_COAT = coatBy({ stone: 'sSd' }, ['moss'], 3);
const PILLAR_COAT = coatBy({ stone: 'SsdDc' });

/** Height of the light above the ground, in tiles (for glows and 3D lights). */
export const LAMP_LIGHT_H = 1.0;
export const BRAZIER_LIGHT_H = 0.65;

export const LAMP = [
  '....G....',
  '...gkg...',
  '..gkkkp..',
  '.Ggggggg.',
  '..kLWLk..',
  '..kWWWk..',
  '..kLWLk..',
  '..ggggg..',
  '...pkp...',
  '..g.k.g..',
  '...pgp...',
  '....k....',
  '....k....',
  '....k....',
  '....k....',
  '....k....',
  '...pgp...',
  '...pkp...',
  '...pkp...',
  '..pggkp..',
  '..pkkkp..',
  '.ppppppp.',
];

/** A town street lamp: iron post, glass lantern. `lit` false: gone out, its glass dark and its copper dull (a mark not yet mended).
 * `odd`: the one lamp of a planned town that burns green-gold (the last of its plan's lamps). */
export function lampSprite(odd = false, lit = true): HTMLCanvasElement {
  if (!lit) return fromMatrix('prop:lamp:out', LAMP, { k: '#4b4038', p: '#2a2420', g: '#6e5140', G: '#8d6d50', L: '#33383f', W: '#4a525b' });
  if (odd) return fromMatrix('prop:lamp:odd', LAMP, { k: '#564439', p: '#2a2420', g: '#6f8a2e', G: '#b4d454', L: '#c9e668', W: '#f2ffc8' });
  return fromMatrix('prop:lamp', LAMP, { k: '#564439', p: '#2a2420', g: '#aa6734', G: '#f7c374', L: '#ffd27a', W: '#fff4cf' });
}

const BRAZIER = [
  ['...f.f...', '..fFfFf..', '..fFWFf..', '...fWf...'],
  ['..f...f..', '..fFfFf..', '..FfWfF..', '...fWf...'],
];
const BRAZIER_BASE = ['.bbbbbbb.', '..bBBBb..', '...bbb...', '....p....', '....p....', '....p....', '....p....', '...ppp...', '..ppppp..'];

/** A standing brazier (below ground), two flicker frames; `flame` is the biome's torch colour as "r,g,b". */
const BRAZIER_ROWS = [0, 1].map((f) => [...BRAZIER[f], ...BRAZIER_BASE]);
export function brazierSprite(frame: number, flame = '255,150,60'): HTMLCanvasElement {
  // the palette (and its parsing) only on a cache miss: braziers are asked for every frame
  return fromMatrix(`prop:brazier:${frame & 1}:${flame}`, BRAZIER_ROWS[frame & 1], () => {
    const [r, g, b] = flame.split(',').map(Number);
    const hex = '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, v | 0)).toString(16).padStart(2, '0')).join('');
    return { f: hex, F: shade(hex, 0.45), W: '#fff2c8', b: '#3a322c', B: '#5a4a3a', p: '#2a2420' };
  });
}

/** Cloth columns to the right of the pole; the pole sits in the middle column so the anchor is the pole's foot. */
const CLOTH_W = 8;
const BANNER_H = 29;

/**
 * A town banner on its pole, `frame` 0..3 of a slow wave (the cloth's columns ripple and catch the light); `flip`
 * hangs the cloth on the left of the pole (a pair framing a gate).
 */
export function bannerSprite(frame: number, flip = false, cloth = '#8b1e2e', trim = '#e8c860'): HTMLCanvasElement {
  const f = ((frame % 4) + 4) % 4;
  const k = `prop:banner:${f}:${cloth}:${trim}`;
  // rows and shades only on a cache miss (banners are asked for every frame)
  return fromMatrix(k, bannerRowsMemo(f), () => ({
    q: '#3a2a1a',
    y: trim,
    t: shade(trim, -0.25),
    r: cloth,
    R: shade(cloth, -0.3),
    h: shade(cloth, 0.18),
  }), 'rgba(20,14,10,0.9)', flip, BANNER_COAT);
}

const BANNER_ROWS: string[][] = [];
/** bannerRows, built once per frame of the wave. */
function bannerRowsMemo(f: number): string[] {
  return (BANNER_ROWS[f] ??= bannerRows(f));
}

/** The banner's pixel rows for wave frame `f` (0..3): pure, so it can be tested without a canvas. */
export function bannerRows(f: number): string[] {
  const W = CLOTH_W * 2 + 1;
  const grid: string[][] = Array.from({ length: BANNER_H }, () => Array(W).fill('.'));
  const pole = CLOTH_W;
  grid[0][pole] = 'y';
  for (let y = 1; y < BANNER_H; y++) grid[y][pole] = 'q';
  grid[BANNER_H - 1][pole - 1] = 'q';
  grid[BANNER_H - 1][pole + 1] = 'q';
  // the crossbar and the cloth hanging from it
  for (let c = 1; c <= CLOTH_W; c++) grid[2][pole + c] = 'q';
  const top = 3;
  const len = 11;
  for (let c = 1; c <= CLOTH_W; c++) {
    const ph = (f * Math.PI) / 2 + c * 0.75;
    const dy = Math.round(Math.sin(ph) * 0.9 * (c / CLOTH_W));
    const lit = Math.cos(ph);
    const body = lit > 0.45 ? 'h' : lit < -0.45 ? 'R' : 'r';
    // a swallow-tail end: the middle columns are a little shorter
    const tail = c > 2 && c < CLOTH_W - 1 ? (c === 4 || c === 5 ? -2 : -1) : 0;
    for (let y = top; y < top + len + tail; y++) {
      const yy = y + Math.max(0, dy);
      if (yy >= BANNER_H) continue;
      grid[yy][pole + c] = y === top || y === top + len + tail - 1 ? 't' : body;
    }
    // the emblem
    if (c === 4 || c === 5) for (const ey of [top + 4, top + 5]) grid[ey + Math.max(0, dy)][pole + c] = 'y';
  }
  return grid.map((r) => r.join(''));
}

/** A wooden signpost at a road fork: a post with two boards pointing either way (`flip` mirrors it). */
const SIGNPOST = [
  '.....p.....',
  'bbbbbpbbbb.',
  'bBBBBpBBBBb',
  'bbbbbpbbbb.',
  '.....p.....',
  '.bbbbpbbbbb',
  'bBBBBpBBBBb',
  '.bbbbpbbbbb',
  '.....p.....',
  '.....p.....',
  '.....p.....',
  '.....p.....',
  '.....p.....',
  '.....p.....',
  '.....p.....',
  '....ppp....',
];
export function signpostSprite(flip = false): HTMLCanvasElement {
  return fromMatrix('prop:signpost', SIGNPOST, { p: '#4a3422', b: '#7a5634', B: '#a8835a' }, 'rgba(20,14,10,0.9)', flip, SIGNPOST_COAT);
}

/** A red rag on a crooked stake (data/firstwalks.ts): somebody's word that what lives past here bites. */
const RAG = [
  '....p....',
  '...ppr...',
  '...prrr..',
  '...prRrrr',
  '...prRRr.',
  '...pprr..',
  '...p.rRr.',
  '...p..r..',
  '...pp....',
  '....p....',
  '....p....',
  '....p....',
  '...ppp...',
];
export function ragSprite(): HTMLCanvasElement {
  return fromMatrix('prop:rag', RAG, { p: '#5a4230', r: '#b3322c', R: '#d9584a' }, undefined, false, RAG_COAT);
}

/** Standing stones (three shapes), weathered grey with moss low down; `v` picks the shape. */
const MENHIRS = [
  ['..sss..', '.sSSss.', '.sSSss.', 'sSSSsss', 'sSSssss', 'sSSssss', 'sSSssds', 'sSsssds', 'sSsssds', 'sSssdds', 'sSssdds', 'sssmdds', 'smsmdds', 'mmsmmdd', 'mmmmmdd'],
  ['...ss..', '..sSs..', '..sSss.', '.sSSss.', '.sSSss.', '.sSsss.', '.sSssd.', '.sSssd.', '.sSssd.', 'ssSssds', 'ssSssds', 'sSsmsds', 'mmsmmdd', 'mmmmmdd'],
  ['.sss...', 'sSSss..', 'sSSsss.', 'sSSssss', '.SSssss', '.SsssdS', '.Ssssds', '.ssssds', 'sssmdds', 'mmsmmdd', 'mmmmmdd'],
];
export function menhirSprite(v = 0): HTMLCanvasElement {
  const k = ((v % 3) + 3) % 3;
  return fromMatrix(`prop:menhir:${k}`, MENHIRS[k], { s: '#7d7a74', S: '#a29e96', d: '#5a5752', m: '#4f6a3a' }, undefined, false, MENHIR_COAT);
}

/** A broken pillar of an older realm (three heights), pale stone with a capital or a jagged break. */
const PILLARS = [
  ['.c.cc..', 'ccccccc', '.SsssS.', '.Ssssd.', '.Ssssd.', '.Ssssd.', '.Ssssd.', '.Ssssd.', '.Ssssd.', '.Ssssd.', '.Ssssd.', '.Ssssd.', '.SssvD.', '.SsvvD.', 'ccccccc', 'ccccccc'],
  ['..s.s..', '.Ss.sd.', '.Ssssd.', '.Ssssd.', '.Ssssd.', '.Ssvsd.', '.Ssvvd.', 'ccccccc', 'ccccccc'],
  ['...s...', '.sSs.d.', '.Sssdd.', '.Ssssd.', '.Ssssd.', '.Ssssd.', '.Ssssd.', '.SsvsD.', '.Svvvd.', '.SvssD.', 'ccccccc', 'ccccccc'],
];
export function pillarSprite(v = 0): HTMLCanvasElement {
  const k = ((v % 3) + 3) % 3;
  return fromMatrix(`prop:pillar:${k}`, PILLARS[k], { S: '#d6cdb8', s: '#bdb29a', d: '#948a74', D: '#7a7060', c: '#a89c84', v: '#4f6a3a' }, undefined, false, PILLAR_COAT);
}
