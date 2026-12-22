import { describe, expect, it, vi } from 'vitest';
import { BRINDLEHOLLOW as plan } from '../src/data/towns/brindlehollow';
import { dressTown, KEPT_PROPS, leafTiles, seedOf } from '../src/render/three/kit/dress';
import { buildKit } from '../src/render/three/kit/kit';
import { LOOKS } from '../src/render/three/kit/looks';
import { KIT_DEFS } from '../src/render/three/kit/types';
import { KitTown } from '../src/render/three/kittown';

const dress = dressTown(plan), at = (x: number, y: number) => plan.rows[y - plan.origin[1]]?.[x - plan.origin[0]] ?? '.';
const body = (id: string) => dress.bodies.find((b) => b.id === id)!;

describe('a town dressed from its plan', () => {
  it('has a body for every plot, gate and prop, but for those that keep their own model', () => {
    for (const p of [...plan.plots, ...plan.props.filter((q) => !KEPT_PROPS.has(q.kind))]) expect(body(p.id), p.id).toBeTruthy();
    for (const g of plan.gates) expect(body(`gate_${g.id}`), g.id).toBeTruthy();
    for (const b of dress.bodies) expect(KIT_DEFS[b.spec.type], b.id).toBeTruthy();
    expect(new Set(dress.bodies.map((b) => b.id)).size).toBe(dress.bodies.length);
  });

  it('gives the blue roof to the Vault, the limewashed one to one house, and signs to services', () => {
    const wears = (l: { roof: string; roofC: string }) => dress.bodies.filter((b) => b.house && b.spec.look.roof === l.roof && b.spec.look.roofC === l.roofC).map((b) => b.id);
    expect([wears(LOOKS.vault), wears(LOOKS.limewash)]).toEqual([['vault'], ['quiet_1']]);
    for (const p of plan.plots) expect(!!body(p.id).spec.service, p.id).toBe(!!p.service);
  });

  it('never dresses two neighbours alike', () => {
    const seen = plan.plots.filter((p) => p.type === 'row').map((p) => { const b = body(p.id), k = buildKit(b.spec, b.w, b.h); return JSON.stringify([k.pos, k.col]); });
    expect(new Set(seen).size).toBe(seen.length);
    expect(seedOf('axle_1')).not.toBe(seedOf('axle_2'));
  });

  it('lays yards and gardens on free ground, never where somebody stands or enters', () => {
    const plots = dress.bodies.filter((b) => b.spec.type === 'yard' || b.spec.type === 'garden');
    expect(plots.filter((b) => b.spec.type === 'yard').length).toBeGreaterThan(12);
    const spots = [plan.arrive, ...plan.lamps, ...Object.values(plan.meet), ...plan.plots.flatMap((p) => (p.door ? [p.door] : [])), ...plan.props.flatMap((p) => (p.stand ? [p.stand] : []))];
    for (const b of plots) {
      for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) expect(plan.legend[at(x, y)], `${b.id} ${x},${y}`).toBe(b.spec.type === 'yard' ? 'yard' : 'bed');
      for (const [x, y] of spots) expect(x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h, `${b.id} on ${x},${y}`).toBe(false);
    }
  });

  it('closes the town: every wall tile has wall by it, and no gate has any in its way', () => {
    const far = (x: number, y: number) => Math.min(...dress.edges.flatMap(({ line }) => line.slice(1).map((b, i) => {
      const a = line[i], l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2, t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / (l || 1)));
      return Math.hypot(x - a[0] - t * (b[0] - a[0]), y - a[1] - t * (b[1] - a[1]));
    })));
    const bare: string[] = [];
    plan.rows.forEach((r, j) => [...r].forEach((c, i) => { const x = i + plan.origin[0], y = j + plan.origin[1]; if (typeof plan.legend[c] === 'object' && far(x + 0.5, y + 0.5) > 1.6 && !dress.bodies.some((b) => b.id.startsWith('gate_') && Math.hypot(b.x + b.w / 2 - x - 0.5, b.y + b.h / 2 - y - 0.5) < 4)) bare.push(`${x},${y}`); }));
    expect(bare).toEqual([]);
    for (const g of plan.gates) expect(far(g.at[0] + 0.5, g.at[1] + 0.5), g.id).toBeGreaterThan(g.width / 2 - 0.4);
  });

  it('stands a gate across its road, its front to the land outside', () => {
    for (const g of plan.gates) {
      const b = body(`gate_${g.id}`), a = ((b.spec.turn ?? 0) * Math.PI) / 2 + (b.rot ?? 0), d = [g.out[0] - g.at[0], g.out[1] - g.at[1]];
      expect((Math.sin(a) * d[0] + Math.cos(a) * d[1]) / Math.hypot(d[0], d[1]), g.id).toBeGreaterThan(0.6);
      expect(b.spec.opt?.mark, g.id).toBe(g.shut ? 'shut' : undefined);
    }
  });
});

