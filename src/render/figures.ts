/**
 * People as they are dressed: one body (`HUMAN_ROWS`), a head of hair of their own, and what they wear laid over it,
 * so that gear is seen on the player and on adventurers, not only in a window. A material is told by its colour (the
 * bars of data/items.ts) and by its cut: each tier of helm has an outline of its own, plates widen the shoulders from
 * iron up, leather is a hood and a laced jerkin. A fine piece shows too: a crest on a rare helm, a cloak behind an epic
 * chest piece, in the rarity's colour.
 * Pure pictures: read from the gear, kept in the sprite cache by what they show (both views; 3D builds its models from them).
 */
import { BASE, RARITY_COLORS, type Item, type Slot } from '../data/items';
import { depthOf, fromMatrix, HUMAN_ROWS, shade, type Palette } from './sprites';

/** What is seen of somebody. A piece is its tier, `LEATHER` more if it is leather, `NONE` if there is none. */
export interface Figure {
  tunic: string;
  hair: string;
  skin: string;
  /** Their hair and trousers (a whole number; the pictures repeat). */
  style: number;
  head: number;
  chest: number;
  legs: number;
  hands: number;
  feet: number;
  /** The colours of the helm's crest and of the cloak: a rarity, `NONE` for none. */
  crest: number;
  cloak: number;
}

export const NONE = -1;
export const LEATHER = 8;
/** From this rarity on a helm carries a crest, and a chest piece a cloak. */
export const CREST_FROM = 2;
export const CLOAK_FROM = 3;

/** The tunic the realm's wire gives another player for their chest piece's tier (game/realm/folkwire.ts `TUNICS`). */
export const TIER_TUNICS = ['#7c5f34', '#a6682e', '#7f7f86', '#3964bc', '#c2bde6'];
/** The player's own cloth (and every player's, under their plates), hair and skin. */
export const PLAYER_CLOTH = '#2e5a8b';
export const PLAYER_HAIR = '#6b4423';
export const PLAYER_SKIN = '#f1c6a5';

/** Metal and leather by tier: scrap, copper, iron, cobalt, starmetal; rough hide and the Tannery's four. */
const METAL = ['#8b7b6a', '#d4854a', '#a9b1bd', '#4d82e6', '#bcb3e6'];
const HIDE = ['#7a5636', '#8d5f38', '#5f6a42', '#54504e', '#8fa9bd'];
const TROUSERS = ['#5d4a3a', '#4a5264', '#5a5c40', '#6e5a48'];
const material = (p: number) => (p >= LEATHER ? HIDE[Math.min(4, p - LEATHER)] : METAL[Math.min(4, p)]);

/** What a piece of gear shows as. */
export const pieceOf = (it: Item | undefined): number => (it ? Math.max(0, Math.min(4, it.tier)) + (BASE[it.base]?.leather ? LEATHER : 0) : NONE);

type Worn = Partial<Record<Slot, Item>>;
export function figureOf(look: { tunic: string; hair: string; skin: string }, style: number, gear: Worn): Figure {
  const { head, chest } = gear;
  return {
    tunic: look.tunic,
    hair: look.hair,
    skin: look.skin,
    style,
    head: pieceOf(head),
    chest: pieceOf(chest),
    legs: pieceOf(gear.legs),
    hands: pieceOf(gear.hands),
    feet: pieceOf(gear.feet),
    crest: head && head.rarity >= CREST_FROM ? head.rarity : NONE,
    cloak: chest && chest.rarity >= CLOAK_FROM ? chest.rarity : NONE,
  };
}

/**
 * Somebody on the page of an older server, of whom only their tunic, their weapon and that there is a helm are told: the
 * helm goes by their combat level, and another player's tunic tells of their chest piece (worn over the cloth all players have).
 */
export function figureTold(look: { tunic: string; hair: string; skin: string }, style: number, gear: Worn, level: number, player: boolean): Figure {
  const f = figureOf(look, style, gear);
  if (f.head >= 0) f.head = Math.max(0, Math.min(4, Math.floor(level / 13)));
  const tier = player ? TIER_TUNICS.indexOf(look.tunic) : NONE;
  if (tier >= 0) ((f.chest = tier), (f.tunic = PLAYER_CLOTH));
  return f;
}

