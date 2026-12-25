/**
 * The interface's own signs (ui/kit/signs.ts) in the words the canvas writes: floaters, name tags, plates, bubbles. The
 * game's lines keep their emoji; here each one that has a sign is drawn as its 16 pixel picture, once or twice its size
 * by the font's, and everything else as fillText would.
 *   signWidth(ctx, text)              how wide it comes out in the context's font
 *   fillSigned(ctx, text, x, y)       fillText, for `textAlign` 'center'
 *   strokeSigned(ctx, text, x, y)     strokeText, the outline under it (a sign has its own dark edge)
 *   drawSign(ctx, emoji, x, y, size)  one sign, centred on a point
 */
import { SIGNED, signOf } from '../ui/kit/signs';
import { gearPixels, matPixels, signPixels } from '../ui/maticon';

const SIDE = 16;
const EMOJI = new RegExp(`([${SIGNED}])\\uFE0F?`, 'u');
const EACH = new RegExp(`([${SIGNED}])\\uFE0F?`, 'gu');

/** A text in its parts: words as they are, and the key of a picture (`pictureOf`). */
export type Part = string | { sign: string };
/** The parts of a text that holds a sign, else null (nearly every text). */
export function signParts(text: string): Part[] | null {
  if (!EMOJI.test(text)) return null;
  const out: Part[] = [];
  let at = 0;
  for (const m of text.matchAll(EACH)) {
    const s = signOf(m[1], text);
    if (!s) continue;
    if (m.index > at) out.push(text.slice(at, m.index));
    out.push({ sign: 'mat' in s ? `m:${s.mat}` : 'look' in s ? `s:${s.id}:${s.look}` : `g:${s.base}` });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}

/** The pixels behind a part's key. */
export function signArt(key: string): Int32Array | undefined {
  const [kind, id, ...look] = key.split(':');
  return kind === 'm' ? matPixels(id) : kind === 's' ? signPixels(id, look.join(':')) : gearPixels(id);
}

const pictures = new Map<string, HTMLCanvasElement | null>();
function pictureOf(key: string): HTMLCanvasElement | null {
  let c = pictures.get(key);
  if (c !== undefined) return c;
  const px = signArt(key);
  c = null;
  if (px) {
    c = document.createElement('canvas');
    c.width = c.height = SIDE;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(SIDE, SIDE);
    px.forEach((v, i) => {
      if (v < 0) return;
      img.data[i * 4] = v >> 16;
      img.data[i * 4 + 1] = (v >> 8) & 255;
      img.data[i * 4 + 2] = v & 255;
      img.data[i * 4 + 3] = 255;
    });
    ctx.putImageData(img, 0, 0);
  }
  pictures.set(key, c);
  return c;
}

const cut = new Map<string, Part[] | null>();
/** `signParts`, kept: a plate or a bubble asks every frame. */
function partsOf(text: string): Part[] | null {
  let p = cut.get(text);
  if (p === undefined) {
    if (cut.size > 500) cut.clear();
    cut.set(text, (p = signParts(text)));
  }
  return p;
}
const sizeIn = (ctx: CanvasRenderingContext2D) => signSize(+(/([\d.]+)px/.exec(ctx.font)?.[1] ?? 12));
/** The air between a sign and the words beside it (a space of theirs comes on top). */
const AIR = 2;
/** The side of a sign beside words of `px`: whole steps, so that its pixels stay square. */
export const signSize = (px: number) => SIDE * Math.max(1, Math.round(px / 17));

export function signWidth(ctx: CanvasRenderingContext2D, text: string): number {
  const parts = partsOf(text);
  if (!parts) return ctx.measureText(text).width;
  const side = sizeIn(ctx);
  let w = (parts.length - 1) * AIR;
  for (const p of parts) w += typeof p === 'string' ? ctx.measureText(p).width : side;
  return w;
}

function write(ctx: CanvasRenderingContext2D, parts: Part[], x: number, y: number, outline: boolean) {
  const side = sizeIn(ctx), align = ctx.textAlign;
  let at = x - ((parts.length - 1) * AIR) / 2;
  for (const p of parts) at -= (typeof p === 'string' ? ctx.measureText(p).width : side) / 2;
  ctx.textAlign = 'left';
  for (const p of parts) {
    if (typeof p === 'string') {
      if (outline) ctx.strokeText(p, at, y);
      else ctx.fillText(p, at, y);
      at += ctx.measureText(p).width + AIR;
    } else {
      if (!outline) blit(ctx, p.sign, Math.round(at), Math.round(y - side * 0.84), side);
      at += side + AIR;
    }
  }
  ctx.textAlign = align;
}
function blit(ctx: CanvasRenderingContext2D, key: string, x: number, y: number, side: number) {
  const pic = pictureOf(key);
  if (!pic) return;
  const smooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(pic, x, y, side, side);
  ctx.imageSmoothingEnabled = smooth;
}
export function fillSigned(ctx: CanvasRenderingContext2D, text: string, x: number, y: number) {
  const parts = partsOf(text);
  if (parts) write(ctx, parts, x, y, false);
  else ctx.fillText(text, x, y);
}
export function strokeSigned(ctx: CanvasRenderingContext2D, text: string, x: number, y: number) {
  const parts = partsOf(text);
  if (parts) write(ctx, parts, x, y, true);
  else ctx.strokeText(text, x, y);
}
/** One emoji's sign centred on (x, y), about `size` px wide. */
export function drawSign(ctx: CanvasRenderingContext2D, emoji: string, x: number, y: number, size: number) {
  const part = partsOf(emoji)?.[0];
  if (!part || typeof part === 'string') return void ctx.fillText(emoji, x, y + size * 0.36);
  const side = SIDE * Math.max(1, Math.round(size / SIDE));
  blit(ctx, part.sign, Math.round(x - side / 2), Math.round(y - side / 2), side);
}
