/**
 * Procedural pixel art. Sprites are small string matrices + palettes, rendered once
 * into offscreen canvases (with an automatic dark outline) and cached by key.
 */

import { HARE_ROWS, BANDIT_ROWS, BOG_ROWS, BROCK_ROWS, BULWARK_ROWS, CAIRN_ROWS, YOKE_ROWS, DRIFT_ROWS, GULPER_ROWS, HUSK_ROWS, LEAPER_ROWS, MOLE_ROWS, RAIDER_ROWS, TENDER_ROWS, TROLL_ROWS, HEAVER_ROWS, HOUND_ROWS, SKULK_ROWS, STALKER_ROWS } from './foes';
import { type Coat, putOn } from './coat';
import { BOSS_LOOKS, GUARDIANS } from './bossrows';
import { HURT, STEPPERS, from, moved } from './strides';
import { MARK, coatOf } from './coats';
import { grow, plantPalette, type BoulderKind, type PlantKind } from './plants';

export type Palette = Record<string, string>;

const cache = new Map<string, HTMLCanvasElement>();

const DONE = Symbol('sprite');
/**
 * A sprite builder memoized on its arguments through nested maps: asked for every frame, it then hands back the same
 * canvas without building a key string (the arguments are strings, numbers, booleans and undefined).
 */
export function memoArgs<A extends (string | number | boolean | undefined)[], R>(f: (...a: A) => R): (...a: A) => R {
  const root = new Map<unknown, unknown>();
  return (...a: A): R => {
    let m = root;
    for (let i = 0; i < a.length; i++) {
      let n = m.get(a[i]) as Map<unknown, unknown> | undefined;
      if (!n) m.set(a[i], (n = new Map()));
      m = n;
    }
    if (m.has(DONE)) return m.get(DONE) as R;
    const r = f(...a);
    m.set(DONE, r);
    return r;
  };
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  if (hex.length === 4) {
    r = parseInt(hex[1] + hex[1], 16);
    g = parseInt(hex[2] + hex[2], 16);
    b = parseInt(hex[3] + hex[3], 16);
  }
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt)));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

/** The pixels each matrix sprite was painted from (the 3D view builds its voxel models from them: no GPU readback). */
const pixelsOf = new WeakMap<HTMLCanvasElement, ImageData>();

/** The RGBA pixels of a sprite made by `fromMatrix` (undefined for other canvases). */
export function spritePixels(c: HTMLCanvasElement): ImageData | undefined {
  return pixelsOf.get(c);
}

/** Half how deep a picture's 3D model is at its thickest, in pixels, where the picture's own size should not tell (voxel.ts). */
export const depthOf = new WeakMap<HTMLCanvasElement, number>();
const rgbaCache = new Map<string, number[] | null>();
/** A CSS colour as [r, g, b, a(0..255)]: '#rgb', '#rrggbb', 'rgb()' and 'rgba()' (null for anything else). */
export function parseRgba(css: string): number[] | null {
  let v = rgbaCache.get(css);
  if (v !== undefined) return v;
  v = null;
  const s = css.trim();
  if (s[0] === '#' && (s.length === 4 || s.length === 7)) {
    const h = s.length === 4 ? s[1] + s[1] + s[2] + s[2] + s[3] + s[3] : s.slice(1);
    const n = parseInt(h, 16);
    if (!Number.isNaN(n)) v = [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
  } else {
    const m = /^rgba?\(([^)]+)\)$/.exec(s);
    if (m) {
      const p = m[1].split(',').map((x) => parseFloat(x));
      if (p.length >= 3 && p.every((x) => !Number.isNaN(x)))
        v = [Math.round(p[0]), Math.round(p[1]), Math.round(p[2]), p.length > 3 ? Math.round(Math.max(0, Math.min(1, p[3])) * 255) : 255];
    }
  }
  rgbaCache.set(css, v);
  return v;
}

/** Render a string matrix with a palette (or a function giving it), adding a 1px outline; `coat`: what its paints are made of (coat.ts). Cached by key. */
export function fromMatrix(key: string, matrix: string[] | (() => string[]), palette: Palette | (() => Palette), outline = 'rgba(20,14,10,0.9)', flip = false, coat?: Coat): HTMLCanvasElement {
  const k = flip ? key + ':f' : key;
  const hit = cache.get(k);
  if (hit) return hit;
  // a palette may come as a function: its shades are only worked out on a miss (sprites are asked for every frame)
  const pal = typeof palette === 'function' ? palette() : palette;
  // so may the rows: a builder that works them out is only run on a miss too
  const c = paintMatrix(typeof matrix === 'function' ? matrix() : matrix, pal, outline, flip, coat);
  cache.set(k, c);
  return c;
}

/** A painted sprite's pixels in its coat: all but its outline. */
function dress(coat: Coat, d: Uint8ClampedArray, w: number, h: number, at: (x: number, y: number) => string) {
  const letters: string[] = [], rgb = new Int32Array(w * h).fill(-1);
  for (let i = 0; i < rgb.length; i++) {
    letters.push(at(i % w, (i / w) | 0));
    if (letters[i] !== '.' && d[i * 4 + 3] === 255) rgb[i] = (d[i * 4] << 16) | (d[i * 4 + 1] << 8) | d[i * 4 + 2];
  }
  putOn(coat, rgb, letters, w, h);
  rgb.forEach((c, i) => c >= 0 && ((d[i * 4] = c >> 16), (d[i * 4 + 1] = (c >> 8) & 255), (d[i * 4 + 2] = c & 255)));
}

/** The picture `fromMatrix` keeps, painted anew and kept by nobody (for those with a cache of their own: figures.ts). */
export function paintMatrix(rows: string[], pal: Palette, outline: string, flip: boolean, coat?: Coat): HTMLCanvasElement {
  const h = rows.length;
  let w = 0;
  for (const r of rows) if (r.length > w) w = r.length;
  const c = makeCanvas(w + 2, h + 2);
  const ctx = c.getContext('2d')!;
  const at = (x: number, y: number) => (y >= 0 && y < h && x >= 0 && x < rows[y].length ? rows[y][flip ? w - 1 - x : x] : '.');
  const W = w + 2;
  const img = ctx.createImageData(W, h + 2);
  const d = img.data;
  let ok = true;
  const put = (x: number, y: number, css: string) => {
    const v = parseRgba(css);
    if (!v) return (ok = false);
    const o = ((y + 1) * W + x + 1) * 4;
    d[o] = v[0];
    d[o + 1] = v[1];
    d[o + 2] = v[2];
    d[o + 3] = v[3];
    return true;
  };
  // outline
  if (outline) {
    for (let y = -1; y <= h; y++)
      for (let x = -1; x <= w; x++) {
        if (at(x, y) !== '.' && at(x, y) !== undefined) continue;
        const n = [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)];
        if (n.some((ch) => ch && ch !== '.')) put(x, y, outline);
      }
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const ch = at(x, y);
      if (!ch || ch === '.') continue;
      const col = pal[ch];
      if (!col) continue;
      put(x, y, col);
    }
  if (ok && coat) dress(coat, d, W, h + 2, (x, y) => at(x - 1, y - 1) ?? '.');
  if (ok) {
    ctx.putImageData(img, 0, 0);
    pixelsOf.set(c, img);
  } else {
    // a colour we cannot parse (a named colour, hsl()): paint it the canvas way, pixel by pixel
    if (outline) {
      ctx.fillStyle = outline;
      for (let y = -1; y <= h; y++)
        for (let x = -1; x <= w; x++) {
          if (at(x, y) !== '.' && at(x, y) !== undefined) continue;
          if ([at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)].some((ch) => ch && ch !== '.')) ctx.fillRect(x + 1, y + 1, 1, 1);
        }
    }
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const ch = at(x, y);
        if (!ch || ch === '.') continue;
        const col = pal[ch];
        if (!col) continue;
        ctx.fillStyle = col;
        ctx.fillRect(x + 1, y + 1, 1, 1);
      }
  }
  return c;
}

// ------------------------------------------------------------------ characters
/** Facing right: the face looks that way, the hair falls behind. */
const HUMAN_HEAD = [
  '......hhhh......',
  '.....hhhhhh.....',
  '.....hhssss.....',
  '.....hsesse.....',
  '.....hsssss.....',
  '......ssss......',
  '....tttttttt....',
];
/** Standing (and the moment the legs pass), then the two steps: arms swing against the legs. */
export const HUMAN_ROWS: string[][] = [
  [
    ...HUMAN_HEAD,
    '...tTttccttTt...',
    '...stTttttTts...',
    '...s.tttttt.s...',
    '.....tTbbTt.....',
    '.....pp..pp.....',
    '.....pp..pp.....',
    '.....BB..BB.....',
  ],
  [
    ...HUMAN_HEAD,
    '..ttTttccttTt...',
    '..st.TttttTtts..',
    '..s..tttttt.s...',
    '.....tTbbTt.....',
    '....ppp..ppp....',
    '...pp......pp...',
    '...B.......BBB..',
  ],
  [
    ...HUMAN_HEAD,
    '...tTttccttTtt..',
    '...stTtttt.Tts..',
    '...ss.tttt...s..',
    '.....tTbbTt.....',
    '....pppp.pp.....',
    '...pp....pp.....',
    '...BB...BBB.....',
  ],
];

