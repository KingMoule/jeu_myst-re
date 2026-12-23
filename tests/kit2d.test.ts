import { describe, expect, it } from 'vitest';
import { BRINDLEHOLLOW as plan } from '../src/data/towns/brindlehollow';
import { flatKit, FlatTowns, flatTown } from '../src/render/kit2d';
import { Renderer } from '../src/render/renderer';
import { VS } from '../src/render/three/consts';
import { dressTown } from '../src/render/three/kit/dress';
import { buildKit } from '../src/render/three/kit/kit';
import { KIT_DEFS } from '../src/render/three/kit/types';

const t0 = performance.now(), town = flatTown(plan), ms = performance.now() - t0;
const built = dressTown(plan).bodies.filter((b) => b.house || KIT_DEFS[b.spec.type]?.build);
const painted = (d: Uint8ClampedArray) => d.reduce((n, v, i) => n + (i % 4 === 3 && v ? 1 : 0), 0);

/** A context that writes down what is asked of it. */
function recorder() {
  const log: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (o, k: string) => (k in o ? o[k] : (...a: unknown[]) => (log.push(`${k} ${a.join(' ')}`), { addColorStop() {} })),
    set: (o, k: string, v) => (log.push(`${k}=${v}`), (o[k] = v), true),
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, log };
}

const gates = built.filter((b) => b.spec.type === 'gateposts');

describe('a town in the classic view', () => {
  it('has a picture with something on it for every body the kit builds, and the wall in rows', () => {
    for (const b of built.filter((q) => !gates.includes(q))) {
      const p = town.filter((q) => q.id === b.id);
      expect(p.length, b.id).toBe(1);
      expect(painted(p[0].data), b.id).toBeGreaterThan(20);
      expect(p[0].base, b.id).toBe(b.y + b.h);
    }
    const wall = town.filter((q) => q.id === 'wall');
    expect(wall.length).toBeGreaterThan(40);
    for (const p of wall) expect(painted(p.data)).toBeGreaterThan(0);
    // one row of ground each, so none is sorted far from where any of it stands
    expect(Math.max(...wall.map((p) => p.h))).toBeLessThan(80);
    expect(town.map((p) => p.base)).toEqual(town.map((p) => p.base).sort((a, b) => a - b));
    expect(ms).toBeLessThan(5000);
  });

  it('cuts nothing off a building', () => {
    for (const b of built) {
      if (b.rot) continue;
      const k = buildKit(b.spec, b.w, b.h), f = flatKit(k, b.w, b.h);
      for (let i = 0; i < k.pos.length; i += 3) {
        const x = f.ox + k.pos[i] * 16, y = f.oy + (k.pos[i + 2] - k.pos[i + 1] / VS) * 16;
        expect(x >= -0.01 && x <= f.w + 0.01 && y >= -0.01 && y <= f.h + 0.01, `${b.id} ${x},${y}`).toBe(true);
      }
    }
  });

  it('paints the same pixels every time, and lights windows', () => {
    const again = flatTown(plan);
    expect(again.length).toBe(town.length);
    again.forEach((p, i) => {
      expect(Buffer.from(p.data.buffer).equals(Buffer.from(town[i].data.buffer)), p.id).toBe(true);
      expect(p.glows).toEqual(town[i].glows);
    });
    const lit = town.filter((p) => p.glass);
    expect(lit.length).toBeGreaterThan(20);
    for (const p of lit) for (let o = 0; o < p.glass!.length; o += 4) if (p.glass![o + 3]) expect(p.data[o + 3], p.id).toBe(255);
  });

  it('draws each picture up once and keeps it', () => {
    let made = 0;
    const flats = new FlatTowns(() => ++made), all = () => flats.step(plan, -Infinity, -Infinity, Infinity, Infinity, 3);
    expect(all()).toBe(true);
    const list = flats.of(plan);
    for (const p of list) flats.lit(p);
    expect(made).toBe(list.length + list.filter((p) => p.glass).length);
    const so = made;
    all();
    for (const p of list) flats.lit(p);
    expect(flats.of(plan)).toBe(list);
    expect(made).toBe(so);
  });

  it('comes up a slice a frame from far off, the nearest first, and ends as if drawn up at once', () => {
    const flats = new FlatTowns(() => null), east = plan.origin[0] + plan.rows[0].length;
    const step = () => flats.step(plan, east + 40, -10, east + 60, 10, 0);
    let turns = 0;
    while (!flats.of(plan).length) (step(), turns++);
    expect(turns).toBeGreaterThan(3); // the survey and the first body are several slices
    expect(flats.of(plan)[0].x).toBeGreaterThan(10);
    while (!step()) expect(++turns).toBeLessThan(5000);
    expect(turns).toBeGreaterThan(300);
    const list = flats.of(plan);
    expect(list.map((p) => p.key)).toEqual(town.map((p) => p.key));
    list.forEach((p, i) => {
      expect(p.glows, p.id).toEqual(town[i].glows);
      expect(!!p.glass, p.id).toBe(!!town[i].glass);
      if (p.glass) expect(Buffer.from(p.glass.buffer).equals(Buffer.from(town[i].glass!.buffer)), p.id).toBe(true);
    });
  });

  it('has all that is on screen at once on arriving, and the rest after', () => {
    for (const [x, y] of [[0, 0], [-25, 15], [20, -20]]) {
      const flats = new FlatTowns(() => null), view = [x - 15, y - 9, x + 15, y + 9] as const;
      expect(flats.step(plan, ...view, 0)).toBe(false);
      const have = new Set(flats.of(plan).map((p) => p.key));
      const seen = town.filter((p) => p.x < view[2] && p.x + p.w / 16 > view[0] && p.y < view[3] && p.y + p.h / 16 > view[1]);
      expect(seen.length).toBeGreaterThan(10);
      expect(seen.filter((p) => !have.has(p.key)).map((p) => p.id)).toEqual([]);
      expect(have.size).toBeLessThan(town.length);
    }
  });

  it('gives each post and leaf of an open gate its own picture, sorted by where it stands', () => {
    for (const b of gates) {
      if (b.spec.opt?.mark === 'shut') {
        expect(town.filter((p) => p.id === b.id).length, b.id).toBeGreaterThan(1);
        continue;
      }
      // (a leaf of a gate facing the side is seen all but edge on: a sliver)
      const side = (b.spec.turn ?? 0) % 2 === 1, part = (n: string) => {
        const p = town.filter((q) => q.id === `${b.id}:${n}`);
        expect(p.length, `${b.id}:${n}`).toBe(1);
        if (!side || n.startsWith('post')) expect(painted(p[0].data), `${b.id}:${n}`).toBeGreaterThan(20);
        return p[0];
      };
      const [post0, leaf0, post1, leaf1] = ['post0', 'leaf0', 'post1', 'leaf1'].map(part);
      if (!side) continue;
      // a gate facing the side: whoever walks through is after the north post and before the south one
      const [north, south] = post0.base < post1.base ? [[post0, leaf0], [post1, leaf1]] : [[post1, leaf1], [post0, leaf0]];
      expect(south[0].base - north[0].base, b.id).toBeGreaterThan(2);
      // each leaf lies outside the way
      expect(north[1].base, b.id).toBeLessThan(north[0].base + 0.3);
      expect(south[1].base, b.id).toBeGreaterThan(south[0].base);
    }
  });
});

