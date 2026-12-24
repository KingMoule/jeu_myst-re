/**
 * People as they are dressed: one body (`HUMAN_ROWS`), a head of hair of their own, and what they wear laid over it,
 * so that gear is seen on the player and on adventurers, not only in a window. A material is told by its colour (the
 * bars of data/items.ts) and by its cut: each tier of helm has an outline of its own, plates widen the shoulders from
 * iron up, leather is a hood and a laced jerkin. A fine piece shows too: a crest on a rare helm, a cloak behind an epic
 * chest piece, in the rarity's colour.
 * Pure pictures: read from the gear, kept by what they show (both views; 3D builds its models from them), the ones not
 * drawn for a while let go when there are many (`sweepFigures`).
 */
import { BASE, RARITY_COLORS, type Item, type Slot } from '../data/items';
import type { Coat } from './coat';
import type { MatName } from './icons/materials';
import { LIE_ROWS, SIT_ROWS } from './roadcamps';
import { depthOf, HUMAN_ROWS, paintMatrix, shade, type Palette } from './sprites';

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

/** Pictures after the three of the walk: sitting by a fire, and asleep under a blanket. Nobody keeps a helm on for either. */
export const SITTING = 3;
export const LYING = 4;
/** ...and dressed as they stand, helm and all, at rest in town (pastimes.ts): hands out to a fire, a find held out, a notice in both hands, arms folded, a stretch, sitting on their own pack. */
export const WARMING = 5;
export const SHOWING = 6;
export const READING = 7;
export const LEANING = 8;
export const STRETCHING = 9;
export const PERCHED = 10;
/** On a bench, a step or a wall, facing us: hands on their knees; a spoon to their mouth and the bowl under it; a cup held high. Then from behind: sat, and the cup held high. */
export const SEATED = 11;
export const SUPPING = 12;
export const CHEERING = 13;
export const BACKED = 14;
export const BACK_CHEERING = 15;
interface Stance {
  /** Seen from behind: no face, and what they wear over the shoulders falls down their back. */
  back?: boolean;
  /** From the shoulders down, facing right. */
  body: string[];
  /** Over what they wear: the row from the shoulders (above them below 0), the column, the pixels. */
  front?: [row: number, x: number, px: string][];
}
/** `k`, `l`, `d`: the pack; `r`: the blanket rolled on it; `w`, `i`: paper and ink. */
const SAT = ['....tttttttt....', '...tTttccttTt...', '...sTttttttTs...', '..ppppTbbTpppp..', '..ppp......ppp..', '..BBB......BBB..'];
const SAT_BACK = ['....tttttttt....', '...tTttttttTt...', '...tTttttttTt...', '...tttbbbbttt...', '.....pp..pp.....', '.....BB..BB.....'];
/** An arm straight up, a cup with foam on it in the hand. */
const CUP: Stance['front'] = [[-7, 11, 'www'], [-6, 11, 'lll'], [-5, 11, 'ldl'], [-4, 12, 's'], [-3, 12, 's'], [-2, 12, 't'], [-1, 11, 'tT'], [0, 11, 'tT']];
const STANCES: Record<number, Stance> = {
  [SEATED]: { body: SAT },
  [SUPPING]: { body: SAT, front: [[-2, 10, 'w'], [-1, 10, 'wss'], [0, 11, 'tt'], [1, 11, 'tT'], [1, 5, 'www'], [2, 4, 'sllls'], [3, 5, 'ddd']] },
  [CHEERING]: { body: SAT, front: CUP },
  [BACKED]: { body: SAT_BACK, back: true },
  [BACK_CHEERING]: { body: SAT_BACK, back: true, front: CUP },
  [WARMING]: { body: ['....tttttttt....', '...tTttccttTTss.', '...tTttttTttss..', '.....tttttt.....', '.....tTbbTt.....', '.....pp..pp.....', '.....pp..pp.....', '.....BB..BB.....'] },
  [SHOWING]: { body: ['....tttttttt....', '...tTttccttTTts.', '...stTttttTt....', '...s.tttttt.....', '.....tTbbTt.....', '.....pp..pp.....', '.....pp..pp.....', '.....BB..BB.....'] },
  [READING]: {
    body: ['....tttttttt....', '...tTttccttTt...', '....tTttttTts...', '.....tttttt.....', '.....tTbbTt.....', '.....pp..pp.....', '.....pp..pp.....', '.....BB..BB.....'],
    front: [[-1, 12, 'www'], [0, 12, 'wiw'], [1, 12, 'wiw'], [2, 11, 'ssww']],
  },
  [LEANING]: {
    body: ['....tttttttt....', '...tTttccttTt...', '...tTttttttTt...', '.....tttttt.....', '.....tTbbTt.....', '.....ppppp......', '.....pp.pp......', '.....BB.BBB.....'],
    front: [[2, 4, 'TTTTTTss'], [3, 4, 'ssTTTTT']],
  },
  [STRETCHING]: {
    body: ['...tttttttttt...', '....TttccttT....', '....tTttttTt....', '.....tttttt.....', '.....tTbbTt.....', '.....pp..pp.....', '.....pp..pp.....', '.....BB..BB.....'],
    front: [[-7, 2, 's..........s'], [-6, 2, 's..........s'], [-5, 2, 't..........t'], [-4, 2, 't..........t'], [-3, 2, 'T..........T'], [-2, 2, 't..........t'], [-1, 2, 'tt........tt']],
  },
  [PERCHED]: { body: ['....tttttttt....', '...tTttccttTt...', '.rrtTttttTtts...', '.rrltTbbTppppp..', '..lkkkkkkkd.pp..', '..kkdkkkkdd.BBB.'] },
};

