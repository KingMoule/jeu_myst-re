// Ticket D (docs/design/first-lands.md §2 "What is drawn", §3): the first lands and the waysiders drawn, by state and by pose.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { FIRST_LANDS, SACK } from '../src/data/firstlands';
import { LAND } from '../src/data/lands';
import { WAYSIDERS, WAYSIDE_IDS, type WaysidePose } from '../src/data/waysiders';
import { MATERIALS } from '../src/data/items';
import type { Game } from '../src/game/game';
import { secondSack } from '../src/game/places';
import { thornPegs, thornTakes } from '../src/game/firstlands/thorn';
import { dawnsAt } from '../src/game/firstlands/weir';
import { waysideAt, type WaysideAt } from '../src/game/realm/waysiders';
import { LAND_HEIGHT, LAND_LOOKS, landPicture, landSprite, HUNG_MOST, sackSwing, sweepHung, thornNear } from '../src/render/firstlands';
import type { SupperHost } from '../src/render/supper';
import { voxelFromPixels } from '../src/render/three/voxel';
import { spritePixels } from '../src/render/sprites';
import { THORN_FAMILIES, THORN_PEGS, thornFamily, thornRows } from '../src/render/thorn';
import { Waysiders, lookAt, stepping, waysiderSprite, waysiderTool, type WaysideLook } from '../src/render/waysiders';

vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ({ createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }) }) });
vi.mock('../src/game/realm/waysiders', () => ({ waysideAt: vi.fn() }));
vi.mock('../src/game/actor', async (real) => ({ ...(await real<object>()), mine: (g: { mine: object }) => g.mine }));

const POSES: WaysidePose[] = ['stand', 'chop', 'fish', 'sit', 'step'];
const solid = (c: HTMLCanvasElement) => spritePixels(c)!.data.filter((v, i) => i % 4 === 3 && v >= 250).length;
const site = (id: string) => ({ id, x: 0, y: 0 }) as never;