describe('the classic view without a planned town', () => {
  const st = { id: 'forge', name: 'Forge', x: 0, y: 0, w: 4, h: 3, bx: 0, by: 0 };
  const facade = (towns: unknown, plot?: string) => {
    const { ctx, log } = recorder();
    Renderer.prototype.drawBuilding.call({ g: { world: { towns } } } as unknown as Renderer, ctx, { ...st, plot } as never, 8, 8);
    return log;
  };

  it('keeps the facade of today, and only a planned station in a planned town loses it', () => {
    const today = facade(undefined);
    expect(today.length).toBeGreaterThan(20);
    expect(facade(undefined, 'forge')).toEqual(today);
    expect(facade([{ plan, x: 0, y: 0 }])).toEqual(today);
    expect(facade([{ plan, x: 0, y: 0 }], 'forge')).toEqual([]);
  });

  it('adds nothing to what stands, and something in a planned town', () => {
    const list: { y: number; f: () => void }[] = [], proto = Renderer.prototype as unknown as { townDrawables: (...a: unknown[]) => void; townPictures: unknown };
    const flats = new FlatTowns(() => null);
    const view = (towns: unknown) => ({ g: { world: { towns } }, flats, residents: { marks: {} }, townPictures: proto.townPictures });
    proto.townDrawables.call(view(undefined), list, 0, 0, 100, 100);
    expect(list).toEqual([]);
    proto.townDrawables.call(view([{ plan, x: 1000, y: 1000 }]), list, 0, 0, 100, 100);
    expect(list).toEqual([]); // far off: not even drawn up
    proto.townDrawables.call(view([{ plan, x: 1000, y: 1000 }]), list, 970, 980, 1030, 1020);
    expect(list.length).toBeGreaterThan(30);
    expect(list.every((d) => d.y > 940 && d.y < 1060)).toBe(true);
  });

  it('hangs the guilds banners on today\'s hall, not on a planned one', () => {
    const banners = (plot?: string) => {
      const { ctx, log } = recorder();
      const hall = { id: 'guildhall', w: 5, h: 4, bx: 0, by: 0, plot };
      const self = { g: { world: { stations: [hall] }, sim: { guilds: { list: [{ renown: 1, color: '#ff0000' }] } } }, three: null, scale: 32, t: 0, ctx, canvas: { width: 800, height: 600 }, worldToScreen: () => [100, 100] };
      (Renderer.prototype as unknown as { guildBanners: () => void }).guildBanners.call(self);
      return log;
    };
    expect(banners().length).toBeGreaterThan(5);
    expect(banners('guild_hall')).toEqual([]);
  });
});
