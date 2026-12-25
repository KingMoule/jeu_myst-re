import { describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { signArt, signParts, signSize } from '../src/render/signart';

describe('signs on the canvas', () => {
  it('leave plain words alone', () => {
    for (const t of ['', '+12', 'Brindlehollow → 40m', '★ Rare', '1©']) expect(signParts(t)).toBeNull();
  });
  it('cut a line where its signs stand', () => {
    expect(signParts('⚔️ Wren ⚔')).toEqual([{ sign: expect.stringContaining('crossed') }, ' Wren ', { sign: expect.stringContaining('crossed') }]);
    expect(signParts('🎁')).toHaveLength(1);
  });
  it('show the good that is named, not another that carries the same emoji', () => {
    const byIcon = new Map<string, string[]>();
    for (const m of Object.values(MAT)) byIcon.set(m.icon, [...(byIcon.get(m.icon) ?? []), m.id]);
    const twins = [...byIcon.values()].find((l) => l.length > 2)!;
    for (const id of twins) expect(signParts(`${MAT[id].icon} 2 ${MAT[id].name}!`)![0]).toEqual({ sign: `m:${id}` });
  });
  it('have pixels, every one', () => {
    for (const m of Object.values(MAT)) {
      const p = signParts(`${m.icon} ${m.name}`)![0] as { sign: string };
      expect([m.id, p.sign, signArt(p.sign)?.length]).toEqual([m.id, `m:${m.id}`, 256]);
    }
    expect(signArt((signParts('⚔')![0] as { sign: string }).sign)!.some((c) => c >= 0)).toBe(true);
  });
  it('stay in whole steps beside any size of words', () => {
    expect([9, 14, 21, 25, 26, 34, 48].map(signSize)).toEqual([16, 16, 16, 16, 32, 32, 48]);
  });
});