describe('the places', () => {
  it('each has a picture for every state, as high as its plate believes, no two of a size', () => {
    const sizes = new Set<string>();
    for (const { kind } of FIRST_LANDS) {
      const all = Object.keys(LAND_LOOKS[kind]).map((l) => landPicture(kind, l));
      expect(new Set(all.map((c) => `${c.width}x${c.height}`)).size, kind).toBe(1);
      for (const c of all) {
        expect(solid(c), kind).toBeGreaterThan(150);
        expect(voxelFromPixels(spritePixels(c)!.data, c.width, c.height).getAttribute('position').count).toBeGreaterThan(100);
      }
      expect(Math.abs((all[0].height - 2) / 16 - LAND_HEIGHT[kind]), kind).toBeLessThan(0.15);
      sizes.add(`${all[0].width}x${all[0].height}`);
    }
    expect(sizes.size).toBe(FIRST_LANDS.length);
  });
  it('each kind is a piece the renderer knows how to draw', () => {
    // (a kind without its case is a name plate over bare grass, and no other test sees it)
    const drawn = readFileSync('src/render/renderer.ts', 'utf8').match(/case 'lookout':\n[^]*?return this\.drawPlace/)![0];
    for (const { kind } of Object.values(LAND)) expect(drawn, kind).toContain(`case '${kind}':`);
  });
  it('shows what this player did there', () => {
    const wall = 1e9 * 1000, places = { d: {} as Record<string, number>, n: {} as Record<string, number>, seen: [], found: [] };
    const g = { p: {}, mine: { places }, now: 0, wallClock: () => wall } as unknown as Game, see = (id: string) => landSprite(g, site(id));
    expect(see('fl_weir')).toBe(landPicture('weir', 'open0'));
    places.n.fl_weir = dawnsAt(wall) + 1;
    expect(see('fl_weir')).toBe(landPicture('weir', 'shut'));
    places.n.fl_weir = dawnsAt(wall);
    expect(see('fl_weir')).toBe(landPicture('weir', 'full0'));
    expect(see('fl_rows')).toBe(landPicture('rows', '2'));
    places.n.fl_rows = 5;
    expect(see('fl_rows')).toBe(landPicture('rows', '5'));
    for (const id of ['fl_gauge', 'fl_bowl', 'fl_rows']) {
      const before = see(id);
      places.d[id] = 0;
      expect(see(id), id).not.toBe(before);
      expect(see(id)).toBe(see(id));
    }
  });
  it('a second sack hangs for the player who is past the third step of its quest', () => {
    let wall = 0;
    const p: { quests?: { a: Record<string, { s: number }>; d: string[] } } = {};
    const g = { p, wallClock: () => wall } as unknown as Game, every = SACK.every * 1000;
    const hung = (two: boolean) => {
      expect(secondSack(g)).toBe(two);
      for (const [at, k] of [[-600, '1'], [200, '-2'], [450, '-1'], [2500, '0']] as const) {
        wall = 7 * every + at;
        expect(landSprite(g, site('fl_sack'))).toBe(landPicture('sack', two ? `${k}b` : k));
      }
    };
    hung(false); // no quest book
    p.quests = { a: {}, d: [] };
    hung(false);
    p.quests.a.q_second_sack = { s: 2 };
    hung(false);
    p.quests.a.q_second_sack.s = 3;
    hung(true);
    p.quests.a.q_second_sack.s = 5; // to be claimed
    hung(true);
    p.quests = { a: {}, d: ['q_second_sack'] };
    hung(true);
    for (const k of ['-2', '-1', '0', '1']) expect(LAND_LOOKS.sack[`${k}b`]()).not.toEqual(LAND_LOOKS.sack[k]());
  });
  it('the thorn shows what hangs on it, and is made anew only by a swap', () => {
    const s: { places?: { pegs: { id: string; by: string }[] } } = {}, g = { s, p: {} } as unknown as Game, see = () => landSprite(g, site('fl_thorn'));
    const first = see(), near = thornNear(g);
    expect(first).toBe(landPicture('thorn', 'log,log,hide,ore,stone,herb'));
    s.places = { pegs: thornPegs(g).map((p) => ({ ...p })) };
    expect([see() === first, thornNear(g) === near]).toEqual([true, true]);
    s.places.pegs[0] = { id: 'log_oak', by: 'Somebody' }; // another good of the same family
    expect(see()).toBe(first);
    s.places.pegs[0] = { id: 'ore_copper', by: 'Somebody' };
    expect(see()).toBe(landPicture('thorn', 'ore,log,hide,ore,stone,herb'));
    expect(thornNear(g)).not.toBe(near);
    s.places.pegs[0] = { id: 'log_pine', by: '' };
    expect([see() === first, thornNear(g) === near]).toEqual([true, true]);
  });
  it('the thorn keeps its last few pictures only, and hands back each one it lets go of once', () => {
    while (sweepHung());
    const s: { places?: { pegs: { id: string; by: string }[] } } = {}, g = { s, p: {} } as unknown as Game;
    s.places = { pegs: thornPegs(g).map((p) => ({ ...p })) };
    const goods = ['log_pine', 'ore_copper', 'hide', 'st_fieldstone'], drawn = new Set<HTMLCanvasElement>(), back: HTMLCanvasElement[] = [];
    for (let i = 0; i < 40; i++) {
      s.places.pegs[i % 6] = { id: goods[(i + (i >> 2)) % 4], by: '' };
      const now = [landSprite(g, site('fl_thorn')), thornNear(g)];
      // (what is on the screen is kept: asked again it is the same one)
      expect([landSprite(g, site('fl_thorn')), thornNear(g)]).toEqual(now);
      for (const c of now) drawn.add(c);
      for (let c = sweepHung(); c; c = sweepHung()) {
        expect(now).not.toContain(c);
        back.push(c);
      }
    }
    expect(back.length).toBeGreaterThan(20);
    expect(new Set(back).size).toBe(back.length);
    // (the pictures LAND_LOOKS names are not among them: those stay)
    for (const l of Object.keys(LAND_LOOKS.thorn)) drawn.delete(landPicture('thorn', l));
    expect(drawn.size - back.filter((c) => drawn.has(c)).length).toBeLessThanOrEqual(2 * HUNG_MOST);
  });
  it('the thorn has six pegs, no two at a height, and every family looks another thing on each', () => {
    expect(new Set(THORN_PEGS.map(([, y]) => y)).size).toBe(6);
    const bare = Array<string>(6).fill('');
    for (let i = 0; i < 6; i++) {
      const drawn = ['', ...THORN_FAMILIES].map((f) => thornRows(bare.map((b, j) => (j === i ? f : b))).join());
      expect(new Set(drawn).size, `peg ${i}`).toBe(7);
    }
    const hangs = MATERIALS.filter((m) => thornTakes(m.id));
    expect(new Set(hangs.map((m) => thornFamily(m.id)))).toEqual(new Set(THORN_FAMILIES));
  });
  it('the sack strikes at the whole five seconds, drawn back while the ring shows', () => {
    const every = SACK.every * 1000;
    expect(sackSwing(7 * every - 600)).toBe(1);
    expect(sackSwing(7 * every)).toBe(0);
    expect(sackSwing(7 * every + 200)).toBe(-2);
    expect(sackSwing(7 * every + 2500)).toBe(0);
  });
});

