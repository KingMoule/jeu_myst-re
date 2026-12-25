import type { Game } from '../game/game';
import { SEASON_WORKS, seasonWorkDef } from '../data/seasonwork';
import { seasonSiteLabel } from '../data/seasonworktext';
import { seasonSave, type SeasonWorkSave } from '../game/seasonsave';
import { seasonSite } from '../game/worksite';
import type { CroftHost } from './homestead';
import { fromMatrix } from './sprites';
import type { VoxelOpts } from './three/voxel';

/**
 * The season's work beside the Mason's Yard (docs/design/works2.md section 7): stakes, foundations and a scaffold shared by
 * all, one top per season. A picture is chosen by the stage raised alone; what lies ready adds a load under a signal flag.
 * Every picture is painted once and kept, and a frame allocates nothing: the one drawable below is filled in anew.
 */
export type Drawable = { y: number; f: () => void };
export type InView = (x: number, y: number) => boolean;
/** renderer.ts `badge`: a small sign with `text`, centred on (x, y) in tiles. */
export type Badge = (text: string, x: number, y: number, color: string) => void;

/** The footprint of all, in art pixels, and the crown's height. The tops stand on the foundations: their rows end where those begin. */
export const LOOK_W = 26;
export const LOOK_H = 40;
const BASE_H = 5;

export const SEASON_PAL: Record<string, string> = {
  // stone, moss, mortar
  S: '#cfc7b2', s: '#a89f8b', k: '#837b69', d: '#7a7262', m: '#5f7a3c',
  // timber in the light and in shade, new boards
  W: '#bd8951', w: '#8a5a36', v: '#5a3826', P: '#cda06a', p: '#a37a4c', n: '#6e4a2c',
  // rope, brass, lantern glass
  r: '#e2cf9a', B: '#ffdc8c', b: '#bd7734', l: '#a45c30', L: '#ffe9a8',
  // leaves and blossom
  G: '#5da544', g: '#3f7a34', e: '#93cf5c', f: '#f08ab4', F: '#fff0f4',
  // brick, iron, fire
  Q: '#cf7a56', q: '#a9543c', u: '#823d30', j: '#5b3129', i: '#3c3c48', O: '#ffd060', o: '#ff7a22',
  // sailcloth and fur, the hull's teal
  Y: '#f6eed8', y: '#cfc3a4', C: '#8fe0d8', c: '#2f8f94',
  // hides, their red dye, the signal flag
  H: '#d6a56e', h: '#b07c4e', a: '#80502f', x: '#b8402e', Z: '#ffe07a', z: '#ff9a1f',
};
/** Under the crew's hands no fire is lit: hearth and lanterns are dark until the crown. */
export const UNLIT_PAL: Record<string, string> = { ...SEASON_PAL, O: '#3a2a26', o: '#2a1e1e', L: '#c9a873', l: '#8a5a36' };

