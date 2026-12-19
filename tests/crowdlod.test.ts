import { describe, expect, it } from 'vitest';
import { BODY_LOD, CROWD_CAP, TAG_RADIUS, crowdRoom, crowdTagged, pickLabels, plainBody } from '../src/render/crowdlod';
import { LABEL_NEAR } from '../src/render/seethrough';

// Scale 4 (phase 0): the crowd level-of-detail rules the renderer's label pass and drawAgent apply, in both views.
describe('crowd LOD', () => {
  it('keeps crisp nearby names and only drops ones past the fade start', () => {
    expect(TAG_RADIUS).toBeGreaterThan(LABEL_NEAR);
    expect(crowdTagged(LABEL_NEAR, false)).toBe(true);
    expect(crowdTagged(TAG_RADIUS, false)).toBe(true);
    expect(crowdTagged(TAG_RADIUS + 0.5, false)).toBe(false);
  });

  it('partymates, the hovered and pinned adventurers keep their tags at any distance', () => {
    expect(crowdTagged(200, true)).toBe(true);
    expect(crowdRoom(false, 10_000)).toBe(true);
  });

  it('caps ordinary names per frame, nearest first, while important labels always pass', () => {
    // a plaza crowd: 300 ordinary adventurers 0-30 tiles away, plus the player, a partymate and a hovered one far off
    const list: { prio: number; d: number; crowd: boolean; id: string }[] = [];
    for (let i = 0; i < 300; i++) {
      const d = (i * 7919) % 300 / 10;
      list.push({ prio: d, d, crowd: true, id: 'a' + i });
    }
    list.push({ prio: -1000, d: 0, crowd: false, id: 'p' });
    list.push({ prio: -150 + 40, d: 40, crowd: false, id: 'party' });
    list.push({ prio: -400 + 25, d: 25, crowd: false, id: 'hovered' });
    const shown = pickLabels(list);
    const crowd = shown.filter((l) => l.crowd);
    expect(crowd.length).toBe(CROWD_CAP);
    expect(crowd.every((l) => l.d <= TAG_RADIUS)).toBe(true);
    // the nearest ones won the places
    const nearest = list.filter((l) => l.crowd).sort((a, b) => a.d - b.d).slice(0, CROWD_CAP);
    expect(new Set(crowd.map((l) => l.id))).toEqual(new Set(nearest.map((l) => l.id)));
    for (const id of ['p', 'party', 'hovered']) expect(shown.some((l) => l.id === id)).toBe(true);
  });

  it('a small group is untouched', () => {
    const list = [3, 6, 12].map((d) => ({ prio: d, d, crowd: true }));
    expect(pickLabels(list).length).toBe(3);
  });

  it('draws far adventurers plainer, never a partymate or the hovered one', () => {
    expect(plainBody(BODY_LOD - 1, false)).toBe(false);
    expect(plainBody(BODY_LOD + 1, false)).toBe(true);
    expect(plainBody(BODY_LOD + 50, true)).toBe(false);
    // bodies simplify only beyond where names already left
    expect(BODY_LOD).toBeGreaterThanOrEqual(TAG_RADIUS);
  });
});