describe('the waysiders', () => {
  it('have a picture for every pose at every moment, and tools of the body’s own size', () => {
    for (const id of WAYSIDE_IDS)
      for (const pose of POSES)
        for (let t = -2; t < 60; t += 0.1) {
          const look = lookAt(id, pose, t);
          for (const flip of [false, true]) {
            const c = waysiderSprite(id, look, flip), tool = waysiderTool(id, look, flip);
            expect(waysiderSprite(id, look, flip)).toBe(c);
            if (solid(c) < 100) throw new Error(`${id} ${look}`);
            if (tool && (tool.width !== c.width || tool.height !== c.height)) throw new Error(`${id} ${look} tool`);
          }
        }
  });
  it('do what they are said to: three strokes and a log; a fish held, turned, eaten; a step out before the blow', () => {
    const seen = (id: (typeof WAYSIDE_IDS)[number], pose: WaysidePose, secs: number) => {
      const out: WaysideLook[] = [];
      for (let t = 0; t < secs; t += 0.05) if (out.at(-1) !== lookAt(id, pose, t)) out.push(lookAt(id, pose, t));
      return out;
    };
    // (nine seconds, the walk there taken off)
    const chop = seen('cutter', 'chop', 6.8);
    expect([chop.filter((l) => l === 'strike').length, chop.filter((l) => l === 'load').length]).toEqual([3, 1]);
    const fish = seen('weirkeeper', 'fish', WAYSIDERS.weirkeeper.round[1].s);
    expect([fish[0], fish.at(-2), fish.at(-1)]).toEqual(['reach', 'eat', 'sit']);
    expect(fish.filter((l) => l === 'turn').length).toBeGreaterThan(1);
    expect(stepping(SACK.every * 3)).toBe(1); // out as it strikes
    expect(stepping(SACK.every * 3 - SACK.shown[0][1])).toBe(0); // in the ring as it shows
    expect(stepping(2.5)).toBe(0);
  });
  it('are drawn in both views, a lantern each at Night, and nothing is made from one frame to the next', () => {
    const at = (id: string): Partial<WaysideAt> => ({ x: 10.5, y: 10.5, moving: false, fx: id === 'weirkeeper' ? 0 : -1, fy: id === 'weirkeeper' ? 1 : 0, home: false, t: 3, pose: id === 'cutter' ? 'chop' : id === 'sparrer' ? 'step' : 'fish' });
    let lamp = false;
    vi.mocked(waysideAt).mockImplementation((_g, id, out) => Object.assign(out!, at(id), { lamp }));
    const g = { p: { x: 10, y: 10 }, wallClock: () => 5e6, world: { walkable: () => true, nodeOn: () => null } } as unknown as Game;
    for (const three of [true, false]) {
      const w = new Waysiders(), drawn: unknown[] = [];
      let lights = 0;
      const host: SupperHost = { three, t: 1, night: 0, draw: (c) => void drawn.push(c), shadow() {}, light: () => void lights++ };
      const frame = (night: boolean, inView = true) => {
        lamp = night;
        drawn.length = lights = 0;
        w.update(g);
        const list: { y: number; f: () => void }[] = [];
        w.drawables(list, host, () => inView);
        for (const d of list) d.f();
        return list;
      };
      const day = frame(false);
      expect([day.length, drawn.length, lights]).toEqual([5, 8, 1]); // three bodies, two tools; block, fire and basket
      expect(frame(false).every((d, i) => d === day[i])).toBe(true);
      frame(true);
      expect(lights).toBe(4);
      expect(frame(true, false)).toHaveLength(0);
      // somebody else draws the person: the tool is theirs to ask for
      const bodies: string[] = [], list: { y: number; f: () => void }[] = [];
      w.drawables(list, host, () => true, (b) => void bodies.push(b.id));
      for (const d of list) d.f();
      expect(bodies).toEqual([...WAYSIDE_IDS]);
    }
  });
});
