import { describe, expect, it } from 'vitest';
import { boulderOf, footOf, grow, plantPalette, reedOf, VARIANTS, type BoulderKind, type PlantKind } from '../src/render/plants';

const KINDS: PlantKind[] = ['oak', 'mast', 'pine', 'snowpine', 'dead', 'bush', 'rock', 'split', 'slab', 'stones', 'birch', 'willow', 'ash', 'iron', 'stump', 'rubble', 'reed', 'cane', 'sedge', 'fern', 'flower', 'crystal', 'crag'];
const variants = Array.from({ length: VARIANTS }, (_, v) => v);

describe('grown plants', () => {
  const paints = plantPalette('#3a7a2e', '#5a3a22');
  it('has rows of one width, in paints it has', () => {
    for (const kind of KINDS) for (const v of variants) {
      const rows = grow(kind, v, true);
      for (const row of rows) {
        expect([kind, v, row, row.length]).toEqual([kind, v, row, rows[0].length]);
        for (const c of row) expect([kind, v, c, c === '.' || c in paints]).toEqual([kind, v, c, true]);
      }
    }
  });
  it('gives three different variants, the same every time', () => {
    for (const kind of KINDS) {
      const all = variants.map((v) => grow(kind, v).join('\n'));
      expect([kind, new Set(all).size]).toEqual([kind, VARIANTS]);
      expect(variants.map((v) => grow(kind, v).join('\n'))).toEqual(all);
    }
  });
  it('keeps the small things their size', () => {
    const sizes: [PlantKind, number, number][] = [['stump', 12, 6], ['rubble', 14, 6], ['reed', 10, 12], ['cane', 12, 16], ['sedge', 13, 8], ['fern', 12, 7], ['flower', 8, 8], ['crystal', 11, 12], ['crag', 16, 13]];
    for (const [kind, w, h] of sizes) for (const v of variants) {
      const rows = grow(kind, v);
      expect([kind, v, rows[0].length, rows.length]).toEqual([kind, v, w, h]);
    }
  });
});

describe('trees', () => {
  const LEAFY: PlantKind[] = ['oak', 'birch', 'willow', 'ash', 'pine', 'iron'];
  /** The cells of a plant, stood on its foot, middle over middle. */
  const cells = (kind: PlantKind, v: number) => new Set(grow(kind, v).flatMap((row, y, all) => [...row].flatMap((c, x) => (c === '.' ? [] : [`${x - (row.length >> 1)},${all.length - y}`]))));
  it('tell apart by their outline alone', () => {
    const like = (a: Set<string>, b: Set<string>) => { const n = [...a].filter((c) => b.has(c)).length; return n / (a.size + b.size - n); };
    for (const a of LEAFY) for (const b of LEAFY) if (a !== b) for (const v of variants) for (const u of variants) expect([a, v, b, u, like(cells(a, v), cells(b, u)) < 0.75]).toEqual([a, v, b, u, true]);
  });
  it('have a crown with a broad flat top, not one that climbs a pixel at a time', () => {
    for (const kind of ['oak', 'willow', 'ash'] as const) for (const v of variants) {
      const rows = grow(kind, v), tops = Array.from(rows[0], (_, x) => rows.findIndex((r) => r[x] !== '.')), level = tops.filter((y, x) => y === tops[x - 1] || y === tops[x + 1]).length;
      expect([kind, v, level / tops.length > 0.7]).toEqual([kind, v, true]);
    }
  });
  it('hang acorns in an oak that can be felled, which is an oak in every other way', () => {
    for (const v of variants) {
      const wild = grow('oak', v), own = grow('mast', v);
      expect([...cells('mast', v)].sort()).toEqual([...cells('oak', v)].sort());
      const other = own.flatMap((row, y) => [...row].filter((c, x) => c !== wild[y][x]));
      expect([v, other.filter((c) => c === 'O').length, other.filter((c) => c === 'q').length, other.length]).toEqual([v, 8, 8, 16]);
    }
  });
  it('show their trunk under the crown', () => {
    for (const kind of LEAFY) for (const v of variants) {
      const rows = grow(kind, v).slice(-3);
      for (const row of rows) expect([kind, v, row, /(^|[.])[stT]{2,6}([.]|$)/.test(row.replace('k', 't'))]).toEqual([kind, v, row, true]);
    }
  });
});

