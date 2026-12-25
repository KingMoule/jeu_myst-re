import { describe, expect, it } from 'vitest';
import { fontCss, gameMarks, wanted } from '../scripts/lib/fontmarks';
import { byHand, solids, strokes } from '../scripts/lib/knife';
import { ACCENTED, buildFont, faces, parsePath, thicken, writeTtf, type Contour, type FontSource } from '../scripts/lib/ttf';
import { FONTS } from '../src/ui/font';
import css from '../src/ui/font/font.css?raw';

const SOURCES = import.meta.glob<string>(['../src/**/*.ts', '!../src/ui/font/**', '../server/**/*.ts', '../index.html'], { query: '?raw', import: 'default', eager: true });
const FILES = import.meta.glob<string>('../src/ui/font/*.ttf', { query: '?inline', import: 'default', eager: true });
const signed = (c: Contour) => c.reduce((s, p, i) => { const q = c[(i + 1) % c.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2;

/** The tables of a font file, read back by its own directory. */
function read(b: Uint8Array) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), t: Record<string, { at: number; len: number; sum: number }> = {}, n = v.getUint16(4);
  for (let i = 0; i < n; i++) { const p = 12 + i * 16; t[String.fromCharCode(...b.slice(p, p + 4))] = { sum: v.getUint32(p + 4), at: v.getUint32(p + 8), len: v.getUint32(p + 12) }; }
  const total = (from: number, len: number, skip = -1) => { let s = 0; for (let i = from; i < from + len; i += 4) if (i !== skip) s = (s + ((((b[i] ?? 0) << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0)) >>> 0)) >>> 0; return s; };
  return { v, t, total };
}
/** The glyph a character leads to, by the file's own character map (format 4). */
function glyphOf({ v, t }: ReturnType<typeof read>, code: number): number {
  const at = t.cmap.at + v.getUint32(t.cmap.at + 8), n = v.getUint16(at + 6);
  for (let i = 0; i < n; i += 2) if (code <= v.getUint16(at + 14 + i)) return code >= v.getUint16(at + 16 + n + i) ? (code + v.getUint16(at + 16 + n * 2 + i)) & 0xffff : 0;
  return 0;
}

describe('the drawing of a letter', () => {
  it('cuts a stroke by its direction: wide going up, thin going across, solid clockwise', () => {
    const wide = (c: Contour) => Math.max(...c.map((p) => p.x)) - Math.min(...c.map((p) => p.x)), tall = (c: Contour) => Math.max(...c.map((p) => p.y)) - Math.min(...c.map((p) => p.y));
    const [up] = strokes('0 0 0 10', 2, 1, 10), [flat] = strokes('0 0 10 0', 2, 1, 10);
    expect([wide(up), tall(flat)].map(Math.round)).toEqual([20, 10]);
    expect(signed(up)).toBeLessThan(0);
    expect(strokes('0 0 0 10 10 10 10 0 z', 2, 1, 10).map((c) => Math.sign(signed(c)))).toEqual([-1, 1]);
  });
  it('takes the holes out of a block, and leans it the same way every time', () => {
    const o = [[0, 0, 0, 14, 10, 14, 10, 0], [3, 3, 3, 11, 7, 11, 7, 3]];
    expect(solids(o, 1).map(signed)).toEqual([-140, 32]);
    expect(solids(o, 1, true).map(signed)).toEqual([-140, -32]);
    expect(byHand('O', o)).toEqual(byHand('O', o));
    expect(byHand('O', o)).not.toEqual(byHand('D', o));
  });
  it('takes a path in either direction, a contour inside another as a hole', () => {
    const square = (a: number, b: number) => `M${a} ${a}H${b}V${b}H${a}Z`, back = (a: number, b: number) => `M${a} ${a}V${b}H${b}V${a}Z`;
    for (const inner of [square(2, 8), back(2, 8)]) expect(parsePath(`${square(0, 10)} ${inner} ${square(4, 6)}`).map(signed)).toEqual([-100, 36, -4]);
    expect(parsePath('M0 0L10 0Q10 10 0 10Z')[0].map((p) => p.on)).toContain(false);
    expect(() => parsePath('M0 0C1 1 2 2 3 3Z')).toThrow('unknown command');
  });
});

/** How many sides of an outline cross another side of it. */
/**
 * How many points of a letter lie in a part turned inside out: a fold, which prints as a hole or a nick. (A letter cut in one
 * stroke passes over itself, a 4 or an 8, and is solid there: that is no fault.)
 */
function folds(cs: Contour[], step = 7): number {
  const all = cs.flat(), [x0, x1, y0, y1] = [Math.min(...all.map((p) => p.x)), Math.max(...all.map((p) => p.x)), Math.min(...all.map((p) => p.y)), Math.max(...all.map((p) => p.y))]; let n = 0;
  for (let y = y0 + 0.5; y < y1; y += step) {
    const cuts = cs.flatMap((c) => c.flatMap((p, i) => { const q = c[(i + 1) % c.length]; return p.y > y === q.y > y ? [] : [{ x: p.x + ((y - p.y) * (q.x - p.x)) / (q.y - p.y), d: q.y > p.y ? 1 : -1 }]; }));
    for (let x = x0 + 0.5; x < x1; x += step) if (cuts.reduce((w, k) => (k.x > x ? w + k.d : w), 0) > 0) n++;
  }
  return n;
}

describe('what a font gets without drawing it', () => {
  const box = (x: number, y: number, w: number, h: number) => `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
  const tiny: FontSource = {
    file: 'tiny', family: 'Tiny', weight: 400, em: 1000, ascent: 800, descent: 200, lineGap: 0, capHeight: 700, xHeight: 500, space: 200, side: [20, 20],
    glyphs: { E: box(0, 0, 300, 700), e: box(0, 0, 300, 500), i: `${box(0, 0, 60, 500)} ${box(0, 600, 60, 80)}`, '?': `${box(0, 0, 60, 60)} ${box(0, 100, 60, 600)}`, '‹': box(0, 100, 100, 200) },
    marks: { '´': box(0, 560, 100, 80), '¨': box(0, 560, 200, 80) }, kern: { Ee: -30 }, heavy: { glyphs: { E: box(0, 0, 360, 700) }, marks: { '´': box(0, 560, 140, 80) } },
  };
  const f = buildFont(tiny), g = (c: string, font = f) => font.glyphs.find((o) => o.char === c.codePointAt(0))!, xs = (c: Contour) => [Math.min(...c.map((p) => p.x)), Math.max(...c.map((p) => p.x))], ys = (c: Contour) => [Math.min(...c.map((p) => p.y)), Math.max(...c.map((p) => p.y))];
  it('sets the mark on the middle of a letter, higher on a capital, and makes room on a narrow one', () => {
    expect([xs(g('é').contours[1]), ys(g('é').contours[1]), g('é').advance]).toEqual([[120, 220], [560, 640], 340]);
    expect(ys(g('É').contours[1])).toEqual([760, 840]);
    expect([g('ï').contours.length, ys(g('ï').contours[0]), xs(g('ï').contours[1]), g('ï').advance]).toEqual([2, [0, 500], [10, 210], 220]); // no dot under the two
    expect(g('à')).toBeUndefined();
  });
  it('turns the question mark round, doubles the quote, and keeps the distances of the base', () => {
    expect(g('¿').contours.map(ys)).toEqual([[440, 500], [-200, 400]]);
    expect(g('«').contours).toHaveLength(2);
    expect(f.kern).toHaveLength(1 + 2 + 2 * 3); // E É Ë by e é ë
  });
  it('takes the bold drawings where there are some, accents too, and the plain ones for the rest', () => {
    const b = buildFont(tiny, true);
    expect([b.file, b.weight, xs(g('E', b).contours[0]), xs(g('É', b).contours[1]), xs(g('‹', b).contours[0])]).toEqual(['tiny-bold', 700, [20, 380], [130, 270], [20, 120]]);
    expect(thicken(parsePath(`${box(0, 0, 100, 100)} ${box(30, 30, 40, 40)}`), 10, 5).map(signed)).toEqual([-120 * 110, 20 * 30]);
  });
});

describe.each(faces(FONTS).map((f) => [f.file, f] as const))('%s', (_, font) => {
  const ttf = writeTtf(font), file = read(ttf);
  it('is a sound TrueType file', () => {
    const { v, t, total } = file, n = font.glyphs.length;
    expect(Object.keys(t).filter((k) => k !== 'kern')).toEqual(['OS/2', 'cmap', 'gasp', 'glyf', 'head', 'hhea', 'hmtx', 'loca', 'maxp', 'name', 'post']);
    for (const [k, { at, len, sum }] of Object.entries(t)) { expect(at % 4, k).toBe(0); expect(at + len, k).toBeLessThanOrEqual(ttf.length); expect(total(at, len, k === 'head' ? at + 8 : -1), k).toBe(sum); }
    expect(total(0, ttf.length)).toBe(0xb1b0afba);
    expect({ os2: t['OS/2'].len, head: t.head.len, hhea: t.hhea.len, maxp: t.maxp.len, post: t.post.len, hmtx: t.hmtx.len, loca: t.loca.len }).toEqual({ os2: 96, head: 54, hhea: 36, maxp: 32, post: 32, hmtx: n * 4, loca: n * 4 + 4 });
    expect(v.getUint32(t.loca.at + n * 4)).toBe(t.glyf.len);
    expect(v.getUint16(t.maxp.at + 4)).toBe(n);
  });
  it('draws every character that the game prints', () => {
    const marks = gameMarks(Object.values(SOURCES)), glyphs = new Map(font.glyphs.map((g, i) => [i, g]));
    expect(marks).toContain('·');
    expect(wanted(marks).filter((c) => !glyphs.get(glyphOf(file, c.codePointAt(0)!))?.contours.length)).toEqual([]);
    expect(glyphOf(file, 0x20)).toBeGreaterThan(0);
    expect(glyphOf(file, 0x4e00)).toBe(0);
  });
  it('has the accents players type, each made of its letter and a mark', () => {
    expect([...ACCENTED].filter((c) => font.glyphs.find((g) => g.char === c.codePointAt(0))?.parts?.length !== 2)).toEqual([]);
  });
  it('has no letter with a part turned inside out', () => {
    expect(folds([[[0, 0], [0, 90], [90, 0], [90, 90]].map(([x, y]) => ({ x, y, on: true }))])).toBeGreaterThan(9);
    expect(font.glyphs.filter((g) => !g.parts && g.contours.length && folds(g.contours) > 0).map((g) => String.fromCodePoint(Math.max(63, g.char)))).toEqual([]);
  });
  it('gives every figure the same width, in both weights; only the 1 of the big letters stands narrow', () => {
    const width = (c: string) => file.v.getUint16(file.t.hmtx.at + glyphOf(file, c.charCodeAt(0)) * 4), line = font.src.file === 'line';
    expect([...new Set([...'023456789'].map(width)), width('1')]).toEqual(line ? [504, 504] : [510, 370]);
    expect(font.kern.length).toBeGreaterThan(20);
  });
  it('is written, up to date and light (npx vite-node scripts/font.ts)', () => {
    const kept = Object.entries(FILES).find(([k]) => k.endsWith(`/${font.file}.ttf`))?.[1] ?? '', bytes = Uint8Array.from(atob(kept.slice(kept.indexOf(',') + 1)), (c) => c.charCodeAt(0));
    expect(bytes.length).toBe(ttf.length);
    expect(bytes.every((b, i) => b === ttf[i])).toBe(true);
    expect(css.replace(/\r/g, '')).toBe(fontCss(FONTS));
    expect(ttf.length).toBeLessThan(24_000);
  });
});