/** Four stakes and a string (stage 0). */
export const STAKES: readonly string[] = [
  'WW........................',
  'Wwbb....................WW',
  'wvlL....................xx',
  'wvLL....................xx',
  'wvbbrr..............rrrrwv',
  'wv....rrrrrrrrrrrrrr....wv',
  'wv......................wv',
  'wv......................wv',
  'wv......................wv',
  'wv......................wv',
];
export const FOUNDATIONS: readonly string[] = [
  '.SSSSSSSSSSSSSSSSSSSSSSSs.',
  '.sssskssssskssssskssssksd.',
  'SSSSSSSSSSSSSSSSSSSSSSSSSs',
  'sskssssskssssskssssskssssd',
  'ddddmddddddddddmmddddddddd',
];
/** Both lifts of the scaffold; the lower one alone is its last 14 rows. */
export const SCAFFOLD: readonly string[] = [
  'Pp......................Pp',
  'PpppppppppppppppppppppppPp',
  'rr......................rr',
  'BBBBn................nBBnB',
  'nnnnn................nnnnn',
  'Ppp....................pPp',
  'Ppp....................pPp',
  'Ppp....................pPp',
  'Pp.p..................p.Pp',
  'Pp.p..................p.Pp',
  'Pp.p..................p.Pp',
  'Pp..p................p..Pp',
  'PpppppppppppppppppppppppPp',
  'rr..p................p..rr',
  'BBBBn................nBBnB',
  'nnbbn................nnnnn',
  'PplLp................p..Pp',
  'PpLLp................p..Pp',
  'Ppbbp................p..Pp',
  'Pp.p..................p.Pp',
  'Pp.p..................p.Pp',
  'Pp.p..................p.Pp',
  'Ppp....................pPp',
  'rrp....................prr',
  'Ppp....................pPp',
];
/** By work id: the crown, on the foundations. */
export const SEASON_TOPS: Record<string, readonly string[]> = {
  tw_green_arch: [
    '..........eeeeeG..........',
    '........eGGfFGGGGe........',
    '......GGGGGFfgGegGG.......',
    '.....GfFGggeGeeGefFG......',
    '....eeFfeegGeeeGGFfeG.....',
    '....geGGGGeGefFgGGgGGG....',
    '....ggGGfFeegFfGGGeGge....',
    '..GfFGGGFfGGwveegGGgefFG..',
    '..gFfeegewwbBBbvvGGgeFfg..',
    '.GegGgeGww.bBBb.vvGgGGgeG.',
    '.eGGGeeww...rr...vveeeeeG.',
    '.GGGGgww...bBBb...vvfFggg.',
    'efFgfFw....lLLl....vFfgeg.',
    'eFfGFfw....lLLl....vvggfFe',
    'GegGgw.....lLLl.....vggFfg',
    'GGgGgw......bb......vggegg',
    'GGGGww..............vvegge',
    'GgGGww..............vveegg',
    'gGgeww..............vvgggg',
    'gGWGww..............vvggge',
    'GgGGww..............vvgwgg',
    'GeGWww..............vvwwgg',
    'efFgww..............vvgFf.',
    'eFfGww..............vvggge',
    '.eWGww..............vvggg.',
    '.GWGww..............vvge..',
    '.GGGww..............vvegge',
    '.rrrrw..............vrrrr.',
    '..Weww..............vvww..',
    '..WWww..............vvww..',
    '..WWww..............vvww..',
    '.rrrrw..............vrrrr.',
    '..WWww..............vvww..',
    '..WWww..............vvww..',
    '..WWww..............vvww..',
  ],
  tw_cinder_stack: [
    '..........................',
    '..........OOOOOO..........',
    '.......Ssoooooooosd.......',
    '......Ssssssssssssds......',
    '......SSSSSSSSSSSSSs......',
    '.......dssssssssssd.......',
    '.........QQqjqquu.........',
    '.........QQqjqquu.........',
    '.........jjjjjjjj.........',
    '.........iBiiiiBi.........',
    '.........jQqqqqju.........',
    '.........jjjjjjjj.........',
    '.........QQqjqquu.........',
    '........SSSSSSSSss........',
    '........jjjjjjjjjj........',
    '........Qjqqqqqjuu........',
    '........Qjqquuqjuu........',
    '........jjjjjjjjjj........',
    '........iBiiiiiiBi........',
    '........QQuujqqquu........',
    '........jjjjjjjjjj........',
    '......SSSSSSSSSSSSss......',
    '......QQujqqqqqjqquu......',
    '....SSSSSSSSSSSSSSSSss....',
    '....QQjqqqqqjquuqqjquu....',
    '....QQjqqqqqjqqqqqjquu....',
    '....iBiiiiiiiiiiiiiiBi....',
    '....QQqqqjqqqqujqquuuj....',
    '....QQqqujSSSSSSuuqquj....',
    '....jjjjjSooooooSjjjjj....',
    '....QQjqqSoOOOOoSqjquu....',
    '....QQjquSoOooOoSqjquu....',
    '....jjjjjSOOOOOOSjjjjj....',
    '....QQuuqSiiiiiiSqqquj....',
    '....QQqqqSddddddsqqquj....',
  ],
  tw_slip_hull: [
    '............BBcccccC......',
    '............WwcccC........',
    '............Ww............',
    '...WWWWWWWWWBBwwwwwwwwv...',
    '....YYYYYYYYYYYYYYYyyy....',
    '....YYYYYYYYYYYYYYYyyy....',
    '...YYYYYYYYYYYYYYYYYyyy...',
    '...YYYYYYYYYYYYYYYYYyyy...',
    '...cccccccccccccccccccc...',
    '...ccccccccccccccccccccc..',
    '...YYYYYYYYYYYYYYYYYYyyy..',
    '...YYYYYYYYYYYYYYYYYyyy...',
    '...YYYYYYYYYYYYYYYYYyyy...',
    '...YYYYYYYYYYYYYYYYYyyy...',
    '....YYYYYYYYYYYYYYYYyyy...',
    '....yyyyyyyyyyyyyyyyyy....',
    'BB..WWWWWWWWWWwwwwwwwv....',
    'bB..........Ww............',
    'Wv..........Ww........bb..',
    'Wv..........Ww........lLwv',
    'WWWWWWWWWWWWWWWWWWWWWWWWwv',
    'Wwwwwwwwwwwwwwwwwwwwwwwwwv',
    'WWv..Wv..Wv..Wv..Wv..Wv.wv',
    'WWv..Wv..Wv..Wv..Wv..Wv.wv',
    '.WPPPPPPPnPPPPPPPPPnPPPPv.',
    '.Wpppppppnpppppppppnppppv.',
    '.WPPnPPPPPPPPPnPPPPPPPPv..',
    '..Wccccccccccccccccccccv..',
    '..WPPPPPPnPPPPPPPPPnPPv...',
    '...Wpppppnpppppppppnpv....',
    '....Wpppppppppppppppv.....',
    '.....Wnnnnnnnnnnnnnv......',
    '....vvvvvvvvvvvvvvvvv.....',
    '.....wwv....wwv...wwv.....',
    '....Wwwwv..Wwwwv.Wwwwv....',
  ],
  tw_long_tent: [
    '.vv......Wwxxxxvv......wW.',
    '..vv.....WwxxxxxYv.....wW.',
    '..vv....Ww.xxxx.vv....wW..',
    '...vv...Ww.xx....vv...wW..',
    '...vv..Ww........vv..wW...',
    '....vv.Ww.........vv.wW...',
    '....vvWw..........vvwW....',
    '....rrrw...........rrr....',
    '....rrr............rrr....',
    '.....Wwv...........wWv....',
    '....Wwvv..........wWvv....',
    '....Ww.vv.........wW.vv...',
    '...Ww..vv........wW..vv...',
    '...Ww...vv.......wW...vv..',
    '..Ww....vv......wW....vv..',
    '.....YYYYYYYYYYYYYYYY.....',
    '....Wwwwwwwwwwwwwwwwwv....',
    '...WHHHHHHHHHHHHHHHHHHv...',
    '...WHHHHHHHHHHHHHHHHHHv...',
    '...WHHHHHHHHHHHHHHHHHHv...',
    '..WHHHHHHHHHHHHHHHHHHHHv..',
    '..WHHHHHHHHHHHHHHHHHHHHv..',
    '..WHHHHHHHHHHHHHHHHHHHHv..',
    '..WHHHHHHHHHooHHHHHHHHHv..',
    '..Wxxxxxxxxxooxxxxxxxxxv..',
    '.WxxxxxxxxxoOOoxxxxxxxxxv.',
    '.WhhhhhhhhhoOOohhhhhhhhhv.',
    '.WhhhhhhhhoOOOOohhhhhhhhv.',
    '.WhhhhhhhhoOOOOohhhhhhhhv.',
    '.WhhhhhhhoOOOOOOohhhhhhhv.',
    '.WhhhhhhhoOOOOOOohhhhhhhv.',
    'WhhhhhhhhoOOOOOOohhhhhhhhv',
    'WhhhhhhhhoOOOOOOohhhhhhhhv',
    'Whhhhhhhhoooooooohhhhhhhhv',
    'Whhhhhhhhoooooooohhhhhhhhv',
  ],
};
/** What waits for the crew: a roped load, and the signal flag that flies over the scaffold. */
export const LOAD: readonly string[] = [
  '.WWrWWWrW.',
  '.wwrwwwrwv',
  'WWWrWWWrWv',
  'wwwrwwwrwv',
  'vvvrvvvrvv',
];
export const FLAG: readonly string[] = [
  'BB..........',
  'wvoooooo....',
  'wvooooooooo.',
  'wvZZZZZZZZZZ',
  'wvooooooooo.',
  'wvoooooo....',
  'wvoo........',
  'wv..........',
  'wv..........',
  'wv..........',
  'wv..........',
  'wv..........',
  'wv..........',
  'wv..........',
  'wv..........',
  'wv..........',
  'wv..........',
  'wv..........',
  'wv..........',
  'wv..........',
  'wv..........',
  'wv..........',
  'wv..........',
  'wv..........',
  'wv..........',
  'wv..........',
  'wv..........',
  'wv..........',
  'wv..........',
  'wv..........',
];

