/**
 * The icon kit (docs/design/look2.md): an item's picture put together from a shape, a material, a mark and an accent,
 * so that a new item needs a line of text and not a drawing. A look is written
 *
 *     shape[:material][/mark][+accent][+accent][~#hex]      e.g. 'fang', 'bottle/flame', 'hide:scale+frost', 'sigil/eye~#ffd76e'
 *
 * and takes the item's own `color`; `~#hex` paints the mark in a second one. The shape only says which pixel belongs to
 * which part: light, volume, grain and the dark line round it are worked out here, the same way for every item.
 * Pictures are 16 pixels square and made once. No canvas, no page: see itemicon.ts for the page's side.
 */
import { ACCENTS, MARKS, type AccentName, type MarkName } from './marks';
import { edgeOf, luma, MATS, mix, ramp, rgb, type IconMat, type MatName, type Rgb } from './materials';
import { SHAPES, type IconShape, type ShapeName } from './shapes';

/** A picture is this many pixels wide and high. */
export const IC = 16;

export interface Look {
  shape: ShapeName;
  mat?: MatName;
  mark?: MarkName;
  accents: AccentName[];
  second?: string;
}

const LOOK = /^([a-z]+\d?)(?::([a-z]+))?(?:\/([a-z]+))?((?:\+[a-z]+)*)(?:~(#[0-9a-f]{6}))?$/;
/** Reads a look; undefined when it is not one (a word that is not in the kit). */
export function readLook(text: string): Look | undefined {
  const m = LOOK.exec(text);
  if (!m || !(m[1] in SHAPES) || (m[2] && !(m[2] in MATS)) || (m[3] && !(m[3] in MARKS))) return undefined;
  const accents = m[4].split('+').filter(Boolean) as AccentName[];
  if (accents.some((a) => !ACCENTS.includes(a))) return undefined;
  return { shape: m[1] as ShapeName, mat: m[2] as MatName | undefined, mark: m[3] as MarkName | undefined, accents, second: m[5] };
}

/** A fixed roll of 0 to 1 for a pixel: the same picture every time, in every place. */
const roll = (x: number, y: number, seed: number) => {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(seed + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const seedOf = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return h & 1023; };

const PARTS = 'abcdef';
/** The picture of a look in a colour: IC x IC colours, -1 for nothing. `seed` varies the grain of two alike. */
export function paintIcon(look: Look, color: string, seed = ''): Int32Array {
  const def: IconShape = SHAPES[look.shape], rows = def.rows, w = rows[0].length, h = rows.length;
  const ox = (IC - w) >> 1, oy = (IC - h) >> 1, n = IC * IC, sd = seedOf(seed || look.shape);
  // which part each pixel is of, and how far its light is pushed by the drawing itself
  const part = new Int8Array(n).fill(-1), push = new Float32Array(n);
  rows.forEach((row, y) => {
    for (let x = 0; x < w; x++) {
      const c = row[x], i = (y + oy) * IC + x + ox;
      if (c === '.') continue;
      const low = PARTS.indexOf(c), high = PARTS.toUpperCase().indexOf(c);
      part[i] = low >= 0 ? low : high >= 0 ? high : Number(c);
      push[i] = low >= 0 ? 0 : high >= 0 ? 1.1 : -1.7;
    }
  });
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= IC || y >= IC ? -1 : part[y * IC + x]);
  // each part: its material, its paints, and its room (for the fall of light across it)
  const mats: IconMat[] = [], paints: Rgb[][] = [], box: number[][] = [];
  for (let p = 0; p < PARTS.length; p++) {
    const m: IconMat = MATS[p === 0 ? (look.mat ?? def.mat) : (def.with?.[PARTS[p] as 'b'] ?? def.mat)];
    mats.push(m); paints.push(ramp(rgb(m.own ?? color), m.depth)); box.push([IC, IC, 0, 0]);
  }
  for (let i = 0; i < n; i++) if (part[i] >= 0) {
    const b = box[part[i]], x = i % IC, y = (i / IC) | 0;
    b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y);
  }
  const out = new Int32Array(n).fill(-1), step = new Int8Array(n);
  for (let y = 0; y < IC; y++) for (let x = 0; x < IC; x++) {
    const i = y * IC + x, p = part[i];
    if (p < 0) continue;
    const m = mats[p], b = box[p];
    let v = 3 + push[i] + (m.grain?.(x - ox, y - oy, roll(x, y, sd)) ?? 0);
    v -= ((x - b[0]) / Math.max(1, b[2] - b[0]) + (y - b[1]) / Math.max(1, b[3] - b[1]) - 1) * 0.9;
    if (!m.soft) v += (at(x, y - 1) !== p ? 0.7 : 0) + (at(x - 1, y) !== p ? 0.5 : 0) - (at(x, y + 1) !== p ? 0.9 : 0) - (at(x + 1, y) !== p ? 0.6 : 0);
    step[i] = Math.max(0, Math.min(m.shiny ? 5 : 4, Math.round(v)));
    out[i] = paints[p][step[i]];
  }
  if (look.mark) paintMark(out, part, look, def.mark ?? [w >> 1, h >> 1], ox, oy, paints[0]);
  for (const a of look.accents) ACCENT[a](out, part, sd, paints[0]);
  outline(out, part, look, mats, color);
  if (look.accents.includes('spark') || look.accents.includes('glow')) sparkle(out, rgb(look.second ?? color), sd);
  return out;
}

function paintMark(out: Int32Array, part: Int8Array, look: Look, [mx, my]: readonly [number, number], ox: number, oy: number, body: Rgb[]) {
  const dark = luma(body[3]) > 0.42, own = look.second ? ramp(rgb(look.second), 1.2) : undefined;
  const sign = own ? own[3] : dark ? body[0] : body[5], lit = own ? own[5] : dark ? body[1] : 0xffffff;
  MARKS[look.mark!].forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const px = x + mx + ox - 2, py = y + my + oy - 2, i = py * IC + px;
      if (row[x] === '.' || px < 0 || py < 0 || px >= IC || py >= IC || part[i] < 0) continue;
      out[i] = row[x] === '+' ? lit : sign;
    }
  });
}