function humanSpriteRaw(tunic: string, hair: string, skin: string, frame: number, flip: boolean, helm?: string): HTMLCanvasElement {
  const pal = (): Palette => ({
    h: helm ?? hair,
    s: skin,
    e: '#1a1410',
    t: tunic,
    T: shade(tunic, -0.3),
    c: shade(tunic, 0.35),
    b: '#3a2a1a',
    p: '#4a3c30',
    B: '#2a1c12',
  });
  return fromMatrix(`hum:${tunic}:${hair}:${skin}:${helm}:${frame}`, HUMAN_ROWS[frame] ?? HUMAN_ROWS[0], pal, 'rgba(20,14,10,0.9)', flip);
}

const BEAST = [
  '................',
  '...........aa...',
  '..........cccc..',
  '.cc......ccccec.',
  'cCcccccccccccccn',
  '.ccccccccccccc..',
  '.cCcccccccCcc...',
  '..ccccccccccc...',
  '..ll.ll..ll.ll..',
  '..ll.ll..ll.ll..',
];
const BEAST_B = [
  '................',
  '...........aa...',
  '..........cccc..',
  '.cc......ccccec.',
  'cCcccccccccccccn',
  '.ccccccccccccc..',
  '.cCcccccccCcc...',
  '..ccccccccccc...',
  '.ll..ll.ll..ll..',
  '.l....l.l....l..',
];
/** The third picture of a four-legged walk: the legs gathered under the body. */
const BEAST_C = [...BEAST.slice(0, 8), '...lll...lll....', '..l..l...l..l...'];
/**
 * The first lands' three beasts, each its own animal (standing, legs out, legs gathered). A boar: a high bristled back
 * over short legs, its snout and tusk near the ground. A wolf: long legs, a deep chest, ears and tail up. A whelp:
 * mostly ears, ruff and tail.
 */
const BOAR_BODY = [
  '....a.a.a.......',
  '...aHaHaHa......',
  '..cccccccccaa...',
  '.cccccccccccccc.',
  'Ccccccccccccec..',
  'C.cccccccccccccn',
  '..Ccccccccccaccn',
  '..CCccccccCcaC..',
  '...CCCCCCCCC....',
];
export const BOAR_ROWS: string[][] = [
  [...BOAR_BODY, '...ll.l..l.ll...', '...nn.n..n.nn...'],
  [...BOAR_BODY, '..ll..l..l..ll..', '..n..n....n..n..'],
  [...BOAR_BODY, '...lll....lll...', '....nn....nn....'],
];
const WOLF_BODY = [
  '..........C.c...',
  '..........ccc...',
  'c........cccecc.',
  'cc.......cccccnn',
  '.cc..HHHHccaa...',
  '..cccccccccaa...',
  '...cccccccccc...',
  '...CccccCCcCc...',
];
export const WOLF_ROWS: string[][] = [
  [...WOLF_BODY, '...lC......cl...', '...ll......ll...', '...l.l.....l.l..', '...l.l.....l.l..'],
  [...WOLF_BODY, '..llC......cll..', '..l.l......l.l..', '.l...l....l...l.', '.l...l....l...l.'],
  [...WOLF_BODY, '...lCl....lcl...', '....ll....ll....', '....ll....ll....', '...l.l.....l....'],
];
const WHELP_BODY = [
  '.........c....c.',
  '.aa......cc..cc.',
  'aaaa.....cccccc.',
  'aaaa.....ccecccc',
  '.aaa..aaacccccnn',
  '..accccaaaccccc.',
  '...ccccccaaac...',
  '...CccccccCC....',
];
export const WHELP_ROWS: string[][] = [
  [...WHELP_BODY, '...ll.l..l.l....', '...l..l..l.l....'],
  [...WHELP_BODY, '..ll..l..l.ll...', '..l....l.l...l..'],
  [...WHELP_BODY, '....ll...lll....', '....l.l...l.....'],
];
/** Creatures that wear a picture of their own (by monster id; the kind they belong to in the rules stays the same). */
const LOOKS: Record<string, string> = {
  boar: 'boar', wolf: 'wolf', stalker: 'stalker', kindlehound: 'hound', ember_skulk: 'skulk', snowheaver: 'heaver', thicket_whelp: 'whelp', cinder_mole: 'mole', drift_lurker: 'drift',
  bandit: 'bandit', husk: 'husk', raider: 'raider', troll: 'troll', rime_bulwark: 'bulwark', lurker: 'bog', fen_tender: 'tender', mud_gulper: 'gulper', fen_leaper: 'leaper',
  wb_mossback: 'mossback', wb_murkmother: 'murkmother', wb_kilnheart: 'kilnheart', wb_shepherd: 'shepherd',
};
/** `color` tells the rift's guardians apart, who share an id. */
export const lookOfMonster = (id: string, shape: string, color = ''): string => LOOKS[id] ?? ((id === 'rift_boss' && GUARDIANS[color]) || shape);
/** How much higher than most a look stands (tiles, at size 1): horns and hoods its name and health bar make way for. */
export const headroom = (look: string): number => Math.max(0, (FOES[look]?.[0].length ?? 0) - 14) / 16;
/** The pictures of those in foes.ts, by look (as many as its walk has). */
const FOES: Record<string, string[][]> = { skulk: SKULK_ROWS, hound: HOUND_ROWS, stalker: STALKER_ROWS, heaver: HEAVER_ROWS, mole: MOLE_ROWS, drift: DRIFT_ROWS, bandit: BANDIT_ROWS, husk: HUSK_ROWS, raider: RAIDER_ROWS, troll: TROLL_ROWS, bulwark: BULWARK_ROWS, bog: BOG_ROWS, tender: TENDER_ROWS, gulper: GULPER_ROWS, leaper: LEAPER_ROWS, hare: HARE_ROWS, brock: BROCK_ROWS, cairn: CAIRN_ROWS, yoke: YOKE_ROWS, ...Object.fromEntries(Object.entries(BOSS_LOOKS).map(([k, b]) => [k, b.frames])) };
/** Every look gathers itself and strikes (strides.ts, or drawn); only the great ones have a picture of being hurt. */
export const hasPicture = (look: string, frame: number): boolean => frame < HURT || !!BOSS_LOOKS[look];
/** Kinds with a picture for each step of the walk (0 standing, 1, 2); the others have two in all. */
export const STRIDES = new Set(['beast', 'boar', 'wolf', 'whelp', 'humanoid', 'mole', 'drift', 'bandit', 'husk', 'raider', 'skulk', 'hound', 'stalker', ...STEPPERS]);
const SLIME = [
  '................',
  '................',
  '......cccc......',
  '....cccccccc....',
  '...ccHHccccccc..',
  '..ccHccccccccc..',
  '..cccececccccc..',
  '..ccccccccccccc.',
  '.cCcccccccccCcc.',
  '.CCCCCCCCCCCCCC.',
];
const IMP = [
  '..a........a....',
  '..aa......aa....',
  '...cccccccc.....',
  '...ceccccec.....',
  '...cccaaccc.....',
  '....cccccc......',
  '.w.cccccccc.w...',
  '.wwccCccCccww...',
  '..w.cccccc.w....',
  '....cc..cc......',
  '....cc..cc..a...',
  '...ccc..ccc.aa..',
];
const GOLEM = [
  '....cccccccc....',
  '...cCccccccCc...',
  '...ccaccccacc...',
  '...cccccccccc...',
  '.cccccccccccccc.',
  'cCccccaaaaccccCc',
  'ccc.ccccccccc.cc',
  'ccc.ccCaaCccc.cc',
  'cc..cccccccc..cc',
  '....ccc..ccc....',
  '....ccc..ccc....',
  '...cccc..cccc...',
];
const WRAITH = [
  '.....cccccc.....',
  '....cccccccc....',
  '...ccaacccaac...',
  '...cccccccccc...',
  '..cccccCcccccc..',
  '.cc.cccccccc.cc.',
  '.c..ccccCccc..c.',
  '....cccccccc....',
  '.....cccCcc.....',
  '.....c.cc.c.....',
  '......c..c......',
];
const TOAD = [
  '................',
  '...cc......cc...',
  '..ceec....ceec..',
  '..cccccccccccc..',
  '.cccccccccccccc.',
  'cccaaaaaaaaaaccc',
  'cCccccccccccccCc',
  '.cccccccccccccc.',
  'cc.cc......cc.cc',
];
const BOSS = [
  '...a..........a.....',
  '...aa........aa.....',
  '....cccccccccc......',
  '...ccccccccccccc....',
  '...ccaaccccaaccc....',
  '...cccccccccccc.....',
  '....ccCCCCCCcc......',
  '.cccccccccccccccc...',
  'cCcccccaaaaccccccc..',
  'ccc.cccaaaaccccc.cc.',
  'ccc.ccccaaccccccc.cc',
  'cc..cccccccccccc..cc',
  'a...ccCcccccCccc...a',
  '....cccc....cccc....',
  '....cccc....cccc....',
  '...ccccc....ccccc...',
];

