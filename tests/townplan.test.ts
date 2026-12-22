// The hand-drawn towns (src/data/towns, docs/design/town/layout.md): the grid and its lists agree, every door can be
// walked to and seen, nobody walks much further than in the town it replaces, and a roof hides nothing one needs.
import { describe, expect, it } from 'vitest';
import { NODE_DEF } from '../src/data/items';
import { REALM2_HUBS } from '../src/data/realm2';
import { BRINDLEHOLLOW } from '../src/data/towns/brindlehollow';
import type { BuildType, Plot, Rect, TownPlan, XY } from '../src/data/towns/types';
import { CROFT_AT } from '../src/game/realm/croftsite';

/** How much of what lies behind a building its roof covers, in tiles, by storeys: the most the kit lets each type hide
 *  (`hides` of the types in src/render/three/kit, held there by tests/kit.test.ts; read from it once that is merged). A
 *  tile counts as hidden when more than half of it is. */
const HIDES: Record<BuildType, Partial<Record<Plot['storeys'], number>>> = {
  cottage: { 1: 1.4 }, row: { 1: 1.7, 1.5: 2.3, 2: 2.8 }, house: { 1: 1.6, 1.5: 2.2, 2: 2.8 }, hall: { 1: 1.9, 2: 3 }, inn: { 2: 3 },
  market: { 2: 3 }, forge: { 1: 2 }, shed: { 1: 2 }, barn: { 1: 2.2, 1.5: 2.8 }, loft: { 1: 2.2 }, tower: { 2: 4.4 }, gatehouse: { 2: 3 },
};
/** The same for the few tall props (the axle at half as much again as its first model). */
const TALL: Record<string, number> = { axle: 3.6, oak: 3, tree: 3, leaf: 2.6, bell: 1.6, stall: 1.4 };
/** How far its crown reaches over the tiles on each side of its foot. */
const CROWN: Record<string, number> = { oak: 1 };
/** The town's old tree is half as big again (kit/dress.ts). */
const GREAT = 'slack_oak', GREAT_TALL = 5, GREAT_CROWN = 2;

const cheb = (a: XY, b: XY) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
const inRect = ([x, y, w, h]: Rect, p: XY) => p[0] >= x && p[1] >= y && p[0] < x + w && p[1] < y + h;
const toRect = ([x, y, w, h]: Rect, p: XY) => Math.max(x - p[0], p[0] - (x + w - 1), y - p[1], p[1] - (y + h - 1), 0);
const segment = (p: XY, a: XY, b: XY) => {
  const l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * (b[0] - a[0]), p[1] - a[1] - t * (b[1] - a[1]));
};
const toLine = (p: XY, line: readonly XY[]) => {
  let m = Infinity;
  for (let i = 0; i + 1 < line.length; i++) m = Math.min(m, segment(p, line[i], line[i + 1]));
  return m;
};

