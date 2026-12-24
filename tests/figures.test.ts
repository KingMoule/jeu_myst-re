import { describe, expect, it } from 'vitest';
import '../scripts/lib/nocanvas';
import { MONSTERS } from '../src/data/monsters';
import { RNG } from '../src/core/rng';
import { makeItem } from '../src/game/loot';
import { TUNICS } from '../src/game/realm/folkwire';
import { PERSON, aloft, follow, footfall, idleFace, moveOf, newGait } from '../src/render/bodylang';
import * as foes from '../src/render/foes';
import { BACK_CHEERING, CLOAK_FROM, coatFor, CREST_FROM, figureOf, figurePalette, figurePic, figureRows, figureTold, HAIR_ROWS, HELM_ROWS, HOOD_ROWS, LEATHER, NONE, PLAYER_CLOTH, SITTING, TIER_TUNICS } from '../src/render/figures';
import { lookOfMonster, paintMatrix, spritePixels, STRIDES } from '../src/render/sprites';
import { voxelFromPixels } from '../src/render/three/voxel';

const look = { tunic: '#8b2e2e', hair: '#2b1d0e', skin: '#f1c6a5' };
const it0 = (b: string, t: number, r: 0 | 1 | 2 | 3 | 4 | 5 = 0) => makeItem(new RNG(1), b, t, 1, r);
const pic = (gear: Parameters<typeof figureOf>[2], style = 0, frame = 0) => figureRows(figureOf(look, style, gear), frame).join('\n');

describe('people as they are dressed', () => {
  it('keeps every picture 16 wide and as high as the others', () => {
    for (const h of [...HAIR_ROWS, ...HELM_ROWS, HOOD_ROWS]) {
      expect(h).toHaveLength(8);
      for (const r of h) expect(r, r).toHaveLength(16);
    }
    for (let t = NONE; t <= LEATHER + 4; t++) {
      if (t > 4 && t < LEATHER) continue;
      for (let frame = 0; frame < 3; frame++) {
        const rows = figureRows({ ...look, style: t + 1, head: t, chest: t, legs: t, hands: t, feet: t, crest: 4, cloak: 3 }, frame);
        expect(rows).toHaveLength(16);
        for (const r of rows) expect(r, r).toHaveLength(16);
      }
    }
  });
  it('shows each piece, its tier and its make', () => {
    const bare = pic({});
    const seen = new Set([bare]);
    for (const [slot, metal, leather] of [['head', 'helm', 'lth_hood'], ['chest', 'cuirass', 'lth_jerkin']] as const) {
      for (let t = 0; t < 5; t++) seen.add(pic({ [slot]: it0(metal, t) }));
      seen.add(pic({ [slot]: it0(leather, 1) }));
    }
    expect(seen.size).toBe(13);
    for (const [slot, b] of [['legs', 'greaves'], ['hands', 'gauntlets'], ['feet', 'boots']] as const) expect(pic({ [slot]: it0(b, 1) })).not.toBe(bare);
  });
  it('tells a rare helm by its crest and an epic chest piece by a cloak, in every step', () => {
    for (let frame = 0; frame < 3; frame++)
      for (let t = 0; t < 5; t++) {
        expect(pic({ head: it0('helm', t, CREST_FROM as 2) }, 0, frame)).toContain('x');
        expect(pic({ head: it0('helm', t, 1) }, 0, frame)).not.toContain('x');
        expect(pic({ chest: it0('cuirass', t, CLOAK_FROM as 3) }, 0, frame)).toContain('zz');
        expect(pic({ chest: it0('cuirass', t, 2) }, 0, frame)).not.toContain('z');
      }
  });
  it('gives each piece its stuff, metal or leather, and leaves skin and face flat', () => {
    const f = (p: number) => ({ ...look, style: 0, head: p, chest: p, legs: p, hands: p, feet: p, crest: NONE, cloak: NONE });
    const plate = coatFor(f(2)).mats;
    const hide = coatFor(f(LEATHER + 2)).mats;
    for (const l of 'MWmRG') expect([plate[l], hide[l]], l).toEqual(['iron', 'leather']);
    // a metal chest piece is told by its colour: its bright paints stay as they are
    for (const l of 'PQ') expect([plate[l], hide[l]], l).toEqual([undefined, 'leather']);
    // one in a helm and a jerkin: each piece as it was made
    expect([coatFor({ ...f(NONE), head: 1, chest: LEATHER }).mats.M, coatFor({ ...f(NONE), head: 1, chest: LEATHER }).mats.P]).toEqual(['iron', 'leather']);
    expect(coatFor({ ...f(NONE), chest: 1 }).mats.R).toBe('iron');
    for (const l of 'sevpKBx') expect(plate[l], l).toBeUndefined();
    expect(coatFor(f(2)).accents).toBeUndefined();
  });
  it('costs a dressed figure at most 35% more corners in its coat', () => {
    const corners = (spr: HTMLCanvasElement) => voxelFromPixels(spritePixels(spr)!.data, spr.width, spr.height, { maxHalf: 2 }).getAttribute('position').count;
    for (const p of [0, 1, 2, 3, 4, LEATHER, LEATHER + 2, LEATHER + 4])
      for (const frame of [0, 1, SITTING, BACK_CHEERING])
        for (const cloak of [NONE, CLOAK_FROM]) {
          const f = { ...look, style: p, head: p, chest: p, legs: p, hands: p, feet: p, crest: cloak, cloak };
          const flat = paintMatrix(figureRows(f, frame), figurePalette(f), 'rgba(20,14,10,0.9)', false);
          expect(corners(figurePic(f, frame, false, true)!.spr!), `${p} ${frame} ${cloak}`).toBeLessThanOrEqual(corners(flat) * 1.35);
        }
  });
  it('gives adventurers heads of their own', () => {
    expect(new Set(HAIR_ROWS.map((_, i) => pic({}, i))).size).toBe(HAIR_ROWS.length);
  });
  it('shows on the realm what is told: a helm by the level, a player in plates over their cloth', () => {
    expect(TIER_TUNICS).toEqual(TUNICS);
    const helm = { head: it0('helm', 0) };
    expect([1, 14, 30, 45, 70].map((l) => figureTold(look, 0, helm, l, false).head)).toEqual([0, 1, 2, 3, 4]);
    expect(figureTold(look, 0, {}, 70, false)).toEqual(figureOf(look, 0, {}));
    const mate = figureTold({ ...look, tunic: TUNICS[2] }, 0, {}, 30, true);
    expect([mate.chest, mate.tunic, mate.head]).toEqual([2, PLAYER_CLOTH, NONE]);
    // an adventurer whose own cloth happens to be that colour keeps it
    expect(figureTold({ ...look, tunic: TUNICS[2] }, 0, {}, 30, false).chest).toBe(NONE);
  });
});