/** Monsters 5.1: a hunched, knuckle-walking hurler with a crust of slag or rime along its back (accent). */
const BRUTE = [
  '....a.a.........',
  '...aaaaa........',
  '..acccccaa......',
  '.acHHcccccc.....',
  '.cHcccccccccc...',
  'ccccccccccccccc.',
  'cCcccccccccccecc',
  'cCcccaaccccccccn',
  '.ccCcccccccccww.',
  '.cc.cccccccc.cc.',
  '.cc.ccc..ccc.cc.',
  '.CC.ccc..ccc.CC.',
  '.ll.lll..lll.ll.',
];
const BRUTE_B = [...BRUTE.slice(0, 10), '.cc..ccc.ccc.cc.', '.CC..ccc.ccc.CC.', '.ll..lll.lll.ll.'];

/**
 * Monsters 6, the Greenwood's nesters. A kite perched (two frames: a ruffle of the wing, a bob of the head) and in
 * flight (wings up, wings down; the body on the same rows so the flap does not jump), its breast barred in the accent.
 */
export const BIRD_ROWS: string[][] = [
  [
    '..........ccc...',
    '.........cHHce..',
    '.........ccccww.',
    '..........cc..w.',
    '........aacc....',
    '......ccaaac....',
    '....cCHcaCac....',
    '...cCHHcaaac....',
    '..CcHHccaCa.....',
    '.CC.cccccc......',
    'CC....w..w......',
    'C....ww.ww......',
  ],
  [
    '................',
    '..........ccc...',
    '.........cHHce..',
    '.........ccccww.',
    '....H...aacc..w.',
    '...cH.ccaaac....',
    '...cHcHcaCac....',
    '...cCHHcaaac....',
    '..CcHHccaCa.....',
    '.CC.cccccc......',
    'CC....w..w......',
    'C....ww.ww......',
  ],
  [
    '....HH..........',
    '....cHH.........',
    '.....cHH........',
    '......cHc...ccc.',
    'CC.....ccc.ccecw',
    '.CCccccccccccc..',
    'CC..caaCaaac....',
    '.......w..w.....',
    '................',
    '................',
  ],
  [
    '................',
    '................',
    '................',
    '............ccc.',
    'CC....cccc.ccecw',
    '.CCccccccccccc..',
    'CC..caaCaHHc....',
    '.......cHHc.....',
    '......cHH.......',
    '.....HH.........',
  ],
];
/** A mossweaver: a round abdomen marked in silk (accent), a small head with fangs, legs arched high (two strides). */
export const CRAWLER_ROWS: string[][] = [
  [
    '.....l....l.....',
    '..cccl...l.l....',
    '.cHHccl.l...l...',
    'cHcaacccccc..l..',
    'ccaccaccccccc.l.',
    'cccaaccccccecn..',
    '.ccccccCCccec...',
    '..CCCClCCl.ll...',
    '.l..l..l..l..l..',
    'l...l..l...l..l.',
  ],
  [
    '......l....l....',
    '..cccl.l..l.l...',
    '.cHHcc..l.l..l..',
    'cHcaacccccc...l.',
    'ccaccaccccccc.l.',
    'cccaaccccccecn..',
    '.ccccccCCccec...',
    '..CCCClCClll....',
    '..l..l..l..l.l..',
    '.l...l..l..l..l.',
  ],
];
/**
 * A snagroot: a stump with a mossy crown (accent), twig arms, eye holes and root feet (two shuffling frames), and
 * asleep (frame 2): arms in, eyes shut, roots dug flat, a row lower, so it rises as it wakes.
 */
export const TREELING_ROWS: string[][] = [
  [
    '.....a.aa.a.....',
    '....aaaaaaaa....',
    '....cHHcccCc....',
    '.c..cHcccccC..c.',
    '.cc.cHeccceC.cc.',
    '..cccHcccccCcc..',
    '....cHcnnncC....',
    '....cHcccccC....',
    '....cHcccCcC....',
    '....cHccccCC....',
    '...ccHcccccCc...',
    '..lcc.lccl.ccl..',
    '.l..l..ll..l..l.',
    'l...l..l....l..l',
  ],
  [
    '.....a.aa.a.....',
    '....aaaaaaaa....',
    'c...cHHcccCc...c',
    '.c..cHcccccC..c.',
    '..c.cHeccceC.c..',
    '...ccHcccccCcc..',
    '....cHcnnncC....',
    '....cHcccccC....',
    '....cHcccCcC....',
    '....cHccccCC....',
    '...ccHcccccCc...',
    '..lcc.lccl.ccl..',
    '..l.l..ll..l.l..',
    '.l..l..l...l...l',
  ],
  [
    '................',
    '................',
    '.....a.aa.a.....',
    '....aaaaaaaa....',
    '....cHHcccCc....',
    '....cHcccccC....',
    '....cHCCcCCC....',
    '....cHcccccC....',
    '....cHcccCcC....',
    '....cHccccCC....',
    '....cHcccccC....',
    '...ccHcccccCc...',
    '..lccllccllccl..',
    '.ll..l....l..ll.',
  ],
];

/**
 * Monsters 7, the outer zones' nesters. A siltcoil: a fen serpent coiled in stacked loops banded with its accent, its
 * neck raised to a flat head with a flicking tongue; frame B dips the head toward the silt.
 */
export const SERPENT_ROWS: string[][] = [
  [
    '..........ccc...',
    '.........cHHcc..',
    '.........cHcecnw',
    '..........cCcC..',
    '...........cC...',
    '.....ccaccacC...',
    '....cHcaacHacC..',
    '....CCcaaCCacC..',
    '..ccaccHccaccHc.',
    '.cHcaacHcaacHcaC',
    '.CCcaaCCcaaCCcaC',
    '..CCCCCCCCCCCCC.',
  ],
  [
    '................',
    '..........ccc...',
    '.........cHHcc..',
    '.........cHcecn.',
    '..........cCcCw.',
    '.....ccaccacC...',
    '....cHcaacHacC..',
    '....CCcaaCCacC..',
    '..ccaccHccaccHc.',
    '.cHcaacHcaacHcaC',
    '.CCcaaCCcaaCCcaC',
    '..CCCCCCCCCCCCC.',
  ],
];
/** A sootshell: a squat tortoise under a domed shell of plates, two vents on its back glowing through the soot (accent),
 * its head low at the front (two plodding frames). */
export const SHELL_ROWS: string[][] = [
  [
    '...na....an.....',
    '..CnaC..CanC....',
    '.CHccCCCCccHC...',
    'CHcccCccCcccHC..',
    'CccccCccCccccC..',
    'CCccCcccCcccCCcc',
    'CCCCCCCCCCCCCcec',
    '.lcccccccccccccn',
    '.llc.llc.llc.ll.',
    '.ll..ll..ll..ll.',
  ],
  [
    '...na....an.....',
    '..CnaC..CanC....',
    '.CHccCCCCccHC...',
    'CHcccCccCcccHC..',
    'CccccCccCccccC..',
    'CCccCcccCcccCCcc',
    'CCCCCCCCCCCCCcec',
    '.lcccccccccccccn',
    '..llc.llc.llc.l.',
    '..ll..ll..ll..l.',
  ],
];
/**
 * A hoarwisp: two lobes of rime crystal grown together, a cold core (accent) and an eye in each and a dark seam down
 * the middle where it will split, trailing wisps of frost below it (frame B: they flicker).
 */
export const WISP_ROWS: string[][] = [
  [
    '.....H....H.....',
    '....cHc..cHc....',
    '...cHccc.cHccC..',
    '..cHcaaccnaaccC.',
    '..cccecccnccecC.',
    '...cccccCnccccC.',
    '....cccCCnCccC..',
    '.....ccCC.Ccc...',
    '......cw..wc....',
    '.......w..w.....',
    '......w....w....',
  ],
  [
    '.....H....H.....',
    '....cHc..cHc....',
    '...cHccc.cHccC..',
    '..cHcaaccnaaccC.',
    '..cccecccnccecC.',
    '...cccccCnccccC.',
    '....cccCCnCccC..',
    '.....ccCC.Ccc...',
    '.....wc..cw.....',
    '......w..w......',
    '.......w..w.....',
  ],
];

