// The page's first world, made off the page. Building the realm's plan (geography, lands, roads) held the page for over a
// second behind its loading bar, the chunks round the character for a third of another, and the chunk worker then built
// the same plan again for itself. The worker is started first now, beside the joining: it builds the plan once, tells how
// far it is, hands the page a copy (realm/plan.ts `packCore`), makes the first chunks, and goes on as the chunk stream's
// worker (realmstream.ts). Without workers, or if this one breaks or falls silent, `plan` and `chunks` give null and
// nothing: the page then builds all of it itself, as it used to.
// Kept free of the realm's code: main.ts holds it, and the solo bundle never carries the realm.
import type { PackedChunk } from '../game/realm/chunkstore';
import type { PackedCore } from '../game/realm/plan';
import type { FromWorker, ToWorker } from './realmworker';

/** A worker waited for that says nothing for this long (ms) is given up. */
const SILENCE = 20_000;

export class RealmDawn {
  /** Hears how far the plan is (0..1). */
  onTold: (done: number) => void = () => {};
  private worker: Worker | null = null;
  private core: PackedCore | null = null;
  private ready = false;
  private readonly full: Extract<FromWorker, { t: 'full' }>[] = [];
  private readonly asked = new Set<number>();
  private wake: (() => void) | null = null;
  private quiet: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    if (typeof Worker === 'undefined') return;
    try {
      this.worker = new Worker(new URL('./realmworker.ts', import.meta.url), { type: 'module' });
    } catch {
      return;
    }
    this.worker.onerror = () => this.fail();
    this.worker.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data;
      if (this.wake) this.listen();
      if (m.t === 'told') this.onTold(m.done);
      else if (m.t === 'core') this.core = m.core;
      else if (m.t === 'ready') this.ready = true;
      else if (m.t === 'full') this.full.push(m);
      else if (m.t === 'error') this.fail();
      this.wake?.();
    };
    this.send({ t: 'init', share: true });
  }

  private send(m: ToWorker) {
    this.worker?.postMessage(m);
  }
  private listen() {
    clearTimeout(this.quiet);
    this.quiet = setTimeout(() => this.fail(), SILENCE);
  }
  private fail() {
    clearTimeout(this.quiet);
    this.worker?.terminate();
    this.worker = null;
    this.wake?.();
  }
  private async until(done: () => boolean) {
    this.listen();
    while (this.worker && !done()) await new Promise<void>((ok) => (this.wake = ok));
    this.wake = null;
    clearTimeout(this.quiet);
  }

  /** The realm's plan, to be adopted (harness.ts `adoptCore`), or null: build it here. */
  async plan(): Promise<PackedCore | null> {
    await this.until(() => this.ready);
    const { core } = this;
    this.core = null;
    return core;
  }

  /** Has these chunks made. */
  ask(ids: readonly number[]) {
    for (const id of ids) if (!this.asked.has(id)) (this.asked.add(id), this.send({ t: 'full', id }));
  }
  /** The chunks asked for, once all are there; those that are, if the worker broke. */
  async chunks(): Promise<PackedChunk[]> {
    await this.until(() => this.full.length >= this.asked.size);
    return this.full.map((m) => m.p);
  }

  /**
   * The worker, its plan built, and the chunks it made (their colour tiles are still to be painted); null: none, and one
   * whose plan is not made yet is ended. Whoever waited on it waits no more.
   */
  leave(): { worker: Worker; made: FromWorker[] } | null {
    const { worker } = this;
    if (!worker || !this.ready) return (this.fail(), null);
    this.worker = null;
    clearTimeout(this.quiet);
    this.wake?.();
    return { worker, made: this.full };
  }
}
