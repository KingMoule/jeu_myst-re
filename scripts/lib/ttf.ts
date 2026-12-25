/**
 * Our own typefaces: glyphs written as text in `src/ui/font/*.ts` become a TrueType font. Pure (no file, no DOM), so the
 * tests can use it; `scripts/font.ts` writes the files and the proof.
 *
 * A glyph is a list of contours on the font's grid, y up: a path (`M L H V Q Z`), or contours that a helper made (`knife.ts`). In a path the
 * direction does not matter: a contour wholly inside another is a hole (inside a hole, solid again), and contours that only overlap are both solid.
 *
 * What a font gets without drawing it (a drawing of its own always wins): the accented letters from six `marks`, Œ œ Æ æ from two
 * letters pushed together, « » from ‹ ›, ¿ ¡ from ? ! turned round.
 */
export type Pt = { x: number; y: number; on: boolean };
/** Solid runs clockwise, a hole the other way. */
export type Contour = Pt[];
/** A path or contours, or [either, left room, right room]. The ink is placed by its own left edge: draw it anywhere. */
export type Drawing = string | Contour[];
export type PathGlyph = Drawing | [Drawing, number, number];

export interface FontSource {
  /** File name without extension, and the CSS family. */
  file: string; family: string;
  /** 100 to 900. */
  weight: number;
  /** Units of one em. Everything below is in them. */
  em: number;
  /** Above and below the baseline, and the extra gap between lines. */
  ascent: number; descent: number; lineGap: number;
  capHeight: number; xHeight: number;
  /** Advance of the space. */
  space: number;
  /** Bare room left and right of every glyph (a glyph may have its own). */
  side: [number, number];
  /** Room between pairs: 'AV' or, for every left with every right, 'ATV vwy' (a space between the two lists). Negative = closer. */
  kern?: Record<string, number>;
  /** Characters drawn by the glyph of another: { '−': '–' }. */
  same?: Record<string, string>;
  /** The whole width of these figures, drawn in its middle, in every weight. The rest take the width of the widest: columns line up. */
  figures?: Record<string, number>;
  glyphs: Record<string, PathGlyph>;
  /** The accents by their plain name: ` ´ ^ ~ ¨ ¸ , drawn where they stand on a small letter. */
  marks?: Record<string, PathGlyph>;
  /** How much higher an accent stands on a capital (default: by as much as the capital is taller). */
  lift?: number;
  /** Moves the accents of a letter off the middle of its ink: { A: 10 }. */
  anchor?: Record<string, number>;
  /** How much the two letters of Œ œ Æ æ share. */
  join?: Record<string, number>;
  /** The bold face, `<file>-bold`, weight 700: what it draws of its own. The rest stays as it is. */
  heavy?: { glyphs: Record<string, PathGlyph>; marks?: Record<string, PathGlyph> };
}

export function parsePath(d: string): Contour[] {
  const out: Contour[] = []; let cur: Contour = [], x = 0, y = 0;
  const end = () => { const a = cur[0], b = cur[cur.length - 1]; if (cur.length > 1 && b.on && a.x === b.x && a.y === b.y) cur.pop(); if (cur.length > 2) out.push(cur); cur = []; };
  for (const [, c, args] of d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    const n = (args.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number), to = (on: boolean) => { if (n.length === 0) throw new Error(`path '${d}': numbers missing`); cur.push({ x, y, on }); };
    if (c === 'Z') end();
    else if (c === 'M' || c === 'L') { if (c === 'M') end(); if (!n.length || n.length % 2) throw new Error(`path '${d}': ${c} wants pairs`); for (let i = 0; i < n.length; i += 2) { [x, y] = [n[i], n[i + 1]]; to(true); } }
    else if (c === 'H') for (const v of n) { x = v; to(true); }
    else if (c === 'V') for (const v of n) { y = v; to(true); }
    else if (c === 'Q') { if (!n.length || n.length % 4) throw new Error(`path '${d}': Q wants fours`); for (let i = 0; i < n.length; i += 4) { [x, y] = [n[i], n[i + 1]]; to(false); [x, y] = [n[i + 2], n[i + 3]]; to(true); } }
    else throw new Error(`path '${d}': unknown command ${c}`);
  }
  end();
  return orient(out);
}