/**
 * Realm 2.0 (map2 §2.12), land A. The Stonebrow Ram: a woolly body with a black face and legs, a great curled horn of
 * stone ringed round its ear (the darker accent, its ridges pale, set off from the wool by a dark seam): frames 0-1 walking, 2-3 head down behind its horn, pawing (a fore hoof up in
 * 3), which it keeps while it runs its line.
 */
export const RAM_ROWS: string[][] = [
  [
    '................',
    '........www.....',
    '..H.H.Cwwaaw....',
    '.HcHcHCwanwawnnn',
    'HcHccHCwawwanann',
    'cHcHccHcwaawnnnn',
    'cccHccccHcwwnnn.',
    'cCcccccHccccC...',
    '.cCccccccCcc....',
    '..CCcCCcCCcC....',
    '..n..n...n..n...',
    '..n..n...n..n...',
  ],
  [
    '................',
    '........www.....',
    '..H.H.Cwwaaw....',
    '.HcHcHCwanwawnnn',
    'HcHccHCwawwanann',
    'cHcHccHcwaawnnnn',
    'cccHccccHcwwnnn.',
    'cCcccccHccccC...',
    '.cCccccccCcc....',
    '..CCcCCcCCcC....',
    '..n...n.n...n...',
    '.n....n.n....n..',
  ],
  [
    '................',
    '................',
    '..H.H.H.........',
    '.HcHcHcH........',
    'HcHccHccH.......',
    'cHcHccCwwaaw....',
    'cccHccCwanwawnnn',
    'cCccccCwawwanann',
    '.cCcccccwaawnnnn',
    '..CCcCCcCcwwnnn.',
    '..n..n...n..n...',
    '..n..n...n..n...',
  ],
  [
    '................',
    '................',
    '..H.H.H.........',
    '.HcHcHcH........',
    'HcHccHccH.......',
    'cHcHccCwwaaw....',
    'cccHccCwanwawnnn',
    'cCccccCwawwanann',
    '.cCcccccwaawnnnn',
    '..CCcCCcCcwwnnn.',
    '..n..n...n...n..',
    '..n..n...n......',
  ],
];
/**
 * Wat Coppersmile, the hedge captain: a broad hat with a copper band and a feather, a copper grin, a horn at his belt
 * (frames 0-1, walking) and at his lips (2, sounding the rally). `s` is his skin.
 */
export const CAPTAIN_ROWS: string[][] = [
  [
    '..........H.....',
    '.........HH.....',
    '....llllllHl....',
    '....laaaaaal....',
    '..llllllllllll..',
    '.....ssssss.....',
    '.....sesses.....',
    '.....swaaws.....',
    '......ssss......',
    '....cccccccc....',
    '...cCccaaccCc...',
    '...cCcHccHcCc...',
    '...s.nnannnsw...',
    '.....cCccCc.a...',
    '.....ll..ll.....',
    '.....nn..nn.....',
  ],
  [
    '..........H.....',
    '.........HH.....',
    '....llllllHl....',
    '....laaaaaal....',
    '..llllllllllll..',
    '.....ssssss.....',
    '.....sesses.....',
    '.....swaaws.....',
    '......ssss......',
    '....cccccccc....',
    '...cCccaaccCc...',
    '...cCcHccHcCc...',
    '...s.nnannnsw...',
    '....cCc..cCca...',
    '....ll....ll....',
    '....nn....nn....',
  ],
  [
    '..........H.....',
    '.........HH.....',
    '....llllllHl....',
    '....laaaaaal....',
    '..llllllllllll..',
    '.....ssssss...a.',
    '.....sesses..awa',
    '.....swaawaaaaw.',
    '......ssss.ss...',
    '....cccccccs....',
    '...cCccaacc.....',
    '...cCcHccHc.....',
    '...s.nnannn.....',
    '.....cCccCc.....',
    '.....ll..ll.....',
    '.....nn..nn.....',
  ],
];

/**
 * Realm 2.0 (map2 §2.12), land E. The Hollin Stag: a tall red-brown deer with a pale rump and a crown of pale antlers
 * (the accent: two branching beams, tines fore and back) over a black eye and nose: frames 0-1 walking, 2 head down with its antlers levelled in front (its sweep's wind-up), 3 head
 * flung up and round, antlers wide (it has swept).
 */
export const STAG_ROWS: string[][] = [
  [
    '.......a..a..a..',
    '........a.a.a...',
    '.........aaa.a.a',
    '..........aaaa..',
    '...........cc...',
    '..........ccce..',
    '..H......cccccn.',
    '.waHHcHHHccc....',
    'waacccccccccC...',
    'wacccccccccC....',
    '.CcccccccccC....',
    '..CCcCCCCcC.....',
    '..l.l...l.l.....',
    '..l.l...l.l.....',
    '..n.n...n.n.....',
  ],
  [
    '.......a..a..a..',
    '........a.a.a...',
    '.........aaa.a.a',
    '..........aaaa..',
    '...........cc...',
    '..........ccce..',
    '..H......cccccn.',
    '.waHHcHHHccc....',
    'waacccccccccC...',
    'wacccccccccC....',
    '.CcccccccccC....',
    '..CCcCCCCcC.....',
    '..l..l..l..l....',
    '.l...l.l....l...',
    '.n...n.n....n...',
  ],
  [
    '................',
    '................',
    '................',
    '................',
    '................',
    '..H.............',
    '.waHHcHHH...a.a.',
    'waacccccccC.a.a.',
    'wacccccccccaaaaa',
    'cccccccccccccaa.',
    '.CccccccccccceHa',
    '..CCcCCCCcCcccn.',
    '..l.l...l.l.....',
    '.l..l...l..l....',
    '.n..n...n..n....',
  ],
  [
    '..........a...a.',
    '...........aa.a.',
    '...........aaa..',
    '..........aa....',
    '...........cc...',
    '..........ccce..',
    '..H......cccccn.',
    '.waHHcHHHcccaa..',
    'waacccccccccCaa.',
    'wacccccccccC..a.',
    '.CcccccccccC....',
    '..CCcCCCCcC.....',
    '.l..l...l...l...',
    'l...l...l....l..',
    'n...n...n....n..',
  ],
];
/**
 * Hackthorn, the briar bear: a hulking dark bear, high shoulder hump and a low head with a round ear, grown over with
 * briars (dark-green stems, bright tips in the accent green): frames 0-1
 * lumbering, 2-3 bristling (thorns rising in turn), 3 again, every thorn on end, while its coat is up.
 */
export const BEAR_ROWS: string[][] = [
  [
    '................',
    '.....a...a......',
    '..a..wa..wa.a...',
    '..waHHcHHHcwa.C.',
    '.aHcccHcccHccCcC',
    'awccccccccccccec',
    'cccccccccccccccn',
    'cCcccccccCccccC.',
    'cCCccccccccCcc..',
    '.CCCcCCCCcCCCc..',
    '.CCC.CC..CC.CC..',
    '.ll..ll..ll.ll..',
    '.nn..nn..nn.nn..',
  ],
  [
    '................',
    '.....a...a......',
    '..a..wa..wa.a...',
    '..waHHcHHHcwa.C.',
    '.aHcccHcccHccCcC',
    'awccccccccccccec',
    'cccccccccccccccn',
    'cCcccccccCccccC.',
    'cCCccccccccCcc..',
    '.CCCcCCCCcCCCc..',
    '.CC..CCC.CCC.C..',
    '.ll...ll..ll.l..',
    '.nn...nn..nn.n..',
  ],
  [
    '..a..a..a..a....',
    '..w.aw.aw.aw.a..',
    '.aw.ww.ww.ww.w..',
    '.waHHwHHHwHwa.C.',
    'awHcccHcccHccCcC',
    'awccccccccccccec',
    'accccccccccccccn',
    'cCcccccccCccccC.',
    'cCCccccccccCcc..',
    '.CCCcCCCCcCCCc..',
    '.CCC.CC..CC.CC..',
    '.ll..ll..ll.ll..',
    '.nn..nn..nn.nn..',
  ],
  [
    '.a.a.a.a.a.a.a..',
    'a.w.w.w.w.w.w.a.',
    '.wawawawawawaw..',
    'awaHHwHHHwHwa.C.',
    'awHcccHcccHccCcC',
    'awccccccccccccec',
    'accccccccccccccn',
    'aCcccccccCccccC.',
    'aCCccccccccCcca.',
    '.CCCcCCCCcCCCc..',
    '.CCC.CC..CC.CC..',
    '.ll..ll..ll.ll..',
    '.nn..nn..nn.nn..',
  ],
];
/**
 * Realm 2.0, land B. The Reedback Snapper: a low snapping turtle under a ridged shell crested with reed tufts (the
 * accent), a blunt hooked head and a pale plastron: frames 0-1 plodding, 2 shut (head and legs drawn in, the shell
 * sat low, an eye peeking), 3 jaws flung wide (its snap as the shell opens).
 */
