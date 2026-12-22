// S3.5b W1.1 (docs/design/server-s3.md "Build plan S3.5b" §3): the croft drawn on the plot is the one shown: one's own, or the
// face of another's while it is looked at.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { STRUCTS, type HomeStructId } from '../src/data/homestead';
import { tellCroftVisits, type CroftFace } from '../src/game/croftvisit';
import { Game } from '../src/game/game';
import { claimCroft, homeRuntime, homestead } from '../src/game/homestead';
import { WORLD_SEED, newGame } from '../src/game/save';
import { bedrollSprite, croftDrawables, pegSprite, structSprite, type CroftHost } from '../src/render/homestead';

// sprites are painted into canvases: a blank one is enough, each look is still its own object
beforeAll(() => {
  const ctx = { createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: () => {} };
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) });
});
afterAll(() => vi.unstubAllGlobals());

const BUILT: Record<HomeStructId, number> = { storehouse: 2, cottage: 2, smokehouse: 2, trophywall: 1 };

/** A solo game at a claimed croft, every structure built and a guest staying the night. */
function built() {
  const g = new Game(newGame('Tester', WORLD_SEED), WORLD_SEED);
  const c = g.world.croft!;
  g.p.x = c.bx + 4.5;
  g.p.y = c.by + 4.5;
  g.p.gold = 20_000;
  expect(claimCroft(g)).toBe(true);
  Object.assign(homestead(g)!.lv, BUILT);
  homeRuntime(g).guest = { id: g.s.agents[0].id, until: 1e12 };
  return g;
}
/** Another's croft, claimed and bare. */
const bare = (): CroftFace => ({ owner: 'Bren', home: { at: 0, lv: {}, store: {}, ready: {}, visits: 0, wall: [] } });
const look = (g: Game, face: CroftFace | null) => tellCroftVisits(g, { owners: ['Bren'], face });

/** The croft's drawables, and every sprite they draw. */
function drawn(g: Game) {
  const sprites: HTMLCanvasElement[] = [];
  const host: CroftHost = {
    three: false,
    t: 0,
    night: 0,
    draw: (s) => void sprites.push(s),
    turned: (s) => void sprites.push(s),
    shadow: () => {},
    light: () => {},
    smoke: () => {},
  };
  const list = croftDrawables(g, host, () => true);
  for (const d of list) d.f();
  return { n: list.length, sprites };
}
const pegs = () => STRUCTS.map((s) => pegSprite(s.slot.w));
const structures = () => STRUCTS.map((s) => structSprite(s.id, BUILT[s.id], false, 0, [], []));

describe('the croft drawn is the one shown', () => {
  it('own croft: the same number of drawables as before', () => {
    const g = built();
    const own = drawn(g);
    expect(own.n).toBe(35); // counted before croftDrawables read the shown croft
    for (const s of structures()) expect(own.sprites).toContain(s);
    expect(own.sprites).toContain(bedrollSprite());
  });

  it("a face of a bare croft over one's own built one: pegs, no structure", () => {
    const g = built();
    look(g, bare());
    const { sprites } = drawn(g);
    for (const p of pegs()) expect(sprites).toContain(p);
    for (const s of structures()) expect(sprites).not.toContain(s);
  });

  it("back to null: one's own again", () => {
    const g = built();
    const own = drawn(g);
    look(g, bare());
    drawn(g);
    look(g, null);
    expect(drawn(g)).toEqual(own);
    tellCroftVisits(g, null);
    expect(drawn(g)).toEqual(own);
  });

  it('a face draws no guest', () => {
    const g = built();
    look(g, bare());
    expect(drawn(g).sprites).not.toContain(bedrollSprite());
  });
});
