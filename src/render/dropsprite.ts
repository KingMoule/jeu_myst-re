/**
 * A drop's own picture (docs/design/look2.md, L5): the icon kit's drawing of the thing that lies there, as a sprite, so
 * that a log, an ore, a fang and a sword are told apart from the ground. One picture (and so one 3D model) for each
 * material, each base in each tier and each named piece, painted the first time such a thing drops: never more than
 * MATERIALS.length + (BASES.length + NAMED.length) * 5, however many lie about.
 */
import { BASE, MAT, type InvEntry } from '../data/items';
import { GEAR_TINT } from './icons/gearshapes';
import { IC, paintIcon, readLook } from './icons/kit';
import { lookOf, type Drawable } from './icons/looks';
import { luma, mix } from './icons/materials';
import { namedPiece, type Named } from './icons/namedlooks';
import { SHAPES } from './icons/shapes';
import { fromMatrix } from './sprites';

/** On the ground, a drop's pixel is this much of a world sprite's. */
export const DROP_SCALE = 0.62;
/** A thing darker than this is lost on dark ground: its upper edge and its sides are lit (in 3D too, which drops the line round it). */
const DIM = 0.42, LIT = 0xe8dcc0;

/**
 * The icon as a sprite's rows, cut to what is painted. Outside the thing's own shape only the line round it is kept, at
 * alpha 230, so that the 3D view leaves it out of the model; the icon's loose stars would hang in the air there.
 */
export function dropMatrix(d: Drawable, color: string): { rows: string[]; pal: Record<string, string> } | undefined {
  const text = lookOf(d), look = text ? readLook(text) : undefined;
  if (!look) return undefined;
  const px = paintIcon(look, color, d.id), shape = SHAPES[look.shape].rows;
  const ox = (IC - shape[0].length) >> 1, oy = (IC - shape.length) >> 1;
  const body = (x: number, y: number) => (shape[y - oy]?.[x - ox] ?? '.') !== '.';
  let light = 0, size = 0;
  for (let i = 0; i < px.length; i++) if (px[i] >= 0 && body(i % IC, (i / IC) | 0)) ((light += luma(px[i])), size++);
  const dim = light < DIM * size;
  const kept: [x: number, y: number, css: string][] = [];
  let x0 = IC, y0 = IC, x1 = 0, y1 = 0;
  for (let y = 0; y < IC; y++)
    for (let x = 0; x < IC; x++) {
      let c = px[y * IC + x];
      if (c < 0) continue;
      const own = body(x, y);
      if (!own && !(body(x - 1, y) || body(x + 1, y) || body(x, y - 1) || body(x, y + 1))) continue;
      const rim = own && dim ? (!body(x, y - 1) ? 0.55 : !body(x - 1, y) || !body(x + 1, y) ? 0.35 : 0) : 0;
      if (rim) c = mix(c, LIT, rim);
      kept.push([x, y, `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${own ? 1 : 0.9})`]);
      ((x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (x1 = Math.max(x1, x)), (y1 = Math.max(y1, y)));
    }
  const grid = Array.from({ length: y1 - y0 + 1 }, () => new Array<string>(x1 - x0 + 1).fill('.'));
  // one letter a colour, from a range that holds no '.'
  const letters = new Map<string, string>(), pal: Record<string, string> = {};
  for (const [x, y, css] of kept) {
    let l = letters.get(css);
    if (!l) (letters.set(css, (l = String.fromCharCode(0x100 + letters.size))), (pal[l] = css));
    grid[y - y0][x - x0] = l;
  }
  return { rows: grid.map((r) => r.join('')), pal };
}

const paint = (key: string, d: Drawable, color: string): HTMLCanvasElement | null => {
  const m = dropMatrix(d, color);
  return m ? fromMatrix(key, m.rows, m.pal, '') : null;
};

// asked for every frame: kept here so that a lookup builds no key
const mats = new Map<string, HTMLCanvasElement | null>();
const gear = new Map<string | Named, (HTMLCanvasElement | null)[]>();

/** The picture of what lies there; null when it has no look (the caller's bag stands in). */
export function dropSprite(entry: InvEntry | null): HTMLCanvasElement | null {
  if (!entry) return null;
  if (entry.kind === 'mat') {
    let c = mats.get(entry.id);
    if (c === undefined) mats.set(entry.id, (c = paint(`drop:${entry.id}`, MAT[entry.id], MAT[entry.id].color)));
    return c;
  }
  const { base, tier, name } = entry.item, n = Math.max(0, Math.min(4, tier)), own = namedPiece(base, name);
  let per = gear.get(own ?? base);
  if (!per) gear.set(own ?? base, (per = []));
  let c = per[n];
  if (c === undefined) {
    // the same colour and grain as the piece's icon in the bag (ui/maticon.ts gearIcon)
    const b = BASE[base], id = `${own?.id ?? base}-${n}`;
    c = per[n] = paint(`drop:${id}`, { id, icon: b.icon, look: own?.look ?? lookOf(b) }, GEAR_TINT[b.leather ? 'leather' : b.wood ? 'wood' : 'metal'][n]);
  }
  return c;
}
