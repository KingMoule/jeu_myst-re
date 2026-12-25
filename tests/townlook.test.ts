import { describe, expect, it, vi } from 'vitest';
import { BRINDLEHOLLOW as plan } from '../src/data/towns/brindlehollow';
import { TOWN_BODIES, TOWNSFOLK_HUB } from '../src/data/townsfolk';
import type { Game } from '../src/game/game';
import type { Stage } from '../src/game/townkit';
import { FlatTowns, type TownPicture } from '../src/render/kit2d';
import { dressTown, leafTiles, staged } from '../src/render/three/kit/dress';
import { buildKit } from '../src/render/three/kit/kit';
import { KIT_DEFS } from '../src/render/three/kit/types';
import { KitTown } from '../src/render/three/kittown';
import { lampBurns, lampNeeds, type TownMarks } from '../src/render/townmarks';
import { Residents, residentSprite } from '../src/render/townsfolk';

const all = (s: Stage): TownMarks => ({ gate: s, awnings: s, lamps: s });
const STAGES = [0, 1, 2] as const;
// a canvas that keeps the size it is given and forgets the rest
vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: (_, k) => (w: number, h: number) => (k === 'createImageData' ? { data: new Uint8ClampedArray(w * h * 4) } : { addColorStop() {} }), set: () => true }) }) });
const DAY = 36 * 60_000, noon = 1000 * DAY + 0.3 * DAY, night = 1000 * DAY + 0.85 * DAY;
const game = (towns: unknown, delve: unknown = null) => ({ delve, s: {}, now: 0, wallClock: () => noon, world: { towns } }) as unknown as Game;
const town = [{ plan, x: 500, y: 700 }];

describe('the residents drawn', () => {
  it('have an outline of their own, none an adventurer’s size', () => {
    expect(plan.hub).toBe(TOWNSFOLK_HUB);
    const seen = new Set<string>();
    for (const { body } of TOWN_BODIES) {
      const [a, b] = [0, 1].map((s) => residentSprite(body, s)!);
      expect([a.width, a.height], body.key).toEqual([b.width, b.height]);
      expect(residentSprite(body, 2)).toBe(a); // cached
      // (an adventurer: 16 x 14, and the outline)
      expect([a.width, a.height], body.key).not.toEqual([18, 16]);
      seen.add(`${a.width}x${a.height}:${body.tool}`);
    }
    expect(seen.size).toBe(TOWN_BODIES.length);
  });
  it('show only when they are turned on, in the town that has them', () => {
    const r = new Residents(), out = () => r.list.filter((q) => q.out).length;
    r.stages = all(0);
    r.update(game(town), 1);
    expect([out(), Object.keys(r.marks).length]).toEqual([0, 0]); // off
    r.on = true;
    for (const g of [game(undefined), game([{ plan: { ...plan, hub: 'elsewhere' }, x: 0, y: 0 }]), game(town, {})]) { r.update(g, 1); expect([out(), Object.keys(r.marks).length]).toEqual([0, 0]); }
    r.update(game(town), 1);
    expect([out(), r.marks.gate]).toEqual([TOWN_BODIES.length, 0]);
    r.stages = null;
    r.update(game(town), 1);
    expect(r.marks).toEqual({}); // the wire says nothing yet: the town as it is without them
    const smith = r.list.find((q) => q.body.key === 'smith')!;
    expect([smith.x, smith.y]).toEqual([514.5, 698.5]);
    expect(smith.spr).not.toBeNull();
    expect(smith.top).toBeGreaterThan(1);
    r.clock = night;
    r.update(game(town), 1);
    expect(r.list.filter((q) => q.out).map((q) => q.body.key)).toEqual(expect.arrayContaining(['gate_warden_1', 'gate_warden_2', 'courier', 'innkeeper']));
    expect(out()).toBe(4);
  });
});