describe('reeds', () => {
  it('stand in beds of one kind, and none of the three is rare', () => {
    const N = 120, all = Array.from({ length: N * N }, (_, i) => reedOf(i % N, (i / N) | 0));
    for (const k of ['reed', 'cane', 'sedge'] as const) {
      const share = all.filter((a) => a === k).length / all.length;
      expect([k, share > 0.2, share < 0.45]).toEqual([k, true, true]);
    }
    let same = 0;
    for (let i = 0; i < N * N - 1; i++) same += +(all[i] === all[i + 1]);
    expect(same / (N * N)).toBeGreaterThan(0.6);
  });
});

describe('boulders', () => {
  const SHAPES: BoulderKind[] = ['split', 'slab', 'stones'], N = 120;
  const all = Array.from({ length: N * N }, (_, i) => boulderOf(i % N, (i / N) | 0));
  it('gives a slab a top in at most three broad treads, never ribs', () => {
    for (const v of variants) {
      const rows = grow('slab', v), tops = Array.from(rows[0], (_, x) => rows.findIndex((r) => r[x] !== '.')).filter((y) => y >= 0 && y < 6), runs: number[] = [];
      tops.forEach((y, x) => (y === tops[x - 1] ? runs[runs.length - 1]++ : runs.push(1)));
      expect([v, runs.length <= 3, Math.min(...runs) >= 5]).toEqual([v, true, true]);
    }
  });
  it('come in three shapes, none of them rare', () => {
    for (const k of SHAPES) {
      const share = all.filter((b) => b.kind === k).length / all.length;
      expect([k, share > 0.2, share < 0.45]).toEqual([k, true, true]);
    }
  });
  it('stand in families: a neighbour is mostly of the same shape, a far one is not', () => {
    const same = (d: number) => { let n = 0, of = 0; for (let y = 0; y < N; y++) for (let x = 0; x + d < N; x++) (of++, (n += +(all[y * N + x].kind === all[y * N + x + d].kind))); return n / of; };
    expect(same(1)).toBeGreaterThan(0.6);
    expect(same(30)).toBeLessThan(0.45);
  });
  it("are larger by a mountain, and none is small stones at its very foot", () => {
    const mean = (near: number) => { let s = 0; for (let i = 0; i < 2000; i++) s += boulderOf(i % 50, (i / 50) | 0, near).size; return s / 2000; };
    expect(mean(1)).toBeGreaterThan(mean(3));
    expect(mean(3)).toBeGreaterThan(mean(0));
    for (let i = 0; i < 2000; i++) expect(boulderOf(i % 50, (i / 50) | 0, 1).kind).not.toBe('stones');
    const wall = (x: number) => x >= 10;
    expect([5, 7, 8, 9].map((x) => footOf(wall, x, 3))).toEqual([0, 3, 2, 1]);
  });
  it("never share an outline with a vein's rock, nor with each other", () => {
    // both stood on the same foot, middle over middle: the part of the two that is common
    const cells = (kind: PlantKind, v: number) => { const r = grow(kind, v), out = new Set<string>(); r.forEach((row, y) => [...row].forEach((c, x) => c !== '.' && out.add(`${x - (row.length >> 1)},${r.length - y}`))); return out; };
    const like = (a: Set<string>, b: Set<string>) => { let n = 0; for (const c of a) if (b.has(c)) n++; return n / (a.size + b.size - n); };
    const vs = [0, 1, 2];
    for (const k of SHAPES) for (const v of vs) for (const o of (['rock', ...SHAPES] as PlantKind[]).filter((o) => o !== k)) for (const u of vs) {
      expect([k, v, o, u, like(cells(k, v), cells(o, u)) < 0.85]).toEqual([k, v, o, u, true]);
    }
  });
});