/** Rows over the body's own (a crest, a hat's crown). */
const ABOVE = 2;
/** The body's row where the shoulders are (from the top of `HUMAN_ROWS`). */
const SHOULDERS = 6;

/**
 * Heads, facing right: the rows above the shoulders. `h` hair, `H` where the light catches it, `j` in its shade.
 * Short, long, a tail tied back, shaven with a beard, a full beard, tousled, a topknot, a band round the brow.
 */
export const HAIR_ROWS: string[][] = [
  ['................', '................', '......hHHh......', '.....hHhhhh.....', '.....hhssss.....', '.....hsesse.....', '.....jsssss.....', '......ssss......'],
  ['................', '................', '......hHHh......', '....hhHhhhh.....', '....hhhssss.....', '....hhsesse.....', '....jhsssss.....', '....jhssss......'],
  ['................', '................', '......hHHh......', '...hhhHhhhh.....', '..hhjhhssss.....', '..hj.hsesse.....', '..h..jsssss.....', '......ssss......'],
  ['................', '................', '......ssss......', '.....ssssss.....', '.....ssssss.....', '.....ssesse.....', '.....hhhhhh.....', '......hHhh......'],
  ['................', '................', '......hHHh......', '.....hHhhhh.....', '.....hhssss.....', '.....hsesse.....', '.....hhhHhh.....', '......hhhh......'],
  ['................', '.....h.hh.h.....', '....hhHHhh......', '....hHhhhhhh....', '.....hhssss.....', '.....hsesse.....', '.....jsssss.....', '......ssss......'],
  ['......hh........', '.....hHh........', '......hhhh......', '.....hHhhhh.....', '.....hhssss.....', '.....jsesse.....', '.....jsssss.....', '......ssss......'],
  ['................', '................', '......hHHh......', '.....hHhhhh.....', '....ccccccc.....', '...c.hsesse.....', '.....jsssss.....', '......ssss......'],
];
/**
 * Helms by tier (`M` metal, `W` its lit edge, `m` its shade, `g` gilt, `v` the eyes behind a visor): a dented cap, a
 * copper kettle hat with a wide brim, an iron sallet with a nose guard, a winged cobalt helm, a crowned star helm.
 */
export const HELM_ROWS: string[][] = [
  ['................', '................', '......MWWM......', '.....MWMMMM.....', '.....mmmmmm.....', '.....hsesse.....', '.....jsssss.....', '......ssss......'],
  ['................', '......MWWM......', '.....MWMMMM.....', '.....MMMMMM.....', '...WmmmmmmmmW...', '.....hsesse.....', '.....jsssss.....', '......ssss......'],
  ['................', '......MWWM......', '.....MWMMMM.....', '....MMWMMMMM....', '....MMmmmmmm....', '....MMsesmse....', '....mMsssms.....', '.....mssss......'],
  ['...W........W...', '...WM.MWWM.MW...', '...MMMWMMMMMM...', '....mMWMMMMm....', '....MMmmmmmm....', '....MMsesse.....', '....mMsssss.....', '.....mssss......'],
  ['.....W.WW.W.....', '.....MWWMMM.....', '....MMWWMMMM....', '....MMWWMMMM....', '....gggggggg....', '....MMvvmvv.....', '....mMMMmMM.....', '.....mMMMM......'],
];
/** A leather hood, its point drawn back. */
export const HOOD_ROWS = ['................', '......MM........', '.....MWWMM......', '....MMWMMMM.....', '...MMmmssssM....', '...mMmsesseM....', '....MmssssmM....', '....mMMssMm.....'];
/** Where a crest runs, by helm tier: over the crown and down behind. */
const CREST: [row: number, x0: number, x1: number][][] = [
  [[1, 7, 8], [2, 4, 5], [3, 4, 4]],
  [[0, 7, 8], [1, 5, 5], [2, 4, 4]],
  [[0, 6, 7], [1, 4, 5], [2, 3, 4], [3, 3, 3], [4, 3, 3]],
  [[0, 6, 7], [1, 7, 8], [2, 3, 3]],
  [[0, 7, 8], [1, 7, 8], [1, 4, 4], [2, 3, 3], [3, 3, 3], [4, 3, 3]],
];
/** The cloak behind the body, a step's blown back (only where nothing else is). */
const CLOAK: string[][] = [
  ['...zz...........', '..zzz...........', '..zzz.......z...', '..zzz.......z...', '..zzzz....zzz...', '..zzzzzzzzzz....', '..ZZZ...........'],
  ['...zz...........', '..zzz...........', '.zzzz...........', 'zzzzz...........', 'zzzz............', 'ZZZ.............', '................'],
  ['...zz...........', '..zzz...........', '.zzz............', '.zzzz...........', '.zzzz...........', '.ZZZ............', '................'],
];