/** What still stands above the cut of a half-raised top: its bare frame (`bones`), up to row `up`. */
const HALF: Record<string, { cut: number; up: number; bones: string }> = {
  tw_green_arch: { cut: 22, up: 18, bones: 'Wwv' },
  tw_cinder_stack: { cut: 22, up: 21, bones: 'qQ' },
  tw_slip_hull: { cut: 24, up: 21, bones: 'Wwv' },
  tw_long_tent: { cut: 22, up: 15, bones: 'Wwv' },
};

const blank = (n: number): string[] => Array.from({ length: n }, () => '.'.repeat(LOOK_W));
const only = (rows: readonly string[], keep: (c: string, x: number, y: number) => boolean): string[] => rows.map((r, y) => [...r].map((c, x) => (keep(c, x, y) ? c : '.')).join(''));

/** The rows of the top `id` on the whole footprint: whole at the crown, its lower half with the frame bare above it before. */
export function topRows(id: string, crowned: boolean): string[] {
  const { cut, up, bones } = HALF[id];
  const rows = crowned ? [...SEASON_TOPS[id]] : only(SEASON_TOPS[id], (c, _x, y) => y >= cut || (y >= up && bones.includes(c)));
  return [...rows, ...blank(BASE_H)];
}
/** The scaffold climbs with the work: one lift round the foundations, both round the lower half. */
export const scaffoldRows = (raised: number): string[] => (raised < 2 ? SCAFFOLD.slice(11) : [...SCAFFOLD]);
/** Rows of the work as it stands at `raised`, highest picture first counted: what a rope or a crew must reach. */
export const lookHeight = (raised: number): number => (raised <= 0 ? STAKES.length : raised === 1 ? SCAFFOLD.length - 11 : raised === 2 ? SCAFFOLD.length : LOOK_H);