/** How far over a bare head (tiles) their helm, hood or crest reaches: their name makes way for it. */
export function crownOf(f: Figure): number {
  const rows = f.head >= LEATHER ? HOOD_ROWS : f.head >= 0 ? HELM_ROWS[Math.min(4, f.head)] : HAIR_ROWS[f.style % HAIR_ROWS.length];
  let top = rows.findIndex((r) => /[^.]/.test(r));
  if (f.crest >= 0 && f.head >= 0 && f.head < LEATHER) top = Math.min(top, CREST[Math.min(4, f.head)][0][0]);
  return Math.max(0, ABOVE - top) / 16;
}

/** Cross-legged on a bedroll, facing us, in all they wear but the helm. */
function sitting(f: Figure): string[] {
  const g = [...HAIR_ROWS[f.style % HAIR_ROWS.length], ...SIT_ROWS.slice(SHOULDERS)].map((r) => [...r]);
  const top = ABOVE + SHOULDERS;
  const lay = (y: number, x: number, s: string) => [...s].forEach((ch, i) => ch !== '.' && (g[y][x + i] = ch));
  if (f.hands >= 0) (lay(top + 2, 3, 'G........G'), lay(top + 3, 2, 'G..........G'));
  if (f.legs >= 0) (lay(top + 3, 4, 'K......K'), lay(top + 4, 3, 'K........K'));
  if (f.chest >= LEATHER) (lay(top, 4, 'P......P'), lay(top + 1, 4, 'PPPRRPPP'), lay(top + 2, 5, 'PPQRPP'));
  else if (f.chest === 0) (lay(top, 4, 'QP....PP'), lay(top + 1, 6, 'QPPR'), lay(top + 2, 7, 'QP'));
  else if (f.chest > 0) {
    (lay(top, 3, 'QP......PR'), lay(top + 1, 4, 'QQPPPPRR'), lay(top + 2, 5, 'QPPPPR'));
    if (f.chest >= 2) lay(top + 3, 6, 'PRPR');
    if (f.chest >= 3) lay(top - 1, 3, 'QP......PP');
    if (f.chest >= 4) (lay(top - 2, 2, 'g..........g'), lay(top - 1, 2, 'Q..........P'), lay(top + 1, 7, 'gg'));
  }
  if (f.cloak >= 0) ['...z........z...', '..z..........z..', '..z..........z..', '.z............z.', '.....ZZZZZZ.....'].forEach((r, i) => [...r].forEach((ch, x) => ch !== '.' && g[top + i][x] === '.' && (g[top + i][x] = ch)));
  return g.map((r) => r.join(''));
}