describe('the three marks', () => {
  it('light the lamps stage by stage, the green one always', () => {
    const lit = STAGES.map((s) => plan.lamps.map((_, i) => lampBurns(plan, i, s))), n = lit.map((l) => l.filter(Boolean).length), last = plan.lamps.length - 1;
    expect(n[2]).toBe(plan.lamps.length);
    expect(n[1]).toBe(plan.lamps.length - Math.floor(last / 3)); // one in three of the town's own is dark
    expect(n[0]).toBeGreaterThan(5);
    expect(n[0]).toBeLessThan(n[1] - 5);
    for (const l of lit) expect(l[last]).toBe(true);
    lit[0].forEach((on, i) => on && expect(lit[1][i]).toBe(true));
    expect(plan.lamps.every((_, i) => lampBurns(plan, i, undefined))).toBe(true);
    expect(lampNeeds(plan)).toBe(lampNeeds(plan));
  });
  it('look different at each stage, within what a kit may cost', () => {
    const marked = dressTown(plan).bodies.filter((b) => b.mark);
    expect(marked.map((b) => b.mark).sort()).toEqual(['awnings', 'awnings', 'awnings', 'gate']);
    for (const b of marked) {
      const looks = STAGES.map((s) => { const q = staged(b, all(s)), k = buildKit(q.spec, q.w, q.h); expect(k.vertices, `${b.id} ${s}`).toBeLessThanOrEqual(KIT_DEFS[b.spec.type]!.max); expect(k.pos.every(Number.isFinite)).toBe(true); return JSON.stringify([k.pos, k.col, k.uv]); });
      expect(new Set(looks).size, b.id).toBe(3);
      expect(staged(b, {})).toBe(b);
    }
    // the leaf left ajar stands over the tiles of the one laid flat: nobody walks through it
    const gate = marked.find((b) => b.mark === 'gate')!, under = new Set(leafTiles(gate)!.map(String));
    for (const s of STAGES) expect(leafTiles(staged(gate, all(s)))!.every((t) => under.has(String(t))), `stage ${s}`).toBe(true);
  });
  it('are built again alone in the 3D view, in the material they wear', () => {
    const t = new KitTown(plan, 0, 0);
    while (!t.step(1e9, true));
    const meshes = () => t.group.children.map((m) => m as import('three').Mesh), before = meshes().map((m) => m.geometry), mats = meshes().map((m) => m.material);
    const changed = () => meshes().filter((m, i) => m.geometry !== before[i]).length;
    const marks = all(0);
    t.setMarks({});
    expect(changed()).toBe(0);
    t.setMarks(marks);
    expect(changed()).toBe(2); // the gate's, the stalls'
    const now = meshes().map((m) => m.geometry);
    t.setMarks(marks);
    t.setMarks({ ...marks, lamps: 2 });
    expect(meshes().every((m, i) => m.geometry === now[i])).toBe(true);
    expect(meshes().map((m) => m.material)).toEqual(mats);
  });
  it('are drawn again alone in the classic view, with no frame without them', () => {
    type P = TownPicture<object>;
    const flats = new FlatTowns<object>(() => ({})), draw = (m: TownMarks, ms = 0) => flats.step(plan, -30, -10, -8, 6, ms, m), of = () => [...flats.of(plan)] as P[];
    while (!flats.step(plan, -Infinity, -Infinity, Infinity, Infinity, 1e9));
    const first = of(), stall = (l: P[]) => l.filter((p) => p.id.startsWith('stall_')), gate = (l: P[]) => l.filter((p) => p.id.startsWith('gate_bridge'));
    draw(all(1)); // the stalls in view, the gate not
    const second = of();
    expect(stall(second).map((p) => p.key)).toEqual(stall(first).map((p) => p.key));
    expect(stall(second).some((p) => first.includes(p))).toBe(false);
    while (!draw(all(1), 1e9));
    const third = of();
    expect(third).toHaveLength(first.length);
    expect(gate(third).map((p) => p.key)).toEqual(gate(first).map((p) => p.key));
    expect(third.filter((p) => !first.includes(p)).every((p) => /^(stall_|gate_bridge)/.test(p.id))).toBe(true);
    expect(third.map((p) => p.base)).toEqual(third.map((p) => p.base).sort((a, b) => a - b));
  });
});