const FOUND_VOX: VoxelOpts = { maxHalf: 7, flat: true };
const FRAME_VOX: VoxelOpts = { maxHalf: 1, flat: true };
const DECK_VOX: VoxelOpts = { maxHalf: 6, flat: true, air: true };
const ROPE_VOX: VoxelOpts = { maxHalf: 1, flat: true, air: true };
const THIN_VOX: VoxelOpts = { maxHalf: 1, flat: true, air: true };
const LOAD_VOX: VoxelOpts = { maxHalf: 3 };
const FLAG_VOX: VoxelOpts = { maxHalf: 1, flat: true };
const TOP_VOX: Record<string, VoxelOpts> = {
  tw_green_arch: { maxHalf: 4, flat: true, air: true },
  tw_cinder_stack: { maxHalf: 6, flat: true, air: true },
  tw_slip_hull: { maxHalf: 7, air: true },
  tw_long_tent: { maxHalf: 7, air: true },
};

const paint = (key: string, rows: () => string[], pal = SEASON_PAL) => fromMatrix(`season:${key}`, rows, pal);
const stakesPic = () => paint('stakes', () => [...STAKES]);
/** The rope alone: the plot's two sides, turned. */
const sidePic = () => paint('side', () => only(STAKES, (c) => c === 'r'));
const foundPic = () => paint('found', () => [...FOUNDATIONS]);
const framePic = (two: boolean) => (two ? paint('frame2', () => scaffoldRows(2)) : paint('frame1', () => scaffoldRows(1)));
/** Before the lower half of a top the lower rail is off: nothing crosses what the crew has set. */
const frontPic = () => paint('front2', () => only(scaffoldRows(2), (_c, x, y) => y !== 12 || x < 2 || x > 23));
const deckPic = (two: boolean) => (two ? paint('deck2', () => only(scaffoldRows(2), (c) => c === 'n')) : paint('deck1', () => only(scaffoldRows(1), (c) => c === 'n')));
const loadPic = () => paint('load', () => [...LOAD]);
const flagPic = () => paint('flag', () => [...FLAG]);
/** [half raised, crowned] by work: keys made once, so a frame joins no strings. */
const TOP_PICS = Object.fromEntries(
  SEASON_WORKS.map((w) => [w.id, [() => paint(`${w.id}:half`, () => topRows(w.id, false), UNLIT_PAL), () => paint(w.id, () => topRows(w.id, true))]]),
) as Record<string, [() => HTMLCanvasElement, () => HTMLCanvasElement]>;
/** In 3D some tops are models apart, each with its own depth: masts and poles thin, a tent's roof in steps up to the ridge. */
type Part = { pic: () => HTMLCanvasElement; vox: VoxelOpts; dy: number };
const part = (id: string, crowned: boolean, name: string, vox: VoxelOpts, keep: (x: number, y: number) => boolean, dy = 0): Part => {
  const key = `${id}:${crowned ? 'crown' : 'half'}:${name}`;
  return { pic: () => paint(key, () => only(topRows(id, crowned), (_c, x, y) => keep(x, y)), crowned ? SEASON_PAL : UNLIT_PAL), vox, dy };
};
/** The hull's mast, sail and pennant stand on its deck; its stem (x 0, 1) and stern stay with the body. */
const isRig = (x: number, y: number) => y < 16 || (y < 20 && x > 1 && x < 21);
/** [first row, row after the last, half depth] of the tent's hides, from the ridge down. */
const HIDES = [[15, 17, 1], [17, 19, 3], [19, 22, 5], [22, 35, 7]] as const;
/** [half raised, crowned]; a stage with no parts is one model. */
const TOP_PARTS: Record<string, readonly [Part[] | null, Part[]]> = {
  tw_slip_hull: [null, [part('tw_slip_hull', true, 'body', { maxHalf: 7, air: true }, (x, y) => !isRig(x, y)), part('tw_slip_hull', true, 'rig', THIN_VOX, isRig)]],
  tw_long_tent: [
    [
      part('tw_long_tent', false, 'body', { maxHalf: 7, flat: true, air: true }, (_x, y) => y >= 22),
      part('tw_long_tent', false, 'frame', THIN_VOX, (_x, y) => y < 22, -0.3),
      part('tw_long_tent', false, 'frame', THIN_VOX, (_x, y) => y < 22, 0.3),
    ],
    [
      ...HIDES.map(([from, to, half]) => part('tw_long_tent', true, `hide${half}`, { maxHalf: half, flat: true, air: true }, (_x, y) => y >= from && y < to)),
      part('tw_long_tent', true, 'poles', THIN_VOX, (_x, y) => y < 15),
    ],
  ],
};
/** Lights of a crowned work: [x, row above the ground in tiles, strength, fire]. */
const CROWN_LIGHTS: Record<string, readonly (readonly [number, number, number, boolean])[]> = {
  tw_green_arch: [[0, 1.7, 1, false]],
  tw_cinder_stack: [[0, 2.6, 0.6, true], [0, 0.6, 0.45, true]],
  tw_slip_hull: [[0.56, 1.25, 1, false]],
  tw_long_tent: [[0, 0.6, 0.9, false]],
};