/** The plan read tile by tile, with the game's own rules of walking (a diagonal costs 1.414 and never cuts a corner). */
function read(plan: TownPlan) {
  const [ox, oy] = plan.origin;
  const at = (x: number, y: number) => plan.rows[y - oy]?.[x - ox] ?? '.';
  const keys = new Set(plan.plots.map((p) => p.key));
  const blocks = (x: number, y: number) => {
    const c = at(x, y);
    return c === '*' || keys.has(c) || typeof plan.legend[c] === 'object';
  };
  const inside = (x: number, y: number) => {
    let c = false;
    const o = plan.outline;
    for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
      const [ax, ay] = o[i];
      const [bx, by] = o[j];
      if (by > y !== ay > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) c = !c;
    }
    return c;
  };
  const tiles: XY[] = [];
  plan.rows.forEach((r, j) => [...r].forEach((_, i) => tiles.push([ox + i, oy + j])));
  /** Walking distance to every tile of the grid; `wide`: only where three tiles abreast fit; `shut`: a tile not to cross. */
  const walk = (from: XY, wide = false, shut: (x: number, y: number) => boolean = () => false) => {
    const W = plan.rows[0].length;
    const id = (x: number, y: number) => (y - oy) * W + x - ox;
    const ok = (x: number, y: number) => {
      if (x < ox || y < oy || x >= ox + W || y >= oy + plan.rows.length || shut(x, y)) return false;
      if (!wide) return !blocks(x, y);
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (blocks(x + i, y + j)) return false;
      return true;
    };
    const d = new Map<number, number>([[id(...from), 0]]);
    // buckets of a tenth of a tile: exact enough to settle in order, and every improvement is pushed again
    const queue: XY[][] = [[from]];
    for (let b = 0; b < queue.length; b++) {
      for (let k = 0; k < (queue[b]?.length ?? 0); k++) {
        const [x, y] = queue[b][k];
        const c = d.get(id(x, y))!;
        if (Math.floor(c * 10) < b) continue;
        for (let j = -1; j <= 1; j++)
          for (let i = -1; i <= 1; i++) {
            if ((!i && !j) || !ok(x + i, y + j) || (i && j && (!ok(x + i, y) || !ok(x, y + j)))) continue;
            const n = c + (i && j ? 1.414 : 1);
            if (n >= (d.get(id(x + i, y + j)) ?? Infinity) - 1e-9) continue;
            d.set(id(x + i, y + j), n);
            (queue[Math.floor(n * 10)] ??= []).push([x + i, y + j]);
          }
      }
    }
    return (p: XY) => d.get(id(...p)) ?? Infinity;
  };
  /** What hides a tile from the camera, which looks north and down: the key of the building south of it. */
  const hidden = new Map<string, string>();
  for (const p of plan.plots) {
    const [x, y, w] = p.rect;
    for (let d = 1; d <= Math.round(HIDES[p.type][p.storeys]!); d++) for (let i = 0; i < w; i++) hidden.set(`${x + i},${y - d}`, p.key);
  }
  for (const p of plan.props) {
    const tall = p.id === GREAT ? GREAT_TALL : Math.round(TALL[p.kind] ?? 0), crown = p.id === GREAT ? GREAT_CROWN : (CROWN[p.kind] ?? 0);
    for (let d = 1; d <= tall; d++) for (let i = -crown; i < p.rect[2] + crown; i++) hidden.set(`${p.rect[0] + i},${p.rect[1] - d}`, p.id);
  }
  return { at, blocks, inside, tiles, walk, hiddenBy: (p: XY) => hidden.get(`${p[0]},${p[1]}`) };
}

const plan = BRINDLEHOLLOW;
const t = read(plan);
const walked = t.walk(plan.arrive);
const wide = t.walk(plan.arrive, true);
const edge = [...plan.outline, plan.outline[0]];
/** Every service and where one stands to use it. */
const services = new Map<string, XY>();
for (const p of plan.plots) if (p.service) services.set(p.service, p.door!);
for (const p of plan.props) if (p.service) services.set(p.service, p.stand!);
const all = <X>(list: readonly X[], bad: (x: X) => unknown) => expect(list.filter(bad)).toEqual([]);