/** The rows of a figure in walking picture `frame` (exported for tests). */
export function figureRows(f: Figure, frame: number): string[] {
  const plated = f.head >= 0 && f.head < LEATHER;
  const head = f.head >= LEATHER ? HOOD_ROWS : plated ? HELM_ROWS[Math.min(4, f.head)] : HAIR_ROWS[f.style % HAIR_ROWS.length];
  const step = HUMAN_ROWS[frame] ? frame : 0;
  const body = HUMAN_ROWS[step];
  const g = [...head, ...body.slice(SHOULDERS)].map((r) => [...r]);
  const top = ABOVE + SHOULDERS;
  const put = (y: number, x: number, ch: string) => void (x >= 0 && x < 16 && (g[y][x] = ch));
  const first = (y: number) => g[y].findIndex((c) => c !== '.');
  const last = (y: number) => 15 - [...g[y]].reverse().findIndex((c) => c !== '.');
  // hands and shins: under the shoulders, all skin is a hand; the row over the soles is the shaft of a boot
  for (let y = top; y < g.length; y++)
    for (let x = 0; x < 16; x++) {
      if (g[y][x] === 's' && f.hands >= 0) g[y][x] = 'G';
      if (g[y][x] === 'p' && y === g.length - 2 && f.feet >= 0) g[y][x] = 'B';
    }
  const seat = top + 4;
  for (let x = 1; x < 15; x++) if (g[seat][x] === 'b') g[seat][x] = x % 2 ? 'y' : 'b';
  // long hair falls over the shoulder
  if (f.head < 0 && f.style % HAIR_ROWS.length === 1) (put(top, 4, 'h'), put(top, 5, 'j'), put(top + 1, 4, 'j'));
  if (f.head < 0 && f.style % HAIR_ROWS.length === 4) (put(top, 7, 'h'), put(top, 8, 'h'));
  if (f.chest >= LEATHER) {
    // a jerkin: a laced front, a hem of flaps
    for (const x of [5, 6, 9, 10]) (put(top + 1, x, 'P'), put(top + 2, x, x === 5 ? 'Q' : 'P'));
    (put(top + 1, 7, 'R'), put(top + 1, 8, 'R'), put(top + 2, 7, 'Q'), put(top + 2, 8, 'R'));
    for (let x = 5; x <= 10; x++) put(top + 3, x, x % 2 ? 'P' : 'R');
    (put(top, 4, 'P'), put(top, 11, 'P'));
  } else if (f.chest >= 0) {
    const t = f.chest;
    // the shoulders: wider with each metal
    const a = first(top + 1);
    const b = last(top + 1);
    (put(top + 1, a, 'R'), put(top + 1, b, 'R'));
    (put(top, 4, 'Q'), put(top, 5, 'P'), put(top, 10, 'P'), put(top, 11, 'P'));
    if (t >= 1) (put(top, 3, 'P'), put(top, 12, 'R'));
    if (t >= 3) (put(top - 1, 3, 'Q'), put(top - 1, 4, 'P'), put(top - 1, 12, 'P'), put(top - 1, 11, 'P'));
    if (t >= 4) (put(top - 2, 2, 'g'), put(top - 1, 2, 'Q'), put(top - 1, 13, 'P'), put(top - 2, 13, 'g'));
    // the breastplate, its lit side to the left; scrap is a plate on a strap, the cloth shows under all of them
    if (t === 0) (put(top + 1, 5, 'b'), put(top + 1, 6, 'b'), put(top + 2, 7, 'Q'), put(top + 2, 8, 'P'), put(top + 1, 7, 'P'), put(top + 1, 8, 'P'), put(top + 2, 9, 'b'));
    else {
      for (let x = 5; x <= 10; x++) (put(top + 1, x, x < 7 ? 'Q' : x > 9 ? 'R' : 'P'), put(top + 2, x, x < 6 ? 'Q' : x > 8 ? 'R' : 'P'));
      if (t >= 2) for (let x = 6; x <= 9; x++) put(top + 3, x, x % 2 ? 'R' : 'P');
      if (t >= 4) (put(top + 1, 7, 'g'), put(top + 1, 8, 'g'));
    }
  }
  if (f.legs >= 0) for (let x = 0; x < 16; x++) if (g[top + 5][x] === 'p') g[top + 5][x] = 'K';
  if (f.crest >= 0 && plated) for (const [y, x0, x1] of CREST[Math.min(4, f.head)]) for (let x = x0; x <= x1; x++) put(y, x, 'x');
  if (f.cloak >= 0) CLOAK[step].forEach((r, i) => [...r].forEach((ch, x) => ch !== '.' && g[top + 1 + i][x] === '.' && (g[top + 1 + i][x] = ch)));
  return g.map((r) => r.join(''));
}