const area = (c: Contour) => c.reduce((s, p, i) => { const q = c[(i + 1) % c.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2; // y up: positive = counter-clockwise
const inside = (p: Pt, c: Contour) => { let r = false; for (let i = 0, j = c.length - 1; i < c.length; j = i++) { const a = c[i], b = c[j]; if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) r = !r; } return r; };
/** Solid clockwise, hole counter-clockwise, by how many other contours hold it whole. */
function orient(cs: Contour[]): Contour[] {
  return cs.map((c) => { const depth = cs.filter((o) => o !== c && Math.abs(area(o)) > Math.abs(area(c)) && c.every((p) => inside(p, o))).length; return area(c) > 0 === (depth % 2 === 1) ? c : [...c].reverse(); });
}

/** `parts`: made of other glyphs (index, x, y); `contours` then holds the whole all the same. */
export interface BuiltGlyph { char: number; contours: Contour[]; advance: number; parts?: [number, number, number][] }
export interface BuiltFont { src: FontSource; file: string; weight: number; upm: number; glyphs: BuiltGlyph[]; kern: [number, number, number][] }

/** The letters composed from a base and a mark: add one here and every font has it. */
export const ACCENTED = 'ÀÂÄÇÉÈÊËÎÏÔÖÙÛÜÑàâäçéèêëîïôöùûüñ';
const MARK: Record<string, string> = { '`': '\u0300', '´': '\u0301', '^': '\u0302', '~': '\u0303', '¨': '\u0308', '¸': '\u0327' };
const JOINED: Record<string, [string, string]> = { Œ: ['O', 'E'], œ: ['o', 'e'], Æ: ['A', 'E'], æ: ['a', 'e'] };

const bounds = (cs: Contour[]) => { const p = cs.flat(); return p.length ? { x0: Math.min(...p.map((q) => q.x)), y0: Math.min(...p.map((q) => q.y)), x1: Math.max(...p.map((q) => q.x)), y1: Math.max(...p.map((q) => q.y)) } : { x0: 0, y0: 0, x1: 0, y1: 0 }; };
const DIGITS = '0123456789';

const move = (cs: Contour[], dx: number, dy: number): Contour[] => cs.map((c) => c.map((p) => ({ x: p.x + dx, y: p.y + dy, on: p.on })));

/** Every edge moved away from the ink by dx and dy, corners kept sharp up to twice that. Needs oriented contours: the ink on the right. */
export function thicken(cs: Contour[], dx: number, dy: number): Contour[] {
  const k = dx / dy; // worked out where both are dx
  return cs.map((raw) => {
    const c = raw.map((p) => ({ ...p, y: p.y * k })).filter((p, i, a) => { const q = a[(i + 1) % a.length]; return p.x !== q.x || p.y !== q.y; }), out: Contour = [];
    const n = c.map((p, i) => { const q = c[(i + 1) % c.length], l = Math.hypot(q.x - p.x, q.y - p.y); return [-(q.y - p.y) / l, (q.x - p.x) / l]; });
    c.forEach((p, i) => {
      const [a, b] = [n[(i + c.length - 1) % c.length], n[i]], t = 1 + a[0] * b[0] + a[1] * b[1], put = (x: number, y: number) => out.push({ x: p.x + x * dx, y: (p.y + y * dx) / k, on: p.on });
      if (t >= 0.5) put((a[0] + b[0]) / t, (a[1] + b[1]) / t);
      else if (a[0] * b[1] - a[1] * b[0] < 0 && p.on) { put(a[0] - a[1] * -0.6, a[1] + a[0] * -0.6); put(b[0] + b[1] * -0.6, b[1] - b[0] * -0.6); } // a spike: cut across
      else put((a[0] + b[0]) * 2, (a[1] + b[1]) * 2);
    });
    return out;
  });
}

/** Glyph 0 is the box shown for a missing character; then the space, the no-break space and the drawn ones by code. */
export function buildFont(src: FontSource, bold = false): BuiltFont {
  type Ink = { contours: Contour[]; w: number; side: [number, number] };
  const upm = src.em, all = new Map<string, Ink>(), heavy = bold ? src.heavy : undefined;
  if (upm < 16 || upm > 16384) throw new Error(`${src.file}: ${upm} units an em`);
  if (bold && !heavy) throw new Error(`${src.file}: no heavy face`);
  /** A drawing, its ink from x = 0, its height where it was drawn. */
  const ink = (g: PathGlyph): Ink => {
    const [d, l, r] = Array.isArray(g) && typeof g[1] === 'number' ? (g as [Drawing, number, number]) : ([g, ...src.side] as [Drawing, number, number]), cs = typeof d === 'string' ? parsePath(d) : d, b = bounds(cs);
    return { contours: move(cs, -b.x0, 0), w: b.x1 - b.x0, side: [l, r] };
  };
  for (const [ch, g] of Object.entries({ ...src.glyphs, ...heavy?.glyphs })) {
    if ([...ch].length !== 1 || ch.codePointAt(0)! > 0xffff) throw new Error(`${src.file}: '${ch}' is not one character of the basic plane`);
    all.set(ch, ink(g));
  }
  for (const [ch, of] of Object.entries(src.same ?? {})) { const g = all.get(of); if (!g) throw new Error(`${src.file}: '${ch}' is to look like '${of}', which is not drawn`); if (!all.has(ch)) all.set(ch, g); }
  const derive = (ch: string, from: string, f: (g: Ink) => Ink) => { const g = all.get(from); if (g && !all.has(ch)) all.set(ch, f(g)); };
  for (const [ch, of] of [['¿', '?'], ['¡', '!']]) derive(ch, of, (g) => ({ ...g, contours: g.contours.map((c) => c.map((p) => ({ x: g.w - p.x, y: src.xHeight - p.y, on: p.on }))), side: [g.side[1], g.side[0]] }));
  const dot = (c: Contour) => c.every((p) => p.y >= src.xHeight);
  derive('ı', 'i', (g) => { const cs = g.contours.filter((c) => !dot(c)), b = bounds(cs); return { contours: move(cs, -b.x0, 0), w: b.x1 - b.x0, side: g.side }; });
  // figures all take the width of the widest, or the one the font sets, drawn in its middle: columns of numbers line up
  const adv = (g: { w: number; side: [number, number] }) => Math.round(g.w + g.side[0] + g.side[1]), wide = Math.max(0, ...[...DIGITS].map((d) => (all.has(d) ? adv(all.get(d)!) : 0)));
  const s = Math.max(1, Math.round(upm / 16)), H = src.capHeight, W = Math.round(H * 0.6);
  const box = (x0: number, y0: number, x1: number, y1: number): Contour => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
  const round = (cs: Contour[]) => cs.map((c) => c.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y), on: p.on })).filter((p, i, a) => { const q = a[(i + 1) % a.length]; return p.x !== q.x || p.y !== q.y; })), made = new Map<string, BuiltGlyph>();
  for (const [ch, g] of all) {
    const advance = DIGITS.includes(ch) ? (src.figures?.[ch] ?? wide) : adv(g);
    made.set(ch, { char: ch.codePointAt(0)!, contours: round(move(g.contours, DIGITS.includes(ch) ? (advance - g.w) / 2 : g.side[0], 0)), advance });
  }
  // the marks: glyphs that take no room, left of where the pen stands, so that a letter typed in two characters reads as well
  for (const [m, g] of Object.entries({ ...src.marks, ...heavy?.marks })) {
    if (!MARK[m]) throw new Error(`${src.file}: '${m}' is no mark of ${Object.keys(MARK).join(' ')}`);
    const k = ink(g);
    made.set(MARK[m], { char: MARK[m].codePointAt(0)!, contours: round(move(k.contours, -k.w, 0)), advance: 0 });
  }
  const parts = new Map<BuiltGlyph, [string, number, number][]>();
  const compose = (ch: string, advance: number, of: [string, number, number][]) => { const g: BuiltGlyph = { char: ch.codePointAt(0)!, advance, contours: of.flatMap(([c, x, y]) => move(made.get(c)!.contours, x, y)) }; made.set(ch, g); parts.set(g, of); };
  const room = src.side.map((v) => Math.ceil(v / 2));
  for (const ch of ACCENTED) {
    const [letter, m] = ch.normalize('NFD'), base = letter === 'i' && m !== '\u0327' ? 'ı' : letter, g = made.get(base), mark = made.get(m);
    if (made.has(ch) || !g || !mark) continue;
    const b = bounds(g.contours), k = bounds(mark.contours), w = k.x1 - k.x0, at = Math.floor((b.x0 + b.x1 - w) / 2) + (src.anchor?.[letter] ?? 0);
    const push = Math.max(0, room[0] - at), y = letter !== letter.toLowerCase() && m !== '\u0327' ? src.lift ?? src.capHeight - src.xHeight : 0; // a mark wider than its letter makes it room
    compose(ch, Math.max(g.advance + push, at + push + w + room[1]), [[base, push, 0], [m, at + push - k.x0, y]]);
  }
  for (const [ch, [l, r]] of Object.entries(JOINED)) {
    const a = made.get(l), b = made.get(r);
    if (made.has(ch) || !a || !b) continue;
    const x = bounds(a.contours).x1 - bounds(b.contours).x0 - Math.round(src.join?.[ch] ?? src.capHeight * 0.18);
    compose(ch, x + b.advance, [[l, 0, 0], [r, x, 0]]);
  }
  for (const [ch, of] of [['«', '‹'], ['»', '›']]) {
    const g = made.get(of);
    if (made.has(ch) || !g) continue;
    const b = bounds(g.contours), x = Math.round((b.x1 - b.x0) * 0.75);
    compose(ch, g.advance + x, [[of, 0, 0], [of, x, 0]]);
  }
  const glyphs: BuiltGlyph[] = [{ char: -1, contours: [box(s, 0, s + W, H), box(s * 2, s, W, H - s).reverse()], advance: W + s * 2 }], id = new Map<string, number>(), add = (n: string, g: BuiltGlyph) => { id.set(n, glyphs.length); glyphs.push(g); };
  for (const c of [0x20, 0xa0]) add(String.fromCharCode(c), { char: c, contours: [], advance: src.space });
  for (const [n, g] of [...made].sort(([, a], [, b]) => a.char - b.char)) add(n, g);
  for (const [g, of] of parts) g.parts = of.map(([n, x, y]) => [id.get(n)!, x, y]);
  // an accented letter keeps the distances of its base
  const kern = new Map<number, number>(), kin = (c: string) => [c, ...[...ACCENTED].filter((a) => a.normalize('NFD')[0] === c)];
  for (const [k, v] of Object.entries(src.kern ?? {})) {
    const [l, r] = k.includes(' ') ? k.split(' ').map((p) => [...p]) : [[[...k][0]], [[...k][1]]];
    for (const a of l.flatMap(kin)) for (const b of r.flatMap(kin)) { const i = id.get(a), j = id.get(b); if (i && j) kern.set(i * 65536 + j, Math.round(v)); }
  }
  return { src, file: bold ? `${src.file}-bold` : src.file, weight: bold ? 700 : src.weight, upm, glyphs, kern: [...kern].sort((a, b) => a[0] - b[0]).map(([k, v]) => [k >>> 16, k & 65535, v]) };
}
/** Every file of a list of fonts: each one, and its bold. */
export const faces = (fonts: FontSource[]): BuiltFont[] => fonts.flatMap((f) => (f.heavy ? [buildFont(f), buildFont(f, true)] : [buildFont(f)]));