type Paint = (out: Int32Array, part: Int8Array, sd: number, body: Rgb[]) => void;
/** Every pixel of the thing, with whether it is open to the sky and whether it is on its lower edge. */
function each(part: Int8Array, f: (i: number, x: number, y: number, top: boolean, foot: boolean) => void) {
  for (let y = 0; y < IC; y++) for (let x = 0; x < IC; x++) {
    const i = y * IC + x;
    if (part[i] >= 0) f(i, x, y, y === 0 || part[i - IC] < 0, y === IC - 1 || part[i + IC] < 0);
  }
}
const HOT = [0xffe9a0, 0xffa23c, 0xd8481e], ICE = [0xf4fdff, 0xbfe6f7, 0x86bfe0], MOSS = [0x9cc95a, 0x6a9a3c, 0x47702e], GOLD = [0xffe4a0, 0xdc9a3c, 0x9a6126], RED = [0xd8433c, 0x9c2028];
const crown = (tones: readonly number[], often: number): Paint => (out, part, sd) => each(part, (i, x, y, top) => {
  if (!top || roll(x, 3, sd) > often) return;
  out[i] = tones[0];
  if (part[i + IC] >= 0 && roll(x, 5, sd) < 0.7) out[i + IC] = tones[1];
  if (part[i + 2 * IC] >= 0 && roll(x, 7, sd) < 0.25) out[i + 2 * IC] = tones[2];
});
const ACCENT: Record<AccentName, Paint> = {
  /** Coals along its foot, a spark or two higher up. */
  ember: (out, part, sd) => each(part, (i, x, y, _top, foot) => {
    const r = roll(x, y, sd + 11);
    if (foot ? r < 0.75 : r < 0.07) out[i] = HOT[foot && r > 0.3 ? 1 : 0];
    if (foot && part[i - IC] >= 0 && r < 0.5) out[i - IC] = HOT[2];
  }),
  frost: crown(ICE, 0.85),
  moss: crown(MOSS, 0.7),
  /** Bound in gold along its edge, every other pixel in shadow. */
  gilt: (out, part) => each(part, (i, x, y) => {
    const open = x === 0 || x === IC - 1 || y === 0 || y === IC - 1 || part[i - 1] < 0 || part[i + 1] < 0 || part[i - IC] < 0 || part[i + IC] < 0;
    if (open) out[i] = GOLD[x + y < 13 ? 0 : x + y < 18 ? 1 : 2];
  }),
  glow: (out, part, _sd, body) => each(part, (i, x, y) => {
    if (part[i] === 0 && Math.hypot(x - 7.5, y - 7.5) < 2.4) out[i] = mix(body[5], 0xffffff, 0.5);
  }),
  spark: () => {},
  /** One crooked crack from the top to the middle. */
  crack: (out, part, sd, body) => {
    let x = 6 + Math.floor(roll(1, 1, sd) * 4);
    for (let y = 0, left = 7; y < IC && left; y++) {
      if (part[y * IC + x] < 0) continue;
      out[y * IC + x] = body[0];
      x += roll(x, y, sd) < 0.5 ? -1 : 1;
      left--;
    }
  },
  blood: (out, part, sd) => each(part, (i, x, y, top) => {
    if (!top || roll(x, 9, sd) > 0.6) return;
    for (let k = 0, long = 1 + Math.floor(roll(x, 13, sd) * 4); k < long && part[i + k * IC] >= 0; k++) out[i + k * IC] = RED[k ? 1 : 0];
  }),
  soot: (out, part, sd) => each(part, (i, x, y) => {
    if (y > 7 && roll(x, y, sd) < (y - 6) / 11) out[i] = mix(out[i], 0x17121a, 0.7);
  }),
};

/** The dark line round the thing, a little lighter where the light falls; with `glow`, light instead. */
function outline(out: Int32Array, part: Int8Array, look: Look, mats: readonly IconMat[], color: string) {
  const near = [IC, 1, -1, -IC], shining = look.accents.includes('glow') ? mix(rgb(color), 0xffffff, 0.25) : -1;
  for (let i = 0; i < out.length; i++) {
    if (part[i] >= 0) continue;
    const x = i % IC;
    for (const d of near) {
      const j = i + d;
      if (j < 0 || j >= out.length || (d === 1 && x === IC - 1) || (d === -1 && x === 0) || part[j] < 0) continue;
      out[i] = shining >= 0 ? shining : edgeOf(rgb(mats[part[j]].own ?? color));
      break;
    }
  }
}
/** Two small stars in the empty corners. */
function sparkle(out: Int32Array, c: Rgb, sd: number) {
  let left = 2;
  for (let k = 0; k < 40 && left; k++) {
    const x = 1 + Math.floor(roll(k, 1, sd) * (IC - 2)), y = 1 + Math.floor(roll(k, 2, sd) * (IC - 2)), i = y * IC + x;
    if ([i, i - 1, i + 1, i - IC, i + IC].some((j) => out[j] !== -1)) continue;
    out[i] = 0xffffff;
    for (const j of [i - 1, i + 1, i - IC, i + IC]) out[j] = mix(c, 0xffffff, 0.35);
    left--;
  }
}
