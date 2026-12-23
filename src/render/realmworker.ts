// Realm 2.0 R1.6 (docs/design/map2.md §6 "Client loading"): the chunk worker. A chunked realm's generation chunks are
// pure functions of the plan's static core (realm/chunk.ts: exact maths, DOM-free), so the browser makes them here, off
// the frame: the worker builds the plan (once for the page too: `core`, realmdawn.ts), then answers the stream (realmstream.ts) one
// request at a time, coarse colour tiles first (from the plan's looks, ~1.5 ms each) and whole chunks after (~30-60 ms
// each): the packed record (realm/chunkstore.ts `packChunk`, byte for byte what the main thread would make) and its
// colour tile, their buffers handed over without a copy.
import { packChunk } from '../game/realm/chunkstore';
import { REALM2_SEED } from '../data/realm2';
import { packCore, realm2Core, realm2Plan, type PackedCore, type RealmPlan } from '../game/realm/plan';
import { coarseTile, colourTile } from './realmlooks';

/** Main thread -> worker. */
export type ToWorker =
  // (`share`: the page has no plan yet and takes this one; no `seed`: the realm's own)
  | { t: 'init'; seed?: number; share?: boolean }
  | { t: 'full' | 'coarse' | 'cancel'; id: number };

/** Worker -> main thread. */
export type FromWorker =
  | { t: 'told'; done: number }
  | { t: 'core'; core: PackedCore }
  | { t: 'ready'; ms: number }
  | { t: 'full'; id: number; p: ReturnType<typeof packChunk>; rgba: Uint8ClampedArray; ms: number }
  | { t: 'coarse'; id: number; rgba: Uint8ClampedArray }
  | { t: 'error'; id: number; msg: string };

// (a dedicated worker's scope, typed here: the project's lib is the DOM's)
const scope = self as unknown as { onmessage: ((e: MessageEvent<ToWorker>) => void) | null; postMessage(m: FromWorker, transfer?: Transferable[]): void };

let plan: RealmPlan | null = null;
const fullQ: number[] = [];
const coarseQ: number[] = [];
let busy = false;

function post(m: FromWorker, transfer?: Transferable[]) {
  scope.postMessage(m, transfer);
}

function step() {
  busy = false;
  if (!plan) return;
  const coarse = coarseQ.length > 0;
  const id = coarse ? coarseQ.shift()! : fullQ.shift();
  if (id === undefined) return;
  try {
    if (coarse) {
      const p = plan;
      const rgba = coarseTile(id % 32, (id / 32) | 0, (x, y) => p.biomeAt(x, y));
      post({ t: 'coarse', id, rgba }, [rgba.buffer]);
    } else {
      const t0 = performance.now();
      const p = packChunk(plan, id);
      const rgba = colourTile(p.td, p.ls);
      post({ t: 'full', id, p, rgba, ms: performance.now() - t0 }, [p.td.buffer, p.ls.buffer, p.dk.buffer, p.dpal.buffer, p.nodePack.buffer, p.spawnPack.buffer, rgba.buffer]);
    }
  } catch (e) {
    post({ t: 'error', id, msg: String((e as Error)?.stack ?? e) });
  }
  schedule();
}

/** One request a turn of the worker's event loop, so cancels and new requests come in between. */
function schedule() {
  if (busy || !plan || (!fullQ.length && !coarseQ.length)) return;
  busy = true;
  setTimeout(step, 0);
}

scope.onmessage = (e) => {
  const m = e.data;
  if (m.t === 'init') {
    const t0 = performance.now();
    const seed = m.seed ?? REALM2_SEED;
    const core = realm2Core(seed, undefined, m.share ? (done) => post({ t: 'told', done }) : undefined);
    plan = realm2Plan(seed);
    if (m.share) post({ t: 'core', core: packCore(core) });
    post({ t: 'ready', ms: performance.now() - t0 });
  } else if (m.t === 'full') {
    if (!fullQ.includes(m.id)) fullQ.push(m.id);
  } else if (m.t === 'coarse') {
    if (!coarseQ.includes(m.id)) coarseQ.push(m.id);
  } else {
    const i = fullQ.indexOf(m.id);
    if (i >= 0) fullQ.splice(i, 1);
    const j = coarseQ.indexOf(m.id);
    if (j >= 0) coarseQ.splice(j, 1);
  }
  schedule();
};
