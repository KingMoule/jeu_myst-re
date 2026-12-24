/**
 * What a character holds: weapons and gathering tools as small pixel-art sprites. In 3D they become thin voxel models
 * rotated around the grip (World3D.held); in classic 2D the same sprite is drawn rotated around the grip, so both
 * views show the same item. Sprites point up with the grip near the bottom and face right; `flip` mirrors them.
 * Big blades leave a short motion trail on a strike, a bow shows the arrow it is about to loose, and a fishing rod
 * leans out over the water (its line is drawn from the rod tip by the renderer).
 */
import { BASE } from '../data/items';
import type { TradeTool } from '../data/townsfolk';
import type { Coat } from './coat';
import { fromMatrix, memoArgs, shade } from './sprites';
import { PX } from './three/voxel';

export type HeldKind = 'sword' | 'axe' | 'bow' | 'staff' | 'pick' | 'sickle' | 'rod' | 'shield' | TradeTool | 'tome';

interface HeldDef {
  rows: string[];
  /** Grip pixel (column, row) in `rows`. */
  grip: [number, number];
  /** The far point of the item (column, row): where a motion trail runs, where a fishing line hangs from. */
  tip: [number, number];
  /** Resting angle and swing arc in radians (counter-clockwise, facing right). */
  rest: number;
  arc: number;
  /** The angle it is carried at while there is nothing to use it on: forward, clear of the face (else as at rest). */
  carry?: number;
  /** A big swing: a strike leaves a motion trail behind the tip. */
  trail?: boolean;
  /** What its paints are made of (coat.ts); a paint left out keeps its flat colour (a lit edge, a bowstring). */
  coat?: Coat;
}

