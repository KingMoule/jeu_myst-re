// Population 2.0 R2.1 (docs/design/population2.md §3, §7, §11): the online adventurers binned on the S1 interest cells
// (32 x 32 tiles, docs/design/server-s1.md §4), so "who is near this spot" never scans the realm. Runtime only, never
// saved; kept by the Sim on its scale path (`RealmConfig.pop.lod.on`). Cells hold adventurers in no set order (swap
// removal): callers that replace an ordered realm scan sort what they get by the Sim's order (`Sim.orderOf`).
import type { AgentState } from './state';

/** The S1 interest cell side, in tiles. */
export const GRID_CELL = 32;

/** One integer per cell (maps up to 65,536 cells a side; negative coordinates never occur). */
const keyOf = (cx: number, cy: number) => cx * 65536 + cy;

export class AgentGrid {
  private cells = new Map<number, AgentState[]>();
  private at = new Map<AgentState, number>();

  /** How many adventurers are binned. */
  get size(): number {
    return this.at.size;
  }

  has(a: AgentState): boolean {
    return this.at.has(a);
  }

  /** The cell key of a spot. */
  static key(x: number, y: number): number {
    return keyOf(Math.floor(x / GRID_CELL), Math.floor(y / GRID_CELL));
  }

  /** Bin an adventurer at their position (or move them if their cell changed). */
  put(a: AgentState): void {
    const k = AgentGrid.key(a.x, a.y);
    const old = this.at.get(a);
    if (old === k) return;
    if (old !== undefined) this.unbin(a, old);
    this.at.set(a, k);
    const c = this.cells.get(k);
    if (c) c.push(a);
    else this.cells.set(k, [a]);
  }

  /** Re-bin an adventurer who may have moved (a no-op unless they are binned and changed cell). */
  move(a: AgentState): void {
    const old = this.at.get(a);
    if (old !== undefined && old !== AgentGrid.key(a.x, a.y)) this.put(a);
  }

  remove(a: AgentState): void {
    const old = this.at.get(a);
    if (old === undefined) return;
    this.unbin(a, old);
    this.at.delete(a);
  }

  clear(): void {
    this.cells.clear();
    this.at.clear();
  }

  private unbin(a: AgentState, k: number) {
    const c = this.cells.get(k)!;
    const i = c.indexOf(a);
    c[i] = c[c.length - 1];
    c.pop();
    if (!c.length) this.cells.delete(k);
  }

  /** The adventurers binned in one cell (a live array: copy it before changing the grid). */
  cell(cx: number, cy: number): readonly AgentState[] {
    return this.cells.get(keyOf(cx, cy)) ?? EMPTY;
  }

  /** Every adventurer within `r` tiles (Euclidean) of (x, y), appended to `out`. */
  near(x: number, y: number, r: number, out: AgentState[] = []): AgentState[] {
    const r2 = r * r;
    const x0 = Math.max(0, Math.floor((x - r) / GRID_CELL));
    const x1 = Math.floor((x + r) / GRID_CELL);
    const y0 = Math.max(0, Math.floor((y - r) / GRID_CELL));
    const y1 = Math.floor((y + r) / GRID_CELL);
    for (let cx = x0; cx <= x1; cx++)
      for (let cy = y0; cy <= y1; cy++) {
        const c = this.cells.get(keyOf(cx, cy));
        if (!c) continue;
        for (const a of c) {
          const dx = a.x - x;
          const dy = a.y - y;
          if (dx * dx + dy * dy <= r2) out.push(a);
        }
      }
    return out;
  }

  /** How many are binned in the cells overlapping the square of half-side `r` round (x, y) (a cheap crowd count). */
  countAround(x: number, y: number, r: number): number {
    let n = 0;
    for (let cx = Math.max(0, Math.floor((x - r) / GRID_CELL)); cx <= Math.floor((x + r) / GRID_CELL); cx++)
      for (let cy = Math.max(0, Math.floor((y - r) / GRID_CELL)); cy <= Math.floor((y + r) / GRID_CELL); cy++) n += this.cells.get(keyOf(cx, cy))?.length ?? 0;
    return n;
  }
}

const EMPTY: readonly AgentState[] = [];