/** The rows of a figure in picture `frame`: the walk's three, `SITTING`, `LYING`, the stances (exported for tests). */
export function figureRows(f: Figure, frame: number): string[] {
  if (frame === SITTING) return sitting(f);
  if (frame === LYING) return LIE_ROWS;
  const plated = f.head >= 0 && f.head < LEATHER;
  const head = f.head >= LEATHER ? HOOD_ROWS : plated ? HELM_ROWS[Math.min(4, f.head)] : HAIR_ROWS[f.style % HAIR_ROWS.length];
  const stance = STANCES[frame];
  const step = HUMAN_ROWS[frame] ? frame : 0;
  const below = stance ? stance.body : HUMAN_ROWS[step].slice(SHOULDERS);
  // (one who sits is lower: as many bare rows over their head)
  const low = HUMAN_ROWS[0].length - SHOULDERS - below.length;
  const g = [...Array<string>(low).fill('.'.repeat(16)), ...head, ...below].map((r) => [...r]);
  const top = low + ABOVE + SHOULDERS;
  const put = (y: number, x: number, ch: string) => void (x >= 0 && x < 16 && (g[y][x] = ch));
  if (stance?.back) {
    // the back of a head: hair or helm where the face is, but for a shaven one's
    const shaven = f.head < 0 && f.style % HAIR_ROWS.length === 3;
    for (let y = low; y < top - 1; y++) for (let x = 0; x < 16; x++) if (shaven ? 'ehH'.includes(g[y][x]) : 'esv'.includes(g[y][x])) g[y][x] = shaven ? 's' : f.head >= 0 ? 'm' : y > top - 3 ? 'j' : 'h';
  }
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
    // (a hand held out is no shoulder)
    if (!stance) (put(top + 1, a, 'R'), put(top + 1, b, 'R'));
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
  if (f.legs >= 0) for (let x = 0; x < 16; x++) if (g[top + (low ? 3 : 5)][x] === 'p') g[top + (low ? 3 : 5)][x] = 'K';
  if (f.crest >= 0 && plated) for (const [y, x0, x1] of CREST[Math.min(4, f.head)]) for (let x = x0; x <= x1; x++) put(low + y, x, 'x');
  if (f.cloak >= 0 && stance?.back) for (let y = 0; y < 5; y++) for (let x = 4; x < 12; x++) put(top + y, x, y === 4 ? 'Z' : 'z');
  else if (f.cloak >= 0) CLOAK[step].forEach((r, i) => [...r].forEach((ch, x) => ch !== '.' && g[top + 1 + i]?.[x] === '.' && (g[top + 1 + i][x] = ch)));
  // what their arms are at goes over what they wear (beside a wide helm, behind it)
  for (const [y, x0, px] of stance?.front ?? []) for (let i = 0; i < px.length; i++) if (px[i] !== '.' && (y >= 0 || g[top + y][x0 + i] === '.')) put(top + y, x0 + i, px[i] === 's' && f.hands >= 0 ? 'G' : px[i]);
  return g.map((r) => r.join(''));
}

export function figurePalette(f: Figure): Palette {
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
    u: shade(f.tunic, -0.15), U: shade(f.tunic, 0.2), w: '#d8cdb0', i: '#7d705a', k: '#80603c', l: '#a88656', d: '#523c26', r: '#8c5444',
    x: RARITY_COLORS[Math.max(0, f.crest)], z: shade(cloak, -0.25), Z: shade(cloak, -0.5),
  };
}

/**
 * What a figure's paints are made of (coat.ts): hair, their own clothes and the cloak, and each piece worn, metal or
 * leather as it was made. Stuffs without grain (but for leather's rare fleck): grain on so few pixels cost half as many
 * faces again. Skin, face and bare hands stay flat; so do knees and boots, which the fall of the light sank into the
 * outline (the 3D view darkens feet already). A metal chest piece keeps its two bright paints flat, for tiers are told
 * apart by that colour: only its shaded side takes the coat.
 */