export const HELD_DEFS: Record<HeldKind, HeldDef> = {
  // the edge is lit, the fuller dark; the guard's ends turn up toward the point
  sword: {
    rows: ['...l...', '..llb..', '..ldb..', '..ldb..', '..ldb..', '..ldb..', '..ldb..', 'g.ldb.g', 'gGGGGGg', '...h...', '...h...', '..ppp..'],
    grip: [3, 9],
    tip: [3, 0],
    rest: 0.02,
    arc: 1.35,
    carry: -0.6,
    trail: true,
    coat: { mats: { b: 'metal', d: 'metal', g: 'metal', G: 'metal', h: 'cord', p: 'metal' } },
  },
  // a bearded head: a pale edge from horn to horn, a dark poll behind the haft
  axe: {
    rows: ['..p....', '..h..ee', '..hAAAe', 'kkhAAAe', 'kkhAAAe', '..hAAAe', '..h..ee', '..h....', '..h....', '..h....', '..h....', '..h....', '..p....'],
    coat: { mats: { A: 'metal', k: 'metal', h: 'wood', p: 'wood' } },
    grip: [2, 10],
    tip: [6, 3],
    rest: 0.15,
    arc: 1.5,
    carry: -0.35,
    trail: true,
  },
  pick: {
    rows: ['.AAAAA.', 'A..h..A', '...h...', '...h...', '...h...', '...h...', '...h...', '...h...', '...h...', '...p...'],
    grip: [3, 7],
    // the point that leads the (clockwise, facing right) blow
    tip: [6, 1],
    rest: 0,
    arc: 1.45,
    carry: -0.45,
    trail: true,
  },
  sickle: {
    rows: ['..SSS..', '.S...S.', '......S', '......S', '.....S.', '.hSSS..', '.h.....', '.h.....', '.p.....'],
    grip: [1, 7],
    tip: [6, 2],
    rest: 0.1,
    arc: 1.15,
  },
  // a stave two pixels thick, its tips curled forward, the string well clear of the wrapped grip
  bow: {
    rows: ['..ww..', 'sw....', 's.ww..', 's.ww..', 's..ww.', 's..ww.', 's..gg.', 's..gg.', 's..gg.', 's..ww.', 's..ww.', 's.ww..', 's.ww..', 'sw....', '..ww..'],
    grip: [3, 7],
    tip: [3, 0],
    rest: 0.1,
    arc: 0.25,
    coat: { mats: { w: 'wood', g: 'cord' } },
  },
  staff: {
    rows: ['.o.', 'oOo', '.o.', '.c.', '.p.', '.p.', '.p.', '.p.', '.p.', '.p.', '.p.', '.p.', '.p.', '.e.'],
    grip: [1, 10],
    tip: [1, 1],
    rest: 0.25,
    arc: 0.9,
  },
  // a long rod leaning out ahead (over the water), the reel hanging under it; it only sways a little
  rod: {
    rows: ['t.', 'r.', 'r.', 'r.', 'r.', 'r.', 'r.', 'R.', 'R.', 'R.', 'R.', 'R.', 'w.', 'R.', 'hk', 'hk', 'h.', 'h.', 'p.'],
    grip: [0, 16],
    tip: [0, 0],
    rest: -0.85,
    arc: 0.12,
  },
  // on the other arm, its face to the view: planks, a bound rim, a boss
  shield: {
    rows: ['rRRRRRr', 'RWwdwwr', 'RWwRwdr', 'RwRBRdr', 'rRwRwRr', '.rRdRr.', '...r...'],
    grip: [3, 3],
    tip: [3, 0],
    rest: 0,
    arc: 0,
  },
  // what the residents of a town hold (townsfolk.ts): drawn larger than life, so that each is known by it from afar
  scales: {
    rows: ['......yy......', '.....yggy.....', 'gggggggggggggg', 'gggggggggggggg', '.gg...GG...gg.', '.gg...GG...gg.', 'g..g..GG..g..g', 'yyyy..GG..yyyy', 'yyyy..GG..yyyy', '.yy...GG...yy.', '......GG......', '.....GGGG.....'],
    grip: [6, 10],
    tip: [6, 0],
    rest: 0.12,
    arc: 0.24,
  },
  keys: {
    rows: ['..ggg..', '.g...g.', 'g.....g', 'g.....g', '.g...g.', '.kgggk.', '.k.k.k.', '.k.k.kk', 'kk.k.k.', '.k.kkkk', 'kk.k...', '...kk..'],
    grip: [3, 0],
    tip: [4, 11],
    rest: 0.15,
    arc: 0.35,
  },
  pestle: {
    rows: ['.......pp', '......pp.', '.....pp..', '....pp...', 'MMMMpMMMM', 'mGGGGGGGm', '.mmmmmmm.', '.mmmmmmm.', '..mmmmm..', '.MMMMMMM.'],
    grip: [4, 8],
    tip: [8, 0],
    rest: 0,
    arc: 0.12,
  },
  hammer: {
    rows: ['aAAAAAAAAAa', 'aAAAAAAAAAa', 'aAAAAAAAAAa', 'aAdddddddAa', 'addddddddda', '....hhh....', '....hhh....', '....hhh....', '....hhh....', '....hhh....', '....hhh....', '....hhh....', '....ppp....'],
    grip: [5, 9],
    tip: [10, 1],
    rest: -0.15,
    arc: 0.75,
  },
  // the watch's lantern hangs from a pole, over both their heads
  lantern: {
    rows: ['hhhhhhh..', 'h.....h..', 'h....kkk.', 'h...kkkkk', 'h...kYWYk', 'h...kWWWk', 'h...kYWYk', 'h...kkkkk', 'h........', 'h........', 'h........', 'h........', 'h........', 'h........', 'h........', 'h........', 'h........', 'h........', 'h........', 'p........'],
    grip: [0, 13],
    tip: [6, 0],
    rest: 0,
    arc: 0.05,
  },
  book: {
    rows: ['.ww...ww.', 'wwwwbwwww', 'wllwbwllw', 'wwwwbwwww', 'wllwbwllw', 'ccccbcccc'],
    grip: [4, 4],
    tip: [0, 1],
    rest: 0,
    arc: 0.1,
  },
  // the archivist's: shut, clasped, held flat against the chest
  tome: {
    rows: ['gvvvvvg', 'vVVVVVv', 'vVVgVVv', 'vVgVgVv', 'vVVgVVv', 'vVVVVVv', 'gvvvvvg', 'wwwwwww', 'vvvvvvv'],
    grip: [3, 5],
    tip: [3, 0],
    rest: 0.1,
    arc: 0.05,
  },
  satchel: {
    rows: ['...s...', '..s.s..', '.s...s.', '.ww.w.s', 'cwwwwcc', 'cCCCCCc', 'cCCyCCc', 'ccccccc', 'ccccccc', '.ccccc.'],
    grip: [3, 0],
    tip: [0, 7],
    rest: 0,
    arc: 0.25,
  },
  ladle: {
    rows: ['.bbb.', 'bBBBb', 'bDDDb', 'bDDDb', 'bDDDb', 'bBBBb', '.bbb.', '..h..', '..h..', '..h..', '..h..', '..h..', '..h..', '..p..'],
    grip: [2, 10],
    tip: [2, 0],
    rest: 0.05,
    arc: 0.45,
  },
};