describe('Brindlehollow, the plan', () => {
  it('has a grid that says what its lists say', () => {
    expect(plan.rows.length).toBeLessThanOrEqual(128);
    expect(plan.rows[0].length).toBeLessThanOrEqual(128);
    all(plan.rows, (r) => r.length !== plan.rows[0].length);
    expect(new Set(plan.plots.map((p) => p.key)).size).toBe(plan.plots.length);
    const ids = [...plan.plots, ...plan.props, ...plan.gates].map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    const solid = plan.props.filter((p) => p.solid);
    all(t.tiles, (at) => {
      const c = t.at(...at);
      const want = [...plan.plots.filter((p) => inRect(p.rect, at)).map((p) => p.key), ...solid.filter((p) => inRect(p.rect, at)).map(() => '*')];
      return want.length > 1 || (want.length ? c !== want[0] : !plan.legend[c]);
    });
  });

  it('houses every service of its hub once', () => {
    // the croft lies outside the wall, on its own ground (croftsite.ts)
    const want = REALM2_HUBS.find((h) => h.id === plan.hub)!.services.filter((s) => s !== 'croft');
    expect([...plan.plots, ...plan.props].flatMap((p) => p.service ?? []).sort()).toEqual([...want].sort());
  });

  it('opens every door to the south, on a tile one can walk to', () => {
    all(plan.plots, (p) => p.door && (p.door[0] !== p.rect[0] + (p.rect[2] >> 1) || p.door[1] !== p.rect[1] + p.rect[3]));
    all(plan.plots, (p) => p.door && walked(p.door) === Infinity);
    all(plan.props, (p) => p.stand && walked(p.stand) === Infinity);
  });

  it('has no ground that nobody can reach', () => {
    all(t.tiles, (at) => t.inside(...at) && !t.blocks(...at) && walked(at) === Infinity);
  });

  it('leaves a crowd three tiles abreast to every service and open gate', () => {
    const near = (at: XY) => Math.min(...[-2, -1, 0, 1, 2].flatMap((j) => [-2, -1, 0, 1, 2].map((i) => wide([at[0] + i, at[1] + j]))));
    all([...services], ([, at]) => near(at) > walked(at) + 8);
    all(plan.gates.filter((g) => !g.shut), (g) => wide(g.at) > walked(g.at) * 1.15);
  });

  it('is closed but for its gates', () => {
    for (const g of plan.gates) {
      expect(toLine(g.at, edge), g.id).toBeLessThan(1.5);
      expect(t.inside(...g.out), g.id).toBe(false);
      expect(t.blocks(...g.at), g.id).toBe(!!g.shut);
    }
    const doors = plan.gates.filter((g) => !g.shut);
    const shut = t.walk(plan.arrive, false, (x, y) => doors.some((g) => cheb(g.at, [x, y]) <= g.width / 2 + 1));
    all(t.tiles, (at) => toLine(at, edge) > 3 && !t.inside(...at) && shut(at) < Infinity);
    // towers stand at the Bridge Gate only (decisions.md A2)
    const bridge = plan.gates.find((g) => g.id === 'bridge')!;
    all(plan.plots, (p) => (p.type === 'tower' || p.type === 'gatehouse') && toRect(p.rect, bridge.at) > 6);
  });
});

describe('Brindlehollow, the walking', () => {
  // tiles from the arrival point in the town before the plan (v0.214, live seed), by the game's own paths
  const before: Record<string, number> = {
    board: 8.1, ledger: 8.1, vendor: 11.7, forge: 12.2, market: 14.2, bank: 18.1, workbench: 19.3, hearth: 20.2, runestone: 13.5,
    field: 14.3, alembic: 16.7, mason_yard: 20.2, guild_hall: 24.4,
  };
  it('keeps every daily service within a fifth of what it was', () => {
    all(Object.entries(before), ([s, d]) => walked(services.get(s)!) > d * 1.2);
    // the two that pay for their quarters
    expect(walked(services.get('lodge')!)).toBeLessThan(26.1 + 9);
    expect(walked(services.get('tannery')!)).toBeLessThan(24.1 + 9);
  });

  it('keeps the round a crafter walks as short as it was', () => {
    const legs: [string, string, number][] = [
      ['bank', 'forge', 27.3], ['forge', 'workbench', 20.2], ['workbench', 'alembic', 28.2], ['alembic', 'market', 27.3],
      ['market', 'hearth', 23.7], ['hearth', 'bank', 31.7],
    ];
    all(legs, ([a, b, d]) => t.walk(services.get(a)!)(services.get(b)!) > Math.max(d * 1.1, d + 3));
  });
});