export const SNAPPER_ROWS: string[][] = [
  [
    '................',
    '...a..a..a......',
    '..CaCCCaCCCa....',
    '.CHccHcccHcC....',
    'CHcccCcccCccC...',
    'CccccCcccCcccHc.',
    'CCCCCCCCCCCCcceH',
    '.wwwwwwwwwwwCccn',
    '.ll.ll..ll.ll...',
    '.nn.nn..nn.nn...',
  ],
  [
    '................',
    '...a..a..a......',
    '..CaCCCaCCCa....',
    '.CHccHcccHcC....',
    'CHcccCcccCccC...',
    'CccccCcccCcccHc.',
    'CCCCCCCCCCCCcceH',
    '.wwwwwwwwwwwCccn',
    '..ll.ll..ll.ll..',
    '..nn.nn..nn.nn..',
  ],
  [
    '................',
    '................',
    '...a..a..a......',
    '..CaCCCaCCCa....',
    '.CHccHcccHcC....',
    'CHcccCcccCccC...',
    'CccccCcccCcccC..',
    'CCCCCCCCCCCCCCe.',
    '.wwwwwwwwwwwwCn.',
    '..C.C.....C.C...',
  ],
  [
    '................',
    '..a..a..a.......',
    '.CaCCCaCCCa.....',
    'CHccHcccHcC..cH.',
    'CccCcccCccCcceHH',
    'CCCCCCCCCCCCcnnn',
    '.wwwwwwwwwwCcn..',
    '.wwwwwwwwwwwCnnn',
    'll.ll..ll.ll.ccH',
    'nn.nn..nn.nn....',
  ],
];
/**
 * Gristlejaw, the delta pike: a long low pike, spotted flanks, a forked tail, a dorsal fin set far back and a flat
 * duckbill jaw lined with pale teeth (the accent): frames 0-1 cruising (the tail flicks), 2 bursting up out of the
 * water on end, jaws agape, spray round its tail (its lunge).
 */
export const PIKE_ROWS: string[][] = [
  [
    '................',
    '................',
    '................',
    '................',
    '...aa...........',
    'C..Caa..........',
    'CC.CcHHHHHHHcc..',
    'CcCcHcHcHcHcceHH',
    'CCcCcCcCcCccccCC',
    'C..Cwwwwwwwwwaaa',
    '...C..a..a..wwn.',
    '................',
  ],
  [
    '................',
    '................',
    '................',
    '................',
    '...aa...........',
    '...Caa..........',
    '.C.CcHHHHHHHcc..',
    'CCCcHcHcHcHcceHH',
    '.CcCcCcCcCccccCC',
    'CC.Cwwwwwwwwwaaa',
    '.....a..a...wwn.',
    '................',
  ],
  [
    '.........HH.....',
    '........cHa..a..',
    '........cca.aH..',
    '.......ccen.Hc..',
    '.......cHcnnnc..',
    '......aCcHcCc...',
    '.......CcHcC....',
    '.......CHcHC.a..',
    '.......CcHcC....',
    '...H..CcHcHCC.H.',
    '..H.HCCwwwwCCH.H',
    '.H..HHH....HHH..',
  ],
];

/**
 * Realm 2.0, land D. The Lampmoth: broad dusky wings with a pale eye on each, feathered horns, a furred body and a lamp
 * of its own light (the accent) hung under it: frames 0-1 the wings up and down, 2 thrown high, the lamp blazing (it
 * sheds its dust).
 */
export const MOTH_ROWS: string[][] = [
  [
    '................',
    '.....l....l.....',
    '......l..l......',
    'cCc...HHHH...cCc',
    'ccHcc.eHHe.ccHcc',
    'cHwHccHHHHccHwHc',
    'ccHccccllccccHcc',
    '.CccccCHHCccccC.',
    '..CccCCllCCccC..',
    '...CC..HH..CC...',
    '.......ll.......',
    '......waaw......',
    '......aaaa......',
    '......waaw......',
    '.......ww.......',
  ],
  [
    '................',
    '.....l....l.....',
    '......l..l......',
    '......HHHH......',
    '......eHHe......',
    '..CcccHHHHcccC..',
    '.CccHccllccHccC.',
    'CccHwHcHHcHwHccC',
    'ccccHcCllCcHcccc',
    'cCcccC.HH.CcccCc',
    '.C.CC..ll..CC.C.',
    '......waaw......',
    '......aaaa......',
    '......waaw......',
    '.......ww.......',
  ],
  [
    'cc............cc',
    'cHc..l....l..cHc',
    'cwHc..l..l..cHwc',
    'cHwcc.HHHH.ccwHc',
    '.cHcc.eHHe.ccHc.',
    '.CcHccHHHHccHcC.',
    '..CccccllccccC..',
    '...CccCHHCccC...',
    '....CC.ll.CC....',
    '.......HH.......',
    '......aaaa......',
    '.....waaaaw.....',
    '.....aaaaaa.....',
    '.....waaaaw.....',
    '......wwww......',
  ],
];
/**
 * Thrumgill, the drumming newt: a long wet newt with a ragged crest down its back, a paddle of a tail and a bright
 * throat (the accent): frames 0-1 wading, 2 its throat swelled like a drum, 3 the throat slack, jaws wide (the boom).
 */
export const NEWT_ROWS: string[][] = [
  [
    '................',
    '................',
    '................',
    '...l..l.l.l.....',
    'C..HlHHlHlHcc...',
    'Cc.cHccHccHcccc.',
    '.CccCccccCcccecc',
    '..CccccccccccccH',
    '...CcCccccCccaan',
    '....wwwwwwwwaaa.',
    '...cc.C...cc.C..',
    '..ll..l..ll..l..',
  ],
  [
    '................',
    '................',
    '................',
    '...l..l.l.l.....',
    '.C.HlHHlHlHcc...',
    'CC.cHccHccHcccc.',
    'CcccCccccCcccecc',
    '.CccccccccccccHH',
    '...CcCccccCccaan',
    '....wwwwwwwwaaa.',
    '....cc.C.cc..C..',
    '....ll.l.ll..l..',
  ],
  [
    '................',
    '..l..l.l.l......',
    'C.HlHHlHlHccc...',
    'Cc.cHccHccccecc.',
    '.CccCccccCccccHH',
    '..CcccccccccccCn',
    '...CcCcccaaaaaa.',
    '....wwwwaaHHaaaa',
    '....wwwaaHHaaaaa',
    '...cc.CaaaaaaaaC',
    '..ll..lwaaaaaaw.',
    '........wwwwww..',
  ],
  [
    '................',
    '...........cc...',
    '...l..l.l.cccce.',
    'C..HlHHlHlHcccHH',
    'Cc.cHccHccHccnnn',
    '.CccCccccCccnnnn',
    '..CcccccccccHnnn',
    '...CcCccccCccccc',
    '....wwwwwwwwCaa.',
    '....wwwwwwwwaa..',
    '...cc.C...cc.C..',
    '..ll..l..ll..l..',
  ],
];
/**
 * Realm 2.0, land G. The Ashrunner: a low, long salamander, sooty, with a seam of live coals down its back (the accent)
 * and a whip of a tail: frames 0-1 on the prowl, 2-3 alight from nape to tail, legs flying (it runs its ring).
 */
export const SALAMANDER_ROWS: string[][] = [
  [
    '................',
    '................',
    '................',
    '................',
    'C...........cc..',
    'Cc...acaca.cccc.',
    '.Cc.aHaHaHacceHH',
    '..CccccccccccccC',
    '...CcCccCccCcww.',
    '....wwwwwwwww...',
    '...c..C..c..C...',
    '..ll..l.ll..l...',
  ],
  [
    '................',
    '................',
    '................',
    '................',
    '............cc..',
    'CC...acaca.cccc.',
    'CCc.aHaHaHacceHH',
    '.CcccccccccccccC',
    '...CcCccCccCcww.',
    '....wwwwwwwww...',
    '....c.C...c.C...',
    '....ll.l..ll.l..',
  ],
  [
    '................',
    '....a...a.......',
    '.a.a..a...a.....',
    'a..aa.aa.aa..cc.',
    'aa.aHaaHaaHaccc.',
    'CaawaaHaawaacceH',
    '.CacccccccccccHH',
    '..CcCccCccCccccC',
    '....wwwwwwwwww..',
    '..cc.C....cc.C..',
    '.l...l...l....l.',
    '................',
  ],
  [
    '................',
    '..a...a..a......',
    '....a...a..a....',
    '.a.aa.aaa.a..cc.',
    'aa.aaHaaHaHaccc.',
    'aCaaHaawaaHacceH',
    '.CacccccccccccHH',
    '..CcCccCccCccccC',
    '....wwwwwwwwww..',
    '....cC.....cC...',
    '....l.l....l.l..',
    '................',
  ],
];
/**
 * Ashbanner Vell, the raiders' warlord: a tall woman in soot-dark plates, a red crest (the accent) on her helm, a red
 * cloak and a hooked blade: frames 0-1 walking, 2 both arms high on the pole she drives in. `s` is her skin.
 */