// ---- the file --------------------------------------------------------------------------------------------------------
class Out {
  b: number[] = [];
  u8(...v: number[]) { for (const n of v) this.b.push(n & 255); return this; }
  u16(...v: number[]) { for (const n of v) this.b.push((n >> 8) & 255, n & 255); return this; }
  u32(...v: number[]) { for (const n of v) this.b.push((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255); return this; }
  tag(s: string) { for (const c of s) this.b.push(c.charCodeAt(0)); return this; }
  pad(n: number) { while (this.b.length % n) this.b.push(0); return this; }
}
const sum = (b: number[]) => { let s = 0; for (let i = 0; i < b.length; i += 4) s = (s + (((b[i] ?? 0) << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0))) >>> 0; return s; };
/** What a binary search wants to know: the largest power of two up to n, times the size of an entry. */
const search = (n: number, size: number) => { const e = Math.floor(Math.log2(Math.max(1, n))), r = 2 ** e * size; return [r, e, n * size - r]; };

function glyfOf(cs: Contour[]): number[] {
  if (!cs.length) return [];
  const o = new Out(), b = bounds(cs), pts = cs.flat(); let end = -1;
  o.u16(cs.length, b.x0, b.y0, b.x1, b.y1);
  for (const c of cs) o.u16((end += c.length));
  o.u16(0);
  const flags: number[] = [], xs = new Out(), ys = new Out(); let px = 0, py = 0;
  pts.forEach((p, i) => {
    let f = (p.on ? 1 : 0) | (i ? 0 : 0x40); // 0x40: contours may overlap
    const axis = (d: number, w: Out, short: number, same: number) => { if (d === 0) f |= same; else if (Math.abs(d) < 256) { f |= short | (d > 0 ? same : 0); w.u8(Math.abs(d)); } else w.u16(d); };
    axis(p.x - px, xs, 2, 16); axis(p.y - py, ys, 4, 32);
    px = p.x; py = p.y; flags.push(f);
  });
  for (let i = 0; i < flags.length;) { let n = 1; while (i + n < flags.length && flags[i + n] === flags[i] && n < 256) n++; if (n > 2) o.u8(flags[i] | 8, n - 1); else for (let k = 0; k < n; k++) o.u8(flags[i]); i += n; }
  o.b.push(...xs.b, ...ys.b);
  return o.pad(4).b;
}

/** A glyph made of others: where each stands, nothing drawn twice. */
function partsOf(g: BuiltGlyph): number[] {
  const b = bounds(g.contours), o = new Out().u16(-1, b.x0, b.y0, b.x1, b.y1);
  g.parts!.forEach(([i, x, y], k) => o.u16(0x0003 | (k ? 0 : 0x0400) | (k < g.parts!.length - 1 ? 0x0020 : 0), i, x, y)); // words, x and y; may overlap; more to come
  return o.pad(4).b;
}

function cmapOf(glyphs: BuiltGlyph[]): number[] {
  const segs: [number, number, number][] = []; // first code, last code, glyph of the first
  glyphs.forEach((g, i) => { if (g.char < 0) return; const s = segs[segs.length - 1]; if (s && g.char === s[1] + 1 && i === s[2] + g.char - s[0]) s[1] = g.char; else segs.push([g.char, g.char, i]); });
  segs.sort((a, b) => a[0] - b[0]);
  if (segs[segs.length - 1]?.[1] !== 0xffff) segs.push([0xffff, 0xffff, 0]);
  const n = segs.length, t = new Out().u16(4, 16 + n * 8, 0, n * 2, ...search(n, 2));
  t.u16(...segs.map((s) => s[1]), 0, ...segs.map((s) => s[0]), ...segs.map((s) => s[2] - s[0]), ...segs.map(() => 0));
  return new Out().u16(0, 2, 0, 3).u32(20).u16(3, 1).u32(20).b.concat(t.b);
}

function nameOf(src: FontSource, weight: number): number[] {
  const style = weight >= 600 ? 'Bold' : 'Regular', ps = `${src.family.replace(/[^A-Za-z0-9]/g, '')}-${style}`;
  const ids: [number, string][] = [[1, src.family], [2, style], [3, `${ps};hollowmarch`], [4, `${src.family}${style === 'Bold' ? ' Bold' : ''}`], [5, 'Version 1.000'], [6, ps]], o = new Out().u16(0, ids.length, 6 + ids.length * 12), text = new Out();
  for (const [id, s] of ids) { o.u16(3, 1, 0x409, id, s.length * 2, text.b.length); for (const c of s) text.u16(c.charCodeAt(0)); }
  return o.b.concat(text.b);
}

/** The bytes of the font. The same source always gives the same bytes: no date, no random. */
export function writeTtf(f: BuiltFont): Uint8Array {
  const { src, weight, upm, glyphs, kern } = f, n = glyphs.length, box = glyphs.map((g) => bounds(g.contours)), ink = glyphs.map((g, i) => ({ g, b: box[i] })).filter((e) => e.g.contours.length);
  const asc = src.ascent, desc = src.descent, gap = src.lineGap, all = bounds(ink.flatMap((e) => e.g.contours)), bold = weight >= 600 ? 1 : 0;
  const glyf: number[] = [], loca = [0], max = (v: number[]) => Math.max(0, ...v);
  for (const g of glyphs) { for (const v of g.parts ? partsOf(g) : glyfOf(g.contours)) glyf.push(v); loca.push(glyf.length); }
  const plain = glyphs.filter((g) => !g.parts), built = glyphs.filter((g) => g.parts), points = (l: BuiltGlyph[]) => max(l.map((g) => g.contours.flat().length)), rings = (l: BuiltGlyph[]) => max(l.map((g) => g.contours.length));
  const codes = glyphs.map((g) => g.char).filter((c) => c >= 0), avg = Math.round(glyphs.reduce((s, g) => s + g.advance, 0) / n);
  const t: Record<string, number[]> = {
    'OS/2': new Out().u16(4, avg, weight, 5, 0, upm * 0.65, upm * 0.6, 0, upm * 0.075, upm * 0.65, upm * 0.6, 0, upm * 0.35, upm * 0.05, src.xHeight * 0.55, 0)
      .u8(0, 0, 0, 0, 0, 0, 0, 0, 0, 0).u32(3, 0, 0, 0).tag('HLMR').u16((bold ? 0x20 : 0x40) | 0x80, Math.min(...codes), Math.max(...codes), asc, -desc, gap, max([asc, all.y1]), max([desc, -all.y0]))
      .u32(1, 0).u16(src.xHeight, src.capHeight, 0, 32, 1).b,
    cmap: cmapOf(glyphs),
    gasp: new Out().u16(1, 1, 0xffff, 0xf).b, // smooth both ways at every size: nothing here is hinted
    glyf, 
    head: new Out().u32(0x10000, 0x10000, 0, 0x5f0f3cf5).u16(0x000b, upm).u32(0, 0, 0, 0).u16(all.x0, all.y0, all.x1, all.y1, bold, 6, 2, 1, 0).b,
    hhea: new Out().u32(0x10000).u16(asc, -desc, gap, max(glyphs.map((g) => g.advance)), Math.min(...ink.map((e) => e.b.x0)), Math.min(...ink.map((e) => e.g.advance - e.b.x1)), max(ink.map((e) => e.b.x1)), 1, 0, 0, 0, 0, 0, 0, 0, n).b,
    hmtx: new Out().u16(...glyphs.flatMap((g, i) => [g.advance, box[i].x0])).b,
    loca: new Out().u32(...loca).b,
    maxp: new Out().u32(0x10000).u16(n, points(plain), rings(plain), points(built), rings(built), 2, 0, 0, 0, 0, 0, 0, max(built.map((g) => g.parts!.length)), built.length ? 1 : 0).b,
    name: nameOf(src, weight),
    post: new Out().u32(0x30000, 0).u16(-upm * 0.1, upm * 0.05).u32(0, 0, 0, 0, 0).b,
  };
  if (kern.length) { const s = search(kern.length, 6), o = new Out().u16(0, 1, 0, 14 + kern.length * 6, 1, kern.length, ...s); for (const [a, b, v] of kern) o.u16(a, b, v); t.kern = o.b; }
  const tags = Object.keys(t).sort(), o = new Out().u32(0x10000).u16(tags.length, ...search(tags.length, 16)), body: number[] = []; let at = 12 + tags.length * 16, headAt = 0;
  for (const k of tags) { const b = t[k]; if (k === 'head') headAt = at; o.tag(k).u32(sum(b), at, b.length); const l = b.length; for (const v of b) body.push(v); for (let i = l; i % 4; i++) body.push(0); at = 12 + tags.length * 16 + body.length; }
  const file = o.b.concat(body), adj = (0xb1b0afba - sum(file)) >>> 0;
  new Out().u32(adj).b.forEach((v, i) => { file[headAt + 8 + i] = v; });
  return new Uint8Array(file);
}