describe("a gate's great leaves", () => {
  const under = leafTiles(body('gate_bridge'))!;
  /** The plan with those tiles open to walkers (whatever it says of them today), and closed. */
  const bare = plan.props.filter((q) => q.kind !== 'leaf');
  const closed = { ...plan, props: [...bare, ...under.map(([x, y], i) => ({ id: `leaf_${i}`, kind: 'leaf', rect: [x, y, 1, 1] as const, solid: true }))] };
  const gate = (p: typeof plan, mended?: Set<string>) => dressTown(p, mended).bodies.find((b) => b.id === 'gate_bridge')!;
  it('hang only where nobody can walk under them, and never over the way', () => {
    for (const [x, y] of under) expect(plan.legend[at(x, y)], `${x},${y}`).not.toBe('cobble');
    expect(gate({ ...plan, props: bare }).spec.opt?.leaves).toBeUndefined();
    expect(gate(closed).spec.opt?.leaves).toHaveLength(2);
    expect(dressTown(closed).bodies.some((b) => b.spec.type === ('leaf' as string))).toBe(false);
  });
  it('one hangs askew at Bridge Gate until it is mended', () => {
    const b = gate(closed), m = gate(closed, new Set(['bridge']));
    expect([b.spec.opt?.sag, m.spec.opt?.sag]).toEqual([1, undefined]);
    const [k, n] = [b, m].map((q) => buildKit(q.spec, q.w, q.h));
    expect(k.vertices).toBeLessThanOrEqual(KIT_DEFS.gateposts.max);
    expect(k.vertices).toBeGreaterThan(n.vertices); // the beam that props it
    for (const q of [k, n]) { expect(q.pos.every(Number.isFinite)).toBe(true); expect(Math.min(...q.pos.filter((_, i) => i % 3 === 1))).toBeGreaterThan(-0.06); }
  });
});

// the windows' halo is painted on a canvas: here, on nothing
vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) });

describe('a town in the 3D view', () => {
  it('comes up in slices, in a handful of meshes, within its budget', () => {
    const t = new KitTown(plan, 1000, 2000);
    let turns = 0;
    while (!t.step(0)) expect(++turns).toBeLessThan(500);
    expect(turns).toBeGreaterThan(40); // one body at a time when there is no time at all
    expect(t.group.children.length).toBeLessThanOrEqual(11);
    expect(t.vertices).toBeLessThan(60000);
    expect(t.smoke.length).toBeGreaterThan(5);
    const v = plan.plots.find((p) => p.id === 'vault')!.rect;
    expect(t.hidden(1000 + v[0] + 3, 2000 + v[1] - 0.5)).toBe(true);
    expect(t.hidden(1000 + v[0] + 3, 2000 + v[1] + v[3] + 1)).toBe(false);
    expect(t.top('vault')).toBeGreaterThan(2);
    const box = new Float32Array([Infinity, -Infinity]);
    t.group.children.forEach((m) => { const p = (m as import('three').Mesh).geometry.getAttribute('position'); for (let i = 0; i < p.count; i++) { box[0] = Math.min(box[0], p.getX(i)); box[1] = Math.max(box[1], p.getX(i)); } });
    expect(box[0]).toBeGreaterThan(-45);
    expect(box[1]).toBeLessThan(56);
  });
});