export const WARLORD_ROWS: string[][] = [
  [
    '.....aaaa.......',
    '....aallll......',
    '...aalHHHll.....',
    '...a.lnsesn.....',
    '......ssss......',
    '...HHccccccHH...',
    '..lHCcCHHCcCHl..',
    '.aacCccHHccCca..',
    '.aac.cCccCc.c.H.',
    '.aas.nnaann.s.HH',
    '.aa..cCccCc.nnnH',
    '.aa..CccccC...H.',
    '.wa..ll..ll.....',
    '..w..ll..ll.....',
    '.....nn..nn.....',
  ],
  [
    '.....aaaa.......',
    '....aallll......',
    '...aalHHHll.....',
    '...a.lnsesn.....',
    '......ssss......',
    '...HHccccccHH...',
    '..lHCcCHHCcCHl..',
    '.aacCccHHccCca..',
    '.aac.cCccCc.c.H.',
    'aaas.nnaann.s.HH',
    'aaa..cCccCc.nnnH',
    'aa...CccccC...H.',
    'wa..ll....ll....',
    '.w..ll....ll....',
    '....nn....nn....',
  ],
  [
    '.....aaaa..s.s..',
    '....aallll.csc..',
    '...aalHHHllcc...',
    '...a.lnsesncc...',
    '......ssss.c....',
    '...HHccccccHH...',
    '..lHCcCHHCcC....',
    '.aacCccHHccC....',
    '.aa..cCccCc.....',
    '.aa..nnaann.....',
    'aaa..cCccCc.....',
    'aaa..CccccC.....',
    'wa...ll...ll....',
    'w...ll.....ll...',
    '....nn.....nn...',
  ],
];

/**
 * Realm 2.0 (map2 §2.12), land C. The Shingle Urchin: a squat dome of a shore beast bristling with spines (dark shafts,
 * pale tips in the accent) on a fringe of tube feet: frames 0-1 creeping, 2 curled with every spine on end (its volley's wind-up),
 * 3 its spines flung off, the bare body splayed (just loosed).
 */
export const URCHIN_ROWS: string[][] = [
  [
    '................',
    '.a...a.a.a...a..',
    '..n..n.n.n..n...',
    '...HcHcHcHcH....',
    'aHHcHccccccHcHHa',
    '..HccccccccccH..',
    'aHccCccccccccceH',
    '.CcCcccCcccCcCC.',
    'aCCcCCcCCcCCcCCa',
    '..CCCCCCCCCCCC..',
    '...l.l.l.l.l.l..',
    '..l.l.l.l.l.l...',
  ],
  [
    '................',
    '.a...a.a.a...a..',
    '..n..n.n.n..n...',
    '...HcHcHcHcH....',
    'aHHcHccccccHcHHa',
    '..HccccccccccH..',
    'aHccCccccccccceH',
    '.CcCcccCcccCcCC.',
    'aCCcCCcCCcCCcCCa',
    '..CCCCCCCCCCCC..',
    '..l.l.l.l.l.l...',
    '...l.l.l.l.l.l..',
  ],
  [
    '.a..a..a..a..a..',
    '..n.n..n..n.n...',
    'a..nn..n..nn..a.',
    '.n..HHcHcHH..n..',
    '..HHcHccccHcHH..',
    'aHHccccccccccHHa',
    '..HccCcccccccH..',
    'aHCcCcccCcccCcHa',
    '.CCcCCcCCcCCcCC.',
    '..CCCCCCCCCCCC..',
    '..llllllllllll..',
    '................',
  ],
  [
    '................',
    '................',
    '................',
    '....w..w..w.....',
    '.w.HcHwHcHwHcHw.',
    '.HcccCcccCcccccH',
    'wHccccccccccceHw',
    '.CcCcccCcccCcccC',
    '.CCcCCcCCcCCcCC.',
    '..CCCCCCCCCCCC..',
    '..l.l..l..l..l..',
    '.l...l...l...l..',
  ],
];
/**
 * Old Clatterjack, the tide crab: a broad red shell with pale pincers (the accent), eyes on stalks: frames 0-1
 * scuttling, claws held at its sides; 2 claws flung high and 3 claws down on the shingle (it drums up its wave in
 * turn), and 2 again, braced, while the water runs.
 */
export const CRAB_ROWS: string[][] = [
  [
    '................',
    '................',
    '................',
    '................',
    '.aa...e..e...aa.',
    'aHHa..H..H..aHHa',
    'a.wa.cccccc.aw.a',
    '...cccccccccc...',
    '..cHcHccccHcHc..',
    '.cccccccccccccc.',
    'cCccccwwwwccccCc',
    '.cCCCCCCCCCCCCc.',
    '..CCCCCCCCCCCC..',
    '.l.l.l....l.l.l.',
    'l..l..l..l..l..l',
    '................',
  ],
  [
    '................',
    '................',
    '................',
    '................',
    '.aa...e..e...aa.',
    'aHHa..H..H..aHHa',
    'a.wa.cccccc.aw.a',
    '...cccccccccc...',
    '..cHcHccccHcHc..',
    '.cccccccccccccc.',
    'cCccccwwwwccccCc',
    '.cCCCCCCCCCCCCc.',
    '..CCCCCCCCCCCC..',
    '..l.l.l..l.l.l..',
    '.l..l..ll..l..l.',
    '................',
  ],
  [
    '.aa..........aa.',
    'aHHa........aHHa',
    'a..a........a..a',
    '.aa..........aa.',
    '.c............c.',
    '..c...e..e...c..',
    '...c..H..H..c...',
    '...cccccccccc...',
    '..cHcHccccHcHc..',
    '.cccccccccccccc.',
    'cCccccwaawccccCc',
    '.cCCCCCCCCCCCCc.',
    '..CCCCCCCCCCCC..',
    '.l.l.l....l.l.l.',
    'l..l..l..l..l..l',
    '................',
  ],
  [
    '................',
    '................',
    '................',
    '................',
    '......e..e......',
    '......H..H......',
    '...cccccccccc...',
    '..cHcHccccHcHc..',
    '.cccccccccccccc.',
    'cCccccwaawccccCc',
    'cCCCCCCCCCCCCCCc',
    'cc.CCCCCCCCCC.cc',
    'aHa.l.l..l.l.aHa',
    'aaa.l.l..l.l.aaa',
    'l..l..l..l..l..l',
    '................',
  ],
];

/** World bosses (see data/worldbosses.ts): a hulking moss/stone colossus and a floating many-limbed horror. */
const COLOSSUS = [
  '.........aHaaHa.........',
  '......aaaaaaaaaaaa......',
  '....aaHaaaaaaaaaaHaa....',
  '...aaaaaccccccccaaaaa...',
  '..aaaacccCccccCcccaaaa..',
  '..aaccccceaccaecccccaa..',
  '.aaccccccccccccccccccaa.',
  '.acccCccccccccccccCccca.',
  'cccccCcccCCCCCCcccCccccc',
  'cc..cccccccccccccccc..cc',
  'cc..ccccCccccccCcccc..cc',
  'cC..cccccccaaccccccc..Cc',
  'cC..ccccccaaaacccccc..Cc',
  'CC..cccccccccccccccc..CC',
  'CC...cccccc..cccccc...CC',
  '.....cccccc..cccccc.....',
  '.....cCccc....cccCc.....',
  '....ccCccc....cccCcc....',
  '...aaccccc....cccccaa...',
];
const COLOSSUS_B = [...COLOSSUS.slice(0, 15), '.....cccccc..cccccc.....', '....ccCccc....cccCc.....', '...aaCccc.....cccCcc....', '...aaccc......ccccaa....'];
const HORROR = [
  '........cccccccc........',
  '.....cccccHHccccccc.....',
  '...ccccHccccccccccccc...',
  '..cccccccaaaaaaccccccc..',
  '..ccccccaaeeeeaacccccc..',
  '.cccccccaeeHHeeaccccccc.',
  '.cccccccaeeeeeeaccccccc.',
  '.ccCccccaaeeeeaaccccCcc.',
  'cccCcccccaaaaaacccccCccc',
  'ccccCcccccccccccccccCccc',
  '.cccccCccaaaaaaccCccccc.',
  '..cccccccccccccccccccc..',
  '..cc.cc.ccc..ccc.cc.cc..',
  '.cc..cc.cc....cc.cc..cc.',
  '.c...cc..c....c..cc...c.',
  '.a....c..a....a..c....a.',
];
const HORROR_B = [...HORROR.slice(0, 14), 'c....cc...c..c...cc....c', 'a.....c...a..a...c.....a'];