/**
 * The arrow nocked on a bow while its archer fights: drawn with the bow (same grip, same angle), its nock on the
 * string (the bow's column 0) and its shaft across the grip.
 */
export const ARROW_DEF = {
  rows: ['ff.....a.', 'nssssssaA', 'ff.....a.'],
  /** The shaft pixel that lies on the bow's grip. */
  grip: [HELD_DEFS.bow.grip[0], 1] as [number, number],
};

/** '#abc' -> '#aabbcc' (tool tints are short hex: read as 6 digits they turned steel blue). */
const hex6 = (c: string) => (c.length === 4 ? '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3] : c);

function mix(a: string, b: string, t: number): string {
  const pa = parseInt(hex6(a).slice(1), 16);
  const pb = parseInt(hex6(b).slice(1), 16);
  const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return '#' + ((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0');
}

function palette(kind: HeldKind, tint: string): Record<string, string> {
  const steel = '#c8ced6';
  const wood = '#6b4423';
  switch (kind) {
    case 'sword': {
      const blade = mix(steel, tint, 0.5);
      return { l: '#f4f7fb', b: blade, d: shade(blade, -0.35), g: '#7a5a2e', G: tint, h: '#4a3020', p: '#c8a050' };
    }
    case 'axe': {
      const head = mix(steel, tint, 0.45);
      return { A: head, k: shade(head, -0.45), e: '#f4f7fb', h: wood, p: '#4a3020' };
    }
    case 'pick':
      return { A: '#9aa3ad', h: wood, p: '#4a3020' };
    case 'sickle':
      return { S: steel, h: wood, p: '#4a3020' };
    case 'bow':
      return { w: mix('#c08a48', tint, 0.25), g: '#86482e', s: '#e8e4d8' };
    case 'staff':
      return { o: tint, O: mix(tint, '#ffffff', 0.6), c: '#c8a050', p: wood, e: '#4a3020' };
    case 'rod':
      return { t: '#e8e4d8', r: '#b98a52', R: '#7a4a24', w: '#c8a050', k: '#9aa3ad', h: '#4a3020', p: '#2e1e12' };
    case 'shield':
      return { r: shade(tint, -0.3), R: tint, B: shade(tint, 0.55), w: '#8a5e36', W: '#a87a4a', d: '#5f3f24' };
    case 'scales':
      return { g: '#e8b84a', G: '#b8862e', y: '#f7d878' };
    case 'keys':
      return { g: '#d8a83a', k: '#f2d684' };
    case 'pestle':
      return { p: '#e9dcc0', M: '#c9cfd2', m: '#8f999e', G: '#7fc45a' };
    case 'hammer':
      return { A: '#d3d9df', a: '#8a939c', d: '#6e7780', h: '#9a6a3c', p: '#4a3020' };
    case 'lantern':
      return { h: '#7a5230', p: '#4a3020', k: '#2e2a2c', Y: '#ffc25a', W: '#fff2c4' };
    case 'book':
      return { w: '#f4ead0', l: '#8a7a62', b: '#8a2f2a', c: '#a83c34' };
    case 'tome':
      return { v: '#6e2430', V: '#a03a44', g: '#e8b84a', w: '#f4ead0' };
    case 'satchel':
      return { s: '#7a5230', c: '#8a5a30', C: '#b27a44', y: '#f0cc6a', w: '#f4ead0' };
    case 'ladle':
      return { b: '#c98d4c', B: '#e6b474', D: '#8a5426', h: '#b0763a', p: '#6b4423' };
  }
}

export interface Held {
  spr: HTMLCanvasElement;
  /** Grip in voxel-model units (tiles, origin at the bottom centre: see voxel.ts). */
  pivX: number;
  pivY: number;
  /** Grip in canvas pixels (classic 2D). */
  gripX: number;
  gripY: number;
  rest: number;
  arc: number;
}

/**
 * Where a grip is: in voxel-model units (origin at the bottom centre, as voxel.ts builds models: this needs a solid
 * bottom row) and in canvas pixels (fromMatrix adds a 1-pixel outline border).
 */
function pivotOf(rows: string[], grip: [number, number], flip: boolean) {
  const w = Math.max(...rows.map((r) => r.length));
  const h = rows.length;
  const gx = flip ? w - 1 - grip[0] : grip[0];
  const gy = grip[1];
  return { pivX: (gx + 0.5 - w / 2) * PX, pivY: (h - gy - 0.5) * PX, gripX: gx + 1.5, gripY: gy + 1.5 };
}

export function heldPivot(kind: HeldKind, flip = false) {
  const d = HELD_DEFS[kind];
  return pivotOf(d.rows, d.grip, flip);
}

/** The held item's sprite and grip; `flip` mirrors it (facing left). */
export function heldSprite(kind: HeldKind, tint: string, flip = false): Held {
  return heldMemo(kind, tint, flip);
}
const heldMemo = memoArgs((kind: HeldKind, tint: string, flip: boolean): Held => {
  const d = HELD_DEFS[kind];
  const spr = fromMatrix(`held:${kind}:${tint}`, d.rows, () => palette(kind, tint), 'rgba(20,14,10,0.9)', flip, d.coat);
  return { spr, ...heldPivot(kind, flip), rest: d.rest, arc: d.arc };
});

/** Counter-clockwise angle of a held item for a swing phase in [0, 1] (mirrored when facing left). */
export function heldAngle(h: { rest: number; arc: number }, face: number, swing: number): number {
  return (face < 0 ? -1 : 1) * (h.rest - swing * h.arc);
}

/** The item shown for an equipped weapon base. */
export function weaponKind(baseId: string | undefined): HeldKind | undefined {
  if (!baseId) return undefined;
  if (baseId === 'axe') return 'axe';
  const w = BASE[baseId]?.weapon;
  return w === 'sword' || w === 'bow' || w === 'staff' ? w : undefined;
}

/** Items held in both hands (or worked with both): a lantern then hangs from the belt instead of the off hand. */
export function twoHanded(kind: HeldKind | undefined): boolean {
  return kind === 'bow' || kind === 'staff' || kind === 'pick' || kind === 'rod' || kind === 'axe';
}

/** The tool shown while gathering with a skill. */
export function toolKind(skill: string, fallback: HeldKind | undefined): HeldKind | undefined {
  if (skill === 'fishing') return 'rod';
  if (skill === 'logging') return 'axe';
  if (skill === 'mining' || skill === 'stonewright') return 'pick';
  if (skill === 'herbalism') return 'sickle';
  return fallback;
}

/** A tool's swing phase at work, for a rhythm phase `ph` (radians: a stroke lands at π/2 of every 2π). A rod only
 * sways, four times slower. */
export function workSwing(kind: HeldKind | undefined, ph: number): number {
  return kind === 'rod' ? 0.5 + 0.5 * Math.sin(ph * 0.25) : Math.max(0, Math.sin(ph));
}

/** The item's tip (HeldDef.tip) from its grip in sprite pixels (x right, y up), turned by `angle`, into `out`. */
export function tipOffset(kind: HeldKind, flip: boolean, angle: number, out: { x: number; y: number }) {
  const d = HELD_DEFS[kind];
  const dx = (d.tip[0] - d.grip[0]) * (flip ? -1 : 1);
  const dy = d.grip[1] - d.tip[1];
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  out.x = dx * c - dy * s;
  out.y = dx * s + dy * c;
  return out;
}

// ------------------------------------------------------------------ blows and their motion trails

/** A blow's strike: the weapon sweeps its arc in STRIKE_IN seconds right after the blow, then eases back. */
export const STRIKE_IN = 0.08;
const STRIKE_BACK = 0.32;

/** Swing phase `since` seconds after a blow landed (0 before it and once it is over). */
export function strike(since: number): number {
  if (!(since >= 0)) return 0;
  if (since < STRIKE_IN) return since / STRIKE_IN;
  return Math.max(0, 1 - (since - STRIKE_IN) / STRIKE_BACK);
}

/** The trail's tail lags this share of a stroke behind the tip. */
export const TRAIL_LAG = 0.8;
/** Seconds a trail lingers (fading, its tail catching up) after the stroke lands. */
export const TRAIL_FADE = 0.08;
/** Where a trail's inner edge sits, as a share of the tip's radius (at its head; it thins toward the tail). */
export const TRAIL_INNER = 0.55;

/** The swing phases a motion trail spans (`from` its tail, `to` its head) and its strength `a` (0: none). */
export interface TrailSpan {
  from: number;
  to: number;
  a: number;
}

const stroke01 = (k: number, sine: boolean) => {
  const c = Math.min(1, Math.max(0, k));
  return sine ? Math.sin((c * Math.PI) / 2) : c;
};

/**
 * The motion trail of a stroke `since` seconds after it began: the tool sweeps the swing from 0 to 1 in `stroke`
 * seconds (linearly, or easing in like a sine with `sine`). The head follows the tip to where it lands, the tail
 * follows TRAIL_LAG of a stroke behind; after the landing it fades out in TRAIL_FADE while the tail catches up.
 * Pure and allocation-free (it fills `out`).
 */
export function swingTrail(since: number, stroke: number, sine: boolean, out: TrailSpan): TrailSpan {
  out.a = 0;
  out.from = out.to = 0;
  if (!(since >= 0) || !(stroke > 0) || since >= stroke + TRAIL_FADE) return out;
  out.to = stroke01(since / stroke, sine);
  out.from = stroke01(since / stroke - TRAIL_LAG, sine);
  out.a = out.to - out.from < 0.03 ? 0 : since <= stroke ? 1 : 1 - (since - stroke) / TRAIL_FADE;
  return out;
}

/** The trail of a blow `since` seconds ago (strike() timing). */
export function blowTrail(since: number, out: TrailSpan): TrailSpan {
  return swingTrail(since, STRIKE_IN, false, out);
}

/** The trail of a work rhythm (workSwing): `ph` its phase in radians, `speed` radians per second. */
export function rhythmTrail(ph: number, speed: number, out: TrailSpan): TrailSpan {
  const TAU = Math.PI * 2;
  return swingTrail((((ph % TAU) + TAU) % TAU) / speed, Math.PI / 2 / speed, true, out);
}

/**
 * The arc a trail sweeps, in the item's plane around the grip: radius `r` (sprite pixels) and the tip's polar angles
 * at its tail `a0` and head `a1` (radians, counter-clockwise, y up). Into `out`.
 */
export function trailArc(kind: HeldKind, face: number, span: TrailSpan, out: { r: number; a0: number; a1: number }) {
  const d = HELD_DEFS[kind];
  const dx = (d.tip[0] - d.grip[0]) * (face < 0 ? -1 : 1);
  const dy = d.grip[1] - d.tip[1];
  const base = Math.atan2(dy, dx);
  out.r = Math.hypot(dx, dy);
  out.a0 = base + heldAngle(d, face, span.from);
  out.a1 = base + heldAngle(d, face, span.to);
  return out;
}

/** A trail's inner edge (share of the tip radius) and brightness at `u` along it (0 tail, 1 head). */
export const trailInner = (u: number) => 1 - (1 - TRAIL_INNER) * (0.25 + 0.75 * u);
export const trailGlow = (u: number) => u * Math.sqrt(u);

/** A trail's colour: pale, with a hint of the item's tint. */
export function trailColor(tint: string): string {
  return mix('#ffffff', tint, 0.35);
}

// ------------------------------------------------------------------ the nocked arrow

/** After a shot the bow stays empty for a moment, then the next arrow slides onto the string. */
export const NOCK_EMPTY = 0.25;
export const NOCK_SLIDE = 0.12;
/** How far back (sprite pixels) a sliding arrow starts. */
export const NOCK_BACK = 3;

/**
 * How nocked the next arrow is `since` seconds after a shot (`interval`: the archer's attack interval): 0 none (just
 * loosed), rising to 1 (on the string, ready). Not fighting (since unknown): ready.
 */
export function nockedArrow(since: number, interval: number): number {
  if (!(since >= 0)) return 1;
  const empty = Math.min(NOCK_EMPTY, interval * 0.35);
  if (since < empty) return 0;
  return Math.min(1, (since - empty) / Math.min(NOCK_SLIDE, interval * 0.2));
}

/** The nocked arrow's sprite and grip (fletching tinted like the bow); `flip` mirrors it. */
export function arrowSprite(tint: string, flip = false): Held {
  const pal = { f: mix('#f0ead8', tint, 0.45), n: '#3a2a1a', s: '#b88a52', a: '#8a939e', A: '#e8edf2' };
  const spr = fromMatrix(`held:arrow:${tint}`, ARROW_DEF.rows, pal, 'rgba(20,14,10,0.9)', flip);
  return { spr, ...pivotOf(ARROW_DEF.rows, ARROW_DEF.grip, flip), rest: HELD_DEFS.bow.rest, arc: HELD_DEFS.bow.arc };
}
