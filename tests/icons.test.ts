import { describe, expect, it } from 'vitest';
import { PATTERNS } from '../src/data/itembook';
import { BASE, BASES, MAT, MATERIALS } from '../src/data/items';
import { SKILLS } from '../src/data/skills';
import { TALISMANS } from '../src/data/talismans';
import { SETS, UNIQUES } from '../src/data/uniques';
import { ATTUNE_TREES, GATHER_TREES } from '../src/game/attune';
import { GEAR_TINT } from '../src/render/icons/gearshapes';
import { IC, paintIcon, readLook } from '../src/render/icons/kit';
import { lookOf } from '../src/render/icons/looks';
import { MARKS } from '../src/render/icons/marks';
import { LOOKS, NAMED, namedPiece } from '../src/render/icons/namedlooks';
import { pngUrl } from '../src/render/icons/png';
import { SHAPES, type ShapeName } from '../src/render/icons/shapes';
import { ATTUNE, SIGNS, attuneIcon, lineSigns, signIcon, signs, skillIcon } from '../src/ui/kit/signs';
import { matIcon } from '../src/ui/maticon';

const goods = [...MATERIALS, ...BASES];
const color = (d: (typeof goods)[number]) => ('color' in d ? d.color : '#a4a8b4');

describe('the icon kit', () => {
  it('has shapes that fit: at most 14 by 14, square rows, known parts only', () => {
    for (const [name, d] of Object.entries(SHAPES)) {
      const w = d.rows[0].length, parts = `a${Object.keys(('with' in d && d.with) || {}).join('')}`;
      expect([name, w <= 14, d.rows.length <= 14]).toEqual([name, true, true]);
      for (const row of d.rows) {
        expect([name, row, row.length]).toEqual([name, row, w]);
        for (const c of row) expect([name, c, c === '.' || parts.includes(c.toLowerCase()) || parts.includes('abcdef'[Number(c)])]).toEqual([name, c, true]);
      }
    }
    for (const m of Object.values(MARKS)) expect(m.length === 5 && m.every((r) => r.length === 5)).toBe(true);
  });
  it('reads a look, and nothing that is not one', () => {
    expect(readLook('hide:scale/eye+frost+glow~#ffd76e')).toEqual({ shape: 'hide', mat: 'scale', mark: 'eye', accents: ['frost', 'glow'], second: '#ffd76e' });
    expect(readLook('fang~#ffd76e#102030')).toMatchObject({ second: '#ffd76e', body: '#102030' });
    expect(readLook('fang#102030')).toMatchObject({ second: undefined, body: '#102030' });
    expect(readLook('fang')).toEqual({ shape: 'fang', mat: undefined, mark: undefined, accents: [], second: undefined });
    for (const bad of ['fnag', 'fang:plutonium', 'fang/teapot', 'fang+sparkles', 'fang ', '']) expect([bad, readLook(bad)]).toEqual([bad, undefined]);
  });
  it('gives every item with a look a picture, and no two the same one', () => {
    const seen = new Map<string, string>();
    for (const d of goods) {
      const text = lookOf(d);
      if (!text) continue;
      const look = readLook(text);
      expect([d.id, text, !!look]).toEqual([d.id, text, true]);
      const px = paintIcon(look!, color(d), d.id), key = px.join();
      expect([d.id, seen.get(key)]).toEqual([d.id, undefined]);
      seen.set(key, d.id);
      expect(px.filter((c) => c >= 0).length).toBeGreaterThan(40);
    }
    expect(seen.size).toBeGreaterThan(160);
  });
  it('paints the same picture every time, and leaves the drawing whole', () => {
    for (const n of Object.keys(SHAPES) as ShapeName[]) {
      const a = paintIcon({ shape: n, accents: [] }, '#c98a5a', 'x');
      expect(a).toEqual(paintIcon({ shape: n, accents: [] }, '#c98a5a', 'x'));
      expect(a.length).toBe(IC * IC);
    }
  });
  it('gives a potion the shape of what it does', () => {
    const does = new Map<string, string>();
    for (const d of MATERIALS) {
      if (!d.buff) continue;
      const { shape } = readLook(lookOf(d)!)!;
      // (a salve is told by how it is used, and the plain flask is for what fits no other shape)
      if (shape === 'salve' || shape === 'flask') continue;
      // (armour and ward are one to the eye: both are a guard)
      const stat = d.buff.stat === 'armorPct' ? 'ward' : d.buff.stat;
      expect([d.id, shape, does.get(shape) ?? stat]).toEqual([d.id, shape, stat]);
      does.set(shape, stat);
    }
    expect([...does.keys()].sort()).toEqual(expect.arrayContaining(['eared', 'globe', 'phial', 'spire', 'squat']));
  });
  it('gives every named piece of gear a picture that nobody takes for another of its base', () => {
    const rows = [...PATTERNS, ...TALISMANS, ...UNIQUES, ...SETS.flatMap((s) => s.pieces.map((p) => ({ ...p, id: `${s.id}-${p.base}` })))];
    // (a row that fails here wants one word: `look`, docs/design/look2.md "A picture for named gear")
    expect(rows.filter((r) => !NAMED.some((n) => n.id === r.id)).map((r) => r.id)).toEqual([]);
    expect(new Set(NAMED.map((n) => `${n.base} ${n.name}`)).size).toBe(NAMED.length);
    const paint = (look: string, base: string) => paintIcon(readLook(look)!, GEAR_TINT[BASE[base].leather ? 'leather' : BASE[base].wood ? 'wood' : 'metal'][2], 'x');
    const form = (px: Int32Array) => px.map((c) => (c >= 0 ? 1 : 0));
    for (const b of BASES) {
      const all = [{ id: b.id, look: lookOf(b)! }, ...NAMED.filter((n) => n.base === b.id)].map((n) => ({ id: n.id, px: paint(n.look, b.id) }));
      all.forEach((a, i) => {
        for (const o of all.slice(i + 1)) {
          const fa = form(a.px), fo = form(o.px);
          // an outline that differs, or paint that does all over
          const apart = a.px.reduce((n, c, k) => n + (fa[k] !== fo[k] ? 2 : c !== o.px[k] ? 1 : 0), 0);
          expect([a.id, o.id, apart >= 60]).toEqual([a.id, o.id, true]);
        }
      });
    }
  });
  it('leaves other gear alone, and a picture kept for a row that is not there', () => {
    for (const [id, look] of Object.entries(LOOKS)) expect([id, !!readLook(look)]).toEqual([id, true]);
    const n = NAMED[0];
    expect(namedPiece(n.base, n.name)).toBe(n);
    for (const [base, name] of [[n.base, undefined], [n.base, 'Plain Thing'], ['no_such_base', n.name], [n.base, 'constructor']] as const) expect(namedPiece(base, name)).toBeUndefined();
  });
  it('writes a sound png', () => {
    const url = pngUrl(paintIcon(readLook('bottle/drop')!, '#e04848'), IC), b = Buffer.from(url.split(',')[1], 'base64');
    expect([...b.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect([b.readUInt32BE(16), b.readUInt32BE(20)]).toEqual([IC, IC]);
    expect(url.length).toBeLessThan(1100);
  });
});

describe('the signs of the interface', () => {
  // (a sign's look has its own colour at the end: `shape[:material][/mark][+accent][~#second]#body`)
  const drawing = (look: string) => paintIcon(readLook(look)!, '#c8c0b0', 'x').join();
  it('are looks the kit can draw, no two alike but for the pairs that mean the same', () => {
    for (const [what, look] of [...Object.entries(SIGNS), ...Object.entries(ATTUNE)]) expect([what, readLook(look) !== undefined, /#[0-9a-f]{6}$/.test(look)]).toEqual([what, true, true]);
    const looks = [...new Set(Object.values(SIGNS))];
    expect(new Set(looks.map(drawing)).size).toBe(looks.length);
  });
  it('give each attunement a drawing of its own within its tree, and each skill one', () => {
    for (const tree of [...Object.values(ATTUNE_TREES), ...Object.values(GATHER_TREES)]) {
      const nodes = tree.tiers.flat();
      for (const n of nodes) expect([n.id, ATTUNE[n.id] !== undefined, attuneIcon(n).includes('mat-ic')]).toEqual([n.id, true, true]);
      expect(new Set(nodes.map((n) => drawing(ATTUNE[n.id]))).size).toBe(nodes.length);
    }
    for (const s of SKILLS) expect([s.id, skillIcon(s.id).includes('mat-ic')]).toEqual([s.id, true]);
    expect(new Set(SKILLS.map((s) => skillIcon(s.id))).size).toBe(SKILLS.length);
  });
  it('take the place of an emoji that shows, and of nothing else', () => {
    const cog = signIcon('⚙️');
    expect(cog).toContain('mat-ic');
    expect(signIcon('⚙')).toBe(cog); // (with or without the "in colour" mark)
    expect(signs('<b>⚙️ Set</b> ⚙')).toBe(`<b>${cog} Set</b> ${cog}`);
    for (const html of ['<i title="⚙ a > b" data-x=\'⚙\'>x</i>', '<select><option value="1">⚙ One</option></select>', '<textarea>⚙</textarea>', '✕ ★ → 3 < 4', '↗ plain']) expect(signs(html)).toBe(html);
    expect(signs(signs('⚙ and 🎒'))).toBe(signs('⚙ and 🎒'));
    // a good's own emoji shows the good: the first that carries it, or in one line of words the one that is named
    expect(signs('🧸')).toContain('mat-ic');
    const [a, b] = Object.values(MAT).filter((m) => m.icon === '🌰');
    expect(signs(`🌰 ${b.name}`)).toBe(`${matIcon(a.id)} ${b.name}`);
    expect(lineSigns(`<b>🌰 ${b.name}</b>`)).toBe(`<b>${matIcon(b.id)} ${b.name}</b>`);
  });
});