describe('Brindlehollow, the sight of it', () => {
  it('hides no door, stand, lamp or spot behind a roof', () => {
    const spots: [string, XY][] = [
      ...plan.plots.flatMap((p): [string, XY][] => (p.door ? [[p.id, p.door]] : [])),
      ...plan.props.flatMap((p): [string, XY][] => (p.stand ? [[p.id, p.stand]] : [])),
      ...plan.lamps.map((at): [string, XY] => ['lamp', at]),
      ...Object.entries(plan.meet),
      ...Object.entries(plan.seats).flatMap(([id, s]) => [...s.work, s.rain, ...s.dusk, ...(s.night ? [s.night] : [])].map((at): [string, XY] => [id, at])),
    ];
    all(spots, ([, at]) => t.hiddenBy(at) || walked(at) === Infinity);
    const streets = t.tiles.filter((at) => '=+:/~%'.includes(t.at(...at)));
    expect(streets.filter((at) => t.hiddenBy(at)).length / streets.length).toBeLessThan(0.07);
  });

  it('stands the broken axle clear on the setts, before whoever arrives and in nobody\'s way', () => {
    const [axle, stone] = ['broken_axle', 'first_winter_stone'].map((id) => plan.props.find((p) => p.id === id)!.rect);
    const at: XY = [axle[0], axle[1]];
    expect(cheb(at, [stone[0], stone[1]])).toBe(1);
    expect(cheb(at, plan.arrive)).toBeLessThanOrEqual(6);
    expect(t.hiddenBy(at)).toBeUndefined();
    // paving on every side but the stone's, nothing else within three tiles
    all(t.tiles, (b) => cheb(at, b) === 1 && !(b[0] === stone[0] && b[1] === stone[1]) && plan.legend[t.at(...b)] !== 'sett');
    all([...plan.props, ...plan.plots], (p) => p.rect !== axle && p.rect !== stone && toRect(p.rect, at) < 3);
    // with the two of them gone, no service would be nearer
    const bare = (r: string, y: number) => [...r].map((c, x) => ([axle, stone].some((q) => inRect(q, [x + plan.origin[0], y + plan.origin[1]])) ? '+' : c)).join('');
    const free = read({ ...plan, rows: plan.rows.map(bare) }).walk(plan.arrive);
    all([...services], ([, d]) => walked(d) > free(d) + 1e-6);
  });

  it('has carts waiting by the Cartmarket, in plain sight and in nobody\'s way', () => {
    const carts = plan.props.filter((p) => p.kind === 'cart' && toRect(p.rect, plan.meet.cartmarket) <= 12);
    expect(carts.length).toBeGreaterThanOrEqual(2);
    all(carts, ({ rect: [x, y, w, h] }) => t.hiddenBy([x, y + h - 1]) || t.hiddenBy([x + w - 1, y + h - 1]));
    // every place somebody goes to is as near as with the carts gone, and nobody stands right beside one
    const bare = (r: string, y: number) => [...r].map((c, x) => (carts.some((q) => inRect(q.rect, [x + plan.origin[0], y + plan.origin[1]])) ? ':' : c)).join('');
    const free = read({ ...plan, rows: plan.rows.map(bare) }).walk(plan.arrive);
    const spots = [...services.values(), ...Object.values(plan.meet), ...Object.values(plan.seats).flatMap((s) => [...s.work, s.rain, ...s.dusk])];
    const ends = [...spots, ...plan.plots.flatMap((p) => (p.door ? [p.door] : [])), ...plan.gates.filter((g) => !g.shut).map((g) => g.at)];
    all(ends, (at) => walked(at) > free(at) + 1e-6);
    all([...spots, ...plan.lamps], (at) => carts.some((c) => toRect(c.rect, at) < 1));
    all(spots, (at) => carts.some((c) => toRect(c.rect, at) < 2));
  });

  it('has big trees that show: a foot in the open, a crown clear of the roofs, nobody\'s way made longer', () => {
    const oaks = plan.props.filter((p) => p.kind === 'oak');
    expect(oaks.length).toBeGreaterThanOrEqual(3);
    expect(oaks.filter((p) => plan.legend[t.at(p.rect[0] + 1, p.rect[1])] === 'grass').map((p) => p.id)).toEqual(['slack_oak']);
    all(oaks, (p) => t.hiddenBy([p.rect[0], p.rect[1]]) || plan.plots.some((q) => toRect(q.rect, [p.rect[0], p.rect[1]]) < 2));
    const bare = (r: string, y: number) => [...r].map((c, x) => (oaks.some((q) => inRect(q.rect, [x + plan.origin[0], y + plan.origin[1]])) ? '_' : c)).join('');
    const free = read({ ...plan, rows: plan.rows.map(bare) }).walk(plan.arrive);
    all([...services.values(), ...plan.plots.flatMap((p) => (p.door ? [p.door] : []))], (at) => walked(at) > free(at) + 1e-6);
  });

  it('lights its streets from their sides', () => {
    all(plan.lamps, (at) => plan.legend[t.at(...at)] !== 'sett' && plan.streets.some((s) => s.width / 2 - toLine(at, s.line) > 0.5));
  });

  it('has two main roads, and lanes that are plainly narrower', () => {
    const main = ['Axle Street', 'the Long Wait'];
    const least = Math.min(...plan.streets.filter((s) => main.includes(s.name)).map((s) => s.width));
    all(plan.streets, (s) => !main.includes(s.name) && s.name !== 'Ledger Steps' && s.width > least - 0.5);
    all(plan.streets, (s) => /Lane|Quiet|Sawyers|Stair|Cut|Snicket/.test(s.name) && s.width > least - 1.3);
    all(plan.streets, (s) => /Tailboard|Quiet|Linen|Sawyers/.test(s.name) && s.width > 2.5);
  });

  it('keeps lawn to the Slack and Nobody\'s Garden: the rest belongs to a house', () => {
    const greens: Rect[] = [[13, -36, 14, 25], [2, 17, 9, 9]];
    all(t.tiles, (at) => plan.legend[t.at(...at)] === 'grass' && !greens.some((g) => inRect(g, at)));
    all(t.tiles, (at) => plan.legend[t.at(...at)] === 'yard' && Math.min(...plan.plots.map((p) => toRect(p.rect, at))) > 7);
  });

  it('lays its streets where their lines run', () => {
    for (const s of plan.streets)
      all(t.tiles, (at) => toLine(at, s.line) <= s.width / 2 && ['yard', 'grass', 'bed', 'own'].includes(plan.legend[t.at(...at)] as string));
  });
});

