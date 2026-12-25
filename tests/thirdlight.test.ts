// The third light (docs/design/quests5.md, E5): the fact, the lookout's picture and its view, past `q_three_lights`.
import { describe, expect, it, vi } from 'vitest';
import { LOOKOUT_VIEW } from '../src/data/places';
import type { Game } from '../src/game/game';
import { lookoutView, thirdLight } from '../src/game/places';
import { newQuestSave } from '../src/game/quests';
import { LOOKOUT, LOOKOUT_ROOF, lookoutBead, lookoutSprite, placeSprite } from '../src/render/places';
import { spritePixels } from '../src/render/sprites';
import { at, hero, setPart } from './questkit';

vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ({ createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }) }) });

const pixels = (c: HTMLCanvasElement) => spritePixels(c)!.data;

describe('the third light', () => {
  it('shows to the player who has done the last step of its quest, at Night, on the rail that holds the lamp', () => {
    let wall = at('Night');
    const p: { quests?: { a: Record<string, { s: number }>; d: string[] } } = {};
    const g = { p, wallClock: () => wall } as unknown as Game;
    const sprite = () => placeSprite(g, { id: 'gw_lookout', x: 0, y: 0 } as never);
    expect(thirdLight(g)).toBe(false); // no quest book
    p.quests = { a: {}, d: ['q_light_past_the_wall'] };
    const lamp = sprite();
    p.quests.a.q_three_lights = { s: 1 };
    expect(thirdLight(g)).toBe(false);
    expect(sprite()).toBe(lamp);
    p.quests.a.q_three_lights.s = 2; // to be claimed
    expect(thirdLight(g)).toBe(true);
    const both = sprite();
    p.quests = { a: {}, d: ['q_light_past_the_wall', 'q_three_lights'] };
    expect(thirdLight(g)).toBe(true);
    expect(sprite()).toBe(both);
    expect([both.width, both.height]).toEqual([lamp.width, lamp.height]);
    expect(pixels(both)).not.toEqual(pixels(lamp));
    wall = at('Day'); // no bead: the dark lamp and nothing else
    const dark = sprite();
    p.quests.d = ['q_light_past_the_wall'];
    expect(sprite()).toBe(dark);
    expect(dark).not.toBe(lamp);
  });

  it('is no second lamp: a ring of eight cold pixels or more, out past the left post and under the eaves', () => {
    const [lamp, both] = [lookoutSprite(2), lookoutSprite(3)];
    const [a, b] = [pixels(lamp), pixels(both)];
    const cold: [number, number][] = [];
    for (let i = 0; i < b.length; i += 4) if (b[i + 3] && b[i + 2] > b[i] + 60 && a[i + 2] <= a[i] + 60) cold.push([(i / 4) % both.width, Math.floor(i / 4 / both.width)]);
    expect(cold.length).toBeGreaterThanOrEqual(8);
    const [k, eaves] = [both.width / LOOKOUT[0].length, both.height - LOOKOUT.length + LOOKOUT_ROOF.length];
    expect(Math.max(...cold.map(([x]) => x))).toBeLessThan(5 * k);
    expect(Math.min(...cold.map(([, y]) => y))).toBeGreaterThan(eaves - 1);
    // (3D hangs the same bead alone)
    expect(lookoutBead().width).toBeGreaterThanOrEqual(3);
  });

  it('is told from the top at Night in place of the far light, never both, and neither by Day', () => {
    const g = hero(76);
    const site = g.world.places!.find((x) => x.id === 'gw_lookout')!;
    const seen = () => lookoutView(g, site).filter((l) => l === LOOKOUT_VIEW.north || l === LOOKOUT_VIEW.third);
    g.p.quests = { ...newQuestSave(), d: ['q_light_past_the_wall'] };
    setPart(g, 'Night');
    expect(seen()).toEqual([LOOKOUT_VIEW.north]);
    g.p.quests.d.push('q_three_lights');
    expect(seen()).toEqual([LOOKOUT_VIEW.third]);
    setPart(g, 'Day');
    expect(seen()).toEqual([]);
  });
});