const TITLE = '#e8d8a8', LINE = '#cfc6b0', GOLD = '#ffd27a';
const BADGE_RANGE = 6;
/** Past the foot of any house whose roof reaches the badge, in tiles. */
const ROOFS = 20;

// ---- the one drawable: what it shows is set as the frame asks for it
const NONE: Drawable[] = [];
let game: Game, host: CroftHost, badge: Badge, work: SeasonWorkSave;
let sx = 0, sy = 0;
const said = { idx: -1, raised: -1, ready: false, crew: false, last: '', title: '', state: '', load: '' };

/** The badge's words, joined again only when one of them changed. */
function words(crew: boolean): typeof said {
  const ready = work.ready > work.raised, last = work.last ?? '';
  if (said.idx === work.idx && said.raised === work.raised && said.ready === ready && said.crew === crew && said.last === last) return said;
  said.idx = work.idx;
  said.raised = work.raised;
  said.ready = ready;
  said.crew = crew;
  said.last = last;
  // (one line while a crew hauls: the player on the loose end stands right under it)
  said.title = `${seasonSiteLabel(seasonWorkDef(work.idx))}, ${crew ? 'raising now' : `${work.raised} of 3`}`;
  said.state = ready && !crew ? 'Ready to raise' : '';
  said.load = last && !crew ? `Last load: ${last}` : '';
  return said;
}

function scaffold(id: string, cx: number, cy: number, raised: number) {
  const two = raised > 1;
  host.draw(framePic(two), cx, cy - 0.42, FRAME_VOX);
  if (host.three) host.draw(deckPic(two), cx, cy, DECK_VOX);
  if (two) drawTop(id, false, cx, cy);
  host.draw(two ? frontPic() : framePic(false), cx, cy + 0.42, FRAME_VOX);
}

/** A top, half raised or crowned: one picture in 2D, its parts in 3D. */
function drawTop(id: string, crowned: boolean, cx: number, cy: number) {
  const k = crowned ? 1 : 0, parts = host.three && TOP_PARTS[id]?.[k];
  if (!parts) return host.draw(TOP_PICS[id][k](), cx, cy, TOP_VOX[id]);
  for (const p of parts) host.draw(p.pic(), cx, cy + p.dy, p.vox);
}

