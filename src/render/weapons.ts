/**
 * What a character holds: weapons and gathering tools as small pixel-art sprites. In 3D they become thin voxel models
 * rotated around the grip (World3D.held); in classic 2D the same sprite is drawn rotated around the grip, so both
 * views show the same item. Sprites point up with the grip near the bottom and face right; `flip` mirrors them.
 */
import { BASE } from '../data/items';
import { fromMatrix, shade } from './sprites';
import { PX } from './three/voxel';

export type HeldKind = 'sword' | 'axe' | 'bow' | 'staff' | 'pick' | 'sickle';

interface HeldDef {
  rows: string[];
  /** Grip pixel (column, row) in `rows`. */
  grip: [number, number];
  /** Resting angle and swing arc in radians (counter-clockwise, facing right). */
  rest: number;
  arc: number;
}

export const HELD_DEFS: Record<HeldKind, HeldDef> = {
  sword: {
    rows: ['..l..', '.lbd.', '.lbd.', '.lbd.', '.lbd.', '.lbd.', '.lbd.', 'ggGgg', '..h..', '..h..', '..h..', '..p..'],
    grip: [2, 9],
    rest: 0.6,
    arc: 1.6,
  },
  axe: {
    rows: ['..p....', '..hAA..', '..hAAA.', '..hAAAe', '..hAAAe', '..hAAA.', '..hAA..', '..h....', '..h....', '..h....', '..h....', '..h....', '..p....'],
    grip: [2, 10],
    rest: 0.7,
    arc: 1.7,
  },
  pick: {
    rows: ['.AAAAA.', 'A..h..A', '...h...', '...h...', '...h...', '...h...', '...h...', '...h...', '...h...', '...p...'],
    grip: [3, 7],
    rest: 0.8,
    arc: 1.9,
  },
  sickle: {
    rows: ['..SSS..', '.S...S.', '......S', '......S', '.....S.', '.hSSS..', '.h.....', '.h.....', '.p.....'],
    grip: [1, 7],
    rest: 0.4,
    arc: 1.3,
  },
  bow: {
    rows: ['w....', 'sw...', 's.w..', 's.w..', 's..w.', 's..w.', 's..g.', 's..g.', 's..g.', 's..w.', 's..w.', 's.w..', 's.w..', 'sw...', 'w....'],
    grip: [3, 7],
    rest: 0.1,
    arc: 0.25,
  },
  staff: {
    rows: ['.o.', 'oOo', '.o.', '.c.', '.p.', '.p.', '.p.', '.p.', '.p.', '.p.', '.p.', '.p.', '.p.', '.e.'],
    grip: [1, 10],
    rest: 0.25,
    arc: 0.9,
  },
};

function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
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
      return { A: head, e: '#f4f7fb', h: wood, p: '#4a3020' };
    }
    case 'pick':
      return { A: '#9aa3ad', h: wood, p: '#4a3020' };
    case 'sickle':
      return { S: steel, h: wood, p: '#4a3020' };
    case 'bow':
      return { w: mix(wood, tint, 0.45), g: '#3a2a1a', s: '#e8e4d8' };
    case 'staff':
      return { o: tint, O: mix(tint, '#ffffff', 0.6), c: '#c8a050', p: wood, e: '#4a3020' };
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
 * Where the grip is: in voxel-model units (origin at the bottom centre, as voxel.ts builds models: this needs a solid
 * bottom row) and in canvas pixels (fromMatrix adds a 1-pixel outline border).
 */
export function heldPivot(kind: HeldKind, flip = false) {
  const d = HELD_DEFS[kind];
  const w = Math.max(...d.rows.map((r) => r.length));
  const h = d.rows.length;
  const gx = flip ? w - 1 - d.grip[0] : d.grip[0];
  const gy = d.grip[1];
  return { pivX: (gx + 0.5 - w / 2) * PX, pivY: (h - gy - 0.5) * PX, gripX: gx + 1.5, gripY: gy + 1.5 };
}

/** The held item's sprite and grip; `flip` mirrors it (facing left). */
export function heldSprite(kind: HeldKind, tint: string, flip = false): Held {
  const d = HELD_DEFS[kind];
  const spr = fromMatrix(`held:${kind}:${tint}`, d.rows, palette(kind, tint), 'rgba(20,14,10,0.9)', flip);
  return { spr, ...heldPivot(kind, flip), rest: d.rest, arc: d.arc };
}

/** Counter-clockwise angle of a held item for a swing phase in [0, 1] (mirrored when facing left). */
export function heldAngle(h: Held, face: number, swing: number): number {
  return (face < 0 ? -1 : 1) * (h.rest - swing * h.arc);
}

/** The item shown for an equipped weapon base. */
export function weaponKind(baseId: string | undefined): HeldKind | undefined {
  if (!baseId) return undefined;
  if (baseId === 'axe') return 'axe';
  const w = BASE[baseId]?.weapon;
  return w === 'sword' || w === 'bow' || w === 'staff' ? w : undefined;
}

/** The tool shown while gathering with a skill (fishing draws its line instead). */
export function toolKind(skill: string, fallback: HeldKind | undefined): HeldKind | undefined {
  if (skill === 'fishing') return undefined;
  if (skill === 'logging') return 'axe';
  if (skill === 'mining') return 'pick';
  if (skill === 'herbalism') return 'sickle';
  return fallback;
}