function monsterSpriteRaw(shape: string, color: string, accent: string, asked: number, flip: boolean, mark = ''): HTMLCanvasElement {
  // (some pictures are worked out from another: a step, a blow; strides.ts)
  const frame = BOSS_LOOKS[shape] ? asked : from(shape, asked), id = frame === asked ? '' : `<${asked}`;
  // a champion whose nature shows on its body (coats.ts MARK) has pictures of its own
  const tag = MARK[mark] ? `:${mark}` : '';
  const pal = (): Palette => ({ c: color, C: shade(color, -0.3), a: accent, e: '#111', n: '#222', l: shade(color, -0.4), H: shade(color, 0.45), w: shade(accent, -0.2), s: '#d9a37a' });
  let rows: string[];
  switch (shape) {
    case 'beast':
      rows = frame === 2 ? BEAST_C : frame ? BEAST_B : BEAST;
      break;
    case 'boar':
      rows = BOAR_ROWS[frame] ?? BOAR_ROWS[0];
      break;
    case 'wolf':
      rows = WOLF_ROWS[frame] ?? WOLF_ROWS[0];
      break;
    case 'whelp':
      rows = WHELP_ROWS[frame] ?? WHELP_ROWS[0];
      break;
    case 'slime':
      rows = frame ? ['................', ...SLIME.slice(0, 8).map((r) => r), '.CCCCCCCCCCCCCC.'].slice(0, 10) : SLIME;
      break;
    case 'imp':
      rows = IMP;
      break;
    case 'golem':
      rows = GOLEM;
      break;
    case 'wraith':
      rows = WRAITH;
      break;
    case 'toad':
      rows = TOAD;
      break;
    case 'boss':
      rows = BOSS;
      break;
    case 'colossus':
      rows = frame ? COLOSSUS_B : COLOSSUS;
      break;
    case 'brute':
      rows = frame ? BRUTE_B : BRUTE;
      break;
    case 'horror':
      rows = frame ? HORROR_B : HORROR;
      break;
    // Monsters 6: frames 0-1 perched / walking; a kite's 2-3 are its flight, a snagroot's 2 its sleep
    case 'bird':
      rows = BIRD_ROWS[frame & 3];
      break;
    case 'crawler':
      rows = CRAWLER_ROWS[frame & 1];
      break;
    case 'treeling':
      rows = TREELING_ROWS[Math.min(2, frame)];
      break;
    // Monsters 7: two frames each
    case 'serpent':
      rows = SERPENT_ROWS[frame & 1];
      break;
    case 'shell':
      rows = SHELL_ROWS[frame & 1];
      break;
    case 'wisp':
      rows = WISP_ROWS[frame & 1];
      break;
    // Realm 2.0: a ram's frames 2-3 are its head-down pawing and charge, a captain's 2 its horn at its lips
    case 'ram':
      rows = RAM_ROWS[frame & 3];
      break;
    case 'captain':
      rows = CAPTAIN_ROWS[Math.min(2, frame)];
      break;
    // land C: an urchin's 2 is curled (spines on end), 3 just loosed; a crab's 2-3 drum (claws up, claws down)
    case 'urchin':
      rows = URCHIN_ROWS[frame & 3];
      break;
    case 'crab':
      rows = CRAB_ROWS[frame & 3];
      break;
    // land E: a stag's 2 is head down (antlers levelled), 3 the sweep; a bear's 2-3 bristle, 3 its coat up
    case 'stag':
      rows = STAG_ROWS[frame & 3];
      break;
    case 'bear':
      rows = BEAR_ROWS[frame & 3];
      break;
    // land B: a snapper's 2 is shut in its shell, 3 its jaws flung wide (the snap); a pike's 2 bursting up on end
    case 'snapper':
      rows = SNAPPER_ROWS[frame & 3];
      break;
    case 'pike':
      rows = PIKE_ROWS[Math.min(2, frame)];
      break;
    // land D: a moth's 2 is its wings thrown high (shedding dust); a newt's 2 its throat swelled, 3 its boom
    case 'moth':
      rows = MOTH_ROWS[Math.min(2, frame)];
      break;
    case 'newt':
      rows = NEWT_ROWS[frame & 3];
      break;
    // land G: a salamander's 2-3 are alight, running its ring; a warlord's 2 drives the banner in
    case 'salamander':
      rows = SALAMANDER_ROWS[frame & 3];
      break;
    case 'warlord':
      rows = WARLORD_ROWS[Math.min(2, frame)];
      break;
    default: {
      const own = FOES[shape];
      const great = BOSS_LOOKS[shape];
      if (great) {
        const c = fromMatrix(`m:${shape}:${color}:${accent}:${frame % own.length}`, own[frame % own.length], () => great.paints(color, accent), 'rgba(10,5,5,0.95)', flip, great.coat);
        depthOf.set(c, great.half);
        return c;
      }
      if (own) return fromMatrix(`m:${shape}:${color}:${accent}:${frame % own.length}${id}${tag}`, moved(shape, own[frame % own.length], asked), () => ({ ...pal(), k: '#e6dfcb', b: '#4a3426', i: '#828c9a', r: '#ff6a3a', y: '#ffc23a', Y: '#fff2a8' }), 'rgba(10,5,5,0.95)', flip, coatOf(shape, mark, frame % own.length));
      // humanoid monsters reuse the human body
      const p = (): Palette => ({ h: accent, s: shade(color, 0.2), e: '#ff3030', t: color, T: shade(color, -0.3), c: accent, b: '#222', p: shade(color, -0.4), B: '#111' });
      return fromMatrix(`mh:${color}:${accent}:${frame}${id}`, moved(shape, HUMAN_ROWS[frame] ?? HUMAN_ROWS[0], asked), p, 'rgba(10,5,5,0.95)', flip);
    }
  }
  return fromMatrix(`m:${shape}:${color}:${accent}:${frame}${id}${tag}`, moved(shape, rows, asked), pal, 'rgba(10,5,5,0.95)', flip, coatOf(shape, mark, frame));
}

// ------------------------------------------------------------------ world objects
/** A Stonewright crag that has been cut down (r body, R light ledge, d seam, m moss). */
const CRAG_CUT = ['................', '................', '...RRRRR..RRR...', '..Rrrrrrd.rrrd..', '.mrrrrrrddrrrrd.', '.mmddddddddddd..'];

/** A tree's colours: leaves, their light, trunk and its light (a snow pine's light needles are snow). */
export function treePalette(kind: string, leaf: string, trunk: string): Palette {
  return { g: leaf, G: kind === 'snowpine' ? '#f4f8ff' : shade(leaf, 0.25), t: trunk, T: shade(trunk, 0.2) };
}

/** A tree, grown (plants.ts): `v` is which of its kind's variants. */
function treeSpriteRaw(kind: string, leaf: string, trunk: string, v = 0): HTMLCanvasElement {
  // (a stump is of pale new-cut wood, whatever its bark was: from the dark trunk it passed for a boar on a phone)
  const bark = kind === 'stump' ? '#8a5c36' : trunk;
  return fromMatrix(`tree:${kind}:${leaf}:${trunk}:${v}`, () => grow(kind as PlantKind, v), () => (kind === 'mast' ? { ...plantPalette(leaf, bark), O: '#c89a52', q: '#75482a' } : plantPalette(leaf, bark)));
}

/** A vein's rock, grown (plants.ts); `ore` '' for plain stone. */
function rockSpriteRaw(rock: string, ore: string, depleted: boolean, v = 0): HTMLCanvasElement {
  if (depleted) return fromMatrix(`rock:${rock}:out:${v}`, () => grow('rubble', v), () => plantPalette(rock, rock));
  return fromMatrix(`rock:${rock}:${ore}:${v}`, () => grow('rock', v, !!ore), () => plantPalette(rock, ore || rock));
}

/** A plain boulder of the wild, in one of its shapes; `capped`: snow lies on it. */
function wildStoneRaw(kind: BoulderKind, rock: string, capped: boolean, v = 0): HTMLCanvasElement {
  return fromMatrix(`${kind}:${rock}:${capped ? 1 : 0}:${v}`, () => grow(kind, v, capped), () => plantPalette(rock, rock));
}