const THE_WORK: Drawable = {
  y: 0,
  f() {
    const cx = sx + 0.5, cy = sy + (host.three ? 0.5 : 0.8), raised = Math.min(3, Math.max(0, work.raised));
    const id = seasonWorkDef(work.idx).id, dark = host.night > 0.05;
    if (raised === 0) {
      host.draw(stakesPic(), cx, cy - 0.8, FRAME_VOX);
      if (host.three) {
        host.turned(sidePic(), cx - 0.8, cy, ROPE_VOX);
        host.turned(sidePic(), cx + 0.8, cy, ROPE_VOX);
      }
      host.draw(stakesPic(), cx, cy + 0.8, FRAME_VOX);
      if (dark) host.light(cx - 0.6, cy + 0.85, 0.5, 0.8 * host.night, false);
    } else {
      host.shadow(cx, cy, 0.95);
      host.draw(foundPic(), cx, cy, FOUND_VOX);
      if (raised < 3) {
        scaffold(id, cx, cy, raised);
        if (dark) host.light(cx - 0.6, cy + 0.5, 0.5, host.night, false);
      } else {
        drawTop(id, true, cx, cy);
        if (dark) for (const l of CROWN_LIGHTS[id]) host.light(cx + l[0], cy + 0.45, l[1], l[2] * host.night, l[3]);
        if (id === 'tw_cinder_stack') host.smoke(cx, cy, 2.75);
      }
    }
    // (while a crew is at it, and until the sim has told its end, the load is on their rope)
    if (work.ready > work.raised && !work.raise) {
      host.draw(flagPic(), cx + 1.3, cy + 0.38, FLAG_VOX);
      host.draw(loadPic(), cx + 1.3, cy + 0.68, LOAD_VOX);
      if (dark) host.light(cx + 1.2, cy + 0.7, 0.35, 0.35 * host.night, false);
    }
  },
};
/** The badge's lines: the first one's place under the work, and from one to the next, in tiles. */
const LINE_AT = 1.75, LINE_H = 0.45;
/** The player's own name stands this far above their feet, and is in the way of a line this near in x. */
const NAME_UP = 1.3, NAME_WIDE = 3;
/** How many lines higher the badge of `n` lines stands, so that the name of a player whose feet are at (dx, dy) from its middle and the work's tile lies under it. */
export function badgeUp(n: number, dx: number, dy: number): number {
  const name = dy - NAME_UP, last = LINE_AT + (n - 1) * LINE_H;
  if (Math.abs(dx) > NAME_WIDE || name <= LINE_AT - LINE_H + 0.05 || name >= last + LINE_H - 0.05) return 0;
  return Math.ceil((last - name) / LINE_H + 0.95);
}
/** Its badges, sorted over all that stands there: in 2D the roof of a house before it, or a bush, would else hide the letters. */
const ITS_WORDS: Drawable = {
  y: 0,
  f() {
    const cx = sx + 0.5;
    if (Math.hypot(game.p.x - cx, game.p.y - (sy + 0.5)) > BADGE_RANGE) return;
    const w = words(!!work.raise);
    let y = sy + LINE_AT - LINE_H * badgeUp(1 + (w.state ? 1 : 0) + (w.load ? 1 : 0), game.p.x - cx, game.p.y - sy);
    badge(w.title, cx, y, work.raised >= 3 ? GOLD : TITLE);
    if (w.state) badge(w.state, cx, (y += LINE_H), GOLD);
    if (w.load) badge(w.load, cx, (y += LINE_H), LINE);
  },
};
const SHOWN: Drawable[] = [THE_WORK, ITS_WORDS];

/** The season's work and its words as y-sorted drawables, in both views: empty in a rift, out of view, or while there is none. */
export function drawSeasonWork(g: Game, h: CroftHost, inView: InView, b: Badge): Drawable[] {
  if (g.delve) return NONE;
  const w = seasonSave(g);
  const at = w && seasonSite(g);
  if (!w || !at || !inView(at.x, at.y)) return NONE;
  game = g;
  host = h;
  badge = b;
  work = w;
  sx = at.x;
  sy = at.y;
  THE_WORK.y = at.y + 0.95;
  ITS_WORDS.y = at.y + (h.three ? 2.05 : ROOFS);
  return SHOWN;
}