function palette(f: Figure): Palette {
  const hat = material(Math.max(0, f.head));
  const mail = material(Math.max(0, f.chest));
  const legs = f.legs >= 0 ? shade(material(f.legs), -0.22) : TROUSERS[(f.style >> 3) % TROUSERS.length];
  const cloak = RARITY_COLORS[Math.max(0, f.cloak)];
  return {
    h: f.hair, H: shade(f.hair, 0.22), j: shade(f.hair, -0.25),
    s: f.skin, e: '#1a1410',
    t: f.tunic, T: shade(f.tunic, -0.3), c: shade(f.tunic, 0.35),
    b: '#3a2a1a', y: '#c79a4a',
    p: legs, K: f.legs >= 0 ? material(f.legs) : legs,
    B: f.feet >= 0 ? shade(material(f.feet), -0.35) : '#33241a',
    G: f.hands >= 0 ? shade(material(f.hands), -0.1) : f.skin,
    M: hat, W: shade(hat, 0.4), m: shade(hat, -0.38), v: '#8ff2ff', g: '#f0c654',
    P: mail, Q: shade(mail, 0.4), R: shade(mail, -0.32),
    x: RARITY_COLORS[Math.max(0, f.crest)], z: shade(cloak, -0.25), Z: shade(cloak, -0.5),
  };
}

/** A figure's picture: `frame` as `HUMAN_ROWS`. Kept by what it shows, so two dressed alike share it (and its model). */
export function figureSprite(f: Figure, frame: number, flip: boolean): HTMLCanvasElement {
  const key = `fig:${f.tunic}:${f.hair}:${f.skin}:${f.style % 32}:${f.head}:${f.chest}:${f.legs}:${f.hands}:${f.feet}:${f.crest}:${f.cloak}:${frame}`;
  const spr = fromMatrix(key, () => figureRows(f, frame), () => palette(f), 'rgba(20,14,10,0.9)', flip);
  // (as deep with a helm on as without: a taller picture would make a fatter body, and half again as many faces)
  depthOf.set(spr, 2);
  return spr;
}

/** The shield on the arm: its colours by tier, a boss and a rim in the rarity's from uncommon on. */
export const shieldTint = (it: Item): string => (it.rarity > 0 ? RARITY_COLORS[it.rarity] : METAL[Math.min(4, Math.max(0, it.tier))]);