function cragSpriteRaw(rock: string, moss: string, cut: boolean, v = 0): HTMLCanvasElement {
  if (cut) return fromMatrix(`crag:${rock}:${moss}:cut`, CRAG_CUT, () => ({ r: rock, R: shade(rock, 0.25), d: shade(rock, -0.3), m: moss }));
  // (a grown crag's moss is its `g`, which is stone in a plant's own paints)
  return fromMatrix(`crag:${rock}:${moss}:${v}`, () => grow('crag', v), () => ({ ...plantPalette(rock, rock), g: moss }));
}

/** The blooms of the three flower tufts. */
const BLOOM = ['#e0607a', '#e8c046', '#d8584c'];
/** A bush, reed (cane, sedge), flower tuft or crystal, grown: `color` is its leaf (or its stone); a reed's heads are brown, a cane's plumes straw. */
function smallSpriteRaw(kind: string, color: string, v = 0): HTMLCanvasElement {
  const second = kind === 'reed' ? '#7a4a28' : kind === 'cane' ? '#8a7a50' : kind === 'flower' ? BLOOM[v] : color;
  return fromMatrix(`small:${kind}:${color}:${v}`, () => grow(kind as PlantKind, v), () => plantPalette(color, second), kind === 'flower' ? '' : 'rgba(20,14,10,0.7)');
}

/**
 * A hurler's boulder (Monsters 5.1): a round rock, lit from the top left, with streaks (cracks of slag, frost on a
 * snowball) that turn a quarter at each `frame` (0..3) as it rolls. Pure rows: r body, H light, d shade, o streak.
 */
export function boulderRows(frame: number): string[] {
  const N = 12;
  const c = (N - 1) / 2;
  const R = N / 2 - 0.05;
  const a = ((((frame | 0) % 4) + 4) % 4) * (Math.PI / 2);
  const ca = Math.round(Math.cos(a));
  const sa = Math.round(Math.sin(a));
  const streak = new Set<number>();
  for (const [x, y] of BOULDER_STREAKS) streak.add(Math.round(c + x * ca - y * sa) * N + Math.round(c + x * sa + y * ca));
  const rows: string[] = [];
  for (let y = 0; y < N; y++) {
    let row = '';
    for (let x = 0; x < N; x++) {
      const d = Math.hypot(x - c, y - c);
      if (d > R) row += '.';
      else if (streak.has(x * N + y) && d < R - 0.8) row += 'o';
      else {
        const k = (x - c + (y - c)) / (2 * R);
        row += k < -0.32 && d < R - 1.2 ? 'H' : k > 0.42 || (d > R - 1.1 && y > c + 1) ? 'd' : 'r';
      }
    }
    rows.push(row);
  }
  return rows;
}
const BOULDER_STREAKS: [number, number][] = [[-2.5, -1.5], [-1.5, -2.5], [-0.5, -2.5], [1.5, 0.5], [2.5, 1.5], [2.5, 0.5], [-1.5, 2.5], [-0.5, 1.5], [0.5, 2.5]];
const BOULDER_FRAMES = [0, 1, 2, 3].map(boulderRows);
/** The boulder's sprite in a hurler's colours (body, streaks) at a roll frame (0..3). */
export function boulderSprite(body: string, streak: string, frame: number): HTMLCanvasElement {
  const f = ((frame % 4) + 4) % 4;
  return fromMatrix(`boulder:${body}:${streak}:${f}`, BOULDER_FRAMES[f], () => ({ r: body, H: shade(body, 0.3), d: shade(body, -0.3), o: streak }), 'rgba(20,14,10,0.85)');
}

const BAG = ['..kk..', '.kbbk.', 'kbbbbk', 'kbBbbk', '.kkkk.'];
export function lootSprite(color: string): HTMLCanvasElement {
  return fromMatrix(`bag:${color}`, BAG, () => ({ k: shade(color, -0.4), b: color, B: shade(color, 0.4) }), '');
}

// ------------------------------------------------------------------ herbs
const HERB_BLOOM = [
  '...f.....f..',
  '..fFf...fFf.',
  '...f..f..f..',
  '...g.fFf.g..',
  '.G.g..f..g..',
  '.Gg.g.g.g.G.',
  '..Gg.ggg.gG.',
  '.GGggggggGG.',
  '..GgGgggGg..',
];
const HERB_SPIKE = [
  '.....f......',
  '....fF..f...',
  '..f.ff.fF...',
  '..Ff.g..f...',
  '...f.g.fg...',
  '.G.g.g.g..G.',
  '..Gggggg.Gg.',
  '.GGgGgggGGG.',
  '..GgggGggg..',
];
const HERB_BELL = [
  '....gg......',
  '...g..g.....',
  '..g....g....',
  '.fF....fF...',
  '.ff..g.ff...',
  '.....g..G...',
  '.G..ggg.G...',
  '.GGgggggGG..',
  '..GgggGgg...',
];
const HERB_PICKED = ['............', '............', '..g...g..g..', '.Gg.g.gg.gG.', '..GgggggGg..'];
const HERB_SHAPE: Record<string, string[]> = { bloom: HERB_BLOOM, spike: HERB_SPIKE, bell: HERB_BELL };

/** A herb patch: leaf color + flower color; picked patches show only stubs. */
export function herbSprite(shape: string, leaf: string, flower: string, picked: boolean): HTMLCanvasElement {
  const pal = (): Palette => ({ g: leaf, G: shade(leaf, -0.25), f: flower, F: shade(flower, 0.45) });
  return fromMatrix(`herb:${shape}:${leaf}:${flower}:${picked}`, picked ? HERB_PICKED : HERB_SHAPE[shape] ?? HERB_BLOOM, pal, 'rgba(20,14,10,0.75)');
}

// ---- cultivation crops: four growth stages (sprout, leafy, flowering, ripe with fruit)
const CROP_STAGES = [
  ['............', '............', '............', '.....g......', '....gG.g....', '.....gGg....', '......g.....'],
  ['............', '....g..g....', '...gGg.Gg...', '..g.gGgg.g..', '...GggGgG...', '....gGgg....', '.....gg.....'],
  ['.....w......', '...g.w.gw...', '..gGgw.Gg...', '.g.gGgggGg..', '..GggGgGgG..', '...gGgggG...', '....GggG....'],
  ['....f..F....', '..fFg.gfF...', '.gFfGggFfg..', '.g.gGfFgGg..', '..GffGgFfG..', '...gGgggG...', '....GggG....'],
];

/** A crop on a field plot at growth stage 0..3. */
export function cropSprite(stage: number, leaf: string, fruit: string): HTMLCanvasElement {
  const pal = (): Palette => ({ g: leaf, G: shade(leaf, -0.3), f: fruit, F: shade(fruit, 0.4), w: '#f4f0d8' });
  const st = Math.max(0, Math.min(3, stage));
  return fromMatrix(`crop:${st}:${leaf}:${fruit}`, CROP_STAGES[st], pal, 'rgba(20,14,10,0.7)');
}

// ---- trapping: a warren mound with its burrow mouth, and a set snare (stake + loop), optionally holding a catch
const WARREN = ['............', '....mMMm....', '..mMMMMMMm..', '.mMMhhhhMMm.', '.MMhHHHHhMM.', 'mMMhHHHHhMMm'];
const SNARE = ['.s....', '.s.ll.', '.sl..l', '.s.ll.', '.s....', 'sss...'];
const SNARE_CAUGHT = ['.s.......', '.s.ll....', '.sl.cfc..', '.s.lfffc.', '.s..cffff', 'sss..ccc.'];

export function warrenSprite(mound: string): HTMLCanvasElement {
  const pal = (): Palette => ({ m: shade(mound, 0.15), M: mound, h: shade(mound, -0.55), H: '#120c08' });
  return fromMatrix(`warren:${mound}`, WARREN, pal, 'rgba(20,14,10,0.6)');
}

export function snareSprite(fur: string, caught: boolean): HTMLCanvasElement {
  const pal = (): Palette => ({ s: '#8a6a40', l: '#d8c8a0', f: fur, c: shade(fur, -0.3) });
  return fromMatrix(`snare:${fur}:${caught}`, caught ? SNARE_CAUGHT : SNARE, pal, 'rgba(20,14,10,0.75)');
}

/** Memoized on their arguments (asked for every frame by the renderer). */
export const humanSprite = memoArgs(humanSpriteRaw);
export const treeSprite = memoArgs(treeSpriteRaw);
export const rockSprite = memoArgs(rockSpriteRaw);
export const wildStone = memoArgs(wildStoneRaw);
export const cragSprite = memoArgs(cragSpriteRaw);
export const smallSprite = memoArgs(smallSpriteRaw);
export const monsterSprite = memoArgs(monsterSpriteRaw);
