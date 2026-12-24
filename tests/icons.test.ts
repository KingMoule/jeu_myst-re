import { describe, expect, it } from 'vitest';
import { BASES, MATERIALS } from '../src/data/items';
import { IC, paintIcon, readLook } from '../src/render/icons/kit';
import { lookOf } from '../src/render/icons/looks';
import { MARKS } from '../src/render/icons/marks';
import { pngUrl } from '../src/render/icons/png';
import { SHAPES, type ShapeName } from '../src/render/icons/shapes';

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
  it('writes a sound png', () => {
    const url = pngUrl(paintIcon(readLook('bottle/drop')!, '#e04848'), IC), b = Buffer.from(url.split(',')[1], 'base64');
    expect([...b.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect([b.readUInt32BE(16), b.readUInt32BE(20)]).toEqual([IC, IC]);
    expect(url.length).toBeLessThan(1100);
  });
});
