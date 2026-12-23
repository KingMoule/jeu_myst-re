// A stub AudioContext that remembers its sources (townsound.test.ts, wildsound.test.ts).
import { expect } from 'vitest';

class Param {
  sets = 0;
  constructor(public value = 0) {}
  private set(v: number) {
    expect(Number.isFinite(v)).toBe(true);
    this.sets++;
    this.value = v;
    return this;
  }
  setValueAtTime = (v: number) => this.set(v);
  setTargetAtTime = (v: number) => this.set(v);
  linearRampToValueAtTime = (v: number) => this.set(v);
  exponentialRampToValueAtTime = (v: number) => (expect(v).toBeGreaterThan(0), this.set(v));
}
export class Ctx {
  currentTime = 0;
  sampleRate = 4000;
  nodes = 0;
  live = new Set<object>();
  params: Param[] = [];
  private node(more: Record<string, unknown> = {}): any {
    this.nodes++;
    for (const v of Object.values(more)) if (v instanceof Param) this.params.push(v);
    return { connect: (n: unknown) => n, disconnect() {}, ...more };
  }
  private source(more: Record<string, unknown>) {
    const n = this.node(more);
    n.start = () => this.live.add(n);
    n.stop = (at?: number) => (at === undefined ? this.live.delete(n) : (n.until = at));
    return n;
  }
  createGain = () => this.node({ gain: new Param(1) });
  createBiquadFilter = () => this.node({ frequency: new Param(350), Q: new Param(1), gain: new Param(0) });
  createStereoPanner = () => this.node({ pan: new Param(0) });
  createOscillator = () => this.source({ frequency: new Param(440) });
  createBufferSource = () => this.source({ playbackRate: new Param(1), loop: false });
  createBuffer = (_: number, len: number, sr: number) => ({ duration: len / sr, getChannelData: () => new Float32Array(len) });
  /** The endless sources still running (a loop, an oscillator no one told when to stop). */
  loops = () => [...this.live].filter((n: any) => n.until === undefined && !(n.buffer && !n.loop)).length;
  sets = () => this.params.reduce((n, p) => n + p.sets, 0);
}
export const fake = () => {
  const ctx = new Ctx();
  return { ctx, out: { ctx, master: ctx.createGain() } as unknown as { ctx: AudioContext; master: GainNode } };
};
