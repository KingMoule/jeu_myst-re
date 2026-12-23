// The page's first world made off the page (src/render/realmdawn.ts): the plan the chunk worker hands over is the very one
// the page would build, every field of it; so are the chunks; the first world then makes nothing of its own; and a worker
// that breaks, or never answers, leaves the page to build it all itself.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { REALM2_SEED } from '../src/data/realm2';
import { Game } from '../src/game/game';
import { warmChunks } from '../src/game/realm/chunk';
import { packChunk } from '../src/game/realm/chunkstore';
import { bootChunks, buildHarnessWorld, harnessRealm, harnessState, stairChunk } from '../src/game/realm/harness';
import { adoptCore, packCore, realm2Core, realm2Plan } from '../src/game/realm/plan';
import { RealmDawn } from '../src/render/realmdawn';

/** Where two values differ, the kind of every object included; '' when they are the same throughout. */
function differs(a: unknown, b: unknown, at = '', met = new Map<unknown, unknown>()): string {
  if (Object.is(a, b)) return '';
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return `${at}: ${String(a)} / ${String(b)}`;
  if (met.has(a)) return met.get(a) === b ? '' : `${at}: shared with another`;
  met.set(a, b);
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return `${at}: another kind`;
  if (ArrayBuffer.isView(a) && ArrayBuffer.isView(b)) return Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength)) ? '' : `${at}: other bytes`;
  if (a instanceof Map && b instanceof Map) return differs([...a], [...b], `${at}(map)`, met);
  const [ka, kb] = [Object.keys(a), Object.keys(b)];
  if (ka.sort().join() !== kb.sort().join()) return `${at}: fields ${ka.filter((k) => !kb.includes(k))} / ${kb.filter((k) => !ka.includes(k))}`;
  for (const k of ka) {
    const d = differs((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${at}.${k}`, met);
    if (d) return d;
  }
  return '';
}

const told: number[] = [];
const built = realm2Core(REALM2_SEED, undefined, (k) => told.push(k));
const plan = realm2Plan(REALM2_SEED);
/** The pages' side: what a worker's messages would bring. */
const adopted = adoptCore(structuredClone(packCore(built)));
const theirs = realm2Plan(REALM2_SEED);

describe('the plan handed over', () => {
  it('is the one built here, field for field, but for what only the building writes on', () => {
    expect(adopted).not.toBe(built);
    const work = { core: ['gS', 'prev', 'closed', 'touched', 'heap'], lands: ['heap', 'scratch', 'sysScratch'] };
    const like = (o: object, skip: string[]) => Object.assign(Object.create(Object.getPrototypeOf(o)), Object.fromEntries(Object.entries(o).filter(([k]) => !skip.includes(k))));
    const lands = like(built.lands, work.lands);
    expect(differs(Object.assign(like(built, work.core), { lands }), adopted)).toBe('');
  });

  it('is kept: the page\'s next plan stands on it', () => {
    expect(plan.core).toBe(built);
    expect(theirs.core).toBe(adopted);
    expect(realm2Core(REALM2_SEED)).toBe(adopted);
  });

  it('gives the same chunks, warmed a step at a time or not, and the same roads', () => {
    let steps = 0;
    for (const _ of warmChunks(theirs)) steps++;
    expect(steps).toBeGreaterThan(20);
    expect([...warmChunks(theirs)].length).toBe(0);
    for (const id of [...bootChunks(harnessRealm()).slice(0, 3), ...stairChunk(harnessRealm()), 300]) expect(differs(packChunk(plan, id), packChunk(theirs, id)), `chunk ${id}`).toBe('');
    expect(JSON.stringify(theirs.routeBetween('brindlehollow', 'scorchwell', true))).toBe(JSON.stringify(plan.routeBetween('brindlehollow', 'scorchwell', true)));
  });

  it('says how far it is on the way, never backwards', () => {
    expect(told.length).toBeGreaterThan(8);
    expect(told).toEqual([...told].sort((a, b) => a - b));
    expect(told[told.length - 1]).toBeLessThanOrEqual(1);
  });
});

it('a page\'s first world makes no chunk of its own: the ones asked for ahead are all it reads', () => {
  const cfg = harnessRealm();
  const road = theirs.routeBetween('brindlehollow', 'hollin_cross', true)![0];
  const [rx, ry] = theirs.pointAlong(road, 220);
  for (const at of [undefined, { x: Math.floor(rx) + 0.5, y: Math.floor(ry) + 0.5 }]) {
    const made = [...new Set([...bootChunks(cfg, at), ...stairChunk(cfg)])].map((id) => packChunk(theirs, id));
    const w = buildHarnessWorld(cfg, undefined, undefined, made);
    const s = harnessState('Dawn', 5);
    if (at) Object.assign(s.player, at);
    const g = new Game(s, 5, cfg, w);
    if (at) expect([s.player.x, s.player.y]).toEqual([at.x, at.y]);
    expect(g.world.delveAt).toBeDefined();
    // (each was handed over once: `made` counts those too)
    expect(w.big.store.made).toBe(made.length);
    const alone = new Game(at ? Object.assign(harnessState('Dawn', 5), { player: structuredClone(s.player) }) : harnessState('Dawn', 5), 5, cfg, buildHarnessWorld(cfg));
    expect(JSON.stringify([g.world.nodes, g.world.decor, g.world.places, g.world.stations])).toBe(JSON.stringify([alone.world.nodes, alone.world.decor, alone.world.places, alone.world.stations]));
  }
});

describe('its worker', () => {
  class FakeWorker {
    static last: FakeWorker;
    static answer: (m: { t: string; id?: number }) => object[] = () => [];
    onmessage: ((e: { data: object }) => void) | null = null;
    onerror: (() => void) | null = null;
    gone = false;
    constructor() {
      FakeWorker.last = this;
    }
    postMessage(m: { t: string; id?: number }) {
      for (const data of FakeWorker.answer(m)) queueMicrotask(() => !this.gone && this.onmessage?.({ data }));
    }
    terminate() {
      this.gone = true;
    }
  }
  afterEach(() => (vi.unstubAllGlobals(), vi.useRealTimers()));

  it('brings the plan and the chunks, each asked for once, and goes on with the stream', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const asked: number[] = [];
    FakeWorker.answer = (m) => (m.t === 'init' ? [{ t: 'told', done: 0.5 }, { t: 'core', core: { core: 1 } }, { t: 'ready', ms: 1 }] : (asked.push(m.id!), [{ t: 'full', id: m.id, p: { id: m.id } }]));
    const d = new RealmDawn();
    const heard: number[] = [];
    d.onTold = (k) => heard.push(k);
    expect(await d.plan()).toEqual({ core: 1 });
    d.ask([1, 2]);
    d.ask([2, 3]);
    expect((await d.chunks()).map((p) => p.id)).toEqual([1, 2, 3]);
    expect([asked, heard]).toEqual([[1, 2, 3], [0.5]]);
    const left = d.leave()!;
    expect(left.worker).toBe(FakeWorker.last);
    expect(left.made.length).toBe(3);
    expect(FakeWorker.last.gone).toBe(false);
  });

  it('is done without when there is none, when it breaks and when it falls silent, but not for a slow player', async () => {
    vi.stubGlobal('Worker', undefined);
    const none = new RealmDawn();
    expect([await none.plan(), await none.chunks(), none.leave()]).toEqual([null, [], null]);

    vi.stubGlobal('Worker', FakeWorker);
    FakeWorker.answer = () => [];
    const broken = new RealmDawn();
    const plan = broken.plan();
    FakeWorker.last.onerror!();
    broken.ask([4]);
    expect([await plan, await broken.chunks(), broken.leave()]).toEqual([null, [], null]);

    vi.useFakeTimers();
    const silent = new RealmDawn();
    vi.advanceTimersByTime(120_000); // (a name is being chosen: nobody waits yet)
    expect(FakeWorker.last.gone).toBe(false);
    const late = silent.plan();
    vi.advanceTimersByTime(30_000);
    expect([await late, silent.leave()]).toEqual([null, null]);
    expect(FakeWorker.last.gone).toBe(true);
  });
});