describe('creatures with a body of their own', () => {
  it('has rows of one width, and no two kinds in the same picture', () => {
    for (const [name, set] of Object.entries(foes)) {
      for (const f of set) {
        expect(f, name).toHaveLength(set[0].length);
        for (const r of f) expect(r, `${name} ${r}`).toHaveLength(16);
      }
    }
    const by = new Map<string, string[]>();
    for (const m of MONSTERS) by.set(lookOfMonster(m.id, m.shape), [...(by.get(lookOfMonster(m.id, m.shape)) ?? []), m.id]);
    const shared = [...by].filter(([, ids]) => ids.length > 1).map(([, ids]) => ids.join(' '));
    expect(shared).toEqual([]);
  });
  it('walks each as what it is', () => {
    for (const id of ['bandit', 'husk', 'raider', 'mole', 'drift', 'skulk', 'hound', 'stalker']) expect(STRIDES.has(id)).toBe(true);
    expect(moveOf('leaper').hops).toBe(true);
    expect(moveOf('tender').rise).toBe(0);
  });
});

describe('feet and faces', () => {
  it('hears each foot once, and nothing of somebody standing', () => {
    const b = newGait(0, 0);
    let n = 0;
    for (let i = 1; i <= 120; i++) (follow(b, i * 0.05, 0, 1 / 60, PERSON.stride), (n += +footfall(b, PERSON)));
    // 6 tiles at 1.5 a cycle of two steps
    expect(n).toBeGreaterThanOrEqual(7);
    expect(n).toBeLessThanOrEqual(8);
    for (let i = 0; i < 60; i++) (follow(b, 6, 0, 1 / 60, PERSON.stride), i > 20 && expect(footfall(b, PERSON)).toBe(false));
  });
  it('lifts a hopper off its shade, never a walker', () => {
    const b = newGait(0, 0);
    b.walk = 1;
    b.phase = 0.65;
    expect(aloft(b, moveOf('leaper'))).toBeCloseTo(moveOf('leaper').rise);
    expect(aloft(b, PERSON)).toBe(0);
  });
  it('looks where it has a reason to, then about, never flickering; one way only when still', () => {
    const b = newGait(0, 0);
    expect(idleFace(b, -1, 10, 1.3)).toBe(-1);
    expect(idleFace(b, 0, 12, 1.3)).toBe(-1);
    let turns = 0;
    let was = idleFace(b, 0, 20, 1.3);
    for (let t = 20; t < 320; t += 1 / 30) {
      const f = idleFace(b, 0, t, 1.3);
      turns += +(f !== was);
      was = f;
    }
    expect(turns).toBeGreaterThan(3);
    expect(turns).toBeLessThan(70);
    const one = new Set(Array.from({ length: 200 }, (_, i) => idleFace(b, 0, 20 + i, 1.3, true)));
    expect(one.size).toBe(1);
  });
});