describe('Brindlehollow, its people and its edge', () => {
  it('gives every seat a home and spots of its own, clear of the counters', () => {
    const taken = new Map<string, string>();
    for (const [id, s] of Object.entries(plan.seats)) {
      expect(plan.plots.find((p) => p.key === s.home)?.door, id).toBeTruthy();
      for (const [when, spots] of [['work', s.work], ['rain', [s.rain]], ['dusk', s.dusk], ['night', s.night ? [s.night] : []]] as const)
        for (const at of spots) {
          expect([...services].filter(([, d]) => cheb(d, at) < 2), `${id} ${when}`).toEqual([]);
          const k = `${when} ${at}`;
          expect(taken.get(k), k).toBeUndefined();
          taken.set(k, id);
        }
    }
  });

  it('puts the first trees, copper and stone just outside its gates, and a fishing water within a walk', () => {
    for (const gate of ['bridge', 'croft']) {
      const mine = plan.starters.filter((s) => s.gate === gate);
      expect(mine.map((s) => s.node)).toEqual(expect.arrayContaining(['crag_field', 'rock_copper', 'tree_pine']));
    }
    const fish = plan.starters.filter((s) => s.node === 'fish_minnow');
    expect(fish.length).toBeGreaterThanOrEqual(4);
    all(plan.starters, (s) => cheb(s.at, plan.gates.find((g) => g.id === s.gate)!.out) > (fish.includes(s) ? 40 : 15));
    all(plan.starters, (s) => plan.starters.some((o) => o !== s && cheb(o.at, s.at) < 2));
    all(plan.starters, (s) => NODE_DEF[s.node]?.level !== 1);
    // outside the wall, off the ways, in the safe square, clear of the croft and the ring round it
    all(plan.starters, (s) => t.inside(...s.at) || toLine(s.at, edge) < 2.5 || t.at(...s.at) !== '.' || cheb(s.at, [0, 0]) > 62);
    const croft: Rect = [CROFT_AT.x, CROFT_AT.y, 9, 7];
    all(plan.starters, (s) => toRect(croft, s.at) < 2);
    // the croft keeps its place, and the path from its gate comes up to the ring round it
    all(t.tiles, (at) => toRect(croft, at) < 2 && (t.at(...at) !== '.' || t.inside(...at)));
    expect(t.at(CROFT_AT.x + 4, CROFT_AT.y + 8)).toBe(':');
  });
});