export function coatFor(f: Figure): Coat {
  const stuff = (p: number): MatName => (p >= 0 && p < LEATHER ? 'iron' : 'leather');
  const mats: Record<string, MatName> = {};
  const give = (letters: string, m: MatName) => [...letters].forEach((l) => (mats[l] = m));
  give('hHj', 'petal');
  give('tTcuUzZ', 'linen'); // (not the crest, `x`: a rarity is told by its colour, which the light washed out)
  give('MWm', stuff(f.head));
  give(stuff(f.chest) === 'iron' && f.chest >= 0 ? 'R' : 'PQR', stuff(f.chest));
  give('G', stuff(f.hands));
  return { mats };
}

/** A picture somebody wears, shared by all who are dressed alike. Let go of, `spr` is null: ask `figurePic` for another. */
export interface Pic {
  spr: HTMLCanvasElement | null;
  /** When it was last drawn (whoever draws it says so). */
  used: number;
}
/** Pictures kept (with its 3D model one is some 44 KB); more only while more have been drawn in the last REST seconds. */
export const PICS_KEPT = 480;
export const REST = 4;
/** Pictures made in one frame at most (0.4 ms each with the model): the rest of a crowd just met follow on the next ones. */
export const PER_FRAME = 8;
const pics = new Map<string, Pic>();
let now = 0;
let made = 0;
let sweepAt = 0;

/** A frame begins, at `t` seconds. */
export function figureFrame(t: number) {
  if (t < now) sweepAt = t; // (another view, its clock at zero)
  now = t;
  made = 0;
}
export const picsKept = () => pics.size;

/** A figure's picture `frame` (`figureRows`), kept by what it shows. Null: this frame has made enough (unless it `must` be). */
export function figurePic(f: Figure, frame: number, flip: boolean, must = false): Pic | null {
  // (sitting the helm is off; asleep a blanket is over the rest too)
  const worn = frame === LYING ? '' : `${f.style % 32}:${frame === SITTING ? '' : `${f.head}:${f.crest}`}:${f.chest}:${f.legs}:${f.hands}:${f.feet}:${f.cloak}`;
  const key = `${f.tunic}:${f.hair}:${f.skin}:${worn}:${frame}:${flip}`;
  let p = pics.get(key);
  if (!p) {
    if (made >= PER_FRAME && !must) return null;
    made++;
    const spr = paintMatrix(figureRows(f, frame), figurePalette(f), 'rgba(20,14,10,0.9)', flip, coatFor(f));
    // (as deep with a helm on as without: a taller picture would make a fatter body, and half again as many faces)
    if (frame < SITTING || frame > LYING) depthOf.set(spr, 2);
    pics.set(key, (p = { spr, used: now }));
  }
  p.used = now;
  return p;
}

const NONE_GONE: readonly HTMLCanvasElement[] = [];
/**
 * After a frame's drawing: over PICS_KEPT, those drawn longest ago are let go, never one drawn in the last REST seconds.
 * Their canvases are handed back, for the 3D view to free their models (`World3D.forget`).
 */
export function sweepFigures(): readonly HTMLCanvasElement[] {
  if (pics.size <= PICS_KEPT || now < sweepAt) return NONE_GONE;
  sweepAt = now + 1;
  const old = [...pics].filter(([, p]) => p.used < now - REST).sort((a, b) => a[1].used - b[1].used);
  // (some room to spare, so that a sweep is a rare thing)
  old.length = Math.min(old.length, pics.size - Math.floor(PICS_KEPT * 0.85));
  return old.map(([key, p]) => {
    const spr = p.spr!;
    pics.delete(key);
    p.spr = null;
    return spr;
  });
}

/** The shield on the arm: its colours by tier, a boss and a rim in the rarity's from uncommon on. */
export const shieldTint = (it: Item): string => (it.rarity > 0 ? RARITY_COLORS[it.rarity] : METAL[Math.min(4, Math.max(0, it.tier))]);
