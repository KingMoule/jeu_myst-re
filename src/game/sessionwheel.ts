// Population 2.0 R2.1 (docs/design/population2.md §3 "T3 Away"): a timer wheel of the adventurers' session toggles
// (`AgentState.toggleAt`), so the Sim finds who logs in or out this tick without looking at everyone. Runtime only:
// rebuilt from the saved `toggleAt`s. One-second buckets; a toggle moved later without being re-filed is found stale
// when its old bucket comes due and is filed again (moving one earlier must go through `file`).
import type { AgentState } from './state';

export class SessionWheel {
  private buckets = new Map<number, AgentState[]>();
  private at = new Map<AgentState, number>();
  /** No bucket below this key holds anyone. */
  private low = Infinity;

  get size(): number {
    return this.at.size;
  }

  has(a: AgentState): boolean {
    return this.at.has(a);
  }

  /** File (or re-file) an adventurer at their `toggleAt`. */
  file(a: AgentState): void {
    const k = Math.floor(a.toggleAt);
    const old = this.at.get(a);
    if (old === k) return;
    if (old !== undefined) this.unbucket(a, old);
    this.at.set(a, k);
    const b = this.buckets.get(k);
    if (b) b.push(a);
    else this.buckets.set(k, [a]);
    if (k < this.low) this.low = k;
  }

  remove(a: AgentState): void {
    const old = this.at.get(a);
    if (old === undefined) return;
    this.unbucket(a, old);
    this.at.delete(a);
  }

  private unbucket(a: AgentState, k: number) {
    const b = this.buckets.get(k)!;
    const i = b.indexOf(a);
    b[i] = b[b.length - 1];
    b.pop();
    if (!b.length) this.buckets.delete(k);
  }

  /**
   * Take out everyone whose toggle is due (`toggleAt <= now`), appended to `out` in no set order (the caller sorts).
   * They leave the wheel: the caller files them again once their next toggle is set.
   */
  due(now: number, out: AgentState[] = []): AgentState[] {
    const top = Math.floor(now);
    if (this.low > top) return out;
    // after a long jump (an offline catch-up) walk the few keys rather than every second in between
    const keys: number[] = [];
    if (top - this.low > this.buckets.size * 4) {
      for (const k of this.buckets.keys()) if (k <= top) keys.push(k);
      keys.sort((x, y) => x - y);
    } else for (let k = this.low; k <= top; k++) if (this.buckets.has(k)) keys.push(k);
    for (const k of keys) {
      const b = this.buckets.get(k);
      if (!b) continue;
      for (let i = b.length - 1; i >= 0; i--) {
        const a = b[i];
        if (a.toggleAt <= now) {
          b[i] = b[b.length - 1];
          b.pop();
          this.at.delete(a);
          out.push(a);
        } else if (Math.floor(a.toggleAt) !== k) {
          // moved later without a re-file: file it where it belongs now (always above this key)
          b[i] = b[b.length - 1];
          b.pop();
          this.at.delete(a);
          this.file(a);
        }
      }
      if (!b.length) this.buckets.delete(k);
    }
    // every bucket below `top` is empty now (what is left in `top` is not due yet)
    this.low = this.buckets.size ? top : Infinity;
    return out;
  }
}
